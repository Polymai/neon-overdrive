// state.js
// Single game-state store. Owns score, speed, lane, dash timers and lifecycle only.
// It does NOT touch the DOM or Three.js. Discrete lifecycle/UI moments are broadcast
// through a tiny pub/sub so the HUD can react without the game loop knowing about it.

import { SPEED, LANES, STORAGE_KEY, SCORES_KEY, HIGHSCORE_LIMIT } from './config.js';

const centerLane = Math.floor(LANES.count / 2);

function loadScores() {
  try {
    const raw = window.localStorage.getItem(SCORES_KEY);
    const list = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(list)) return [];
    return list
      .filter((entry) => entry && Number.isFinite(entry.score))
      .map((entry) => ({
        score: Math.floor(entry.score),
        orbs: Math.floor(entry.orbs || 0),
        date: String(entry.date || ''),
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, HIGHSCORE_LIMIT);
  } catch {
    return [];
  }
}

function saveScores(list) {
  try {
    window.localStorage.setItem(SCORES_KEY, JSON.stringify(list));
    // Mirror the top score into the legacy "best" key.
    window.localStorage.setItem(STORAGE_KEY, String(list.length ? list[0].score : 0));
  } catch {
    /* storage may be blocked (private mode) — high scores are non-essential */
  }
}

// Insert a finished run into the board and return its 1-based rank (0 = off board).
function recordScore(score, orbs) {
  const value = Math.floor(score);
  state.highscores.push({ score: value, orbs: Math.floor(orbs), date: new Date().toISOString() });
  state.highscores.sort((a, b) => b.score - a.score);
  state.highscores = state.highscores.slice(0, HIGHSCORE_LIMIT);
  saveScores(state.highscores);
  const idx = state.highscores.findIndex((entry) => entry.score === value && entry.orbs === Math.floor(orbs));
  return idx >= 0 ? idx + 1 : 0;
}

const initialScores = loadScores();

export const state = {
  status: 'ready',      // 'ready' | 'playing' | 'gameover'
  score: 0,
  best: initialScores.length ? initialScores[0].score : 0,
  highscores: initialScores, // sorted high-score board
  orbs: 0,              // green orbs collected this run
  distance: 0,          // world units travelled
  speed: SPEED.start,
  shipLane: centerLane,
  targetLane: centerLane,
  dashCooldown: 0,      // seconds until dash is ready again
  dashActive: 0,        // seconds of dash remaining (>0 means dashing / invincible)
  jumpY: 0,             // current vertical hop offset
  jumpVel: 0,           // vertical velocity for the hop
  shootCooldown: 0,     // seconds until the next bolt can fire
  elapsed: 0,           // seconds since run start
  isNewBest: false,
  lastRank: 0,          // board rank of the most recent run (0 = off board)
};

const listeners = new Set();

// Subscribe to discrete game events. Returns an unsubscribe function.
export function on(handler) {
  listeners.add(handler);
  return () => listeners.delete(handler);
}

export function emit(event, payload) {
  for (const handler of listeners) {
    try {
      handler(event, payload, state);
    } catch (err) {
      console.error('[neon-overdrive] listener error', err);
    }
  }
}

export function resetRun() {
  state.status = 'playing';
  state.score = 0;
  state.orbs = 0;
  state.distance = 0;
  state.speed = SPEED.start;
  state.shipLane = centerLane;
  state.targetLane = centerLane;
  state.dashCooldown = 0;
  state.dashActive = 0;
  state.jumpY = 0;
  state.jumpVel = 0;
  state.shootCooldown = 0;
  state.elapsed = 0;
  state.isNewBest = false;
  state.lastRank = 0;
  emit('run:start');
}

export function steer(direction) {
  if (state.status !== 'playing') return;
  const next = state.targetLane + (direction < 0 ? -1 : 1);
  state.targetLane = Math.max(0, Math.min(LANES.count - 1, next));
}

// Returns true when the dash actually fired (off cooldown + in play).
export function tryDash() {
  if (state.status !== 'playing' || state.dashCooldown > 0 || state.dashActive > 0) {
    return false;
  }
  emit('dash:start');
  return true;
}

// Returns true when a jump started (must be grounded + in play; no double jumps).
export function tryJump() {
  if (state.status !== 'playing') return false;
  if (state.jumpY > 0.001 || state.jumpVel > 0.001) return false;
  emit('jump:start');
  return true;
}

// Returns true when a bolt may fire (off cooldown + in play).
export function tryShoot() {
  if (state.status !== 'playing' || state.shootCooldown > 0) return false;
  emit('shoot');
  return true;
}

export function addOrb() {
  state.orbs += 1;
  emit('orb:collect');
}

export function endRun() {
  if (state.status === 'gameover') return;
  state.status = 'gameover';
  state.dashActive = 0;
  state.jumpVel = 0;
  const prevBest = state.best;
  state.lastRank = recordScore(state.score, state.orbs);
  state.best = state.highscores.length ? state.highscores[0].score : 0;
  state.isNewBest = Math.floor(state.score) > 0 && state.best > prevBest;
  emit('run:end');
}

export const isPlaying = () => state.status === 'playing';
