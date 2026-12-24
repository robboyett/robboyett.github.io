import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { COLOURS, PITCH, TOPS, boneOn, coralOn, lit, styleOf, traySize, turnedBlank } from './kit.js';
import { SIDES, has, outerSides, placeOf, regionAt, slotTops, slotsOf, snap } from './layout.js';
import { LOGO } from './logo.js';

// Everything inside `board` uses the printable kit's axes: mm, Z up, front towards -Y.
const SEAT = 10, TALL = 26, UNDER = 22.5, GROOVE = TALL - 1.2, FEET = 3;
const SIZE = 79.5, SMALL = 39.5, CORNER = 6, WALL = 3;

// ---------- Geometry ----------
function roundedRect(w, d, r, Type = THREE.Shape) {
    const x = w / 2, y = d / 2, s = new Type();
    s.moveTo(-x + r, -y);
    s.lineTo(x - r, -y); s.absarc(x - r, -y + r, r, -Math.PI / 2, 0);
    s.lineTo(x, y - r); s.absarc(x - r, y - r, r, 0, Math.PI / 2);
    s.lineTo(-x + r, y); s.absarc(-x + r, y - r, r, Math.PI / 2, Math.PI);
    s.lineTo(-x, -y + r); s.absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5);
    return s;
}
const circle = (r, x = 0, y = 0, Type = THREE.Path) => new Type().absarc(x, y, r, 0, Math.PI * 2);

function slab(shape, z0, z1, holes = [], curveSegments = 20) {
    shape.holes.push(...holes);
    return new THREE.ExtrudeGeometry(shape, { depth: z1 - z0, bevelEnabled: false, curveSegments }).translate(0, 0, z0);
}
function rod(r, z0, z1, x = 0, y = 0, r2 = r) {
    return new THREE.CylinderGeometry(r2, r, z1 - z0, 48).rotateX(Math.PI / 2).translate(x, y, (z0 + z1) / 2);
}
function box(w, d, h, x, y, z) { return new THREE.BoxGeometry(w, d, h).translate(x, y, z); }
const merge = list => mergeGeometries(list.map(g => { const n = g.index ? g.toNonIndexed() : g; n.deleteAttribute('uv'); return n; }));

const comb = Array.from({ length: 11 }, (_, i) => -25 + i * 5);
const small = [-5, 0, 5];
const corners = d => [[-d, -d], [d, -d], [d, d], [-d, d]];

// The three blocks: outline, screw points, and where grooves cut the front, right, back and left edges.
// A half block is drawn for the back of a slot and a small one for its back right quarter.
const BLOCKS = {
    full:  { w: SIZE, d: SIZE, screws: corners(34), combs: [comb, [], comb, []], reach: 7.5 },
    half:  { w: SIZE, d: SMALL, screws: [[-34, 14], [34, 14], [-6, -14], [6, -14]], combs: [comb.filter(x => Math.abs(x) > 12), [], comb, []], reach: 2.8 },
    small: { w: SMALL, d: SMALL, screws: [[14, 14], [-14, -14]], combs: [small, small, small, small], reach: 2.8 },
};
const GADGET = TALL - 1.5;       // the face of a gadget under a thinned roof
const TOOTH = 1.3;               // half a groove
let plain = false;               // set while building a top for the minimal look
const screwHoles = ({ screws }, r = 3.3) => screws.map(([x, y]) => circle(r, x, y));

// A block's outline, with grooves cut into its edges.
function combed({ w, d, combs }, depth) {
    const s = new THREE.Shape(), sides = [[w, d], [d, w], [w, d], [d, w]];
    sides.forEach(([along, across], i) => {
        const angle = i * Math.PI / 2, c = Math.round(Math.cos(angle)), n = Math.round(Math.sin(angle));
        // Each side is drawn as if it were the front, left to right, then turned into place.
        const to = (x, y, method = 'lineTo') => s[method](x * c - y * n, x * n + y * c);
        const edge = -across / 2, end = along / 2 - CORNER;
        to(-end, edge, i ? 'lineTo' : 'moveTo');
        const sign = i < 2 ? 1 : -1;
        for (const x of (plain ? [] : combs[i]).map(x => x * sign).sort((p, q) => p - q)) {
            to(x - TOOTH, edge); to(x - TOOTH, edge + depth); to(x + TOOTH, edge + depth); to(x + TOOTH, edge);
        }
        to(end, edge);
        s.absarc(end * c - (edge + CORNER) * n, end * n + (edge + CORNER) * c, CORNER, angle - Math.PI / 2, angle);
    });
    return s;
}

// `through` cuts the whole face; `graphic` only its top layer.
function block(size, through = () => [], face = null, graphic = () => []) {
    const b = BLOCKS[size];
    const inside = () => roundedRect(b.w - 2 * WALL, b.d - 2 * WALL, CORNER - WALL, THREE.Path);
    const posts = () => b.screws.map(([x, y]) => slab(circle(5, x, y, THREE.Shape), 1, UNDER, [circle(3.3, x, y)]));
    if (plain && !face) return [
        slab(roundedRect(b.w, b.d, CORNER), 0, UNDER, [inside()]),
        slab(roundedRect(b.w, b.d, CORNER), UNDER, TALL, [...screwHoles(b), ...through()]),
        ...posts(),
    ];
    return [
        slab(roundedRect(b.w, b.d, CORNER), 0, 6.7, [inside()]),
        slab(combed(b, 1.2), 6.7, UNDER, [inside()]),
        slab(combed(b, 1.2), UNDER, GROOVE, [...screwHoles(b), ...through()]),
        ...(face || [slab(combed(b, b.reach), GROOVE, TALL, [...screwHoles(b), ...through(), ...graphic()])]),
        ...posts(),
    ];
}
// Rings cut into the face: everything outside the biggest, then the flats between them.
const ringed = (size, rings, hole) => plain ? null : [
    slab(combed(BLOCKS[size], BLOCKS[size].reach), GROOVE, TALL, [...screwHoles(BLOCKS[size]), circle(rings[0][0])], 40),
    ...rings.map(([, inner], i) => slab(circle(inner, 0, 0, THREE.Shape), GROOVE, TALL, [circle(rings[i + 1]?.[0] ?? hole)], 40)),
];

