import * as THREE from './vendor/three.module.js';

// Tapered, gently twisted sections share one buffer for the whole tree.
export function buildTreeWood(paths) {
  const positions = [], colors = [], indices = [];
  const tangent = new THREE.Vector3(), radial = new THREE.Vector3(), side = new THREE.Vector3();
  const bark = new THREE.Color('#664e3b');
  const shade = new THREE.Color();
  const sides = 9, rings = 10;
  paths.forEach(({ curve, radius, endRadius }, branch) => {
    const frames = curve.computeFrenetFrames(rings, false);
    const first = positions.length / 3;
    for (let row = 0; row <= rings; row++) {
      const t = row / rings;
      const center = curve.getPointAt(t);
      tangent.copy(frames.normals[row]);
      side.copy(frames.binormals[row]);
      const width = THREE.MathUtils.lerp(radius, endRadius, t ** .74);
      for (let index = 0; index < sides; index++) {
        const angle = 2 * Math.PI * index / sides + t * .24;
        const groove = 1 + .10 * Math.sin(index * 3.7 + branch + t * 4);
        radial.set(0, 0, 0)
          .addScaledVector(tangent, Math.cos(angle) * width * groove)
          .addScaledVector(side, Math.sin(angle) * width * groove).add(center);
        positions.push(radial.x, radial.y, radial.z);
        shade.copy(bark).multiplyScalar(groove + .10 * Math.cos(index * 1.7 + branch));
        colors.push(shade.r, shade.g, shade.b);
        if (row === rings) continue;
        const a = first + row * sides + index, b = first + row * sides + (index + 1) % sides;
        indices.push(a, b, a + sides, b, b + sides, a + sides);
      }
    }
    const tip = curve.getPointAt(1);
    const cap = positions.length / 3;
    positions.push(tip.x, tip.y, tip.z);
    colors.push(bark.r, bark.g, bark.b);
    for (let index = 0; index < sides; index++) {
      const a = first + rings * sides + index;
      indices.push(a, first + rings * sides + (index + 1) % sides, cap);
    }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const wood = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ vertexColors: true }));
  wood.name = 'wish-tree-wood';
  return wood;
}

export function createLeafSpray() {
  const positions = [], indices = [];
  const vertex = new THREE.Vector3();
  for (let leaf = 0; leaf < 5; leaf++) {
    const yaw = leaf * 2.4;
    const first = positions.length / 3;
    const height = leaf * .07;
    for (const [x, z, y] of [[0, 0, 0], [-.18, .31, .06], [-.14, .55, .10], [0, .73, .03],
      [.14, .55, .10], [.18, .31, .06], [0, .35, .14]]) {
      vertex.set(x, y + height, z);
      positions.push(vertex.x * Math.cos(yaw) + vertex.z * Math.sin(yaw), vertex.y,
        vertex.z * Math.cos(yaw) - vertex.x * Math.sin(yaw));
    }
    for (let edge = 0; edge < 6; edge++) indices.push(first + edge, first + (edge + 1) % 6, first + 6);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
