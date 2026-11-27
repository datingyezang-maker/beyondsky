import * as THREE from './vendor/three.module.js';
import { GLTFLoader } from './vendor/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from './vendor/addons/loaders/DRACOLoader.js';
import { clone } from './vendor/addons/utils/SkeletonUtils.js';

const modelURL = new URL('./assets/models/overgrown-raccoon.glb', import.meta.url).href;
let raccoon;

function loadRaccoon() {
  if (!raccoon) {
    const draco = new DRACOLoader().setDecoderPath(new URL('./vendor/draco/', import.meta.url).href);
    const promise = new GLTFLoader().setDRACOLoader(draco).loadAsync(modelURL).then(({scene, animations}) => {
      const bounds = new THREE.Box3().setFromObject(scene);
      return {scene, animations, scale: 2.3 / (bounds.max.y - bounds.min.y)};
    }).finally(() => draco.dispose());
    raccoon = promise;
    promise.catch(() => { if (raccoon === promise) raccoon = undefined; });
  }
  return raccoon;
}

export async function createOvergrownRaccoon() {
  const {scene, animations, scale} = await loadRaccoon();
  const model = new THREE.Group();
  const figure = clone(scene);
  figure.scale.setScalar(scale);
  model.add(figure);
  const materials = new Map();
  figure.traverse(mesh => {
    if (!mesh.isMesh) return;
    if (!materials.has(mesh.material)) materials.set(mesh.material, mesh.material.clone());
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
