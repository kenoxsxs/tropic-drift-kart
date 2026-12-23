// track.js — Volcano Bay circuit: segments, curves, hills, scenery, item rows, shortcut.
export const SEG_LEN = 200;
export const RUMBLE = 3;
export const ROAD_W = 2150;
export const DRAW_DIST = 96;
export const CAM_H = 1120;
export const CAM_DEPTH = 0.84;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const easeInOut = (a, b, t) => lerp(a, b, t * t * (3 - 2 * t));

export function buildTrack() {
  const segments = [];
  let y = 0;
  const lastY = () => (segments.length === 0 ? 0 : segments[segments.length - 1].p2.world.y);

  function addSegment(curve, dy) {
    const n = segments.length;
    segments.push({
      index: n,
      curve,
      p1: { world: { y: lastY(), z: n * SEG_LEN }, camera: {}, screen: {} },
      p2: { world: { y: lastY() + dy, z: (n + 1) * SEG_LEN }, camera: {}, screen: {} },
      sprites: [],
      karts: [],
      itemBox: null,
      boostPad: false,
      shortcut: false,
      color: Math.floor(n / RUMBLE) % 2,
    });
    y = lastY();
  }
  function addRoad(enter, hold, leave, curve, dy) {
    const startY = lastY();
    const endY = startY + dy * SEG_LEN;
    const total = enter + hold + leave;
    for (let n = 0; n < enter; n++) addSegment(easeInOut(0, curve, n / enter), (easeInOut(startY, endY, n / total) - lastY()));
    for (let n = 0; n < hold; n++) addSegment(curve, (easeInOut(startY, endY, (enter + n) / total) - lastY()));
    for (let n = 0; n < leave; n++) addSegment(easeInOut(curve, 0, n / leave), (easeInOut(startY, endY, (enter + hold + n) / total) - lastY()));
  }
  const straight = (n) => addRoad(n, n, n, 0, 0);

  // Circuit layout: start straight, beach sweep, temple esses, volcano climb,
  // hairpin with the golden-sand shortcut, market straight, final sweep home.
  straight(14);
  addRoad(22, 22, 22, 2.2, 6);      // beach sweep right
  addRoad(18, 18, 18, -3.4, -4);    // temple esses left
  addRoad(16, 16, 16, 3.8, 10);     // volcano climb
  addRoad(20, 20, 20, -5.2, -14);   // hairpin drop (shortcut inside)
  straight(10);                      // market straight, item row
  addRoad(24, 24, 24, 2.8, 4);      // final sweep
  addRoad(14, 14, 14, -1.8, -6);    // run to the line
  straight(8);

  const total = segments.length;
  const trackLength = total * SEG_LEN;

  // Flatten the seam so the loop joins smoothly.
  const seamY = segments[total - 1].p2.world.y;
  for (let i = 0; i < 24; i++) {
    const s = segments[(total - 24 + i) % total];
    const t = i / 24;
    s.p1.world.y = lerp(s.p1.world.y, 0, t * 0.0); // keep shape; seam handled by wrap below
  }
  segments[total - 1].p2.world.y = segments[0].p1.world.y;
  void seamY; void y;

  // Scenery placement, deterministic by segment index.
  const palm = (side, scale) => ({ kind: 'palm', offset: side * (2.1 + ((scale * 37) % 10) / 9), scale });
  for (let i = 0; i < total; i++) {
    const s = segments[i];
    if (i % 6 === 0) s.sprites.push(palm(-1, 1 + (i % 5) * 0.12));
    if (i % 6 === 3) s.sprites.push(palm(1, 1 + (i % 4) * 0.14));
    if (i % 17 === 5) s.sprites.push({ kind: 'rock', offset: -2.6, scale: 1 });
    if (i % 23 === 9) s.sprites.push({ kind: 'hut', offset: 3.1, scale: 1.15 });
    if (i % 29 === 13) s.sprites.push({ kind: 'lantern', offset: -1.45, scale: 1 });
    if (i % 29 === 27) s.sprites.push({ kind: 'lantern', offset: 1.45, scale: 1 });
    if (i % 41 === 20) s.sprites.push({ kind: 'gate', offset: 0, scale: 1 });
    if (i % 53 === 30) s.sprites.push({ kind: 'banner', offset: 0, scale: 1 });
  }
  // Start/finish gantry + grandstands.
  segments[16].sprites.push({ kind: 'gantry', offset: 0, scale: 1 });
  for (let i = 0; i < 10; i++) {
    segments[i].sprites.push({ kind: 'stand', offset: -3.4, scale: 1.3 });
    segments[i].sprites.push({ kind: 'stand', offset: 3.4, scale: 1.3 });
  }

  // Item rows: five floating boxes across the road.
  const itemRows = [46, 118, 196, 268, 336];
  for (const at of itemRows) {
    const s = segments[at % total];
    s.itemBox = { offsets: [-0.72, -0.36, 0, 0.36, 0.72], taken: [false, false, false, false, false], respawn: 0 };
  }
  // Boost pads on corner exits.
  for (const at of [86, 158, 232, 306]) segments[at % total].boostPad = true;
  // Golden-sand shortcut inside the hairpin: off-road there is fast, not slow.
  for (let i = 206; i < 238; i++) segments[i % total].shortcut = true;
  segments[204 % total].sprites.push({ kind: 'shortcutSign', offset: -1.7, scale: 1.2 });

  return { segments, total, trackLength };
}

export function findSegment(track, z) {
  const n = track.total;
  const idx = Math.floor(z / SEG_LEN) % n;
  return track.segments[(idx + n) % n];
}

export function overlap(x1, w1, x2, w2, pct = 1) {
  const half = pct / 2;
  return !(x1 + w1 * half < x2 - w2 * half || x1 - w1 * half > x2 + w2 * half);
}

export { clamp, lerp };
