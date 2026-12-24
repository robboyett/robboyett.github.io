// Turns a design into 3MF files for Bambu Studio: one per plate, each a single colour.
//
// The tops are the exact shapes from the printable kit, saved in parts/ lying face down.
// Their bevel is cut here, and the base is built here, as both depend on the design.
import Module from './vendor/manifold.js';
import { COLOURS } from './kit.js';
import { SIDES, outerSides, slotsOf } from './layout.js';
import { bayCentre, outline } from './outline.js';

let engine = null;
async function start() {
    const wasm = await Module({ locateFile: name => new URL(`./vendor/${name}`, import.meta.url).href });
    wasm.setup();
    return wasm;
}

// ---------- Shapes ----------
const TOPS = /^(?!knob|keycap|keeper|post|base)/;
const STRONGER = /^keeper/;                       // four walls and 40% infill, as they hold a gadget in

async function loadPart(file) {
    const reply = await fetch(new URL(`./parts/${file}.bin`, import.meta.url));
    if (!reply.ok) throw new Error(`No part called ${file}`);
    const packed = new Uint8Array(await reply.arrayBuffer());
    // Some servers unpack .gz content on the way, so look before unpacking.
    const zipped = packed[0] === 0x1f && packed[1] === 0x8b;
    const buffer = zipped ? await new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : packed.buffer;
    const [points, triangles] = new Uint32Array(buffer, 0, 2);
    return { points: new Float32Array(buffer, 8, points * 3), triangles: Uint32Array.from(new Uint16Array(buffer, 8 + points * 12, triangles * 3)) };
}

// Trims the edge that lies on the bed, which is the top edge once the block is turned over.
function bevel({ Manifold, Mesh }, part, size) {
    const solid = new Manifold(new Mesh({ numProp: 3, vertProperties: part.points, triVerts: part.triangles }));
    const { min, max } = solid.boundingBox(), corner = 6, points = [];
    for (const [inset, z] of [[size, 0], [0, size], [0, max[2] + 1]])
        for (const [sx, sy] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) for (let i = 0; i <= 12; i++) {
            const a = i * Math.PI / 24, r = corner - inset;
            points.push([sx * (max[0] - corner + Math.cos(a) * r), sy * (max[1] - corner + Math.sin(a) * r), z]);
        }
    const envelope = Manifold.hull(points), cut = solid.intersect(envelope), mesh = cut.getMesh();
    const result = { points: mesh.vertProperties.slice(), triangles: mesh.triVerts.slice() };
    [solid, envelope, cut].forEach(m => m.delete());
    return result;
}

