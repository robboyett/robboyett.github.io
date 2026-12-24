// Where tops go. A slot is an 80 mm bay with four quarters:
//   0 | 1   back
//   --+--
//   2 | 3   front
// A cell is one quarter of one slot: slot * 4 + quarter. A full top covers four
// cells, a half top covers the back or front pair, and a small top covers one.
import { TOPS, STYLES, COLOURS, LOOKS, MAX, MAX_BEVEL, withStyle } from './kit.js';

//
// The base is a grid of cols by rows slots, numbered row by row from the back left. Slots listed
// in `gaps` are left out, so it can be any joined-up shape. A port is a cable opening in the middle
// of an outside edge, named by its slot and side: '1n' is the back of slot 1.
const SPAN = { full: [0, 1, 2, 3], half: [0, 1], small: [0] };

export const SIDES = { n: [0, -1], e: [1, 0], s: [0, 1], w: [-1, 0] };
const inside = ({ cols, rows, gaps }, x, y) => x >= 0 && y >= 0 && x < cols && y < rows && !gaps.includes(y * cols + x);
export const has = (state, slot) => slot >= 0 && slot < state.cols * state.rows && !state.gaps.includes(slot);
export const slotsOf = state => Array.from({ length: state.cols * state.rows }, (_, i) => i).filter(i => has(state, i));
export const placeOf = (state, slot) => [slot % state.cols, Math.floor(slot / state.cols)];
export function outerSides(state, slot) {
    const [x, y] = placeOf(state, slot);
    return Object.keys(SIDES).filter(side => !inside(state, x + SIDES[side][0], y + SIDES[side][1]));
}
// One opening at the back of the last column, unless people choose otherwise.
const usualPorts = state => [`${slotsOf(state).find(i => i % state.cols === state.cols - 1)}n`];
const goodPort = (state, port) => /^\d[nesw]$/.test(port) && has(state, +port[0]) && outerSides(state, +port[0]).includes(port[1]);
export const togglePort = (state, port) =>
    ({ ...state, ports: state.ports.includes(port) ? state.ports.filter(p => p !== port) : [...state.ports, port].sort() });

function joined(places) {
    if (!places.length) return false;
    const left = new Set(places.map(String)), queue = [places[0]];
    left.delete(String(places[0]));
    for (const [x, y] of queue) for (const [dx, dy] of Object.values(SIDES))
        if (left.delete(String([x + dx, y + dy]))) queue.push([x + dx, y + dy]);
    return !left.size;
}
const places = state => slotsOf(state).map(i => placeOf(state, i));

// The first cell a top of this size takes when it is dropped on a cell.
export function snap(size, cell) {
    const slot = cell - cell % 4;
    return size === 'full' ? slot : size === 'half' ? slot + (cell % 4 & 2) : cell;
}
export const cellsOf = (size, cell) => SPAN[size].map(i => cell + i);
export const topAt = (state, cell) => state.tops.find(t => cellsOf(TOPS[t.type].size, t.cell).includes(cell));
export const slotTops = (state, slot) => state.tops.filter(t => t.cell >> 2 === slot);

// The space a cell belongs to: the top on it, the whole slot if that's empty, or one free quarter.
export function regionAt(state, cell) {
    const top = topAt(state, cell);
    if (top) return { cell: top.cell, size: TOPS[top.type].size, top };
    return slotTops(state, cell >> 2).length ? { cell, size: 'small' } : { cell: cell - cell % 4, size: 'full' };
}

const overlapping = (state, size, cell) => {
    const cells = cellsOf(size, cell);
    return state.tops.filter(t => cellsOf(TOPS[t.type].size, t.cell).some(c => cells.includes(c)));
};
const sorted = tops => [...tops].sort((a, b) => a.cell - b.cell);

export function place(state, type, colour, at) {
    const { size } = TOPS[type], cell = snap(size, at), replaced = overlapping(state, size, cell);
    return { state: { ...state, tops: sorted([...state.tops.filter(t => !replaced.includes(t)), { type, colour, cell, look: state.look }]) }, cell, replaced };
}

// Tops already in the way swap over if they fit in the space left behind.
export function move(state, from, at) {
    const top = state.tops.find(t => t.cell === from);
    const { size } = TOPS[top.type], cell = snap(size, at);
    if (cell === from) return { state, cell, replaced: [] };
    const target = cellsOf(size, cell);
    const others = overlapping(state, size, cell).filter(t => t !== top);
    const fit = others.every(t => cellsOf(TOPS[t.type].size, t.cell).every(c => target.includes(c)));
    const swapped = fit ? others.map(t => ({ ...t, cell: t.cell - cell + from })) : [];
    const rest = state.tops.filter(t => t !== top && !others.includes(t));
    return { state: { ...state, tops: sorted([...rest, ...swapped, { ...top, cell }]) }, cell, replaced: fit ? [] : others };
}

// The first free space for a top, trying the selected spot, then its slot, then the rest.
export function findSpace(state, type, near) {
    const { size } = TOPS[type], total = state.cols * state.rows * 4, slot = near - near % 4;
    const order = [near, ...Array.from({ length: total }, (_, i) => (slot + i) % total)];
    return order.filter(c => has(state, c >> 2)).map(c => snap(size, c)).find(c => !overlapping(state, size, c).length) ?? -1;
}

// Slots can be added at x or y = -1, or past the end; the grid then grows to fit.
export function canAdd(state, x, y) {
    const wide = Math.max(state.cols, x + 1) - Math.min(0, x), deep = Math.max(state.rows, y + 1) - Math.min(0, y);
    return !inside(state, x, y) && wide <= MAX && deep <= MAX && Object.values(SIDES).some(([dx, dy]) => inside(state, x + dx, y + dy));
}
export const addSlot = (state, x, y) => reshape(state, [...places(state), [x, y]]);
const without = (state, slot) => slotsOf(state).filter(i => i !== slot).map(i => placeOf(state, i));
export const canRemove = (state, slot) => joined(without(state, slot));
export const removeSlot = (state, slot) => reshape(state, without(state, slot));

