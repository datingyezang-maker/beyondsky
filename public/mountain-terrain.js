export const TERRAIN_STEP = 2;
export const RIVER_Y = -.3;
export const BRIDGES = [-16, 1, 13, 34];
export const BRIDGE_RAIL_OFFSET = 2.59;
export const riverX = z => -15 + 2.3 * Math.sin(z * .105) + .8 * Math.sin(z * .24);
export const riverHalfWidth = z => 2.6 + .55 * Math.cos(z * .16);
export const bridgeAt = z => BRIDGES.find(center => Math.abs(z - center) <= 2.6);
export const riverBlocks = (x, z) =>
  Math.abs(x - riverX(z)) <= riverHalfWidth(z) + .65 && bridgeAt(z) === undefined;
export const islandContains = (x, z) => (x / 59) ** 4 + (z / 47) ** 4 <= 1;
const clamp = value => Math.max(0, Math.min(1, value));
const smooth = value => { const t = clamp(value); return t * t * (3 - 2 * t); };
const hills = [
  [-48, -30, 10, 11], [48, -36, 12, 13], [-46, 33, 8, 10],
  [46, 20, 7.5, 11], [9, 15, 3.8, 11], [21, -20, 4.6, 9], [-2, -12, 3.5, 11]
];

export function makeTerrain(landmarks) {
  const pads = landmarks.flatMap(({ x, z, entrance, kind }) => [
    { x, z, width: kind === 'pond' ? 10 : 7, depth: kind === 'pond' ? 9 : 5.5 },
    { x: entrance.x, z: entrance.z, width: 3.2, depth: 3.2 }
  ]);
  const sculpt = (x, z) => {
    let height = .42 * (Math.sin(x * .19 + z * .09) + Math.cos(z * .2 - x * .11)) + .38;
    for (const [cx, cz, peak, spread] of hills) {
      const radial = ((x - cx) ** 2 + (z - cz) ** 2) / (spread * spread);
      height += peak * Math.exp(-radial * 1.65);
    }
    let free = 1;
    for (const pad of pads) {
      const beyond = Math.max(Math.abs(x - pad.x) - pad.width, Math.abs(z - pad.z) - pad.depth);
      free = Math.min(free, smooth(beyond / 6));
    }
    height *= free;
    const bank = smooth((Math.abs(x - riverX(z)) - riverHalfWidth(z) + .45) / 2.1);
    height = -1.75 + (height + 1.75) * bank;
    const radius = Math.hypot((x + 30) / 8.5, (z - 23) / 7.5);
    const lake = smooth((radius - .84) / .28);
    return -.92 + (height + .92) * lake;
  };
  const heights = new Float32Array(61 * 49);
  for (let row = 0; row < 49; row++) for (let column = 0; column < 61; column++) {
    heights[row * 61 + column] = sculpt(-60 + column * 2, -48 + row * 2);
  }
  // Match the same triangle diagonal used by the rendered heightfield.
  return (x, z) => {
    const u = clamp((x + 60) / 120) * 60, v = clamp((z + 48) / 96) * 48;
    const i = Math.min(59, Math.floor(u)), j = Math.min(47, Math.floor(v));
    const a = u - i, b = v - j, idx = j * 61 + i;
    const h00 = heights[idx], h10 = heights[idx + 1], h01 = heights[idx + 61], h11 = heights[idx + 62];
    return a + b <= 1 ? h00 + (h10 - h00) * a + (h01 - h00) * b
      : h11 + (h01 - h11) * (1 - a) + (h10 - h11) * (1 - b);
  };
}

export function bridgeHeight(x, z) {
  const center = bridgeAt(z);
  if (center === undefined) return null;
  const distance = Math.abs(x - riverX(center));
  return distance < 6.6 ? .22 + .96 * Math.cos(distance / 6.6 * Math.PI / 2) : null;
}

const crossings = [
  [-16, 3.1, .105, 1.95], [1, 2.9, .16, 2.15],
  [13, 3.2, .13, 1.85], [34, 1.6, .12, 1.5],
].map(([z, amplitude, frequency, width]) => ({ z, x: riverX(z), amplitude, frequency, width }));

export function trailDistance(x, z) {
  let distance = Math.min(
    Math.abs(x - 3.5 * Math.sin(z * .13)) - 2.05,
    Math.abs(Math.abs(x) - 31 - 2.2 * Math.sin(z * .16)) - 1.7,
  );
  for (const crossing of crossings) {
    const offset = x - crossing.x;
    const approach = Math.sign(offset) * Math.max(0, Math.abs(offset) - 6.6);
    const center = crossing.z + crossing.amplitude * Math.sin(approach * crossing.frequency);
    distance = Math.min(distance, Math.abs(z - center) - crossing.width);
  }
  return distance;
}

export function isTrail(x, z) {
  return trailDistance(x, z) < 0;
}
