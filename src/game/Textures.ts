import * as THREE from 'three';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function toTexture(
  canvas: HTMLCanvasElement,
  repeatX = 1,
  repeatY = 1,
  isData = false,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isData ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  return tex;
}

export interface SurfaceTexturePair {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap?: THREE.CanvasTexture;
}

export function createAsphaltTextures(repeatX = 1, repeatY = 14): SurfaceTexturePair {
  const [c, ctx] = makeCanvas(512, 512);
  const [bc, bctx] = makeCanvas(256, 256);
  const [rc, rctx] = makeCanvas(256, 256);

  ctx.fillStyle = '#31343a';
  ctx.fillRect(0, 0, 512, 512);
  bctx.fillStyle = '#828282';
  bctx.fillRect(0, 0, 256, 256);
  rctx.fillStyle = '#dedede'; // ~0.87 matte asphalt base
  rctx.fillRect(0, 0, 256, 256);

  // Damp tire wear grooves along lanes
  for (const laneX of [134, 378]) {
    const grad = ctx.createLinearGradient(laneX - 48, 0, laneX + 48, 0);
    grad.addColorStop(0, 'rgba(18,20,24,0)');
    grad.addColorStop(0.5, 'rgba(18,20,24,0.28)');
    grad.addColorStop(1, 'rgba(18,20,24,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(laneX - 48, 0, 96, 512);

    const rx = laneX * 0.5;
    const rGrad = rctx.createLinearGradient(rx - 24, 0, rx + 24, 0);
    rGrad.addColorStop(0, 'rgba(90,90,90,0)');
    rGrad.addColorStop(0.5, 'rgba(90,90,90,0.65)');
    rGrad.addColorStop(1, 'rgba(90,90,90,0)');
    rctx.fillStyle = rGrad;
    rctx.fillRect(rx - 24, 0, 48, 256);
  }

  // Aggregate road speckle + height bump grain
  for (let i = 0; i < 6500; i++) {
    const x = (i * 73) % 512;
    const y = (i * 197) % 512;
    const v = 40 + (i % 28);
    ctx.fillStyle = `rgb(${v},${v + 1},${v + 3})`;
    ctx.fillRect(x, y, 2, 2);

    if (i < 3800) {
      const bx = (x * 0.5) | 0;
      const by = (y * 0.5) | 0;
      const bv = 92 + ((i * 17) % 72);
      bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bctx.fillRect(bx, by, 2, 2);
    }
  }

  // Organic seamless rain puddles & damp tire ruts via multi-harmonic periodic field
  const rImg = rctx.getImageData(0, 0, 256, 256);
  const bImg = bctx.getImageData(0, 0, 256, 256);
  const cImg = ctx.getImageData(0, 0, 512, 512);
  const rData = rImg.data;
  const bData = bImg.data;
  const cData = cImg.data;
  const TAU = Math.PI * 2;

  for (let py = 0; py < 256; py++) {
    const v = (py / 256) * TAU;
    for (let px = 0; px < 256; px++) {
      const u = (px / 256) * TAU;
      // Tire-track moisture + curb drainage channel bias (higher = wetter)
      const trackL = Math.exp(-Math.pow((px - 67) / 26, 2));
      const trackR = Math.exp(-Math.pow((px - 189) / 26, 2));
      const gutter = Math.exp(-Math.pow((px - 22) / 14, 2)) + Math.exp(-Math.pow((px - 234) / 14, 2));

      // Domain-warped organic multi-frequency water field (repeats seamlessly across tiles)
      const w1 = Math.sin(u * 2.0 + Math.cos(v * 2.0 + 0.7) * 0.9) * Math.cos(v * 1.0 + 0.4);
      const w2 = Math.sin(u * 3.0 - v * 2.0 + 1.3) * 0.55;
      const w3 = Math.cos(u * 5.0 + v * 4.0 + w1 * 1.1) * 0.25;
      const raw = (w1 * 0.55 + w2 * 0.35 + w3) * 0.5 + 0.5;
      const moisture = raw * 0.74 + (trackL + trackR) * 0.22 + gutter * 0.16;

      // Smoothstep into glossy mirror puddles (moisture > 0.64) and damp asphalt (0.48..0.64)
      const idx = (py * 256 + px) * 4;
      let puddleFactor = 0;
      if (moisture > 0.58) {
        const t = Math.min(1, (moisture - 0.58) / 0.17);
        puddleFactor = t * t * (3 - 2 * t);
      }
      const dampFactor = Math.min(1, Math.max(0, (moisture - 0.42) / 0.22));

      if (dampFactor > 0.01) {
        const dryR = rData[idx];
        const targetR = Math.round(dryR * (1 - dampFactor * 0.42) * (1 - puddleFactor * 0.78) + 22 * puddleFactor);
        const clampedR = Math.max(20, Math.min(245, targetR));
        rData[idx] = clampedR;
        rData[idx + 1] = clampedR;
        rData[idx + 2] = clampedR;

        // Smooth out micro-bump inside standing water
        if (puddleFactor > 0.05) {
          const flatB = Math.round(bData[idx] * (1 - puddleFactor * 0.88) + 128 * (puddleFactor * 0.88));
          bData[idx] = flatB;
          bData[idx + 1] = flatB;
          bData[idx + 2] = flatB;
        }

        // Subtle dark wet sheen on road albedo (2x2 texels on 512x512 map)
        const shade = 1 - dampFactor * 0.18 - puddleFactor * 0.26;
        for (let oy = 0; oy < 2; oy++) {
          for (let ox = 0; ox < 2; ox++) {
            const ci = ((py * 2 + oy) * 512 + (px * 2 + ox)) * 4;
            cData[ci] = Math.round(cData[ci] * shade);
            cData[ci + 1] = Math.round(cData[ci + 1] * shade);
            cData[ci + 2] = Math.round(cData[ci + 2] * shade * 1.02);
          }
        }
      }
    }
  }
  rctx.putImageData(rImg, 0, 0);
  bctx.putImageData(bImg, 0, 0);
  ctx.putImageData(cImg, 0, 0);

  // Subtle asphalt crack lines
  ctx.strokeStyle = 'rgba(18,18,22,0.45)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(140, 20);
  ctx.lineTo(156, 130);
  ctx.lineTo(142, 240);
  ctx.stroke();

  // White edge lines
  ctx.fillStyle = '#dcd9d0';
  ctx.fillRect(14, 0, 8, 512);
  ctx.fillRect(490, 0, 8, 512);

  // Yellow Indonesian road divider dashes
  ctx.fillStyle = '#eab834';
  for (let y = 16; y < 512; y += 96) {
    ctx.fillRect(250, y, 12, 54);
  }

  return {
    map: toTexture(c, repeatX, repeatY, false),
    bumpMap: toTexture(bc, repeatX, repeatY, true),
    roughnessMap: toTexture(rc, repeatX, repeatY, true),
  };
}

export function createSidewalkTextures(): SurfaceTexturePair {
  const [c, ctx] = makeCanvas(256, 256);
  const [bc, bctx] = makeCanvas(256, 256);
  const [rc, rctx] = makeCanvas(256, 256);

  ctx.fillStyle = '#7e766b';
  ctx.fillRect(0, 0, 256, 256);
  bctx.fillStyle = '#383838';
  bctx.fillRect(0, 0, 256, 256);
  rctx.fillStyle = '#ededed';
  rctx.fillRect(0, 0, 256, 256);

  // Solo Slamet Riyadi reddish-terracotta & cream paving grid
  const tile = 64;
  for (let y = 0; y < 256; y += tile) {
    for (let x = 0; x < 256; x += tile) {
      const alt = ((x + y) / tile) % 2 === 0;
      ctx.fillStyle = alt ? '#ae7457' : '#c6b8a3';
      ctx.fillRect(x + 3, y + 3, tile - 6, tile - 6);
      ctx.fillStyle = alt ? '#be8466' : '#d3c7b4';
      ctx.fillRect(x + 6, y + 6, tile - 14, tile - 14);

      bctx.fillStyle = '#d6d6d6';
      bctx.fillRect(x + 3, y + 3, tile - 6, tile - 6);
      rctx.fillStyle = '#9c9c9c'; // gentle stone sheen on polished top face
      rctx.fillRect(x + 4, y + 4, tile - 8, tile - 8);
    }
  }

  for (let i = 0; i < 1200; i++) {
    const px = (i * 53) % 256;
    const py = (i * 97) % 256;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.08)';
    ctx.fillRect(px, py, 2, 2);
  }

  return {
    map: toTexture(c, 4, 28, false),
    bumpMap: toTexture(bc, 4, 28, true),
    roughnessMap: toTexture(rc, 4, 28, true),
  };
}

