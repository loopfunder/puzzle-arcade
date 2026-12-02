import { existsSync, mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = (path) => JSON.parse(readFileSync(join(root, path), 'utf8'));
export function catalogueItems() {
  return readdirSync(join(root, 'desk/items'))
    .sort()
    .map((file) => read('desk/items/' + file));
}
// Each tile is drawn on a 10-unit cell: bevelled floor slabs, raised walls that cast a soft
// shadow, and pieces with shading and a contact shadow, matching the play board.
const foot = '<ellipse cx="5" cy="8.6" rx="3" ry=".8" fill="#020806" opacity=".4"/>';
const marks = {
  '@':
    foot +
    '<path d="M2.7 8.5q-.3-3.3 2.3-3.3t2.3 3.3Z" fill="url(#pb)" stroke="#152e36" stroke-width=".45"/>' +
    '<circle cx="5" cy="3.6" r="1.9" fill="#ffe2ae" stroke="#152e36" stroke-width=".45"/>' +
    '<path d="M3.1 3.4a1.9 1.9 0 0 1 3.8 0Z" fill="#ee794e"/>',
  g:
    foot.replace('rx="3"', 'rx="2"') +
    '<circle cx="5" cy="4.8" r="3.8" fill="url(#gl)"/><path d="m5 1.2 3.2 3.6L5 8.3 1.8 4.8Z" fill="#e8aa3e"/>' +
    '<path d="M5 1.2 1.8 4.8H5Zm0 0 3.2 3.6H5Z" fill="#fff0a0"/><path d="m5 1.2 3.2 3.6H5Z" fill="#ffd45a"/>' +
    '<path d="m5 1.2 3.2 3.6L5 8.3 1.8 4.8Z" fill="none" stroke="#7a4f12" stroke-width=".35"/>',
  k:
    foot +
    '<path d="M4 4l4 4m-2-2-1 1m2 0-1 1" stroke="#4b321b" stroke-width="2.4" stroke-linecap="round"/>' +
    '<circle cx="3.2" cy="3.2" r="1.9" fill="none" stroke="#4b321b" stroke-width="2"/>' +
    '<path d="M4 4l4 4m-2-2-1 1m2 0-1 1" stroke="#f5c66b" stroke-width="1.2" stroke-linecap="round"/>' +
    '<circle cx="3.2" cy="3.2" r="1.9" fill="none" stroke="#ffe08a" stroke-width="1"/>',
  D:
    foot.replace('rx="3"', 'rx="4"') +
    '<path d="M1.6 9.2V2.4q0-1.2 1.2-1.2h4.4q1.2 0 1.2 1.2v6.8Z" fill="url(#dr)" stroke="#4a2c26" stroke-width=".5"/>' +
    '<circle cx="5" cy="4.8" r="1.2" fill="#f5d27a" stroke="#5a3d1e" stroke-width=".3"/><path d="M5 4.5v1" stroke="#2a1712" stroke-width=".5"/>',
  o:
    '<rect x="1.3" y="1.3" width="7.4" height="7.4" rx="1.5" fill="#14231f"/>' +
    '<rect x="1.8" y="1.8" width="6.4" height="6.4" rx="1.2" stroke="#f9cf81" stroke-opacity=".35" stroke-width="2" fill="none"/>' +
    '<rect x="1.8" y="1.8" width="6.4" height="6.4" rx="1.2" stroke="#f9cf81" stroke-width=".8" fill="none"/>' +
    '<circle cx="5" cy="5" r=".6" fill="#ffe4ad"/>',
  b:
    foot +
    '<rect x="2" y="2.6" width="6" height="6" rx=".5" fill="#6e4428"/><rect x="2" y="1.8" width="6" height="6" rx=".5" fill="url(#bx)" stroke="#5c3820" stroke-width=".45"/>' +
    '<path d="m2.7 7.1 4.6-4.6" stroke="#8a5530" stroke-width=".9"/><path d="M2.6 2.3h4.8" stroke="#ffecc8" stroke-opacity=".6" stroke-width=".35"/>',
  '~':
    '<rect x=".3" y=".3" width="9.4" height="9.4" rx="1" fill="url(#ic)"/>' +
    '<path d="m2 6.6 4.4-4.4m-2 6 3.4-3.4" stroke="#f4ffff" stroke-width=".7" stroke-linecap="round"/>' +
    '<path d="M1.3 .7h7.4" stroke="#fff" stroke-opacity=".6" stroke-width=".4"/>',
};
for (const [i, arrow] of Array.from('^>v<').entries())
  marks[arrow] =
    '<rect x="1" y="1" width="8" height="8" rx="1" fill="url(#gt)" stroke="#d2f0e1" stroke-opacity=".35" stroke-width=".3"/>' +
    '<path d="M5 1.8 8 5H6.2v3.3H3.8V5H2Z" fill="#eafff3" stroke="#0f1d18" stroke-opacity=".4" stroke-width=".3" transform="rotate(' +
    i * 90 +
    ' 5 5)"/>';
marks['&'] = marks.o + marks['@'];
marks['*'] = marks.o + marks.b;
const gradient = (id, a, b) =>
  '<linearGradient id="' + id + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + a +
  '"/><stop offset="1" stop-color="' + b + '"/></linearGradient>';
export function plate(rows, id, tier, ghost = false) {
  const w = rows[0].length,
    h = rows.length,
    scale = Math.min(ghost ? 25 : 14, 142 / w, 92 / h);
  const symbols = Array.from(new Set(rows.join(''))).filter((tile) => tile !== '#');
  const wall = (x, y) => rows[y]?.[x] === '#';
  // Wall stone follows the board's theme: ice boards are blue-grey, lock boards plum, others green.
  const text = rows.join('');
  const stone = ghost
    ? ['#7a8681', '#5b6762', '#3d4844', '#4e5a55']
    : text.includes('~')
    ? ['#a3bcc5', '#6f8d9b', '#3c5565', '#5e7b8b']
    : text.includes('D')
    ? ['#8a7b95', '#5b4d67', '#2a2334', '#4b3f58']
    : ['#73987b', '#4b6f58', '#203a2d', '#3a634c'];
  const shared =
    gradient('fl', ghost ? '#4c5d59' : '#36574e', ghost ? '#3c4b47' : '#243c36') +
    gradient('wt', stone[0], stone[1]) +
    gradient('pb', '#93e3e8', '#2f8792') +
    gradient('bx', '#f0b679', '#b6743f') +
    gradient('dr', '#cf8a68', '#844a39') +
    gradient('ic', '#a9d4df', '#5d8ea4') +
    gradient('gt', '#55786c', '#2c443c') +
    '<radialGradient id="gl"><stop offset="0" stop-color="#ffe278" stop-opacity=".55"/><stop offset="1" stop-color="#ffe278" stop-opacity="0"/></radialGradient>' +
    '<radialGradient id="vg" r=".75"><stop offset=".55" stop-opacity="0"/><stop offset="1" stop-opacity=".45"/></radialGradient>' +
    '<filter id="sb" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation=".8"/></filter>' +
    '<g id="ws"><rect x=".7" y="1.8" width="10" height="10" rx="1.5"/></g>' +
    '<g id="wo"><rect width="10" height="10" rx=".8" fill="' + stone[2] +
    '"/><rect width="10" height="7.8" rx=".8" fill="url(#wt)"/><path d="M0 3.2h10M5.5 0v3.2M2.5 3.2v4.6M8 3.2v4.6" stroke="' +
    stone[3] + '" stroke-width=".4"/><path d="M.6 .45h8.8" stroke="#f4fff0" stroke-opacity=".4" stroke-width=".5"/></g>' +
    '<g id="wm"><rect width="10" height="10" fill="url(#wt)"/><path d="M0 3.2h10M5.5 0v3.2M2.5 3.2v6.8M8 3.2v6.8" stroke="' +
    stone[3] + '" stroke-width=".4"/></g>';
  const defs = symbols
    .map(
      (tile) =>
        '<g id="t' +
        tile.charCodeAt(0) +
        '"><rect x=".3" y=".3" width="9.4" height="9.4" rx="1" fill="url(#fl)"/><path d="M1.3 .8h7.4" stroke="#fff" stroke-opacity=".1" stroke-width=".5"/>' +
        (marks[tile] ?? '') +
        '</g>',
    )
    .join('');
  const ghostGrid = ghost
    ? '<defs><pattern id="grid" width="8" height="8" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r=".7" fill="#60776c"/></pattern></defs><rect width="160" height="98" fill="url(#grid)"/>'
    : '';
  let shadows = '', walls = '';
  const board = rows
    .flatMap((row, y) =>
      Array.from(row, (tile, x) => {
        if (tile === '#') {
          const at = '" x="' + x * 10 + '" y="' + y * 10 + '"/>';
          shadows += '<use href="#ws' + at;
          walls += '<use href="#' + (wall(x, y + 1) ? 'wm' : 'wo') + at;
          return '';
        }
        return '<use href="#t' + tile.charCodeAt(0) + '" x="' + x * 10 + '" y="' + y * 10 + '"/>';
      }),
    )
    .join('');
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 120"><title>' +
    id +
    ' ' +
    tier +
    (ghost ? ' board study' : ' starting board') +
    '</title><defs>' +
    shared +
    defs +
    '</defs><rect width="160" height="120" rx="5" fill="#132320"/>' +
    ghostGrid +
    '<g transform="translate(' +
    (160 - w * scale) / 2 +
    ' ' +
    ((96 - h * scale) / 2 + 2) +
    ') scale(' +
    scale / 10 +
    ')" opacity="' +
    (ghost ? '.78' : '1') +
    '"><rect x="-.6" y="-.6" width="' + (w * 10 + 1.2) + '" height="' + (h * 10 + 1.2) + '" rx="1.5" fill="#0d1917"/>' +
    board +
    (walls ? '<g fill="#020806" opacity=".55" filter="url(#sb)">' + shadows + '</g>' + walls : '') +
    '</g><rect width="160" height="98" fill="url(#vg)"/><path d="M8 99h144" stroke="#668479"/><text x="8" y="114" font-family="monospace" font-size="11" fill="#f6e8c6">' +
    id.toUpperCase() +
    ' · ' +
    tier.toUpperCase() +
    '</text></svg>\n'
  );
}
export function makeThumbs(games, items, check = false, destination = root) {
  const studies = read('tools/cabinet-studies.json'),
    byId = new Map(games.map((g) => [g.id, g]));
  const outputs = new Map();
  for (const item of items) {
    const id = item.item_id,
      game = byId.get(id);
    const rows = game?.rows ?? studies[Number(id.slice(1)) - 4];
    const svg = plate(rows, id, item.detail.tier, !game);
    if (Buffer.byteLength(svg) >= 20000) throw Error('Oversize thumbnail ' + id);
    outputs.set(item.detail.preview, svg);
    if (game) outputs.set('thumbs/' + id + '.svg', svg);
  }
  const dir = join(destination, 'thumbs');
  if (!check) mkdirSync(dir, { recursive: true });
  for (const [path, svg] of outputs) {
    const file = join(destination, path);
    if (existsSync(file) && readFileSync(file, 'utf8') === svg) continue;
    if (check) throw Error('Stale thumbnail ' + path);
    writeFileSync(file, svg);
  }
  for (const file of readdirSync(dir)) {
    if (!/^j\d{3}\.svg$/.test(file) || outputs.has('thumbs/' + file)) continue;
    if (check) throw Error('Obsolete thumbnail ' + file);
    unlinkSync(join(dir, file));
  }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const items = catalogueItems();
  makeThumbs(
    items.filter((i) => existsSync(join(root, i.slot_path))).map((i) => read(i.slot_path)),
    items,
    process.argv.includes('--check'),
  );
}
