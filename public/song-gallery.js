import * as THREE from './vendor/three.module.js';

// One roof UV island spans both slopes. Courses overlap towards each eave.
const tilePixels = new Map();

function paintTiles(snow) {
  const width = 512, height = 512;
  const pixels = new Uint8Array(width * height * 4);
  const base = snow ? [215, 220, 217] : [98, 92, 85];
  const columns = 32, courses = 11;
  const variation = new Float32Array(2 * columns * (courses + 1));
  for (let i = 0, seed = 7199; i < variation.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    variation[i] = ((seed >>> 20) / 4095 - .5) * 14;
  }
  for (let y = 0; y < height; y++) {
    const slope = Math.abs((y + .5) / height - .5) * 2;
    const face = Number(y >= height / 2);
    for (let x = 0; x < width; x++) {
      const channel = (x + .5) / width * columns;
      const column = Math.floor(channel);
      const across = channel % 1;
      const row = slope * courses + .10 * Math.sin(Math.PI * across) + .09 * Math.sin(column * 2.1);
      const course = Math.max(0, Math.floor(row));
      const lip = row - Math.floor(row);
      const tile = variation[(face * (courses + 1) + course) * columns + column];
      const ribs = 5.2 * Math.cos(2 * Math.PI * (across - .12));
      const seam = -11 * Math.exp(-lip * 19) + 9 * lip ** 14;
      const brush = Math.sin(x * .17 + .6 * Math.cos(y * .08)) * Math.sin(y * .25) * 2.6;
      const tone = ribs + seam + tile * (snow ? .48 : 1) + brush;
      const offset = (y * width + x) * 4;
      for (let i = 0; i < 3; i++) pixels[offset + i] = base[i] + tone;
      pixels[offset + 3] = 255;
    }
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

export function paintedTimberTexture() {
  const width = 192, height = 128;
  const data = new Uint8Array(width * height * 4);
  const base = [167, 119, 80];
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const u = x / width, v = y / height;
    const band = v + Math.sin(u * 7 + v * 4) * .015 + Math.sin(u * 17 - v * 7) * .004;
    const fleck = Math.sin(u * 47 + v * 401) * Math.sin(u * 11 + v * 73);
    const value = 5 * Math.sin(band * 121) + 3 * Math.sin(band * 289) + 2 * fleck;
    const offset = (y * width + x) * 4;
    for (let c = 0; c < 3; c++) data[offset + c] = base[c] + value;
    data[offset + 3] = 255;
  }
  const map = new THREE.DataTexture(data, width, height);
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
export function addTeaHouse(put, roof, { x, z }) {
  const piece = (material, dx, y, dz, width, height, depth) => {
    const beam = material === 'trunk';
    put(beam ? 'wood' : material, x + dx, y, z + dz, width, height, depth, 0, beam ? '#b58e77' : undefined);
  };

  piece('stone', 0, .16, 0, 10.8, .32, 7.8);
  for (const deck of [.38, 3.43]) {
    piece('wood', 0, deck, 0, 10.3, .22, 7.45);
    piece('wall', 0, deck + 1.42, -3.35, 9.8, 2.8, .18);
    for (const side of [-1, 1]) {
      piece('wall', side * 4.84, deck + 1.42, -1.58, .18, 2.8, 3.5);
      for (const depth of [-3.4, -.4, 3.45]) {
        piece('trunk', side * 4.9, deck + 1.53, depth, .25, 3.05, .25);
      }
      piece('trunk', side * 4.9, deck + 2.92, 0, .24, .25, 7.1);
    }
    for (const depth of [-3.45, 3.45]) {
      piece('trunk', 0, deck + 2.92, depth, 10.2, .29, .28);
    }
    for (const bay of [-3.26, 0, 3.26]) {
      piece('wood', bay, deck + 2.49, 3.42, 2.84, .48, .11);
      for (let strip = 0; strip < 7; strip++) {
        piece('sand', bay, deck + 2.28 + strip * .065, 3.49, 2.8, .025, .035);
      }
      for (const offset of [-1.63, 1.63]) {
        if (bay !== 0) piece('trunk', bay + offset, deck + 1.53, 3.45, .21, 3.05, .22);
      }
      piece('wood', bay, deck + .79, .35, 1.34, .14, .8);
      for (const leg of [-.46, .46]) {
        piece('trunk', bay + leg, deck + .4, .35, .12, .72, .54);
      }
    }
    for (const dx of [-3.25, 3.25]) {
      piece('glow', dx, deck + 1.96, 3.68, .34, .48, .33);
      for (const lift of [1.69, 2.23]) piece('trunk', dx, deck + lift, 3.68, .39, .07, .38);
    }
  }
  for (const height of [3.66, 4.25]) {
    piece('trunk', 0, height, 3.55, 9.8, .11, .13);
    for (const side of [-1, 1]) piece('trunk', side * 4.87, height, 1.65, .13, .11, 3.8);
  }
  for (let i = -13; i <= 13; i++) {
    piece('wood', i * .36, 3.94, 3.55, .075, .59, .08);
    if (i < 13) piece('wood', i * .36 + .18, 3.96, 3.55, .36, .075, .08);
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < 10; i++) piece('wood', side * 4.87, 3.94, i * .36, .08, .59, .075);
  }
  for (let step = 0; step < 15; step++) {
    const top = .22 * (step + 1);
    piece('wood', 4.07, top - .09, 3.05 - step * .25, 1.12, .18, .31);
    if (step % 3 === 0) piece('trunk', 3.51, top + .35, 3.05 - step * .25, .1, .71, .1);
  }
  // The street-facing canopy and its rafters sit on the same four posts as the entrance.
  piece('wood', 0, 3.36, 4.1, 10.35, .14, 1.51);
  piece('trunk', 0, 3.25, 4.82, 10.38, .16, .16);
  for (let rafter = -13; rafter <= 13; rafter++) piece('trunk', rafter * .37, 3.29, 4.09, .065, .11, 1.62);
  for (const dx of [-4.85, -1.65, 1.65, 4.85]) {
    piece('trunk', dx, 1.68, 4.73, .18, 3.31, .18);
    piece('stone', dx, .17, 4.73, .32, .34, .32);
    piece('trunk', dx, 3.04, 4.55, .34, .18, .63);
  }
  for (const dx of [-3.28, 3.28]) {
    piece('trunk', dx, 1.61, 3.55, 2.68, 2.13, .12);
    piece('sand', dx, 1.92, 3.62, 2.41, 1.34, .045);
    for (let slat = -5; slat <= 5; slat++) piece('trunk', dx + slat * .207, 1.92, 3.66, .043, 1.36, .07);
    for (const y of [1.55, 1.92, 2.31]) piece('wood', dx, y, 3.67, 2.48, .052, .075);
    piece('wood', dx, .87, 3.67, 2.41, .55, .085);
  }
  piece('wood', 0, 3.09, 4.89, 1.8, .55, .14);
  piece('lacquer', 0, 3.09, 4.97, 1.62, .41, .035);
  piece('stone', 0, .12, 4.11, 3.22, .24, 1.08);
  piece('stone', 0, .245, 3.92, 3.07, .19, .71);
  roof(x, 6.44, z, 12.35, 9.35);
}
