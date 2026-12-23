import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { COLOURS, PITCH, TOPS, boneOn, coralOn, lit, styleOf, traySize } from './kit.js';
import { regionAt, slotTops, snap } from './layout.js';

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
    blank: () => ({
        print: block('small', undefined, null, () => [0, 1, 2, 3].map(i => path(capsule(2.4, 4.05, 11.15, 0, i * Math.PI / 2)))),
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

function trayGeometry(cols, rows) {
    const w = traySize(cols), d = traySize(rows);
    const parts = [
        slab(roundedRect(w, d, CORNER), 0, 2.4),
        slab(roundedRect(w, d, CORNER), 2.4, SEAT, [roundedRect(w - 7.6, d - 7.6, 2.2, THREE.Path)]),
    ];
    // Tabs that stand up inside the tops' outer walls to line them up.
    for (const side of [-1, 1]) {
        for (let i = 0; i < cols * 2; i++) parts.push(box(14, 2, 10.6, (i - cols + .5) * PITCH / 2, side * (d / 2 - 4.25), 7.7));
        for (let i = 0; i < rows * 2; i++) parts.push(box(2, 14, 10.6, side * (w / 2 - 4.25), (i - rows + .5) * PITCH / 2, 7.7));
    }
    const dark = [box(16, 4, 6.6, (cols - 1) * PITCH / 2, d / 2 - 1.9, 6.75)];      // cable notch
    for (const x of [-1, 1]) for (const y of [-1, 1]) dark.push(rod(6, -FEET, .2, x * (w / 2 - 13), y * (d / 2 - 13)));
    for (let c = 0; c < cols; c++) for (let i = 0; i < 10; i++) for (const z of [3.8, 7.4])
        dark.push(new THREE.CircleGeometry(1.3, 16).rotateX(Math.PI / 2).translate((c - (cols - 1) / 2) * PITCH + (i - 4.5) * 5, -d / 2 - .05, z));
    const brass = [];
    for (let i = 0; i < cols * rows; i++) {
        const { x, y } = bayCentre(i, cols, rows);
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

function bayCentre(i, cols, rows) {
    return { x: (i % cols - (cols - 1) / 2) * PITCH, y: ((rows - 1) / 2 - Math.floor(i / cols)) * PITCH };
}

// The middle of a region, and how far its block is turned so its screws meet the base and post.
function spot({ cell, size }, { cols, rows }) {
    const { x, y } = bayCentre(cell >> 2, cols, rows), q = cell % 4;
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

    const keyOf = (t, look) => [t.type, t.colour, styleOf(t), look].join('.');
    const cache = {};
    function makeTop({ type, colour, style }, look) {
        const shape = styleOf({ type, style });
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
        mesh(parts.print, plastic[colour], top);
        mesh(screwHeads[TOPS[type].size], steel, top);
        if (parts.dark) mesh(parts.dark, dark);
        if (parts.buttons) mesh(parts.buttons, plastic[coralOn(colour)]);
        if (parts.pointer) mesh(parts.pointer, boneOn(colour) === 'ink' ? plastic.bone : dark);
        if (parts.steel) mesh(parts.steel, steel);
        if (parts.glass) mesh(parts.glass, glass);
        if (parts.unlit) mesh(parts.unlit, unlit);
        if (parts.glow) mesh(parts.glow, glow).castShadow = false;
        if (parts.bone) mesh(parts.bone, plastic[boneOn(colour)]);
        if (parts.spin) { const s = mesh(parts.spin, plastic.bone); s.position.z = 13; top.userData.spin = s; }
        top.userData.key = keyOf({ type, colour, style }, look);
        top.userData.size = TOPS[type].size;
        // A solid block to grab, so a click between the fan's slats still counts.
        mesh(grips[TOPS[type].size], dark, top).visible = false;
        return top;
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

    let tray = null, traySizeKey = '', tops = [], state = null, size = null;
    const moving = new Set();

    function update(next, selected) {
        const grid = `${next.cols}x${next.rows}`;
        if (grid !== traySizeKey) {
            tray?.children.forEach(m => m.geometry.dispose());
            tray?.removeFromParent();
            const g = trayGeometry(next.cols, next.rows);
            tray = new THREE.Group();
            tray.add(new THREE.Mesh(g.print), new THREE.Mesh(g.dark, dark), new THREE.Mesh(g.brass, brass));
            tray.children.forEach(m => { m.castShadow = m.receiveShadow = true; });
            board.add(tray);
            const first = !traySizeKey;
            traySizeKey = grid;
            size = next;
            aim(first);
        }
        size = next;
        tray.children[0].material = plastic[next.base];

        posts.clear();
        for (let slot = 0; slot < next.cols * next.rows; slot++) {
            if (!slotTops(next, slot).some(t => TOPS[t.type].size !== 'full')) continue;
            const { x, y } = bayCentre(slot, next.cols, next.rows);
            const parts = [new THREE.Mesh(post.print, plastic[next.base]), new THREE.Mesh(post.brass, brass)];
            parts.forEach(m => { m.position.set(x, y, 0); m.castShadow = m.receiveShadow = true; });
            posts.add(...parts);
        }

        // Reuse a matching top where there is one, so swaps slide instead of blinking.
        const old = [...tops], before = [...tops];
        const take = test => { const i = old.findIndex(test); return i < 0 ? null : old.splice(i, 1)[0]; };
        const same = next.tops.map(t => take(m => m.userData.key === keyOf(t, next.look) && m.userData.cell === t.cell));
        tops = next.tops.map((t, i) => {
            const { x, y, turn } = spot({ cell: t.cell, size: TOPS[t.type].size }, next);
            let mesh = same[i] || take(m => m.userData.key === keyOf(t, next.look));
            if (!mesh) {
                mesh = makeTop(t, next.look);
                // Changing colour or style stays put; a new top drops in.
                const recolour = before.some(m => m.userData.cell === t.cell && m.userData.key.split('.')[0] === t.type);
                mesh.position.set(x, y, SEAT + (state && !recolour ? 45 : 0));
                board.add(mesh);
            }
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
        return ((r >> 1) * size.cols + (c >> 1)) * 4 + (r & 1) * 2 + (c & 1);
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
        if (!guest) { guest = makeTop({ type, colour }, state.look); board.add(guest); }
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
