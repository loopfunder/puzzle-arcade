import assert from 'node:assert/strict';
import { chmodSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { fingerprint, judge, loadExistingKeys, loadSpec, parseGame } from '../tools/desk-check/game.mjs';
import { parseStrictJson } from '../tools/desk-check/lib/strict-json.mjs';
import { search } from '../tools/desk-check/search.mjs';
import { start } from '../src/engine.js';

const vocabulary = {
  b: ['P box clear -> . P box'],
  '~': ['P ice -> . P glide'],
  '>': ['P arrow -> . P'],
  g: ['P gem -> . P', 'P gem -> . held', 'held gem -> . bare'],
  k: ['bare key -> . held'],
  D: ['held door -> . bare', 'held door -> . held'],
};
const ruleFor = (kind, choice = 0) => vocabulary[kind][choice];
const goals = ['player on pad', 'no gems left', 'all boxes on pads'];
const dirs = [[1, 0, '>'], [-1, 0, '<'], [0, 1, 'v'], [0, -1, '^']];
// Isolate the original format and solver boundaries from the admission floor.
const warm = {max_width:7,max_height:7,min_moves:4};
const submission = (rows = ['@..>o'], rules = [ruleFor('>')], win = goals[0], id = 'j004') =>
  ({ id, title: 'Gate Run', instruction: 'Reach the marked pad.', rows, rules, win });
const validate = (game, spec = warm) => judge(JSON.stringify(game), { expectedId: game.id, spec });

// Independent model: a coordinate grid whose cells combine terrain and
// occupants (a parcel on a pad is '*'). No production parsing or engine helpers.
function reference(game) {
  let origin;
  const room = game.rows.map((row, y) => Array.from(row, (tile, x) => {
    if (tile === '@' || tile === '&') {
      origin = [x, y];
      return tile === '&' ? 'o' : '.';
    }
    return tile;
  }));
  const initial = { grid: room, at: origin, key: false };
  const get = (grid, [x, y]) => grid[y]?.[x];
  const isClear = (tile) => tile === '.' || tile === 'o';
  const isWin = ({ grid, at }) => {
    if (game.win === goals[0]) return get(grid, at) === 'o';
    return !grid.some((row) => row.includes(game.win === goals[1] ? 'g' : 'b'));
  };
  const byTile = Object.fromEntries(Object.entries(vocabulary).map(([tile, variants]) =>
    [tile, variants.find((rule) => game.rules.includes(rule))]));

  function move(position, [dx, dy, arrow], disabled) {
    const advance = ([x, y]) => [x + dx, y + dy];
    let at = advance(position.at);
    const tile = get(position.grid, at);
    const kind = tile === '*' ? 'b' : '^>v<'.includes(tile ?? '#') ? '>' : tile;
    const rule = byTile[kind];
    let { grid, key } = position;
    const visited = [at];
    const replace = ([x, y], value) => { grid[y][x] = value; };

    if (isClear(tile)) return [{ grid, at, key }, visited];
    if (!rule || rule === disabled) return null;
    switch (kind) {
      case 'b': {
        const target = advance(at);
        const ground = get(grid, target);
        if (!isClear(ground)) return null;
        grid = grid.map((row) => row.slice());
        replace(at, tile === '*' ? 'o' : '.');
        replace(target, ground === 'o' ? '*' : 'b');
        visited.push(target);
        break;
      }
      case '~':
        while (get(grid, at) === '~') {
          const ahead = advance(at);
          const surface = get(grid, ahead);
          if (!isClear(surface) && surface !== '~') break;
          visited.push(ahead);
          at = ahead;
        }
        break;
      case '>':
        if (tile !== arrow) return null;
        break;
      case 'k':
      case 'g':
      case 'D':
        if ((kind === 'k' && key) || (kind === 'D' && !key) ||
            (rule === ruleFor('g', 2) && !key)) return null;
        if (kind === 'k' || rule === ruleFor('g', 1)) key = true;
        if (rule === ruleFor('D') || rule === ruleFor('g', 2)) key = false;
        grid = grid.map((row) => row.slice());
        replace(at, '.');
        break;
    }
    return [{ grid, at, key }, visited];
  }

  function explore(disabled) {
    const seen = new Set(), covered = new Set([origin.join(',')]);
    let distance = 0, moves = null;
    let layer = [initial];
    while (layer.length) {
      const nextLayer = [];
      for (const position of layer) {
        const identity = JSON.stringify(position);
        if (seen.has(identity)) continue;
        seen.add(identity);
        if (seen.size > 12000) return { tooLarge: true };
        if (isWin(position)) {
          if (disabled) return { moves: distance };
          moves ??= distance;
          continue;
        }
        for (const direction of dirs) {
          const result = move(position, direction, disabled);
          if (!result) continue;
          const [next, visited] = result;
          nextLayer.push(next);
          for (const cell of visited) covered.add(cell.join(','));
        }
      }
      layer = nextLayer;
      distance++;
    }
    const unreached = room.flatMap((row, y) =>
      row.map((tile, x) => tile !== '#' && !covered.has([x, y].join(',')))).indexOf(true);
    return { moves, states: seen.size, unreached };
  }

  const proof = explore();
  if (!proof.tooLarge) proof.optional = proof.moves === null ? [] :
    game.rules.filter((rule) => explore(rule).moves !== null);
  return proof;
}

// Generate many connected boards by starting with a walkable spine. Side
// alcoves, floors, walls and interchangeable obstacles alter the legal state
// graph. Three families ensure coverage of all goals and all rule variants.
function* generatedBoards() {
  let seed = 0xf23d45a7;
  function pick(n) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return (seed >>> 8) % n;
  }
  const seen = new Set();
  while (seen.size < 1200) {
    const width = 3 + pick(5), height = 1 + pick(4);
    const win = goals[pick(goals.length)];
    const board = Array.from({ length: height }, () => Array(width).fill('.'));
    for (let y = 1; y < height; y++) {
      for (let x = 0; x < width; x++) board[y][x] = board[y - 1][x] !== '#' && pick(3) ? '.' : '#';
    }
    const spare = board.flatMap((row, y) => row.flatMap((c, x) => c === '.' ? [[x, y]] : []));
    const place = (tile) => {
      const [x, y] = spare.splice(pick(spare.length), 1)[0];
      board[y][x] = tile;
    };
    place('@');
    if (win === goals[0]) place('o');
    if (win === goals[1]) place('g');
    if (win === goals[2]) { place('b'); place('o'); }
    const extras = win === goals[2] && spare.length >= 2 && pick(3) === 0;
    if (extras) place('*');
    const pieces = '~<>^vgkD';
    let count = Math.min(spare.length, 1 + pick(4));
    while (count--) place(pieces[pick(pieces.length)]);
    const rows = board.map((row) => row.join(''));
    const tiles = rows.join('').replace(/[<^v]/g, '>').replaceAll('*', 'b');
    const rules = Object.entries(vocabulary).flatMap(([tile, variants]) =>
      tiles.includes(tile) ? [variants[pick(variants.length)]] : []);
    const key = JSON.stringify([rows, rules, win]);
    if (seen.has(key)) continue;
    seen.add(key);
    yield submission(rows, rules, win);
  }
}

