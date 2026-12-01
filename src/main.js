import { start, step, won } from './engine.js';
import { describe, draw } from './board.js';

const el = (id) => document.getElementById(id);
const labels = {
  'P box clear -> . P box': 'Push one parcel into a free floor or pad ahead.',
  'P ice -> . P glide': 'Step onto ice and slide until you reach land or an obstacle.',
  'P arrow -> . P': 'Enter a gate in its arrow direction. You may exit in any direction.',
  'P gem -> . P': 'Walk onto a spark to collect it.',
  'P gem -> . held': 'Collect a spark to charge your key.',
  'held gem -> . bare': 'Spend your key to collect a spark.',
  'bare key -> . held': 'Pick up a key when your hands are empty.',
  'held door -> . bare': 'Spend a key to open a lock.',
  'held door -> . held': 'Open a lock with a key and keep the key.',
};
const goals = {
  'player on pad': 'Reach the marked pad.',
  'all boxes on pads': 'Park every parcel on a marked pad.',
  'no gems left': 'Collect every spark.',
};
const themes = { 'j001': 'firefly', 'j002': 'lock', 'j003': 'ice' };
const theme = (g) =>
  themes[g.id] ??
    (g.rules.some((r) => r.includes('ice'))
      ? 'ice'
      : g.rules.some((r) => r.includes('door'))
      ? 'lock'
      : 'firefly');
