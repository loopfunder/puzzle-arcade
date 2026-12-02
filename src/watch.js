import { playCabinet, readIndex, renderShelf, slotCard, world } from './main.js';
import { boardCounters, statusText, watchSource } from './world.js';
import { makePresence } from './presence.js';
import { setupReplay } from './playback.js';

const el = (id) => document.getElementById(id);
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const desk = 'https://loopfunder.com/api/desk';
const bays = new Map(), dialog = el('spot');
let selected, detailKey, replaying = false, closed = false, visitorsWanted = !reduced.matches;
let previousStates = new Map(), announced = new Map(), initialized = false;
let firstShelfRead = world.ready;

async function deskRead(action, signal, since) {
  const params = new URLSearchParams({ action, project: 'puzzle-arcade' });
  if (since) params.set('since', since);
  const response = await fetch(desk + '?' + params, { signal, cache: 'no-cache', credentials: 'omit' });
  if (!response.ok) throw Error('Desk unavailable');
  return response.json();
}
function relative(at) {
  const minutes = Math.max(0, Math.floor((Date.now() - Date.parse(at)) / 60000));
  if (!Number.isFinite(minutes)) return '';
  if (minutes < 1) return 'just now';
  if (minutes < 60) return minutes + ' min ago';
  if (minutes < 1440) return Math.floor(minutes / 60) + ' h ago';
  return Math.floor(minutes / 1440) + ' d ago';
}
function happening(slots) {
  const active = slots.filter((s) => !['open', 'built'].includes(s.state));
  const latest = slots.filter((s) => s.game).sort((a, b) => (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0))
    .slice(0, 5);
  const rows = [...active, ...latest], lines = [], changes = [], next = new Map();
  for (const s of rows) {
    const label = s.title + ' · ' + statusText(s);
    next.set(s.id, label);
    if (announced.get(s.id) !== label) changes.push(label);
    const li = document.createElement('li');
    li.textContent = [label, relative(s.at)].filter(Boolean).join(' · ');
    lines.push(li);
  }
  for (const id of announced.keys()) {
    if (world.online && !next.has(id) && world.slot(id).state === 'open') {
      changes.push(world.slot(id).title + ' · Slot reopened');
    }
  }
  if (!lines.length) {
    const li = document.createElement('li');
    li.textContent = 'Waiting for the first cabinet.';
    lines.push(li);
  }
  el('activity-list').replaceChildren(...lines);
  if (changes.length) el('changes').textContent = changes.join('. ');
  announced = next;
}
function updateDialog() {
  if (!dialog.open || !selected) return;
  const s = world.slot(selected);
  const key = JSON.stringify([s.state, s.handle, s.card, s.game]);
  if (key === detailKey) return;
  detailKey = key;
  const root = el('spot-body');
  if (!s.game && s.card) {
    const card = slotCard(s.card, s);
    card.querySelector('h3').id = 'spot-title';
    root.replaceChildren(card);
  } else {
    const title = document.createElement('h3');
    title.id = 'spot-title';
    title.textContent = s.title;
    const status = document.createElement('p');
    status.textContent = statusText(s);
    root.replaceChildren(title, status);
    if (s.game) {
      const button = document.createElement('button');
      button.textContent = 'Play cabinet';
      button.onclick = () => {
        dialog.close();
        playCabinet(s.id);
      };
      root.append(button);
    }
  }
  if (!dialog.contains(document.activeElement)) el('close-spot').focus();
}
function openSpot(id) {
  if (replaying) return;
  if (world.slot(id).game) {
    playCabinet(id);
    return;
  }
  selected = id;
  if (location.hash !== '#' + id) history.replaceState(null, '', '#' + id);
  if (!dialog.open) dialog.showModal();
  updateDialog();
}
el('close-spot').onclick = () => dialog.close();
dialog.addEventListener('close', () => {
  selected = null;
  detailKey = null;
});