export function createGroundTextures(): SurfaceTexturePair {
  const [c, ctx] = makeCanvas(256, 256);
  const [bc, bctx] = makeCanvas(256, 256);

  ctx.fillStyle = '#476233';
  ctx.fillRect(0, 0, 256, 256);
  bctx.fillStyle = '#7c7c7c';
  bctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 2400; i++) {
    const x = (i * 47) % 256;
    const y = (i * 113) % 256;
    ctx.fillStyle = i % 4 === 0 ? '#5c7942' : i % 3 === 0 ? '#3b5129' : '#4f6b38';
    ctx.fillRect(x, y, 3, 3);
    const bv = i % 3 === 0 ? 155 : 95;
    bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bctx.fillRect(x, y, 3, 3);
  }

  return {
    map: toTexture(c, 24, 24, false),
    bumpMap: toTexture(bc, 24, 24, true),
  };
}

export function createCourtyardTextures(repeatX = 6, repeatY = 6): SurfaceTexturePair {
  const [c, ctx] = makeCanvas(256, 256);
  const [bc, bctx] = makeCanvas(256, 256);
  const [rc, rctx] = makeCanvas(256, 256);

  ctx.fillStyle = '#82796e';
  ctx.fillRect(0, 0, 256, 256);
  bctx.fillStyle = '#444444';
  bctx.fillRect(0, 0, 256, 256);
  rctx.fillStyle = '#e5e5e5';
  rctx.fillRect(0, 0, 256, 256);

  const w = 64;
  const h = 32;
  for (let row = 0; row < 8; row++) {
    const offset = (row % 2) * (w / 2);
    for (let col = -1; col < 5; col++) {
      const x = col * w + offset;
      const y = row * h;
      const shade = ((row * 5 + col * 3) & 3) * 6;
      ctx.fillStyle = `rgb(${164 + shade},${152 + shade},${138 + shade})`;
      ctx.fillRect(x + 2, y + 2, w - 4, h - 4);
      bctx.fillStyle = '#cecece';
      bctx.fillRect(x + 2, y + 2, w - 4, h - 4);
      rctx.fillStyle = '#929292';
      rctx.fillRect(x + 3, y + 3, w - 6, h - 6);
    }
  }

  return {
    map: toTexture(c, repeatX, repeatY, false),
    bumpMap: toTexture(bc, repeatX, repeatY, true),
    roughnessMap: toTexture(rc, repeatX, repeatY, true),
  };
}