test('1,200 unique generated boards agree with the independent coordinate judge', () => {
  const outcomes = { accepted: 0, lost: 0, short: 0, optional: 0, unreached: 0, capped: 0 };
  for (const game of generatedBoards()) {
    const text = JSON.stringify(game);
    const spec = { ...warm, min_moves: 1 };
    const proof = reference(game);
    if (proof.tooLarge) {
      assert.throws(() => validate(game, spec), /too large to verify/, text);
      outcomes.capped++;
      continue;
    }
    assert.deepEqual(search(start(parseGame(text, game.id, spec))), proof, text);
    const reason = proof.moves === null ? 'lost' : proof.moves < warm.min_moves ? 'short' :
      proof.optional.length ? 'optional' : proof.unreached >= 0 ? 'unreached' : 'accepted';
    outcomes[reason]++;
    if (reason === 'accepted') {
      assert.equal(validate(game).moves, proof.moves, text);
    } else {
      assert.throws(() => validate(game), {
        lost: /cannot win/, short: /shortest win/, optional: /can win without/, unreached: /unreachable tile/,
      }[reason], text);
    }
  }
  for (const reason of ['accepted', 'lost', 'short', 'optional', 'unreached']) {
    assert.ok(outcomes[reason] > 0, JSON.stringify(outcomes));
  }
});

