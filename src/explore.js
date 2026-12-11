/* ---------------- Explore: a contact sheet of options on your own images ----------------
   The stage becomes a 3×3 sheet. The middle is the work as it stands; the eight around it
   are nearby options, made one of three ways:
   - Swap: the layer you last touched, swapped for its neighbours in picker order
     (or, with "Across", for the first module of the neighbouring categories)
   - Randomise: eight runs of Randomise inside its current scope
   - Language: eight variations of the pinned controls, from a fresh seed
   Taking one makes it the middle and lays out a new sheet around it, so you walk.
   Keep puts an option in Saved looks without taking it, and the kept strip under the
   sheet holds everything kept so far. Nothing here is saved in the project except what
   you take; kept looks live with the other saved looks. */
const Explore = (() => {
  const X = { open:false, mode:'swap', far:false, tiles:[], busy:0 };
  let box, grid, head, shelf, note;

  const swapTarget = () => {
    const tg = stepTarget(), pool = stepPool(tg.eligible);
    let idx = -1, cur = null;
    if (tg.list){ idx = tg.list.findIndex(i => i.uid === App.stepUid); if (idx < 0) idx = tg.list.length - 1; cur = tg.list[idx] || null; }
    else cur = state.base;
    return { ...tg, pool, idx, cur };
  };

  /* Run fn against the live state, read the result as a look, then put every list back as
     it was. Lists are restored by reference so uids, open cards and feedback stay put. */
  function sample(fn){
    const keep = { base:state.base, stack:state.stack.slice(), A:state.sources.A.process.slice(), B:state.sources.B.process.slice() };
    const lang = Language.count() ? Language.snapshot() : null;
    try { if (fn() === false) return null; return lookFromState(); }
    finally {
      state.base = keep.base; state.stack = keep.stack;
      state.sources.A.process = keep.A; state.sources.B.process = keep.B;
      if (lang) Language.restore(lang);
    }
  }

  function candidates(){
    const out = [];
    if (X.mode === 'swap'){
      const tg = swapTarget(); if (!tg.pool.length) return out;
      const at = tg.cur ? tg.pool.findIndex(m => m.id === tg.cur.id) : -1;
      const cats = CATS.filter(c => tg.pool.some(m => m.cat === c.id)).map(c => c.id);
      const seen = new Set(tg.cur ? [tg.cur.id] : []);
      for (const d of [-4, -3, -2, -1, 1, 2, 3, 4]){
        let m;
        if (X.far){
          const ci = at < 0 ? 0 : cats.indexOf(tg.pool[at].cat);
          const cat = cats[((ci + d) % cats.length + cats.length) % cats.length];
          const inCat = tg.pool.filter(x => x.cat === cat);
          m = inCat[Math.floor(Math.random() * inCat.length)];
        } else m = tg.pool[(((at < 0 ? 0 : at) + d) % tg.pool.length + tg.pool.length) % tg.pool.length];
        if (!m || seen.has(m.id)) continue; seen.add(m.id);
        out.push({ name:m.name, look:sample(() => {
          if (!tg.list){ state.base = makeInst(m.id); return; }
          const list = tg.kind === 'finish' ? state.stack : state.sources[tg.kind.slice(-1)].process;
          const inst = makeInst(m.id);
          if (tg.cur){ inst.on = tg.cur.on !== false; list[tg.idx] = inst; } else list.push(inst);
        }) });
      }
    } else if (X.mode === 'random'){
      const s = App.randScope;
      for (let k = 0; k < 8; k++) out.push({ name:'', look:sample(() => {
        if (s.prepareA) randomPrepare('A');
        if (s.prepareB) randomPrepare('B');
        if (s.combine && combinePool(s).length) randomCombine(s);
        if (s.finish) randomFinish(s);
      }) });
      out.forEach(o => { o.name = [o.look.base, ...o.look.stack].map(i => (FX.byId[i.id] || {}).name).filter(Boolean).slice(0, 3).join(' · '); });
    } else {
      if (!Language.count()) return out;
      X.seed = Language.newSeed();
      const snap = Language.snapshot(), far = App.langStrength || .7;
      for (let k = 1; k <= 8; k++) out.push({ name:`${Language.seedString(X.seed)} · ${k}`, look:sample(() => { Language.restore(snap); Language.apply(Language.variation(X.seed, k, far, snap)); }) });
    }
    return out.filter(o => o.look);
  }

  /* render looks at tile size; same pattern as the Language board, then put the work back */
  async function render(looks, w, h){
    const saved = { keep:{ base:state.base, stack:state.stack, A:state.sources.A.process, B:state.sources.B.process },
      W:state.W, H:state.H, t:App.t, playing:App.playing, exporting:App.exporting };
    const out = [];
    App.exporting = true; App.playing = false;
    try {
      Object.assign(state, { W:w, H:h }); Engine.setSize(w, h, 1);
      const t = stillTime();
      for (const look of looks){
        if (look) applyLook(look, true);
        else { state.base = saved.keep.base; state.stack = saved.keep.stack; state.sources.A.process = saved.keep.A; state.sources.B.process = saved.keep.B; }
        resetAllFeedback(); if (hasFeedback()) await preroll(t, .5);
        renderAt(t);
        const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(Engine.canvas, 0, 0, w, h); out.push(c);
        resetAllFeedback();
        await new Promise(r => setTimeout(r, 0));
      }
    } finally {
      state.base = saved.keep.base; state.stack = saved.keep.stack; state.sources.A.process = saved.keep.A; state.sources.B.process = saved.keep.B;
      Object.assign(state, { W:saved.W, H:saved.H }); App.exporting = saved.exporting; App.playing = saved.playing; App.t = saved.t;
      applySize(); resetAllFeedback(); markDirty();
    }
    return out;
  }

  function tileSize(){
    const r = box.getBoundingClientRect(), a = state.W / state.H;
    const sub = box.querySelector('.xsub').offsetHeight;
    const aw = (r.width - 48 - 16) / 3, ah = (r.height - head.offsetHeight - sub - shelf.offsetHeight - 26 - 32 - 16) / 3;
    let w = Math.max(80, Math.min(aw, ah * a)); let h = w / a;
    const cap = 360 / Math.max(w, h); if (cap < 1){ w *= cap; h *= cap; }
    return { w:Math.round(w), h:Math.round(h), cssW:Math.floor(Math.max(80, Math.min(aw, ah * a))) };
  }

  function label(){
    if (X.mode === 'swap'){
      const tg = swapTarget();
      const name = tg.cur ? (FX.byId[tg.cur.id] || {}).name : null;
      return name ? `Swapping ${tg.label}${tg.list && tg.list.length > 1 ? ` layer ${tg.idx + 1}` : ''}: ${name}` : `Adding a first ${tg.label} layer`;
    }
    if (X.mode === 'random') return 'Randomise, inside the scope set in its menu';
    return Language.count() ? `Varying the ${Language.count()} pinned control${Language.count() > 1 ? 's' : ''}` : 'Pin controls in the Language tab to vary them here';
  }

  async function draw(){
    if (!X.open) return;
    clearTimeout(X.timer);
    const my = ++X.busy;
    note.textContent = label();
    const list = candidates();
    const sz = tileSize();
    grid.style.setProperty('--tw', sz.cssW + 'px');
    grid.setAttribute('aria-busy', 'true');
    grid.querySelectorAll('button.xt').forEach(b => b.classList.add('stale'));
    const looks = list.map(o => o.look);
    looks.splice(Math.min(4, looks.length), 0, null);   /* the middle is the work as it stands */
    X.rendering = true;
    let pics;
    try { pics = await render(looks, sz.w, sz.h); } finally { X.rendering = false; }
    if (my !== X.busy || !X.open) return;
    grid.innerHTML = ''; grid.removeAttribute('aria-busy');
    const names = list.map(o => o.name); names.splice(Math.min(4, names.length), 0, 'As it stands');
    X.tiles = looks.map((look, i) => ({ look, name:names[i], pic:pics[i] }));
    X.tiles.forEach((t, i) => {
      const b = el('button', 'xt' + (t.look ? '' : ' here')); b.type = 'button';
      b.append(t.pic, el('span', 'cap', t.name || ''));
      b.setAttribute('aria-label', t.look ? `Take ${t.name || `option ${i + 1}`}` : 'The work as it stands');
      b.title = t.look ? 'Take this one: it becomes the middle' : 'As it stands';
      b.onclick = () => { if (t.look) take(t); };
      const cell = el('div', 'xc'); cell.append(b);
      if (t.look){
        const k = el('button', 'ghost xk', 'Keep'); k.type = 'button'; k.title = 'Keep in Saved looks without taking it'; k.setAttribute('aria-label', `Keep ${t.name || `option ${i + 1}`}`);
        k.onclick = () => { keep(t); k.textContent = 'Kept'; k.disabled = true; };
        cell.append(k);
      }
      grid.append(cell);
    });
    renderShelf();
  }

  function take(t){
    const idx = X.mode === 'swap' ? swapTarget().idx : -1;
    applyLook(t.look);
    /* the layer you were swapping stays the one [ ] and the sheet work on */
    const tg = stepTarget();
    if (tg.list && idx >= 0 && tg.list[idx]) App.stepUid = tg.list[idx].uid;
    if (X.mode === 'language') refreshInspector();
    draw();
  }

  function thumbOf(pic){
    const c = document.createElement('canvas'), s = 240 / Math.max(pic.width, pic.height);
    c.width = Math.round(pic.width * s); c.height = Math.round(pic.height * s);
    c.getContext('2d').drawImage(pic, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', .8);
  }
  function keep(t){
    const d = SYS();
    d.looks.push({ id:'l' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), name:t.name || `Look ${d.looks.length + 1}`, thumb:thumbOf(t.pic), data:t.look });
    Assets.saveIdentity(true); renderShelf();
    toast(`Kept “${t.name || 'this'}” in Saved looks`);
  }
  function renderShelf(){
    shelf.innerHTML = '';
    const looks = SYS().looks;
    shelf.append(el('b', null, looks.length ? `Kept (${looks.length})` : 'Kept'));
    if (!looks.length){ shelf.append(el('span', 'hint2', 'Press Keep under an option to hold on to it while you go on looking.')); return; }
    const row = el('div', 'xrow');
    looks.slice().reverse().forEach(lk => {
      const b = el('button', 'xs'); b.type = 'button'; b.style.backgroundImage = `url("${lk.thumb}")`;
      b.title = `${lk.name}: take it`; b.setAttribute('aria-label', `Take kept look ${lk.name}`);
      b.onclick = () => { applyLook(lk.data); draw(); };
      row.append(b);
    });
    shelf.append(row);
  }

  function build(){
    box = el('div'); box.id = 'explore'; box.hidden = true; box.setAttribute('role', 'region'); box.setAttribute('aria-label', 'Explore options');
    head = el('div', 'xh');
    const seg = el('div', 'modeseg'); seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', 'How to find options');
    [['swap', 'Swap a layer', 'Swap the layer you last touched for its neighbours'], ['random', 'Randomise', 'Eight runs of Randomise inside its scope'], ['language', 'Vary the language', 'Eight variations of the pinned controls']].forEach(([id, t, tip]) => {
      const b = el('button', null, t); b.type = 'button'; b.dataset.mode = id; b.title = tip;
      b.onclick = () => { X.mode = id; sync(); draw(); };
      seg.append(b);
    });
    const far = el('label', 'chk'); far.title = 'Swap across categories instead of to the next modules in the list';
    const fi = el('input'); fi.type = 'checkbox'; fi.id = 'xFar'; fi.onchange = () => { X.far = fi.checked; draw(); }; far.append(fi, ' Across categories');
    const more = el('button', null, 'More'); more.type = 'button'; more.title = 'A fresh sheet of options (R)'; more.onclick = () => draw();
    const close = el('button', 'ghost', 'Done'); close.type = 'button'; close.title = 'Back to the single picture (Esc or E)'; close.onclick = () => toggle(false);
    note = el('span', 'xn');
    head.append(seg, far, more, el('span', 'sp'), close);
    const sub = el('div', 'xsub'); sub.append(note);
    grid = el('div', 'xg');
    shelf = el('div', 'xshelf');
    box.append(head, sub, grid, shelf);
    $('#stageWrap').append(box);
    sync();
  }
  function sync(){
    box.querySelectorAll('.modeseg button').forEach(b => { const on = b.dataset.mode === X.mode; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
    box.querySelector('#xFar').closest('label').style.display = X.mode === 'swap' ? '' : 'none';
    const lang = box.querySelector('[data-mode="language"]'); lang.disabled = !Language.count();
    if (X.mode === 'language' && !Language.count()) X.mode = 'swap';
  }

  function toggle(on = !X.open){
    if (App.player) return;
    if (!box) build();
    X.open = on; box.hidden = !on;
    document.body.classList.toggle('exploring', on);
    const btn = $('#btnExplore'); if (btn){ btn.classList.toggle('on', on); btn.setAttribute('aria-pressed', String(on)); }
    if (on){ sync(); draw(); box.querySelector('.modeseg button.on').focus(); }
    else { X.busy++; markDirty(); }
  }
  /* switching tabs changes what Swap works on, so the sheet follows */
  X.refresh = () => { if (X.open){ sync(); draw(); } };
  /* an edit in the panel while the sheet is open lays out a fresh sheet once you pause */
  X.edited = () => { if (!X.open || X.rendering) return; clearTimeout(X.timer); X.timer = setTimeout(draw, 700); };
  X.toggle = toggle;
  X.draw = draw;
  return X;
})();
App.explore = Explore;
