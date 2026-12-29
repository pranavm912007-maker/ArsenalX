import * as THREE from 'three';

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

/**
 * First-person player navigation controller for the ArsenalX training range.
 * Supports smooth WASD movement, mouse look, jumping with gravity,
 * circle-vs-AABB wall/object collision, and movement bob output for weapon sway.
 */
export class PlayerController {
  constructor({ camera, colliders, bounds, sound }) {
    this.camera = camera;
    this.colliders = colliders || [];
    this.bounds = bounds || { minX: -9.4, maxX: 9.4, minZ: -25, maxZ: 7.4 };
    this.sound = sound;

    this.spawnPos = new THREE.Vector3(0, 0, 5.2);
    this.eyeHeight = 1.62;
    this.playerRadius = 0.42;

    this.pos = this.spawnPos.clone();
    this.vel = new THREE.Vector3();
    this.yaw = 0; // facing -Z downrange
    this.pitch = 0;

    this.moveSpeed = 5.4;
    this.jumpSpeed = 6.0;
    this.gravity = 16.5;
    this.grounded = true;
    this.isActive = false;

    this.keys = new Set();
    this.walkTime = 0;
    this.moveRatio = 0;
    this.landingDip = 0;
    this.landingVel = 0;

    this._forward = new THREE.Vector3();
    this._right = new THREE.Vector3();
    this._wishDir = new THREE.Vector3();

    this._applyCamera(0);
  }

  setActive(active) {
    this.isActive = Boolean(active);
    if (!this.isActive) {
      this.keys.clear();
    }
  }

  setKey(code, pressed) {
    if (pressed) {
      this.keys.add(code);
      if (code === 'Space' && this.isActive && this.grounded) {
        this.vel.y = this.jumpSpeed;
        this.grounded = false;
        this.sound.playJump();
      }
    } else {
      this.keys.delete(code);
    }
  }

  clearKeys() {
    this.keys.clear();
  }

  handleMouseMove(dx, dy, pointerLocked) {
    if (!this.isActive) return;
    const sens = pointerLocked ? 0.0021 : 0.0016;
    this.yaw -= dx * sens;
    this.pitch = clamp(this.pitch - dy * sens, -1.32, 1.32);
  }

  reset() {
    this.pos.copy(this.spawnPos);
    this.vel.set(0, 0, 0);
    this.yaw = 0;
    this.pitch = 0;
    this.grounded = true;
    this.walkTime = 0;
    this.moveRatio = 0;
    this.landingDip = 0;
    this.landingVel = 0;
    this.keys.clear();
    this._applyCamera(0);
  }

  _resolveCollisions() {
    // Hard playable perimeter bounds clamp
    this.pos.x = clamp(this.pos.x, this.bounds.minX, this.bounds.maxX);
    this.pos.z = clamp(this.pos.z, this.bounds.minZ, this.bounds.maxZ);

    const r = this.playerRadius;
    for (const c of this.colliders) {
      // Skip if jumping cleanly above low obstacles
      if (this.pos.y >= c.maxY - 0.1) continue;

      const closestX = clamp(this.pos.x, c.minX, c.maxX);
      const closestZ = clamp(this.pos.z, c.minZ, c.maxZ);
      const dx = this.pos.x - closestX;
      const dz = this.pos.z - closestZ;
      const distSq = dx * dx + dz * dz;

      if (distSq < r * r) {
        const dist = Math.sqrt(distSq);
        if (dist > 0.0001) {
          const push = r - dist;
          this.pos.x += (dx / dist) * push;
          this.pos.z += (dz / dist) * push;
        } else {
          // Inside AABB fallback: push out along nearest edge
          const penLeft = Math.abs(this.pos.x - c.minX);
          const penRight = Math.abs(c.maxX - this.pos.x);
          const penFront = Math.abs(this.pos.z - c.minZ);
          const penBack = Math.abs(c.maxZ - this.pos.z);
          const minPen = Math.min(penLeft, penRight, penFront, penBack);
          if (minPen === penLeft) this.pos.x = c.minX - r;
          else if (minPen === penRight) this.pos.x = c.maxX + r;
          else if (minPen === penFront) this.pos.z = c.minZ - r;
          else this.pos.z = c.maxZ + r;
        }
      }
    }

    // Re-clamp outer bounds after pushback
    this.pos.x = clamp(this.pos.x, this.bounds.minX, this.bounds.maxX);
    this.pos.z = clamp(this.pos.z, this.bounds.minZ, this.bounds.maxZ);
  }

  _applyCamera(camKickPitch, camKickYaw = 0) {
    // Subtle walking eye bob + damped landing dip
    const eyeBobY = this.grounded ? Math.sin(this.walkTime * 2) * 0.024 * this.moveRatio : 0;

    this.camera.position.set(
      this.pos.x,
      this.pos.y + this.eyeHeight + eyeBobY - this.landingDip,
      this.pos.z
    );
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.y = this.yaw + camKickYaw;
    this.camera.rotation.x = clamp(this.pitch + camKickPitch, -1.42, 1.42);
    this.camera.rotation.z = 0;
  }

  /**
   * Advances player physics & returns movement/jump/landing info for weapon sway.
   */
  update(dt, camKickPitch = 0, camKickYaw = 0) {
    const step = Math.min(dt, 0.05);

    this._forward.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    this._right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    this._wishDir.set(0, 0, 0);

    if (this.isActive) {
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) this._wishDir.add(this._forward);
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) this._wishDir.sub(this._forward);
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) this._wishDir.add(this._right);
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) this._wishDir.sub(this._right);
    }

    if (this._wishDir.lengthSq() > 0) {
      this._wishDir.normalize();
    }

    const accel = this.grounded ? 14 : 6;
    const targetVX = this._wishDir.x * this.moveSpeed;
    const targetVZ = this._wishDir.z * this.moveSpeed;

    this.vel.x = THREE.MathUtils.lerp(this.vel.x, targetVX, 1 - Math.exp(-accel * step));
    this.vel.z = THREE.MathUtils.lerp(this.vel.z, targetVZ, 1 - Math.exp(-accel * step));

    // Gravity & floor landing
    if (!this.grounded) {
      this.vel.y -= this.gravity * step;
    }

    this.pos.x += this.vel.x * step;
    this.pos.z += this.vel.z * step;
    this.pos.y += this.vel.y * step;

    let landEvent = 0;
    if (this.pos.y <= 0) {
      if (!this.grounded && this.vel.y < -1.8) {
        const strength = clamp(Math.abs(this.vel.y) / 7.5, 0.25, 1.0);
        this.landingVel += 1.4 * strength;
        landEvent = strength;
        this.sound.playLand();
      }
      this.pos.y = 0;
      this.vel.y = 0;
      this.grounded = true;
    }

    // Damped spring landing compression on camera
    this.landingVel += (-110 * this.landingDip - 16 * this.landingVel) * step;
    this.landingDip = clamp(this.landingDip + this.landingVel * step, -0.04, 0.14);

    this._resolveCollisions();

    const horizSpeed = Math.hypot(this.vel.x, this.vel.z);
    this.moveRatio = this.grounded ? clamp(horizSpeed / this.moveSpeed, 0, 1) : 0;
    if (this.moveRatio > 0.05) {
      this.walkTime += step * (5.2 + this.moveRatio * 3.8);
    }

    this._applyCamera(camKickPitch, camKickYaw);

    return {
      moveRatio: this.moveRatio,
      walkTime: this.walkTime,
      grounded: this.grounded,
      velY: this.vel.y,
      landEvent
    };
  }
}
