import './style.css';
import { createSceneContext } from './core/scene.js';
import { SoundEngine } from './core/audio.js';
import { createMaterialLibrary } from './rifle/textures.js';
import { buildAKRifle } from './rifle/akModel.js';
import { buildFirstPersonHands } from './rifle/handsModel.js';
import { MuzzleVFX } from './rifle/vfx.js';
import { WeaponController } from './gameplay/weaponController.js';
import { PlayerController } from './gameplay/playerController.js';
import { buildTrainingRange } from './environment/trainingRange.js';

// DOM Elements
const canvas = document.getElementById('scene-canvas');
const startScreen = document.getElementById('start-screen');
const pauseScreen = document.getElementById('pause-screen');
const hud = document.getElementById('hud');
const reticle = document.getElementById('reticle');
const hitMarker = document.getElementById('hit-marker');
const hitPopup = document.getElementById('hit-popup');

const playBtn = document.getElementById('play-btn');
const resumeBtn = document.getElementById('resume-btn');
const restartBtn = document.getElementById('restart-btn');
const resetTargetsBtn = document.getElementById('reset-targets-btn');
const restartHudBtn = document.getElementById('restart-hud-btn');
const audioBtn = document.getElementById('audio-btn');
const audioIconOn = document.getElementById('audio-icon-on');
const audioIconOff = document.getElementById('audio-icon-off');
const audioLabel = document.getElementById('audio-label');

const scoreValueEl = document.getElementById('score-value');
const hitsValueEl = document.getElementById('hits-value');
const ammoMagEl = document.getElementById('ammo-mag');
const ammoReserveEl = document.getElementById('ammo-reserve');
const ammoBarFill = document.getElementById('ammo-bar-fill');
const interactionStatusEl = document.getElementById('interaction-status');
const reloadStatusEl = document.getElementById('reload-status');

// Scene & Systems
const { renderer, scene, camera, dispose: disposeScene } = createSceneContext(canvas);
const sound = new SoundEngine();
const matLib = createMaterialLibrary();
const range = buildTrainingRange(scene);
const rifle = buildAKRifle(matLib.materials);
const hands = buildFirstPersonHands(matLib.materials);
const vfx = new MuzzleVFX(rifle.parts.muzzlePoint, matLib.muzzleFlashTex, matLib.smokeTex);
vfx.attachSmokeHost(scene);

// Scoring & hit feedback state
let score = 0;
let hits = 0;
let hitMarkerTimer = 0;
let hitPopupTimer = 0;

function updateScoreUI() {
  scoreValueEl.textContent = String(score);
  hitsValueEl.textContent = String(hits);
}

function showHitFeedback(points, isBullseye) {
  hitMarker.classList.add('active');
  hitMarker.classList.toggle('bullseye', isBullseye);
  hitMarkerTimer = 0.16;

  hitPopup.textContent = isBullseye ? `BULLSEYE +${points}` : `+${points}`;
  hitPopup.classList.add('show');
  hitPopup.classList.toggle('bullseye', isBullseye);
  hitPopupTimer = 0.65;
}

function resetTargetsAndScore() {
  range.resetTargets();
  score = 0;
  hits = 0;
  updateScoreUI();
  sound.playInspectRustle();
}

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
  reticle.classList.toggle('close-view', Boolean(state.isAiming && !state.isReloading && !state.isInspecting));
}

const player = new PlayerController({
  camera,
  colliders: range.colliders,
  bounds: range.bounds,
  sound
});

const weapon = new WeaponController({
  camera,
  rifle,
  hands,
  vfx,
  sound,
  onStateChange: updateHUD,
  onShotFired: () => {
    const result = range.checkShot(camera);
    if (result.hitType === 'target') {
      score += result.points;
      hits += 1;
      updateScoreUI();
      showHitFeedback(result.points, result.isBullseye);
      sound.playTargetHit(result.isBullseye);
    } else if (result.hitType === 'surface') {
      sound.playSurfaceImpact();
    }
  }
});

// Application UI state
let appState = 'start'; // 'start' | 'active' | 'paused'
let lastMouseX = null;
let lastMouseY = null;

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
    // Graceful fallback if pointer lock is unavailable
  }
}

function exitPointerLockSafe() {
  try {
    if (document.exitPointerLock && document.pointerLockElement) {
      document.exitPointerLock();
    }
  } catch {
    // Ignore
  }
}

function enterActive() {
  sound.unlock();
  appState = 'active';
  startScreen.classList.add('hidden');
  pauseScreen.classList.add('hidden');
  hud.classList.remove('hidden');
  reticle.classList.remove('hidden');
  player.setActive(true);
  weapon.setActive(true);
  lastMouseX = null;
  lastMouseY = null;
  requestPointerLockSafe();
}

