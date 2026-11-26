import * as THREE from './vendor/three.module.js';
import { terrainHeight } from './world-layout.js';
import { BRIDGES, BRIDGE_RAIL_OFFSET, bridgeHeight, riverX } from './mountain-terrain.js';

const profile = [
  [-.5, -.5], [-.5, .5], [.5, .5], [.5, -.5],
];

export function buildBridgeRailings() {
  const vertices = [], indices = [], colors = [];
  const stone = new THREE.Color('#93846c'), trim = new THREE.Color('#b09d7d');
  function course(xs, z, width, height, rise, elevation, tint) {
    const first = vertices.length / 3;
    for (const x of xs) {
      const bottom = elevation(x) + rise;
      for (const [side, heightOffset] of profile) {
        vertices.push(x, bottom + height * heightOffset, z + width * side);
        colors.push(tint.r, tint.g, tint.b);
      }
    }
    for (let span = 0; span < xs.length - 1; span++) {
      for (let face = 0; face < 4; face++) {
        const a = first + span * 4 + face, b = first + span * 4 + (face + 1) % 4;
        indices.push(a, b, a + 4, b, b + 4, a + 4);
      }
    }
    const last = first + (xs.length - 1) * 4;
    indices.push(first, first + 2, first + 1, first, first + 3, first + 2,
      last, last + 1, last + 2, last, last + 2, last + 3);
  }
  for (const z of BRIDGES) {
    const x = riverX(z);
    const span = Array.from({ length: 13 }, (_, i) => x - 6.6 + i * 1.1);
    for (const side of [-1, 1]) {
      const railZ = z + side * BRIDGE_RAIL_OFFSET;
      const elevation = px => Math.max(bridgeHeight(px, z) ?? .22, terrainHeight(px, railZ));
      course(span, railZ, .31, .16, .06, elevation, stone);
      course(span, railZ, .29, .18, .58, elevation, trim);
      for (let i = 0; i < span.length; i++) {
        const px = span[i];
        // Each bay has a lighter cap and a narrower intermediate spindle.
        const end = i === 0 || i === span.length - 1;
        const post = i % 2 === 0;
        const half = end ? .28 : post ? .17 : .045;
        const base = elevation(px);
        const level = () => base;
        course([px - half, px + half], railZ, end ? .47 : post ? .36 : .12,
          post ? .78 : .46, post ? .35 : .31, level, stone);
        if (post) course([px - half - .035, px + half + .035], railZ, end ? .53 : .43,
          .105, .765, level, trim);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
  mesh.name = 'bridge-stone-railings';
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}
