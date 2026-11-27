import * as THREE from './vendor/three.module.js';
import { createRiverReflection } from './river-reflection.js';
import { WORLD, terrainHeight } from './world-layout.js';
import { BRIDGES, bridgeHeight, islandContains, RIVER_Y, riverHalfWidth, riverX, trailDistance } from './mountain-terrain.js';

function surface(points, uv, indices, material, name) {
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  shape.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  shape.setIndex(indices);
  shape.computeVertexNormals();
  const mesh = new THREE.Mesh(shape, material);
  mesh.name = name;
  mesh.matrixAutoUpdate = false;
  return mesh;
}

const pavingRepeat = .36;

export function meadowTexture(palette) {
  const size = 128, pixels = new Uint8Array(size * size * 4);
  const colors = palette.map(value => new THREE.Color(value));
  const color = new THREE.Color();
  function brush(u, v, columns, rows) {
    const x = u * columns, y = v * rows;
    const i = Math.floor(x), j = Math.floor(y);
    const grain = (a, b) => {
      let hash = Math.imul((a + columns) % columns + 11, 1597334677)
        ^ Math.imul((b + rows) % rows + 19, 3812015801);
      hash = Math.imul(hash ^ hash >>> 16, 2246822507);
      hash = Math.imul(hash ^ hash >>> 13, 3266489909);
      return ((hash ^ hash >>> 16) >>> 0) / 4294967295;
    };
    const sx = THREE.MathUtils.smoothstep(x - i, 0, 1), sy = THREE.MathUtils.smoothstep(y - j, 0, 1);
    const near = THREE.MathUtils.lerp(grain(i, j), grain(i + 1, j), sx);
    const far = THREE.MathUtils.lerp(grain(i, j + 1), grain(i + 1, j + 1), sx);
    return THREE.MathUtils.lerp(near, far, sy);
  }
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size;
    const patches = brush(u, v, 5, 7);
    const marks = .55 * brush(u + (patches - .5) * .10, v, 27, 18)
      + .45 * brush(u, v - (patches - .5) * .085, 15, 33);
    color.copy(colors[0]).lerp(colors[2], .68 * (1 - patches));
    color.lerp(colors[1], .46 * patches).lerp(colors[3], .24 * marks ** 2);
    color.multiplyScalar(.93 + .12 * marks);
    const index = (y * size + x) * 4;
    pixels[index] = color.r * 255;
    pixels[index + 1] = color.g * 255;
    pixels[index + 2] = color.b * 255;
    pixels[index + 3] = 255;
  }
  const map = new THREE.DataTexture(pixels, size, size);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}

