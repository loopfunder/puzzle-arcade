import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const tiers = [
  ['A warm-up', 7, 4, 10],
  ['A double take', 8, 9, 20],
  ['An expert cabinet', 10, 15, 30],
];
for (let n = 1; n <= 33; n++) {
  const id = 'j' + String(n).padStart(3, '0');
  const [title, size, min, points] = tiers[n <= 3 ? n - 1 : Math.floor((n - 4) / 10)];
  const slot_path = 'games/' + id + '.json';
  const item = {
    item_id: id,
    title,
    brief: 'Build a one-screen game in ' + slot_path + '. Fit within ' + size + ' by ' + size +
      ' cells. The shortest win must take at least ' + min +
      ' inputs. Try a key on a side path or two gems in separate rooms. Read docs/FORMAT.md and run node tools/desk-check/local.mjs ' +
      slot_path + '.',
    acceptance:
      'One original game matching docs/FORMAT.md. Every listed rewrite is necessary for a win. The checker must print ACCEPTED. A game that passes is merged automatically; nobody reviews it by hand.',
    points,
    slot_path,
    check_kind: 'auto',
    depends_on: [],
    spec: { max_width: size, max_height: size, min_moves: min },
  };
  writeFileSync(
    fileURLToPath(new URL('../../desk/items/' + id + '.json', import.meta.url)),
    JSON.stringify(item, null, 2) + '\n',
  );
}
