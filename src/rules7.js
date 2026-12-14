/* Province – new-rules prototype (beta): engine. Works in the browser (window.Rules7) and in Node (module.exports).
 *
 * Board: 6x6 squares, no provinces, rivers or bridges. 36 soldiers each. Squares are adjacent side to side only (not diagonally).
 * A turn: roll the dice once. The first is x (column), the second y (row): the whole column and the whole row are lit (11 squares).
 * One action per turn:
 *   land      new soldiers on a lit square (empty or your base; not in closed enemy territory)
 *   withdraw  soldiers from a lit base back to camp
 *   move      from a lit base to an adjacent square (no enemy base, not closed enemy territory)
 *   attack    from a lit base on an adjacent enemy base: kills min(your soldiers there, size of your territory) enemy soldiers.
 *             Your soldiers stay as they are; nothing is occupied.
 *   transport from a lit base, in a straight line through its territory
 *   pass
 * A territory is bases adjacent to each other, and the squares they enclose.
 * Closing: when a territory (with the help of the board edges) encloses at least one square, the whole territory and the enclosed
 * squares become closed and all of them count, also bases added to it later. Open enemy bases inside are removed. A part holding closed enemy squares cannot be enclosed.
 * The enclosed part is any part that is not the biggest one, or that does not reach the edge of the board.
 * Closed is not permanent: it is worked out again from the bases after every action, so a wall that breaks (moved, withdrawn
 * or attacked) opens the territory. The enemy cannot land or move into closed squares, but can attack bases there from outside.
 * Win: your closed squares (they need not touch) are at least 19 at the end of your turn.
 */
