// Drive the site's real event handlers in Node, using a minimal DOM surface.
// This exercises control wiring and state announcements without a GUI.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildGamesIndex } from '../tools/registry/build-games-index.mjs';
const routes = { j001: 'uulllddddrrrrrruuuu', j002: 'ddrrurrurrllddddllll', j003: 'rrrrdlllddrrurd' };
class Element {
  children = [];
  attrs = {};
  style = {};
  listeners = {};
  dataset = {};
  textContent = '';
  hidden = false;
  setAttribute(k, v) {
    this.attrs[k] = v;
  }
  append(...xs) {
    this.children.push(...xs);
  }
  replaceChildren(...xs) {
    this.children = xs;
  }
  addEventListener(k, fn) {
    this.listeners[k] = fn;
  }
  focus() {
    this.focused = true;
  }
  get hash() {
    return this.href;
  }
  getContext() {
    return { save() {}, restore() {}, translate() {}, rotate() {}, fillRect() {} };
  }
}
test('all seed wins through keyboard and direction buttons, deep links, blocked moves, undo and restart', async () => {
  const elements = new Map(
    [...readFileSync('index.html', 'utf8').matchAll(/id="([^"]+)"/g)].map((m) => [m[1], new Element()]),
  );
  const el = (id) => elements.get(id);
  const directions = { u: 'up', d: 'down', r: 'right', l: 'left' };
  const pad = Object.fromEntries(
    Object.values(directions).map((d) => {
      const b = new Element();
      b.dataset.dir = d;
      return [d, b];
    }),
  );
  const entries = Object.keys(routes).map((id) => ({
    file: id + '.json',
    text: readFileSync('games/' + id + '.json', 'utf8'),
  }));
  const example = readFileSync('docs/FORMAT.md', 'utf8').split('```json\n')[1].split('\n```')[0];
  entries.push({ file: 'j004.json', text: example, name: 'guest' });
  entries.push({ file: 'j005.json', name: 'guest', text: JSON.stringify({
    id: 'j005', title: 'Key Spark', instruction: 'Use the key to take the spark.',
    rows: ['@k..g'], rules: ['bare key -> . held', 'held gem -> . bare'], win: 'no gems left',
  }) });
  const { index } = buildGamesIndex(entries);
  const paths = { ...routes, j004: 'durrrr', j005: 'rrrr' };
  const skipGame = new Element();
  globalThis.document = {
    getElementById: el,
    createElement: () => new Element(),
    querySelector: () => skipGame,
    querySelectorAll: () => Object.values(pad),
  };
  globalThis.location = { hash: '#j003' };
  globalThis.window = new Element();
  window.history = { pushState: (_, __, hash) => location.hash = hash };
  globalThis.fetch = async (url) => {
    assert.equal(url, './games/index.json');
    return { ok: true, json: async () => index };
  };
  await import('../src/main.js');
  assert.equal(el('title').textContent, 'Glacier Relay');
  assert.equal(el('cabinets').children.length, 5);
  const key = (key) => el('board').listeners.keydown({ key, preventDefault() {} });
  for (const [i, g] of index.games.entries()) {
    const c = el('cabinets').children[i];
    c.onclick({ currentTarget: c, preventDefault() {} });
    assert.equal(location.hash, '#' + g.id);
    assert.equal(c.attrs['aria-current'], 'true');
    assert.equal(el('board').focused, true);
    const route = paths[g.id];
    assert.equal(el('credit').textContent, 'By ' + g.author);
    for (const mode of ['buttons', 'keyboard']) {
      for (const letter of route) {
        const dir = directions[letter];
        if (mode === 'buttons') pad[dir].onclick();
        else key('Arrow' + dir[0].toUpperCase() + dir.slice(1));
      }
      assert.equal(el('moves').textContent, g.moves);
      assert.match(el('status').textContent, /Shortest win matched/);
      pad.up.onclick();
      assert.equal(el('moves').textContent, g.moves);
      if (mode === 'buttons') el('undo').onclick();
      else key('z');
      assert.equal(el('moves').textContent, g.moves - 1);
      assert.doesNotMatch(el('status').textContent, /Cleared/);
      if (mode === 'buttons') el('restart').onclick();
      else key('r');
      assert.equal(el('moves').textContent, 0);
      assert.ok(el('undo').disabled);
      assert.match(el('description').textContent, /Row 1: .*player|player/s);
    }
  }
  location.hash = '#j005';
  window.listeners.hashchange();
  key('ArrowRight');
  assert.match(el('status').textContent, /1 spark left.*Carrying a key/);
  key('z');
  assert.match(el('status').textContent, /Hands empty/);
  location.hash = '#j002';
  window.listeners.hashchange();
  key('w');
  assert.equal(el('moves').textContent, 0);
  assert.match(el('status').textContent, /Blocked/);
  key('s');
  assert.equal(el('moves').textContent, 1);
  el('board').focused = false;
  let skipPrevented = false;
  skipGame.listeners.click?.({ preventDefault() { skipPrevented = true; } });
  assert.equal(skipPrevented, true, 'skipping to the board leaves the cabinet hash in place');
  assert.equal(location.hash, '#j002');
  assert.equal(el('moves').textContent, 1);
  assert.equal(el('board').focused, true);
});
