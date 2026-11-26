import { LANDMARKS } from './world-layout.js';
import { findPath, nearestWalkable } from './navigation.js';
import { findBreakPath } from './break-hall.js';
import { findWishPath } from './wish-grove.js';

export const habitat = {
  world: [
    ['sparrow', 7, -6, 12, 11], ['swallow', 6, 25, 3, 17],
    ['egret', 3, -28, 19, 8], ['crow', 4, 34, -21, 13],
    ['butterfly', 9, 7, -25, 5], ['bee', 5, 26, 31, 3],
    ['dragonfly', 6, -22, 20, 4], ['firefly', 12, 2, 23, 8],
    ['cat', 1, -28, -15, 4], ['cat', 1, 30, 6, 4],
    ['dog', 1, -37, 8, 4], ['rabbit', 2, 8, 18, 5], ['deer', 1, 41, -29, 5],
    ['squirrel', 2, 37, -17, 4], ['butterfly', 5, -40, 6, 4],
    ['koi', 7, -30, 23, 5], ['minnow', 9, -31, 23, 4], ['goldfish', 4, -28, 22, 4],
    ['duck', 2, -30, 22, 4], ['frog', 2, -34, 18, 1]
  ],
  calm: [['sparrow', 5, 6, -20, 5], ['butterfly', 8, -6, -18, 4], ['dragonfly', 4, -6, -10, 4]],
  wish: [['crow', 4, -8, -9, 9], ['squirrel', 2, 6, -10, 3], ['butterfly', 9, 7, -5, 4], ['firefly', 12, 0, -5, 8]],
  break: []
};

const entrance = key => LANDMARKS.find(place => place.type === key).entrance;
const point = (x, z) => ({ x, z });
export const residents = {
  world: [
    { id: 'caretaker', name: '青岫', job: '庭院照料人', character: '安静', home: entrance('listen'), work: entrance('calm'), workState: '照看竹林', line: '风过竹梢时，石阶也像有了声音。' },
    { id: 'reader', name: '阿砚', job: '藏书人', character: '专注', home: entrance('home'), work: entrance('library'), workState: '整理书卷', line: '藏书楼背风，适合慢慢看完一页。' },
    { id: 'courier', name: '小驿', job: '邮差', character: '爽朗', home: entrance('mood'), work: entrance('letter'), workState: '收信', line: '今天又有人把一封信寄给未来。' }
  ],
  calm: [{ id: 'calm-gardener', name: '听竹', job: '竹林照料人', character: '温和', home: point(2, -6), work: point(2, -21), workState: '清扫竹径', line: '竹梢一晃，风就有了形状。' }],
  wish: [{ id: 'wish-keeper', name: '花晴', job: '树园照料人', character: '开朗', home: point(-6, 6), work: point(-5, -8), workState: '整理花枝', line: '愿签随风翻面，也总会落回枝头。' }],
  break: [{ id: 'hall-host', name: '冬梨', job: '会场招待', character: '热心', home: point(0, 23), work: point(0, -3), workState: '巡视座位', line: '中间的过道留给还没找到座位的人。' }]
};
const routes = new Map();
function residentRoute(scene, resident) {
  if (routes.has(resident.id)) return routes.get(resident.id);
  const { home, work } = resident;
  const start = scene === 'world' ? nearestWalkable(home) : home;
  const goal = scene === 'world' ? nearestWalkable(work) : work;
  const path = scene === 'world' ? findPath(start, goal)
    : scene === 'wish' ? findWishPath(start, goal) : scene === 'break' ? findBreakPath(start, goal) : [goal];
  const route = [start];
  for (const next of path) {
    const last = route.at(-1);
    if (next.x !== last.x || next.z !== last.z) route.push(next);
  }
  const lengths = [0];
  for (let i = 1; i < route.length; i++) {
    lengths.push(lengths[i - 1] + Math.hypot(route[i].x - route[i - 1].x, route[i].z - route[i - 1].z));
  }
  const offset = [...resident.id].reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % 47;
  const cached = { route, lengths, distance: lengths.at(-1), offset };
  routes.set(resident.id, cached);
  return cached;
}
export const residentPath = (scene, resident) => residentRoute(scene, resident).route;

export function residentStateAt(scene, resident, now, environment, output = {}) {
  const { route, lengths, distance, offset } = residentRoute(scene, resident);
  const travel = Math.max(1, distance / 2.6);
  const stay = 20;
  const cycle = 2 * (travel + stay);
  const position = (now / 1000 + offset) % cycle;
  const outbound = position < travel + stay;
  const local = outbound ? position : position - travel - stay;
  const fraction = Math.min(1, local / travel);
  const currentDistance = distance * (outbound ? fraction : 1 - fraction);
  const index = lengths.findIndex((value, i) => i > 0 && value >= currentDistance);
  const walking = route.length > 1 && local < travel;
  const from = route[Math.max(0, index - 1)], to = route[index] ?? from;
  const part = index > 0 ? (currentDistance - lengths[index - 1]) / (lengths[index] - lengths[index - 1]) : 0;
  output.x = from.x + (to.x - from.x) * part;
  output.z = from.z + (to.z - from.z) * part;
  output.yaw = Math.atan2(to.x - from.x, to.z - from.z) + (outbound ? 0 : Math.PI);
  output.walking = walking;
  output.state = walking ? (outbound ? '沿路散步' : '返回住处')
    : outbound ? (environment.rain ? '休息避雨' : resident.workState)
      : environment.phase?.id === 'evening' ? '休息' : '整理随身物品';
  return output;
}
