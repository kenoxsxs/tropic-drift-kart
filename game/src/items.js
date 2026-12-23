// items.js — item boxes and the four Tropic Drift items.
export const ITEMS = {
  sambal: { name: 'SAMBAL TURBO', icon: '🌶', color: '#e63b2e', blurb: 'Instant chili boost' },
  coconut: { name: 'COCONUT', icon: '🥥', color: '#8a5a33', blurb: 'Homes to the kart ahead' },
  layang: { name: 'LAYANG SHIELD', icon: '🪁', color: '#2ec4b6', blurb: 'Blocks one hit' },
  durian: { name: 'DURIAN BOMB', icon: '💥', color: '#7fae2e', blurb: 'Dropped trap, spins rivals' },
};
const KEYS = Object.keys(ITEMS);

export function rollItem(position, total) {
  // Comeback weighting: the further back you are, the spicier the roll.
  const back = total <= 1 ? 0 : (position - 1) / (total - 1);
  const weights = [1 + back * 2.4, 1.5, 1.1, 0.8 + (1 - back) * 0.7];
  let sum = weights.reduce((a, b) => a + b, 0);
  let r = Math.random() * sum;
  for (let i = 0; i < KEYS.length; i++) {
    r -= weights[i];
    if (r <= 0) return KEYS[i];
  }
  return 'sambal';
}

export function makeProjectiles() { return []; }

export function useItem(kart, racers, projectiles, banner) {
  if (!kart.item || kart.spin > 0) return false;
  const item = kart.item;
  kart.item = null;
  if (item === 'sambal') {
    kart.boost = Math.max(kart.boost, 2.1);
    if (kart.isPlayer) banner('SAMBAL TURBO!', '#ffcf3f');
  } else if (item === 'layang') {
    kart.shield = 9;
    if (kart.isPlayer) banner('LAYANG SHIELD UP', '#2ec4b6');
  } else if (item === 'coconut') {
    const ahead = racers
      .filter((r) => r !== kart && r.totalZ > kart.totalZ && r.totalZ - kart.totalZ < 260 * 200)
      .sort((a, b) => a.totalZ - b.totalZ)[0];
    projectiles.push({ kind: 'coconut', x: kart.x, z: kart.z + 500, totalZ: kart.totalZ + 500, speed: kart.speed + 200 * 46, target: ahead || null, owner: kart, life: 6 });
    if (kart.isPlayer) banner(ahead ? `COCONUT AWAY → ${ahead.name}` : 'COCONUT AWAY!', '#ffd9a0');
  } else if (item === 'durian') {
    projectiles.push({ kind: 'durian', x: kart.x, z: kart.z - 700, totalZ: kart.totalZ - 700, speed: 0, target: null, owner: kart, life: 22 });
    if (kart.isPlayer) banner('DURIAN DROPPED!', '#b7e26b');
  }
  return true;
}

export function updateProjectiles(projectiles, racers, dt, trackLength, banner, sfx) {
  for (const pr of projectiles) {
    pr.life -= dt;
    if (pr.kind === 'coconut') {
      pr.z += pr.speed * dt;
      pr.totalZ += pr.speed * dt;
      if (pr.z >= trackLength) pr.z -= trackLength;
      if (pr.target && !pr.target.finished) {
        pr.x += Math.max(-dt * 2.4, Math.min(dt * 2.4, pr.target.x - pr.x));
        if (pr.totalZ >= pr.target.totalZ - 260) {
          hitKart(pr.target, banner, sfx, pr.owner);
          pr.life = 0;
        }
      }
    } else if (pr.kind === 'durian') {
      for (const r of racers) {
        if (r === pr.owner || r.spin > 0) continue;
        const dz = Math.abs(((r.z - pr.z) % trackLength + trackLength) % trackLength);
        const near = Math.min(dz, trackLength - dz);
        if (near < 420 && Math.abs(r.x - pr.x) < 0.34 && r.speed > 200 * 8) {
          hitKart(r, banner, sfx, pr.owner);
          pr.life = 0;
          break;
        }
      }
    }
  }
  return projectiles.filter((p) => p.life > 0);
}

export function hitKart(kart, banner, sfx, owner) {
  if (kart.shield > 0) {
    kart.shield = 0;
    if (kart.isPlayer) banner('SHIELD BLOCKED IT!', '#2ec4b6');
    sfx('shield');
    return;
  }
  kart.spin = 1.25; // exactly one full spin-out
  kart.boost = 0;
  sfx('hit');
  if (owner && owner.isPlayer) banner(`DIRECT HIT — ${kart.name} SPINS!`, '#ffcf3f');
  if (kart.isPlayer) banner('YOU GOT HIT!', '#ff5d5d');
}
