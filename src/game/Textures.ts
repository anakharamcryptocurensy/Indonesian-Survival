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

function clampTex(canvas: HTMLCanvasElement, isData = false): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isData ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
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

  ctx.fillStyle = '#303339';
  ctx.fillRect(0, 0, 512, 512);
  bctx.fillStyle = '#828282';
  bctx.fillRect(0, 0, 256, 256);
  rctx.fillStyle = '#dcdcdc';
  rctx.fillRect(0, 0, 256, 256);

  // Damp tire wear grooves along lanes
  for (const laneX of [134, 378]) {
    const grad = ctx.createLinearGradient(laneX - 48, 0, laneX + 48, 0);
    grad.addColorStop(0, 'rgba(18,20,24,0)');
    grad.addColorStop(0.5, 'rgba(18,20,24,0.32)');
    grad.addColorStop(1, 'rgba(18,20,24,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(laneX - 48, 0, 96, 512);

    const rx = laneX * 0.5;
    const rGrad = rctx.createLinearGradient(rx - 24, 0, rx + 24, 0);
    rGrad.addColorStop(0, 'rgba(85,85,85,0)');
    rGrad.addColorStop(0.5, 'rgba(85,85,85,0.68)');
    rGrad.addColorStop(1, 'rgba(85,85,85,0)');
    rctx.fillStyle = rGrad;
    rctx.fillRect(rx - 24, 0, 48, 256);
  }

  // Hot-mix dark tar asphalt repair patches (tambalan jalan khas kota Indonesia)
  const patches: Array<[number, number, number, number, string]> = [
    [68, 74, 96, 62, '#23252a'],
    [320, 260, 112, 84, '#25282e'],
    [136, 385, 86, 58, '#292c32'],
  ];
  for (const [px, py, pw, ph, col] of patches) {
    ctx.fillStyle = col;
    ctx.fillRect(px, py, pw, ph);
    ctx.strokeStyle = '#15171b'; // tar sealant rim
    ctx.lineWidth = 4;
    ctx.strokeRect(px, py, pw, ph);

    bctx.fillStyle = '#9c9c9c';
    bctx.fillRect(px * 0.5, py * 0.5, pw * 0.5, ph * 0.5);
    rctx.fillStyle = '#b4b4b4';
    rctx.fillRect(px * 0.5, py * 0.5, pw * 0.5, ph * 0.5);
  }

  // Aggregate road speckle + height bump grain
  for (let i = 0; i < 8200; i++) {
    const x = (i * 73) % 512;
    const y = (i * 197) % 512;
    const v = 38 + (i % 34);
    ctx.fillStyle = `rgb(${v},${v + 1},${v + 3})`;
    ctx.fillRect(x, y, 2, 2);

    if (i < 4200) {
      const bx = (x * 0.5) | 0;
      const by = (y * 0.5) | 0;
      const bv = 86 + ((i * 17) % 84);
      bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bctx.fillRect(bx, by, 2, 2);
    }
  }

  // Seamless rain puddles & damp ruts via multi-harmonic periodic field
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
      const trackL = Math.exp(-Math.pow((px - 67) / 26, 2));
      const trackR = Math.exp(-Math.pow((px - 189) / 26, 2));
      const gutter = Math.exp(-Math.pow((px - 22) / 14, 2)) + Math.exp(-Math.pow((px - 234) / 14, 2));
      const w1 = Math.sin(u * 2.0 + Math.cos(v * 2.0 + 0.7) * 0.9) * Math.cos(v * 1.0 + 0.4);
      const w2 = Math.sin(u * 3.0 - v * 2.0 + 1.3) * 0.55;
      const w3 = Math.cos(u * 5.0 + v * 4.0 + w1 * 1.1) * 0.25;
      const raw = (w1 * 0.55 + w2 * 0.35 + w3) * 0.5 + 0.5;
      const moisture = raw * 0.74 + (trackL + trackR) * 0.22 + gutter * 0.16;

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

        if (puddleFactor > 0.05) {
          const flatB = Math.round(bData[idx] * (1 - puddleFactor * 0.88) + 128 * (puddleFactor * 0.88));
          bData[idx] = flatB;
          bData[idx + 1] = flatB;
          bData[idx + 2] = flatB;
        }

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

  // Branching jagged road cracks (retakan aspal) across albedo & bump map
  const crackPaths: Array<Array<[number, number]>> = [
    [[140, 12], [156, 78], [139, 148], [162, 224], [148, 286]],
    [[139, 148], [112, 178], [94, 198]],
    [[372, 180], [392, 250], [368, 330], [385, 420]],
    [[392, 250], [430, 275], [452, 268]],
    [[210, 390], [238, 445], [222, 502]],
  ];
  for (const pts of crackPaths) {
    ctx.strokeStyle = 'rgba(12,13,16,0.72)';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.stroke();

    bctx.strokeStyle = '#222222';
    bctx.lineWidth = 2.0;
    bctx.beginPath();
    pts.forEach(([x, y], i) => (i === 0 ? bctx.moveTo(x * 0.5, y * 0.5) : bctx.lineTo(x * 0.5, y * 0.5)));
    bctx.stroke();
  }

  // Roadside drainage storm grate (penutup besi gorong-gorong)
  for (const gx of [24, 462]) {
    ctx.fillStyle = '#1e2126';
    ctx.fillRect(gx, 220, 26, 44);
    ctx.fillStyle = '#3e434a';
    for (let sy = 224; sy < 260; sy += 6) {
      ctx.fillRect(gx + 3, sy, 20, 3);
    }
    bctx.fillStyle = '#3a3a3a';
    bctx.fillRect(gx * 0.5, 110, 13, 22);
  }

  // Weathered white edge lines & chipped yellow center divider dashes
  ctx.fillStyle = '#d4d0c5';
  ctx.fillRect(14, 0, 8, 512);
  ctx.fillRect(490, 0, 8, 512);
  ctx.fillStyle = 'rgba(46,48,54,0.35)';
  for (let y = 30; y < 512; y += 64) {
    ctx.fillRect(14, y, 8, 9);
    ctx.fillRect(490, y + 18, 8, 11);
  }

  ctx.fillStyle = '#eab834';
  for (let y = 16; y < 512; y += 96) {
    ctx.fillRect(250, y, 12, 54);
    ctx.fillStyle = 'rgba(40,42,46,0.28)';
    ctx.fillRect(250, y + 16, 12, 4);
    ctx.fillStyle = '#eab834';
  }

  return {
    map: toTexture(c, repeatX, repeatY, false),
    bumpMap: toTexture(bc, repeatX, repeatY, true),
    roughnessMap: toTexture(rc, repeatX, repeatY, true),
  };
}

