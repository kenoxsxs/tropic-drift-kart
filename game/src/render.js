// render.js — pseudo-3D road, sunset volcano bay, karts, items and HUD.
import { SEG_LEN, ROAD_W, DRAW_DIST, CAM_H, CAM_DEPTH, clamp } from './track.js';
import { MAX_SPEED, raceOrder } from './karts.js';
import { ITEMS } from './items.js';

export const W = 1280, H = 720;
const PLAYER_Z = CAM_H * CAM_DEPTH;

function poly(ctx, x1, y1, x2, y2, x3, y3, x4, y4, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineTo(x3, y3); ctx.lineTo(x4, y4);
  ctx.closePath(); ctx.fill();
}
function rr(ctx, x, y, w, h, r, fill, stroke) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 3; ctx.stroke(); }
}
function text(ctx, s, x, y, size, color, align = 'center', weight = 900, shadow = true) {
  ctx.font = `${weight} ${size}px Verdana, Geneva, sans-serif`;
  ctx.textAlign = align; ctx.textBaseline = 'middle';
  if (shadow) { ctx.fillStyle = 'rgba(20,6,36,.75)'; ctx.fillText(s, x + 3, y + 3); }
  ctx.fillStyle = color; ctx.fillText(s, x, y);
}

export function project(p, cameraX, cameraY, cameraZ, width, height) {
  p.camera.x = (p.world.x || 0) - cameraX;
  p.camera.y = (p.world.y || 0) - cameraY;
  p.camera.z = (p.world.z || 0) - cameraZ;
  p.screen.scale = CAM_DEPTH / Math.max(1, p.camera.z);
  p.screen.x = Math.round(width / 2 + p.screen.scale * p.camera.x * width / 2);
  p.screen.y = Math.round(height / 2 - p.screen.scale * p.camera.y * height / 2);
  p.screen.w = Math.round(p.screen.scale * ROAD_W * width / 2);
}

export function render(ctx, state) {
  const { track, racers, player, projectiles, time } = state;
  drawSky(ctx, state);
  const baseSegment = track.segments[Math.floor(player.z / SEG_LEN) % track.total];
  const basePct = (player.z % SEG_LEN) / SEG_LEN;
  const playerSegment = track.segments[Math.floor((player.z + PLAYER_Z) / SEG_LEN) % track.total];
  const playerPct = ((player.z + PLAYER_Z) % SEG_LEN) / SEG_LEN;
  const playerY = playerSegment.p1.world.y + (playerSegment.p2.world.y - playerSegment.p1.world.y) * playerPct;
  let maxY = H;
  let x = 0, dx = -(baseSegment.curve * basePct);

  // Assign karts + projectiles to segments for painter order.
  for (const s of track.segments) s.karts.length = 0;
  for (const r of racers) {
    if (r.isPlayer) continue;
    const seg = track.segments[Math.floor(r.z / SEG_LEN) % track.total];
    seg.karts.push(r);
  }

  for (let n = 0; n < DRAW_DIST; n++) {
    const segment = track.segments[(baseSegment.index + n) % track.total];
    segment.looped = segment.index < baseSegment.index;
    segment.fog = Math.pow(n / DRAW_DIST, 2) * 0.72;
    segment.clip = maxY;
    const camZ = player.z - (segment.looped ? track.trackLength : 0);
    project(segment.p1, player.x * ROAD_W - x, playerY + CAM_H, camZ, W, H);
    project(segment.p2, player.x * ROAD_W - x - dx, playerY + CAM_H, camZ, W, H);
    x += dx; dx += segment.curve;
    if (segment.p1.camera.z <= CAM_DEPTH || segment.p2.screen.y >= segment.p1.screen.y || segment.p2.screen.y >= maxY) continue;
    drawSegment(ctx, segment, state);
    maxY = segment.p1.screen.y;
  }

  // Sprites/karts/items back-to-front.
  for (let n = DRAW_DIST - 1; n > 0; n--) {
    const segment = track.segments[(baseSegment.index + n) % track.total];
    for (const sprite of segment.sprites) drawSprite(ctx, segment, sprite, state);
    if (segment.itemBox) drawItemBoxes(ctx, segment, state);
    for (const pr of projectiles) {
      const segIdx = Math.floor(pr.z / SEG_LEN) % track.total;
      if (segIdx === segment.index) drawProjectile(ctx, segment, pr, state);
    }
    for (const kart of segment.karts) drawKartOnRoad(ctx, segment, kart, state);
  }

  drawPlayerKart(ctx, state);
  drawSpeedLines(ctx, state);
  drawHUD(ctx, state);
  if (state.bannerT > 0) drawBanner(ctx, state);
  if (state.phase === 'grid') drawGridOverlay(ctx, state);
  if (state.phase === 'finish') drawFinishOverlay(ctx, state);
  void time;
}

