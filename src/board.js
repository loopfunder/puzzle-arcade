// The board is drawn from the level data on a canvas at device resolution (capped at 2x).
// Terrain never changes during play, so it is painted once into a cached layer; each move
// only stamps pre-rendered object sprites onto exact grid cells.
const names = {
  '#': 'wall',
  '.': 'floor',
  o: 'pad',
  '~': 'ice',
  '^': 'north gate',
  '>': 'east gate',
  'v': 'south gate',
  '<': 'west gate',
  g: 'spark',
  k: 'key',
  D: 'lock',
  b: 'parcel',
};
export function describe(level, state) {
  const lines = [];
  for (let y = 0; y < level.height; y++) {
    const cells = [];
    for (let x = 0; x < level.width; x++) {
      const i = y * level.width + x, t = level.terrain[i], o = state.objects[i];
      const occupant = state.player === i ? 'player' : o !== '.' ? names[o] : '';
      cells.push(occupant ? occupant + (t !== '.' ? ' on ' + names[t] : '') : names[t]);
    }
    lines.push('Row ' + (y + 1) + ': ' + cells.join(', '));
  }
  return lines.join('\n');
}

export const MAX_RATIO = 2;
// Cell size in CSS pixels matches the earlier board (48 px, at most 500 px across); the
// backing store is that times the device pixel ratio, so every cell is a whole number of pixels.
export function layout(level, dpr = 1) {
  const css = Math.min(48, 500 / level.width);
  const ratio = Math.min(MAX_RATIO, Math.max(1, Number(dpr) || 1));
  const cell = Math.max(8, Math.floor(css * ratio));
  return {
    ratio,
    cell,
    width: cell * level.width,
    height: cell * level.height,
    cssWidth: Math.round(cell * level.width / ratio),
  };
}

const things = { g: 'gem', k: 'key', b: 'box', D: 'door' };
// What is painted on cell i: its ground and, if any, the piece standing on it.
export function cellKinds(level, state, i) {
  const t = level.terrain[i];
  const ground = t === '#' ? 'wall' : t === '~' ? 'ice' : t === 'o' ? 'pad' : '^>v<'.includes(t) ? 'gate' + t : 'floor';
  const thing = i === state.player ? 'player' : things[state.objects[i]] || '';
  return { ground, thing };
}

const palettes = {
  firefly: { top: '#5a8a6b', light: '#8dbb8d', dark: '#2d5040', front: '#203a2d', seam: '#3a634c' },
  lock: { top: '#6b5c78', light: '#a08cab', dark: '#3d3349', front: '#2a2334', seam: '#4b3f58' },
  ice: { top: '#8eaab6', light: '#d3eaee', dark: '#5b788b', front: '#3c5565', seam: '#6d8a9b' },
};
const floorTone = { base: '#2b4641', alt: '#28413c', grout: '#152522', fleck: '#3c5a51' };

function surface(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}
function roundRect(ctx, x, y, w, h, r) {
  const [tl, tr, br, bl] = Array.isArray(r) ? r : [r, r, r, r];
  ctx.beginPath();
  ctx.moveTo(x + tl, y);
  ctx.lineTo(x + w - tr, y);
  ctx.arcTo(x + w, y, x + w, y + tr, tr);
  ctx.lineTo(x + w, y + h - br);
  ctx.arcTo(x + w, y + h, x + w - br, y + h, br);
  ctx.lineTo(x + bl, y + h);
  ctx.arcTo(x, y + h, x, y + h - bl, bl);
  ctx.lineTo(x, y + tl);
  ctx.arcTo(x, y, x + tl, y, tl);
  ctx.closePath();
}
function vertical(ctx, y0, y1, a, b) {
  const g = ctx.createLinearGradient(0, y0, 0, y1);
  g.addColorStop(0, a);
  g.addColorStop(1, b);
  return g;
}
function contact(ctx, c, width, y = 0.84) {
  const g = ctx.createRadialGradient(c / 2, c * y, 0, c / 2, c * y, width / 2);
  g.addColorStop(0, 'rgba(3,10,8,.5)');
  g.addColorStop(1, 'rgba(3,10,8,0)');
  ctx.fillStyle = g;
  ctx.save();
  ctx.translate(c / 2, c * y);
  ctx.scale(1, 0.28);
  ctx.beginPath();
  ctx.arc(0, 0, width / 2, 0, Math.PI * 2);
  ctx.restore();
  ctx.fill();
}

