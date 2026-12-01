import { DIRECTIONS, transition, won } from '../../src/engine.js';

export const MAX_STATES = 12000;
const key = (s) => s.player + '/' + Number(s.held) + '/' + s.objects;

// Each legal input costs one. A terminal vertex has no outgoing edges.
export function search(level, limit = MAX_STATES, measureInteractions = false) {
  const queue = [level.initial], depths = [0], seen = new Map([[key(level.initial), 0]]);
  const edges = [], terminal = [];
  const touched = new Set([level.initial.player]);
  const costs = [0];
  const parent = [], inputs = [];
  let finish = -1, interactions = Infinity;
  let moves = null;
  for (let head = 0; head < queue.length; head++) {
    const state = queue[head], exits = [];
    edges.push(exits);
    terminal[head] = won(level, state);
    if (terminal[head]) {
      moves ??= depths[head];
      if (measureInteractions && moves === depths[head] && costs[head] < interactions) {
        finish = head;
        interactions = costs[head];
      }
      continue;
    }
    for (const [direction, dir] of DIRECTIONS.entries()) {
      const next = transition(level, state, dir);
      if (!next) continue;
      // A glide can pass over ice the player never stops on.
      let cell = state.player;
      for (let span = 0; span < Math.max(level.width, level.height); span++) {
        cell = level.neighbors[cell][direction];
        touched.add(cell);
        if (cell === next.state.player) break;
      }
      if (next.pushedTo !== undefined) touched.add(next.pushedTo);
      const signature = key(next.state);
      let index = seen.get(signature);
      if (index === undefined) {
        if (queue.length >= limit) {
          throw new Error(
            'too large to verify: reduce the open space or moving pieces (12000 positions maximum)',
          );
        }
        index = queue.length;
        seen.set(signature, index);
        queue.push(next.state);
        depths.push(depths[head] + 1);
      }
      if (measureInteractions && depths[index] === depths[head] + 1) {
        const cost = costs[head] + Number(next.rule >= 0);
        if (cost < (costs[index] ?? Infinity)) {
          costs[index] = cost;
          parent[index] = head;
          inputs[index] = 'URDL'[direction];
        }
      }
      exits.push({ to: index, rule: next.rule });
    }
  }
  const optional = [];
  if (moves !== null) {
    // Removing a production only blocks that action: patterns never overlap.
    // At most six passes of at most limit vertices and four edges per vertex.
    for (const production of level.rules.values()) {
      const visited = new Set([0]), pending = [0];
      for (let head = 0; head < pending.length; head++) {
        const id = pending[head];
        if (terminal[id]) {
          optional.push(production.text);
          break;
        }
        for (const { to, rule } of edges[id]) {
          if (rule === production.index || visited.has(to)) continue;
          visited.add(to);
          pending.push(to);
        }
      }
    }
  }
  const unreached = Array.from(level.terrain).findIndex((cell, i) => cell !== '#' && !touched.has(i));
  const path = [];
  for (let i = finish; i > 0; i = parent[i]) path.push(inputs[i]);
  return { moves, states: queue.length, optional, unreached, ...(measureInteractions ? { interactions, route:path.reverse().join('') } : {}) };
}
