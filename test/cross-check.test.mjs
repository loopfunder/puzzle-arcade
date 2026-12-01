// Independent literal simulator. Coordinates and a mutable copy of each row
// replace the engine's flat layers and neighbor table. Each rule ablation
// starts a fresh simulation instead of filtering a cached transition graph.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { start } from '../src/engine.js';

function reference(game, forbidden = '') {
  const base = game.rows.map((r) => [...r]);
  const initial = { x: 0, y: 0, key: false, things: base.map((row) => row.map(() => '.')) };
  for (const [y, row] of base.entries()) {
    for (const [x, c] of row.entries()) {
      if ('@&'.includes(c)) Object.assign(initial, { x, y });
      if ('bgkD*'.includes(c)) initial.things[y][x] = c === '*' ? 'b' : c;
      if ('*&'.includes(c)) row[x] = 'o';
      else if ('@bgkD'.includes(c)) row[x] = '.';
    }
  }
  const touched = new Set([initial.y + ',' + initial.x]);
  const rules = game.rules.filter((r) => r !== forbidden);
  const queue = [initial], seen = new Set([JSON.stringify(initial)]), depth = [0];
  let shortest = null;
  for (let i = 0; i < queue.length; i++) {
    const s = queue[i];
    const solved = game.win === 'player on pad'
      ? base[s.y][s.x] === 'o'
      : game.win === 'no gems left'
      ? s.things.every((r) => !r.includes('g'))
      : s.things.every((r, y) => r.every((c, x) => c !== 'b' || base[y][x] === 'o'));
    if (solved) {
      shortest ??= depth[i];
      continue;
    }
    for (const [dx, dy, arrow] of [[1, 0, '>'], [-1, 0, '<'], [0, -1, '^'], [0, 1, 'v']]) {
      let x = s.x + dx, y = s.y + dy, key = s.key;
      const cell = base[y]?.[x], obj = s.things[y]?.[x];
      if (!cell || cell === '#') continue;
      const things = s.things.map((row) => row.slice());
      if (obj === 'b') {
        if (
          !rules.includes('P box clear -> . P box') || !['.', 'o'].includes(base[y + dy]?.[x + dx]) ||
          things[y + dy][x + dx] !== '.'
        ) continue;
        things[y + dy][x + dx] = 'b';
        touched.add((y + dy) + ',' + (x + dx));
      } else if (obj === 'g') {
        if (rules.includes('P gem -> . held')) key = true;
        else if (key && rules.includes('held gem -> . bare')) key = false;
        else if (!rules.includes('P gem -> . P')) continue;
      } else if (obj === 'D') {
        if (!key || !rules.some((r) => r.includes(' door '))) continue;
        key = rules.includes('held door -> . held');
      } else if (obj === 'k') {
        if (key || !rules.includes('bare key -> . held')) continue;
        key = true;
      } else if (cell === '~') {
        if (!rules.includes('P ice -> . P glide')) continue;
        while (
          base[y][x] === '~' && things[y + dy]?.[x + dx] === '.' &&
          ['~', '.', 'o'].includes(base[y + dy]?.[x + dx])
        ) {
          touched.add(y + ',' + x);
          x += dx;
          y += dy;
        }
      } else if ('<>^v'.includes(cell) && (cell !== arrow || !rules.includes('P arrow -> . P'))) {
        continue;
      }
      touched.add(y + ',' + x);
      things[y][x] = '.';
      const n = { x, y, key, things }, signature = JSON.stringify(n);
      if (seen.has(signature)) continue;
      seen.add(signature);
      queue.push(n);
      depth.push(depth[i] + 1);
    }
  }
  const unreached = base.flat().findIndex((c, i) =>
    c !== '#' && !touched.has(Math.floor(i / base[0].length) + ',' + i % base[0].length)
  );
  return { moves: shortest, states: seen.size, unreached };
}

test('independent complete graphs and rule ablations agree on 720 generated games', async () => {
  assert.ok(existsSync('tools/desk-check/search.mjs'), 'a proof search must exist');
  const { search } = await import('../tools/desk-check/search.mjs');
  const { judge } = await import('../tools/desk-check/game.mjs');
  let seed = 2303;
  const rng = (n) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor(seed / 2 ** 32 * n);
  };
  const groups = [
    ['bg', 'all boxes on pads', ['P box clear -> . P box', 'P gem -> . P']],
    ['~kD', 'player on pad', ['P ice -> . P glide', 'bare key -> . held', 'held door -> . bare']],
    ['>g', 'no gems left', ['P arrow -> . P', 'P gem -> . P']],
    ['gD', 'player on pad', ['P gem -> . held', 'held door -> . held']],
    ['kg', 'no gems left', ['bare key -> . held', 'held gem -> . bare']],
    ['b~', 'all boxes on pads', ['P box clear -> . P box', 'P ice -> . P glide']],
  ];
  let wins = 0, losses = 0, acceptances = 0;
  for (let i = 0; i < 720; i++) {
    const [parts, win, rules] = groups[i % groups.length];
    const cells = [...'@' + parts + (win === 'no gems left' ? '' : 'o')];
    while (cells.length < 12) cells.push(rng(4) === 0 ? '#' : '.');
    for (let j = 11; j > 0; j--) {
      const k = rng(j + 1);
      [cells[j], cells[k]] = [cells[k], cells[j]];
    }
    const rows = [0, 4, 8].map((k) => cells.slice(k, k + 4).join(''));
    const game = { rows, win, rules }, expected = reference(game), actual = search(start(game));
    assert.deepEqual(
      { moves: actual.moves, states: actual.states, unreached: actual.unreached },
      expected,
      JSON.stringify(game),
    );
    const min_moves = 1 + i % 5;
    const optional = expected.moves === null
      ? []
      : rules.filter((r) => reference(game, r).moves !== null);
    const shouldAccept = expected.moves >= min_moves && !optional.length && expected.unreached < 0;
    const text = JSON.stringify({
      ...game,
      id: 'j004',
      title: 'Circuit',
      instruction: 'Reach the goal.',
    });
    const check = () =>
      judge(text, { expectedId: 'j004', spec: { max_width: 7, max_height: 7, min_moves } });
    if (shouldAccept) {
      assert.equal(check().moves, expected.moves);
      acceptances++;
    } else assert.throws(check, undefined, text);
    if (expected.moves !== null) {
      wins++;
      assert.deepEqual(actual.optional, optional, JSON.stringify(game));
    } else losses++;
  }
  assert.ok(wins > 150 && losses > 150 && acceptances > 20);
});
