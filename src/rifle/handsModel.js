import * as THREE from 'three';

/**
 * Generates a smooth welded BufferGeometry by lofting anatomical cross-section rings
 * along the local Z axis (with optional per-ring offset, width/height, flatness, and end caps).
 *
 * Ring definition: { z, x=0, y=0, rx, ry, flattenBottom=0, flattenTop=0, moundTop=0 }
 */
function buildLoftedMesh(rings, radialSegments, material, { capStart = true, capEnd = true, uvScale = 1.0 } = {}) {
  const ringCount = rings.length;
  const cols = radialSegments + 1;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i < ringCount; i++) {
    const r = rings[i];
    const v = (i / Math.max(1, ringCount - 1)) * uvScale;
    const cx = r.x || 0;
    const cy = r.y || 0;
    const flatB = r.flattenBottom || 0;
    const flatT = r.flattenTop || 0;
    const mound = r.moundTop || 0;
    const padSides = r.padSides || 0;

    for (let j = 0; j < cols; j++) {
      const u = j / radialSegments;
      const theta = u * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);

      let lx = cosT * r.rx;
      let ly = sinT * r.ry;

      // Subtle anatomical palmar flattening & dorsal knuckle mound sculpting
      if (sinT < 0 && flatB > 0) {
        ly *= 1 - flatB * (-sinT);
      }
      if (sinT > 0 && flatT > 0) {
        ly *= 1 - flatT * sinT;
      }
      if (sinT > 0 && mound > 0) {
        // Gentle four-knuckle dorsal ridge wave
        const ridge = Math.pow(sinT, 2) * (0.55 + 0.45 * Math.cos(cosT * Math.PI * 3.8));
        ly += ridge * mound;
      }
      if (padSides > 0) {
        // Slightly fuller thenar/hypothenar pads on the palmar lower sides
        const sideFactor = Math.abs(cosT) * Math.max(0, -sinT + 0.25);
        ly -= sideFactor * padSides;
      }

      positions.push(cx + lx, cy + ly, r.z);
      uvs.push(u, v);
    }
  }

  const windingForward = rings[rings.length - 1].z >= rings[0].z;

  for (let i = 0; i < ringCount - 1; i++) {
    const rowA = i * cols;
    const rowB = (i + 1) * cols;
    for (let j = 0; j < radialSegments; j++) {
      const a = rowA + j;
      const b = rowA + j + 1;
      const c = rowB + j + 1;
      const d = rowB + j;
      if (windingForward) {
        indices.push(a, d, b);
        indices.push(b, d, c);
      } else {
        indices.push(a, b, d);
        indices.push(b, c, d);
      }
    }
  }

  if (capStart) {
    const first = rings[0];
    const centerIdx = positions.length / 3;
    positions.push(first.x || 0, first.y || 0, first.z);
    uvs.push(0.5, 0);
    for (let j = 0; j < radialSegments; j++) {
      if (windingForward) {
        indices.push(centerIdx, j, j + 1);
      } else {
        indices.push(centerIdx, j + 1, j);
      }
    }
  }

  if (capEnd) {
    const last = rings[ringCount - 1];
    const base = (ringCount - 1) * cols;
    const centerIdx = positions.length / 3;
    positions.push(last.x || 0, last.y || 0, last.z);
    uvs.push(0.5, uvScale);
    for (let j = 0; j < radialSegments; j++) {
      if (windingForward) {
        indices.push(centerIdx, base + j + 1, base + j);
      } else {
        indices.push(centerIdx, base + j, base + j + 1);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  return mesh;
}

/**
 * Creates a smooth curved anatomical fingernail plate resting flush on the dorsal fingertip.
 */
function buildFingernail(width, length, thickness, material) {
  const segW = 8;
  const segL = 8;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i <= segL; i++) {
    const v = i / segL;
    // Slightly rounded nail silhouette: narrower at cuticle, broader mid, smoothly arched tip
    const profile = Math.sin(Math.pow(v, 0.72) * Math.PI * 0.92);
    const w = width * (0.62 + 0.38 * profile);
    const z = -v * length;
    const archY = Math.sin(v * Math.PI) * thickness * 0.45 - Math.pow(v, 2.4) * thickness * 0.85;

    for (let j = 0; j <= segW; j++) {
      const u = j / segW;
      const t = (u - 0.5) * 2; // -1..1
      const x = t * w * 0.5;
      // Convex transverse nail curve
      const curveY = (1 - t * t) * thickness * 1.15;
      positions.push(x, archY + curveY, z);
      uvs.push(u, v);
    }
  }

  const row = segW + 1;
  for (let i = 0; i < segL; i++) {
    for (let j = 0; j < segW; j++) {
      const a = i * row + j;
      const b = a + 1;
      const c = (i + 1) * row + j + 1;
      const d = (i + 1) * row + j;
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  return mesh;
}

/**
 * Creates a smooth anatomical 3-phalanx articulated finger (fingertips point toward -Z!).
 * Bending downward toward palm (-Y) is negative rotation.x (right-hand rule around +X).
 */
function buildArticulatedFinger({
  proxLen,
  midLen,
  distLen,
  baseRx,
  baseRy,
  nailWidth,
  nailLen,
  skinMat,
  warmMat,
  nailMat
}) {
  const mcp = new THREE.Group();

  // Soft knuckle joint sphere hides seams at any bend angle
  const mcpKnuckle = new THREE.Mesh(
    new THREE.SphereGeometry(baseRx * 1.04, 14, 10),
    warmMat
  );
  mcpKnuckle.scale.set(1.0, baseRy / baseRx, 1.06);
  mcp.add(mcpKnuckle);

  // Proximal phalanx (-Z direction)
  const proxRings = [
    { z: 0.002, rx: baseRx * 1.02, ry: baseRy * 1.02, flattenBottom: 0.14 },
    { z: -proxLen * 0.25, rx: baseRx * 0.94, ry: baseRy * 0.98, flattenBottom: 0.18 },
    { z: -proxLen * 0.72, rx: baseRx * 0.89, ry: baseRy * 0.94, flattenBottom: 0.20 },
    { z: -proxLen, rx: baseRx * 0.93, ry: baseRy * 0.94, flattenBottom: 0.14 }
  ];
  mcp.add(buildLoftedMesh(proxRings, 14, skinMat, { uvScale: 0.6 }));

  // PIP middle joint
  const pip = new THREE.Group();
  pip.position.set(0, 0, -proxLen);
  mcp.add(pip);

  const pipJoint = new THREE.Mesh(
    new THREE.SphereGeometry(baseRx * 0.92, 12, 10),
    warmMat
  );
  pipJoint.scale.set(1.0, baseRy / baseRx, 1.04);
  pip.add(pipJoint);

  // Middle phalanx
  const midRings = [
    { z: 0.001, rx: baseRx * 0.91, ry: baseRy * 0.92, flattenBottom: 0.14 },
    { z: -midLen * 0.35, rx: baseRx * 0.84, ry: baseRy * 0.86, flattenBottom: 0.18 },
    { z: -midLen * 0.75, rx: baseRx * 0.80, ry: baseRy * 0.83, flattenBottom: 0.20 },
    { z: -midLen, rx: baseRx * 0.83, ry: baseRy * 0.82, flattenBottom: 0.14 }
  ];
  pip.add(buildLoftedMesh(midRings, 14, skinMat, { uvScale: 0.5 }));

  // DIP distal joint
  const dip = new THREE.Group();
  dip.position.set(0, 0, -midLen);
  pip.add(dip);

  const dipJoint = new THREE.Mesh(
    new THREE.SphereGeometry(baseRx * 0.81, 12, 10),
    warmMat
  );
  dipJoint.scale.set(1.0, baseRy / baseRx, 1.02);
  dip.add(dipJoint);

  // Distal fingertip phalanx (rounded pad below, tapered nail bed above)
  const distRings = [
    { z: 0.001, rx: baseRx * 0.80, ry: baseRy * 0.80, flattenBottom: 0.16 },
    { z: -distLen * 0.42, rx: baseRx * 0.78, ry: baseRy * 0.77, y: -0.0005, flattenBottom: 0.26, flattenTop: 0.22 },
    { z: -distLen * 0.78, rx: baseRx * 0.64, ry: baseRy * 0.64, y: -0.0004, flattenTop: 0.2 },
    { z: -distLen * 0.96, rx: baseRx * 0.34, ry: baseRy * 0.36, y: 0 },
    { z: -distLen, rx: 0.0008, ry: 0.0008, y: 0 }
  ];
  dip.add(buildLoftedMesh(distRings, 14, skinMat, { capEnd: false, uvScale: 0.4 }));

  // Properly shaped curved fingernail on dorsal distal surface
  const nail = buildFingernail(nailWidth, nailLen, 0.0016, nailMat);
  nail.position.set(0, baseRy * 0.58, -distLen * 0.16);
  dip.add(nail);

  return { mcp, pip, dip };
}

/**
 * Builds a complete anatomically proportioned human hand + forearm.
 * Local coordinate convention:
 *   -Z = toward fingertips
 *   +Z = toward wrist & forearm
 *   +Y = dorsal (back of hand, knuckles, fingernails)
 *   -Y = palmar (palm, finger pads)
 *   handedness = +1 (LEFT hand: thumb on +X right when viewed palm-down facing -Z)
 *   handedness = -1 (RIGHT hand: thumb on -X left when viewed palm-down facing -Z)
 */
function buildHumanHand(handedness, materials) {
  const { humanSkin, humanSkinWarm, fingernail, sleeveFabric } = materials;

  const root = new THREE.Group();
  root.name = handedness > 0 ? 'LeftHumanHand' : 'RightHumanHand';

  // Palm & Forearm continuous lofted anatomical shell
  // Extends from forearm far back (+Z) seamlessly through wrist into metacarpal knuckle arch (-Z)
  const thumbDir = handedness; // +1 for left hand (+X), -1 for right hand (-X)

  const palmRings = [
    // Deep wrist interior bridging smoothly to forearm
    { z: 0.055, x: 0, y: -0.002, rx: 0.029, ry: 0.021, flattenBottom: 0.08 },
    // Wrist narrow crease neck
    { z: 0.018, x: 0, y: -0.001, rx: 0.0275, ry: 0.019, flattenBottom: 0.12 },
    // Carpal heel / base of thenar thumb pad
    { z: -0.006, x: thumbDir * 0.003, y: -0.002, rx: 0.032, ry: 0.0185, flattenBottom: 0.14, padSides: 0.0025 },
    // Mid-palm widest muscular belly
    { z: -0.034, x: thumbDir * 0.004, y: -0.001, rx: 0.0385, ry: 0.0168, flattenBottom: 0.18, padSides: 0.0032, moundTop: 0.0008 },
    // Distal metacarpal palm tapering subtly toward pinky side
    { z: -0.064, x: thumbDir * 0.0015, y: 0.0, rx: 0.041, ry: 0.0155, flattenBottom: 0.22, moundTop: 0.0018 },
    // Knuckle ridge crest
    { z: -0.088, x: 0, y: -0.001, rx: 0.040, ry: 0.0135, flattenBottom: 0.24, moundTop: 0.0026 },
    // Rounded inter-digital web closing cleanly between finger bases
    { z: -0.098, x: 0, y: -0.002, rx: 0.033, ry: 0.009, flattenBottom: 0.2 }
  ];
  const palmMesh = buildLoftedMesh(palmRings, 24, humanSkin, { uvScale: 1.4 });
  root.add(palmMesh);

  // Sculpted fleshy thenar eminence bulge seamlessly merging thumb base to palm
  const thenarGeo = new THREE.SphereGeometry(0.020, 14, 12);
  thenarGeo.scale(0.88, 0.72, 1.45);
  const thenar = new THREE.Mesh(thenarGeo, humanSkin);
  thenar.position.set(thumbDir * 0.023, -0.007, -0.026);
  thenar.rotation.y = -thumbDir * 0.34;
  root.add(thenar);

  // Subtle dorsal extensor tendon hints running from wrist to knuckles
  const tendonXs = [thumbDir * 0.025, thumbDir * 0.009, -thumbDir * 0.009, -thumbDir * 0.026];
  for (let i = 0; i < 4; i++) {
    const tCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(tendonXs[i] * 0.55, 0.016, 0.008),
      new THREE.Vector3(tendonXs[i] * 0.85, 0.0165, -0.042),
      new THREE.Vector3(tendonXs[i], 0.0145, -0.086)
    ]);
    const tGeo = new THREE.TubeGeometry(tCurve, 10, 0.0024, 6, false);
    const tendon = new THREE.Mesh(tGeo, humanSkinWarm);
    root.add(tendon);
  }

  // Organic forearm loft extending seamlessly past wrist and out of camera view
  const forearmRings = [
    { z: 0.014, x: 0, y: -0.001, rx: 0.027, ry: 0.0186 },
    { z: 0.068, x: 0, y: -0.002, rx: 0.0305, ry: 0.0225 },
    { z: 0.145, x: -thumbDir * 0.002, y: -0.003, rx: 0.036, ry: 0.029 },
    { z: 0.255, x: -thumbDir * 0.004, y: -0.005, rx: 0.041, ry: 0.035 },
    { z: 0.420, x: -thumbDir * 0.006, y: -0.006, rx: 0.044, ry: 0.039 }
  ];
  const forearm = buildLoftedMesh(forearmRings, 22, humanSkin, { uvScale: 2.2 });
  root.add(forearm);

  // Subtle rolled tactical jacket sleeve cuff far back on the forearm (keeps focus on realistic human hands!)
  const sleeveRings = [
    { z: 0.195, x: -thumbDir * 0.003, y: -0.004, rx: 0.042, ry: 0.0355 },
    { z: 0.212, x: -thumbDir * 0.003, y: -0.004, rx: 0.046, ry: 0.0395 },
    { z: 0.340, x: -thumbDir * 0.005, y: -0.005, rx: 0.049, ry: 0.043 },
    { z: 0.540, x: -thumbDir * 0.008, y: -0.006, rx: 0.052, ry: 0.046 }
  ];
  const sleeve = buildLoftedMesh(sleeveRings, 22, sleeveFabric, { uvScale: 2.6 });
  root.add(sleeve);

  // ------------------------------------------------------------------
  // 4 ARTICULATED FINGERS (realistic human length & width ratios!)
  // ------------------------------------------------------------------
  const fingerSpecs = {
    index: {
      pos: [thumbDir * 0.0275, -0.001, -0.090],
      splay: -thumbDir * 0.045,
      proxLen: 0.038, midLen: 0.025, distLen: 0.022,
      baseRx: 0.0094, baseRy: 0.0090,
      nailWidth: 0.0112, nailLen: 0.0128
    },
    middle: {
      pos: [thumbDir * 0.0095, 0.001, -0.094],
      splay: 0.0,
      proxLen: 0.042, midLen: 0.028, distLen: 0.023,
      baseRx: 0.0097, baseRy: 0.0093,
      nailWidth: 0.0116, nailLen: 0.0135
    },
    ring: {
      pos: [-thumbDir * 0.0095, 0.000, -0.090],
      splay: thumbDir * 0.04,
      proxLen: 0.039, midLen: 0.026, distLen: 0.022,
      baseRx: 0.0092, baseRy: 0.0088,
      nailWidth: 0.0108, nailLen: 0.0126
    },
    pinky: {
      pos: [-thumbDir * 0.0275, -0.0025, -0.082],
      splay: thumbDir * 0.095,
      proxLen: 0.031, midLen: 0.020, distLen: 0.018,
      baseRx: 0.0080, baseRy: 0.0077,
      nailWidth: 0.0092, nailLen: 0.0105
    }
  };

  const fingers = {};
  for (const [name, spec] of Object.entries(fingerSpecs)) {
    const f = buildArticulatedFinger({
      ...spec,
      skinMat: humanSkin,
      warmMat: humanSkinWarm,
      nailMat: fingernail
    });
    f.mcp.position.set(spec.pos[0], spec.pos[1], spec.pos[2]);
    f.mcp.rotation.y = spec.splay;
    root.add(f.mcp);
    fingers[name] = f;
  }

  // ------------------------------------------------------------------
  // ARTICULATED OPPOSABLE THUMB (cmc -> mcp -> ip, with wider thumbnail!)
  // ------------------------------------------------------------------
  const thumbCmc = new THREE.Group();
  thumbCmc.position.set(thumbDir * 0.028, -0.008, -0.030);
  // Natural resting anatomical opposition angled outward & forward
  thumbCmc.rotation.order = 'YXZ';
  thumbCmc.rotation.y = -thumbDir * 0.62;
  thumbCmc.rotation.x = -0.18;
  thumbCmc.rotation.z = thumbDir * 0.55;
  root.add(thumbCmc);

  const thumbMeta = buildLoftedMesh(
    [
      { z: 0.004, rx: 0.0135, ry: 0.0125 },
      { z: -0.018, rx: 0.0122, ry: 0.0114 },
      { z: -0.036, rx: 0.0114, ry: 0.0108 }
    ],
    14,
    humanSkin,
    { uvScale: 0.55 }
  );
  thumbCmc.add(thumbMeta);

  const thumbMcp = new THREE.Group();
  thumbMcp.position.set(0, 0, -0.035);
  thumbCmc.add(thumbMcp);

  const thumbJoint = new THREE.Mesh(
    new THREE.SphereGeometry(0.0110, 12, 10),
    humanSkinWarm
  );
  thumbJoint.scale.set(1.0, 0.94, 1.05);
  thumbMcp.add(thumbJoint);

  const thumbProx = buildLoftedMesh(
    [
      { z: 0.001, rx: 0.0108, ry: 0.0102, flattenBottom: 0.14 },
      { z: -0.018, rx: 0.0100, ry: 0.0096, flattenBottom: 0.2 },
      { z: -0.030, rx: 0.0102, ry: 0.0094, flattenBottom: 0.14 }
    ],
    14,
    humanSkin,
    { uvScale: 0.5 }
  );
  thumbMcp.add(thumbProx);

  const thumbIp = new THREE.Group();
  thumbIp.position.set(0, 0, -0.030);
  thumbMcp.add(thumbIp);

  const thumbIpJoint = new THREE.Mesh(
    new THREE.SphereGeometry(0.0098, 12, 10),
    humanSkinWarm
  );
  thumbIp.add(thumbIpJoint);

  const thumbDist = buildLoftedMesh(
    [
      { z: 0.001, rx: 0.0096, ry: 0.0092, flattenBottom: 0.18 },
      { z: -0.013, rx: 0.0094, ry: 0.0086, y: -0.0005, flattenBottom: 0.26, flattenTop: 0.24 },
      { z: -0.023, rx: 0.0074, ry: 0.0070, y: -0.0003, flattenTop: 0.22 },
      { z: -0.029, rx: 0.0038, ry: 0.0040 },
      { z: -0.031, rx: 0.0008, ry: 0.0008 }
    ],
    14,
    humanSkin,
    { capEnd: false, uvScale: 0.45 }
  );
  thumbIp.add(thumbDist);

  const thumbNail = buildFingernail(0.0138, 0.0148, 0.0018, fingernail);
  thumbNail.position.set(0, 0.0068, -0.005);
  thumbIp.add(thumbNail);

  fingers.thumb = { mcp: thumbCmc, pip: thumbMcp, dip: thumbIp };

  root.traverse((obj) => {
    if (obj.isMesh) {
      obj.castShadow = false;
      obj.receiveShadow = false;
    }
  });

  return { root, fingers };
}

/**
 * Helper to apply smooth curl angles (in radians) to a hand's finger joint rig.
 * Positive curl bends fingers naturally inward toward the palm (-Y).
 */
export function applyHandPose(fingers, pose) {
  for (const [name, angles] of Object.entries(pose)) {
    const f = fingers[name];
    if (!f) continue;
    const [a0, a1, a2] = angles;
    if (name === 'thumb') {
      f.pip.rotation.x = -a1;
      f.dip.rotation.x = -a2;
      if (a0 !== undefined) f.mcp.rotation.x = a0;
    } else {
      f.mcp.rotation.x = -a0;
      f.pip.rotation.x = -a1;
      f.dip.rotation.x = -a2;
    }
  }
}

/**
 * Smoothly blends between two named hand pose objects.
 */
export function blendHandPoses(fingers, poseA, poseB, t) {
  const blended = {};
  for (const name of Object.keys(poseA)) {
    const a = poseA[name];
    const b = poseB[name] || a;
    blended[name] = [
      THREE.MathUtils.lerp(a[0], b[0], t),
      THREE.MathUtils.lerp(a[1], b[1], t),
      THREE.MathUtils.lerp(a[2], b[2], t)
    ];
  }
  applyHandPose(fingers, blended);
}

/**
 * Builds both anatomically sculpted first-person human hands pre-posed naturally onto the AK rifle.
 */
export function buildFirstPersonHands(materials) {
  const root = new THREE.Group();
  root.name = 'FirstPersonHumanHands';

  // Hand pose presets (radians: [mcpCurl, pipCurl, dipCurl], positive bends inward!)
  const poses = {
    rightGrip: {
      thumb: [-0.26, 0.42, 0.34],
      index: [0.16, 0.34, 0.28],   // Resting cleanly along receiver/guard, squeezes on fire!
      middle: [0.92, 1.12, 0.68],
      ring: [0.98, 1.16, 0.72],
      pinky: [1.02, 1.18, 0.70]
    },
    leftSupport: {
      thumb: [-0.22, 0.24, 0.16],
      index: [0.46, 0.56, 0.38],
      middle: [0.54, 0.62, 0.40],
      ring: [0.56, 0.64, 0.42],
      pinky: [0.54, 0.60, 0.38]
    },
    leftOpen: {
      thumb: [-0.08, 0.12, 0.08],
      index: [0.14, 0.18, 0.10],
      middle: [0.18, 0.22, 0.12],
      ring: [0.22, 0.26, 0.14],
      pinky: [0.26, 0.28, 0.16]
    },
    leftMagGrip: {
      thumb: [-0.30, 0.52, 0.42],
      index: [0.68, 0.78, 0.52],
      middle: [0.76, 0.86, 0.56],
      ring: [0.78, 0.88, 0.58],
      pinky: [0.72, 0.82, 0.52]
    },
    leftRack: {
      thumb: [-0.28, 0.36, 0.28],
      index: [0.84, 0.96, 0.62],
      middle: [0.92, 1.04, 0.68],
      ring: [0.96, 1.08, 0.68],
      pinky: [0.92, 1.02, 0.64]
    }
  };

  // ------------------------------------------------------------------
  // RIGHT HAND — firmly cradling the contoured pistol grip
  // Local -Z (fingers) points forward along rifle (-Z), angled around grip!
  // Palm faces -X (left, hugging right side of pistol grip)
  // Dorsal +Y faces +X (outward right)
  // ------------------------------------------------------------------
  const rightBuilt = buildHumanHand(-1, materials);
  const rightHandPivot = new THREE.Group();
  rightHandPivot.name = 'RightHandPivot';
  rightHandPivot.add(rightBuilt.root);
  root.add(rightHandPivot);

  rightHandPivot.position.set(0.032, -0.056, 0.156);
  // Rotate so dorsal (+Y) faces outward-right (+X) & slightly down, fingers wrap around frontstrap
  rightHandPivot.rotation.order = 'YXZ';
  rightHandPivot.rotation.set(-0.22, 0.08, -Math.PI / 2 + 0.24);
  applyHandPose(rightBuilt.fingers, poses.rightGrip);

  // ------------------------------------------------------------------
  // LEFT HAND — supporting underneath the lower polymer handguard
  // Mathematically exact basis verified earlier:
  //   palm faces UP (+Y against underside of handguard)
  //   dorsal (+Y local) faces DOWN (-Y world)
  //   fingers (-Z local) curl UP along RIGHT (+X) flank of handguard!
  //   thumb (+X local on left hand) rides cleanly forward along LEFT (-X) flank!
  // ------------------------------------------------------------------
  const leftBuilt = buildHumanHand(+1, materials);
  const leftHandPivot = new THREE.Group();
  leftHandPivot.name = 'LeftHandPivot';
  leftHandPivot.add(leftBuilt.root);
  root.add(leftHandPivot);

  // Build exact orthonormal basis for natural left-hand support grip under handguard:
  //   wrist (+Z) angles cleanly back-down-left toward left shoulder
  //   fingers (-Z) curl up along the RIGHT flank (+X) of the handguard
  //   thumb (+X) rides forward along the LEFT flank (-X) toward muzzle
  const lZ = new THREE.Vector3(-0.76, -0.28, 0.58).normalize();
  const lY = new THREE.Vector3(0.18, -0.92, -0.34).normalize();
  const lX = new THREE.Vector3().crossVectors(lY, lZ).normalize();
  lY.crossVectors(lZ, lX).normalize();

  const leftBasis = new THREE.Matrix4().makeBasis(lX, lY, lZ);
  leftHandPivot.quaternion.setFromRotationMatrix(leftBasis);
  leftHandPivot.position.set(-0.050, -0.048, -0.198);
  applyHandPose(leftBuilt.fingers, poses.leftSupport);

  return {
    root,
    rightHandPivot,
    leftHandPivot,
    rightFingers: rightBuilt.fingers,
    leftFingers: leftBuilt.fingers,
    poses,
    defaults: {
      leftPos: leftHandPivot.position.clone(),
      leftQuat: leftHandPivot.quaternion.clone(),
      leftRot: leftHandPivot.rotation.clone(),
      rightPos: rightHandPivot.position.clone(),
      rightQuat: rightHandPivot.quaternion.clone(),
      rightRot: rightHandPivot.rotation.clone()
    }
  };
}
