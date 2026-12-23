import { TOPS, COLOURS, MAX, traySize } from './kit.js';

const $ = id => document.getElementById(id);
const START = '2x2/bone/fan.green/camera.coral/speaker.blue/controls.yellow';

// ---------- State ----------
// bays run left to right, back row first. Each is null or { type, colour }.
let state = read(location.hash.slice(1)) || read(START);
let selected = 0;
const history = [];
let stage = null;

// The whole design lives in the link: 2x2/bone/fan.green/-/speaker.blue/-
function write(s) {
    return [`${s.cols}x${s.rows}`, s.base, ...s.bays.map(b => b ? `${b.type}.${b.colour}` : '-')].join('/');
}
function read(text) {
    const [size, base, ...rest] = text.split('/');
    const m = /^([1-9])x([1-9])$/.exec(size);
    if (!m || +m[1] > MAX || +m[2] > MAX || !Object.hasOwn(COLOURS, base)) return null;
    const cols = +m[1], rows = +m[2];
    const bays = Array.from({ length: cols * rows }, (_, i) => {
        const [type, colour] = (rest[i] || '').split('.');
        return Object.hasOwn(TOPS, type) && Object.hasOwn(COLOURS, colour) ? { type, colour } : null;
    });
    return { cols, rows, base, bays };
}

function change(next, message) {
    const before = write(state), after = write(next);
    if (before === after) return;
    history.push(before);
    state = next;
    window.history.replaceState(null, '', '#' + after);
    selected = Math.min(selected, state.bays.length - 1);
    render();
    if (message) say(message);
}
const withBays = edit => { const bays = [...state.bays]; edit(bays); return { ...state, bays }; };

const actions = {
    place(type, bay, colour = TOPS[type].colour) {
        selected = bay;
        change(withBays(b => { b[bay] = { type, colour }; }), `${TOPS[type].name} top added`);
        render();
    },
    move(from, to) {
        selected = to;
        change(withBays(b => { [b[from], b[to]] = [b[to], b[from]]; }));
        render();
    },
    remove(bay) {
        const top = state.bays[bay];
        if (top) change(withBays(b => { b[bay] = null; }), `${TOPS[top.type].name} top removed`);
    },
    select(bay) { selected = bay; render(); },
};

function add(type) {
    const bay = state.bays[selected] ? state.bays.indexOf(null) : selected;
    if (bay < 0) say('Every bay is full. Remove a top or make the base bigger.');
    else actions.place(type, bay);
}

function resize(cols, rows) {
    const bays = Array(cols * rows).fill(null), spare = [];
    state.bays.forEach((top, i) => {
        const x = i % state.cols, y = Math.floor(i / state.cols);
        if (x < cols && y < rows) bays[y * cols + x] = top;
        else if (top) spare.push(top);
    });
    // Tops that lose their bay move to an empty one if there is one.
    while (spare.length && bays.includes(null)) bays[bays.indexOf(null)] = spare.shift();
    const lost = spare.length;
    change({ ...state, cols, rows, bays }, lost ? `${lost} ${lost > 1 ? 'tops' : 'top'} no longer fit. Undo brings ${lost > 1 ? 'them' : 'it'} back.` : '');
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

function renderPlan() {
    const plan = $('plan');
    const hadFocus = plan.contains(document.activeElement);
    plan.style.gridTemplateColumns = `repeat(${state.cols}, auto)`;
    plan.style.setProperty('--tray', COLOURS[state.base].hex);
    plan.replaceChildren(...state.bays.map((top, i) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.setAttribute('aria-pressed', i === selected);
        b.setAttribute('aria-label', `Bay ${i + 1}, ${top ? `${TOPS[top.type].name}, ${COLOURS[top.colour].name}` : 'empty'}`);
        if (top) {
            b.className = 'filled';
            b.style.setProperty('--c', COLOURS[top.colour].hex);
            b.style.color = iconColour(top.colour);
            b.innerHTML = TOPS[top.type].icon;
        }
        b.onclick = () => actions.select(i);
        b.onkeydown = e => {
            const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -state.cols, ArrowDown: state.cols }[e.key];
            if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); actions.remove(i); return; }
            if (!step) return;
            e.preventDefault();
            const to = i + step;
            const sideways = Math.abs(step) === 1 && state.cols > 1 && Math.floor(to / state.cols) !== Math.floor(i / state.cols);
            if (to < 0 || to >= state.bays.length || sideways) return;
            if (e.shiftKey && state.bays[i]) actions.move(i, to); else actions.select(to);
        };
        return b;
    }));
    if (hadFocus) plan.children[selected].focus();
}