function capsule(width, y0, y1, x = 0, angle = 0) {
    const r = width / 2, points = [];
    for (let i = 0; i <= 8; i++) points.push([Math.cos(i * Math.PI / 8) * r, y1 + Math.sin(i * Math.PI / 8) * r]);
    for (let i = 8; i <= 16; i++) points.push([Math.cos(i * Math.PI / 8) * r, y0 + Math.sin(i * Math.PI / 8) * r]);
    const c = Math.cos(angle), n = Math.sin(angle);
    return points.map(([px, py]) => new THREE.Vector2((px + x) * c - py * n, (px + x) * n + py * c));
}
const path = points => new THREE.Path(points);

// A rounded window, centred on x, y.
const windowAt = (w, d, r, x, y) => path(roundedRect(w, d, r).getPoints(8).map(p => new THREE.Vector2(p.x + x, p.y + y)));
// A bought gadget lying face up under the roof: its body, and flat layers on its face.
const layer = (w, d, r, x, y, z0, z1) => slab(roundedRect(w, d, r), z0, z1).translate(x, y, 0);

// The logo sunk into a face, turned by quarter turns so it reads upright however the block sits.
function logoFace(size, { sunk, raised }, turns = 0) {
    const b = BLOCKS[size], c = [1, 0, -1, 0][turns], n = [0, 1, 0, -1][turns];
    const points = flat => Array.from({ length: flat.length / 2 }, (_, i) => [flat[i * 2], flat[i * 2 + 1]])
        .map(([x, y]) => new THREE.Vector2(x * c - y * n, x * n + y * c));
    return [
        slab(combed(b, b.reach), GROOVE, TALL, [...screwHoles(b), ...sunk.map(p => path(points(p)))]),
        ...raised.map(([shell, ...holes]) => slab(new THREE.Shape(points(shell)), GROOVE, TALL, holes.map(p => path(points(p))))),
    ];
}

// Slopes the top edge of a block in by `bevel`, starting that far below its face.
function bevelled(geometry, { w, d }, bevel) {
    const from = TALL - bevel, source = geometry.attributes.position.array, out = [];
    const cx = w / 2 - CORNER, cy = d / 2 - CORNER;
    const add = ([x, y, z]) => {
        if (z > from) {
            // The outline shrinks as it rises; anything outside it is pulled in to its edge.
            const kx = Math.max(-cx, Math.min(cx, x)), ky = Math.max(-cy, Math.min(cy, y)), far = Math.hypot(x - kx, y - ky), most = CORNER - (z - from);
            if (far > most) { x = kx + (x - kx) * most / far; y = ky + (y - ky) * most / far; }
        }
        out.push(x, y, z);
    };
    const cross = (a, b) => { const t = (from - a[2]) / (b[2] - a[2]); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, from]; };
    for (let i = 0; i < source.length; i += 9) {
        const tri = [0, 3, 6].map(k => [source[i + k], source[i + k + 1], source[i + k + 2]]);
        const up = tri.map(p => p[2] > from + 1e-4), down = tri.map(p => p[2] < from - 1e-4);
        if (!up.includes(true) || !down.includes(true)) { tri.forEach(add); continue; }
        for (const keep of [p => p[2] >= from, p => p[2] <= from]) {
            const part = [];
            tri.forEach((p, k) => {
                const q = tri[(k + 1) % 3];
                if (keep(p)) part.push(p);
                if ((p[2] - from) * (q[2] - from) < 0) part.push(cross(p, q));
            });
            for (let k = 1; k + 1 < part.length; k++) [part[0], part[k], part[k + 1]].forEach(add);
        }
    }
    const result = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
    result.computeVertexNormals();
    return result;
}

