// karts.js — the eight racers: player physics, drift, AI rivals, race positions.
import { SEG_LEN, clamp } from './track.js';

export const MAX_SPEED = SEG_LEN * 62;
export const RACERS = [
  { name: 'YOU',   color: '#ffcf3f', suit: '#e63b2e', helmet: '#fff3d6', skill: 1.0 },
  { name: 'SARI',  color: '#ff5d8f', suit: '#7b2d8b', helmet: '#ffd7e8', skill: 0.985 },
  { name: 'BIMA',  color: '#2ec4b6', suit: '#14532d', helmet: '#d9fff7', skill: 0.975 },
  { name: 'LARAS', color: '#7c5cff', suit: '#241447', helmet: '#e4dcff', skill: 0.965 },
  { name: 'GILANG',color: '#ff8a3d', suit: '#5c2e0e', helmet: '#ffe8d1', skill: 0.955 },
  { name: 'MAYA',  color: '#4da3ff', suit: '#123a6d', helmet: '#dceeff', skill: 0.945 },
  { name: 'RIZKI', color: '#9be15d', suit: '#2f4d12', helmet: '#eefbd8', skill: 0.935 },
  { name: 'TARA',  color: '#ff4d4d', suit: '#4d1010', helmet: '#ffe0e0', skill: 0.925 },
];

export function makeRacers(track) {
  return RACERS.map((r, i) => {
    const row = Math.floor(i / 2);
    const col = i % 2 === 0 ? -0.42 : 0.42;
    const z = (10 - row * 2) * SEG_LEN;
    return {
      ...r, index: i, isPlayer: i === 0,
      x: col, z, lap: 1, totalZ: z, speed: 0,
      steer: 0, drift: 0, driftCharge: 0, boost: 0,
      spin: 0, spinAngle: 0, shield: 0, item: null,
      finished: false, finishTime: 0, wobble: i * 1.7,
      aiOffset: col, aiTimer: 0,
      trackLength: track.trackLength,
    };
  });
}

export function updatePlayer(p, input, dt, segment) {
  const speedPct = p.speed / MAX_SPEED;
  const dx = dt * 2.35 * Math.min(1, speedPct * 1.6 + 0.12);
  const startX = p.x;

  if (p.spin > 0) {
    p.spin -= dt;
    p.spinAngle += dt * 14;
    p.speed = Math.max(0, p.speed - MAX_SPEED * 1.15 * dt);
  } else {
    p.spinAngle *= Math.max(0, 1 - dt * 6);
    if (input.left) p.x -= dx;
    if (input.right) p.x += dx;
    p.steer = lerpSteer(p.steer, (input.right ? 1 : 0) - (input.left ? 1 : 0), dt * 8);

    // Drift: hold Shift while steering at speed to charge a boost.
    const wantDrift = input.drift && Math.abs(p.steer) > 0.25 && speedPct > 0.38;
    if (wantDrift) {
      p.drift = clamp(p.drift + dt * 2.4, 0, 1);
      p.driftCharge = clamp(p.driftCharge + dt * 0.85, 0, 1);
      p.x += p.steer * dx * 0.55;
    } else {
      if (p.drift > 0.35 && p.driftCharge > 0.45) p.boost = Math.max(p.boost, 0.9 + p.driftCharge * 1.1);
      p.drift = clamp(p.drift - dt * 3.2, 0, 1);
      if (!input.drift) p.driftCharge = 0;
    }

    const offRoad = Math.abs(p.x) > 1.02;
    const onShortcut = offRoad && segment.shortcut && p.x < -1.02 && p.x > -2.15;
    if (p.boost > 0) {
      p.boost -= dt;
      p.speed += MAX_SPEED * 0.85 * dt;
    } else if (input.up) {
      p.speed += MAX_SPEED * (offRoad && !onShortcut ? 0.16 : 0.42) * dt;
    } else if (input.down) {
      p.speed -= MAX_SPEED * 0.95 * dt;
    } else {
      p.speed -= MAX_SPEED * 0.14 * dt;
    }
    if (offRoad && !onShortcut && p.speed > MAX_SPEED * 0.34) {
      p.speed -= MAX_SPEED * 1.25 * dt; // sand drag
    }
    if (segment.boostPad && Math.abs(p.x) < 0.85 && p.speed > MAX_SPEED * 0.2) {
      p.boost = Math.max(p.boost, 1.15);
    }
  }

  // Centrifugal pull on curves, softened while drifting.
  p.x -= dx * speedPct * segment.curve * 0.31 * (1 - p.drift * 0.55);
  p.x = clamp(p.x, -2.6, 2.6);
  p.speed = clamp(p.speed, 0, MAX_SPEED * (p.boost > 0 ? 1.28 : 1.0));
  advance(p, dt);
  p.bump = Math.abs(p.x) > 1.02 && speedPct > 0.3 ? Math.sin(performance.now() / 34) * 2.2 : 0;
  void startX;
}

function lerpSteer(a, b, t) { return a + (b - a) * Math.min(1, t); }

export function advance(k, dt) {
  const dz = k.speed * dt;
  k.z += dz;
  k.totalZ += dz;
  if (k.z >= k.trackLength) {
    k.z -= k.trackLength;
    k.lap += 1;
  }
}

export function updateAI(k, dt, segment, player) {
  if (k.spin > 0) {
    k.spin -= dt;
    k.spinAngle += dt * 14;
    k.speed = Math.max(0, k.speed - MAX_SPEED * 1.1 * dt);
    advance(k, dt);
    return;
  }
  k.spinAngle *= Math.max(0, 1 - dt * 6);
  k.aiTimer -= dt;
  if (k.aiTimer <= 0) {
    k.aiTimer = 1.4 + Math.random() * 2.2;
    k.aiOffset = clamp(k.aiOffset + (Math.random() - 0.5) * 0.9, -0.78, 0.78);
  }
  // Rubber-band gently so the pack stays a race, never a procession.
  const gap = (player.totalZ - k.totalZ) / SEG_LEN;
  const rubber = clamp(gap * 0.0016, -0.035, 0.045);
  const target = MAX_SPEED * (k.skill + rubber) * (1 - Math.min(0.34, Math.abs(segment.curve) * 0.045));
  k.speed += clamp(target - k.speed, -MAX_SPEED * 0.7 * dt, MAX_SPEED * 0.34 * dt);
  if (k.boost > 0) { k.boost -= dt; k.speed = Math.min(MAX_SPEED * 1.22, k.speed + MAX_SPEED * 0.7 * dt); }
  k.steer = clamp((k.aiOffset - k.x) * 2.2, -1, 1);
  k.x += clamp(k.aiOffset - k.x, -dt * 0.85, dt * 0.85);
  k.drift = Math.abs(segment.curve) > 3.4 && k.speed > MAX_SPEED * 0.55 ? 0.8 : Math.max(0, k.drift - dt * 2);
  advance(k, dt);
}

export function raceOrder(racers) {
  return [...racers].sort((a, b) => b.totalZ - a.totalZ);
}
export function playerPosition(racers) {
  return raceOrder(racers).findIndex((r) => r.isPlayer) + 1;
}
