// main.js — TROPIC DRIFT game loop, input, race flow and screenshot presets.
import { buildTrack, findSegment, SEG_LEN, clamp } from './track.js';
import { makeRacers, updatePlayer, updateAI, playerPosition, MAX_SPEED } from './karts.js';
import { rollItem, useItem, updateProjectiles, makeProjectiles } from './items.js';
import { render, W, H } from './render.js';
import { initAudio, engineSound, musicTick, sfx } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);
const shot = params.get('shot');

const TOTAL_LAPS = 3;
let track, racers, player, projectiles, state;

function banner(msg, color = '#ffcf3f') {
  state.bannerText = msg; state.bannerColor = color; state.bannerT = 2.2;
}

function resetRace() {
  track = buildTrack();
  racers = makeRacers(track);
  player = racers[0];
  projectiles = makeProjectiles();
  state = {
    track, racers, player, projectiles,
    phase: 'grid', countdown: 3.6, raceTime: 0, time: 0,
    totalLaps: TOTAL_LAPS, bannerText: '', bannerColor: '#ffcf3f', bannerT: 0,
    skyShift: 0, bestLap: 0, lapStart: 0, lastLap: 1, finishedCount: 0,
  };
}

const input = { up: false, down: false, left: false, right: false, drift: false };
const KEYMAP = {
  ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
  ShiftLeft: 'drift', ShiftRight: 'drift',
};
addEventListener('keydown', (e) => {
  initAudio();
  if (KEYMAP[e.code]) { input[KEYMAP[e.code]] = true; e.preventDefault(); }
  if (e.code === 'Space') {
    e.preventDefault();
    if (state.phase === 'race' && useItem(player, racers, projectiles, banner)) {
      sfx(player.boost > 0 ? 'boost' : 'pickup');
    }
  }
  if (e.code === 'Enter' && (state.phase === 'finish' || state.phase === 'grid')) {
    if (state.phase === 'finish') resetRace();
    else state.countdown = Math.min(state.countdown, 0.4);
  }
  if (e.code === 'KeyR' && state.phase === 'race') {
    player.x = 0; player.speed *= 0.35; player.spin = 0;
    banner('BACK ON TRACK', '#7df9ff');
  }
});
addEventListener('keyup', (e) => { if (KEYMAP[e.code]) input[KEYMAP[e.code]] = false; });
canvas.addEventListener('pointerdown', (e) => {
  initAudio();
  const rect = canvas.getBoundingClientRect();
  const px = (e.clientX - rect.left) / rect.width, py = (e.clientY - rect.top) / rect.height;
  if (state.phase === 'finish') { resetRace(); return; }
  if (py > 0.72) { input.up = true; setTimeout(() => { input.up = false; }, 900); }
  else if (px < 0.38) { input.left = true; setTimeout(() => { input.left = false; }, 450); }
  else if (px > 0.62) { input.right = true; setTimeout(() => { input.right = false; }, 450); }
  else if (state.phase === 'race') useItem(player, racers, projectiles, banner);
});

function checkItemPickup(kart) {
  const seg = findSegment(track, kart.z + SEG_LEN * 2);
  if (!seg.itemBox || kart.item) return;
  seg.itemBox.offsets.forEach((off, i) => {
    if (seg.itemBox.taken[i]) return;
    if (Math.abs(kart.x - off) < 0.3 && kart.speed > MAX_SPEED * 0.12) {
      seg.itemBox.taken[i] = true;
      seg.itemBox.respawn = 7;
      kart.item = rollItem(playerPosition(racers), racers.length);
      if (kart.isPlayer) { sfx('pickup'); banner('ITEM GET! Press SPACE', '#7df9ff'); }
    }
  });
}

function update(dt) {
  state.time += dt;
  if (state.bannerT > 0) state.bannerT -= dt;
  state.skyShift += player.steer * dt * 26 + findSegment(track, player.z).curve * player.speed / MAX_SPEED * dt * 9;

  if (state.phase === 'grid') {
    const before = Math.ceil(state.countdown);
    state.countdown -= dt;
    const after = Math.ceil(state.countdown);
    if (after !== before && after >= 1 && after <= 3) sfx('count');
    if (state.countdown <= 0) {
      state.phase = 'race';
      state.lapStart = 0;
      banner('GO! GO! GO!', '#9be15d');
      sfx('go');
    }
    return;
  }
  if (state.phase !== 'race') return;

  state.raceTime += dt;
  const seg = findSegment(track, player.z + SEG_LEN * 4);
  const prevBoost = player.boost;
  updatePlayer(player, input, dt, seg);
  if (player.boost > 0 && prevBoost <= 0) sfx('boost');
  checkItemPickup(player);

  for (const r of racers) {
    if (r.isPlayer) continue;
    updateAI(r, dt, findSegment(track, r.z + SEG_LEN * 4), player);
    checkItemPickup(r);
    if (r.item && Math.random() < dt * 0.16) useItem(r, racers, projectiles, () => {});
    if (r.shield > 0) r.shield -= dt;
  }
  if (player.shield > 0) player.shield -= dt;
  projectiles = updateProjectiles(projectiles, racers, dt, track.trackLength, banner, sfx);
  state.projectiles = projectiles;

  // Kart-to-kart bumps: gentle push, no spin.
  for (const r of racers) {
    if (r.isPlayer) continue;
    const dz = r.totalZ - player.totalZ;
    if (Math.abs(dz) < SEG_LEN * 1.6 && Math.abs(r.x - player.x) < 0.42) {
      player.x += (player.x < r.x ? -1 : 1) * dt * 1.5;
      if (player.speed > r.speed) player.speed = r.speed + MAX_SPEED * 0.04;
    }
  }

  // Item box respawn.
  for (const s of track.segments) {
    if (s.itemBox && s.itemBox.respawn > 0) {
      s.itemBox.respawn -= dt;
      if (s.itemBox.respawn <= 0) s.itemBox.taken = s.itemBox.taken.map(() => false);
    }
  }

  // Lap + finish tracking.
  if (player.lap !== state.lastLap) {
    const lapTime = state.raceTime - state.lapStart;
    if (!state.bestLap || lapTime < state.bestLap) state.bestLap = lapTime;
    state.lapStart = state.raceTime;
    state.lastLap = player.lap;
    if (player.lap <= TOTAL_LAPS) {
      banner(player.lap === TOTAL_LAPS ? 'FINAL LAP!' : `LAP ${player.lap}/${TOTAL_LAPS}`, player.lap === TOTAL_LAPS ? '#ff5d5d' : '#7df9ff');
      sfx('lap');
    }
  }
  for (const r of racers) {
    if (!r.finished && r.lap > TOTAL_LAPS) {
      r.finished = true;
      r.finishTime = state.raceTime;
      state.finishedCount++;
      if (r.isPlayer) {
        state.phase = 'finish';
        sfx('finish');
      }
    }
  }
  engineSound(clamp(player.speed / MAX_SPEED, 0, 1.25), player.boost > 0);
  musicTick(dt, true);
}

