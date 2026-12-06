/**
 * 2D pixel classroom scene extras drawn on top of the foundation art:
 *   - the door-wall window (outdoor view follows the day / dusk / night phase)
 *   - festive skin indoor decorations (2D skins never draw weather)
 *
 * Everything is drawn procedurally with integer fillRect calls to match the pixel art.
 */
import type { ClassroomSkyPhase } from './classroom-3d-sunlight';
import { type ClassroomSkinId, getClassroomSkin, newYearBannerYear } from './classroom-skins';

/** Window on the top (door) wall, right of the entrance door (door spans x 296..360). */
export const CLASSROOM_2D_WINDOW = { x: 398, y: 9, w: 88, h: 45 } as const;

type Ctx = CanvasRenderingContext2D;

function rect(ctx: Ctx, x: number, y: number, w: number, h: number, color: string) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

const SKY: Record<ClassroomSkyPhase, [string, string, string]> = {
  day: ['#7cc4f2', '#a9daf7', '#d8f0fd'],
  dusk: ['#6f7fc2', '#d99aa8', '#f8c79a'],
  night: ['#101c40', '#1b2d5a', '#2c4277'],
};

const STARS: ReadonlyArray<[number, number]> = [
  [6, 4], [15, 9], [24, 3], [33, 12], [44, 6], [52, 2], [61, 10], [70, 5], [78, 13], [10, 15], [57, 16],
];

export function drawClassroom2DWindow(ctx: Ctx, phase: ClassroomSkyPhase): void {
  const { x, y, w, h } = CLASSROOM_2D_WINDOW;
  const gx = x + 4;
  const gy = y + 4;
  const gw = w - 8;
  const gh = h - 8;

  // Drop shadow + outer casing
  rect(ctx, x + 1, y + 2, w, h, 'rgba(40, 80, 120, 0.22)');
  rect(ctx, x - 1, y - 1, w + 2, h + 2, '#8fb3cc');
  rect(ctx, x, y, w, h, '#fbfbf7');

  // Sky bands (pixel-art banding instead of smooth gradient)
  const [top, mid, low] = SKY[phase];
  const band = Math.ceil(gh / 3);
  rect(ctx, gx, gy, gw, band, top);
  rect(ctx, gx, gy + band, gw, band, mid);
  rect(ctx, gx, gy + band * 2, gw, gh - band * 2, low);

  if (phase === 'night') {
    for (const [sx, sy] of STARS) rect(ctx, gx + sx, gy + sy, 1, 1, '#fff6d6');
    // Crescent moon
    rect(ctx, gx + gw - 18, gy + 4, 6, 6, '#fff3c8');
    rect(ctx, gx + gw - 17, gy + 3, 4, 8, '#fff3c8');
    rect(ctx, gx + gw - 16, gy + 4, 5, 5, top);
  } else {
    const sunY = phase === 'dusk' ? gy + gh - 18 : gy + 5;
    rect(ctx, gx + gw - 18, sunY, 7, 7, phase === 'dusk' ? '#ffc07a' : '#fff1a8');
    rect(ctx, gx + gw - 19, sunY + 2, 9, 3, phase === 'dusk' ? '#ffc07a' : '#fff1a8');
    // Cloud
    rect(ctx, gx + 10, gy + 7, 14, 3, 'rgba(255,255,255,0.85)');
    rect(ctx, gx + 13, gy + 5, 7, 2, 'rgba(255,255,255,0.85)');
  }

  // Hills, trees and garden wall
  const farHill = phase === 'night' ? '#1e344c' : phase === 'dusk' ? '#8c9c88' : '#9fcdb2';
  const nearHill = phase === 'night' ? '#21403b' : phase === 'dusk' ? '#78a070' : '#82bf84';
  const tree = phase === 'night' ? '#173228' : '#5fa168';
  for (let i = 0; i < gw; i += 1) {
    const hFar = Math.round(9 + Math.sin(i / 9) * 3);
    rect(ctx, gx + i, gy + gh - hFar, 1, hFar, farHill);
  }
  for (let i = 0; i < gw; i += 1) {
    const hNear = Math.round(5 + Math.sin(i / 6 + 1.3) * 2);
    rect(ctx, gx + i, gy + gh - hNear, 1, hNear, nearHill);
  }
  for (const tx of [8, 20, 58, 70]) {
    rect(ctx, gx + tx - 3, gy + gh - 13, 7, 6, tree);
    rect(ctx, gx + tx - 2, gy + gh - 15, 5, 2, tree);
  }
  if (phase === 'night') {
    // Lit cottage windows
    rect(ctx, gx + 36, gy + gh - 12, 9, 6, '#2f3e58');
    rect(ctx, gx + 38, gy + gh - 10, 2, 2, '#ffd27a');
    rect(ctx, gx + 41, gy + gh - 10, 2, 2, '#ffd27a');
  }
  rect(ctx, gx, gy + gh - 3, gw, 3, phase === 'night' ? '#56607a' : '#efe3cc');

  // Glass sheen + cross mullions
  rect(ctx, gx + 3, gy + 2, 2, 8, 'rgba(255,255,255,0.35)');
  rect(ctx, gx + 6, gy + 2, 1, 5, 'rgba(255,255,255,0.3)');
  rect(ctx, x + w / 2 - 1, gy, 3, gh, '#fbfbf7');
  rect(ctx, gx, gy + Math.round(gh * 0.58), gw, 2, '#fbfbf7');

  // Birch sill
  rect(ctx, x - 4, y + h, w + 8, 3, '#e3b779');
  rect(ctx, x - 4, y + h + 3, w + 8, 1, '#b98a52');

  // Coral curtains tied back on both sides
  for (const side of [-1, 1] as const) {
    const cx = side < 0 ? x - 7 : x + w + 1;
    rect(ctx, cx, y - 3, 6, 18, '#f3a597');
    rect(ctx, cx + 1, y + 15, 4, 6, '#f3a597');
    rect(ctx, cx, y + 21, 6, 20, '#f3a597');
    rect(ctx, cx + (side < 0 ? 4 : 0), y - 3, 2, 44, '#e08a7c');
    rect(ctx, cx, y + 16, 6, 2, '#f6c343');
  }
  // Curtain rod
  rect(ctx, x - 9, y - 5, w + 18, 2, '#b98a52');
}

