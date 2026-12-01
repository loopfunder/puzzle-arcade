import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
const base = {
  id: 'j004',
  title: 'Eastbound',
  instruction: 'Use the east gate to reach the pad.',
  rows: ['@..>o'],
  rules: ['P arrow -> . P'],
  win: 'player on pad',
};
const spec = { max_width: 8, max_height: 8, min_moves: 4 };
const opts = { expectedId: 'j004', spec };
const api = async () => {
  assert.ok(existsSync('tools/desk-check/game.mjs'), 'game checker is required');
  return import('../game.mjs');
};
test('strict game parser, exact minimum, essential rules and bounded search', async () => {
  const { judge } = await api();
  assert.equal(judge(JSON.stringify(base), opts).moves, 4);
  const cases = [
    [null, /object/],
    [{ id: 'j034' }, /id/],
    [{ id: 'j005' }, /id/],
    [{ foo: 1 }, /field/],
    [{ title: '' }, /title/],
    [{ instruction: ' ' }, /instruction/],
    [{ title: '<script>' }, /title/],
    [{ instruction: 'bad\nline' }, /instruction/],
    [{ rows: [] }, /rows/],
    [{ rows: ['@...>o', '..'] }, /rectang/],
    [{ rows: ['@>Xo'] }, /tile/],
    [{ rows: ['@>o@'] }, /one player/],
    [{ rows: ['..>o'] }, /one player/],
    [{ rows: ['@.......>o'] }, /width/],
    [{ rows: Array(9).fill('...') }, /height/],
    [{ rows: ['@>o#.'] }, /connected/],
    [{ rules: [] }, /rules/],
    [{ rules: Array(13).fill('abc') }, /rules/],
    [{ rules: ['P script'] }, /vocabulary/],
    [{ rules: [...base.rules, ...base.rules] }, /one rule/],
    [{ rows: ['@...o'] }, /arrow/],
    [{ rows: ['@>go'] }, /gem/],
    [{ win: 'eval' }, /win/],
    [{ rows: ['@...>'] }, /one pad/],
    [{ rows: ['@..oo>'] }, /one pad/],
    [{ win: 'no gems left' }, /gem/],
    [{ win: 'no gems left', rows: ['@g>o'], rules: [...base.rules, 'P gem -> . P'] }, /pad/],
    [{ win: 'all boxes on pads' }, /box/],
    [{ rows: ['&...>'] }, /already won/],
    [{ rows: ['@..<o'] }, /cannot win/],
    [{ rows: ['@>o'] }, /at least 4/],
    [{ rows: ['@...o', '..>..'] }, /without.*arrow/],
    [{ rows: ['@boobbo'], rules: ['P box clear -> . P box'], win: 'all boxes on pads' }, /cannot win/],
    [{ rows: ['@bboo.oo'], rules: ['P box clear -> . P box'], win: 'all boxes on pads' }, /equal/],
  ];
  for (const [patch, reason] of cases) {
    const text = JSON.stringify(patch === null ? null : { ...base, ...patch });
    assert.throws(() => judge(text, opts), reason, text);
  }
  for (
    const text of [
      '[]',
      '{',
      '{}{}',
      '{"title":1,"title":2}',
      '{"__proto__":1}',
      '{"x":1e999}',
      '['.repeat(10) + ']'.repeat(10),
      JSON.stringify(base) + ' '.repeat(4096),
    ]
  ) {
    assert.throws(() => judge(text, opts), undefined, text.slice(0, 60));
  }
  const { start } = await import('../../../src/engine.js');
  const { search } = await import('../search.mjs');
  assert.throws(() => search(start(base), 3), /too large to verify/);
  assert.equal(search(start(base), 5).states, 5);
});
test('directional copies rotate their arrows, ignore border padding, prose and rule order', async () => {
  const { fingerprint, judge } = await api();
  const a = {
    ...base,
    rows: ['@k..>Do'],
    rules: [...base.rules, 'held door -> . bare', 'bare key -> . held'],
  };
  const b = {
    ...a,
    title: 'Renamed',
    rules: [...a.rules].reverse(),
    rows: ['###', ...['@', 'k', '.', '.', 'v', 'D', 'o'].map((c) => '#' + c + '#'), '###'],
  };
  assert.equal(fingerprint(a), fingerprint(b));
  assert.notEqual(fingerprint(a), fingerprint({ ...a, rows: ['@k..<Do'] }));
  assert.throws(
    () =>
      judge(JSON.stringify(b), {
        ...opts,
        spec: { ...spec, max_height: 10 },
        existing: new Map([[fingerprint(a), 'j001.json']]),
      }),
    /games\/j001/,
  );
});
test('changing the win selector cannot recycle an identical board and rewrite list', async () => {
  const { fingerprint } = await api();
  const a = { ...base, rows: ['@bo'], rules: ['P box clear -> . P box'], win: 'player on pad' };
  assert.equal(fingerprint(a), fingerprint({ ...a, win: 'all boxes on pads' }));
});
test('a physically connected annex behind a backwards gate cannot pad a game', async () => {
  const { judge } = await api();
  const game = { ...base, rows: ['@..>o', '##^##', '##.##'] };
  assert.throws(() => judge(JSON.stringify(game), opts), /unreachable tile/);
});

test('eight hand-transformed asymmetric boards preserve the same arrow fingerprint', async () => {
  const { fingerprint } = await api();
  const boards = [
    ['@>k', '.^o'],
    ['k<@', 'o^.'],
    ['.@', '>v', 'ok'],
    ['@.', 'v<', 'ko'],
    ['ov.', 'k<@'],
    ['.vo', '@>k'],
    ['ko', '^<', '@.'],
    ['ok', '>^', '.@'],
  ];
  const key = fingerprint({ ...base, rows: boards[0] });
  for (const rows of boards) assert.equal(fingerprint({ ...base, rows }), key, rows.join('/'));
});

test('an immediate winning edge cannot excuse an oversized reachable graph', async () => {
  const { judge } = await api();
  const game = {
    ...base,
    rows: ['@ogggggggg', ...Array(9).fill('..........')],
    rules: ['P gem -> . P'],
  };
  assert.throws(
    () =>
      judge(JSON.stringify(game), {
        expectedId: 'j004',
        spec: { max_width: 10, max_height: 10, min_moves: 1 },
      }),
    /too large to verify/,
  );
});

test('text limits, strict containers and field presence are enforced independently', async () => {
  const { judge } = await api();
  for (const field of Object.keys(base)) {
    const game = { ...base };
    delete game[field];
    assert.throws(() => judge(JSON.stringify(game), opts), new RegExp('missing field ' + field));
  }
  for (
    const patch of [
      { title: 'A'.repeat(61) },
      { instruction: 'a'.repeat(141) },
      { title: '!?' },
      { title: 'é' },
      { title: ' x' },
      { instruction: [] },
      { rows: 7 },
      { rows: [123] },
      { rows: [''] },
      { rules: {} },
      { rules: [0] },
      { rules: [['P arrow -> . P']] },
      { id: ['j004'] },
    ]
  ) {
    assert.throws(() => judge(JSON.stringify({ ...base, ...patch }), opts));
  }
  const already = { ...base, win: 'all boxes on pads', rules: ['P box clear -> . P box'], rows: ['@*'] };
  assert.throws(() => judge(JSON.stringify(already), opts), /already won/);
  assert.equal(judge(JSON.stringify(base).padEnd(4096, ' '), opts).moves, 4);
});