// The same tray as the printable kit's, for any shape of base.
function buildBase({ Manifold, CrossSection }, state) {
    const made = [], keep = m => { made.push(m); return m; };
    const area = (...how) => keep(new CrossSection(outline(state, ...how).map(l => l.points), 'EvenOdd'));
    const raise = (section, z0, z1) => keep(keep(section.extrude(z1 - z0)).translate(0, 0, z0));
    const block = (w, d, z0, z1, x, y) => keep(keep(Manifold.cube([w, d, z1 - z0], true)).translate(x, y, (z0 + z1) / 2));
    const drill = (d, z0, z1, x, y) => keep(keep(Manifold.cylinder(z1 - z0, d / 2, d / 2, 48)).translate(x, y, z0));
    const join = list => keep(Manifold.union(list));

    // The outer block. Its bottom edge steps in with each 0.2 mm layer, to the same slope as a chamfer.
    const shell = [raise(area(.25, 6, 2), .8, 10)];
    for (let i = 0; i < 4; i++) { const inset = .7 - i * .2; shell.push(raise(area(.25 + inset, 6 - inset, 2 + inset), i * .2, i * .2 + .2)); }
    let base = join(shell);
    const dots = [], pads = [], tabs = [], holes = [];
    for (const slot of slotsOf(state)) {
        const { x, y } = bayCentre(slot, state);
        for (const side of outerSides(state, slot)) {
            const [dx, down] = SIDES[side], dy = -down;
            for (const slide of [-20, 20]) {
                const at = [x + dx * 35.5 + (dx ? 0 : slide), y + dy * 35.5 + (dx ? slide : 0)];
                [[2.4, 12.6, 0], [12.6, 12.8, .2], [12.8, 13, .4]].forEach(([z0, z1, inset]) =>
                    tabs.push(block((dx ? 2 : 14) - 2 * inset, (dx ? 14 : 2) - 2 * inset, z0, z1, ...at)));
            }
            if (state.ports.includes(slot + side)) holes.push(block(dx ? 9 : 16, dx ? 16 : 9, 2.8, 20, x + dx * 38, y + dy * 38));
            if (side === 's') for (let i = 0; i < 10; i++) for (const z of [3.8, 7.4])
                dots.push(keep(keep(keep(Manifold.cylinder(6, 1.3, 1.3, 32)).rotate(-90, 0, 0)).translate(x + (i - 4.5) * 5, y - 40.25, z)));
        }
        for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
            pads.push(keep(keep(keep(CrossSection.square([10, 10], true)).offset(1.5, 'Round', 2, 48)).translate(x + sx * 34.6, y + sy * 34.6)));
            holes.push(drill(4, 3.4, 20, x + sx * 34, y + sy * 34));
        }
        for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) holes.push(drill(2.7, -1, 4, x + a * 10, y + b * 10));
    }
    for (const { x, y, out } of outline(state, 13.25, 0, 0)[0].corners) if (out) holes.push(drill(12.4, -1, .5, x, y));

    if (dots.length) base = keep(base.subtract(join(dots)));
    base = keep(base.subtract(raise(area(4.05, 2.2, 2.2), 2.4, 20)));
    const padArea = keep(keep(CrossSection.union(pads)).intersect(area(1.25, 6, 2)));
    base = keep(base.add(join([raise(padArea, 2.3, 10), ...tabs])));
    base = keep(base.subtract(join(holes)));
    const mesh = base.getMesh(), result = { points: mesh.vertProperties.slice(), triangles: mesh.triVerts.slice(), volume: base.volume(), sound: base.decompose().length === 1 };
    made.forEach(m => m.delete());
    return result;
}

// ---------- Plates ----------
const GAP = 6, EDGE = 5;
function extent({ points }) {
    const min = [1e9, 1e9, 1e9], max = [-1e9, -1e9, -1e9];
    points.forEach((n, i) => { min[i % 3] = Math.min(min[i % 3], n); max[i % 3] = Math.max(max[i % 3], n); });
    return { min, size: max.map((n, i) => n - min[i]) };
}
// Turned by quarter turns about its middle.
function turned(part, turns) {
    if (!turns) return part;
    const [c, s] = [[1, 0], [0, 1], [-1, 0], [0, -1]][turns], points = part.points.slice();
    for (let i = 0; i < points.length; i += 3) { const x = points[i], y = points[i + 1]; points[i] = x * c - y * s; points[i + 1] = x * s + y * c; }
    return { ...part, points };
}
// Whether anything on the bottom reaches into the corner that has to stay clear.
const inCorner = ({ part, x, y, min }, corner) => {
    for (let i = 0; i < part.points.length; i += 3)
        if (part.points[i] - min[0] + x < corner[0] + 1 && part.points[i + 1] - min[1] + y < corner[1] + 1) return true;
    return false;
};

