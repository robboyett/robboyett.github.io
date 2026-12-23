import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { COLOURS, PITCH, traySize } from './kit.js';

// Everything inside `board` uses the printable kit's axes: mm, Z up, front towards -Y.
const SEAT = 10, TALL = 26, UNDER = 22.5, GROOVE = TALL - 1.2, FEET = 3;
const SIZE = 79.5, CORNER = 6, WALL = 3, SCREW = 34;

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

const screws = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => [x * SCREW, y * SCREW]);
const screwHoles = r => screws.map(([x, y]) => circle(r, x, y));
const comb = Array.from({ length: 11 }, (_, i) => -25 + i * 5);
const TOOTH = 1.3;               // half a groove

// The block's outline, with a comb of grooves cut into its front and back edges.
function combed(depth) {
    const h = SIZE / 2, s = new THREE.Shape();
    const run = side => {
        for (const x of side < 0 ? comb : [...comb].reverse()) {
            const a = x + TOOTH * side, b = x - TOOTH * side;
            s.lineTo(a, side * h); s.lineTo(a, side * (h - depth)); s.lineTo(b, side * (h - depth)); s.lineTo(b, side * h);
        }
    };
    s.moveTo(-h + CORNER, -h); run(-1);
    s.lineTo(h - CORNER, -h); s.absarc(h - CORNER, -h + CORNER, CORNER, -Math.PI / 2, 0);
    s.lineTo(h, h - CORNER); s.absarc(h - CORNER, h - CORNER, CORNER, 0, Math.PI / 2);
    run(1);
    s.lineTo(-h + CORNER, h); s.absarc(-h + CORNER, h - CORNER, CORNER, Math.PI / 2, Math.PI);
    s.lineTo(-h, -h + CORNER); s.absarc(-h + CORNER, -h + CORNER, CORNER, Math.PI, Math.PI * 1.5);
    return s;
}

// The block every top shares. `through` cuts the whole face; `graphic` only its top layer.
function block(through = () => [], face = null, graphic = () => []) {
    const inside = () => roundedRect(SIZE - 2 * WALL, SIZE - 2 * WALL, CORNER - WALL, THREE.Path);
    return [
        slab(roundedRect(SIZE, SIZE, CORNER), 0, 6.7, [inside()]),
        slab(combed(1.2), 6.7, UNDER, [inside()]),
        slab(combed(1.2), UNDER, GROOVE, [...screwHoles(3.3), ...through()]),
        ...(face || [slab(combed(7.5), GROOVE, TALL, [...screwHoles(3.3), ...through(), ...graphic()])]),
        ...screws.map(([x, y]) => slab(circle(5, x, y, THREE.Shape), 1, UNDER, [circle(3.3, x, y)])),
    ];
}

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
        const h = SIZE / 2, face = [];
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
                ...screws.filter(([x]) => x * side > 0).map(([x, y]) => circle(3.3, x, y)),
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
            print: block(grille, face),
            dark: [rod(30, 2, 3), ...[-1, 1].flatMap(s => comb.map(x => box(2.4, .1, 6, x, s * (h - 1.2), 11)))],
            spin: [...blades, rod(11, -4, 3)],
        };
    },
    camera() {
        const ring = (r1, r0) => slab(circle(r1, 0, 0, THREE.Shape), GROOVE, TALL, [circle(r0)], 40);
        const cone = [];                          // a funnel seen from inside, 13 mm wide at the lens
        for (let i = 0; i < 64; i++) {
            const at = (r, k, z) => [Math.cos(k * Math.PI / 32) * r, Math.sin(k * Math.PI / 32) * r, z];
            const [a, b, c, d] = [at(18, i, TALL), at(18, i + 1, TALL), at(6.5, i + 1, 14.5), at(6.5, i, 14.5)];
            cone.push(...a, ...b, ...c, ...a, ...c, ...d);
        }
        const funnel = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(cone, 3));
        funnel.computeVertexNormals();
        return {
            print: [...block(() => [circle(18)], [slab(combed(7.5), GROOVE, TALL, [...screwHoles(3.3), circle(29)], 40)]),
                ring(26.2, 23), ring(21.6, 18), funnel],
            dark: [rod(6.6, 12, 13)],
            glass: [new THREE.SphereGeometry(4, 32, 16).scale(1, 1, .4).translate(0, 0, 13)],
        };
    },
    speaker() {
        const step = 6.1, rise = step * Math.sqrt(3) / 2;
        const dots = () => Array.from({ length: 7 }, (_, row) => Array.from({ length: 7 - row }, (_, i) =>
            circle(2.25, (i - (6 - row) / 2) * step, (row - 2) * rise))).flat();
        return { print: block(dots), dark: [rod(26, 18, 19)] };
    },
    controls() {
        const dashes = () => Array.from({ length: 19 }, (_, i) => (i * 15 - 135) * Math.PI / 180).flatMap(a =>
            [[19.3, 20.7], [23.1, 24.5]].map(([y0, y1]) => path(capsule(1.6, y0, y1, 0, a).map(p => p.setY(p.y + 5)))));
        return {
            print: block(undefined, null, dashes),
            bone: knob(),
            dark: [box(2.2, 11, .3, 0, 14, KNOB_TOP)],
            buttons: [-18, 0, 18].flatMap(x => [rod(7, TALL, TALL + 1.5, x, -23), rod(5, TALL, TALL + 4, x, -23)]),
        };
    },
};

