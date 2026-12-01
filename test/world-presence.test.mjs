import assert from 'node:assert/strict';
import test from 'node:test';
import { makePresence, pointFor } from '../src/presence.js';

test('joins the public module, shares a cabinet coordinate, caps peers and drops callbacks after leaving', async () => {
  let opts, leaves = 0, moves = [], last;
  const api = {
    join: async (project, o) => {
      assert.equal(project, 'puzzle-arcade');
      opts = o;
      return { active: true };
    },
    move: (p) => moves.push(p),
    leave: () => leaves++,
  };
  const presence = makePresence(async () => api, (peers, count) => {
    last = { peers, count };
  });
  await presence.enable(true);
  presence.focus('j013');
  assert.deepEqual(moves, [pointFor('j013')]);
  opts.onChange({
    enabled: true,
    count: 80,
    selfKey: 'self',
    visitors: [
      { key: 'self', ...pointFor('j013') },
      { x: NaN, y: 0 },
      ...Array(75).fill({ ...pointFor('j004'), handle: '<img>' }),
    ],
  });
  assert.equal(last.count, 80);
  assert.equal(last.peers.length, 50);
  assert.deepEqual(last.peers[0], { slot: 'j004', label: 'a visitor' });
  await presence.enable(false);
  opts.onChange({ enabled: true, count: 1, visitors: [] });
  assert.deepEqual(last, { count: null, peers: [] });
  assert.equal(leaves, 1);
});
