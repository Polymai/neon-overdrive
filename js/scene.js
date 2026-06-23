// scene.js
// Owns the Three.js stage: renderer, scene, camera, lights and the bloom composer.
// Returns one bundle the rest of the app reads from. Also owns resize handling so
// nobody else has to think about device pixel ratio or aspect math.

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { COLORS, CAMERA, BLOOM } from './config.js';

export function createScene(container) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(COLORS.background, 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.domElement.classList.add('scene-canvas');
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(COLORS.background);
  scene.fog = new THREE.Fog(COLORS.background, 42, 150);

  const camera = new THREE.PerspectiveCamera(CAMERA.fov, 1, CAMERA.near, CAMERA.far);
  camera.position.set(CAMERA.position.x, CAMERA.position.y, CAMERA.position.z);
  camera.lookAt(CAMERA.look.x, CAMERA.look.y, CAMERA.look.z);

  // Cool ambient wash + two neon rim lights so geometry never reads flat-black.
  scene.add(new THREE.AmbientLight(0x223055, 1.1));

  const keyLight = new THREE.DirectionalLight(0x9fe8ff, 0.9);
  keyLight.position.set(-6, 12, 8);
  scene.add(keyLight);

  const rimLight = new THREE.PointLight(COLORS.accentPurple, 1.4, 120, 2);
  rimLight.position.set(0, 7, -28);
  scene.add(rimLight);

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(
    new THREE.Vector2(1, 1),
    BLOOM.strength,
    BLOOM.radius,
    BLOOM.threshold,
  );
  composer.addPass(bloom);

  function resize() {
    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    renderer.setSize(width, height, false);
    composer.setSize(width, height);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }

  resize();
  window.addEventListener('resize', resize);

  return { renderer, scene, camera, composer, bloom, resize };
}
