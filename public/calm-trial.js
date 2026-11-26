export const CALM_TRIAL = Object.freeze({
  spawn: { x: 0, z: 10 },
  approach: { x: 0, z: -24 },
  bounds: { left: -7, right: 7, north: -31, south: 12 },
  quietSeconds: 30
});

export const CALM_SEATS = Object.freeze([
  { id: 'west', name: '左席', x: -2.25, z: -27, yaw: Math.PI / 2 },
  { id: 'east', name: '右席', x: 2.25, z: -27, yaw: -Math.PI / 2 }
]);

export const WORLD_CALM_HALL = Object.freeze({
  x: 0,
  z: -28,
  entrance: { x: 0, z: -25 }
});

export function calmSeats(trial) {
  return trial ? CALM_SEATS : WORLD_CALM_SEATS;
}

const WORLD_CALM_SEATS = CALM_SEATS.map(seat => ({
  ...seat,
  x: WORLD_CALM_HALL.x + Math.sign(seat.x) * 2,
  z: WORLD_CALM_HALL.z
}));

export function trialWalkable(x, z) {
  const { left, right, north, south } = CALM_TRIAL.bounds;
  return Number.isFinite(x) && Number.isFinite(z)
    && x >= left - 1e-8 && x <= right + 1e-8
    && z >= north - 1e-8 && z <= south + 1e-8;
}

export function nearCalmHall(position, trial) {
  if (!position) return false;
  if (trial) return position.z <= -22 && Math.abs(position.x) <= 5;
  return Math.abs(position.x - WORLD_CALM_HALL.x) <= 4.5
    && Math.abs(position.z - WORLD_CALM_HALL.z) <= 3.75;
}
