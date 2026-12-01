import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { loadProject, matchSlot } from '../lib/common.mjs';
test('33 sequential slots, three seeds, ten original verified games per open tier', async () => {
  assert.equal(readdirSync('desk/items').length, 33);
  const { judge, fingerprint } = await import('../game.mjs');
  const project = loadProject('desk/project.json'), existing = new Map();
  const expected = [[7, 7, 4], [8, 8, 9], [10, 10, 15]];
  for (let n = 1; n <= 33; n++) {
    const id = 'j' + String(n).padStart(3, '0');
    const item = JSON.parse(readFileSync('desk/items/' + id + '.json'));
    const tier = n <= 3 ? n - 1 : Math.floor((n - 4) / 10);
    const [w, h, m] = expected[tier];
    assert.deepEqual(item.spec, { max_width: w, max_height: h, min_moves: m });
    assert.equal(item.points, (tier + 1) * 10);
    assert.equal(matchSlot(project, item.slot_path).itemId, id);
    assert.equal(item.item_id, id);
    assert.equal(item.check_kind, 'creator');
    assert.ok(
      item.brief.includes('docs/FORMAT.md') && item.brief.includes('local.mjs ' + item.slot_path),
    );
    assert.ok(item.acceptance.includes('ACCEPTED'));
    // Witnesses are a local launch audit; the public repository excludes them.
    if (n > 3 && !readdirSync('.').includes('witnesses')) continue;
    const file = (n <= 3 ? 'games/' : 'witnesses/') + id + '.json';
    const raw = readFileSync(file, 'utf8');
    const stats = judge(raw, { expectedId: id, spec: item.spec, existing });
    assert.ok(stats.moves >= m);
    existing.set(fingerprint(JSON.parse(raw)), id + '.json');
  }
});
