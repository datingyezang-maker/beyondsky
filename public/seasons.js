export const SEASONS = Object.freeze([
  { id:'spring', name:'春', title:'春樱初绽', range:'00:00–06:00', weather:'花瓣轻落', sky:'#c8e2df', fog:'#e0eadb', grass:['#a6bf86','#b8ce94','#94b377','#c5d6a1'], leaf:['#8fbf79','#a4cc8b','#7fad6a','#b5d99c'], blossom:['#f1becb','#f7d3d7','#dda8ba','#ffe0df'], roof:['#658e83','#769b8c','#567f77','#8eab96'], water:'#9acbc5', sun:'#fff0d6', particle:'#edb7c9', snow:false, rain:false },
  { id:'summer', name:'夏', title:'绿荫听雨', range:'06:00–12:00', weather:'细雨与荷香', sky:'#acd5d8', fog:'#c7dfd7', grass:['#7ca25d','#8eb66d','#6b9453','#a4c17f'], leaf:['#4f8c58','#69a16a','#407c50','#83b67b'], blossom:['#6fa56a','#85b578','#5c965f','#a4c58d'], roof:['#4e7f73','#638e7e','#3e7168','#779d85'], water:'#65b0b3', sun:'#ebf2d8', particle:'#c0dce3', snow:false, rain:true },
  { id:'autumn', name:'秋', title:'枫叶寄书', range:'12:00–18:00', weather:'金叶与暖风', sky:'#e5d5b8', fog:'#e8dcc4', grass:['#bea36b','#cbb57b','#ad925e','#dcc68d'], leaf:['#c17f4f','#d69657','#a96240','#e3b571'], blossom:['#c46f59','#d68d62','#ab594b','#eab378'], roof:['#73857b','#879789','#65776e','#a0aa96'], water:'#a4b7a1', sun:'#ffdcaa', particle:'#cf8e4f', snow:false, rain:false },
  { id:'winter', name:'冬', title:'雪落归庭', range:'18:00–24:00', weather:'落雪与灯火', sky:'#bbcbd8', fog:'#d9e2e6', grass:['#e1e7e5','#edf0ec','#cfdbdc','#f8f7ee'], leaf:['#a9c0be','#c8d7d3','#8eaeb0','#e0e7e1'], blossom:['#d9dcdf','#eef0e9','#c0cdd0','#fff8ee'], roof:['#d6dfe1','#e6ecea','#c3d1d5','#f5f3e9'], water:'#b7d8e0', sun:'#e4e9fc', particle:'#ffffff', snow:true, rain:false }
]);

const HOUR = 3_600_000;
const BEIJING_OFFSET = 8 * HOUR;
const SEASON_HOURS = 6;
const PHASE_HOURS = 2;
const PHASES = [
  { id: 'morning', name: '早晨' },
  { id: 'noon', name: '正午' },
  { id: 'evening', name: '傍晚' }
];
const clockHour = hour => String(hour).padStart(2, '0') + ':00';

const solarPeriods = [
  [5, '深夜', '23:00–05:00', true],
  [7, '清晨', '05:00–07:00', false],
  [11, '上午', '07:00–11:00', false],
  [14, '正午', '11:00–14:00', false],
  [17, '下午', '14:00–17:00', false],
  [19, '黄昏', '17:00–19:00', false],
  [23, '夜晚', '19:00–23:00', true],
  [24, '深夜', '23:00–05:00', true]
];

export function seasonAt(timestamp = Date.now()) {
  const beijingTime = timestamp + BEIJING_OFFSET;
  const dayStart = Math.floor(beijingTime / (24 * HOUR)) * 24 * HOUR - BEIJING_OFFSET;
  const hour = Math.floor((timestamp - dayStart) / HOUR);
  const [, name, range, night] = solarPeriods.find(([end]) => hour < end);
  const index = Math.floor(hour / SEASON_HOURS);
  const phaseIndex = Math.floor((hour % SEASON_HOURS) / PHASE_HOURS);
  const phaseStart = index * SEASON_HOURS + phaseIndex * PHASE_HOURS;
  const phaseEnd = phaseStart + PHASE_HOURS;
  return {
    ...SEASONS[index],
    ...(index === 0 && phaseIndex === 0 ? { weather: '竹径薄雾 · 花瓣轻落' } : {}),
    index,
    phase: { ...PHASES[phaseIndex], range: clockHour(phaseStart) + '–' + clockHour(phaseEnd) },
    solar: { name, range, night },
    serverTime: timestamp,
    nextPhaseAt: dayStart + phaseEnd * HOUR,
    nextChangeAt: dayStart + (index + 1) * SEASON_HOURS * HOUR,
    timezone: 'Asia/Shanghai'
  };
}
export const seasonById = id => SEASONS.find(s=>s.id===id) || SEASONS[0];