// Fills plates row by row, deepest parts first, then centres each plate.
function pack(items, { bed, corner }) {
    const plates = [], waiting = items.map(item => ({ ...item, ...extent(item.part) })).sort((a, b) => b.size[1] - a.size[1] || b.size[0] - a.size[0]);
    const wide = bed[0] - 2 * EDGE, deep = bed[1] - 2 * EDGE - (corner ? corner[1] : 0);
    while (waiting.length) {
        const plate = [];
        let y = 0;
        while (waiting.length) {
            const first = waiting.findIndex(i => i.size[1] + y <= deep || (!plate.length && i.size[1] <= bed[1] - 2 * EDGE));
            if (first < 0 || (plate.length && plate[0].size[1] > deep)) break;
            const row = waiting[first].size[1];
            let x = 0;
            for (let i = first; i < waiting.length;) {
                const item = waiting[i];
                if (item.size[1] <= row && x + item.size[0] <= wide) { plate.push({ ...item, x, y }); x += item.size[0] + GAP; waiting.splice(i, 1); } else i++;
            }
            y += row + GAP;
        }
        const w = Math.max(...plate.map(i => i.x + i.size[0])), d = Math.max(...plate.map(i => i.y + i.size[1]));
        const dx = (bed[0] - w) / 2, dy = (bed[1] - d) / 2;
        plate.forEach(i => { i.x += dx; i.y += dy; });
        if (corner && plate.some(i => inCorner(i, corner))) {
            const up = Math.min(bed[1] - EDGE - d, corner[1] + 2) - dy;
            if (up > 0) plate.forEach(i => { i.y += up; });
        }
        plates.push(plate);
    }
    return plates;
}

const trouble = text => Object.assign(new Error(text), { friendly: true });

// A base as big as the bed has to be turned so a missing slot sits over the corner to keep clear.
function fitBase(part, printer) {
    for (const turns of [0, 1, 2, 3]) {
        const base = turned(part, turns), { size } = extent(base);
        if (size[0] > printer.bed[0] - 2 * EDGE || size[1] > printer.bed[1] - 2 * EDGE) continue;
        const [[only]] = pack([{ part: base }], printer);
        if (!printer.corner || !inCorner(only, printer.corner)) return base;
    }
    throw trouble(`This base is too big for the ${printer.name.split(',')[0]}. Take away a slot at a corner, or pick a bigger printer.`);
}

// ---------- 3MF ----------
const escape = text => text.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const XML = '<?xml version="1.0" encoding="UTF-8"?>';
const number = n => +n.toFixed(4);

function threeMf(plate) {
    const objects = plate.map(({ part, x, y, min, name }, i) => {
        const p = part.points, t = part.triangles, out = [];
        for (let k = 0; k < p.length; k += 3) out.push(`<vertex x="${number(p[k] - min[0] + x)}" y="${number(p[k + 1] - min[1] + y)}" z="${number(p[k + 2] - min[2])}"/>`);
        out.push('</vertices><triangles>');
        for (let k = 0; k < t.length; k += 3) out.push(`<triangle v1="${t[k]}" v2="${t[k + 1]}" v3="${t[k + 2]}"/>`);
        return `<object id="${i + 1}" name="${escape(name)}" type="model"><mesh><vertices>${out.join('')}</triangles></mesh></object>`;
    });
    // Bambu Studio drops a part's own settings from files it didn't make, but keeps height ranges, so the settings go in both.
    const settings = plate.map(({ file, name }) => STRONGER.test(file) ? { name, walls: 4, infill: 40 } : { name, walls: 3, infill: 15 });
    return zip({
        '[Content_Types].xml': `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/><Default Extension="config" ContentType="application/xml"/><Default Extension="xml" ContentType="application/xml"/></Types>`,
        '_rels/.rels': `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="model" Target="/3D/3dmodel.model" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>`,
        '3D/3dmodel.model': `${XML}<model unit="millimeter" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><resources>${objects.join('')}</resources><build>${plate.map((_, i) => `<item objectid="${i + 1}"/>`).join('')}</build></model>`,
        'Metadata/model_settings.config': `${XML}<config>${settings.map((s, i) => `<object id="${i + 1}"><metadata key="name" value="${escape(s.name)}"/><metadata key="wall_loops" value="${s.walls}"/><metadata key="sparse_infill_density" value="${s.infill}%"/><part id="${i + 1}" subtype="normal_part"><metadata key="name" value="${escape(s.name)}"/></part></object>`).join('')}</config>`,
        'Metadata/layer_config_ranges.xml': `${XML}<objects>${settings.map((s, i) => `<object id="${i + 1}"><range min_z="0" max_z="200"><option opt_key="extruder">0</option><option opt_key="wall_loops">${s.walls}</option><option opt_key="sparse_infill_density">${s.infill}%</option><option opt_key="layer_height">0.2</option></range></object>`).join('')}</objects>`,
    });
}