function groundBlend(grass, pathMap) {
  const width = 384, height = 320;
  const pixels = new Uint8Array(width * height * 4);
  const bankTint = new THREE.Color('#756750');
  const smooth = THREE.MathUtils.smoothstep;
  for (let row = 0; row < height; row++) {
    const z = WORLD.islandDepth * (2 * (row + .5) / height - 1);
    const riverCenter = riverX(z), riverWidth = riverHalfWidth(z);
    for (let column = 0; column < width; column++) {
      const x = WORLD.islandWidth * (2 * (column + .5) / width - 1);
      const variation = .24 * Math.sin(x * 2.6 + z * 1.9)
        + .18 * Math.sin(x * 4.6 + z * 5.3) + .09 * Math.cos(x * 10 - z * 9);
      const distance = trailDistance(x, z) + variation;
      const bank = Math.abs(x - riverCenter) - riverWidth;
      const offset = (row * width + column) * 4;
      pixels[offset] = Math.round(255 * (1 - smooth(distance, -.7, .55)));
      pixels[offset + 1] = Math.round(255 * (1 - smooth(bank + variation, -.3, 2.1)));
      pixels[offset + 2] = Math.round(255 * (1 - smooth(distance, .10, 1.65)));
    }
  }
  const mask = new THREE.DataTexture(pixels, width, height);
  mask.magFilter = mask.minFilter = THREE.LinearFilter;
  mask.needsUpdate = true;
  pathMap.wrapS = pathMap.wrapT = THREE.RepeatWrapping;
  grass.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, {
      groundMask: { value: mask }, roadMap: { value: pathMap }, bankTint: { value: bankTint },
    });
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D groundMask;
        uniform sampler2D roadMap;
        uniform vec3 bankTint;`)
      .replace('#include <map_fragment>', `
        vec3 groundWeights = texture2D(groundMask, vMapUv).rgb;
        vec2 groundMetres = vMapUv * vec2(${WORLD.islandWidth * 2}.0, ${WORLD.islandDepth * 2}.0);
        vec3 meadow = texture2D(map, groundMetres * .23).rgb;
        vec3 paving = texture2D(roadMap, groundMetres * ${pavingRepeat}).rgb;
        vec3 shoulder = mix(meadow, bankTint, 0.32);
        meadow = mix(meadow, shoulder, groundWeights.b * (1.0 - groundWeights.r));
        vec3 riverbank = mix(meadow * .74, bankTint, .55);
        diffuseColor.rgb *= mix(mix(meadow, riverbank, groundWeights.g), paving,
          groundWeights.r * (1.0 - groundWeights.g * .85));`);
  };
  grass.addEventListener('dispose', () => {
    mask.dispose();
  });
}

// Low, irregular foothills with a shared saddle between three summits.
export function createRidgeGeometry() {
  const points = [], uv = [], indices = [], colors = [];
  const columns = 12, rows = 6;
  const shadow = new THREE.Color('#8b9690'), summit = new THREE.Color('#d5ded5');
  const tint = new THREE.Color();
  for (let row = 0; row <= rows; row++) {
    const v = row / rows;
    for (let col = 0; col <= columns; col++) {
      const u = col / columns;
      const shoulders = Math.sin(Math.PI * v) ** .83;
      const outline = .64 * Math.exp(-((u - .28) ** 2) / .011)
        + .84 * Math.exp(-((u - .59) ** 2) / .017)
        + .50 * Math.exp(-((u - .83) ** 2) / .012);
      const base = Math.sin(Math.PI * u) ** .72;
      const crest = (outline * .85 + base * .18) * shoulders;
      const strata = .078 * Math.sin((u * 7 + v * 2) * Math.PI) * base * shoulders;
      points.push(u - .5, crest + strata - .5, (v - .5) * (.85 + .14 * Math.sin(u * 7)));
      uv.push(u, v);
      tint.copy(shadow).lerp(summit, THREE.MathUtils.smoothstep(crest, .04, .85));
      colors.push(tint.r, tint.g, tint.b);
      if (col === columns || row === rows) continue;
      const a = row * (columns + 1) + col, b = a + columns + 1;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const ridge = surface(points, uv, indices, null, 'ridge-profile').geometry;
  ridge.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return ridge;
}

export function buildIslandSkirt() {
  const positions = [], indices = [], colors = [];
  const earth = new THREE.Color('#847456');
  const rock = new THREE.Color('#4d514b');
  const tint = new THREE.Color();
  const { islandWidth, islandDepth } = WORLD;
  const hasCell = (x, z) => x >= -islandWidth && x < islandWidth
    && z >= -islandDepth && z < islandDepth && islandContains(x + 1, z + 1);
  const vertices = new Map();
  function vertex(x, z, row) {
    const key = `${x},${z},${row}`;
    if (vertices.has(key)) return vertices.get(key);
    const index = positions.length / 3;
    vertices.set(key, index);
    const surfaceY = terrainHeight(x, z);
    const shoulder = .38 + .21 * Math.sin(x * 1.24 + z * .76);
    const offset = row === 0 ? 0 : row === 1 ? shoulder : 1.45 - shoulder * .55;
    const y = row === 0 ? surfaceY : row === 1 ? surfaceY - 1.0 - shoulder : -5.6;
    const nx = (x / islandWidth) ** 3 / islandWidth;
    const nz = (z / islandDepth) ** 3 / islandDepth;
    const length = Math.hypot(nx, nz);
    positions.push(x + nx / length * offset, y, z + nz / length * offset);
    tint.copy(earth).lerp(rock, row / 2).multiplyScalar(.92 + shoulder * .21);
    colors.push(tint.r, tint.g, tint.b);
    return index;
  }
  function edge(ax, az, bx, bz) {
    for (let row = 0; row < 2; row++) {
      const a = vertex(ax, az, row), b = vertex(bx, bz, row);
      const c = vertex(ax, az, row + 1), d = vertex(bx, bz, row + 1);
      indices.push(a, c, b, b, c, d);
    }
  }
  for (let x = -islandWidth; x < islandWidth; x += 2) for (let z = -islandDepth; z < islandDepth; z += 2) {
    if (!hasCell(x, z)) continue;
    if (!hasCell(x - 2, z)) edge(x, z, x, z + 2);
    if (!hasCell(x + 2, z)) edge(x + 2, z + 2, x + 2, z);
    if (!hasCell(x, z - 2)) edge(x + 2, z, x, z);
    if (!hasCell(x, z + 2)) edge(x, z + 2, x + 2, z + 2);
  }
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  shape.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  shape.setIndex(indices);
  shape.computeVertexNormals();
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  const skirt = new THREE.Mesh(shape, material);
  skirt.name = 'island-bedrock';
  skirt.receiveShadow = true;
  return skirt;
}

export function buildGround(grass, pathMap, stone) {
  const ground = [];
  groundBlend(grass, pathMap);
  for (let sector = 0; sector < 4; sector++) {
    const points = [], uv = [], indices = [], normals = [];
    for (let x = -WORLD.islandWidth; x < WORLD.islandWidth; x += 2) for (let z = -WORLD.islandDepth; z < WORLD.islandDepth; z += 2) {
      if (2 * Number(x >= 0) + Number(z >= 0) !== sector) continue;
      if (!islandContains(x + 1, z + 1)) continue;
      const first = points.length / 3;
      for (const [dx, dz] of [[0, 0], [2, 0], [0, 2], [2, 2]]) {
        const px = x + dx, pz = z + dz;
        points.push(px, terrainHeight(px, pz), pz);
        // Neighbouring chunks and materials sample the same surface gradient.
        const nx = terrainHeight(px - .5, pz) - terrainHeight(px + .5, pz);
        const nz = terrainHeight(px, pz - .5) - terrainHeight(px, pz + .5);
        const length = Math.hypot(nx, 1, nz);
        normals.push(nx / length, 1 / length, nz / length);
        uv.push(px / (2 * WORLD.islandWidth) + .5, pz / (2 * WORLD.islandDepth) + .5);
      }
      indices.push(first, first + 2, first + 1, first + 1, first + 2, first + 3);
    }
    const mesh = surface(points, uv, indices, grass, `terrain-${sector}`);
    mesh.geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    ground.push(mesh);
  }
  const points = [], uv = [], indices = [];
  for (const center of BRIDGES) {
    for (let i = 0; i < 12; i++) {
      const a = riverX(center) - 6.6 + i * 1.1, b = a + 1.1;
      const first = points.length / 3;
      for (const [x, z] of [[a, center - 2.6], [b, center - 2.6], [a, center + 2.6], [b, center + 2.6]]) {
        points.push(x, bridgeHeight(x, center) ?? .22, z);
        uv.push((x + WORLD.islandWidth) * pavingRepeat, (z + WORLD.islandDepth) * pavingRepeat);
      }
      indices.push(first, first + 2, first + 1, first + 1, first + 2, first + 3);
    }
  }
  ground.push(surface(points, uv, indices, stone, 'arched-stone-bridges'));
  for (const mesh of ground) mesh.receiveShadow = true;
  return ground;
}

const waterfallX = riverX(-42);
const waterfallZ = -44.45;
const crestHeight = 6.32;

function waterfallRock() {
  const points = [], indices = [], colors = [];
  const stone = new THREE.Color('#5b665e'), seam = new THREE.Color('#323e3a');
  const tint = new THREE.Color();
  const levels = [[-.6, 4.05, 2.9], [.25, 4.1, 2.65], [1.65, 3.75, 2.4],
    [2.03, 3.65, 2.12], [3.3, 3.52, 2.08], [3.56, 3.33, 1.92],
    [5.15, 3.15, 1.85], [5.48, 2.9, 1.87], [crestHeight, 2.65, 1.76]];
  const sides = 22;
  levels.forEach(([y, width, depth], row) => {
    for (let i = 0; i < sides; i++) {
      const angle = i * 2 * Math.PI / sides;
      const ripple = 1 + .11 * Math.cos(angle * 5 + row * .35) + .06 * Math.sin(angle * 9 - row * .51);
      const x = Math.sin(angle) * width * ripple;
      const z = Math.cos(angle) * depth * ripple;
      // Lower the channel at the lip, with raised stones outside the falling water.
      const shoulder = row === levels.length - 1
        ? .46 * THREE.MathUtils.smoothstep(Math.abs(x), 1.45, 2.65) : 0;
      points.push(waterfallX + x, y + shoulder + .13 * Math.sin(angle * 6 + row * .7), waterfallZ + z);
      tint.copy(stone).lerp(seam, row === 3 || row === 5 ? .56 : .08)
        .multiplyScalar(.85 + .22 * ripple);
      colors.push(tint.r, tint.g, tint.b);
      if (row === 0) continue;
      const a = (row - 1) * sides + i, b = (row - 1) * sides + (i + 1) % sides;
      indices.push(a, b, a + sides, b, b + sides, a + sides);
    }
  });
  const cap = points.length / 3, top = cap - sides;
  points.push(waterfallX, crestHeight - .18, waterfallZ);
  colors.push(stone.r, stone.g, stone.b);
  for (let i = 0; i < sides; i++) indices.push(top + i, top + (i + 1) % sides, cap);
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  shape.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  shape.setIndex(indices);
  shape.computeVertexNormals();
  const rock = new THREE.Mesh(shape, new THREE.MeshLambertMaterial({ vertexColors: true }));
  rock.name = 'waterfall-rock';
  rock.receiveShadow = true;
  return rock;
}

function waterfallRibbon(material) {
  const points = [], uv = [], indices = [];
  const profile = [[0, 6.62, .48, 1.48], [.12, 6.54, 1.74, 1.49], [.23, 6.05, 2.21, 1.52],
    [.37, 4.82, 2.32, 1.52], [.53, 3.55, 2.46, 1.58], [.69, 2.24, 2.63, 1.67],
    [.83, .98, 2.97, 1.79], [.93, .14, 3.28, 1.95], [1, RIVER_Y + .025, 3.76, 2.16]];
  const columns = 12;
  profile.forEach(([v, y, z, width], row) => {
    for (let column = 0; column <= columns; column++) {
      const u = column / columns, across = u * 2 - 1;
      const ripple = Math.cos(u * Math.PI * 9) * .075;
      points.push(waterfallX + across * width + Math.sin(v * 4) * .10,
        y + ripple * (1 - v), waterfallZ + z + ripple - Math.abs(across) * .12);
      uv.push(u, v);
      if (row === 0 || column === columns) continue;
      const a = (row - 1) * (columns + 1) + column, c = a + columns + 1;
      indices.push(a, c, a + 1, a + 1, c, c + 1);
    }
  });
  const fall = surface(points, uv, indices, material, 'mountain-waterfall');
  fall.receiveShadow = true;
  return fall;
}

export function buildPondSurface(material, x, z, elevation) {
  const points = [x, elevation, z], uv = [.5, .5], indices = [];
  const segments = 64, width = 10.1, depth = 9.4;
  for (let i = 0; i < segments; i++) {
    const angle = i * 2 * Math.PI / segments;
    const xOffset = Math.cos(angle) * width, zOffset = Math.sin(angle) * depth;
    points.push(x + xOffset, elevation, z + zOffset);
    uv.push(.5 + xOffset / (2 * width), .5 + zOffset / (2 * depth));
    indices.push(0, 1 + (i + 1) % segments, i + 1);
  }
  const pond = surface(points, uv, indices, material, 'release-pond-water');
  pond.receiveShadow = true;
  return pond;
}

export function buildFlowingWater() {
  const time = { value: 0 }, sky = { value: new THREE.Color('#b9d8d6') }, detail = { value: 1 };
  const material = new THREE.MeshLambertMaterial({ color: '#68aeb1', side: THREE.DoubleSide, emissive: '#3b6c75', emissiveIntensity: .27 });
  const animateSurface = shader => {
    Object.assign(shader.uniforms, { flowTime: time, reflectedSky: sky, rippleDetail: detail });
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 flowUv;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nflowUv = uv;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>',
      '#include <common>\nvarying vec2 flowUv; uniform float flowTime, rippleDetail; uniform vec3 reflectedSky;')
      .replace('#include <opaque_fragment>', `
        float crossCurrent = flowUv.x * 9.4;
        float downstream = flowUv.y * 92.0;
        float wave = sin(downstream * 5.6 - flowTime * 1.8 + crossCurrent * 1.7);
        wave += .49 * sin(downstream * 3.1 - flowTime * 1.22 - crossCurrent * 2.4);
        float glint = smoothstep(.95, 1.46, wave) * rippleDetail;
        float margin = smoothstep(.42, .88, abs(flowUv.x * 2.0 - 1.0));
        vec3 waterTone = mix(outgoingLight * .71, outgoingLight * 1.05, margin);
        float reflection = .13 + glint * (.18 - margin * .06);
        outgoingLight = mix(waterTone, reflectedSky, reflection);
        #include <opaque_fragment>
      `);
  };
  const points = [], uv = [], indices = [];
  for (let row = 0; row <= 46; row++) {
    const z = -46 + row * 2;
    for (const side of [-1, 1]) {
      // Continue underneath the sloped terrain so the visible shoreline follows its profile.
      points.push(riverX(z) + side * (riverHalfWidth(z) + 2.1), RIVER_Y, z);
      uv.push((side + 1) / 2, row / 46);
    }
    if (row < 46) {
      const i = row * 2;
      indices.push(i, i + 2, i + 1, i + 1, i + 2, i + 3);
    }
  }
  const river = surface(points, uv, indices, material, 'mountain-river');
  const fallMaterial = new THREE.MeshLambertMaterial({
    color: '#9ec5c1', emissive: '#476b67', emissiveIntensity: .23, side: THREE.DoubleSide,
    transparent: true, depthWrite: false,
  });
  fallMaterial.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, { flowTime: time, reflectedSky: sky });
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 fallUv;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nfallUv = uv;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 fallUv; uniform float flowTime; uniform vec3 reflectedSky;')
      .replace('#include <opaque_fragment>', `
        float ribbons = sin(fallUv.x * 96.0 + sin(fallUv.y * 9.0 - flowTime * .8) * .9);
        float streaming = sin(fallUv.y * 48.0 - flowTime * 7.0 + fallUv.x * 26.0);
        float whiteWater = smoothstep(.2, 1.22, ribbons + streaming * .43) * .47;
        whiteWater += smoothstep(.86, 1.0, fallUv.y) * .22;
        diffuseColor.a *= 1.0 - smoothstep(.92, 1.0, fallUv.y);
        outgoingLight = mix(outgoingLight, mix(reflectedSky, vec3(.78, .86, .80), .56), whiteWater);
        #include <opaque_fragment>
      `);
  };
  const fall = waterfallRibbon(fallMaterial);
  const mirror = createRiverReflection(river, fall);
  material.onBeforeCompile = shader => {
    animateSurface(shader);
    Object.assign(shader.uniforms, mirror.uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform mat4 riverProjection; varying vec4 mirrorUv;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nmirrorUv = riverProjection * modelMatrix * vec4(transformed, 1.0);');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D riverMirror; uniform float mirrorStrength; varying vec4 mirrorUv;')
      .replace('#include <opaque_fragment>', `
        if (mirrorStrength > 0.0) {
          vec2 reflectedUv = mirrorUv.xy / mirrorUv.w * .5 + .5;
          reflectedUv += vec2(wave * .0025, sin(crossCurrent * 7.0 - flowTime * 1.1) * .002);
          float edge = min(min(reflectedUv.x, reflectedUv.y), min(1.0 - reflectedUv.x, 1.0 - reflectedUv.y));
          vec3 reflected = texture2D(riverMirror, reflectedUv).rgb;
          outgoingLight = mix(outgoingLight, reflected, .40 * smoothstep(0.0, .04, edge));
        }
        #include <opaque_fragment>`);
  };
  return {
    objects: [river, fall],
    rock: waterfallRock(),
    renderReflection: mirror.render,
    reflect(surfaceMaterial) { surfaceMaterial.onBeforeCompile = animateSurface; },
    setSeason(season) { material.color.set(season.water); },
    update(t, color, quality) {
      time.value = t;
      sky.value.copy(color);
      detail.value = quality === 'low' ? .4 : 1;
    }
  };
}
