import * as THREE from './vendor/three.module.js';
import { RIVER_Y } from './mountain-terrain.js';

export function createRiverReflection(river, waterfall) {
  const uniforms = {
    riverMirror: { value: null },
    riverProjection: { value: new THREE.Matrix4() },
    mirrorStrength: { value: 0 },
  };
  const camera = new THREE.OrthographicCamera();
  const worldUp = new THREE.Vector3();
  const eye = new THREE.Vector3();
  const facing = new THREE.Vector3();
  const clip = new THREE.Plane(new THREE.Vector3(0, 1, 0), -RIVER_Y - .015);
  const frustum = new THREE.Frustum();
  const projectionView = new THREE.Matrix4();
  let target, lastCapture = -Infinity;
  river.material.addEventListener('dispose', () => target?.dispose());

  function render(renderer, scene, source, now, enabled) {
    const { mirrorStrength, riverMirror, riverProjection } = uniforms;
    if (!enabled || !source.isOrthographicCamera || source.position.y <= RIVER_Y) {
      mirrorStrength.value = 0;
      return;
    }
    projectionView.multiplyMatrices(source.projectionMatrix, source.matrixWorldInverse);
    frustum.setFromProjectionMatrix(projectionView);
    if (!frustum.intersectsObject(river)) {
      mirrorStrength.value = 0;
      return;
    }
    // Refresh the small render target at most four times a second.
    if (now - lastCapture < 250) {
      mirrorStrength.value = 1;
      return;
    }
    target ??= new THREE.WebGLRenderTarget(320, 192);
    source.getWorldPosition(eye);
    source.getWorldDirection(facing);
    worldUp.setFromMatrixColumn(source.matrixWorld, 1);
    camera.position.set(eye.x, 2 * RIVER_Y - eye.y, eye.z);
    camera.up.set(worldUp.x, -worldUp.y, worldUp.z);
    camera.lookAt(camera.position.x + facing.x, camera.position.y - facing.y, camera.position.z + facing.z);
    camera.projectionMatrix.copy(source.projectionMatrix);
    camera.projectionMatrixInverse.copy(source.projectionMatrixInverse);
    camera.updateMatrixWorld();
    riverProjection.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);

    const previousTarget = renderer.getRenderTarget();
    const previousPlanes = renderer.clippingPlanes;
    const shadowUpdate = renderer.shadowMap.needsUpdate;
    const waterfallVisible = waterfall.visible;
    river.visible = waterfall.visible = false;
    renderer.shadowMap.needsUpdate = false;
    try {
      renderer.clippingPlanes = [...previousPlanes, clip];
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      riverMirror.value = target.texture;
      mirrorStrength.value = 1;
      lastCapture = now;
    } finally {
      renderer.setRenderTarget(previousTarget);
      renderer.clippingPlanes = previousPlanes;
      renderer.shadowMap.needsUpdate = shadowUpdate;
      river.visible = true;
      waterfall.visible = waterfallVisible;
    }
  }
  return { uniforms, render };
}