export function createZebraCrossTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 128);
  ctx.clearRect(0, 0, 256, 128);
  for (let x = 10; x < 246; x += 34) {
    ctx.fillStyle = 'rgba(232,228,214,0.88)';
    ctx.fillRect(x, 8, 20, 112);
    // Scuff tire marks across zebra stripes
    ctx.fillStyle = 'rgba(38,40,44,0.32)';
    ctx.fillRect(x, 28, 20, 14);
    ctx.fillRect(x + 2, 74, 16, 10);
  }
  return clampTex(c, false);
}

export function createSidewalkTextures(): SurfaceTexturePair {
  const [c, ctx] = makeCanvas(256, 256);
  const [bc, bctx] = makeCanvas(256, 256);
  const [rc, rctx] = makeCanvas(256, 256);

  ctx.fillStyle = '#71695d';
  ctx.fillRect(0, 0, 256, 256);
  bctx.fillStyle = '#383838';
  bctx.fillRect(0, 0, 256, 256);
  rctx.fillStyle = '#ededed';
  rctx.fillRect(0, 0, 256, 256);

  const tile = 64;
  for (let y = 0; y < 256; y += tile) {
    for (let x = 0; x < 256; x += tile) {
      const alt = ((x + y) / tile) % 2 === 0;
      ctx.fillStyle = alt ? '#a76e52' : '#bfb19b';
      ctx.fillRect(x + 3, y + 3, tile - 6, tile - 6);
      ctx.fillStyle = alt ? '#b77d60' : '#ccc0ad';
      ctx.fillRect(x + 6, y + 6, tile - 14, tile - 14);

      bctx.fillStyle = '#d6d6d6';
      bctx.fillRect(x + 3, y + 3, tile - 6, tile - 6);
      rctx.fillStyle = '#9c9c9c';
      rctx.fillRect(x + 4, y + 4, tile - 8, tile - 8);
    }
  }

  for (let i = 0; i < 1600; i++) {
    const px = (i * 53) % 256;
    const py = (i * 97) % 256;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(42,52,28,0.12)' : i % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.09)';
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

  ctx.fillStyle = '#445e30';
  ctx.fillRect(0, 0, 256, 256);
  bctx.fillStyle = '#7c7c7c';
  bctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 2800; i++) {
    const x = (i * 47) % 256;
    const y = (i * 113) % 256;
    ctx.fillStyle = i % 5 === 0 ? '#5c4e36' : i % 4 === 0 ? '#5c7942' : i % 3 === 0 ? '#394f27' : '#4f6b38';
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

  ctx.fillStyle = '#7a7267';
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
      ctx.fillStyle = `rgb(${160 + shade},${148 + shade},${134 + shade})`;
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

function createBrickWallTextures(): SurfaceTexturePair {
  const [c, ctx] = makeCanvas(256, 256);
  const [bc, bctx] = makeCanvas(256, 256);
  const [rc, rctx] = makeCanvas(256, 256);

  ctx.fillStyle = '#9b9183'; // mortar
  ctx.fillRect(0, 0, 256, 256);
  bctx.fillStyle = '#383838';
  bctx.fillRect(0, 0, 256, 256);
  rctx.fillStyle = '#eaeaea';
  rctx.fillRect(0, 0, 256, 256);

  const bh = 16;
  const bw = 42;
  for (let row = 0; row < 16; row++) {
    const off = (row % 2) * (bw * 0.5);
    for (let col = -1; col < 7; col++) {
      const x = col * bw + off;
      const y = row * bh;
      const tint = ((row * 17 + col * 31) % 30) - 15;
      const r = 178 + tint;
      const g = 104 + Math.round(tint * 0.6);
      const b = 82 + Math.round(tint * 0.4);
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(x + 2, y + 2, bw - 3, bh - 3);
      bctx.fillStyle = `rgb(${175 + tint},${175 + tint},${175 + tint})`;
      bctx.fillRect(x + 2, y + 2, bw - 3, bh - 3);
      rctx.fillStyle = '#c8c8c8';
      rctx.fillRect(x + 2, y + 2, bw - 3, bh - 3);
    }
  }
  // Rain grime & lime efflorescence streaks
  for (let i = 0; i < 180; i++) {
    const x = (i * 43) % 256;
    const y = (i * 61) % 256;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(42,36,28,0.18)' : 'rgba(225,216,200,0.12)';
    ctx.fillRect(x, y, 4, 14 + (i % 18));
  }

  return {
    map: toTexture(c, 3, 3, false),
    bumpMap: toTexture(bc, 3, 3, true),
    roughnessMap: toTexture(rc, 3, 3, true),
  };
}

function createCorrugatedSengTextures(): SurfaceTexturePair {
  const [c, ctx] = makeCanvas(256, 256);
  const [bc, bctx] = makeCanvas(256, 256);
  const [rc, rctx] = makeCanvas(256, 256);

  ctx.fillStyle = '#a8b0b8';
  ctx.fillRect(0, 0, 256, 256);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, 256, 256);
  rctx.fillStyle = '#909090';
  rctx.fillRect(0, 0, 256, 256);

  for (let x = 0; x < 256; x += 16) {
    const g = ctx.createLinearGradient(x, 0, x + 16, 0);
    g.addColorStop(0, '#788088');
    g.addColorStop(0.5, '#d5dce2');
    g.addColorStop(1, '#788088');
    ctx.fillStyle = g;
    ctx.fillRect(x, 0, 16, 256);

    const bg = bctx.createLinearGradient(x, 0, x + 16, 0);
    bg.addColorStop(0, '#383838');
    bg.addColorStop(0.5, '#e8e8e8');
    bg.addColorStop(1, '#383838');
    bctx.fillStyle = bg;
    bctx.fillRect(x, 0, 16, 256);
  }
  // Rust streaks around horizontal sheet overlaps
  for (const ry of [84, 176]) {
    ctx.fillStyle = 'rgba(136,64,28,0.48)';
    ctx.fillRect(0, ry, 256, 7);
    rctx.fillStyle = '#e5e5e5';
    rctx.fillRect(0, ry, 256, 9);
  }
  return {
    map: toTexture(c, 3, 2, false),
    bumpMap: toTexture(bc, 3, 2, true),
    roughnessMap: toTexture(rc, 3, 2, true),
  };
}

function createCharacterFaceTexture(
  skinHex: string,
  stubbleAlpha: number,
  hasScar: boolean,
  elderLines: boolean,
): SurfaceTexturePair {
  const [c, ctx] = makeCanvas(512, 512);
  const [bc, bctx] = makeCanvas(256, 256);

  ctx.fillStyle = skinHex;
  ctx.fillRect(0, 0, 512, 512);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, 256, 256);

  // Cylindrical mapping: x = 256 is FRONT CENTER (+Z), y = 0 TOP skull, y = 512 BOTTOM neck
  // Neck shading & Adam's apple fold below jaw (y > 355)
  const neckGrad = ctx.createLinearGradient(0, 340, 0, 495);
  neckGrad.addColorStop(0, 'rgba(38,16,8,0.34)');
  neckGrad.addColorStop(0.45, 'rgba(55,26,14,0.12)');
  neckGrad.addColorStop(1, 'rgba(28,12,6,0.28)');
  ctx.fillStyle = neckGrad;
  ctx.fillRect(0, 340, 512, 172);

  // Back of head / nape subtle shadow (near x=0 and x=512)
  const napeL = ctx.createLinearGradient(0, 0, 110, 0);
  napeL.addColorStop(0, 'rgba(32,14,8,0.26)');
  napeL.addColorStop(1, 'rgba(32,14,8,0)');
  ctx.fillStyle = napeL;
  ctx.fillRect(0, 0, 110, 512);
  const napeR = ctx.createLinearGradient(512, 0, 402, 0);
  napeR.addColorStop(0, 'rgba(32,14,8,0.26)');
  napeR.addColorStop(1, 'rgba(32,14,8,0)');
  ctx.fillStyle = napeR;
  ctx.fillRect(402, 0, 110, 512);

  // Cheek warmth + under-eye orbital shading (eyes around x=204 & 308, y=190)
  for (const ex of [204, 308]) {
    const orb = ctx.createRadialGradient(ex, 196, 6, ex, 196, 46);
    orb.addColorStop(0, 'rgba(42,18,12,0.32)');
    orb.addColorStop(0.65, 'rgba(48,20,12,0.14)');
    orb.addColorStop(1, 'rgba(48,20,12,0)');
    ctx.fillStyle = orb;
    ctx.fillRect(ex - 50, 146, 100, 100);
  }

  // Cheekbone warm highlight + nose bridge highlight & nostril shadow (center x=256)
  const noseH = ctx.createLinearGradient(246, 165, 266, 252);
  noseH.addColorStop(0, 'rgba(255,220,192,0.18)');
  noseH.addColorStop(1, 'rgba(65,28,16,0.24)');
  ctx.fillStyle = noseH;
  ctx.fillRect(246, 165, 20, 88);

  // Subtle sideburns & jawline stubble / goatee (GTA SA CJ style!)
  if (stubbleAlpha > 0) {
    ctx.fillStyle = `rgba(24,18,15,${stubbleAlpha})`;
    // Mustache band (y=260..278) + goatee/chin (y=302..346)
    ctx.fillRect(224, 260, 64, 15);
    ctx.fillRect(216, 298, 80, 44);
    for (let i = 0; i < 650; i++) {
      const sx = 175 + ((i * 53) % 162);
      const sy = 248 + ((i * 79) % 108);
      if (Math.abs(sx - 256) < 76) {
        ctx.fillStyle = `rgba(18,14,12,${stubbleAlpha * 0.85})`;
        ctx.fillRect(sx, sy, 2, 2);
      }
    }
  }

  // Forehead brow wrinkle / stern lines
  ctx.strokeStyle = elderLines ? 'rgba(55,25,14,0.42)' : 'rgba(60,28,16,0.18)';
  ctx.lineWidth = elderLines ? 3.5 : 2;
  for (const fy of [128, 142]) {
    ctx.beginPath();
    ctx.moveTo(208, fy);
    ctx.quadraticCurveTo(256, fy - 5, 304, fy);
    ctx.stroke();
  }
  if (elderLines) {
    // Nasolabial laugh/frown creases
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(256 + dir * 22, 235);
      ctx.quadraticCurveTo(256 + dir * 42, 275, 256 + dir * 36, 315);
      ctx.stroke();
    }
  }

  // Cheek scar on Preman
  if (hasScar) {
    ctx.strokeStyle = '#6f2e26';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(186, 178);
    ctx.lineTo(212, 246);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(235,175,150,0.45)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(189, 178);
    ctx.lineTo(215, 246);
    ctx.stroke();
  }

  // Realistic skin pore micro-grain on albedo & bump
  for (let i = 0; i < 4200; i++) {
    const px = (i * 97) % 512;
    const py = (i * 151) % 512;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,224,200,0.05)' : 'rgba(42,16,8,0.06)';
    ctx.fillRect(px, py, 2, 2);
    if (i < 2200) {
      const bv = 114 + ((i * 23) % 28);
      bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bctx.fillRect(px * 0.5, py * 0.5, 2, 2);
    }
  }

  return {
    map: clampTex(c, false),
    bumpMap: clampTex(bc, true),
  };
}

