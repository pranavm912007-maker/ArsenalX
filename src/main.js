import './style.css';
import { createSceneContext } from './core/scene.js';
import { SoundEngine } from './core/audio.js';
import { createMaterialLibrary } from './rifle/textures.js';
import { buildAKRifle } from './rifle/akModel.js';
import { buildFirstPersonHands } from './rifle/handsModel.js';
import { MuzzleVFX } from './rifle/vfx.js';
import { WeaponController } from './gameplay/weaponController.js';

// DOM Elements
const canvas = document.getElementById('scene-canvas');
const startScreen = document.getElementById('start-screen');
const pauseScreen = document.getElementById('pause-screen');
const hud = document.getElementById('hud');
const reticle = document.getElementById('reticle');

const playBtn = document.getElementById('play-btn');
const resumeBtn = document.getElementById('resume-btn');
const restartBtn = document.getElementById('restart-btn');
const restartHudBtn = document.getElementById('restart-hud-btn');
const audioBtn = document.getElementById('audio-btn');
const audioIconOn = document.getElementById('audio-icon-on');
const audioIconOff = document.getElementById('audio-icon-off');
const audioLabel = document.getElementById('audio-label');

const ammoMagEl = document.getElementById('ammo-mag');
const ammoReserveEl = document.getElementById('ammo-reserve');
const ammoBarFill = document.getElementById('ammo-bar-fill');
const interactionStatusEl = document.getElementById('interaction-status');
const reloadStatusEl = document.getElementById('reload-status');

// Scene & Systems
const { renderer, scene, camera, dispose: disposeScene } = createSceneContext(canvas);
const sound = new SoundEngine();
const matLib = createMaterialLibrary();
const rifle = buildAKRifle(matLib.materials);
const hands = buildFirstPersonHands(matLib.materials);
const vfx = new MuzzleVFX(rifle.parts.muzzlePoint, matLib.muzzleFlashTex, matLib.smokeTex);
vfx.attachSmokeHost(scene);

// Application UI state
let appState = 'start'; // 'start' | 'active' | 'paused'
let lastMouseX = null;
let lastMouseY = null;

function updateHUD(state) {
  ammoMagEl.textContent = String(state.ammoMag);
  ammoReserveEl.textContent = String(state.ammoReserve);

  const ratio = state.magCapacity > 0 ? state.ammoMag / state.magCapacity : 0;
  ammoBarFill.style.width = `${Math.max(0, Math.min(100, ratio * 100))}%`;

  const isEmpty = state.ammoMag === 0;
  const isLow = state.ammoMag > 0 && state.ammoMag <= 8;

  ammoMagEl.classList.toggle('empty', isEmpty);
  ammoMagEl.classList.toggle('low', isLow);
  ammoBarFill.classList.toggle('empty', isEmpty);
  ammoBarFill.classList.toggle('low', isLow);

  interactionStatusEl.textContent = state.interaction;
  interactionStatusEl.className = 'status-badge';
  if (state.badgeClass) {
    interactionStatusEl.classList.add(state.badgeClass);
  }

  reloadStatusEl.textContent = state.reloadLabel;
}

const weapon = new WeaponController({
  camera,
  rifle,
  hands,
  vfx,
  sound,
  onStateChange: updateHUD
});

function updateAudioUI() {
  const muted = sound.isMuted();
  audioBtn.setAttribute('aria-pressed', String(muted));
  audioBtn.classList.toggle('muted', muted);
  audioIconOn.classList.toggle('hidden', muted);
  audioIconOff.classList.toggle('hidden', !muted);
  audioLabel.textContent = muted ? 'MUTED' : 'SFX ON';
}

function requestPointerLockSafe() {
  try {
    if (canvas.requestPointerLock && document.pointerLockElement !== canvas) {
      const promise = canvas.requestPointerLock();
      if (promise && typeof promise.catch === 'function') {
        promise.catch(() => {});
      }
    }
  } catch {
    // Graceful fallback: simulation continues smoothly with free mouse movement
  }
}

function exitPointerLockSafe() {
  try {
    if (document.exitPointerLock && document.pointerLockElement) {
      document.exitPointerLock();
    }
  } catch {
    // Ignore if unavailable
  }
}

function enterActive() {
  sound.unlock();
  appState = 'active';
  startScreen.classList.add('hidden');
  pauseScreen.classList.add('hidden');
  hud.classList.remove('hidden');
  reticle.classList.remove('hidden');
  weapon.setActive(true);
  lastMouseX = null;
  lastMouseY = null;
  requestPointerLockSafe();
}

function enterPaused() {
  if (appState !== 'active') return;
  appState = 'paused';
  weapon.setActive(false);
  pauseScreen.classList.remove('hidden');
  reticle.classList.add('hidden');
}

function restartSimulation() {
  sound.unlock();
  weapon.reset();
  enterActive();
}

// Button Event Handlers
playBtn.addEventListener('click', () => enterActive());
resumeBtn.addEventListener('click', () => enterActive());
restartBtn.addEventListener('click', () => restartSimulation());
restartHudBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  sound.unlock();
  weapon.reset();
  requestPointerLockSafe();
});

audioBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  sound.unlock();
  sound.toggleMute();
  updateAudioUI();
});

// Pointer Lock handling (Escape releases mouse control)
document.addEventListener('pointerlockchange', () => {
  if (document.pointerLockElement !== canvas && appState === 'active') {
    enterPaused();
  }
});

// Mouse Input
canvas.addEventListener('mousedown', (e) => {
  if (appState !== 'active') return;
  if (e.button !== 0) return;

  if (document.pointerLockElement !== canvas) {
    requestPointerLockSafe();
  }
  weapon.startFire();
});

window.addEventListener('mouseup', (e) => {
  if (e.button === 0) {
    weapon.stopFire();
  }
});

window.addEventListener('mousemove', (e) => {
  if (appState !== 'active') return;

  const pointerLocked = document.pointerLockElement === canvas;
  if (pointerLocked) {
    weapon.handleMouseMove(e.movementX || 0, e.movementY || 0, true);
  } else {
    if (lastMouseX !== null && lastMouseY !== null) {
      weapon.handleMouseMove(e.clientX - lastMouseX, e.clientY - lastMouseY, false);
    }
    lastMouseX = e.clientX;
    lastMouseY = e.clientY;
  }
});

// Keyboard Controls
window.addEventListener('keydown', (e) => {
  if (e.repeat) return;

  const key = e.key.toLowerCase();

  if (key === 'escape') {
    if (appState === 'active') {
      exitPointerLockSafe();
      enterPaused();
    } else if (appState === 'paused') {
      enterActive();
    }
    return;
  }

  if (key === 'm') {
    sound.unlock();
    sound.toggleMute();
    updateAudioUI();
    return;
  }

  if (appState !== 'active') return;

  if (key === 'r') {
    weapon.triggerReload();
  } else if (key === 'f') {
    weapon.triggerInspect();
  } else if (key === 'v') {
    weapon.toggleCloseView();
  }
});

// Pause cleanly if window loses focus
window.addEventListener('blur', () => {
  weapon.stopFire();
});

// Main Animation Loop
let lastTime = performance.now();
let animFrameId = 0;

function animate(now) {
  animFrameId = requestAnimationFrame(animate);
  const dt = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;

  weapon.update(dt);
  renderer.render(scene, camera);
}

updateAudioUI();
animFrameId = requestAnimationFrame(animate);

// Cleanup on unload
window.addEventListener('beforeunload', () => {
  cancelAnimationFrame(animFrameId);
  vfx.dispose();
  matLib.dispose();
  sound.dispose();
  disposeScene();
});
