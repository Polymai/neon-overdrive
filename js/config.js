// config.js
// Central gameplay, color, lane, speed, spawn, camera, bloom and particle tuning.
// Pure data only: no DOM, no Three.js, no side effects. Imported everywhere as the
// single source of tuning truth so balancing the game means editing one file.

export const COLORS = Object.freeze({
  background: 0x05030f,
  ship: 0x7df9ff,
  shipCore: 0xeafcff,
  shipTrail: 0x36d1ff,
  lane: 0x2bd6ff,
  laneFloor: 0x0a0820,
  obstacle: 0xff2d6b,
  obstacleCore: 0xffd1dd,
  orb: 0x3dff9a,
  orbCore: 0xeaffe9,
  warp: 0x8fd9ff,
  accentPurple: 0xa45bff,
});

export const LANES = Object.freeze({
  count: 7,        // total steerable lanes (wider runway)
  width: 2.3,      // x spacing between lane centers
});

// Convenience: world-space center x for a lane index.
export function laneX(index) {
  const half = (LANES.count - 1) / 2;
  return (index - half) * LANES.width;
}

export const SPEED = Object.freeze({
  start: 36,       // world units / second at run start (faster launch)
  max: 142,        // hard speed ceiling
  accel: 2.1,      // units/sec added per second survived (ramps up quicker)
  dashBoost: 46,   // extra speed while a dash is active
  scorePerUnit: 1.0, // score points per world unit travelled
});

export const SHIP = Object.freeze({
  z: 2.6,              // fixed forward position of the ship
  laneLerp: 11,        // how fast the ship slides toward target lane
  bankMax: 0.6,        // max roll (radians) while steering
  bankLerp: 9,
  hoverAmp: 0.12,      // idle bob amplitude
  hoverSpeed: 2.4,
  hitRadiusZ: 1.35,    // forward collision half-depth
});

export const DASH = Object.freeze({
  duration: 0.42,      // seconds of active dash (and i-frames)
  cooldown: 1.6,       // seconds before dash is ready again
  shake: 0.45,
});

export const JUMP = Object.freeze({
  power: 9.4,          // initial upward velocity
  gravity: 27,         // downward acceleration
  clearHeight: 1.0,    // ship clears obstacles once its hop offset exceeds this
  shake: 0.12,
});

export const SHOOT = Object.freeze({
  cooldown: 0.2,       // seconds between bolts
  speed: 165,          // forward bolt speed (world units / sec)
  pool: 28,            // max bolts in flight
  scorePerHit: 90,     // points for blasting a barrier
  size: 0.34,
});

export const SPAWN = Object.freeze({
  startZ: -172,        // where entities appear ahead (longer runway)
  recycleZ: 16,        // past the camera -> recycle
  obstacleEvery: 0.6,  // base seconds between obstacle waves
  obstacleEveryMin: 0.24,
  orbEvery: 1.1,       // base seconds between orbs
  orbEveryMin: 0.5,
  maxObstaclesPerWave: 4, // never block every lane at once
  poolObstacles: 54,
  poolOrbs: 24,
});

export const CAMERA = Object.freeze({
  fov: 70,
  near: 0.1,
  far: 360,
  position: { x: 0, y: 5.2, z: 12.4 },
  look: { x: 0, y: 1.3, z: -22 },
  followX: 0.32,   // how much camera drifts toward ship lane
  lerp: 4.4,       // camera ease factor
  tilt: 0.12,      // roll added from steering velocity
});

export const BLOOM = Object.freeze({
  strength: 1.15,
  radius: 0.72,
  threshold: 0.18,
});

export const PARTICLES = Object.freeze({
  warpStars: 240,
  warpSpread: 46,     // radius of the star field around the lane
  warpStreakBase: 0.6,
  warpStreakSpeed: 0.085, // streak length added per speed unit
  orbBurst: 26,       // particles per orb pickup
  orbBurstLife: 0.7,
  shatterPieces: 30,  // fragments on crash
  shatterLife: 1.4,
});

export const SCORING = Object.freeze({
  orbBonus: 150,      // points per green orb collected
});

export const STORAGE_KEY = 'neon-overdrive-best';
export const SCORES_KEY = 'neon-overdrive-scores';
export const HIGHSCORE_LIMIT = 8; // entries kept on the high-score board
