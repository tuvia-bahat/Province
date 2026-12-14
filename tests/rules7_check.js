// checks of the new-rules engine:  node tests/rules7_check.js
const R = require('../src/rules7.js');
let fails = 0;
const check = (name, ok) => { if (!ok) fails++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`); };
const throws = (f) => { try { f(); return false; } catch (e) { return true; } };
const I = (x, y) => R.idx(x - 1, y - 1);   // x, y as on the dice
const put = (s, p, x, y, n = 1) => { s.cells[I(x, y)] = { o: p, n }; return s; };
const g = () => R.newGame();

let s = R.roll(g(), 2, 3);
check('a roll lights 11 squares', s.roll.cells.length === 11);
check('lit: column 2 and row 3', R.lit(s, I(2, 6)) && R.lit(s, I(6, 3)) && !R.lit(s, I(1, 1)));
check('one roll per turn', throws(() => R.roll(s, 1, 1)));
check('land on a lit square', R.apply(s, { type: 'land', to: I(2, 1), count: 3 }).cells[I(2, 1)].n === 3);
check('no landing outside the lit squares', throws(() => R.apply(s, { type: 'land', to: I(1, 1), count: 1 })));

// corner: diagonal contact does not close; three bases do
s = R.roll(put(g(), 0, 2, 1), 1, 2);
let t = R.apply(s, { type: 'land', to: I(1, 2), count: 1 });
check('two diagonal bases close nothing', R.territorySize(t, 0) === 0);
s = R.roll(put(put(g(), 0, 2, 1), 0, 2, 2), 1, 2);
t = R.apply(s, { type: 'land', to: I(1, 2), count: 1 });
check('three connected bases close the corner (4 squares)', R.territorySize(t, 0) === 4);

// a column splits the board: the smaller side closes, open enemy bases inside are removed
s = g(); for (let y = 1; y <= 5; y++) put(s, 0, 3, y); put(s, 1, 1, 2, 4);
t = R.apply(R.roll(s, 3, 6), { type: 'land', to: I(3, 6), count: 1 });
check('smaller side closed with its wall (18)', R.territorySize(t, 0) === 18);
check('enemy base inside removed', t.cells[I(1, 2)].o === null && t.graveyard[1] === 4);
const c = R.roll(t, 1, 1);
check('no enemy landing in closed territory', throws(() => R.apply(c, { type: 'land', to: I(1, 1), count: 1 })));

// ring along the whole edge: the inside is closed although it is the only part
s = g(); for (let x = 1; x <= 6; x++) for (let y = 1; y <= 6; y++) if ((x === 1 || x === 6 || y === 1 || y === 6) && !(x === 6 && y === 6)) put(s, 0, x, y);
t = R.apply(R.roll(s, 6, 6), { type: 'land', to: I(6, 6), count: 1 });
check('edge ring closes everything and wins', R.territorySize(t, 0) === 36 && t.winner === 0);

// attack
s = put(put(g(), 0, 1, 1, 8), 1, 2, 1, 5);
t = R.apply(R.roll(s, 1, 1), { type: 'attack', from: I(1, 1), to: I(2, 1) });
check('lone base attacks with power 1', t.cells[I(2, 1)].n === 4 && t.cells[I(1, 1)].n === 8 && t.graveyard[1] === 1);
s = put(put(put(put(g(), 0, 1, 1, 8), 0, 1, 2), 0, 1, 3), 1, 2, 1, 5);
t = R.apply(R.roll(s, 1, 1), { type: 'attack', from: I(1, 1), to: I(2, 1) });
check('territory of 3 attacks with power 3', t.cells[I(2, 1)].n === 2);
check('only a lit base attacks', throws(() => R.apply(R.roll(s, 6, 6), { type: 'attack', from: I(1, 1), to: I(2, 1) })));

// transport
s = R.roll(put(put(put(g(), 0, 1, 1, 5), 0, 2, 1), 0, 3, 1), 1, 6);
check('transport along the territory', R.apply(s, { type: 'transport', from: I(1, 1), to: I(3, 1), count: 5 }).cells[I(3, 1)].n === 6);
check('no transport beyond it', throws(() => R.apply(s, { type: 'transport', from: I(1, 1), to: I(4, 1), count: 1 })));
check('move to an adjacent square', R.apply(s, { type: 'move', from: I(1, 1), to: I(1, 2), count: 2 }).cells[I(1, 2)].n === 2);

// closed is not permanent, and a base added to a closed territory counts
const corner = () => R.apply(R.roll(put(put(g(), 0, 2, 1), 0, 2, 2), 1, 2), { type: 'land', to: I(1, 2), count: 1 });
let k = corner(); put(k, 1, 6, 6, 1);
k = R.apply(R.roll(k, 6, 6), { type: 'pass' });
k = R.apply(R.roll(k, 3, 2), { type: 'land', to: I(3, 2), count: 1 });
check('an added base counts (5)', R.territorySize(k, 0) === 5);
k = corner(); put(k, 1, 3, 2, 3);
k = R.apply(R.roll(k, 3, 2), { type: 'attack', from: I(3, 2), to: I(2, 2) });
check('a broken wall opens the territory', k.cells[I(2, 2)].o === null && R.territorySize(k, 0) === 0);
k = corner(); put(k, 1, 6, 6, 1);
k = R.apply(R.roll(k, 6, 6), { type: 'pass' });
k = R.apply(R.roll(k, 2, 6), { type: 'withdraw', from: I(2, 2), count: 1 });
check('withdrawing from the wall opens it', R.territorySize(k, 0) === 0);

console.log(fails ? `${fails} failed` : 'all passed');
process.exit(fails ? 1 : 0);
