import * as THREE from './vendor/three.module.js';
import { RoundedBoxGeometry } from './vendor/addons/geometries/RoundedBoxGeometry.js';
import { addAnimalHead, animalCoats, normalizeAvatarSpecies } from './animal-resident.js';

export const CHIBI_MOUTH = Object.freeze({ x: 0, y: -.18, z: .355 });

export function createChibiGeometry() {
  const cloth = new THREE.CylinderGeometry(.37, .5, 1, 12, 4);
  const points = cloth.getAttribute('position');
  for (let i = 0; i < points.count; i++) {
    const x = points.getX(i), y = points.getY(i), z = points.getZ(i);
    const taper = 1 + .09 * Math.cos(Math.atan2(z, x) * 6) * (.5 - y);
    points.setXYZ(i, x * taper, y, z * taper);
  }
  cloth.computeVertexNormals();
  const skirt = cloth.clone().scale(.344, .587, .392).translate(0, -.277, .019);
  const skirtPoints = skirt.getAttribute('position');
  const indices = [], weights = [];
  for (let i = 0; i < skirtPoints.count; i++) {
    const kneeWeight = 1 - THREE.MathUtils.smoothstep(skirtPoints.getY(i), -.46, -.23);
    indices.push(0, 1, 0, 0);
    weights.push(1 - kneeWeight, kneeWeight, 0, 0);
  }
  skirt.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(indices, 4));
  skirt.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weights, 4));
  return {
    oval: new THREE.SphereGeometry(.5, 12, 8),
    soft: new RoundedBoxGeometry(1, 1, 1, 2, .31),
    ear: new THREE.ConeGeometry(.5, 1, 7),
    cloth, skirt
  };
}