// --- Screenshot presets: deterministic rich scenes of the real game code. ---
function place(kart, segIndex, x, lap, speedPct, extra = {}) {
  kart.z = segIndex * SEG_LEN;
  kart.x = x;
  kart.lap = lap;
  kart.totalZ = (lap - 1) * track.trackLength + kart.z;
  kart.speed = MAX_SPEED * speedPct;
  Object.assign(kart, extra);
}
function setupShot(name) {
  resetRace();
  state.phase = 'race';
  state.countdown = 0;
  if (name === 'grid') {
    state.phase = 'grid';
    state.countdown = 2.4;
    place(player, 4, -0.42, 1, 0);
    racers.slice(1).forEach((r, i) => {
      const row = Math.floor((i + 1) / 2);
      place(r, 4 + (3 - row) * 2 + 2, (i + 1) % 2 ? 0.42 : -0.42, 1, 0);
    });
    // Player at the back of the grid looking at seven rivals + gantry.
    place(player, 2, 0, 1, 0);
    racers.slice(1).forEach((r, i) => {
      const row = Math.floor(i / 2);
      place(r, 10 + row * 4, i % 2 ? 0.44 : -0.44, 1, 0);
    });
    state.raceTime = 0;
  } else if (name === 'item') {
    // Coconut just spun SARI; player holds Sambal Turbo, lap 2, 3rd.
    place(player, 106, -0.18, 2, 0.82, { item: 'sambal', steer: 0.4, drift: 0.5, driftCharge: 0.62 });
    place(racers[1], 126, 0.3, 2, 0.3, { spin: 1.1, spinAngle: 2.4 });
    place(racers[2], 134, -0.5, 2, 0.88);
    place(racers[3], 104, 0.55, 2, 0.8);
    place(racers[4], 98, -0.6, 2, 0.78);
    place(racers[5], 92, 0.2, 2, 0.76);
    place(racers[6], 86, -0.3, 2, 0.74);
    place(racers[7], 80, 0.62, 2, 0.72);
    projectiles.push({ kind: 'durian', x: 0.62, z: 120 * SEG_LEN, totalZ: player.totalZ + 1600, speed: 0, target: null, owner: racers[3], life: 9 });
    state.projectiles = projectiles;
    banner('DIRECT HIT — SARI SPINS!', '#ffcf3f');
    state.bannerT = 2;
    state.raceTime = 74.6;
  } else if (name === 'finish') {
    state.phase = 'finish';
    place(player, 22, 0, 4, 0.9, { boost: 1, finished: true, finishTime: 168.4 });
    const gaps = [14, 26, 40, 58, 80, 105, 136];
    racers.slice(1).forEach((r, i) => {
      place(r, 22, (i % 2 ? 0.5 : -0.5), 3, 0.85);
      r.totalZ = player.totalZ - gaps[i] * SEG_LEN;
      r.z = ((r.totalZ % track.trackLength) + track.trackLength) % track.trackLength;
      r.finished = i < 2;
      r.finishTime = 168.4 + gaps[i] * 0.14;
    });
    state.raceTime = 168.4;
    state.bestLap = 54.2;
  } else {
    // cover / race: drifting boost chase, lap 2, 2nd, item boxes ahead.
    place(player, 184, -0.22, 2, 0.97, { item: 'coconut', steer: 0.85, drift: 0.95, driftCharge: 0.88, boost: 1.4 });
    place(racers[1], 202, 0.34, 2, 0.94);
    place(racers[2], 196, -0.58, 2, 0.92);
    place(racers[3], 178, 0.58, 2, 0.9);
    place(racers[4], 176, -0.4, 2, 0.88);
    place(racers[5], 170, 0.24, 2, 0.86);
    place(racers[6], 164, -0.66, 2, 0.84);
    place(racers[7], 158, 0.66, 2, 0.82);
    banner('DRIFT BOOST!', '#7df9ff');
    state.bannerT = 2;
    state.raceTime = 83.2;
  }
  state.time = 12.5;
}

resetRace();
if (shot) setupShot(shot);

let last = performance.now();
function frame(now) {
  const dt = clamp((now - last) / 1000, 0, 0.05);
  last = now;
  if (!shot) update(dt);
  else state.time += dt * 0.25; // gentle idle motion for screenshots
  render(ctx, state);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
void W; void H;
