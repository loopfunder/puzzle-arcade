import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
test('static entry offers cabinet selection, a focusable board, and all six touch controls', () => {
  const html = readFileSync('index.html', 'utf8');
  assert.match(html, /Puzzle Arcade/);
  for (const id of ['cabinets', 'board', 'undo', 'restart', 'status', 'description']) {
    assert.ok(html.includes('id="' + id + '"'), id);
  }
  for (const d of ['up', 'down', 'left', 'right']) assert.ok(html.includes('data-dir="' + d + '"'));
  assert.match(html, /href="https:\/\/loopfunder.com\/help-build\/puzzle-arcade"/);
  assert.doesNotMatch(html, /\b(?:src|href)="\//);
});
