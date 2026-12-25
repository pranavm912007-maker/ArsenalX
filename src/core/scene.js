import * as THREE from 'three';

/**
 * Generates a minimal, uniform neutral studio reflection texture via PMREMGenerator.
 * Contains no scenery or complex lighting—only smooth flat neutral luminance bands so
 * dark metallic rifle surfaces render with realistic sheen instead of pure black.
 */
function createNeutralReflectionMap(renderer) {
  const width = 64;
  const height = 32;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  const gradient = ctx.createLinearGradient(0, 0, 0, height);
  gradient.addColorStop(0.0, '#fbfcfe');
  gradient.addColorStop(0.18, '#e3e8ef');
  gradient.addColorStop(0.42, '#b4bcc6');
  gradient.addColorStop(0.56, '#878f9b');
  gradient.addColorStop(0.78, '#6c737d');
  gradient.addColorStop(1.0, '#4f555e');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);

  // Clean broad studio soft-bands so bevels, Picatinny teeth, and lathed curves read clearly
  // (pure abstract luminance bands — zero scenery or environment)
  ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
  ctx.fillRect(0, 3, width, 4);
  ctx.fillStyle = 'rgba(245, 248, 252, 0.34)';
  ctx.fillRect(0, 11, width, 2);
  ctx.fillStyle = 'rgba(220, 232, 248, 0.22)';
  ctx.fillRect(0, 17, width, 2);
  // Dark horizon contrast strip for crisp gunmetal reflection gradient
  ctx.fillStyle = 'rgba(28, 32, 38, 0.26)';
  ctx.fillRect(0, 14, width, 2);

  const equirect = new THREE.CanvasTexture(canvas);
  equirect.mapping = THREE.EquirectangularReflectionMapping;
  equirect.colorSpace = THREE.SRGBColorSpace;

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const envRT = pmrem.fromEquirectangular(equirect);

  equirect.dispose();
  pmrem.dispose();

  return envRT;
}

/**
 * Initializes the Three.js renderer, scene, camera, and simple uniform shadow-free lighting.
 */
export function createSceneContext(canvas) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance'
  });

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);

  // Strict restriction: shadows completely disabled
  renderer.shadowMap.enabled = false;

  // Clean cinematic tone mapping for balanced dark metal + black polymer separation
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  // Plain neutral background color (no skybox, no fog scenery, no environment)
  scene.background = new THREE.Color(0x6f7680);

  const envRT = createNeutralReflectionMap(renderer);
  scene.environment = envRT.texture;
  scene.environmentIntensity = 1.05;

  const camera = new THREE.PerspectiveCamera(
    56,
    window.innerWidth / window.innerHeight,
    0.01,
    30
  );
  camera.position.set(0, 0, 0);
  scene.add(camera);

  // Simple, uniform lighting — zero shadows
  const ambientLight = new THREE.AmbientLight(0xffffff, 0.65);
  scene.add(ambientLight);

  const hemiLight = new THREE.HemisphereLight(0xf6f8fb, 0x8d95a0, 1.15);
  hemiLight.position.set(0, 4, 0);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xfffaf2, 1.35);
  keyLight.position.set(2.4, 3.8, 2.8);
  keyLight.castShadow = false;
  scene.add(keyLight);

  const fillLight = new THREE.DirectionalLight(0xdce5f2, 0.85);
  fillLight.position.set(-2.8, 1.2, -1.8);
  fillLight.castShadow = false;
  scene.add(fillLight);

  const handleResize = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h);
  };

  window.addEventListener('resize', handleResize);

  const dispose = () => {
    window.removeEventListener('resize', handleResize);
    envRT.dispose();
    renderer.dispose();
  };

  return {
    renderer,
    scene,
    camera,
    dispose
  };
}