// ---------- Zip ----------
const CRC = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ n >>> 1 : n >>> 1; return n; });
const crc = bytes => { let c = -1; for (const b of bytes) c = CRC[(c ^ b) & 255] ^ c >>> 8; return ~c >>> 0; };

async function zip(files) {
    const now = new Date(), time = now.getHours() << 11 | now.getMinutes() << 5 | now.getSeconds() >> 1;
    const date = now.getFullYear() - 1980 << 9 | now.getMonth() + 1 << 5 | now.getDate();
    const body = [], index = [];
    let offset = 0, indexSize = 0;
    for (const [name, content] of Object.entries(files)) {
        const bytes = typeof content === 'string' ? new TextEncoder().encode(content) : content, title = new TextEncoder().encode(name);
        const small = new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
        const head = (signature, extra) => {
            const view = new DataView(new ArrayBuffer(extra ? 46 : 30)), at = extra ? 2 : 0;
            view.setUint32(0, signature, true);
            if (extra) view.setUint16(4, 20, true);
            [[4, 20], [6, 0x800], [8, 8], [10, time], [12, date]].forEach(([p, n]) => view.setUint16(p + at, n, true));
            [[14, crc(bytes)], [18, small.length], [22, bytes.length]].forEach(([p, n]) => view.setUint32(p + at, n, true));
            view.setUint16(26 + at, title.length, true);
            if (extra) view.setUint32(42, offset, true);
            return new Uint8Array(view.buffer);
        };
        const local = head(0x04034b50, false);
        index.push(head(0x02014b50, true), title);
        body.push(local, title, small);
        offset += local.length + title.length + small.length;
        indexSize += 46 + title.length;
    }
    const end = new DataView(new ArrayBuffer(22)), n = Object.keys(files).length;
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, n, true); end.setUint16(10, n, true);
    end.setUint32(12, indexSize, true); end.setUint32(16, offset, true);
    return new Uint8Array(await new Blob([...body, ...index, end]).arrayBuffer());
}

// ---------- All together ----------
// `list` is the print list: { file, text, colour, count }.
export async function printFiles(state, list, printer, fixings) {
    const wasm = await (engine ??= start().catch(error => { engine = null; throw error; }));
    const shapes = new Map(await Promise.all(list.map(async ({ file }) => {
        if (file === 'base') return [file, fitBase(buildBase(wasm, state), printer)];
        const part = await loadPart(file);
        return [file, state.bevel && TOPS.test(file) ? bevel(wasm, part, state.bevel) : part];
    })));

    const colours = [...new Set(list.map(l => l.colour))], plates = [];
    for (const colour of colours) {
        const items = list.filter(l => l.colour === colour).flatMap(l => Array.from({ length: l.count }, (_, i) =>
            ({ file: l.file, name: l.count > 1 ? `${l.text} ${i + 1}` : l.text, part: shapes.get(l.file) })));
        const packed = pack(items, printer), word = COLOURS[colour].name.toLowerCase();
        packed.forEach((items, i) => plates.push({ name: packed.length > 1 ? `${word} ${i + 1}` : word, items }));
    }
    const files = {};
    for (const [i, plate] of plates.entries()) files[`${i + 1} ${plate.name}.3mf`] = await threeMf(plate.items);
    files['Read me.txt'] = [
        `Print files for the ${printer.name}. Each 3MF is one plate in one colour of PLA.`,
        'Open one in Bambu Studio, choose your printer and filament, then slice and print. No supports are needed.',
        'Bambu Studio may say that the file is not from Bambu Lab. That is expected.', '',
        ...plates.flatMap((plate, i) => [`${i + 1} ${plate.name}`, ...plate.items.map(item => `  ${item.name}`), '']),
        fixings, '',
    ].join('\r\n');
    return { blob: new Blob([await zip(files)], { type: 'application/zip' }), plates };
}
