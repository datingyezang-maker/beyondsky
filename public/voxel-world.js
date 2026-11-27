import { daylightAt } from './daylight.js';
import * as THREE from './vendor/three.module.js';
import { OrbitControls } from './vendor/addons/controls/OrbitControls.js';
import { createChibiCharacter as createCharacter, createChibiGeometry, poseCharacter } from './chibi-character.js';
import { createOvergrownCharacter, hasOvergrownCharacter } from './overgrown-character.js';
import { toWorld, toNetwork, walkable, findPath, nearestWalkable, canMoveStraight, advanceRoute, WALK_SPEED } from './navigation.js';
import { WORLD, LANDMARKS, mainGroundHeight, terrainHeight } from './world-layout.js';
import { islandContains } from './mountain-terrain.js';
import { seasonAt } from './seasons.js';
import { createInkPass } from './ink-pass.js';
import { createGpuTimer } from './gpu-timer.js';
import { createEcosystem } from './ecosystem.js';
import { createSceneryCutaway } from './scenery-cutaway.js';
import { createSceneryVisibility, addOccludedAvatarSilhouette } from './world-visibility.js';
import { WISH_GROVE, wishWalkable, findWishPath } from './wish-grove.js';
import { BREAK_FLOOR, BREAK_SEATS, breakWalkable, breakSeatApproach, findBreakPath } from './break-hall.js';
import { CALM_TRIAL, WORLD_CALM_HALL, calmSeats, nearCalmHall, trialWalkable } from './calm-trial.js';
export { createCharacter };

const qualityLevels = ['high','ultra','medium','low','auto'];
const venueModules = {
  world: () => import('./large-landscape.js'),
  calm: () => import('./calm-landscape.js'),
  break: () => import('./break-landscape.js'),
  wish: () => import('./wish-landscape.js')
};


