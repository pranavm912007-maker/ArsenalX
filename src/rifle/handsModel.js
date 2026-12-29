import * as THREE from 'three';

/**
 * Generates a smooth welded BufferGeometry by lofting anatomical cross-section rings
 * along local Z, with optional anatomical vertex-color tinting (knuckle blush,
 * fingertip warmth, palm crease AO, and cooler wrist tone).
 */
function buildLoftedMesh(
  rings,
  radialSegments,
  material,
  { capStart = true, capEnd = true, uvScale = 1.0, vertexColorFn = null } = {}
) {
  const ringCount = rings.length;
  const cols = radialSegments + 1;
  const positions = [];
  const uvs = [];
  const colors = vertexColorFn ? [] : null;
  const indices = [];

  for (let i = 0; i < ringCount; i++) {
    const r = rings[i];
    const tRing = i / Math.max(1, ringCount - 1);
    const v = tRing * uvScale;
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

      if (sinT < 0 && flatB > 0) ly *= 1 - flatB * (-sinT);
      if (sinT > 0 && flatT > 0) ly *= 1 - flatT * sinT;
      if (sinT > 0 && mound > 0) {
        const ridge = Math.pow(sinT, 2) * (0.55 + 0.45 * Math.cos(cosT * Math.PI * 3.8));
        ly += ridge * mound;
      }
      if (padSides > 0) {
        const sideFactor = Math.abs(cosT) * Math.max(0, -sinT + 0.25);
        ly -= sideFactor * padSides;
      }

      positions.push(cx + lx, cy + ly, r.z);
      uvs.push(u, v);

      if (colors) {
        const [cr, cg, cb] = vertexColorFn(tRing, theta, sinT, cosT, r.z);
        colors.push(cr, cg, cb);
      }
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
    if (colors) {
      const [cr, cg, cb] = vertexColorFn(0, 0, 0, 0, first.z);
      colors.push(cr, cg, cb);
    }
    for (let j = 0; j < radialSegments; j++) {
      if (windingForward) indices.push(centerIdx, j, j + 1);
      else indices.push(centerIdx, j + 1, j);
    }
  }

  if (capEnd) {
    const last = rings[ringCount - 1];
    const base = (ringCount - 1) * cols;
    const centerIdx = positions.length / 3;
    positions.push(last.x || 0, last.y || 0, last.z);
    uvs.push(0.5, uvScale);
    if (colors) {
      const [cr, cg, cb] = vertexColorFn(1, 0, 0, 0, last.z);
      colors.push(cr, cg, cb);
    }
    for (let j = 0; j < radialSegments; j++) {
      if (windingForward) indices.push(centerIdx, base + j + 1, base + j);
      else indices.push(centerIdx, base + j, base + j + 1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  if (colors) {
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  }
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  return mesh;
}

/**
 * Natural anatomical vertex-color tint curves for human skin.
 */
function palmSkinColor(tRing, _theta, sinT) {
  // Subtle cooler undertone near forearm/wrist, warm capillary blush on dorsal knuckles, soft AO in palm hollow
  const knuckleZone = Math.max(0, tRing - 0.62) / 0.38;
  const dorsal = Math.max(0, sinT);
  const palmar = Math.max(0, -sinT);

  let r = 0.96 + knuckleZone * dorsal * 0.06 - palmar * 0.07;
  let g = 0.93 - knuckleZone * dorsal * 0.04 - palmar * 0.09;
  let b = 0.92 - knuckleZone * dorsal * 0.06 - palmar * 0.08;
  return [
    THREE.MathUtils.clamp(r, 0.72, 1.0),
    THREE.MathUtils.clamp(g, 0.70, 1.0),
    THREE.MathUtils.clamp(b, 0.68, 1.0)
  ];
}

function forearmSkinColor(tRing, _theta, sinT) {
  // Gentle cooler tone deeper near jacket cuff + soft underside darkening
  const underside = Math.max(0, -sinT) * 0.09;
  const cuffShadow = Math.max(0, (tRing - 0.32) * 0.14);
  return [
    THREE.MathUtils.clamp(0.95 - underside - cuffShadow * 0.85, 0.7, 1.0),
    THREE.MathUtils.clamp(0.92 - underside - cuffShadow * 0.95, 0.68, 1.0),
    THREE.MathUtils.clamp(0.91 - underside - cuffShadow * 0.8, 0.68, 1.0)
  ];
}

function fingerSkinColor(isDistal = false) {
  return (tRing, _theta, sinT) => {
    const dorsal = Math.max(0, sinT);
    const palmar = Math.max(0, -sinT);
    const jointBlush = Math.exp(-Math.pow((tRing - 0.08) * 5.0, 2)) * 0.05;
    const tipBlush = isDistal ? Math.pow(tRing, 1.4) * 0.06 : 0;

    return [
      THREE.MathUtils.clamp(0.96 + (jointBlush + tipBlush) * (0.4 + dorsal * 0.6) - palmar * 0.05, 0.75, 1.0),
      THREE.MathUtils.clamp(0.93 - (jointBlush + tipBlush) * 0.55 - palmar * 0.08, 0.72, 1.0),
      THREE.MathUtils.clamp(0.91 - (jointBlush + tipBlush) * 0.72 - palmar * 0.08, 0.70, 1.0)
    ];
  };
}

/**
 * Curved anatomical fingernail plate resting flush on dorsal distal fingertip.
 */
function buildFingernail(width, length, thickness, material) {
  const segW = 10;
  const segL = 10;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i <= segL; i++) {
    const v = i / segL;
    const profile = Math.sin(Math.pow(v, 0.72) * Math.PI * 0.92);
    const w = width * (0.60 + 0.40 * profile);
    const z = -v * length;
    const archY = Math.sin(v * Math.PI) * thickness * 0.42 - Math.pow(v, 2.3) * thickness * 0.82;

    for (let j = 0; j <= segW; j++) {
      const u = j / segW;
      const t = (u - 0.5) * 2;
      const x = t * w * 0.5;
      const curveY = (1 - t * t) * thickness * 1.1;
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
 * Seamless 3-phalanx articulated human finger — zero bulging ball-and-stick joints!
 * Recessed internal bridge caps eliminate any visible gap at every curl angle while
 * organic loft rings sculpt subtle natural knuckle ridges and soft palmar pads.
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
  nailMat
}) {
  const mcp = new THREE.Group();

  // Seamless recessed knuckle filler (strictly inside phalanx width!)
  const mcpBridge = new THREE.Mesh(new THREE.SphereGeometry(baseRx * 0.80, 14, 10), skinMat);
  mcpBridge.scale.set(0.95, (baseRy / baseRx) * 0.90, 0.92);
  // Fill vertex color neutral white so MeshPhysicalMaterial vertexColors renders cleanly
  const vCountM = mcpBridge.geometry.attributes.position.count;
  const colM = new Float32Array(vCountM * 3);
  for (let i = 0; i < vCountM; i++) {
    colM[i * 3] = 0.98; colM[i * 3 + 1] = 0.90; colM[i * 3 + 2] = 0.87;
  }
  mcpBridge.geometry.setAttribute('color', new THREE.BufferAttribute(colM, 3));
  mcp.add(mcpBridge);

  // Proximal phalanx (-Z direction)
  const proxRings = [
    { z: 0.008, rx: baseRx * 0.94, ry: baseRy * 0.92, flattenBottom: 0.14 },
    { z: 0.001, rx: baseRx * 1.02, ry: baseRy * 1.00, flattenBottom: 0.16 },
    { z: -proxLen * 0.28, rx: baseRx * 0.94, ry: baseRy * 0.96, flattenBottom: 0.22 },
    { z: -proxLen * 0.72, rx: baseRx * 0.89, ry: baseRy * 0.92, flattenBottom: 0.22 },
    { z: -proxLen * 0.96, rx: baseRx * 0.94, ry: baseRy * 0.94, flattenBottom: 0.16 },
    { z: -proxLen - 0.005, rx: baseRx * 0.86, ry: baseRy * 0.86, flattenBottom: 0.12 }
  ];
  mcp.add(buildLoftedMesh(proxRings, 18, skinMat, { uvScale: 0.6, vertexColorFn: fingerSkinColor(false) }));

  // PIP middle joint
  const pip = new THREE.Group();
  pip.position.set(0, 0, -proxLen);
  mcp.add(pip);

  const midRings = [
    { z: 0.006, rx: baseRx * 0.85, ry: baseRy * 0.85, flattenBottom: 0.14 },
    { z: 0.0, rx: baseRx * 0.92, ry: baseRy * 0.92, flattenBottom: 0.16 },
    { z: -midLen * 0.35, rx: baseRx * 0.84, ry: baseRy * 0.85, flattenBottom: 0.20 },
    { z: -midLen * 0.76, rx: baseRx * 0.80, ry: baseRy * 0.81, flattenBottom: 0.22 },
    { z: -midLen * 0.96, rx: baseRx * 0.83, ry: baseRy * 0.82, flattenBottom: 0.14 },
    { z: -midLen - 0.004, rx: baseRx * 0.76, ry: baseRy * 0.75, flattenBottom: 0.12 }
  ];
  pip.add(buildLoftedMesh(midRings, 18, skinMat, { uvScale: 0.5, vertexColorFn: fingerSkinColor(false) }));

  // DIP distal joint
  const dip = new THREE.Group();
  dip.position.set(0, 0, -midLen);
  pip.add(dip);

  const distRings = [
    { z: 0.005, rx: baseRx * 0.76, ry: baseRy * 0.75, flattenBottom: 0.14 },
    { z: 0.0, rx: baseRx * 0.81, ry: baseRy * 0.80, flattenBottom: 0.18 },
    { z: -distLen * 0.42, rx: baseRx * 0.78, ry: baseRy * 0.76, y: -0.0005, flattenBottom: 0.28, flattenTop: 0.24 },
    { z: -distLen * 0.78, rx: baseRx * 0.64, ry: baseRy * 0.63, y: -0.0004, flattenTop: 0.22 },
    { z: -distLen * 0.95, rx: baseRx * 0.35, ry: baseRy * 0.36, y: 0 },
    { z: -distLen, rx: 0.0008, ry: 0.0008, y: 0 }
  ];
  dip.add(buildLoftedMesh(distRings, 18, skinMat, { capEnd: false, uvScale: 0.4, vertexColorFn: fingerSkinColor(true) }));

  // Properly shaped curved fingernail on dorsal distal nail bed
  const nail = buildFingernail(nailWidth, nailLen, 0.0015, nailMat);
  nail.position.set(0, baseRy * 0.57, -distLen * 0.16);
  dip.add(nail);

  return { mcp, pip, dip };
}

/**
 * Helper to create a neutral vertex-colored sphere so vertexColors materials never render black.
 */
function addSolidSkinColor(mesh, r = 0.95, g = 0.92, b = 0.90) {
  const count = mesh.geometry.attributes.position.count;
  const arr = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    arr[i * 3] = r;
    arr[i * 3 + 1] = g;
    arr[i * 3 + 2] = b;
  }
  mesh.geometry.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return mesh;
}

/**
 * Builds one seamless anatomical human hand + forearm with vertex-color tonal variation.
 * Local coordinates:
 *   -Z = toward fingertips, +Z = toward wrist/forearm
 *   +Y = dorsal (back of hand, fingernails), -Y = palmar (palm, pads)
 *   handedness = +1 (LEFT hand: thumb +X), handedness = -1 (RIGHT hand: thumb -X)
 */
function buildHumanHand(handedness, materials) {
  const { humanSkin, fingernail, sleeveFabric } = materials;

  const root = new THREE.Group();
  root.name = handedness > 0 ? 'LeftHumanHand' : 'RightHumanHand';
  const thumbDir = handedness;

  // Seamless palm lofted smoothly into wrist heel (no step seam!)
  const palmRings = [
    { z: 0.044, x: 0, y: -0.001, rx: 0.0292, ry: 0.0210, flattenBottom: 0.06 },
    { z: 0.018, x: 0, y: -0.001, rx: 0.0274, ry: 0.0190, flattenBottom: 0.10 },
    { z: -0.006, x: thumbDir * 0.003, y: -0.002, rx: 0.0322, ry: 0.0186, flattenBottom: 0.14, padSides: 0.0026 },
    { z: -0.034, x: thumbDir * 0.004, y: -0.001, rx: 0.0388, ry: 0.0168, flattenBottom: 0.18, padSides: 0.0034, moundTop: 0.0010 },
    { z: -0.064, x: thumbDir * 0.0015, y: 0.0, rx: 0.0412, ry: 0.0155, flattenBottom: 0.22, moundTop: 0.0020 },
    { z: -0.088, x: 0, y: -0.001, rx: 0.0402, ry: 0.0135, flattenBottom: 0.24, moundTop: 0.0028 },
    { z: -0.098, x: 0, y: -0.002, rx: 0.0335, ry: 0.009, flattenBottom: 0.2 }
  ];
  root.add(buildLoftedMesh(palmRings, 32, humanSkin, { uvScale: 1.4, vertexColorFn: palmSkinColor }));

  // Smooth fleshy thenar eminence merging thumb seamlessly into palm
  const thenarGeo = new THREE.SphereGeometry(0.018, 18, 12);
  thenarGeo.scale(0.84, 0.70, 1.46);
  const thenar = addSolidSkinColor(new THREE.Mesh(thenarGeo, humanSkin), 0.94, 0.90, 0.88);
  thenar.position.set(thumbDir * 0.022, -0.006, -0.026);
  thenar.rotation.y = -thumbDir * 0.34;
  root.add(thenar);

  // Subtle dorsal extensor tendons flowing toward knuckles
  const tendonXs = [thumbDir * 0.025, thumbDir * 0.009, -thumbDir * 0.009, -thumbDir * 0.026];
  for (let i = 0; i < 4; i++) {
    const tCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(tendonXs[i] * 0.55, 0.0152, 0.008),
      new THREE.Vector3(tendonXs[i] * 0.85, 0.0158, -0.042),
      new THREE.Vector3(tendonXs[i], 0.0138, -0.086)
    ]);
    const tGeo = new THREE.TubeGeometry(tCurve, 12, 0.002, 8, false);
    const tendon = addSolidSkinColor(new THREE.Mesh(tGeo, humanSkin), 0.98, 0.91, 0.88);
    root.add(tendon);
  }

  // High-segment seamless forearm overlapping wrist smoothly
  const forearmRings = [
    { z: -0.010, x: 0, y: -0.001, rx: 0.0268, ry: 0.0186 },
    { z: 0.018, x: 0, y: -0.001, rx: 0.0274, ry: 0.0190 },
    { z: 0.068, x: 0, y: -0.002, rx: 0.0310, ry: 0.0228 },
    { z: 0.145, x: -thumbDir * 0.002, y: -0.003, rx: 0.0365, ry: 0.0294 },
    { z: 0.255, x: -thumbDir * 0.004, y: -0.005, rx: 0.0415, ry: 0.0352 },
    { z: 0.440, x: -thumbDir * 0.006, y: -0.006, rx: 0.0445, ry: 0.0394 }
  ];
  root.add(buildLoftedMesh(forearmRings, 32, humanSkin, { uvScale: 2.2, vertexColorFn: forearmSkinColor }));

  // Rolled slate sleeve cuff cleanly wrapping the forearm far back
  const sleeveRings = [
    { z: 0.195, x: -thumbDir * 0.003, y: -0.004, rx: 0.0422, ry: 0.0358 },
    { z: 0.212, x: -thumbDir * 0.003, y: -0.004, rx: 0.0462, ry: 0.0396 },
    { z: 0.340, x: -thumbDir * 0.005, y: -0.005, rx: 0.0494, ry: 0.0432 },
    { z: 0.560, x: -thumbDir * 0.008, y: -0.006, rx: 0.0524, ry: 0.0462 }
  ];
  root.add(buildLoftedMesh(sleeveRings, 32, sleeveFabric, { uvScale: 2.6 }));

  // 4 Articulated 3-phalanx fingers
  const fingerSpecs = {
    index: {
      pos: [thumbDir * 0.0275, -0.001, -0.090],
      splay: -thumbDir * 0.045,
      proxLen: 0.038, midLen: 0.025, distLen: 0.022,
      baseRx: 0.0093, baseRy: 0.0089,
      nailWidth: 0.0110, nailLen: 0.0126
    },
    middle: {
      pos: [thumbDir * 0.0095, 0.001, -0.094],
      splay: 0.0,
      proxLen: 0.042, midLen: 0.028, distLen: 0.023,
      baseRx: 0.0096, baseRy: 0.0092,
      nailWidth: 0.0114, nailLen: 0.0132
    },
    ring: {
      pos: [-thumbDir * 0.0095, 0.000, -0.090],
      splay: thumbDir * 0.04,
      proxLen: 0.039, midLen: 0.026, distLen: 0.022,
      baseRx: 0.0091, baseRy: 0.0087,
      nailWidth: 0.0106, nailLen: 0.0124
    },
    pinky: {
      pos: [-thumbDir * 0.0275, -0.0025, -0.082],
      splay: thumbDir * 0.095,
      proxLen: 0.031, midLen: 0.020, distLen: 0.018,
      baseRx: 0.0079, baseRy: 0.0076,
      nailWidth: 0.0090, nailLen: 0.0102
    }
  };

  const fingers = {};
  for (const [name, spec] of Object.entries(fingerSpecs)) {
    const f = buildArticulatedFinger({ ...spec, skinMat: humanSkin, nailMat: fingernail });
    f.mcp.position.set(spec.pos[0], spec.pos[1], spec.pos[2]);
    f.mcp.rotation.y = spec.splay;
    root.add(f.mcp);
    fingers[name] = f;
  }

  // Opposable articulated thumb (smooth overlapped lofts, zero bulging spheres!)
  const thumbCmc = new THREE.Group();
  thumbCmc.position.set(thumbDir * 0.027, -0.008, -0.030);
  thumbCmc.rotation.order = 'YXZ';
  thumbCmc.rotation.y = -thumbDir * 0.62;
  thumbCmc.rotation.x = -0.18;
  thumbCmc.rotation.z = thumbDir * 0.52;
  root.add(thumbCmc);

  const thumbMeta = buildLoftedMesh(
    [
      { z: 0.006, rx: 0.0132, ry: 0.0122 },
      { z: -0.018, rx: 0.0120, ry: 0.0112 },
      { z: -0.039, rx: 0.0110, ry: 0.0104 }
    ],
    18,
    humanSkin,
    { uvScale: 0.55, vertexColorFn: fingerSkinColor(false) }
  );
  thumbCmc.add(thumbMeta);

  const thumbMcp = new THREE.Group();
  thumbMcp.position.set(0, 0, -0.034);
  thumbCmc.add(thumbMcp);

  const thumbProx = buildLoftedMesh(
    [
      { z: 0.006, rx: 0.0104, ry: 0.0098, flattenBottom: 0.14 },
      { z: 0.0, rx: 0.0110, ry: 0.0103, flattenBottom: 0.16 },
      { z: -0.018, rx: 0.0100, ry: 0.0095, flattenBottom: 0.2 },
      { z: -0.034, rx: 0.0096, ry: 0.0089, flattenBottom: 0.14 }
    ],
    18,
    humanSkin,
    { uvScale: 0.5, vertexColorFn: fingerSkinColor(false) }
  );
  thumbMcp.add(thumbProx);

  const thumbIp = new THREE.Group();
  thumbIp.position.set(0, 0, -0.030);
  thumbMcp.add(thumbIp);

  const thumbDist = buildLoftedMesh(
    [
      { z: 0.005, rx: 0.0094, ry: 0.0089, flattenBottom: 0.16 },
      { z: -0.013, rx: 0.0093, ry: 0.0085, y: -0.0005, flattenBottom: 0.26, flattenTop: 0.24 },
      { z: -0.023, rx: 0.0073, ry: 0.0069, y: -0.0003, flattenTop: 0.22 },
      { z: -0.029, rx: 0.0038, ry: 0.0040 },
      { z: -0.031, rx: 0.0008, ry: 0.0008 }
    ],
    18,
    humanSkin,
    { capEnd: false, uvScale: 0.45, vertexColorFn: fingerSkinColor(true) }
  );
  thumbIp.add(thumbDist);

  const thumbNail = buildFingernail(0.0136, 0.0145, 0.0017, fingernail);
  thumbNail.position.set(0, 0.0066, -0.005);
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
 * Builds both seamless vertex-shaded anatomical human hands pre-posed onto the AK rifle.
 */
export function buildFirstPersonHands(materials) {
  const root = new THREE.Group();
  root.name = 'FirstPersonHumanHands';

  const poses = {
    rightGrip: {
      thumb: [-0.46, 0.24, 0.16],
      index: [0.24, 0.36, 0.30],
      middle: [1.14, 1.24, 0.76],
      ring: [1.18, 1.28, 0.80],
      pinky: [1.20, 1.28, 0.78]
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

  // RIGHT HAND wrapped tightly around pistol grip
  const rightBuilt = buildHumanHand(-1, materials);
  const rightHandPivot = new THREE.Group();
  rightHandPivot.name = 'RightHandPivot';
  rightHandPivot.add(rightBuilt.root);
  root.add(rightHandPivot);

  rightHandPivot.position.set(0.029, -0.070, 0.172);
  rightHandPivot.rotation.order = 'YXZ';
  rightHandPivot.rotation.set(-0.26, 0.12, -Math.PI / 2 + 0.22);
  applyHandPose(rightBuilt.fingers, poses.rightGrip);

  // LEFT HAND supporting underneath the lower polymer handguard
  const leftBuilt = buildHumanHand(+1, materials);
  const leftHandPivot = new THREE.Group();
  leftHandPivot.name = 'LeftHandPivot';
  leftHandPivot.add(leftBuilt.root);
  root.add(leftHandPivot);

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
