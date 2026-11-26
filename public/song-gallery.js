import * as THREE from './vendor/three.module.js';

// One roof UV island spans both slopes. Courses overlap towards each eave.
const tilePixels = new Map();

function paintTiles(snow) {
  const width = 512, height = 512;
  const pixels = new Uint8Array(width * height * 4);
  const base = snow ? [211, 216, 211] : [84, 80, 76];
  for (let y = 0; y < height; y++) {
    const slope = Math.abs((y + .5) / height - .5) * 2;
    for (let x = 0; x < 16; x++) {
      const channel = (x + .5) / width * 32;
      const across = channel % 1;
      const lip = (slope * 10 + .16 * Math.sin(Math.PI * across)) % 1;
      const rib = Math.cos(2 * Math.PI * across);
      const clay = Math.sin(Math.floor(slope * 10) * 71);
      const tone = 9 * rib + 4 * clay + 11 * Math.exp(-((across - .13) ** 2) / .006)
        - 19 * Math.exp(-lip * 18) + 9 * lip ** 12;
      const offset = (y * width + x) * 4;
      for (let i = 0; i < 3; i++) pixels[offset + i] = base[i] + tone;
      pixels[offset + 3] = 255;
    }
    const row = y * width * 4;
    for (let length = 64; length < width * 4; length *= 2) pixels.copyWithin(row + length, row, row + length);
  }
  return pixels;
}

export function firedTileTexture(snow) {
  if (!tilePixels.has(snow)) tilePixels.set(snow, paintTiles(snow));
  const map = new THREE.DataTexture(tilePixels.get(snow), 512, 512);
  map.colorSpace = THREE.SRGBColorSpace;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}

export function addReadingGallery(put, roof, { x, z }) {
  const piece = (material, dx, y, dz, w, h, d) => put(material, x + dx, y, z + dz, w, h, d);
  piece('stone', 0, .18, 0, 10.8, .36, 7.8);
  for (const floor of [0, 1]) {
    const deck = .4 + floor * 3.05;
    piece('wood', 0, deck, 0, 10.3, .26, 7.6);
    piece('wall', 0, deck + 1.5, -.95, 9.7, 2.8, 5.1);
    for (const dx of [-4.8, -1.65, 1.65, 4.8]) {
      piece('wood', dx, deck + 1.5, 3.4, .24, 3, .24);
      piece('wood', dx, deck + 2.8, 3.4, .62, .22, .4);
    }
    piece('wood', 0, deck + 2.98, 3.4, 10.4, .22, .34);
    for (const dx of [-3.2, 0, 3.2]) {
      piece('wood', dx, deck + 1.4, 1.67, 2.66, 2.54, .11);
      piece('wall', dx, deck + 1.69, 1.75, 2.39, 1.69, .08);
      for (let i = -2; i <= 2; i++) piece('wood', dx + i * .44, deck + 1.68, 1.82, .065, 1.75, .06);
      for (const h of [1.02, 1.35, 2.15, 2.45]) piece('wood', dx, deck + h, 1.82, 2.45, .065, .06);
      if (floor) {
        for (const h of [.3, .72, 1]) piece('wood', dx, deck + h, 3.45, 3.2, .09, .12);
        for (let i = -3; i <= 3; i++) piece('wood', dx + i * .42, deck + .52, 3.45, .08, .88, .09);
      }
    }
  }
  for (const dx of [-3.2, 3.2]) {
    piece('wood', dx, 2.91, 3.45, .05, .55, .06);
    piece('glow', dx, 2.48, 3.45, .42, .6, .36);
    for (const h of [2.16, 2.8]) piece('wood', dx, h, 3.45, .49, .08, .43);
  }
  roof(x, 6.63, z, 12.3, 9.3);
}
