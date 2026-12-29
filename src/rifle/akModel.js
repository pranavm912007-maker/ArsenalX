import * as THREE from 'three';

/**
 * Extrudes a 2D side profile centered along X.
 * Shape coordinates map as: shape.x -> +Z (rear), shape.-x -> -Z (muzzle), shape.y -> +Y (up).
 */
function extrudeSideProfile(
  shape,
  width,
  { bevelThickness = 0.0018, bevelSize = 0.0014, bevelSegments = 3, curveSegments = 20 } = {},
  material
) {
  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.0008, width - bevelThickness * 2),
    bevelEnabled: bevelThickness > 0,
    bevelThickness,
    bevelSize,
    bevelSegments,
    curveSegments
  });
  geom.translate(0, 0, -(Math.max(0.0008, width - bevelThickness * 2)) * 0.5);
  geom.rotateY(-Math.PI / 2);
  geom.computeVertexNormals();
  return new THREE.Mesh(geom, material);
}

/**
 * Extrudes a 2D cross-section centered along Z.
 * Shape coordinates map as: shape.x -> +X (right), shape.y -> +Y (up).
 */
function extrudeCrossSection(
  shape,
  length,
  { bevelThickness = 0.0018, bevelSize = 0.0012, bevelSegments = 3, curveSegments = 20 } = {},
  material
) {
  const coreLen = Math.max(0.0008, length - bevelThickness * 2);
  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: coreLen,
    bevelEnabled: bevelThickness > 0,
    bevelThickness,
    bevelSize,
    bevelSegments,
    curveSegments
  });
  geom.translate(0, 0, -coreLen * 0.5);
  geom.computeVertexNormals();
  return new THREE.Mesh(geom, material);
}

/**
 * Builds a chamfered/rounded-edge machined rectangular block (replaces raw BoxGeometry).
 */
function makeBeveledBlock(w, h, d, radius = 0.0016, material, bevelSegments = 2) {
  const r = Math.min(radius, w * 0.35, h * 0.35, d * 0.35);
  const hw = w * 0.5 - r * 0.5;
  const hh = h * 0.5 - r * 0.5;
  const shape = new THREE.Shape();
  shape.moveTo(-hw, -hh);
  shape.lineTo(hw, -hh);
  shape.lineTo(hw, hh);
  shape.lineTo(-hw, hh);
  shape.closePath();

  const coreDepth = Math.max(0.0006, d - r * 2);
  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: coreDepth,
    bevelEnabled: true,
    bevelThickness: r,
    bevelSize: r * 0.5,
    bevelSegments,
    curveSegments: 8
  });
  geom.translate(0, 0, -coreDepth * 0.5);
  geom.computeVertexNormals();
  return new THREE.Mesh(geom, material);
}

/**
 * Creates a LatheGeometry rotated to align along the barrel axis (Z).
 * Points are [radius, zOffset].
 */
function makeLathedZ(points, segments, material) {
  const vec2s = points.map(([r, z]) => new THREE.Vector2(Math.max(0.0002, r), z));
  const geom = new THREE.LatheGeometry(vec2s, segments);
  geom.rotateX(Math.PI / 2);
  geom.computeVertexNormals();
  return new THREE.Mesh(geom, material);
}

/**
 * Creates a domed stamped steel rivet.
 */
function createDomedRivet(radius, height, material) {
  const geo = new THREE.SphereGeometry(radius, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55);
  geo.scale(1, height / radius, 1);
  // Rotate so dome points outward along +X
  geo.rotateZ(-Math.PI / 2);
  return new THREE.Mesh(geo, material);
}

/**
 * Creates a machined countersunk hex/socket fastener head facing +X.
 */
function createHexFastener(radius, depth, outerMat, recessMat) {
  const g = new THREE.Group();
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius * 1.06, depth, 14), outerMat);
  collar.rotation.z = Math.PI / 2;
  const socket = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.48, radius * 0.48, depth + 0.0008, 6), recessMat);
  socket.rotation.z = Math.PI / 2;
  g.add(collar, socket);
  return g;
}

/**
 * Creates a true MIL-STD-1913 beveled dovetail Picatinny rail running along Z.
 * Bottom sits at y = 0, teeth top at y ≈ baseH + toothH.
 */
function buildPicatinnyRail({
  length,
  width = 0.0212,
  neckWidth = 0.0156,
  baseHeight = 0.0046,
  toothHeight = 0.0042,
  toothPitch = 0.0108,
  material,
  recessMaterial
}) {
  const group = new THREE.Group();

  // Undercut dovetail spine
  const dovetail = new THREE.Shape();
  const hbw = width * 0.5;
  const hnw = neckWidth * 0.5;
  dovetail.moveTo(-hnw, 0);
  dovetail.lineTo(hnw, 0);
  dovetail.lineTo(hnw, baseHeight * 0.36);
  dovetail.lineTo(hbw, baseHeight * 0.72);
  dovetail.lineTo(hbw, baseHeight);
  dovetail.lineTo(-hbw, baseHeight);
  dovetail.lineTo(-hbw, baseHeight * 0.72);
  dovetail.lineTo(-hnw, baseHeight * 0.36);
  dovetail.closePath();

  const spine = extrudeCrossSection(
    dovetail,
    length,
    { bevelThickness: 0.0006, bevelSize: 0.0004, bevelSegments: 2 },
    material
  );
  group.add(spine);

  // Dark central longitudinal recoil groove hint
  const groove = new THREE.Mesh(
    new THREE.BoxGeometry(0.0054, 0.0012, length - 0.003),
    recessMaterial
  );
  groove.position.y = baseHeight + 0.0002;
  group.add(groove);

  // Chamfered tooth cross-lugs (split slightly left/right by central channel!)
  const count = Math.floor((length - 0.005) / toothPitch);
  const startZ = -((count - 1) * toothPitch) * 0.5;

  const lugShape = new THREE.Shape();
  const lh = toothHeight;
  const lw = 0.0056 * 0.5;
  lugShape.moveTo(-lw, 0);
  lugShape.lineTo(lw, 0);
  lugShape.lineTo(lw * 0.76, lh);
  lugShape.lineTo(-lw * 0.76, lh);
  lugShape.closePath();

  const sideLugWidth = (width - 0.0062) * 0.5;
  const lugGeo = new THREE.ExtrudeGeometry(lugShape, {
    depth: sideLugWidth - 0.0008,
    bevelEnabled: true,
    bevelThickness: 0.0004,
    bevelSize: 0.0003,
    bevelSegments: 2
  });
  lugGeo.translate(0, 0, -(sideLugWidth - 0.0008) * 0.5);
  lugGeo.rotateY(Math.PI / 2);
  lugGeo.computeVertexNormals();

  const lxOffset = (0.0062 + sideLugWidth) * 0.5;
  for (let i = 0; i < count; i++) {
    const z = startZ + i * toothPitch;
    const lugL = new THREE.Mesh(lugGeo, material);
    lugL.position.set(-lxOffset, baseHeight - 0.0003, z);
    const lugR = new THREE.Mesh(lugGeo, material);
    lugR.position.set(lxOffset, baseHeight - 0.0003, z);
    group.add(lugL, lugR);
  }

  return group;
}

