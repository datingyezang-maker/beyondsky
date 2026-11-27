import { LANDMARKS } from './world-layout.js';
import { findPath, nearestWalkable } from './navigation.js';
import { BREAK_HOST_SEAT, findBreakPath } from './break-hall.js';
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
export const residentModels = Object.freeze({
  'tea-host': 'raccoon', 'paper-seller': 'hedgehog', 'fruit-seller': 'hedgehog',
  caretaker: 'raccoon', reader: 'hedgehog', courier: 'raccoon', angler: 'hedgehog',
});

export const residents = {
  world: [
    { id: 'tea-host', species: 'fox', name: '阿棠', job: '茶坊伙计', character: '爽朗', home: point(-34,-15), work: point(-31,-16), workState: '招呼茶客', line: '茶温正好，进来歇歇脚。' },
    { id: 'paper-seller', art: 'scholar', name: '季砚', job: '纸铺掌柜', character: '温和', home: point(-26,-14), work: point(-21,-19), workState: '晾晒新纸', line: '新到的竹纸细密，最宜小楷。' },
    { id: 'fruit-seller', species: 'rabbit', name: '梨娘', job: '果商', character: '开朗', home: point(-32,-13), work: point(-35,-12), workState: '分拣时果', line: '这一篮是今早刚摘的。' },
    { id: 'caretaker', name: '青岫', job: '庭院照料人', character: '安静', home: entrance('listen'), work: entrance('calm'), workState: '照看竹林', line: '风过竹梢时，石阶也像有了声音。' },
    { id: 'reader', name: '阿砚', job: '藏书人', character: '专注', home: entrance('home'), work: entrance('library'), workState: '整理书卷', line: '藏书楼背风，适合慢慢看完一页。' },
    { id: 'courier', name: '小驿', job: '邮差', character: '爽朗', home: entrance('mood'), work: entrance('letter'), workState: '收信', line: '今天又有人把一封信寄给未来。' },
    { id: 'angler', name: '江澈', job: '护湖人', character: '随和', home: point(-25, 12), work: entrance('release'), workState: '看护鱼群', line: '等湖面平静下来，就能看见鱼儿的尾巴。' }
  ],
  calm: [{ id: 'calm-gardener', name: '听竹', job: '竹林照料人', character: '温和', home: point(2, -6), work: point(2, -21), workState: '清扫竹径', line: '竹梢一晃，风就有了形状。' }],
  wish: [{ id: 'wish-keeper', name: '花晴', job: '树园照料人', character: '开朗', home: point(-6, 6), work: point(-5, -8), workState: '整理花枝', line: '愿签随风翻面，也总会落回枝头。' }],
  break: [{ id: 'hall-host', name: '冬梨', job: '会场招待', character: '热心', seat: BREAK_HOST_SEAT,
    promptRadius: 8, home: BREAK_HOST_SEAT, work: BREAK_HOST_SEAT, workState: '坐着听歌', line: '你好呀，来听晚棠唱歌吗？旁边还有空位。' }]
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

const hour = 3_600_000;
const day = 24 * hour;
const schedule = [
  [0, false, '睡觉'], [5, false, '整理随身物品'], [7, true, '工作'],
  [11.5, true, '喝茶歇脚'], [13.5, true, '工作'], [17, true, '观赏远山'],
  [20, false, '返回住处'], [22.5, false, '休息']
];

export function residentStateAt(scene, resident, now, environment, output = {}) {
  if (resident.seat) {
    const { x, z, yaw } = resident.seat;
    return Object.assign(output, { x, z, yaw, walking: false, seated: true, state: resident.workState });
  }
  const { route, lengths, distance, offset } = residentRoute(scene, resident);
  const local = ((now + 8 * hour + (offset - 23) * 45_000) % day + day) % day;
  let slot = schedule.length - 1;
  while (slot > 0 && local < schedule[slot][0] * hour) slot--;
  const [start, atWork, activity] = schedule[slot];
  const previousAtWork = schedule[(slot + schedule.length - 1) % schedule.length][1];
  const travel = Math.max(1, distance / 2.6) * 1000;
  const since = local - start * hour;
  const commute = atWork !== previousAtWork && since < travel;
  const fraction = commute ? since / travel : 1;
  let location = atWork ? fraction : 1 - fraction;
  let outward = atWork;
  let walking = commute;
  if (!commute && activity !== '睡觉' && activity !== '休息' && !environment.rain && !environment.snow) {
    // A short walk near the current destination keeps the village active between commutes.
    const loop = (since + offset * 1000) % 74_000;
    if (loop < 13_000 && distance > 2.6) {
      const progress = loop / 6500;
      const stroll = (progress < 1 ? progress : 2 - progress) * Math.min(.45, 6.5 / distance);
      location = atWork ? 1 - stroll : stroll;
      outward = atWork ? progress >= 1 : progress < 1;
      walking = true;
    }
  }
  const currentDistance = distance * location;
  const index = lengths.findIndex((value, i) => i > 0 && value >= currentDistance);
  const from = route[Math.max(0, index - 1)], to = route[index] ?? from;
  const part = index > 0 ? (currentDistance - lengths[index - 1]) / (lengths[index] - lengths[index - 1]) : 0;
  output.x = from.x + (to.x - from.x) * part;
  output.z = from.z + (to.z - from.z) * part;
  output.yaw = Math.atan2(to.x - from.x, to.z - from.z) + (outward ? 0 : Math.PI);
  output.walking = route.length > 1 && walking;
  output.state = output.walking ? (commute ? (atWork ? '前往工作地点' : '返回住处') : '沿路散步')
    : environment.rain && activity !== '睡觉' ? '休息避雨' : activity === '工作' ? resident.workState : activity;
  return output;
}