function drawSky(ctx, state) {
  const g = ctx.createLinearGradient(0, 0, 0, H * 0.62);
  g.addColorStop(0, '#2b1055'); g.addColorStop(0.42, '#8e2a6b');
  g.addColorStop(0.72, '#ff7e47'); g.addColorStop(1, '#ffd166');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // Sun with retro bands.
  const sunX = W * 0.72 - state.skyShift * 0.25, sunY = 252;
  const sg = ctx.createRadialGradient(sunX, sunY, 10, sunX, sunY, 150);
  sg.addColorStop(0, 'rgba(255,240,180,.95)'); sg.addColorStop(0.45, 'rgba(255,170,80,.85)'); sg.addColorStop(1, 'rgba(255,120,80,0)');
  ctx.fillStyle = sg; ctx.beginPath(); ctx.arc(sunX, sunY, 150, 0, 7); ctx.fill();
  ctx.fillStyle = '#ffe9a8'; ctx.beginPath(); ctx.arc(sunX, sunY, 72, 0, 7); ctx.fill();
  ctx.fillStyle = 'rgba(142,42,107,.55)';
  for (let i = 0; i < 4; i++) ctx.fillRect(sunX - 74, sunY + 18 + i * 15, 148, 5 + i * 2);
  // Clouds + birds.
  ctx.fillStyle = 'rgba(255,205,190,.8)';
  for (let i = 0; i < 7; i++) {
    const cx = ((i * 263 - state.skyShift * (0.5 + i * 0.08)) % (W + 320) + W + 320) % (W + 320) - 160;
    const cy = 52 + (i % 4) * 44, s = 0.7 + (i % 3) * 0.35;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 74 * s, 17 * s, 0, 0, 7);
    ctx.ellipse(cx + 44 * s, cy + 5, 52 * s, 13 * s, 0, 0, 7);
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(43,16,85,.85)'; ctx.lineWidth = 3; ctx.lineCap = 'round';
  for (let i = 0; i < 6; i++) {
    const bx = 140 + i * 88 - (state.skyShift * 0.35 % 88), by = 92 + (i % 3) * 30 + Math.sin(state.time * 3 + i) * 4;
    ctx.beginPath(); ctx.moveTo(bx - 13, by); ctx.quadraticCurveTo(bx - 4, by - 8, bx, by);
    ctx.quadraticCurveTo(bx + 4, by - 8, bx + 13, by); ctx.stroke();
  }
  // Volcano + island silhouette, parallax with steering.
  const vx = W * 0.30 - state.skyShift * 0.55;
  ctx.fillStyle = '#4a1d5e';
  ctx.beginPath();
  ctx.moveTo(vx - 430, 402); ctx.lineTo(vx - 120, 178); ctx.lineTo(vx - 42, 150);
  ctx.lineTo(vx + 42, 150); ctx.lineTo(vx + 150, 205); ctx.lineTo(vx + 450, 402);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ff6b35';
  ctx.beginPath(); ctx.ellipse(vx, 152, 44, 10, 0, 0, 7); ctx.fill();
  ctx.fillStyle = 'rgba(255,140,60,.9)';
  ctx.beginPath(); ctx.moveTo(vx - 8, 158); ctx.lineTo(vx + 14, 158); ctx.lineTo(vx + 34, 268); ctx.lineTo(vx + 8, 268); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,220,210,.5)';
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    ctx.ellipse(vx + 18 + i * 26 + Math.sin(state.time + i) * 6, 122 - i * 24, 26 + i * 12, 11 + i * 3, 0, 0, 7);
    ctx.fill();
  }
  // Ocean band + distant islands.
  const og = ctx.createLinearGradient(0, 386, 0, 470);
  og.addColorStop(0, '#ff9e64'); og.addColorStop(0.25, '#3d7ea6'); og.addColorStop(1, '#1d5f7a');
  ctx.fillStyle = og; ctx.fillRect(0, 386, W, 86);
  ctx.fillStyle = 'rgba(255,233,168,.75)';
  for (let i = 0; i < 26; i++) {
    const wx = (i * 97 - state.skyShift * 1.4 % 97 + W) % W;
    ctx.fillRect(wx, 398 + (i % 5) * 13, 34 + (i % 3) * 18, 3);
  }
  ctx.fillStyle = '#3a1750';
  for (const [ix, iw] of [[60, 300], [980, 380]]) {
    ctx.beginPath(); ctx.moveTo(ix, 402); ctx.quadraticCurveTo(ix + iw / 2, 336, ix + iw, 402); ctx.closePath(); ctx.fill();
  }
}

const ROAD_COLORS = [
  { road: '#4b4453', lane: '#ffe9a8', rumble: '#e63b2e', grass: '#2e9e5b', sand: '#f2d38a' },
  { road: '#554c5e', lane: '#fff6d8', rumble: '#fff3d6', grass: '#35b06a', sand: '#f7dd9d' },
];
function drawSegment(ctx, s, state) {
  const c = ROAD_COLORS[s.color];
  const x1 = s.p1.screen.x, y1 = s.p1.screen.y, w1 = s.p1.screen.w;
  const x2 = s.p2.screen.x, y2 = s.p2.screen.y, w2 = s.p2.screen.w;
  // Ground: grass, with golden sand on the shortcut side.
  ctx.fillStyle = c.grass; ctx.fillRect(0, y2, W, y1 - y2);
  if (s.shortcut) {
    poly(ctx, x1 - w1 * 2.3, y1, x1 - w1 * 1.02, y1, x2 - w2 * 1.02, y2, x2 - w2 * 2.3, y2, c.sand);
  } else {
    poly(ctx, 0, y1, x1 - w1 * 1.28, y1, x2 - w2 * 1.28, y2, 0, y2, s.color ? '#2b9254' : '#27854c');
    poly(ctx, W, y1, x1 + w1 * 1.28, y1, x2 + w2 * 1.28, y2, W, y2, s.color ? '#2b9254' : '#27854c');
  }
  const r1 = w1 * 0.14, r2 = w2 * 0.14;
  poly(ctx, x1 - w1 - r1, y1, x1 - w1, y1, x2 - w2, y2, x2 - w2 - r2, y2, c.rumble);
  poly(ctx, x1 + w1 + r1, y1, x1 + w1, y1, x2 + w2, y2, x2 + w2 + r2, y2, c.rumble);
  poly(ctx, x1 - w1, y1, x1 + w1, y1, x2 + w2, y2, x2 - w2, y2, c.road);
  // Start/finish checker strip.
  if (s.index === 3 || s.index === 4) {
    const cols = 10;
    for (let i = 0; i < cols; i++) {
      const ax1 = x1 - w1 + (2 * w1 * i) / cols, ax2 = x1 - w1 + (2 * w1 * (i + 1)) / cols;
      const bx1 = x2 - w2 + (2 * w2 * i) / cols, bx2 = x2 - w2 + (2 * w2 * (i + 1)) / cols;
      poly(ctx, ax1, y1, ax2, y1, bx2, y2, bx1, y2, (i + s.index) % 2 ? '#14101c' : '#ffffff');
    }
  }
  if (s.boostPad) {
    for (let i = -1; i <= 1; i++) {
      const cx1 = x1 + i * w1 * 0.5, cx2 = x2 + i * w2 * 0.5;
      poly(ctx, cx1 - w1 * 0.17, y1, cx1 + w1 * 0.17, y1, cx2 + w2 * 0.17, y2, cx2 - w2 * 0.17, y2, '#ffb703');
      poly(ctx, cx1 - w1 * 0.09, y1, cx1 + w1 * 0.09, y1, cx2 + w2 * 0.09, y2, cx2 - w2 * 0.09, y2, '#ff6b35');
    }
  }
  if (s.color === 0) {
    const l1 = w1 * 0.022, l2 = w2 * 0.022;
    for (const laneX of [-0.5, 0, 0.5]) {
      poly(ctx, x1 + laneX * w1 - l1, y1, x1 + laneX * w1 + l1, y1, x2 + laneX * w2 + l2, y2, x2 + laneX * w2 - l2, y2, c.lane);
    }
  }
  if (s.fog > 0.02) {
    ctx.fillStyle = `rgba(255,158,100,${s.fog * 0.55})`;
    ctx.fillRect(0, y2, W, y1 - y2);
  }
  void state;
}