function describeBay(button) {
  el('bay-label').hidden = !button || replaying;
  el('bay-label').textContent = button?.title || '';
}
function createBay(id) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'bay';
  button.dataset.slot = id;
  const image = document.createElement('img');
  image.className = 'screen';
  image.alt = '';
  const label = document.createElement('span');
  label.textContent = id.toUpperCase();
  const mark = document.createElement('span');
  mark.className = 'mark';
  mark.setAttribute('aria-hidden', 'true');
  const peers = document.createElement('span');
  peers.className = 'peers';
  button.append(image, label, mark, peers);
  button.onclick = () => openSpot(id);
  button.onfocus = button.onpointerenter = () => {
    presence.focus(id);
    describeBay(button);
  };
  button.onblur = () => describeBay(null);
  button.onpointerleave = () => describeBay(document.activeElement.closest('.bay'));
  button.addEventListener('animationend', (e) => {
    if (e.animationName === 'arrival') button.classList.remove('arrival');
  });
  const bay = { button, image, mark, peers };
  bays.set(id, bay);
  return bay;
}

function draw(frame = null) {
  const slots = world.slots(), visible = new Set(slots.map((s) => s.id));
  // A retired address can appear in earlier history without becoming a claimable slot.
  for (const [id, piece] of frame?.pieces || []) {
    if (!visible.has(id)) {
      slots.push({ id, title: piece.title });
      visible.add(id);
    }
  }
  slots.sort((a, b) => a.id.localeCompare(b.id));
  for (const [id, bay] of bays) {
    if (!visible.has(id)) {
      bay.button.remove();
      bays.delete(id);
    }
  }
  const wall = el('wall');
  slots.forEach((s, i) => {
    const { button, image, mark } = bays.get(s.id) || createBay(s.id);
    const piece = frame?.pieces.get(s.id);
    const past = frame && !frame.end;
    const state = past ? !piece ? 'empty' : piece.historical ? 'historical' : 'built' : s.state;
    const visual = ['submitted', 'checked', 'agreeing'].includes(state) ? 'checking' : state;
    const status = past
      ? state === 'empty' ? 'Empty' : state === 'historical' ? 'Historical cabinet' : 'Placed'
      : statusText(s);
    button.dataset.state = visual;
    const label = s.id.toUpperCase() + ' · ' + (past && piece ? piece.title : s.title) + ' · ' + status;
    button.title = label;
    if (document.activeElement === button) describeBay(button);
    button.setAttribute('aria-label', label);
    button.disabled = replaying;
    mark.textContent = ({ claimed: '⚒', checking: '◌', pending: '…', historical: '◇' })[visual] || '';
    const preview = s.game?.preview || s.card?.preview;
    if (preview && image.getAttribute('src') !== './' + preview) image.src = './' + preview;
    image.hidden = !preview;
    if (
      state === 'built' && previousStates.has(s.id) && previousStates.get(s.id) !== 'built' &&
      !reduced.matches
    ) {
      button.classList.add('arrival');
    }
    if (wall.children[i] !== button) wall.insertBefore(button, wall.children[i] || null);
    previousStates.set(s.id, state);
  });
  if (!frame) {
    happening(slots);
    updateDialog();
  }
}

const presence = makePresence(() => import('https://loopfunder.com/js/world-presence.js'), (peers, count) => {
  for (const b of bays.values()) b.peers.replaceChildren();
  for (const p of peers) {
    const bay = bays.get(p.slot);
    if (!bay) continue;
    const dot = document.createElement('span');
    dot.className = 'peer';
    dot.title = p.label;
    dot.setAttribute('aria-label', p.label);
    dot.setAttribute('role', 'img');
    bay.peers.append(dot);
  }
  el('people-count').textContent = count == null
    ? ''
    : count + (count === 1 ? ' person here' : ' people here');
});
let presenceEnabled = false, presenceRevision = 0;
function syncPresence() {
  el('visitors').textContent = visitorsWanted ? 'Hide visitors' : 'Show visitors';
  el('visitors').setAttribute('aria-pressed', String(visitorsWanted));
  const enabled = visitorsWanted && world.ready && !replaying && !document.hidden && !closed;
  if (enabled === presenceEnabled) return;
  presenceEnabled = enabled;
  const revision = ++presenceRevision;
  void presence.enable(enabled).then((joined) => {
    if (enabled && revision === presenceRevision && !joined) {
      visitorsWanted = false;
      syncPresence();
    }
  });
}
el('visitors').onclick = () => {
  visitorsWanted = !visitorsWanted;
  syncPresence();
};
reduced.addEventListener('change', () => {
  if (reduced.matches) { for (const bay of bays.values()) bay.button.classList.remove('arrival'); }
  visitorsWanted = !reduced.matches;
  syncPresence();
});
document.addEventListener('focusin', (e) => {
  const id = e.target.closest('[data-slot]')?.dataset.slot;
  if (id) presence.focus(id);
  else if (e.target.closest('#player')) {
    presence.focus(el('slot').textContent.split(' ').at(-1).toLowerCase());
  }
});

