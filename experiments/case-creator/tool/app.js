import { TOPS, STYLES, COLOURS, LOOKS, MAX, extrasOf, iconOf, nameOf, startColour, styleOf, traySize, withStyle } from './kit.js';
import * as layout from './layout.js';

const $ = id => document.getElementById(id);
const START = '2x2/bone/fan.green/leds.coral/screen.yellow.0+dial.cream.2+button.green.3/controls.yellow';

// ---------- State ----------
// { cols, rows, base, tops: [{ type, colour, cell }] }. layout.js explains cells.
let state = layout.read(location.hash.slice(1)) || layout.read(START);
let selected = 0;                // a cell
const history = [];
let stage = null;

function change(next, message) {
    const before = layout.write(state), after = layout.write(next);
    if (before !== after) {
        history.push(before);
        state = next;
        window.history.replaceState(null, '', '#' + after);
        if (message) say(message);
    }
    keepSelection();
    render();
}
function keepSelection() {
    selected = layout.regionAt(state, Math.min(selected, state.cols * state.rows * 4 - 1)).cell;
}

const names = tops => tops.map(t => TOPS[t.type].name).join(' and ');
const replacedText = tops => tops.length ? `, replacing ${names(tops)}` : '';

const actions = {
    place(type, at) {
        const { state: next, cell, replaced } = layout.place(state, type, startColour(type, state.look), at);
        selected = cell;
        change(next, `${TOPS[type].name} added${replacedText(replaced)}`);
    },
    move(from, to) {
        const { type } = layout.topAt(state, from);
        const { state: next, cell, replaced } = layout.move(state, from, to);
        selected = cell;
        change(next, replaced.length ? `${TOPS[type].name} moved${replacedText(replaced)}` : '');
    },
    remove(cell) {
        const top = layout.topAt(state, cell);
        if (top) change({ ...state, tops: state.tops.filter(t => t !== top) }, `${TOPS[top.type].name} removed`);
    },
    select(cell) { selected = cell; keepSelection(); render(); },
};

function add(type) {
    const cell = layout.findSpace(state, type, selected);
    if (cell < 0) say('There’s no space for that. Remove a top or make the base bigger.');
    else actions.place(type, cell);
}

function resize(cols, rows) {
    const { state: next, lost } = layout.resize(state, cols, rows);
    change(next, lost ? `${lost} ${lost > 1 ? 'tops' : 'top'} no longer fit. Undo brings ${lost > 1 ? 'them' : 'it'} back.` : '');
}

// Tops still in their starting colour take the new look's; colours people chose stay.
function setLook(look) {
    change({ ...state, look, tops: state.tops.map(t =>
        t.colour === startColour(t.type, state.look) ? { ...t, colour: startColour(t.type, look) } : t) });
}

// ---------- Panel ----------
function swatches(el, current, label, pick) {
    const focused = el.contains(document.activeElement) ? document.activeElement.dataset.colour : null;
    el.replaceChildren(...Object.entries(COLOURS).map(([id, c]) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.dataset.colour = id;
        b.style.setProperty('--c', c.hex);
        if (id === 'ink') b.style.setProperty('--dot', '#f3f2ee');
        b.title = c.name;
        b.setAttribute('aria-label', `${label}: ${c.name}`);
        b.setAttribute('aria-pressed', id === current);
        b.onclick = () => pick(id);
        return b;
    }));
    if (focused) el.querySelector(`[data-colour="${focused}"]`).focus();
}

const iconColour = colour => colour === 'ink' ? '#f3f2ee' : '#151515';

// Every top, plus the empty spaces between them.
function regions(slot) {
    const seen = new Map();
    for (let q = 0; q < 4; q++) { const r = layout.regionAt(state, slot * 4 + q); seen.set(r.cell, r); }
    return [...seen.values()];
}
const QUARTERS = ['back left', 'back right', 'front left', 'front right'];

function where({ cell, size }) {
    const slot = `Slot ${(cell >> 2) + 1}`;
    return size === 'full' ? slot : `${slot}, ${size === 'half' ? (cell % 4 ? 'front half' : 'back half') : QUARTERS[cell % 4]}`;
}

