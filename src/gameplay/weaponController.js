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
 * Manages first-person weapon positioning, mouse-look sway, idle breathing,
 * coordinated hand/finger articulation, simulated firing recoil, stylized multi-stage
 * reload animation, inspection showcase, close view, and ammo HUD state.
 */
export class WeaponController {
  constructor({ camera, rifle, hands, vfx, sound, onStateChange }) {
    this.camera = camera;
    this.rifle = rifle;
    this.hands = hands;
    this.vfx = vfx;
    this.sound = sound;
    this.onStateChange = onStateChange || (() => {});

    // Unified camera-mounted rig holding weapon + human hands
    this.rig = new THREE.Group();
    this.rig.name = 'FirstPersonRig';
    this.rig.add(this.rifle.root);
    this.rig.add(this.hands.root);
    this.camera.add(this.rig);

    // Base poses framed cleanly above bottom HUD
    this.hipPos = new THREE.Vector3(0.118, -0.098, -0.375);
    this.hipRot = new THREE.Euler(0.022, 0.085, 0.0, 'YXZ');

    this.closePos = new THREE.Vector3(0.0, -this.rifle.metrics.sightLineY, -0.258);
    this.closeRot = new THREE.Euler(0.0, 0.0, 0.0, 'YXZ');

    this.baseFov = 56;
    this.closeFov = 45;

    // Ammo simulation constants (fictional game values)
    this.magCapacity = 30;
    this.initialReserve = 120;
    this.ammoMag = this.magCapacity;
    this.ammoReserve = this.initialReserve;

    // State flags
    this.isActive = false;
    this.isCloseView = false;
    this.isReloading = false;
    this.isInspecting = false;
    this.isFiringHeld = false;
    this.fireCooldown = 0;
    this.fireRate = 0.105;

    // Animation timers & one-shot audio cues
    this.idleTime = 0;
    this.reloadTime = 0;
    this.reloadDuration = 2.55;
    this.reloadCues = { magOut: false, magIn: false, rack: false };

    this.inspectTime = 0;
    this.inspectDuration = 4.6;
    this.inspectCue = false;

    this.closeBlend = 0;

    // Recoil spring-dampers
    this.recoilPos = new THREE.Vector3();
    this.recoilRot = new THREE.Vector3();
    this.recoilVelPos = new THREE.Vector3();
    this.recoilVelRot = new THREE.Vector3();
    this.camKickPitch = 0;
    this.camKickVel = 0;

    // Coordinated mechanical & hand articulation feedback
    this.handleOffset = 0;
    this.triggerPull = 0;
    this.bumpImpulse = 0;
    this.handRecoilLag = 0;

    // Mouse look & weapon sway
    this.lookYaw = 0;
    this.lookPitch = 0;
    this.swayInputX = 0;
    this.swayInputY = 0;
    this.swayX = 0;
    this.swayY = 0;
    this.swayRoll = 0;

    // Status message override
    this.statusNote = '';
    this.statusNoteTimer = 0;

    // Reusable quaternions for smooth gimbal-free wrist choreography
    this._qLeftSupport = this.hands.defaults.leftQuat.clone();
    this._qLeftMag = new THREE.Quaternion().setFromRotationMatrix(
      new THREE.Matrix4().makeBasis(
        new THREE.Vector3(0.05, 0.28, -0.958).normalize(), // thumb forward-up along magazine front spine
        new THREE.Vector3(-0.96, -0.18, -0.20).normalize(), // dorsal facing left-down
        new THREE.Vector3(-0.26, 0.94, 0.21).normalize() // wrist lower-left? wait: align palm facing +X (magazine side!)
      )
    );
    // Cleanly recompute exact right-handed left-hand mag-grip basis:
    //   palm (-Y) hugs magazine left flank -> dorsal (+Y) faces LEFT (-X)
    //   fingers (-Z) wrap forward/right around magazine front -> wrist (+Z) points back-down-left
    const magX = new THREE.Vector3(0.18, 0.96, -0.21).normalize();   // +X local (thumb points UP along mag)
    const magY = new THREE.Vector3(-0.95, 0.14, -0.28).normalize();  // +Y local (dorsal faces LEFT)
    const magZ = new THREE.Vector3().crossVectors(magX, magY).normalize(); // +Z local (wrist back/right-corrected)
    magY.crossVectors(magZ, magX).normalize();
    this._qLeftMag.setFromRotationMatrix(new THREE.Matrix4().makeBasis(magX, magY, magZ));

    // Left-hand charging-handle gesture basis (reaching over top/side to pull handle cleanly)
    const rackX = new THREE.Vector3(0.0, 0.98, -0.20).normalize();
    const rackY = new THREE.Vector3(-0.55, 0.16, 0.82).normalize();
    const rackZ = new THREE.Vector3().crossVectors(rackX, rackY).normalize();
    rackY.crossVectors(rackZ, rackX).normalize();
    this._qLeftRack = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(rackX, rackY, rackZ));

