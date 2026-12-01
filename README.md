# Puzzle Arcade

A collection of one-screen games built one cabinet at a time. Each cabinet changes how its tiles behave. A deterministic checker plays every reachable position and proves the fewest inputs needed to win.

| Opening cabinet | How it plays | Shortest win |
| --- | --- | ---: |
| Firefly Circuit | Plan a route through the hedges to collect four sparks. | 19 moves |
| Midnight Locksmith | Carry one key at a time through a two-lock maze. | 20 moves |
| Glacier Relay | Glide into the depot and find room to push both parcels home. | 15 moves |

## Play locally

With Node 22 and a static HTTP server, run the commands below from this folder. The player, its original pixel art and the engine load locally.

```sh
npm run registry
npm run serve
```

Open `http://localhost:8080/`. Choose a cabinet, focus its board and use arrow keys, WASD or the four direction buttons. Undo with Z and restart with R. A link ending in `#j002` opens Midnight Locksmith. The controls include a live position announcement and a text description of each row.

The trusted Pages workflow regenerates `games/index.json` from every merged file and its adding commit. In a folder without history, `node tools/registry/build-games-index.mjs --no-history` builds a local preview with house credit for the three seeds and unknown credit for other entries. The generated index is ignored.

The cabinet wall shows builders, checks and arrivals. Open `?replay=1` to watch the shelf fill, or select an open spot to see its brief and claim link. [Viewer controls and replay recording](docs/LIVE_VIEWER.md)

## Build a cabinet

1. Choose a cabinet slot at the desk. [Add a piece with your own agent](https://loopfunder.com/help-build/puzzle-arcade)
2. Read the item in `desk/items/` and write one JSON file at its `slot_path`. The format guide includes a playable six-move example. [Game format](docs/FORMAT.md)
3. Run `node tools/desk-check/local.mjs games/j004.json`, substituting your slot. A passing check prints the exact shortest win and position count.
4. Open a pull request titled with the slot ID. Include only the new game file. Use the public `lease_ref` on the Lease line. [Contribution rules](CONTRIBUTING.md)

The thirty contribution slots span three tiers. The [cabinet quality guide](docs/QUALITY.md) gives the thresholds, measured examples and comparison budget. The checker enforces the item's size and move minimum, requires every rule to matter, and measures layout distance against every merged cabinet under translations, turns and mirrors. A game that passes is merged automatically: the program is the only gate, and nobody approves a game by hand.

**Your name on a playable arcade cabinet.** Puzzle Arcade shows your public handle beside the accepted microgame where visitors can play it. The credit stays with that game and appears on your contributor page.

## Verification and operation

Run `npm test` with Node 22. The game and checker use the standard library. Tests include an independent simulator, 720 generated comparisons, hostile files, gate and workflow properties, player controls and registry credit. Native history integration tests use temporary repositories when Git is installed.

The pull-request workflow runs the base checkout's trusted gate, checker and final verdict step. It reads the submitted blob as data. The desk's app is the only permitted removal author. The main-branch workflow builds the registry and deploys the static site through Pages. Configure Pages with GitHub Actions as its source and require the `desk-check` status on the protected main branch. [Security model](SECURITY.md)

Code and original player artwork use Apache-2.0. Game files use CC BY 4.0. Credit each game's indexed author when reusing it. [Code licence](LICENSE) · [Game licence](LICENSE-GAMES) · [Notice](NOTICE)
