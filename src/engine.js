// The grammar is a closed collection of mutually exclusive local productions.
// P binds either player state on the left and preserves it on the right.
export const RULES = Object.freeze([
  'P box clear -> . P box',
  'P ice -> . P glide',
  'P arrow -> . P',
  'P gem -> . P',
  'P gem -> . held',
  'held gem -> . bare',
  'bare key -> . held',
  'held door -> . bare',
  'held door -> . held',
]);
export const DIRECTIONS = ['up', 'right', 'down', 'left'];
const arrows = '^>v<';
const offsets = [[0, -1], [1, 0], [0, 1], [-1, 0]];
export const WINS = ['player on pad', 'no gems left', 'all boxes on pads'];

export function start(game) {
  const width = game.rows[0].length;
  const height = game.rows.length;
  const board = game.rows.join('');
  const terrain = board.replace(/[@bgkD]/g, '.').replace(/[*&]/g, 'o');
  const objects = board.replace(/\*/g, 'b').replace(/[^bgkD]/g, '.');
  const rules = new Map();
  game.rules.forEach((text, index) => {
    if (!RULES.includes(text)) throw new Error('Use a rule from the format vocabulary');
    const [lhs, rhs] = text.split(' -> ');
    const [actor, tile] = lhs.split(' ');
    if (rules.has(tile)) throw new Error('Choose only one rule for ' + tile);
    const [, result, effect] = rhs.split(' ');
    rules.set(tile, { actor, result, effect, index, text });
  });
  const neighbors = Array.from(board, (_, i) =>
    offsets.map(([dx, dy]) => {
      const x = i % width + dx, y = Math.floor(i / width) + dy;
      return x < 0 || x >= width || y < 0 || y >= height ? -1 : y * width + x;
    }));
  return {
    width,
    height,
    terrain,
    rules,
    neighbors,
    win: game.win,
    initial: { player: board.search(/[@&]/), held: false, objects },
  };
}

const objectNames = { b: 'box', g: 'gem', k: 'key', D: 'door' };
const put = (s, i, c) => s.slice(0, i) + c + s.slice(i + 1);
const land = (c) => c === '.' || c === 'o';

// O(1) local matches, at most one straight glide of max(width,height) cells.
// A blocked input returns the original state. No action runs after a win.
export function transition(level, state, direction) {
  const dir = DIRECTIONS.indexOf(direction);
  if (dir < 0) throw new Error('Unknown direction');
  const { neighbors, terrain } = level;
  let next = neighbors[state.player][dir];
  if (next < 0 || terrain[next] === '#') return null;
  let { objects, held } = state;
  const tile = objectNames[objects[next]] ??
    (terrain[next] === '~' ? 'ice' : arrows.includes(terrain[next]) ? 'arrow' : null);
  if (!tile) return { state: { player: next, objects, held }, rule: -1 };
  const rule = level.rules.get(tile);
  if (!rule || (rule.actor === 'held' && !held) || (rule.actor === 'bare' && held)) return null;
  if (tile === 'arrow' && terrain[next] !== arrows[dir]) return null;
  let pushedTo;
  if (rule.effect === 'box') {
    const beyond = neighbors[next][dir];
    if (beyond < 0 || !land(terrain[beyond]) || objects[beyond] !== '.') return null;
    pushedTo = beyond;
    objects = put(objects, beyond, 'b');
  }
  if (objects[next] !== '.') objects = put(objects, next, '.');
  if (rule.result !== 'P') held = rule.result === 'held';
  if (rule.effect === 'glide') {
    for (let i = 0; i < Math.max(level.width, level.height) && terrain[next] === '~'; i++) {
      const beyond = neighbors[next][dir];
      if (beyond < 0 || objects[beyond] !== '.' || !(land(terrain[beyond]) || terrain[beyond] === '~')) {
        break;
      }
      next = beyond;
    }
  }
  return { state: { player: next, objects, held }, rule: rule.index, pushedTo };
}

export function won(level, state) {
  if (level.win === 'player on pad') return level.terrain[state.player] === 'o';
  if (level.win === 'no gems left') return !state.objects.includes('g');
  if (level.win !== 'all boxes on pads') throw new Error('Unknown goal');
  for (let i = state.objects.indexOf('b'); i >= 0; i = state.objects.indexOf('b', i + 1)) {
    if (level.terrain[i] !== 'o') return false;
  }
  return true;
}
export function step(level, state, direction) {
  return won(level, state) ? state : transition(level, state, direction)?.state ?? state;
}