function spriteXY(segment, offset) {
  const scale = segment.p1.screen.scale;
  return {
    x: segment.p1.screen.x + scale * offset * ROAD_W * W / 2,
    y: segment.p1.screen.y,
    scale,
    clip: segment.clip,
  };
}

function drawSprite(ctx, segment, sprite, state) {
  const { x, y, scale, clip } = spriteXY(segment, sprite.offset);
  const s = segment.p1.screen.w * 0.52 * sprite.scale;
  if (s < 2 || y - s * 2.2 > clip + 40) return;
  ctx.save();
  ctx.beginPath(); ctx.rect(0, 0, W, clip); ctx.clip();
  if (sprite.kind === 'palm') drawPalm(ctx, x, y, s, segment.index);
  else if (sprite.kind === 'rock') {
    ctx.fillStyle = '#6b5b73';
    ctx.beginPath(); ctx.ellipse(x, y - s * 0.16, s * 0.34, s * 0.22, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#85748f';
    ctx.beginPath(); ctx.ellipse(x - s * 0.08, y - s * 0.26, s * 0.2, s * 0.14, 0, 0, 7); ctx.fill();
  } else if (sprite.kind === 'hut') drawHut(ctx, x, y, s);
  else if (sprite.kind === 'lantern') drawLantern(ctx, x, y, s, state.time);
  else if (sprite.kind === 'gate') drawGate(ctx, segment, state);
  else if (sprite.kind === 'banner') drawBannerArch(ctx, segment, 'VOLCANO BAY', '#7b2d8b');
  else if (sprite.kind === 'gantry') drawBannerArch(ctx, segment, '🏁 START · FINISH 🏁', '#14101c', true);
  else if (sprite.kind === 'stand') drawStand(ctx, x, y, s, segment.index);
  else if (sprite.kind === 'shortcutSign') drawSign(ctx, x, y, s);
  ctx.restore();
}

function drawPalm(ctx, x, y, s, seed) {
  const lean = (seed % 5 - 2) * s * 0.05;
  ctx.strokeStyle = '#7a4a21'; ctx.lineWidth = Math.max(2, s * 0.055); ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x, y);
  ctx.quadraticCurveTo(x + lean * 0.4, y - s * 0.55, x + lean, y - s * 1.02); ctx.stroke();
  const tx = x + lean, ty = y - s * 1.02;
  ctx.strokeStyle = '#1e8a4c'; ctx.lineWidth = Math.max(2, s * 0.045);
  for (let i = 0; i < 7; i++) {
    const a = Math.PI * (0.08 + i * 0.14);
    ctx.beginPath(); ctx.moveTo(tx, ty);
    ctx.quadraticCurveTo(tx + Math.cos(a) * s * 0.42, ty - Math.sin(a) * s * 0.34, tx + Math.cos(a) * s * 0.62, ty - Math.sin(a) * s * 0.3 + s * 0.16);
    ctx.stroke();
  }
  ctx.fillStyle = '#8a5a33';
  ctx.beginPath(); ctx.arc(tx - s * 0.06, ty + s * 0.05, s * 0.055, 0, 7); ctx.arc(tx + s * 0.06, ty + s * 0.06, s * 0.05, 0, 7); ctx.fill();
}
function drawHut(ctx, x, y, s) {
  ctx.fillStyle = '#a9713f'; ctx.fillRect(x - s * 0.42, y - s * 0.52, s * 0.84, s * 0.52);
  ctx.fillStyle = '#6d4423';
  ctx.beginPath(); ctx.moveTo(x - s * 0.58, y - s * 0.5); ctx.lineTo(x, y - s * 0.95); ctx.lineTo(x + s * 0.58, y - s * 0.5); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#3d2412'; ctx.fillRect(x - s * 0.13, y - s * 0.38, s * 0.26, s * 0.38);
  ctx.fillStyle = '#ffd166'; ctx.fillRect(x - s * 0.34, y - s * 0.42, s * 0.14, s * 0.14); ctx.fillRect(x + s * 0.2, y - s * 0.42, s * 0.14, s * 0.14);
}
function drawLantern(ctx, x, y, s, time) {
  ctx.strokeStyle = '#3d2412'; ctx.lineWidth = Math.max(2, s * 0.04);
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - s * 0.78); ctx.stroke();
  const glow = 0.75 + Math.sin(time * 5 + x) * 0.25;
  ctx.fillStyle = `rgba(255,190,80,${0.35 * glow})`;
  ctx.beginPath(); ctx.arc(x, y - s * 0.86, s * 0.24, 0, 7); ctx.fill();
  ctx.fillStyle = '#ffcf3f';
  rr(ctx, x - s * 0.1, y - s * 0.98, s * 0.2, s * 0.24, s * 0.05, '#ffcf3f', '#b45309');
}
function drawGate(ctx, segment, state) {
  const { x, y, scale } = spriteXY(segment, 0);
  const w = segment.p1.screen.w * 1.22, h = segment.p1.screen.w * 0.62;
  if (h < 8) return;
  ctx.fillStyle = '#8d6e63';
  ctx.fillRect(x - w, y - h, w * 0.13, h);
  ctx.fillRect(x + w * 0.87, y - h, w * 0.13, h);
  ctx.fillStyle = '#6d4c41';
  ctx.fillRect(x - w * 1.06, y - h * 1.08, w * 2.12, h * 0.14);
  ctx.fillRect(x - w * 0.9, y - h * 1.24, w * 1.8, h * 0.11);
  ctx.fillStyle = '#ffcf3f';
  for (let i = -3; i <= 3; i++) ctx.fillRect(x + i * w * 0.26 - w * 0.035, y - h * 0.94, w * 0.07, h * 0.09);
  void state;
}
function drawBannerArch(ctx, segment, label, color, checker = false) {
  const { x, y, scale } = spriteXY(segment, 0);
  const w = segment.p1.screen.w * 1.3, h = segment.p1.screen.w * 0.68;
  if (h < 10) return;
  ctx.fillStyle = '#2b2135';
  ctx.fillRect(x - w, y - h, Math.max(3, w * 0.05), h);
  ctx.fillRect(x + w * 0.95, y - h, Math.max(3, w * 0.05), h);
  rr(ctx, x - w, y - h * 1.18, w * 2, h * 0.3, Math.min(14, h * 0.08), color, '#ffcf3f');
  if (checker) {
    const cols = 16, cw = (w * 2) / cols;
    for (let i = 0; i < cols; i++) {
      ctx.fillStyle = i % 2 ? '#fff' : '#14101c';
      ctx.fillRect(x - w + i * cw, y - h * 1.18, cw, h * 0.07);
      ctx.fillStyle = i % 2 ? '#14101c' : '#fff';
      ctx.fillRect(x - w + i * cw, y - h * 0.95, cw, h * 0.07);
    }
  }
  text(ctx, label, x, y - h * 1.03, clamp(h * 0.17, 9, 44), '#ffffff');
}
function drawStand(ctx, x, y, s, seed) {
  const w = s * 1.5, h = s * 0.85;
  ctx.fillStyle = '#5b3a8e'; ctx.fillRect(x - w / 2, y - h, w, h);
  ctx.fillStyle = '#ffcf3f'; ctx.fillRect(x - w / 2, y - h, w, h * 0.14);
  const cols = ['#ff5d8f', '#2ec4b6', '#ffd166', '#4da3ff', '#ffffff', '#ff8a3d'];
  for (let r = 0; r < 4; r++) for (let i = 0; i < 14; i++) {
    ctx.fillStyle = cols[(i + r * 3 + seed) % cols.length];
    ctx.beginPath(); ctx.arc(x - w / 2 + (i + 0.5) * w / 14, y - h * 0.72 + r * h * 0.17, Math.max(1.5, s * 0.035), 0, 7); ctx.fill();
  }
}
function drawSign(ctx, x, y, s) {
  ctx.fillStyle = '#6d4423'; ctx.fillRect(x - s * 0.04, y - s * 0.62, s * 0.08, s * 0.62);
  rr(ctx, x - s * 0.52, y - s * 1.02, s * 1.04, s * 0.44, s * 0.07, '#ffb703', '#7c4a03');
  text(ctx, 'SHORTCUT', x, y - s * 0.88, clamp(s * 0.19, 8, 30), '#3d2412');
  text(ctx, '← GOLDEN SAND', x, y - s * 0.68, clamp(s * 0.14, 7, 22), '#7c2d12');
}