function renderPlan() {
    const plan = $('plan'), hadFocus = plan.contains(document.activeElement);
    plan.style.gridTemplateColumns = `repeat(${state.cols}, auto)`;
    plan.style.setProperty('--tray', COLOURS[state.base].hex);
    plan.replaceChildren(...Array.from({ length: state.cols * state.rows }, (_, slot) => {
        const el = document.createElement('div');
        el.className = 'slot';
        el.append(...regions(slot).map(planButton));
        return el;
    }));
    if (hadFocus) focusSelected();
}
const focusSelected = () => $('plan').querySelector('[aria-pressed="true"]').focus();

function planButton(region) {
    const { cell, size, top } = region;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = size;
    b.dataset.cell = cell;
    b.setAttribute('aria-pressed', cell === selected);
    b.setAttribute('aria-label', `${where(region)}: ${top ? `${nameOf(top)}, ${COLOURS[top.colour].name}` : 'empty'}`);
    if (top) {
        b.classList.add('filled');
        b.style.setProperty('--c', COLOURS[top.colour].hex);
        b.style.color = iconColour(top.colour);
        b.innerHTML = iconOf(top);
    }
    b.onclick = () => actions.select(cell);
    b.onkeydown = e => {
        if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); actions.remove(cell); return; }
        const way = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
        if (!way) return;
        e.preventDefault();
        const w = size === 'small' ? 1 : 2, h = size === 'full' ? 2 : 1, slot = cell >> 2;
        const x = (slot % state.cols) * 2 + cell % 2 + way[0] * w;
        const y = Math.floor(slot / state.cols) * 2 + (cell % 4 >> 1) + way[1] * h;
        if (x < 0 || y < 0 || x >= state.cols * 2 || y >= state.rows * 2) return;
        const to = ((y >> 1) * state.cols + (x >> 1)) * 4 + (y & 1) * 2 + (x & 1);
        if (e.shiftKey && top) actions.move(cell, to); else actions.select(to);
    };
    return b;
}

function renderSelected() {
    const el = $('selected'), region = layout.regionAt(state, selected), { top } = region;
    if (!top) {
        el.innerHTML = `<p>${region.size === 'full' ? 'Empty slot' : 'Empty quarter'}</p><p class="hint">Click a ${region.size === 'full' ? '' : 'small '}top to put it here.</p>`;
        return;
    }
    const edit = make => change({ ...state, tops: state.tops.map(t => t.cell === selected ? make(t) : t) });
    const styles = STYLES[top.type];
    if (!el.querySelector('.swatches') || !!el.querySelector('.styles') !== !!styles) {
        el.innerHTML = `<p></p>${styles ? '<div class="styles" role="group" aria-label="Style"></div>' : ''}<div class="swatches"></div><button type="button" class="remove">Remove top</button>`;
        el.querySelector('.remove').onclick = () => { actions.remove(selected); focusSelected(); };
    }
    el.querySelector('p').textContent = `${TOPS[top.type].name} top`;
    swatches(el.querySelector('.swatches'), top.colour, 'Top colour', colour => edit(t => ({ ...t, colour })));
    if (styles) renderStyles(el.querySelector('.styles'), top, style => edit(t => withStyle(t, style)));
}

function renderStyles(el, top, pick) {
    const focused = el.contains(document.activeElement) ? document.activeElement.dataset.style : null;
    el.replaceChildren(...Object.entries(STYLES[top.type]).map(([id, { name, icon }]) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.dataset.style = id;
        b.setAttribute('aria-pressed', id === styleOf(top));
        b.innerHTML = `${icon}<span>${name}</span>`;
        b.onclick = () => pick(id);
        return b;
    }));
    if (focused) el.querySelector(`[data-style="${focused}"]`).focus();
}

// Slots with smaller tops need a printed post in the middle to screw them to.
const splitSlots = () => new Set(state.tops.filter(t => TOPS[t.type].size !== 'full').map(t => t.cell >> 2)).size;