/**
 * Helper to create a curved extruded rounded rectangle panel.
 */
function makeRoundedRectShape(w, h, r) {
  const hw = w * 0.5;
  const hh = h * 0.5;
  const cr = Math.min(r, hw * 0.9, hh * 0.9);
  const s = new THREE.Shape();
  s.moveTo(-hw + cr, -hh);
  s.lineTo(hw - cr, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + cr);
  s.lineTo(hw, hh - cr);
  s.quadraticCurveTo(hw, hh, hw - cr, hh);
  s.lineTo(-hw + cr, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - cr);
  s.lineTo(-hw, -hh + cr);
  s.quadraticCurveTo(-hw, -hh, -hw + cr, -hh);
  return s;
}

/**
 * Builds the upgraded high-detail procedural modern AK-style rifle (AX-103M aesthetic).
 * Coordinate convention:
 *   -Z = forward (muzzle)
 *   +Z = rear (buttstock)
 *   +Y = up
 *   +X = right side
 */
export function buildAKRifle(materials) {
  const root = new THREE.Group();
  root.name = 'AK_Rifle';

  const {
    gunmetal,
    darkSteel,
    parkerized,
    brushedSteel,
    polymer,
    polymerDark,
    rubber,
    recessDark,
    brassAccent,
    sightDot,
    receiverMarking,
    selectorMarking
  } = materials;

  const barrelY = 0.011;
  const sightLineY = 0.0725;

  // ------------------------------------------------------------------
  // 1. STAMPED RECEIVER (beveled walls, oval magwell dimples, domed rivets, axis pins)
  // ------------------------------------------------------------------
  const receiverGroup = new THREE.Group();
  receiverGroup.name = 'Receiver';
  root.add(receiverGroup);

  // Subtle chamfered stamped receiver shell
  const recShape = new THREE.Shape();
  recShape.moveTo(-0.132, -0.0245);
  recShape.lineTo(0.130, -0.0245);
  recShape.lineTo(0.134, -0.020);
  recShape.lineTo(0.134, 0.0255);
  recShape.lineTo(-0.132, 0.0255);
  recShape.closePath();

  const receiverBody = extrudeSideProfile(
    recShape,
    0.0365,
    { bevelThickness: 0.0022, bevelSize: 0.0016, bevelSegments: 3 },
    gunmetal
  );
  receiverGroup.add(receiverBody);

  // Crisp panel seam line separating dust cover edge from stamped receiver wall
  const seamGeo = new THREE.BoxGeometry(0.0012, 0.0014, 0.258);
  const seamL = new THREE.Mesh(seamGeo, recessDark);
  seamL.position.set(-0.0185, 0.0248, 0.002);
  const seamR = seamL.clone();
  seamR.position.x = 0.0185;
  receiverGroup.add(seamL, seamR);

  // Subtle manufacturing edge highlight strips along top chamfer of receiver walls
  const edgeWearGeo = new THREE.BoxGeometry(0.0012, 0.0012, 0.236);
  const edgeL = new THREE.Mesh(edgeWearGeo, brushedSteel);
  edgeL.position.set(-0.0181, 0.0262, 0.001);
  const edgeR = edgeL.clone();
  edgeR.position.x = 0.0181;
  receiverGroup.add(edgeL, edgeR);

  // Subtle lower stiffening rib bead along receiver flanks
  const flankBeadGeo = new THREE.CapsuleGeometry(0.0013, 0.215, 4, 8);
  flankBeadGeo.rotateX(Math.PI / 2);
  const beadL = new THREE.Mesh(flankBeadGeo, darkSteel);
  beadL.position.set(-0.0182, -0.0175, 0.002);
  const beadR = beadL.clone();
  beadR.position.x = 0.0182;
  receiverGroup.add(beadL, beadR);

  // Oval stamped AK magwell dimple recesses (signature AK silhouette detail!)
  const dimpleShape = makeRoundedRectShape(0.032, 0.0105, 0.0046);
  const dimpleOuterL = extrudeSideProfile(
    dimpleShape,
    0.0032,
    { bevelThickness: 0.0008, bevelSize: 0.0006, bevelSegments: 2 },
    darkSteel
  );
  dimpleOuterL.position.set(-0.0176, -0.004, -0.048);
  const dimpleInnerL = extrudeSideProfile(
    makeRoundedRectShape(0.026, 0.0068, 0.0032),
    0.002,
    { bevelThickness: 0.0002, bevelSize: 0.0002, bevelSegments: 1 },
    recessDark
  );
  dimpleInnerL.position.set(-0.0184, -0.004, -0.048);

  const dimpleOuterR = dimpleOuterL.clone();
  dimpleOuterR.position.x = 0.0176;
  const dimpleInnerR = dimpleInnerL.clone();
  dimpleInnerR.position.x = 0.0184;
  receiverGroup.add(dimpleOuterL, dimpleInnerL, dimpleOuterR, dimpleInnerR);

  // Machined flared magwell collar underneath receiver
  const magWellCollar = makeBeveledBlock(0.039, 0.011, 0.098, 0.0022, darkSteel, 3);
  magWellCollar.position.set(0, -0.024, -0.052);
  receiverGroup.add(magWellCollar);

  // Domed stamped AK rivets along both walls
  const rivetPositions = [
    [-0.120, 0.0155], [-0.120, -0.006], [-0.104, 0.0155],
    [-0.096, -0.008], [-0.082, 0.0155],
    [0.106, 0.0135], [0.106, -0.010], [0.122, 0.0135]
  ];
  for (const [rz, ry] of rivetPositions) {
    const rR = createDomedRivet(0.0024, 0.0018, brushedSteel);
    rR.position.set(0.0182, ry, rz);
    const rL = createDomedRivet(0.0024, 0.0018, brushedSteel);
    rL.rotation.y = Math.PI;
    rL.position.set(-0.0182, ry, rz);
    receiverGroup.add(rL, rR);
  }

  // Cross-pins with retaining circlip sheen (authentic receiver fasteners)
  const pinPositions = [
    [0.018, -0.010],
    [0.048, -0.011],
    [0.072, 0.003]
  ];
  for (const [pz, py] of pinPositions) {
    const pL = createHexFastener(0.0029, 0.0022, brushedSteel, recessDark);
    pL.position.set(-0.0184, py, pz);
    receiverGroup.add(pL);
  }

  // Left-side machined AK dovetail optic bracket with lightening pockets
  const sideRail = new THREE.Group();
  const srPlate = extrudeSideProfile(
    makeRoundedRectShape(0.102, 0.023, 0.003),
    0.0052,
    { bevelThickness: 0.001, bevelSize: 0.0008, bevelSegments: 2 },
    darkSteel
  );
  srPlate.position.set(-0.0204, 0.0025, 0.032);
  sideRail.add(srPlate);

  // Stepped upper dovetail ridge
  const srRidge = makeBeveledBlock(0.0046, 0.0082, 0.094, 0.001, brushedSteel, 2);
  srRidge.position.set(-0.0226, 0.008, 0.032);
  sideRail.add(srRidge);

  // Two milled lightening slots on the side plate
  for (const sz of [0.010, 0.054]) {
    const pocket = makeBeveledBlock(0.0026, 0.0068, 0.022, 0.001, recessDark, 1);
    pocket.position.set(-0.0224, -0.0025, sz);
    sideRail.add(pocket);
  }
  // Bracket mounting rivets
  for (const sz of [-0.010, 0.032, 0.074]) {
    const bolt = createDomedRivet(0.0026, 0.002, brushedSteel);
    bolt.rotation.y = Math.PI;
    bolt.position.set(-0.0228, -0.002, sz);
    sideRail.add(bolt);
  }
  receiverGroup.add(sideRail);

  // Crisp laser-etched fictional markings on left & right receiver faces
  const markingPlaneL = new THREE.Mesh(
    new THREE.PlaneGeometry(0.122, 0.038),
    receiverMarking
  );
  markingPlaneL.position.set(-0.0189, 0.005, -0.046);
  markingPlaneL.rotation.y = -Math.PI / 2;
  receiverGroup.add(markingPlaneL);

  const markingPlaneR = new THREE.Mesh(
    new THREE.PlaneGeometry(0.054, 0.032),
    selectorMarking
  );
  markingPlaneR.position.set(0.0189, 0.003, 0.018);
  markingPlaneR.rotation.y = Math.PI / 2;
  receiverGroup.add(markingPlaneR);

  // Sculpted front trunnion collar bridging receiver to handguard
  const trunnionShape = makeRoundedRectShape(0.0415, 0.057, 0.0055);
  const frontCollar = extrudeCrossSection(
    trunnionShape,
    0.028,
    { bevelThickness: 0.0025, bevelSize: 0.0015, bevelSegments: 3 },
    darkSteel
  );
  frontCollar.position.set(0, 0.008, -0.132);
  receiverGroup.add(frontCollar);

  // Rear trunnion machined block
  const rearBlock = extrudeCrossSection(
    makeRoundedRectShape(0.039, 0.053, 0.0045),
    0.024,
    { bevelThickness: 0.0022, bevelSize: 0.0014, bevelSegments: 3 },
    darkSteel
  );
  rearBlock.position.set(0, 0.002, 0.136);
  receiverGroup.add(rearBlock);

  // ------------------------------------------------------------------
  // 2. SCULPTED DUST COVER, CHARGING HANDLE, SELECTOR & DOVETAIL RAIL
  // ------------------------------------------------------------------
  const coverShape = new THREE.Shape();
  coverShape.moveTo(-0.0188, 0.0);
  coverShape.lineTo(-0.0176, 0.015);
  coverShape.bezierCurveTo(-0.0158, 0.0265, -0.009, 0.0295, 0.0, 0.0298);
  coverShape.bezierCurveTo(0.009, 0.0295, 0.0158, 0.0265, 0.0176, 0.015);
  coverShape.lineTo(0.0188, 0.0);
  coverShape.closePath();

  const dustCover = extrudeCrossSection(
    coverShape,
    0.264,
    { bevelThickness: 0.0022, bevelSize: 0.0012, bevelSegments: 4, curveSegments: 32 },
    gunmetal
  );
  dustCover.position.set(0, 0.0248, 0.002);
  receiverGroup.add(dustCover);

  // Molded reinforcement ribs across the rounded dust cover flanks
  for (let z = -0.098; z <= 0.098; z += 0.032) {
    const rib = extrudeCrossSection(
      makeRoundedRectShape(0.0384, 0.006, 0.0025),
      0.007,
      { bevelThickness: 0.001, bevelSize: 0.0006, bevelSegments: 2 },
      darkSteel
    );
    rib.position.set(0, 0.037, z);
    receiverGroup.add(rib);
  }

  // Front dust-cover hinge knuckle pin
  const coverHinge = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0044, 0.0044, 0.041, 16),
    brushedSteel
  );
  coverHinge.rotation.z = Math.PI / 2;
  coverHinge.position.set(0, 0.047, -0.126);
  receiverGroup.add(coverHinge);

  // Chamfered rear dust cover latch button
  const coverBtn = makeBeveledBlock(0.013, 0.012, 0.016, 0.002, brushedSteel, 3);
  coverBtn.position.set(0, 0.031, 0.138);
  receiverGroup.add(coverBtn);

  // Right-side dark cutout channel + sliding carrier + contoured charging handle
  const trackRecess = makeBeveledBlock(0.006, 0.016, 0.122, 0.0015, recessDark, 2);
  trackRecess.position.set(0.0176, 0.0225, -0.026);
  receiverGroup.add(trackRecess);

  const chargingHandle = new THREE.Group();
  chargingHandle.name = 'ChargingHandle';
  chargingHandle.position.set(0, 0.0225, -0.048);

  const carrierPlate = makeBeveledBlock(0.0052, 0.014, 0.098, 0.0012, brushedSteel, 2);
  carrierPlate.position.set(0.0184, 0, 0.012);
  chargingHandle.add(carrierPlate);

  // Slight horizontal fluting sheen groove on visible carrier
  const carrierFlute = makeBeveledBlock(0.002, 0.0042, 0.072, 0.0005, gunmetal, 1);
  carrierFlute.position.set(0.0206, 0.001, 0.012);
  chargingHandle.add(carrierFlute);

  // Swept charging handle stalk
  const handleArmShape = new THREE.Shape();
  handleArmShape.moveTo(0, -0.0036);
  handleArmShape.lineTo(0.022, -0.0028);
  handleArmShape.lineTo(0.022, 0.0042);
  handleArmShape.lineTo(0, 0.0036);
  handleArmShape.closePath();
  const handleArm = extrudeCrossSection(
    handleArmShape,
    0.010,
    { bevelThickness: 0.0012, bevelSize: 0.0008, bevelSegments: 2 },
    brushedSteel
  );
  handleArm.position.set(0.019, 0.001, -0.010);
  chargingHandle.add(handleArm);

  // Lathe-turned knurled charging handle knob
  const knobLathe = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.0046, 0.0),
      new THREE.Vector2(0.0068, 0.002),
      new THREE.Vector2(0.0068, 0.006),
      new THREE.Vector2(0.0058, 0.008),
      new THREE.Vector2(0.0074, 0.013),
      new THREE.Vector2(0.0074, 0.020),
      new THREE.Vector2(0.0060, 0.022),
      new THREE.Vector2(0.0002, 0.0222)
    ],
    22
  );
  knobLathe.rotateZ(-Math.PI / 2);
  knobLathe.computeVertexNormals();
  const handleKnob = new THREE.Mesh(knobLathe, parkerized);
  handleKnob.position.set(0.036, 0.002, -0.010);
  chargingHandle.add(handleKnob);

  // Subtle brushed rim on end of handle knob
  const knobRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.0066, 0.0008, 8, 18),
    brushedSteel
  );
  knobRing.rotation.y = Math.PI / 2;
  knobRing.position.set(0.0555, 0.002, -0.010);
  chargingHandle.add(knobRing);

  receiverGroup.add(chargingHandle);

  // Sculpted modern stamped AK safety/selector lever with raised thumb shelf
  const selectorGroup = new THREE.Group();
  selectorGroup.position.set(0.0204, 0.004, 0.088);

  const selPivot = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0068, 0.0068, 0.0048, 18),
    brassAccent
  );
  selPivot.rotation.z = Math.PI / 2;

  const selCap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.004, 0.004, 0.006, 14),
    brushedSteel
  );
  selCap.rotation.z = Math.PI / 2;

  const selShape = new THREE.Shape();
  selShape.moveTo(0.006, -0.005);
  selShape.quadraticCurveTo(-0.028, -0.008, -0.086, 0.005);
  selShape.lineTo(-0.088, 0.014);
  selShape.quadraticCurveTo(-0.034, 0.008, 0.006, 0.007);
  selShape.closePath();

  const selBlade = extrudeSideProfile(
    selShape,
    0.0032,
    { bevelThickness: 0.0006, bevelSize: 0.0005, bevelSegments: 2 },
    darkSteel
  );
  selBlade.position.x = 0.0014;

  // Extended ergonomic index-finger tab
  const selTab = makeBeveledBlock(0.011, 0.0065, 0.018, 0.0014, brushedSteel, 2);
  selTab.position.set(0.005, 0.002, -0.070);

  selectorGroup.add(selPivot, selCap, selBlade, selTab);
  receiverGroup.add(selectorGroup);

  // Full-length MIL-STD-1913 dovetail Picatinny rail spanning dust cover & handguard
  const topRail = buildPicatinnyRail({
    length: 0.450,
    width: 0.0216,
    neckWidth: 0.0158,
    baseHeight: 0.0048,
    toothHeight: 0.0042,
    toothPitch: 0.0112,
    material: darkSteel,
    recessMaterial: recessDark
  });
  topRail.position.set(0, 0.0532, -0.106);
  receiverGroup.add(topRail);

  // ------------------------------------------------------------------
  // 3. MACHINED REAR TACTICAL SIGHT (beveled protective wings, knurled drum, crisp dots)
  // ------------------------------------------------------------------
  const rearSight = new THREE.Group();
  rearSight.name = 'RearSight';
  rearSight.position.set(0, 0.060, 0.088);

  const rsBase = makeBeveledBlock(0.027, 0.0082, 0.030, 0.0016, gunmetal, 3);
  rsBase.position.y = 0.0032;

  const wingShape = new THREE.Shape();
  wingShape.moveTo(-0.010, 0);
  wingShape.lineTo(0.010, 0);
  wingShape.lineTo(0.0085, 0.016);
  wingShape.lineTo(0.003, 0.0185);
  wingShape.lineTo(-0.007, 0.0185);
  wingShape.lineTo(-0.010, 0.013);
  wingShape.closePath();

  const rsWingL = extrudeSideProfile(
    wingShape,
    0.0072,
    { bevelThickness: 0.001, bevelSize: 0.0007, bevelSegments: 2 },
    gunmetal
  );
  rsWingL.position.set(-0.0094, 0.004, 0.002);
  const rsWingR = rsWingL.clone();
  rsWingR.position.x = 0.0094;

  // Machined brushed notch shelf right below sightline for sharp close-view readability
  const rsNotchBridge = makeBeveledBlock(0.0124, 0.0062, 0.012, 0.0009, brushedSteel, 2);
  rsNotchBridge.position.set(0, 0.0065, 0.002);

  // Windage adjustment dial drum on right side
  const rsKnobGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.002, 0.0),
      new THREE.Vector2(0.0056, 0.0008),
      new THREE.Vector2(0.0056, 0.0056),
      new THREE.Vector2(0.0044, 0.0068),
      new THREE.Vector2(0.0002, 0.007)
    ],
    20
  );
  rsKnobGeo.rotateZ(-Math.PI / 2);
  rsKnobGeo.computeVertexNormals();
  const rsKnob = new THREE.Mesh(rsKnobGeo, brushedSteel);
  rsKnob.position.set(0.013, 0.0085, 0.002);

  // Clamp hex screw on left side
  const rsScrew = createHexFastener(0.0028, 0.0026, brushedSteel, recessDark);
  rsScrew.position.set(-0.014, 0.004, 0.002);

  // Luminous tritium dots flanking rear notch (aligned at sightLineY = 0.0725)
  const dotGeo = new THREE.CircleGeometry(0.00145, 14);
  const dotL = new THREE.Mesh(dotGeo, sightDot);
  dotL.position.set(-0.0072, 0.0125, 0.0114);
  const dotR = dotL.clone();
  dotR.position.x = 0.0072;

  rearSight.add(rsBase, rsWingL, rsWingR, rsNotchBridge, rsKnob, rsScrew, dotL, dotR);
  receiverGroup.add(rearSight);

  // ------------------------------------------------------------------
  // 4. CONTINUOUS SWEPT TRIGGER GUARD, MAG RELEASE & SCULPTED TRIGGER
  // ------------------------------------------------------------------
  const guardCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.023, 0.008),
    new THREE.Vector3(0, -0.044, 0.014),
    new THREE.Vector3(0, -0.055, 0.026),
    new THREE.Vector3(0, -0.0555, 0.071),
    new THREE.Vector3(0, -0.044, 0.082),
    new THREE.Vector3(0, -0.023, 0.086)
  ]);
  const guardGeo = new THREE.TubeGeometry(guardCurve, 26, 0.0036, 10, false);
  guardGeo.scale(1.55, 0.85, 1.0);
  const triggerGuard = new THREE.Mesh(guardGeo, parkerized);
  receiverGroup.add(triggerGuard);

  // Magazine release housing & serrated paddle
  const releaseBlock = makeBeveledBlock(0.015, 0.014, 0.012, 0.0015, darkSteel, 2);
  releaseBlock.position.set(0, -0.028, 0.004);
  const releasePaddle = makeBeveledBlock(0.012, 0.019, 0.0045, 0.001, brushedSteel, 2);
  releasePaddle.position.set(0, -0.036, 0.0015);
  releasePaddle.rotation.x = 0.22;
  receiverGroup.add(releaseBlock, releasePaddle);

  // Sculpted curved trigger shoe (animated on fire)
  const triggerPivot = new THREE.Group();
  triggerPivot.name = 'TriggerPivot';
  triggerPivot.position.set(0, -0.024, 0.054);

  const trigShape = new THREE.Shape();
  trigShape.moveTo(-0.0032, 0);
  trigShape.lineTo(0.0034, 0);
  trigShape.bezierCurveTo(0.0018, -0.009, 0.0035, -0.016, 0.0072, -0.022);
  trigShape.lineTo(0.0018, -0.0245);
  trigShape.bezierCurveTo(-0.0036, -0.017, -0.0052, -0.009, -0.0032, 0);
  const triggerShoe = extrudeSideProfile(
    trigShape,
    0.0068,
    { bevelThickness: 0.0009, bevelSize: 0.0006, bevelSegments: 2 },
    brushedSteel
  );
  triggerPivot.add(triggerShoe);
  receiverGroup.add(triggerPivot);

  // ------------------------------------------------------------------
  // 5. ERGONOMIC POLYMER PISTOL GRIP (sculpted contours + stippled panels)
  // ------------------------------------------------------------------
  const gripShape = new THREE.Shape();
  gripShape.moveTo(-0.023, 0.0);
  gripShape.lineTo(0.022, 0.0);
  gripShape.bezierCurveTo(0.036, -0.036, 0.049, -0.072, 0.055, -0.106);
  gripShape.lineTo(0.016, -0.111);
  // Subtle ergonomic finger grooves on frontstrap
  gripShape.quadraticCurveTo(0.013, -0.086, 0.004, -0.074);
  gripShape.quadraticCurveTo(0.000, -0.056, -0.009, -0.047);
  gripShape.quadraticCurveTo(-0.013, -0.024, -0.023, 0.0);

  const pistolGrip = extrudeSideProfile(
    gripShape,
    0.029,
    { bevelThickness: 0.0055, bevelSize: 0.0038, bevelSegments: 4, curveSegments: 24 },
    polymer
  );
  pistolGrip.position.set(0, -0.021, 0.102);
  receiverGroup.add(pistolGrip);

  // Recessed aggressive stippled rubber grip side panels (high material contrast!)
  const panelShape = new THREE.Shape();
  panelShape.moveTo(-0.004, -0.016);
  panelShape.lineTo(0.019, -0.016);
  panelShape.lineTo(0.039, -0.092);
  panelShape.lineTo(0.019, -0.094);
  panelShape.closePath();

  const gPanelL = extrudeSideProfile(
    panelShape,
    0.0042,
    { bevelThickness: 0.0012, bevelSize: 0.0008, bevelSegments: 2 },
    rubber
  );
  gPanelL.position.set(-0.0138, -0.021, 0.102);
  const gPanelR = gPanelL.clone();
  gPanelR.position.x = 0.0138;
  receiverGroup.add(gPanelL, gPanelR);

  // Beveled grip floor cap with recessed hex screw
  const gripCap = makeBeveledBlock(0.031, 0.0085, 0.044, 0.0022, polymerDark, 3);
  gripCap.position.set(0, -0.133, 0.137);
  gripCap.rotation.x = 0.14;
  receiverGroup.add(gripCap);

  // ------------------------------------------------------------------
  // 6. MODERN FOLDING TACTICAL BUTTSTOCK (hinge, spine, cheek riser, buttpad)
  // ------------------------------------------------------------------
  const stockGroup = new THREE.Group();
  stockGroup.name = 'Buttstock';
  root.add(stockGroup);

  // Machined folding hinge knuckle & release pin (vertical along Y)
  const hingeGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.006, -0.024),
      new THREE.Vector2(0.0112, -0.022),
      new THREE.Vector2(0.0112, 0.022),
      new THREE.Vector2(0.006, 0.024)
    ],
    20
  );
  hingeGeo.computeVertexNormals();
  const hinge = new THREE.Mesh(hingeGeo, darkSteel);
  hinge.position.set(-0.016, 0.002, 0.150);
  stockGroup.add(hinge);

  const hingePin = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0042, 0.0042, 0.052, 12),
    brushedSteel
  );
  hingePin.position.set(-0.016, 0.002, 0.150);
  stockGroup.add(hingePin);

  // Sculpted main stock frame with rounded cutout & angled toe
  const stockShape = new THREE.Shape();
  stockShape.moveTo(0.146, 0.022);
  stockShape.lineTo(0.242, 0.028);
  stockShape.lineTo(0.362, 0.025);
  stockShape.quadraticCurveTo(0.372, 0.024, 0.374, 0.012);
  stockShape.lineTo(0.382, -0.092);
  stockShape.quadraticCurveTo(0.381, -0.100, 0.370, -0.100);
  stockShape.lineTo(0.340, -0.096);
  stockShape.bezierCurveTo(0.285, -0.064, 0.236, -0.042, 0.190, -0.024);
  stockShape.lineTo(0.146, -0.022);
  stockShape.closePath();

  const stockCutout = new THREE.Path();
  stockCutout.moveTo(0.234, -0.002);
  stockCutout.lineTo(0.336, -0.002);
  stockCutout.quadraticCurveTo(0.342, -0.002, 0.342, -0.010);
  stockCutout.lineTo(0.342, -0.044);
  stockCutout.quadraticCurveTo(0.340, -0.052, 0.330, -0.049);
  stockCutout.lineTo(0.234, -0.024);
  stockCutout.closePath();
  stockShape.holes.push(stockCutout);

  const stockBody = extrudeSideProfile(
    stockShape,
    0.031,
    { bevelThickness: 0.0046, bevelSize: 0.003, bevelSegments: 4, curveSegments: 20 },
    polymer
  );
  stockGroup.add(stockBody);

  // Contoured telescoping cheek riser saddle
  const riserShape = makeRoundedRectShape(0.039, 0.022, 0.008);
  const cheekRiser = extrudeCrossSection(
    riserShape,
    0.132,
    { bevelThickness: 0.0045, bevelSize: 0.002, bevelSegments: 4 },
    polymerDark
  );
  cheekRiser.position.set(0, 0.030, 0.292);
  stockGroup.add(cheekRiser);

  // Stock adjustment latch lever & QD sling cup
  const stockLatch = makeBeveledBlock(0.018, 0.016, 0.054, 0.0022, darkSteel, 2);
  stockLatch.position.set(0, -0.026, 0.252);
  stockLatch.rotation.x = 0.22;
  stockGroup.add(stockLatch);

  const qdCup = new THREE.Mesh(
    new THREE.TorusGeometry(0.0068, 0.0022, 10, 20),
    brushedSteel
  );
  qdCup.rotation.y = Math.PI / 2;
  qdCup.position.set(-0.016, -0.012, 0.354);
  const qdHole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0056, 0.0056, 0.003, 14),
    recessDark
  );
  qdHole.rotation.z = Math.PI / 2;
  qdHole.position.set(-0.0156, -0.012, 0.354);
  stockGroup.add(qdCup, qdHole);

  // Hex fasteners anchoring the buttpad
  const stockBoltL = createHexFastener(0.0032, 0.0024, brushedSteel, recessDark);
  stockBoltL.position.set(-0.016, -0.072, 0.358);
  const stockBoltR = stockBoltL.clone();
  stockBoltR.rotation.y = Math.PI;
  stockBoltR.position.x = 0.016;
  stockGroup.add(stockBoltL, stockBoltR);

  // Contoured ribbed vulcanized rubber buttpad
  const buttpad = makeBeveledBlock(0.038, 0.130, 0.020, 0.0052, rubber, 4);
  buttpad.position.set(0, -0.036, 0.382);
  buttpad.rotation.x = 0.08;
  stockGroup.add(buttpad);

  // ------------------------------------------------------------------
  // 7. TACTICAL POLYMER HANDGUARD (beveled octagonal shell, M-LOK vents, rails, handstop)
  // ------------------------------------------------------------------
  const handguardGroup = new THREE.Group();
  handguardGroup.name = 'Handguard';
  root.add(handguardGroup);

  const lhgShape = new THREE.Shape();
  lhgShape.moveTo(-0.0135, -0.025);
  lhgShape.lineTo(0.0135, -0.025);
  lhgShape.quadraticCurveTo(0.0225, -0.021, 0.0235, -0.012);
  lhgShape.lineTo(0.0235, 0.014);
  lhgShape.lineTo(-0.0235, 0.014);
  lhgShape.lineTo(-0.0235, -0.012);
  lhgShape.quadraticCurveTo(-0.0225, -0.021, -0.0135, -0.025);
  lhgShape.closePath();

  const lowerHandguard = extrudeCrossSection(
    lhgShape,
    0.208,
    { bevelThickness: 0.004, bevelSize: 0.002, bevelSegments: 4, curveSegments: 16 },
    polymer
  );
  lowerHandguard.position.set(0, 0.002, -0.242);
  handguardGroup.add(lowerHandguard);

  // Contoured upper gas-tube polymer shroud
  const uhgShape = new THREE.Shape();
  uhgShape.moveTo(-0.020, 0.013);
  uhgShape.lineTo(0.020, 0.013);
  uhgShape.lineTo(0.018, 0.038);
  uhgShape.quadraticCurveTo(0.015, 0.045, 0.008, 0.045);
  uhgShape.lineTo(-0.008, 0.045);
  uhgShape.quadraticCurveTo(-0.015, 0.045, -0.018, 0.038);
  uhgShape.closePath();

  const upperHandguard = extrudeCrossSection(
    uhgShape,
    0.198,
    { bevelThickness: 0.0032, bevelSize: 0.0018, bevelSegments: 3, curveSegments: 16 },
    polymerDark
  );
  upperHandguard.position.set(0, 0.006, -0.238);
  handguardGroup.add(upperHandguard);

  // Recessed M-LOK / cooling slot pockets framed by beveled metal liners
  for (let i = 0; i < 3; i++) {
    const vz = -0.180 - i * 0.048;
    const frame = extrudeSideProfile(
      makeRoundedRectShape(0.032, 0.0095, 0.0032),
      0.050,
      { bevelThickness: 0.0008, bevelSize: 0.0006, bevelSegments: 2 },
      darkSteel
    );
    frame.position.set(0, 0.0035, vz);
    const core = extrudeSideProfile(
      makeRoundedRectShape(0.027, 0.0058, 0.0022),
      0.0512,
      { bevelThickness: 0.0002, bevelSize: 0.0002, bevelSegments: 1 },
      recessDark
    );
    core.position.set(0, 0.0035, vz);

    const upperSlot = extrudeSideProfile(
      makeRoundedRectShape(0.026, 0.0065, 0.0026),
      0.041,
      { bevelThickness: 0.0004, bevelSize: 0.0003, bevelSegments: 1 },
      recessDark
    );
    upperSlot.position.set(0, 0.034, vz);

    handguardGroup.add(frame, core, upperSlot);
  }

  // Handguard retaining hex screws (sharp mechanical realism!)
  for (const hz of [-0.156, -0.326]) {
    const sL = createHexFastener(0.0026, 0.0022, brushedSteel, recessDark);
    sL.position.set(-0.0238, 0.022, hz);
    sL.rotation.y = Math.PI;
    const sR = createHexFastener(0.0026, 0.0022, brushedSteel, recessDark);
    sR.position.set(0.0238, 0.022, hz);
    handguardGroup.add(sL, sR);
  }

  // Dovetail side accessory Picatinny rails
  const sideRailL = buildPicatinnyRail({
    length: 0.112,
    width: 0.0155,
    neckWidth: 0.0114,
    baseHeight: 0.0036,
    toothHeight: 0.0032,
    toothPitch: 0.0108,
    material: darkSteel,
    recessMaterial: recessDark
  });
  sideRailL.rotation.z = Math.PI / 2;
  sideRailL.position.set(-0.0238, -0.0055, -0.278);

  const sideRailR = sideRailL.clone();
  sideRailR.rotation.z = -Math.PI / 2;
  sideRailR.position.x = 0.0238;
  handguardGroup.add(sideRailL, sideRailR);

  // Bottom dovetail rail
  const bottomRail = buildPicatinnyRail({
    length: 0.146,
    width: 0.0204,
    neckWidth: 0.015,
    baseHeight: 0.004,
    toothHeight: 0.0036,
    toothPitch: 0.011,
    material: darkSteel,
    recessMaterial: recessDark
  });
  bottomRail.rotation.x = Math.PI;
  bottomRail.position.set(0, -0.0246, -0.258);
  handguardGroup.add(bottomRail);

  // Sculpted angled tactical handstop with contoured lip & cross-bolt
  const stopShape = new THREE.Shape();
  stopShape.moveTo(-0.022, 0.0);
  stopShape.lineTo(0.028, 0.0);
  stopShape.quadraticCurveTo(0.026, -0.018, 0.016, -0.032);
  stopShape.quadraticCurveTo(0.008, -0.036, 0.003, -0.028);
  stopShape.quadraticCurveTo(-0.006, -0.014, -0.022, 0.0);
  stopShape.closePath();

  const handStop = extrudeSideProfile(
    stopShape,
    0.022,
    { bevelThickness: 0.003, bevelSize: 0.002, bevelSegments: 3, curveSegments: 16 },
    polymerDark
  );
  handStop.position.set(0, -0.029, -0.285);
  handguardGroup.add(handStop);

  // Sculpted handstop cross-mounting hex screws (visible underside detail)
  for (const hbz of [-0.278, -0.294]) {
    const hsBoltL = createHexFastener(0.0022, 0.002, brushedSteel, recessDark);
    hsBoltL.position.set(-0.0112, -0.036, hbz);
    hsBoltL.rotation.y = Math.PI;
    const hsBoltR = createHexFastener(0.0022, 0.002, brushedSteel, recessDark);
    hsBoltR.position.set(0.0112, -0.036, hbz);
    handguardGroup.add(hsBoltL, hsBoltR);
  }

  // Stepped steel handguard retaining cap with side sling swivel loop
  const hgCap = makeBeveledBlock(0.036, 0.068, 0.016, 0.0032, darkSteel, 3);
  hgCap.position.set(0, 0.014, -0.348);
  handguardGroup.add(hgCap);

  const frontSling = new THREE.Mesh(
    new THREE.TorusGeometry(0.0082, 0.0019, 10, 18),
    brushedSteel
  );
  frontSling.rotation.y = Math.PI / 2;
  frontSling.position.set(-0.021, 0.008, -0.348);
  handguardGroup.add(frontSling);

  // ------------------------------------------------------------------
  // 8. LATHE-TURNED BARREL, GAS BLOCK, HOODED FRONT SIGHT & CNC MUZZLE BRAKE
  // ------------------------------------------------------------------
  const barrelGroup = new THREE.Group();
  barrelGroup.name = 'BarrelAssembly';
  root.add(barrelGroup);

  // Stepped heavy barrel profile turned smoothly via LatheGeometry (28 segments!)
  const barrel = makeLathedZ(
    [
      [0.0124, -0.340],
      [0.0124, -0.365],
      [0.0108, -0.372],
      [0.0108, -0.398],
      [0.0098, -0.405],
      [0.0098, -0.482],
      [0.0092, -0.490],
      [0.0092, -0.528],
      [0.0112, -0.530]
    ],
    28,
    parkerized
  );
  barrel.position.set(0, barrelY, 0);
  barrelGroup.add(barrel);

  // Upper gas tube cylinder with chamfered collar ring
  const upperTube = makeLathedZ(
    [
      [0.0086, -0.338],
      [0.0098, -0.346],
      [0.0098, -0.354],
      [0.0086, -0.358],
      [0.0086, -0.394],
      [0.0094, -0.400]
    ],
    24,
    gunmetal
  );
  upperTube.position.set(0, 0.035, 0);
  barrelGroup.add(upperTube);

  // Sculpted angled AK-100 gas block with cross-pins
  const blockShape = new THREE.Shape();
  blockShape.moveTo(-0.020, -0.013);
  blockShape.lineTo(0.016, -0.013);
  blockShape.lineTo(0.014, 0.010);
  blockShape.lineTo(0.008, 0.033);
  blockShape.lineTo(-0.012, 0.033);
  blockShape.quadraticCurveTo(-0.017, 0.020, -0.020, -0.013);
  blockShape.closePath();

  const gasBlock = extrudeSideProfile(
    blockShape,
    0.021,
    { bevelThickness: 0.0022, bevelSize: 0.0014, bevelSegments: 3 },
    gunmetal
  );
  gasBlock.position.set(0, 0.012, -0.398);
  barrelGroup.add(gasBlock);

  // Two cross-pins visible on gas block
  for (const py of [0.001, 0.022]) {
    const pin = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0016, 0.0016, 0.0235, 10),
      brushedSteel
    );
    pin.rotation.z = Math.PI / 2;
    pin.position.set(0, py, -0.398);
    barrelGroup.add(pin);
  }

  // Thin stainless cleaning rod beneath barrel
  const underRod = makeLathedZ(
    [
      [0.0025, -0.348],
      [0.0025, -0.478],
      [0.0038, -0.482],
      [0.0038, -0.490],
      [0.0022, -0.492]
    ],
    14,
    brushedSteel
  );
  underRod.position.set(0, -0.0048, 0);
  barrelGroup.add(underRod);

  // Iconic hooded AK front sight tower
  const frontSight = new THREE.Group();
  frontSight.name = 'FrontSight';
  frontSight.position.set(0, barrelY, -0.492);

  const fsShape = new THREE.Shape();
  fsShape.moveTo(-0.023, -0.014);
  fsShape.lineTo(0.021, -0.014);
  fsShape.quadraticCurveTo(0.013, 0.024, 0.010, 0.056);
  fsShape.lineTo(-0.010, 0.056);
  fsShape.quadraticCurveTo(-0.013, 0.024, -0.023, -0.014);
  fsShape.closePath();

  const fsTower = extrudeSideProfile(
    fsShape,
    0.019,
    { bevelThickness: 0.002, bevelSize: 0.0012, bevelSegments: 3 },
    gunmetal
  );
  frontSight.add(fsTower);

  // Windage drum cylinder inside upper sight base
  const windageDrum = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0056, 0.0056, 0.022, 18),
    brushedSteel
  );
  windageDrum.rotation.z = Math.PI / 2;
  windageDrum.position.set(0, 0.046, 0);
  frontSight.add(windageDrum);

  // Curved protective side ear wings framing the front post
  const earShape = new THREE.Shape();
  earShape.moveTo(-0.008, 0);
  earShape.lineTo(0.008, 0);
  earShape.lineTo(0.006, 0.020);
  earShape.lineTo(-0.006, 0.020);
  earShape.closePath();

  const earL = extrudeSideProfile(
    earShape,
    0.0038,
    { bevelThickness: 0.0007, bevelSize: 0.0005, bevelSegments: 2 },
    gunmetal
  );
  earL.position.set(-0.0094, 0.050, 0);
  const earR = earL.clone();
  earR.position.x = 0.0094;
  frontSight.add(earL, earR);

  // Smooth circular hood arch framing sight tip
  const hoodArch = new THREE.Mesh(
    new THREE.TorusGeometry(0.0096, 0.0019, 12, 24, Math.PI * 0.72),
    darkSteel
  );
  hoodArch.position.set(0, 0.0665, 0);
  hoodArch.rotation.z = Math.PI * 0.14;
  frontSight.add(hoodArch);

  // Centered front sight post (aligned with rear notch dots at sightLineY = 0.0725)
  const fsPost = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0015, 0.0019, 0.016, 14),
    brushedSteel
  );
  fsPost.position.set(0, 0.053, 0);
  frontSight.add(fsPost);

  const fsTip = new THREE.Mesh(
    new THREE.SphereGeometry(0.00175, 14, 10),
    sightDot
  );
  fsTip.position.set(0, 0.0615, 0);
  frontSight.add(fsTip);

  barrelGroup.add(frontSight);

  // CNC lathe-turned multi-baffle modern AK muzzle brake / compensator
  const muzzleGroup = new THREE.Group();
  muzzleGroup.name = 'MuzzleBrake';
  muzzleGroup.position.set(0, barrelY, -0.526);

  const brakeBody = makeLathedZ(
    [
      [0.0112, 0.0],
      [0.0145, -0.004],
      [0.0145, -0.016],
      [0.0128, -0.019],
      [0.0142, -0.022],
      [0.0142, -0.044],
      [0.0122, -0.047],
      [0.0140, -0.050],
      [0.0140, -0.070],
      [0.0126, -0.076],
      [0.0095, -0.078],
      [0.0064, -0.076],
      [0.0064, -0.066]
    ],
    28,
    parkerized
  );
  muzzleGroup.add(brakeBody);

  // Chamfered machined flats on compensator expansion chambers
  for (const pz of [-0.032, -0.059]) {
    const portOuter = extrudeSideProfile(
      makeRoundedRectShape(0.0155, 0.012, 0.004),
      0.028,
      { bevelThickness: 0.0008, bevelSize: 0.0005, bevelSegments: 2 },
      recessDark
    );
    portOuter.position.set(0, 0.001, pz);
    muzzleGroup.add(portOuter);
  }

  // Subtle brushed steel locking collar ring
  const collarRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.0145, 0.0009, 10, 24),
    brushedSteel
  );
  collarRing.position.set(0, 0, -0.010);
  muzzleGroup.add(collarRing);

  // Dark internal bore depth disc
  const bore = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0062, 0.0062, 0.014, 18),
    recessDark
  );
  bore.rotation.x = Math.PI / 2;
  bore.position.z = -0.071;
  muzzleGroup.add(bore);

  barrelGroup.add(muzzleGroup);

  // Muzzle VFX anchor
  const muzzlePoint = new THREE.Object3D();
  muzzlePoint.name = 'MuzzlePoint';
  muzzlePoint.position.set(0, barrelY, -0.610);
  root.add(muzzlePoint);

  // ------------------------------------------------------------------
  // 9. SCULPTED CURVED POLYMER MAGAZINE (smooth spline ribs, waffle flutes, floorplate)
  // ------------------------------------------------------------------
  const magPivot = new THREE.Group();
  magPivot.name = 'MagazinePivot';
  magPivot.position.set(0, -0.024, -0.095);
  root.add(magPivot);

  const magGroup = new THREE.Group();
  magGroup.name = 'Magazine';
  magPivot.add(magGroup);

  // Build sweeping banana curve mathematically so ribs and spine stay perfectly flush!
  const magFrontCurve = new THREE.QuadraticBezierCurve(
    new THREE.Vector2(0.004, 0.008),
    new THREE.Vector2(0.010, -0.098),
    new THREE.Vector2(-0.044, -0.194)
  );
  const magBackCurve = new THREE.QuadraticBezierCurve(
    new THREE.Vector2(0.088, 0.008),
    new THREE.Vector2(0.076, -0.080),
    new THREE.Vector2(0.022, -0.172)
  );

  const magShape = new THREE.Shape();
  const frontPts = magFrontCurve.getPoints(28);
  const backPts = magBackCurve.getPoints(28).reverse();
  magShape.moveTo(frontPts[0].x, frontPts[0].y);
  for (let i = 1; i < frontPts.length; i++) {
    magShape.lineTo(frontPts[i].x, frontPts[i].y);
  }
  for (let i = 0; i < backPts.length; i++) {
    magShape.lineTo(backPts[i].x, backPts[i].y);
  }
  magShape.closePath();

  const magBody = extrudeSideProfile(
    magShape,
    0.0275,
    { bevelThickness: 0.0042, bevelSize: 0.0026, bevelSegments: 4, curveSegments: 32 },
    polymer
  );
  magGroup.add(magBody);

  // Solid dark feed lip cap hidden cleanly inside the well
  const magTopCap = makeBeveledBlock(0.025, 0.016, 0.076, 0.0018, polymerDark, 2);
  magTopCap.position.set(0, 0.004, 0.045);
  magGroup.add(magTopCap);

  // Precision contour-hugging horizontal molded ribs computed directly from spline curves!
  for (let i = 1; i <= 7; i++) {
    const t = i / 8.2;
    const fp = magFrontCurve.getPoint(t);
    const bp = magBackCurve.getPoint(t);
    const midZ = (fp.x + bp.x) * 0.5;
    const midY = (fp.y + bp.y) * 0.5;
    const span = bp.x - fp.x - 0.004;
    const tilt = Math.atan2(bp.y - fp.y, bp.x - fp.x);

    const rib = extrudeCrossSection(
      makeRoundedRectShape(0.0322, 0.0048, 0.002),
      span,
      { bevelThickness: 0.0012, bevelSize: 0.0008, bevelSegments: 2 },
      polymerDark
    );
    rib.position.set(0, midY, midZ);
    rib.rotation.x = -tilt;
    magGroup.add(rib);
  }

  // Sculpted central front reinforcing spine tube following the exact front curve
  const spinePts3 = frontPts.map((p) => new THREE.Vector3(0, p.y, p.x - 0.0012));
  const spineCurve = new THREE.CatmullRomCurve3(spinePts3);
  const spineGeo = new THREE.TubeGeometry(spineCurve, 28, 0.0046, 10, false);
  spineGeo.scale(1.15, 1.0, 1.0);
  const spineMesh = new THREE.Mesh(spineGeo, polymerDark);
  magGroup.add(spineMesh);

  // Rear spine bead following exact rear curve
  const rearPts3 = backPts.slice().reverse().map((p) => new THREE.Vector3(0, p.y, p.x + 0.0008));
  const rearCurve = new THREE.CatmullRomCurve3(rearPts3);
  const rearSpine = new THREE.Mesh(
    new THREE.TubeGeometry(rearCurve, 24, 0.0036, 10, false),
    polymerDark
  );
  magGroup.add(rearSpine);

  // Subtle brass-tinted faux witness slot strip on both flanks of curved magazine
  for (const side of [-1, 1]) {
    const slotFrame = extrudeSideProfile(
      makeRoundedRectShape(0.010, 0.088, 0.003),
      0.0026,
      { bevelThickness: 0.0005, bevelSize: 0.0004, bevelSegments: 2 },
      darkSteel
    );
    slotFrame.position.set(side * 0.0138, -0.088, 0.030);
    slotFrame.rotation.x = 0.26;
    const slotCore = extrudeSideProfile(
      makeRoundedRectShape(0.0055, 0.074, 0.002),
      0.003,
      { bevelThickness: 0.0001, bevelSize: 0.0001, bevelSegments: 1 },
      brassAccent
    );
    slotCore.position.set(side * 0.014, -0.088, 0.030);
    slotCore.rotation.x = 0.26;
    magGroup.add(slotFrame, slotCore);
  }

  // Flared contoured rubberized bottom floorplate
  const magPlate = makeBeveledBlock(0.0325, 0.013, 0.076, 0.0032, rubber, 3);
  magPlate.position.set(0, -0.184, -0.011);
  magPlate.rotation.x = 0.32;
  magGroup.add(magPlate);

  // Subtle floorplate locking button
  const platePin = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0032, 0.0032, 0.004, 12),
    brushedSteel
  );
  platePin.position.set(0, -0.190, -0.009);
  platePin.rotation.x = 0.32;
  magGroup.add(platePin);

  // Enforce strict no-shadow restriction across every single mesh
  root.traverse((obj) => {
    if (obj.isMesh) {
      obj.castShadow = false;
      obj.receiveShadow = false;
    }
  });

  return {
    root,
    parts: {
      magPivot,
      magGroup,
      chargingHandle,
      triggerPivot,
      muzzlePoint
    },
    metrics: {
      sightLineY,
      barrelY,
      defaultMagPos: magPivot.position.clone(),
      defaultHandleZ: chargingHandle.position.z
    }
  };
}