function drawItemBoxes(ctx, segment, state) {
  const box = segment.itemBox;
  box.offsets.forEach((off, i) => {
    if (box.taken[i]) return;
    const { x, y, scale, clip } = spriteXY(segment, off);
    const s = segment.p1.screen.w * 0.115;
    if (s < 4) return;
    const bob = Math.sin(state.time * 3.4 + i * 1.3) * s * 0.1;
    const cy = y - s * 0.85 + bob;
    ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, clip); ctx.clip();
    ctx.fillStyle = 'rgba(0,0,0,.28)';
    ctx.beginPath(); ctx.ellipse(x, y - 2, s * 0.34, s * 0.09, 0, 0, 7); ctx.fill();
    const spin = Math.abs(Math.sin(state.time * 2.6 + i));
    const w = s * (0.45 + spin * 0.55);
    const g = ctx.createLinearGradient(x - w / 2, cy - s / 2, x + w / 2, cy + s / 2);
    g.addColorStop(0, '#7df9ff'); g.addColorStop(0.5, '#ff5d8f'); g.addColorStop(1, '#ffd166');
    rr(ctx, x - w / 2, cy - s / 2, w, s, s * 0.14, g, '#ffffff');
    text(ctx, '?', x, cy + 1, clamp(s * 0.62, 8, 64), '#ffffff');
    ctx.restore();
  });
}

