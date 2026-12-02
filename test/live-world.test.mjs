import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ArcadeWorld, replayPlan, watchSource } from '../src/world.js';

const fixture = (name) =>
  JSON.parse(readFileSync(new URL('./fixtures/live/' + name + '.json', import.meta.url)));
const page = fixture('activity');
const events = page.events.filter((e) => e.item_id === 'j015');
const index = { games: [{ id: 'j001', title: 'Seed' }], open: [{ id: 'j015', title: 'Freight switch' }] };
const board = { id: 'j015', title: 'Published puzzle', author: 'local', rows: ['@.o'] };
const published = { games: [...index.games, board], open: [] };
const packet = (live, events = []) => ({ cursor: 'opaque:' + events.at(-1)?.seq, live, events });

test('recorded transitions reserve, check, await Pages, arrive, withdraw and reopen the same slot', () => {
  const w = new ArcadeWorld();
  w.publish(index);
  for (const [i, state] of ['claimed', 'submitted', 'checked', 'agreeing'].entries()) {
    w.activity(packet([{ ...events[0], state, since: events[0].at }], i < 2 ? [events[i]] : []));
    assert.equal(w.slot('j015').state, state);
    assert.equal(w.slot('j015').handle, events[0].handle);
  }
  w.activity(packet([], events));
  assert.equal(w.slot('j015').state, 'pending');
  assert.equal(w.slot('j015').game, undefined);
  w.publish(published);
  assert.equal(w.slot('j015').game, board);
  assert.equal(w.slot('j015').handle, events[2].handle);
  w.activity(packet([], [{ ...events[2], seq: 400, kind: 'removed' }]));
  assert.equal(w.slot('j015').game, undefined);
  w.activity(packet([], events)); // overlapping response
  w.publish(published);
  assert.equal(w.slot('j015').state, 'open');
  w.activity(packet([], [{ ...events[2], seq: 401 }]));
  assert.equal(w.slot('j015').state, 'pending');
  w.publish(index);
  w.publish(published);
  assert.equal(w.slot('j015').state, 'built');
});

test('release and rejection clear the marker, offline keeps polling the local shelf', async () => {
  const w = new ArcadeWorld();
  w.publish(index);
  for (const kind of ['released', 'rejected']) {
    w.activity(packet([{ ...events[0], state: 'claimed' }]));
    w.activity(packet([], [{ ...events[1], kind }]));
    assert.equal(w.slot('j015').state, 'open');
  }
  w.activity(packet([{ ...events[0], state: 'claimed' }]));
  w.offline();
  assert.equal(w.slot('j015').state, 'open');
  w.publish(published, 1000);
  assert.equal(w.slot('j015').at, new Date(1000).toISOString());
  let next, delay, fail = true, calls = 0;
  const timer = watchSource(
    async () => {
      calls++;
      if (fail) throw Error();
    },
    () => {},
    {
      schedule: (fn, ms) => {
        next = fn;
        delay = ms;
        return 1;
      },
      cancel: () => {},
    },
  );
  await timer.enable(true);
  assert.equal(delay, 30000);
  fail = false;
  await next();
  assert.equal(delay, 15000);
  await timer.enable(false);
  await next();
  assert.equal(calls, 2);
});

test('replay leaves the recorded withdrawal out and orders seeds, unpublished history and replacements deterministically', () => {
  const w = new ArcadeWorld();
  w.publish(published);
  const history = fixture('timeline').items.reverse();
  const plan = replayPlan(w.slots(), history);
  assert.equal(plan.frame(0).pieces.size, 0);
  const dates = plan.steps.map((s) => s.at).filter(Boolean).map(Date.parse);
  assert.deepEqual(dates, [...dates].sort((a, b) => a - b));
  assert.ok(plan.steps.every((s) => !s.remove), 'no removal steps');
  for (let n = 0; n <= plan.steps.length; n++) assert.ok(!plan.frame(n).pieces.has('j004'), 'the removed cabinet never appears');
  assert.deepEqual([...plan.frame(plan.steps.length).pieces.keys()], ['j001', 'j015']);
  assert.ok(plan.duration <= 40000 && plan.duration <= plan.steps.length * 250);
});