export interface MaterialPbrBank {
  stucco: SurfaceTexturePair;
  roofTile: SurfaceTexturePair;
  woodGrain: SurfaceTexturePair;
  clothWeave: SurfaceTexturePair;
  batikMap: THREE.CanvasTexture;
}

let cachedPbrBank: MaterialPbrBank | null = null;

export function getMaterialPbrBank(): MaterialPbrBank {
  if (cachedPbrBank) return cachedPbrBank;

  // 1. Tropical weathered stucco plaster (neutral high-value map so material.color tints cleanly)
  const [sc, sctx] = makeCanvas(256, 256);
  const [sbc, sbctx] = makeCanvas(256, 256);
  const [src, srctx] = makeCanvas(256, 256);
  sctx.fillStyle = '#f2efe9';
  sctx.fillRect(0, 0, 256, 256);
  sbctx.fillStyle = '#808080';
  sbctx.fillRect(0, 0, 256, 256);
  srctx.fillStyle = '#d4d4d4';
  srctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 3600; i++) {
    const x = (i * 89) % 256;
    const y = (i * 151) % 256;
    const v = 224 + (i % 28);
    sctx.fillStyle = `rgb(${v},${v},${v})`;
    sctx.fillRect(x, y, 2, 2);
    const bv = 104 + ((i * 13) % 48);
    sbctx.fillStyle = `rgb(${bv},${bv},${bv})`;
    sbctx.fillRect(x, y, 2, 2);
  }
  const dampGrad = sctx.createLinearGradient(0, 190, 0, 256);
  dampGrad.addColorStop(0, 'rgba(60,55,48,0)');
  dampGrad.addColorStop(1, 'rgba(60,55,48,0.16)');
  sctx.fillStyle = dampGrad;
  sctx.fillRect(0, 190, 256, 66);

  // 2. Terracotta Genteng tile courses (grayscale neutral-bright for color multiply)
  const [tc, tctx] = makeCanvas(256, 256);
  const [tbc, tbctx] = makeCanvas(256, 256);
  const [trc, trctx] = makeCanvas(256, 256);
  tctx.fillStyle = '#dcdcdc';
  tctx.fillRect(0, 0, 256, 256);
  tbctx.fillStyle = '#505050';
  tbctx.fillRect(0, 0, 256, 256);
  trctx.fillStyle = '#c8c8c8';
  trctx.fillRect(0, 0, 256, 256);

  for (let row = 0; row < 8; row++) {
    const ry = row * 32;
    const rGrad = tctx.createLinearGradient(0, ry, 0, ry + 32);
    rGrad.addColorStop(0, '#f8f8f8');
    rGrad.addColorStop(0.75, '#dfdfdf');
    rGrad.addColorStop(1, '#9c9c9c');
    tctx.fillStyle = rGrad;
    tctx.fillRect(0, ry, 256, 32);

    const bGrad = tbctx.createLinearGradient(0, ry, 0, ry + 32);
    bGrad.addColorStop(0, '#606060');
    bGrad.addColorStop(0.7, '#d8d8d8');
    bGrad.addColorStop(1, '#303030');
    tbctx.fillStyle = bGrad;
    tbctx.fillRect(0, ry, 256, 32);

    for (let col = 0; col < 8; col++) {
      const cx = col * 32 + (row % 2) * 16;
      tctx.fillStyle = 'rgba(0,0,0,0.14)';
      tctx.fillRect(cx % 256, ry, 2, 32);
      tbctx.fillStyle = '#424242';
      tbctx.fillRect(cx % 256, ry, 3, 32);
    }
  }

  // 3. Javanese Teak Wood grain
  const [wc, wctx] = makeCanvas(256, 256);
  const [wbc, wbctx] = makeCanvas(256, 256);
  const [wrc, wrctx] = makeCanvas(256, 256);
  wctx.fillStyle = '#ececec';
  wctx.fillRect(0, 0, 256, 256);
  wbctx.fillStyle = '#828282';
  wbctx.fillRect(0, 0, 256, 256);
  wrctx.fillStyle = '#b4b4b4';
  wrctx.fillRect(0, 0, 256, 256);
  for (let x = 0; x < 256; x += 3) {
    const tone = 215 + ((x * 29) % 36);
    wctx.fillStyle = `rgb(${tone},${tone},${tone})`;
    wctx.fillRect(x, 0, 2, 256);
    const bt = 96 + ((x * 19) % 60);
    wbctx.fillStyle = `rgb(${bt},${bt},${bt})`;
    wbctx.fillRect(x, 0, 2, 256);
  }

  // 4. Fine cloth/denim weave
  const [fc, fctx] = makeCanvas(128, 128);
  const [fbc, fbctx] = makeCanvas(128, 128);
  const [frc, frctx] = makeCanvas(128, 128);
  fctx.fillStyle = '#f2f2f2';
  fctx.fillRect(0, 0, 128, 128);
  fbctx.fillStyle = '#808080';
  fbctx.fillRect(0, 0, 128, 128);
  frctx.fillStyle = '#dcdcdc';
  frctx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 2) {
    for (let x = 0; x < 128; x += 2) {
      const weave = ((x + y) & 2) === 0;
      fctx.fillStyle = weave ? '#ffffff' : '#e5e5e5';
      fctx.fillRect(x, y, 2, 2);
      fbctx.fillStyle = weave ? '#989898' : '#6e6e6e';
      fbctx.fillRect(x, y, 2, 2);
    }
  }

  // 5. Traditional Solo Kawung-Parang Batik texture for Warga shirts
  const [bkc, bkctx] = makeCanvas(256, 256);
  bkctx.fillStyle = '#7b4824';
  bkctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 32) {
    for (let x = 0; x < 256; x += 32) {
      bkctx.strokeStyle = '#d8b46e';
      bkctx.lineWidth = 2;
      bkctx.beginPath();
      bkctx.ellipse(x + 16, y + 16, 11, 5, Math.PI / 4, 0, Math.PI * 2);
      bkctx.stroke();
      bkctx.beginPath();
      bkctx.ellipse(x + 16, y + 16, 11, 5, -Math.PI / 4, 0, Math.PI * 2);
      bkctx.stroke();
      bkctx.fillStyle = '#f2dec0';
      bkctx.beginPath();
      bkctx.arc(x + 16, y + 16, 2.5, 0, Math.PI * 2);
      bkctx.fill();
    }
  }

  cachedPbrBank = {
    stucco: {
      map: toTexture(sc, 2, 2, false),
      bumpMap: toTexture(sbc, 2, 2, true),
      roughnessMap: toTexture(src, 2, 2, true),
    },
    roofTile: {
      map: toTexture(tc, 4, 4, false),
      bumpMap: toTexture(tbc, 4, 4, true),
      roughnessMap: toTexture(trc, 4, 4, true),
    },
    woodGrain: {
      map: toTexture(wc, 2, 2, false),
      bumpMap: toTexture(wbc, 2, 2, true),
      roughnessMap: toTexture(wrc, 2, 2, true),
    },
    clothWeave: {
      map: toTexture(fc, 4, 4, false),
      bumpMap: toTexture(fbc, 4, 4, true),
      roughnessMap: toTexture(frc, 4, 4, true),
    },
    batikMap: toTexture(bkc, 2, 2, false),
  };
  return cachedPbrBank;
}

