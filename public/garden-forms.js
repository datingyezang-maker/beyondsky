import * as THREE from './vendor/three.module.js';

export function createCanopyGeometry() {
  const geometry = new THREE.SphereGeometry(.5, 8, 4);
  const positions = geometry.attributes.position;
  for (let index = 0; index < positions.count; index++) {
    const x = positions.getX(index), y = positions.getY(index), z = positions.getZ(index);
    const ripple = 1 + .14 * Math.sin(x * 18 + z * 11) * Math.cos(y * 7);
    positions.setXYZ(index, x * ripple + y * .12, y, z * ripple);
  }
  geometry.computeVertexNormals();
  return geometry;
}

export function createEaveGeometry() {
  const spans = [-.5, -.42, -.30, -.15, 0, .15, .30, .42, .5];
  const positions = [], uv = [], indices = [];
  const count = spans.length, layerSize = count * count;
  for (const underside of [false, true]) {
    for (const z of spans) {
      for (const x of spans) {
        const rise = .70 * (1 - 2 * Math.abs(z)) ** 1.5;
        const sweptTip = .25 * (2 * Math.abs(x)) ** 5 * (2 * Math.abs(z)) ** 1.6;
        positions.push(x, rise + sweptTip - (underside ? .075 : 0), z);
        uv.push(x + .5, z + .5);
      }
    }
  }
  for (let z = 0; z < count - 1; z++) for (let x = 0; x < count - 1; x++) {
    const a = z * count + x, b = a + 1, c = a + count, d = c + 1;
    indices.push(a, c, b, b, c, d);
    indices.push(a + layerSize, b + layerSize, c + layerSize, b + layerSize, d + layerSize, c + layerSize);
  }
  const edge = [];
  for (let x = 0; x < count; x++) edge.push(x);
  for (let z = 1; z < count; z++) edge.push(z * count + count - 1);
  for (let x = count - 2; x >= 0; x--) edge.push((count - 1) * count + x);
  for (let z = count - 2; z > 0; z--) edge.push(z * count);
  edge.forEach((a, index) => {
    const b = edge[(index + 1) % edge.length];
    indices.push(a, b, a + layerSize, b, b + layerSize, a + layerSize);
  });
  const roof = new THREE.BufferGeometry();
  roof.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  roof.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  roof.setIndex(indices);
  roof.computeVertexNormals();
  return roof;
}