function createHeroShirtTexture(): SurfaceTexturePair {
  const [c, ctx] = makeCanvas(512, 512);
  const [bc, bctx] = makeCanvas(256, 256);

  // Deep crimson cotton jersey base (bright enough to retain warm crimson, rich fold contrast)
  ctx.fillStyle = '#bc2b2f';
  ctx.fillRect(0, 0, 512, 512);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, 256, 256);

  // Vertical fabric folds & chest musculature shading (x=256 is center chest)
  const pecL = ctx.createRadialGradient(212, 165, 10, 212, 165, 78);
  pecL.addColorStop(0, 'rgba(255,140,120,0.22)');
  pecL.addColorStop(1, 'rgba(70,12,14,0)');
  ctx.fillStyle = pecL;
  ctx.fillRect(120, 80, 175, 170);

  const pecR = ctx.createRadialGradient(300, 165, 10, 300, 165, 78);
  pecR.addColorStop(0, 'rgba(255,140,120,0.22)');
  pecR.addColorStop(1, 'rgba(70,12,14,0)');
  ctx.fillStyle = pecR;
  ctx.fillRect(216, 80, 175, 170);

  // Center sternum & waist compression crease shadows
  const waistG = ctx.createLinearGradient(0, 340, 0, 500);
  waistG.addColorStop(0, 'rgba(42,8,10,0)');
  waistG.addColorStop(0.55, 'rgba(42,8,10,0.28)');
  waistG.addColorStop(1, 'rgba(24,4,6,0.42)');
  ctx.fillStyle = waistG;
  ctx.fillRect(0, 340, 512, 172);

  // Diagonal cloth creases at ribs & back
  ctx.strokeStyle = 'rgba(55,10,12,0.34)';
  ctx.lineWidth = 6;
  for (const [x0, y0, x1, y1] of [
    [138, 220, 232, 265],
    [374, 220, 280, 265],
    [155, 315, 240, 345],
    [357, 315, 272, 345],
    [52, 240, 118, 290],
    [460, 240, 394, 290],
  ]) {
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo((x0 + x1) * 0.5, y0 + 18, x1, y1);
    ctx.stroke();

    bctx.strokeStyle = '#565656';
    bctx.lineWidth = 4;
    bctx.beginPath();
    bctx.moveTo(x0 * 0.5, y0 * 0.5);
    bctx.lineTo(x1 * 0.5, y1 * 0.5);
    bctx.stroke();
  }

  // Ribbed crew collar at top (y=0..46) + front placket notch
  ctx.fillStyle = '#8b1b1f';
  ctx.fillRect(170, 0, 172, 38);
  ctx.strokeStyle = '#d95858';
  ctx.lineWidth = 2;
  ctx.setLineDash([5, 4]);
  ctx.strokeRect(174, 4, 164, 30);

  // Left chest utility pocket (at x=305, y=130)
  ctx.fillStyle = '#9e2125';
  ctx.fillRect(298, 128, 62, 68);
  ctx.strokeStyle = '#e06767';
  ctx.lineWidth = 2;
  ctx.strokeRect(301, 131, 56, 62);
  ctx.setLineDash([]);

  // Shoulder & bottom hem double stitching
  ctx.strokeStyle = 'rgba(235,120,115,0.45)';
  ctx.setLineDash([6, 4]);
  ctx.beginPath();
  ctx.moveTo(0, 476);
  ctx.lineTo(512, 476);
  ctx.stroke();
  ctx.setLineDash([]);

  // Subtle cotton weave grain
  for (let i = 0; i < 6500; i++) {
    const x = (i * 83) % 512;
    const y = (i * 139) % 512;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.05)';
    ctx.fillRect(x, y, 2, 2);
    if (i < 3000) {
      bctx.fillStyle = i % 2 === 0 ? '#929292' : '#6c6c6c';
      bctx.fillRect(x * 0.5, y * 0.5, 2, 2);
    }
  }

  return { map: toTexture(c, 1, 1, false), bumpMap: toTexture(bc, 1, 1, true) };
}

