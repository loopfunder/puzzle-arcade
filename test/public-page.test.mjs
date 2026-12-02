import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import test from 'node:test';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('shared arcade links have a static preview with a small shipped picture of the built arcade', () => {
  const image = html.match(/property="og:image" content="(\.\/shots\/world\.jpg)"/);
  assert.ok(image, 'the preview points to the shipped picture of the live arcade');
  assert.ok(statSync(new URL('../' + image[1], import.meta.url)).size <= 200000);
  assert.match(html, /name="twitter:card" content="summary_large_image"/);
});

test('players can share the selected cabinet and find the project source and both licences', () => {
  assert.match(html, /<button[^>]+id="copy-link"[^>]*>Copy link<\/button>/);
  for (const target of ['./LICENSE', './LICENSE-GAMES', 'https://github.com/loopfunder/puzzle-arcade']) {
    assert.ok(html.includes(`href="${target}"`), target);
  }
});

test('the hero leads with real starting boards of built cabinets, not concept art', () => {
  const hero = html.slice(html.indexOf('<section class="intro"'), html.indexOf('</section>', html.indexOf('<section class="intro"')));
  assert.doesNotMatch(hero, /src\/art\//);
  assert.match(hero, /id="lead-grid"/);
  for (const id of ['j001', 'j002', 'j003']) assert.ok(hero.includes(`./thumbs/${id}.svg`), id);
  assert.match(hero, /id="count-line"/);
});