function disposeObject(root, sharedGeometry) {
  const geometries = new Set(), materials = new Set(), textures = new Set(), skeletons = new Set();
  root.traverse(o => { if (o.isInstancedMesh) o.dispose(); if (o.isSkinnedMesh) skeletons.add(o.skeleton); if (o.geometry && !sharedGeometry?.has(o.geometry)) geometries.add(o.geometry); for (const m of o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : []) { materials.add(m); if (m.map) textures.add(m.map); } });
  skeletons.forEach(skeleton => skeleton.dispose());
  geometries.forEach(g => g.dispose()); materials.forEach(m => m.dispose()); textures.forEach(t => t.dispose());
}
function makeRenderer(alpha = false, compact = false, stencil = false) {
  const r = new THREE.WebGLRenderer({ antialias: false, alpha, stencil, powerPreference: compact ? 'default' : 'high-performance' }); r.setPixelRatio(Math.min(devicePixelRatio, 1.25)); r.shadowMap.enabled = !alpha; r.shadowMap.type = THREE.PCFSoftShadowMap; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.15; return r;
}
function addLights(scene, shadows = true) {
  const ambient = new THREE.HemisphereLight(0xe6f5ff, 0xa49272, 2.1);
  const sun = new THREE.DirectionalLight(0xffedca, 2.6);
  sun.position.set(-35, 65, 30); sun.castShadow = shadows; sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -65, right: 65, top: 60, bottom: -60, near: 1, far: 170 });
  sun.shadow.normalBias = .05;
  scene.add(ambient, sun);
  return { ambient, sun };
}
export async function initWorld({ container, onMove, onPerson, onWildlife, onReady, onPlace, onContextLost, onInputFrame, monitor, initialTime = Date.now(), initialSeason, onTravelStatus, overlayOpen = () => false, calmTrial = false, breakHall = false, wishGrove = false, initialQuality, compact = false }) {
  const loadStarted = performance.now();
  const interior = calmTrial || breakHall || wishGrove;
  let currentSeason = initialSeason || seasonAt(initialTime), followPlayer = true;
  let worldTimeOffset = initialTime - Date.now();
  let landscape;
  if (interior) {
    landscape = wishGrove ? (await venueModules.wish()).buildWishLandscape(currentSeason)
      : breakHall ? (await venueModules.break()).buildBreakLandscape()
        : (await venueModules.calm()).buildCalmLandscape(currentSeason);
  } else {
    const [{ buildLargeLandscape }, { loadBridgeMasonry, loadFlagstones }] = await Promise.all([
      venueModules.world(), import('./bridge-masonry.js'),
    ]);
    const [masonry, flagstones] = await Promise.allSettled([loadBridgeMasonry(), loadFlagstones()]);
    landscape = buildLargeLandscape(currentSeason, flagstones.status === 'fulfilled' ? flagstones.value : undefined);
    if (masonry.status === 'fulfilled') landscape.root.add(masonry.value);
    else console.warn('石桥外观资源加载失败', masonry.reason);
  }
  let quality = qualityLevels.includes(initialQuality) ? initialQuality : (compact ? 'auto' : 'high');
  const detail = () => quality === 'auto' ? (compact ? 'medium' : 'high') : quality === 'ultra' ? 'high' : quality;
  const diagnostic = name => monitor?.enabled(name) !== false;
  const scene = new THREE.Scene(); scene.background = new THREE.Color(currentSeason.sky); scene.fog = new THREE.Fog(currentSeason.fog, 48, 155);
  const ecology = createEcosystem(breakHall ? 'break' : wishGrove ? 'wish' : calmTrial ? 'calm' : 'world',
    interior ? undefined : species => createOvergrownCharacter(species, {lowDetail:true}));
  scene.add(ecology.root);
  scene.matrixAutoUpdate = false;
  const renderer = makeRenderer(false, compact, !interior); renderer.domElement.className = 'world-canvas'; renderer.domElement.setAttribute('aria-label', '拖动旋转，双指缩放或滚轮缩放，点击地面移动'); container.prepend(renderer.domElement);
  renderer.info.autoReset = false;
  let ink = detail() === 'high' ? createInkPass(renderer, !interior) : null;
  const camera = new THREE.OrthographicCamera(-15, 15, 15, -15, .1, 280);
  camera.position.set(24, 22, 29);
  const controls = new OrbitControls(camera, renderer.domElement); controls.target.set(0, .8, 0); controls.enableDamping = true; controls.enablePan = true; controls.minDistance = 5; controls.maxDistance = 170; controls.minPolarAngle = .18; controls.maxPolarAngle = Math.PI * .47;
  controls.minZoom = .32;
  controls.maxZoom = 4.5;
  function zoomFrame(zoom) {
    if (!camera.isOrthographicCamera) return;
    camera.zoom = zoom;
    camera.updateProjectionMatrix();
  }
  let lastCameraInput = 0, portraitMode = false, depthStarted = null, contextLost = false;
  const baseCameraPosition = new THREE.Vector3();
  const depthOffset = new THREE.Vector3();
  renderer.domElement.addEventListener('pointerdown', () => { depthStarted = null; });
  renderer.domElement.addEventListener('wheel', () => { depthStarted = null; }, { passive: true });
  controls.addEventListener('start', () => { followPlayer = false; lastCameraInput = performance.now(); });
  controls.addEventListener('change', () => { lastCameraInput = performance.now(); });
  const walkableHere = wishGrove ? wishWalkable : breakHall ? breakWalkable : calmTrial ? trialWalkable : walkable;
  const { ambient, sun } = addLights(scene, !interior);
  const cameraOffset = wishGrove ? new THREE.Vector3(15, 15, 23) : breakHall ? new THREE.Vector3(12, 15, 20)
    : calmTrial ? new THREE.Vector3(11, 12, 17) : new THREE.Vector3(24, 22, 29);

  function frameBreakHall() {
    controls.target.set(0, .8, 11);
    camera.position.copy(controls.target).add(cameraOffset);
  }
  function frameWishGrove() {
    followPlayer = false;
    controls.target.set(0, 5.2, -3);
    camera.position.copy(controls.target).add(cameraOffset);
  }

  if (interior) {
    if (wishGrove) {
      frameWishGrove();
    } else if (breakHall) {
      frameBreakHall();
      renderer.domElement.setAttribute('aria-label', '商K内场：拖动旋转，右键拖动平移，滚轮或双指缩放，点击地面移动');
    } else {
      controls.target.set(0, .8, CALM_TRIAL.spawn.z - 3);
      camera.position.copy(controls.target).add(cameraOffset);
    }
    controls.maxDistance = 65;
    renderer.shadowMap.enabled = false;
  }
  scene.add(landscape.root);
  landscape.root.updateMatrixWorld(true);
  const updateSceneryCutaway = interior ? createSceneryCutaway(landscape.occluders) : null;
  const sceneryVisibility = interior ? null : createSceneryVisibility(landscape.occluders);
  const orbitPosition = new THREE.Vector3();
  const cutawayFocus = new THREE.Vector3();
  // The scenery supplies the static shadow map. Moving avatars use ground contact shadows.
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  const contactGeometry = new THREE.CircleGeometry(.56, 12);
  contactGeometry.rotateX(-Math.PI / 2);
  const contactMaterial = new THREE.MeshBasicMaterial({ color: '#36493c', transparent: true, opacity: .2, depthWrite: false });
  function addContactShadow(model) {
    model.traverse(object => { object.castShadow = false; });
    const shadow = new THREE.Mesh(contactGeometry, contactMaterial);
    shadow.scale.z = .7;
    scene.add(shadow);
    return shadow;
  }
  const landmarkLayer = document.createElement('div');
  landmarkLayer.className = 'landmark-labels';
  landmarkLayer.setAttribute('aria-label', '场景地标');
  container.append(landmarkLayer);
  const landmarks = landscape.landmarks.map(place => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'landmark-label';
    button.textContent = place.name;
    button.onclick = () => travel(place.type);
    if (!interior && (place.type === 'break' || place.type === 'wish')) {
      const preload = () => {
        if (!navigator.connection?.saveData) void venueModules[place.type]().catch(() => {});
      };
      button.addEventListener('pointerenter', preload, { once: true });
      button.addEventListener('focus', preload, { once: true });
    }
    landmarkLayer.append(button);
    return { button, anchor: new THREE.Vector3(place.x, place.y, place.z) };
  });
  const landmarkProjection = new THREE.Vector3();
  const landmarkCamera = new THREE.Matrix4(), landmarkLens = new THREE.Matrix4();
  let viewportWidth = 0, viewportHeight = 0, landmarkWidth = -1, landmarkHeight = -1;
  function updateLandmarkLabels() {
    const width = viewportWidth, height = viewportHeight;
    if (!width || !height || !landmarks.length) return;
    if (landmarkWidth === width && landmarkHeight === height
      && landmarkCamera.equals(camera.matrixWorld) && landmarkLens.equals(camera.projectionMatrix)) return;
    landmarkWidth = width;
    landmarkHeight = height;
    landmarkCamera.copy(camera.matrixWorld);
    landmarkLens.copy(camera.projectionMatrix);
    // Read all label widths before changing visibility or screen position.
    for (const label of landmarks) label.halfWidth ??= label.button.offsetWidth / 2;
    const visible = [];
    const top = 79;
    for (const { button, anchor, halfWidth } of landmarks) {
      const point = landmarkProjection.copy(anchor).project(camera);
      const x = (point.x + 1) * width / 2;
      const y = (1 - point.y) * height / 2;
      const inFrame = point.z >= -1 && point.z <= 1 && x >= 0 && x <= width && y >= top && y <= height;
      if (!inFrame) button.hidden = true;
      else visible.push({ button, x, y, depth: point.z, half: halfWidth });
    }
    const placed = [];
    for (const label of visible.sort((a, b) => a.depth - b.depth)) {
      const x = THREE.MathUtils.clamp(label.x, label.half + 5, width - label.half - 5);
      const preferredY = Math.max(top + 28, label.y);
      let y;
      for (const offset of [0, -30, 30, -60, 60, -90, 90]) {
        const candidate = preferredY + offset;
        if (candidate < top + 28 || candidate > height - 4) continue;
        if (placed.some(other => Math.abs(other.x - x) < other.half + label.half + 6
          && Math.abs(other.y - candidate) < 29)) continue;
        y = candidate;
        break;
      }
      if (y === undefined) {
        label.button.hidden = true;
        continue;
      }
      placed.push({ x, y, half: label.half });
      label.button.hidden = false;
      const transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%, -100%)`;
      if (label.button.style.transform !== transform) label.button.style.transform = transform;
    }
  }
  const sunDisc = new THREE.Mesh(
    new THREE.SphereGeometry(4.5, 24, 16),
    new THREE.MeshBasicMaterial({
      color: '#fff3cb', fog: false, toneMapped: false, depthTest: false, depthWrite: false
    })
  );
  const skyDiscOffset = new THREE.Vector3();
  sunDisc.renderOrder = -2;
  if (!breakHall) scene.add(sunDisc);
  if (breakHall) {
    scene.background.set('#252942');
    scene.fog = null;
    ambient.intensity = 1.35;
    sun.intensity = 1.05;
  }
  const avatarGeometry = createChibiGeometry();
  const sharedActorGeometry = new Set(Object.values(avatarGeometry));
  let hero = createCharacter({ outfit: '#709d99', hair: '#504237', style: 'bob', accessory: 'flower' }, avatarGeometry); hero.position.set(0, .04, 1); hero.scale.setScalar(1.4); scene.add(hero);
  const heroShadow = addContactShadow(hero);
  heroShadow.position.set(0, .025, 1);
  const actors = new Map(); let selfId = null, disposed = false;
  let arrival = null;
  const weatherGeometry = new THREE.BufferGeometry(), particleCount = calmTrial || wishGrove ? 96 : 650, weatherPositions = new Float32Array(particleCount*3);
  for(let i=0;i<particleCount;i++)weatherPositions.set([Math.sin(i*43.7)*(calmTrial ? 11 : 56),(i*.73)%19,Math.cos(i*53.1)*(calmTrial ? 24 : 43)-(calmTrial ? 9 : 0)],i*3);
  weatherGeometry.setAttribute('position',new THREE.BufferAttribute(weatherPositions,3));
  const weatherMaterial = new THREE.PointsMaterial({color:currentSeason.particle,size:.14,transparent:true,opacity:.68,depthWrite:false});
  const weatherPoints = new THREE.Points(weatherGeometry,weatherMaterial);scene.add(weatherPoints);
  const rainPositions=new Float32Array(particleCount*6),rainGeometry=new THREE.BufferGeometry();rainGeometry.setAttribute('position',new THREE.BufferAttribute(rainPositions,3));const rain=new THREE.LineSegments(rainGeometry,new THREE.LineBasicMaterial({color:'#bdd9e2',transparent:true,opacity:.32,depthWrite:false}));scene.add(rain);
  const weatherCount = () => Math.min(particleCount, detail() === 'low' ? 250 : detail() === 'medium' ? 420 : particleCount);
  function applyQuality() {
    if (detail() === 'high' && !ink) ink = createInkPass(renderer, !interior);
    if (detail() !== 'high' && ink) { ink.dispose(); ink = null; }
    const shadowSize = compact || detail() === 'medium' ? 1024 : quality === 'ultra' ? 4096 : 2048;
    if (sun.shadow.mapSize.x !== shadowSize) {
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
      sun.shadow.mapSize.set(shadowSize, shadowSize);
    }
    renderer.shadowMap.enabled = !interior && detail() !== 'low' && diagnostic('shadows');
    renderer.shadowMap.needsUpdate = renderer.shadowMap.enabled;
    weatherGeometry.setDrawRange(0, weatherCount());
    rainGeometry.setDrawRange(0, weatherCount() * 2);
  }
  applyQuality();
  rain.frustumCulled = false;
  const lightColor = new THREE.Color();
  const targetLight = {
    sky: new THREE.Color(), fog: new THREE.Color(), sun: new THREE.Color(),
    position: new THREE.Vector3(), fill: 1, intensity: 1, near: 48, far: 155
  };
  let lightSettles = 0, fogNear = 48, fogFar = 155;
  const defaultCameraDistance = cameraOffset.length();
  function blendDaylight(blend) {
    scene.background.lerp(targetLight.sky, blend);
    landscape.updateHorizon?.(scene.background);
    scene.fog.color.lerp(targetLight.fog, blend);
    sun.color.lerp(targetLight.sun, blend);
    sun.position.lerp(targetLight.position, blend);
    ambient.intensity = THREE.MathUtils.lerp(ambient.intensity, targetLight.fill, blend);
    sun.intensity = THREE.MathUtils.lerp(sun.intensity, targetLight.intensity, blend);
    fogNear = THREE.MathUtils.lerp(fogNear, targetLight.near, blend);
    fogFar = THREE.MathUtils.lerp(fogFar, targetLight.far, blend);
  }
  function changeWorldTime(next, initializing = false) {
    const seasonChanged = currentSeason.id !== next.id;
    const weatherChanged = next.rain !== currentSeason.rain || next.snow !== currentSeason.snow;
    currentSeason = next;
    if (seasonChanged) landscape.setSeason(next);
    if (breakHall) { weatherPoints.visible = rain.visible = false; return; }
    if (initializing || seasonChanged || weatherChanged) {
      weatherMaterial.color.set(next.particle);
      weatherMaterial.size = next.snow ? .16 : .12;
      weatherPoints.visible = !next.rain;
      rain.visible = next.rain;
    }
    const light = daylightAt(next.serverTime);
    landmarkLayer.classList.toggle('lit-landmarks', Boolean(light.night));
    skyDiscOffset.set(...light.disc);
    sunDisc.material.color.set(light.discColor);
    sunDisc.scale.setScalar(light.night ? .72 : 1);
    landscape.setNight?.(Boolean(light.night));
    targetLight.sky.set(next.sky).lerp(lightColor.set(light.sky), light.tint);
    targetLight.fog.set(next.fog).lerp(lightColor.set(light.fog), light.tint);
    targetLight.sun.set(next.sun).lerp(lightColor.set(light.sun), light.tint);
    targetLight.intensity = (next.snow ? 1.8 : 2.6) * light.intensity;
    targetLight.position.set(...light.position);
    targetLight.fill = light.fill;
    const mist = next.id === 'spring' ? light.morningMist : 0;
    targetLight.near = THREE.MathUtils.lerp(next.rain ? 40 : 48, 24, mist);
    targetLight.far = THREE.MathUtils.lerp(next.rain ? 138 : 155, 108, mist);
    if (initializing) { blendDaylight(1); renderer.shadowMap.needsUpdate = true; }
    else lightSettles = performance.now() + 4400;
  }
  changeWorldTime(currentSeason, true);
  const raycaster = new THREE.Raycaster(), pointer = new THREE.Vector2(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const hallBounds = new THREE.Box3(
    new THREE.Vector3(WORLD_CALM_HALL.x - 5, .24, WORLD_CALM_HALL.z - 3.75),
    new THREE.Vector3(WORLD_CALM_HALL.x + 5, 4.5, WORLD_CALM_HALL.z + 3.75)
  );
  const wishTreeBounds = wishGrove ? new THREE.Box3(
    new THREE.Vector3(-1.4, .5, WISH_GROVE.tree.z - 1.4),
    new THREE.Vector3(1.4, 9, WISH_GROVE.tree.z + 1.4)
  ) : null;
  const seatsById = new Map((breakHall ? BREAK_SEATS : calmSeats(calmTrial)).map(seat => [seat.id, seat]));
  const marker = new THREE.Group(), markerMat = new THREE.MeshBasicMaterial({ color: '#f7e9ad', transparent: true, opacity: .9 });
  const markerGeometry = new THREE.BoxGeometry();
  for (const [x, z, w, d] of [[0, -.3, .65, .04], [0, .3, .65, .04], [-.3, 0, .04, .65], [.3, 0, .04, .65]]) {
    const bar = new THREE.Mesh(markerGeometry, markerMat);
    bar.position.set(x, .06, z);
    bar.scale.set(w, .025, d);
    marker.add(bar);
  }
  marker.visible = false; scene.add(marker); let markerUntil = 0;
  const activePointers = new Set();
  let tapStart = null;
  renderer.domElement.addEventListener('pointerdown', event => {
    activePointers.add(event.pointerId);
    tapStart = activePointers.size === 1 && event.button === 0
      ? { id: event.pointerId, x: event.clientX, y: event.clientY, tolerance: event.pointerType === 'touch' ? 10 : 7 }
      : null;
  });
  const movedBeyondTap = event => tapStart && event.pointerId === tapStart.id
    && Math.hypot(event.clientX - tapStart.x, event.clientY - tapStart.y) > tapStart.tolerance;
  renderer.domElement.addEventListener('pointermove', event => {
    if (movedBeyondTap(event)) tapStart = null;
  });
  function cancelTap(event) {
    activePointers.delete(event.pointerId);
    tapStart = null;
  }
  renderer.domElement.addEventListener('pointercancel', cancelTap);
  renderer.domElement.addEventListener('lostpointercapture', cancelTap);
  renderer.domElement.addEventListener('pointerup', e => {
    const tapped = tapStart?.id === e.pointerId && !movedBeyondTap(e) && e.button === 0;
    cancelTap(e);
    if (!tapped) return;
    const r = renderer.domElement.getBoundingClientRect(); pointer.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1); raycaster.setFromCamera(pointer, camera);
    const otherPlayers = [...actors].filter(([id, actor]) => id !== selfId && actor.model.visible).map(([, actor]) => actor.model);
    const hits = raycaster.intersectObjects(otherPlayers, true);
    if (hits.length) {
      let model = hits[0].object;
      while (model && !model.userData.personId) model = model.parent;
      if (model) return onPerson(model.userData.personId);
    }
    const wild = ecology.pick(raycaster.ray);
    if (wild) return onWildlife?.(wild);
    if (breakHall && raycaster.ray.intersectsBox(landscape.exitBounds)) return travel('break-exit');
    if (wishTreeBounds && raycaster.ray.intersectsBox(wishTreeBounds)) return travel('wish-tree');
    if (!interior && !nearCalmHall(actors.get(selfId)?.model.position, false) && raycaster.ray.intersectsBox(hallBounds)) return travel('calm');
    const point = landscape.ground ? raycaster.intersectObjects(landscape.ground, false)[0]?.point
      : raycaster.ray.intersectPlane(plane, new THREE.Vector3());
    if (landscape.ground && point && Math.hypot((point.x + 30) / 7.2, (point.z - 23) / 5.7) < 1) {
      const player = actors.get(selfId)?.model.position;
      if (player && Math.hypot(player.x + 30, player.z - 23) < 13) return onWildlife?.({ type: 'pond', name: '放下池', x: point.x, z: point.z });
    }
    if (point && walkableHere(point.x, point.z)) {
      followPlayer = true;
      arrival = null;
      const target = interior ? point : nearestWalkable(point);
      const data = toNetwork(target.x, target.z);
      onMove(data.x, data.y);
      marker.position.set(target.x, interior ? 0 : mainGroundHeight(target), target.z);
      marker.visible = true;
      markerUntil = performance.now() + 1200;
    }
  });
  const renderScales = compact ? [1, .88, .76, .65] : [1, .84, .7, .56, .46];
  let resolutionStep = 0, frameSamples = 0, sampleTime = 0;
  let stableWindows = 0, renderScale = 1;
  const resize = () => {
    const width = container.clientWidth, height = container.clientHeight;
    if (!width || !height) return;
    viewportWidth = width;
    viewportHeight = height;
    const pixelBudget = quality === 'ultra' ? 4_200_000 : detail() === 'high' ? (compact ? 800_000 : calmTrial ? 550_000 : 2_100_000)
      : detail() === 'medium' ? (compact ? 630_000 : 810_000) : (compact ? 480_000 : 550_000);
    const maxScale = Math.min(devicePixelRatio, Math.sqrt(pixelBudget / (width * height)), quality === 'ultra' ? 2 : detail() === 'high' ? 1.5 : compact ? .92 : .78);
    const scale = maxScale * renderScales[resolutionStep];
    renderScale = scale;
    camera.aspect = width / height;
    if (camera.isOrthographicCamera) {
      const halfHeight = Math.max(15, 9 / camera.aspect);
      camera.top = halfHeight; camera.bottom = -halfHeight;
      camera.right = halfHeight * camera.aspect; camera.left = -camera.right;
    } else if (compact) {
      const halfHorizontal = THREE.MathUtils.degToRad(22);
      camera.fov = THREE.MathUtils.clamp(
        THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(halfHorizontal) / camera.aspect)), 43, 73
      );
    }
    camera.updateProjectionMatrix();
    renderer.setDrawingBufferSize(width, height, scale);
    ink?.resize();
  };
  const observer = new ResizeObserver(resize); observer.observe(container); resize(); let last = performance.now();
  function travel(type) {
    if (wishGrove) {
      if (type === 'wish-tree' || type === 'wish-exit') onPlace?.(type);
      return;
    }
    if (breakHall) { if (type === 'break-exit') onPlace?.(type); return; }
    if (calmTrial && type === 'gate') {
      arrival = null;
      const { x, z } = CALM_TRIAL.spawn;
      const position = toNetwork(x, z);
      onMove(position.x, position.y);
      return;
    }
    const place = calmTrial && type === 'calm'
      ? { type, name: '静心堂', entrance: CALM_TRIAL.approach }
      : LANDMARKS.find(item => item.type === type);
    if (!place || (calmTrial && type !== 'calm')) return;
    const actor = actors.get(selfId);
    if (!actor) return onTravelStatus?.('请先进入世界');
    if (type === 'calm' && nearCalmHall(actor.model.position, calmTrial)) return onPlace?.(type);
    const distance = Math.hypot(actor.model.position.x - place.entrance.x, actor.model.position.z - place.entrance.z);
    if (distance < 2) return onPlace?.(type);
    arrival = place;
    followPlayer = true;
    portraitMode = false;
    const position = toNetwork(place.entrance.x, place.entrance.z);
    onMove(position.x, position.y);
    onTravelStatus?.('正在前往' + place.name);
  }
  const labelPosition = new THREE.Vector3();
  const cameraDelta = new THREE.Vector3();
  let nextWeatherUpdate = 0;
  let lastWeatherUpdate = last;
  let lastRender = -Infinity;
  function updateWeather(now, time) {
    if (now < nextWeatherUpdate) return;
    nextWeatherUpdate = now + 1000 / 30;
    const elapsed = Math.min((now - lastWeatherUpdate) / 1000, .1);
    lastWeatherUpdate = now;
    const count = weatherCount();
    const fallSpeed = currentSeason.rain ? 12 : currentSeason.snow ? 1.6 : .65;
    for (let i = 0; i < count; i++) {
      const offset = i * 3;
      const height = weatherPositions[offset + 1] - elapsed * fallSpeed;
      weatherPositions[offset + 1] = height < .1 ? 19 : height;
      weatherPositions[offset] += Math.sin(time * .5 + i) * elapsed * .24;
      if (currentSeason.rain) {
        const x = weatherPositions[offset], y = weatherPositions[offset + 1], z = weatherPositions[offset + 2];
        const line = i * 6;
        rainPositions[line] = x; rainPositions[line + 1] = y; rainPositions[line + 2] = z;
        rainPositions[line + 3] = x + .1; rainPositions[line + 4] = y + .9; rainPositions[line + 5] = z;
      }
    }
    const attribute = (currentSeason.rain ? rainGeometry : weatherGeometry).attributes.position;
    attribute.clearUpdateRanges();
    attribute.addUpdateRange(0, count * (currentSeason.rain ? 6 : 3));
    attribute.needsUpdate = true;
  }
  let nextCutaway = 0;
  let frameId;
  const cutawayCamera = new THREE.Vector3(Infinity, 0, 0), cutawayPlayer = new THREE.Vector3();
  let cutawayPlayerId, cutawaySeason;
  const labelView = new THREE.Matrix4(), labelLens = new THREE.Matrix4();
  let lastLabelWidth = 0, lastLabelHeight = 0;
  let gpuTimer, firstFrame = true, nextInventory = 0, modelCount = 0, materialCount = 0, activeWildlife = 0, activeResidents = 0, ecologyDetails;
  const materials = new Set();
  const viewFrustum = new THREE.Frustum();
  const viewProjection = new THREE.Matrix4();
  const singerBounds = new THREE.Sphere(new THREE.Vector3(0, 3.5, -15.5), 3);
  const actorBounds = new THREE.Sphere(new THREE.Vector3(), 2.6);
  function animate(now) {
    if (disposed) return;
    frameId = requestAnimationFrame(animate);
    const frameTime = Math.max(0, now - last);
    last = now;
    if (contextLost || document.hidden) { frameSamples = sampleTime = stableWindows = 0; return; }
    const measuring = monitor?.active;
    const frameStarted = measuring ? performance.now() : 0;
    let pathMs = 0, actorMs = 0, activeNpc = 0;
    onInputFrame?.(now);
    const overlay = overlayOpen();
    if (quality === 'auto' && !overlay && frameTime > 0 && frameTime < 150) {
      frameSamples++;
      sampleTime += frameTime;
      if (frameSamples >= 60) {
        const average = sampleTime / frameSamples;
        frameSamples = sampleTime = 0;
        if (average > (compact ? 38 : 24)) {
          stableWindows = 0;
          if (resolutionStep < renderScales.length - 1) {
            resolutionStep++;
            resize();
          }
        } else if (resolutionStep && average < (compact ? 25 : 19) && ++stableWindows >= 5) {
          resolutionStep--;
          stableWindows = 0;
          resize();
        } else if (average >= (compact ? 25 : 19)) {
          stableWindows = 0;
        }
      }
    }
    const dt = Math.min(frameTime / 1000, .08), t = now / 1000;
    if (lightSettles) {
      if (now >= lightSettles) {
        blendDaylight(1);
        lightSettles = 0;
        renderer.shadowMap.needsUpdate = renderer.shadowMap.enabled;
      } else blendDaylight(1 - Math.exp(-dt * 1.25));
    }
    const turnBlend = 1 - Math.exp(-dt * 16), floorBlend = 1 - Math.exp(-dt * 18);
    let hasMotion = false;
    for (const [id, actor] of actors) {
      const position = actor.model.position;
      const beforePath = measuring ? performance.now() : 0;
      const heading = advanceRoute(position, actor.path, dt * WALK_SPEED);
      if (measuring) pathMs += performance.now() - beforePath;
      const walking = heading !== null;
      if (breakHall && actor.seat && !walking && !actor.path.length) {
        position.x = actor.seat.x;
        position.z = actor.seat.z;
      }
      if (walking) {
        const turn = heading - actor.model.rotation.y;
        actor.model.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * turnBlend;
      }
      else if (actor.seat) actor.model.rotation.y = actor.seat.yaw;
      const pose = walking ? 'idle' : actor.action;
      const animated = walking || pose === 'wave' || pose === 'tea';
      if (actor.figure) {
        const action = walking ? 'Walk' : actor.seat || pose === 'sit' ? 'Sit' : pose === 'wave' ? 'Greeting' : pose === 'tea' ? 'Talk' : 'Idle';
        if (actor.model.visible) actor.figure.update(action, dt);
        if (id === selfId && renderer.domElement.dataset.playerPose !== action) renderer.domElement.dataset.playerPose = action;
      } else if (animated || actor.pose !== pose || actor.wasWalking) {
        poseCharacter(actor.model, pose, walking, t);
        actor.poseHeight = position.y;
        actor.pose = pose;
      }
      actor.wasWalking = walking;
      hasMotion ||= animated || Boolean(actor.figure && actor.model.visible);
      const floor = interior ? 0 : mainGroundHeight(position);
      actor.floor = Math.abs(floor - actor.floor) < .003 ? floor
        : actor.floor + (floor - actor.floor) * floorBlend;
      position.y = actor.poseHeight + actor.floor - (!walking && breakHall && actor.seat ? .11 : 0);
      actor.shadow.position.set(position.x, .025 + actor.floor, position.z);
      if (id !== selfId) continue;
      if (followPlayer && !portraitMode) {
        cameraDelta.set(position.x, 1 + actor.floor, position.z).sub(controls.target);
        hasMotion ||= cameraDelta.lengthSq() > .0025;
        cameraDelta.multiplyScalar(1 - Math.exp(-dt * 10));
        camera.position.add(cameraDelta);
        controls.target.add(cameraDelta);
      }
      if (arrival && !actor.path.length && Math.hypot(position.x - arrival.entrance.x, position.z - arrival.entrance.z) < 1.5) {
        const place = arrival;
        arrival = null;
        onTravelStatus?.('已到达' + place.name);
        onPlace?.(place.type);
      }
    }
    controls.dampingFactor = 1 - .95 ** (dt * 60);
    controls.update(dt);
    const active = depthStarted !== null || hasMotion || now - lastCameraInput < 300;
    const interval = overlay ? 83 : active ? 0 : compact ? (breakHall ? 42 : 55) : 15;
    if (now - lastRender < interval) return;
    lastRender = now;
    let dollyDistance = 0;
    const baseZoom = camera.zoom;
    const baseFov = camera.fov;
    const baseFar = camera.far;
    if (depthStarted !== null) {
      const progress = THREE.MathUtils.clamp((now - depthStarted) / 2350, 0, 1);
      if (progress >= 1) {
        depthStarted = null;
      } else if (camera.isOrthographicCamera) {
        zoomFrame(baseZoom * (1 - .18 * Math.sin(Math.PI * progress)));
      } else {
        // Keep the target's projected scale stable as the lens widens.
        const reveal = THREE.MathUtils.smoothstep(progress, .15, 1);
        const nearLens = Math.tan(THREE.MathUtils.degToRad(baseFov / 2));
        const lens = Math.tan(THREE.MathUtils.degToRad(6)) * (nearLens / Math.tan(THREE.MathUtils.degToRad(6))) ** reveal;
        const scale = nearLens / lens;
        baseCameraPosition.copy(camera.position);
        depthOffset.subVectors(camera.position, controls.target);
        dollyDistance = depthOffset.length() * (scale - 1);
        camera.position.copy(controls.target).addScaledVector(depthOffset, scale);
        camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(lens));
        camera.far += dollyDistance;
        camera.updateProjectionMatrix();
      }
    }
    if (sceneryVisibility) {
      orbitPosition.copy(camera.position);
      sceneryVisibility.keepCameraOutside(camera.position, controls.target);
      if (islandContains(camera.position.x, camera.position.z)) {
        const clearance = terrainHeight(camera.position.x, camera.position.z) + .85;
        if (camera.position.y < clearance) {
          camera.position.y = clearance;
          camera.lookAt(controls.target);
        }
      }
    }
    if (now >= nextCutaway) {
      nextCutaway = now + 33;
      const player = actors.get(selfId);
      if (sceneryVisibility) {
        if (player && (cutawayPlayerId !== player.model.id || cutawaySeason !== currentSeason.id
          || cutawayCamera.distanceToSquared(camera.position) > .0001
          || cutawayPlayer.distanceToSquared(player.model.position) > .0001)) {
          cutawayCamera.copy(camera.position);
          cutawayPlayer.copy(player.model.position);
          cutawayPlayerId = player.model.id;
          cutawaySeason = currentSeason.id;
          player.setSilhouette?.(sceneryVisibility.isObscured(camera.position, player.model.position));
        }
      } else {
        if (breakHall) landscape.updateCutaway(camera.position);
        if (player) cutawayFocus.copy(player.model.position).addScaledVector(THREE.Object3D.DEFAULT_UP, 1.85);
        else cutawayFocus.copy(controls.target);
        updateSceneryCutaway(camera.position, cutawayFocus);
      }
    }
    if (scene.fog) {
      // Orthographic pullback changes view-space depth without making the island farther from the focus.
      const fogOffset = camera.isOrthographicCamera
        ? Math.max(0, camera.position.distanceTo(controls.target) - defaultCameraDistance)
        : dollyDistance;
      scene.fog.near = fogNear + fogOffset;
      scene.fog.far = fogFar + fogOffset;
    }
    camera.updateMatrixWorld();
    landscape.updateDetail?.(camera.position, detail());
    viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    viewFrustum.setFromProjectionMatrix(viewProjection);
    landscape.updateChunks?.(viewFrustum);
    updateLandmarkLabels();
    const cameraChanged = !labelView.equals(camera.matrixWorld) || !labelLens.equals(camera.projectionMatrix)
      || lastLabelWidth !== viewportWidth || lastLabelHeight !== viewportHeight;
    if (cameraChanged) {
      labelView.copy(camera.matrixWorld);
      labelLens.copy(camera.projectionMatrix);
      lastLabelWidth = viewportWidth;
      lastLabelHeight = viewportHeight;
    }
    for (const [id, actor] of actors) {
      const position = actor.model.position;
      actorBounds.center.set(position.x, position.y + 1.45, position.z);
      actor.model.visible = actor.shadow.visible = id === selfId || viewFrustum.intersectsSphere(actorBounds);
      if (!actor.label?.isConnected) {
        actor.label = container.querySelector(`.world-person[data-id="${id}"]`);
        actor.labelLocation = null;
      }
      const label = actor.label;
      if (!label) continue;
      if (!cameraChanged && actor.labelLocation?.equals(position)) continue;
      (actor.labelLocation ??= new THREE.Vector3()).copy(position);
      const p = labelPosition.copy(position);
      p.y += 3.55;
      p.project(camera);
      const onScreen = Math.abs(p.z) <= 1 && Math.abs(p.x) <= 1.1 && Math.abs(p.y) <= 1.2;
      const display = onScreen ? '' : 'none';
      if (label.style.display !== display) label.style.display = display;
      if (!onScreen) continue;
      const left = Math.round((p.x + 1) * viewportWidth / 2) + 'px';
      const top = Math.round((-p.y + 1) * viewportHeight / 2) + 'px';
      if (label.style.left !== left) label.style.left = left;
      if (label.style.top !== top) label.style.top = top;
    }
    if (hero.visible) hero.rotation.y = Math.sin(t * .2) * .2;
    const waterEnabled = diagnostic('water');
    for (const surface of landscape.water) surface.visible = waterEnabled;
    if (waterEnabled) landscape.updateWater?.(t, scene.background, detail());
    landscape.updateWind?.(t);
    if (waterEnabled && !currentSeason.snow && landscape.water.length) landscape.water[0].material.opacity = .82 + Math.sin(t * .8) * .04;
    const ecologyStart = measuring ? performance.now() : 0;
    const debug = monitor?.ecologyDebug();
    const environment = debug && (debug.weather || debug.period) ? {
      ...currentSeason,
      rain: debug.weather ? debug.weather === 'rain' : currentSeason.rain,
      snow: debug.weather ? debug.weather === 'snow' : currentSeason.snow,
      solar: debug.period ? { night: debug.period === 'evening' } : currentSeason.solar,
      phase: debug.period ? { ...currentSeason.phase, id: debug.period } : currentSeason.phase
    } : currentSeason;
    const ecosystem = ecology.update(t, dt, Date.now() + worldTimeOffset, environment, camera,
      actors.get(selfId)?.model.position, detail(), diagnostic('npc'), diagnostic('ecology'), debug);
    if (ecosystem) {
      activeWildlife = ecosystem.visible;
      activeResidents = ecosystem.npc;
      ecologyDetails = ecosystem;
      const visibleResidents = ecosystem.originalResidents.join(',');
      if (renderer.domElement.dataset.originalResidents !== visibleResidents) {
        renderer.domElement.dataset.originalResidents = visibleResidents;
      }
    }
    if (measuring) actorMs += performance.now() - ecologyStart;
    if (breakHall) {
      const { singer, spotlight } = landscape;
      singer.visible = diagnostic('npc') && viewFrustum.intersectsSphere(singerBounds);
      if (singer.visible) {
        const started = measuring ? performance.now() : 0;
        singer.rotation.y = Math.sin(t * 1.15) * .19;
        singer.userData.head.rotation.z = Math.sin(t * 1.8) * .085;
        singer.userData.arms[0].rotation.x = -.95 + Math.sin(t * 2.4) * .15;
        singer.userData.arms[1].rotation.z = .35 + Math.sin(t * 1.7) * .22;
        activeNpc = 1;
        if (measuring) actorMs += performance.now() - started;
      }
      spotlight.intensity = 43 + 9 * Math.sin(t * 1.25);
      landscape.animateLights(t);
    } else {
      // Retain the sky's direction as the camera moves around the playable ground.
      sunDisc.position.copy(camera.position).add(skyDiscOffset);
      landscape.clouds.forEach((cloud, index) => {
        cloud.position.copy(camera.position);
        cloud.position.x += Math.sin(index + t * .035) * 2;
      });
      const particles = diagnostic('particles');
      rain.visible = particles && currentSeason.rain;
      weatherPoints.visible = particles && !currentSeason.rain;
      if (particles) updateWeather(now, t);
    }
    if (now > markerUntil) marker.visible = false;
    const shadows = !interior && detail() !== 'low' && diagnostic('shadows');
    if (renderer.shadowMap.enabled !== shadows) {
      renderer.shadowMap.enabled = shadows;
      renderer.shadowMap.needsUpdate = shadows;
    }
    renderer.info.reset();
    if (measuring && gpuTimer === undefined) gpuTimer = createGpuTimer(renderer.getContext());
    if (measuring) gpuTimer?.begin(now);
    const renderStarted = measuring ? performance.now() : 0;
    try {
      landscape.renderReflection?.(renderer, scene, camera, now, waterEnabled && !compact && detail() === 'high');
      if (!ink || !diagnostic('post') || !ink.render(scene, camera)) renderer.render(scene, camera);
    } finally {
      if (measuring) {
        const gpu = gpuTimer?.end();
        const cpu = performance.now() - frameStarted;
        const submitMs = performance.now() - renderStarted;
        if (now >= nextInventory) {
          nextInventory = now + 500;
          modelCount = 0;
          materials.clear();
          scene.traverseVisible(node => {
            if (!node.isMesh) return;
            modelCount++;
            if (Array.isArray(node.material)) for (const material of node.material) materials.add(material);
            else materials.add(node.material);
          });
          materialCount = materials.size;
        }
        monitor.frame(now, cpu, renderer.info.render, renderScale, {
          gpu, submitMs, pathMs, actorMs, activeNpc: activeNpc + activeResidents, activeWildlife, quality, modelCount, materialCount, memory: renderer.info.memory,
          activeChunks: landscape.activeChunks?.(), ecosystem: ecologyDetails
        });
      }
    }
    if (firstFrame) {
      firstFrame = false;
      monitor?.sceneReady(performance.now() - loadStarted);
      if (!interior) {
        const layer = new THREE.Group();
        void import('./scene-models.js').then(({ addSceneModels }) => addSceneModels(layer, 'world', mainGroundHeight))
          .then(() => {
            if (disposed) disposeObject(layer);
            else { scene.add(layer); renderer.shadowMap.needsUpdate = renderer.shadowMap.enabled; }
          }).catch(error => console.warn('Scene model could not be loaded:', error.message));
      }
    }
    if (camera.zoom !== baseZoom) zoomFrame(baseZoom);
    if (sceneryVisibility) camera.position.copy(orbitPosition);
    if (dollyDistance > 0) {
      camera.position.copy(baseCameraPosition);
      camera.fov = baseFov;
      camera.far = baseFar;
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
    }
  }
  frameId = requestAnimationFrame(animate);
  renderer.domElement.addEventListener('webglcontextlost', event => {
    if (disposed) return;
    event.preventDefault();
    contextLost = true;
    gpuTimer = undefined;
    onContextLost?.();
  });
  renderer.domElement.addEventListener('webglcontextrestored', () => {
    if (disposed) return;
    contextLost = false;
    renderer.shadowMap.needsUpdate = true;
    resize();
    onReady?.('3D 场景已恢复');
  });
  onReady?.('3D 场景已就绪');
  function removePlayer(id) {
    const actor = actors.get(id);
    if (!actor) return;
    scene.remove(actor.model, actor.shadow);
    if (id === selfId) {
      delete renderer.domElement.dataset.playerModel;
      delete renderer.domElement.dataset.playerPose;
      delete renderer.domElement.dataset.playerDetail;
    }
    if (actor.figure) actor.figure.dispose();
    else disposeObject(actor.model, sharedActorGeometry);
    actors.delete(id);
  }
  function syncPlayer(person) {
    let actor = actors.get(person.id);
    const avatar = person.avatar;
    if (actor && ['species', 'hair', 'outfit', 'skin', 'style', 'accessory'].some(key => actor.avatar?.[key] !== avatar?.[key])) {
      removePlayer(person.id);
      actor = null;
    }
    const seat = person.seatId ? seatsById.get(person.seatId) ?? null : null;
    if (actor && actor.networkX === person.x && actor.networkY === person.y && actor.seat === seat) {
      actor.action = person.action;
      return;
    }
    const raw = toWorld(person.x, person.y);
    const target = interior || walkable(raw.x, raw.z) ? raw : nearestWalkable(raw);
    if (!actor) {
      const model = createCharacter(avatar, avatarGeometry);
      model.scale.setScalar(1.4);
      model.position.set(target.x, .04, target.z);
      model.userData.personId = person.id;
      const setSilhouette = sceneryVisibility && person.id === selfId ? addOccludedAvatarSilhouette(model) : null;
      scene.add(model);
      actor = { model, avatar, setSilhouette, shadow: addContactShadow(model), path: [],
        target, action: person.action, seat, poseHeight: .04, floor: interior ? 0 : mainGroundHeight(target) };
      actors.set(person.id, actor);
      if (hasOvergrownCharacter(avatar?.species)) {
        const entry = actor;
        const species = avatar.species;
        const lowDetail = !interior && (compact || person.id !== selfId);
        void createOvergrownCharacter(species, {lowDetail}).then(figure => {
          if (disposed || actors.get(person.id) !== entry) { figure.dispose(); return; }
          const current = entry.model;
          figure.model.position.copy(current.position);
          figure.model.quaternion.copy(current.quaternion);
          figure.model.userData.personId = person.id;
          scene.remove(current);
          disposeObject(current, sharedActorGeometry);
          scene.add(figure.model);
          entry.model = figure.model;
          entry.figure = figure;
          entry.poseHeight = 0;
          entry.setSilhouette = sceneryVisibility && person.id === selfId ? addOccludedAvatarSilhouette(figure.model) : null;
          if (person.id === selfId) {
            renderer.domElement.dataset.playerModel = 'overgrown-' + species;
            renderer.domElement.dataset.playerDetail = lowDetail ? 'low' : 'full';
          }
        }).catch(error => console.warn('OVERGROWN character asset failed', error));
      }
    } else if (Math.hypot(actor.target.x - target.x, actor.target.z - target.z) > .00001 || actor.seat !== seat) {
      const start = actor.model.position;
      if (breakHall) {
        if (actor.seat && !breakWalkable(start.x, start.z)) {
          const exit = breakSeatApproach(actor.seat);
          start.set(exit.x, start.y, exit.z);
        }
        actor.path = findBreakPath(start, seat ? breakSeatApproach(seat) : target);
      } else if (wishGrove) {
        actor.path = findWishPath(start, target);
      } else {
        actor.path = interior || canMoveStraight(start, target) ? [target] : findPath(start, target);
      }
      actor.target = target;
    }
    actor.networkX = person.x;
    actor.networkY = person.y;
    actor.action = person.action;
    actor.seat = seat;
  }
  return {
    sync(list, id) {
      selfId = id;
      hero.visible = heroShadow.visible = !id;
      const ids = new Set(list.map(person => person.id));
      for (const key of actors.keys()) if (!ids.has(key)) removePlayer(key);
      for (const person of list) syncPlayer(person);
    },
    syncPlayer,
    removePlayer,
    portrait() { portraitMode = !portraitMode; zoomFrame(portraitMode ? 4 : 1); const actor = actors.get(selfId)?.model || hero; if (portraitMode) { followPlayer=false;controls.target.copy(actor.position).add(new THREE.Vector3(0, 1.65, 0)); camera.position.copy(actor.position).add(new THREE.Vector3(3.7, 3.5, 7)); } else { followPlayer=true;controls.target.copy(actor.position).add(new THREE.Vector3(0,1,0));camera.position.copy(controls.target).add(new THREE.Vector3(24,22,29)); } },
    travel,
    cancelTravel() { arrival = null; },
    frameAt(x, y, z, distance = 1) {
      followPlayer = false;
      controls.target.set(x, y, z);
      zoomFrame(1 / distance);
      camera.position.copy(controls.target).addScaledVector(cameraOffset, camera.isOrthographicCamera ? 1 : distance);
      controls.update();
    },
    previewDepth() { depthStarted = performance.now(); },
    follow(){followPlayer=true;portraitMode=false;},
    locate(){zoomFrame(1);portraitMode=false;followPlayer=true;const p=actors.get(selfId)?.model.position||hero.position;controls.target.set(p.x,1,p.z);camera.position.copy(controls.target).add(cameraOffset);},
    overview(){zoomFrame(.32);portraitMode=false;followPlayer=false;if(wishGrove)return frameWishGrove();if(breakHall)return frameBreakHall();controls.target.set(0,0,calmTrial ? -9 : 0);camera.position.set(calmTrial ? 24 : 80,calmTrial ? 39 : 105,calmTrial ? 27 : 100);},
    setWishCount(count) { landscape.setWishCount?.(count); },
    setWorldTime(season) {
      worldTimeOffset = season.serverTime - Date.now();
      if (season.id !== currentSeason.id || season.snow !== currentSeason.snow || season.rain !== currentSeason.rain || Math.floor(season.serverTime / 60000) !== Math.floor(currentSeason.serverTime / 60000)) changeWorldTime(season);
    },
    interactWildlife(item, interaction) { ecology.interact(item, performance.now() / 1000, interaction); },
    feedPond(x, z) { ecology.feed(x, z, performance.now() / 1000); },
    playerPosition(){const p=actors.get(selfId)?.model.position;return p?{x:p.x,z:p.z}:null;},
    currentQuality: () => quality,
    quality(next = qualityLevels[(qualityLevels.indexOf(quality) + 1) % qualityLevels.length]) {
      if (next === quality || !qualityLevels.includes(next)) return quality;
      quality = next;
      resolutionStep = 0;
      frameSamples = sampleTime = stableWindows = 0;
      applyQuality();
      resize();
      return quality;
    },
    setHero(a) { scene.remove(hero); disposeObject(hero, sharedActorGeometry); hero = createCharacter(a, avatarGeometry); hero.traverse(object => { object.castShadow = false; }); hero.scale.setScalar(1.4); hero.position.set(0, .04, 1); hero.visible = !selfId; scene.add(hero); },
    dispose() { if (disposed) return; disposed = true; cancelAnimationFrame(frameId); observer.disconnect(); controls.dispose(); gpuTimer?.dispose(); sun.shadow.dispose(); ecology.dispose(); for (const [id, actor] of actors) if (actor.figure) removePlayer(id); disposeObject(scene); ink?.dispose(); renderer.dispose(); renderer.forceContextLoss(); renderer.domElement.remove(); landmarkLayer.remove(); }
  };
}
export function createPortrait(container, appearance) {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(32, 1, .1, 25); camera.position.set(2.5, 2.2, 5.3);
  const renderer = makeRenderer(true), model = createCharacter(appearance); scene.add(model); addLights(scene, false);
  container.classList.add('has-portrait'); container.prepend(renderer.domElement); const controls = new OrbitControls(camera, renderer.domElement); controls.target.set(0, 1.1, 0); controls.enablePan = false; controls.enableZoom = false; controls.enableDamping = true; controls.autoRotate = true; controls.autoRotateSpeed = 1;
  const observer = new ResizeObserver(() => { const w = container.clientWidth, h = Math.max(200, container.clientHeight - 28); camera.aspect = w / h; camera.updateProjectionMatrix(); renderer.setDrawingBufferSize(w, h, .86); }); observer.observe(container);
  let active = true, frameId, last = performance.now(), figure;
  if (hasOvergrownCharacter(appearance?.species)) {
    void createOvergrownCharacter(appearance.species).then(loaded => {
      if (!active) { loaded.dispose(); return; }
      figure = loaded;
      scene.remove(model);
      scene.add(figure.model);
    }).catch(error => console.warn('OVERGROWN character portrait failed', error));
  }
  function draw(now) {
    frameId = requestAnimationFrame(draw);
    const delta = Math.min(.08, (now - last) / 1000);
    last = now;
    if (document.hidden || !container.isConnected) return;
    controls.update(delta);
    figure?.update('Idle', delta);
    renderer.render(scene, camera);
  }
  frameId = requestAnimationFrame(draw);
  return () => { if (!active) return; active = false; cancelAnimationFrame(frameId); observer.disconnect(); controls.dispose(); figure?.dispose(); disposeObject(model); renderer.dispose(); renderer.forceContextLoss(); renderer.domElement.remove(); container.classList.remove('has-portrait'); };
}