const shelfReader = watchSource(async (signal) => {
  await readIndex(AbortSignal.any([signal, AbortSignal.timeout(8000)]));
  if (!signal.aborted) refresh();
}, () => {});
const activityReader = watchSource(async (signal) => {
  const read = AbortSignal.any([signal, AbortSignal.timeout(8000)]);
  const [data, board] = await Promise.all([deskRead('activity', read, world.cursor), deskRead('board', read).catch(() => null)]);
  if (!signal.aborted) {
    world.activity(data);
    world.desk = boardCounters(board);
    refresh();
  }
}, () => {
  world.offline();
  refresh();
});

function syncReaders() {
  const live = !replaying && !document.hidden && !closed;
  void shelfReader.enable(live, !firstShelfRead);
  if (live) firstShelfRead = false;
  void activityReader.enable(live);
  syncPresence();
}
const replay = setupReplay({
  slots: () => world.slots(),
  reduced,
  draw,
  prepare: async () => {
    // A direct replay link has no previous live frame to restore at its last step.
    if (!world.cursor && !document.hidden) {
      try {
        const page = await deskRead('activity', AbortSignal.timeout(8000));
        if (replaying && !world.cursor) world.activity(page);
      } catch { /* The published shelf is sufficient offline. */ }
    }
  },
  load: async () => {
    const data = await deskRead('timeline', AbortSignal.timeout(8000));
    if (data?.project !== 'puzzle-arcade' || !Array.isArray(data.items)) throw Error('Missing history');
    return data;
  },
  mode(active) {
    replaying = active;
    previousStates.clear();
    describeBay(null);
    if (dialog.open) dialog.close();
    if (!active) renderShelf();
    for (const id of ['happening', 'floor', 'commissions', 'visitors', 'people-count']) {
      el(id).hidden = active;
    }
    syncReaders();
  },
});
function route() {
  if (!replaying && world.ids.includes(location.hash.slice(1)) && !world.slot(location.hash.slice(1)).game) {
    openSpot(location.hash.slice(1));
  }
}
function refresh() {
  if (!world.ready || replaying) return;
  renderShelf();
  draw();
  el('world').hidden = false;
  if (!initialized) {
    initialized = true;
    presence.focus(location.hash.slice(1) || el('slot').textContent.split(' ').at(-1).toLowerCase());
    if (new URLSearchParams(location.search).get('replay') === '1') {
      void replay.set(true);
      el('world').scrollIntoView();
    } else route();
  }
  syncPresence();
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) replay.pause();
  syncReaders();
});
window.addEventListener('pagehide', () => {
  closed = true;
  replay.pause();
  syncReaders();
});
window.addEventListener('pageshow', () => {
  closed = false;
  syncReaders();
});
window.addEventListener('hashchange', route);
// The deployed index carries complete open cards. Keep the public briefs for a
// built slot that the desk withdraws before Pages has republished its open card.
fetch('./src/slot-cards.json', { signal: AbortSignal.timeout(8000) }).then((r) => r.ok ? r.json() : []).then(
  (cards) => {
    for (const card of cards) if (!world.cards.has(card.id)) world.cards.set(card.id, card);
    refresh();
  },
).catch(() => {});
refresh();
syncReaders();
