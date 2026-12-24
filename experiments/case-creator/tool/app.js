import { TOPS, STYLES, COLOURS, LOOKS, MAX, iconOf, nameOf, printsOf, startColour, styleOf, traySize, withLook, withStyle } from './kit.js';
import * as layout from './layout.js';
import { PRINTERS } from './printers.js';

const $ = id => document.getElementById(id);
const START = '2x2/bone.b8/fan.green/leds.coral/screen.yellow.0+dial.cream.2+button.green.3/controls.yellow';

// ---------- State ----------
// { cols, rows, gaps, ports, base, look, bevel, tops: [{ type, colour, cell, look, style }] }.
// layout.js explains them. The state's own look is the one new tops get.
let state = layout.read(location.hash.slice(1)) || layout.read(window.savedLayout ?? '') || layout.read(START);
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
    if (!layout.has(state, selected >> 2)) selected = layout.slotsOf(state)[0] * 4;
    selected = layout.regionAt(state, selected).cell;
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

function setShape({ state: next, lost }) {
    change(next, lost ? `${lost} ${lost > 1 ? 'tops' : 'top'} no longer fit. Undo brings ${lost > 1 ? 'them' : 'it'} back.` : '');
}

// Tops still in their starting colour take the new look's; colours people chose stay.
const mixed = () => state.tops.some(t => t.look !== state.tops[0].look);
function setLook(look) {
    change({ ...state, look, tops: state.tops.map(t => withLook(t, look)) });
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
        if (layout.has(state, slot)) el.append(...regions(slot).map(planButton));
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
        if (!layout.has(state, to >> 2)) return;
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
        el.innerHTML = `<p></p><div class="looks" role="group" aria-label="Look of this top">${Object.entries(LOOKS).map(([id, name]) => `<button type="button" data-look="${id}">${name}</button>`).join('')}</div>${styles ? '<div class="styles" role="group" aria-label="Style"></div>' : ''}<div class="swatches"></div><button type="button" class="remove">Remove top</button>`;
        el.querySelector('.remove').onclick = () => { actions.remove(selected); focusSelected(); };
    }
    el.querySelector('p').textContent = `${TOPS[top.type].title ?? TOPS[top.type].name} top`;
    el.querySelectorAll('[data-look]').forEach(b => {
        b.setAttribute('aria-pressed', b.dataset.look === top.look);
        b.onclick = () => edit(t => withLook(t, b.dataset.look));
    });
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

// The base from above: slots to take away, spaces to add one, and tabs for cable openings.
const SIDE_NAMES = { n: 'back', e: 'right', s: 'front', w: 'left' };
function renderShape() {
    const el = $('shape'), focused = el.contains(document.activeElement) ? document.activeElement.dataset.key : null;
    const around = n => n < MAX ? [-1, n] : [0, n - 1];          // a ring of spaces, while there's room to grow
    const [x0, x1] = around(state.cols), [y0, y1] = around(state.rows);
    el.style.gridTemplateColumns = `repeat(${x1 - x0 + 1}, var(--bay))`;
    el.style.setProperty('--tray', COLOURS[state.base].hex);
    el.style.setProperty('--on', iconColour(state.base));
    const button = (className, key, label, press) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = className;
        b.dataset.key = key;
        b.setAttribute('aria-label', label);
        b.onclick = press;
        return b;
    };
    const cells = [];
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const slot = y * state.cols + x, real = x >= 0 && y >= 0 && x < state.cols && y < state.rows && layout.has(state, slot);
        if (!real) {
            if (!layout.canAdd(state, x, y)) { cells.push(document.createElement('span')); continue; }
            const add = button('add', `add${x},${y}`, `Add a slot at column ${x + 1}, row ${y + 1}`, () => setShape(layout.addSlot(state, x, y)));
            add.textContent = '+';
            cells.push(add);
            continue;
        }
        const bay = document.createElement('div'), take = button('take', `take${slot}`, `Take away slot ${slot + 1}`, () => setShape(layout.removeSlot(state, slot)));
        bay.className = 'bay';
        take.textContent = '−';
        take.disabled = !layout.canRemove(state, slot);
        bay.append(take, ...layout.outerSides(state, slot).map(side => {
            const port = button(`port ${side}`, slot + side, `Cable opening, ${SIDE_NAMES[side]} of slot ${slot + 1}`, () => change(layout.togglePort(state, slot + side)));
            port.setAttribute('aria-pressed', state.ports.includes(slot + side));
            return port;
        }));
        cells.push(bay);
    }
    el.replaceChildren(...cells);
    if (focused) (el.querySelector(`[data-key="${focused}"]:not(:disabled)`) ?? el.querySelector('button:not(:disabled)')).focus();
}

// Slots with smaller tops need a printed post in the middle to screw them to.
const splitSlots = () => new Set(state.tops.filter(t => TOPS[t.type].size !== 'full').map(t => t.cell >> 2)).size;

function printList() {
    const count = parts => {
        const lines = new Map();
        for (const part of parts) {
            const { text, colour } = part;
            const key = `${text}/${colour}`;
            lines.set(key, { ...part, count: (lines.get(key)?.count || 0) + 1 });
        }
        return [...lines.values()];
    };
    const order = Object.keys(TOPS);
    const tops = [...state.tops].sort((a, b) => order.indexOf(a.type) - order.indexOf(b.type));
    const size = `${traySize(state.cols)} × ${traySize(state.rows)} mm`, holes = state.ports.length;
    const lines = [{ colour: state.base, count: 1, file: 'base', text: `Base, ${state.gaps.length ? `${layout.slotsOf(state).length} slots, ${size} overall` : size}, `
        + `${holes || 'no'} cable ${holes === 1 ? 'opening' : 'openings'}` }];
    if (splitSlots()) lines.push({ colour: state.base, text: 'Centre post', file: 'post', count: splitSlots() });
    const prints = tops.map(printsOf);
    lines.push(...count(prints.map(p => p[0])), ...count(prints.flatMap(p => p.slice(1))));
    return lines;
}

