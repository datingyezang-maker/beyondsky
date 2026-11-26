import { WAYSTONE } from './world-layout.js';

const models = {
  world: [{ url: '/assets/mountain-waystone.gltf', ...WAYSTONE }]
};

export async function addSceneModels(scene, key, groundHeight) {
  if (!models[key]?.length) return;
  const { GLTFLoader } = await import('./vendor/addons/loaders/GLTFLoader.js');
  const loader = new GLTFLoader();
  const pending = new Map();
  for (const { url } of models[key]) {
    if (!pending.has(url)) pending.set(url, loader.loadAsync(url).catch(() => null));
  }
  for (const { url, x, z, angle } of models[key]) {
    const result = await pending.get(url);
    if (!result) continue;
    const model = result.scene.clone(true);
    model.position.set(x, groundHeight({ x, z }), z);
    model.rotation.y = angle;
    model.traverse(object => {
      if (object.isMesh) { object.receiveShadow = true; object.castShadow = true; }
    });
    scene.add(model);
  }
}
