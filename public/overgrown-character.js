import * as THREE from './vendor/three.module.js';
import { GLTFLoader } from './vendor/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from './vendor/addons/loaders/DRACOLoader.js';
import { clone } from './vendor/addons/utils/SkeletonUtils.js';

const heights = {raccoon:2.3, hedgehog:1.85};
const characters = new Map();

function softenCharacterShadows(shader) {
  // Carry a little diffuse sky and ground light into the baked, dense groom.
  shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
    #if NUM_HEMI_LIGHTS > 0
      vec3 reflectedFill = mix(hemisphereLights[0].groundColor, hemisphereLights[0].skyColor, 0.56);
      outgoingLight += diffuseColor.rgb * reflectedFill * 0.24;
    #endif
    #include <opaque_fragment>
  `);
}

export function hasOvergrownCharacter(species) {
  return Object.hasOwn(heights, species);
}

function loadCharacter(species, lowDetail) {
  const asset = lowDetail ? `${species}-resident` : species;
  if (!characters.has(asset)) {
    const modelURL = new URL(`./assets/models/overgrown-${asset}.glb`, import.meta.url).href;
    const draco = new DRACOLoader().setDecoderPath(new URL('./vendor/draco/', import.meta.url).href);
    if (lowDetail) draco.setWorkerLimit(2);
    const promise = new GLTFLoader().setDRACOLoader(draco).loadAsync(modelURL).then(({scene, animations}) => {
      const bounds = new THREE.Box3().setFromObject(scene);
      return {scene, animations, scale: heights[species] / (bounds.max.y - bounds.min.y)};
    }).finally(() => draco.dispose());
    characters.set(asset, promise);
    promise.catch(() => { if (characters.get(asset) === promise) characters.delete(asset); });
  }
  return characters.get(asset);
}

export async function createOvergrownCharacter(species, {lowDetail = false} = {}) {
  if (!hasOvergrownCharacter(species)) throw new Error('Unknown OVERGROWN character: ' + species);
  const {scene, animations, scale} = await loadCharacter(species, lowDetail);
  const model = new THREE.Group();
  const figure = clone(scene);
  figure.scale.setScalar(scale);
  model.add(figure);
  const materials = new Map();
  figure.traverse(mesh => {
    if (!mesh.isMesh) return;
    if (!materials.has(mesh.material)) {
      const material = mesh.material.clone();
      if (material.isMeshStandardMaterial) material.onBeforeCompile = softenCharacterShadows;
      materials.set(mesh.material, material);
    }
    mesh.material = materials.get(mesh.material);
    mesh.frustumCulled = false;
  });
  const mixer = new THREE.AnimationMixer(figure);
  let current;
  return {
    model,
    update(name, seconds) {
      const currentName = current?.getClip().name;
      if (name === 'Idle' && (currentName === 'Sit' || (currentName === 'StandUp' && current.isRunning()))) {
        name = 'StandUp';
      }
      if (name !== currentName) {
        const clip = THREE.AnimationClip.findByName(animations, name);
        if (clip) {
          const previous = current;
          current = mixer.clipAction(clip);
          const loop = ['Idle', 'Walk', 'Run', 'Talk'].includes(name);
          current.reset().setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
          current.clampWhenFinished = !loop;
          current.play();
          if (previous && previous !== current) current.crossFadeFrom(previous, .16, false);
        }
      }
      mixer.update(seconds);
    },
    dispose() {
      mixer.stopAllAction();
      mixer.uncacheRoot(figure);
      const skeletons = new Set(), owned = new Set(materials.values());
      model.traverse(mesh => {
        if (mesh.isSkinnedMesh) skeletons.add(mesh.skeleton);
        if (mesh.isMesh) owned.add(mesh.material);
      });
      for (const skeleton of skeletons) skeleton.dispose();
      for (const material of owned) material.dispose();
    }
  };
}