// ----------------------------------------------------------- festive skins

export interface Classroom2DSkinRenderable {
  sortY: number;
  stableOrder: number;
  draw: (ctx: Ctx, timeMs: number) => void;
}

const BULB_COLORS = ['#ff4d4d', '#ffd34d', '#4dd88a', '#5ab4ff', '#ff8ad8'];

function bulbColor(i: number, timeMs: number): string {
  const tick = Math.floor(timeMs / 450);
  const on = (i + tick) % 3 !== 0;
  return on ? BULB_COLORS[i % BULB_COLORS.length] : '#6b5a4a';
}

function drawGarland(ctx: Ctx, fromX: number, toX: number, topY: number, timeMs: number) {
  const swagW = 32;
  let bulb = 0;
  for (let x = fromX; x < toX; x += 1) {
    const local = ((x - fromX) % swagW) / swagW;
    const sag = Math.round(Math.sin(local * Math.PI) * 4);
    rect(ctx, x, topY + sag, 1, 3, '#2e7a46');
    if ((x - fromX) % 4 === 0) rect(ctx, x, topY + sag - 1, 1, 1, '#3f9a5a');
    if ((x - fromX) % 8 === 4) {
      rect(ctx, x, topY + sag + 3, 2, 2, bulbColor(bulb, timeMs));
      bulb += 1;
    }
    if ((x - fromX) % swagW === 0) {
      rect(ctx, x - 2, topY - 1, 5, 3, '#d63a3a');
      rect(ctx, x - 1, topY + 2, 1, 2, '#d63a3a');
      rect(ctx, x + 1, topY + 2, 1, 2, '#d63a3a');
    }
  }
}

