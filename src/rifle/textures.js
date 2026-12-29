import * as THREE from 'three';

function hash(n) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

/**
 * Generates a tileable smooth value-noise array for organic micro-surface breakup.
 */
function buildTileableNoise(size, seedOffset = 0) {
  const data = new Float32Array(size * size);
  for (let i = 0; i < data.length; i++) {
    data[i] = hash(i + seedOffset * 913.7);
  }
  return data;
}

/**
 * Converts a grayscale heightfield canvas into a crisp tangent-space Normal Map using Sobel filtering.
 */
function heightCanvasToNormalCanvas(heightCanvas, strength = 2.0) {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const hCtx = heightCanvas.getContext('2d');
  const src = hCtx.getImageData(0, 0, w, h).data;

  const nCanvas = document.createElement('canvas');
  nCanvas.width = w;
  nCanvas.height = h;
  const nCtx = nCanvas.getContext('2d');
  const dstImg = nCtx.createImageData(w, h);
  const dst = dstImg.data;

  const sample = (x, y) => {
    const cx = ((x % w) + w) % w;
    const cy = ((y % h) + h) % h;
    return src[(cy * w + cx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dX = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dY = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const invLen = 1 / Math.sqrt(dX * dX + dY * dY + 1);

      const idx = (y * w + x) * 4;
      dst[idx] = Math.round(((-dX * invLen) * 0.5 + 0.5) * 255);
      dst[idx + 1] = Math.round(((-dY * invLen) * 0.5 + 0.5) * 255);
      dst[idx + 2] = Math.round((invLen * 0.5 + 0.5) * 255);
      dst[idx + 3] = 255;
    }
  }

  nCtx.putImageData(dstImg, 0, 0);
  return nCanvas;
}

function configureTexture(canvas, { repeatX = 1, repeatY = 1, isColor = false, anisotropy = 8 } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates high-resolution brushed / parkerized / anodized metal PBR map set
 * with Sobel-derived tangent-space normalMap, roughnessMap, and subtle handling wear.
 */
function createMetalMapSet({
  size = 512,
  baseR = 62,
  baseG = 68,
  baseB = 76,
  brushMode = 'linear', // 'linear' | 'bead'
  scratchStrength = 1.0,
  normalStrength = 1.35,
  roughBase = 112,
  roughSpread = 48,
  oilMottle = 0.09,
  repeatX = 1,
  repeatY = 1,
  seed = 1
} = {}) {
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const aCtx = albedoCanvas.getContext('2d');

  const heightCanvas = document.createElement('canvas');
  heightCanvas.width = size;
  heightCanvas.height = size;
  const hCtx = heightCanvas.getContext('2d');

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d');

  aCtx.fillStyle = `rgb(${baseR}, ${baseG}, ${baseB})`;
  aCtx.fillRect(0, 0, size, size);

  hCtx.fillStyle = 'rgb(128,128,128)';
  hCtx.fillRect(0, 0, size, size);

  rCtx.fillStyle = `rgb(${roughBase},${roughBase},${roughBase})`;
  rCtx.fillRect(0, 0, size, size);

  // Subtle broad oil/finish variation patches (prevents flat CGI look)
  for (let i = 0; i < 64; i++) {
    const x = hash(i * 3.17 + seed * 11) * size;
    const y = hash(i * 5.43 + seed * 19) * size;
    const rad = 28 + hash(i * 7.89 + seed * 23) * 90;
    const bright = hash(i * 9.13 + seed) > 0.48;

    const gradA = aCtx.createRadialGradient(x, y, 2, x, y, rad);
    gradA.addColorStop(0, bright ? `rgba(170,180,196,${oilMottle * 0.55})` : `rgba(12,15,20,${oilMottle})`);
    gradA.addColorStop(1, 'rgba(0,0,0,0)');
    aCtx.fillStyle = gradA;
    aCtx.fillRect(x - rad, y - rad, rad * 2, rad * 2);

    const gradR = rCtx.createRadialGradient(x, y, 2, x, y, rad);
    const rv = bright
      ? Math.max(20, roughBase - roughSpread * 0.7)
      : Math.min(245, roughBase + roughSpread * 0.7);
    gradR.addColorStop(0, `rgba(${rv},${rv},${rv},0.34)`);
    gradR.addColorStop(1, 'rgba(0,0,0,0)');
    rCtx.fillStyle = gradR;
    rCtx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }

  if (brushMode === 'linear') {
    // Crisp directional milled/brushed striations + subtle handling micro-scratches
    const count = 1900;
    for (let i = 0; i < count; i++) {
      const y = hash(i * 1.13 + seed * 3) * size;
      const x = hash(i * 2.71 + seed * 7) * size;
      const len = 36 + hash(i * 3.91 + seed * 5) * 280;
      const delta = (hash(i * 5.37 + seed) - 0.5) * 26 * scratchStrength;
      const alpha = 0.08 + hash(i * 7.11 + seed) * 0.16;

      const ar = Math.max(8, Math.min(255, Math.round(baseR + delta)));
      const ag = Math.max(8, Math.min(255, Math.round(baseG + delta)));
      const ab = Math.max(8, Math.min(255, Math.round(baseB + delta)));
      aCtx.strokeStyle = `rgba(${ar},${ag},${ab},${alpha})`;
      aCtx.lineWidth = hash(i * 4.41) > 0.85 ? 1.5 : 1;
      aCtx.beginPath();
      aCtx.moveTo(x, y);
      aCtx.lineTo(x + len, y);
      aCtx.stroke();

      const hv = Math.max(0, Math.min(255, Math.round(128 + delta * 2.1)));
      hCtx.strokeStyle = `rgba(${hv},${hv},${hv},${alpha * 1.35})`;
      hCtx.beginPath();
      hCtx.moveTo(x, y);
      hCtx.lineTo(x + len, y);
      hCtx.stroke();

      const rv = Math.max(18, Math.min(245, Math.round(roughBase - delta * 1.8)));
      rCtx.strokeStyle = `rgba(${rv},${rv},${rv},${alpha * 1.15})`;
      rCtx.beginPath();
      rCtx.moveTo(x, y);
      rCtx.lineTo(x + len, y);
      rCtx.stroke();
    }

    // Sparse delicate metallic wear hairline ticks
    for (let i = 0; i < 42; i++) {
      const x = hash(i * 19.3 + seed * 13) * size;
      const y = hash(i * 23.7 + seed * 17) * size;
      const len = 8 + hash(i * 29.1) * 34;
      const ang = (hash(i * 31.7) - 0.5) * 0.65;
      const dx = Math.cos(ang) * len;
      const dy = Math.sin(ang) * len;

      aCtx.strokeStyle = 'rgba(185,194,208,0.16)';
      aCtx.lineWidth = 0.8;
      aCtx.beginPath();
      aCtx.moveTo(x, y);
      aCtx.lineTo(x + dx, y + dy);
      aCtx.stroke();

      rCtx.strokeStyle = 'rgba(56,56,56,0.32)';
      rCtx.beginPath();
      rCtx.moveTo(x, y);
      rCtx.lineTo(x + dx, y + dy);
      rCtx.stroke();

      hCtx.strokeStyle = 'rgba(84,84,84,0.45)';
      hCtx.beginPath();
      hCtx.moveTo(x, y);
      hCtx.lineTo(x + dx, y + dy);
      hCtx.stroke();
    }
  } else {
    // Bead-blasted / parkerized crystalline micro-grain
    const hImg = hCtx.getImageData(0, 0, size, size);
    const aImg = aCtx.getImageData(0, 0, size, size);
    const rImg = rCtx.getImageData(0, 0, size, size);
    const noise = buildTileableNoise(size, seed * 7.3);

    for (let i = 0; i < size * size; i++) {
      const n = noise[i] - 0.5;
      const idx = i * 4;
      const grain = n * 24 * scratchStrength;
      aImg.data[idx] = Math.max(6, Math.min(255, aImg.data[idx] + grain * 0.45));
      aImg.data[idx + 1] = Math.max(6, Math.min(255, aImg.data[idx + 1] + grain * 0.45));
      aImg.data[idx + 2] = Math.max(6, Math.min(255, aImg.data[idx + 2] + grain * 0.48));

      const hv = Math.max(0, Math.min(255, 128 + grain * 2.8));
      hImg.data[idx] = hv;
      hImg.data[idx + 1] = hv;
      hImg.data[idx + 2] = hv;

      const rv = Math.max(24, Math.min(248, rImg.data[idx] + grain * 1.1));
      rImg.data[idx] = rv;
      rImg.data[idx + 1] = rv;
      rImg.data[idx + 2] = rv;
    }
    hCtx.putImageData(hImg, 0, 0);
    aCtx.putImageData(aImg, 0, 0);
    rCtx.putImageData(rImg, 0, 0);
  }

  const normalCanvas = heightCanvasToNormalCanvas(heightCanvas, normalStrength);

  return {
    map: configureTexture(albedoCanvas, { repeatX, repeatY, isColor: true }),
    normalMap: configureTexture(normalCanvas, { repeatX, repeatY }),
    roughnessMap: configureTexture(roughCanvas, { repeatX, repeatY })
  };
}

/**
 * Generates high-resolution molded glass-filled matte polymer OR aggressive stippled grip maps.
 */
function createPolymerMapSet({
  size = 512,
  baseR = 39,
  baseG = 41,
  baseB = 45,
  mode = 'pebble', // 'pebble' | 'stipple'
  normalStrength = 2.0,
  roughBase = 204,
  repeatX = 2,
  repeatY = 2,
  seed = 3
} = {}) {
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const aCtx = albedoCanvas.getContext('2d');

  const heightCanvas = document.createElement('canvas');
  heightCanvas.width = size;
  heightCanvas.height = size;
  const hCtx = heightCanvas.getContext('2d');

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d');

  aCtx.fillStyle = `rgb(${baseR},${baseG},${baseB})`;
  aCtx.fillRect(0, 0, size, size);

  hCtx.fillStyle = 'rgb(120,120,120)';
  hCtx.fillRect(0, 0, size, size);

  rCtx.fillStyle = `rgb(${roughBase},${roughBase},${roughBase})`;
  rCtx.fillRect(0, 0, size, size);

  // Subtle broad mold-sheen variation so polymer feels real, not CGI flat
  for (let i = 0; i < 40; i++) {
    const x = hash(i * 4.7 + seed * 3) * size;
    const y = hash(i * 6.9 + seed * 5) * size;
    const rad = 32 + hash(i * 8.1) * 78;
    const bright = hash(i * 10.3) > 0.5;
    const g = aCtx.createRadialGradient(x, y, 2, x, y, rad);
    g.addColorStop(0, bright ? 'rgba(92,94,98,0.09)' : 'rgba(10,11,13,0.12)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    aCtx.fillStyle = g;
    aCtx.fillRect(x - rad, y - rad, rad * 2, rad * 2);

    const gr = rCtx.createRadialGradient(x, y, 2, x, y, rad);
    gr.addColorStop(0, bright ? 'rgba(172,172,172,0.22)' : 'rgba(232,232,232,0.22)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    rCtx.fillStyle = gr;
    rCtx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }

  if (mode === 'pebble') {
    // Glass-filled nylon fine molded pebble texture
    const count = 18000;
    for (let i = 0; i < count; i++) {
      const x = hash(i * 2.13 + seed) * size;
      const y = hash(i * 4.79 + seed * 3) * size;
      const rad = 0.8 + hash(i * 6.41) * 1.9;
      const high = hash(i * 8.93) > 0.44;

      aCtx.fillStyle = high
        ? `rgba(${baseR + 18},${baseG + 18},${baseB + 20},0.22)`
        : `rgba(${Math.max(5, baseR - 12)},${Math.max(5, baseG - 12)},${Math.max(5, baseB - 12)},0.25)`;
      aCtx.fillRect(x, y, rad, rad);

      hCtx.fillStyle = high ? 'rgba(182,182,182,0.42)' : 'rgba(66,66,66,0.42)';
      hCtx.fillRect(x, y, rad, rad);

      rCtx.fillStyle = high ? 'rgba(178,178,178,0.24)' : 'rgba(234,234,234,0.24)';
      rCtx.fillRect(x, y, rad, rad);
    }
  } else {
    // Crisp aggressive diamond/stipple grip texture for pistol grip panels & buttpad
    const step = 6;
    for (let y = 0; y < size; y += step) {
      for (let x = 0; x < size; x += step) {
        const jx = (hash(x * 1.3 + y * 7.1) - 0.5) * 1.4;
        const jy = (hash(x * 3.7 + y * 2.9) - 0.5) * 1.4;
        const px = x + ((y / step) % 2) * (step * 0.5) + jx;
        const py = y + jy;
        const r = step * 0.34;

        hCtx.fillStyle = 'rgba(235,235,235,0.85)';
        hCtx.beginPath();
        hCtx.arc(px, py, r, 0, Math.PI * 2);
        hCtx.fill();

        aCtx.fillStyle = 'rgba(62,64,68,0.22)';
        aCtx.beginPath();
        aCtx.arc(px, py, r * 0.85, 0, Math.PI * 2);
        aCtx.fill();

        rCtx.fillStyle = 'rgba(198,198,198,0.35)';
        rCtx.beginPath();
        rCtx.arc(px, py, r, 0, Math.PI * 2);
        rCtx.fill();
      }
    }
  }

  const normalCanvas = heightCanvasToNormalCanvas(heightCanvas, normalStrength);

  return {
    map: configureTexture(albedoCanvas, { repeatX, repeatY, isColor: true }),
    normalMap: configureTexture(normalCanvas, { repeatX, repeatY }),
    roughnessMap: configureTexture(roughCanvas, { repeatX, repeatY })
  };
}

/**
 * Generates woven ripstop fabric maps with crisp normal relief for tactical gloves & sleeves.
 */
function createGloveMapSet() {
  const size = 256;
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const aCtx = albedoCanvas.getContext('2d');

  const heightCanvas = document.createElement('canvas');
  heightCanvas.width = size;
  heightCanvas.height = size;
  const hCtx = heightCanvas.getContext('2d');

  aCtx.fillStyle = '#25292f';
  aCtx.fillRect(0, 0, size, size);
  hCtx.fillStyle = '#686868';
  hCtx.fillRect(0, 0, size, size);

  const step = 6;
  for (let y = 0; y < size; y += step) {
    for (let x = 0; x < size; x += step) {
      const alt = ((x / step) + (y / step)) % 2 === 0;
      aCtx.fillStyle = alt ? 'rgba(54,59,66,0.5)' : 'rgba(26,29,34,0.5)';
      aCtx.fillRect(x, y, step - 1, step - 1);

      hCtx.fillStyle = alt ? 'rgba(192,192,192,0.75)' : 'rgba(84,84,84,0.75)';
      hCtx.fillRect(x, y, step - 1, step - 1);
    }
  }

  // Ripstop grid reinforcement threads
  aCtx.strokeStyle = 'rgba(72,78,88,0.42)';
  aCtx.lineWidth = 1.5;
  hCtx.strokeStyle = 'rgba(235,235,235,0.65)';
  hCtx.lineWidth = 1.5;
  for (let i = 0; i < size; i += 32) {
    aCtx.beginPath();
    aCtx.moveTo(i, 0);
    aCtx.lineTo(i, size);
    aCtx.stroke();
    aCtx.beginPath();
    aCtx.moveTo(0, i);
    aCtx.lineTo(size, i);
    aCtx.stroke();

    hCtx.beginPath();
    hCtx.moveTo(i, 0);
    hCtx.lineTo(i, size);
    hCtx.stroke();
    hCtx.beginPath();
    hCtx.moveTo(0, i);
    hCtx.lineTo(size, i);
    hCtx.stroke();
  }

  const normalCanvas = heightCanvasToNormalCanvas(heightCanvas, 1.8);
  return {
    map: configureTexture(albedoCanvas, { repeatX: 3, repeatY: 3, isColor: true }),
    normalMap: configureTexture(normalCanvas, { repeatX: 3, repeatY: 3 })
  };
}

/**
 * Generates high-resolution realistic human skin PBR maps (albedo, normal, roughness).
 * Includes fine epidermal pores, subtle vascular blush variation, and delicate crease relief.
 */
function createHumanSkinMapSet({ size = 512, seed = 41 } = {}) {
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const aCtx = albedoCanvas.getContext('2d');

  const heightCanvas = document.createElement('canvas');
  heightCanvas.width = size;
  heightCanvas.height = size;
  const hCtx = heightCanvas.getContext('2d');

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d');

  // Balanced natural warm-neutral human skin base (reads lifelike under neutral lighting)
  aCtx.fillStyle = 'rgb(202, 152, 122)';
  aCtx.fillRect(0, 0, size, size);

  hCtx.fillStyle = 'rgb(128, 128, 128)';
  hCtx.fillRect(0, 0, size, size);

  // Moderate skin roughness (never glossy plastic or chalky clay)
  rCtx.fillStyle = 'rgb(172, 172, 172)';
  rCtx.fillRect(0, 0, size, size);

  // Subtle vascular / melanin tonal mottling (warm rosy + cool olive-beige undertones)
  for (let i = 0; i < 120; i++) {
    const x = hash(i * 3.1 + seed) * size;
    const y = hash(i * 5.7 + seed * 3) * size;
    const rad = 24 + hash(i * 7.9 + seed * 5) * 68;
    const pick = hash(i * 9.3 + seed);

    let color;
    if (pick < 0.36) {
      color = 'rgba(214, 134, 114, 0.085)';
    } else if (pick < 0.72) {
      color = 'rgba(176, 124, 98, 0.075)';
    } else {
      color = 'rgba(216, 178, 148, 0.065)';
    }

    const g = aCtx.createRadialGradient(x, y, 2, x, y, rad);
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    aCtx.fillStyle = g;
    aCtx.fillRect(x - rad, y - rad, rad * 2, rad * 2);

    const gr = rCtx.createRadialGradient(x, y, 2, x, y, rad);
    const rv = pick < 0.36 ? 148 : 196;
    gr.addColorStop(0, `rgba(${rv},${rv},${rv},0.24)`);
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    rCtx.fillStyle = gr;
    rCtx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }

  // Ultra-fine skin cell crosshatch creases (subtle epidermal lines)
  aCtx.lineWidth = 0.7;
  hCtx.lineWidth = 0.9;
  for (let i = 0; i < 540; i++) {
    const x = hash(i * 11.3 + seed) * size;
    const y = hash(i * 13.7 + seed) * size;
    const len = 10 + hash(i * 17.1) * 28;
    const ang = hash(i * 19.9) * Math.PI;
    const dx = Math.cos(ang) * len;
    const dy = Math.sin(ang) * len;

    aCtx.strokeStyle = 'rgba(136, 90, 70, 0.07)';
    aCtx.beginPath();
    aCtx.moveTo(x, y);
    aCtx.lineTo(x + dx, y + dy);
    aCtx.stroke();

    hCtx.strokeStyle = 'rgba(92, 92, 92, 0.24)';
    hCtx.beginPath();
    hCtx.moveTo(x, y);
    hCtx.lineTo(x + dx, y + dy);
    hCtx.stroke();
  }

  // Micro skin pores (subtle tactile realism up close)
  for (let i = 0; i < 8500; i++) {
    const x = hash(i * 2.31 + seed) * size;
    const y = hash(i * 4.17 + seed * 2) * size;
    const r = 0.65 + hash(i * 6.83) * 1.15;
    const isDark = hash(i * 8.11) > 0.25;

    aCtx.fillStyle = isDark ? 'rgba(142, 96, 76, 0.14)' : 'rgba(222, 178, 148, 0.10)';
    aCtx.fillRect(x, y, r, r);

    hCtx.fillStyle = isDark ? 'rgba(72, 72, 72, 0.34)' : 'rgba(164, 164, 164, 0.24)';
    hCtx.fillRect(x, y, r, r);
  }

  const normalCanvas = heightCanvasToNormalCanvas(heightCanvas, 1.45);
  return {
    map: configureTexture(albedoCanvas, { repeatX: 2, repeatY: 2, isColor: true }),
    normalMap: configureTexture(normalCanvas, { repeatX: 2, repeatY: 2 }),
    roughnessMap: configureTexture(roughCanvas, { repeatX: 2, repeatY: 2 })
  };
}

/**
 * Generates dedicated fingernail texture with rosy nail bed, pale lunula, and ivory free edge.
 */
function createFingernailTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0.0, '#d8a596');
  grad.addColorStop(0.68, '#d49d8d');
  grad.addColorStop(0.76, '#e6dcd2');
  grad.addColorStop(1.0, '#efe7dc');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  ctx.fillStyle = 'rgba(242, 224, 212, 0.56)';
  ctx.beginPath();
  ctx.arc(size * 0.5, size * 0.08, size * 0.26, 0, Math.PI);
  ctx.fill();

  ctx.strokeStyle = 'rgba(255, 245, 240, 0.14)';
  ctx.lineWidth = 1;
  for (let x = 8; x < size; x += 8) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, size);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Generates crisp laser-etched fictional markings for the left receiver wall.
 */
function createReceiverMarkingTexture() {
  const width = 512;
  const height = 160;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  ctx.clearRect(0, 0, width, height);

  ctx.fillStyle = 'rgba(222, 228, 236, 0.80)';
  ctx.font = '700 32px "Segoe UI", Arial, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText('ARSENALX', 26, 56);

  ctx.fillStyle = 'rgba(188, 196, 208, 0.56)';
  ctx.font = '600 17px "Segoe UI", Arial, sans-serif';
  ctx.fillText('AX-103M  ·  SHOWCASE', 28, 94);

  ctx.strokeStyle = 'rgba(205, 212, 224, 0.34)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(28, 118);
  ctx.lineTo(240, 118);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Generates crisp fictional selector markings for the right receiver wall.
 */
function createSelectorMarkingTexture() {
  const width = 256;
  const height = 140;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = 'rgba(232, 236, 242, 0.84)';
  ctx.font = '700 30px monospace';
  ctx.textBaseline = 'middle';
  ctx.fillText('S', 72, 42);
  ctx.fillText('1', 72, 102);

  // Small selector index notch lines
  ctx.fillStyle = 'rgba(220, 226, 234, 0.55)';
  ctx.fillRect(108, 40, 18, 4);
  ctx.fillRect(108, 100, 18, 4);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Generates crisp additive starburst muzzle flash sprite texture.
 */
function createMuzzleFlashTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const c = size / 2;

  ctx.clearRect(0, 0, size, size);

  const outer = ctx.createRadialGradient(c, c, 4, c, c, c);
  outer.addColorStop(0.0, 'rgba(255, 250, 225, 1.0)');
  outer.addColorStop(0.18, 'rgba(255, 204, 102, 0.95)');
  outer.addColorStop(0.45, 'rgba(255, 128, 36, 0.42)');
  outer.addColorStop(0.75, 'rgba(220, 72, 16, 0.08)');
  outer.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
  ctx.fillStyle = outer;
  ctx.fillRect(0, 0, size, size);

  const rays = 8;
  for (let i = 0; i < rays; i++) {
    const angle = (i / rays) * Math.PI * 2 + (i % 2 === 0 ? 0.12 : 0.0);
    const len = i % 2 === 0 ? c * 0.96 : c * 0.68;
    const width = i % 2 === 0 ? 18 : 11;

    ctx.save();
    ctx.translate(c, c);
    ctx.rotate(angle);
    const g = ctx.createLinearGradient(0, 0, len, 0);
    g.addColorStop(0.0, 'rgba(255, 255, 240, 0.95)');
    g.addColorStop(0.35, 'rgba(255, 186, 72, 0.72)');
    g.addColorStop(1.0, 'rgba(255, 100, 20, 0.0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, -width * 0.5);
    ctx.lineTo(len, 0);
    ctx.lineTo(0, width * 0.5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates soft wispy radial smoke sprite texture.
 */
function createSmokeTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const c = size / 2;

  ctx.clearRect(0, 0, size, size);

  const blobs = [
    { x: c, y: c, r: 86, a: 0.36 },
    { x: c - 26, y: c - 14, r: 62, a: 0.28 },
    { x: c + 24, y: c + 12, r: 66, a: 0.26 },
    { x: c + 10, y: c - 28, r: 54, a: 0.24 },
    { x: c - 18, y: c + 24, r: 56, a: 0.22 }
  ];

  for (const b of blobs) {
    const grad = ctx.createRadialGradient(b.x, b.y, 4, b.x, b.y, b.r);
    grad.addColorStop(0.0, `rgba(222, 226, 232, ${b.a})`);
    grad.addColorStop(0.55, `rgba(196, 202, 210, ${b.a * 0.45})`);
    grad.addColorStop(1.0, 'rgba(180, 186, 194, 0.0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Creates the full distinct AAA PBR material library for ArsenalX.
 * Clearly separates satin gunmetal, hard-anodized CNC rails, matte parkerized steel,
 * machined stainless/tool steel, matte glass-filled polymer, and stippled grip rubber.
 */
export function createMaterialLibrary() {
  const gunmetalSet = createMetalMapSet({
    baseR: 62,
    baseG: 69,
    baseB: 78,
    brushMode: 'linear',
    scratchStrength: 1.0,
    normalStrength: 1.35,
    roughBase: 112,
    roughSpread: 44,
    oilMottle: 0.11,
    repeatX: 2,
    repeatY: 1,
    seed: 1
  });

  const anodizedSet = createMetalMapSet({
    baseR: 50,
    baseG: 56,
    baseB: 64,
    brushMode: 'bead',
    scratchStrength: 0.72,
    normalStrength: 0.95,
    roughBase: 122,
    roughSpread: 38,
    oilMottle: 0.08,
    repeatX: 2,
    repeatY: 2,
    seed: 2
  });

  const parkerizedSet = createMetalMapSet({
    baseR: 44,
    baseG: 48,
    baseB: 54,
    brushMode: 'bead',
    scratchStrength: 1.15,
    normalStrength: 1.65,
    roughBase: 158,
    roughSpread: 40,
    oilMottle: 0.13,
    repeatX: 3,
    repeatY: 2,
    seed: 4
  });

  const brushedSet = createMetalMapSet({
    baseR: 156,
    baseG: 164,
    baseB: 174,
    brushMode: 'linear',
    scratchStrength: 1.35,
    normalStrength: 1.25,
    roughBase: 76,
    roughSpread: 36,
    oilMottle: 0.07,
    repeatX: 1,
    repeatY: 1,
    seed: 7
  });

  const polymerSet = createPolymerMapSet({
    baseR: 40,
    baseG: 41,
    baseB: 44,
    mode: 'pebble',
    normalStrength: 2.1,
    roughBase: 204,
    repeatX: 3,
    repeatY: 3,
    seed: 11
  });

  const polymerAccentSet = createPolymerMapSet({
    baseR: 30,
    baseG: 31,
    baseB: 34,
    mode: 'pebble',
    normalStrength: 2.5,
    roughBase: 218,
    repeatX: 3,
    repeatY: 3,
    seed: 15
  });

  const gripStippleSet = createPolymerMapSet({
    baseR: 26,
    baseG: 27,
    baseB: 29,
    mode: 'stipple',
    normalStrength: 3.4,
    roughBase: 228,
    repeatX: 3,
    repeatY: 3,
    seed: 19
  });

  const gloveSet = createGloveMapSet();
  const skinSet = createHumanSkinMapSet();
  const nailTex = createFingernailTexture();
  const markingTex = createReceiverMarkingTexture();
  const selectorTex = createSelectorMarkingTexture();
  const muzzleFlashTex = createMuzzleFlashTexture();
  const smokeTex = createSmokeTexture();

  const materials = {
    // Cool satin blued/phosphated stamped receiver & dust cover steel
    gunmetal: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: gunmetalSet.map,
      normalMap: gunmetalSet.normalMap,
      normalScale: new THREE.Vector2(0.48, 0.48),
      roughnessMap: gunmetalSet.roughnessMap,
      roughness: 0.90,
      metalness: 0.80
    }),
    // Hard-anodized CNC aluminum rails, sight blocks & machined collars
    darkSteel: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: anodizedSet.map,
      normalMap: anodizedSet.normalMap,
      normalScale: new THREE.Vector2(0.42, 0.42),
      roughnessMap: anodizedSet.roughnessMap,
      roughness: 0.94,
      metalness: 0.74
    }),
    // Matte granular parkerized barrel, gas tube & muzzle compensator
    parkerized: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: parkerizedSet.map,
      normalMap: parkerizedSet.normalMap,
      normalScale: new THREE.Vector2(0.60, 0.60),
      roughnessMap: parkerizedSet.roughnessMap,
      roughness: 0.96,
      metalness: 0.68
    }),
    // Bright brushed tool/stainless steel for fasteners, pins, rivets, charging slide & trigger
    brushedSteel: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: brushedSet.map,
      normalMap: brushedSet.normalMap,
      normalScale: new THREE.Vector2(0.42, 0.42),
      roughnessMap: brushedSet.roughnessMap,
      roughness: 0.88,
      metalness: 0.94
    }),
    // Matte neutral-charcoal glass-filled tactical polymer (clearly non-metallic!)
    polymer: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: polymerSet.map,
      normalMap: polymerSet.normalMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughnessMap: polymerSet.roughnessMap,
      roughness: 0.96,
      metalness: 0.04
    }),
    // Slightly darker molded polymer trim & vents
    polymerDark: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: polymerAccentSet.map,
      normalMap: polymerAccentSet.normalMap,
      normalScale: new THREE.Vector2(0.65, 0.65),
      roughnessMap: polymerAccentSet.roughnessMap,
      roughness: 0.98,
      metalness: 0.03
    }),
    // Deep matte vulcanized rubber / aggressive stippled grip panels & buttpad
    rubber: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: gripStippleSet.map,
      normalMap: gripStippleSet.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: gripStippleSet.roughnessMap,
      roughness: 1.0,
      metalness: 0.0
    }),
    // Dark recessed interior metal/cavities (cooling slots, bore, sight recess)
    recessDark: new THREE.MeshBasicMaterial({
      color: 0x0b0d10
    }),
    // Subtle titanium-brass accent for tiny selector pivot/retainer contrast
    brassAccent: new THREE.MeshStandardMaterial({
      color: 0x7c7464,
      roughness: 0.36,
      metalness: 0.88
    }),
    sightDot: new THREE.MeshBasicMaterial({
      color: 0xdfffe4
    }),
    receiverMarking: new THREE.MeshBasicMaterial({
      map: markingTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.92
    }),
    selectorMarking: new THREE.MeshBasicMaterial({
      map: selectorTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.92
    }),
    gloveFabric: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: gloveSet.map,
      normalMap: gloveSet.normalMap,
      normalScale: new THREE.Vector2(0.7, 0.7),
      roughness: 0.92,
      metalness: 0.03
    }),
    gloveArmor: new THREE.MeshStandardMaterial({
      color: 0x2c3037,
      normalMap: polymerAccentSet.normalMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.64,
      metalness: 0.14
    }),
    gloveLeather: new THREE.MeshStandardMaterial({
      color: 0x222429,
      normalMap: gripStippleSet.normalMap,
      normalScale: new THREE.Vector2(0.35, 0.35),
      roughness: 0.82,
      metalness: 0.06
    }),
    // Realistic human skin with vertex-color anatomical tinting + subtle epidermal sheen
    humanSkin: new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      vertexColors: true,
      map: skinSet.map,
      normalMap: skinSet.normalMap,
      normalScale: new THREE.Vector2(0.44, 0.44),
      roughnessMap: skinSet.roughnessMap,
      roughness: 0.95,
      metalness: 0.0,
      sheen: 0.24,
      sheenRoughness: 0.74,
      sheenColor: new THREE.Color(0xe5a48e)
    }),
    // Subtle warmer blush variation for knuckle/joint crease accents
    humanSkinWarm: new THREE.MeshPhysicalMaterial({
      color: 0xf4dbd0,
      map: skinSet.map,
      normalMap: skinSet.normalMap,
      normalScale: new THREE.Vector2(0.52, 0.52),
      roughnessMap: skinSet.roughnessMap,
      roughness: 0.92,
      metalness: 0.0,
      sheen: 0.28,
      sheenRoughness: 0.70,
      sheenColor: new THREE.Color(0xe89f89)
    }),
    // Realistic slightly glossy keratin fingernails
    fingernail: new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: nailTex,
      roughness: 0.34,
      metalness: 0.0,
      clearcoat: 0.42,
      clearcoatRoughness: 0.26
    }),
    sleeveFabric: new THREE.MeshStandardMaterial({
      color: 0x353b42,
      map: gloveSet.map,
      normalMap: gloveSet.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.96,
      metalness: 0.02
    })
  };

  const dispose = () => {
    const sets = [
      gunmetalSet,
      anodizedSet,
      parkerizedSet,
      brushedSet,
      polymerSet,
      polymerAccentSet,
      gripStippleSet
    ];
    for (const s of sets) {
      s.map.dispose();
      s.normalMap.dispose();
      s.roughnessMap.dispose();
    }
    gloveSet.map.dispose();
    gloveSet.normalMap.dispose();
    skinSet.map.dispose();
    skinSet.normalMap.dispose();
    skinSet.roughnessMap.dispose();
    nailTex.dispose();
    markingTex.dispose();
    selectorTex.dispose();
    muzzleFlashTex.dispose();
    smokeTex.dispose();

    for (const mat of Object.values(materials)) {
      mat.dispose();
    }
  };

  return {
    materials,
    muzzleFlashTex,
    smokeTex,
    dispose
  };
}
