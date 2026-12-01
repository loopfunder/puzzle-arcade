import test from 'node:test';
import assert from 'node:assert/strict';
import * as engine from '../src/engine.js';

test('one input slides across empty ice, stops on land, and leaves the source intact', () => {
  assert.equal(typeof engine.start, 'function', 'the arcade engine must interpret a game');
  const level = engine.start({ rows: ['@~~.o'], rules: ['P ice -> . P glide'], win: 'player on pad' });
  const next = engine.step(level, level.initial, 'right');
  assert.equal(next.player, 3);
  assert.equal(level.initial.player, 0);
  assert.equal(engine.won(level, next), false);
  assert.ok(engine.won(level, engine.step(level, next, 'right')));
});

test('each production matches the local cells and changes only its declared state', () => {
  assert.equal(typeof engine.start, 'function');
  const run = (row, rules, directions) => {
    const level = engine.start({ rows: [row], rules, win: 'player on pad' });
    return directions.reduce((s, d) => engine.step(level, s, d), level.initial);
  };
  const right = (n) => Array(n).fill('right');
  assert.equal(run('@bo', ['P box clear -> . P box'], right(1)).objects, '..b');
  assert.equal(run('@b#', ['P box clear -> . P box'], right(1)).player, 0);
  assert.equal(run('@g', ['P gem -> . P'], right(1)).objects, '..');
  assert.equal(run('@kD', ['bare key -> . held', 'held door -> . bare'], right(2)).held, false);
  assert.equal(run('@kD', ['bare key -> . held', 'held door -> . held'], right(2)).held, true);
  assert.equal(run('@gD', ['P gem -> . held', 'held door -> . bare'], right(2)).player, 2);
  assert.equal(run('@kg', ['bare key -> . held', 'held gem -> . bare'], right(2)).held, false);
  assert.equal(run('@>o', ['P arrow -> . P'], right(2)).player, 2);
  assert.equal(run('@<o', ['P arrow -> . P'], right(2)).player, 0);
});
