import * as THREE from 'three';
import { CrestStyleId, HOUSES, HouseConfig, HouseId, RUNE_STYLES, RuneStyleId, WOOD_FINISHES, WoodFinishId } from './types';
import { drawNationCrestOnCanvas, getTeamConfig, isNationId, TeamId } from './tournaments';

export interface PitchTextureSet {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

/**
 * Generates high-resolution stylized PBR turf textures (1024x1024)
 * with alternating mowed grass stripes, crisp white pitch markings,
 * subtle grass grain, and realistic dirt wear around goal post bases.
 */
export function createStylizedPitchTextures(): PitchTextureSet {
  const size = 2048;
  const s = size / 1024;

  // 1. Albedo / Color map
  const cCanvas = document.createElement('canvas');
  cCanvas.width = size;
  cCanvas.height = size;
  const ctx = cCanvas.getContext('2d')!;

  // Base vibrant high-saturation sunlit emerald championship grass
  ctx.fillStyle = '#24873e';
  ctx.fillRect(0, 0, size, size);

  // Alternating crisp mowed stripes with rich deep/sunlit contrast
  const stripeCount = 26;
  const stripeH = size / stripeCount;
  for (let i = 0; i < stripeCount; i++) {
    const isLight = i % 2 === 0;
    const grad = ctx.createLinearGradient(0, i * stripeH, 0, (i + 1) * stripeH);
    if (isLight) {
      grad.addColorStop(0, '#36ad50');
      grad.addColorStop(0.5, '#3fc05b');
      grad.addColorStop(1, '#32a44b');
    } else {
      grad.addColorStop(0, '#22833c');
      grad.addColorStop(0.5, '#289444');
      grad.addColorStop(1, '#1f7a37');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, i * stripeH, size, stripeH + 1);
  }

  // Organic macro tonal variation across the turf so it never looks flat
  for (let i = 0; i < 42; i++) {
    const gx = Math.random() * size;
    const gy = Math.random() * size;
    const gr = (90 + Math.random() * 190) * s;
    const g = ctx.createRadialGradient(gx, gy, 0, gx, gy, gr);
    if (i % 2 === 0) {
      g.addColorStop(0, 'rgba(98, 224, 118, 0.08)');
      g.addColorStop(1, 'rgba(98, 224, 118, 0.0)');
    } else {
      g.addColorStop(0, 'rgba(14, 62, 28, 0.09)');
      g.addColorStop(1, 'rgba(14, 62, 28, 0.0)');
    }
    ctx.fillStyle = g;
    ctx.fillRect(gx - gr, gy - gr, gr * 2, gr * 2);
  }

  // Fine directional grass micro-blade grain
  for (let i = 0; i < 28000; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const bright = Math.random() > 0.48;
    ctx.fillStyle = bright ? 'rgba(150, 245, 145, 0.14)' : 'rgba(14, 58, 24, 0.13)';
    ctx.fillRect(x, y, (1.2 + Math.random() * 1.4) * s, (3.5 + Math.random() * 5.0) * s);
  }

  // Clean stylized arena zone tint around goal bases
  const drawGoalZone = (cx: number, cy: number, rx: number, ry: number) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, ry / rx);
    const g = ctx.createRadialGradient(0, 0, rx * 0.15, 0, 0, rx);
    g.addColorStop(0, 'rgba(0, 215, 255, 0.16)');
    g.addColorStop(0.65, 'rgba(255, 255, 255, 0.07)');
    g.addColorStop(1, 'rgba(0, 215, 255, 0.0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };
  drawGoalZone(size * 0.5, size * 0.133, 125 * s, 48 * s);
  drawGoalZone(size * 0.5, size * 0.867, 125 * s, 48 * s);

  // Clean architectural slate perimeter track near stands
  ctx.strokeStyle = 'rgba(20, 34, 56, 0.48)';
  ctx.lineWidth = 26 * s;
  ctx.beginPath();
  ctx.ellipse(size * 0.5, size * 0.5, size * 0.475, size * 0.475, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Electric cyan outer accent rim inside track
  ctx.strokeStyle = 'rgba(0, 229, 255, 0.65)';
  ctx.lineWidth = 4 * s;
  ctx.beginPath();
  ctx.ellipse(size * 0.5, size * 0.5, size * 0.458, size * 0.46, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Crisp pure-white esports field markings with subtle chalk edge texture
  ctx.strokeStyle = 'rgba(248, 252, 255, 0.94)';
  ctx.lineWidth = 5.4 * s;

  // Outer pitch oval touchline
  ctx.beginPath();
  ctx.ellipse(size * 0.5, size * 0.5, size * 0.44, size * 0.445, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Halfway line
  ctx.beginPath();
  ctx.moveTo(size * 0.06, size * 0.5);
  ctx.lineTo(size * 0.94, size * 0.5);
  ctx.stroke();

  // Center circle + crisp cyan inner accent ring + center spot
  ctx.beginPath();
  ctx.arc(size * 0.5, size * 0.5, size * 0.095, 0, Math.PI * 2);
  ctx.stroke();

  ctx.save();
  ctx.strokeStyle = 'rgba(0, 229, 255, 0.68)';
  ctx.lineWidth = 2.8 * s;
  ctx.beginPath();
  ctx.arc(size * 0.5, size * 0.5, size * 0.082, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(size * 0.5, size * 0.5, 6.2 * s, 0, Math.PI * 2);
  ctx.fill();

  // Scoring semi-circle arcs at both ends
  ctx.beginPath();
  ctx.arc(size * 0.5, size * 0.133, size * 0.12, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(size * 0.5, size * 0.867, size * 0.12, 1.15 * Math.PI, 1.85 * Math.PI);
  ctx.stroke();

  // Subtle turf scuffs across pitch lines so markings feel painted onto real grass blades
  for (let i = 0; i < 420; i++) {
    const a = Math.random() * Math.PI * 2;
    const isCircle = i < 160;
    const lx = isCircle
      ? size * 0.5 + Math.cos(a) * size * 0.095
      : size * 0.5 + Math.cos(a) * size * 0.44;
    const ly = isCircle
      ? size * 0.5 + Math.sin(a) * size * 0.095
      : size * 0.5 + Math.sin(a) * size * 0.445;
    ctx.fillStyle = 'rgba(34, 130, 58, 0.34)';
    ctx.fillRect(lx + (Math.random() - 0.5) * 6 * s, ly + (Math.random() - 0.5) * 6 * s, 2.5 * s, 3.2 * s);
  }

  // 2. Bump map (fine grass blade micro-relief)
  const bCanvas = document.createElement('canvas');
  bCanvas.width = 512;
  bCanvas.height = 512;
  const bCtx = bCanvas.getContext('2d')!;
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 14000; i++) {
    const v = 78 + Math.floor(Math.random() * 100);
    bCtx.fillStyle = `rgb(${v},${v},${v})`;
    bCtx.fillRect(Math.random() * 512, Math.random() * 512, 1.6, 3.4);
  }

  // 3. Roughness map (mowed stripes have subtle directional sheen difference)
  const rCanvas = document.createElement('canvas');
  rCanvas.width = 512;
  rCanvas.height = 512;
  const rCtx = rCanvas.getContext('2d')!;
  const rStripeH = 512 / stripeCount;
  for (let i = 0; i < stripeCount; i++) {
    rCtx.fillStyle = i % 2 === 0 ? '#bdbdbd' : '#dcdcdc';
    rCtx.fillRect(0, i * rStripeH, 512, rStripeH + 1);
  }
  for (let i = 0; i < 6000; i++) {
    const v = 175 + Math.floor(Math.random() * 55);
    rCtx.fillStyle = `rgb(${v},${v},${v})`;
    rCtx.fillRect(Math.random() * 512, Math.random() * 512, 2, 3);
  }

  const map = new THREE.CanvasTexture(cCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  const bumpMap = new THREE.CanvasTexture(bCanvas);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(14, 18);

  const roughnessMap = new THREE.CanvasTexture(rCanvas);

  return { map, bumpMap, roughnessMap };
}

/**
 * Generates a checkered house tower facade texture with original geometric crest motifs
 * (100% original emblems: flame diamond, tidal wave, wind chevron, crystal shield).
 */
export function createHouseTowerTexture(house: HouseConfig): THREE.CanvasTexture {
  const w = 256;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const cols = 4;
  const rows = 8;
  const cw = w / cols;
  const ch = h / rows;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const primary = (r + c) % 2 === 0;
      ctx.fillStyle = primary ? house.primaryHex : house.secondaryHex;
      ctx.fillRect(c * cw, r * ch, cw, ch);

      // Subtle woven fabric shading & border seam
      ctx.strokeStyle = 'rgba(20, 15, 10, 0.28)';
      ctx.lineWidth = 2;
      ctx.strokeRect(c * cw + 1, r * ch + 1, cw - 2, ch - 2);

      // Draw original geometric emblem in alternating squares
      const cx = (c + 0.5) * cw;
      const cy = (r + 0.5) * ch;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.fillStyle = primary ? house.secondaryHex : house.primaryHex;
      ctx.globalAlpha = 0.72;

      if (house.id === 'IGNIS') {
        // Stylized flame / solar star
        ctx.beginPath();
        ctx.moveTo(0, -16);
        ctx.quadraticCurveTo(13, -4, 9, 12);
        ctx.lineTo(0, 6);
        ctx.lineTo(-9, 12);
        ctx.quadraticCurveTo(-13, -4, 0, -16);
        ctx.fill();
      } else if (house.id === 'AQUAR') {
        // Stylized twin tidal waves
        ctx.beginPath();
        ctx.moveTo(-14, 4);
        ctx.quadraticCurveTo(-7, -14, 0, 0);
        ctx.quadraticCurveTo(7, 14, 14, -4);
        ctx.lineTo(14, 8);
        ctx.quadraticCurveTo(7, 18, 0, 8);
        ctx.quadraticCurveTo(-7, -2, -14, 12);
        ctx.closePath();
        ctx.fill();
      } else if (house.id === 'AURA') {
        // Stylized soaring wing chevron
        ctx.beginPath();
        ctx.moveTo(0, -14);
        ctx.lineTo(15, 2);
        ctx.lineTo(10, 8);
        ctx.lineTo(0, -2);
        ctx.lineTo(-10, 8);
        ctx.lineTo(-15, 2);
        ctx.closePath();
        ctx.fill();
      } else {
        // TERRA: faceted diamond crystal
        ctx.beginPath();
        ctx.moveTo(0, -15);
        ctx.lineTo(12, 0);
        ctx.lineTo(0, 15);
        ctx.lineTo(-12, 0);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
  }

  // Timber frame trim lines along edges
  ctx.fillStyle = '#3d2817';
  ctx.fillRect(0, 0, 10, h);
  ctx.fillRect(w - 10, 0, 10, h);
  ctx.fillRect(0, 0, w, 12);
  ctx.fillRect(0, h - 14, w, 14);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Generates striped house tent roof texture.
 */
export function createTentRoofTexture(primaryHex: string, secondaryHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const stripes = 8;
  const sw = 256 / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? primaryHex : secondaryHex;
    ctx.fillRect(i * sw, 0, sw, 128);
  }
  // Subtle canvas fold shading
  const grad = ctx.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, 'rgba(0,0,0,0.22)');
  grad.addColorStop(0.5, 'rgba(255,255,255,0.06)');
  grad.addColorStop(1, 'rgba(0,0,0,0.3)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 128);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates warm carved wood-grain texture for brooms, stands, and first-person viewmodel.
 */
export function createWoodGrainTexture(baseHex = '#6e4022', darkHex = '#3c1f0e'): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = darkHex;
  for (let i = 0; i < 90; i++) {
    ctx.globalAlpha = 0.14 + Math.random() * 0.25;
    ctx.lineWidth = 1 + Math.random() * 2.5;
    const x = Math.random() * 256;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.bezierCurveTo(x + (Math.random() - 0.5) * 14, 85, x + (Math.random() - 0.5) * 14, 170, x, 256);
    ctx.stroke();
  }
  // Subtle highlight streaks
  ctx.strokeStyle = '#c88c52';
  for (let i = 0; i < 30; i++) {
    ctx.globalAlpha = 0.12;
    ctx.lineWidth = 1;
    const x = Math.random() * 256;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + (Math.random() - 0.5) * 6, 256);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/**
 * Generates house-striped knit sweater sleeve texture for the first-person viewmodel.
 */
export function createKnitSleeveTexture(primaryHex: string, secondaryHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = primaryHex;
  ctx.fillRect(0, 0, 256, 256);

  // Horizontal knit bands
  ctx.fillStyle = secondaryHex;
  ctx.fillRect(0, 36, 256, 28);
  ctx.fillRect(0, 108, 256, 28);
  ctx.fillRect(0, 180, 256, 28);

  // Fine knitted ribbing texture
  for (let x = 0; x < 256; x += 6) {
    ctx.fillStyle = x % 12 === 0 ? 'rgba(0,0,0,0.18)' : 'rgba(255,255,255,0.08)';
    ctx.fillRect(x, 0, 3, 256);
  }
  for (let y = 0; y < 256; y += 8) {
    ctx.fillStyle = 'rgba(0,0,0,0.08)';
    ctx.fillRect(0, y, 256, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/**
 * Generates stitched brown leather texture for first-person gloves and gauntlets.
 */
export function createLeatherTexture(baseHex = '#5c3824'): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  // Fine leather grain speckles
  for (let i = 0; i < 3200; i++) {
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,220,180,0.08)' : 'rgba(15,8,4,0.14)';
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 3, 3);
  }
  // Stitched seams
  ctx.strokeStyle = '#b98d62';
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 5]);
  ctx.strokeRect(12, 12, 232, 232);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const broomWoodCache = new Map<WoodFinishId, THREE.CanvasTexture>();
const broomRuneCache = new Map<RuneStyleId, THREE.CanvasTexture>();

/**
 * Generates rich, distinct procedural wood-grain textures for each broom WoodFinishId.
 * Uses deterministic pseudo-random strokes so textures stay crisp and consistent.
 */
export function createBroomWoodTexture(woodId: WoodFinishId): THREE.CanvasTexture {
  const cached = broomWoodCache.get(woodId);
  if (cached) return cached;

  const cfg = WOOD_FINISHES[woodId];
  const w = 512;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Deterministic PRNG per wood style
  let seed = woodId.split('').reduce((acc, ch) => acc * 31 + ch.charCodeAt(0), 17);
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0xffffffff;
  };

  // Base gradient fill
  const baseGrad = ctx.createLinearGradient(0, 0, w, 0);
  baseGrad.addColorStop(0, cfg.darkHex);
  baseGrad.addColorStop(0.25, cfg.baseHex);
  baseGrad.addColorStop(0.55, cfg.highlightHex);
  baseGrad.addColorStop(0.8, cfg.baseHex);
  baseGrad.addColorStop(1, cfg.darkHex);
  ctx.fillStyle = cfg.baseHex;
  ctx.fillRect(0, 0, w, h);
  ctx.globalAlpha = 0.24;
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, w, h);
  ctx.globalAlpha = 1;

  if (woodId === 'birch') {
    // Silver Birch: pale vertical fiber sheen + iconic dark horizontal lenticel bark dashes
    ctx.strokeStyle = cfg.highlightHex;
    for (let i = 0; i < 80; i++) {
      ctx.globalAlpha = 0.16 + rand() * 0.2;
      ctx.lineWidth = 1 + rand() * 3;
      const x = rand() * w;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + (rand() - 0.5) * 8, h);
      ctx.stroke();
    }
    ctx.fillStyle = cfg.darkHex;
    for (let i = 0; i < 140; i++) {
      ctx.globalAlpha = 0.28 + rand() * 0.42;
      const lx = rand() * w;
      const ly = rand() * h;
      const lw = 14 + rand() * 44;
      const lh = 1.5 + rand() * 3.2;
      ctx.fillRect(lx, ly, lw, lh);
    }
  } else if (woodId === 'obsidian') {
    // Ebony Obsidian: deep dark grain with sleek silver-blue mineral veins
    ctx.strokeStyle = cfg.darkHex;
    for (let i = 0; i < 130; i++) {
      ctx.globalAlpha = 0.35 + rand() * 0.4;
      ctx.lineWidth = 1.5 + rand() * 3.5;
      const x = rand() * w;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.bezierCurveTo(x + (rand() - 0.5) * 18, h * 0.33, x + (rand() - 0.5) * 18, h * 0.66, x, h);
      ctx.stroke();
    }
    ctx.strokeStyle = cfg.highlightHex;
    for (let i = 0; i < 42; i++) {
      ctx.globalAlpha = 0.22 + rand() * 0.25;
      ctx.lineWidth = 1 + rand() * 1.8;
      const x = rand() * w;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.bezierCurveTo(x + (rand() - 0.5) * 28, h * 0.35, x + (rand() - 0.5) * 28, h * 0.7, x + (rand() - 0.5) * 12, h);
      ctx.stroke();
    }
  } else if (woodId === 'goldenoak') {
    // Ancient Golden Oak: rich swirling cathedral wood grain + gilded highlight bands
    ctx.strokeStyle = cfg.darkHex;
    for (let i = 0; i < 110; i++) {
      ctx.globalAlpha = 0.18 + rand() * 0.3;
      ctx.lineWidth = 1.5 + rand() * 3.5;
      const x = rand() * w;
      const sway = (rand() - 0.5) * 42;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.bezierCurveTo(x + sway, h * 0.32, x - sway, h * 0.68, x, h);
      ctx.stroke();
    }
    ctx.strokeStyle = cfg.highlightHex;
    for (let i = 0; i < 55; i++) {
      ctx.globalAlpha = 0.2 + rand() * 0.28;
      ctx.lineWidth = 1.2 + rand() * 2.2;
      const x = rand() * w;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.bezierCurveTo(x + (rand() - 0.5) * 24, h * 0.4, x + (rand() - 0.5) * 24, h * 0.75, x, h);
      ctx.stroke();
    }
  } else {
    // Walnut & Crimson Mahogany: classic rich longitudinal wood fibers + organic knots
    ctx.strokeStyle = cfg.darkHex;
    for (let i = 0; i < 140; i++) {
      ctx.globalAlpha = 0.16 + rand() * 0.32;
      ctx.lineWidth = 1.2 + rand() * 3.2;
      const x = rand() * w;
      const curve = woodId === 'mahogany' ? 10 : 24;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.bezierCurveTo(x + (rand() - 0.5) * curve, h * 0.33, x + (rand() - 0.5) * curve, h * 0.67, x, h);
      ctx.stroke();
    }
    ctx.strokeStyle = cfg.highlightHex;
    for (let i = 0; i < 46; i++) {
      ctx.globalAlpha = 0.14 + rand() * 0.18;
      ctx.lineWidth = 1 + rand() * 1.8;
      const x = rand() * w;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + (rand() - 0.5) * 10, h);
      ctx.stroke();
    }
    // Subtle wood knots
    for (let k = 0; k < 4; k++) {
      const kx = 40 + rand() * (w - 80);
      const ky = 40 + rand() * (h - 80);
      ctx.save();
      ctx.translate(kx, ky);
      ctx.scale(0.65, 1.8);
      ctx.strokeStyle = cfg.darkHex;
      ctx.globalAlpha = 0.26;
      ctx.lineWidth = 2;
      for (let r = 4; r <= 16; r += 4) {
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  ctx.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  broomWoodCache.set(woodId, tex);
  return tex;
}

/**
 * Generates a transparent glowing arcane rune overlay texture wrapped along the broom shaft.
 * Draws original geometric runes, chevrons, diamonds, and flowing energy circuits.
 */
export function createBroomRuneTexture(runeId: RuneStyleId): THREE.CanvasTexture {
  const cached = broomRuneCache.get(runeId);
  if (cached) return cached;

  const cfg = RUNE_STYLES[runeId];
  const w = 512;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);

  if (cfg.pattern !== 'none') {
    ctx.strokeStyle = cfg.runeColorHex;
    ctx.fillStyle = cfg.runeColorHex;
    ctx.shadowColor = cfg.runeColorHex;
    ctx.shadowBlur = 14;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Thin longitudinal energy conduit lines along the shaft
    ctx.lineWidth = 3;
    for (const cx of [w * 0.125, w * 0.375, w * 0.625, w * 0.875]) {
      ctx.globalAlpha = 0.55;
      ctx.beginPath();
      ctx.moveTo(cx, 24);
      ctx.lineTo(cx, h - 24);
      ctx.stroke();
    }

    // Ring bands near grip & tail ends
    ctx.globalAlpha = 0.85;
    ctx.lineWidth = 4;
    for (const ry of [62, 168, 344, 450]) {
      ctx.beginPath();
      ctx.moveTo(0, ry);
      ctx.lineTo(w, ry);
      ctx.stroke();
    }

    // Repeating geometric rune sigils along the shaft length
    const cols = 4;
    const rows = 5;
    const cw = w / cols;
    const rh = (h - 70) / rows;
    ctx.globalAlpha = 0.96;
    ctx.lineWidth = 4.2;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const cx = (c + 0.5) * cw;
        const cy = 35 + (r + 0.5) * rh;
        ctx.save();
        ctx.translate(cx, cy);

        if (cfg.pattern === 'wind') {
          // Azure Sky Runes: aerodynamic twin chevrons + wind spiral diamond
          ctx.beginPath();
          ctx.moveTo(-22, 14);
          ctx.lineTo(0, -16);
          ctx.lineTo(22, 14);
          ctx.moveTo(-14, 24);
          ctx.lineTo(0, 4);
          ctx.lineTo(14, 24);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(0, -24, 4, 0, Math.PI * 2);
          ctx.fill();
        } else if (cfg.pattern === 'valor') {
          // Crimson Valor Runes: sharp spearhead sigil + twin crossed blades
          ctx.beginPath();
          ctx.moveTo(0, -24);
          ctx.lineTo(18, 0);
          ctx.lineTo(0, 24);
          ctx.lineTo(-18, 0);
          ctx.closePath();
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(-22, -16);
          ctx.lineTo(22, 16);
          ctx.moveTo(22, -16);
          ctx.lineTo(-22, 16);
          ctx.stroke();
        } else if (cfg.pattern === 'arcane') {
          // Emerald Arcane Runes: hexagonal sigil + inner rune triangle
          ctx.beginPath();
          for (let i = 0; i < 6; i++) {
            const a = (i / 6) * Math.PI * 2 - Math.PI / 2;
            const px = Math.cos(a) * 20;
            const py = Math.sin(a) * 20;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(0, -12);
          ctx.lineTo(10, 9);
          ctx.lineTo(-10, 9);
          ctx.closePath();
          ctx.stroke();
        } else if (cfg.pattern === 'astral') {
          // Astral Gold Runes: 8-point celestial star + orbit dots
          ctx.beginPath();
          ctx.moveTo(0, -24);
          ctx.lineTo(0, 24);
          ctx.moveTo(-22, 0);
          ctx.lineTo(22, 0);
          ctx.moveTo(-14, -14);
          ctx.lineTo(14, 14);
          ctx.moveTo(14, -14);
          ctx.lineTo(-14, 14);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(0, 0, 8, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  broomRuneCache.set(runeId, tex);
  return tex;
}

const houseCrestCache = new Map<string, THREE.CanvasTexture>();
const houseBannerCache = new Map<TeamId, THREE.CanvasTexture>();
const crestImageCache = new Map<HouseId, HTMLImageElement>();
const crestImageCallbacks = new Map<HouseId, Array<(img: HTMLImageElement) => void>>();

function loadHouseCrestImage(houseId: HouseId, onReady: (img: HTMLImageElement) => void): void {
  const existing = crestImageCache.get(houseId);
  if (existing && existing.complete && existing.naturalWidth > 0) {
    onReady(existing);
    return;
  }
  const cbs = crestImageCallbacks.get(houseId);
  if (cbs) {
    cbs.push(onReady);
    return;
  }
  crestImageCallbacks.set(houseId, [onReady]);
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    crestImageCache.set(houseId, img);
    const list = crestImageCallbacks.get(houseId) || [];
    crestImageCallbacks.delete(houseId);
    for (const cb of list) cb(img);
  };
  img.onerror = () => {
    crestImageCallbacks.delete(houseId);
  };
  img.src = HOUSES[houseId].crestImg;
}

const armbandCache = new Map<string, THREE.CanvasTexture>();

function drawHouseSymbol2D(
  ctx: CanvasRenderingContext2D,
  houseId: HouseId,
  accentHex: string,
  highlightHex: string,
  scale = 1
): void {
  ctx.save();
  ctx.scale(scale, scale);
  ctx.fillStyle = accentHex;
  ctx.strokeStyle = highlightHex;
  ctx.lineWidth = 3;

  if (houseId === 'IGNIS') {
    ctx.beginPath();
    ctx.moveTo(0, -56);
    ctx.bezierCurveTo(36, -18, 42, 26, 0, 50);
    ctx.bezierCurveTo(-42, 26, -36, -18, 0, -56);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = highlightHex;
    ctx.beginPath();
    ctx.moveTo(0, -24);
    ctx.bezierCurveTo(16, -2, 16, 20, 0, 32);
    ctx.bezierCurveTo(-16, 20, -16, -2, 0, -24);
    ctx.closePath();
    ctx.fill();
  } else if (houseId === 'AQUAR') {
    ctx.beginPath();
    ctx.moveTo(-52, 6);
    ctx.quadraticCurveTo(-26, -38, 0, -4);
    ctx.quadraticCurveTo(26, 30, 52, -14);
    ctx.lineTo(52, 12);
    ctx.quadraticCurveTo(26, 48, 0, 18);
    ctx.quadraticCurveTo(-26, -12, -52, 32);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = highlightHex;
    ctx.beginPath();
    ctx.arc(0, -34, 11, 0, Math.PI * 2);
    ctx.fill();
  } else if (houseId === 'AURA') {
    ctx.beginPath();
    ctx.moveTo(0, -50);
    ctx.lineTo(52, 4);
    ctx.lineTo(36, 20);
    ctx.lineTo(0, -16);
    ctx.lineTo(-36, 20);
    ctx.lineTo(-52, 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = highlightHex;
    ctx.beginPath();
    ctx.moveTo(0, -4);
    ctx.lineTo(30, 26);
    ctx.lineTo(0, 48);
    ctx.lineTo(-30, 26);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.moveTo(0, -54);
    ctx.lineTo(44, 0);
    ctx.lineTo(0, 54);
    ctx.lineTo(-44, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = highlightHex;
    ctx.beginPath();
    ctx.moveTo(0, -28);
    ctx.lineTo(22, 0);
    ctx.lineTo(0, 28);
    ctx.lineTo(-22, 0);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function paintHouseCrestCanvas(
  ctx: CanvasRenderingContext2D,
  size: number,
  houseId: TeamId,
  crestId: CrestStyleId,
  crestImg?: HTMLImageElement
): void {
  const house = getTeamConfig(houseId);
  ctx.clearRect(0, 0, size, size);

  const cx = size / 2;
  const cy = size / 2 + 4;
  const metalGold = '#ffd859';
  const brightWhite = '#fff8dc';
  const symbolColor = houseId === 'TERRA' ? '#ffe07a' : house.secondaryHex;

  ctx.save();
  ctx.translate(cx, cy);

  if (crestId === 'radiant') {
    // Winged starlight aura behind the heraldic crest
    ctx.save();
    ctx.fillStyle = metalGold;
    ctx.strokeStyle = brightWhite;
    ctx.lineWidth = 2.5;
    for (const sx of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        const y0 = -36 + i * 24;
        const len = 118 - i * 16;
        ctx.moveTo(sx * 48, y0);
        ctx.quadraticCurveTo(sx * (len * 0.78), y0 - 18, sx * len, y0 - 6);
        ctx.quadraticCurveTo(sx * (len * 0.72), y0 + 16, sx * 48, y0 + 14);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    }
    ctx.restore();
  } else if (crestId === 'royal') {
    // Golden laurel wreath framing the heraldic crest
    ctx.save();
    ctx.strokeStyle = metalGold;
    ctx.fillStyle = metalGold;
    ctx.lineWidth = 5;
    for (const sx of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(0, 6, 102, sx > 0 ? -0.48 : Math.PI - 0.52, sx > 0 ? 1.18 : Math.PI + 0.48);
      ctx.stroke();
      for (let i = 0; i < 6; i++) {
        const a = sx > 0 ? -0.35 + i * 0.27 : Math.PI + 0.35 - i * 0.27;
        const lx = Math.cos(a) * 102;
        const ly = 6 + Math.sin(a) * 102;
        ctx.save();
        ctx.translate(lx, ly);
        ctx.rotate(a + (sx > 0 ? 0.6 : -0.6));
        ctx.beginPath();
        ctx.ellipse(0, 0, 12, 5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
    ctx.restore();
  } else if (crestId === 'vanguard') {
    // Glowing diamond battle frame behind the crest
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, -118);
    ctx.lineTo(104, 0);
    ctx.lineTo(0, 118);
    ctx.lineTo(-104, 0);
    ctx.closePath();
    ctx.fillStyle = 'rgba(12, 18, 36, 0.55)';
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = houseId === 'TERRA' ? '#ffd859' : house.secondaryHex;
    ctx.stroke();
    ctx.restore();
  }

  if (isNationId(houseId)) {
    drawNationCrestOnCanvas(ctx, houseId, 0, -2, size * 0.4);
  } else if (crestImg) {
    const drawScale = crestId === 'classic' ? 0.94 : 0.84;
    const drawSize = size * drawScale;
    ctx.drawImage(crestImg, -drawSize * 0.5, -drawSize * 0.5 - 4, drawSize, drawSize);
  } else {
    // Immediate heraldic shield fallback until PNG finishes decoding
    ctx.beginPath();
    ctx.moveTo(0, -104);
    ctx.lineTo(82, -74);
    ctx.lineTo(82, 8);
    ctx.bezierCurveTo(82, 62, 42, 92, 0, 110);
    ctx.bezierCurveTo(-42, 92, -82, 62, -82, 8);
    ctx.lineTo(-82, -74);
    ctx.closePath();
    const bg = ctx.createLinearGradient(0, -104, 0, 110);
    bg.addColorStop(0, house.primaryHex);
    bg.addColorStop(1, '#0c1324');
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.lineWidth = 10;
    ctx.strokeStyle = house.secondaryHex;
    ctx.stroke();
    drawHouseSymbol2D(ctx, houseId, symbolColor, brightWhite, 0.9);
  }

  ctx.restore();
}

/**
 * Generates a high-craft transparent heraldic crest texture for the 3D rider's
 * chest badge and back-of-cape embroidery across all 4 houses & 8 national teams.
 */
export function createHouseCrestTexture(houseId: TeamId, crestId: CrestStyleId): THREE.CanvasTexture {
  const key = `${houseId}_${crestId}`;
  const cached = houseCrestCache.get(key);
  if (cached) return cached;

  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  paintHouseCrestCanvas(ctx, size, houseId, crestId);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  houseCrestCache.set(key, tex);

  if (!isNationId(houseId)) {
    loadHouseCrestImage(houseId, (img) => {
      paintHouseCrestCanvas(ctx, size, houseId, crestId, img);
      tex.needsUpdate = true;
    });
  }

  return tex;
}

/**
 * Generates a rich heraldic stadium banner/flag texture displaying the house or nation's
 * vertical stripes, metallic borders, ornate guardian crest, and team name.
 */
export function createHouseBannerTexture(houseId: TeamId): THREE.CanvasTexture {
  const cached = houseBannerCache.get(houseId);
  if (cached) return cached;

  const house = getTeamConfig(houseId);
  const w = 512;
  const h = 192;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const paintBanner = (crestImg?: HTMLImageElement) => {
    ctx.clearRect(0, 0, w, h);

    // Rich shaded heraldic banner fabric
    const bgGrad = ctx.createLinearGradient(0, 0, w, h);
    bgGrad.addColorStop(0, house.primaryHex);
    bgGrad.addColorStop(1, '#101522');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    // Subtle vertical woven stripes
    ctx.fillStyle = 'rgba(0, 0, 0, 0.16)';
    for (let x = 0; x < w; x += 36) {
      ctx.fillRect(x, 0, 16, h);
    }

    // Metallic gilded top/bottom trim bars & hoist band
    const trimHex = houseId === 'TERRA' ? '#f5be2e' : house.secondaryHex;
    ctx.fillStyle = trimHex;
    ctx.fillRect(0, 0, w, 16);
    ctx.fillRect(0, h - 16, w, 16);
    ctx.fillRect(14, 16, 14, h - 32);

    ctx.fillStyle = 'rgba(255, 248, 215, 0.55)';
    ctx.fillRect(0, 16, w, 3);
    ctx.fillRect(0, h - 19, w, 3);

    // Draw ornate team crest on left half
    if (isNationId(houseId)) {
      drawNationCrestOnCanvas(ctx, houseId, 120, 96, 66);
    } else if (crestImg) {
      ctx.drawImage(crestImg, 44, 18, 154, 154);
    }

    // Team name & motto on right half
    ctx.fillStyle = '#ffffff';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
    ctx.shadowBlur = 8;
    ctx.font = house.enName.length > 9 ? 'bold 38px ChakraPetch, sans-serif' : 'bold 54px ChakraPetch, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(house.enName, 344, 78);

    ctx.fillStyle = trimHex;
    ctx.font = 'bold 20px ChakraPetch, sans-serif';
    ctx.fillText(house.emblemEn, 344, 130);
    ctx.shadowBlur = 0;
  };

  paintBanner();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  houseBannerCache.set(houseId, tex);

  if (!isNationId(houseId)) {
    loadHouseCrestImage(houseId, (img) => {
      paintBanner(img);
      tex.needsUpdate = true;
    });
  }

  return tex;
}

/**
 * Generates a crisp Captain ("C") or Vice-Captain ("VC") armband texture wrapped around the rider's left sleeve.
 */
export function createArmbandTexture(rank: 'captain' | 'vice_captain', houseId: TeamId): THREE.CanvasTexture {
  const key = `${rank}_${houseId}`;
  const cached = armbandCache.get(key);
  if (cached) return cached;

  const house = getTeamConfig(houseId);
  const w = 256;
  const h = 96;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const isCap = rank === 'captain';
  const bandBg = isCap ? '#ffd447' : '#dce8f8';
  const trimHex = isCap ? '#fff7cc' : '#8cb4e0';

  ctx.fillStyle = bandBg;
  ctx.fillRect(0, 0, w, h);

  // Top & bottom house accent stripes
  ctx.fillStyle = house.primaryHex;
  ctx.fillRect(0, 0, w, 16);
  ctx.fillRect(0, h - 16, w, 16);

  ctx.fillStyle = trimHex;
  ctx.fillRect(0, 16, w, 5);
  ctx.fillRect(0, h - 21, w, 5);

  // Repeat bold rank lettering twice around the cylinder so it's readable from any angle
  ctx.fillStyle = '#121826';
  ctx.font = '900 44px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const label = isCap ? 'C' : 'VC';
  ctx.fillText(label, w * 0.25, h * 0.52);
  ctx.fillText(label, w * 0.75, h * 0.52);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  armbandCache.set(key, tex);
  return tex;
}

const stoneTowerCache = new Map<HouseId, THREE.CanvasTexture>();
let sharedStoneBumpTex: THREE.CanvasTexture | null = null;
let sharedCitadelStoneTex: THREE.CanvasTexture | null = null;
let sharedArenaWhiteTex: THREE.CanvasTexture | null = null;
let sharedArenaSlateTex: THREE.CanvasTexture | null = null;
let sharedCloudPuffTex: THREE.CanvasTexture | null = null;

/**
 * Generates a high-resolution carved ashlar stone tower texture with mortar seams,
 * vertical shading gradients, arched windows, and woven academy house banners.
 */
export function createStoneTowerTexture(house: HouseConfig): THREE.CanvasTexture {
  const cached = stoneTowerCache.get(house.id);
  if (cached) return cached;

  const w = 512;
  const h = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  let seed = house.id.split('').reduce((a, c) => a * 37 + c.charCodeAt(0), 101);
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0xffffffff;
  };

  // Warm limestone-granite base gradient (darker weathered base -> sunlit upper stone)
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0.0, '#c8c0b4');
  bg.addColorStop(0.45, '#b4ab9e');
  bg.addColorStop(0.85, '#8f887d');
  bg.addColorStop(1.0, '#6e685f');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Staggered carved ashlar stone brick courses
  const rows = 28;
  const rowH = h / rows;
  const cols = 8;
  const colW = w / cols;
  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (colW * 0.5);
    for (let c = -1; c <= cols; c++) {
      const bx = c * colW + offset;
      const by = r * rowH;
      const tone = Math.floor((rand() - 0.5) * 24);
      const baseR = 176 + tone;
      const baseG = 169 + tone;
      const baseB = 158 + tone;
      ctx.fillStyle = `rgb(${baseR},${baseG},${baseB})`;
      ctx.fillRect(bx + 2, by + 2, colW - 4, rowH - 4);

      // Subtle top bevel highlight & bottom shadow inside each stone block
      ctx.fillStyle = 'rgba(255, 250, 240, 0.16)';
      ctx.fillRect(bx + 2, by + 2, colW - 4, 3);
      ctx.fillStyle = 'rgba(32, 28, 24, 0.22)';
      ctx.fillRect(bx + 2, by + rowH - 5, colW - 4, 3);
    }
  }

  // Mortar seam lines
  ctx.strokeStyle = 'rgba(48, 44, 38, 0.45)';
  ctx.lineWidth = 2.5;
  for (let r = 0; r <= rows; r++) {
    ctx.beginPath();
    ctx.moveTo(0, r * rowH);
    ctx.lineTo(w, r * rowH);
    ctx.stroke();
  }

  // Carved horizontal stone cornice bands
  for (const bandY of [h * 0.14, h * 0.48, h * 0.82]) {
    ctx.fillStyle = '#d6cfc4';
    ctx.fillRect(0, bandY - 8, w, 16);
    ctx.fillStyle = 'rgba(30, 26, 22, 0.32)';
    ctx.fillRect(0, bandY + 8, w, 6);
  }

  // 4 Vertical woven house tapestry banners draped around the cylindrical stone tower
  const bannerCount = 4;
  const bannerW = 68;
  const bannerTop = h * 0.16;
  const bannerBot = h * 0.80;
  const bannerH = bannerBot - bannerTop;
  const trimHex = house.id === 'TERRA' ? '#f5be2e' : house.secondaryHex;

  for (let b = 0; b < bannerCount; b++) {
    const cx = ((b + 0.5) / bannerCount) * w;
    const x0 = cx - bannerW * 0.5;

    // Soft drop shadow on stone behind banner
    ctx.fillStyle = 'rgba(16, 14, 12, 0.36)';
    ctx.fillRect(x0 + 5, bannerTop + 5, bannerW, bannerH);

    // Rich vertical house tapestry gradient
    const bGrad = ctx.createLinearGradient(x0, bannerTop, x0 + bannerW, bannerBot);
    bGrad.addColorStop(0, house.primaryHex);
    bGrad.addColorStop(0.55, house.primaryHex);
    bGrad.addColorStop(1, '#181c28');
    ctx.fillStyle = bGrad;
    ctx.fillRect(x0, bannerTop, bannerW, bannerH);

    // Woven gold/accent side borders & center chevron
    ctx.fillStyle = trimHex;
    ctx.fillRect(x0, bannerTop, 7, bannerH);
    ctx.fillRect(x0 + bannerW - 7, bannerTop, 7, bannerH);
    ctx.fillRect(x0, bannerTop, bannerW, 10);
    ctx.fillRect(x0, bannerBot - 12, bannerW, 12);

    // Repeating academy emblems along the draped banner
    for (let e = 0; e < 3; e++) {
      const ey = bannerTop + bannerH * (0.22 + e * 0.28);
      ctx.save();
      ctx.translate(cx, ey);
      drawHouseSymbol2D(ctx, house.id, trimHex, '#fff8dc', 0.38);
      ctx.restore();
    }

    // Arched gothic stone window tucked above each banner
    const winY = h * 0.085;
    ctx.fillStyle = '#1e2738';
    ctx.beginPath();
    ctx.arc(cx, winY, 13, Math.PI, 0);
    ctx.lineTo(cx + 13, winY + 26);
    ctx.lineTo(cx - 13, winY + 26);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#d9d2c5';
    ctx.lineWidth = 3;
    ctx.stroke();
  }

  // Subtle vertical ambient occlusion at base & under balcony
  const aoTop = ctx.createLinearGradient(0, 0, 0, h * 0.12);
  aoTop.addColorStop(0, 'rgba(20, 18, 16, 0.42)');
  aoTop.addColorStop(1, 'rgba(20, 18, 16, 0.0)');
  ctx.fillStyle = aoTop;
  ctx.fillRect(0, 0, w, h * 0.12);

  const aoBot = ctx.createLinearGradient(0, h * 0.86, 0, h);
  aoBot.addColorStop(0, 'rgba(18, 22, 16, 0.0)');
  aoBot.addColorStop(1, 'rgba(18, 28, 16, 0.45)');
  ctx.fillStyle = aoBot;
  ctx.fillRect(0, h * 0.86, w, h * 0.14);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  stoneTowerCache.set(house.id, tex);
  return tex;
}

/**
 * Generates a tileable ashlar stone brick bump map for towers and cliffside citadel walls.
 */
export function createStoneBumpTexture(): THREE.CanvasTexture {
  if (sharedStoneBumpTex) return sharedStoneBumpTex;
  const w = 256;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#a8a8a8';
  ctx.fillRect(0, 0, w, h);

  const rows = 20;
  const rowH = h / rows;
  const cols = 6;
  const colW = w / cols;
  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * (colW * 0.5);
    for (let c = -1; c <= cols; c++) {
      const v = 148 + ((r * 17 + c * 31) % 36);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(c * colW + off + 2, r * rowH + 2, colW - 4, rowH - 4);
    }
  }
  ctx.strokeStyle = '#383838';
  ctx.lineWidth = 2.5;
  for (let r = 0; r <= rows; r++) {
    ctx.beginPath();
    ctx.moveTo(0, r * rowH);
    ctx.lineTo(w, r * rowH);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  sharedStoneBumpTex = tex;
  return tex;
}

/**
 * Generates weathered warm granite/limestone ashlar texture for the distant cliffside citadel.
 */
export function createCitadelStoneTexture(): THREE.CanvasTexture {
  if (sharedCitadelStoneTex) return sharedCitadelStoneTex;
  const w = 512;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#cfc8bc');
  grad.addColorStop(0.5, '#b6afa2');
  grad.addColorStop(1, '#857f75');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  const rows = 18;
  const cols = 8;
  const rh = h / rows;
  const cw = w / cols;
  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * (cw * 0.5);
    for (let c = -1; c <= cols; c++) {
      const delta = ((r * 23 + c * 41) % 28) - 14;
      ctx.fillStyle = `rgb(${178 + delta},${172 + delta},${161 + delta})`;
      ctx.fillRect(c * cw + off + 2, r * rh + 2, cw - 4, rh - 4);
    }
  }
  ctx.strokeStyle = 'rgba(42, 38, 34, 0.42)';
  ctx.lineWidth = 2;
  for (let r = 0; r <= rows; r++) {
    ctx.beginPath();
    ctx.moveTo(0, r * rh);
    ctx.lineTo(w, r * rh);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  sharedCitadelStoneTex = tex;
  return tex;
}

/**
 * Generates clean architectural composite/stone panel texture for curved stadium tiers
 * so stands never read as flat untextured plastic.
 */
export function createArenaFacadeTexture(variant: 'white' | 'slate'): THREE.CanvasTexture {
  if (variant === 'white' && sharedArenaWhiteTex) return sharedArenaWhiteTex;
  if (variant === 'slate' && sharedArenaSlateTex) return sharedArenaSlateTex;

  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  if (variant === 'white') {
    grad.addColorStop(0, '#f0f5fb');
    grad.addColorStop(0.55, '#dde7f2');
    grad.addColorStop(1, '#bcc9da');
  } else {
    grad.addColorStop(0, '#2e415e');
    grad.addColorStop(0.55, '#223148');
    grad.addColorStop(1, '#162032');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Subtle curved architectural fluting & panel seams
  const panels = 16;
  const pw = w / panels;
  for (let i = 0; i < panels; i++) {
    ctx.fillStyle = variant === 'white' ? 'rgba(30, 50, 80, 0.08)' : 'rgba(130, 195, 255, 0.07)';
    ctx.fillRect(i * pw, 0, 2, h);
    ctx.fillStyle = variant === 'white' ? 'rgba(255, 255, 255, 0.35)' : 'rgba(255, 255, 255, 0.05)';
    ctx.fillRect(i * pw + 2, 0, 2, h);
  }

  // Horizontal brushed trim accent grooves
  ctx.fillStyle = variant === 'white' ? 'rgba(25, 45, 72, 0.12)' : 'rgba(0, 225, 255, 0.16)';
  ctx.fillRect(0, h * 0.22, w, 3);
  ctx.fillRect(0, h * 0.78, w, 3);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(28, 1);
  tex.anisotropy = 4;

  if (variant === 'white') sharedArenaWhiteTex = tex;
  else sharedArenaSlateTex = tex;
  return tex;
}

/**
 * Generates a soft, volumetric-style multi-lobe puffy cloud billboard texture (zero hard edges).
 */
export function createCloudPuffTexture(): THREE.CanvasTexture {
  if (sharedCloudPuffTex) return sharedCloudPuffTex;
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);

  const puffs = [
    { x: 140, y: 152, r: 74, a: 0.76 },
    { x: 205, y: 120, r: 92, a: 0.90 },
    { x: 278, y: 112, r: 98, a: 0.92 },
    { x: 348, y: 138, r: 78, a: 0.80 },
    { x: 245, y: 154, r: 86, a: 0.74 },
    { x: 312, y: 156, r: 72, a: 0.68 },
  ];

  for (const p of puffs) {
    const g = ctx.createRadialGradient(p.x, p.y - p.r * 0.22, p.r * 0.08, p.x, p.y, p.r);
    g.addColorStop(0.0, `rgba(255, 255, 255, ${p.a})`);
    g.addColorStop(0.45, `rgba(244, 250, 255, ${p.a * 0.72})`);
    g.addColorStop(0.78, `rgba(218, 234, 250, ${p.a * 0.24})`);
    g.addColorStop(1.0, 'rgba(210, 228, 248, 0.0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  sharedCloudPuffTex = tex;
  return tex;
}

/* ==================== HERO CHARACTER PBR TEXTURES ==================== */

const stylizedFaceCache = new Map<number, THREE.CanvasTexture>();
const athleticClothCache = new Map<TeamId, { map: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture }>();
let sharedSatinLeatherSet: { map: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture } | null = null;

/**
 * Generates a stylized hero-shooter face CanvasTexture (512x512) mapped onto a
 * LatheGeometry oval head where U=0.5 faces forward (-Z).
 * Features warm healthy skin shading, subtle nose bridge contour, stylized brows,
 * detailed iris/highlight eyes (no blank dots), and clean athletic expression.
 */
export function createStylizedFaceTexture(variantIndex = 0): THREE.CanvasTexture {
  const idx = ((variantIndex % 4) + 4) % 4;
  const cached = stylizedFaceCache.get(idx);
  if (cached) return cached;

  const w = 512;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const palettes = [
    { base: '#f3c5a2', shadow: '#d69772', blush: 'rgba(232,126,112,0.28)', brow: '#2c1e18', iris: '#1f9cd8', irisDark: '#0b446e', lip: '#cc7c6b' },
    { base: '#e5b08a', shadow: '#c0825d', blush: 'rgba(220,115,100,0.26)', brow: '#1f1612', iris: '#2ba86c', irisDark: '#0f4c2f', lip: '#b96e5d' },
    { base: '#f6cfb0', shadow: '#d9a480', blush: 'rgba(238,136,125,0.26)', brow: '#4d311d', iris: '#d98a2b', irisDark: '#693b0b', lip: '#d08475' },
    { base: '#c98e68', shadow: '#9c6241', blush: 'rgba(205,98,84,0.24)', brow: '#1c1411', iris: '#4a7be0', irisDark: '#1c336b', lip: '#9e5c4c' },
  ];
  const pal = palettes[idx];

  // 1. Base healthy skin gradient (top-to-bottom subtle ambient occlusion)
  const skinGrad = ctx.createLinearGradient(0, 0, 0, h);
  skinGrad.addColorStop(0.0, pal.shadow);
  skinGrad.addColorStop(0.24, pal.base);
  skinGrad.addColorStop(0.68, pal.base);
  skinGrad.addColorStop(0.90, pal.shadow);
  skinGrad.addColorStop(1.0, pal.shadow);
  ctx.fillStyle = skinGrad;
  ctx.fillRect(0, 0, w, h);

  // Subtle forehead & cheekbone studio key-light glow on front face (center u=0.5 -> x=256)
  const faceGlow = ctx.createRadialGradient(256, 224, 18, 256, 240, 128);
  faceGlow.addColorStop(0, 'rgba(255,244,232,0.24)');
  faceGlow.addColorStop(0.65, 'rgba(255,236,220,0.06)');
  faceGlow.addColorStop(1, 'rgba(255,236,220,0.0)');
  ctx.fillStyle = faceGlow;
  ctx.fillRect(110, 110, 292, 270);

  // Soft healthy cheek blush
  for (const sx of [-1, 1]) {
    const cx = 256 + sx * 42;
    const cy = 282;
    const bg = ctx.createRadialGradient(cx, cy, 4, cx, cy, 28);
    bg.addColorStop(0, pal.blush);
    bg.addColorStop(1, 'rgba(232,126,112,0)');
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.arc(cx, cy, 28, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle sculpted nose bridge highlight + side shadow
  const noseShadow = ctx.createLinearGradient(246, 244, 266, 294);
  noseShadow.addColorStop(0, 'rgba(120,64,42,0.0)');
  noseShadow.addColorStop(0.5, 'rgba(120,64,42,0.16)');
  noseShadow.addColorStop(1, 'rgba(120,64,42,0.22)');
  ctx.fillStyle = noseShadow;
  ctx.beginPath();
  ctx.moveTo(256, 240);
  ctx.lineTo(264, 290);
  ctx.quadraticCurveTo(256, 297, 248, 290);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = 'rgba(255,246,236,0.34)';
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(255, 242);
  ctx.lineTo(255, 284);
  ctx.stroke();

  // Stylized expressive eyes (almond sclera + iris gradient + pupil + crisp catchlights + upper lash)
  for (const sx of [-1, 1]) {
    const ex = 256 + sx * 36;
    const ey = 250;

    // Soft eyelid crease shadow
    ctx.strokeStyle = 'rgba(105,58,40,0.35)';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(ex - 16 * sx, ey - 10);
    ctx.quadraticCurveTo(ex, ey - 17, ex + 17 * sx, ey - 9);
    ctx.stroke();

    // Almond sclera
    ctx.fillStyle = '#f8fbff';
    ctx.beginPath();
    ctx.moveTo(ex - 16 * sx, ey + 1);
    ctx.quadraticCurveTo(ex, ey - 12, ex + 16 * sx, ey - 1);
    ctx.quadraticCurveTo(ex, ey + 11, ex - 16 * sx, ey + 1);
    ctx.closePath();
    ctx.fill();

    // Iris with rich vertical gradient
    ctx.save();
    ctx.clip();
    const irisGrad = ctx.createLinearGradient(ex, ey - 9, ex, ey + 9);
    irisGrad.addColorStop(0, pal.irisDark);
    irisGrad.addColorStop(0.55, pal.iris);
    irisGrad.addColorStop(1, '#9be8ff');
    ctx.fillStyle = irisGrad;
    ctx.beginPath();
    ctx.arc(ex - sx * 1.2, ey, 8.6, 0, Math.PI * 2);
    ctx.fill();

    // Crisp pupil
    ctx.fillStyle = '#0d1522';
    ctx.beginPath();
    ctx.arc(ex - sx * 1.2, ey, 4.1, 0, Math.PI * 2);
    ctx.fill();

    // Dual specular catchlights for lively hero-shooter gaze
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ex - sx * 3.8, ey - 3.2, 2.7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath();
    ctx.arc(ex + sx * 2.4, ey + 3.0, 1.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Bold stylized upper eyelash arc
    ctx.strokeStyle = '#1b1414';
    ctx.lineWidth = 4.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(ex - 16 * sx, ey + 1);
    ctx.quadraticCurveTo(ex, ey - 12.5, ex + 17.5 * sx, ey - 2);
    ctx.stroke();

    // Confident angled athletic eyebrow
    ctx.strokeStyle = pal.brow;
    ctx.lineWidth = 5.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(ex - 16 * sx, ey - 18);
    ctx.quadraticCurveTo(ex + 2 * sx, ey - 25, ex + 19 * sx, ey - 19);
    ctx.stroke();
  }

  // Confident athletic mouth / lip shading + subtle chin shadow
  ctx.strokeStyle = pal.lip;
  ctx.lineWidth = 3.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(240, 321);
  ctx.quadraticCurveTo(256, 327, 273, 319);
  ctx.stroke();

  ctx.fillStyle = 'rgba(255,228,215,0.22)';
  ctx.beginPath();
  ctx.ellipse(256, 329, 10, 3.2, 0, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  stylizedFaceCache.set(idx, tex);
  return tex;
}

/**
 * Generates matte woven athletic cloth PBR textures (albedo + roughnessMap) per house.
 * High roughness (~0.80-0.90) ensures robes read as soft matte sportswear fabric,
 * contrasting sharply against satin leather guards and bright metallic trim.
 */
export function createAthleticClothTextures(
  houseId: TeamId
): { map: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture } {
  const cached = athleticClothCache.get(houseId);
  if (cached) return cached;

  const house = getTeamConfig(houseId);
  const size = 256;

  const cCanvas = document.createElement('canvas');
  cCanvas.width = size;
  cCanvas.height = size;
  const ctx = cCanvas.getContext('2d')!;

  ctx.fillStyle = house.primaryHex;
  ctx.fillRect(0, 0, size, size);

  // Subtle vertical athletic fabric shading
  const grad = ctx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, 'rgba(255,255,255,0.07)');
  grad.addColorStop(0.5, 'rgba(0,0,0,0.0)');
  grad.addColorStop(1, 'rgba(0,0,0,0.14)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Fine diagonal twill weave pattern
  ctx.strokeStyle = 'rgba(255,255,255,0.055)';
  ctx.lineWidth = 1.5;
  for (let i = -size; i < size * 2; i += 6) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + size, size);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(0,0,0,0.07)';
  for (let i = -size; i < size * 2; i += 6) {
    ctx.beginPath();
    ctx.moveTo(i + 3, 0);
    ctx.lineTo(i + 3 - size, size);
    ctx.stroke();
  }

  // Subtle athletic panel seam lines
  ctx.strokeStyle = 'rgba(0,0,0,0.18)';
  ctx.lineWidth = 2;
  ctx.strokeRect(4, 4, size - 8, size - 8);

  // Matte roughness map (values ~208..236 => 0.81..0.92 roughness)
  const rCanvas = document.createElement('canvas');
  rCanvas.width = size;
  rCanvas.height = size;
  const rCtx = rCanvas.getContext('2d')!;
  rCtx.fillStyle = '#dcdcdc';
  rCtx.fillRect(0, 0, size, size);
  for (let i = 0; i < 4000; i++) {
    const v = 205 + ((i * 29) % 34);
    rCtx.fillStyle = `rgb(${v},${v},${v})`;
    rCtx.fillRect((i * 53) % size, (i * 97) % size, 3, 3);
  }

  const map = new THREE.CanvasTexture(cCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 2);
  map.anisotropy = 4;

  const roughnessMap = new THREE.CanvasTexture(rCanvas);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(2, 2);

  const pair = { map, roughnessMap };
  athleticClothCache.set(houseId, pair);
  return pair;
}

/**
 * Generates dark brown satin stitched leather PBR textures (albedo + roughnessMap)
 * for shoulder guards, bracers, knee pads, belts, gloves, and riding boots.
 */
export function createSatinLeatherTextures(): { map: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture } {
  if (sharedSatinLeatherSet) return sharedSatinLeatherSet;

  const size = 256;
  const cCanvas = document.createElement('canvas');
  cCanvas.width = size;
  cCanvas.height = size;
  const ctx = cCanvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, '#5a3520');
  grad.addColorStop(0.5, '#472816');
  grad.addColorStop(1, '#341c0f');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Fine pebbled leather grain
  for (let i = 0; i < 3600; i++) {
    const x = (i * 73 + (i % 13) * 19) % size;
    const y = (i * 41 + (i % 17) * 23) % size;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,212,175,0.07)' : 'rgba(14,7,3,0.14)';
    ctx.fillRect(x, y, 2.5, 2.5);
  }

  // Crisp saddle-stitched border seams
  ctx.strokeStyle = '#c49363';
  ctx.lineWidth = 2.2;
  ctx.setLineDash([7, 5]);
  ctx.strokeRect(10, 10, size - 20, size - 20);
  ctx.setLineDash([]);

  // Satin roughness map (values ~95..128 => 0.37..0.50 roughness)
  const rCanvas = document.createElement('canvas');
  rCanvas.width = size;
  rCanvas.height = size;
  const rCtx = rCanvas.getContext('2d')!;
  rCtx.fillStyle = '#6e6e6e';
  rCtx.fillRect(0, 0, size, size);
  for (let i = 0; i < 3200; i++) {
    const v = 92 + ((i * 31) % 38);
    rCtx.fillStyle = `rgb(${v},${v},${v})`;
    rCtx.fillRect((i * 61) % size, (i * 89) % size, 3, 3);
  }

  const map = new THREE.CanvasTexture(cCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 4;

  const roughnessMap = new THREE.CanvasTexture(rCanvas);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;

  sharedSatinLeatherSet = { map, roughnessMap };
  return sharedSatinLeatherSet;
}


