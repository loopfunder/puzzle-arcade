// Original 12-pixel sprites. Terrain stays visible around each object.
const sprites = {
  player: [
    '....aaaa....',
    '...abbbba...',
    '..abbbbbaa..',
    '..abbbcbbc..',
    '...accacca..',
    '....cccc....',
    '...aeeeaa...',
    '..ceeeeeca..',
    '..caeeeaac..',
    '....aaaa....',
    '...abbaba...',
    '...aaa.aaa..',
  ],
  gem: [
    '............',
    '.....cc.....',
    '.....cc.....',
    '....cbbc....',
    '..ccbbbbcc..',
    '.cbbbeebbbc.',
    '..ccbbbbcc..',
    '....cbbc....',
    '.....cc.....',
    '.....cc.....',
    '............',
    '............',
  ],
  box: [
    '............',
    '.aaaaaaaaaa.',
    '.abbbbbbbca.',
    '.accccccaba.',
    '.acbbbabbba.',
    '.acbbabbbba.',
    '.acbabbbbba.',
    '.acabbbbbba.',
    '.aabbbbbcca.',
    '.abccccccca.',
    '.aaaaaaaaaa.',
    '............',
  ],
  key: [
    '............',
    '.......aaa..',
    '......abbba.',
    '......abcba.',
    '......abbba.',
    '.....abaaa..',
    '....aba.....',
    '...abaa.....',
    '..ababba....',
    '..ababa.....',
    '...aaa......',
    '............',
  ],
  door: [
    '..aaaaaaaa..',
    '..acbbbbba..',
    '..abccccba..',
    '..abccccba..',
    '..abbbbbba..',
    '..abbaaaba..',
    '..abbaabba..',
    '..abbbabba..',
    '..abbbbbba..',
    '..abbbbbba..',
    '..aaaaaaaa..',
    '............',
  ],
};
const palettes = {
  player: { a: '#152e36', b: '#ee794e', c: '#ffe2ae', e: '#68c4cc' },
  gem: { b: '#ffdf70', c: '#d6a44e', e: '#fffadc' },
  key: { a: '#573d2d', b: '#f5c66b', c: '#2b4641' },
  door: { a: '#563d37', b: '#ac6851', c: '#d39464' },
  box: { a: '#553f32', b: '#d49159', c: '#f7c585' },
};
const names = {
  '#': 'wall',
  '.': 'floor',
  o: 'pad',
  '~': 'ice',
  '^': 'north gate',
  '>': 'east gate',
  'v': 'south gate',
  '<': 'west gate',
  g: 'spark',
  k: 'key',
  D: 'lock',
  b: 'parcel',
};
export function describe(level, state) {
  const lines = [];
  for (let y = 0; y < level.height; y++) {
    const cells = [];
    for (let x = 0; x < level.width; x++) {
      const i = y * level.width + x, t = level.terrain[i], o = state.objects[i];
      const occupant = state.player === i ? 'player' : o !== '.' ? names[o] : '';
      cells.push(occupant ? occupant + (t !== '.' ? ' on ' + names[t] : '') : names[t]);
    }
    lines.push('Row ' + (y + 1) + ': ' + cells.join(', '));
  }
  return lines.join('\n');
}
export function draw(canvas, level, state, theme) {
  const size = 16;
  canvas.width = size * level.width;
  canvas.height = size * level.height;
  canvas.style.width = Math.min(48 * level.width, 500) + 'px';
  const ctx = canvas.getContext('2d');
  const stone = theme === 'lock'
    ? ['#53475c', '#79647f', '#3f374d']
    : theme === 'ice'
    ? ['#849fa8', '#aecbd1', '#5b788b']
    : ['#47705b', '#65906a', '#315742'];
  for (let i = 0; i < level.terrain.length; i++) {
    const col = i % level.width, row = Math.floor(i / level.width);
    const x = col * size, y = row * size, t = level.terrain[i];
    const rect = (dx, dy, w, h, color) => {
      ctx.fillStyle = color;
      ctx.fillRect(x + dx, y + dy, w, h);
    };
    rect(0, 0, 16, 16, (row + col) % 2 ? '#263e3b' : '#2a4440');
    rect(2 + (col * 3) % 8, 12, 1, 1, '#38534a');
    if (t === '#') {
      rect(0, 0, 16, 16, stone[2]);
      rect(0, 0, 15, 7, stone[0]);
      rect(0, 0, 15, 1, stone[1]);
      rect(1, 8, 6, 7, stone[0]);
      rect(8, 8, 8, 7, stone[0]);
      rect(1, 8, 6, 1, stone[1]);
      rect(8, 8, 8, 1, stone[1]);
    } else if (t === '~') {
      rect(0, 0, 16, 15, '#7199ab');
      for (let j = 0; j < 3; j++) rect(2 + j * 2, 6 - j * 2, 4, 1, '#c6e3df');
    } else if (t === 'o') {
      for (const [dx, dy] of [[2, 2], [10, 2], [2, 12], [10, 12]]) rect(dx, dy, 4, 2, '#f9cf81');
      rect(7, 7, 2, 2, '#f9cf81');
    } else if ('^>v<'.includes(t)) {
      ctx.save();
      ctx.translate(x + 8, y + 8);
      ctx.rotate('^>v<'.indexOf(t) * Math.PI / 2);
      ctx.fillStyle = '#adcfc1';
      for (let j = 0; j < 4; j++) ctx.fillRect(-1 - j, -5 + j, 2 + j * 2, 1);
      ctx.fillRect(-1, -1, 2, 5);
      ctx.restore();
    }
    const type = i === state.player
      ? 'player'
      : ({ g: 'gem', k: 'key', b: 'box', D: 'door' }[state.objects[i]]);
    if (type) {
      for (const [sy, line] of sprites[type].entries()) {
        for (let sx = 0; sx < line.length; sx++) {
          const color = palettes[type][line[sx]];
          if (color) rect(sx + 2, sy + 2, 1, 1, color);
        }
      }
    }
    if (type === 'player' && state.held) rect(12, 3, 3, 3, '#ffdb69');
  }
}
