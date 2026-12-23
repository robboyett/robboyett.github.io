// Where tops go. A slot is an 80 mm bay with four quarters:
//   0 | 1   back
//   --+--
//   2 | 3   front
// A cell is one quarter of one slot: slot * 4 + quarter. A full top covers four
// cells, a half top covers the back or front pair, and a small top covers one.
import { TOPS, STYLES, COLOURS, LOOKS, MAX, withStyle } from './kit.js';

const SPAN = { full: [0, 1, 2, 3], half: [0, 1], small: [0] };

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
    return { state: { ...state, tops: sorted([...state.tops.filter(t => !replaced.includes(t)), { type, colour, cell }]) }, cell, replaced };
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
    return order.map(c => snap(size, c)).find(c => !overlapping(state, size, c).length) ?? -1;
}

export function resize(state, cols, rows) {
    const tops = [], spare = [];
    for (let slot = 0; slot < state.cols * state.rows; slot++) {
        const group = slotTops(state, slot), x = slot % state.cols, y = Math.floor(slot / state.cols);
        if (!group.length) continue;
        if (x < cols && y < rows) tops.push(...shift(group, slot, y * cols + x));
        else spare.push([group, slot]);
    }
    const used = () => new Set(tops.map(t => t.cell >> 2));
    // Slots that are cut off move, whole, to an empty one if there is one.
    for (let slot = 0; slot < cols * rows && spare.length; slot++)
        if (!used().has(slot)) { const [group, from] = spare.shift(); tops.push(...shift(group, from, slot)); }
    return { state: { ...state, cols, rows, tops: sorted(tops) }, lost: spare.flatMap(([group]) => group).length };
}
const shift = (group, from, to) => group.map(t => ({ ...t, cell: t.cell + (to - from) * 4 }));

// ---------- The link ----------
// The base colour is followed by .minimal for that look.
// 2x1/bone/fan.green/screen.yellow.0+dial.cream.2+button.green.3 : slots in order, back row
// first, - for empty. The number is the quarter; a full top needs none. A style can follow it.
export function write(state) {
    const slots = Array.from({ length: state.cols * state.rows }, (_, slot) => slotTops(state, slot).map(t =>
        `${t.type}.${t.colour}` + (TOPS[t.type].size === 'full' ? '' : `.${t.cell % 4}`) + (t.style ? `.${t.style}` : '')).join('+') || '-');
    return [`${state.cols}x${state.rows}`, state.base + (state.look === 'bold' ? '' : `.${state.look}`), ...slots].join('/');
}
export function read(text) {
    const [grid, finish = '', ...slots] = text.split('/');
    const [base, look = 'bold'] = finish.split('.');
    const m = /^([1-9])x([1-9])$/.exec(grid);
    if (!m || +m[1] > MAX || +m[2] > MAX || !Object.hasOwn(COLOURS, base) || !Object.hasOwn(LOOKS, look)) return null;
    let state = { cols: +m[1], rows: +m[2], base, look, tops: [] };
    slots.slice(0, state.cols * state.rows).forEach((group, slot) => {
        for (const text of group.split('+')) {
            const [type, colour, quarter = '0', style] = text.split('.');
            if (!Object.hasOwn(TOPS, type) || !Object.hasOwn(COLOURS, colour) || !/^[0-3]$/.test(quarter)) continue;
            const { size } = TOPS[type], cell = snap(size, slot * 4 + +quarter);
            if (overlapping(state, size, cell).length) continue;
            const { tops } = place(state, type, colour, cell).state;
            const styled = STYLES[type] && Object.hasOwn(STYLES[type], style);
            state = { ...state, tops: styled ? tops.map(t => t.cell === cell ? withStyle(t, style) : t) : tops };
        }
    });
    return state;
}
