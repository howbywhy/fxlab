"""Transparent PNGs as cut-outs: the image's alpha survives Combine and Finish.

    python3 tests/cutout.py
"""
import base64, io, sys
from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright
from helpers import launch, report


def disc_png():
    """An orange disc on a transparent ground, 600×600."""
    im = Image.new('RGBA', (600, 600), (0, 0, 0, 0))
    ImageDraw.Draw(im).ellipse((100, 100, 500, 500), fill=(240, 110, 40, 255))
    buf = io.BytesIO(); im.save(buf, 'PNG')
    return base64.b64encode(buf.getvalue()).decode()


def main():
    bad = []
    with sync_playwright() as p:
        browser, page, errors = launch(p, viewport=(1280, 800))
        f = page.evaluate
        f("""b64 => { const bin = atob(b64), u = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
          const fx = window.fxlab; fx.state.W = 600; fx.state.H = 600; fx.state.sizeId = 'custom';
          fx.loadFile('A', new File([u], 'disc.png', { type:'image/png' })); }""", disc_png())
        page.wait_for_function("() => window.fxlab.Engine.media.A.el && window.fxlab.Engine.media.A.el.fxAlpha === true", timeout=10000)
        if f("() => document.getElementById('cutRow').hidden"): bad.append('the cut-out switch stayed hidden')
        if not f("() => window.fxlab.Engine.cutActive(window.fxlab.state)"): bad.append('cut-outs not active for a transparent PNG')

        # a grain layer must not reach the background, and the background keeps its colour
        f("""() => { const fx = window.fxlab; fx.state.bg = '#204080';
          fx.state.stack.push(fx.makeInst('trt-grain')); fx.refresh(); }""")
        page.wait_for_timeout(300)
        def corner_and_centre():
            return f("""() => { const fx = window.fxlab, E = fx.Engine; fx.renderAt(0);
              const w = E.rw, h = E.rh, px = new Uint8Array(4), gl = E.gl;
              gl.bindFramebuffer(gl.FRAMEBUFFER, null);
              const at = (x, y) => { gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return Array.from(px.slice(0, 3)); };
              return { corner:at(4, 4), centre:at(w >> 1, h >> 1) }; }""")
        on = corner_and_centre()
        if on['corner'] != [32, 64, 128]: bad.append(f"background under grain was {on['corner']}, wanted the flat #204080")
        f("() => { window.fxlab.state.cutout = false; }")
        off = corner_and_centre()
        if off['corner'] == [32, 64, 128]: bad.append('with cut-outs off, grain should reach the background (test is not sensitive)')
        f("() => { window.fxlab.state.cutout = true; window.fxlab.state.transparent = true; }")

        # transparent export takes its alpha from the image
        b64 = f("""async () => { const fx = window.fxlab; fx.App.exporting = true;
          fx.Engine.setSize(fx.state.W, fx.state.H, 1);
          try { const b = await fx.frameBlob(0); const buf = new Uint8Array(await b.arrayBuffer());
            let s = ''; for (const c of buf) s += String.fromCharCode(c); return btoa(s); }
          finally { fx.App.exporting = false; } }""")
        im = Image.open(io.BytesIO(base64.b64decode(b64))).convert('RGBA')
        w, h = im.size
        c, e, m = im.getpixel((w // 2, h // 2)), im.getpixel((5, 5)), im.getpixel((w // 2, h // 2 - int(h * .2)))
        if e[3] != 0: bad.append(f'exported corner alpha {e[3]}, wanted 0')
        if c[3] != 255: bad.append(f'exported centre alpha {c[3]}, wanted 255')
        if not (c[0] > 120 and c[2] < 120): bad.append(f'exported centre colour {c} is not the orange disc')
        im.save('/tmp/cut/cutout-export.png')
        page.screenshot(path='/tmp/cut/cutout-ui.png')

        bad += [e for e in errors if 'PAGEERROR' in e]
        browser.close()
    return report('cutout', bad)


if __name__ == '__main__':
    sys.exit(main())
