const inFlight = new Set(['claimed', 'submitted', 'checked', 'agreeing']);
export const validId = (id) => typeof id === 'string' && /^j\d{3}$/.test(id);
export const handle = (value) =>
  typeof value === 'string' && /^~?[a-z0-9][a-z0-9-]{0,38}$/i.test(value) ? value : '';
const identity = (game) =>
  game && JSON.stringify([game.title, game.instruction, game.rows, game.rules, game.win, game.author]);

export class ArcadeWorld {
  cards = new Map();
  games = new Map();
  ids = [];
  live = new Map();
  accepted = new Map();
  removed = new Map();
  observed = new Map();
  cursor = '';
  sequence = -1;
  ready = false;
  online = false;
  desk = null;

  publish(index, now = Date.now()) {
    if (!Array.isArray(index?.games) || !Array.isArray(index.open)) throw Error('Incomplete shelf');
    const games = new Map(index.games.map((g) => [g.id, g]));
    for (const slot of index.open) this.cards.set(slot.id, slot);
    for (const [id, game] of games) {
      if (this.ready && identity(this.games.get(id)) !== identity(game)) {
        this.observed.set(id, new Date(now).toISOString());
      }
    }
    for (const id of this.games.keys()) {
      if (!games.has(id)) {
        this.observed.delete(id);
        if (!this.removed.has(id)) this.accepted.delete(id);
      }
    }
    // An older cache can respond after the first index that shows a vacancy.
    for (const [id, withdrawal] of this.removed) {
      const game = games.get(id);
      if (!game) {
        withdrawal.vacant = true;
        continue;
      }
      const changed = withdrawal.signature !== identity(game);
      if (this.accepted.has(id) && (withdrawal.vacant || changed)) this.removed.delete(id);
      else if (!this.online && withdrawal.vacant && changed) this.removed.delete(id);
    }
    this.games = games;
    this.ids = [...new Set([...games.keys(), ...index.open.map((s) => s.id)])].filter(validId).sort();
    this.ready = true;
  }

  activity(page) {
    if (typeof page?.cursor !== 'string' || !Array.isArray(page.live) || !Array.isArray(page.events)) {
      throw Error('Incomplete activity');
    }
    this.live = new Map(
      page.live.filter((r) => validId(r?.item_id) && inFlight.has(r.state)).map((r) => [r.item_id, r]),
    );
    const initial = this.sequence < 0;
    for (const e of [...page.events].sort((a, b) => a.seq - b.seq)) {
      if (!validId(e?.item_id) || !Number.isSafeInteger(e.seq) || e.seq <= this.sequence) continue;
      this.sequence = e.seq;
      if (e.kind === 'accepted') {
        this.accepted.set(e.item_id, e);
        if (initial) this.removed.delete(e.item_id);
      }
      if (e.kind === 'removed') {
        this.accepted.delete(e.item_id);
        this.observed.delete(e.item_id);
        this.removed.set(e.item_id, {
          signature: identity(this.games.get(e.item_id)),
          vacant: !this.games.has(e.item_id),
        });
      }
    }
    this.online = true;
    this.cursor = page.cursor;
  }

  offline() {
    this.online = false;
    this.desk = null;
    this.live.clear();
  }

  slot(id) {
    const game = this.removed.has(id) ? undefined : this.games.get(id);
    const card = this.cards.get(id), live = this.live.get(id), accepted = this.accepted.get(id);
    const state = game ? 'built' : live?.state || (accepted ? 'pending' : 'open');
    return {
      id,
      card,
      game,
      state,
      title: game?.title || card?.title || id.toUpperCase(),
      handle: game ? handle(accepted?.handle) || game.author : handle(live?.handle || accepted?.handle),
      at: game ? accepted?.at || this.observed.get(id) : live?.since || accepted?.at,
    };
  }
  slots() {
    return this.ids.map((id) => this.slot(id));
  }
}