const KNOB_TOP = TALL + 15;
function knob() {
    const parts = [rod(16, TALL + 1, KNOB_TOP, 0, 5, 15.4)];
    for (let i = 0; i < 24; i++) parts.push(box(1.4, 1, 10, 0, 16, TALL + 7).rotateZ(i * Math.PI / 12).translate(0, 5, 0));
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
        for (const [sx, sy] of screws) {
            parts.push(slab(roundedRect(11, 11, 5), 2.4, SEAT).translate(x + sx * 33.6 / 34, y + sy * 33.6 / 34, 0));
            brass.push(slab(circle(2, x + sx, y + sy, THREE.Shape), SEAT - .1, SEAT + .05, [circle(1.2, x + sx, y + sy)], 8));
        }
        for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++)
            dark.push(new THREE.CircleGeometry(1.35, 12).translate(x + a * 10, y + b * 10, 2.45));
    }
    return { print: merge(parts), dark: merge(dark), brass: merge(brass) };
}

function bayCentre(i, cols, rows) {
    return { x: (i % cols - (cols - 1) / 2) * PITCH, y: ((rows - 1) / 2 - Math.floor(i / cols)) * PITCH };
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

    const cache = {};
    function makeTop(type, colour) {
        const parts = cache[type] ||= Object.fromEntries(Object.entries(build[type]()).map(([k, list]) => [k, merge(list)]));
        const top = new THREE.Group();
        const mesh = (geometry, material) => {
            const m = new THREE.Mesh(geometry, material);
            m.castShadow = m.receiveShadow = true;
            top.add(m);
            return m;
        };
        mesh(parts.print, plastic[colour]);
        mesh(screwHeads, steel);
        if (parts.dark) mesh(parts.dark, dark);
        if (parts.buttons) mesh(parts.buttons, colour === 'coral' || colour === 'red' ? plastic.bone : plastic.coral);
        if (parts.glass) mesh(parts.glass, glass);
        if (parts.bone) mesh(parts.bone, colour === 'bone' ? plastic.ink : plastic.bone);
        if (parts.spin) { const s = mesh(parts.spin, plastic.bone); s.position.z = 13; top.userData.spin = s; }
        top.userData.key = `${type}.${colour}`;
        return top;
    }
    const screwHeads = merge(screws.map(([x, y]) => rod(2.8, 5, 8, x, y)));

    // Outline for the selected bay, and a filled marker for the bay under a drag.
    const frame = new THREE.Mesh(slab(roundedRect(84, 84, 8), 0, .8, [roundedRect(80, 80, 6, THREE.Path)]), new THREE.MeshBasicMaterial({ color: '#2f5bea' }));
    const target = new THREE.Mesh(slab(roundedRect(78, 78, 6), 0, .5), new THREE.MeshBasicMaterial({ color: '#2f5bea', transparent: true, opacity: .55 }));
    target.visible = false;
    board.add(frame, target);

    let tray = null, traySizeKey = '', tops = [], state = null, size = null;
    const moving = new Set();

    function update(next, selected) {
        const key = `${next.cols}x${next.rows}`;
        if (key !== traySizeKey) {
            tray?.children.forEach(m => m.geometry.dispose());
            tray?.removeFromParent();
            const g = trayGeometry(next.cols, next.rows);
            tray = new THREE.Group();
            tray.add(new THREE.Mesh(g.print), new THREE.Mesh(g.dark, dark), new THREE.Mesh(g.brass, brass));
            tray.children.forEach(m => { m.castShadow = m.receiveShadow = true; });
            board.add(tray);
            const first = !traySizeKey;
            traySizeKey = key;
            size = next;
            aim(first);
        }
        size = next;
        tray.children[0].material = plastic[next.base];

        // Reuse a matching top where there is one, so swaps slide instead of blinking.
        const old = tops.map((mesh, i) => mesh && { mesh, i }).filter(Boolean);
        const take = (key, i, exact) => {
            const at = old.findIndex(o => o.mesh.userData.key === key && (!exact || o.i === i));
            return at < 0 ? null : old.splice(at, 1)[0].mesh;
        };
        const keys = next.bays.map(b => b && `${b.type}.${b.colour}`);
        const found = keys.map((k, i) => k && take(k, i, true));
        tops = next.bays.map((bay, i) => {
            if (!bay) return null;
            const { x, y } = bayCentre(i, next.cols, next.rows);
            let mesh = found[i] || take(keys[i], i, false);
            if (!mesh) {
                mesh = makeTop(bay.type, bay.colour);
                // Recolouring stays put; a new top drops in.
                const recolour = state && tops[i]?.userData.key.split('.')[0] === bay.type;
                mesh.position.set(x, y, SEAT + (state && !recolour ? 45 : 0));
                board.add(mesh);
            }
            mesh.userData.to = new THREE.Vector3(x, y, SEAT);
            moving.add(mesh);
            return mesh;
        });
        old.forEach(o => { o.mesh.removeFromParent(); moving.delete(o.mesh); });

        const { x, y } = bayCentre(selected, next.cols, next.rows);
        frame.position.set(x, y, next.bays[selected] ? SEAT + TALL + 1 : SEAT + 3.2);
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
    function bayAt(x, y) {
        const p = onLevel(x, y, SEAT + TALL);
        if (!p) return -1;
        const c = Math.floor(p.x / PITCH + size.cols / 2), r = Math.floor(size.rows / 2 - p.y / PITCH);
        return c >= 0 && c < size.cols && r >= 0 && r < size.rows ? r * size.cols + c : -1;
    }
    function mark(bay) {
        target.visible = bay >= 0;
        if (bay < 0) return;
        const { x, y } = bayCentre(bay, size.cols, size.rows);
        target.position.set(x, y, state.bays[bay] ? SEAT + TALL + 1 : SEAT + 3.5);
    }
    function carry(mesh, x, y) {
        const p = onLevel(x, y, SEAT + TALL);
        if (!p) return false;
        mesh.position.set(p.x, p.y, SEAT + 32);
        moving.delete(mesh);
        mark(bayAt(x, y));
        wake();
        return true;
    }

    let held = null;
    canvas.addEventListener('pointerdown', e => {
        if (e.button || !e.isPrimary) return;
        castFrom(e.clientX, e.clientY);
        const first = ray.intersectObjects([...tops.filter(Boolean), tray])[0];
        const bay = first ? tops.findIndex(t => t && t === first.object.parent) : -1;
        held = { bay, x: e.clientX, y: e.clientY, moved: false };
        if (bay < 0) return;
        controls.enabled = false;               // a drag on a top moves it, anywhere else turns the view
        canvas.setPointerCapture(e.pointerId);
    }, { capture: true });
    canvas.addEventListener('pointermove', e => {
        if (!held || !e.isPrimary) return;
        if (!held.moved && Math.hypot(e.clientX - held.x, e.clientY - held.y) < 6) return;
        held.moved = true;
        canvas.classList.add('dragging');
        if (held.bay >= 0) carry(tops[held.bay], e.clientX, e.clientY);
    });
    function release(e) {
        if (!held || !e.isPrimary) return;
        const { bay, moved } = held;
        held = null;
        controls.enabled = true;
        target.visible = false;
        canvas.classList.remove('dragging');
        const over = bayAt(e.clientX, e.clientY);
        if (e.type === 'pointercancel') { if (bay >= 0) moving.add(tops[bay]); }
        else if (!moved) { if (bay >= 0 || over >= 0) actions.select(bay >= 0 ? bay : over); }
        else if (bay >= 0) {
            moving.add(tops[bay]);
            if (over < 0) actions.remove(bay);
            else actions.move(bay, over);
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
        if (!guest) { guest = makeTop(type, colour); board.add(guest); }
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
        update, preview, endPreview, bayAt,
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
