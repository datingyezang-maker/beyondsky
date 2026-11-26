import * as THREE from './vendor/three.module.js';
import { RoundedBoxGeometry } from './vendor/addons/geometries/RoundedBoxGeometry.js';
export const CHIBI_MOUTH = Object.freeze({ x: 0, y: -.18, z: .355 });

export function createChibiGeometry() {
  return {
    oval: new THREE.SphereGeometry(.5, 12, 8),
    soft: new RoundedBoxGeometry(1, 1, 1, 2, .31),
    pixel: new THREE.BoxGeometry()
  };
}

export function createChibiCharacter(a = {}, shapes = createChibiGeometry()) {
  const root = new THREE.Group();
  const color = value => new THREE.Color(value);
  const skin = color(a.skin || '#f7d6bd');
  const hair = color(a.hair || '#504237');
  const cloth = color(a.outfit || '#709d99');
  const cream = color('#f7ead5'), ink = color('#282825'), rose = color('#e29b83');
  const clothShade = cloth.clone().lerp(ink, .28);
  const hairShade = hair.clone().lerp(ink, .23);
  const hairLight = hair.clone().lerp(cream, .42);
  const parts = new Map();
  function piece(group, tint, x, y, z, w, h, d, shape = 'soft', tilt = 0) {
    if (!parts.has(group)) parts.set(group, new Map());
    const batches = parts.get(group);
    if (!batches.has(shape)) batches.set(shape, []);
    batches.get(shape).push({ tint, x, y, z, w, h, d, tilt });
  }
  const legs = [], arms = [];
  for (const side of [-1, 1]) {
    const leg = new THREE.Group();
    leg.position.set(side * .158, .84, 0);
    root.add(leg);
    legs.push(leg);
    piece(leg, color('#39474d'), 0, -.29, 0, .292, .59, .33);
    piece(leg, color('#614a3e'), 0, -.747, .068, .313, .185, .43);
    piece(leg, color('#ad7751'), 0, -.713, .119, .281, .113, .306);

    const arm = new THREE.Group();
    arm.position.set(side * .409, 1.54, 0);
    root.add(arm);
    arms.push(arm);
    piece(arm, cloth, side * .008, -.195, 0, .265, .463, .335, 'soft', side * .12);
    piece(arm, clothShade, side * .012, -.386, .003, .245, .12, .315);
    piece(arm, skin, side * .01, -.497, .024, .225, .208, .273);
  }
  const coffeeCup = new THREE.Group();
  coffeeCup.position.set(-.11, -.53, .08);
  coffeeCup.visible = false;
  arms[1].add(coffeeCup);
  piece(coffeeCup, cream, 0, .09, 0, .24, .29, .24);
  piece(coffeeCup, color('#ad7646'), 0, .075, 0, .25, .11, .25);
  piece(coffeeCup, cream, 0, .232, 0, .27, .04, .27);
  piece(coffeeCup, color('#603b25'), 0, .251, 0, .20, .012, .20);
  piece(root, clothShade, 0, .88, 0, .64, .27, .47);
  piece(root, cloth, 0, 1.17, 0, .722, .734, .473);
  piece(root, cream, 0, .922, .212, .598, .075, .053);
  piece(root, cream, 0, 1.466, .198, .246, .16, .068);
  piece(root, skin, 0, 1.55, 0, .29, .21, .29);

  const head = new THREE.Group();
  head.position.y = 1.96;
  root.add(head);
  piece(head, hairShade, 0, .059, -.143, .965, .774, .663, 'oval');
  piece(head, skin, 0, -.062, .038, .887, .697, .647, 'oval');
  piece(head, hair, -.02, .218, -.08, .96, .47, .753, 'oval', -.06);
  piece(head, hair, -.242, .133, .17, .446, .265, .414, 'oval', .57);
  piece(head, hair, .048, .199, .153, .485, .24, .42, 'oval', .48);
  piece(head, hair, .266, .122, .147, .34, .234, .366, 'oval', -.56);
  piece(head, hairLight, -.201, .276, .251, .354, .084, .146, 'oval', .36);
  piece(head, hairLight, .12, .309, .235, .217, .071, .143, 'oval', -.13);
  for (const side of [-1, 1]) {
    piece(head, skin, side * .432, -.125, .033, .158, .213, .201, 'oval');
    if (a.style !== 'short') {
      const long = a.style === 'long';
      piece(head, hairShade, side * .36, long ? -.27 : -.056, -.14, .245, long ? .92 : .51, .485, 'oval', side * .13);
    }
    piece(head, ink, side * .157, -.04, .343, .076, .102, .032, 'pixel');
    piece(head, cream, side * .157 - .015, -.019, .362, .023, .028, .009, 'pixel');
    piece(head, rose, side * .27, -.144, .288, .083, .042, .017, 'pixel');
  }
  piece(head, color('#9c5549'), CHIBI_MOUTH.x, CHIBI_MOUTH.y, CHIBI_MOUTH.z, .076, .022, .014, 'pixel');
  if (a.accessory === 'glasses') {
    for (const side of [-1, 1]) {
      for (const y of [-.116, .046]) piece(head, ink, side * .159, y, .386, .236, .03, .032, 'pixel');
      for (const offset of [-.102, .102]) piece(head, ink, side * .159 + offset, -.035, .386, .031, .141, .033, 'pixel');
      piece(head, ink, side * .309, -.018, .302, .11, .031, .14, 'pixel');
    }
    piece(head, ink, 0, -.031, .388, .105, .028, .03, 'pixel');
  }
  if (a.accessory === 'flower') {
    for (const [x, y] of [[-.051, 0], [.051, 0], [0, -.052], [0, .052]]) {
      piece(head, color('#edafbf'), .319 + x, .245 + y, .307, .087, .086, .054, 'oval');
    }
    piece(head, color('#edc16a'), .319, .245, .341, .064, .064, .028, 'pixel');
  }

  const material = new THREE.MeshLambertMaterial({ flatShading: true });
  const matrix = new THREE.Matrix4(), rotation = new THREE.Quaternion(), position = new THREE.Vector3();
  const size = new THREE.Vector3(), axis = new THREE.Vector3(0, 0, 1);
  for (const [group, batches] of parts) {
    for (const [shape, pieces] of batches) {
      const mesh = new THREE.InstancedMesh(shapes[shape], material, pieces.length);
      pieces.forEach(({ tint, x, y, z, w, h, d, tilt }, index) => {
        matrix.compose(position.set(x, y, z), rotation.setFromAxisAngle(axis, tilt), size.set(w, h, d));
        mesh.setMatrixAt(index, matrix);
        mesh.setColorAt(index, tint);
      });
      mesh.computeBoundingSphere();
      mesh.receiveShadow = true;
      group.add(mesh);
    }
  }
  root.userData = { arms, legs, head, coffeeCup, appearance: JSON.stringify(a) };
  return root;
}

export function poseCharacter(model, action, walking, time) {
  const { arms, legs, coffeeCup } = model.userData;
  legs.forEach((leg, index) => {
    leg.rotation.x = action === 'sit' ? -Math.PI / 2 : walking ? Math.sin(time * 9 + index * Math.PI) * .55 : 0;
  });
  arms.forEach((arm, index) => {
    arm.rotation.set(walking ? Math.sin(time * 9 + index * Math.PI) * -.4 : 0, 0, 0);
  });
  const gestureArm = arms[1];
  coffeeCup.visible = !walking && action === 'tea';
  if (!walking && action === 'wave') {
    gestureArm.rotation.set(-.95 + Math.sin(time * 7) * .36, 0, .16);
  }
  if (coffeeCup.visible) {
    const sip = Math.max(0, Math.cos(time * 1.5));
    gestureArm.rotation.set(-.92 - sip * .55, 0, -.32 - sip * .20);
    coffeeCup.quaternion.copy(gestureArm.quaternion).invert();
    coffeeCup.rotateX(-.18 * sip);
  }
  model.position.y = action === 'sit' ? -.48 : .04 + (walking ? Math.abs(Math.sin(time * 9)) * .025 : 0);
}
