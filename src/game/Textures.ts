import * as THREE from 'three';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function toTexture(canvas: HTMLCanvasElement, repeatX = 1, repeatY = 1): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  return tex;
}

export function createAsphaltTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#36383c';
  ctx.fillRect(0, 0, 512, 512);

  // Grainy road texture
  for (let i = 0; i < 4500; i++) {
    const x = (i * 73) % 512;
    const y = (i * 197) % 512;
    const v = 46 + (i % 24);
    ctx.fillStyle = `rgb(${v},${v + 1},${v + 3})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // White edge lines
  ctx.fillStyle = '#dad7cf';
  ctx.fillRect(14, 0, 8, 512);
  ctx.fillRect(490, 0, 8, 512);

  // Yellow Indonesian road divider dashes
  ctx.fillStyle = '#e8b938';
  for (let y = 16; y < 512; y += 96) {
    ctx.fillRect(250, y, 12, 52);
  }

  return toTexture(c, 1, 14);
}

export function createSidewalkTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#a89f91';
  ctx.fillRect(0, 0, 256, 256);

  // Solo Slamet Riyadi reddish-terracotta & cream paving grid
  const tile = 64;
  for (let y = 0; y < 256; y += tile) {
    for (let x = 0; x < 256; x += tile) {
      const alt = ((x + y) / tile) % 2 === 0;
      ctx.fillStyle = alt ? '#b37a5d' : '#c7baa7';
      ctx.fillRect(x + 2, y + 2, tile - 4, tile - 4);
    }
  }
  return toTexture(c, 4, 28);
}

export function createGroundTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#4f683a';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1800; i++) {
    const x = (i * 47) % 256;
    const y = (i * 113) % 256;
    ctx.fillStyle = i % 3 === 0 ? '#5c7844' : '#455c32';
    ctx.fillRect(x, y, 3, 3);
  }
  return toTexture(c, 22, 22);
}

export function createSignTexture(
  title: string,
  subtitle: string,
  bgColor = '#1c3b6e',
  accent = '#f4d35e',
  textColor = '#ffffff'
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

  // Subtle grime at base
  const grad = ctx.createLinearGradient(0, 180, 0, 256);
  grad.addColorStop(0, 'rgba(0,0,0,0)');
  grad.addColorStop(1, 'rgba(28,22,16,0.28)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 180, 256, 76);

  // Upper floor windows with Indonesian wooden shutters
  for (const wx of [34, 108, 182]) {
    ctx.fillStyle = '#5c3c24';
    ctx.fillRect(wx - 5, 36, 50, 62);
    ctx.fillStyle = windowColor;
    ctx.fillRect(wx, 41, 40, 52);
    ctx.fillStyle = 'rgba(255,230,170,0.35)';
    ctx.fillRect(wx + 4, 45, 14, 20);
  }

  // Rolling door / storefront below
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
