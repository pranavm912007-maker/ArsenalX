import * as THREE from 'three';

/**
 * Lightweight muzzle flash and smoke particle effect system.
 * Uses additive sprites and pooled fading smoke puffs with zero shadows.
 */
export class MuzzleVFX {
  constructor(muzzleAnchor, muzzleFlashTex, smokeTex) {
    this.muzzleAnchor = muzzleAnchor;
    this.flashTimer = 0;

    // Crossed billboard flash sprites for crisp multi-angle presence
    this.flashMat = new THREE.SpriteMaterial({
      map: muzzleFlashTex,
      color: 0xffe4aa,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });

    this.flashSprite = new THREE.Sprite(this.flashMat);
    this.flashSprite.scale.set(0.18, 0.18, 1);
    this.flashSprite.visible = false;
    muzzleAnchor.add(this.flashSprite);

    // Subtle secondary forward flash cone (cheap crossed planes)
    this.coneMat = new THREE.MeshBasicMaterial({
      map: muzzleFlashTex,
      color: 0xffd088,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    const coneGeo = new THREE.PlaneGeometry(0.14, 0.18);
    coneGeo.rotateX(Math.PI / 2);
    this.coneGroup = new THREE.Group();
    const planeA = new THREE.Mesh(coneGeo, this.coneMat);
    planeA.position.z = -0.075;
    const planeB = planeA.clone();
    planeB.rotation.z = Math.PI / 2;
    this.coneGroup.add(planeA, planeB);
    this.coneGroup.visible = false;
    muzzleAnchor.add(this.coneGroup);

    // Soft smoke puff pool (attached in world/scene root so puffs linger as gun recoils)
    this.smokePool = [];
    this.smokeTex = smokeTex;
    this.smokeHost = new THREE.Group();
    this.smokeHost.name = 'MuzzleSmokePool';

    const poolSize = 18;
    for (let i = 0; i < poolSize; i++) {
      const mat = new THREE.SpriteMaterial({
        map: smokeTex,
        color: 0xd8dde4,
        transparent: true,
        opacity: 0,
        depthWrite: false
      });
      const sprite = new THREE.Sprite(mat);
      sprite.visible = false;
      this.smokeHost.add(sprite);
      this.smokePool.push({
        sprite,
        mat,
        life: 0,
        maxLife: 1,
        vel: new THREE.Vector3(),
        startScale: 0.04,
        endScale: 0.22,
        rotSpeed: 0
      });
    }

    this._tmpWorldPos = new THREE.Vector3();
    this._tmpForward = new THREE.Vector3();
    this._tmpQuat = new THREE.Quaternion();
  }

  attachSmokeHost(parent) {
    parent.add(this.smokeHost);
  }

  trigger() {
    this.flashTimer = 0.052;
    const scale = 0.16 + Math.random() * 0.09;
    this.flashSprite.scale.set(scale, scale, 1);
    this.flashMat.rotation = Math.random() * Math.PI * 2;
    this.flashMat.opacity = 1;
    this.flashSprite.visible = true;

    this.coneGroup.rotation.z = Math.random() * Math.PI;
    this.coneGroup.scale.setScalar(0.85 + Math.random() * 0.35);
    this.coneMat.opacity = 0.85;
    this.coneGroup.visible = true;

    // Emit 2 soft smoke puffs at the muzzle in smokeHost space
    this.muzzleAnchor.getWorldPosition(this._tmpWorldPos);
    this.muzzleAnchor.getWorldQuaternion(this._tmpQuat);
    this._tmpForward.set(0, 0, -1).applyQuaternion(this._tmpQuat);

    for (let i = 0; i < 2; i++) {
      this._spawnSmoke(this._tmpWorldPos, this._tmpForward, i === 0);
    }
  }

  _spawnSmoke(worldPos, forward, primary) {
    const slot = this.smokePool.find((p) => p.life <= 0);
    if (!slot) return;

    slot.life = primary ? 0.55 + Math.random() * 0.28 : 0.72 + Math.random() * 0.35;
    slot.maxLife = slot.life;
    slot.startScale = primary ? 0.055 : 0.04;
    slot.endScale = primary ? 0.24 + Math.random() * 0.1 : 0.32 + Math.random() * 0.12;
    slot.rotSpeed = (Math.random() - 0.5) * 1.4;

    // Convert world position into smokeHost local space
    this.smokeHost.worldToLocal(slot.sprite.position.copy(worldPos));
    slot.sprite.position.addScaledVector(forward, 0.015 + Math.random() * 0.03);

    slot.vel.copy(forward).multiplyScalar(0.28 + Math.random() * 0.28);
    slot.vel.x += (Math.random() - 0.5) * 0.12;
    slot.vel.y += 0.16 + Math.random() * 0.14;

    slot.mat.rotation = Math.random() * Math.PI * 2;
    slot.mat.opacity = primary ? 0.34 : 0.22;
    slot.sprite.scale.setScalar(slot.startScale);
    slot.sprite.visible = true;
  }

  update(dt) {
    if (this.flashTimer > 0) {
      this.flashTimer -= dt;
      const ratio = Math.max(0, this.flashTimer / 0.052);
      this.flashMat.opacity = ratio;
      this.coneMat.opacity = ratio * 0.85;
      if (this.flashTimer <= 0) {
        this.flashSprite.visible = false;
        this.coneGroup.visible = false;
      }
    }

    for (const p of this.smokePool) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.sprite.visible = false;
        p.mat.opacity = 0;
        continue;
      }

      const progress = 1 - p.life / p.maxLife;
      p.sprite.position.addScaledVector(p.vel, dt);
      p.vel.multiplyScalar(Math.max(0, 1 - dt * 2.4));
      p.vel.y += dt * 0.14;

      const scale = p.startScale + (p.endScale - p.startScale) * Math.pow(progress, 0.65);
      p.sprite.scale.setScalar(scale);
      p.mat.rotation += p.rotSpeed * dt;
      p.mat.opacity = (1 - progress) * (1 - progress) * 0.34;
    }
  }

  reset() {
    this.flashTimer = 0;
    this.flashSprite.visible = false;
    this.coneGroup.visible = false;
    for (const p of this.smokePool) {
      p.life = 0;
      p.sprite.visible = false;
      p.mat.opacity = 0;
    }
  }

  dispose() {
    this.flashMat.dispose();
    this.coneMat.dispose();
    this.coneGroup.children.forEach((c) => c.geometry.dispose());
    for (const p of this.smokePool) {
      p.mat.dispose();
    }
  }
}
