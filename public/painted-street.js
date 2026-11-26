import * as THREE from './vendor/three.module.js';
import { LANDMARKS, STREET_PROPS, mainGroundHeight } from './world-layout.js';

export async function loadStreetArt(venue) {
  const grounds = ['spring','summer','autumn','winter'].map(id => 'ground-'+id);
  const worldNames = [...grounds,'distant-peaks','tea-snow','bamboo','lotus-bank','lantern-frame','academy', 'post-house', 'moon-gate', 'cat', 'dog', 'rabbit', 'pine-rockery', 'tea-lamplight', 'tea-house', 'stationer', 'market-stall', 'ginkgo', 'spring', 'summer', 'winter',
    'flagstones', 'jade-front', 'jade-back', 'rust-front', 'rust-back', 'scholar', 'server'];
  const names = {world:worldNames, calm:[...grounds,'bamboo','flagstones'], wish:['spring','summer','ginkgo','winter','pine-rockery'],break:['lantern-frame','flagstones']}[venue];
  const loader = new THREE.TextureLoader();
  const results = await Promise.allSettled(names.map(name => loader.loadAsync('/assets/gongbi/' + name + '.webp')));
  if (results.some(result => result.status === 'rejected')) {
    for (const result of results) if (result.status === 'fulfilled') result.value.dispose();
    return null;
  }
  const maps = Object.fromEntries(names.map((name, index) => {
    const map = results[index].value;
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    if (names[index].startsWith('ground-')) map.wrapS = map.wrapT = THREE.MirroredRepeatWrapping;
    return [name, map];
  }));
  return maps;
}

export function paintedResident(maps, front, back = front, height = 2.28) {
  const body = new THREE.Sprite(new THREE.SpriteMaterial({ map: maps[front], alphaTest: .24, transparent: false }));
  body.center.set(.5, 0);

  function pose(yaw, camera, walking, time, night) {
    const angle = Math.atan2(camera.matrixWorld.elements[8], camera.matrixWorld.elements[10]);
    const map = maps[Math.cos(yaw - angle) < -.15 ? back : front];
    body.material.map = map;
    body.scale.set(height * map.image.width / map.image.height, height, 1);
    body.position.y = walking ? .033 * Math.abs(Math.sin(time * 7)) : 0;
    body.material.rotation = walking ? .015 * Math.sin(time * 7) : 0;
    body.material.color.set(night ? '#9ea9bc' : '#ffffff');
  }
  return { body, pose };
}

export function addPaintedStreet(root, maps, initialSeason, groves) {
  const plane = new THREE.PlaneGeometry(1, 1).translate(0, .5, 0);
  const trees = [], panels = [], destinations = [];
  const alphaMasks = new Map();
  const venues = {'tea-house':'listen',academy:'library','post-house':'letter','moon-gate':'home'};
  function place(name, x, z, width, height) {
    const map = maps[name];
    const material = new THREE.MeshLambertMaterial({ map, alphaTest: .32, side: THREE.DoubleSide,
      emissive: '#ffffff', emissiveMap: map, emissiveIntensity: .27 });
    const mesh = new THREE.Mesh(plane, material);
    mesh.name = name;
    if (venues[name]) {
      const mask = document.createElement('canvas');
      mask.width = mask.height = 96;
      const brush = mask.getContext('2d');
      brush.drawImage(map.image,0,0,96,96);
      alphaMasks.set(mesh,brush.getImageData(0,0,96,96).data);
      destinations.push(mesh);
    }
    mesh.position.set(x, mainGroundHeight({x,z}) + .06, z);
    mesh.scale.set(width, height, 1);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.rotation.y = Math.atan2(24,29);
    panels.push(mesh);
    root.add(mesh);
    if (name === 'ginkgo') trees.push(mesh);
  }
  for (const l of LANDMARKS) {
    const model = {library:['academy',12.5,13],letter:['post-house',11.7,12],home:['moon-gate',12.4,10.8]}[l.type];
    if (model) place(model[0],l.x,l.z+2,model[1],model[2]);
  }
  place('lotus-bank', -35, 22, 4.8, 2.6);
  place('pine-rockery', -8, 31, 13, 6);
  place('bamboo', -5.9, -28, 5, 6.4);
  place('lantern-frame', 20, -11, 4.3, 5.2);
  place('pine-rockery', -46, -26, 22, 11);
  place('pine-rockery', -32, -37, 19, 8.3);
  place('tea-house', -30, -21, 14.2, 14);
  for (const prop of [...STREET_PROPS,...groves]) place(prop.art, prop.x, prop.z, prop.displayWidth, prop.height);
  // Soft contact at ground level avoids a detached upright-card shadow.
  const stamp = document.createElement('canvas');
  stamp.width = stamp.height = 128;
  const ctx = stamp.getContext('2d');
  const falloff = ctx.createRadialGradient(64,64,0,64,64,64);
  falloff.addColorStop(0,'rgba(55,42,31,.46)');
  falloff.addColorStop(.65,'rgba(55,42,31,.23)');
  falloff.addColorStop(1,'rgba(55,42,31,0)');
  ctx.fillStyle=falloff; ctx.fillRect(0,0,128,128);
  const shadowMaterial = new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(stamp),transparent:true,depthWrite:false});
  const shadowPlane = new THREE.PlaneGeometry(1,1).rotateX(-Math.PI/2);
  for(const panel of panels){
    const shadow = new THREE.Mesh(shadowPlane,shadowMaterial);
    shadow.position.copy(panel.position);shadow.position.y+=.05;
    shadow.scale.set(panel.scale.x*1.12,1,panel.scale.x*.49);
    root.add(shadow);
  }
  function season(id) {
    const tea = panels.find(panel => panel.name === 'tea-house');
    tea.material.map = id === 'winter' ? maps['tea-snow'] : maps['tea-house'];
    const map = id === 'autumn' ? maps.ginkgo : maps[id];
    for (const tree of trees) tree.material.map = tree.material.emissiveMap = map;
  }
  season(initialSeason.id);
  return {
    season,
    destination(raycaster) {
      for (const hit of raycaster.intersectObjects(destinations,false)) {
        const x = THREE.MathUtils.clamp(Math.floor(hit.uv.x*96),0,95);
        const y = THREE.MathUtils.clamp(Math.floor((1-hit.uv.y)*96),0,95);
        if (alphaMasks.get(hit.object)[4*(y*96+x)+3] > 96) return venues[hit.object.name];
      }
      return null;
    },
    night(value) {
      for (const panel of panels) {
        const lanterns = value && panel.name === 'tea-house';
        panel.material.emissiveMap = lanterns ? maps['tea-lamplight'] : panel.material.map;
        panel.material.emissiveIntensity = lanterns ? 2.3 : value ? .065 : .27;
      }
    },
    face(camera) {
      const yaw = Math.atan2(camera.matrixWorld.elements[8], camera.matrixWorld.elements[10]);
      for (const panel of panels) panel.rotation.y = yaw;
    }
  };
}
export function venueIllustration(root, map, x, y, z, width, height) {
  const material = new THREE.SpriteMaterial({map, alphaTest:.28, transparent:false});
  const sprite = new THREE.Sprite(material);
  sprite.center.set(.5,0);
  sprite.position.set(x,y,z);
  sprite.scale.set(width,height,1);
  root.add(sprite);
  return sprite;
}
