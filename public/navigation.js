import { WORLD, OBSTACLES } from './world-layout.js';
import { riverBlocks } from './mountain-terrain.js';
export const obstacles = OBSTACLES;
export const WALK_SPEED = 8;

// Use the full movement budget even when a frame crosses several waypoints.
export function advanceRoute(position, path, distance) {
  let heading = null;
  let reached = 0;
  while (reached < path.length && distance > 0) {
    const waypoint = path[reached];
    const dx = waypoint.x - position.x;
    const dz = waypoint.z - position.z;
    const remaining = Math.hypot(dx, dz);
    if (remaining > 0) heading = Math.atan2(dx, dz);
    if (remaining > distance) {
      position.x += dx * distance / remaining;
      position.z += dz * distance / remaining;
      break;
    }
    position.x = waypoint.x;
    position.z = waypoint.z;
    distance -= remaining;
    reached++;
  }
  if (reached) path.splice(0, reached);
  return heading;
}
export const toWorld = (x, y) => ({ x: ((x - 12) / 76 - .5) * WORLD.halfWidth * 2, z: ((y - 53) / 33 - .5) * WORLD.halfDepth * 2 });
export const toNetwork = (x, z) => ({ x: (x / (WORLD.halfWidth*2) + .5) * 76 + 12, y: (z / (WORLD.halfDepth*2) + .5) * 33 + 53 });
export function walkable(x, z) { return Number.isFinite(x) && Number.isFinite(z) && x >= -WORLD.halfWidth && x <= WORLD.halfWidth && z >= -WORLD.halfDepth && z <= WORLD.halfDepth && !riverBlocks(x, z) && !obstacles.some(b => x >= b.x1 && x <= b.x2 && z >= b.z1 && z <= b.z2); }
const snap = v => Math.round(v / WORLD.grid) * WORLD.grid;
export function nearestWalkable(point) {
  const p = { x: Math.max(-WORLD.halfWidth, Math.min(WORLD.halfWidth, snap(point.x))), z: Math.max(-WORLD.halfDepth, Math.min(WORLD.halfDepth, snap(point.z))) };
  if (walkable(p.x, p.z)) return p;
  for (let r = 1; r < 100; r++) for (let d = -r; d <= r; d++) for (const [dx,dz] of [[d,-r],[d,r],[-r,d],[r,d]]) { const x = p.x + dx * WORLD.grid, z = p.z + dz * WORLD.grid; if (walkable(x, z)) return { x, z }; }
  return { x: 0, z: 0 };
}
export function canMoveStraight(start, end) {
  if (!walkable(start.x, start.z) || !walkable(end.x, end.z)) return false;
  const steps = Math.ceil(Math.hypot(end.x - start.x, end.z - start.z) * 2);
  for (let step = 1; step < steps; step++) {
    const part = step / steps;
    if (riverBlocks(start.x + (end.x - start.x) * part, start.z + (end.z - start.z) * part)) return false;
  }
  return !obstacles.some(box => {
    let entry = 0, exit = 1;
    for (const [origin, delta, min, max] of [
      [start.x, end.x - start.x, box.x1, box.x2],
      [start.z, end.z - start.z, box.z1, box.z2]
    ]) {
      if (!delta) {
        if (origin < min || origin > max) return false;
        continue;
      }
      const a = (min - origin) / delta, b = (max - origin) / delta;
      entry = Math.max(entry, Math.min(a, b));
      exit = Math.min(exit, Math.max(a, b));
      if (entry > exit) return false;
    }
    return true;
  });
}
const columns = WORLD.halfWidth * 2 / WORLD.grid + 1;
const rows = WORLD.halfDepth * 2 / WORLD.grid + 1;
const cellCount = columns * rows;
const cellIndex = ({ x, z }) => (z + WORLD.halfDepth) / WORLD.grid * columns + (x + WORLD.halfWidth) / WORLD.grid;
const cellPoint = index => ({
  x: index % columns * WORLD.grid - WORLD.halfWidth,
  z: Math.floor(index / columns) * WORLD.grid - WORLD.halfDepth
});
const passable = Uint8Array.from({ length: cellCount }, (_, index) => {
  const { x, z } = cellPoint(index);
  return Number(walkable(x, z));
});
const parents = new Int32Array(cellCount);
const queue = new Int32Array(cellCount);
const eastEdges = new Int8Array(cellCount);
const southEdges = new Int8Array(cellCount);

function canCross(parent, cell) {
  const edge = Math.min(parent, cell);
  const cache = Math.abs(parent - cell) === columns ? southEdges : eastEdges;
  if (!cache[edge]) cache[edge] = canMoveStraight(cellPoint(parent), cellPoint(cell)) ? 1 : -1;
  return cache[edge] === 1;
}

function reachableGridPoint(point) {
  const nearest = nearestWalkable(point);
  if (canMoveStraight(point, nearest)) return nearest;
  const x = snap(point.x), z = snap(point.z);
  let best, shortest = Infinity;
  for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) {
    const candidate = { x: x + dx * WORLD.grid, z: z + dz * WORLD.grid };
    const distance = Math.hypot(candidate.x - point.x, candidate.z - point.z);
    if (distance >= shortest || !canMoveStraight(point, candidate)) continue;
    best = candidate;
    shortest = distance;
  }
  return best;
}
export function findPath(start, end) {
  if (!walkable(start.x, start.z)) return [];
  const goal = walkable(end.x, end.z) ? end : nearestWalkable(end);
  const originPoint = reachableGridPoint(start), destinationPoint = reachableGridPoint(goal);
  if (!originPoint || !destinationPoint) return [];
  const origin = cellIndex(originPoint);
  const destination = cellIndex(destinationPoint);
  parents.fill(-1);
  parents[origin] = origin;
  queue[0] = origin;
  let tail = 1;
  const enqueue = (cell, parent) => {
    if (!passable[cell] || parents[cell] !== -1 || !canCross(parent, cell)) return;
    parents[cell] = parent;
    queue[tail++] = cell;
  };
  for (let head = 0; head < tail; head++) {
    const cell = queue[head];
    if (cell === destination) {
      const result = [cellPoint(cell)];
      for (let parent = cell; parent !== origin;) {
        parent = parents[parent];
        result.push(cellPoint(parent));
      }
      result.reverse();
      if (Math.hypot(goal.x - destinationPoint.x, goal.z - destinationPoint.z) > .00001) result.push(goal);
      return result;
    }
    if (cell % columns > 0) enqueue(cell - 1, cell);
    if ((cell + 1) % columns > 0) enqueue(cell + 1, cell);
    if (cell >= columns) enqueue(cell - columns, cell);
    if (cell + columns < cellCount) enqueue(cell + columns, cell);
  }
  return [];
}