function drawProjectile(ctx, segment, pr, state) {
  const { x, y, scale } = spriteXY(segment, pr.x);
  const s = segment.p1.screen.w * (pr.kind === 'coconut' ? 0.08 : 0.1);
  if (s < 3) return;
  const cy = pr.kind === 'coconut' ? y - s * 1.5 : y - s * 0.4;
  ctx.fillStyle = 'rgba(0,0,0,.3)';
  ctx.beginPath(); ctx.ellipse(x, y - 2, s * 0.4, s * 0.1, 0, 0, 7); ctx.fill();
  if (pr.kind === 'coconut') {
    ctx.fillStyle = '#8a5a33'; ctx.beginPath(); ctx.arc(x, cy, s * 0.5, 0, 7); ctx.fill();
    ctx.fillStyle = '#5c3a1e';
    for (const [dx, dy] of [[-0.16, -0.12], [0.14, -0.16], [0, 0.1]]) {
      ctx.beginPath(); ctx.arc(x + dx * s, cy + dy * s, s * 0.09, 0, 7); ctx.fill();
    }
  } else {
    ctx.fillStyle = '#7fae2e'; ctx.beginPath(); ctx.ellipse(x, cy, s * 0.55, s * 0.42, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = '#4d7c0f'; ctx.lineWidth = Math.max(1.5, s * 0.06);
    for (let i = 0; i < 10; i++) {
      const a = i / 10 * Math.PI * 2;
      ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * s * 0.45, cy + Math.sin(a) * s * 0.34);
      ctx.lineTo(x + Math.cos(a) * s * 0.68, cy + Math.sin(a) * s * 0.52); ctx.stroke();
    }
  }
  void state;
}

function drawKartOnRoad(ctx, segment, kart, state) {
  const pct = (kart.z % SEG_LEN) / SEG_LEN;
  const scale = segment.p1.screen.scale + (segment.p2.screen.scale - segment.p1.screen.scale) * pct;
  const roadX = segment.p1.screen.x + (segment.p2.screen.x - segment.p1.screen.x) * pct;
  const roadY = segment.p1.screen.y + (segment.p2.screen.y - segment.p1.screen.y) * pct;
  const x = roadX + scale * kart.x * ROAD_W * W / 2;
  const size = (segment.p1.screen.w + (segment.p2.screen.w - segment.p1.screen.w) * pct ) * 0.27;
  if (size < 6) return;
  ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, segment.clip); ctx.clip();
  drawKart(ctx, x, roadY, size, kart, state, false);
  if (size > 46) {
    rr(ctx, x - 44, roadY - size * 1.52, 88, 24, 12, 'rgba(20,6,36,.72)', kart.color);
    text(ctx, kart.name, x, roadY - size * 1.52 + 12, 15, '#ffffff');
  }
  ctx.restore();
}