function drawWreath(ctx: Ctx, cx: number, cy: number) {
  for (let a = 0; a < 16; a += 1) {
    const ang = (a / 16) * Math.PI * 2;
    const px = cx + Math.round(Math.cos(ang) * 6);
    const py = cy + Math.round(Math.sin(ang) * 6);
    rect(ctx, px - 1, py - 1, 3, 3, a % 2 === 0 ? '#2e7a46' : '#256a3d');
  }
  for (const [bx, by] of [[-5, -2], [3, -5], [5, 2], [-2, 5]] as const) rect(ctx, cx + bx, cy + by, 1, 1, '#ff4d4d');
  rect(ctx, cx - 3, cy + 5, 3, 2, '#d63a3a');
  rect(ctx, cx + 1, cy + 5, 3, 2, '#d63a3a');
  rect(ctx, cx - 1, cy + 7, 1, 3, '#d63a3a');
  rect(ctx, cx + 1, cy + 7, 1, 3, '#d63a3a');
}

function drawSnowflakeSticker(ctx: Ctx, cx: number, cy: number) {
  const c = 'rgba(255,255,255,0.92)';
  rect(ctx, cx - 3, cy, 7, 1, c);
  rect(ctx, cx, cy - 3, 1, 7, c);
  rect(ctx, cx - 2, cy - 2, 1, 1, c);
  rect(ctx, cx + 2, cy - 2, 1, 1, c);
  rect(ctx, cx - 2, cy + 2, 1, 1, c);
  rect(ctx, cx + 2, cy + 2, 1, 1, c);
}

function drawChristmasTree(ctx: Ctx, baseX: number, baseY: number, timeMs: number) {
  // Gifts
  rect(ctx, baseX - 20, baseY - 9, 11, 9, '#e0483f');
  rect(ctx, baseX - 15, baseY - 9, 2, 9, '#ffe27a');
  rect(ctx, baseX - 20, baseY - 6, 11, 2, '#ffe27a');
  rect(ctx, baseX + 9, baseY - 7, 12, 7, '#3a8fd6');
  rect(ctx, baseX + 14, baseY - 7, 2, 7, '#ffffff');
  rect(ctx, baseX - 6, baseY - 6, 9, 6, '#f2c440');
  rect(ctx, baseX - 2, baseY - 6, 2, 6, '#d63a3a');
  // Trunk
  rect(ctx, baseX - 3, baseY - 12, 6, 6, '#8a5a36');
  // Tiers (stepped triangles)
  const tiers = [
    { y: baseY - 12, half: 17, h: 14 },
    { y: baseY - 24, half: 13, h: 12 },
    { y: baseY - 34, half: 9, h: 11 },
  ];
  let bulb = 0;
  tiers.forEach((tier, ti) => {
    for (let r = 0; r < tier.h; r += 1) {
      const half = Math.round(tier.half * ((r + 1) / tier.h));
      const yy = tier.y - tier.h + r;
      rect(ctx, baseX - half, yy, half * 2 + 1, 1, ti % 2 === 0 ? '#2f7d4a' : '#2a7344');
      if (r === tier.h - 1) rect(ctx, baseX - half, yy, half * 2 + 1, 1, '#256a3d');
    }
    // Ornaments & lights
    for (let k = -2; k <= 2; k += 1) {
      const ox = baseX + k * Math.round(tier.half / 2.6);
      const oy = tier.y - 3 - Math.abs(k);
      if (k % 2 === 0) rect(ctx, ox, oy, 2, 2, ['#d63a3a', '#f2b630', '#3a7fd6'][(ti + k + 3) % 3]);
      else {
        rect(ctx, ox, oy - 2, 1, 1, bulbColor(bulb, timeMs));
        bulb += 1;
      }
    }
  });
  // Star
  const sy = baseY - 47;
  const starOn = Math.floor(timeMs / 600) % 2 === 0;
  rect(ctx, baseX - 1, sy - 2, 3, 7, starOn ? '#ffd45a' : '#ffe48a');
  rect(ctx, baseX - 3, sy, 7, 3, starOn ? '#ffd45a' : '#ffe48a');
}

// ------------------------------------------------------------- New Year (元旦)

