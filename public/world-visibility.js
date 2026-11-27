import * as THREE from './vendor/three.module.js';

export function createSceneryVisibility(meshes) {
  const grid = new Map();
  const cell = value => Math.floor(value / 12);
  let maxHeight = -Infinity;
  let query = 0;
  const matrix = new THREE.Matrix4();
  for (const mesh of meshes) {
    mesh.geometry.computeBoundingBox();
    for (let index = 0; index < mesh.count; index++) {
      mesh.getMatrixAt(index, matrix);
      const box = mesh.geometry.boundingBox.clone().applyMatrix4(matrix).applyMatrix4(mesh.matrixWorld);
      if (box.max.y <= .55) continue;
      maxHeight = Math.max(maxHeight, box.max.y);
      const entry = { mesh, box, lastQuery: 0 };
      for (let x = cell(box.min.x); x <= cell(box.max.x); x++) {
        if (!grid.has(x)) grid.set(x, new Map());
        const column = grid.get(x);
        for (let z = cell(box.min.z); z <= cell(box.max.z); z++) {
          if (!column.has(z)) column.set(z, []);
          column.get(z).push(entry);
        }
      }
    }
  }
  const ray = new THREE.Ray();
  const hit = new THREE.Vector3();
  const focus = new THREE.Vector3();
  function isObscured(camera, player) {
    ray.origin.copy(camera);
    for (const height of [1.15, 2.95]) {
      focus.copy(player);
      focus.y += height;
      if (Math.min(camera.y, focus.y) > maxHeight) continue;
      ray.direction.subVectors(focus, camera);
      const distance = ray.direction.length();
      if (distance < .25) continue;
      ray.direction.divideScalar(distance);
      const limit = (distance - .15) ** 2;
      const stamp = ++query;
      for (let x = cell(Math.min(camera.x, focus.x)); x <= cell(Math.max(camera.x, focus.x)); x++) {
        const column = grid.get(x);
        if (!column) continue;
        for (let z = cell(Math.min(camera.z, focus.z)); z <= cell(Math.max(camera.z, focus.z)); z++) {
          const entries = column.get(z);
          if (!entries) continue;
          for (const entry of entries) {
            if (!entry.mesh.visible || entry.lastQuery === stamp) continue;
            entry.lastQuery = stamp;
            const { box } = entry;
            if (box.containsPoint(camera) || (ray.intersectBox(box, hit) && camera.distanceToSquared(hit) < limit)) return true;
          }
        }
      }
    }
    return false;
  }
  function keepCameraOutside(camera, target) {
    if (camera.y > maxHeight) return;
    ray.direction.subVectors(target, camera).normalize();
    const targetDistance = camera.distanceTo(target);
    let distance = 0;
    // A gate can have overlapping roof courses. Skip their combined volume in one direction.
    for (let pass = 0; pass < 12; pass++) {
      ray.origin.copy(camera).addScaledVector(ray.direction, distance);
      let next = distance;
      const entries = grid.get(cell(ray.origin.x))?.get(cell(ray.origin.z));
      for (const { mesh, box } of entries ?? []) {
        if (!mesh.visible || !box.containsPoint(ray.origin)) continue;
        const exit = ray.intersectBox(box, hit);
        if (exit) next = Math.max(next, distance + ray.origin.distanceTo(exit) + .16);
      }
      if (next === distance) {
        if (distance) camera.addScaledVector(ray.direction, distance);
        return;
      }
      if (next > targetDistance - .45) return;
      distance = next;
    }
  }
  return { isObscured, keepCameraOutside };
}

export function addOccludedAvatarSilhouette(model) {
  const ghosts = [];
  const opaqueParts = [];
  model.traverse(object => { if (object.isInstancedMesh || object.isSkinnedMesh) opaqueParts.push(object); });
  const material = new THREE.MeshBasicMaterial({
    color: '#fff0c9', transparent: true, opacity: .48, depthWrite: false, depthFunc: THREE.GreaterDepth,
    stencilWrite: true, stencilRef: 1, stencilFunc: THREE.NotEqualStencilFunc, stencilZPass: THREE.ReplaceStencilOp
  });
  for (const part of opaqueParts) {
    part.renderOrder = 1;
    Object.assign(part.material, { stencilWrite: true, stencilRef: 1, stencilZPass: THREE.ReplaceStencilOp });
    const silhouette = part.isSkinnedMesh ? new THREE.SkinnedMesh(part.geometry, material)
      : new THREE.InstancedMesh(part.geometry, material, part.count);
    if (part.isSkinnedMesh) {
      silhouette.bind(part.skeleton, part.bindMatrix);
      silhouette.boundingSphere = part.boundingSphere;
      silhouette.position.copy(part.position);
      silhouette.quaternion.copy(part.quaternion);
      silhouette.scale.copy(part.scale);
    } else silhouette.instanceMatrix.copy(part.instanceMatrix);
    silhouette.renderOrder = 2;
    silhouette.visible = false;
    silhouette.raycast = () => {};
    part.parent.add(silhouette);
    ghosts.push(silhouette);
  }
  return visible => { for (const silhouette of ghosts) silhouette.visible = visible; };
}
