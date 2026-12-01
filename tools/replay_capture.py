"""Headless replay capture and Pages-layout fixture for viewer interaction checks."""
import argparse
import json
import math
import mimetypes
from pathlib import Path
import subprocess
import tempfile
from urllib.parse import parse_qs, urlsplit
from urllib.request import urlopen

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
ORIGIN = "https://arcade.invalid"
PREFIX = "/puzzle-arcade/"
DESK = "https://loopfunder.com/api/desk"
TIMELINE = DESK + "?action=timeline&project=puzzle-arcade"
PAGES = "https://loopfunder.github.io" + PREFIX


def public_bytes(url):
    with urlopen(url, timeout=10) as response:
        return response.read()


class PublishedSite:
    """Serve only the assets available under the project prefix in the Pages artifact."""
    def __init__(self):
        self.cache = {}
        self.activity = {"cursor": "", "live": [], "events": []}
        self.timeline = None
        self.presence_module = None
        self.requests = []
        self.missing = []

    def route(self, route):
        request, url = route.request, urlsplit(route.request.url)
        self.requests.append((request.method, request.url))
        if request.method != "GET":
            return route.abort()
        cors = {"Access-Control-Allow-Origin": "*"}
        if url.hostname == "loopfunder.com":
            action = parse_qs(url.query).get("action", [None])[0]
            if url.path == "/api/desk" and action in ("activity", "timeline"):
                data = self.activity if action == "activity" else self.timeline
                if data is not None:
                    return route.fulfill(json=data, headers=cors)
            if url.path == "/js/world-presence.js" and self.presence_module:
                return route.fulfill(body=self.presence_module, content_type="text/javascript", headers=cors)
            return route.abort()
        if url.hostname != "arcade.invalid" or not url.path.startswith(PREFIX):
            return route.abort()
        name = url.path[len(PREFIX):] or "index.html"
        path = ROOT / name
        if ".." in Path(name).parts or not (name in ("index.html", "LICENSE", "LICENSE-GAMES", "NOTICE")
                or name.startswith(("src/", "games/", "thumbs/", "shots/"))):
            self.missing.append(name)
            return route.fulfill(status=404)
        if name not in self.cache and not path.is_file():
            self.missing.append(name)
            return route.fulfill(status=404)
        return route.fulfill(body=self.cache[name] if name in self.cache else path.read_bytes(),
                             content_type=mimetypes.guess_type(name)[0] or "application/octet-stream")


def options(parser):
    parser.add_argument("--browser", help="Path to an installed Chromium executable")
    parser.add_argument("--single-process", action="store_true", help="Use the headless single-process renderer")


def launch(driver, args):
    return driver.chromium.launch(headless=True, executable_path=args.browser,
        args=["--single-process", "--disable-gpu"] if args.single_process else [])


def own_page(browser, **options):
    page = browser.new_page(**options)
    info = page.context.new_cdp_session(page).send("Target.getTargetInfo")["targetInfo"]
    return page, info["targetId"]


def close_browser(browser, target_id):
    # Each launch has its own throwaway profile and exactly one task page.
    browser.close()
    assert not browser.is_connected()
    if target_id:
        print(f"Closed isolated headless browser with page {target_id}")


def capture(args):
    site = PublishedSite()
    if args.timeline:
        site.timeline = json.loads(Path(args.timeline).read_text())
    else:
        try:
            site.timeline = json.loads(public_bytes(TIMELINE))
        except (ValueError, OSError):
            print("History unavailable. Capturing published order.")
    if args.published_data:
        index = json.loads(public_bytes(PAGES + "games/index.json"))
        site.cache["games/index.json"] = json.dumps(index).encode()
        for slot in index["games"] + index["open"]:
            path = slot["preview"]
            if not path.startswith("thumbs/") or ".." in path:
                raise ValueError("Unexpected preview path")
            site.cache[path] = public_bytes(PAGES + path)
    out = ROOT / "shots"
    out.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=out, prefix=".replay-") as work, sync_playwright() as driver:
        browser = launch(driver, args)
        target_id = None
        try:
            page, target_id = own_page(browser, viewport={"width": 1440, "height": 900}, reduced_motion="reduce",
                                    service_workers="block", device_scale_factor=1)
            page.route("**/*", site.route)
            page.goto(ORIGIN + PREFIX + "?replay=1")
            page.wait_for_selector("#scrub:enabled")
            wall = page.locator("#world")
            steps = int(page.locator("#scrub").get_attribute("max"))
            # Hold the stage size constant while dates and captions change.
            playback = page.locator("#playback")
            playback.evaluate("e=>{e.style.minHeight=(e.offsetHeight+24)+'px'}")
            frames = min(steps, 600)
            duration = min(40, steps * .25)
            manifest = []
            for i in range(frames + 1):
                n = math.floor(i * steps / frames)
                page.locator("#scrub").evaluate("(e,n)=>{e.value=n;e.dispatchEvent(new Event('input'))}", n)
                page.evaluate("Promise.all([...document.querySelectorAll('#wall img')].map(i=>i.decode().catch(()=>{})))")
                name = f"frame-{i:04d}.png"
                wall.screenshot(path=Path(work)/name)
                hold = 1.25 if i == frames else duration / frames
                manifest.extend([f"file '{name}'", f"duration {hold:.5f}"])
            manifest.append(f"file '{name}'")
            if site.missing:
                raise ValueError("Missing published assets: " + ", ".join(site.missing))
            (Path(work)/"frames.txt").write_text("\n".join(manifest)+"\n")
            ffmpeg = ["ffmpeg", "-hide_banner", "-loglevel", "error", "-nostdin"]
            subprocess.run(ffmpeg + ["-f", "concat", "-safe", "1", "-i", "frames.txt", "-vf",
                "fps=20,pad=ceil(iw/2)*2:ceil(ih/2)*2", "-pix_fmt", "yuv420p", "-c:v", "libvpx-vp9",
                "-crf", "30", "-b:v", "0", "replay.webm"], cwd=work, check=True)
            wall.screenshot(path=Path(work)/"replay.jpg", quality=88)
            for name in ("replay.webm", "replay.jpg"):
                (Path(work)/name).replace(out/name.replace("replay", "arcade-history"))
            count = page.locator("#replay-count").inner_text()
            rows = len((site.timeline or {}).get("items", []))
            print(f"Rendered {steps} steps from {rows} timeline entries, ending with {count}, "
                  "to shots/arcade-history.webm and shots/arcade-history.jpg")
        finally:
            close_browser(browser, target_id)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    options(parser)
    parser.add_argument("--timeline", help="Use a saved public timeline JSON file")
    parser.add_argument("--published-data", action="store_true", help="Read the public Pages index and previews")
    capture(parser.parse_args())
