import { Group, SRGBColorSpace, TextureLoader } from './vendor/three.module.js';
import { GLTFLoader } from './vendor/addons/loaders/GLTFLoader.js';
import { BRIDGES, riverX } from './mountain-terrain.js';

const bridgeUrl = new URL('./assets/models/limestone-bridge.glb', import.meta.url);

const flagstonesUrl = new URL('./assets/gongbi/flagstones.webp', import.meta.url);

export async function loadFlagstones() {
  const texture = await new TextureLoader().loadAsync(flagstonesUrl.href);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

export async function loadBridgeMasonry() {
  const { scene } = await new GLTFLoader().loadAsync(bridgeUrl.href);
  const root = new Group();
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
  return root;
}