function renderSelected() {
    const el = $('selected'), top = state.bays[selected];
    if (!top) {
        el.innerHTML = '<p>Empty bay</p><p class="hint">Click a top to put it here.</p>';
        return;
    }
    if (!el.querySelector('.swatches')) {
        el.innerHTML = '<p></p><div class="swatches"></div><button type="button" class="remove">Remove top</button>';
        el.querySelector('.remove').onclick = () => { actions.remove(selected); $('plan').children[selected].focus(); };
    }
    el.querySelector('p').textContent = `${TOPS[top.type].name} top`;
    swatches(el.querySelector('.swatches'), top.colour, 'Top colour', colour =>
        change(withBays(b => { b[selected] = { ...b[selected], colour }; })));
}

function printList() {
    const counts = new Map();
    for (const top of state.bays) if (top) {
        const key = `${top.type}.${top.colour}`;
        counts.set(key, (counts.get(key) || 0) + 1);
    }
    const lines = [{ colour: state.base, text: `Base, ${traySize(state.cols)} × ${traySize(state.rows)} mm`, count: 1 }];
    for (const [key, count] of [...counts].sort()) {
        const [type, colour] = key.split('.');
        lines.push({ colour, text: `${TOPS[type].name} top`, count });
    }
    return lines;
}

// Each top is held by four screws into brass inserts in the base.
function fixings() {
    const n = 4 * state.bays.filter(Boolean).length;
    return n ? `To buy for fixing the tops: ${n} M3 × 10 mm screws and ${n} M3 heat-set inserts.` : '';
}

function render() {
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
    tile.style.setProperty('--c', COLOURS[top.colour].hex);
    tile.innerHTML = `${top.icon}<span>${top.name}</span>`;
    $('tiles').append(tile);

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
            ghost.innerHTML = top.icon;
            ghost.style.setProperty('--c', COLOURS[top.colour].hex);
        }
        ghost.style.left = e.clientX + 'px';
        ghost.style.top = e.clientY + 'px';
        // Over the 3D view the real top follows the pointer instead of the tile.
        ghost.hidden = !!stage?.preview(type, top.colour, e.clientX, e.clientY);
    });
    const end = e => {
        if (!from) return;
        from = null;
        if (!dragged) return;
        ghost.hidden = true;
        stage?.endPreview();
        if (e.type === 'pointercancel') return;
        const planBay = [...$('plan').children].indexOf(document.elementFromPoint(e.clientX, e.clientY)?.closest('.plan button'));
        const bay = planBay >= 0 ? planBay : stage?.bayAt(e.clientX, e.clientY) ?? -1;
        if (bay >= 0) actions.place(type, bay);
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
    state = read(history.pop());
    selected = Math.min(selected, state.bays.length - 1);
    window.history.replaceState(null, '', '#' + write(state));
    render();
}
$('undo').onclick = undo;
addEventListener('keydown', e => {
    if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); }
});

$('shuffle').onclick = () => {
    const pick = list => list[Math.floor(Math.random() * list.length)];
    const base = pick(Object.keys(COLOURS));
    const colours = Object.keys(COLOURS).filter(c => c !== base);
    change({ ...state, base, bays: state.bays.map(() => ({ type: pick(Object.keys(TOPS)), colour: pick(colours) })) });
};
$('recentre').onclick = () => stage?.recentre();
$('copyLink').onclick = () => copy(location.href.split('#')[0] + '#' + write(state), 'Link copied');
$('copyList').onclick = () => copy(printList().map(l => `${l.count} × ${l.text}, ${COLOURS[l.colour].name.toLowerCase()}`).concat(fixings() || []).join('\n'), 'Print list copied');
$('savePicture').onclick = () => stage ? stage.picture() : say('The picture needs the 3D view, which isn’t available here.');

addEventListener('hashchange', () => {
    const next = read(location.hash.slice(1));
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
