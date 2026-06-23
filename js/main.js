// main.js
// Orchestrator only. Wires scene + entities + effects + input + HUD together and runs
// the animation loop: spawning, movement, collisions, orb pickups, camera lerp/tilt/
// shake and the restart flow. Per-system detail lives in its own module; this file
// just coordinates them frame by frame.

import * as THREE from 'three';
import { createScene } from './scene.js';
import { createEntities } from './entities.js';
import { createEffects } from './effects.js';
import { createInput } from './input.js';
import { createHud } from './hud.js';
import * as leaderboard from './leaderboard.js';
import { state, on, resetRun, steer, tryDash, tryJump, tryShoot, addOrb, endRun, isPlaying } from './state.js';
import { SPEED, SPAWN, CAMERA, SHIP, DASH, JUMP, SHOOT, SCORING, LANES, laneX } from './config.js';

const stage = document.getElementById('stage');
const { scene, camera, composer } = createScene(stage);
const entities = createEntities(scene);
const effects = createEffects(scene);

const lookTarget = new THREE.Vector3(CAMERA.look.x, CAMERA.look.y, CAMERA.look.z);
const tmpUp = new THREE.Vector3();

let obstacleTimer = 0;
let orbTimer = 0;

function startOrRestart() {
  entities.reset();
  effects.reset();
  obstacleTimer = SPAWN.obstacleEvery;
  orbTimer = SPAWN.orbEvery * 0.6;
  resetRun();
  input.refocus();
}

function doDash() {
  if (tryDash()) {
    state.dashActive = DASH.duration;
    state.dashCooldown = DASH.cooldown;
    effects.shake(DASH.shake);
  }
}

function doJump() {
  if (tryJump()) {
    state.jumpVel = JUMP.power;
    effects.shake(JUMP.shake);
  }
}

function doShoot() {
  if (tryShoot()) {
    state.shootCooldown = SHOOT.cooldown;
    const ship = entities.ship;
    entities.spawnProjectile(ship.position.x, ship.position.y, ship.position.z - 1.4);
    effects.shake(0.06);
  }
}

// ---- global leaderboard ------------------------------------------------------

let submitted = false; // guard against double-posting the same run

// Fill a board ('start' | 'end') with global rows, or a local fallback / status.
async function showBoard(which, highlightRank) {
  if (!leaderboard.isConfigured()) {
    hud.renderLocalFallback(which);
    return;
  }
  hud.setGlobalStatus(which, 'loading');
  const res = await leaderboard.fetchTop();
  if (res.ok) hud.renderGlobal(which, res.rows, highlightRank || 0);
  else if (res.code === 'setup') hud.renderLocalFallback(which);
  else hud.setGlobalStatus(which, res.code);
}

async function onSubmitScore() {
  if (submitted) return;
  const score = Math.floor(state.score);
  if (score <= 0) {
    hud.setSubmitStatus('error', 'Score above zero needed to post.');
    return;
  }
  if (!leaderboard.isConfigured()) {
    hud.setSubmitStatus('setup', 'Global board connects once the game is online.');
    return;
  }
  const name = hud.getName();
  hud.setSubmitStatus('loading', 'Posting your run…');
  hud.showLoader('Posting your run…');
  const res = await leaderboard.submitScore({ name, score, orbs: state.orbs });
  hud.hideLoader();
  if (res.ok) {
    submitted = true;
    hud.markSubmitted();
    hud.setSubmitStatus('success', `Posted! Global rank #${res.rank}.`);
    showBoard('end', res.rank);
  } else if (res.code === 'setup') {
    hud.setSubmitStatus('setup', 'Global board isn’t connected yet.');
  } else if (res.code === 'timeout') {
    hud.setSubmitStatus('error', 'Timed out. Tap Submit to retry.');
  } else if (res.code === 'bad_request') {
    hud.setSubmitStatus('error', res.message || 'That score was rejected.');
  } else {
    hud.setSubmitStatus('error', 'Could not post. Tap Submit to retry.');
  }
}

const hud = createHud({ onStart: startOrRestart, onSubmitScore });
const input = createInput(
  { onSteer: steer, onDash: doDash, onJump: doJump, onShoot: doShoot, onStart: startOrRestart },
  { stage, isPlaying },
);

