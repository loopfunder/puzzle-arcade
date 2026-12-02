// The board renderer draws every cell from level data at exact grid positions, caps the
// device pixel ratio, keeps each tile type on its own sprite and repaints terrain only once.
import test from 'node:test';
import assert from 'node:assert/strict';
import { start, step } from '../src/engine.js';

class Canvas {
  width = 0;
  height = 0;
  style = {};
  calls = [];
  getContext() {
    const calls = this.calls;
    return new Proxy({}, {
      get: (target, key) => key in target ? target[key] : (...args) => {
        calls.push([key, ...args]);
        return { addColorStop() {} };
      },
    });
  }
}
let made = 0;
globalThis.document = { createElement: () => (made++, new Canvas()) };
const { cellKinds, draw, layout, spriteKinds, wallMask, MAX_RATIO, sprite } = await import('../src/board.js');

const game = {
  rows: ['#####', '#@bo#', '#~g^#', '#k>D#', '#v<.#', '#####'],
  rules: ['P box clear -> . P box', 'P ice -> . P glide', 'P arrow -> . P', 'P gem -> . P', 'bare key -> . held', 'held door -> . bare'],
  win: 'all boxes on pads',
};

test('layout keeps whole-pixel cells and caps the device pixel ratio at 2', () => {
  const level = start(game);
  for (const [dpr, ratio] of [[1, 1], [1.5, 1.5], [2, 2], [3, 2], [undefined, 1], [0, 1]]) {
    const view = layout(level, dpr);
    assert.equal(view.ratio, ratio);
    assert.ok(Number.isInteger(view.cell));
    assert.equal(view.width, view.cell * level.width);
    assert.equal(view.height, view.cell * level.height);
  }
  assert.equal(MAX_RATIO, 2);
  assert.equal(layout(level, 1).cssWidth, 48 * level.width);
  assert.ok(layout(start({ ...game, rows: Array(6).fill('#'.repeat(12)) }), 1).cssWidth <= 500);
});

test('every terrain and piece type maps to its own sprite', () => {
  const level = start(game), state = level.initial;
  const seen = new Map();
  for (let i = 0; i < level.terrain.length; i++) {
    const { ground, thing } = cellKinds(level, state, i);
    const symbol = i === state.player ? '@' : state.objects[i] !== '.' ? state.objects[i] : level.terrain[i];
    seen.set(symbol, thing || ground);
  }
  const kinds = [...seen.values()];
  assert.equal(new Set(kinds).size, kinds.length, 'two tile types share a drawing: ' + JSON.stringify([...seen]));
  for (const kind of kinds) if (kind !== 'wall' && kind !== 'floor') assert.ok(spriteKinds.includes(kind), kind);
  assert.ok(spriteKinds.includes('held'));
  // Ground under pieces is still painted from terrain, so a parcel on a pad keeps the pad.
  const parked = start({ ...game, rows: ['#####', '#@*.#', '#####'], win: 'all boxes on pads' });
  assert.deepEqual(cellKinds(parked, parked.initial, 7), { ground: 'pad', thing: 'box' });
  // Wall sprites merge with walled neighbours: a corner, an edge and a pillar differ.
  assert.equal(wallMask(level, 0), 2 | 4);
  assert.equal(wallMask(level, 1), 2 | 8);
  assert.notEqual(sprite('wall6', 48, 'ice'), sprite('wall6', 48, 'lock'));
});

test('pieces land on exact cells and terrain is painted once per level', () => {
  globalThis.devicePixelRatio = 3;
  const level = start(game), board = new Canvas();
  draw(board, level, level.initial, 'ice');
  const cell = layout(level, 2).cell;
  assert.equal(board.width, cell * level.width);
  assert.equal(board.style.width, layout(level, 2).cssWidth + 'px');
  const images = board.calls.filter((c) => c[0] === 'drawImage');
  // Background first, then one stamp per piece (player, parcel, spark, key, lock).
  assert.equal(images.length, 1 + 5);
  assert.deepEqual(images[0].slice(2), [0, 0]);
  const at = (i) => [(i % level.width) * cell, Math.floor(i / level.width) * cell];
  const expected = [level.initial.player, ...[...level.initial.objects].flatMap((o, i) => (o !== '.' ? [i] : []))]
    .sort((a, b) => a - b)
    .map(at);
  assert.deepEqual(images.slice(1).map((c) => c.slice(2)), expected);

  const before = made;
  const next = step(level, level.initial, 'right');
  assert.notEqual(next, level.initial);
  board.calls.length = 0;
  draw(board, level, next, 'ice');
  assert.equal(made, before, 'a move must not rebuild terrain or sprites');
  const moved = board.calls.filter((c) => c[0] === 'drawImage');
  assert.deepEqual(moved[1].slice(2), at(next.player));
  // Carrying a key adds the badge over the player.
  board.calls.length = 0;
  draw(board, level, { ...next, held: true }, 'ice');
  assert.equal(board.calls.filter((c) => c[0] === 'drawImage').length, moved.length + 1);
  delete globalThis.devicePixelRatio;
});