export function drawKart(ctx, x, y, size, kart, state, isPlayer) {
  const w = size, h = size * 0.92;
  const bounce = Math.abs(Math.sin(state.time * 18 + kart.wobble)) * size * 0.012 * (kart.speed / MAX_SPEED);
  const yy = y - bounce;
  ctx.save();
  ctx.translate(x, yy);
  if (kart.spin > 0) ctx.rotate(Math.sin(kart.spinAngle) * 0.5);
  else ctx.rotate(-kart.steer * 0.05 - kart.drift * kart.steer * 0.1);
  // Shadow
  ctx.fillStyle = 'rgba(0,0,0,.38)';
  ctx.beginPath(); ctx.ellipse(0, -h * 0.02, w * 0.52, h * 0.1, 0, 0, 7); ctx.fill();
  // Drift smoke + sparks
  if (kart.drift > 0.25 && kart.speed > MAX_SPEED * 0.3) {
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = `rgba(255,255,255,${0.32 - i * 0.05})`;
      ctx.beginPath();
      ctx.ellipse(-kart.steer * w * (0.32 + i * 0.1), -h * 0.06 - i * h * 0.035, w * (0.13 + i * 0.05), h * (0.07 + i * 0.025), 0, 0, 7);
      ctx.fill();
    }
    ctx.fillStyle = kart.driftCharge > 0.75 ? '#7df9ff' : '#ffb703';
    for (let i = 0; i < 6; i++) {
      ctx.fillRect(-kart.steer * w * 0.42 + (Math.random() - 0.5) * w * 0.2, -h * 0.05 - Math.random() * h * 0.12, Math.max(2, w * 0.025), Math.max(2, w * 0.025));
    }
  }
  // Boost flames
  if (kart.boost > 0) {
    for (const side of [-1, 1]) {
      const fl = h * (0.34 + Math.random() * 0.3);
      const g = ctx.createLinearGradient(0, -h * 0.18, 0, -h * 0.18 + fl);
      g.addColorStop(0, '#fff3b0'); g.addColorStop(0.45, '#ff8a3d'); g.addColorStop(1, 'rgba(230,59,46,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(side * w * 0.2 - w * 0.07, -h * 0.2);
      ctx.lineTo(side * w * 0.2 + w * 0.07, -h * 0.2);
      ctx.lineTo(side * w * 0.2, -h * 0.2 + fl);
      ctx.closePath(); ctx.fill();
    }
  }
  // Rear wheels
  for (const side of [-1, 1]) {
    ctx.fillStyle = '#17121f';
    rr(ctx, side * w * 0.5 - w * 0.13, -h * 0.34, w * 0.26, h * 0.34, w * 0.07, '#17121f');
    ctx.fillStyle = '#3b3348';
    rr(ctx, side * w * 0.5 - w * 0.085, -h * 0.27, w * 0.17, h * 0.2, w * 0.05, '#3b3348');
    ctx.fillStyle = '#cfd6e4';
    ctx.beginPath(); ctx.arc(side * w * 0.5, -h * 0.17, w * 0.055, 0, 7); ctx.fill();
  }
  // Body
  const bg = ctx.createLinearGradient(0, -h * 0.62, 0, -h * 0.1);
  bg.addColorStop(0, kart.color); bg.addColorStop(1, shade(kart.color, -42));
  rr(ctx, -w * 0.44, -h * 0.52, w * 0.88, h * 0.4, w * 0.13, bg, 'rgba(20,6,36,.55)');
  rr(ctx, -w * 0.3, -h * 0.66, w * 0.6, h * 0.24, w * 0.1, shade(kart.color, 24), 'rgba(20,6,36,.45)');
  // Spoiler
  ctx.fillStyle = '#241447';
  ctx.fillRect(-w * 0.34, -h * 0.72, w * 0.07, h * 0.16);
  ctx.fillRect(w * 0.27, -h * 0.72, w * 0.07, h * 0.16);
  rr(ctx, -w * 0.48, -h * 0.84, w * 0.96, h * 0.15, w * 0.05, '#241447', 'rgba(255,255,255,.5)');
  text(ctx, isPlayer ? '★' : String(kart.index + 1), 0, -h * 0.765, Math.max(10, h * 0.11), '#ffffff');
  // Exhausts + rear plate
  ctx.fillStyle = '#22202b';
  for (const side of [-1, 1]) { ctx.beginPath(); ctx.arc(side * w * 0.2, -h * 0.2, w * 0.075, 0, 7); ctx.fill(); }
  rr(ctx, -w * 0.13, -h * 0.42, w * 0.26, h * 0.17, w * 0.03, '#fff8e6', '#241447');
  text(ctx, isPlayer ? 'YOU' : kart.name.slice(0, 4), 0, -h * 0.335, Math.max(8, h * 0.1), '#241447');
  // Driver: torso, arms to the wheel, helmet with stripe + shine
  ctx.fillStyle = kart.suit;
  ctx.beginPath();
  ctx.moveTo(-w * 0.16, -h * 0.52); ctx.lineTo(-w * 0.13, -h * 0.8);
  ctx.quadraticCurveTo(0, -h * 0.88, w * 0.13, -h * 0.8);
  ctx.lineTo(w * 0.16, -h * 0.52); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = kart.suit; ctx.lineWidth = Math.max(3, w * 0.062); ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-w * 0.13, -h * 0.74); ctx.quadraticCurveTo(-w * 0.24, -h * 0.66, -w * 0.17, -h * 0.57); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(w * 0.13, -h * 0.74); ctx.quadraticCurveTo(w * 0.24, -h * 0.66, w * 0.17, -h * 0.57); ctx.stroke();
  ctx.strokeStyle = '#241447'; ctx.lineWidth = Math.max(2.5, w * 0.035);
  ctx.beginPath(); ctx.ellipse(0, -h * 0.56, w * 0.17, h * 0.075, 0, 0, 7); ctx.stroke();
  const hg = ctx.createRadialGradient(-w * 0.06, -h * 1.04, w * 0.03, 0, -h * 0.96, w * 0.2);
  hg.addColorStop(0, '#ffffff'); hg.addColorStop(0.35, kart.helmet); hg.addColorStop(1, shade(kart.color, -18));
  ctx.fillStyle = hg;
  ctx.beginPath(); ctx.arc(0, -h * 0.96, w * 0.175, 0, 7); ctx.fill();
  ctx.strokeStyle = 'rgba(20,6,36,.5)'; ctx.lineWidth = Math.max(1.5, w * 0.016); ctx.stroke();
  ctx.fillStyle = kart.color;
  ctx.beginPath(); ctx.ellipse(0, -h * 1.09, w * 0.06, h * 0.075, 0, 0, 7); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.85)';
  ctx.beginPath(); ctx.ellipse(-w * 0.065, -h * 1.04, w * 0.038, h * 0.06, -0.5, 0, 7); ctx.fill();
  // Shield bubble
  if (kart.shield > 0) {
    ctx.strokeStyle = 'rgba(125,249,255,.9)'; ctx.lineWidth = Math.max(2, w * 0.03);
    ctx.fillStyle = 'rgba(125,249,255,.14)';
    ctx.beginPath(); ctx.ellipse(0, -h * 0.55, w * 0.62, h * 0.72, 0, 0, 7); ctx.fill(); ctx.stroke();
  }
  // Spin stars
  if (kart.spin > 0) {
    for (let i = 0; i < 3; i++) {
      const a = state.time * 9 + i * 2.1;
      text(ctx, '★', Math.cos(a) * w * 0.3, -h * 1.28 + Math.sin(a) * h * 0.08, Math.max(14, h * 0.2), '#ffcf3f');
    }
  }
  ctx.restore();
}

function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const r = clamp((n >> 16) + amt, 0, 255), g = clamp(((n >> 8) & 255) + amt, 0, 255), b = clamp((n & 255) + amt, 0, 255);
  return `rgb(${r},${g},${b})`;
}