// Refresh boards and the submit row around the run lifecycle.
on((event) => {
  if (event === 'run:start') {
    submitted = false;
  } else if (event === 'run:end') {
    hud.prepareSubmit(Math.floor(state.score), leaderboard.isConfigured());
    showBoard('end', 0);
  }
});

// Populate the start screen's board on boot.
showBoard('start', 0);

// ---- spawning ----------------------------------------------------------------

function speedRatio() {
  return THREE.MathUtils.clamp((state.speed - SPEED.start) / (SPEED.max - SPEED.start), 0, 1);
}

function spawnTick(dt) {
  const ratio = speedRatio();
  obstacleTimer -= dt;
  if (obstacleTimer <= 0) {
    const count = 1 + Math.round(ratio * (SPAWN.maxObstaclesPerWave - 1) + Math.random() * 0.6);
    entities.spawnObstacleWave(count);
    const interval = THREE.MathUtils.lerp(SPAWN.obstacleEvery, SPAWN.obstacleEveryMin, ratio);
    obstacleTimer = interval * (0.8 + Math.random() * 0.4);
  }
  orbTimer -= dt;
  if (orbTimer <= 0) {
    entities.spawnOrb();
    const interval = THREE.MathUtils.lerp(SPAWN.orbEvery, SPAWN.orbEveryMin, ratio);
    orbTimer = interval * (0.7 + Math.random() * 0.6);
  }
}

// ---- collisions & pickups ----------------------------------------------------

function resolveContacts() {
  const shipX = entities.ship.position.x;
  const shipZ = SHIP.z;
  const laneHalf = LANES.width * 0.5;

  for (const orb of entities.orbs) {
    if (!orb.userData.active) continue;
    if (Math.abs(orb.position.x - shipX) < LANES.width * 0.62 && Math.abs(orb.position.z - shipZ) < 1.5) {
      entities.deactivate(orb);
      addOrb();
      state.score += SCORING.orbBonus;
      effects.orbBurst(orb.position.clone());
      effects.shake(0.18);
    }
  }

  // Dash i-frames or a high enough jump let the ship pass barriers safely.
  if (state.dashActive > 0 || state.jumpY > JUMP.clearHeight) return;
  for (const ob of entities.obstacles) {
    if (!ob.userData.active) continue;
    if (Math.abs(ob.position.x - shipX) < laneHalf && Math.abs(ob.position.z - shipZ) < SHIP.hitRadiusZ) {
      crash(ob);
      return;
    }
  }
}

// Move bolts forward and blast any barrier they strike.
function updateProjectiles(dt) {
  const laneHalf = LANES.width * 0.5;
  for (const bolt of entities.projectiles) {
    if (!bolt.userData.active) continue;
    bolt.position.z -= SHOOT.speed * dt;
    if (bolt.position.z < SPAWN.startZ - 12) {
      entities.deactivate(bolt);
      continue;
    }
    for (const ob of entities.obstacles) {
      if (!ob.userData.active) continue;
      if (Math.abs(ob.position.x - bolt.position.x) < laneHalf && Math.abs(ob.position.z - bolt.position.z) < 1.1) {
        effects.hitBurst(ob.position.clone());
        entities.deactivate(ob);
        entities.deactivate(bolt);
        state.score += SHOOT.scorePerHit;
        break;
      }
    }
  }
}

// Vertical hop integration: launch, arc, and land back on the lane.
function updateJump(dt) {
  if (state.jumpVel !== 0 || state.jumpY > 0) {
    state.jumpVel -= JUMP.gravity * dt;
    state.jumpY += state.jumpVel * dt;
    if (state.jumpY <= 0) {
      state.jumpY = 0;
      state.jumpVel = 0;
    }
  }
}

function crash(obstacle) {
  effects.shatter(entities.ship.position.clone());
  effects.shake(0.9);
  entities.deactivate(obstacle);
  endRun();
}

// ---- per-frame movement ------------------------------------------------------

function moveWorld(deltaZ) {
  for (const ob of entities.obstacles) {
    if (!ob.userData.active) continue;
    ob.position.z += deltaZ;
    ob.rotation.z += deltaZ * 0.01;
    if (ob.position.z > SPAWN.recycleZ) entities.deactivate(ob);
  }
  for (const orb of entities.orbs) {
    if (!orb.userData.active) continue;
    orb.position.z += deltaZ;
    orb.rotation.y += 0.06;
    orb.rotation.x += 0.03;
    orb.position.y = 1.1 + Math.sin(state.elapsed * 3 + orb.position.z) * 0.18;
    if (orb.position.z > SPAWN.recycleZ) entities.deactivate(orb);
  }
  entities.updateLanes(deltaZ);
  effects.updateWarp(deltaZ, state.speed);
}