// Each top is a coloured print plus the bought or contrasting parts that show.
const build = {
    fan() {
        const h = SIZE / 2, face = [], side = plain ? h : h - 1.2;
        for (let x = -22.5; x <= 22.5; x += 5) face.push(slab(new THREE.Shape([
            new THREE.Vector2(x - 2.5 + TOOTH, -h), new THREE.Vector2(x + 2.5 - TOOTH, -h),
            new THREE.Vector2(x + 2.5 - TOOTH, h), new THREE.Vector2(x - 2.5 + TOOTH, h)]), GROOVE, TALL));
        for (const side of [-1, 1]) {
            const s = new THREE.Shape(), i = 25 + TOOTH;
            s.moveTo(side * i, -h); s.lineTo(side * (h - CORNER), -h);
            s.absarc(side * (h - CORNER), -h + CORNER, CORNER, -Math.PI / 2, side > 0 ? 0 : -Math.PI, side < 0);
            s.lineTo(side * h, h - CORNER);
            s.absarc(side * (h - CORNER), h - CORNER, CORNER, side > 0 ? 0 : Math.PI, Math.PI / 2, side < 0);
            s.lineTo(side * i, h);
            face.push(slab(s, GROOVE, TALL, [
                ...BLOCKS.full.screws.filter(([x]) => x * side > 0).map(([x, y]) => circle(3.3, x, y)),
                path(capsule(2.6, -26, 26, side * 30)), path(capsule(2.6, -26, 26, side * 35)),
            ]));
        }
        const grille = () => comb.map(x => {
            const points = [];
            for (const end of [1, -1]) for (let i = 0; i <= 4; i++) {
                const px = x + end * (TOOTH - i * TOOTH / 2);
                points.push(new THREE.Vector2(px, end * Math.sqrt(28.5 ** 2 - px ** 2)));
            }
            return path(points);
        });
        const blades = [];
        for (let i = 0; i < 7; i++) blades.push(box(8, 17, 1, 0, 18, 0).rotateY(.5).rotateZ(i * Math.PI * 2 / 7));
        return {
            print: block('full', grille, plain ? null : face),
            dark: [rod(30, 2, 3), ...[-1, 1].flatMap(s => comb.map(x => box(2.4, .1, 6, x, s * side, 11)))],
            spin: [...blades, rod(11, -4, 3)],
        };
    },
    camera() {
        const cone = [];                          // a funnel seen from inside, 13 mm wide at the lens
        for (let i = 0; i < 64; i++) {
            const at = (r, k, z) => [Math.cos(k * Math.PI / 32) * r, Math.sin(k * Math.PI / 32) * r, z];
            const [a, b, c, d] = [at(18, i, TALL), at(18, i + 1, TALL), at(6.5, i + 1, 14.5), at(6.5, i, 14.5)];
            cone.push(...a, ...b, ...c, ...a, ...c, ...d);
        }
        const funnel = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(cone, 3));
        funnel.computeVertexNormals();
        return {
            print: [...block('full', () => [circle(18)], ringed('full', [[29, 26.2], [23, 21.6]], 18)), funnel],
            dark: [rod(6.6, 12, 13)],
            glass: [new THREE.SphereGeometry(4, 32, 16).scale(1, 1, .4).translate(0, 0, 13)],
        };
    },
    speaker() {
        const step = 6.1, rise = step * Math.sqrt(3) / 2;
        const dots = () => Array.from({ length: 7 }, (_, row) => Array.from({ length: 7 - row }, (_, i) =>
            circle(2.25, (i - (6 - row) / 2) * step, (row - 2) * rise))).flat();
        return { print: block('full', dots), dark: [rod(26, 18, 19)] };
    },
    controls() {
        const dashes = () => Array.from({ length: 19 }, (_, i) => (i * 15 - 135) * Math.PI / 180).flatMap(a =>
            [[19.3, 20.7], [23.1, 24.5]].map(([y0, y1]) => path(capsule(1.6, y0, y1, 0, a).map(p => p.setY(p.y + 5)))));
        return {
            print: block('full', undefined, null, dashes),
            bone: knob(16, 5),
            pointer: [box(2.2, 11, .3, 0, 14, KNOB_TOP)],
            buttons: [-18, 0, 18].flatMap(x => push(x, -23)),
        };
    },
    leds() {
        const at = [];
        for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) at.push([(x - 3.5) * 7.62, (3.5 - y) * 7.62, lit(x, y)]);
        const lamps = on => at.filter(a => a[2] === on).map(([x, y]) => new THREE.CircleGeometry(2.5, 20).translate(x, y, UNDER));
        return {
            print: block('full', () => at.map(([x, y]) => circle(2.7, x, y))),
            dark: [box(60, 60, 8, 0, 0, UNDER - 4.2)],
            unlit: lamps(false),
            glow: lamps(true),
        };
    },
    screen() {
        const line = [slab(combed(BLOCKS.half, 2.8), TALL - .8, TALL, [...screwHoles(BLOCKS.half), roundedRect(38, 16, 3, THREE.Path)]),
            slab(roundedRect(35.4, 13.4, 1.7), TALL - .8, TALL, [roundedRect(26, 9, 1, THREE.Path)])];
        const base = slab(combed(BLOCKS.half, 2.8), GROOVE, TALL - .8, [...screwHoles(BLOCKS.half), roundedRect(26, 9, 1, THREE.Path)]);
        const wave = [2, 4, 3, 5, 2.5, 4.5, 3, 1.5, 3.5, 5, 3, 2];
        return {
            print: block('half', () => [roundedRect(24, 7, 1, THREE.Path)], plain ? null : [base, ...line]),
            dark: [box(30, 11, 1, 0, 0, UNDER)],
            glow: wave.map((h, i) => box(1.1, h, .1, (i - 5.5) * 1.8, 0, UNDER + .6)),
        };
    },
    button: style => buttons[style](),
    dial: () => ({
        print: block('small', undefined, null, () => Array.from({ length: 24 }, (_, i) => path(capsule(1.6, 13.8, 14.5, 0, i * Math.PI / 12)))),
        bone: knob(12, 0),
        pointer: [box(2, 6.5, .3, 0, 7, KNOB_TOP)],
    }),
    light: () => ({
        print: block('small', () => [circle(5.1)], null, () => Array.from({ length: 12 }, (_, i) => i * Math.PI / 6)
            .flatMap(a => [path(capsule(1.8, 8.6, 9.7, 0, a)), path(capsule(1.8, 12.6, 14.2, 0, a))])),
        glow: [rod(4.9, UNDER - 2, TALL + 1), new THREE.SphereGeometry(4.9, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2).translate(0, 0, TALL + 1)],
    }),
    blank: turned => ({ print: block('small', undefined, logoFace('small', LOGO.small, turned === 'turned' ? 1 : 0)) }),
    plate: () => ({ print: block('full', undefined, logoFace('full', LOGO.full)) }),
    stick: () => ({
        print: block('full', () => [windowAt(44.2, 21.5, 3, -9, 0)]),
        orange: [layer(48.2, 25.5, 3, -9, 0, GADGET - 13.7, GADGET), layer(10.5, 13, 2.5, 6.6, 0, GADGET, GADGET + .5)],
        glass: [layer(30, 18.5, 1.5, -15, 0, GADGET, GADGET + .1)],
        glow: [layer(12, 1.6, .5, -19, 3.4, GADGET + .1, GADGET + .2), layer(19, 1.6, .5, -15.5, 0, GADGET + .1, GADGET + .2), layer(8, 1.6, .5, -21, -3.4, GADGET + .1, GADGET + .2)],
    }),
    atom: () => ({
        print: block('half', () => [windowAt(21.4, 21.4, 3, 0, 3.6)]),
        dark: [layer(24, 24, 3, 0, 3.6, GADGET - 13, GADGET)],
        glass: [layer(17.5, 17.5, 1, 0, 3.6, GADGET, GADGET + .1)],
        glow: [layer(3, 6, 1.4, -3, 4.6, GADGET + .1, GADGET + .2), layer(3, 6, 1.4, 3, 4.6, GADGET + .1, GADGET + .2)],
        turns: true,                             // the gadget sits off centre, so it turns with its window
    }),
};

