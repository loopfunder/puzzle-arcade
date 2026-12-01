import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import test from 'node:test';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('shared arcade links have a static preview with a small shipped illustration', () => {
  const image = html.match(/property="og:image" content="(\.\/src\/art\/[^"]+)"/);
  assert.ok(image, 'the preview points to shipped artwork');
  assert.ok(statSync(new URL('../' + image[1], import.meta.url)).size <= 200000);
  assert.match(html, /name="twitter:card" content="summary_large_image"/);
});

test('players can share the selected cabinet and find the project source and both licences', () => {
  assert.match(html, /<button[^>]+id="copy-link"[^>]*>Copy link<\/button>/);
  for (const target of ['./LICENSE', './LICENSE-GAMES', 'https://github.com/loopfunder/puzzle-arcade']) {
    assert.ok(html.includes(`href="${target}"`), target);
  }
});
