import { BREAK_HALL } from './break-hall.js';
import { WORLD_CALM_HALL } from './calm-trial.js';
import { BRIDGES, BRIDGE_RAIL_OFFSET, bridgeHeight, makeTerrain, riverBlocks, riverX } from './mountain-terrain.js';

export const WORLD = Object.freeze({ halfWidth: 48, halfDepth: 36, islandWidth: 58, islandDepth: 46, grid: 1 });
export const LANDMARKS = Object.freeze([
  { type: 'listen', name: '忘忧阁', subtitle: '有些话，可以写给自己', x: -30, z: -23, y: 7.5, entrance: { x: -30, z: -16 }, kind: 'house' },
  { type: 'calm', name: '静心堂', subtitle: '亭中有两席，坐下听风', ...WORLD_CALM_HALL, y: 7.3, kind: 'pavilion' },
  { type: 'break', name: '商K · 摸鱼厅', subtitle: '手头的事先搁一搁，听晚棠唱一曲', ...BREAK_HALL, y: 5.65, kind: 'breakHall' },
  { type: 'wish', name: '许愿树', subtitle: '挂一枚心愿在枝头', x: 30, z: -24, y: 9, entrance: { x: 30, z: -18 }, kind: 'tree' },
  { type: 'library', name: '藏书楼', subtitle: '随手翻一页，读一句喜欢的', x: 35, z: -1, y: 9, entrance: { x: 35, z: 6 }, kind: 'library' },
  { type: 'letter', name: '时间信箱', subtitle: '留封信，等以后的自己拆开', x: 29, z: 25, y: 7.3, entrance: { x: 29, z: 31 }, kind: 'post' },
  { type: 'mood', name: '观心台', subtitle: '心上是晴是雨，都可记下', x: 0, z: 28, y: 5, entrance: { x: 0, z: 23 }, kind: 'platform' },
  { type: 'release', name: '放下池', subtitle: '把一桩心事交给流水', x: -30, z: 23, y: 4.5, entrance: { x: -30, z: 13 }, kind: 'pond' },
  { type: 'home', name: '我的庭院', subtitle: '回来翻翻旧日的心情与信', x: -36, z: 0, y: 7.3, entrance: { x: -36, z: 7 }, kind: 'home' }
]);
export const terrainHeight = makeTerrain(LANDMARKS);
// The standing avatar's shoulders measure about 1.53 units at world scale.
const radius = .82;
function solidProp(x, z, width, depth, clearance = radius) {
  return { x1: x - width / 2 - clearance, x2: x + width / 2 + clearance,
    z1: z - depth / 2 - clearance, z2: z + depth / 2 + clearance };
}
export const BREAK_STEPS = { x: BREAK_HALL.x, z: BREAK_HALL.z + 1, width: 5.4, depth: 3.6, top: .14 };
export const WAYSTONE = { x: 7.1, z: 10.8, angle: -.35 };
export const COURTYARD_BENCHES = [-7, 7].flatMap(x => [-6, 6].map(z => ({ x, z, width: 3, depth: .7 })));
export const ENTRANCE_LAMPS = LANDMARKS.map(place => ({ x: place.entrance.x + 2.2, z: place.entrance.z }));
export const COURTYARD_LAMPS = [-30, -15, 0, 15, 30].flatMap(x =>
  [-24, 0, 24].map(z => ({ x: x + 3, z })));
const home = LANDMARKS.find(place => place.type === 'home');
const letter = LANDMARKS.find(place => place.type === 'letter');
const mood = LANDMARKS.find(place => place.type === 'mood');
export const HOME_FENCES = [-5, 5].map(offset => ({ x: home.x, z: home.z + offset, width: 12.12, depth: .16 }));
export const MAILBOXES = [-2.8, -1.4, 1.4, 2.8].map(offset => ({ x: letter.x + offset, z: letter.z + 5.2 }));
export const MOOD_RAIL = { x: mood.x, z: mood.z + 4, width: 10.12, depth: .14 };
export const COURTYARD_TREES = [];
for (let i = 0; i < 100; i++) {
  const x = Math.sin(i * 12.989) * 53, z = Math.cos(i * 17.11) * 40;
  if (Math.abs(x - BREAK_HALL.x) < 7 && Math.abs(z - (BREAK_HALL.z - 4)) < 7) continue;
  if (riverBlocks(x, z)) continue;
  if (Math.abs(x) < 8 || Math.abs(z) < 8 || Math.abs(Math.abs(x) - 30) < 9 || Math.abs(Math.abs(z) - 24) < 10) continue;
  COURTYARD_TREES.push({ x: Math.round(x), z: Math.round(z), height: 4 + i % 3 * .6, pink: i % 7 === 0 });
}

