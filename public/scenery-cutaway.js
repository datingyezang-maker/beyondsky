import * as THREE from './vendor/three.module.js';

export function createSceneryCutaway(meshes) {
  const candidates = [];
  const matrix = new THREE.Matrix4();
  for (const mesh of meshes) {
    mesh.geometry.computeBoundingBox();
    const localBounds = mesh.geometry.boundingBox;
    if (mesh.isInstancedMesh) {
      for (let index = 0; index < mesh.count; index++) {
        mesh.getMatrixAt(index, matrix);
        const bounds = localBounds.clone().applyMatrix4(matrix).applyMatrix4(mesh.matrixWorld);
        if (bounds.max.y < 1.4) continue;
        candidates.push({ mesh, index, bounds, original: matrix.clone(), hidden: false });
      }
    } else {
      candidates.push({ mesh, bounds: localBounds.clone().applyMatrix4(mesh.matrixWorld), hidden: false });
    }
  }

  const ray = new THREE.Ray();
  const intersection = new THREE.Vector3();
  const collapsed = new THREE.Matrix4().makeScale(0, 0, 0);
  const previousCamera = new THREE.Vector3(Infinity, 0, 0);
  const previousFocus = new THREE.Vector3(Infinity, 0, 0);
  function setHidden(candidate, hidden) {
    if (hidden === candidate.hidden) return;
    const { mesh, index, original } = candidate;
    candidate.hidden = hidden;
    if (original) {
      mesh.setMatrixAt(index, hidden ? collapsed : original);
      mesh.instanceMatrix.needsUpdate = true;
    } else mesh.visible = !hidden;
  }
  return (camera, focus) => {
    if (camera.distanceToSquared(previousCamera) < .0001 && focus.distanceToSquared(previousFocus) < .0001) return;
    previousCamera.copy(camera);
    previousFocus.copy(focus);
    ray.origin.copy(camera);
    ray.direction.subVectors(focus, camera);
    const distance = ray.direction.length();
    if (distance > 0) ray.direction.divideScalar(distance);
    const obstructs = ({ bounds }) => distance > .2 && (bounds.containsPoint(camera)
      || Boolean(ray.intersectBox(bounds, intersection) && intersection.distanceToSquared(camera) < (distance - .16) ** 2));
    for (const candidate of candidates) setHidden(candidate, obstructs(candidate));
  };
}