function drawPlayerKart(ctx, state) {
  const p = state.player;
  const speedPct = p.speed / MAX_SPEED;
  const x = W / 2 + p.steer * 26;
  const y = H - 26 + (p.bump || 0);
  drawKart(ctx, x, y, 258, p, state, true);
  if (speedPct > 0.02 && state.phase === 'race') {
    ctx.fillStyle = 'rgba(255,255,255,.16)';
    for (let i = 0; i < 8; i++) {
      const lx = (i * 173 + state.time * 900) % W;
      ctx.fillRect(lx, H - 60 - (i % 3) * 26, 46 * speedPct, 3);
    }
  }
}
function drawSpeedLines(ctx, state) {
  const pct = state.player.speed / MAX_SPEED;
  if (pct < 0.82) return;
  ctx.strokeStyle = `rgba(255,255,255,${(pct - 0.82) * 1.8})`;
  ctx.lineWidth = 3;
  for (let i = 0; i < 14; i++) {
    const side = i % 2 ? 1 : -1;
    const y = (i * 97 + state.time * 1400) % H;
    const x = side > 0 ? W - 30 - (i % 4) * 36 : 30 + (i % 4) * 36;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + side * 8, y + 64); ctx.stroke();
  }
}

function drawHUD(ctx, state) {
  const { player, racers, raceTime } = state;
  const order = raceOrder(racers);
  const pos = order.findIndex((r) => r.isPlayer) + 1;
  const suffix = ['st', 'nd', 'rd'][pos - 1] || 'th';
  // Top-left: position + lap
  rr(ctx, 22, 20, 252, 104, 18, 'rgba(20,6,36,.68)', 'rgba(255,207,63,.85)');
  text(ctx, `${pos}${suffix}`, 82, 62, 58, pos === 1 ? '#ffcf3f' : '#ffffff');
  text(ctx, `/ ${racers.length}`, 150, 72, 26, '#ffd9a0', 'left');
  text(ctx, `LAP ${Math.min(player.lap, state.totalLaps)}/${state.totalLaps}`, 82, 106, 27, '#7df9ff');
  text(ctx, formatTime(raceTime), 196, 106, 24, '#ffffff', 'left');
  if (player.lap === state.totalLaps && state.phase === 'race') {
    text(ctx, 'FINAL LAP!', 148, 142, 24, '#ff5d5d');
  }
  // Top-right: item slot + speed
  rr(ctx, W - 274, 20, 252, 104, 18, 'rgba(20,6,36,.68)', 'rgba(125,249,255,.8)');
  if (player.item) {
    const it = ITEMS[player.item];
    rr(ctx, W - 258, 34, 76, 76, 14, it.color, '#ffffff');
    text(ctx, it.icon, W - 220, 74, 44, '#ffffff');
    text(ctx, it.name, W - 170, 56, it.name.length > 11 ? 17 : 21, '#ffffff', 'left');
    text(ctx, 'SPACE to use', W - 168, 86, 18, '#ffd9a0', 'left');
  } else {
    rr(ctx, W - 258, 34, 76, 76, 14, 'rgba(255,255,255,.12)', 'rgba(255,255,255,.45)');
    text(ctx, '?', W - 220, 74, 44, 'rgba(255,255,255,.65)');
    text(ctx, 'NO ITEM', W - 168, 56, 21, '#ffffff', 'left');
    text(ctx, 'Hit a ? box', W - 168, 86, 18, '#ffd9a0', 'left');
  }
  const kmh = Math.round(player.speed / MAX_SPEED * 148);
  text(ctx, `${kmh}`, W - 118, 152, 52, player.boost > 0 ? '#ffcf3f' : '#ffffff');
  text(ctx, 'km/h', W - 52, 164, 20, '#ffd9a0', 'left');
  // Drift meter
  if (player.driftCharge > 0.03 || player.drift > 0.1) {
    rr(ctx, W / 2 - 150, H - 54, 300, 22, 11, 'rgba(20,6,36,.65)', 'rgba(255,255,255,.6)');
    const grad = ctx.createLinearGradient(W / 2 - 150, 0, W / 2 + 150, 0);
    grad.addColorStop(0, '#ffb703'); grad.addColorStop(1, '#7df9ff');
    rr(ctx, W / 2 - 146, H - 50, 292 * player.driftCharge, 14, 7, grad);
    text(ctx, player.driftCharge > 0.75 ? 'DRIFT BOOST READY!' : 'DRIFTING…', W / 2, H - 72, 20, '#ffffff');
  }
  drawMinimap(ctx, state, order);
  drawStandings(ctx, state, order);
  text(ctx, 'W/↑ drive · A D steer · SHIFT drift · SPACE item · R reset', W / 2, H - 18, 17, 'rgba(255,255,255,.88)');
}

