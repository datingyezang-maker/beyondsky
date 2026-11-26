export const WISH_GROVE = Object.freeze({
  bounds: { left: -17, right: 17, north: -22, south: 17 },
  spawn: { x: 0, z: 11 },
  tree: { x: 0, z: -7 }
});

export function wishWalkable(x, z) {
  const { left, right, north, south } = WISH_GROVE.bounds;
  return Number.isFinite(x) && Number.isFinite(z)
    && x >= left - 1e-8 && x <= right + 1e-8 && z >= north - 1e-8 && z <= south + 1e-8
    && (Math.abs(x) > 2.6 || Math.abs(z - WISH_GROVE.tree.z) > 2.6);
}

export function wishLineClear(start, end) {
  let enter = 0, leave = 1;
  for (const [from, to, center] of [[start.x, end.x, 0], [start.z, end.z, WISH_GROVE.tree.z]]) {
    const delta = to - from;
    if (!delta) {
      if (Math.abs(from - center) > 2.6) return true;
      continue;
    }
    const a = (center - 2.6 - from) / delta, b = (center + 2.6 - from) / delta;
    enter = Math.max(enter, Math.min(a, b));
    leave = Math.min(leave, Math.max(a, b));
    if (enter > leave) return true;
  }
  return false;
}

const corners = [-3, 3].flatMap(x => [-3, 3].map(offset => ({ x, z: WISH_GROVE.tree.z + offset })));
export function findWishPath(start, end) {
  if (wishLineClear(start, end)) return [end];
  const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  let shortest = Infinity, path = [];
  for (const first of corners) {
    if (!wishLineClear(start, first)) continue;
    for (const last of corners) {
      if (!wishLineClear(first, last) || !wishLineClear(last, end)) continue;
      const length = distance(start, first) + distance(first, last) + distance(last, end);
      if (length < shortest) {
        shortest = length;
        path = first === last ? [first, end] : [first, last, end];
      }
    }
  }
  return path;
}
