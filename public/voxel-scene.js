import * as THREE from './vendor/three.module.js';
export { pixelTexture } from './pixel-texture.js';
export { createChibiCharacter as createCharacter } from './chibi-character.js';
export { buildLargeLandscape as createLandscape } from './large-landscape.js';
export function block(parent, color, x, y, z, w = 1, h = 1, d = 1) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), color); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; parent.add(m); return m;
}