function drawMinimap(ctx, state, order) {
  const cx = 112, cy = 556, rx = 78, ry = 104;
  rr(ctx, 18, 404, 188, 292, 20, 'rgba(20,6,36,.58)', 'rgba(255,255,255,.35)');
  text(ctx, 'VOLCANO BAY', cx, 424, 15, '#ffd9a0');
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 13; ctx.lineCap = 'round';
  ctx.beginPath();
  for (let i = 0; i <= 64; i++) {
    const t = i / 64 * Math.PI * 2;
    const px = cx + Math.sin(t) * rx * (1 + 0.18 * Math.sin(t * 3));
    const py = cy - Math.cos(t) * ry * (1 + 0.1 * Math.cos(t * 2));
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.stroke();
  ctx.strokeStyle = '#4b4453'; ctx.lineWidth = 8; ctx.stroke();
  for (const r of [...order].reverse()) {
    const t = (r.z / state.track.trackLength) * Math.PI * 2;
    const px = cx + Math.sin(t) * rx * (1 + 0.18 * Math.sin(t * 3));
    const py = cy - Math.cos(t) * ry * (1 + 0.1 * Math.cos(t * 2));
    ctx.fillStyle = r.color;
    ctx.beginPath(); ctx.arc(px, py, r.isPlayer ? 9 : 6.5, 0, 7); ctx.fill();
    ctx.strokeStyle = '#14101c'; ctx.lineWidth = 2; ctx.stroke();
  }
  text(ctx, '🏁', cx, cy - ry - 4, 20, '#ffffff');
}

function drawStandings(ctx, state, order) {
  const x = W - 196, y = 196;
  rr(ctx, x, y, 174, 8 * 27 + 14, 16, 'rgba(20,6,36,.58)', 'rgba(255,255,255,.3)');
  order.forEach((r, i) => {
    const yy = y + 24 + i * 27;
    ctx.fillStyle = r.color;
    ctx.beginPath(); ctx.arc(x + 22, yy, 9, 0, 7); ctx.fill();
    text(ctx, `${i + 1}. ${r.name}`, x + 40, yy, 17, r.isPlayer ? '#ffcf3f' : '#ffffff', 'left');
    if (r.finished) text(ctx, '🏁', x + 152, yy, 16, '#ffffff');
  });
  void state;
}

function drawBanner(ctx, state) {
  const a = clamp(state.bannerT, 0, 1);
  ctx.save(); ctx.globalAlpha = a;
  rr(ctx, W / 2 - 330, 148, 660, 64, 32, 'rgba(20,6,36,.78)', state.bannerColor);
  text(ctx, state.bannerText, W / 2, 181, 34, state.bannerColor);
  ctx.restore();
}

function drawGridOverlay(ctx, state) {
  text(ctx, 'TROPIC DRIFT', W / 2, 92, 76, '#ffcf3f');
  text(ctx, '🌋 VOLCANO BAY GRAND PRIX 🌴', W / 2, 142, 30, '#ffffff');
  const n = Math.ceil(state.countdown);
  if (state.countdown > 0.15) {
    ctx.fillStyle = 'rgba(20,6,36,.55)';
    ctx.beginPath(); ctx.arc(W / 2, 330, 86, 0, 7); ctx.fill();
    ctx.strokeStyle = '#ffcf3f'; ctx.lineWidth = 6; ctx.stroke();
    text(ctx, String(clamp(n, 1, 3)), W / 2, 334, 104, '#ffffff');
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = i < 4 - n ? '#e63b2e' : 'rgba(255,255,255,.35)';
      ctx.beginPath(); ctx.arc(W / 2 - 52 + i * 52, 238, 17, 0, 7); ctx.fill();
    }
  }
  rr(ctx, W / 2 - 360, H - 118, 720, 54, 27, 'rgba(20,6,36,.72)', 'rgba(255,207,63,.8)');
  text(ctx, '8 KARTS · 3 LAPS · ITEMS ON · GOLDEN-SAND SHORTCUT INSIDE THE HAIRPIN', W / 2, H - 90, 21, '#ffffff');
}

function drawFinishOverlay(ctx, state) {
  const order = raceOrder(state.racers);
  const pos = order.findIndex((r) => r.isPlayer) + 1;
  // Confetti
  const cols = ['#ff5d8f', '#2ec4b6', '#ffd166', '#7c5cff', '#ff8a3d', '#ffffff'];
  for (let i = 0; i < 130; i++) {
    const px = (i * 137 + state.time * (60 + i % 50)) % W;
    const py = (i * 89 + state.time * (130 + i % 90)) % (H * 0.75);
    ctx.save(); ctx.translate(px, py); ctx.rotate(state.time * 4 + i);
    ctx.fillStyle = cols[i % cols.length];
    ctx.fillRect(-6, -3, 12, 6); ctx.restore();
  }
  text(ctx, pos === 1 ? '🏆 YOU WIN!' : `FINISH — ${pos}${['st', 'nd', 'rd'][pos - 1] || 'th'}`, W / 2, 104, 72, pos === 1 ? '#ffcf3f' : '#ffffff');
  text(ctx, `Volcano Bay Grand Prix · ${formatTime(state.raceTime)} · Best lap ${formatTime(state.bestLap || state.raceTime / 3)}`, W / 2, 152, 25, '#ffffff');
  const x = W / 2 - 230, y = 196;
  rr(ctx, x, y, 460, 8 * 40 + 58, 22, 'rgba(20,6,36,.82)', '#ffcf3f');
  text(ctx, '🏁 FINAL STANDINGS 🏁', W / 2, y + 30, 26, '#ffcf3f');
  order.forEach((r, i) => {
    const yy = y + 72 + i * 40;
    if (r.isPlayer) rr(ctx, x + 14, yy - 18, 432, 36, 18, 'rgba(255,207,63,.28)');
    text(ctx, ['🥇', '🥈', '🥉'][i] || `${i + 1}.`, x + 52, yy, 25, '#ffffff');
    ctx.fillStyle = r.color; ctx.beginPath(); ctx.arc(x + 104, yy, 13, 0, 7); ctx.fill();
    text(ctx, r.name, x + 132, yy, 25, r.isPlayer ? '#ffcf3f' : '#ffffff', 'left');
    text(ctx, r.finished ? formatTime(r.finishTime) : `+${Math.max(0, Math.round((order[0].totalZ - r.totalZ) / 200))}m`, x + 420, yy, 21, '#ffd9a0', 'right');
  });
  text(ctx, 'Press ENTER to race again', W / 2, y + 8 * 40 + 86, 24, '#7df9ff');
}

export function formatTime(t) {
  if (!isFinite(t) || t <= 0) return '0:00.0';
  const m = Math.floor(t / 60), s = t - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}
