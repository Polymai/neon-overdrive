// entities.js
// Builds every persistent piece of geometry: the player ship, the neon lane floor,
// pooled red obstacles, pooled green orbs and the dash ribbon. Also owns the small
// library of reusable neon materials. Spawning *timing* lives in main.js; this file
// only knows how to build, hand out a pooled object, and reset.

import * as THREE from 'three';
import { COLORS, LANES, SHIP, SPAWN, SHOOT, laneX } from './config.js';

// ---- reusable neon materials -------------------------------------------------

function neonMaterial(color, emissiveIntensity = 1.4) {
  return new THREE.MeshStandardMaterial({
    color,
    emissive: color,
    emissiveIntensity,
    metalness: 0.35,
    roughness: 0.35,
  });
}

function lineMaterial(color, opacity = 0.85) {
  return new THREE.LineBasicMaterial({ color, transparent: true, opacity });
}

// ---- ship --------------------------------------------------------------------

function buildShip() {
  const ship = new THREE.Group();

  const hullMat = neonMaterial(COLORS.ship, 0.9);
  const coreMat = new THREE.MeshStandardMaterial({
    color: COLORS.shipCore,
    emissive: COLORS.shipCore,
    emissiveIntensity: 2.4,
    metalness: 0.2,
    roughness: 0.2,
  });

  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.52, 1.9, 4), hullMat);
  nose.geometry.rotateX(-Math.PI / 2); // point the tip toward -z (forward)
  nose.position.z = -0.4;
  ship.add(nose);

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.32, 1.5), hullMat);
  body.position.z = 0.5;
  ship.add(body);

  const leftWing = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.14, 0.7), hullMat);
  leftWing.position.set(-0.75, -0.02, 0.7);
  leftWing.rotation.z = 0.28;
  ship.add(leftWing);

  const rightWing = leftWing.clone();
  rightWing.position.x = 0.75;
  rightWing.rotation.z = -0.28;
  ship.add(rightWing);

  const core = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, 1.0), coreMat);
  core.position.set(0, 0.06, 0.3);
  ship.add(core);

  const glow = new THREE.PointLight(COLORS.shipTrail, 2.2, 14, 2);
  glow.position.set(0, 0.4, 0.4);
  ship.add(glow);

  ship.position.set(laneX(Math.floor(LANES.count / 2)), 1.05, SHIP.z);
  ship.userData.coreMat = coreMat;
  return ship;
}

// ---- neon lane floor ---------------------------------------------------------

function buildLanes() {
  const group = new THREE.Group();
  const half = (LANES.count - 1) / 2;
  const left = -(half + 0.5) * LANES.width;
  const right = (half + 0.5) * LANES.width;
  const farZ = SPAWN.startZ - 10;
  const nearZ = SPAWN.recycleZ + 6;

  // Dark reflective floor so neon lines read against something, not pure void.
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(right - left + 6, nearZ - farZ),
    new THREE.MeshStandardMaterial({
      color: COLORS.laneFloor,
      emissive: COLORS.laneFloor,
      emissiveIntensity: 0.35,
      metalness: 0.6,
      roughness: 0.45,
    }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, -0.02, (farZ + nearZ) / 2);
  group.add(floor);

  // Lengthwise lane dividers.
  const dividerMat = lineMaterial(COLORS.lane, 0.9);
  for (let i = 0; i <= LANES.count; i += 1) {
    const x = left + i * LANES.width;
    const geo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(x, 0, farZ),
      new THREE.Vector3(x, 0, nearZ),
    ]);
    group.add(new THREE.Line(geo, dividerMat));
  }

  // Scrolling cross rungs to sell forward speed. Recycled by translating z.
  const rungs = new THREE.Group();
  const rungMat = lineMaterial(COLORS.accentPurple, 0.55);
  const rungSpacing = 8;
  const rungCount = Math.ceil((nearZ - farZ) / rungSpacing) + 1;
  for (let i = 0; i < rungCount; i += 1) {
    const geo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(left, 0.001, 0),
      new THREE.Vector3(right, 0.001, 0),
    ]);
    const rung = new THREE.Line(geo, rungMat);
    rung.position.z = farZ + i * rungSpacing;
    rungs.add(rung);
  }
  group.add(rungs);

  group.userData = { rungs, rungSpacing, farZ, nearZ };
  return group;
}

// ---- pooled obstacles & orbs -------------------------------------------------

function buildObstaclePool() {
  const pool = [];
  const mat = neonMaterial(COLORS.obstacle, 1.6);
  const coreMat = new THREE.MeshStandardMaterial({
    color: COLORS.obstacleCore,
    emissive: COLORS.obstacle,
    emissiveIntensity: 2.2,
    metalness: 0.3,
    roughness: 0.25,
  });
  const geo = new THREE.BoxGeometry(LANES.width * 0.82, 1.7, 1.0);
  const coreGeo = new THREE.BoxGeometry(LANES.width * 0.82 + 0.05, 0.16, 1.05);
  for (let i = 0; i < SPAWN.poolObstacles; i += 1) {
    const mesh = new THREE.Mesh(geo, mat);
    const bar = new THREE.Mesh(coreGeo, coreMat);
    bar.position.y = 0.55;
    mesh.add(bar);
    mesh.visible = false;
    mesh.userData = { active: false, laneIndex: 0 };
    pool.push(mesh);
  }
  return pool;
}

