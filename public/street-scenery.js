import * as THREE from './vendor/three.module.js';
import { buildTreeWood, createLeafSpray } from './tree-geometry.js';

const palettes = {
  spring: ['#6c854c', '#90a261', '#adb576'],
  summer: ['#4f6845', '#6e874b', '#889c5a'],
  autumn: ['#9f6937', '#bf863e', '#d5a64f'],
};

export function addStreetTree(root, { x, z, height }, groundY) {
  const tree = new THREE.Group();
  tree.name = 'market-ginkgo';
  tree.position.set(x, groundY, z);
  tree.scale.setScalar(height);
  const branch = (points, radius, endRadius) => ({
    curve: new THREE.CatmullRomCurve3(points.map(point => new THREE.Vector3(...point))),
    radius, endRadius,
  });
  const paths = [branch([[0, -.016, 0], [-.024, .22, .015], [.012, .52, 0], [-.015, .83, -.04]],
    .3 / height, .008)];
  const spread = .22;
  const clusters = [];
  for (let i = 0; i < 9; i++) {
    const angle = i * 2.4 + x;
    const radius = spread * (1 - .035 * i);
    const dx = Math.cos(angle) * radius, dz = Math.sin(angle) * radius;
    const y = .32 + i * .052;
    paths.push(branch([[0, y, -.01], [dx * .47, y + .03, dz * .47],
      [dx * .83, y + .14, dz * .83], [dx, y + .19, dz]], .016, .0027));
    clusters.push(new THREE.Vector3(dx, y + .19, dz));
  }
  const wood = buildTreeWood(paths);
  wood.name = 'ginkgo-wood';
  wood.castShadow = wood.receiveShadow = true;
  const foliage = new THREE.InstancedMesh(createLeafSpray(),
    new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), clusters.length * 20);
  foliage.name = 'ginkgo-leaves';
  foliage.castShadow = foliage.receiveShadow = true;
  const spray = new THREE.Object3D(), color = new THREE.Color();
  clusters.forEach((center, cluster) => {
    for (let i = 0; i < 20; i++) {
      const angle = i * 2.4 + cluster;
      const radius = .16 * Math.sqrt((i + .5) / 20);
      spray.position.set(center.x + Math.cos(angle) * radius,
        center.y + Math.sin(i * 2.26 + cluster) * .08, center.z + Math.sin(angle) * radius);
      spray.rotation.set(Math.sin(angle) * .8, angle, Math.cos(angle) * .8);
      spray.scale.setScalar(.095 + i % 4 * .018);
      spray.updateMatrix();
      foliage.setMatrixAt(i * clusters.length + cluster, spray.matrix);
    }
  });
  foliage.computeBoundingSphere();
  tree.add(wood, foliage);
  root.add(tree);

  function setSeason({ id }) {
    const palette = palettes[id];
    foliage.visible = Boolean(palette);
    if (!palette) return;
    for (let i = 0; i < foliage.instanceMatrix.count; i++) {
      foliage.setColorAt(i, color.set(palette[(i + Math.floor(i / clusters.length)) % palette.length]));
    }
    foliage.instanceColor.needsUpdate = true;
  }

  function updateDetail(camera, quality) {
    const distance = camera.distanceToSquared(tree.position);
    foliage.count = clusters.length * (quality === 'low' || distance > 52 ** 2 ? 8 : 20);
  }
  return { setSeason, updateDetail };
}

export function addStreetShop(put, prop, groundY) {
  const { x, z, width: w, depth: d, kind } = prop;
  const piece = (material, dx, y, dz, width, height, depth) =>
    put(material, x + dx, groundY + y, z + dz, width, height, depth);
  const stall = kind === 'market-stall';
  const eave = stall ? 2.35 : 3.15;
  piece('stone', 0, .095, 0, w, .19, d);
  for (const side of [-1, 1]) for (const front of [-1, 1]) {
    piece('trunk', side * (w / 2 - .16), eave / 2, front * (d / 2 - .15), .15, eave, .15);
  }
  for (const front of [-1, 1]) piece('trunk', 0, eave - .1, front * d * .43, w, .17, .17);
  piece('wood', 0, .58, d * .23, w * .83, .93, d * .30);
  piece('trunk', 0, 1.09, d * .23, w * .88, .13, d * .36);
  if (stall) {
    piece('sand', 0, eave + .06, 0, w + .42, .11, d + .48);
    piece('sand', 0, eave - .13, d / 2 + .2, w + .42, .29, .09);
    for (let i = -1; i <= 1; i++) {
      piece('sand', i * w * .24, 1.2, d * .23, .59, .13, .45);
      for (let j = -1; j <= 1; j++) {
        piece(i === 0 ? 'lacquer' : 'dirt', i * w * .24 + j * .13, 1.34, d * .23, .13, .14, .16);
      }
    }
  } else {
    piece('wall', 0, 1.64, -d * .45, w * .93, 2.96, .17);
    for (const side of [-1, 1]) {
      piece('wall', side * w * .46, 1.62, -.33, .15, 2.96, d * .72);
    }
    for (const y of [1.2, 1.75, 2.3]) {
      piece('wood', 0, y, -d * .33, w * .84, .11, .38);
      for (let i = -3; i <= 3; i++) {
        piece(i % 2 ? 'sand' : 'lacquer', i * .54, y + .15, -d * .29, .3, .23, .23);
      }
    }
    piece('eaves', 0, eave, 0, w + 1.35, 1.35, d + 1.25);
    piece('slate', 0, eave + .95, 0, w, .11, .18);
    piece('lacquer', 0, 2.75, d / 2, 1.3, .38, .12);
  }
}
