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
const marks = {
  '@': '<circle cx="5" cy="5" r="3.4" fill="#fff1ce"/><path d="M3 5h4" stroke="#253e49"/>',
  g: '<path d="m5 1 3.5 4L5 9 1.5 5Z" fill="#ffc852"/>',
  k: '<path d="M4 4l4 4m-2-2 1-1" stroke="#ffd47d" stroke-width="2"/><circle cx="3" cy="3" r="2" fill="none" stroke="#ffd47d"/>',
  D: '<path d="M2 9V2h6v7Z" fill="#bf7559"/><circle cx="6.5" cy="5" r=".9" fill="#fff0ba"/>',
  o: '<rect x=".8" y=".8" width="8.4" height="8.4" rx="2" stroke="#a0e9cc" stroke-width="1.4" fill="none"/>',
  b: '<path d="M2 2h6v6H2Z" fill="#edac71"/><path d="m2 2 6 6m0-6L2 8" stroke="#864c32"/>',
  '~': '<path d="M0 0h10v10H0Z" fill="#6db9cb"/><path d="m2 7 5-5m-2 7 3-3" stroke="#d7fbff"/>',
};
for (const [i, arrow] of Array.from('^>v<').entries())
  marks[arrow] =
    '<path d="M5 8V2M2 5l3-3 3 3" fill="none" stroke="#fbd99a" stroke-width="1.6" transform="rotate(' +
    i * 90 +
    ' 5 5)"/>';
marks['&'] = marks.o + marks['@'];
marks['*'] = marks.o + marks.b;
export function plate(rows, id, tier, ghost = false) {
  const w = rows[0].length,
    h = rows.length,
    scale = Math.min(ghost ? 25 : 14, 142 / w, 92 / h);
  const symbols = Array.from(new Set(rows.join(''))).filter((tile) => tile !== '#');
  const defs = symbols
    .map(
      (tile) =>
        '<g id="t' +
        tile.charCodeAt(0) +
        '"><rect width="9.6" height="9.6" rx=".8" fill="' +
        (ghost ? '#50615d' : '#416457') +
        '"/>' +
        (marks[tile] ?? '') +
        '</g>',
    )
    .join('');
  const ghostGrid = ghost
    ? '<defs><pattern id="grid" width="8" height="8" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r=".7" fill="#60776c"/></pattern></defs><rect width="160" height="98" fill="url(#grid)"/>'
    : '';
  const board = rows
    .flatMap((row, y) =>
      Array.from(row, (tile, x) => {
        if (tile === '#') return '';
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
    defs +
    '</defs><rect width="160" height="120" rx="5" fill="#182c2b"/>' +
    ghostGrid +
    '<g transform="translate(' +
    (160 - w * scale) / 2 +
    ' ' +
    ((96 - h * scale) / 2 + 2) +
    ') scale(' +
    scale / 10 +
    ')" opacity="' +
    (ghost ? '.78' : '1') +
    '">' +
    board +
    '</g><path d="M8 99h144" stroke="#668479"/><text x="8" y="114" font-family="monospace" font-size="11" fill="#f6e8c6">' +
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
