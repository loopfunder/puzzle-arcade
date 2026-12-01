# Watching the cabinet wall

Open the arcade’s root page to watch the wall. Select a lit cabinet to play. Focus or tap another spot to see its commission, estimated time and requirements. “Claim this spot” opens that specific item on the public board. A direct fragment such as `#j014` opens its card when available. The board handles reservations.

The wall and the play station share the same catalogue. Striped cabinets identify a builder, and a pulsing outline means a check is underway. The activity strip names the cabinet and builder. A board becomes playable when its data appears in the published shelf. The player keeps its current move history through unrelated updates.

## Replay and visitors

Open `?replay=1` or select Replay. The slider moves one placement or withdrawal at a time. Play, pause, speed and Return to live work from the keyboard. Early cabinets without a recorded date appear in stable ID order. A historical outline stands in for a withdrawn cabinet whose board is unavailable. The final frame uses the current shelf and its known live states. Reduced motion starts replay paused, removes animation and leaves visitors off until requested.

Visitor dots share a fixed cabinet address across desktop and mobile layouts. Hide visitors leaves the optional presence channel. A hidden page or replay also leaves it. The viewer displays the count supplied by the public module.

## Data and Pages layout

The viewer reads `./games/index.json` and the previews it names. Its independent activity reader sends the last opaque cursor as `since`. Both readers run every 15 seconds while visible in live mode. A failed reader backs off to at most four minutes. The most recent valid local catalogue stays playable during errors. Desk history contributes times and credits. Playable boards always come from the static site.

`src/slot-cards.json` contains public display fields for the commissioned slots. It supplies the brief for a built slot that reopens before a Pages rebuild. Current open entries from the published index take precedence. The parity test compares the packaged copy with the public item records. The Pages workflow already includes `src/`, `games/`, `thumbs/` and `shots/`.

## Headless checks and recording

The website runs as static HTML, CSS and JavaScript. The optional development commands below use an existing Python 3 with Playwright and an installed Chromium executable. Recording also requires FFmpeg with VP9 encoding. The Node test suite runs independently of these tools.

```sh
node --test test/live-world.test.mjs test/world-presence.test.mjs test/play-cabinets.test.mjs
python3 -B tools/test-live-viewer.py --browser /path/to/chrome-headless-shell
node tools/make-replay.mjs --browser /path/to/chrome-headless-shell
```

For a constrained macOS host, append `--single-process`. The browser checks exercise both 375 px and 1440 px using an isolated project-prefix origin and intercepted desk and presence fixtures. The recorder drives the actual replay slider headlessly. It writes `shots/arcade-history.webm` and `shots/arcade-history.jpg` after encoding succeeds.

Recording normally uses the local generated index and a public timeline GET. Pass `--published-data` to read the hosted Games index and its thumbnails while rendering the local viewer revision. Pass `--timeline test/fixtures/live/timeline.json` to replay the saved history sample. The capture harness blocks presence traffic and claim navigation.
