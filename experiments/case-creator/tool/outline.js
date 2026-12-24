// The base's outline, for both the 3D view and the print files.
import { PITCH } from './kit.js';
import { outerSides, placeOf, slotsOf } from './layout.js';

const ARC = 12;                  // straight pieces in a rounded corner
const areaOf = points => points.reduce((sum, [x, y], i) => { const [p, q] = points[(i + 1) % points.length]; return sum + x * q - p * y; }, 0) / 2;

// The middle of a slot, in mm from the middle of the base.
export function bayCentre(i, { cols, rows }) {
    return { x: (i % cols - (cols - 1) / 2) * PITCH, y: ((rows - 1) / 2 - Math.floor(i / cols)) * PITCH };
}

// Walks round the base's slots and returns its edges, drawn `inset` mm inside them.
const WAYS = [[1, 0], [0, 1], [-1, 0], [0, -1]];
export function outline(state, inset, convex, concave) {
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
            return Array.from({ length: ARC + 1 }, (_, i) => first + (out ? 1 : -1) * i * Math.PI / 2 / ARC)
                .map(a => [cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
        });
        loops.push({ points, corners, area: Math.abs(areaOf(points)) });
    }
    return loops.sort((a, b) => b.area - a.area);      // the outside first, then any hole in the middle
}