test('a seed copy cannot hide behind a spark that sets unused inventory', () => {
  const seed = JSON.parse(readFileSync('games/j001.json', 'utf8'));
  const disguise = { ...seed, id: 'j004', rules: [ruleFor('g', 1)] };
  assert.throws(() => judge(JSON.stringify(disguise), {
    expectedId: 'j004', spec: warm, existing: loadExistingKeys('games'),
  }), /copy of games\/j001/);
});

test('the same geometry with a key-giving spark can implement a distinct game', () => {
  const rows = ['@.gDo'];
  const withoutKey = submission(rows, [ruleFor('g'), ruleFor('D')]);
  const withKey = submission(rows, [ruleFor('g', 1), ruleFor('D')]);
  const existing = new Map([[fingerprint(withoutKey), 'j001.json']]);
  assert.equal(judge(JSON.stringify(withKey), { expectedId: 'j004', spec: warm, existing }).moves, 4);
});

test('the strict parser accepts finite number tokens longer than 64 characters', () => {
  const decimal = '0.' + '0'.repeat(80) + '1';
  const integer = '1' + '0'.repeat(308);
  assert.deepEqual(parseStrictJson('[' + decimal + ',' + integer + ']'), [1e-81, 1e308]);
  assert.throws(() => parseStrictJson(integer + '0'), /out of range/);
});

