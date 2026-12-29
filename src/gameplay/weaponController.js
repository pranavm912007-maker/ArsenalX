import * as THREE from 'three';
import { applyHandPose, blendHandPoses } from '../rifle/handsModel.js';

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function damp(current, target, lambda, dt) {
  return THREE.MathUtils.lerp(current, target, 1 - Math.exp(-lambda * dt));
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Manages first-person weapon presentation, RMB hold-to-aim ADS, mouse sway,
 * movement/landing physics, blended spring-damped recoil (hip-fire vs ADS),
 * polished multi-stage reload choreography, inspection showcase, and ammo HUD state.
 */
export class WeaponController {
  constructor({ camera, rifle, hands, vfx, sound, onStateChange, onShotFired }) {
    this.camera = camera;
    this.rifle = rifle;
    this.hands = hands;
    this.vfx = vfx;
    this.sound = sound;
    this.onStateChange = onStateChange || (() => {});
    this.onShotFired = onShotFired || (() => {});

    this.rig = new THREE.Group();
    this.rig.name = 'FirstPersonRig';
    this.rig.add(this.rifle.root);
    this.rig.add(this.hands.root);
    this.camera.add(this.rig);

    // Base hip-fire & aligned ADS poses
    this.hipPos = new THREE.Vector3(0.118, -0.098, -0.375);
    this.hipRot = new THREE.Euler(0.022, 0.085, 0.0, 'YXZ');

    // Exact sight-line alignment centered cleanly on screen during RMB ADS
    this.adsPos = new THREE.Vector3(0.0, -this.rifle.metrics.sightLineY, -0.252);
    this.adsRot = new THREE.Euler(0.0, 0.0, 0.0, 'YXZ');

    this.baseFov = 56;
    this.adsFov = 42;

    // Fictional simulation ammo state
    this.magCapacity = 30;
    this.initialReserve = 120;
    this.ammoMag = this.magCapacity;
    this.ammoReserve = this.initialReserve;

    // Control & animation state
    this.isActive = false;
    this.isAiming = false;
    this.isReloading = false;
    this.isInspecting = false;
    this.isFiringHeld = false;
    this.fireCooldown = 0;
    this.fireRate = 0.105;

    this.idleTime = 0;
    this.reloadTime = 0;
    this.reloadDuration = 2.65;
    this.reloadCues = { release: false, magOut: false, swap: false, magIn: false, rack: false };

    this.inspectTime = 0;
    this.inspectDuration = 5.0;
    this.inspectCue = false;

    this.adsBlend = 0;

    // Multi-axis recoil springs (position, rotation, camera pitch & subtle yaw)
    this.recoilPos = new THREE.Vector3();
    this.recoilRot = new THREE.Vector3();
  this.recoilVelPos = new THREE.Vector3();
    this.recoilVelRot = new THREE.Vector3();

    this.camKickPitch = 0;
    this.camKickPitchVel = 0;
    this.camKickYaw = 0;
    this.camKickYawVel = 0;
    this.shotStreak = 0;
    this.shotStreakDecay = 0;

    // Landing dip spring on weapon rig
    this.landDip = 0;
    this.landDipVel = 0;

    // Mechanical & hand lag feedback
    this.handleOffset = 0;
    this.triggerPull = 0;
    this.bumpImpulse = 0;
    this.handRecoilLag = 0;

    // Mouse sway
    this.swayInputX = 0;
    this.swayInputY = 0;
    this.swayX = 0;
    this.swayY = 0;
    this.swayRoll = 0;

    // Status label override
    this.statusNote = '';
    this.statusNoteTimer = 0;

    // Gimbal-free wrist choreography quaternions
    this._qLeftSupport = this.hands.defaults.leftQuat.clone();

    const magX = new THREE.Vector3(0.18, 0.96, -0.21).normalize();
    const magY = new THREE.Vector3(-0.95, 0.14, -0.28).normalize();
    const magZ = new THREE.Vector3().crossVectors(magX, magY).normalize();
    magY.crossVectors(magZ, magX).normalize();
    this._qLeftMag = new THREE.Quaternion().setFromRotationMatrix(
      new THREE.Matrix4().makeBasis(magX, magY, magZ)
    );

    const rackX = new THREE.Vector3(0.0, 0.98, -0.20).normalize();
    const rackY = new THREE.Vector3(-0.55, 0.16, 0.82).normalize();
    const rackZ = new THREE.Vector3().crossVectors(rackX, rackY).normalize();
    rackY.crossVectors(rackZ, rackX).normalize();
    this._qLeftRack = new THREE.Quaternion().setFromRotationMatrix(
      new THREE.Matrix4().makeBasis(rackX, rackY, rackZ)
    );

    this._qRightTemp = new THREE.Quaternion();
    this._vTempA = new THREE.Vector3();
    this._vTempB = new THREE.Vector3();

    this._leftMagAnchor = new THREE.Vector3(-0.044, -0.142, -0.068);
    this._leftRackAnchor = new THREE.Vector3(0.072, 0.048, -0.036);

    this.rig.position.copy(this.hipPos);
    this.rig.rotation.copy(this.hipRot);

    this._emitState();
  }

  setActive(active) {
    this.isActive = Boolean(active);
    if (!this.isActive) {
      this.isFiringHeld = false;
      this.isAiming = false;
      this._emitState();
    }
  }

  /**
   * Hold-to-aim ADS (triggered on right mouse button down/up).
   */
  setAiming(aiming) {
    const next = Boolean(aiming) && this.isActive;
    if (next === this.isAiming) return;

    this.isAiming = next;
    if (this.isAiming && this.isInspecting) {
      this.isInspecting = false;
      this.inspectTime = 0;
    }

    if (this.isActive) {
      this.sound.unlock();
      this.sound.playAdsTransition(this.isAiming);
    }
    this._emitState();
  }

  handleMouseMove(dx, dy, pointerLocked) {
    if (!this.isActive) return;
    // Reduced weapon lag during ADS for crisp steady aiming
    const base = pointerLocked ? 0.00052 : 0.00040;
    const scale = base * THREE.MathUtils.lerp(1.0, 0.34, this.adsBlend);
    this.swayInputX = clamp(this.swayInputX - dx * scale, -0.025, 0.025);
    this.swayInputY = clamp(this.swayInputY + dy * scale, -0.021, 0.021);
  }

  getCamKick() {
    return { pitch: this.camKickPitch, yaw: this.camKickYaw };
  }

  startFire() {
    if (!this.isActive) return;
    this.sound.unlock();
    this.isFiringHeld = true;

    if (this.isReloading) return;

    if (this.isInspecting) {
      this.isInspecting = false;
      this.inspectTime = 0;
      this._emitState();
    }

    if (this.ammoMag <= 0) {
      this.sound.playEmptyClick();
      this._setNote('EMPTY — PRESS R', 1.4);
      this._emitState();
      return;
    }

    if (this.fireCooldown <= 0) {
      this._fireShot();
    }
  }

  stopFire() {
    this.isFiringHeld = false;
  }

  _fireShot() {
    if (this.ammoMag <= 0 || this.isReloading) return;

    this.ammoMag -= 1;
    this.fireCooldown = this.fireRate;
    this.shotStreak = Math.min(this.shotStreak + 1, 8);
    this.shotStreakDecay = 0.24;

    const ads = this.adsBlend;
    // Slight per-shot variation for organic non-robotic feel
    const randA = 0.88 + Math.random() * 0.24;
    const lateral = (Math.random() - 0.5) * 2.0;

    // Distinct recoil profiles: punchier hip-fire vs tight controlled ADS keeping sights aligned
    const zScale = THREE.MathUtils.lerp(0.76, 0.52, ads);
    const yScale = THREE.MathUtils.lerp(0.18, 0.08, ads);
    const pitchScale = THREE.MathUtils.lerp(1.42, 0.72, ads);
    const yawScale = THREE.MathUtils.lerp(0.54, 0.20, ads);
    const rollScale = THREE.MathUtils.lerp(0.85, 0.34, ads);

    // Gentle compounding energy cap during sustained auto fire so recoil never explodes
    const sustainedDamp = 1.0 - Math.min(0.26, this.shotStreak * 0.032);

    this.recoilVelPos.z += zScale * randA * sustainedDamp;
    this.recoilVelPos.y += yScale * randA * sustainedDamp;
    this.recoilVelPos.x += lateral * 0.075 * THREE.MathUtils.lerp(1.0, 0.38, ads);

    this.recoilVelRot.x += pitchScale * randA * sustainedDamp;
    this.recoilVelRot.y += lateral * yawScale * sustainedDamp;
    this.recoilVelRot.z += (lateral * 0.7 + (Math.random() - 0.5) * 0.5) * rollScale;

    // Coordinated subtle camera kick + micro horizontal drift
    this.camKickPitchVel += THREE.MathUtils.lerp(0.46, 0.30, ads) * randA * sustainedDamp;
    this.camKickYawVel += lateral * THREE.MathUtils.lerp(0.12, 0.06, ads);

    this.handRecoilLag = 1.0;
    this.handleOffset = 0.066;
    this.triggerPull = 1.0;

    this.vfx.trigger();
    this.sound.playShot();
    this.onShotFired();

    if (this.ammoMag === 0) {
      this._setNote('MAGAZINE EMPTY', 1.8);
    }

    this._emitState();
  }

  triggerReload() {
    if (!this.isActive) return;
    this.sound.unlock();

    if (this.isReloading) return;

    if (this.ammoMag >= this.magCapacity) {
      this.sound.playDenied();
      this._setNote('MAGAZINE FULL', 1.1);
      this._emitState();
      return;
    }

    if (this.ammoReserve <= 0) {
      this.sound.playDenied();
      this._setNote('NO RESERVE AMMO', 1.4);
      this._emitState();
      return;
    }

    this.isInspecting = false;
    this.inspectTime = 0;

    this.isReloading = true;
    this.reloadTime = 0;
    this.reloadCues = { release: false, magOut: false, swap: false, magIn: false, rack: false };
    this.sound.playInspectRustle();
    this._emitState();
  }

  triggerInspect() {
    if (!this.isActive) return;
    this.sound.unlock();

    if (this.isReloading || this.isAiming) return;

    if (this.isInspecting) {
      this.isInspecting = false;
      this.inspectTime = 0;
      this.sound.playInspectRustle();
      this._emitState();
      return;
    }

    this.isInspecting = true;
    this.inspectTime = 0;
    this.inspectCue = false;
    this.sound.playInspectRustle();
    this._emitState();
  }

  reset() {
    this.ammoMag = this.magCapacity;
    this.ammoReserve = this.initialReserve;
    this.isAiming = false;
    this.isReloading = false;
    this.isInspecting = false;
    this.isFiringHeld = false;
    this.fireCooldown = 0;
    this.reloadTime = 0;
    this.inspectTime = 0;
    this.adsBlend = 0;
    this.statusNote = '';
    this.statusNoteTimer = 0;

    this.recoilPos.set(0, 0, 0);
    this.recoilRot.set(0, 0, 0);
    this.recoilVelPos.set(0, 0, 0);
    this.recoilVelRot.set(0, 0, 0);
    this.camKickPitch = 0;
    this.camKickPitchVel = 0;
    this.camKickYaw = 0;
    this.camKickYawVel = 0;
    this.shotStreak = 0;
    this.shotStreakDecay = 0;
    this.landDip = 0;
    this.landDipVel = 0;

    this.handleOffset = 0;
    this.triggerPull = 0;
    this.bumpImpulse = 0;
    this.handRecoilLag = 0;

    this.swayInputX = 0;
    this.swayInputY = 0;
    this.swayX = 0;
    this.swayY = 0;
    this.swayRoll = 0;

    this.rifle.parts.magPivot.position.copy(this.rifle.metrics.defaultMagPos);
    this.rifle.parts.magPivot.rotation.set(0, 0, 0);
    this.rifle.parts.magPivot.visible = true;
    this.rifle.parts.chargingHandle.position.z = this.rifle.metrics.defaultHandleZ;
    this.rifle.parts.triggerPivot.rotation.set(0, 0, 0);

    this.hands.leftHandPivot.position.copy(this.hands.defaults.leftPos);
    this.hands.leftHandPivot.quaternion.copy(this.hands.defaults.leftQuat);
    this.hands.rightHandPivot.position.copy(this.hands.defaults.rightPos);
    this.hands.rightHandPivot.quaternion.copy(this.hands.defaults.rightQuat);
    applyHandPose(this.hands.leftFingers, this.hands.poses.leftSupport);
    applyHandPose(this.hands.rightFingers, this.hands.poses.rightGrip);

    this.vfx.reset();
    this._emitState();
  }

  _setNote(text, duration) {
    this.statusNote = text;
    this.statusNoteTimer = duration;
  }

  _finishReload() {
    const needed = this.magCapacity - this.ammoMag;
    const loaded = Math.min(needed, this.ammoReserve);
    this.ammoMag += loaded;
    this.ammoReserve -= loaded;

    this.isReloading = false;
    this.reloadTime = 0;
    this._setNote('RELOADED', 1.1);
    this._emitState();
  }

  _emitState() {
    let interaction = 'READY';
    let badgeClass = '';
    if (this.isReloading) {
      interaction = 'RELOADING';
      badgeClass = 'busy';
    } else if (this.isInspecting) {
      interaction = 'INSPECTING';
      badgeClass = 'busy';
    } else if (this.ammoMag === 0) {
      interaction = 'EMPTY';
      badgeClass = 'empty';
    } else if (this.isAiming) {
      interaction = 'AIMING';
      badgeClass = 'view';
    }

    let reloadLabel = 'MAGAZINE READY';
    if (this.statusNote) {
      reloadLabel = this.statusNote;
    } else if (this.isReloading) {
      reloadLabel = 'SWAPPING MAGAZINE';
    } else if (this.ammoMag === 0 && this.ammoReserve === 0) {
      reloadLabel = 'OUT OF AMMO';
    } else if (this.ammoMag === 0) {
      reloadLabel = 'PRESS R TO RELOAD';
    } else if (this.ammoMag === this.magCapacity) {
      reloadLabel = 'MAGAZINE FULL';
    }

    this.onStateChange({
      ammoMag: this.ammoMag,
      ammoReserve: this.ammoReserve,
      magCapacity: this.magCapacity,
      interaction,
      badgeClass,
      reloadLabel,
      isAiming: this.isAiming,
      isReloading: this.isReloading,
      isInspecting: this.isInspecting
    });
  }

  update(dt, moveState = null) {
    const step = Math.min(dt, 0.05);
    this.idleTime += step;

    if (this.statusNoteTimer > 0) {
      this.statusNoteTimer -= step;
      if (this.statusNoteTimer <= 0) {
        this.statusNote = '';
        this._emitState();
      }
    }

    if (this.shotStreakDecay > 0) {
      this.shotStreakDecay -= step;
      if (this.shotStreakDecay <= 0) {
        this.shotStreak = 0;
      }
    }

    if (this.fireCooldown > 0) {
      this.fireCooldown -= step;
    }
    if (this.isActive && this.isFiringHeld && !this.isReloading && !this.isInspecting) {
      if (this.fireCooldown <= 0 && this.ammoMag > 0) {
        this._fireShot();
      }
    }

    // Spring-damper recoil recovery (tighter damping in ADS so sights settle cleanly)
    const stiffness = THREE.MathUtils.lerp(132, 168, this.adsBlend);
    const damping = THREE.MathUtils.lerp(18, 22, this.adsBlend);

    this.recoilVelPos.x += (-stiffness * this.recoilPos.x - damping * this.recoilVelPos.x) * step;
    this.recoilVelPos.y += (-stiffness * this.recoilPos.y - damping * this.recoilVelPos.y) * step;
    this.recoilVelPos.z += (-stiffness * this.recoilPos.z - damping * this.recoilVelPos.z) * step;
    this.recoilPos.addScaledVector(this.recoilVelPos, step);

    this.recoilVelRot.x += (-stiffness * this.recoilRot.x - damping * this.recoilVelRot.x) * step;
    this.recoilVelRot.y += (-stiffness * this.recoilRot.y - damping * this.recoilVelRot.y) * step;
    this.recoilVelRot.z += (-stiffness * this.recoilRot.z - damping * this.recoilVelRot.z) * step;
    this.recoilRot.addScaledVector(this.recoilVelRot, step);

    this.camKickPitchVel += (-105 * this.camKickPitch - 16 * this.camKickPitchVel) * step;
    this.camKickPitch += this.camKickPitchVel * step;

    this.camKickYawVel += (-115 * this.camKickYaw - 17 * this.camKickYawVel) * step;
    this.camKickYaw += this.camKickYawVel * step;

    // Weighty landing dip spring when player lands from a jump
    if (moveState && moveState.landEvent > 0) {
      this.landDipVel += 0.34 * moveState.landEvent;
    }
    this.landDipVel += (-125 * this.landDip - 15 * this.landDipVel) * step;
    this.landDip = clamp(this.landDip + this.landDipVel * step, -0.02, 0.045);

    // External handle, trigger, seat bump & wrist lag recovery
    this.handleOffset = damp(this.handleOffset, 0, 26, step);
    this.triggerPull = damp(this.triggerPull, 0, 22, step);
    this.bumpImpulse = damp(this.bumpImpulse, 0, 14, step);
    this.handRecoilLag = damp(this.handRecoilLag, 0, 15, step);

    // Smooth mouse sway
    this.swayInputX = damp(this.swayInputX, 0, 10, step);
    this.swayInputY = damp(this.swayInputY, 0, 10, step);
    this.swayX = damp(this.swayX, this.swayInputX, 13, step);
    this.swayY = damp(this.swayY, this.swayInputY, 13, step);
    this.swayRoll = damp(this.swayRoll, this.swayInputX * 2.0, 13, step);

    // Responsive hold-to-aim ADS transition (smoothly paused during reload/inspect)
    const targetAds = this.isAiming && !this.isReloading && !this.isInspecting ? 1 : 0;
    this.adsBlend = damp(this.adsBlend, targetAds, 14, step);

    const targetFov = THREE.MathUtils.lerp(this.baseFov, this.adsFov, this.adsBlend);
    if (Math.abs(this.camera.fov - targetFov) > 0.02) {
      this.camera.fov = targetFov;
      this.camera.updateProjectionMatrix();
    }

    // Subtle idle breathing + walking sway + jump tilt
    const idleScale = THREE.MathUtils.lerp(1.0, 0.16, this.adsBlend);
    const moveRatio = moveState ? moveState.moveRatio : 0;
    const walkTime = moveState ? moveState.walkTime : 0;
    const velY = moveState ? moveState.velY || 0 : 0;
    const airTilt = moveState && !moveState.grounded ? clamp(-velY * 0.004, -0.022, 0.022) : 0;

    const bobScale = THREE.MathUtils.lerp(1.0, 0.18, this.adsBlend);
    const walkX = Math.cos(walkTime) * 0.011 * moveRatio * bobScale;
    const walkY = Math.abs(Math.sin(walkTime)) * -0.013 * moveRatio * bobScale - this.landDip;
    const walkRoll = Math.cos(walkTime) * 0.013 * moveRatio * bobScale;

    const breathX = Math.sin(this.idleTime * 1.1) * 0.0036 * idleScale + walkX;
    const breathY =
      (Math.sin(this.idleTime * 2.2) * 0.0026 + Math.cos(this.idleTime * 0.85) * 0.0015) * idleScale + walkY;
    const breathRotZ = Math.sin(this.idleTime * 1.0) * 0.0042 * idleScale + walkRoll;

    // Compose base weapon rig transform
    const pos = new THREE.Vector3().lerpVectors(this.hipPos, this.adsPos, this.adsBlend);
    const rot = new THREE.Euler(
      THREE.MathUtils.lerp(this.hipRot.x, this.adsRot.x, this.adsBlend) + airTilt,
      THREE.MathUtils.lerp(this.hipRot.y, this.adsRot.y, this.adsBlend),
      THREE.MathUtils.lerp(this.hipRot.z, this.adsRot.z, this.adsBlend),
      'YXZ'
    );

    const magDefault = this.rifle.metrics.defaultMagPos;
    const leftDefaultPos = this.hands.defaults.leftPos;
    const rightDefaultPos = this.hands.defaults.rightPos;
    const poses = this.hands.poses;

    const magPosOffset = new THREE.Vector3();
    const magRotOffset = new THREE.Vector3();
    let magVisible = true;
    let reloadHandleAdd = 0;

    const targetLeftPos = leftDefaultPos.clone();
    const targetLeftQuat = this._qLeftSupport.clone();
    const targetRightPos = rightDefaultPos.clone();
    const rightExtraRot = new THREE.Euler(0, 0, 0, 'YXZ');

    // Subtle coordinated hand response to idle breathing & shot recoil
    const breathGrip = Math.sin(this.idleTime * 2.2) * 0.014 * idleScale;
    targetLeftPos.y += this.handRecoilLag * 0.0028;
    targetRightPos.z += this.handRecoilLag * 0.0045;
    rightExtraRot.x += this.handRecoilLag * 0.018;

    if (this.isReloading) {
      this.reloadTime += step;
      const p = clamp(this.reloadTime / this.reloadDuration, 0, 1);

      // Smooth fluid weapon tilt keeping entire mag swap clearly visible above HUD
      const raise = smoothstep(0.0, 0.16, p) * (1 - smoothstep(0.86, 1.0, p));
      const magSeatBounce = Math.sin(smoothstep(0.68, 0.78, p) * Math.PI);
      const rackTilt = smoothstep(0.71, 0.80, p) * (1 - smoothstep(0.90, 1.0, p));

      pos.x -= 0.072 * raise;
      pos.y += 0.104 * raise + this.bumpImpulse * 0.020 + 0.007 * magSeatBounce;
      pos.z -= 0.036 * raise;

      rot.x += 0.15 * raise - 0.075 * rackTilt;
      rot.y += 0.36 * raise - 0.22 * rackTilt;
      rot.z += 0.44 * raise - 0.14 * rackTilt;

      rightExtraRot.x += this.bumpImpulse * 0.045;
      rightExtraRot.z -= rackTilt * 0.042;

      const reachMag = smoothstep(0.04, 0.20, p);
      const pullOut = smoothstep(0.23, 0.44, p);
      const insertIn = smoothstep(0.54, 0.71, p);
      const goRack = smoothstep(0.72, 0.80, p);
      const rackPull = smoothstep(0.79, 0.85, p) * (1 - smoothstep(0.86, 0.90, p));
      const returnGrip = smoothstep(0.89, 1.0, p);

      // Tightly synchronized mechanical audio cues
      if (p >= 0.19 && !this.reloadCues.release) {
        this.reloadCues.release = true;
        this.sound.playMagRelease();
      }
      if (p >= 0.24 && !this.reloadCues.magOut) {
        this.reloadCues.magOut = true;
        this.sound.playMagOut();
      }
      if (p >= 0.49 && !this.reloadCues.swap) {
        this.reloadCues.swap = true;
        this.sound.playInspectRustle();
      }
      if (p >= 0.69 && !this.reloadCues.magIn) {
        this.reloadCues.magIn = true;
        this.bumpImpulse = 1.0;
        this.sound.playMagIn();
      }
      if (p >= 0.79 && !this.reloadCues.rack) {
        this.reloadCues.rack = true;
        this.sound.playHandleRack();
      }

      if (p < 0.48) {
        magRotOffset.x = 0.40 * pullOut;
        magPosOffset.set(-0.020 * pullOut, -0.142 * pullOut, -0.044 * pullOut);
        magVisible = p < 0.45;
      } else {
        const rem = 1 - insertIn;
        magRotOffset.x = 0.34 * rem;
        magPosOffset.set(-0.015 * rem, -0.142 * rem, -0.038 * rem);
        magVisible = p > 0.50;
      }

      if (p < 0.72) {
        this._vTempA.copy(this._leftMagAnchor).add(magPosOffset);
        targetLeftPos.lerpVectors(leftDefaultPos, this._vTempA, reachMag);
        targetLeftQuat.slerpQuaternions(this._qLeftSupport, this._qLeftMag, reachMag);

        if (p < 0.14) {
          blendHandPoses(this.hands.leftFingers, poses.leftSupport, poses.leftOpen, smoothstep(0.03, 0.13, p));
        } else {
          blendHandPoses(this.hands.leftFingers, poses.leftOpen, poses.leftMagGrip, smoothstep(0.14, 0.22, p));
        }
      } else {
        reloadHandleAdd = 0.068 * rackPull;
        this._vTempA.copy(this._leftRackAnchor);
        this._vTempA.z += reloadHandleAdd;

        if (p < 0.89) {
          targetLeftPos.lerpVectors(this._leftMagAnchor, this._vTempA, goRack);
          targetLeftQuat.slerpQuaternions(this._qLeftMag, this._qLeftRack, goRack);
          if (p < 0.78) {
            blendHandPoses(this.hands.leftFingers, poses.leftMagGrip, poses.leftOpen, smoothstep(0.71, 0.76, p));
          } else {
            blendHandPoses(this.hands.leftFingers, poses.leftOpen, poses.leftRack, smoothstep(0.76, 0.81, p));
          }
        } else {
          this._vTempB.copy(this._leftRackAnchor);
          targetLeftPos.lerpVectors(this._vTempB, leftDefaultPos, returnGrip);
          targetLeftQuat.slerpQuaternions(this._qLeftRack, this._qLeftSupport, returnGrip);
          if (p < 0.95) {
            blendHandPoses(this.hands.leftFingers, poses.leftRack, poses.leftOpen, smoothstep(0.89, 0.94, p));
          } else {
            blendHandPoses(this.hands.leftFingers, poses.leftOpen, poses.leftSupport, smoothstep(0.94, 1.0, p));
          }
        }
      }

      const relaxIndex = raise * 0.16;
      applyHandPose(this.hands.rightFingers, {
        thumb: poses.rightGrip.thumb,
        index: [
          poses.rightGrip.index[0] - relaxIndex * 0.6,
          poses.rightGrip.index[1] - relaxIndex,
          poses.rightGrip.index[2] - relaxIndex * 0.5
        ],
        middle: poses.rightGrip.middle,
        ring: poses.rightGrip.ring,
        pinky: poses.rightGrip.pinky
      });

      if (p >= 1.0) {
        this._finishReload();
      }
    } else if (this.isInspecting) {
      this.inspectTime += step;
      const p = clamp(this.inspectTime / this.inspectDuration, 0, 1);

      if (p >= 0.44 && !this.inspectCue) {
        this.inspectCue = true;
        this.sound.playInspectRustle();
      }

      // Showcase sequence: left profile -> elevated top rail -> right controls -> smooth settle
      const enter = smoothstep(0.0, 0.18, p);
      const mid = smoothstep(0.24, 0.46, p);
      const flip = smoothstep(0.46, 0.68, p);
      const exit = 1 - smoothstep(0.78, 1.0, p);

      const leftAmt = enter * (1 - mid);
      const topAmt = mid * (1 - flip);
      const rightAmt = flip * exit;
      const envelope = enter * exit;

      pos.x -= 0.084 * envelope;
      pos.y += 0.042 * envelope + 0.028 * topAmt;
      pos.z -= 0.028 * leftAmt + 0.018 * rightAmt;

      rot.x += 0.13 * leftAmt - 0.18 * topAmt + 0.12 * rightAmt;
      rot.y += 0.90 * leftAmt + 0.16 * topAmt - 0.86 * rightAmt;
      rot.z += -0.32 * leftAmt + 0.44 * topAmt + 0.54 * rightAmt;

      targetLeftPos.y -= 0.006 * envelope;
      blendHandPoses(this.hands.leftFingers, poses.leftSupport, poses.leftOpen, envelope * 0.24);
      applyHandPose(this.hands.rightFingers, poses.rightGrip);

      if (p >= 1.0) {
        this.isInspecting = false;
        this.inspectTime = 0;
        this._emitState();
      }
    } else {
      // Live idle + firing finger squeeze
      const squeeze = this.triggerPull;
      applyHandPose(this.hands.rightFingers, {
        thumb: poses.rightGrip.thumb,
        index: [
          poses.rightGrip.index[0] + squeeze * 0.42 + breathGrip * 0.35,
          poses.rightGrip.index[1] + squeeze * 0.52,
          poses.rightGrip.index[2] + squeeze * 0.32
        ],
        middle: [
          poses.rightGrip.middle[0] + squeeze * 0.06 + breathGrip,
          poses.rightGrip.middle[1] + squeeze * 0.06,
          poses.rightGrip.middle[2]
        ],
        ring: [
          poses.rightGrip.ring[0] + squeeze * 0.05 + breathGrip,
          poses.rightGrip.ring[1] + squeeze * 0.05,
          poses.rightGrip.ring[2]
        ],
        pinky: [
          poses.rightGrip.pinky[0] + squeeze * 0.04 + breathGrip,
          poses.rightGrip.pinky[1] + squeeze * 0.04,
          poses.rightGrip.pinky[2]
        ]
      });

      applyHandPose(this.hands.leftFingers, {
        thumb: poses.leftSupport.thumb,
        index: [poses.leftSupport.index[0] + breathGrip + this.handRecoilLag * 0.04, poses.leftSupport.index[1], poses.leftSupport.index[2]],
        middle: [poses.leftSupport.middle[0] + breathGrip + this.handRecoilLag * 0.04, poses.leftSupport.middle[1], poses.leftSupport.middle[2]],
        ring: [poses.leftSupport.ring[0] + breathGrip + this.handRecoilLag * 0.04, poses.leftSupport.ring[1], poses.leftSupport.ring[2]],
        pinky: [poses.leftSupport.pinky[0] + breathGrip + this.handRecoilLag * 0.04, poses.leftSupport.pinky[1], poses.leftSupport.pinky[2]]
      });
    }

    this.rig.position.set(
      pos.x + breathX + this.swayX + this.recoilPos.x,
      pos.y + breathY + this.swayY + this.recoilPos.y,
      pos.z + this.recoilPos.z
    );

    this.rig.rotation.set(
      rot.x + this.recoilRot.x,
      rot.y + this.recoilRot.y,
      rot.z + breathRotZ + this.swayRoll + this.recoilRot.z,
      'YXZ'
    );

    this.rifle.parts.magPivot.visible = magVisible;
    this.rifle.parts.magPivot.position.set(
      magDefault.x + magPosOffset.x,
      magDefault.y + magPosOffset.y,
      magDefault.z + magPosOffset.z
    );
    this.rifle.parts.magPivot.rotation.set(magRotOffset.x, magRotOffset.y, magRotOffset.z);

    this.rifle.parts.chargingHandle.position.z =
      this.rifle.metrics.defaultHandleZ + Math.max(this.handleOffset, reloadHandleAdd);

    this.rifle.parts.triggerPivot.rotation.x = this.triggerPull * 0.42;

    this.hands.leftHandPivot.position.copy(targetLeftPos);
    this.hands.leftHandPivot.quaternion.copy(targetLeftQuat);

    this.hands.rightHandPivot.position.copy(targetRightPos);
    this._qRightTemp.setFromEuler(rightExtraRot);
    this.hands.rightHandPivot.quaternion.copy(this.hands.defaults.rightQuat).multiply(this._qRightTemp);

    this.vfx.update(step);
  }
}
