import * as THREE from './vendor/three.module.js';

// Original decorative vocabulary: cloud brackets, moon gate, bamboo and lotus lanterns.
export function addOrientalGarden(root, put) {
  const lights = [];
  const mat = c => new THREE.MeshLambertMaterial({ color: c });
  const pink = mat('#dab2ac'), jade = mat('#7caaa0'), gold = mat('#d5bb82'), ivory = mat('#eee4c9');
  function cube(material, x, y, z, w, h, d) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; root.add(m); return m; }
  // A true open moon gate, formed from narrow stepped segments, placed behind the courtyard.
  for (let i = 0; i < 40; i++) { const angle = i / 40 * Math.PI * 2; put('wall', Math.cos(angle) * 2.15, 2.25 + Math.sin(angle) * 2.15, -9.3, .4, .4, .65); }
  for (const side of [-1, 1]) { put('wall', side * 4.05, 1.35, -9.3, 3.1, 2.7, .5); put('roof', side * 4.05, 2.8, -9.3, 3.5, .2, .85); }
  // Cloud shaped eaves on both roofs, and bracket clusters beneath them.
  for (const [cx, cy, cz, w, d] of [[-8, 3.6, -3.5, 7.3, 5.8], [7, 3.65, -6.2, 8.3, 5.8]]) {
    for (const side of [-1, 1]) for (const front of [-1, 1]) {
      for (let i = 0; i < 4; i++) put('roof', cx + side * (w / 2 - .35 + i * .19), cy + .15 + i * .16, cz + front * (d / 2 - .12), .4, .16, .48);
      for (let i = 0; i < 3; i++) put('wood', cx + side * (w / 2 - 1), cy - .24 - i * .16, cz + front * (d / 2 - .6), .85 - i * .21, .13, .7 - i * .15);
    }
  }
  // Bamboo uses slim segmented stems and calligraphic pixel leaves, rather than cubic crowns.
  for (const side of [-1, 1]) for (let i = 0; i < 12; i++) { const x = side * (13.2 + (i % 3) * .7), z = -7 + Math.floor(i / 3) * 2.2, h = 3.5 + Math.sin(i * 7) * .7;
    put('leaf', x, h / 2, z, .12, h, .12);
    for (let y = .5; y < h; y += .55) { put('wood', x, y, z, .15, .035, .15); for (const s of [-1, 1]) for (let j = 0; j < 3; j++) put('leaf', x + s * (.18 + j * .15), y + .12 + j * .07, z + j * .06, .26, .065, .09); }
  }
  // Pixel lotus flowers on the water, with crossed layers instead of simple square pads.
  for (const [x, z] of [[6.8, 5.9], [9.4, 3.7], [10.6, 6.8]]) {
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; const petal = cube(pink, x + Math.cos(a) * .19, -.02 + (i % 2) * .035, z + Math.sin(a) * .19, .16, .13, .23); petal.rotation.y = -a; }
    cube(gold, x, .05, z, .14, .09, .14);
  }
  // A few floating wish-lights define the world, rather than borrowed game icons.
  const glow = new THREE.MeshLambertMaterial({ color: '#fff0c2', emissive: '#cfab65', emissiveIntensity: .35 });
  for (let i = 0; i < 7; i++) {
    const lamp = new THREE.Group(); lamp.position.set(-2.5 + (i % 3) * 1.5, 4.8 + i * .42, -6 + Math.sin(i * 2) * 1.5);
    for (const [y, w, d] of [[-.25, .33, .33], [0, .44, .44], [.25, .33, .33]]) { const body = new THREE.Mesh(new THREE.BoxGeometry(w, .23, d), glow); body.position.y = y; lamp.add(body); }
    for (const y of [-.37, .37]) { const cap = new THREE.Mesh(new THREE.BoxGeometry(.36, .045, .36), gold); cap.position.y = y; lamp.add(cap); }
    const tail = new THREE.Mesh(new THREE.BoxGeometry(.035, .35, .035), ivory); tail.position.y = -.55; lamp.add(tail); root.add(lamp); lights.push(lamp);
  }
  // Seal-like stone stele with original cloud motif made from jade pixels.
  put('darkstone', -3.8, .6, 5, .8, 1.2, .35);
  for (const [x, y, w, h] of [[0, .91, .42, .05], [-.18, .8, .06, .2], [0, .7, .35, .05], [.16, .6, .05, .2]]) cube(jade, -3.8 + x, y, 5.19, w, h, .025);
  return lights;
}
