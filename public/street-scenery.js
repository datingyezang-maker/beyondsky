import * as THREE from './vendor/three.module.js';
import { mergeGeometries } from './vendor/addons/utils/BufferGeometryUtils.js';
import { buildTreeWood, createLeafSpray } from './tree-geometry.js';
import { terrainHeight } from './world-layout.js';
import { trailDistance } from './mountain-terrain.js';
import { walkable } from './navigation.js';

const palettes = {
  spring: ['#6c854c', '#90a261', '#adb576'],
  summer: ['#4f6845', '#6e874b', '#889c5a'],
  autumn: ['#9f6937', '#bf863e', '#d5a64f'],
};

export function addMarketGrass(root, breeze) {
  const positions = [], indices = [], colors = [];
  for (let blade = 0; blade < 4; blade++) {
    const offset = positions.length / 3;
    const heading = blade * 2.4, x = Math.cos(heading), z = Math.sin(heading);
    const height = .62 + blade % 3 * .14;
    positions.push(x * .05 - z * .07, 0, z * .05 + x * .07,
      x * .05 + z * .07, 0, z * .05 - x * .07,
      x * .16 - z * .041, height * .58, z * .16 + x * .041,
      x * .16 + z * .041, height * .58, z * .16 - x * .041,
      x * .29, height, z * .29);
    indices.push(offset, offset + 2, offset + 1, offset + 1, offset + 2, offset + 3, offset + 2, offset + 4, offset + 3);
    for (const tint of [.74, .76, .88, .92, 1]) colors.push(tint, tint, tint * .97);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const patches = [[-36, -11, 3.8], [-39, -20, 3.6], [-34, -29, 3.6], [-23, -28, 3.8], [-21, -19, 3.6]];
  const placements = [];
  for (let i = 0; i < 66; i++) for (const [patch, [cx, cz, radius]] of patches.entries()) {
    const angle = i * 2.4 + patch * 1.7;
    const spread = radius * Math.sqrt((i + .4) / 66);
    const x = cx + Math.cos(angle) * spread;
    const z = cz + Math.sin(angle) * spread * .67;
    if (!walkable(x, z) || trailDistance(x, z) < .4) continue;
    const y = terrainHeight(x, z);
    if (y < -.16) continue;
    placements.push({x, y, z, angle, scale: .32 + .21 * (.5 + .5 * Math.sin(i * 11 + patch))});
  }
  const material = new THREE.MeshLambertMaterial({side: THREE.DoubleSide, vertexColors: true});
  material.onBeforeCompile = shader => {
    shader.uniforms.meadowWind = breeze;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform float meadowWind;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        transformed.x += sin(meadowWind * 2.4 + instanceMatrix[3].x * .83 + instanceMatrix[3].z * .69)
          * position.y * position.y * .17;`);
  };
  const mesh = new THREE.InstancedMesh(geometry, material, placements.length);
  mesh.name = 'market-meadow';
  const transform = new THREE.Object3D(), tint = new THREE.Color(), tips = new THREE.Color('#d9e2aa');
  placements.forEach(({x, y, z, angle, scale}, index) => {
    transform.position.set(x, y - .018, z);
    transform.rotation.y = angle;
    transform.scale.setScalar(scale);
    transform.updateMatrix();
    mesh.setMatrixAt(index, transform.matrix);
  });
  mesh.computeBoundingSphere();
  mesh.receiveShadow = true;
  root.add(mesh);
  return {
    setSeason({ id }) {
      const palette = palettes[id];
      mesh.visible = Boolean(palette);
      if (!palette) return;
      placements.forEach((_, i) => mesh.setColorAt(i, tint.set(palette[i % palette.length]).lerp(tips, .23)));
      mesh.instanceColor.needsUpdate = true;
    },
    updateDetail(camera, quality) {
      const distant = quality === 'low' || camera.distanceToSquared(mesh.boundingSphere.center) > 55 ** 2;
      mesh.count = distant ? Math.floor(placements.length * .46) : placements.length;
    }
  };
}

export function addStreetTree(root, { x, z, height, kind }, groundY) {
  const peach = kind === 'peach';
  const tree = new THREE.Group();
  tree.name = peach ? 'market-peach' : 'market-ginkgo';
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
  const wood = buildTreeWood(paths, {sides:8, rings:8});
  tree.updateMatrix();
  wood.geometry.applyMatrix4(tree.matrix);
  const foliage = new THREE.InstancedMesh(createLeafSpray(),
    new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), clusters.length * 20);
  foliage.name = peach ? 'peach-leaves' : 'ginkgo-leaves';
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
  tree.add(foliage);
  let flowers;
  if (peach) {
    const petal = new THREE.SphereGeometry(.5, 5, 3);
    const sprays = 8;
    flowers = new THREE.InstancedMesh(petal, new THREE.MeshLambertMaterial(), clusters.length * sprays * 5);
    flowers.name = 'market-peach-blossoms';
    flowers.receiveShadow = true;
    const pink = ['#e7a7b4', '#f4bec9', '#fce1d9'].map(hex => new THREE.Color(hex));
    for (let i = 0; i < sprays; i++) for (const [branch, center] of clusters.entries()) {
      const angle = i * 2.4 + branch;
      const spread = .17 * Math.sqrt((i + .45) / sprays);
      const x = center.x + Math.cos(angle) * spread;
      const y = center.y + Math.sin(angle * 1.7) * .067;
      const z = center.z + Math.sin(angle) * spread;
      for (let p = 0; p < 5; p++) {
        const orbit = p * Math.PI * 2 / 5 + angle;
        spray.position.set(x + Math.cos(orbit) * .009, y + Math.sin(orbit * .8) * .004, z + Math.sin(orbit) * .009);
        spray.rotation.set(Math.sin(angle) * .68, -orbit, 0);
        spray.scale.set(.029, .011, .019);
        spray.updateMatrix();
        const index = (i * clusters.length + branch) * 5 + p;
        flowers.setMatrixAt(index, spray.matrix);
        flowers.setColorAt(index, pink[(i + branch + (p % 2)) % pink.length]);
      }
    }
    flowers.computeBoundingSphere();
    tree.add(flowers);
  }
  root.add(tree);

  function setSeason({ id }) {
    const palette = palettes[id];
    foliage.visible = Boolean(palette);
    if (flowers) flowers.visible = id === 'spring';
    if (!palette) return;
    for (let i = 0; i < foliage.instanceMatrix.count; i++) {
      foliage.setColorAt(i, color.set(palette[(i + Math.floor(i / clusters.length)) % palette.length]));
    }
    foliage.instanceColor.needsUpdate = true;
  }

  function updateDetail(camera, quality) {
    const distance = camera.distanceToSquared(tree.position);
    const distant = quality === 'low' || distance > 52 ** 2;
    foliage.count = clusters.length * (distant ? 8 : 20);
    if (flowers) flowers.count = distant ? flowers.instanceMatrix.count / 2 : flowers.instanceMatrix.count;
  }
  return { wood, setSeason, updateDetail };
}

function stallAwning(width, depth) {
  const positions = [], indices = [], colors = [];
  const cream = new THREE.Color('#c7ad7e'), teal = new THREE.Color('#678881');
  const color = new THREE.Color();
  const strips = 10, rows = 10;
  for (let strip = 0; strip < strips; strip++) {
    const first = positions.length / 3;
    for (let row = 0; row <= rows + 1; row++) {
      const along = Math.min(row / rows, 1);
      const hanging = row > rows;
      for (const edge of [0, 1]) {
        const u = (strip + edge) / strips;
        const y = .28 * (1 - along) - .18 * Math.sin(Math.PI * along)
          + .023 * Math.cos(u * Math.PI * 12);
        positions.push((u - .5) * width, y - (hanging ? .27 + .034 * Math.cos(u * 43) : 0),
          (along - .5) * depth + (hanging ? .045 : 0));
        color.copy(strip % 2 === 0 ? cream : teal).multiplyScalar(.93 + .07 * Math.sin(along * Math.PI));
        colors.push(color.r, color.g, color.b);
      }
      if (row > 0) {
        const i = first + (row - 1) * 2;
        indices.push(i, i + 2, i + 1, i + 1, i + 2, i + 3);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const cloth = new THREE.Mesh(geometry,
    new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  cloth.name = 'market-stall-awning';
  cloth.castShadow = cloth.receiveShadow = true;
  return cloth;
}

function marketBasketGeometry(width, depth, eave) {
  const positions = [], colors = [], indices = [];
  const cane = ['#856244', '#ab814e', '#d0a569'].map(hex => new THREE.Color(hex));
  const fruit = ['#c57351', '#d5ab4b', '#819458'].map(hex => new THREE.Color(hex));
  const tone = new THREE.Color();
  function vertex(x, y, z, color) {
    positions.push(x, y - eave, z + depth * .23);
    colors.push(color.r, color.g, color.b);
  }
  const sides = 8;
  for (let basket = 0; basket < 3; basket++) {
    const x = (basket - 1) * width * .244;
    const first = positions.length / 3;
    for (let ring = 0; ring < 3; ring++) for (let side = 0; side < sides; side++) {
      const angle = side * Math.PI * 2 / sides;
      const radius = [.21, .31, .3][ring];
      tone.copy(cane[ring]).multiplyScalar(side % 2 ? .87 : 1);
      vertex(x + Math.cos(angle) * radius, [1.16, 1.27, 1.31][ring], Math.sin(angle) * radius * .79, tone);
      if (ring < 2) {
        const a = first + ring * sides + side, b = first + ring * sides + (side + 1) % sides;
        indices.push(a, a + sides, b, b, a + sides, b + sides);
      }
    }
    // Place six pieces round the rim and one slightly higher in the middle.
    for (let i = 0; i < 7; i++) {
      const angle = i * Math.PI / 3 + basket * .27;
      const radius = i === 6 ? 0 : .17;
      const fx = x + Math.cos(angle) * radius, fz = Math.sin(angle) * radius * .8;
      const fy = i === 6 ? 1.41 : 1.34;
      const width = .092 + i % 3 * .008;
      const start = positions.length / 3;
      for (const [dx, dy, dz] of [[1,0,0], [0,0,1], [-1,0,0], [0,0,-1], [0,1,0], [0,-1,0]]) {
        tone.copy(fruit[basket]).multiplyScalar(.9 + .12 * dy + .05 * Math.sin(i * 1.8));
        vertex(fx + dx * width, fy + dy * width * .94, fz + dz * width, tone);
      }
      for (let side = 0; side < 4; side++) {
        const a = start + side, b = start + (side + 1) % 4;
        indices.push(a, start + 4, b, b, start + 5, a);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function addStreetShop(root, put, prop, groundY) {
  const { x, z, width: w, depth: d, kind } = prop;
  const piece = (material, dx, y, dz, width, height, depth) =>
    put(material, x + dx, groundY + y, z + dz, width, height, depth);
  const stall = kind === 'market-stall';
  const eave = stall ? 2.35 : 3.15;
  piece('stone', 0, .095, 0, w, .19, d);
  const supportHeights = stall ? [eave + .13, eave - .085] : [eave, eave];
  for (const front of [-1, 1]) {
    const postHeight = supportHeights[(front + 1) / 2];
    for (const side of [-1, 1]) {
      piece('trunk', side * (w / 2 - .16), postHeight / 2, front * (d / 2 - .15), .15, postHeight, .15);
    }
    piece('trunk', 0, postHeight - .1, front * d * .43, w, .17, .17);
  }
  piece('wood', 0, .58, d * .23, w * .83, .93, d * .30);
  piece('trunk', 0, 1.09, d * .23, w * .88, .13, d * .36);
  if (stall) {
    const cloth = stallAwning(w + .42, d + .48);
    const fabric = cloth.geometry, baskets = marketBasketGeometry(w, d, eave);
    cloth.geometry = mergeGeometries([fabric, baskets], true);
    fabric.dispose();
    baskets.dispose();
    cloth.position.set(x, groundY + eave, z);
    root.add(cloth);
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
    piece('wood', 0, eave + .95, 0, w, .11, .18);
    for (const side of [-1, 1]) {
      piece('wood', side * w * .42, .92, d * .24, .11, 1.12, .14);
      piece('sand', side * w * .34, 1.15, d * .24, .77, .085, .49);
      piece('sand', side * w * .34, 1.23, d * .23, .67, .078, .42);
      piece('lacquer', side * w * .34, 1.27, d * .23, .09, .019, .44);
    }
    piece('wood', 0, 2.75, d / 2, 1.44, .43, .11);
    piece('lacquer', 0, 2.75, d / 2 + .07, 1.24, .31, .04);
  }
}