function createPremanVestTexture(): SurfaceTexturePair {
  const [c, ctx] = makeCanvas(512, 512);
  const [bc, bctx] = makeCanvas(256, 256);

  ctx.fillStyle = '#1f2025';
  ctx.fillRect(0, 0, 512, 512);
  bctx.fillStyle = '#7c7c7c';
  bctx.fillRect(0, 0, 256, 256);

  // Leather grain & distressed wear
  for (let i = 0; i < 5000; i++) {
    const x = (i * 71) % 512;
    const y = (i * 163) % 512;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.16)';
    ctx.fillRect(x, y, 3, 2);
    if (i < 2600) {
      bctx.fillStyle = i % 2 === 0 ? '#989898' : '#646464';
      bctx.fillRect(x * 0.5, y * 0.5, 2, 2);
    }
  }

  // Center metal zipper down x=256 + stitched panels
  ctx.fillStyle = '#8b9199';
  ctx.fillRect(252, 40, 8, 468);
  ctx.fillStyle = '#c4cbd4';
  for (let y = 44; y < 504; y += 8) {
    ctx.fillRect(251, y, 10, 4);
  }
  bctx.fillStyle = '#e0e0e0';
  bctx.fillRect(126, 20, 4, 234);

  // Twin chest pockets + brass rivets
  for (const px of [162, 286]) {
    ctx.fillStyle = '#16171b';
    ctx.fillRect(px, 128, 64, 72);
    ctx.strokeStyle = '#5a5042';
    ctx.lineWidth = 2;
    ctx.strokeRect(px, 128, 64, 72);
    ctx.fillStyle = '#d4a84f';
    ctx.beginPath();
    ctx.arc(px + 32, 146, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Back gang emblem near x=0 / x=512 (wraps seamlessly on back)
  ctx.fillStyle = '#b82a2a';
  ctx.font = 'bold 28px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('KARTEL', 0, 185);
  ctx.fillText('KARTEL', 512, 185);
  ctx.fillText('SOLO', 0, 218);
  ctx.fillText('SOLO', 512, 218);

  return { map: toTexture(c, 1, 1, false), bumpMap: toTexture(bc, 1, 1, true) };
}

function createOknumUniformTexture(): SurfaceTexturePair {
  const [c, ctx] = makeCanvas(512, 512);
  const [bc, bctx] = makeCanvas(256, 256);

  ctx.fillStyle = '#243144';
  ctx.fillRect(0, 0, 512, 512);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, 256, 256);

  // Crisp button placket & collar flaps
  ctx.fillStyle = '#1c2635';
  ctx.fillRect(240, 24, 32, 480);
  ctx.fillStyle = '#e0b84f';
  for (let y = 78; y < 440; y += 76) {
    ctx.beginPath();
    ctx.arc(256, y, 5, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const px of [162, 288]) {
    ctx.fillStyle = '#1e2939';
    ctx.fillRect(px, 128, 62, 74);
    ctx.strokeStyle = '#3c4e68';
    ctx.lineWidth = 2;
    ctx.strokeRect(px, 128, 62, 74);
    ctx.fillRect(px, 128, 62, 20);
  }
  // Gold name-plate above pocket
  ctx.fillStyle = '#d4aa3c';
  ctx.fillRect(292, 108, 48, 13);

  for (let i = 0; i < 3600; i++) {
    const x = (i * 79) % 512;
    const y = (i * 131) % 512;
    bctx.fillStyle = i % 2 === 0 ? '#909090' : '#707070';
    bctx.fillRect(x * 0.5, y * 0.5, 2, 2);
  }

  return { map: toTexture(c, 1, 1, false), bumpMap: toTexture(bc, 1, 1, true) };
}

function createBossSuitTexture(): SurfaceTexturePair {
  const [c, ctx] = makeCanvas(512, 512);
  const [bc, bctx] = makeCanvas(256, 256);

  ctx.fillStyle = '#1a1d24';
  ctx.fillRect(0, 0, 512, 512);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, 256, 256);

  // Subtle executive pinstripes
  ctx.fillStyle = 'rgba(205,212,225,0.08)';
  for (let x = 0; x < 512; x += 14) {
    ctx.fillRect(x, 0, 2, 512);
  }
  // White dress shirt V-neck & red silk tie at front center (x=256)
  ctx.fillStyle = '#ece9e1';
  ctx.beginPath();
  ctx.moveTo(212, 24);
  ctx.lineTo(300, 24);
  ctx.lineTo(256, 210);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#a81c22';
  ctx.beginPath();
  ctx.moveTo(246, 28);
  ctx.lineTo(266, 28);
  ctx.lineTo(264, 195);
  ctx.lineTo(256, 216);
  ctx.lineTo(248, 195);
  ctx.closePath();
  ctx.fill();

  // Suit lapels + gold corrupt-official lapel pin
  ctx.fillStyle = '#12141a';
  ctx.beginPath();
  ctx.moveTo(205, 22);
  ctx.lineTo(248, 220);
  ctx.lineTo(188, 185);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(307, 22);
  ctx.lineTo(264, 220);
  ctx.lineTo(324, 185);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#f2c64b';
  ctx.beginPath();
  ctx.arc(308, 128, 6, 0, Math.PI * 2);
  ctx.fill();

  for (let i = 0; i < 2500; i++) {
    bctx.fillStyle = i % 2 === 0 ? '#8c8c8c' : '#747474';
    bctx.fillRect((i * 53) % 256, (i * 97) % 256, 2, 2);
  }
  return { map: toTexture(c, 1, 1, false), bumpMap: toTexture(bc, 1, 1, true) };
}