const NY_RED = '#e03a3a';
const NY_DARK_RED = '#b82a2a';
const NY_GOLD = '#f2c440';
const NY_DARK_GOLD = '#c99a1e';

/** 3×5 pixel digits for the banner year. */
const PIXEL_DIGITS: Record<string, readonly string[]> = {
  '0': ['111', '101', '101', '101', '111'],
  '1': ['010', '110', '010', '010', '111'],
  '2': ['111', '001', '111', '100', '111'],
  '3': ['111', '001', '111', '001', '111'],
  '4': ['101', '101', '111', '001', '001'],
  '5': ['111', '100', '111', '001', '111'],
  '6': ['111', '100', '111', '101', '111'],
  '7': ['111', '001', '010', '010', '010'],
  '8': ['111', '101', '111', '101', '111'],
  '9': ['111', '101', '111', '001', '111'],
};

function drawPixelNumber(ctx: Ctx, text: string, cx: number, topY: number, scale: number, color: string) {
  const digitW = 3 * scale;
  const gap = scale;
  const totalW = text.length * digitW + (text.length - 1) * gap;
  let x = Math.round(cx - totalW / 2);
  for (const ch of text) {
    const rows = PIXEL_DIGITS[ch];
    if (rows) {
      rows.forEach((row, ry) => {
        for (let rx = 0; rx < 3; rx += 1) {
          if (row[rx] === '1') rect(ctx, x + rx * scale, topY + ry * scale, scale, scale, color);
        }
      });
    }
    x += digitW + gap;
  }
}

/** Red / gold pennant bunting that sags between nails, like the Christmas garland. */
function drawPennantBunting(ctx: Ctx, fromX: number, toX: number, topY: number) {
  const swagW = 32;
  for (let x = fromX; x < toX; x += 1) {
    const local = ((x - fromX) % swagW) / swagW;
    const sag = Math.round(Math.sin(local * Math.PI) * 4);
    rect(ctx, x, topY + sag, 1, 1, '#9a6b2f');
    const offset = (x - fromX) % 8;
    if (offset === 1) {
      const flag = Math.floor((x - fromX) / 8);
      const color = flag % 2 === 0 ? NY_RED : NY_GOLD;
      // Downward triangle: 6 px wide, 5 px tall
      for (let r = 0; r < 5; r += 1) {
        const half = Math.max(0, 3 - Math.ceil(r * 0.7));
        rect(ctx, x + 3 - half, topY + sag + 1 + r, half * 2 || 1, 1, color);
      }
    }
  }
}

function drawLantern(ctx: Ctx, cx: number, topY: number, timeMs: number, phase: number) {
  const sway = Math.round(Math.sin(timeMs / 700 + phase) * 1.2);
  const x = cx + sway;
  rect(ctx, cx, topY, 1, 7, '#9a6b2f');
  rect(ctx, x - 3, topY + 7, 7, 2, NY_DARK_GOLD);
  const widths = [8, 10, 12, 12, 12, 12, 12, 10, 8];
  widths.forEach((w, r) => {
    const y = topY + 9 + r;
    rect(ctx, x - w / 2 + 0.5, y, w, 1, r % 4 === 1 ? NY_DARK_RED : NY_RED);
  });
  // Vertical ribs + a warm highlight
  rect(ctx, x - 2, topY + 10, 1, 7, NY_DARK_RED);
  rect(ctx, x + 3, topY + 10, 1, 7, NY_DARK_RED);
  rect(ctx, x - 4, topY + 12, 1, 3, '#ff7a6a');
  rect(ctx, x - 3, topY + 18, 7, 2, NY_DARK_GOLD);
  // Tassel
  rect(ctx, x, topY + 20, 1, 2, NY_GOLD);
  rect(ctx, x - 1, topY + 22, 3, 4, NY_GOLD);
}