function buildOrbPool() {
  const pool = [];
  const mat = new THREE.MeshStandardMaterial({
    color: COLORS.orb,
    emissive: COLORS.orb,
    emissiveIntensity: 1.9,
    metalness: 0.2,
    roughness: 0.2,
  });
  const geo = new THREE.IcosahedronGeometry(0.55, 1);
  for (let i = 0; i < SPAWN.poolOrbs; i += 1) {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.visible = false;
    mesh.userData = { active: false, laneIndex: 0, spin: Math.random() * Math.PI };
    pool.push(mesh);
  }
  return pool;
}

function buildProjectilePool() {
  const pool = [];
  const mat = new THREE.MeshStandardMaterial({
    color: COLORS.shipCore,
    emissive: COLORS.ship,
    emissiveIntensity: 2.6,
    metalness: 0.2,
    roughness: 0.2,
  });
  const geo = new THREE.CapsuleGeometry(SHOOT.size * 0.45, SHOOT.size * 2.2, 4, 8);
  geo.rotateX(Math.PI / 2); // align the bolt along the z-axis (travels forward)
  for (let i = 0; i < SHOOT.pool; i += 1) {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.visible = false;
    mesh.userData = { active: false };
    pool.push(mesh);
  }
  return pool;
}

// ---- dash ribbon -------------------------------------------------------------

function buildRibbon() {
  const mat = new THREE.MeshBasicMaterial({
    color: COLORS.shipTrail,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const ribbon = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 9), mat);
  ribbon.rotation.x = -Math.PI / 2;
  ribbon.position.set(0, 0.05, SHIP.z + 5.2);
  ribbon.renderOrder = 2;
  return ribbon;
}

// ---- assembly ----------------------------------------------------------------

export function createEntities(scene) {
  const world = new THREE.Group();
  scene.add(world);

  const lanes = buildLanes();
  const ship = buildShip();
  const obstacles = buildObstaclePool();
  const orbs = buildOrbPool();
  const projectiles = buildProjectilePool();
  const ribbon = buildRibbon();

  world.add(lanes);
  obstacles.forEach((mesh) => world.add(mesh));
  orbs.forEach((mesh) => world.add(mesh));
  projectiles.forEach((mesh) => world.add(mesh));
  world.add(ribbon);
  scene.add(ship); // ship rides outside the world group so its lane is camera-relative

  function getInactive(pool) {
    return pool.find((mesh) => !mesh.userData.active) || null;
  }

  // Activate up to `count` obstacles in distinct lanes (never all lanes at once).
  function spawnObstacleWave(count) {
    const lanesAvailable = [];
    for (let i = 0; i < LANES.count; i += 1) lanesAvailable.push(i);
    // Always leave at least one open lane so the wave is survivable.
    const max = Math.min(count, LANES.count - 1, SPAWN.maxObstaclesPerWave);
    let spawned = 0;
    while (spawned < max && lanesAvailable.length > 1) {
      const pick = lanesAvailable.splice(Math.floor(Math.random() * lanesAvailable.length), 1)[0];
      const mesh = getInactive(obstacles);
      if (!mesh) break;
      mesh.userData.active = true;
      mesh.userData.laneIndex = pick;
      mesh.visible = true;
      mesh.position.set(laneX(pick), 0.85, SPAWN.startZ);
      mesh.rotation.z = 0;
      spawned += 1;
    }
    return spawned;
  }

  function spawnOrb() {
    const mesh = getInactive(orbs);
    if (!mesh) return false;
    const lane = Math.floor(Math.random() * LANES.count);
    mesh.userData.active = true;
    mesh.userData.laneIndex = lane;
    mesh.visible = true;
    mesh.position.set(laneX(lane), 1.1, SPAWN.startZ);
    return true;
  }

  function spawnProjectile(x, y, z) {
    const mesh = getInactive(projectiles);
    if (!mesh) return false;
    mesh.userData.active = true;
    mesh.visible = true;
    mesh.position.set(x, y, z);
    return true;
  }

  function deactivate(mesh) {
    mesh.userData.active = false;
    mesh.visible = false;
    mesh.position.z = SPAWN.startZ;
  }

  function reset() {
    obstacles.forEach(deactivate);
    orbs.forEach(deactivate);
    projectiles.forEach(deactivate);
    ship.position.set(laneX(Math.floor(LANES.count / 2)), 1.05, SHIP.z);
    ship.rotation.set(0, 0, 0);
    ribbon.material.opacity = 0;
  }

  // Scroll the lane rungs toward the camera to convey speed.
  function updateLanes(deltaZ) {
    const { rungs, rungSpacing, farZ, nearZ } = lanes.userData;
    for (const rung of rungs.children) {
      rung.position.z += deltaZ;
      if (rung.position.z > nearZ) rung.position.z -= (nearZ - farZ);
    }
  }

  return {
    world,
    ship,
    lanes,
    obstacles,
    orbs,
    projectiles,
    ribbon,
    spawnObstacleWave,
    spawnOrb,
    spawnProjectile,
    deactivate,
    reset,
    updateLanes,
  };
}