function createWargaBatikShirtTexture(): SurfaceTexturePair {
  const [c, ctx] = makeCanvas(512, 512);
  const [bc, bctx] = makeCanvas(256, 256);

  ctx.fillStyle = '#734221';
  ctx.fillRect(0, 0, 512, 512);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, 256, 256);

  for (let y = 0; y < 512; y += 36) {
    for (let x = 0; x < 512; x += 36) {
      ctx.strokeStyle = '#d8b46e';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(x + 18, y + 18, 12, 5.5, Math.PI / 4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(x + 18, y + 18, 12, 5.5, -Math.PI / 4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#f2dec0';
      ctx.beginPath();
      ctx.arc(x + 18, y + 18, 2.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // Shirt button placket & collar
  ctx.fillStyle = '#5c3318';
  ctx.fillRect(244, 20, 24, 488);
  ctx.fillStyle = '#f2dec0';
  for (let y = 70; y < 450; y += 72) {
    ctx.beginPath();
    ctx.arc(256, y, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 3000; i++) {
    bctx.fillStyle = i % 2 === 0 ? '#8e8e8e' : '#727272';
    bctx.fillRect((i * 61) % 256, (i * 103) % 256, 2, 2);
  }
  return { map: toTexture(c, 1, 1, false), bumpMap: toTexture(bc, 1, 1, true) };
}

function createDenimPantsTexture(): SurfaceTexturePair {
  const [c, ctx] = makeCanvas(512, 512);
  const [bc, bctx] = makeCanvas(256, 256);

  ctx.fillStyle = '#24354e';
  ctx.fillRect(0, 0, 512, 512);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, 256, 256);

  // Stone-washed front thigh & knee highlights centered at u=0.5 (x=256)
  const thighWash = ctx.createRadialGradient(256, 225, 16, 256, 240, 145);
  thighWash.addColorStop(0, 'rgba(130,165,212,0.34)');
  thighWash.addColorStop(0.65, 'rgba(90,122,170,0.16)');
  thighWash.addColorStop(1, 'rgba(20,30,46,0)');
  ctx.fillStyle = thighWash;
  ctx.fillRect(100, 70, 312, 340);

  // Horizontal hip whisker folds & knee creases
  ctx.strokeStyle = 'rgba(140,175,218,0.28)';
  ctx.lineWidth = 3;
  for (const [y, span] of [
    [68, 70],
    [88, 82],
    [248, 56],
    [264, 62],
  ]) {
    ctx.beginPath();
    ctx.moveTo(256 - span, y);
    ctx.quadraticCurveTo(256, y + 8, 256 + span, y);
    ctx.stroke();
  }

  // Gold-tan denim outer side seam stitching (at x=128 & 384)
  ctx.strokeStyle = '#c89242';
  ctx.lineWidth = 2.5;
  ctx.setLineDash([7, 5]);
  for (const sx of [128, 384]) {
    ctx.beginPath();
    ctx.moveTo(sx, 0);
    ctx.lineTo(sx, 512);
    ctx.stroke();
  }
  ctx.setLineDash([]);

  // Back pockets (near x=0 / x=512, y=28..95)
  ctx.strokeStyle = '#c89242';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(-28, 32, 62, 64);
  ctx.strokeRect(478, 32, 62, 64);

  // Subtle ankle mud/dust gradient
  const ankleDust = ctx.createLinearGradient(0, 420, 0, 512);
  ankleDust.addColorStop(0, 'rgba(40,34,26,0)');
  ankleDust.addColorStop(1, 'rgba(40,34,26,0.42)');
  ctx.fillStyle = ankleDust;
  ctx.fillRect(0, 420, 512, 92);

  // Diagonal denim twill weave bump
  for (let y = 0; y < 256; y += 2) {
    for (let x = 0; x < 256; x += 2) {
      const diag = ((x + y * 2) & 4) === 0;
      bctx.fillStyle = diag ? '#989898' : '#6c6c6c';
      bctx.fillRect(x, y, 2, 2);
    }
  }

  return { map: toTexture(c, 1, 1, false), bumpMap: toTexture(bc, 1, 1, true) };
}

function createVehiclePlateTexture(plateCode = 'AD 1945 SR', exp = '08·29'): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 84);
  ctx.fillStyle = '#121317';
  ctx.fillRect(0, 0, 256, 84);
  ctx.strokeStyle = '#d8dce2';
  ctx.lineWidth = 4;
  ctx.strokeRect(5, 5, 246, 74);

  ctx.fillStyle = '#f5f6f8';
  ctx.textAlign = 'center';
  ctx.font = 'bold 34px "Courier New", monospace';
  ctx.fillText(plateCode, 128, 46, 224);
  ctx.font = 'bold 17px "Courier New", monospace';
  ctx.fillStyle = '#c8cdd6';
  ctx.fillText(exp, 128, 69);
  return clampTex(c, false);
}

function createCarGrilleTexture(): SurfaceTexturePair {
  const [c, ctx] = makeCanvas(256, 96);
  const [bc, bctx] = makeCanvas(256, 96);
  ctx.fillStyle = '#17191d';
  ctx.fillRect(0, 0, 256, 96);
  bctx.fillStyle = '#202020';
  bctx.fillRect(0, 0, 256, 96);

  // Honeycomb slats & outer chrome bezel
  ctx.fillStyle = '#40454e';
  bctx.fillStyle = '#d0d0d0';
  for (let y = 12; y < 86; y += 14) {
    ctx.fillRect(8, y, 240, 5);
    bctx.fillRect(8, y, 240, 5);
  }
  for (let x = 16; x < 244; x += 18) {
    ctx.fillRect(x, 8, 4, 80);
  }
  ctx.strokeStyle = '#cfd4dc';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, 250, 90);
  // Center emblem diamond
  ctx.fillStyle = '#e2e6ed';
  ctx.beginPath();
  ctx.ellipse(128, 48, 16, 10, 0, 0, Math.PI * 2);
  ctx.fill();

  return { map: clampTex(c, false), bumpMap: clampTex(bc, true) };
}

function createAlloyRimTexture(): SurfaceTexturePair {
  const [c, ctx] = makeCanvas(256, 256);
  const [bc, bctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#1d2026'; // dark brake disc background
  ctx.fillRect(0, 0, 256, 256);
  bctx.fillStyle = '#404040';
  bctx.fillRect(0, 0, 256, 256);

  // Brake rotor disc + red sporty caliper
  ctx.fillStyle = '#626872';
  ctx.beginPath();
  ctx.arc(128, 128, 92, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#a82222';
  ctx.fillRect(168, 94, 34, 68);

  // 5-spoke brushed alloy rim
  ctx.strokeStyle = '#cfd5de';
  ctx.lineWidth = 22;
  ctx.beginPath();
  ctx.arc(128, 128, 112, 0, Math.PI * 2);
  ctx.stroke();

  bctx.strokeStyle = '#e8e8e8';
  bctx.lineWidth = 22;
  bctx.beginPath();
  bctx.arc(128, 128, 112, 0, Math.PI * 2);
  bctx.stroke();

  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
    const x2 = 128 + Math.cos(a) * 110;
    const y2 = 128 + Math.sin(a) * 110;
    ctx.strokeStyle = '#d4dae3';
    ctx.lineWidth = 20;
    ctx.beginPath();
    ctx.moveTo(128, 128);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    bctx.strokeStyle = '#dadada';
    bctx.lineWidth = 20;
    bctx.beginPath();
    bctx.moveTo(128, 128);
    bctx.lineTo(x2, y2);
    bctx.stroke();
  }

  // Center hub & 4 lug nuts
  ctx.fillStyle = '#aeb5c0';
  ctx.beginPath();
  ctx.arc(128, 128, 30, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#252830';
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    ctx.beginPath();
    ctx.arc(128 + Math.cos(a) * 17, 128 + Math.sin(a) * 17, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }

  return { map: clampTex(c, false), bumpMap: clampTex(bc, true) };
}

export function createGraffitiMuralTexture(variant: 0 | 1 | 2): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 256);
  ctx.fillStyle = variant === 0 ? '#cfc4ae' : variant === 1 ? '#b8b0a0' : '#c6baa3';
  ctx.fillRect(0, 0, 512, 256);

  // Peeling plaster & damp base stain
  const damp = ctx.createLinearGradient(0, 140, 0, 256);
  damp.addColorStop(0, 'rgba(35,34,26,0)');
  damp.addColorStop(1, 'rgba(38,38,28,0.52)');
  ctx.fillStyle = damp;
  ctx.fillRect(0, 140, 512, 116);

  if (variant === 0) {
    // Street pilox mural "LAWAN KORUPSI" + worn posters
    ctx.save();
    ctx.translate(215, 118);
    ctx.rotate(-0.08);
    ctx.font = '900 44px "Impact", "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 8;
    ctx.strokeStyle = '#181a1f';
    ctx.strokeText('LAWAN KORUPSI!', 0, 0);
    ctx.fillStyle = '#e03e36';
    ctx.fillText('LAWAN KORUPSI!', 0, 0);
    ctx.restore();

    ctx.fillStyle = '#f2e6b8';
    ctx.fillRect(390, 62, 92, 112);
    ctx.fillStyle = '#1c3d7a';
    ctx.font = 'bold 14px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('SEDOT WC', 436, 95);
    ctx.fillText('MURAH SOLO', 436, 115);
    ctx.fillStyle = '#b82525';
    ctx.fillText('0812-XXXX', 436, 145);
  } else if (variant === 1) {
    ctx.save();
    ctx.translate(245, 122);
    ctx.rotate(0.05);
    ctx.font = '900 48px "Impact", sans-serif';
    ctx.textAlign = 'center';
    ctx.strokeStyle = '#111216';
    ctx.lineWidth = 8;
    ctx.strokeText('SOLO MERDEKA', 0, 0);
    ctx.fillStyle = '#e8b63a';
    ctx.fillText('SOLO MERDEKA', 0, 0);
    ctx.restore();

    ctx.fillStyle = '#d62828';
    ctx.fillRect(34, 48, 86, 116);
    ctx.fillStyle = '#fff5d6';
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('ORGEN TUNGGAL', 77, 86);
    ctx.fillText('MALAM MINGGU', 77, 108);
    ctx.fillText('ALUN-ALUN', 77, 130);
  } else {
    ctx.save();
    ctx.translate(256, 115);
    ctx.rotate(-0.04);
    ctx.font = '900 40px "Impact", sans-serif';
    ctx.textAlign = 'center';
    ctx.strokeStyle = '#161616';
    ctx.lineWidth = 7;
    ctx.strokeText('USUT DANA MBG!', 0, 0);
    ctx.fillStyle = '#36a868';
    ctx.fillText('USUT DANA MBG!', 0, 0);
    ctx.restore();
  }

  // Spray speckles
  for (let i = 0; i < 600; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(20,20,20,0.16)' : 'rgba(220,210,190,0.12)';
    ctx.fillRect((i * 89) % 512, (i * 127) % 256, 2, 2);
  }
  return clampTex(c, false);
}

export function createWarungBannerTexture(
  title: string,
  subtitle: string,
  bgHex: string,
  accentHex: string,
  badgeText = 'MURAH MERIAH',
): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 192);
  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 512, 192);

  // Decorative Indonesian PKL banner diagonal bands
  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 0, 512, 22);
  ctx.fillRect(0, 170, 512, 22);

  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = 'rgba(0,0,0,0.65)';
  ctx.lineWidth = 7;
  ctx.textAlign = 'center';
  ctx.font = '900 42px "Trebuchet MS", sans-serif';
  ctx.strokeText(title, 256, 86, 480);
  ctx.fillText(title, 256, 86, 480);

  ctx.fillStyle = '#fff0a8';
  ctx.font = 'bold 24px "Trebuchet MS", sans-serif';
  ctx.strokeText(subtitle, 256, 128, 476);
  ctx.fillText(subtitle, 256, 128, 476);

  ctx.fillStyle = '#d92b2b';
  ctx.fillRect(166, 140, 180, 24);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 14px "Trebuchet MS", sans-serif';
  ctx.fillText(badgeText, 256, 157);

  // Weathering dust fold lines
  ctx.fillStyle = 'rgba(20,16,12,0.14)';
  ctx.fillRect(0, 0, 512, 6);
  for (let x = 64; x < 512; x += 96) {
    ctx.fillRect(x, 0, 2, 192);
  }
  return clampTex(c, false);
}