test('packaged reopening cards retain each commission’s public title, picture, tier and effort', () => {
  const cards = JSON.parse(readFileSync('src/slot-cards.json'));
  for (const c of cards) {
    const { title, detail: d } = JSON.parse(readFileSync('desk/items/' + c.id + '.json'));
    assert.deepEqual(c, {
      id: c.id,
      title,
      summary: d.summary,
      tier: d.tier,
      preview: d.preview,
      effort: d.effort,
      needs: d.needs,
    });
  }
  assert.equal(cards.length, 33);
});

test('an aborted late read cannot reschedule a hidden world or replace its newer reader', async () => {
  let resume, oldSignal, scheduled = 0, errors = 0;
  const w = watchSource(
    (signal) => {
      oldSignal = signal;
      return new Promise((resolve) => {
        resume = resolve;
      });
    },
    () => errors++,
    { schedule: () => ++scheduled, cancel: () => {} },
  );
  const first = w.enable(true);
  w.enable(false);
  assert.equal(oldSignal.aborted, true);
  w.enable(true, false);
  resume();
  await first;
  assert.equal(scheduled, 1);
  assert.equal(errors, 0);
});

test('a refill arrives as a normal placement and the removed installation never appears', () => {
  const w = new ArcadeWorld();
  w.publish(published);
  const row = { item_id: 'j015', title: 'Older', accepted_at: '2026-01-01', removed_at: '2026-01-03' };
  const newer = { ...row, title: 'Newer', accepted_at: '2026-01-02', removed_at: null };
  const plan = replayPlan(w.slots(), [newer, row, {
    ...row,
    item_id: 'j020',
    accepted_at: '2026-01-04',
    removed_at: null,
  }]);
  assert.ok(plan.steps.every((s) => !s.remove && !(s.id === 'j015' && s.piece.title === 'Older')));
  const n = plan.steps.findIndex((s) => s.id === 'j015') + 1;
  assert.equal(plan.frame(n).pieces.get('j015').title, 'Newer');
  assert.deepEqual([...plan.frame(plan.steps.length).pieces.keys()], ['j001', 'j015']);
});

test('the count line separates founding and contributors\' games and takes open and ticket numbers from the desk', async () => {
  const { boardCounters, countLine } = await import('../src/world.js');
  const games = ['j001', 'j002', 'j003', 'j015', 'j016'].map((id) => ({ id }));
  const items = ['j015', 'j016', 'j017'].map((item_id, i) => ({ item_id, state: i < 2 ? 'merged' : 'open' }));
  const desk = boardCounters({ project: { slug: 'puzzle-arcade' }, items, counters: { open: 1, merged: 2 } });
  assert.equal(countLine(games, desk), '5 games built: 3 founding, 2 by contributors · 1 open of 3 cabinet slots');
  const ahead = boardCounters({ project: { slug: 'puzzle-arcade' }, items, counters: { open: 0, merged: 3 } });
  assert.match(countLine(games, ahead), /^6 games built: 3 founding, 3 by contributors/, 'a merged ticket counts before its game is published');
  assert.equal(countLine(games, null), '5 games built · 3 founding', 'no open or ticket numbers without the desk');
  assert.equal(boardCounters({ project: { slug: 'other' }, items, counters: { open: 1, merged: 2 } }), null);
  const w = new ArcadeWorld();
  w.desk = desk; w.offline();
  assert.equal(w.desk, null, 'an offline desk drops the stale numbers');
});

test('a lagging catalogue replica cannot reinstall a withdrawn board after another replica reopened it', () => {
  const w = new ArcadeWorld();
  w.publish(published);
  w.activity(packet([], [{ ...events[2], seq: 400, kind: 'removed' }]));
  w.publish(index);
  w.publish(published);
  assert.equal(w.slot('j015').state, 'open');
  w.activity(packet([], [{ ...events[2], seq: 401 }]));
  w.publish(published);
  assert.equal(w.slot('j015').state, 'built');
});