function printList() {
    const count = parts => {
        const lines = new Map();
        for (const { text, colour } of parts) {
            const key = `${text}/${colour}`;
            lines.set(key, { text, colour, count: (lines.get(key)?.count || 0) + 1 });
        }
        return [...lines.values()];
    };
    const order = Object.keys(TOPS);
    const tops = [...state.tops].sort((a, b) => order.indexOf(a.type) - order.indexOf(b.type));
    const lines = [{ colour: state.base, text: `Base, ${traySize(state.cols)} × ${traySize(state.rows)} mm`, count: 1 }];
    if (splitSlots()) lines.push({ colour: state.base, text: 'Centre post', count: splitSlots() });
    lines.push(...count(tops.map(t => ({ text: nameOf(t).replace(/^([^,]+)/, '$1 top') + (state.look === 'minimal' ? ', plain' : ''), colour: t.colour }))));
    lines.push(...count(tops.flatMap(extrasOf)));
    return lines;
}

// Full and half tops take four screws, small ones two. Each goes into its own brass insert.
function fixings() {
    const n = state.tops.reduce((sum, t) => sum + (TOPS[t.type].size === 'small' ? 2 : 4), 0), posts = splitSlots();
    if (!n) return '';
    return `To buy for fixing the tops: ${n} M3 × 10 mm screws and ${n} M3 heat-set inserts`
        + (posts ? `, plus ${posts * 2} M2.5 × 8 mm screws for the centre ${posts > 1 ? 'posts' : 'post'}.` : '.');
}

const lookButtons = Object.entries(LOOKS).map(([look, name]) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = name;
    b.onclick = () => setLook(look);
    $('looks').append(b);
    return { look, b };
});

const tiles = {};
function paint(el, type) {
    const colour = startColour(type, state.look);
    el.style.setProperty('--c', COLOURS[colour].hex);
    el.style.setProperty('--i', iconColour(colour));
}

function render() {
    lookButtons.forEach(({ look, b }) => b.setAttribute('aria-pressed', look === state.look));
    Object.entries(tiles).forEach(([type, el]) => paint(el, type));
    renderPlan();
    renderSelected();
    swatches($('baseSwatches'), state.base, 'Base colour', base => change({ ...state, base }));
    document.querySelectorAll('.stepper').forEach(el => {
        const n = state[el.dataset.axis];
        el.querySelector('output').textContent = n;
        el.querySelector('[data-by="-1"]').disabled = n <= 1;
        el.querySelector('[data-by="1"]').disabled = n >= MAX;
    });
    $('printList').replaceChildren(...printList().map(({ colour, text, count }) => {
        const li = document.createElement('li');
        li.innerHTML = `<i style="--c:${COLOURS[colour].hex}"></i><span>${text}, ${COLOURS[colour].name.toLowerCase()}</span><b>× ${count}</b>`;
        return li;
    }));
    $('fixings').textContent = fixings();
    $('undo').disabled = !history.length;
    stage?.update(state, selected);
}

let sayTimer;
function say(text) {
    $('status').textContent = text;
    $('status').classList.add('on');
    clearTimeout(sayTimer);
    sayTimer = setTimeout(() => $('status').classList.remove('on'), 3500);
}

async function copy(text, done) {
    try { await navigator.clipboard.writeText(text); say(done); }
    catch { window.prompt('Copy this:', text); }
}

// ---------- Tiles: click to add, or drag onto the base ----------
const ghost = document.createElement('div');
ghost.className = 'ghost';
ghost.hidden = true;
document.body.append(ghost);

