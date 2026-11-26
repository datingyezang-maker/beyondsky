import * as THREE from './vendor/three.module.js';

export function createBirdWing(side) {
  const rim = [[0, .09], [.35, .21], [.68, .16], [1, -.1], [.91, -.22],
    [.79, -.2], [.71, -.29], [.59, -.24], [.49, -.31], [.33, -.26], [0, -.16]];
  const vertices = [side * .43, .065, -.035, side * .43, -.035, -.035];
  const indices = [];
  for (const [x, z] of rim) vertices.push(side * x, .022 * Math.sin(Math.PI * x), z);
  for (let i = 0; i < rim.length; i++) {
    const a = i + 2, b = (i + 1) % rim.length + 2;
    if (side > 0) indices.push(0, a, b, 1, b, a);
    else indices.push(0, b, a, 1, a, b);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