    this._qTempA = new THREE.Quaternion();
    this._qTempB = new THREE.Quaternion();
    this._qRightTemp = new THREE.Quaternion();
    this._vTempA = new THREE.Vector3();
    this._vTempB = new THREE.Vector3();

    // Key target positions in weapon-rig space
    this._leftMagAnchor = new THREE.Vector3(-0.044, -0.142, -0.068);
    this._leftRackAnchor = new THREE.Vector3(0.072, 0.048, -0.036);

    // Set initial rest transform
    this.rig.position.copy(this.hipPos);
    this.rig.rotation.copy(this.hipRot);

    this._emitState();
  }

  setActive(active) {
    this.isActive = Boolean(active);
    if (!this.isActive) {
      this.isFiringHeld = false;
    }
  }

  handleMouseMove(dx, dy, pointerLocked) {
    if (!this.isActive) return;

    const sens = pointerLocked ? 0.0018 : 0.0011;
    this.lookYaw = clamp(this.lookYaw - dx * sens, -0.45, 0.45);
    this.lookPitch = clamp(this.lookPitch - dy * sens, -0.28, 0.28);

    this.swayInputX = clamp(this.swayInputX - dx * 0.00055, -0.028, 0.028);
    this.swayInputY = clamp(this.swayInputY + dy * 0.00055, -0.024, 0.024);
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

    const closeScale = THREE.MathUtils.lerp(1.0, 0.58, this.closeBlend);
    this.recoilVelPos.z += 0.62 * closeScale;
    this.recoilVelPos.y += 0.14 * closeScale;
    this.recoilVelPos.x += (Math.random() - 0.5) * 0.08 * closeScale;

    this.recoilVelRot.x += (1.16 + Math.random() * 0.22) * closeScale;
    this.recoilVelRot.y += (Math.random() - 0.5) * 0.38 * closeScale;
    this.recoilVelRot.z += (Math.random() - 0.5) * 0.62 * closeScale;

    this.camKickVel += 0.34 * closeScale;
    this.handRecoilLag = 1.0;

    this.handleOffset = 0.064;
    this.triggerPull = 1.0;

    this.vfx.trigger();
    this.sound.playShot();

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
    this.reloadCues = { magOut: false, magIn: false, rack: false };
    this.sound.playInspectRustle();
    this._emitState();
  }

  triggerInspect() {
    if (!this.isActive) return;
    this.sound.unlock();

    if (this.isReloading) return;

    if (this.isInspecting) {
      this.isInspecting = false;
      this.inspectTime = 0;
      this.sound.playInspectRustle();
      this._emitState();
      return;
    }

    if (this.isCloseView) {
      this.isCloseView = false;
    }

    this.isInspecting = true;
    this.inspectTime = 0;
    this.inspectCue = false;
    this.sound.playInspectRustle();
    this._emitState();
  }

  toggleCloseView() {
    if (!this.isActive) return;
    this.sound.unlock();

    if (this.isReloading) {
      this.isCloseView = !this.isCloseView;
      this.sound.playViewToggle(this.isCloseView);
      this._emitState();
      return;
    }

    if (this.isInspecting) {
      this.isInspecting = false;
      this.inspectTime = 0;
    }

    this.isCloseView = !this.isCloseView;
    this.sound.playViewToggle(this.isCloseView);
    this._emitState();
  }

  reset() {
    this.ammoMag = this.magCapacity;
    this.ammoReserve = this.initialReserve;
    this.isCloseView = false;
    this.isReloading = false;
    this.isInspecting = false;
    this.isFiringHeld = false;
    this.fireCooldown = 0;
    this.reloadTime = 0;
    this.inspectTime = 0;
    this.closeBlend = 0;
    this.statusNote = '';
    this.statusNoteTimer = 0;

    this.recoilPos.set(0, 0, 0);
    this.recoilRot.set(0, 0, 0);
    this.recoilVelPos.set(0, 0, 0);
    this.recoilVelRot.set(0, 0, 0);
    this.camKickPitch = 0;
    this.camKickVel = 0;
    this.handleOffset = 0;
    this.triggerPull = 0;
    this.bumpImpulse = 0;
    this.handRecoilLag = 0;

    this.lookYaw = 0;
    this.lookPitch = 0;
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
    } else if (this.isCloseView) {
      interaction = 'CLOSE VIEW';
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
      isCloseView: this.isCloseView,
      isReloading: this.isReloading,
      isInspecting: this.isInspecting
    });
  }

  update(dt) {
    const step = Math.min(dt, 0.05);
    this.idleTime += step;

    if (this.statusNoteTimer > 0) {
      this.statusNoteTimer -= step;
      if (this.statusNoteTimer <= 0) {
        this.statusNote = '';
        this._emitState();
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

    // Spring-damper recoil recovery
    const stiffness = 135;
    const damping = 18;
    this.recoilVelPos.x += (-stiffness * this.recoilPos.x - damping * this.recoilVelPos.x) * step;
    this.recoilVelPos.y += (-stiffness * this.recoilPos.y - damping * this.recoilVelPos.y) * step;
    this.recoilVelPos.z += (-stiffness * this.recoilPos.z - damping * this.recoilVelPos.z) * step;
    this.recoilPos.addScaledVector(this.recoilVelPos, step);

    this.recoilVelRot.x += (-stiffness * this.recoilRot.x - damping * this.recoilVelRot.x) * step;
    this.recoilVelRot.y += (-stiffness * this.recoilRot.y - damping * this.recoilVelRot.y) * step;
    this.recoilVelRot.z += (-stiffness * this.recoilRot.z - damping * this.recoilVelRot.z) * step;
    this.recoilRot.addScaledVector(this.recoilVelRot, step);

    this.camKickVel += (-95 * this.camKickPitch - 15 * this.camKickVel) * step;
    this.camKickPitch += this.camKickVel * step;

    // External handle, trigger, and wrist lag recovery
    this.handleOffset = damp(this.handleOffset, 0, 26, step);
    this.triggerPull = damp(this.triggerPull, 0, 22, step);
    this.bumpImpulse = damp(this.bumpImpulse, 0, 14, step);
    this.handRecoilLag = damp(this.handRecoilLag, 0, 16, step);

    // Smooth mouse sway
    this.swayInputX = damp(this.swayInputX, 0, 10, step);
    this.swayInputY = damp(this.swayInputY, 0, 10, step);
    this.swayX = damp(this.swayX, this.swayInputX, 12, step);
    this.swayY = damp(this.swayY, this.swayInputY, 12, step);
    this.swayRoll = damp(this.swayRoll, this.swayInputX * 2.2, 12, step);

    // Camera look orientation
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.y = this.lookYaw;
    this.camera.rotation.x = this.lookPitch + this.camKickPitch;
    this.camera.rotation.z = 0;

    // Close view transition
    const targetClose = this.isCloseView && !this.isReloading && !this.isInspecting ? 1 : 0;
    this.closeBlend = damp(this.closeBlend, targetClose, 10, step);

    const targetFov = THREE.MathUtils.lerp(this.baseFov, this.closeFov, this.closeBlend);
    if (Math.abs(this.camera.fov - targetFov) > 0.02) {
      this.camera.fov = targetFov;
      this.camera.updateProjectionMatrix();
    }

    // Natural subtle breathing idle motion
    const idleScale = THREE.MathUtils.lerp(1.0, 0.28, this.closeBlend);
    const breathX = Math.sin(this.idleTime * 1.1) * 0.0038 * idleScale;
    const breathY = (Math.sin(this.idleTime * 2.2) * 0.0028 + Math.cos(this.idleTime * 0.85) * 0.0016) * idleScale;
    const breathRotZ = Math.sin(this.idleTime * 1.0) * 0.0046 * idleScale;

    // Compose base weapon rig transform
    const pos = new THREE.Vector3().lerpVectors(this.hipPos, this.closePos, this.closeBlend);
    const rot = new THREE.Euler(
      THREE.MathUtils.lerp(this.hipRot.x, this.closeRot.x, this.closeBlend),
      THREE.MathUtils.lerp(this.hipRot.y, this.closeRot.y, this.closeBlend),
      THREE.MathUtils.lerp(this.hipRot.z, this.closeRot.z, this.closeBlend),
      'YXZ'
    );

    const magDefault = this.rifle.metrics.defaultMagPos;
    const leftDefaultPos = this.hands.defaults.leftPos;
    const rightDefaultPos = this.hands.defaults.rightPos;
    const poses = this.hands.poses;

    let magPosOffset = new THREE.Vector3();
    let magRotOffset = new THREE.Vector3();
    let magVisible = true;
    let reloadHandleAdd = 0;

    // Default rest hand transforms
    const targetLeftPos = leftDefaultPos.clone();
    const targetLeftQuat = this._qLeftSupport.clone();
    const targetRightPos = rightDefaultPos.clone();
    const rightExtraRot = new THREE.Euler(0, 0, 0, 'YXZ');

    // Slight coordinated wrist flex on recoil & idle breathing
    const breathGrip = Math.sin(this.idleTime * 2.2) * 0.015 * idleScale;
    targetLeftPos.y += this.handRecoilLag * 0.0025;
    targetRightPos.z += this.handRecoilLag * 0.004;

    if (this.isReloading) {
      this.reloadTime += step;
      const p = clamp(this.reloadTime / this.reloadDuration, 0, 1);

      // Whole-weapon fluid choreography — tilts clearly above bottom HUD panels
      const raise = smoothstep(0.0, 0.16, p) * (1 - smoothstep(0.86, 1.0, p));
      const magLift = smoothstep(0.56, 0.72, p) * (1 - smoothstep(0.76, 0.88, p));
      const rackTilt = smoothstep(0.71, 0.80, p) * (1 - smoothstep(0.90, 1.0, p));

      pos.x -= 0.072 * raise;
      pos.y += 0.076 * raise + this.bumpImpulse * 0.018 + 0.008 * magLift;
      pos.z -= 0.036 * raise;

      rot.x += 0.15 * raise - 0.07 * rackTilt;
      rot.y += 0.36 * raise - 0.22 * rackTilt;
      rot.z += 0.44 * raise - 0.14 * rackTilt;

      // Coordinated subtle right-wrist counter-flex during mag seat bump
      rightExtraRot.x += this.bumpImpulse * 0.045;
      rightExtraRot.z -= rackTilt * 0.04;

      // Stage timings
      const reachMag = smoothstep(0.04, 0.20, p);
      const pullOut = smoothstep(0.22, 0.44, p);
      const insertIn = smoothstep(0.54, 0.72, p);
      const goRack = smoothstep(0.72, 0.80, p);
      const rackPull = smoothstep(0.79, 0.85, p) * (1 - smoothstep(0.86, 0.90, p));
      const returnGrip = smoothstep(0.89, 1.0, p);

      // One-shot mechanical audio cues
      if (p >= 0.22 && !this.reloadCues.magOut) {
        this.reloadCues.magOut = true;
        this.sound.playMagOut();
      }
      if (p >= 0.70 && !this.reloadCues.magIn) {
        this.reloadCues.magIn = true;
        this.bumpImpulse = 1.0;
        this.sound.playMagIn();
      }
      if (p >= 0.79 && !this.reloadCues.rack) {
        this.reloadCues.rack = true;
        this.sound.playHandleRack();
      }

      // Separate animated magazine trajectory (clearly framed above bottom HUD!)
      if (p < 0.48) {
        magRotOffset.x = 0.40 * pullOut;
        magPosOffset.set(-0.020 * pullOut, -0.175 * pullOut, -0.048 * pullOut);
        magVisible = p < 0.45;
      } else {
        const rem = 1 - insertIn;
        magRotOffset.x = 0.34 * rem;
        magPosOffset.set(-0.015 * rem, -0.175 * rem, -0.040 * rem);
        magVisible = p > 0.50;
      }

      // Left hand smooth quaternion + position + articulated finger transitions
      if (p < 0.72) {
        // Move from handguard to curved magazine, then follow magazine out & back in
        this._vTempA.copy(this._leftMagAnchor).add(magPosOffset);
        targetLeftPos.lerpVectors(leftDefaultPos, this._vTempA, reachMag);
        targetLeftQuat.slerpQuaternions(this._qLeftSupport, this._qLeftMag, reachMag);

        // Articulated finger blending: support -> open mid-reach -> firm mag grip
        if (p < 0.14) {
          blendHandPoses(this.hands.leftFingers, poses.leftSupport, poses.leftOpen, smoothstep(0.03, 0.13, p));
        } else {
          blendHandPoses(this.hands.leftFingers, poses.leftOpen, poses.leftMagGrip, smoothstep(0.14, 0.22, p));
        }
      } else {
        // Stylized gesture sweeping over to right-side charging handle, pulling back, and returning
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

      // Slightly relax right trigger finger during reload (natural FPS detail!)
      const relaxIndex = raise * 0.16;
      const rPose = {
        thumb: poses.rightGrip.thumb,
        index: [
          poses.rightGrip.index[0] - relaxIndex * 0.6,
          poses.rightGrip.index[1] - relaxIndex,
          poses.rightGrip.index[2] - relaxIndex * 0.5
        ],
        middle: poses.rightGrip.middle,
        ring: poses.rightGrip.ring,
        pinky: poses.rightGrip.pinky
      };
      applyHandPose(this.hands.rightFingers, rPose);

      if (p >= 1.0) {
        this._finishReload();
      }
    } else if (this.isInspecting) {
      this.inspectTime += step;
      const p = clamp(this.inspectTime / this.inspectDuration, 0, 1);

      if (p >= 0.45 && !this.inspectCue) {
        this.inspectCue = true;
        this.sound.playInspectRustle();
      }

      const enter = smoothstep(0.0, 0.20, p);
      const mid = smoothstep(0.24, 0.48, p);
      const flip = smoothstep(0.48, 0.70, p);
      const exit = 1 - smoothstep(0.78, 1.0, p);

      const leftAmt = enter * (1 - mid);
      const topAmt = mid * (1 - flip);
      const rightAmt = flip * exit;
      const envelope = enter * exit;

      pos.x -= 0.086 * envelope;
      pos.y += 0.032 * envelope + 0.024 * topAmt;
      pos.z -= 0.034 * leftAmt + 0.020 * rightAmt;

      rot.x += 0.14 * leftAmt - 0.16 * topAmt + 0.12 * rightAmt;
      rot.y += 0.92 * leftAmt + 0.18 * topAmt - 0.88 * rightAmt;
      rot.z += -0.34 * leftAmt + 0.48 * topAmt + 0.58 * rightAmt;

      // Subtle relaxed finger ease during showcase inspection
      targetLeftPos.y -= 0.008 * envelope;
      blendHandPoses(this.hands.leftFingers, poses.leftSupport, poses.leftOpen, envelope * 0.28);
      applyHandPose(this.hands.rightFingers, poses.rightGrip);

      if (p >= 1.0) {
        this.isInspecting = false;
        this.inspectTime = 0;
        this._emitState();
      }
    } else {
      // Idle + Firing live finger articulation
      const squeeze = this.triggerPull;
      const rightFirePose = {
        thumb: poses.rightGrip.thumb,
        index: [
          poses.rightGrip.index[0] + squeeze * 0.42 + breathGrip * 0.4,
          poses.rightGrip.index[1] + squeeze * 0.50,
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
      };
      applyHandPose(this.hands.rightFingers, rightFirePose);

      const leftIdlePose = {
        thumb: poses.leftSupport.thumb,
        index: [poses.leftSupport.index[0] + breathGrip, poses.leftSupport.index[1], poses.leftSupport.index[2]],
        middle: [poses.leftSupport.middle[0] + breathGrip, poses.leftSupport.middle[1], poses.leftSupport.middle[2]],
        ring: [poses.leftSupport.ring[0] + breathGrip, poses.leftSupport.ring[1], poses.leftSupport.ring[2]],
        pinky: [poses.leftSupport.pinky[0] + breathGrip, poses.leftSupport.pinky[1], poses.leftSupport.pinky[2]]
      };
      applyHandPose(this.hands.leftFingers, leftIdlePose);
    }

    // Apply composed transforms to weapon rig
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

    // Apply weapon sub-part animation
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

    // Apply smooth hand transforms
    this.hands.leftHandPivot.position.copy(targetLeftPos);
    this.hands.leftHandPivot.quaternion.copy(targetLeftQuat);

    this.hands.rightHandPivot.position.copy(targetRightPos);
    this._qRightTemp.setFromEuler(rightExtraRot);
    this.hands.rightHandPivot.quaternion.copy(this.hands.defaults.rightQuat).multiply(this._qRightTemp);

    // Update muzzle flash & lingering smoke
    this.vfx.update(step);
  }
}