// Ground tiles: a bevelled slab set in grout, lit from the top left.
function floorTile(ctx, c, variant) {
  const u = c / 48, g = Math.max(1, Math.round(c * 0.035));
  ctx.fillStyle = floorTone.grout;
  ctx.fillRect(0, 0, c, c);
  const base = variant & 1 ? floorTone.alt : floorTone.base;
  roundRect(ctx, g, g, c - 2 * g, c - 2 * g, 3 * u);
  ctx.fillStyle = vertical(ctx, 0, c, '#335249', base);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,240,.07)';
  ctx.fillRect(g + 2 * u, g, c - 2 * g - 4 * u, Math.max(1, u * 1.2));
  ctx.fillStyle = 'rgba(0,0,0,.28)';
  ctx.fillRect(g + 2 * u, c - g - Math.max(1, u * 1.5), c - 2 * g - 4 * u, Math.max(1, u * 1.5));
  // Deterministic flecks give the stone a little grain without changing per frame.
  let seed = 17 + variant * 7919;
  for (let n = 0; n < 7; n++) {
    seed = (seed * 16807) % 2147483647;
    const x = g + 3 * u + (seed % 1000) / 1000 * (c - 2 * g - 6 * u);
    seed = (seed * 16807) % 2147483647;
    const y = g + 3 * u + (seed % 1000) / 1000 * (c - 2 * g - 6 * u);
    ctx.fillStyle = n % 2 ? 'rgba(0,0,0,.16)' : floorTone.fleck;
    ctx.fillRect(x, y, Math.max(1, 1.4 * u), Math.max(1, 1.4 * u));
  }
}
function iceTile(ctx, c) {
  const u = c / 48, g = Math.max(1, Math.round(c * 0.035));
  ctx.fillStyle = floorTone.grout;
  ctx.fillRect(0, 0, c, c);
  roundRect(ctx, g, g, c - 2 * g, c - 2 * g, 4 * u);
  ctx.fillStyle = vertical(ctx, 0, c, '#a9d4df', '#5d8ea4');
  ctx.fill();
  ctx.save();
  roundRect(ctx, g, g, c - 2 * g, c - 2 * g, 4 * u);
  ctx.clip();
  const glow = ctx.createRadialGradient(c * 0.3, c * 0.25, 0, c * 0.3, c * 0.25, c * 0.7);
  glow.addColorStop(0, 'rgba(240,255,255,.45)');
  glow.addColorStop(1, 'rgba(240,255,255,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, c, c);
  ctx.strokeStyle = 'rgba(245,255,255,.85)';
  ctx.lineCap = 'round';
  ctx.lineWidth = 2.4 * u;
  for (const [x0, y0, len] of [[0.16, 0.56, 0.36], [0.3, 0.74, 0.46], [0.6, 0.86, 0.22]]) {
    ctx.beginPath();
    ctx.moveTo(c * x0, c * y0);
    ctx.lineTo(c * (x0 + len), c * (y0 - len));
    ctx.stroke();
  }
  ctx.restore();
  ctx.fillStyle = 'rgba(255,255,255,.55)';
  ctx.fillRect(g + 3 * u, g, c - 2 * g - 6 * u, Math.max(1, 1.2 * u));
  ctx.fillStyle = 'rgba(20,50,70,.45)';
  ctx.fillRect(g + 3 * u, c - g - Math.max(1, 1.6 * u), c - 2 * g - 6 * u, Math.max(1, 1.6 * u));
}
function padTile(ctx, c) {
  floorTile(ctx, c, 0);
  const u = c / 48, i = c * 0.12;
  roundRect(ctx, i, i, c - 2 * i, c - 2 * i, 5 * u);
  ctx.fillStyle = vertical(ctx, i, c - i, '#14231f', '#22382f');
  ctx.fill();
  ctx.save();
  ctx.shadowColor = 'rgba(255,205,120,.9)';
  ctx.shadowBlur = 7 * u;
  ctx.strokeStyle = '#f9cf81';
  ctx.lineWidth = 2.6 * u;
  roundRect(ctx, i + 2 * u, i + 2 * u, c - 2 * i - 4 * u, c - 2 * i - 4 * u, 4 * u);
  ctx.stroke();
  ctx.restore();
  const glow = ctx.createRadialGradient(c / 2, c / 2, 0, c / 2, c / 2, c * 0.34);
  glow.addColorStop(0, 'rgba(255,214,140,.38)');
  glow.addColorStop(1, 'rgba(255,214,140,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(i, i, c - 2 * i, c - 2 * i);
  ctx.fillStyle = '#ffe4ad';
  ctx.beginPath();
  ctx.arc(c / 2, c / 2, 2.4 * u, 0, Math.PI * 2);
  ctx.fill();
}
function gateTile(ctx, c, arrow) {
  floorTile(ctx, c, 1);
  const u = c / 48, i = c * 0.1;
  roundRect(ctx, i, i, c - 2 * i, c - 2 * i, 4 * u);
  ctx.fillStyle = vertical(ctx, i, c - i, '#55786c', '#2c443c');
  ctx.fill();
  ctx.strokeStyle = 'rgba(210,240,225,.35)';
  ctx.lineWidth = Math.max(1, u);
  ctx.stroke();
  for (const [x, y] of [[i + 4 * u, i + 4 * u], [c - i - 4 * u, i + 4 * u], [i + 4 * u, c - i - 4 * u], [c - i - 4 * u, c - i - 4 * u]]) {
    ctx.fillStyle = '#1f322c';
    ctx.fillRect(x - u, y - u, 2 * u, 2 * u);
  }
  ctx.save();
  ctx.translate(c / 2, c / 2);
  ctx.rotate('^>v<'.indexOf(arrow) * Math.PI / 2);
  const shape = () => {
    ctx.beginPath();
    ctx.moveTo(0, -13 * u);
    ctx.lineTo(10 * u, -2 * u);
    ctx.lineTo(4 * u, -2 * u);
    ctx.lineTo(4 * u, 12 * u);
    ctx.lineTo(-4 * u, 12 * u);
    ctx.lineTo(-4 * u, -2 * u);
    ctx.lineTo(-10 * u, -2 * u);
    ctx.closePath();
  };
  ctx.translate(0, 1.5 * u);
  shape();
  ctx.fillStyle = 'rgba(8,20,16,.55)';
  ctx.fill();
  ctx.translate(0, -1.5 * u);
  shape();
  ctx.fillStyle = vertical(ctx, -13 * u, 12 * u, '#f1fff6', '#a9cfbf');
  ctx.fill();
  ctx.restore();
}
// A raised stone block. Faces shared with neighbouring walls merge; open faces get a bevel,
// a rounded corner and, on the south side, a visible front face that shows its height.
function wallTile(ctx, c, p, mask) {
  const u = c / 48, up = mask & 1, right = mask & 2, down = mask & 4, left = mask & 8;
  const r = 6 * u;
  const corners = [!up && !left ? r : 0, !up && !right ? r : 0, !down && !right ? r : 0, !down && !left ? r : 0];
  ctx.save();
  roundRect(ctx, 0, 0, c, c, corners);
  ctx.clip();
  ctx.fillStyle = vertical(ctx, c * 0.7, c, p.dark, p.front);
  ctx.fillRect(0, 0, c, c);
  const topH = down ? c : c * 0.76;
  ctx.fillStyle = vertical(ctx, 0, topH, p.light, p.top);
  roundRect(ctx, 0, 0, c, topH, [corners[0], corners[1], down ? 0 : 3 * u, down ? 0 : 3 * u]);
  ctx.fill();
  // Two courses of brick on the top face.
  ctx.strokeStyle = p.seam;
  ctx.lineWidth = Math.max(1, 1.4 * u);
  ctx.beginPath();
  const mid = c * 0.38;
  ctx.moveTo(0, mid);
  ctx.lineTo(c, mid);
  ctx.moveTo(c * 0.55, 0);
  ctx.lineTo(c * 0.55, mid);
  ctx.moveTo(c * 0.25, mid);
  ctx.lineTo(c * 0.25, topH);
  ctx.moveTo(c * 0.8, mid);
  ctx.lineTo(c * 0.8, topH);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,240,.16)';
  ctx.lineWidth = Math.max(1, u);
  ctx.beginPath();
  ctx.moveTo(0, mid + 1.5 * u);
  ctx.lineTo(c, mid + 1.5 * u);
  ctx.stroke();
  // Thin joints keep each wall cell countable on the grid.
  ctx.fillStyle = 'rgba(0,0,0,.22)';
  if (right) ctx.fillRect(c - Math.max(1, u), 0, Math.max(1, u), topH);
  if (down) ctx.fillRect(0, c - Math.max(1, u), c, Math.max(1, u));
  // Bevels: light on the north and west, dark on the east.
  ctx.fillStyle = p.light;
  if (!up) ctx.fillRect(0, 0, c, Math.max(1, 2.2 * u));
  if (!left) ctx.fillRect(0, 0, Math.max(1, 2 * u), topH);
  ctx.fillStyle = 'rgba(0,0,0,.3)';
  if (!right) ctx.fillRect(c - Math.max(1, 2 * u), 0, Math.max(1, 2 * u), c);
  if (!down) {
    ctx.fillStyle = 'rgba(255,255,255,.12)';
    ctx.fillRect(0, topH, c, Math.max(1, u));
  }
  ctx.restore();
}

function boxSprite(ctx, c) {
  const u = c / 48;
  contact(ctx, c, c * 0.8, 0.85);
  const x = c * 0.19, y = c * 0.14, w = c * 0.62, h = c * 0.62, d = 5 * u;
  roundRect(ctx, x, y + d, w, h, 3 * u);
  ctx.fillStyle = '#6e4428';
  ctx.fill();
  roundRect(ctx, x, y, w, h, 3 * u);
  ctx.fillStyle = vertical(ctx, y, y + h, '#f0b679', '#b6743f');
  ctx.fill();
  ctx.lineWidth = 2.6 * u;
  ctx.strokeStyle = '#5c3820';
  ctx.stroke();
  ctx.save();
  roundRect(ctx, x, y, w, h, 3 * u);
  ctx.clip();
  ctx.strokeStyle = 'rgba(92,56,32,.45)';
  ctx.lineWidth = Math.max(1, u);
  ctx.beginPath();
  for (const f of [0.34, 0.66]) {
    ctx.moveTo(x, y + h * f);
    ctx.lineTo(x + w, y + h * f);
  }
  ctx.stroke();
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#8a5530';
  ctx.lineWidth = 4.5 * u;
  ctx.beginPath();
  ctx.moveTo(x + 4 * u, y + h - 4 * u);
  ctx.lineTo(x + w - 4 * u, y + 4 * u);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,226,170,.55)';
  ctx.lineWidth = 1.2 * u;
  ctx.beginPath();
  ctx.moveTo(x + 4 * u, y + h - 6.5 * u);
  ctx.lineTo(x + w - 6.5 * u, y + 4 * u);
  ctx.stroke();
  ctx.restore();
  ctx.fillStyle = 'rgba(255,236,200,.6)';
  ctx.fillRect(x + 3 * u, y + 1.5 * u, w - 6 * u, 1.4 * u);
  ctx.fillStyle = '#4a2c18';
  for (const [nx, ny] of [[x + 4 * u, y + 4 * u], [x + w - 4 * u, y + h - 4 * u]]) {
    ctx.beginPath();
    ctx.arc(nx, ny, 1.3 * u, 0, Math.PI * 2);
    ctx.fill();
  }
}
function gemSprite(ctx, c) {
  const u = c / 48, cx = c / 2;
  contact(ctx, c, c * 0.42, 0.86);
  const halo = ctx.createRadialGradient(cx, c * 0.46, 0, cx, c * 0.46, c * 0.42);
  halo.addColorStop(0, 'rgba(255,226,120,.5)');
  halo.addColorStop(1, 'rgba(255,226,120,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, c, c);
  const top = [cx, c * 0.16], rt = [c * 0.76, c * 0.46], bot = [cx, c * 0.78], lf = [c * 0.24, c * 0.46], mid = [cx, c * 0.46];
  const facet = (a, b, color) => {
    ctx.beginPath();
    ctx.moveTo(...a);
    ctx.lineTo(...b);
    ctx.lineTo(...mid);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  };
  facet(lf, top, '#fff3b0');
  facet(top, rt, '#ffd45a');
  facet(rt, bot, '#c98a26');
  facet(bot, lf, '#e8aa3e');
  ctx.beginPath();
  ctx.moveTo(...top);
  ctx.lineTo(...rt);
  ctx.lineTo(...bot);
  ctx.lineTo(...lf);
  ctx.closePath();
  ctx.lineWidth = 1.6 * u;
  ctx.strokeStyle = '#7a4f12';
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(cx - 4.5 * u, c * 0.34, 1.8 * u, 0, Math.PI * 2);
  ctx.fill();
}
function keyShape(ctx, c, s) {
  ctx.beginPath();
  ctx.arc(c * 0.36, c * 0.36, c * 0.13, 0, Math.PI * 2);
  ctx.moveTo(c * 0.45, c * 0.45);
  ctx.lineTo(c * 0.74, c * 0.74);
  ctx.moveTo(c * 0.6, c * 0.6);
  ctx.lineTo(c * 0.53, c * 0.67);
  ctx.moveTo(c * 0.68, c * 0.68);
  ctx.lineTo(c * 0.61, c * 0.75);
  ctx.lineCap = 'round';
  ctx.lineWidth = s;
  ctx.stroke();
}
function keySprite(ctx, c) {
  const u = c / 48;
  contact(ctx, c, c * 0.6, 0.84);
  ctx.strokeStyle = '#4b321b';
  keyShape(ctx, c, 7 * u);
  ctx.strokeStyle = vertical(ctx, c * 0.2, c * 0.8, '#ffe596', '#c48a2c');
  keyShape(ctx, c, 4 * u);
  ctx.strokeStyle = 'rgba(255,255,235,.8)';
  ctx.lineWidth = 1.3 * u;
  ctx.beginPath();
  ctx.arc(c * 0.36, c * 0.36, c * 0.13, Math.PI * 1.05, Math.PI * 1.6);
  ctx.stroke();
}
function doorSprite(ctx, c) {
  const u = c / 48, x = c * 0.12, y = c * 0.06, w = c * 0.76, h = c * 0.78;
  contact(ctx, c, c * 0.95, 0.88);
  roundRect(ctx, x, y + 4 * u, w, h, [7 * u, 7 * u, 2 * u, 2 * u]);
  ctx.fillStyle = '#3b2420';
  ctx.fill();
  roundRect(ctx, x, y, w, h, [7 * u, 7 * u, 2 * u, 2 * u]);
  ctx.fillStyle = vertical(ctx, y, y + h, '#cf8a68', '#844a39');
  ctx.fill();
  ctx.lineWidth = 2.4 * u;
  ctx.strokeStyle = '#4a2c26';
  ctx.stroke();
  ctx.strokeStyle = 'rgba(74,44,38,.55)';
  ctx.lineWidth = Math.max(1, 1.2 * u);
  ctx.beginPath();
  for (const f of [0.34, 0.66]) {
    ctx.moveTo(x + w * f, y + 3 * u);
    ctx.lineTo(x + w * f, y + h - 2 * u);
  }
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,225,190,.4)';
  ctx.fillRect(x + 5 * u, y + 2 * u, w - 10 * u, 1.3 * u);
  const plate = ctx.createRadialGradient(c / 2 - 2 * u, c * 0.48 - 2 * u, 0, c / 2, c * 0.48, 8 * u);
  plate.addColorStop(0, '#fff1bb');
  plate.addColorStop(1, '#b98a35');
  ctx.fillStyle = plate;
  ctx.beginPath();
  ctx.arc(c / 2, c * 0.48, 7.5 * u, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#5a3d1e';
  ctx.lineWidth = 1.2 * u;
  ctx.stroke();
  ctx.fillStyle = '#2a1712';
  ctx.beginPath();
  ctx.arc(c / 2, c * 0.46, 2.4 * u, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(c / 2 - 1.2 * u, c * 0.46, 2.4 * u, 5 * u);
}
function playerSprite(ctx, c) {
  const u = c / 48, cx = c / 2;
  contact(ctx, c, c * 0.62, 0.86);
  // Drawn on a 48-unit figure, scaled up about the feet so it fills the cell like the crates.
  ctx.save();
  ctx.translate(cx, c * 0.86);
  ctx.scale(1.14, 1.14);
  ctx.translate(-cx, -c * 0.86);
  drawFigure(ctx, c, u, cx);
  ctx.restore();
}
function drawFigure(ctx, c, u, cx) {
  ctx.fillStyle = '#152e36';
  for (const dx of [-5, 5]) {
    ctx.beginPath();
    ctx.ellipse(cx + dx * u, c * 0.82, 3.6 * u, 2.4 * u, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Body with a rim of light on its upper left.
  ctx.beginPath();
  ctx.moveTo(cx - 10 * u, c * 0.8);
  ctx.quadraticCurveTo(cx - 12 * u, c * 0.5, cx, c * 0.5);
  ctx.quadraticCurveTo(cx + 12 * u, c * 0.5, cx + 10 * u, c * 0.8);
  ctx.closePath();
  ctx.fillStyle = vertical(ctx, c * 0.5, c * 0.8, '#93e3e8', '#2f8792');
  ctx.fill();
  ctx.lineWidth = 1.8 * u;
  ctx.strokeStyle = '#152e36';
  ctx.stroke();
  ctx.fillStyle = '#ee794e';
  ctx.fillRect(cx - 9 * u, c * 0.66, 18 * u, 2.6 * u);
  // Head.
  const head = ctx.createRadialGradient(cx - 3 * u, c * 0.3, u, cx, c * 0.34, 9 * u);
  head.addColorStop(0, '#fff4da');
  head.addColorStop(1, '#efbf84');
  ctx.fillStyle = head;
  ctx.beginPath();
  ctx.arc(cx, c * 0.35, 8.5 * u, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = vertical(ctx, c * 0.16, c * 0.32, '#ff9a6c', '#c9542f');
  ctx.beginPath();
  ctx.arc(cx, c * 0.35, 8.5 * u, Math.PI * 1.02, Math.PI * 1.98);
  ctx.quadraticCurveTo(cx, c * 0.27, cx - 8.5 * u, c * 0.34);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#152e36';
  for (const dx of [-3.2, 3.2]) {
    ctx.beginPath();
    ctx.arc(cx + dx * u, c * 0.38, 1.3 * u, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(255,255,255,.6)';
  ctx.lineWidth = 1.2 * u;
  ctx.beginPath();
  ctx.arc(cx, c * 0.35, 6.5 * u, Math.PI * 1.1, Math.PI * 1.4);
  ctx.stroke();
}
function heldSprite(ctx, c) {
  const u = c / 48, x = c * 0.82, y = c * 0.18;
  ctx.save();
  ctx.shadowColor = 'rgba(255,210,100,.95)';
  ctx.shadowBlur = 6 * u;
  const g = ctx.createRadialGradient(x - 1.5 * u, y - 1.5 * u, 0, x, y, 6 * u);
  g.addColorStop(0, '#fff6c8');
  g.addColorStop(1, '#e2a83c');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, 5.5 * u, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = '#6a4614';
  ctx.lineWidth = 1.4 * u;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(x - 1.6 * u, y - 1.6 * u, 1.8 * u, 0, Math.PI * 2);
  ctx.moveTo(x - 0.4 * u, y - 0.4 * u);
  ctx.lineTo(x + 2.8 * u, y + 2.8 * u);
  ctx.stroke();
}

const painters = {
  floor0: (ctx, c) => floorTile(ctx, c, 0),
  floor1: (ctx, c) => floorTile(ctx, c, 1),
  floor2: (ctx, c) => floorTile(ctx, c, 2),
  floor3: (ctx, c) => floorTile(ctx, c, 3),
  ice: iceTile,
  pad: padTile,
  box: boxSprite,
  gem: gemSprite,
  key: keySprite,
  door: doorSprite,
  player: playerSprite,
  held: heldSprite,
};
for (const arrow of '^>v<') painters['gate' + arrow] = (ctx, c) => gateTile(ctx, c, arrow);
export const spriteKinds = Object.keys(painters);

const sprites = new Map();
export function sprite(kind, cell, theme = 'firefly') {
  const key = kind + '|' + cell + '|' + (kind.startsWith('wall') ? theme : '');
  let canvas = sprites.get(key);
  if (!canvas) {
    if (sprites.size > 400) sprites.clear();
    canvas = surface(cell, cell);
    const ctx = canvas.getContext('2d');
    if (kind.startsWith('wall')) wallTile(ctx, cell, palettes[theme] || palettes.firefly, Number(kind.slice(4)));
    else painters[kind](ctx, cell);
    sprites.set(key, canvas);
  }
  return canvas;
}

// Neighbouring walls as a bitmask: north 1, east 2, south 4, west 8.
export function wallMask(level, i) {
  return level.neighbors[i].reduce((m, n, d) => m | (n >= 0 && level.terrain[n] === '#' ? 1 << d : 0), 0);
}

function background(level, theme, cell) {
  const layer = surface(cell * level.width, cell * level.height);
  const ctx = layer.getContext('2d');
  const at = (i) => [(i % level.width) * cell, Math.floor(i / level.width) * cell];
  const walls = [];
  for (let i = 0; i < level.terrain.length; i++) {
    const [x, y] = at(i), { ground } = cellKinds(level, level.initial, i);
    if (ground === 'wall') {
      walls.push(i);
      ctx.drawImage(sprite('floor0', cell), x, y);
      continue;
    }
    const kind = ground === 'floor' ? 'floor' + ((i % level.width + Math.floor(i / level.width)) % 2 + 2 * ((i * 7) % 3 === 0)) : ground;
    ctx.drawImage(sprite(kind, cell), x, y);
  }
  // Soft drop shadows fall from every wall onto the floor to the south and east.
  ctx.save();
  ctx.shadowColor = 'rgba(2,8,6,.8)';
  ctx.shadowBlur = cell * 0.3;
  ctx.shadowOffsetX = cell * 0.08;
  ctx.shadowOffsetY = cell * 0.2;
  ctx.fillStyle = '#000';
  for (const i of walls) {
    const [x, y] = at(i);
    ctx.fillRect(x, y, cell, cell);
  }
  ctx.restore();
  for (const i of walls) {
    const [x, y] = at(i);
    ctx.drawImage(sprite('wall' + wallMask(level, i), cell, theme), x, y);
  }
  // Gentle lighting: warm from the top left, a vignette at the edges.
  const w = layer.width, h = layer.height, light = ctx.createLinearGradient(0, 0, w, h);
  light.addColorStop(0, 'rgba(255,236,190,.07)');
  light.addColorStop(0.5, 'rgba(255,236,190,0)');
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, w, h);
  const vignette = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.hypot(w, h) * 0.6);
  vignette.addColorStop(0, 'rgba(0,0,0,0)');
  vignette.addColorStop(1, 'rgba(0,0,0,.34)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, w, h);
  return layer;
}

const layers = new WeakMap();
export function draw(canvas, level, state, theme) {
  const view = layout(level, globalThis.devicePixelRatio);
  const { cell } = view;
  if (canvas.width !== view.width) canvas.width = view.width;
  if (canvas.height !== view.height) canvas.height = view.height;
  canvas.style.width = view.cssWidth + 'px';
  const ctx = canvas.getContext('2d');
  const key = theme + '|' + cell;
  let cached = layers.get(level);
  if (cached?.key !== key) {
    cached = { key, layer: background(level, theme, cell) };
    layers.set(level, cached);
  }
  ctx.clearRect(0, 0, view.width, view.height);
  ctx.drawImage(cached.layer, 0, 0);
  for (let i = 0; i < level.terrain.length; i++) {
    const { thing } = cellKinds(level, state, i);
    if (!thing) continue;
    const x = (i % level.width) * cell, y = Math.floor(i / level.width) * cell;
    ctx.drawImage(sprite(thing, cell), x, y);
    if (thing === 'player' && state.held) ctx.drawImage(sprite('held', cell), x, y);
  }
}