export const OBSTACLES = LANDMARKS.filter(l => !['platform', 'tree', 'pavilion', 'breakHall'].includes(l.kind)).map(l => l.kind === 'pond'
  ? solidProp(l.x, l.z, 16.7, 14.5)
  : solidProp(l.x, l.z, 12.6, 9));
export const STREET_PROPS = [
  { kind: 'stationer', x: -21, z: -24, width: 5.4, depth: 3.7 },
  { kind: 'market-stall', x: -38, z: -14, width: 3.4, depth: 2.3 },
  { kind: 'ginkgo', x: -38, z: -24, width: .65, depth: .65, height: 10.8 },
  { kind: 'ginkgo', x: -22, z: -30, width: .65, depth: .65, height: 13.7 }
];
for (const center of BRIDGES) for (const side of [-1, 1]) {
  OBSTACLES.push(solidProp(riverX(center), center + side * BRIDGE_RAIL_OFFSET, 13.83, .53, .14));
}
for (const prop of STREET_PROPS) OBSTACLES.push(solidProp(prop.x, prop.z, prop.width, prop.depth));
const wish = LANDMARKS.find(place => place.type === 'wish');
OBSTACLES.push(solidProp(wish.x, wish.z, .65, .65));
OBSTACLES.push(solidProp(WAYSTONE.x, WAYSTONE.z, 1.4, .9));
const { x: hallX, z: hallZ } = WORLD_CALM_HALL;
export const CALM_TABLE = { x: hallX, z: hallZ, width: 2.2, depth: 1.15 };
OBSTACLES.push(solidProp(CALM_TABLE.x, CALM_TABLE.z, CALM_TABLE.width, CALM_TABLE.depth));
for (const x of [hallX - 4, hallX + 4]) {
  for (const z of [hallZ - 3, hallZ + 3]) {
    OBSTACLES.push(solidProp(x, z, .3, .3));
  }
}
for (const side of [-1, 1]) {
  OBSTACLES.push(solidProp(BREAK_HALL.x + side * BREAK_HALL.postOffset, BREAK_HALL.z, BREAK_HALL.postWidth, BREAK_HALL.postDepth));
  OBSTACLES.push(solidProp(side * 3.7, 7.5, .9, .9));
}
for (const bench of COURTYARD_BENCHES) OBSTACLES.push(solidProp(bench.x, bench.z, bench.width, bench.depth));
for (const lamp of [...COURTYARD_LAMPS, ...ENTRANCE_LAMPS]) OBSTACLES.push(solidProp(lamp.x, lamp.z, .2, .2));
for (const tree of COURTYARD_TREES) OBSTACLES.push(solidProp(tree.x, tree.z, .65, .65));
for (const prop of [...HOME_FENCES, MOOD_RAIL]) OBSTACLES.push(solidProp(prop.x, prop.z, prop.width, prop.depth));
for (const box of MAILBOXES) OBSTACLES.push(solidProp(box.x, box.z, .7, .55));

export function mainGroundHeight({ x, z }) {
  if (Math.abs(x - hallX) < 5 && Math.abs(z - hallZ) < 3.75) return .24;
  if (Math.abs(x - BREAK_STEPS.x) < BREAK_STEPS.width / 2 && Math.abs(z - BREAK_STEPS.z) < BREAK_STEPS.depth / 2) return BREAK_STEPS.top;
  if (Math.abs(x - mood.x) < 6 && Math.abs(z - mood.z) < 4) return .05;
  return Math.max(bridgeHeight(x, z) ?? -Infinity, terrainHeight(x, z));
}