(function (root) {
  'use strict';
  const N = 6, CELLS = N * N, SOLDIERS = 36, WIN = Math.floor(CELLS / 2) + 1, MAX_ROLLS = 1;
  const idx = (x, y) => y * N + x;
  const xy = (i) => [i % N, Math.floor(i / N)];
  const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const NB = Array.from({ length: CELLS }, (_, i) => {
    const [x, y] = xy(i);
    return DIRS.map(([dx, dy]) => [x + dx, y + dy]).filter(([a, b]) => a >= 0 && a < N && b >= 0 && b < N).map(([a, b]) => idx(a, b));
  });
  const neighbors = (i) => NB[i];
  const onEdge = (i) => NB[i].length < 4;
  let QUIET = false;   // the trainer switches the game log off for speed
  const log = (s, m) => { if (!QUIET) s.log.push(m); };
  const clone = (s) => ({ size: s.size, cells: s.cells.map((c) => ({ o: c.o, n: c.n })), own: s.own.slice(), graveyard: s.graveyard.slice(), turn: s.turn, rolls: s.rolls, roll: s.roll ? { w: s.roll.w, b: s.roll.b, cells: s.roll.cells.slice() } : null, winner: s.winner, log: QUIET ? [] : s.log.slice() });

  function newGame() {
    return { size: N, cells: Array.from({ length: CELLS }, () => ({ o: null, n: 0 })), own: new Array(CELLS).fill(null), graveyard: [0, 0], turn: 0, rolls: 0, roll: null, winner: null, log: [] };
  }
  const onBoard = (s, p) => s.cells.reduce((a, c) => a + (c.o === p ? c.n : 0), 0);
  const camp = (s, p) => SOLDIERS - onBoard(s, p) - s.graveyard[p];
  const owners = (s) => s.own;
  const territorySize = (s, p) => s.own.reduce((a, o) => a + (o === p ? 1 : 0), 0);   // closed squares

  const member = (s, p, i) => s.cells[i].o === p || s.own[i] === p;
  // the territory containing square i, for player p: adjacent bases and closed squares
  function flood(s, p, i, seen) {
    const list = [i]; seen[i] = true;
    for (let h = 0; h < list.length; h++) for (const j of NB[list[h]]) if (!seen[j] && member(s, p, j)) { seen[j] = true; list.push(j); }
    return list;
  }
  function group(s, i) {
    const p = s.cells[i].o !== null ? s.cells[i].o : s.own[i];
    return p === null ? [] : flood(s, p, i, new Array(CELLS).fill(false));
  }

  // the dice: w is the column, b the row (row 1 at the bottom); the whole column and row are lit
  function roll(s, w, b) {
    if (s.winner !== null) throw new Error('game over');
    if (s.rolls >= MAX_ROLLS) throw new Error('no rolls left');
    const ns = clone(s), cells = [];
    for (let i = 0; i < CELLS; i++) { const [x, y] = xy(i); if (x === w - 1 || y === b - 1) cells.push(i); }
    ns.rolls++; ns.roll = { w, b, cells };
    return ns;
  }
  const lit = (s, i) => !!s.roll && s.roll.cells.includes(i);
  // a lit square the player to move has no business in: closed enemy territory or an enemy base
  const blocked = (s, i) => s.own[i] === 1 - s.turn || s.cells[i].o === 1 - s.turn;

  // ---------- what the player may do ----------
  const canLand = (s, R) => camp(s, s.turn) > 0 && !blocked(s, R);
  const isSource = (s, i) => lit(s, i) && s.cells[i].o === s.turn;   // only lit bases act
  const moveTargets = (s, from) => NB[from].filter((j) => !blocked(s, j));
  const attackTargets = (s, from) => NB[from].filter((j) => s.cells[j].o === 1 - s.turn);
  const attackPower = (s, from) => Math.min(s.cells[from].n, group(s, from).length);
  // straight lines through the territory of the base: [{ to, steps }]
  function transportTargets(s, from) {
    const p = s.turn, out = [], [fx, fy] = xy(from);
    for (const [dx, dy] of DIRS) {
      for (let k = 1; ; k++) {
        const x = fx + dx * k, y = fy + dy * k;
        if (x < 0 || x >= N || y < 0 || y >= N) break;
        const j = idx(x, y);
        if (!member(s, p, j)) break;
        out.push({ to: j, steps: k });
      }
    }
    return out;
  }
  // where the base 'from' may act this turn: [{ to, type: move|attack|transport }]
  function options(s, from) {
    if (!isSource(s, from)) return [];
    const out = new Map();
    for (const j of moveTargets(s, from)) out.set(j, { to: j, type: 'move' });
    for (const j of attackTargets(s, from)) out.set(j, { to: j, type: 'attack' });
    for (const t of transportTargets(s, from)) if (!out.has(t.to)) out.set(t.to, { to: t.to, type: 'transport' });
    return [...out.values()];
  }

  // ---------- closing territory ----------
  // adds to s.own what p's bases enclose now. A player who is not moving encloses nothing that holds enemy bases
  function claim(s, p, mover = true) {
    const q = 1 - p, done = new Array(CELLS).fill(false), chains = [];
    for (let i = 0; i < CELLS; i++) if (!done[i] && member(s, p, i)) chains.push(flood(s, p, i, done));
    let closed = 0, out = 0;
    const take = (i) => { if (s.own[i] !== p) { s.own[i] = p; closed++; } };
    for (const chain of chains) {
      const wall = new Array(CELLS).fill(false), seen = new Array(CELLS).fill(false), parts = [];
      for (const i of chain) wall[i] = true;
      for (let i = 0; i < CELLS; i++) {
        if (wall[i] || seen[i]) continue;
        const list = [i]; seen[i] = true;
        for (let h = 0; h < list.length; h++) for (const j of NB[list[h]]) if (!wall[j] && !seen[j]) { seen[j] = true; list.push(j); }
        parts.push(list);
      }
      const big = parts.reduce((m, l) => Math.max(m, l.length), 0);
      let encloses = false;
      for (const l of parts) {
        const inside = !l.some(onEdge) || (parts.length > 1 && l.length < big);
        if (!inside || l.some((i) => s.own[i] === q || (!mover && s.cells[i].o === q))) continue;
        encloses = true;
        for (const i of l) {
          if (s.cells[i].o === q) { out += s.cells[i].n; s.graveyard[q] += s.cells[i].n; s.cells[i].o = null; s.cells[i].n = 0; }
          take(i);
        }
      }
      if (encloses) chain.forEach(take);
    }
    return { closed, out };
  }

  // closed territory follows the board: after an action of p both players' territories are worked out again.
  // the opponent can only lose squares by it, never gain; p is the one who closes
  function reclose(s, p) {
    const q = 1 - p, size = [territorySize(s, 0), territorySize(s, 1)], had = s.own.map((o) => o === q);
    for (let i = 0; i < CELLS; i++) if (s.own[i] === q) s.own[i] = null;
    claim(s, q, false);
    for (let i = 0; i < CELLS; i++) if (s.own[i] === q && !had[i]) s.own[i] = null;
    for (let i = 0; i < CELLS; i++) if (s.own[i] === p) s.own[i] = null;
    const { out } = claim(s, p);
    return { out, diff: [territorySize(s, 0) - size[0], territorySize(s, 1) - size[1]] };
  }

  function endTurn(s) {
    const p = s.turn;
    s.roll = null; s.rolls = 0;
    if (territorySize(s, p) >= WIN) { s.winner = p; log(s, `${p === 0 ? 'Green' : 'Blue'} has ${territorySize(s, p)} squares of closed territory and wins!`); }
    else s.turn = 1 - p;
  }
  function pass(s) { const ns = clone(s); log(ns, `${ns.turn === 0 ? 'Green' : 'Blue'}: passed`); endTurn(ns); return ns; }

  // act: { type: land|withdraw|move|attack|transport|pass, from, to, count }; land uses `to`. Throws when illegal.
  function apply(s, act) {
    if (s.winner !== null) throw new Error('game over');
    if (!s.roll) throw new Error('roll first');
    if (act.type === 'pass') return pass(s);
    const p = s.turn, ns = clone(s), cells = ns.cells, name = p === 0 ? 'Green' : 'Blue', count = act.count | 0;
    if (act.type === 'land') {
      if (!lit(s, act.to) || !canLand(s, act.to)) throw new Error('cannot land there');
      if (count < 1 || count > camp(s, p)) throw new Error('bad count');
      cells[act.to].o = p; cells[act.to].n += count; log(ns, `${name}: landed ${count}`);
    } else {
      if (!isSource(s, act.from)) throw new Error('not a lit base');
      const src = cells[act.from];
      if (act.type === 'attack') {
        if (!attackTargets(s, act.from).includes(act.to)) throw new Error('illegal target');
        const dst = cells[act.to], kill = Math.min(attackPower(s, act.from), dst.n);
        dst.n -= kill; ns.graveyard[1 - p] += kill; if (dst.n === 0) dst.o = null;
        log(ns, `${name}: attacked, ${kill} enemy soldier${kill > 1 ? 's' : ''} out`);
      } else {
        if (count < 1 || count > src.n) throw new Error('bad count');
        if (act.type === 'move' || act.type === 'transport') {
          const ok = act.type === 'move' ? moveTargets(s, act.from).includes(act.to) : transportTargets(s, act.from).some((t) => t.to === act.to);
          if (!ok) throw new Error('illegal target');
          cells[act.to].o = p; cells[act.to].n += count;
          log(ns, `${name}: ${act.type === 'move' ? 'moved' : 'transported'} ${count}`);
        } else if (act.type === 'withdraw') log(ns, `${name}: withdrew ${count}`);
        else throw new Error('unknown action');
        src.n -= count; if (src.n === 0) src.o = null;
      }
    }
    const c = reclose(ns, p);
    for (const i of [p, 1 - p]) if (c.diff[i]) log(ns, `${i === 0 ? 'Green' : 'Blue'}: ${c.diff[i] > 0 ? 'closed' : 'opened'} ${Math.abs(c.diff[i])} square${Math.abs(c.diff[i]) > 1 ? 's' : ''}`);
    if (c.out) log(ns, `${name}: ${c.out} enemy soldier${c.out > 1 ? 's' : ''} out`);
    endTurn(ns);
    return ns;
  }

  root.Rules7 = {
    N, CELLS, SOLDIERS, WIN, MAX_ROLLS, idx, xy, newGame, neighbors, onBoard, camp, owners, group, territorySize, roll,
    lit, blocked, canLand, isSource, moveTargets, attackTargets, attackPower, transportTargets, options, claim, apply, pass, clone, setQuiet: (q) => { QUIET = !!q; },
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.Rules7;
})(typeof window !== 'undefined' ? window : globalThis);