function drawNewYearBanner(ctx: Ctx, cx: number, topY: number, year: number) {
  const w = 78;
  const h = 22;
  const x = Math.round(cx - w / 2);
  // Hanging strings from the bunting line
  rect(ctx, x + 6, 2, 1, topY - 2, '#9a6b2f');
  rect(ctx, x + w - 7, 2, 1, topY - 2, '#9a6b2f');
  rect(ctx, x + 1, topY + 2, w, h, 'rgba(90, 30, 20, 0.22)');
  rect(ctx, x, topY, w, h, NY_RED);
  rect(ctx, x + 2, topY + 2, w - 4, 1, NY_GOLD);
  rect(ctx, x + 2, topY + h - 3, w - 4, 1, NY_GOLD);
  rect(ctx, x + 2, topY + 2, 1, h - 4, NY_GOLD);
  rect(ctx, x + w - 3, topY + 2, 1, h - 4, NY_GOLD);
  drawPixelNumber(ctx, String(year), cx, topY + 6, 2, NY_GOLD);
  // Little sparkles either side of the year
  for (const sx of [x + 9, x + w - 10]) {
    rect(ctx, sx - 2, topY + 10, 5, 1, '#ffe9a0');
    rect(ctx, sx, topY + 8, 1, 5, '#ffe9a0');
  }
  // Tassels on the bottom corners
  for (const tx of [x + 3, x + w - 4]) {
    rect(ctx, tx, topY + h, 1, 2, NY_GOLD);
    rect(ctx, tx - 1, topY + h + 2, 3, 3, NY_GOLD);
  }
}

/** Red paper-cut window flower (窗花). */
function drawPaperCut(ctx: Ctx, cx: number, cy: number) {
  const c = 'rgba(214, 48, 48, 0.92)';
  const pattern = [
    '000111000',
    '011101110',
    '011010110',
    '110111011',
    '101101101',
    '110111011',
    '011010110',
    '011101110',
    '000111000',
  ];
  pattern.forEach((row, ry) => {
    for (let rx = 0; rx < 9; rx += 1) if (row[rx] === '1') rect(ctx, cx - 4 + rx, cy - 4 + ry, 1, 1, c);
  });
}

const NY_LIGHT_COLORS = [NY_RED, NY_GOLD, '#ff9a3c'];

function newYearLight(i: number, timeMs: number): string {
  const on = (i + Math.floor(timeMs / 500)) % 3 !== 0;
  return on ? NY_LIGHT_COLORS[i % NY_LIGHT_COLORS.length] : '#7a4a3a';
}

function drawNewYearWallDecor(ctx: Ctx, timeMs: number) {
  const win = CLASSROOM_2D_WINDOW;
  drawPennantBunting(ctx, 2, 292, 1);
  drawPennantBunting(ctx, 364, 394, 1);
  drawPennantBunting(ctx, 490, 511, 1);
  drawNewYearBanner(ctx, 150, 13, newYearBannerYear());
  // Lanterns either side of the entrance door (door spans x 296..360)
  drawLantern(ctx, 285, 3, timeMs, 0);
  drawLantern(ctx, 377, 3, timeMs, 1.7);
  // Warm lights along the window top and paper cuts on the glass
  for (let i = 0; i < 12; i += 1) rect(ctx, win.x + 2 + i * 7, win.y - 2, 2, 2, newYearLight(i, timeMs));
  drawPaperCut(ctx, win.x + 14, win.y + 13);
  drawPaperCut(ctx, win.x + win.w - 14, win.y + 13);
}

const BALLOONS: ReadonlyArray<{ dx: number; top: number; color: string; shine: string }> = [
  { dx: -11, top: 46, color: NY_RED, shine: '#ff8a80' },
  { dx: -2, top: 54, color: NY_GOLD, shine: '#fff0a8' },
  { dx: 8, top: 49, color: '#ff8ad8', shine: '#ffd1f0' },
  { dx: 15, top: 40, color: '#ffffff', shine: '#ffffff' },
  { dx: 3, top: 39, color: NY_RED, shine: '#ff8a80' },
];