export function createChibiCharacter(a = {}, shapes = createChibiGeometry()) {
  const root = new THREE.Group();
  const color = value => new THREE.Color(value);
  const animal = animalCoats[normalizeAvatarSpecies(a.species)];
  const skin = color(animal?.fur ?? (a.skin || '#f7d6bd'));
  const hair = color(a.hair || '#504237');
  const cloth = color(a.outfit || '#709d99');
  const cream = color('#f7ead5'), ink = color('#282825'), rose = color('#e29b83');
  const clothShade = cloth.clone().lerp(ink, .28);
  const lining = cloth.clone().lerp(cream, .23);
  const hairShade = hair.clone().lerp(ink, .23);
  const hairLight = hair.clone().lerp(cream, .42);
  const parts = new Map();
  function piece(group, tint, x, y, z, w, h, d, shape = 'soft', tilt = 0) {
    if (!parts.has(group)) parts.set(group, new Map());
    const batches = parts.get(group);
    if (!batches.has(shape)) batches.set(shape, []);
    batches.get(shape).push({ tint, x, y, z, w, h, d, tilt });
  }
  const legs = [], knees = [], arms = [];
  const skirtMaterial = new THREE.MeshLambertMaterial({ color: cloth });
  for (const side of [-1, 1]) {
    const leg = new THREE.Group();
    leg.position.set(side * .158, .84, 0);
    root.add(leg);
    legs.push(leg);
    piece(leg, color('#363c3b'), 0, -.166, 0, .185, .32, .219);
    const hip = new THREE.Bone(), knee = new THREE.Bone();
    hip.name = 'robe-hip';
    knee.name = 'robe-knee';
    knee.position.y = -.31;
    hip.add(knee);
    knees.push(knee);
    const hem = new THREE.SkinnedMesh(shapes.skirt, skirtMaterial);
    hem.name = 'skinned-robe-panel';
    hem.add(hip);
    hem.bind(new THREE.Skeleton([hip, knee]));
    hem.computeBoundingSphere();
    hem.boundingSphere.radius += .22;
    hem.receiveShadow = true;
    leg.add(hem);

    piece(knee, color('#363c3b'), 0, -.204, 0, .174, .41, .202);
    piece(knee, color('#614a3e'), 0, -.437, .068, .257, .148, .39);
    piece(knee, color('#ad7751'), 0, -.403, .119, .228, .075, .282);

    const arm = new THREE.Group();
    arm.position.set(side * .366, 1.54, 0);
    root.add(arm);
    arms.push(arm);
    piece(arm, cloth, side * .008, -.195, 0, .355, .47, .405, 'cloth', side * .12);
    piece(arm, lining, side * .012, -.414, .005, .285, .058, .343);
    piece(arm, skin, side * .01, -.497, .024, .165, .175, .207);
  }
  const coffeeCup = new THREE.Group();
  coffeeCup.position.set(-.11, -.53, .08);
  coffeeCup.visible = false;
  arms[1].add(coffeeCup);
  piece(coffeeCup, cream, 0, .09, 0, .24, .29, .24);
  piece(coffeeCup, color('#ad7646'), 0, .075, 0, .25, .11, .25);
  piece(coffeeCup, cream, 0, .232, 0, .27, .04, .27);
  piece(coffeeCup, color('#603b25'), 0, .251, 0, .20, .012, .20);
  piece(root, clothShade, 0, .88, 0, .645, .27, .454, 'cloth');
  piece(root, cloth, 0, 1.19, 0, .713, .69, .462);
  piece(root, clothShade, 0, .969, 0, .663, .112, .482);
  piece(root, lining, 0, .968, .241, .104, .093, .043);
  piece(root, cream, -.071, 1.407, .225, .062, .33, .045, 'soft', .57);
  piece(root, cream, .088, 1.362, .226, .063, .41, .045, 'soft', -.58);
  piece(root, clothShade, .095, 1.15, .239, .04, .262, .032, 'soft', .40);
  piece(root, skin, 0, 1.55, 0, .29, .21, .29);

  const head = new THREE.Group();
  head.position.y = 1.91;
  head.scale.set(.66, .76, .75);
  root.add(head);
  let tail;
  if (animal) {
    head.name = `${a.species}-resident-head`;
    addAnimalHead(piece, head, a.species, animal, color);
    tail = new THREE.Group();
    tail.name = `${a.species}-resident-tail`;
    tail.position.set(0, .88, -.19);
    root.add(tail);
    if (a.species === 'fox') {
      piece(tail, skin, 0, .06, -.30, .30, .29, .65, 'oval');
      piece(tail, color(animal.cream), 0, .075, -.58, .23, .23, .30, 'oval');
    } else {
      piece(tail, color(animal.cream), 0, 0, -.115, .24, .24, .28, 'oval');
    }
  } else {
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
      piece(head, ink, side * .157, -.036, .343, .069, .074, .026, 'oval');
      piece(head, cream, side * .157 - .015, -.018, .357, .020, .021, .010, 'oval');
      piece(head, rose, side * .27, -.128, .288, .069, .028, .017, 'oval');
    }
    piece(head, skin, 0, -.105, .357, .084, .111, .074, 'oval');
    piece(head, color('#9c5549'), CHIBI_MOUTH.x, CHIBI_MOUTH.y, CHIBI_MOUTH.z, .069, .020, .016, 'oval');
    if (a.accessory === 'glasses') {
      for (const side of [-1, 1]) {
        for (const y of [-.116, .046]) piece(head, ink, side * .159, y, .386, .236, .03, .032, 'soft');
        for (const offset of [-.102, .102]) piece(head, ink, side * .159 + offset, -.035, .386, .031, .141, .033, 'soft');
        piece(head, ink, side * .309, -.018, .302, .11, .031, .14, 'soft');
      }
      piece(head, ink, 0, -.031, .388, .105, .028, .03, 'soft');
    }
    if (a.accessory === 'flower') {
      for (const [x, y] of [[-.051, 0], [.051, 0], [0, -.052], [0, .052]]) {
        piece(head, color('#edafbf'), .319 + x, .245 + y, .307, .087, .086, .054, 'oval');
      }
      piece(head, color('#edc16a'), .319, .245, .341, .064, .064, .028, 'soft');
    }
  }

  const material = new THREE.MeshLambertMaterial();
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
  root.userData = { arms, legs, knees, head, tail, coffeeCup, appearance: JSON.stringify(a) };
  return root;
}

export function poseCharacter(model, action, walking, time, seated = action === 'sit') {
  const { arms, legs, knees, tail, coffeeCup } = model.userData;
  legs.forEach((leg, index) => {
    const stride = Math.sin(time * 9 + index * Math.PI);
    leg.rotation.x = seated ? -Math.PI / 2 : walking ? stride * .55 : 0;
    knees[index].rotation.x = seated ? .59 : walking ? Math.max(0, -stride) * .47 : 0;
  });
  arms.forEach((arm, index) => {
    arm.rotation.set(walking ? Math.sin(time * 9 + index * Math.PI) * -.4 : 0, 0, 0);
  });
  if (tail) tail.rotation.set(seated ? -.9 : .15, Math.sin(time * 3.6) * (walking ? .33 : .12), 0);
  const gestureArm = arms[1];
  coffeeCup.visible = !walking && action === 'tea';
  if (action === 'wave') {
    gestureArm.rotation.set(-.95 + Math.sin(time * 7) * .36, 0, .16);
  }
  if (coffeeCup.visible) {
    const sip = Math.max(0, Math.cos(time * 1.5));
    gestureArm.rotation.set(-.92 - sip * .55, 0, -.32 - sip * .20);
    coffeeCup.quaternion.copy(gestureArm.quaternion).invert();
    coffeeCup.rotateX(-.18 * sip);
  }
  model.position.y = seated ? -.48 : .04 + (walking ? Math.abs(Math.sin(time * 9)) * .025 : 0);
}
