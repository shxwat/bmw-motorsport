export interface TrafficCar {
  id: number;
  distance: number;
  lane: number;
  speed: number;
}
/** Lane decisions run slowly; movement toward the chosen lane runs at the physics rate. */
export function planTraffic(
  car: TrafficCar,
  others: TrafficCar[],
  player: { distance: number; lane: number },
  trackLength = Infinity,
) {
  let targetLane = (car.id % 2 === 0 ? -2.6 : 2.6) + Math.sin(car.distance * 0.004 + car.id) * 0.35;
  let speedLimit = Infinity;
  const delta = (d: number) =>
    Number.isFinite(trackLength)
      ? ((((d + trackLength / 2) % trackLength) + trackLength) % trackLength) - trackLength / 2
      : d;
  const playerAhead = delta(player.distance - car.distance);
  if (
    (playerAhead > 0 && playerAhead < 10) ||
    (Math.abs(playerAhead) < 4 && Math.abs(car.lane - player.lane) < 2.1)
  )
    targetLane = player.lane >= 0 ? -2.8 : 2.8;
  for (const other of others) {
    if (other.id === car.id) continue;
    const ahead = delta(other.distance - car.distance);
    if (ahead < 0 || ahead > 12) continue;
    if (Math.abs(targetLane - other.lane) < 2.1) {
      targetLane = other.lane >= 0 ? -2.8 : 2.8;
    }
    if (Math.abs(car.lane - other.lane) < 2.1) {
      speedLimit = Math.min(speedLimit, Math.max(0, other.speed + (ahead - 8) * 1.5));
    }
  }
  return { targetLane, speedLimit };
}
