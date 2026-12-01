// Start at the gate's fixed scratch-file boundary. Exercise both downstream
// workflow processes, using the real base catalog and item specs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
const invoke = (tool, args) =>
  spawnSync(process.execPath, ['tools/desk-check/' + tool + '.mjs', ...args], { encoding: 'utf8' });
test('base specs, registry, strict bytes and final verdict fail closed across actual CLI boundaries', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'arcade-check-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const gate = join(dir, 'gate.json'), file = join(dir, 'submission.json');
  const record = { kind: 'add', item_id: 'j004', path: 'games/j004.json', file: 'submission.json' };
  writeFileSync(gate, JSON.stringify(record));
  const game = JSON.parse(readFileSync('test/fixtures/cabinets/j004.json'));
  const peers = join(dir,'games');
  mkdirSync(peers);
  writeFileSync(join(peers,'j001.json'),readFileSync('games/j001.json'));
  const args = ['--gate', gate, '--out', dir], base = ['--existing', peers, '--specs', 'desk/items'];
  const final = () => invoke('final', ['--out', dir, '--stage', 'game']);
  assert.equal(final().status, 1);
  writeFileSync(join(dir, 'verdict.json'), JSON.stringify({ stage: 'gate', accepted: true }));
  assert.equal(final().status, 1);
  writeFileSync(file, JSON.stringify(game));
  const good = invoke('game', [...args, ...base]);
  assert.equal(good.status, 0, good.stdout + good.stderr);
  assert.match(good.stdout, /ACCEPTED: j004 \(5 x 5, 12 moves, 124 positions\)/);
  assert.equal(final().status, 0);
  const merged = JSON.parse(readFileSync('games/j001.json'));
  for (
    const [raw, opts, reason] of [
      [JSON.stringify({ ...merged, id: 'j004' }), base, /copy of games\/j001/],
      [JSON.stringify({ ...game, rows: ['@g'] }), base, /at least 10/],
      [JSON.stringify({ ...game, spec: { min_moves: 0 } }), base, /unknown game field/],
      [JSON.stringify(game), ['--existing', 'games'], /requires/],
      [JSON.stringify(game), ['--specs', 'desk/items'], /requires/],
      [JSON.stringify(game), ['--existing', join(dir, 'absent'), '--specs', 'desk/items'], /ENOENT/],
      [Buffer.from([0xff]), base, /valid UTF-8/],
      [Buffer.alloc(4097, 32), base, /4096/],
      [Buffer.from([0xef, 0xbb, 0xbf, 123, 125]), base, /byte order mark/],
      [Buffer.from('{}\0'), base, /NUL/],
      ['{"title":1,"ti\\u0074le":2}', base, /duplicate key/],
    ]
  ) {
    writeFileSync(file, raw);
    const bad = invoke('game', [...args, ...opts]);
    assert.equal(bad.status, 1, bad.stdout);
    assert.match(bad.stdout, reason);
    assert.equal(final().status, 1);
  }
  const specs = join(dir, 'specs');
  mkdirSync(specs);
  for (
    const item of [{ item_id: 'j005', spec: {} }, { item_id: 'j004', spec: { min_moves: 0 } }, {
      item_id: 'j004',
    }]
  ) {
    writeFileSync(join(specs, 'j004.json'), JSON.stringify(item));
    assert.equal(invoke('game', [...args, '--specs', specs, '--existing', 'games']).status, 1);
    assert.equal(final().status, 1);
  }
  writeFileSync(gate, JSON.stringify({ ...record, kind: 'remove' }));
  rmSync(file);
  assert.equal(invoke('game', args).status, 0);
  assert.equal(final().status, 0);
  symlinkSync(resolve('games/j001.json'), file);
  const link = invoke('game', [file, '--id', 'j001', '--existing', specs]);
  assert.match(link.stdout, /regular file/);
});
