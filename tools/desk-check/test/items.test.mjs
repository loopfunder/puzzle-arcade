import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { items } from '../make-items.mjs';
import { judge, fingerprint } from '../game.mjs';
import { loadProject, matchSlot } from '../lib/common.mjs';
test('all 33 commissions reproduce their base records and fit desk detail limits', () => {
  const project = loadProject('desk/project.json');
  assert.equal(readdirSync('desk/items').length, 33);
  for (const [i, item] of items().entries()) {
    assert.deepEqual(item, JSON.parse(readFileSync('desk/items/' + item.item_id + '.json')));
    assert.equal(matchSlot(project, item.slot_path).itemId, item.item_id);
    const k = i < 3 ? i : Math.floor((i - 3) / 10),
      d = item.detail;
    assert.equal(item.points, [1, 3, 6][k]);
    assert.equal(d.tier, ['starter', 'standard', 'showcase'][k]);
    assert.deepEqual(Object.keys(d).sort(), ['effort', 'needs', 'preview', 'summary', 'tier']);
    assert.deepEqual(Object.keys(d.effort).sort(), ['minutes', 'model', 'why']);
    assert.ok(d.summary.length >= 20 && d.summary.length <= 600);
    assert.ok(d.needs.length >= 1 && d.needs.length <= 8 && d.needs.every((v) => v.length <= 120));
    assert.ok(Number.isInteger(d.effort.minutes) && d.effort.minutes >= 1 && d.effort.minutes <= 600);
    assert.ok(['light', 'standard', 'heavy'].includes(d.effort.model) && d.effort.why.length <= 200);
    assert.match(d.preview, /^thumbs\/(slot-)?j\d{3}\.svg$/);
  }
});
test('the opening cabinets pass their current tiers against both other founders', () => {
  const seeds = items()
    .slice(0, 3)
    .map((item) => ({ item, text: readFileSync(item.slot_path, 'utf8') }));
  for (const { item, text } of seeds) {
    const existing = new Map(
      seeds
        .filter((s) => s.item !== item)
        .map((s) => [fingerprint(JSON.parse(s.text)), s.item.item_id + '.json']),
    );
    judge(text, { expectedId: item.item_id, spec: item.spec, existing });
  }
});
