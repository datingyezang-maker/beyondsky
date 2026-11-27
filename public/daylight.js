import * as THREE from './vendor/three.module.js';

const stops = [
  // Beijing hour, sky, haze, direct light, sun strength, ambient strength
  [2, '#18243e', '#344058', '#a9bde5', .16, .73],
  [5, '#737e91', '#b5acaa', '#e3ad91', .39, 1.05],
  [7, '#d2d9cf', '#ddd4bd', '#ffe0ac', .78, 1.45],
  [11, '#a5c6d7', '#d9dbcc', '#fff1d6', .96, 1.58],
  [14, '#b9cbd0', '#e0d1b6', '#ffdfaa', .88, 1.49],
  [17, '#d8b394', '#d4baa5', '#ffc98c', .68, 1.28],
  [19, '#645f78', '#857f8e', '#efb09f', .38, 1.02],
  [21, '#263758', '#454e69', '#becdf1', .22, .84],
  [23, '#1e2d49', '#39465e', '#b4c6e9', .18, .78]
];
export function daylightAt(timestamp) {
  const hour = ((timestamp / 3600000 + 8) % 24 + 24) % 24;
  let end = stops.findIndex(stop => stop[0] > hour);
  if (end < 0) end = 0;
  const a = stops[(end + stops.length - 1) % stops.length], b = stops[end];
  const t = ((hour - a[0] + 24) % 24) / ((b[0] - a[0] + 24) % 24);
  const color = i => new THREE.Color(a[i]).lerp(new THREE.Color(b[i]), t);
  const angle = (hour - 6) * Math.PI / 12;
  const altitude = 14 + Math.abs(Math.sin(angle)) * 57;
  const position = [-55 * Math.cos(angle), altitude, -34];
  return { sky: color(1), fog: color(2), sun: color(3), discColor: color(3),
    position, disc: [position[0], altitude * .62, -94], tint: .68 + .28 * Math.max(0,-Math.sin(angle)),
    intensity: THREE.MathUtils.lerp(a[4], b[4], t), fill: THREE.MathUtils.lerp(a[5], b[5], t),
    morningMist: THREE.MathUtils.smoothstep(hour, 4.75, 5.75) * (1 - THREE.MathUtils.smoothstep(hour, 6.65, 8)),
    night: hour >= 18 || hour < 6 };
}