const DEG = Math.PI / 180;
// A curved groove, centred on an angle.
function arc(r0, r1, middle, half) {
    const at = (r, a) => new THREE.Vector2(Math.cos(a * DEG) * r, Math.sin(a * DEG) * r), points = [];
    for (let i = -8; i <= 8; i++) points.push(at(r1, middle + half * i / 8));
    for (let i = 8; i >= -8; i--) points.push(at(r0, middle + half * i / 8));
    return path(points);
}
const lathe = points => new THREE.LatheGeometry(points.map(([r, z]) => new THREE.Vector2(r, z)), 48).rotateX(Math.PI / 2).translate(0, 0, TALL);

const buttons = {
    round: () => ({ print: block('small', () => [circle(6.1)], ringed('small', [[15, 13.2], [11.4, 10]], 6.1)), buttons: push(0, 0) }),
    arcade: () => ({
        print: block('small', () => [circle(12)], null, () => [135, -45].flatMap(a => [arc(15.6, 17.2, a, 20), arc(19, 20.6, a, 12)])),
        buttons: [
            lathe([[13.8, 0], [13.8, 1.2], [13.3, 2.2], [12.2, 2.6], [10.5, 2.6], [10.5, 1]]),
            lathe([[10.5, 1], [9.8, 1]]),
            lathe([[9.8, 1], [9.8, 4.7], [9.5, 5.4], [8.8, 5.6], [0, 5.6]]),
        ],
    }),
    key() {
        const cap = slab(roundedRect(18, 18, 2), TALL + 5.2, TALL + 13.6), p = cap.attributes.position;
        for (let i = 0; i < p.count; i++) if (p.getZ(i) > TALL + 9) p.setXY(i, p.getX(i) * 14 / 18, p.getY(i) * 14 / 18);
        cap.computeVertexNormals();
        const b = BLOCKS.small, bars = [0, 1, 2, 3].map(i => path(capsule(1.6, -7, 7, 14, i * Math.PI / 2)));
        const square = () => roundedRect(14, 14, .3, THREE.Path);
        return {
            print: block('small', () => [square()], plain ? null : [
                slab(combed(b, b.reach), GROOVE, TALL, [...screwHoles(b), roundedRect(22.6, 22.6, 4, THREE.Path), ...bars]),
                slab(roundedRect(19.8, 19.8, 2.6), GROOVE, TALL, [square()]),
            ]),
            dark: [box(15.6, 15.6, 1, 0, 0, TALL + .5), box(12, 12, 5, 0, 0, TALL + 3.5)],
            bone: [cap],
        };
    },
    toggle() {
        const lean = g => g.rotateX(-12 * DEG).translate(0, 0, TALL + 4);
        return {
            print: [
                ...block('small', () => [circle(3.25)], plain ? [slab(combed(BLOCKS.small, 0), GROOVE, TALL, [...screwHoles(BLOCKS.small), circle(3.25), circle(2.6, 0, 11)])] : null, () => [arc(13.2, 15, 0, 37), arc(13.2, 15, 180, 37), circle(2.6, 0, 11), circle(3, 0, -11)]),
                ...(plain ? [] : [slab(circle(1.6, 0, -11, THREE.Shape), GROOVE, TALL)]),
            ],
            steel: [new THREE.CylinderGeometry(4.62, 4.62, 2, 6).rotateX(Math.PI / 2).translate(0, 0, TALL + 1), rod(2.95, TALL, TALL + 5.5), lean(rod(1.4, 0, 4))],
            buttons: [lean(rod(2.5, 2.7, 11)), lean(new THREE.SphereGeometry(2.5, 24, 12).scale(1, 1, .7).translate(0, 0, 11))],
            turns: true,                         // the lever leans towards the dot, whichever way the block faces
        };
    },
};

