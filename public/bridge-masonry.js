import { SRGBColorSpace, RepeatWrapping, TextureLoader } from './vendor/three.module.js';
import { GLTFLoader } from './vendor/addons/loaders/GLTFLoader.js';
import { BRIDGES, riverX } from './mountain-terrain.js';

const bridgeUrl = new URL('./assets/models/limestone-bridge.glb', import.meta.url);

const flagstonesUrl = new URL('./assets/gongbi/flagstones.webp', import.meta.url);

export async function loadBridgeMasonry(root, ground) {
  const [model, texture] = await Promise.allSettled([
    new GLTFLoader().loadAsync(bridgeUrl.href),
    new TextureLoader().loadAsync(flagstonesUrl.href),
  ]);
  if (model.status === 'rejected') {
    if (texture.status === 'fulfilled') texture.value.dispose();
    throw model.reason;
  }
  const { scene } = model.value;
  if (texture.status === 'fulfilled') {
    const flagstones = texture.value;
    const deck = ground.find(mesh => mesh.name === 'arched-stone-bridges');
    flagstones.colorSpace = SRGBColorSpace;
    flagstones.wrapS = flagstones.wrapT = RepeatWrapping;
    flagstones.anisotropy = 4;
    deck.material.color.set('#e1d4b5');
    deck.material.map = flagstones;
    deck.material.needsUpdate = true;
  }
  scene.traverse(object => {
    if (!object.isMesh) return;
    object.castShadow = true;
    object.receiveShadow = true;
  });
  for (const z of BRIDGES) {
    const bridge = scene.clone();
    bridge.name = 'limestone-bridge-masonry';
    bridge.position.set(riverX(z), 0, z);
    root.add(bridge);
  }
}
