#!/usr/bin/env node
import { closeSync, constants, fstatSync, openSync, readFileSync, readSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { decodeUtf8, finish, safeText, summary } from './lib/common.mjs';
import { parseStrictJson } from './lib/strict-json.mjs';
import { RULES, start, WINS, won } from '../../src/engine.js';
import { search } from './search.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const ID = /^j(?:00[1-9]|0[12][0-9]|03[0-3])$/;
const MAX_BYTES = 4096;
const fail = (message) => {
  throw new Error(message);
};
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const fields = ['id', 'title', 'instruction', 'rows', 'rules', 'win'];
const plain = (s, max) =>
  typeof s === 'string' && s.length > 0 && s.length <= max && s === s.trim() &&
  !/[^A-Za-z0-9 .,!?'"():-]/.test(s) && /[A-Za-z0-9]/.test(s);
function validSpec(spec) {
  if (!isObject(spec)) fail('missing base item spec');
  for (const [k, max] of [['max_width', 10], ['max_height', 10], ['min_moves', 12000]]) {
    if (!Number.isSafeInteger(spec[k]) || spec[k] < 1 || spec[k] > max) {
      fail('invalid base item spec field ' + k);
    }
  }
}
export function loadSpec(dir, id) {
  if (typeof id !== 'string' || !ID.test(id)) fail('invalid item id');
  const item = JSON.parse(readFileSync(join(dir, id + '.json'), 'utf8'));
  if (item.item_id !== id) fail('base item id mismatch');
  validSpec(item.spec);
  for (const [field, cap] of Object.entries({ min_cells:100, min_junctions:100, min_interactions:12000, min_states:12000, min_distance:100 })) {
    const value = item.spec[field];
    if (!Number.isInteger(value) || value < 1 || value > cap) fail('invalid base item spec field ' + field);
  }
  return item.spec;
}

export function parseGame(text, expectedId, spec) {
  if (typeof text !== 'string' || text.length > MAX_BYTES || Buffer.byteLength(text) > MAX_BYTES) {
    fail('game must fit in 4096 UTF-8 bytes');
  }
  const game = parseStrictJson(text, { maxDepth: 4, maxLength: MAX_BYTES });
  if (!isObject(game)) fail('game must be a JSON object');
  const unknown = Object.keys(game).find((k) => !fields.includes(k));
  if (unknown !== undefined) fail('unknown game field ' + safeText(unknown, 40));
  for (const name of fields) if (!Object.hasOwn(game, name)) fail('missing field ' + name);
  if (typeof game.id !== 'string' || !ID.test(game.id) || game.id !== expectedId) {
    fail('id must match its slot, ' + safeText(expectedId));
  }
  if (!plain(game.title, 60)) {
    fail('title must be 1-60 plain characters with a letter or digit and no outer spaces');
  }
  if (!plain(game.instruction, 140)) fail('instruction must be 1-140 plain characters on one line');
  if (!WINS.includes(game.win)) fail('win must be one of ' + WINS.join(', '));
  if (!Array.isArray(game.rules) || game.rules.length < 1 || game.rules.length > 12) {
    fail('rules must be an array of 1-12 rewrite strings');
  }
  if (!game.rules.every((r) => RULES.includes(r))) {
    fail('use only an exact rule from the FORMAT vocabulary');
  }
  if (!Array.isArray(game.rows) || !game.rows.length) fail('rows must be a nonempty array');
  if (game.rows.length > spec.max_height) fail('height exceeds ' + spec.max_height + ' rows');
  const width = game.rows[0]?.length;
  if (!Number.isInteger(width) || width < 1 || width > spec.max_width) {
    fail('width must be 1-' + spec.max_width);
  }
  for (const row of game.rows) {
    if (typeof row !== 'string' || row.length !== width) {
      fail('rows must be rectangular strings of equal length');
    }
    if (/[^.#@&bo*gkD~^>v<]/.test(row)) fail('unknown tile in rows, see FORMAT');
  }
  const board = game.rows.join('');
  if ((board.match(/[@&]/g) || []).length !== 1) fail('use exactly one player (@ or &)');
  const level = start(game);
  const features = { box: /[b*]/, gem: /g/, key: /k/, door: /D/, ice: /~/, arrow: /[<>^v]/ };
  for (const [name, symbol] of Object.entries(features)) {
    if (symbol.test(board) !== level.rules.has(name)) {
      fail('place the ' + name + ' tile and include exactly one matching rule, or remove both');
    }
  }
  const pads = level.terrain.split('o').length - 1, boxes = level.initial.objects.split('b').length - 1;
  if (game.win === 'player on pad' && pads !== 1) fail('player on pad needs exactly one pad');
  if (game.win === 'no gems left') {
    if (!board.includes('g')) fail('no gems left needs a starting gem');
    if (pads) fail('remove unused pads from a collection game');
  }
  if (game.win === 'all boxes on pads' && (!boxes || pads !== boxes)) {
    fail('use at least one box and an equal number of boxes and pads');
  }
  const cells = new Set([level.initial.player]);
  // At most max_width * max_height cells, each once.
  for (const i of cells) {
    for (const n of level.neighbors[i]) {
      if (n >= 0 && level.terrain[n] !== '#') cells.add(n);
    }
  }
  if (cells.size !== board.replaceAll('#', '').length) {
    fail('every non-wall square must be connected to the player ignoring objects');
  }
  return game;
}

// Crop solid margin, then transform arrow vectors along with the rectangular grid.
function orientations(game) {
  const points = [];
  game.rows.forEach((row, y) =>
    Array.from(row).forEach((tile, x) => {
      if (tile !== '#') points.push([x, y]);
    })
  );
  const xs = points.map(([x]) => x), ys = points.map(([, y]) => y);
  const left = Math.min(...xs), right = Math.max(...xs);
  let rows = game.rows.slice(Math.min(...ys), Math.max(...ys) + 1).map((row) =>
    row.slice(left, right + 1)
  );
  const turn = (c) => ({ '^': '>', '>': 'v', 'v': '<', '<': '^' }[c] ?? c);
  const flip = (c) => ({ '<': '>', '>': '<' }[c] ?? c);
  const variants = [];
  for (let i = 0; i < 4; i++) {
    variants.push(rows.join('/'), rows.map((r) => Array.from(r, flip).reverse().join('')).join('/'));
    rows = Array.from(rows[0], (_, x) => rows.map((r) => turn(r[x])).reverse().join(''));
  }
  return variants;
}
export function fingerprint(game) {
  const variants = orientations(game);
  // An inventory write changes no legal input or goal when no rule reads it.
  const usesHand = game.rules.some((rule) => rule.startsWith('bare ') || rule.startsWith('held '));
  const rules = game.rules.map((rule) =>
    !usesHand && rule === 'P gem -> . held' ? 'P gem -> . P' : rule);
  return JSON.stringify([rules.sort(), variants.sort()[0]]);
}
// Align occupied cells of the same kind. Each matching pair votes for exactly
// one translation, so all offsets are considered without scanning empty margins.
function occupied(rows) {
  return rows.flatMap((row,y) => Array.from(row, (tile,x) => ({tile,x,y})).filter(p => p.tile !== '#'));
}
export function layoutDistance(variants, reference) {
  const peer = occupied(reference.split('/'));
  let best = 0;
  for (const view of variants) {
    const votes = new Uint8Array(19 * 19);
    for (const a of occupied(view.split('/'))) for (const b of peer) {
      if (a.tile === b.tile) {
        const offset = (a.y - b.y + 9) * 19 + a.x - b.x + 9;
        best = Math.max(best, ++votes[offset]);
      }
    }
  }
  const total = peer.length + variants[0].replace(/[#/]/g, '').length;
  return Math.floor(100 * (total - 2 * best) / total);
}

export function catalogSpec(text, id, specsDir) {
  const spec = loadSpec(specsDir, id);
  const archived = JSON.parse(readFileSync(join(specsDir,'../legacy.json'),'utf8'))[id];
  if (archived && createHash('sha256').update(text).digest('hex') === archived.sha256) return archived.spec;
  return spec;
}
export function judge(text, { expectedId, spec, existing = new Map() }) {
  validSpec(spec);
  const game = parseGame(text, expectedId, spec), level = start(game);
  if (won(level, level.initial)) fail('already won: move the start away from the goal');
  const same = existing.get(fingerprint(game));
  if (same) fail('copy of games/' + same + ' under turns, mirrors or padding');
  const proof = search(level, undefined, true);
  if (proof.moves === null) fail('cannot win: open a route or revise the rules');
  if (proof.moves < spec.min_moves) {
    fail('shortest win is ' + proof.moves + ' moves, item needs at least ' + spec.min_moves);
  }
  if (proof.optional.length) {
    fail(
      'can win without rule "' + proof.optional[0] + '": make it necessary or remove it and its tiles',
    );
  }
  if (proof.unreached >= 0) {
    const row = 1 + Math.floor(proof.unreached / level.width),
      column = 1 + proof.unreached % level.width;
    fail(
      'unreachable tile at row ' + row + ', column ' + column +
        ': remove it or let the player or a pushed parcel reach it',
    );
  }
  const cells = level.terrain.replaceAll('#', '').length;
  const junctions = level.neighbors.filter((neighbors,i) => level.terrain[i] !== '#' &&
    neighbors.filter(n => n >= 0 && level.terrain[n] !== '#').length >= 3).length;
  for (const [label, value, min] of [
    ['reachable squares', cells, spec.min_cells], ['junctions', junctions, spec.min_junctions],
    ['rule inputs on a shortest win', proof.interactions, spec.min_interactions],
    ['reachable positions', proof.states, spec.min_states],
  ]) {
    if (value < min) fail(value + ' ' + label + ', this slot needs at least ' + min + ' (short by ' + (min-value) + ')');
  }
  if (spec.min_distance) {
    const variants = orientations(game);
    for (const [key, file] of existing) {
      const distance = layoutDistance(variants, JSON.parse(key)[1]);
      if (distance < spec.min_distance) fail('layout distance to games/' + file + ' is ' + distance + '%, this slot needs at least ' + spec.min_distance + '%');
    }
  }
  return {
    cells, junctions, interactions: proof.interactions, route: proof.route,
    width: level.width,
    height: level.height,
    moves: proof.moves,
    states: proof.states,
    rules: game.rules.length,
  };
}
export function readGameText(file, maxBytes = MAX_BYTES) {
  // Opening without following links and without blocking makes the standalone
  // CLI safe on accidental pipes, too. Read only one byte beyond the cap.
  let fd;
  try {
    fd = openSync(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    const stat = fstatSync(fd);
    if (!stat.isFile()) fail('the game must be a regular file');
    if (stat.mode & 0o100) fail('the game file must not be executable');
    const oversized = 'file exceeds ' + maxBytes + ' bytes';
    if (stat.size > maxBytes) fail(oversized);
    const bytes = Buffer.alloc(maxBytes + 1);
    let size = 0;
    while (size < bytes.length) {
      const count = readSync(fd, bytes, size, bytes.length - size, null);
      if (count === 0) break;
      size += count;
    }
    if (size > maxBytes) fail(oversized);
    const result = decodeUtf8(bytes.subarray(0, size));
    if (result.reason) fail(result.reason);
    return result.text;
  } catch (e) {
    if (e.code === 'ELOOP') fail('the game must be a regular file, not a symlink');
    throw e;
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}
export function loadExistingKeys(dir, skipName) {
  if (!statSync(dir).isDirectory()) fail('expected a folder of merged games');
  const keys = new Map();
  for (let n = 1; n <= 33; n++) {
    const id = 'j' + String(n).padStart(3, '0'), name = id + '.json';
    if (name === skipName) continue;
    let text;
    try {
      text = readGameText(join(dir, name));
    } catch (e) {
      if (e.code === 'ENOENT') continue;
      throw e;
    }
    keys.set(fingerprint(parseGame(text, id, { max_width: 10, max_height: 10 })), name);
  }
  return keys;
}
export const statsSummary = (id, s) =>
  id + ' (' + s.width + ' x ' + s.height + ', ' + s.moves + ' moves, ' + s.states + ' positions)';
export function verdict(text, id, specsDir, existingDir, skipName, published = false) {
  const spec = published ? catalogSpec(text,id,specsDir) : loadSpec(specsDir, id), existing = loadExistingKeys(existingDir, skipName);
  const stats = judge(text, { expectedId: id, spec, existing });
  return { stage: 'game', accepted: true, item_id: id, stats, summary: statsSummary(id, stats) };
}

function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: Object.fromEntries(
      ['gate', 'out', 'id', 'existing', 'specs'].map((k) => [k, { type: 'string' }]),
    ),
  });
  let file = positionals[0], id = values.id ?? basename(file ?? '', '.json');
  let result;
  try {
    if (values.gate) {
      const gate = JSON.parse(readFileSync(values.gate, 'utf8'));
      id = gate.item_id;
      if (typeof id !== 'string' || !ID.test(id) || gate.path !== 'games/' + id + '.json') {
        fail('invalid slot in gate.json');
      }
      if (gate.kind === 'remove') {
        result = {
          stage: 'game',
          accepted: true,
          kind: 'remove',
          item_id: id,
          summary: 'removal of ' + gate.path + ' by the desk',
        };
      } else {
        if (gate.kind !== 'add' || gate.file !== 'submission.json') {
          fail('invalid addition in gate.json');
        }
        if (!values.specs || !values.existing) {
          fail('gate mode requires --specs and --existing from base');
        }
        file = join(dirname(values.gate), 'submission.json');
      }
    }
    if (!result) {
      if (!file) fail('supply the path to a game file');
      const dir = resolve(values.existing ?? join(ROOT, 'games'));
      const skip = !values.gate && resolve(file) === join(dir, id + '.json') ? id + '.json' : undefined;
      result = verdict(readGameText(file), id, values.specs ?? join(ROOT, 'desk/items'), dir, skip);
    }
  } catch (e) {
    result = { stage: 'game', accepted: false, item_id: id, reason: safeText(e.message) };
  }
  summary('### Arcade check\n\n```text\n' + safeText(result.summary ?? result.reason) + '\n```');
  process.exitCode = finish(values.out, result);
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
