import { replayPlan } from './world.js';

const el = (id) => document.getElementById(id);
const date = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' });

export function setupReplay({ slots, load, prepare, draw, mode, reduced }) {
  const range = el('scrub'), play = el('play');
  let historyNote = '';
  let active = false, historyRead, plan, playing = false, pos = 0, raf, elapsed = 0, stamp = 0, revision = 0;
  function pause() {
    playing = false;
    cancelAnimationFrame(raf);
    play.textContent = plan && pos === plan.steps.length ? 'Play again' : 'Play';
  }
  function seek(n) {
    pos = n;
    range.value = String(n);
    const frame = plan.frame(n), last = frame.last;
    el('replay-count').textContent = frame.pieces.size + (frame.pieces.size === 1 ? ' cabinet' : ' cabinets');
    el('replay-date').textContent = last?.at
      ? date.format(new Date(last.at)) + ' UTC'
      : n
      ? 'Date unrecorded'
      : '';
    const event = last &&
      last.piece.title +
        (last.remove ? ' removed' : last.piece.handle ? ' placed by ' + last.piece.handle : ' placed');
    const caption = [event || 'Before the first cabinet', frame.end ? 'Present shelf' : '', historyNote]
      .filter(Boolean).join(' · ');
    el('replay-caption').textContent = caption;
    range.setAttribute(
      'aria-valuetext',
      [el('replay-count').textContent, el('replay-date').textContent, caption].filter(Boolean).join(', '),
    );
    // Continuous playback updates the visible transcript. The scrubber announces manual steps.
    draw(frame);
  }
  function tick(now) {
    if (!playing) return;
    elapsed += (now - stamp) * Number(el('speed').value);
    stamp = now;
    const next = Math.min(plan.steps.length, Math.floor(elapsed * plan.steps.length / plan.duration));
    if (pos !== next) seek(next);
    if (next === plan.steps.length) pause();
    else raf = requestAnimationFrame(tick);
  }
  function start() {
    if (!plan?.steps.length) return;
    if (pos === plan.steps.length) seek(0);
    elapsed = pos / plan.steps.length * plan.duration;
    playing = true;
    stamp = performance.now();
    play.textContent = 'Pause';
    raf = requestAnimationFrame(tick);
  }
  async function set(enabled, focus = false) {
    if (enabled === active) return;
    active = enabled;
    const run = ++revision;
    pause();
    plan = null;
    mode(active);
    el('playback').hidden = el('back-live').hidden = !active;
    el('replay').hidden = active;
    if (focus) el(active ? 'back-live' : 'replay').focus();
    if (!active) {
      draw(null);
      return;
    }
    play.disabled = range.disabled = true;
    range.value = '0';
    el('replay-count').textContent = '0 cabinets';
    el('replay-date').textContent = '';
    el('replay-caption').textContent = 'Opening history…';
    draw({ pieces: new Map(), end: false });
    historyRead ??= load().catch(() => null);
    const [data] = await Promise.all([historyRead, prepare()]);
    if (revision !== run) return;
    historyNote = !data ? 'Published order' : data.truncated ? 'Partial history' : '';
    plan = replayPlan(slots(), data?.items || []);
    range.max = String(plan.steps.length);
    play.disabled = range.disabled = !plan.steps.length;
    seek(0);
    pause();
    if (!reduced.matches && !document.hidden) start();
  }
  function change(enabled) {
    const url = new URL(location.href);
    if (enabled) url.searchParams.set('replay', '1');
    else url.searchParams.delete('replay');
    window.history.replaceState(null, '', url);
    void set(enabled, true);
  }
  el('replay').onclick = (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
    e.preventDefault();
    change(true);
  };
  el('back-live').onclick = () => change(false);
  range.oninput = () => {
    if (plan) {
      seek(range.valueAsNumber);
      pause();
    }
  };
  play.onclick = () => playing ? pause() : start();
  reduced.addEventListener('change', () => {
    if (reduced.matches) pause();
  });
  return {
    set,
    pause,
    get active() {
      return active;
    },
  };
}