// Full and half tops take four screws, small ones two. Each goes into its own brass insert.
function fixings() {
    const n = state.tops.reduce((sum, t) => sum + (TOPS[t.type].size === 'small' ? 2 : 4), 0), posts = splitSlots();
    const held = state.tops.reduce((sum, t) => sum + ({ stick: 4, atom: 2 }[t.type] ?? 0), 0);
    const toggles = state.tops.filter(t => styleOf(t) === 'toggle').length;
    if (!n) return '';
    return (state.bevel ? `Print the tops with a ${state.bevel} mm bevel. ` : '') + `To buy for fixing the tops: ${n + held} M3 × 10 mm screws and ${n} M3 heat-set inserts`
        + (posts ? `, plus ${posts * 2} M2.5 × 8 mm screws for the centre ${posts > 1 ? 'posts' : 'post'}.` : '.')
        + (held ? ` ${held} of the M3 screws hold in the M5 gadgets, straight into the plastic.` : '')
        + (toggles ? ` The toggle ${toggles > 1 ? 'switches need push-on lever covers' : 'switch needs a push-on lever cover'}.` : '');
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
    lookButtons.forEach(({ look, b }) => b.setAttribute('aria-pressed', state.tops.length ? state.tops.every(t => t.look === look) : look === state.look));
    Object.entries(tiles).forEach(([type, el]) => paint(el, type));
    renderPlan();
    renderSelected();
    swatches($('baseSwatches'), state.base, 'Base colour', base => change({ ...state, base }));
    renderShape();
    $('bevel').value = state.bevel;
    $('bevelSize').textContent = state.bevel ? `${state.bevel} mm` : 'None';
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
    tile.className = `tile ${top.size}`;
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
// Dragging the slider updates the view as it goes, and counts as one step to undo.
let unbevelled = null;
$('bevel').oninput = e => {
    unbevelled ??= state;
    state = { ...state, bevel: +e.target.value };
    render();
};
$('bevel').onchange = () => {
    if (!unbevelled) return;
    const next = state;
    state = unbevelled;
    unbevelled = null;
    change(next);
};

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
    const mix = mixed(), calm = !mix && state.look === 'minimal';
    const base = pick(calm ? ['bone', 'ink'] : Object.keys(COLOURS));
    const colours = calm ? ['ink', 'ink', 'bone'] : Object.keys(COLOURS).filter(c => c !== base);
    const sized = size => Object.keys(TOPS).filter(t => TOPS[t].size === size);
    const mixes = [['full'], ['full'], ['half', , 'small', 'small'], ['small', 'small', 'half'], ['small', 'small', 'small', 'small']];
    const tops = [];
    for (const slot of layout.slotsOf(state))
        pick(mixes).forEach((size, q) => {
            const top = { type: pick(sized(size)), colour: pick(colours), cell: slot * 4 + q, look: mix ? pick(Object.keys(LOOKS)) : state.look };
            tops.push(STYLES[top.type] ? withStyle(top, pick(Object.keys(STYLES[top.type]))) : top);
        });
    if (calm) pick(tops).colour = pick(['coral', 'yellow', 'blue', 'green', 'red']);
    change({ ...state, base, tops });
};
$('recentre').onclick = () => stage?.recentre();
$('copyLink').onclick = () => copy(location.href.split('#')[0] + '#' + layout.write(state), 'Link copied');
$('copyList').onclick = () => copy(printList().map(l => `${l.count} × ${l.text}, ${COLOURS[l.colour].name.toLowerCase()}`).concat(fixings() || []).join('\n'), 'Print list copied');
$('savePicture').onclick = () => stage ? stage.picture() : say('The picture needs the 3D view, which isn’t available here.');

// ---------- Print files ----------
const remember = {
    get: () => { try { return localStorage.getItem('case-printer'); } catch { return null; } },
    set: id => { try { localStorage.setItem('case-printer', id); } catch { /* it just asks again next time */ } },
};
$('printer').append(...Object.entries(PRINTERS).map(([id, p]) => new Option(p.name, id)));
$('printer').value = Object.hasOwn(PRINTERS, remember.get() ?? '') ? remember.get() : 'p3c';
$('printer').onchange = () => remember.set($('printer').value);

async function save(blob, filename) {
    // On claude.ai, pages hand files over through the app instead of a link.
    const downloads = await window.claude?.use?.('downloads');
    if (downloads) return downloads.save({ filename, data: blob });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

$('printFiles').onclick = async () => {
    const button = $('printFiles'), label = button.textContent, printer = PRINTERS[$('printer').value];
    button.disabled = true;
    button.textContent = 'Making the files…';
    $('printNote').textContent = '';
    try {
        const { printFiles } = await import('./print.js');
        const { blob, plates } = await printFiles(state, printList(), printer, fixings());
        await save(blob, 'my-case.zip');
        $('printNote').textContent = `${plates.length} ${plates.length > 1 ? 'plates' : 'plate'}: ${plates.map(p => p.name).join(', ')}. Unzip, then open each one in Bambu Studio.`;
    } catch (error) {
        console.error(error);
        $('printNote').textContent = error.friendly ? error.message : 'The files couldn’t be made. Reload the page and try again.';
    }
    button.disabled = false;
    button.textContent = label;
};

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
