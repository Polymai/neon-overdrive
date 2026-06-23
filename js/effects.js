// effects.js
// Particle and camera feel: warp-speed star streaks, green orb pickup bursts,
// crash shatter fragments and a decaying camera-shake value. Self-contained: it
// owns its own geometry and a small list of transient bursts that it disposes.

import * as THREE from 'three';
import { COLORS, PARTICLES, SPAWN } from './config.js';

export function createEffects(scene) {
  const spread = PARTICLES.warpSpread;
  const farZ = SPAWN.startZ - 20;
  const nearZ = SPAWN.recycleZ + 4;

  // ---- warp star streaks (persistent LineSegments) ---------------------------
  const starCount = PARTICLES.warpStars;
  const positions = new Float32Array(starCount * 2 * 3); // head + tail per star
  const seeds = new Float32Array(starCount * 3);         // x, y, z per star
  for (let i = 0; i < starCount; i += 1) {
    const angle = Math.random() * Math.PI * 2;
    const radius = 6 + Math.random() * spread;
    seeds[i * 3 + 0] = Math.cos(angle) * radius;
    seeds[i * 3 + 1] = 1 + Math.sin(angle) * radius * 0.6;
    seeds[i * 3 + 2] = farZ + Math.random() * (nearZ - farZ);
  }
  const warpGeo = new THREE.BufferGeometry();
  warpGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const warpMat = new THREE.LineBasicMaterial({
    color: COLORS.warp,
    transparent: true,
    opacity: 0.7,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const warp = new THREE.LineSegments(warpGeo, warpMat);
  warp.frustumCulled = false;
  scene.add(warp);

  function updateWarp(deltaZ, speed) {
    const streak = PARTICLES.warpStreakBase + speed * PARTICLES.warpStreakSpeed;
    for (let i = 0; i < starCount; i += 1) {
      let z = seeds[i * 3 + 2] + deltaZ;
      if (z > nearZ) {
        z = farZ + (z - nearZ);
        const angle = Math.random() * Math.PI * 2;
        const radius = 6 + Math.random() * spread;
        seeds[i * 3 + 0] = Math.cos(angle) * radius;
        seeds[i * 3 + 1] = 1 + Math.sin(angle) * radius * 0.6;
      }
      seeds[i * 3 + 2] = z;
      const x = seeds[i * 3 + 0];
      const y = seeds[i * 3 + 1];
      const head = i * 6;
      positions[head + 0] = x;
      positions[head + 1] = y;
      positions[head + 2] = z;
      positions[head + 3] = x;
      positions[head + 4] = y;
      positions[head + 5] = z - streak;
    }
    warpGeo.attributes.position.needsUpdate = true;
  }

  // ---- transient bursts (orb pickup + crash shatter) -------------------------
  const bursts = [];

  function spawnBurst(origin, color, count, life, opts = {}) {
    const speedRange = opts.speed || 7;
    const gravity = opts.gravity || 0;
    const size = opts.size || 0.32;
    const pos = new Float32Array(count * 3);
    const vel = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 1) {
      pos[i * 3 + 0] = origin.x;
      pos[i * 3 + 1] = origin.y;
      pos[i * 3 + 2] = origin.z;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const mag = speedRange * (0.4 + Math.random() * 0.6);
      vel[i * 3 + 0] = Math.sin(phi) * Math.cos(theta) * mag;
      vel[i * 3 + 1] = Math.cos(phi) * mag * 0.8 + 1.5;
      vel[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * mag;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      color,
      size,
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    scene.add(points);
    bursts.push({ points, geo, mat, vel, life, maxLife: life, gravity });
  }

  function orbBurst(origin) {
    spawnBurst(origin, COLORS.orb, PARTICLES.orbBurst, PARTICLES.orbBurstLife, {
      speed: 8,
      size: 0.34,
    });
  }

  function shatter(origin) {
    spawnBurst(origin, COLORS.ship, PARTICLES.shatterPieces, PARTICLES.shatterLife, {
      speed: 11,
      gravity: 9,
      size: 0.42,
    });
    spawnBurst(origin, COLORS.obstacle, Math.floor(PARTICLES.shatterPieces * 0.6), PARTICLES.shatterLife, {
      speed: 7,
      gravity: 8,
      size: 0.3,
    });
  }

  function hitBurst(origin) {
    spawnBurst(origin, COLORS.obstacle, Math.floor(PARTICLES.orbBurst * 0.8), PARTICLES.orbBurstLife * 0.8, {
      speed: 9,
      size: 0.34,
    });
  }

  function updateBursts(dt) {
    for (let i = bursts.length - 1; i >= 0; i -= 1) {
      const burst = bursts[i];
      burst.life -= dt;
      if (burst.life <= 0) {
        scene.remove(burst.points);
        burst.geo.dispose();
        burst.mat.dispose();
        bursts.splice(i, 1);
        continue;
      }
      const arr = burst.geo.attributes.position.array;
      for (let p = 0; p < burst.vel.length; p += 3) {
        burst.vel[p + 1] -= burst.gravity * dt;
        arr[p + 0] += burst.vel[p + 0] * dt;
        arr[p + 1] += burst.vel[p + 1] * dt;
        arr[p + 2] += burst.vel[p + 2] * dt;
      }
      burst.geo.attributes.position.needsUpdate = true;
      burst.mat.opacity = Math.max(0, burst.life / burst.maxLife);
    }
  }

  // ---- camera shake ----------------------------------------------------------
  let shakeMag = 0;
  const shakeOffset = new THREE.Vector3();

  function shake(mag) {
    shakeMag = Math.max(shakeMag, mag);
  }

  function getShakeOffset(dt) {
    shakeMag = Math.max(0, shakeMag - dt * 1.8);
    if (shakeMag <= 0.0001) {
      shakeOffset.set(0, 0, 0);
    } else {
      shakeOffset.set(
        (Math.random() - 0.5) * shakeMag,
        (Math.random() - 0.5) * shakeMag,
        (Math.random() - 0.5) * shakeMag * 0.5,
      );
    }
    return shakeOffset;
  }

  function reset() {
    for (const burst of bursts) {
      scene.remove(burst.points);
      burst.geo.dispose();
      burst.mat.dispose();
    }
    bursts.length = 0;
    shakeMag = 0;
  }

  return { updateWarp, orbBurst, hitBurst, shatter, shake, getShakeOffset, updateBursts, reset };
}
