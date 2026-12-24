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
}

export function createAsphaltTextures(repeatX = 1, repeatY = 14): SurfaceTexturePair {
  const [c, ctx] = makeCanvas(512, 512);
  const [bc, bctx] = makeCanvas(256, 256);

  ctx.fillStyle = '#33363b';
  ctx.fillRect(0, 0, 512, 512);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, 256, 256);

  // Tire wear tracks along left and right lanes
  const leftTrack = ctx.createLinearGradient(88, 0, 180, 0);
  leftTrack.addColorStop(0, 'rgba(20,22,25,0)');
  leftTrack.addColorStop(0.5, 'rgba(20,22,25,0.22)');
  leftTrack.addColorStop(1, 'rgba(20,22,25,0)');
  ctx.fillStyle = leftTrack;
  ctx.fillRect(88, 0, 92, 512);

  const rightTrack = ctx.createLinearGradient(332, 0, 424, 0);
  rightTrack.addColorStop(0, 'rgba(20,22,25,0)');
  rightTrack.addColorStop(0.5, 'rgba(20,22,25,0.22)');
  rightTrack.addColorStop(1, 'rgba(20,22,25,0)');
  ctx.fillStyle = rightTrack;
  ctx.fillRect(332, 0, 92, 512);

  // Aggregate road speckle + height bump grain
  for (let i = 0; i < 6500; i++) {
    const x = (i * 73) % 512;
    const y = (i * 197) % 512;
    const v = 42 + (i % 28);
    ctx.fillStyle = `rgb(${v},${v + 1},${v + 3})`;
    ctx.fillRect(x, y, 2, 2);

    if (i < 4200) {
      const bv = 92 + ((i * 17) % 72);
      bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bctx.fillRect((x * 0.5) | 0, (y * 0.5) | 0, 2, 2);
    }
  }

  // Subtle asphalt crack lines
  ctx.strokeStyle = 'rgba(20,20,22,0.38)';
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
  };
}

export function createSidewalkTextures(): SurfaceTexturePair {
  const [c, ctx] = makeCanvas(256, 256);
  const [bc, bctx] = makeCanvas(256, 256);

  ctx.fillStyle = '#8b8378';
  ctx.fillRect(0, 0, 256, 256);
  bctx.fillStyle = '#404040'; // mortar joints recessed
  bctx.fillRect(0, 0, 256, 256);

  // Solo Slamet Riyadi reddish-terracotta & cream paving grid
  const tile = 64;
  for (let y = 0; y < 256; y += tile) {
    for (let x = 0; x < 256; x += tile) {
      const alt = ((x + y) / tile) % 2 === 0;
      ctx.fillStyle = alt ? '#b37a5d' : '#c9bca8';
      ctx.fillRect(x + 3, y + 3, tile - 6, tile - 6);
      ctx.fillStyle = alt ? '#c2886b' : '#d5c9b6';
      ctx.fillRect(x + 6, y + 6, tile - 14, tile - 14);

      bctx.fillStyle = '#d4d4d4';
      bctx.fillRect(x + 3, y + 3, tile - 6, tile - 6);
    }
  }

  // Subtle surface grain on paving stones
  for (let i = 0; i < 1200; i++) {
    const px = (i * 53) % 256;
    const py = (i * 97) % 256;
    const gv = i % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.07)';
    ctx.fillStyle = gv;
    ctx.fillRect(px, py, 2, 2);
  }

  return {
    map: toTexture(c, 4, 28, false),
    bumpMap: toTexture(bc, 4, 28, true),
  };
}

export function createGroundTextures(): SurfaceTexturePair {
  const [c, ctx] = makeCanvas(256, 256);
  const [bc, bctx] = makeCanvas(256, 256);

  ctx.fillStyle = '#4a6536';
  ctx.fillRect(0, 0, 256, 256);
  bctx.fillStyle = '#7c7c7c';
  bctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 2400; i++) {
    const x = (i * 47) % 256;
    const y = (i * 113) % 256;
    ctx.fillStyle = i % 4 === 0 ? '#607d46' : i % 3 === 0 ? '#3f562d' : '#536e3b';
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

  ctx.fillStyle = '#8b8277';
  ctx.fillRect(0, 0, 256, 256);
  bctx.fillStyle = '#484848';
  bctx.fillRect(0, 0, 256, 256);

  const w = 64;
  const h = 32;
  for (let row = 0; row < 8; row++) {
    const offset = (row % 2) * (w / 2);
    for (let col = -1; col < 5; col++) {
      const x = col * w + offset;
      const y = row * h;
      const shade = ((row * 5 + col * 3) & 3) * 6;
      ctx.fillStyle = `rgb(${168 + shade},${156 + shade},${142 + shade})`;
      ctx.fillRect(x + 2, y + 2, w - 4, h - 4);
      bctx.fillStyle = '#cecece';
      bctx.fillRect(x + 2, y + 2, w - 4, h - 4);
    }
  }

  return {
    map: toTexture(c, repeatX, repeatY, false),
    bumpMap: toTexture(bc, repeatX, repeatY, true),
  };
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
