#!/usr/bin/env node
import { credit, addedCredit } from './history.mjs';
import { loadProject } from '../desk-check/lib/common.mjs';
// Builds games/index.json from the game files and the git history. The file
// is never committed: .github/workflows/main.yml builds it when the site is
// deployed, and you build it locally to preview.
//   node tools/registry/build-games-index.mjs           write games/index.json
//   node tools/registry/build-games-index.mjs --check   exit 1 if it would change
//
// Author: the GitHub handle of whoever added the file, taken from the commit
// that added it (git log --diff-filter=A). A game can be removed by the desk
// and added again later, so the credit comes from the most recent addition:
// the file as it exists now. With squash merges made through the GitHub API
// that commit's author is the pull request author; the handle is read from the
// noreply e-mail when present, otherwise the author name is used if it looks
// like a handle.
//
// A builder without a GitHub account: the desk's GitHub App opens the pull
// request and squash-merges it with the message "Builder: ~name". Only when
// the adding commit was authored by that App (its noreply e-mail) and its
// message has that exact line is the author "~name". The same line in anyone
// else's commit is ignored.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fingerprint, judge, catalogSpec } from '../desk-check/game.mjs';

import { catalogueItems, makeThumbs } from "../make-thumbs.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
export { handleFrom, parseLog } from './history.mjs';
export function authorFrom(record) {
  return credit(record, loadProject(join(ROOT, 'desk/project.json')).desk_bot_id);
}

// entries: [{ file: 'j001.json', text, email, name, message }] -> { index, skipped }
export function buildGamesIndex(entries) {
  const games = [];
  const items = catalogueItems();
  const skipped = [];
  const existing = new Map();
  for (const e of [...entries].sort((a, b) => a.file.localeCompare(b.file))) {
    const id = e.file.replace(/\.json$/, '');
    try {
      const spec = catalogSpec(e.text, id, join(ROOT, 'desk/items'));
      const { width, height, moves, states, cells, junctions, interactions, route } = judge(e.text, { expectedId: id, spec, existing });
      const game = JSON.parse(e.text);
      existing.set(fingerprint(game), e.file);
      const seed = ['j001', 'j002', 'j003'].includes(id);
      games.push({
        ...game, cells, junctions, interactions, route,
        tier: items.find(item => item.item_id === id).detail.tier,
        preview: 'thumbs/' + id + '.svg',
        author: authorFrom(e) ?? (seed ? 'Puzzle Arcade' : 'unknown'),
        width,
        height,
        moves,
        states,
      });
    } catch (err) {
      skipped.push({ file: e.file, reason: err?.message ?? 'failed to process game' });
    }
  }
  return { index: { version: 1, generated_by: 'tools/registry/build-games-index.mjs', games, open:items.filter(i=>!games.some(g=>g.id===i.item_id)).map(({item_id,title,detail})=>({id:item_id,title,...detail})) }, skipped };
}

export function serialize(index) {
  return `${JSON.stringify(index, null, 2)}\n`;
}

export function addedBy(file, cwd = ROOT) {
  return addedCredit("games/" + file, cwd);
}

export function main() {
  const dir = join(ROOT, 'games');
  const files = readdirSync(dir).filter((f) => /^j[0-9]{3}\.json$/.test(f));
  const entries = files.map((file) => ({
    file,
    text: readFileSync(join(dir, file), 'utf8'),
    ...(process.argv.includes('--no-history') ? {} : addedBy(file)),
  }));
  const { index, skipped } = buildGamesIndex(entries);
  for (const s of skipped) console.log(`skipped ${s.file}: ${s.reason}`);
  if (skipped.length) throw new Error('Fix the listed game files before publishing the registry');
  makeThumbs(index.games,catalogueItems(),process.argv.includes("--check"));
  const next = serialize(index);
  const target = join(dir, 'index.json');
  let prev = '';
  try {
    prev = readFileSync(target, 'utf8');
  } catch {}
  if (process.argv.includes('--check')) {
    if (prev !== next) {
      console.log('games/index.json is out of date');
      process.exit(1);
    }
    return;
  }
  if (prev !== next) writeFileSync(target, next);
  console.log(`games/index.json: ${index.games.length} games${prev === next ? ' (unchanged)' : ''}`);
}