function drawNewYearBalloons(ctx: Ctx, baseX: number, baseY: number, timeMs: number) {
  // Gifts
  rect(ctx, baseX - 20, baseY - 9, 11, 9, NY_RED);
  rect(ctx, baseX - 15, baseY - 9, 2, 9, NY_GOLD);
  rect(ctx, baseX - 20, baseY - 6, 11, 2, NY_GOLD);
  rect(ctx, baseX + 9, baseY - 7, 12, 7, NY_GOLD);
  rect(ctx, baseX + 14, baseY - 7, 2, 7, NY_RED);
  // Weight the strings are tied to
  rect(ctx, baseX - 3, baseY - 5, 7, 5, NY_DARK_GOLD);
  rect(ctx, baseX - 2, baseY - 6, 5, 1, NY_GOLD);
  BALLOONS.forEach((b, i) => {
    const bob = Math.round(Math.sin(timeMs / 900 + i * 1.3) * 1.2);
    const bx = baseX + b.dx;
    const by = baseY - b.top + bob;
    // String: a 1 px line from the knot down to the weight
    const rows = [5, 7, 9, 9, 9, 9, 9, 7, 5, 3];
    const knotY = by + rows.length;
    const steps = Math.max(1, baseY - 6 - (knotY + 1));
    for (let s = 0; s <= steps; s += 1) {
      const t = s / steps;
      rect(ctx, Math.round(bx + (baseX - bx) * t), knotY + 1 + s, 1, 1, 'rgba(120, 100, 90, 0.75)');
    }
    // Balloon body (9×10 oval) + knot + shine
    rows.forEach((w, r) => rect(ctx, bx - (w - 1) / 2, by + r, w, 1, b.color));
    if (b.color === '#ffffff') {
      rect(ctx, bx - 4, by + 2, 1, 5, '#d9d2e6');
      rect(ctx, bx + 4, by + 2, 1, 5, '#d9d2e6');
    }
    rect(ctx, bx - 2, by + 2, 1, 3, b.shine);
    rect(ctx, bx - 1, by + 1, 1, 1, b.shine);
    rect(ctx, bx, knotY, 1, 1, b.color);
  });
}

/** Wall-mounted decorations (drawn right after the foundation, door and window). */
export function drawClassroom2DSkinWallDecor(ctx: Ctx, skinId: ClassroomSkinId, timeMs: number): void {
  if (!getClassroomSkin(skinId).layers.indoor2D) return;
  if (skinId === 'newyear') {
    drawNewYearWallDecor(ctx, timeMs);
    return;
  }
  if (skinId !== 'christmas') return;
  const win = CLASSROOM_2D_WINDOW;
  drawGarland(ctx, 2, 292, 1, timeMs);
  drawGarland(ctx, 364, 394, 1, timeMs);
  drawGarland(ctx, 490, 511, 1, timeMs);
  // Wreath on the entrance door
  drawWreath(ctx, 328, 22);
  // Fairy lights along the window top and snowflake stickers on the glass
  for (let i = 0; i < 12; i += 1) {
    rect(ctx, win.x + 2 + i * 7, win.y - 2, 2, 2, bulbColor(i + 3, timeMs));
  }
  drawSnowflakeSticker(ctx, win.x + 14, win.y + 12);
  drawSnowflakeSticker(ctx, win.x + win.w - 14, win.y + 28);
  drawSnowflakeSticker(ctx, win.x + 30, win.y + 32);
}

/** Floor decorations that depth-sort with characters and props. */
export function getClassroom2DSkinFloorDecor(skinId: ClassroomSkinId): Classroom2DSkinRenderable[] {
  if (!getClassroomSkin(skinId).layers.indoor2D) return [];
  // Same corner (and the same blocked tiles) as the Christmas tree
  const baseX = 486;
  const baseY = 278;
  if (skinId === 'newyear') {
    return [
      {
        sortY: baseY,
        stableOrder: 90,
        draw: (ctx, timeMs) => drawNewYearBalloons(ctx, baseX, baseY, timeMs),
      },
    ];
  }
  if (skinId !== 'christmas') return [];
  return [
    {
      sortY: baseY,
      stableOrder: 90,
      draw: (ctx, timeMs) => drawChristmasTree(ctx, baseX, baseY, timeMs),
    },
  ];
}