export function createSignTexture(
  title: string,
  subtitle: string,
  bgColor = '#1c3b6e',
  accent = '#f4d35e',
  textColor = '#ffffff',
): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 192);
  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, 512, 192);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 10;
  ctx.strokeRect(8, 8, 496, 176);

  ctx.fillStyle = textColor;
  ctx.textAlign = 'center';
  ctx.font = 'bold 42px "Trebuchet MS", sans-serif';
  ctx.fillText(title, 256, 86, 468);

  ctx.fillStyle = accent;
  ctx.font = 'bold 26px "Trebuchet MS", sans-serif';
  ctx.fillText(subtitle, 256, 138, 468);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createShopFacadeTexture(wallColor: string, windowColor = '#253240'): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = wallColor;
  ctx.fillRect(0, 0, 256, 256);

  const grad = ctx.createLinearGradient(0, 180, 0, 256);
  grad.addColorStop(0, 'rgba(0,0,0,0)');
  grad.addColorStop(1, 'rgba(28,22,16,0.28)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 180, 256, 76);

  for (const wx of [34, 108, 182]) {
    ctx.fillStyle = '#5c3c24';
    ctx.fillRect(wx - 5, 36, 50, 62);
    ctx.fillStyle = windowColor;
    ctx.fillRect(wx, 41, 40, 52);
    ctx.fillStyle = 'rgba(255,230,170,0.35)';
    ctx.fillRect(wx + 4, 45, 14, 20);
  }

  ctx.fillStyle = '#474c52';
  ctx.fillRect(28, 134, 200, 118);
  ctx.strokeStyle = '#2d3035';
  ctx.lineWidth = 3;
  for (let y = 144; y < 250; y += 12) {
    ctx.beginPath();
    ctx.moveTo(28, y);
    ctx.lineTo(228, y);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createRiverWaterTextures(): SurfaceTexturePair {
  const [c, ctx] = makeCanvas(256, 256);
  const [bc, bctx] = makeCanvas(256, 256);

  ctx.fillStyle = '#2b5e68';
  ctx.fillRect(0, 0, 256, 256);
  bctx.fillStyle = '#7e7e7e';
  bctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 420; i++) {
    const x = (i * 53) % 256;
    const y = (i * 97) % 256;
    const w = 18 + (i % 26);
    ctx.fillStyle = i % 3 === 0 ? 'rgba(92, 168, 176, 0.25)' : 'rgba(24, 58, 66, 0.28)';
    ctx.fillRect(x, y, w, 4);
    bctx.fillStyle = i % 2 === 0 ? '#a8a8a8' : '#585858';
    bctx.fillRect(x, y, w, 3);
  }

  return {
    map: toTexture(c, 22, 1.5, false),
    bumpMap: toTexture(bc, 22, 1.5, true),
  };
}