function updateShip(dt) {
  const targetX = laneX(state.targetLane);
  const ship = entities.ship;
  ship.position.x = THREE.MathUtils.damp(ship.position.x, targetX, SHIP.laneLerp, dt);
  ship.position.y = 1.05 + Math.sin(state.elapsed * SHIP.hoverSpeed) * SHIP.hoverAmp + state.jumpY;
  // Pitch the nose up during the ascent for a little arc personality.
  const pitch = THREE.MathUtils.clamp(state.jumpVel * 0.03, -0.25, 0.35);
  ship.rotation.x = THREE.MathUtils.damp(ship.rotation.x, -pitch, 8, dt);

  const drift = targetX - ship.position.x;
  const targetBank = THREE.MathUtils.clamp(-drift * 0.5, -SHIP.bankMax, SHIP.bankMax);
  ship.rotation.z = THREE.MathUtils.damp(ship.rotation.z, targetBank, SHIP.bankLerp, dt);

  // settle the rounded lane once the ship is basically on target
  if (Math.abs(drift) < 0.08) state.shipLane = state.targetLane;

  // dash ribbon brightens with active dash
  const ribbonAlpha = state.dashActive > 0 ? 0.6 + Math.sin(state.elapsed * 30) * 0.15 : 0;
  entities.ribbon.material.opacity = THREE.MathUtils.damp(
    entities.ribbon.material.opacity,
    ribbonAlpha,
    10,
    dt,
  );
  entities.ribbon.position.x = ship.position.x;
}

function updateCamera(dt) {
  const ship = entities.ship;
  const targetX = ship.position.x * CAMERA.followX;
  camera.position.x = THREE.MathUtils.damp(camera.position.x, CAMERA.position.x + targetX, CAMERA.lerp, dt);
  camera.position.y = THREE.MathUtils.damp(camera.position.y, CAMERA.position.y, CAMERA.lerp, dt);

  const shake = effects.getShakeOffset(dt);
  camera.position.z = CAMERA.position.z + shake.z;

  const roll = THREE.MathUtils.clamp((targetX - camera.position.x + ship.position.x * 0.04) * 0.12, -CAMERA.tilt, CAMERA.tilt);
  tmpUp.set(Math.sin(roll), Math.cos(roll), 0);
  camera.up.copy(tmpUp);

  lookTarget.set(CAMERA.look.x + ship.position.x * 0.25 + shake.x, CAMERA.look.y + shake.y, CAMERA.look.z);
  camera.position.x += shake.x * 0.4;
  camera.position.y += shake.y * 0.4;
  camera.lookAt(lookTarget);
}

// ---- main loop ---------------------------------------------------------------

const clock = new THREE.Clock();

function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(clock.getDelta(), 0.05);

  if (isPlaying()) {
    state.elapsed += dt;
    state.speed = Math.min(SPEED.max, SPEED.start + state.elapsed * SPEED.accel);
    if (state.dashActive > 0) state.dashActive = Math.max(0, state.dashActive - dt);
    if (state.dashCooldown > 0) state.dashCooldown = Math.max(0, state.dashCooldown - dt);
    if (state.shootCooldown > 0) state.shootCooldown = Math.max(0, state.shootCooldown - dt);

    const effectiveSpeed = state.speed + (state.dashActive > 0 ? SPEED.dashBoost : 0);
    const deltaZ = effectiveSpeed * dt;
    state.distance += deltaZ;
    state.score += deltaZ * SPEED.scorePerUnit;

    spawnTick(dt);
    moveWorld(deltaZ);
    updateJump(dt);
    updateProjectiles(dt);
    updateShip(dt);
    resolveContacts();
  } else {
    // Idle / game-over ambience so the scene never reads frozen.
    state.elapsed += dt;
    const idleZ = 13 * dt;
    entities.updateLanes(idleZ);
    effects.updateWarp(idleZ, 18);
    updateShip(dt);
  }

  effects.updateBursts(dt);
  updateCamera(dt);
  hud.tick();
  composer.render();
}

frame();