// Desk ticket numbers from the public board read; null when the read is missing or malformed.
export function boardCounters(board) {
  if (board?.project?.slug !== 'puzzle-arcade' || !Array.isArray(board.items) || board.truncated) return null;
  const { open, merged } = board.counters ?? {};
  if (![open, merged].every((n) => Number.isInteger(n) && n >= 0)) return null;
  return { open, merged, tickets: board.items.length, ids: new Set(board.items.map((item) => item?.item_id)) };
}

// One honest count: founding games are published games that are not desk tickets; contributors' games and
// the open and ticket numbers come only from the desk. Without the desk, no open or ticket numbers.
export function countLine(games, desk) {
  const founding = games.filter((g) => desk ? !desk.ids.has(g.id) : Number(g.id.slice(1)) <= 3).length;
  const word = (n) => n + (n === 1 ? ' game' : ' games');
  if (!desk) return word(games.length) + ' built · ' + founding + ' founding';
  return word(founding + desk.merged) + ' built: ' + founding + ' founding, ' + desk.merged + ' by contributors · ' +
    desk.open + ' open of ' + desk.tickets + (desk.tickets === 1 ? ' cabinet slot' : ' cabinet slots');
}

export function statusText(slot) {
  if (slot.state === 'built') return slot.handle ? 'Placed by ' + slot.handle : 'Placed';
  if (slot.state === 'open') return 'Open';
  if (slot.state === 'pending') return 'Accepted · waiting for the published cabinet';
  if (slot.state === 'claimed') return slot.handle ? 'Claimed by ' + slot.handle : 'Claimed';
  return slot.handle ? 'Being checked · ' + slot.handle : 'Being checked';
}

export function replayPlan(slots, rows) {
  const built = new Map(slots.filter((s) => s.game).map((s) => [s.id, s]));
  const steps = [], covered = new Set();
  for (const row of rows) {
    if (!validId(row?.item_id) || !Number.isFinite(Date.parse(row.accepted_at))) continue;
    // A removed installation never appears in the public replay; a refill arrives as a normal placement.
    if (row.removed_at) continue;
    const id = row.item_id;
    const piece = { id, title: row.title || id, handle: handle(row.handle), historical: !built.has(id) };
    steps.push({ id, at: row.accepted_at, piece });
    covered.add(id);
  }
  for (const [id, slot] of built) {
    if (!covered.has(id)) steps.push({ id, at: slot.at || null, piece: slot });
  }
  const time = (s) => s.at ? Date.parse(s.at) : -Infinity;
  steps.sort((a, b) =>
    time(a) - time(b) || a.id.localeCompare(b.id) || Number(!!a.remove) - Number(!!b.remove)
  );
  return {
    steps,
    duration: Math.min(40000, steps.length * 250),
    frame(n) {
      const pieces = new Map();
      for (const s of steps.slice(0, n)) {
        pieces.set(s.id, s.piece);
      }
      return { pieces: n === steps.length ? built : pieces, last: steps[n - 1], end: n === steps.length };
    },
  };
}

// Independent readers keep the published shelf updating even during desk backoff.
export function watchSource(read, failure, { schedule = setTimeout, cancel = clearTimeout } = {}) {
  let active = false, generation = 0, timer, request, delay = 15000;
  async function tick(epoch) {
    if (!active || epoch !== generation) return;
    request = new AbortController();
    try {
      await read(request.signal);
      if (epoch === generation) delay = 15000;
    } catch {
      if (epoch !== generation) return;
      delay = Math.min(240000, delay * 2);
      failure();
    } finally {
      if (active && epoch === generation) timer = schedule(() => tick(epoch), delay);
    }
  }
  return {
    enable(value, immediate = true) {
      if (value === active) return;
      active = value;
      generation++;
      cancel(timer);
      request?.abort();
      if (active) {
        delay = 15000;
        const epoch = generation;
        if (immediate) return tick(epoch);
        timer = schedule(() => tick(epoch), delay);
      }
    },
  };
}
