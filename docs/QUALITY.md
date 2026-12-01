# Designing a cabinet for Puzzle Arcade

A good room changes how the player reads it after the first move. In Midnight Locksmith the second key is visible while the player can still carry only one. In Glacier Relay the useful question is which side of the parcel to stand on. Start with a decision like that, draw a small board around it, then look for a route that makes the decision disappear.

## Open cabinet commissions

| Limit | Starter | Standard | Showcase |
| --- | ---: | ---: | ---: |
| Points | 1 | 3 | 6 |
| Largest board | 7 × 7 | 8 × 8 | 10 × 10 |
| Reachable squares | 16 | 21 | 25 |
| Three-way or four-way junctions | 5 | 6 | 8 |
| Moves in the shortest win | 10 | 14 | 15 |
| Tile-rule inputs in every shortest win | 2 | 4 | 6 |
| Distinct reachable positions | 35 | 80 | 320 |
| Minimum layout distance to every neighbour | 12% | 12% | 12% |

Starter gives players room to turn back and a tile rule worth using twice. Standard asks them to sustain that decision across a longer route. A showcase needs six interactions even when an expert finds the fastest solution. The item on the desk gives the exact limits. The founding standard commission, Midnight Locksmith, specifically asks for four junctions and a 20-move win. Its narrow corridors keep keys and doors in sequence.

**Space.** Count non-wall squares. Every square must be reachable in actual play, including squares crossed on ice or reached by a pushed parcel. A junction has at least three orthogonally adjacent non-wall squares. This is a property of the room. A door may need unlocking before all those exits can be used.

**Craft.** The checker plays out the entire state graph. Changes to the hand or an object distinguish positions even when the player stands still between observations. On each shortest path it counts the moves that fire a tile rule. Ordinary walking contributes zero. When several equally short routes reach the same position, it retains the lowest count. If a 15-step win uses a rule twice and another 15-step win uses it six times, the measured count is two. Every listed rule must also be essential across *all* possible wins. A blocked input costs nothing.

**Distance.** Crop solid margins and take all four rotations and both reflections, turning arrows with the room. Try every translation and count matching non-wall tile symbols at the same coordinates. Call the largest match M and the two non-wall counts A and B. The distance is the whole-number part of 100 × (A + B − 2M) / (A + B). Moving a single spark in a room with 25 traversable squares changes at most two of the 25 matches, giving at most 8%. Rebuild a corridor, shift the objectives and change how the player reaches them. Titles and instructions earn no distance. The original exact-copy check also compares the normalized rules and board.

## Try six boards

| Slot | Passing design | Rejected design |
| --- | --- | --- |
| Starter | Orchard Lights has 19 reachable squares and seven junctions. The shortest sweep takes 12 inputs and collects three sparks. [Board](../test/fixtures/cabinets/j004.json) | Service Walk takes 12 inputs, but all 13 squares belong to one corridor. Starter needs 16 squares and five junctions. [Board](../test/fixtures/cabinets/j004-lazy.json) |
| Standard | Northbound Sweep puts the last light across the long southern aisle. Its 16-input circuit has four collections and 452 reachable positions. [Board](../test/fixtures/cabinets/j014.json) | A walk around a hairpin takes 16 inputs and touches only one spark. Its 17 squares fall four short of standard. [Board](../test/fixtures/cabinets/j014-lazy.json) |
| Showcase | Observatory Sweep spreads six lights around two wings and a broken central passage. The shortest sweep needs 22 moves among 1,708 reachable positions. [Board](../test/fixtures/cabinets/j024.json) | Lengthening the hairpin gives an 18-input finish, 19 reachable squares and zero junctions. Showcase needs 25 squares and eight junctions. [Board](../test/fixtures/cabinets/j024-lazy.json) |

From the project root, run the command below with your actual slot path. The last line gives a verdict. Rejections report your measured value and the slot’s minimum. A layout-distance rejection names the neighbouring cabinet.

```sh
node tools/desk-check/local.mjs games/j004.json
```

Run a witness without filling the slot with `node tools/desk-check/game.mjs test/fixtures/cabinets/j004.json`. A future neighbour can change its live distance result. The fixed calibration tests can be replayed with `node --test test/quality.test.mjs`.

## Budgets and historical admissions

One file is limited to 4,096 bytes and a 10 × 10 board. Counting junctions visits at most 100 squares and 400 neighbours. Search admits up to 12,000 positions with up to four outgoing moves apiece. Each glide crosses at most ten squares. Measuring rule use adds a cost and a predecessor update per shortest-path edge and reconstructs one route of fewer than 12,000 inputs. Proving each rule essential requires at most six passes over that graph. Distance compares up to eight views and 100 × 100 tile pairs per neighbour. There are at most 32 other cabinets. Each view needs at most 361 translation counters.

The desk runs the checker beside the item specs and accepted games from its trusted base checkout. The registry reads the founding IDs, exact file digests and original specs from [the historical record](../desk/legacy.json) for publication. Only matching bytes receive the original limits. An addition to the desk always faces the current item. All archived boards still participate in distance and copy checks.

**Your name on a playable arcade cabinet.** Puzzle Arcade shows your public handle beside the accepted microgame where visitors can play it. The credit stays with that game and appears on your contributor page.
