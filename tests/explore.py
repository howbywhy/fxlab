"""Explore: a 3×3 sheet of options over the stage that you take, keep and walk.

    python3 tests/explore.py
"""
import sys
from playwright.sync_api import sync_playwright
from helpers import launch, report

READY = "() => document.querySelectorAll('#explore .xt').length >= 5 && !document.querySelector('#explore .xg[aria-busy]')"


def main():
    bad = []
    with sync_playwright() as p:
        browser, page, errors = launch(p, viewport=(1280, 800))
        f = page.evaluate
        page.keyboard.press('3')
        page.click('[data-add="finish"]'); page.click('#libList .item[data-id="trt-halftone"]')
        page.wait_for_timeout(300)
        before = f("() => window.fxlab.projectFromState(true)")

        # E opens the sheet: the middle is the work as it stands, eight swaps around it
        page.keyboard.press('e')
        page.wait_for_function(READY, timeout=60000)
        caps = f("() => [...document.querySelectorAll('#explore .xt .cap')].map(x => x.textContent)")
        if len(caps) != 9 or caps[4] != 'As it stands': bad.append(f'sheet captions {caps}')
        if 'Halftone' in caps: bad.append('the current module appears as an option')
        if f("() => window.fxlab.projectFromState(true)") != before:
            bad.append('drawing the sheet changed the work')
        sizes = f("() => [...document.querySelectorAll('#explore .xt')].map(b => b.getBoundingClientRect().height)")
        if min(sizes) < 60: bad.append(f'tiles too small: {sizes}')
        dark = f("""() => [...document.querySelectorAll('#explore .xt canvas')].filter(c => {
          const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let s = 0;
          for (let i = 0; i < d.length; i += 4) s += d[i] + d[i + 1] + d[i + 2]; return s / (d.length / 4) < 3; }).length""")
        if dark > 1: bad.append(f'{dark} options rendered black')

        # taking an option swaps the layer, keeps one undo step and lays out a new sheet
        want = caps[1]
        page.click('#explore .xc:nth-child(2) .xt')
        page.wait_for_function(READY, timeout=60000)
        got = f("() => window.fxlab.FX.byId[window.fxlab.state.stack[0].id].name")
        if got != want: bad.append(f'took {want!r} but Finish has {got!r}')
        if f("() => document.querySelectorAll('#explore .xt .cap')[4].textContent") != 'As it stands': bad.append('no middle after taking')
        f("() => window.fxlab.History.undo()")
        if f("() => window.fxlab.state.stack[0].id") != 'trt-halftone': bad.append('undo did not bring the halftone back')

        # Keep adds to Saved looks without changing the work
        n0 = f("() => window.fxlab.Assets.identity.looks.length")
        page.hover('#explore .xc:nth-child(3)'); page.click('#explore .xc:nth-child(3) .xk')
        if f("() => window.fxlab.Assets.identity.looks.length") != n0 + 1: bad.append('Keep did not add a saved look')
        if f("() => document.querySelectorAll('#explore .xshelf .xs').length") < 1: bad.append('kept strip is empty')

        # Randomise mode gives a full sheet too; Escape closes and the stage is live again
        page.click('#explore [data-mode="random"]')
        page.wait_for_function(READY, timeout=60000)
        page.keyboard.press('Escape')
        if f("() => window.fxlab.App.explore.open"): bad.append('Escape did not close the sheet')
        if f("() => window.fxlab.Engine.W") != f("() => window.fxlab.state.W"): bad.append('engine size not restored')

        bad += [e for e in errors if 'PAGEERROR' in e]
        browser.close()
    return report('explore', bad)


if __name__ == '__main__':
    sys.exit(main())
