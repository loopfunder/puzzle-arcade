import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const commissions = [
  [
    'Firefly Circuit',
    'Gather four sparks around a hedge circuit. The opening cabinet teaches players to compare collection orders.',
  ],
  [
    'Midnight Locksmith',
    'Carry two keys through a pair of locks. Each return trip changes which side of the maze the player can reach.',
  ],
  [
    'Glacier Relay',
    'Slide into a cramped freight depot and deliver two parcels. A bad approach leaves the second parcel without pushing room.',
  ],
  [
    'Orchard lights',
    'Place a spark at the far end of each orchard aisle. Let first-time visitors discover a shorter harvest order on their second run.',
  ],
  [
    'Loading bay',
    'Build a small loading bay with a parcel and an offset pad. Leave a passing lane where a player can change pushing sides.',
  ],
  [
    'Toll booth',
    'Make two sparks cost one key each. Put the second key beyond a junction so the player has to plan a return trip.',
  ],
  [
    'Gatehouse',
    'Set the gatehouse key off the direct line to its door. Teach the one-key limit before the player sees the exit pad.',
  ],
  [
    'Dynamo room',
    'Use sparks to charge the hand and a lock to spend the charge. Give the player a clear view of the pad from the wrong side.',
  ],
  [
    'Lantern walk',
    'Hang sparks at the ends of uneven branches. Make the walk back from the first lantern affect the next choice.',
  ],
  [
    'Parcel pocket',
    'Nest a delivery pad inside a pocket with a narrow mouth. Teach the player to approach a parcel from the open side.',
  ],
  [
    'Ticket punch',
    'Pair a key rack with two spark checkpoints. Make the player cross the room again for a fresh ticket.',
  ],
  [
    'Side entrance',
    'Put a locked exit at the end of a side entrance. Give the return trip from the key a different sightline onto the pad.',
  ],
  [
    'Signal bridge',
    'Build a bridge whose door takes a spark charge. An approach around the bridge should reveal where to collect it.',
  ],
  [
    'Northbound sweep',
    'Distribute a string of lights across the north and south passages. Challenge returning players to sweep both sides in one circuit.',
  ],
  [
    'Freight switch',
    'Arrange a long parcel transfer with a change of pushing side. Give visitors room to see why a straight shove fails.',
  ],
  [
    'Tandem meters',
    'Make two distant sparks draw from separate keys. Split the approach so saving the nearer key changes the trip home.',
  ],
  [
    'Keeper rounds',
    'Create a keeper’s round through two locked sections. Make each spent key expose another part of the route to the pad.',
  ],
  [
    'Battery hall',
    'Build a hall with spark-powered doorways. Alternate charging and spending as the player crosses between rooms.',
  ],
  [
    'Meadow circuit',
    'Set a collection route around irregular meadow clearings. Let players shave steps by choosing when to cross the middle.',
  ],
  [
    'Depot sidings',
    'Lay out sidings for a parcel that needs several pushes to dock. A side yard should let the player line up the final push.',
  ],
  [
    'Key exchange',
    'Arrange spark counters around a key exchange. The one-key hand makes the order of visits matter.',
  ],
  [
    'Canal locks',
    'Use two sequential locks along a canal towpath. Send the player back through a familiar reach for the second key.',
  ],
  [
    'Beacon stairs',
    'Build a stepped approach to a pad gated by charged doors. Let each collected beacon light the way to the next landing.',
  ],
  [
    'Observatory sweep',
    'Scatter six lights across the wings of an observatory. Reward a player who can collect the perimeter and leave a short final crossing.',
  ],
  [
    'Warehouse turntable',
    'Build a warehouse delivery with sustained pushing and room for a turn. Make the shortest delivery depend on anticipating the final approach.',
  ],
  [
    'Night conductor',
    'Give a conductor several key stops and spent-charge sparks. Ask players to sequence visits across intersecting corridors.',
  ],
  [
    'Vault rounds',
    'Place a chain of locks before the vault pad. The player must return for keys as the secure route opens a section at a time.',
  ],
  [
    'Relay tower',
    'Charge each tower door from a different spark. Arrange enough return paths to make the sequence worth replaying.',
  ],
  [
    'Last constellation',
    'Make isolated clusters of lights form a single collection puzzle. Crossing between clusters should be the expensive decision.',
  ],
  [
    'Foundry freight',
    'Build a long delivery across a foundry floor. Use service aisles to give a stranded pusher another angle of approach.',
  ],
  [
    'Meter district',
    'Arrange keys and charge-consuming sparks across a district of small rooms. Ask the player to match errands across room boundaries.',
  ],
  [
    'Archive keys',
    'Seal the archive behind successive doors with a scattered set of keys. Each opened door should change the shortest remaining errand.',
  ],
  [
    'Closing circuit',
    'Use spark charges to open the last cabinet’s locks. Bring the final approach back into sight of an earlier charging station.',
  ],
];
export function items() {
  return commissions.map(([title, summary], i) => {
    const k = i < 3 ? i : Math.floor((i - 3) / 10);
    const id = 'j' + String(i + 1).padStart(3, '0'),
      slot_path = 'games/' + id + '.json';
    const tier = ['starter', 'standard', 'showcase'][k],
      size = [7, 8, 10][k];
    const spec = {
      max_width: size,
      max_height: size,
      min_moves: i === 1 ? 20 : [10, 14, 15][k],
      min_cells: [16, 21, 25][k],
      min_junctions: i === 1 ? 4 : [5, 6, 8][k],
      min_interactions: [2, 4, 6][k],
      min_states: [35, 80, 320][k],
      min_distance: 12,
    };
    const needs = [
      `Fit ${size} by ${size} and reach at least ${spec.min_cells} squares, including ${spec.min_junctions} three-way or four-way junctions.`,
      `Require at least ${spec.min_moves} moves to win, with ${spec.min_interactions} tile-rule inputs on every shortest win.`,
      `Reach ${spec.min_states} or more positions, within the 12,000-position search limit.`,
      'Make every rule essential and keep at least 12% layout distance from each accepted cabinet.',
    ];
    const effort = {
      minutes: [8, 18, 35][k],
      model: ['light', 'standard', 'heavy'][k],
      why: [
        'Sketch a small room and check the shortest route for a shortcut.',
        'Balance intersections and object placement, then replay the shortest route.',
        'Iterate on coupled moves and branching routes while keeping the search under its cap.',
      ][k],
    };
    return {
      item_id: id,
      title,
      brief:
        summary +
        ' ' +
        needs.slice(0, 2).join(' ') +
        ' See docs/FORMAT.md and run node tools/desk-check/local.mjs ' +
        slot_path +
        '.',
      acceptance: tier + ' cabinet. ' + needs.join(' ') + ' The checker must print ACCEPTED.',
      points: [1, 3, 6][k],
      slot_path,
      check_kind: 'auto',
      depends_on: [],
      spec,
      detail: {
        summary,
        tier,
        effort,
        preview: 'thumbs/' + (i < 3 ? '' : 'slot-') + id + '.svg',
        needs,
      },
    };
  });
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  for (const item of items())
    writeFileSync(
      new URL('../../desk/items/' + item.item_id + '.json', import.meta.url),
      JSON.stringify(item, null, 2) + '\n',
    );
}
