import * as THREE from 'three';
import {
  createConcreteMaps,
  createHazardStripeTexture,
  createTargetBoardTexture,
  createFloorLabelTexture,
  createCrateTexture
} from './rangeTextures.js';

/**
 * Compact outdoor training area & shooting range for ArsenalX.
 * Strictly zero dynamic shadows, zero shadow maps, lightweight geometry.
 *
 * Playable bounds: X in [-10, +10], Z in [-26, +8].
 * Player spawns near (0, 1.62, +5.2) facing -Z downrange.
 */
export function buildTrainingRange(scene) {
  const root = new THREE.Group();
  root.name = 'TrainingRange';
  scene.add(root);

  const colliders = [];
  const staticHitMeshes = [];
  const targets = [];

  const disposables = [];
  const track = (item) => {
    disposables.push(item);
    return item;
  };

  const addCollider = (minX, maxX, minZ, maxZ, maxY = 4.0) => {
    colliders.push({ minX, maxX, minZ, maxZ, maxY });
  };

  const disableShadows = (mesh) => {
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    return mesh;
  };

  // Shared environment PBR materials
  const floorMaps = createConcreteMaps({ baseR: 138, baseG: 142, baseB: 146, repeatX: 5, repeatY: 8, withSeams: true, seed: 1 });
  const wallMaps = createConcreteMaps({ baseR: 158, baseG: 162, baseB: 165, repeatX: 6, repeatY: 2, withSeams: true, seed: 3 });
  const barrierMaps = createConcreteMaps({ baseR: 122, baseG: 125, baseB: 128, repeatX: 2, repeatY: 1, withSeams: false, seed: 5 });
  const hazardTex = track(createHazardStripeTexture(10));
  const crateTex = track(createCrateTexture());

  track(floorMaps.map);
  track(floorMaps.normalMap);
  track(wallMaps.map);
  track(wallMaps.normalMap);
  track(barrierMaps.map);
  track(barrierMaps.normalMap);

  const floorMat = track(
    new THREE.MeshStandardMaterial({
      map: floorMaps.map,
      normalMap: floorMaps.normalMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.92,
      metalness: 0.04
    })
  );

  const apronMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xa4aab0,
      normalMap: floorMaps.normalMap,
      normalScale: new THREE.Vector2(0.32, 0.32),
      roughness: 0.88,
      metalness: 0.05
    })
  );

  const wallMat = track(
    new THREE.MeshStandardMaterial({
      map: wallMaps.map,
      normalMap: wallMaps.normalMap,
      normalScale: new THREE.Vector2(0.42, 0.42),
      roughness: 0.90,
      metalness: 0.04
    })
  );

  const darkWallMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x525861,
      roughness: 0.84,
      metalness: 0.12
    })
  );

  const steelMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x3a4048,
      roughness: 0.46,
      metalness: 0.78
    })
  );

  const steelLightMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x626a74,
      roughness: 0.44,
      metalness: 0.72
    })
  );

  const barrierMat = track(
    new THREE.MeshStandardMaterial({
      map: barrierMaps.map,
      normalMap: barrierMaps.normalMap,
      normalScale: new THREE.Vector2(0.5, 0.5),
      roughness: 0.92,
      metalness: 0.04
    })
  );

  const hazardMat = track(
    new THREE.MeshStandardMaterial({
      map: hazardTex,
      roughness: 0.76,
      metalness: 0.06
    })
  );

  const crateMat = track(
    new THREE.MeshStandardMaterial({
      map: crateTex,
      roughness: 0.82,
      metalness: 0.08
    })
  );

  const lineYellowMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xdfa23a
    })
  );

  const lineWhiteMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xdce1e6
    })
  );

  // ------------------------------------------------------------------
  // 1. CONCRETE GROUND, FIRING APRON & LANE MARKINGS
  // ------------------------------------------------------------------
  const groundW = 20;
  const groundL = 34;
  const centerZ = -9; // Z spans -26 .. +8

  const ground = disableShadows(new THREE.Mesh(track(new THREE.PlaneGeometry(groundW, groundL)), floorMat));
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, 0, centerZ);
  root.add(ground);
  staticHitMeshes.push(ground);

  // Distinct paved firing bay pad behind the firing line (z = +1.5 .. +8.0)
  const apron = disableShadows(new THREE.Mesh(track(new THREE.BoxGeometry(19.6, 0.04, 6.4)), apronMat));
  apron.position.set(0, 0.02, 4.7);
  root.add(apron);
  staticHitMeshes.push(apron);

  // Bright yellow firing line strip across range
  const fireLine = disableShadows(new THREE.Mesh(track(new THREE.BoxGeometry(18.0, 0.015, 0.16)), lineYellowMat));
  fireLine.position.set(0, 0.042, 1.5);
  root.add(fireLine);

  // Painted shooting lane dividers downrange
  for (const lx of [-6.4, -3.2, 0, 3.2, 6.4]) {
    const stripe = disableShadows(new THREE.Mesh(track(new THREE.PlaneGeometry(0.08, 25.0)), lineWhiteMat));
    stripe.rotation.x = -Math.PI / 2;
    stripe.position.set(lx, 0.012, -11.4);
    root.add(stripe);
  }

  // Painted concrete distance marker lines & labels (10M / 15M / 20M / 25M)
  const markers = [
    { label: '10M', z: -8.5 },
    { label: '15M', z: -13.5 },
    { label: '20M', z: -18.5 },
    { label: '25M', z: -23.0 }
  ];
  for (const m of markers) {
    const line = disableShadows(new THREE.Mesh(track(new THREE.PlaneGeometry(16.0, 0.07)), lineWhiteMat));
    line.rotation.x = -Math.PI / 2;
    line.position.set(0, 0.011, m.z + 1.2);
    root.add(line);

    const lblTex = track(createFloorLabelTexture(m.label));
    const lblMat = track(new THREE.MeshBasicMaterial({ map: lblTex, transparent: true, depthWrite: false }));
    const lblMesh = disableShadows(new THREE.Mesh(track(new THREE.PlaneGeometry(2.2, 0.8)), lblMat));
    lblMesh.rotation.x = -Math.PI / 2;
    lblMesh.position.set(-7.6, 0.015, m.z + 1.2);
    root.add(lblMesh);
  }

  // ------------------------------------------------------------------
  // 2. PERIMETER WALLS, COPING CAPS, PILASTERS & BACKSTOP
  // ------------------------------------------------------------------
  const wallH = 3.8;
  const wallT = 0.6;

  const makeWallSegment = (w, h, d, x, y, z, mat = wallMat) => {
    const mesh = disableShadows(new THREE.Mesh(track(new THREE.BoxGeometry(w, h, d)), mat));
    mesh.position.set(x, y, z);
    root.add(mesh);
    staticHitMeshes.push(mesh);
    return mesh;
  };

  // Back wall (behind spawn at z = +8)
  makeWallSegment(groundW + wallT * 2, wallH, wallT, 0, wallH / 2, 8 + wallT / 2);
  makeWallSegment(groundW + wallT * 2 + 0.1, 0.18, wallT + 0.16, 0, wallH + 0.09, 8 + wallT / 2, darkWallMat);
  addCollider(-10.6, 10.6, 7.9, 8.8);

  // Far downrange backstop wall (z = -26, taller for visual closure)
  const backH = 4.8;
  makeWallSegment(groundW + wallT * 2, backH, wallT, 0, backH / 2, -26 - wallT / 2);
  makeWallSegment(groundW + wallT * 2 + 0.1, 0.22, wallT + 0.18, 0, backH + 0.11, -26 - wallT / 2, darkWallMat);
  // Lower hazard caution band along backstop wall
  const hazBand = disableShadows(new THREE.Mesh(track(new THREE.BoxGeometry(groundW, 0.42, 0.06)), hazardMat));
  hazBand.position.set(0, 0.42, -25.96);
  root.add(hazBand);
  // Angled steel backstop plate behind long targets
  const backPlate = disableShadows(new THREE.Mesh(track(new THREE.BoxGeometry(16.0, 2.2, 0.14)), steelMat));
  backPlate.position.set(0, 1.35, -25.55);
  backPlate.rotation.x = 0.16;
  root.add(backPlate);
  staticHitMeshes.push(backPlate);
  addCollider(-10.6, 10.6, -26.8, -25.5);

  // Left & Right side walls
  for (const side of [-1, 1]) {
    const wx = side * (groundW / 2 + wallT / 2);
    makeWallSegment(wallT, wallH, groundL, wx, wallH / 2, centerZ);
    makeWallSegment(wallT + 0.16, 0.18, groundL + 0.2, wx, wallH + 0.09, centerZ, darkWallMat);
    // Horizontal dark concrete trim band along side walls
    makeWallSegment(0.08, 0.26, groundL - 0.4, side * (groundW / 2 - 0.04), 1.35, centerZ, darkWallMat);
    addCollider(side > 0 ? 9.8 : -10.8, side > 0 ? 10.8 : -9.8, -26.5, 8.5);

    // Repeating architectural pilaster columns along each side wall
    for (let pz = -23; pz <= 5; pz += 5.6) {
      const cx = side * (groundW / 2 - 0.22);
      makeWallSegment(0.46, wallH, 0.56, cx, wallH / 2, pz, darkWallMat);
      addCollider(cx - 0.25, cx + 0.25, pz - 0.30, pz + 0.30, wallH);
    }
  }

  // ------------------------------------------------------------------
  // 3. OPEN-AIR FIRING BAY CANOPY (framing spawn without darkening range)
  // ------------------------------------------------------------------
  const canopyGroup = new THREE.Group();
  const postXs = [-8.4, 8.4];
  const postZs = [1.8, 6.8];
  for (const px of postXs) {
    for (const pz of postZs) {
      const post = disableShadows(new THREE.Mesh(track(new THREE.BoxGeometry(0.18, 3.35, 0.18)), steelMat));
      post.position.set(px, 1.675, pz);
      canopyGroup.add(post);
      staticHitMeshes.push(post);
      addCollider(px - 0.12, px + 0.12, pz - 0.12, pz + 0.12, 3.4);
    }
  }
  // Overhead roof slab & slim beams
  const roof = disableShadows(new THREE.Mesh(track(new THREE.BoxGeometry(17.8, 0.14, 5.8)), darkWallMat));
  roof.position.set(0, 3.42, 4.3);
  canopyGroup.add(roof);
  const frontFascia = disableShadows(new THREE.Mesh(track(new THREE.BoxGeometry(17.9, 0.24, 0.14)), steelMat));
  frontFascia.position.set(0, 3.38, 1.42);
  canopyGroup.add(frontFascia);
  const frontHazard = disableShadows(new THREE.Mesh(track(new THREE.BoxGeometry(17.6, 0.12, 0.04)), hazardMat));
  frontHazard.position.set(0, 3.34, 1.34);
  canopyGroup.add(frontHazard);
  root.add(canopyGroup);

  // ------------------------------------------------------------------
  // 4. SIMPLE ENVIRONMENTAL PROPS (barriers, crates, side range bench)
  // ------------------------------------------------------------------
  const addJerseyBarrier = (x, z, rotY = 0) => {
    const g = new THREE.Group();
    const shape = new THREE.Shape();
    shape.moveTo(-0.34, 0);
    shape.lineTo(0.34, 0);
    shape.lineTo(0.28, 0.26);
    shape.lineTo(0.14, 0.92);
    shape.lineTo(-0.14, 0.92);
    shape.lineTo(-0.28, 0.26);
    shape.closePath();

    const geo = track(new THREE.ExtrudeGeometry(shape, { depth: 2.2, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.03, bevelSegments: 2 }));
    geo.translate(0, 0, -1.1);
    const mesh = disableShadows(new THREE.Mesh(geo, barrierMat));
    g.add(mesh);
    g.position.set(x, 0, z);
    g.rotation.y = rotY;
    root.add(g);
    staticHitMeshes.push(mesh);

    // Axis-aligned collision bounds
    const halfX = Math.abs(Math.cos(rotY)) * 0.36 + Math.abs(Math.sin(rotY)) * 1.12;
    const halfZ = Math.abs(Math.sin(rotY)) * 0.36 + Math.abs(Math.cos(rotY)) * 1.12;
    addCollider(x - halfX, x + halfX, z - halfZ, z + halfZ, 0.96);
  };

  addJerseyBarrier(-6.8, -3.5, Math.PI / 2 - 0.14);
  addJerseyBarrier(6.8, -5.8, Math.PI / 2 + 0.12);

  // Stacked supply crates near right wall
  const addCrate = (x, y, z, s = 0.92, rotY = 0) => {
    const crate = disableShadows(new THREE.Mesh(track(new THREE.BoxGeometry(s, s, s)), crateMat));
    crate.position.set(x, y + s * 0.5, z);
    crate.rotation.y = rotY;
    root.add(crate);
    staticHitMeshes.push(crate);
    addCollider(x - s * 0.52, x + s * 0.52, z - s * 0.52, z + s * 0.52, y + s);
  };
  addCrate(8.3, 0.04, 3.0, 0.95, 0.08);
  addCrate(8.2, 0.99, 2.95, 0.72, -0.22);
  addCrate(-8.4, 0.04, 3.2, 0.88, -0.15);

  // Compact steel firing table off to the right edge (clear center sightline)
  const benchGroup = new THREE.Group();
  const benchTop = disableShadows(new THREE.Mesh(track(new THREE.BoxGeometry(1.75, 0.07, 0.72)), steelLightMat));
  benchTop.position.set(4.1, 0.90, 2.15);
  benchGroup.add(benchTop);
  staticHitMeshes.push(benchTop);
  for (const lx of [3.35, 4.85]) {
    for (const lz of [1.88, 2.42]) {
      const leg = disableShadows(new THREE.Mesh(track(new THREE.BoxGeometry(0.06, 0.86, 0.06)), steelMat));
      leg.position.set(lx, 0.45, lz);
      benchGroup.add(leg);
    }
  }
  root.add(benchGroup);
  addCollider(3.22, 4.98, 1.78, 2.52, 0.94);

  // ------------------------------------------------------------------
  // 5. STATIONARY PRACTICE TARGETS (7 targets across 10M, 15M, 20M, 25M)
  // ------------------------------------------------------------------
  const targetBoardGeo = track(new THREE.BoxGeometry(0.92, 1.15, 0.05));
  const impactDotGeo = track(new THREE.CircleGeometry(0.044, 12));
  const impactDotMat = track(new THREE.MeshBasicMaterial({ color: 0x16181c, polygonOffset: true, polygonOffsetFactor: -1 }));
  const wallHoleGeo = track(new THREE.CircleGeometry(0.036, 10));
  const wallHoleMat = track(new THREE.MeshBasicMaterial({ color: 0x222529, polygonOffset: true, polygonOffsetFactor: -1 }));

  const targetDefs = [
    { id: 'T1', x: -3.2, z: -8.5, label: '10M' },
    { id: 'T2', x: 3.2, z: -8.5, label: '10M' },
    { id: 'T3', x: -1.6, z: -13.5, label: '15M' },
    { id: 'T4', x: 1.6, z: -13.5, label: '15M' },
    { id: 'T5', x: -4.8, z: -18.5, label: '20M' },
    { id: 'T6', x: 4.8, z: -18.5, label: '20M' },
    { id: 'T7', x: 0.0, z: -23.0, label: '25M' }
  ];

  const targetBoardMeshes = [];

  for (const def of targetDefs) {
    const standGroup = new THREE.Group();
    standGroup.position.set(def.x, 0, def.z);
    root.add(standGroup);

    // Weighted steel A-frame stand bolted to concrete
    const baseBar = disableShadows(new THREE.Mesh(track(new THREE.BoxGeometry(1.12, 0.06, 0.42)), steelMat));
    baseBar.position.y = 0.03;
    standGroup.add(baseBar);

    for (const sx of [-0.42, 0.42]) {
      const leg = disableShadows(new THREE.Mesh(track(new THREE.BoxGeometry(0.06, 0.92, 0.06)), steelMat));
      leg.position.set(sx, 0.46, 0);
      standGroup.add(leg);
    }

    // Spring-pivoted board holder (tilts backward on hit and springs upright!)
    const hingePivot = new THREE.Group();
    hingePivot.position.set(0, 0.86, 0);
    standGroup.add(hingePivot);

    const tex = track(createTargetBoardTexture(def.label));
    const frontMat = track(
      new THREE.MeshStandardMaterial({
        map: tex,
        roughness: 0.85,
        metalness: 0.02,
        emissive: new THREE.Color(0x000000),
        emissiveIntensity: 0
      })
    );
    const sideMat = track(new THREE.MeshStandardMaterial({ color: 0x3b4149, roughness: 0.8, metalness: 0.2 }));

    const boardMesh = disableShadows(
      new THREE.Mesh(targetBoardGeo, [sideMat, sideMat, sideMat, sideMat, frontMat, sideMat])
    );
    boardMesh.position.y = 0.58;
    boardMesh.userData.targetId = def.id;
    hingePivot.add(boardMesh);
    targetBoardMeshes.push(boardMesh);

    const decalsGroup = new THREE.Group();
    boardMesh.add(decalsGroup);

    // Subtle steel backing strut
    const strut = disableShadows(new THREE.Mesh(track(new THREE.BoxGeometry(0.08, 0.72, 0.04)), steelLightMat));
    strut.position.set(0, 0.36, -0.04);
    hingePivot.add(strut);

    addCollider(def.x - 0.56, def.x + 0.56, def.z - 0.26, def.z + 0.26, 2.0);

    targets.push({
      id: def.id,
      hingePivot,
      boardMesh,
      frontMat,
      decalsGroup,
      tilt: 0,
      tiltVel: 0,
      flash: 0,
      decals: []
    });
  }

  // Pool of static surface impact puffs & concrete bullet marks
  const puffGeo = track(new THREE.SphereGeometry(0.055, 8, 6));
  const puffMat = track(new THREE.MeshBasicMaterial({ color: 0xd8dce0, transparent: true, opacity: 0.65 }));
  const puffs = [];
  const wallDecals = [];
  const maxWallDecals = 48;

  const spawnImpactPuff = (worldPoint, normal) => {
    const mesh = new THREE.Mesh(puffGeo, puffMat.clone());
    mesh.position.copy(worldPoint).addScaledVector(normal, 0.03);
    root.add(mesh);
    puffs.push({
      mesh,
      vel: normal.clone().multiplyScalar(0.85).add(new THREE.Vector3((Math.random() - 0.5) * 0.4, 0.45, (Math.random() - 0.5) * 0.4)),
      life: 0.28,
      maxLife: 0.28
    });
  };

  const spawnWallDecal = (worldPoint, normal) => {
    const decal = new THREE.Mesh(wallHoleGeo, wallHoleMat);
    decal.position.copy(worldPoint).addScaledVector(normal, 0.008);
    decal.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
    root.add(decal);
    wallDecals.push(decal);
    if (wallDecals.length > maxWallDecals) {
      const old = wallDecals.shift();
      root.remove(old);
    }
  };

  const raycaster = new THREE.Raycaster();
  const centerNDC = new THREE.Vector2(0, 0);

  /**
   * Raycasts a simulated shot from the center of the camera.
   * Returns { hitType: 'target'|'surface'|'none', points, isBullseye }
   */
  const checkShot = (camera) => {
    raycaster.setFromCamera(centerNDC, camera);
    raycaster.near = 0.3;
    raycaster.far = 60;

    const allMeshes = [...targetBoardMeshes, ...staticHitMeshes];
    const hits = raycaster.intersectObjects(allMeshes, false);
    if (hits.length === 0) {
      return { hitType: 'none', points: 0, isBullseye: false };
    }

    const hit = hits[0];
    const normal = hit.face ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld).normalize() : new THREE.Vector3(0, 0, 1);

    // Check if player hit a practice target
    const targetId = hit.object.userData.targetId;
    if (targetId) {
      const target = targets.find((t) => t.id === targetId);
      if (target) {
        // Compute distance from painted bullseye center in target local space
        // Texture bullseye is centered at x = 0.5, y = 0.56 from top -> local y = +0.58 - (0.56 - 0.5) * 1.15
        const localPt = target.boardMesh.worldToLocal(hit.point.clone());
        const bullY = -0.06 * 1.15;
        const dist = Math.hypot(localPt.x, localPt.y - bullY);

        let points = 25;
        let isBullseye = false;
        if (dist <= 0.115) {
          points = 100;
          isBullseye = true;
        } else if (dist <= 0.255) {
          points = 50;
        }

        // Juicy spring-back kick & brief highlight flash
        target.tiltVel -= isBullseye ? 6.2 : 4.4;
        target.flash = 1.0;
        target.frontMat.emissive.setHex(isBullseye ? 0xf2a433 : 0xffffff);

        // Stamp small persistent impact dot on the target face
        const decal = new THREE.Mesh(impactDotGeo, impactDotMat);
        decal.position.set(localPt.x, localPt.y, 0.028);
        target.decalsGroup.add(decal);
        target.decals.push(decal);
        if (target.decals.length > 18) {
          const old = target.decals.shift();
          target.decalsGroup.remove(old);
        }

        spawnImpactPuff(hit.point, normal);
        return { hitType: 'target', points, isBullseye, targetId };
      }
    }

    // Otherwise static concrete/wall/prop impact
    spawnImpactPuff(hit.point, normal);
    spawnWallDecal(hit.point, normal);
    return { hitType: 'surface', points: 0, isBullseye: false };
  };

  const resetTargets = () => {
    for (const t of targets) {
      t.tilt = 0;
      t.tiltVel = 0;
      t.flash = 0;
      t.hingePivot.rotation.x = 0;
      t.frontMat.emissiveIntensity = 0;
      for (const d of t.decals) {
        t.decalsGroup.remove(d);
      }
      t.decals.length = 0;
    }
    while (wallDecals.length > 0) {
      root.remove(wallDecals.pop());
    }
  };

  const update = (dt) => {
    // Spring target recoil recovery & flash fade
    for (const t of targets) {
      if (Math.abs(t.tilt) > 0.0005 || Math.abs(t.tiltVel) > 0.0005) {
        t.tiltVel += (-92 * t.tilt - 10 * t.tiltVel) * dt;
        t.tilt += t.tiltVel * dt;
        t.hingePivot.rotation.x = THREE.MathUtils.clamp(t.tilt, -0.58, 0.25);
      }
      if (t.flash > 0) {
        t.flash = Math.max(0, t.flash - dt * 4.6);
        t.frontMat.emissiveIntensity = t.flash * 0.58;
      }
    }

    // Update impact dust puffs
    for (let i = puffs.length - 1; i >= 0; i--) {
      const p = puffs[i];
      p.life -= dt;
      if (p.life <= 0) {
        root.remove(p.mesh);
        p.mesh.material.dispose();
        puffs.splice(i, 1);
        continue;
      }
      const prog = 1 - p.life / p.maxLife;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.scale.setScalar(0.6 + prog * 1.9);
      p.mesh.material.opacity = (1 - prog) * 0.55;
    }
  };

  const dispose = () => {
    for (const p of puffs) {
      p.mesh.material.dispose();
    }
    for (const d of disposables) {
      if (d && typeof d.dispose === 'function') d.dispose();
    }
    scene.remove(root);
  };

  return {
    root,
    colliders,
    targets,
    bounds: { minX: -9.45, maxX: 9.45, minZ: -25.1, maxZ: 7.45 },
    checkShot,
    resetTargets,
    update,
    dispose
  };
}