for (const [type, top] of Object.entries(TOPS)) {
    const tile = document.createElement('button');
    tile.type = 'button';
    tile.className = 'tile';
    tiles[type] = tile;
    tile.innerHTML = `${top.icon}<span>${top.name}</span>`;
    $(top.size === 'full' ? 'fullTiles' : 'mixedTiles').append(tile);

    let from = null, dragged = false;
    tile.addEventListener('pointerdown', e => {
        if (e.button) return;
        from = { x: e.clientX, y: e.clientY };
        dragged = false;
        tile.setPointerCapture(e.pointerId);
    });
    tile.addEventListener('pointermove', e => {
        if (!from) return;
        if (!dragged && Math.hypot(e.clientX - from.x, e.clientY - from.y) < 6) return;
        if (!dragged) {
            dragged = true;
            ghost.className = `ghost ${top.size}`;
            ghost.innerHTML = top.icon;
            paint(ghost, type);
        }
        ghost.style.left = e.clientX + 'px';
        ghost.style.top = e.clientY + 'px';
        // Over the 3D view the real top follows the pointer instead of the tile.
        ghost.hidden = !!stage?.preview(type, startColour(type, state.look), e.clientX, e.clientY);
    });
    const end = e => {
        if (!from) return;
        from = null;
        if (!dragged) return;
        ghost.hidden = true;
        stage?.endPreview();
        if (e.type === 'pointercancel') return;
        const spot = document.elementFromPoint(e.clientX, e.clientY)?.closest('.plan button');
        const cell = spot ? +spot.dataset.cell : stage?.cellAt(e.clientX, e.clientY) ?? -1;
        if (cell >= 0) actions.place(type, cell);
    };
    tile.addEventListener('pointerup', end);
    tile.addEventListener('pointercancel', end);
    tile.addEventListener('click', () => { if (!dragged) add(type); dragged = false; });
}

// ---------- Buttons ----------
document.querySelectorAll('.stepper button').forEach(b => b.addEventListener('click', () => {
    const axis = b.closest('.stepper').dataset.axis;
    const size = { cols: state.cols, rows: state.rows };
    size[axis] += +b.dataset.by;
    resize(size.cols, size.rows);
}));

function undo() {
    if (!history.length) return;
    state = layout.read(history.pop());
    window.history.replaceState(null, '', '#' + layout.write(state));
    keepSelection();
    render();
}
$('undo').onclick = undo;
addEventListener('keydown', e => {
    if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); }
});

$('shuffle').onclick = () => {
    const pick = list => list[Math.floor(Math.random() * list.length)];
    // Minimal keeps to black and bone, with one top picked out in a colour.
    const calm = state.look === 'minimal';
    const base = pick(calm ? ['bone', 'ink'] : Object.keys(COLOURS));
    const colours = calm ? ['ink', 'ink', 'bone'] : Object.keys(COLOURS).filter(c => c !== base);
    const sized = size => Object.keys(TOPS).filter(t => TOPS[t].size === size);
    const mixes = [['full'], ['full'], ['half', , 'small', 'small'], ['small', 'small', 'half'], ['small', 'small', 'small', 'small']];
    const tops = [];
    for (let slot = 0; slot < state.cols * state.rows; slot++)
        pick(mixes).forEach((size, q) => {
            const top = { type: pick(sized(size)), colour: pick(colours), cell: slot * 4 + q };
            tops.push(STYLES[top.type] ? withStyle(top, pick(Object.keys(STYLES[top.type]))) : top);
        });
    if (calm) pick(tops).colour = pick(['coral', 'yellow', 'blue', 'green', 'red']);
    change({ ...state, base, tops });
};
$('recentre').onclick = () => stage?.recentre();
$('copyLink').onclick = () => copy(location.href.split('#')[0] + '#' + layout.write(state), 'Link copied');
$('copyList').onclick = () => copy(printList().map(l => `${l.count} × ${l.text}, ${COLOURS[l.colour].name.toLowerCase()}`).concat(fixings() || []).join('\n'), 'Print list copied');
$('savePicture').onclick = () => stage ? stage.picture() : say('The picture needs the 3D view, which isn’t available here.');

addEventListener('hashchange', () => {
    const next = layout.read(location.hash.slice(1));
    if (next) change(next);
});

render();

// The panel works by itself, so a missing 3D view doesn't stop anyone planning a case.
try {
    const { createStage } = await import('./stage.js');
    stage = createStage($('stage'), actions);
    $('stageNote').hidden = true;
    stage.update(state, selected);
} catch (error) {
    console.error(error);
    $('stageNote').textContent = 'The 3D view couldn’t load. You can still plan your case with the layout grid.';
    $('recentre').disabled = true;
}
