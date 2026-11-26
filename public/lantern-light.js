import * as THREE from './vendor/three.module.js';

export function buildLanternPools(locations) {
  const size = 32;
  const pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const radius = Math.hypot((x + .5) / size * 2 - 1, (y + .5) / size * 2 - 1);
    const index = (y * size + x) * 4;
    pixels.set([255, 181, 98, Math.round(255 * Math.max(0, 1 - radius) ** 2)], index);
  }
  const map = new THREE.DataTexture(pixels, size, size);
  map.colorSpace = THREE.SRGBColorSpace;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  const geometry = new THREE.PlaneGeometry(6, 6).rotateX(-Math.PI / 2);
  const material = new THREE.MeshBasicMaterial({
    map, transparent: true, opacity: .95, depthWrite: false,
    blending: THREE.AdditiveBlending, toneMapped: false
  });
  const pools = new THREE.InstancedMesh(geometry, material, locations.length);
  const matrix = new THREE.Matrix4();
  locations.forEach(({ x, z }, index) => {
    pools.setMatrixAt(index, matrix.makeTranslation(x, .045, z));
  });
  pools.computeBoundingSphere();
  pools.visible = false;
  return pools;
}