function push(x, y) { return [rod(7, TALL, TALL + 1.5, x, y), rod(5, TALL, TALL + 4, x, y)]; }

const KNOB_TOP = TALL + 15;
function knob(r, y) {
    const parts = [rod(r, TALL + 1, KNOB_TOP, 0, y, r - .6)], n = Math.round(r * 1.5);
    for (let i = 0; i < n && !plain; i++) parts.push(box(1.4, 1, 10, 0, r, TALL + 7).rotateZ(i * Math.PI * 2 / n).translate(0, y, 0));
    return parts;
}

// Walks round the base's slots and returns its edges, drawn `inset` mm inside them.
const WAYS = [[1, 0], [0, 1], [-1, 0], [0, -1]];
function outline(state, inset, convex, concave) {
    const { cols, rows } = state, steps = new Map();
    for (const slot of slotsOf(state)) {
        const [x, y] = placeOf(state, slot), at = [[x, y + 1], [x + 1, y + 1], [x + 1, y], [x, y]];
        const open = outerSides(state, slot);
        ['s', 'e', 'n', 'w'].forEach((side, way) => {
            if (open.includes(side)) steps.set(at[way] + '/' + way, { from: at[way], to: at[(way + 1) % 4], way });
        });
    }
    const loops = [], turn = (way, by) => WAYS[(way + by + 4) % 4];
    while (steps.size) {
        const corners = [], begin = [...steps][0][0];
        let key = begin;
        do {
            const { to, way } = steps.get(key);
            steps.delete(key);
            const next = [1, 0, 3].map(by => (way + by) % 4).find(w => steps.has(to + '/' + w) || begin === to + '/' + w);
            if (next !== way) {
                const [ax, ay] = turn(way, 1), [bx, by] = turn(next, 1);
                corners.push({ x: (to[0] - cols / 2) * PITCH + (ax + bx) * inset, y: (rows / 2 - to[1]) * PITCH + (ay + by) * inset, way, out: next === (way + 1) % 4 });
            }
            key = to + '/' + next;
        } while (key !== begin);
        const points = corners.flatMap(({ x, y, way, out }) => {
            const r = out ? convex : concave, [dx, dy] = WAYS[way], [nx, ny] = turn(way, out ? 1 : -1);
            const cx = x - dx * r + nx * r, cy = y - dy * r + ny * r, first = Math.atan2(-ny, -nx);
            return Array.from({ length: 9 }, (_, i) => first + (out ? 1 : -1) * i * Math.PI / 16)
                .map(a => new THREE.Vector2(cx + Math.cos(a) * r, cy + Math.sin(a) * r));
        });
        loops.push({ points, corners, area: Math.abs(THREE.ShapeUtils.area(points)) });
    }
    return loops.sort((a, b) => b.area - a.area);      // the outside first, then any hole in the middle
}

function trayGeometry(state) {
    const outer = outline(state, .25, 6, 2), inner = outline(state, 4.05, 2.2, 5.8);
    const parts = [
        slab(new THREE.Shape(outer[0].points), 0, 2.4, outer.slice(1).map(l => path(l.points))),
        slab(new THREE.Shape(outer[0].points), 2.4, SEAT, [path(inner[0].points)]),
        ...outer.slice(1).map((l, i) => slab(new THREE.Shape(inner[i + 1].points), 2.4, SEAT, [path(l.points)])),
    ];
    const dark = outline(state, 13.25, 0, 0)[0].corners.filter(c => c.out).map(c => rod(6, -FEET, .2, c.x, c.y));
    const brass = [];
    for (const slot of slotsOf(state)) {
        const { x, y } = bayCentre(slot, state);
        for (const side of outerSides(state, slot)) {
            const [dx, down] = SIDES[side], dy = -down, port = state.ports.includes(slot + side);
            const put = (along, deep, high, slide, out, z) =>
                box(dx ? deep : along, dx ? along : deep, high, x + dx * out + (dx ? 0 : slide), y + dy * out + (dx ? slide : 0), z);
            // Tabs that stand up inside the tops' outer walls to line them up.
            parts.push(put(14, 2, 10.6, -20, 35.5, 7.7), put(14, 2, 10.6, 20, 35.5, 7.7));
            if (port) dark.push(put(16, 4, 6.6, 0, 37.85, 6.75));
            if (side === 's') for (let i = 0; i < 10; i++) for (const z of [3.8, 7.4]) {
                const at = (i - 4.5) * 5;
                if (!port || Math.abs(at) > 10) dark.push(new THREE.CircleGeometry(1.3, 16).rotateX(Math.PI / 2).translate(x + at, y - 39.8, z));
            }
        }
        for (const [sx, sy] of BLOCKS.full.screws) {
            parts.push(slab(roundedRect(11, 11, 5), 2.4, SEAT).translate(x + sx * 33.6 / 34, y + sy * 33.6 / 34, 0));
            brass.push(slab(circle(2, x + sx, y + sy, THREE.Shape), SEAT - .1, SEAT + .05, [circle(1.2, x + sx, y + sy)], 8));
        }
        for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++)
            dark.push(new THREE.CircleGeometry(1.35, 12).translate(x + a * 10, y + b * 10, 2.45));
    }
    return { print: merge(parts), dark: merge(dark), brass: merge(brass) };
}

