import * as THREE from 'three';

function hash(n) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function heightToNormal(heightCanvas, strength = 1.6) {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const src = heightCanvas.getContext('2d').getImageData(0, 0, w, h).data;
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const ctx = out.getContext('2d');
  const img = ctx.createImageData(w, h);
  const dst = img.data;

  const sample = (x, y) => {
    const cx = ((x % w) + w) % w;
    const cy = ((y % h) + h) % h;
    return src[(cy * w + cx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dX =
        (sample(x + 1, y - 1) + 2 * sample(x + 1, y) + sample(x + 1, y + 1) -
          (sample(x - 1, y - 1) + 2 * sample(x - 1, y) + sample(x - 1, y + 1))) *
        strength;
      const dY =
        (sample(x - 1, y + 1) + 2 * sample(x, y + 1) + sample(x + 1, y + 1) -
          (sample(x - 1, y - 1) + 2 * sample(x, y - 1) + sample(x + 1, y - 1))) *
        strength;
      const inv = 1 / Math.sqrt(dX * dX + dY * dY + 1);
      const i = (y * w + x) * 4;
      dst[i] = Math.round(((-dX * inv) * 0.5 + 0.5) * 255);
      dst[i + 1] = Math.round(((-dY * inv) * 0.5 + 0.5) * 255);
      dst[i + 2] = Math.round((inv * 0.5 + 0.5) * 255);
      dst[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return out;
}

function makeTex(canvas, { repeatX = 1, repeatY = 1, isColor = false } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates clean poured concrete PBR maps with subtle aggregate grain & expansion seams.
 */
export function createConcreteMaps({
  baseR = 148,
  baseG = 152,
  baseB = 156,
  repeatX = 4,
  repeatY = 6,
  withSeams = true,
  seed = 1
} = {}) {
  const size = 512;
  const aC = document.createElement('canvas');
  aC.width = aC.height = size;
  const aCtx = aC.getContext('2d');

  const hC = document.createElement('canvas');
  hC.width = hC.height = size;
  const hCtx = hC.getContext('2d');

  aCtx.fillStyle = `rgb(${baseR},${baseG},${baseB})`;
  aCtx.fillRect(0, 0, size, size);
  hCtx.fillStyle = 'rgb(128,128,128)';
  hCtx.fillRect(0, 0, size, size);

  // Subtle broad tonal patches
  for (let i = 0; i < 65; i++) {
    const x = hash(i * 3.1 + seed) * size;
    const y = hash(i * 5.3 + seed * 2) * size;
    const rad = 28 + hash(i * 7.7) * 90;
    const dark = hash(i * 9.9 + seed) > 0.45;
    const g = aCtx.createRadialGradient(x, y, 2, x, y, rad);
    g.addColorStop(0, dark ? 'rgba(85,90,96,0.09)' : 'rgba(205,208,212,0.08)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    aCtx.fillStyle = g;
    aCtx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }

  // Fine mineral aggregate speckles
  for (let i = 0; i < 12000; i++) {
    const x = hash(i * 2.13 + seed) * size;
    const y = hash(i * 4.79 + seed) * size;
    const r = 0.8 + hash(i * 6.31) * 1.9;
    const dark = hash(i * 8.17) > 0.5;
    aCtx.fillStyle = dark ? 'rgba(80,84,88,0.16)' : 'rgba(200,204,208,0.14)';
    aCtx.fillRect(x, y, r, r);
    hCtx.fillStyle = dark ? 'rgba(92,92,92,0.28)' : 'rgba(164,164,164,0.28)';
    hCtx.fillRect(x, y, r, r);
  }

  // Expansion joint grid lines
  if (withSeams) {
    aCtx.strokeStyle = 'rgba(72,76,82,0.34)';
    aCtx.lineWidth = 3;
    hCtx.strokeStyle = 'rgba(42,42,42,0.75)';
    hCtx.lineWidth = 4;

    aCtx.strokeRect(1.5, 1.5, size - 3, size - 3);
    hCtx.strokeRect(1.5, 1.5, size - 3, size - 3);

    aCtx.beginPath();
    aCtx.moveTo(size / 2, 0);
    aCtx.lineTo(size / 2, size);
    aCtx.moveTo(0, size / 2);
    aCtx.lineTo(size, size / 2);
    aCtx.stroke();

    hCtx.beginPath();
    hCtx.moveTo(size / 2, 0);
    hCtx.lineTo(size / 2, size);
    hCtx.moveTo(0, size / 2);
    hCtx.lineTo(size, size / 2);
    hCtx.stroke();
  }

  const nC = heightToNormal(hC, 1.35);
  return {
    map: makeTex(aC, { repeatX, repeatY, isColor: true }),
    normalMap: makeTex(nC, { repeatX, repeatY })
  };
}

/**
 * Generates crisp painted caution hazard stripe texture for backstop & curbs.
 */
export function createHazardStripeTexture(repeatX = 12) {
  const w = 256;
  const h = 64;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#333840';
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = '#d49a38';
  for (let x = -h; x < w + h; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, h);
    ctx.lineTo(x + 28, h);
    ctx.lineTo(x + 28 + h, 0);
    ctx.lineTo(x + h, 0);
    ctx.closePath();
    ctx.fill();
  }

  return makeTex(c, { repeatX, repeatY: 1, isColor: true });
}

/**
 * Generates clean painted shooting range target board texture with crisp rings & bullseye.
 */
export function createTargetBoardTexture(label = '10M') {
  const w = 512;
  const h = 640;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');

  // Off-white heavy target cardstock background
  ctx.fillStyle = '#eceae2';
  ctx.fillRect(0, 0, w, h);

  // Subtle dark border
  ctx.strokeStyle = '#2c3138';
  ctx.lineWidth = 14;
  ctx.strokeRect(18, 18, w - 36, h - 36);

  // Top lane label
  ctx.fillStyle = '#262b32';
  ctx.font = '700 34px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(label, w / 2, 74);

  // Concentric scoring rings
  const cx = w / 2;
  const cy = h * 0.56;
  const rings = [
    { r: 196, fill: '#2c323a', stroke: '#eceae2' },
    { r: 146, fill: '#3c434d', stroke: '#eceae2' },
    { r: 98, fill: '#eceae2', stroke: '#2c323a' },
    { r: 54, fill: '#e07a32', stroke: '#2c323a' },
    { r: 22, fill: '#f2c14e', stroke: '#8f3a14' }
  ];

  for (const ring of rings) {
    ctx.beginPath();
    ctx.arc(cx, cy, ring.r, 0, Math.PI * 2);
    ctx.fillStyle = ring.fill;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = ring.stroke;
    ctx.stroke();
  }

  // Crisp subtle crosshair ticks across target
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx - 210, cy);
  ctx.lineTo(cx - 32, cy);
  ctx.moveTo(cx + 32, cy);
  ctx.lineTo(cx + 210, cy);
  ctx.moveTo(cx, cy - 210);
  ctx.lineTo(cx, cy - 32);
  ctx.moveTo(cx, cy + 32);
  ctx.lineTo(cx, cy + 210);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Generates crisp distance marker stencil decal for concrete floor (e.g. "10M", "15M").
 */
export function createFloorLabelTexture(text) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 96;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 256, 96);

  ctx.fillStyle = 'rgba(232, 236, 240, 0.72)';
  ctx.font = '800 54px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 48);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Generates subtle painted crate wood/steel texture for side props.
 */
export function createCrateTexture() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#4e5848';
  ctx.fillRect(0, 0, size, size);

  // Subtle horizontal plank bands
  ctx.fillStyle = 'rgba(30,36,28,0.28)';
  for (let y = 0; y < size; y += 42) {
    ctx.fillRect(0, y, size, 3);
  }

  // Outer frame border
  ctx.strokeStyle = '#333b2f';
  ctx.lineWidth = 22;
  ctx.strokeRect(11, 11, size - 22, size - 22);

  // Diagonal brace
  ctx.beginPath();
  ctx.moveTo(22, 22);
  ctx.lineTo(size - 22, size - 22);
  ctx.strokeStyle = 'rgba(42,48,38,0.65)';
  ctx.lineWidth = 14;
  ctx.stroke();

  return makeTex(c, { repeatX: 1, repeatY: 1, isColor: true });
}
