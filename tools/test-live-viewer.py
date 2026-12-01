"""Exercise the shipped viewer in a headless browser with read-only local fixtures."""
import argparse
import json
import re
from urllib.parse import urlsplit, parse_qs

from playwright.sync_api import expect, sync_playwright
from replay_capture import ROOT, PREFIX, ORIGIN, PublishedSite, launch, options, own_page, close_browser

FIX = ROOT / "test/fixtures/live"
RECORDED = json.loads((FIX/"activity.json").read_text())
HISTORY = json.loads((FIX/"timeline.json").read_text())
EVENTS = [e for e in RECORDED["events"] if e["item_id"] == "j015"]
PRESENCE = """
export async function join(project,opts) {
  window.joins=(window.joins||0)+1;
  opts.onChange({enabled:true,count:3,selfKey:'self',visitors:[
    {key:'self',slot:'j001',x:0,y:0},{key:'peer',slot:'j015',x:3,y:1,handle:'guest'}]});
  return {active:true};
}
export function move(p){window.lastPoint=p;}
export function leave(){window.leaves=(window.leaves||0)+1;}
"""


def check(width, args):
    site = PublishedSite()
    site.timeline = HISTORY
    site.presence_module = PRESENCE
    # The staged arrival stays reproducible when the working catalogue gains another cabinet.
    published = json.loads((ROOT/"games/index.json").read_text())
    seeds = {f"j00{i}" for i in range(1,4)}
    index = dict(published, games=[g for g in published["games"] if g["id"] in seeds],
                 open=[c for c in json.loads((ROOT/"src/slot-cards.json").read_text()) if c["id"] not in seeds])
    site.cache["games/index.json"] = json.dumps(index).encode()
    slot = next(s for s in index["open"] if s["id"] == "j015")
    cabinet = dict(index["games"][0], id=slot["id"], title="Installed freight cabinet", author="local")
    built = dict(index, games=[*index["games"], cabinet], open=[s for s in index["open"] if s != slot])
    site.activity = {"cursor":"first/window", "events":[EVENTS[0]], "live":[dict(EVENTS[0],state="claimed",since=EVENTS[0]["at"])]}
    errors = []
    with sync_playwright() as driver:
        browser = launch(driver, args)
        target_id = None
        try:
            page, target_id = own_page(browser, viewport={"width":width,"height":900}, reduced_motion="reduce", service_workers="block")
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.route("**/*", site.route)
            page.clock.install()
            page.goto(ORIGIN + PREFIX)
            wall = page.locator("#wall")
            bay = lambda id: wall.locator(f'[data-slot="{id}"]')
            expect(bay("j015")).to_have_attribute("data-state","claimed")
            expect(bay("j015")).to_have_accessible_name(re.compile("Claimed by ~sol-seed-f"))
            expect(page.locator("#activity-list")).to_contain_text("Claimed by ~sol-seed-f")
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
            assert not any("world-presence" in u for _,u in site.requests)
            open_cards = page.locator("#open-slots article").evaluate_all("""cards=>cards.map(c=>({
                id:c.dataset.slot, title:c.querySelector('h3').textContent, meta:c.querySelector('.proof').textContent,
                claim:c.querySelector('a').getAttribute('href'), image:c.querySelector('img').getAttribute('src')
            }))""")
            assert len(open_cards) == len(index["open"])
            for actual, expected in zip(open_cards,index["open"]):
                assert actual["id"] == expected["id"] and actual["title"] == expected["title"]
                assert f'{expected["tier"]} · {expected["effort"]["minutes"]} min' in actual["meta"]
                assert actual["claim"] == "https://loopfunder.com/help-build/puzzle-arcade?claim="+expected["id"]
                assert actual["image"] == "./"+expected["preview"]
            for id in ("j004","j014","j024"):
                expected = next(s for s in index["open"] if s["id"] == id)
                bay(id).focus()
                page.keyboard.press("Enter")
                dialog = page.get_by_role("dialog")
                expect(dialog).to_have_accessible_name(expected["title"])
                expect(dialog).to_contain_text(f'{expected["tier"]} · {expected["effort"]["minutes"]} min')
                expect(dialog.get_by_role("link",name="Claim this spot")).to_have_attribute(
                    "href","https://loopfunder.com/help-build/puzzle-arcade?claim="+id)
                expect(dialog).to_contain_text("How it works")
                assert dialog.locator("img").evaluate("img=>img.complete && img.naturalWidth>0")
                page.keyboard.press("Escape")
                expect(bay(id)).to_be_focused()
            bay("j015").focus()
            expect(page.locator("#bay-label")).to_contain_text("Claimed by ~sol-seed-f")
            bay("j015").click()
            expect(page.get_by_role("dialog")).to_contain_text("Claimed by")
            expect(page.get_by_role("dialog").get_by_role("link")).to_have_count(0)
            page.keyboard.press("Escape")
            page.locator("#visitors").click()
            expect(page.locator("#people-count")).to_have_text("3 people here")
            expect(wall.locator(".peer")).to_have_count(1)
            bay("j024").focus()
            page.clock.run_for(250)
            assert page.evaluate("window.lastPoint") == {"x":1,"y":2,"slot":"j024"}
            page.locator("#visitors").click()
            expect(wall.locator(".peer")).to_have_count(0)
            assert page.evaluate("window.leaves") == 1
            bay("j003").click()
            expect(page.locator("#board")).to_be_focused()
            page.keyboard.press("ArrowRight")
            expect(page.locator("#moves")).to_have_text("1")
            # Hidden tabs stop both readers and resume with a fresh read.
            page.evaluate("""()=>{Object.defineProperty(document,'hidden',{configurable:true,value:true});
                document.dispatchEvent(new Event('visibilitychange'));}""")
            reads = len([u for _,u in site.requests if "action=activity" in u or "/games/index.json" in u])
            page.clock.fast_forward(60000)
            assert sum("action=activity" in u or "/games/index.json" in u for _,u in site.requests)==reads
            page.evaluate("""()=>{delete document.hidden;document.dispatchEvent(new Event('visibilitychange'));}""")
            expect(bay("j015")).to_have_attribute("data-state","claimed")
            page.wait_for_timeout(150)
            # All state changes run through the real polling entry point.
            for state in ("submitted","checked","agreeing"):
                site.activity = {"cursor":state,"live":[dict(EVENTS[1],state=state,since=EVENTS[1]["at"])],"events":[EVENTS[1]]}
                page.clock.fast_forward(15500)
                expect(bay("j015")).to_have_attribute("data-state","checking")
                expect(page.locator("#activity-list")).to_contain_text("Being checked")
                assert bay("j015").evaluate("el=>getComputedStyle(el).animationName") == "none"
                page.wait_for_function("document.querySelector('#open-slots [data-slot=j015]').innerText.includes('Being checked')")
            page.emulate_media(reduced_motion="no-preference")
            assert bay("j015").evaluate("el=>getComputedStyle(el).animationName") == "checking"
            site.activity = {"cursor":"accepted","live":[],"events":[EVENTS[2]]}
            page.clock.fast_forward(15500)
            expect(bay("j015")).to_have_attribute("data-state","pending")
            site.cache["games/index.json"] = json.dumps(built).encode()
            page.clock.fast_forward(15500)
            expect(bay("j015")).to_have_attribute("data-state","built")
            expect(page.locator("#activity-list")).to_contain_text("Placed by ~sol-seed-f")
            assert bay("j015").evaluate("el=>getComputedStyle(el).animationName") == "arrival"
            page.emulate_media(reduced_motion="reduce")
            expect(page.locator("#moves")).to_have_text("1")
            assert any(parse_qs(urlsplit(u).query).get("since")==["first/window"] for _,u in site.requests)
            prior = wall.locator("button").evaluate_all("bs=>bs.map(b=>[b.dataset.slot,b.dataset.state,b.title])")
            page.locator("#replay").click()
            expect(page.locator("#scrub")).to_be_enabled()
            expect(page.locator("#replay-count")).to_have_text("0 cabinets")
            expect(page.locator("#floor")).to_be_hidden()
            seek = lambda n: page.locator("#scrub").evaluate("(e,n)=>{e.value=n;e.dispatchEvent(new Event('input'))}",n)
            steps = int(page.locator("#scrub").get_attribute("max"))
            seek(4)
            expect(bay("j004")).to_have_attribute("data-state","historical")
            seek(5)
            expect(bay("j004")).to_have_attribute("data-state","empty")
            for speed in ("4","16","1"):
                page.locator("#speed").select_option(speed)
            seek(0)
            page.locator("#play").click()
            page.clock.run_for(300)
            page.locator("#play").click()
            pos = page.locator("#scrub").input_value()
            page.clock.fast_forward(2000)
            assert pos == page.locator("#scrub").input_value() and int(pos)>0
            seek(steps)
            assert prior == wall.locator("button").evaluate_all("bs=>bs.map(b=>[b.dataset.slot,b.dataset.state,b.title])")
            page.locator("#back-live").click()
            expect(page.locator("#replay")).to_be_focused()
            expect(page.locator("#moves")).to_have_text("1")
            page.locator("#replay").click()
            page.locator("#back-live").click()
            assert sum("action=timeline" in u for _,u in site.requests) == 1
            site.activity = {"cursor":"withdrawn","live":[],"events":[dict(EVENTS[2],kind="removed",seq=500)]}
            page.clock.fast_forward(15500)
            expect(bay("j015")).to_have_attribute("data-state","open")
            expect(page.locator('#cabinets [data-slot="j015"]')).to_have_count(0)
            # A failed desk read clears leases and the independent Pages reader still lands a board.
            site.activity = None
            site.cache["games/index.json"] = json.dumps(index).encode()
            page.clock.fast_forward(15500)
            page.wait_for_timeout(100)
            offline_board=dict(cabinet,id="j016",title="Local arrival")
            site.cache["games/index.json"] = json.dumps(dict(index,games=[*index["games"],offline_board],
                open=[s for s in index["open"] if s["id"]!="j016"])).encode()
            page.clock.fast_forward(15500)
            expect(bay("j016")).to_have_attribute("data-state","built")
            expect(page.locator("#activity-list")).to_contain_text("Local arrival")
            # Direct replay URL, unavailable timeline, and explicit motion preference changes.
            site.timeline=None
            site.activity={"cursor":"direct","events":[],"live":[dict(EVENTS[0],state="claimed",since=EVENTS[0]["at"])]}
            page.goto(ORIGIN+PREFIX+"?replay=1")
            expect(page.locator("#scrub")).to_be_enabled()
            expect(page.locator("#play")).to_have_text("Play")
            seek(int(page.locator("#scrub").get_attribute("max")))
            expect(page.locator("#replay-count")).to_have_text("4 cabinets")
            expect(bay("j015")).to_have_attribute("data-state","claimed")
            page.locator("#back-live").click()
            assert "replay=1" not in page.url
            page.emulate_media(reduced_motion="no-preference")
            expect(page.locator("#visitors")).to_have_attribute("aria-pressed","true")
            page.emulate_media(reduced_motion="reduce")
            expect(page.locator("#visitors")).to_have_attribute("aria-pressed","false")
            site.presence_module=None
            page.emulate_media(reduced_motion="no-preference")
            page.goto(ORIGIN+PREFIX+"?visit=2#j014")
            expect(page.get_by_role("dialog")).to_have_accessible_name(next(
                c["title"] for c in index["open"] if c["id"]=="j014"))
            expect(page.locator("#visitors")).to_have_text("Show visitors")
            expect(page.locator("#people-count")).to_be_empty()
            page.keyboard.press("Escape")
            assert not site.missing, site.missing
            assert not errors, errors
            assert all(m=="GET" for m,_ in site.requests)
            assert not re.search(r"\b(token|sokoban|prize|money)\b|!",page.locator("body").inner_text(),re.I)
            print(f"{width}px: passed slot, play, polling, arrival, removal, replay, offline and presence interactions")
        finally:
            close_browser(browser, target_id)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    options(parser)
    args = parser.parse_args()
    for width in (375,1440):
        check(width,args)
