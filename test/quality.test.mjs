import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { judge, loadSpec, fingerprint } from '../tools/desk-check/game.mjs';

for (const id of ['j004', 'j014', 'j024']) {
  test(id + ' verified design and underdeveloped alternative', () => {
    const read = (suffix) => readFileSync('test/fixtures/cabinets/' + id + suffix + '.json', 'utf8');
    const opts = { expectedId: id, spec: loadSpec('desk/items', id) };
    const good = JSON.parse(read(''));
    assert.ok(judge(read(''), opts).interactions >= opts.spec.min_interactions);
    assert.throws(() => judge(read('-lazy'), opts), /needs at least/);
    const neighbor = { ...good, rows: good.rows.map((row, i) => (i ? row : row.replace('.', 'g'))) };
    assert.throws(
      () => judge(read(''), { ...opts, existing: new Map([[fingerprint(neighbor), 'j033.json']]) }),
      /layout distance/,
    );
  });
}

test('the cabinet solution follows a shortest route with the fewest rule inputs', async () => {
  const { start, transition, won, DIRECTIONS } = await import('../src/engine.js');
  for (const id of ['j004', 'j014', 'j024']) {
    const text = readFileSync('test/fixtures/cabinets/' + id + '.json', 'utf8');
    const stats = judge(text, { expectedId: id, spec: loadSpec('desk/items', id) });
    const level = start(JSON.parse(text));
    let state = level.initial,
      uses = 0;
    assert.equal(stats.route.length, stats.moves);
    for (const letter of stats.route) {
      const move = transition(level, state, DIRECTIONS['URDL'.indexOf(letter)]);
      state = move.state;
      uses += Number(move.rule >= 0);
    }
    assert.ok(won(level, state));
    assert.equal(uses, stats.interactions);
  }
});

test('catalogue historical limits require exact bytes and admission reads the current spec', async () => {
  const { catalogSpec } = await import('../tools/desk-check/game.mjs');
  const text = readFileSync('games/j002.json', 'utf8');
  assert.equal(catalogSpec(text, 'j002', 'desk/items').min_moves, 9);
  assert.deepEqual(catalogSpec(text + ' ', 'j002', 'desk/items'), loadSpec('desk/items', 'j002'));
  assert.equal(loadSpec('desk/items', 'j002').min_moves, 20);
});

test('each measured floor rejects one value below the requested minimum', () => {
  const id = 'j004',
    text = readFileSync('test/fixtures/cabinets/' + id + '.json', 'utf8');
  const spec = loadSpec('desk/items', id),
    stats = judge(text, { expectedId: id, spec });
  for (const [key, value] of Object.entries({
    min_states: stats.states,
    min_cells: stats.cells,
    min_junctions: stats.junctions,
    min_interactions: stats.interactions,
    min_moves: stats.moves,
  })) {
    assert.throws(
      () => judge(text, { expectedId: id, spec: { ...spec, [key]: value + 1 } }),
      new RegExp('needs at least ' + (value + 1)),
    );
  }
});

test('illustrations fit the byte budget even on a full board of detailed tiles', async () => {
  const { plate } = await import('../tools/make-thumbs.mjs');
  const rows = Array(10).fill('@bgkDo~>^*');
  const svg = plate(rows, 'j024', 'showcase');
  assert.equal(svg, plate(rows, 'j024', 'showcase'));
  assert.equal(svg.match(/<use /g).length, 100);
  assert.ok(Buffer.byteLength(svg) < 20000);
  assert.notEqual(svg, plate(rows, 'j024', 'showcase', true));
});

test('a slot preview follows its cabinet through filling and reopening', async (t) => {
  const { mkdtempSync, rmSync, existsSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { makeThumbs } = await import('../tools/make-thumbs.mjs');
  const dir = mkdtempSync(join(tmpdir(), 'arcade-plates-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const item = JSON.parse(readFileSync('desk/items/j004.json'));
  const game = JSON.parse(readFileSync('test/fixtures/cabinets/j004.json'));
  const alias = join(dir, item.detail.preview),
    actual = join(dir, 'thumbs/j004.svg');
  makeThumbs([], [item], false, dir);
  const ghost = readFileSync(alias, 'utf8');
  makeThumbs([game], [item], false, dir);
  assert.equal(readFileSync(alias, 'utf8'), readFileSync(actual, 'utf8'));
  assert.notEqual(ghost, readFileSync(actual, 'utf8'));
  makeThumbs([], [item], false, dir);
  assert.equal(readFileSync(alias, 'utf8'), ghost);
  assert.equal(existsSync(actual), false);
});
