import { handle, validId } from './world.js';

// Stable cabinet addresses, independent of wrapping, scroll position and viewport.
export function pointFor(slot) {
  const n = Number(slot.slice(1)) - 1;
  return { x: n % 11, y: Math.floor(n / 11), slot };
}
function visitor(raw) {
  if (!Number.isFinite(raw?.x) || !Number.isFinite(raw.y)) return null;
  const x = Math.max(0, Math.min(10, Math.round(raw.x)));
  const y = Math.max(0, Math.min(90, Math.round(raw.y)));
  const slot = validId(raw.slot) ? raw.slot : 'j' + String(1 + y * 11 + x).padStart(3, '0');
  return { slot, label: handle(raw.handle) || 'a visitor' };
}
export function makePresence(load, draw) {
  let wanted = false, revision = 0, channel, task = Promise.resolve(), last = -Infinity, timer, focus;
  function flush() {
    clearTimeout(timer);
    if (!channel || !focus) return;
    const wait = 200 - (performance.now() - last);
    if (wait > 0) {
      timer = setTimeout(flush, Math.ceil(wait));
      return;
    }
    last = performance.now();
    try {
      Promise.resolve(channel.move(pointFor(focus))).catch(() => {});
    } catch {}
  }
  function stop() {
    clearTimeout(timer);
    const old = channel;
    channel = null;
    try {
      return Promise.resolve(old?.leave()).catch(() => {});
    } catch {
      return Promise.resolve();
    }
  }
  return {
    focus(slot) {
      if (validId(slot) && slot !== focus) {
        focus = slot;
        flush();
      }
    },
    enable(enabled) {
      if (wanted === enabled) return task;
      wanted = enabled;
      const current = ++revision;
      draw([], null);
      const closed = stop();
      task = task.then(async () => {
        await closed;
        if (!wanted || current !== revision) return false;
        const api = await load();
        if (current !== revision) return false;
        const joined = await api.join('puzzle-arcade', {
          initialPoint: focus ? pointFor(focus) : undefined,
          onChange(state) {
            if (current !== revision) return;
            if (!state?.enabled || !Array.isArray(state.visitors)) {
              draw([], null);
              return;
            }
            const peers = state.visitors.slice(0, 100)
              .filter((row) => row && (!state.selfKey || row.key !== state.selfKey))
              .map(visitor).filter(Boolean).slice(0, 50);
            draw(peers, Number.isSafeInteger(state.count) && state.count >= 0 ? state.count : null);
          },
        });
        if (joined === false || joined?.active === false) return false;
        channel = joined?.move ? joined : api;
        if (current !== revision) {
          await stop();
          return false;
        }
        last = -Infinity;
        flush();
        return true;
      }).catch(() => false);
      return task;
    },
  };
}