export interface MaterialPbrBank {
  stucco: SurfaceTexturePair;
  brickWall: SurfaceTexturePair;
  corrugatedSeng: SurfaceTexturePair;
  roofTile: SurfaceTexturePair;
  woodGrain: SurfaceTexturePair;
  clothWeave: SurfaceTexturePair;
  batikMap: THREE.CanvasTexture;
  denimPants: SurfaceTexturePair;
  heroShirt: SurfaceTexturePair;
  premanVest: SurfaceTexturePair;
  oknumUniform: SurfaceTexturePair;
  bossSuit: SurfaceTexturePair;
  wargaBatikShirt: SurfaceTexturePair;
  heroFace: SurfaceTexturePair;
  premanFace: SurfaceTexturePair;
  oknumFace: SurfaceTexturePair;
  bossFace: SurfaceTexturePair;
  wargaFace: SurfaceTexturePair;
  carPlateTex: THREE.CanvasTexture;
  carGrille: SurfaceTexturePair;
  alloyRim: SurfaceTexturePair;
}

let cachedPbrBank: MaterialPbrBank | null = null;

export function getMaterialPbrBank(): MaterialPbrBank {
  if (cachedPbrBank) return cachedPbrBank;

  // 1. Tropical weathered stucco plaster (peeling + rain stains + grime)
  const [sc, sctx] = makeCanvas(256, 256);
  const [sbc, sbctx] = makeCanvas(256, 256);
  const [src, srctx] = makeCanvas(256, 256);
  sctx.fillStyle = '#efeae1';
  sctx.fillRect(0, 0, 256, 256);
  sbctx.fillStyle = '#808080';
  sbctx.fillRect(0, 0, 256, 256);
  srctx.fillStyle = '#d4d4d4';
  srctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 4200; i++) {
    const x = (i * 89) % 256;
    const y = (i * 151) % 256;
    const v = 216 + (i % 34);
    sctx.fillStyle = `rgb(${v},${v},${v})`;
    sctx.fillRect(x, y, 2, 2);
    const bv = 98 + ((i * 13) % 58);
    sbctx.fillStyle = `rgb(${bv},${bv},${bv})`;
    sbctx.fillRect(x, y, 2, 2);
  }
  // Peeling plaster patches + rain streaks
  for (let i = 0; i < 24; i++) {
    const px = (i * 67) % 230;
    const py = (i * 97) % 230;
    sctx.fillStyle = 'rgba(130,115,96,0.22)';
    sctx.fillRect(px, py, 14 + (i % 16), 8 + (i % 14));
    sbctx.fillStyle = '#525252';
    sbctx.fillRect(px, py, 14 + (i % 16), 8 + (i % 14));
  }
  const dampGrad = sctx.createLinearGradient(0, 178, 0, 256);
  dampGrad.addColorStop(0, 'rgba(54,50,42,0)');
  dampGrad.addColorStop(1, 'rgba(48,45,36,0.24)');
  sctx.fillStyle = dampGrad;
  sctx.fillRect(0, 178, 256, 78);

  // 2. Terracotta Genteng tile courses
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
    rGrad.addColorStop(1, '#929292');
    tctx.fillStyle = rGrad;
    tctx.fillRect(0, ry, 256, 32);

    const bGrad = tbctx.createLinearGradient(0, ry, 0, ry + 32);
    bGrad.addColorStop(0, '#5a5a5a');
    bGrad.addColorStop(0.7, '#dedede');
    bGrad.addColorStop(1, '#2a2a2a');
    tbctx.fillStyle = bGrad;
    tbctx.fillRect(0, ry, 256, 32);

    for (let col = 0; col < 8; col++) {
      const cx = col * 32 + (row % 2) * 16;
      tctx.fillStyle = 'rgba(0,0,0,0.16)';
      tctx.fillRect(cx % 256, ry, 2, 32);
      tbctx.fillStyle = '#3e3e3e';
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
    const tone = 212 + ((x * 29) % 38);
    wctx.fillStyle = `rgb(${tone},${tone},${tone})`;
    wctx.fillRect(x, 0, 2, 256);
    const bt = 94 + ((x * 19) % 62);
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

  // 5. Traditional Solo Kawung-Parang Batik texture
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
    brickWall: createBrickWallTextures(),
    corrugatedSeng: createCorrugatedSengTextures(),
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
    denimPants: createDenimPantsTexture(),
    heroShirt: createHeroShirtTexture(),
    premanVest: createPremanVestTexture(),
    oknumUniform: createOknumUniformTexture(),
    bossSuit: createBossSuitTexture(),
    wargaBatikShirt: createWargaBatikShirtTexture(),
    heroFace: createCharacterFaceTexture('#b97c58', 0.28, false, false),
    premanFace: createCharacterFaceTexture('#a36a48', 0.45, true, false),
    oknumFace: createCharacterFaceTexture('#b27856', 0.16, false, false),
    bossFace: createCharacterFaceTexture('#bf8966', 0.36, false, true),
    wargaFace: createCharacterFaceTexture('#b67c59', 0.10, false, false),
    carPlateTex: createVehiclePlateTexture('AD 1945 SR', '08·29'),
    carGrille: createCarGrilleTexture(),
    alloyRim: createAlloyRimTexture(),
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
  grad.addColorStop(1, 'rgba(28,22,16,0.34)');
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