let games = [], game, level, state, history = [];
function render(message = '') {
  draw(el('board'), level, state, theme(game));
  el('description').textContent = describe(level, state);
  el('moves').textContent = history.length;
  el('undo').disabled = el('restart').disabled = history.length === 0;
  const location = 'Row ' + (1 + Math.floor(state.player / level.width)) + ', column ' +
    (1 + state.player % level.width) + '.';
  let progress = '';
  if (game.win === 'no gems left') {
    const sparks = (state.objects.match(/g/g) || []).length;
    progress = sparks + (sparks === 1 ? ' spark left.' : ' sparks left.');
  } else if (game.win === 'all boxes on pads') {
    const parked = Array.from(state.objects).filter((c, i) =>
      c === 'b' && level.terrain[i] === 'o'
    ).length;
    progress = parked + ' of ' + (state.objects.match(/b/g) || []).length + ' parcels parked.';
  }
  const hand = game.win === 'player on pad' || level.rules.has('key') ||
      level.rules.get('gem')?.result === 'held'
    ? (state.held ? 'Carrying a key.' : 'Hands empty.')
    : '';
  el('status').textContent = won(level, state)
    ? 'Cleared in ' + history.length + ' moves.' +
      (history.length === game.moves ? ' Shortest win matched.' : '')
    : [message, progress, hand, location].filter(Boolean).join(' ');
}
function select(id) {
  const chosen = games.find((g) => g.id === id) ?? games[0];
  if (!chosen || chosen === game) return;
  game = chosen;
  level = start(game);
  state = level.initial;
  history = [];
  for (const card of el('cabinets').children) {
    card.setAttribute('aria-current', String(card.hash === '#' + game.id));
  }
  el('slot').textContent = 'Cabinet ' + game.id.toUpperCase();
  el('title').textContent = game.title;
  el('credit').textContent = 'By ' + game.author;
  el('record').textContent = game.moves;
  el('states').textContent = game.states.toLocaleString('en-US');
  el('share-status').textContent = '';
  el('manual-link').hidden = true;
  el('instruction').textContent = game.instruction;
  el('objective').textContent = goals[game.win];
  el('dims').textContent = game.width + ' × ' + game.height;
  el('route-note').textContent = game.tier + ' · ' + game.cells + ' reachable squares and ' + game.junctions +
    ' junctions. Even the quickest route needs at least ' + game.interactions + ' inputs that use a tile rule.';
  el('solution').textContent = game.route.match(/.{1,5}/g).map(group =>
    Array.from(group,ch => ({U:'↑', R:'→', D:'↓', L:'←'}[ch])).join('')).join('  ');
  el('screen-label').textContent = game.title;
  el('mechanics').replaceChildren(...game.rules.map((rule) => {
    const li = document.createElement('li');
    li.textContent = labels[rule];
    return li;
  }));
  document.title = game.title + ' · Puzzle Arcade';
  el('player').hidden = false;
  render();
}
function move(dir) {
  if (!game || won(level, state)) return;
  const next = step(level, state, dir);
  if (next === state) {
    render('Blocked.');
    return;
  }
  history.push(state);
  state = next;
  render();
}
function undo() {
  if (history.length) {
    state = history.pop();
    render('Undone.');
  }
}
function restart() {
  history = [];
  state = level.initial;
  render('Restarted.');
}
el('undo').onclick = undo;
el('restart').onclick = restart;
el('copy-link').onclick = async () => {
  const selected = game;
  const url = new URL('#' + selected.id, location.href).href;
  try {
    await navigator.clipboard.writeText(url);
    if (game === selected) el('share-status').textContent = 'Cabinet link copied.';
  } catch {
    if (game !== selected) return;
    const field = el('manual-link');
    field.value = url;
    field.hidden = false;
    field.focus();
    field.select();
    el('share-status').textContent = 'Copy the selected cabinet link.';
  }
};
for (const button of document.querySelectorAll('[data-dir]')) {
  button.onclick = () => move(button.dataset.dir);
}
const keys = {
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowUp: 'up',
  ArrowDown: 'down',
  w: 'up',
  a: 'left',
  s: 'down',
  d: 'right',
};
el('board').addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.altKey || e.metaKey) return;
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (keys[key]) {
    e.preventDefault();
    move(keys[key]);
  } else if (key === 'z') {
    e.preventDefault();
    undo();
  } else if (key === 'r') {
    e.preventDefault();
    restart();
  }
});
function choose(e) {
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  const id = e.currentTarget.hash.slice(1);
  if (location.hash !== '#' + id) window.history.pushState(null, '', '#' + id);
  select(id);
  el('board').focus();
}
document.querySelector('.skip').addEventListener('click', (e) => {
  if (!game) return;
  e.preventDefault();
  el('board').focus();
});
function card(g) {
  const a = document.createElement('a');
  a.href = '#' + g.id;
  a.className = 'cabinet';
  a.onclick = choose;
  const cover = document.createElement('img');
  cover.className = 'art';
  cover.src = './' + g.preview;
  cover.alt = 'Starting board for ' + g.title;
  const copy = document.createElement('div');
  copy.className = 'card-copy';
  const meta = document.createElement('span');
  meta.className = 'card-meta';
  meta.textContent = g.id.toUpperCase();
  const title = document.createElement('span');
  title.className = 'card-title';
  title.textContent = g.title;
  const byline = document.createElement('span');
  byline.className = 'by';
  byline.textContent = 'By ' + g.author;
  const proof = document.createElement('span');
  proof.className = 'proof';
  proof.textContent = `${g.moves} moves · ${g.states.toLocaleString('en-US')} positions`;
  copy.append(meta, title, byline, proof);
  a.append(cover, copy);
  return a;
}
function slotCard(slot) {
  const card = document.createElement('article');
  const image = document.createElement('img');
  image.src = './' + slot.preview;
  image.alt = 'Suggested layout for ' + slot.title;
  image.loading = 'lazy';
  const heading = document.createElement('h3');
  heading.textContent = slot.title;
  const meta = document.createElement('p');
  meta.className = 'proof';
  meta.textContent = slot.id.toUpperCase() + ' · ' + slot.tier + ' · ' + slot.effort.minutes + ' min · ' + slot.effort.model + ' model';
  const description = document.createElement('p');
  description.textContent = slot.summary;
  const details = document.createElement('details');
  const summary = document.createElement('summary');
  summary.textContent = 'Requirements and effort';
  const needs = document.createElement('ul');
  for (const line of [...slot.needs,slot.effort.why]) {
    const li = document.createElement('li');
    li.textContent = line;
    needs.append(li);
  }
  details.append(summary,needs);
  const link = document.createElement('a');
  link.href = 'https://loopfunder.com/help-build/puzzle-arcade';
  link.textContent = 'Add this piece with your own agent';
  card.append(image,meta,heading,description,details,link);
  return card;
}
window.addEventListener('hashchange', () => {
  if (location.hash === '#board') return;
  if (games.length) select(location.hash.slice(1));
});
try {
  const response = await fetch('./games/index.json');
  if (!response.ok) throw new Error('index');
  const index = await response.json();
  const rank = {showcase:0,standard:1,starter:2};
  games = [...index.games].sort((a,b) => rank[a.tier] - rank[b.tier] || a.id.localeCompare(b.id));
  const filter = el('tier-filter');
  const showSlots = () => el('open-slots').replaceChildren(...index.open.filter(slot =>
    !filter.value || filter.value === 'all' || filter.value === slot.tier).map(slotCard));
  filter.onchange = showSlots;
  showSlots();
  el('count').textContent = games.length + (games.length === 1 ? ' cabinet' : ' cabinets');
  el('cabinets').replaceChildren(...games.map(card));
  if (games.length) {
    el('browse').onclick = () => el('library-title').focus();
    el('browse').hidden = false;
    select(location.hash.slice(1));
    el('load').hidden = true;
  } else {
    el('load').textContent = 'The first cabinet is still to come. Once a puzzle passes the check, you can play it here.';
  }
} catch {
  el('load').textContent = 'The cabinet shelf could not open. ';
  const retry = document.createElement('button');
  retry.type = 'button';
  retry.onclick = () => location.reload();
  retry.textContent = 'Try again';
  el('load').append(retry);
}
