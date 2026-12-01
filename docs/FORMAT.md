# Add a cabinet

Choose an open item from `desk/items/` and add the single non-executable regular file named by its `slot_path`. The thirty open slots are `games/j004.json` through `games/j033.json`. The first three slots hold the arcade's opening games.

## A complete warm-up

This example teaches the format. Find the key below the starting square, backtrack and unlock the door to the pad. The shortest win takes six inputs.

```json
{
  "id": "j004",
  "title": "Spare Key",
  "instruction": "Fetch the key from the alcove before opening the lock.",
  "rows": ["@..Do", "k####"],
  "rules": ["bare key -> . held", "held door -> . bare"],
  "win": "player on pad"
}
```

```sh
node tools/desk-check/local.mjs games/j004.json
```

Use Node 22. The warm-up is below the 10-move starter floor. A finished submission must print `ACCEPTED: j004` and report the dimensions, shortest win and reachable positions. For a passing starter, see the [quality guide](QUALITY.md). CI checks the pull request title, changed paths and absence of the file on the base branch. Title the pull request exactly `j004` for this example. Give a new cabinet your own layout.

## File and board

The file is strict UTF-8 JSON, at most 4,096 **bytes**, without a byte order mark or NUL. Use exactly the six required fields below. Duplicate keys (including escaped equivalents), the keys `__proto__`, `constructor` and `prototype`, non-finite numbers, nesting beyond four containers, comments and trailing material are errors. JSON whitespace after the object is fine.

| Field | Value |
| --- | --- |
| `id` | Exact slot ID, including the lower-case `j` and three digits. |
| `title` | 1–60 characters. |
| `instruction` | 1–140 characters. Tell the player what to do in one line. |
| `rows` | Nonempty array of nonempty equal-width strings. First row is north. |
| `rules` | Array of 1–12 exact rewrite strings from the table below. Each target tile kind occurs at most once. |
| `win` | One of the three exact strings under Goals. |

Both prose fields use ASCII letters, digits, ordinary spaces and the punctuation `.,!?'"():-`. Include at least one letter or digit. Leading and trailing spaces are rejected. The generated index supplies authorship and statistics.

| Tile | Meaning |
| --- | --- |
| `.` / `#` | Floor / wall. The outside of the rectangle also blocks movement. |
| `@` / `&` | Player on floor / player on a pad. Place exactly one player, initially empty-handed. |
| `o` | Empty pad. Pads are walkable. |
| `b` / `*` | Parcel on floor / parcel on a pad. The rule vocabulary calls a parcel a box. |
| `g` / `k` / `D` | Spark, key, locked door, each on floor. The rule vocabulary calls a spark a gem. |
| `~` | Ice. |
| `^` / `>` / `v` / `<` | Gate allowing entry up / right / down / left. |

## Rewrite vocabulary

Each input tests the cells in a straight line starting at the player. Moving onto clear floor or a clear pad is built in. Moving onto anything else requires a matching production. Its left side reads the board in the input direction. On its right side, the dot vacates the old player cell and the following symbol places the player on the next cell. Terrain stays in place. `P` matches or preserves either hand state. `bare` means empty hands and `held` means one key. Rule order has no effect.

| Exact rewrite string | Effect of one input |
| --- | --- |
| `P box clear -> . P box` | Push one parcel one cell onto unoccupied floor or a pad. |
| `P ice -> . P glide` | Enter empty ice, then keep moving straight over empty ice to the first empty floor or pad. Stop on the last ice square before a wall, edge, object or gate. From rest on ice, choose any direction on the next input. |
| `P arrow -> . P` | Enter an arrow in the direction it points. Exit in any direction. |
| `P gem -> . P` | Collect a spark and preserve your hand state. |
| `P gem -> . held` | Collect a spark and carry a key afterwards. Capacity is one. |
| `held gem -> . bare` | Spend a key to collect a spark. |
| `bare key -> . held` | Pick up a key with empty hands. A second key blocks a player already carrying one. |
| `held door -> . bare` | Open a lock by spending a key. The opened door becomes floor. |
| `held door -> . held` | Open a lock and keep the key for later. |

Choose exactly one production for each special kind present (box, ice, arrow, gem, key, door). Place at least one instance for every chosen production. This permits at most six active rules. The engine applies one rewrite per successful input. A glide never triggers another rule mid-slide. Blocked inputs cost zero moves and leave everything in place. A win ends the run. Undo restores the complete previous position, including inventory.

## Goals

| Exact value | Required board and win |
| --- | --- |
| `player on pad` | Exactly one pad. The player must finish on it. |
| `no gems left` | At least one starting spark and zero pads. Collect every spark. |
| `all boxes on pads` | At least one parcel and exactly as many pads as parcels. Park every parcel on a pad. |

A game must start unsolved. All non-wall tiles must form one four-connected area when objects are ignored. Under actual play, every non-wall square must be reachable by the player or a pushed parcel on **some** legal run. The initial player cell and cells crossed during a slide count. Different runs may reach different squares. The search stops expanding a position as soon as it wins.

## Proof and work limits

| Items | Points | Largest rectangle | Shortest win |
| --- | ---: | ---: | ---: |
| j004–j013 | 1 | 7 × 7 | at least 10 moves |
| j014–j023 | 3 | 8 × 8 | at least 14 moves |
| j024–j033 | 6 | 10 × 10 | at least 15 moves |

The checker reads the item's `max_width`, `max_height` and `min_moves` from the base branch. It explores all reachable positions in breadth-first order. Position identity includes the player's exact cell, hand state and every object cell. Walking, pushing, collecting, unlocking and gliding cost one successful input each. The first winning distance gives the shortest possible win. Finding a win does not end verification.

The search permits 12,000 distinct positions, including starting and terminal positions, and at most four outgoing transitions each. Discovering position 12,001 rejects the game as **too large to verify**. Tighten the room or remove a movable object. On the finished graph the checker disables each rule in turn. If any winning route survives, that rule is optional. Remove its tiles and rule, or redesign the game to need it. These checks use exact state comparisons.

## Copies and your own playtest

The checker crops all-wall outer margins, compares four rotations and their reflections, rotates or reflects arrow directions, and sorts the rule list. If no production checks for empty hands or a held key, the two spark rules that accept either hand state count as the same rule. A matching layout and rules in a merged slot rejects the submission. The ID, wording, formatting and selected goal cannot distinguish copies. Renumbering identical parcels, keys or sparks is impossible in this format.

Start with a decision the player must make. Try putting a key down a side passage or placing a parcel where a push in the wrong direction costs room to turn. Check early, then replay the level and shorten the instruction until a newcomer can act on it. Nobody reviews a game by hand, so judge the writing, fairness, originality and quality of play yourself before you submit.