function localFixture(t) {
  const root = mkdtempSync(resolve('scratch-adversary-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const dir of ['tools/desk-check', 'src', 'desk', 'games']) {
    mkdirSync(join(root, dir), { recursive: true });
    if (dir === 'games') continue;
    cpSync(dir, join(root, dir), { recursive: true, filter: (path) => !path.endsWith('/test') });
  }
  cpSync('package.json', join(root, 'package.json'));
  const file = join(root, 'games/j004.json');
  writeFileSync(file, readFileSync('test/fixtures/cabinets/j004.json'));
  const check = (...options) => spawnSync(process.execPath, [...options, 'tools/desk-check/local.mjs', file], {
    cwd: root, env: { ...process.env, TMPDIR: root }, encoding: 'utf8', timeout: 20000,
  });
  return {
    file,
    check,
    checkAfterChange(operation, value) {
      const preload = `import fs from 'node:fs';
        import { syncBuiltinESMExports } from 'node:module';
        const realpath = fs.realpathSync;
        fs.realpathSync = function (path, ...args) {
          if (path === ${JSON.stringify(file)}) fs.${operation}(path, ${value});
          return realpath(path, ...args);
        };
        syncBuiltinESMExports();`;
      return check('--import', 'data:text/javascript,' + encodeURIComponent(preload));
    },
  };
}

test('the local command rejects a slot file that exceeds the byte cap when opened', (t) => {
  const { checkAfterChange } = localFixture(t);
  const result = checkAfterChange('truncateSync', 8 * 1024 * 1024);
  assert.ifError(result.error);
  assert.equal(result.status, 1);
  assert.equal(result.stderr, '');
  assert.match(result.stdout, /REJECTED: .*file exceeds 4096 bytes/);
});

test('the local command rejects a slot file that would have executable blob mode', (t) => {
  const { file, check } = localFixture(t);
  assert.equal(check().status, 0);
  chmodSync(file, 0o755);
  const result = check();
  assert.ifError(result.error);
  assert.equal(result.status, 1, result.stdout);
  assert.match(result.stdout, /REJECTED: .*executable/);
});

test('the local command checks the executable bit of the file it opens', (t) => {
  const { checkAfterChange } = localFixture(t);
  const result = checkAfterChange('chmodSync', 0o755);
  assert.ifError(result.error);
  assert.equal(result.status, 1, result.stdout);
  assert.match(result.stdout, /REJECTED: .*executable/);
});

function cliFixture(t) {
  const folder = mkdtempSync(resolve('scratch-adversary-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const file = join(folder, 'submission.json'), gate = join(folder, 'gate.json');
  const summary = join(folder, 'summary.md');
  const specs = join(folder,'items'), empty = join(folder,'games');
  mkdirSync(specs); mkdirSync(empty);
  const check = (data, id = 'j004', existing = empty) => {
    const spec = {...loadSpec('desk/items',id),min_moves:4,min_interactions:1,min_junctions:1,min_states:1,min_cells:1};
    writeFileSync(join(specs,id+'.json'), JSON.stringify({item_id:id,spec}));
    writeFileSync(file, data);
    writeFileSync(gate, JSON.stringify({ kind: 'add', file: 'submission.json', item_id: id, path: 'games/' + id + '.json' }));
    writeFileSync(summary, '');
    const result = spawnSync(process.execPath, ['tools/desk-check/game.mjs', '--gate', gate,
      '--specs', specs, '--existing', existing, '--out', folder], {
      env: { ...process.env, GITHUB_STEP_SUMMARY: summary }, timeout: 20000, encoding: 'utf8',
    });
    assert.ifError(result.error);
    assert.equal(result.signal, null);
    assert.equal(result.stderr, '');
    return {
      ...JSON.parse(readFileSync(join(folder, 'verdict.json'))), status: result.status,
      summaryText: readFileSync(summary, 'utf8'),
    };
  };
  return check;
}

test('gate-file check accepts exactly 4096 bytes and rejects malformed, huge or non-UTF-8 files cleanly', (t) => {
  const check = cliFixture(t);
  const legal = JSON.stringify(JSON.parse(readFileSync('test/fixtures/cabinets/j004.json')));
  assert.equal(check(legal.padEnd(4096, ' ')).status, 0);
  const attacks = [
    ['empty file', Buffer.alloc(0), /unexpected token/],
    ['one byte over', legal.padEnd(4097, ' '), /4096/],
    ['multi-megabyte file', Buffer.alloc(8 * 1024 * 1024, 32), /4096/],
    ['unterminated object', legal.slice(0, -1), /expected/],
    ['trailing comment', legal + '//', /trailing/],
    ['leading comment', '/* comment */' + legal, /unexpected/],
    ['trailing comma', legal.slice(0, -1) + ',}', /expected a key/],
    ['two objects', legal + '{}', /trailing/],
    ['extra nesting', '['.repeat(1900) + ']'.repeat(1900), /nesting deeper than 4/],
    ['duplicate key', legal.replace('{', '{"title":"C",'), /duplicate key/],
    ['aliased key', legal.replace('{', '{"ti\\u0074le":"C",'), /duplicate key/],
    ['prototype key', '{"\\u005f_proto__":0}', /forbidden key/],
    ['constructor key', '{"constructor":0}', /forbidden key/],
    ['nested prototype key', '{"nested":{"prototype":0}}', /forbidden key/],
    ['non-finite number', '{"n":1e309}', /number out of range/],
    ['malformed escape', '{"n":"\\u000Q"}', /bad.*escape/],
    ['raw control in string', '{"n":"\n"}', /control character/],
    ['BOM', Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(legal)]), /byte order mark/],
    ['NUL', Buffer.concat([Buffer.from(legal), Buffer.from([0])]), /NUL/],
    ['isolated continuation', Buffer.from([0x80]), /not valid UTF-8/],
    ['overlong NUL', Buffer.from([0xc0, 0x80]), /not valid UTF-8/],
    ['UTF-8 surrogate', Buffer.from([0xed, 0xa0, 0x80]), /not valid UTF-8/],
    ['truncated UTF-8', Buffer.from([0xe2, 0x82]), /not valid UTF-8/],
    ['UTF-16 JSON', Buffer.from(legal, 'utf16le'), /NUL/],
    ['multibyte file over cap despite fewer characters', legal + 'é'.repeat(2050), /4096/],
  ];
  for (const [name, data, reason] of attacks) {
    const actual = check(data);
    assert.equal(actual.status, 1, name);
    assert.match(actual.reason, reason, name);
  }
});

test('a rejected field name is displayed as literal text in the job summary', (t) => {
  const check = cliFixture(t);
  const actual = check(JSON.stringify({ ...submission(), '[fake](https://example.invalid)': 1 }));
  assert.equal(actual.status, 1);
  assert.match(actual.summaryText, /\n```text\nunknown game field \[fake\]\(https:\/\/example\.invalid\)\n```\n/);
});

test('prose, exact JSON fields, rows and vocabulary enforce both sides of their boundaries', () => {
  assert.equal(validate({ ...submission(), title: '1', instruction: 'A' }).moves, 4);
  const punctuation = `1.,!?'"():- A z 9`;
  const maxText = { ...submission(), title: punctuation.padEnd(60, 'T'), instruction: 'I'.repeat(140) };
  assert.equal(validate(maxText).moves, 4);
  const escaped = JSON.stringify(maxText).replace('"id"', '"\\u0069d"') + ' \r\t\n';
  assert.equal(judge(escaped, { expectedId: 'j004', spec: warm }).moves, 4);
  for (const [field, value, reason] of [
    ['title', 'A'.repeat(61), /title/], ['instruction', 'A'.repeat(141), /instruction/],
    ['title', ' A', /title/], ['instruction', 'A ', /instruction/],
    ['title', ".,!?'\"():-", /title/], ['instruction', 'A\tB', /instruction/],
    ['title', 'Café', /title/], ['instruction', 'A\u0000B', /instruction/],
    ['instruction', 'A\ud800B', /instruction/], ['title', 'A/B', /title/],
    ['id', 'J004', /slot/], ['id', 'j005', /slot/], ['id', 'j004\n', /slot/],
    ['rows', [], /nonempty/], ['rows', [''], /width/], ['rows', [['@']], /rectangular/],
    ['rows', ['@..>o', '#'], /rectangular/], ['rows', ['@..>ó'], /tile/],
    ['rows', ['@..>o&'], /one player/], ['rows', ['...>o'], /one player/],
    ['rules', [], /1-12/], ['rules', Array(13).fill(ruleFor('>')), /1-12/],
    ['rules', Array(12).fill(ruleFor('>')), /one rule for arrow/],
    ['rules', ['P arrow -> . P '], /vocabulary/], ['rules', [0], /vocabulary/],
    ['win', 'player on pad ', /win must/], ['win', ['player on pad'], /win must/],
  ]) {
    assert.throws(() => judge(JSON.stringify({ ...submission(), [field]: value }), {
      expectedId: 'j004', spec: warm,
    }), reason, field + '=' + JSON.stringify(value));
  }
  for (const key of Object.keys(submission())) {
    const game = submission();
    delete game[key];
    assert.throws(() => judge(JSON.stringify(game), { expectedId: 'j004', spec: warm }), /missing field/);
  }
  for (const key of ['author', 'moves', 'spec']) {
    assert.throws(() => validate({ ...submission(), [key]: 'forged' }), /unknown game field/);
  }
  assert.deepEqual(parseStrictJson('{"p":[[[]]]}', { maxDepth: 4 }), { p: [[[]]] });
  assert.throws(() => parseStrictJson('{"p":[[[[]]]]}', { maxDepth: 4 }), /nesting deeper than 4/);
});

test('solver accepts exact shortest wins and maximum dimensions at each board size', () => {
  for (const [id, rows, rule, win, moves] of [
    ['j004', ['@..>o##'], ruleFor('>'), goals[0], 4],
    ['j014', ['@.......', '#######.', '#######g'], ruleFor('g'), goals[1], 9],
    ['j024', ['@.........', '#########.', '#####g....'], ruleFor('g'), goals[1], 15],
  ]) {
    const {max_width,max_height} = loadSpec('desk/items', id);
    const spec = {max_width,max_height,min_moves:moves};
    while (rows.length < spec.max_height) rows.push('#'.repeat(spec.max_width));
    const game = submission(rows, [rule], win, id);
    const actual = validate(game, spec);
    assert.equal(actual.width, spec.max_width);
    assert.equal(actual.height, spec.max_height);
    assert.equal(actual.moves, moves);
    assert.equal(reference(game).moves, moves);
    assert.throws(() => validate(game, { ...spec, min_moves: moves + 1 }), /shortest win/);
    assert.throws(() => validate({ ...game, rows: rows.map((row) => row + '#') }, spec), /width/);
    assert.throws(() => validate({ ...game, rows: [...rows, rows.at(-1)] }, spec), /height/);
  }
  const vertical = submission(['@', '.', '.', 'v', 'o']);
  assert.equal(validate(vertical).width, 1);
  assert.equal(validate(submission()).height, 1);
});

test('additions need each special tile and its rule, satisfy goal counts and start unsolved', () => {
  const cases = [
    [submission(['@..!o']), /tile/],
    [submission(['@...o']), /arrow tile/],
    [submission(['@.>ko']), /key tile/],
    [submission(['@.>o#.', '######']), /connected/],
    [submission(['@..>o', '##^##', '##.##']), /unreachable/],
    [submission(['@...<o']), /cannot win/],
    [submission(['@...o', '..>..']), /can win without rule/],
    [submission(['@....>']), /one pad/],
    [submission(['@..>oo']), /one pad/],
    [submission(['&....>']), /already won/],
    [submission(['@.>'], [ruleFor('>')], goals[1]), /starting gem/],
    [submission(['@.go'], [ruleFor('g')], goals[1]), /unused pads/],
    [submission(['@.>'], [ruleFor('>')], goals[2]), /at least one box/],
    [submission(['@..*'], [ruleFor('b')], goals[2]), /already won/],
    [submission(['@..booo'], [ruleFor('b')], goals[2]), /equal number/],
  ];
  for (const [game, reason] of cases) assert.throws(() => validate(game), reason, JSON.stringify(game.rows));
});

test('shortest distance charges one input for an entire glide and for each rewrite', () => {
  const ice = ruleFor('~');
  const cases = [
    [submission(['@~~~~~~~~o'], [ice]), 1],
    [submission(['@~kDo'], [ice, ruleFor('k'), ruleFor('D')]), 4],
    [submission(['@~~~~~~~>o'], [ice, ruleFor('>')]), 3],
    [submission(['@kDDo'], [ruleFor('k'), ruleFor('D', 1)]), 4],
    [submission(['@..kg'], [ruleFor('k'), ruleFor('g', 2)], goals[1]), 4],
    [submission(['@.gDo'], [ruleFor('g', 1), ruleFor('D')]), 4],
    [submission(['&...', '.b*.', '....'], [ruleFor('b')], goals[2]), 11],
    [submission(['@.........', '#########.', '#ob~<gDk..'], [
      ruleFor('b'), ice, ruleFor('>'), ruleFor('g'), ruleFor('k'), ruleFor('D'),
    ], goals[2]), 18],
  ];
  for (const [game, moves] of cases) {
    assert.equal(reference(game).moves, moves);
    assert.equal(validate(game, { max_width: 10, max_height: 10, min_moves: moves }).moves, moves);
  }
});

test('exactly 12000 positions pass and an early win cannot waive the budget', (t) => {
  const rows = [
    'og........', 'g.........', '..........', '..........', '...g......',
    '..........', '...g...#..', '#.........', '.g.......g', '.g.......@',
  ];
  const game = submission(rows, [ruleFor('g')], goals[0], 'j024');
  const proof = reference(game);
  assert.equal(proof.states, 12000);
  assert.equal(proof.moves, 18);
  assert.equal(search(start(game)).states, 12000);
  assert.throws(() => search(start(game), 11999), /too large to verify/);
  const check = cliFixture(t);
  const near = check(JSON.stringify(game).padEnd(4096, ' '), game.id);
  assert.equal(near.status, 0);
  assert.equal(near.stats.states, 12000);
  const overBudget = submission(['@ogggggggg', ...Array(9).fill('..........')], [ruleFor('g')], goals[0], game.id);
  assert.equal(reference(overBudget).tooLarge, true);
  const over = check(JSON.stringify(overBudget).padEnd(4096, ' '), game.id);
  assert.equal(over.status, 1);
  assert.match(over.reason, /too large to verify/);
});
