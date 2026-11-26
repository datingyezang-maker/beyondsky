export const BREAK_HALL = Object.freeze({
  x: 15, z: -8, entrance: { x: 15, z: -4 },
  postOffset: 1.9, postWidth: .58, postDepth: .7
});

export const BREAK_FLOOR = Object.freeze({
  halfWidth: 17, north: -19.5, south: 36.5,
  walkNorth: -12, walkSouth: 35.8, walkHalfWidth: 15.95
});

export const BREAK_SPAWN = Object.freeze({ x: 0, z: 22 });

export const BREAK_SEATS = Object.freeze(Array.from({ length: 12 }, (_, row) =>
  [-12, -9, -6, 6, 9, 12].map((x, column) => ({
    id: `break-${row + 1}-${column + 1}`,
    name: `${row + 1}排${column + 1}座`,
    x, section: row < 4 ? 0 : row < 8 ? 1 : 2,
    z: -10 + row * 2.45, yaw: Math.PI
  }))
).flat());
export const BREAK_HOST_SEAT = BREAK_SEATS.find(seat => seat.id === 'break-4-4');

function insideBreakHall(x, z) {
  return Number.isFinite(x) && Number.isFinite(z)
    && Math.abs(x) <= BREAK_FLOOR.walkHalfWidth + .01
    && z >= BREAK_FLOOR.walkNorth - .01 && z <= BREAK_FLOOR.walkSouth + .01;
}

// Each side of a row is a continuous obstacle after allowing for avatar width.
const chairRows = BREAK_SEATS.filter((_, index) => index % 6 === 0).map(seat => seat.z);
const rowHalfDepth = .85;
const innerEdge = 4.4;
const outerEdge = 13.6;

export function breakSeatApproach(seat) {
  return { x: seat.x, z: seat.z - 1.02 };
}

export function breakWalkable(x, z) {
  return insideBreakHall(x, z) && !(Math.abs(x) >= innerEdge && Math.abs(x) <= outerEdge
    && chairRows.some(row => Math.abs(row - z) <= rowHalfDepth));
}

function clearSegment(start, end) {
  if (!breakWalkable(start.x, start.z) || !breakWalkable(end.x, end.z)) return false;
  for (const [left, right] of [[-outerEdge, -innerEdge], [innerEdge, outerEdge]]) {
    const dx = end.x - start.x;
    if (!dx && (start.x < left || start.x > right)) continue;
    const entry = dx ? Math.max(0, Math.min((left - start.x) / dx, (right - start.x) / dx)) : 0;
    const exit = dx ? Math.min(1, Math.max((left - start.x) / dx, (right - start.x) / dx)) : 1;
    if (entry > exit) continue;
    const dz = end.z - start.z;
    const z1 = start.z + entry * dz, z2 = start.z + exit * dz;
    if (chairRows.some(row => Math.min(z1, z2) <= row + rowHalfDepth && Math.max(z1, z2) >= row - rowHalfDepth)) return false;
  }
  return true;
}

export function findBreakPath(start, end) {
  if (!breakWalkable(start.x, start.z) || !breakWalkable(end.x, end.z)) return [];
  if (clearSegment(start, end)) return [{ x: end.x, z: end.z }];
  const aisle = point => {
    const row = chairRows.find(z => Math.abs(z - point.z) <= rowHalfDepth);
    return { x: 0, z: row !== undefined && Math.abs(point.x) > outerEdge ? row - 1.02 : point.z };
  };
  const from = aisle(start), to = aisle(end);
  const route = [
    { x: start.x, z: from.z }, from, to, { x: end.x, z: to.z }, { x: end.x, z: end.z }
  ];
  return route.filter((point, index) => {
    const previous = index ? route[index - 1] : start;
    return Math.hypot(point.x - previous.x, point.z - previous.z) > 1e-6;
  });
}
