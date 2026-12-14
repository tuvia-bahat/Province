/* Province – new-rules prototype: two players on one device (beta). The rules are in rules7.js.
 * It runs inside the normal game screen (#app): same player panels, dock, count slider and menu as the real game; only the board and the rules differ. */
(function (root) {
  'use strict';
  const R = root.Rules7;
  const $ = (id) => document.getElementById(id);
  const S = 60, W = R.N * S, CR = 21, FS = 18;   // square size, board size, base radius, count font
  const COLORS = ['#34c98a', '#3a9cf5'], NAMES = ['Green', 'Blue'];
  let active = false, s = null, hist = [], ui = { R: null, src: null, sheet: null, rolled: false };
  let mode = 'two', paused = false, aiTimer = null;   // 'two' = two people on one device, 'ai' = you (Green) against the computer, 'watch' = computer against itself
  const isAiTurn = () => s.winner === null && (mode === 'watch' || (mode === 'ai' && s.turn === 1));
  const netOf = () => {   // the trained weights (src/net7.js) as typed arrays
    if (!root.NET7) return null;
    if (!root.NET7.f) root.NET7.f = { w1: Float32Array.from(root.NET7.w1), b1: Float32Array.from(root.NET7.b1), w2: Float32Array.from(root.NET7.w2), b2: root.NET7.b2 };
    return root.NET7.f;
  };
  function schedule() {
    clearTimeout(aiTimer); aiTimer = null;
    if (!active || paused || !isAiTurn()) return;
    aiTimer = setTimeout(aiStep, s.roll ? 800 : 550);
  }
  function aiStep() {
    aiTimer = null;
    if (!active || paused || !isAiTurn()) return;
    if (!s.roll) { doRoll(); return; }
    const net = netOf(), c = root.AI7 && net ? root.AI7.choose(s, net, 0, Math.random) : null;
    commit(c ? c.act : { type: 'pass' });
  }

  const fresh = () => ({ R: null, src: null, sheet: null, rolled: false });
  function reset() { s = R.newGame(); hist = []; ui = fresh(); paused = false; $('overlay').hidden = true; render(); }

  // ---------- board ----------
  const cx = (i) => (i % R.N) * S + S / 2, cy = (i) => (R.N - 1 - Math.floor(i / R.N)) * S + S / 2;   // row 1 is at the bottom, like the original game
  const targets = (from) => R.options(s, from);   // where the chosen base can go
  const atk = () => (ui.src !== null ? R.attackPower(s, ui.src) : 0);
  function renderBoard() {
    const svg = $('board'), own = R.owners(s), p = s.turn, color = COLORS[p];
    svg.setAttribute('viewBox', `0 0 ${W} ${W}`);
    const sh = ui.sheet, opts = ui.src !== null && !(sh && sh.kind === 'move') ? targets(ui.src) : [];
    const rolled = s.roll && s.winner === null ? new Set(s.roll.cells) : new Set();
    let h = '';
    for (let i = 0; i < R.CELLS; i++) {   // the squares: a closed territory has its owner's light colour, the lit ones are yellow (grey where you cannot enter)
      const x = cx(i) - S / 2 + 2, y = cy(i) - S / 2 + 2, mine = own[i] !== null;
      const cls = rolled.has(i) ? (R.blocked(s, i) ? ' off' : ' lit') : mine ? ' c' + own[i] : '';
      h += `<rect class="sq7${cls}" x="${x}" y="${y}" width="${S - 4}" height="${S - 4}" rx="9"/>`;
      if (mine) h += `<rect class="sq7-own" x="${x + 1.5}" y="${y + 1.5}" width="${S - 7}" height="${S - 7}" rx="8" stroke="${COLORS[own[i]]}"/>`;
    }
    if (sh && sh.to !== undefined) h += `<line class="drag-line" x1="${cx(sh.from)}" y1="${cy(sh.from)}" x2="${cx(sh.to)}" y2="${cy(sh.to)}" stroke="${color}"/>`;
    const dests = sh && sh.to !== undefined ? [sh.to] : opts.map((o) => o.to);
    for (let i = 0; i < R.CELLS; i++) {
      const c = s.cells[i], x = cx(i), y = cy(i), dest = dests.includes(i);
      if (dest) h += `<circle class="ring-dest" cx="${x}" cy="${y}" r="${CR + 5}" stroke="${color}"/>`;
      if (sh && sh.kind === 'adjust' && sh.cell === i) h += `<circle class="ring-dest" cx="${x}" cy="${y}" r="${CR + 5}" stroke="${color}"/>`;
      else if (ui.src === i) h += `<circle class="ring-float" cx="${x}" cy="${y}" r="${CR + 5}"/>`;
      if (c.o !== null) h += `<circle data-i="${i}" class="base p${c.o}${dest ? ' dest' : ''}" cx="${x}" cy="${y}" r="${CR}"/><text data-i="${i}" class="cnt" style="font-size:${FS}px" x="${x}" y="${y + 1}">${c.n}</text>`;
    }
    for (const o of opts) if (o.type === 'attack') {   // what the attack would kill
      const x = cx(o.to) + CR - 2, y = cy(o.to) - CR + 4;
      h += `<circle class="g7-hit" cx="${x}" cy="${y}" r="11"/><text class="cnt" style="font-size:11px" x="${x}" y="${y + 1}">−${Math.min(atk(), s.cells[o.to].n)}</text>`;
    }
    svg.innerHTML = h;
  }

  // ---------- panels (same markup as the real game) ----------
  const dieHtml = (n, roll) => `<span class="die${roll ? ' roll' : ''}">${n}</span>`;
  const IC = {
    prov: '<svg class="ic" viewBox="0 0 16 16"><path d="M4.5 1.5h7v4.2a3.5 3.5 0 0 1-7 0z" fill="currentColor"/><path d="M4.5 3H2.5c0 2.6 1 3.8 2.4 4M11.5 3h2c0 2.6-1 3.8-2.4 4" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/><path d="M8 9.2V12M5.2 14.5h5.6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" fill="none"/></svg>',
    sold: '<svg class="ic" viewBox="0 0 16 16"><path d="M8 0.8l1.7 2.2v7H6.3V3z" fill="currentColor"/><rect x="3.8" y="10" width="8.4" height="1.7" rx=".8" fill="currentColor"/><rect x="7.1" y="11.7" width="1.8" height="2.4" fill="currentColor"/><circle cx="8" cy="14.7" r="1.1" fill="currentColor"/></svg>',
    dead: '<svg class="ic" viewBox="0 0 16 16"><path d="M8 1.2v11.6M4 5h8M2 14.6h12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  };
  function renderPanels() {
    for (const p of [0, 1]) {
      const el = $('pl' + p);
      el.style.setProperty('--c', COLORS[p]);
      el.className = 'pl' + (s.turn === p && s.winner === null ? ' active' : '');
      const terr = R.territorySize(s, p);
      const tot = R.SOLDIERS, reserve = R.camp(s, p), lost = s.graveyard[p], onB = tot - reserve - lost;
      const w = (n) => (100 * n / tot).toFixed(2) + '%';
      const dice = s.roll && s.winner === null && s.turn === p ? `<span class="dice">${dieHtml(s.roll.w, ui.rolled)}${dieHtml(s.roll.b, ui.rolled)}</span>` : '';
      el.innerHTML = `<div class="head"><span class="swatch"></span><span class="nm">${NAMES[p]}</span><span class="tag">${mode === 'ai' ? (p === 0 ? 'You' : 'CPU') : mode === 'watch' ? 'AI' : ''}</span>${dice}</div>
        <div class="grid"><div class="line" title="On board ${onB} · Lost ${lost}">${IC.sold}<span class="num">${reserve}</span><div class="sbar"><i class="r" style="width:${w(reserve)}"></i><i class="b" style="width:${w(onB)}"></i></div></div>
        <div class="line provline" title="Closed territory ${terr} of ${R.WIN} needed">${IC.prov}<span class="num">${terr}</span><div class="sbar"><i class="r" style="width:${Math.min(100, 100 * terr / R.WIN).toFixed(2)}%"></i></div></div>
        <div class="line">${IC.dead}<span class="num">${lost}</span><div class="sbar"><i class="d" style="width:${w(lost)}"></i></div></div></div>`;
    }
  }

  // ---------- dock (same buttons and count slider as the real game) ----------
  function renderDock() {
    const msg = $('msg'), ctl = $('controls'), p = s.turn;
    ctl.textContent = ''; msg.innerHTML = '';
    $('dock').classList.toggle('sheeting', !!ui.sheet);
    const row = () => { const r = document.createElement('div'); r.className = 'row'; ctl.appendChild(r); return r; };
    const add = (parent, text, cls, fn) => { const b = document.createElement('button'); b.className = 'btn ' + cls; b.textContent = text; b.onclick = fn; parent.appendChild(b); return b; };
    if (s.winner !== null) { msg.innerHTML = `<b style="color:${COLORS[s.winner]}">${NAMES[s.winner]}</b> wins`; add(row(), 'New game', 'wide', reset); return; }
    if (isAiTurn()) { msg.innerHTML = `<b style="color:${COLORS[p]}">${NAMES[p]}</b> · ${paused ? 'Paused' : s.roll ? 'Thinking…' : 'Rolling…'}`; return; }
    if (!s.roll) { add(row(), 'Roll dice', 'wide', () => doRoll()); return; }
    const sh = ui.sheet;
    if (sh) {
      const box = document.createElement('div'); box.className = 'sheet';
      const names = { add: s.cells[sh.cell].o === p ? 'Reinforce' : 'Land', withdraw: 'Withdraw' };
      const toggle = sh.modes && sh.modes.length > 1 ? `<div class="seg mini" id="modeSeg">${sh.modes.map((m) => `<button data-m="${m}" class="${m === sh.mode ? 'on' : ''}">${names[m]}</button>`).join('')}</div>` : '';
      const cap = !toggle ? `<div class="cap">${sh.cap || names[sh.mode]}</div>` : '';
      sh.count = Math.max(sh.min, Math.min(sh.max, sh.count));
      box.innerHTML = `${toggle}${cap}
        <div class="srow"><div class="num" id="shNum"></div><button class="pm" id="minus" aria-label="Less">−</button><input type="range" id="rng" min="${sh.min}" max="${sh.max}" step="1" aria-label="Soldiers"><button class="pm" id="plus" aria-label="More">+</button><button class="pm ok" id="ok" aria-label="Confirm">✓</button><button class="pm x" id="cancel" aria-label="Cancel">✕</button></div>`;
      ctl.appendChild(box);
      const rng = box.querySelector('#rng');
      const view = () => {
        box.querySelector('#shNum').innerHTML = `${sh.count}`;
        rng.value = sh.count;
        rng.style.setProperty('--p', (sh.max === sh.min ? 100 : ((sh.count - sh.min) / (sh.max - sh.min)) * 100) + '%');
      };
      const set = (v) => { sh.count = Math.max(sh.min, Math.min(sh.max, v)); view(); };
      box.querySelector('#minus').onclick = () => set(sh.count - 1);
      box.querySelector('#plus').onclick = () => set(sh.count + 1);
      rng.oninput = (e) => set(+e.target.value);
      const sg = box.querySelector('#modeSeg'); if (sg) sg.onclick = (e) => { const bt = e.target.closest('button'); if (bt && bt.dataset.m !== sh.mode) { setMode(sh, bt.dataset.m); render(); } };
      view();
      box.querySelector('#cancel').onclick = () => { ui.sheet = null; render(); };
      box.querySelector('#ok').onclick = () => commit(sh.build(sh.count));
      return;
    }
    const r = row();
    if (ui.src !== null) { if (targets(ui.src).some((o) => o.type === 'attack')) msg.innerHTML = `Attack power ${atk()}`; add(r, 'Cancel', 'soft sm', () => { ui.src = null; render(); }); return; }
    add(r, 'Pass', 'soft', () => commit({ type: 'pass' }));   // one roll per turn
  }

  function render() {
    renderPanels(); renderBoard(); ui.rolled = false; renderDock();
    $('logBox').innerHTML = s.log.slice(-40).reverse().map((l) => `<div>${l}</div>`).join('') || '<div>No moves yet</div>';
    $('undoBtn').textContent = mode === 'watch' ? (paused ? 'Resume' : 'Pause') : 'Undo'; $('undoBtn').hidden = false; $('undoBtn').disabled = mode === 'watch' ? s.winner !== null : hist.length === 0;
    $('speedBtn').hidden = true; $('tutBtn').hidden = true;
    const o = $('overlay');
    if (s.winner !== null) {
      $('winTitle').innerHTML = mode === 'ai' ? `<span style="color:${COLORS[s.winner]}">${s.winner === 0 ? 'You win' : 'Computer wins'}</span>` : `<span style="color:${COLORS[s.winner]}">${NAMES[s.winner]}</span> wins`;
      $('winText').hidden = true; $('winTrain').hidden = true; $('winCommunity').hidden = true; $('winNew').textContent = 'New game';
      o.dataset.dismissed = ''; o.hidden = false;
    } else o.hidden = true;
    schedule();
  }

  // ---------- actions ----------
  function doRoll() {
    s = R.roll(s, 1 + Math.floor(Math.random() * R.N), 1 + Math.floor(Math.random() * R.N)); ui = fresh(); ui.rolled = true;
    renderPanels(); renderBoard(); renderDock(); ui.rolled = false;
    schedule();
  }
  function commit(act) {
    let ns;
    try { ns = R.apply(s, act); } catch (e) { ui = fresh(); render(); return; }
    hist.push(s); s = ns; ui = fresh(); render();
  }
  function undo() {
    if (!hist.length) return;
    s = hist.pop();
    if (mode === 'ai') while (s.turn !== 0 && hist.length) s = hist.pop();   // back to your own turn
    ui = fresh(); render();
  }
  function setMode(sh, m) {
    const p = s.turn; sh.mode = m;
    if (m === 'add') { sh.min = 1; sh.max = R.camp(s, p); sh.count = Math.min(sh.max, 4); sh.build = (n) => ({ type: 'land', to: sh.cell, count: n }); }
    else if (m === 'withdraw') { sh.min = 1; sh.max = s.cells[sh.cell].n; sh.count = sh.max; sh.build = (n) => ({ type: 'withdraw', from: sh.cell, count: n }); }
  }
  function openAdjust(i) {   // a tap on a lit square: the count slider opens at once (land / reinforce, withdraw); a lit base also lights its targets
    const modes = [];
    if (R.canLand(s, i)) modes.push('add');
    if (R.isSource(s, i)) modes.push('withdraw');
    ui = fresh(); ui.src = R.isSource(s, i) ? i : null;
    if (modes.length) { ui.sheet = { kind: 'adjust', cell: i, modes, cap: '' }; setMode(ui.sheet, modes[0]); }
    render();
  }
  // a chosen target: an attack happens at once (nothing to choose); a move or transport opens the count slider
  function openMove(from, t) {
    if (t.type === 'attack') { commit({ type: 'attack', from, to: t.to }); return; }
    const n = s.cells[from].n;
    ui = fresh(); ui.sheet = { kind: 'move', from, to: t.to, cell: t.to, mode: 'move', min: 1, max: n, count: n, cap: t.type === 'transport' ? 'Transport' : 'Move', build: (c) => ({ type: t.type, from, to: t.to, count: c }) };
    render();
  }
  function cellAt(e) {
    const bb = $('board').getBoundingClientRect(), sc = W / bb.width;
    const x = Math.floor(((e.clientX - bb.left) * sc) / S), y = R.N - 1 - Math.floor(((e.clientY - bb.top) * sc) / S);
    return x < 0 || x >= R.N || y < 0 || y >= R.N ? null : R.idx(x, y);
  }
  let down = null;
  function onDown(e) {
    if (!active || s.winner !== null || !s.roll || isAiTurn() || (e.pointerType === 'mouse' && e.button !== 0)) return;
    if (ui.sheet && ui.sheet.kind === 'move') { down = null; return; }
    down = { i: cellAt(e), x: e.clientX, y: e.clientY };
  }
  function onUp(e) {
    const d = down; down = null;
    if (!active || !d || s.winner !== null || !s.roll) return;
    const j = cellAt(e), i = d.i;
    if (i === null) return;
    if (j !== null && j !== i && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 12) {   // drag a base to a square: move / transport
      const t = targets(i).find((q) => q.to === j);
      if (t) openMove(i, t);
      return;
    }
    const prev = ui.src;
    if (prev !== null) {   // a base is picked: tap a lit square to go there
      const tg = targets(prev).find((q) => q.to === i);
      if (tg) { openMove(prev, tg); return; }
    }
    if (R.lit(s, i)) { openAdjust(i); return; }
    ui = fresh(); render();
  }

  // ---------- hooking into the normal screen ----------
  function open(m) {
    if (!R) return;
    mode = m || 'two'; paused = false; s = null;
    active = true; document.body.classList.add('g7on');   // hides the tutorial offer while the prototype is on screen
    for (const id of ['lobby', 'startModal', 'nameModal', 'overlay', 'coach']) { const el = $(id); if (el) el.hidden = true; }
    $('app').classList.remove('flip'); $('logBox').hidden = true;
    if (!s) { s = R.newGame(); hist = []; ui = fresh(); }
    render();
  }
  function close() { active = false; clearTimeout(aiTimer); aiTimer = null; document.body.classList.remove('g7on'); $('overlay').hidden = true; $('speedBtn').hidden = true; }
  function init() {
    if (!R || !$('app')) return;
    $('board').addEventListener('pointerdown', onDown);
    $('board').addEventListener('pointerup', onUp);
    // the menu buttons of the normal screen: Undo steps back here, Lobby leaves; the rest of the real handlers must not run
    $('bar').addEventListener('click', (e) => {
      if (!active) return;
      const b = e.target.closest('button'); if (!b) return;
      if (b.id === 'undoBtn') { e.stopPropagation(); if (mode === 'watch') { paused = !paused; render(); } else undo(); document.getElementById('bar').classList.remove('open'); $('menuBtn').setAttribute('aria-expanded', false); }
      else if (b.id === 'newBtn') close();
    }, true);
    $('winNew').addEventListener('click', (e) => { if (!active) return; e.stopImmediatePropagation(); reset(); }, true);
  }

  root.Game7 = { open, close, reset, get active() { return active; }, get state() { return s; }, get ui() { return ui; }, setState(ns) { s = ns; ui = fresh(); render(); } };   // setState: test hook
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})(window);