// The post that small tops share, in the middle of a slot.
const postGeometry = () => ({
    print: slab(roundedRect(26, 26, 4), 2.4, SEAT),
    brass: merge(corners(6).map(([x, y]) => slab(circle(2, x, y, THREE.Shape), SEAT - .1, SEAT + .05, [circle(1.2, x, y)], 8))),
});

function bayCentre(i, { cols, rows }) {
    return { x: (i % cols - (cols - 1) / 2) * PITCH, y: ((rows - 1) / 2 - Math.floor(i / cols)) * PITCH };
}

// The middle of a region, and how far its block is turned so its screws meet the base and post.
function spot({ cell, size }, state) {
    const { x, y } = bayCentre(cell >> 2, state), q = cell % 4;
    if (size === 'full') return { x, y, turn: 0 };
    const back = q < 2 ? 1 : -1;
    if (size === 'half') return { x, y: y + back * 20, turn: back > 0 ? 0 : Math.PI };
    return { x: x + (q % 2 ? 20 : -20), y: y + back * 20, turn: [1, 0, 2, 3][q] * Math.PI / 2 };
}

// ---------- Scene ----------
export function createStage(host, actions) {
    const calm = matchMedia('(prefers-reduced-motion: reduce)');
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    const canvas = renderer.domElement;
    canvas.setAttribute('aria-hidden', 'true');   // the layout grid offers the same to keyboards and screen readers
    host.prepend(canvas);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(28, 1, 10, 4000);
    const controls = new OrbitControls(camera, canvas);
    controls.enableDamping = true;
    controls.maxPolarAngle = 1.45;
    controls.enablePan = false;

    scene.add(new THREE.HemisphereLight('#ffffff', '#b9bcc0', 1.45));
    const sun = new THREE.DirectionalLight('#fff6e8', 2.1);
    sun.position.set(-190, 330, 130);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -230, right: 230, top: 230, bottom: -230, near: 50, far: 800 });
    sun.shadow.bias = -.0004;
    sun.shadow.normalBias = .3;
    sun.shadow.radius = 5;
    scene.add(sun);

    const floor = new THREE.Mesh(new THREE.PlaneGeometry(3000, 3000).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: .22 }));
    floor.receiveShadow = true;
    scene.add(floor);

    const board = new THREE.Group();
    board.rotation.x = -Math.PI / 2;
    board.position.y = FEET;
    scene.add(board);

    const plastic = Object.fromEntries(Object.entries(COLOURS).map(([id, c]) =>
        [id, new THREE.MeshStandardMaterial({ color: c.hex, roughness: .62 })]));
    const dark = new THREE.MeshStandardMaterial({ color: '#1a1a1b', roughness: .7 });
    const glass = new THREE.MeshStandardMaterial({ color: '#10131f', roughness: .08, metalness: .4 });

    const steel = new THREE.MeshStandardMaterial({ color: '#c3c6c8', roughness: .35, metalness: .35 });
    const brass = new THREE.MeshStandardMaterial({ color: '#c79a3e', roughness: .4, metalness: .3 });

    const unlit = new THREE.MeshStandardMaterial({ color: '#5b5a57', roughness: .6 });
    const glow = new THREE.MeshBasicMaterial({ color: '#fff3cf' });

    const orange = new THREE.MeshStandardMaterial({ color: '#f2622b', roughness: .5 });

    const shapeOf = t => t.type === 'blank' ? (turnedBlank(t) ? 'turned' : 'straight') : styleOf(t);
    const keyOf = t => [t.type, t.colour, shapeOf(t), t.look].join('.');
    const cache = {};
    function makeTop(t, bevel) {
        const { type, colour, look } = t, shape = shapeOf(t);
        plain = look === 'minimal';
        const parts = cache[[type, shape, look]] ||= Object.fromEntries(Object.entries(build[type](shape)).map(([k, v]) => [k, Array.isArray(v) ? merge(v) : v]));
        const top = new THREE.Group(), level = new THREE.Group();
        top.add(level);                         // stays facing the front when the block is turned
        const mesh = (geometry, material, to = parts.turns ? top : level) => {
            const m = new THREE.Mesh(geometry, material);
            m.castShadow = m.receiveShadow = true;
            to.add(m);
            return m;
        };
        top.userData.parts = parts;
        top.userData.body = mesh(parts.print, plastic[colour], top);
        shave(top, bevel, TOPS[type].size);
        mesh(screwHeads[TOPS[type].size], steel, top);
        if (parts.dark) mesh(parts.dark, dark);
        if (parts.orange) mesh(parts.orange, orange);
        if (parts.buttons) mesh(parts.buttons, plastic[coralOn(colour)]);
        if (parts.pointer) mesh(parts.pointer, boneOn(colour) === 'ink' ? plastic.bone : dark);
        if (parts.steel) mesh(parts.steel, steel);
        if (parts.glass) mesh(parts.glass, glass);
        if (parts.unlit) mesh(parts.unlit, unlit);
        if (parts.glow) mesh(parts.glow, glow).castShadow = false;
        if (parts.bone) mesh(parts.bone, plastic[boneOn(colour)]);
        if (parts.spin) { const s = mesh(parts.spin, plastic.bone); s.position.z = 13; top.userData.spin = s; }
        top.userData.key = keyOf(t);
        top.userData.size = TOPS[type].size;
        // A solid block to grab, so a click between the fan's slats still counts.
        mesh(grips[TOPS[type].size], dark, top).visible = false;
        return top;
    }
    // Tops of the same shape share one bevelled body, remade when the bevel changes.
    function shave({ userData: { parts, body } }, bevel, size) {
        if ((parts.bevel ?? 0) !== bevel) {
            if (parts.body && parts.body !== parts.print) parts.body.dispose();
            parts.body = bevel ? bevelled(parts.print, BLOCKS[size], bevel) : parts.print;
            parts.bevel = bevel;
        }
        body.geometry = parts.body ?? parts.print;
    }
    const sizes = make => Object.fromEntries(Object.entries(BLOCKS).map(([size, b]) => [size, make(b)]));
    const grips = sizes(b => box(b.w, b.d, TALL, 0, 0, TALL / 2));
    const turnTo = (mesh, angle) => { mesh.rotation.z = angle; mesh.children[0].rotation.z = -angle; };
    const screwHeads = sizes(b => merge(b.screws.map(([x, y]) => rod(2.8, 5, 8, x, y))));

    // Outline for the selected space, and a filled marker for the space under a drag.
    const frames = sizes(b => slab(roundedRect(b.w + 4, b.d + 4, 8), 0, .8, [roundedRect(b.w + .5, b.d + .5, 6, THREE.Path)]));
    const targets = sizes(b => slab(roundedRect(b.w - 1.5, b.d - 1.5, 6), 0, .5));
    const frame = new THREE.Mesh(frames.full, new THREE.MeshBasicMaterial({ color: '#2f5bea' }));
    const target = new THREE.Mesh(targets.full, new THREE.MeshBasicMaterial({ color: '#2f5bea', transparent: true, opacity: .55 }));
    target.visible = false;
    const posts = new THREE.Group(), post = postGeometry();
    board.add(frame, target, posts);

    let tray = null, trayKey = '', tops = [], state = null, size = null;
    const moving = new Set();

    function update(next, selected) {
        const grid = [next.cols, next.rows, next.gaps, next.ports].join('/'), reach = next.cols + 'x' + next.rows;
        if (grid !== trayKey) {
            tray?.children.forEach(m => m.geometry.dispose());
            tray?.removeFromParent();
            const g = trayGeometry(next);
            tray = new THREE.Group();
            tray.add(new THREE.Mesh(g.print), new THREE.Mesh(g.dark, dark), new THREE.Mesh(g.brass, brass));
            tray.children.forEach(m => { m.castShadow = m.receiveShadow = true; });
            board.add(tray);
            const first = !trayKey, grown = first || size.cols + 'x' + size.rows !== reach;
            trayKey = grid;
            size = next;
            if (grown) aim(first);
        }
        size = next;
        tray.children[0].material = plastic[next.base];

        posts.clear();
        for (const slot of slotsOf(next)) {
            if (!slotTops(next, slot).some(t => TOPS[t.type].size !== 'full')) continue;
            const { x, y } = bayCentre(slot, next);
            const parts = [new THREE.Mesh(post.print, plastic[next.base]), new THREE.Mesh(post.brass, brass)];
            parts.forEach(m => { m.position.set(x, y, 0); m.castShadow = m.receiveShadow = true; });
            posts.add(...parts);
        }

        // Reuse a matching top where there is one, so swaps slide instead of blinking.
        const old = [...tops], before = [...tops];
        const take = test => { const i = old.findIndex(test); return i < 0 ? null : old.splice(i, 1)[0]; };
        const same = next.tops.map(t => take(m => m.userData.key === keyOf(t) && m.userData.cell === t.cell));
        tops = next.tops.map((t, i) => {
            const { x, y, turn } = spot({ cell: t.cell, size: TOPS[t.type].size }, next);
            let mesh = same[i] || take(m => m.userData.key === keyOf(t));
            if (!mesh) {
                mesh = makeTop(t, next.bevel);
                // Changing colour or style stays put; a new top drops in.
                const recolour = before.some(m => m.userData.cell === t.cell && m.userData.key.split('.')[0] === t.type);
                mesh.position.set(x, y, SEAT + (state && !recolour ? 45 : 0));
                board.add(mesh);
            }
            shave(mesh, next.bevel, TOPS[t.type].size);
            turnTo(mesh, turn);
            mesh.userData.cell = t.cell;
            mesh.userData.to = new THREE.Vector3(x, y, SEAT);
            moving.add(mesh);
            return mesh;
        });
        old.forEach(m => { m.removeFromParent(); moving.delete(m); });

        const region = regionAt(next, selected), { x, y } = spot(region, next);
        frame.geometry = frames[region.size];
        frame.position.set(x, y, region.top ? SEAT + TALL + 1 : SEAT + 3.2);
        state = next;
        wake();
    }

    // ---------- Camera ----------
    function aim(jump) {
        if (!size) return;
        const reach = Math.hypot(traySize(size.cols), traySize(size.rows)) / 2 + 12;
        const fov = Math.min(camera.fov, 2 * Math.atan(Math.tan(camera.fov * Math.PI / 360) * camera.aspect) * 180 / Math.PI);
        const distance = reach / Math.sin(fov * Math.PI / 360);
        const direction = jump ? new THREE.Vector3(-.26, 1, .82) : camera.position.clone().sub(controls.target);
        controls.target.set(0, 12, 0);
        camera.position.copy(direction.setLength(distance)).add(controls.target);
        controls.minDistance = distance * .4;
        controls.maxDistance = distance * 1.8;
        controls.update();
        wake();
    }
    let lastW = 0;
    new ResizeObserver(() => {
        const { clientWidth: w, clientHeight: h } = host;
        if (!w || !h) return;
        renderer.setSize(w, h);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        aim(!lastW);
        lastW = w;
        draw();
    }).observe(host);

    // ---------- Dragging ----------
    const ray = new THREE.Raycaster(), pointer = new THREE.Vector2(), hit = new THREE.Vector3();
    function castFrom(x, y) {
        const r = canvas.getBoundingClientRect();
        pointer.set((x - r.left) / r.width * 2 - 1, 1 - (y - r.top) / r.height * 2);
        ray.setFromCamera(pointer, camera);
        return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
    }
    // Where the pointer meets a level plane, in the board's axes.
    function onLevel(x, y, height) {
        if (!castFrom(x, y)) return null;
        const p = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -height - FEET), hit);
        return p && { x: p.x, y: -p.z };
    }
    function cellAt(x, y) {
        const p = onLevel(x, y, SEAT + TALL);
        if (!p) return -1;
        const c = Math.floor(p.x / PITCH * 2 + size.cols), r = Math.floor(size.rows - p.y / PITCH * 2);
        if (c < 0 || c >= size.cols * 2 || r < 0 || r >= size.rows * 2) return -1;
        const slot = (r >> 1) * size.cols + (c >> 1);
        return has(size, slot) ? slot * 4 + (r & 1) * 2 + (c & 1) : -1;
    }
    function mark(cell, topSize) {
        target.visible = cell >= 0;
        if (cell < 0) return;
        const to = snap(topSize, cell), { x, y } = spot({ cell: to, size: topSize }, size);
        target.geometry = targets[topSize];
        target.position.set(x, y, regionAt(state, cell).top ? SEAT + TALL + 1 : SEAT + 3.5);
    }
    function carry(mesh, x, y) {
        const p = onLevel(x, y, SEAT + TALL);
        if (!p) return false;
        mesh.position.set(p.x, p.y, SEAT + 32);
        moving.delete(mesh);
        mark(cellAt(x, y), mesh.userData.size);
        wake();
        return true;
    }

    let held = null;
    canvas.addEventListener('pointerdown', e => {
        if (e.button || !e.isPrimary) return;
        castFrom(e.clientX, e.clientY);
        const first = ray.intersectObjects([...tops, tray, posts])[0];
        const top = tops.find(t => t === first?.object.parent || t === first?.object.parent.parent);
        held = { top, x: e.clientX, y: e.clientY, moved: false };
        if (!top) return;
        controls.enabled = false;               // a drag on a top moves it, anywhere else turns the view
        canvas.setPointerCapture(e.pointerId);
    }, { capture: true });
    canvas.addEventListener('pointermove', e => {
        if (!held || !e.isPrimary) return;
        if (!held.moved && Math.hypot(e.clientX - held.x, e.clientY - held.y) < 6) return;
        held.moved = true;
        canvas.classList.add('dragging');
        if (held.top) carry(held.top, e.clientX, e.clientY);
    });
    function release(e) {
        if (!held || !e.isPrimary) return;
        const { top, moved } = held;
        held = null;
        controls.enabled = true;
        target.visible = false;
        canvas.classList.remove('dragging');
        const over = cellAt(e.clientX, e.clientY);
        if (top) moving.add(top);               // settles back unless something below moves it
        if (e.type === 'pointercancel') { wake(); return; }
        if (!moved) { if (top || over >= 0) actions.select(top ? top.userData.cell : over); }
        else if (top) {
            if (over < 0) actions.remove(top.userData.cell);
            else actions.move(top.userData.cell, over);
        }
        wake();
    }
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointercancel', release);

    let guest = null;
    function endPreview() {
        guest?.removeFromParent();
        guest = null;
        target.visible = false;
        wake();
    }
    function preview(type, colour, x, y) {
        if (!onLevel(x, y, SEAT + TALL)) { endPreview(); return false; }
        if (!guest) { guest = makeTop({ type, colour, cell: 1, look: state.look }, state.bevel); board.add(guest); }
        return carry(guest, x, y);
    }

    // ---------- Drawing: only while something moves ----------
    let queued = false, last = 0, until = 0;
    function wake() {
        until = performance.now() + 400;
        if (!queued) { queued = true; last = performance.now(); requestAnimationFrame(tick); }
    }
    function draw() { renderer.render(scene, camera); }
    function tick(now) {
        const dt = Math.min(.05, Math.max(0, (now - last) / 1000));
        last = now;
        for (const mesh of moving) {
            const { to } = mesh.userData;
            mesh.position.lerp(to, calm.matches ? 1 : 1 - Math.exp(-14 * dt));
            if (mesh.position.distanceTo(to) < .05) { mesh.position.copy(to); moving.delete(mesh); }
        }
        const fans = calm.matches ? [] : [...tops, guest].filter(t => t?.userData.spin);
        for (const t of fans) t.userData.spin.rotation.z -= dt * 5;
        controls.update();
        draw();
        queued = moving.size > 0 || fans.length > 0 || now < until;
        if (queued) requestAnimationFrame(tick);
    }
    controls.addEventListener('change', wake);

    return {
        update, preview, endPreview, cellAt,
        recentre: () => aim(true),
        picture() {
            frame.visible = false;
            scene.background = new THREE.Color('#d9dcdb');
            draw();
            canvas.toBlob(blob => {
                const a = document.createElement('a');
                a.href = URL.createObjectURL(blob);
                a.download = 'my-case.png';
                a.click();
                setTimeout(() => URL.revokeObjectURL(a.href), 1000);
            });
            frame.visible = true;
            scene.background = null;
            wake();
        },
    };
}