// Rebuilds the grid around the slots to keep, given as [x, y] in the old grid.
function reshape(state, keep) {
    const xs = keep.map(p => p[0]), ys = keep.map(p => p[1]), x0 = Math.min(...xs), y0 = Math.min(...ys);
    const cols = Math.max(...xs) - x0 + 1, rows = Math.max(...ys) - y0 + 1;
    const slots = keep.map(([x, y]) => (y - y0) * cols + x - x0);
    const next = { ...state, cols, rows, gaps: Array.from({ length: cols * rows }, (_, i) => i).filter(i => !slots.includes(i)) };
    const renamed = new Map(keep.flatMap(([x, y], i) => inside(state, x, y) ? [[y * state.cols + x, slots[i]]] : []));

    const tops = [], spare = [];
    for (const slot of slotsOf(state)) {
        const group = slotTops(state, slot);
        if (!group.length) continue;
        if (renamed.has(slot)) tops.push(...shift(group, slot, renamed.get(slot))); else spare.push([group, slot]);
    }
    // Tops on a slot that's gone move, together, to an empty one if there is one.
    for (const slot of slotsOf(next))
        if (spare.length && !tops.some(t => t.cell >> 2 === slot)) { const [group, from] = spare.shift(); tops.push(...shift(group, from, slot)); }

    const kept = state.ports.filter(p => renamed.has(+p[0])).map(p => renamed.get(+p[0]) + p[1]).filter(p => goodPort(next, p)).sort();
    next.ports = kept.length || !state.ports.length ? kept : usualPorts(next);
    next.tops = sorted(tops);
    return { state: next, lost: spare.flatMap(([group]) => group).length };
}
const shift = (group, from, to) => group.map(t => ({ ...t, cell: t.cell + (to - from) * 4 }));

// ---------- The link ----------
// 2x1/bone/fan.green/screen.yellow.0+dial.cream.2+button.green.3 : grid, base colour, then the
// slots in order, back row first, - for empty. The number is the quarter; a full top needs none.
// A style can follow it, then .minimal or .bold if the top differs from the rest. A base that isn't a full rectangle adds a 1 or 0 for each slot: 2x2.1101.
// After the base colour come .minimal for that look, .b15 for a 1.5 mm bevel, and .p0n1e for
// cable openings that aren't the usual one.
export function write(state) {
    const slots = Array.from({ length: state.cols * state.rows }, (_, slot) => slotTops(state, slot).map(t =>
        `${t.type}.${t.colour}` + (TOPS[t.type].size === 'full' ? '' : `.${t.cell % 4}`) + (t.style ? `.${t.style}` : '') + (t.look === state.look ? '' : `.${t.look}`)).join('+') || '-');
    const mask = state.gaps.length ? '.' + slots.map((_, i) => has(state, i) ? 1 : 0).join('') : '';
    const ports = state.ports.join('');
    const finish = [state.base, state.look !== 'bold' && state.look, state.bevel > 0 && `b${Math.round(state.bevel * 10)}`,
        ports !== usualPorts(state).join('') && `p${ports}`].filter(Boolean).join('.');
    return [`${state.cols}x${state.rows}${mask}`, finish, ...slots].join('/');
}
export function read(text) {
    const [grid, finish = '', ...slots] = text.split('/');
    const [base, ...more] = finish.split('.');
    const m = /^([1-9])x([1-9])(?:\.([01]+))?$/.exec(grid);
    if (!m || +m[1] > MAX || +m[2] > MAX || !Object.hasOwn(COLOURS, base)) return null;
    let state = { cols: +m[1], rows: +m[2], gaps: [], base, look: 'bold', bevel: 0, tops: [] };
    if (m[3]) {
        if (m[3].length !== state.cols * state.rows) return null;
        state.gaps = [...m[3]].flatMap((c, i) => c === '0' ? [i] : []);
        const at = places(state);
        if (!joined(at) || new Set(at.map(p => p[0])).size < state.cols || new Set(at.map(p => p[1])).size < state.rows) return null;
    }
    state.ports = usualPorts(state);
    for (const word of more) {
        if (Object.hasOwn(LOOKS, word)) state.look = word;
        else if (/^b\d+$/.test(word)) state.bevel = Math.min(MAX_BEVEL, word.slice(1) / 10);
        else if (/^p(\d[nesw])*$/.test(word)) state.ports = [...new Set(word.slice(1).match(/../g))].filter(p => goodPort(state, p)).sort();
        else return null;
    }
    slots.slice(0, state.cols * state.rows).forEach((group, slot) => {
        if (!has(state, slot)) return;
        for (const text of group.split('+')) {
            const [type, colour, ...more] = text.split('.');
            const quarter = /^\d$/.test(more[0]) ? more.shift() : '0';
            if (!Object.hasOwn(TOPS, type) || !Object.hasOwn(COLOURS, colour) || !/^[0-3]$/.test(quarter)) continue;
            const { size } = TOPS[type], cell = snap(size, slot * 4 + +quarter);
            if (overlapping(state, size, cell).length) continue;
            const { tops } = place(state, type, colour, cell).state;
            const style = more.find(word => STYLES[type] && Object.hasOwn(STYLES[type], word));
            const look = more.find(word => Object.hasOwn(LOOKS, word)) ?? state.look;
            state = { ...state, tops: tops.map(t => t.cell !== cell ? t : style ? withStyle({ ...t, look }, style) : { ...t, look }) };
        }
    });
    return state;
}
