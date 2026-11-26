import * as THREE from './vendor/three.module.js';
import { WISH_GROVE } from './wish-grove.js';
import { createEaveGeometry } from './garden-forms.js';
import { buildTreeWood, createLeafSpray } from './tree-geometry.js';

export function buildWishLandscape(initialSeason) {
  const root = new THREE.Group();
  const cube = new THREE.BoxGeometry();
  const blockMaterial = new THREE.MeshLambertMaterial({ color: '#ffffff', flatShading: true });
  const matrix = new THREE.Matrix4();
  const color = new THREE.Color();
  const pieces = [], blossoms = [];
  const block = (tint, x, y, z, w, h, d) => pieces.push({ tint, x, y, z, w, h, d });
  const { tree } = WISH_GROVE;
  const canopyColors = {
    spring: ['#d36e98', '#eb95b2', '#f5afc6', '#ffc9d5', '#f7dbe2'],
    summer: ['#557049', '#627e50', '#758d55', '#8c9c5e', '#adb375'],
    autumn: ['#956039', '#ac7542', '#c08b48', '#cda159', '#d8b16a'],
  };
  const tags = ['#ad3448', '#e25a69', '#ca5f83', '#f6bd64', '#fff0d0'];
  const fraction = value => value - Math.floor(value);
  const woodPaths = [];
  function branch(from, to, radius, endRadius, bend = .3) {
    const knee = from.clone().lerp(to, .43);
    knee.y -= bend;
    const shoulder = from.clone().lerp(to, .76);
    shoulder.y += bend * .35;
    const curve = new THREE.CatmullRomCurve3([from, knee, shoulder, to]);
    woodPaths.push({ curve, radius, endRadius });
    return curve;
  }
  block('#84936f', 0, -.31, -2.5, 36, .60, 41);
  block('#5d6862', 0, -1.46, -2.5, 36, 1.7, 41);
  for (let z = 16; z >= -3; z -= 1.6) {
    block('#d4c1ab', 0, .014, z, 4.1, .026, 1.5);
  }
  const plaza = new THREE.Mesh(new THREE.RingGeometry(3.65, 4.8, 20).rotateX(-Math.PI / 2),
    new THREE.MeshLambertMaterial({ color: '#b69b98' }));
  plaza.position.set(tree.x, .012, tree.z);
  root.add(plaza);
  for (const x of [-3, 3]) {
    block('#79575d', x, 1.85, 12, .52, 3.7, .52);
    block('#c5ae98', x, .22, 12, .88, .44, .88);
    block('#79575d', x * .8, 3.25, 12, 1.4, .12, .15);
    block('#ffd697', x * .6, 2.91, 12, .54, .65, .54);
  }
  block('#79575d', 0, 3.7, 12, 7.4, .36, .62);
  const gateRoof = new THREE.Mesh(createEaveGeometry(), new THREE.MeshLambertMaterial({ color: '#506c65', flatShading: true }));
  gateRoof.position.set(0, 3.94, 12);
  gateRoof.scale.set(8.2, 1.43, 2.4);
  root.add(gateRoof);
  for (let i = 0; i < 112; i++) {
    const x = -16.5 + 33 * fraction(i * .618), z = -21 + 38 * fraction(i * .412);
    if (Math.abs(x) < 2.4 || Math.hypot(x, z - tree.z) < 4.9) continue;
    block(i % 3 ? '#cd9aab' : '#95a17b', x, .10, z, .2 + i % 4 * .09, .17, .32);
  }
  woodPaths.push({
    curve: new THREE.CatmullRomCurve3([[0, -.3, 0], [-.28, 2.5, .25], [-.5, 6, 0], [.13, 8.6, -.24], [.65, 12.5, -.6]]
      .map(([x, y, z]) => new THREE.Vector3(x + tree.x, y, z + tree.z))),
    radius: 1.34, endRadius: .09,
  });
  for (let i = 0; i < 7; i++) {
    const angle = i * 2.4;
    branch(new THREE.Vector3(tree.x, 1.2, tree.z),
      new THREE.Vector3(tree.x + Math.cos(angle) * 2.6, -.06, tree.z + Math.sin(angle) * 2.6), .59, .04, -.12);
  }
  const boughs = [];
  for (let i = 0; i < 11; i++) {
    const angle = i * Math.PI * 2 / 11;
    const dx = Math.cos(angle), dz = Math.sin(angle);
    const length = 5.6 + i % 3 * 1.05;
    const y = 5.6 + i % 4 * .94;
    const from = new THREE.Vector3(-.3, y, tree.z);
    const tip = new THREE.Vector3(dx * length, y + 2.5, tree.z + dz * length);
    const curve = branch(from, tip, .5 + (i % 3) * .06, .065, .68);
    for (const side of [-1, 1]) {
      const join = curve.getPointAt(.65);
      const twig = tip.clone().add(new THREE.Vector3(-dz * side * 1.65, .85, dx * side * 1.65));
      branch(join, twig, .16, .025);
    }
    boughs.push(curve);
    for (let j = 0; j < 12; j++) {
      const u = fraction(j * .618 + i * .13) - .5;
      const v = fraction(j * .754 + i * .26) - .5;
      const size = 1.85 + (j % 5) * .32;
      blossoms.push({ shade: i + j, x: tip.x + u * 4.4,
        y: tip.y + 1.75 + Math.cos(j * 2.7) * 1.28,
        z: tip.z + v * 4.1, w: size, h: 1.12 + (j % 4) * .32, d: size * .95 });
    }
  }
  for (let i = 0; i < 27; i++) {
    const angle = i * 2.4, radius = (i % 6) * .62;
    blossoms.push({ shade: i, x: Math.cos(angle) * radius, y: 12.4 + Math.cos(i) * 1.7,
      z: tree.z + Math.sin(angle) * radius, w: 2.35, h: 1.65, d: 2.23 });
  }
  const scenery = new THREE.InstancedMesh(cube, blockMaterial, pieces.length);
  pieces.forEach(({ tint, x, y, z, w, h, d }, index) => {
    scenery.setMatrixAt(index, matrix.makeScale(w, h, d).setPosition(x, y, z));
    scenery.setColorAt(index, color.set(tint));
  });
  const spraysPerCluster = 16;
  const foliage = new THREE.MeshLambertMaterial({ color: '#ffffff', side: THREE.DoubleSide });
  const canopy = new THREE.InstancedMesh(createLeafSpray(), foliage, blossoms.length * spraysPerCluster);
  canopy.name = 'wish-canopy';
  const spray = new THREE.Object3D();
  blossoms.forEach(({ x, y, z, w, h, d }, cluster) => {
    for (let i = 0; i < spraysPerCluster; i++) {
      const angle = i * 2.4 + cluster;
      const distance = Math.sqrt(fraction(i * .618 + cluster * .37));
      spray.position.set(x + Math.cos(angle) * distance * w * .54,
        y + (fraction(i * .754 + cluster * .13) - .5) * h,
        z + Math.sin(angle) * distance * d * .54);
      spray.rotation.set(Math.cos(angle) * .47, angle, Math.sin(angle) * .58);
      spray.scale.setScalar(.68 + .52 * fraction(i * .42 + cluster * .32));
      spray.updateMatrix();
      canopy.setMatrixAt(i * blossoms.length + cluster, spray.matrix);
    }
  });
  canopy.computeBoundingSphere();
  root.add(scenery, buildTreeWood(woodPaths), canopy);

  function setSeason(season) {
    const palette = canopyColors[season.id];
    canopy.visible = Boolean(palette);
    if (!palette) return;
    blossoms.forEach(({ shade }, cluster) => {
      for (let i = 0; i < spraysPerCluster; i++) {
        canopy.setColorAt(i * blossoms.length + cluster, color.set(palette[(shade + i) % palette.length]));
      }
    });
    canopy.instanceColor.needsUpdate = true;
  }
  setSeason(initialSeason ?? { id: 'spring' });

  let ornaments, distantTags, capacity = 0, previousCount = 0, distant = false;
  const anchor = new THREE.Vector3();
  const ornamentBounds = new THREE.Box3();
  for (const curve of boughs) for (const point of curve.points) ornamentBounds.expandByPoint(point);
  ornamentBounds.min.add(new THREE.Vector3(-.2, -2.7, -.1));
  ornamentBounds.max.add(new THREE.Vector3(.2, 0, .1));
  const ornamentSphere = ornamentBounds.getBoundingSphere(new THREE.Sphere());
  function setWishCount(count) {
    if (count === previousCount) return;
    if (count > capacity) {
      capacity = Math.max(32, 2 ** Math.ceil(Math.log2(count)));
      if (ornaments) {
        root.remove(ornaments, distantTags);
        ornaments.dispose();
        distantTags.dispose();
      }
      ornaments = new THREE.InstancedMesh(cube, blockMaterial, capacity * 3);
      ornaments.name = 'wish-ornaments';
      distantTags = new THREE.InstancedMesh(cube, blockMaterial, capacity);
      distantTags.name = 'distant-wish-tags';
      for (const batch of [ornaments, distantTags]) {
        batch.boundingSphere = ornamentSphere;
        batch.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      }
      ornaments.visible = !distant;
      distantTags.visible = distant;
      root.add(ornaments, distantTags);
      previousCount = 0;
    }
    for (let i = previousCount; i < count; i++) {
      const bough = boughs[i % boughs.length];
      const along = .42 + .52 * fraction(Math.floor(i / boughs.length) * .618 + i * .137);
      bough.getPointAt(along, anchor);
      const length = .48 + fraction(i * .381) * 1.5;
      const cordEnd = anchor.y - length;
      ornaments.setMatrixAt(i * 3, matrix.makeScale(.035, length, .035).setPosition(anchor.x, anchor.y - length / 2, anchor.z));
      ornaments.setColorAt(i * 3, color.set('#b66560'));
      ornaments.setMatrixAt(i * 3 + 1, matrix.makeScale(.35, .68, .075).setPosition(anchor.x, cordEnd - .32, anchor.z));
      distantTags.setMatrixAt(i, matrix);
      color.set(tags[i % tags.length]);
      ornaments.setColorAt(i * 3 + 1, color);
      distantTags.setColorAt(i, color);
      ornaments.setMatrixAt(i * 3 + 2, matrix.makeScale(.23, .026, .082).setPosition(anchor.x, cordEnd - .49, anchor.z));
      ornaments.setColorAt(i * 3 + 2, color.set('#fff1ba'));
    }
    for (const [batch, perWish] of [[ornaments, 3], [distantTags, 1]]) {
      batch.count = count * perWish;
      if (count <= previousCount) continue;
      if (!previousCount) batch.instanceColor.setUsage(THREE.DynamicDrawUsage);
      for (const attribute of [batch.instanceMatrix, batch.instanceColor]) {
        const stride = perWish * attribute.itemSize;
        attribute.addUpdateRange(previousCount * stride, (count - previousCount) * stride);
        attribute.needsUpdate = true;
      }
    }
    previousCount = count;
  }
  const treeCenter = new THREE.Vector3(tree.x ?? 0, 10, tree.z);
  function updateDetail(camera, quality) {
    const switchDistance = quality === 'low' ? 23 : quality === 'medium' ? 33 : 48;
    const limit = switchDistance + (distant ? -3 : 3);
    distant = camera.distanceToSquared(treeCenter) > limit * limit;
    const layers = distant || quality === 'low' ? 8 : quality === 'medium' ? 12 : spraysPerCluster;
    canopy.count = layers * blossoms.length;
    if (!ornaments) return;
    ornaments.visible = !distant;
    distantTags.visible = distant;
  }
  return {
    root, setWishCount, updateDetail, setSeason, occluders: [], clouds: [], water: [],
    landmarks: [
      { type: 'wish-tree', name: '许愿树', x: 0, y: 7.5, z: -1 },
      { type: 'wish-exit', name: '返回主世界', x: 0, y: 4.55, z: 12 }
    ]
  };
}