function enterPaused() {
  if (appState !== 'active') return;
  appState = 'paused';
  player.setActive(false);
  weapon.setActive(false);
  pauseScreen.classList.remove('hidden');
  reticle.classList.add('hidden');
}

function restartSimulation() {
  sound.unlock();
  player.reset();
  weapon.reset();
  range.resetTargets();
  score = 0;
  hits = 0;
  updateScoreUI();
  enterActive();
}

// Button Handlers
playBtn.addEventListener('click', () => enterActive());
resumeBtn.addEventListener('click', () => enterActive());
restartBtn.addEventListener('click', () => restartSimulation());

resetTargetsBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  sound.unlock();
  resetTargetsAndScore();
  requestPointerLockSafe();
});

restartHudBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  restartSimulation();
});

audioBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  sound.unlock();
  sound.toggleMute();
  updateAudioUI();
});

// Pointer Lock handling (ESC releases mouse control)
document.addEventListener('pointerlockchange', () => {
  if (document.pointerLockElement !== canvas && appState === 'active') {
    enterPaused();
  }
});

// Suppress accidental context menu on right-click aiming
canvas.addEventListener('contextmenu', (e) => {
  e.preventDefault();
});

// Mouse Input (LMB fire, RMB hold-to-aim ADS)
canvas.addEventListener('mousedown', (e) => {
  if (appState !== 'active') return;

  if (document.pointerLockElement !== canvas) {
    requestPointerLockSafe();
  }

  if (e.button === 0) {
    weapon.startFire();
  } else if (e.button === 2) {
    e.preventDefault();
    weapon.setAiming(true);
  }
});

window.addEventListener('mouseup', (e) => {
  if (e.button === 0) {
    weapon.stopFire();
  } else if (e.button === 2) {
    weapon.setAiming(false);
  }
});

window.addEventListener('mousemove', (e) => {
  if (appState !== 'active') return;

  const pointerLocked = document.pointerLockElement === canvas;
  if (pointerLocked) {
    const dx = e.movementX || 0;
    const dy = e.movementY || 0;
    player.handleMouseMove(dx, dy, true);
    weapon.handleMouseMove(dx, dy, true);
  } else {
    if (lastMouseX !== null && lastMouseY !== null) {
      const dx = e.clientX - lastMouseX;
      const dy = e.clientY - lastMouseY;
      player.handleMouseMove(dx, dy, false);
      weapon.handleMouseMove(dx, dy, false);
    }
    lastMouseX = e.clientX;
    lastMouseY = e.clientY;
  }
});

// Keyboard Input
window.addEventListener('keydown', (e) => {
  const code = e.code;
  const key = e.key.toLowerCase();

  // Prevent browser scrolling on Space / Arrow keys while active
  if (appState === 'active' && (code === 'Space' || code.startsWith('Arrow'))) {
    e.preventDefault();
  }

  if (key === 'escape') {
    if (e.repeat) return;
    if (appState === 'active') {
      exitPointerLockSafe();
      enterPaused();
    } else if (appState === 'paused') {
      enterActive();
    }
    return;
  }

  if (key === 'm' && !e.repeat) {
    sound.unlock();
    sound.toggleMute();
    updateAudioUI();
    return;
  }

  if (appState !== 'active') return;

  // Navigation keys
  player.setKey(code, true);

  if (e.repeat) return;

  if (key === 'r') {
    weapon.triggerReload();
  } else if (key === 'f') {
    weapon.triggerInspect();
  } else if (key === 't') {
    sound.unlock();
    resetTargetsAndScore();
  }
});

window.addEventListener('keyup', (e) => {
  player.setKey(e.code, false);
});

window.addEventListener('blur', () => {
  weapon.stopFire();
  weapon.setAiming(false);
  player.clearKeys();
});

// Main Animation Loop
let lastTime = performance.now();
let animFrameId = 0;

function animate(now) {
  animFrameId = requestAnimationFrame(animate);
  const dt = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;

  if (hitMarkerTimer > 0) {
    hitMarkerTimer -= dt;
    if (hitMarkerTimer <= 0) {
      hitMarker.classList.remove('active', 'bullseye');
    }
  }
  if (hitPopupTimer > 0) {
    hitPopupTimer -= dt;
    if (hitPopupTimer <= 0) {
      hitPopup.classList.remove('show', 'bullseye');
    }
  }

  const kick = weapon.getCamKick();
  const moveState = player.update(dt, kick.pitch, kick.yaw);
  weapon.update(dt, moveState);
  range.update(dt);
  renderer.render(scene, camera);
}

updateScoreUI();
updateAudioUI();
animFrameId = requestAnimationFrame(animate);

// Cleanup on unload
window.addEventListener('beforeunload', () => {
  cancelAnimationFrame(animFrameId);
  vfx.dispose();
  range.dispose();
  matLib.dispose();
  sound.dispose();
  disposeScene();
});
