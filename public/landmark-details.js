import { LANDMARKS, terrainHeight } from './world-layout.js';

export function addLandmarkDetails(put, paintedTeahouse = false) {
  const places = Object.fromEntries(LANDMARKS.map(place => [place.type, place]));
  const local = (type, material, dx, y, dz, width, height, depth) => {
    const { x, z } = places[type];
    put(material, x + dx, y, z + dz, width, height, depth);
  };
  for (const { kind, type, x, z } of LANDMARKS) {
    if (paintedTeahouse && ['house','library','post','home'].includes(kind)) continue;
    if (['house', 'library', 'post', 'home', 'pavilion'].includes(kind)) {
      for (const side of [-1, 1]) {
        for (let step = 0; step < 3; step++) {
          local(type, 'roof', side * (5.6 + step * .3), 3.92 + step * .22, 4.35, .72, .22, .65);
        }
        local(type, 'wood', side * 4.4, 3.45, 3.9, .95, .25, .65);
        local(type, 'glow', side * 2.2, 2.9, 4.1, .38, .52, .38);
      }
      local(type, 'stone', 0, .06, 4.2, 3.4, .12, 1.6);
    }
    if (kind === 'house') {
      for (const side of [-1, 1]) {
        local(type, 'slate', side * 3.35, 1.75, 3.68, 1.6, 1.55, .12);
        for (let rail = -1; rail <= 1; rail++) local(type, 'wood', side * 3.35 + rail * .42, 1.75, 3.77, .08, 1.55, .05);
      }
      local(type, 'wood', 0, 3.55, 4.65, 8.8, .15, 1.75);
      for (const side of [-1, 1]) {
        local(type, 'trunk', side * 4.12, 1.68, 5.16, .23, 3.36, .23);
        local(type, 'glow', side * 3.07, 1.75, 3.74, 1.28, 1.13, .045);
        for (const frame of [-.43, 0, .43]) local(type, 'slate', side * 3.07 + frame, 1.75, 3.79, .045, 1.14, .03);
      }
    }
    if (kind === 'post') {
      local(type, 'lacquer', 0, 3.12, 4.35, 7.6, .42, 1.65);
      local(type, 'slate', 0, 3.39, 4.4, 8.1, .18, 2.1);
      local(type, 'wood', 0, .17, 4.58, 8.5, .3, 1.7);
      for (const side of [-1, 1]) {
        local(type, 'wood', side * 3.5, 1.55, 5.05, .21, 2.84, .25);
        local(type, 'glow', side * 2.35, 2.04, 3.79, 1.2, .79, .045);
      }
    }
    if (kind === 'library') {
      for (const shelf of [-2.7, 2.7]) {
        local(type, 'trunk', shelf, 1.48, 3.74, 2.3, 2.5, .32);
        for (const height of [.8, 1.48, 2.16]) {
          local(type, 'wood', shelf, height - .27, 3.94, 2.3, .08, .14);
          for (let book = 0; book < 8; book++) local(type, ['lacquer', 'wall', 'roof'][book % 3], shelf - .9 + book * .24, height, 3.94, .18, .35 + book % 3 * .07, .24);
        }
      }
      local(type, 'glow', 0, 5.7, 2.55, 2.5, .7, .14);
    }
    if (kind === 'home') {
      for (const side of [-1, 1]) {
        local(type, 'wood', side * 4.6, .64, 5, 2.7, .14, .16);
        local(type, 'wood', side * 4.6, .33, 5, 2.7, .14, .16);
      }
      for (const dx of [-3.7, 3.7]) {
        local(type, 'lacquer', dx, .19, 4.25, 1.35, .38, .68);
        local(type, 'leaf', dx, .43, 4.25, 1.17, .2, .54);
      }
    }
    if (kind === 'tree') {
      for (let ribbon = 0; ribbon < 12; ribbon++) {
        const angle = ribbon * Math.PI / 6;
        local(type, 'lacquer', Math.cos(angle) * 1.75, 5.4 - ribbon % 3 * .18, Math.sin(angle) * 1.75, .14, .8, .15);
      }
    }
    if (kind === 'pavilion') {
      local(type, 'wall', -.28, 1.02, .12, .31, .2, .31);
      local(type, 'roof', .35, .97, .1, .24, .1, .24);
      local(type, 'roof', .68, .97, .1, .24, .1, .24);
    }
    if (kind === 'platform') {
      for (const side of [-1, 1]) {
        local(type, 'stone', side * 4, .23, .4, 2.8, .4, 1.1);
        local(type, 'roof', side * 4, .47, .4, 2.2, .13, .8);
      }
    }
    if (kind === 'pond') {
      for (const edge of [-1, 1]) {
        local(type, 'slate', 0, .08, edge * 7, 16.6, .26, .48);
        local(type, 'slate', edge * 8.1, .08, 0, .48, .26, 14);
      }
      for (let i = 0; i < 12; i++) {
        const dx = -7 + i * 1.25;
        local(type, 'darkstone', dx, .17, 7.3, .45, .36, .55);
      }
      local(type, 'wood', 0, .15, -8.2, 5, .3, 1.9);
    }
    // Entrance pavers connect each waypoint to its front-facing threshold.
    for (let zStep = Math.ceil(z + 5); zStep < placeEntranceZ(type); zStep++) {
      put('stone', x, .003, zStep, 1.8, .015, .83);
    }
  }
  function placeEntranceZ(type) { return places[type].entrance.z; }

  // Central gate and stone medallion give arrivals a recognizable point of reference.
  for (const side of [-1, 1]) {
    const ground = terrainHeight(side * 3.7, 7.5);
    put('slate', side * 3.7, ground + .35, 7.5, .9, .7, .9);
    put('lacquer', side * 3.7, ground / 2 + 2.1, 7.5, .43, 3.8 - ground, .48);
    put('glow', side * 3.05, ground / 2 + 2.95, 7.5, .38, .52, .38);
  }
  put('wood', 0, 3.65, 7.5, 8.1, .38, .62);
  put('roof', 0, 4, 7.5, 9, .4, 1.5);
  put('roof', 0, 4.35, 7.5, 7.8, .3, .85);
  for (let x = -5; x <= 5; x++) for (let z = -5; z <= 5; z++) {
    const radius = Math.abs(x) + Math.abs(z);
    if (radius === 5 || radius === 1) put('slate', x, terrainHeight(x, z) + .022, z, .93, .028, .93);
  }
}
