import * as THREE from './vendor/three.module.js';
export function pixelTexture(colors, seed = 1, pattern = 'grain') {
  const pixels = new Uint8Array(16 * 16 * 4); let state = seed >>> 0;
  const base = new THREE.Color(colors[0]);
  const palette = colors.map(color => {
    const tint = new THREE.Color(color).lerp(base, .48);
    return [Math.round(tint.r * 255), Math.round(tint.g * 255), Math.round(tint.b * 255)];
  });
  for (let i = 0; i < 256; i++) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0; const x = i % 16, y = Math.floor(i / 16);
    let index = (state >>> 16) % colors.length;
    if (pattern === 'weave') index = x % 8 === 0 || y % 8 === 0 ? 2 : ((x + y) % 5 === 0 ? 3 : 0);
    if (pattern === 'tile') index = y % 4 === 0 ? 2 : (x + Math.floor(y / 4) * 3) % 8 === 0 ? 1 : 0;
    if (pattern === 'wood') index = (x + Math.floor(Math.sin(y * .4) * 1.5) + 16) % 7 === 0 ? 2 : x % 4 === 0 ? 1 : 0;
    if (pattern === 'moss') index = Math.floor(x / 4 + Math.sin(y * .3)) % 3 === 0 ? 1 : (state >>> 20) % 9 === 0 ? 3 : 0;
    if (pattern === 'setts') {
      const row = Math.floor(y / 5), joint = (x + row * 5) % 8;
      index = y % 5 === 0 || joint === 0 ? 2 : y % 5 === 4 ? 3 : joint < 3 ? 1 : 0;
    }
    if (pattern === 'canopy') {
      const cluster = Math.sin(x * .82 + Math.cos(y * .6)) + Math.sin(y * .98);
      index = cluster > 1 ? 3 : cluster < -.76 ? 2 : cluster > .12 ? 1 : 0;
    }
    const [r, g, b] = palette[index] ?? palette[0];
    pixels[i * 4] = r; pixels[i * 4 + 1] = g; pixels[i * 4 + 2] = b; pixels[i * 4 + 3] = 255;
  }
  const texture = new THREE.DataTexture(pixels, 16, 16);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}
