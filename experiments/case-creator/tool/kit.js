import { LOGO } from './logo.js';

// The kit: sizes in mm, matching the printable parts.
export const PITCH = 80;
export const GAP = 0.5;          // between tops; the base stops flush with their outer sides
export const MAX = 3;            // 3 bays = 239.5 mm, the most a 256 mm printer bed takes
export const MAX_BEVEL = 2;      // mm; more would run into the screw holes

export const COLOURS = {
    green:  { name: 'Green',  hex: '#37b24d' },
    coral:  { name: 'Coral',  hex: '#e8502f' },
    red:    { name: 'Red',    hex: '#d3222a' },
    yellow: { name: 'Yellow', hex: '#f5c63c' },
    cream:  { name: 'Cream',  hex: '#efe6a6' },
    blue:   { name: 'Blue',   hex: '#2f6bd8' },
    bone:   { name: 'Bone',   hex: '#e9e2d2' },
    ink:    { name: 'Black',  hex: '#1d1d1f' },
};

const ring = (r, w = 2) => `<circle cx="40" cy="40" r="${r}" fill="none" stroke="currentColor" stroke-width="${w}"/>`;
const dot = (x, y, r, more = '') => `<circle cx="${x}" cy="${y}" r="${r}" fill="currentColor"${more}/>`;
const each = (n, draw) => Array.from({ length: n }, (_, i) => draw(i)).join('');

const bars = each(8, i => {
    const x = -21 + i * 6, h = Math.sqrt(25 * 25 - x * x);
    return `<rect x="${40 + x - 1.5}" y="${40 - h}" width="3" height="${2 * h}" fill="currentColor"/>`;
});
const triangle = each(5, row => each(row + 1, i => dot(40 + (i - row / 2) * 10, 20 + row * 9.5, 2.9)));
const rays = (n, from, to, y = 40, first = 0, step = 360 / n, width = 2, dash = '') => each(n, i =>
    `<line x1="40" y1="${y - from}" x2="40" y2="${y - to}" transform="rotate(${first + i * step} 40 ${y})" stroke="currentColor" stroke-width="${width}"${dash}/>`);
const lights = each(8, y => each(8, x => dot(15.5 + x * 7, 15.5 + y * 7, 2.5, lit(x, y) ? '' : ' opacity=".28"')));

const svg = (inner, w = 80) => `<svg viewBox="0 0 ${w} 80" aria-hidden="true">${inner}</svg>`;

// The logo, drawn `scale` px to the mm.
const mark = ({ sunk, raised }, scale) => {
    const line = p => 'M' + p.map((n, i) => +(40 + (i % 2 ? -n : n) * scale).toFixed(1)).join(' ') + 'Z';
    return `<path fill="currentColor" fill-rule="evenodd" d="${[...sunk, ...raised.flat()].map(line).join('')}"/>`;
};
const frame = (x, y, w, h, r, stroke) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="none" stroke="currentColor" stroke-width="${stroke}"/>`;
const filled = (x, y, w, h, r = 0) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="currentColor"/>`;

// The LED grid's picture, row by row from the back.
export function lit(x, y) {
    return '........ .##..##. .##..##. ........ .#....#. .##..##. ..####.. ........'.split(' ')[y][x] === '#';
}

// Sizes: full fills a slot, half fills half of one, small fills a quarter.
// Title is the longer name for lists. Colour is what a new top starts with, in each look.
export const TOPS = {
    fan:      { name: 'Fan',      size: 'full',  colour: 'green', minimal: 'ink',  icon: svg(bars) },
    camera:   { name: 'Camera',   size: 'full',  colour: 'coral', minimal: 'ink',  icon: svg(ring(25) + ring(17) + dot(40, 40, 7)) },
    speaker:  { name: 'Speaker',  size: 'full',  colour: 'blue', minimal: 'bone',   icon: svg(triangle) },
    controls: { name: 'Controls', size: 'full',  colour: 'yellow', minimal: 'bone', icon: svg(rays(19, 11, 21, 33, -135, 15, 2, ' stroke-dasharray="4 2"') + dot(24, 64, 4) + dot(40, 64, 4) + dot(56, 64, 4)) },
    leds:     { name: 'LED grid', size: 'full',  colour: 'coral', minimal: 'ink',  icon: svg(lights) },
    plate:    { name: 'Blank',    title: 'Large blank', size: 'full', colour: 'cream', minimal: 'ink', icon: svg(mark(LOGO.full, 1.02)) },
    stick:    { name: 'StickC+',  title: 'M5StickC Plus', size: 'full', colour: 'blue', minimal: 'bone', icon: svg(frame(10, 24, 60, 32, 6, 3) + filled(18, 31, 29, 18) + dot(58, 40, 5.5)) },
    screen:   { name: 'Screen',   size: 'half',  colour: 'yellow', minimal: 'ink', icon: svg('<rect x="34" y="20" width="92" height="40" rx="7" fill="none" stroke="currentColor" stroke-width="3"/><rect x="48" y="31" width="64" height="18" fill="currentColor"/>', 160) },
    atom:     { name: 'Atom S3',  title: 'M5 Atom S3', size: 'half', colour: 'green', minimal: 'bone', icon: svg(frame(56, 16, 48, 48, 8, 4) + filled(66, 26, 28, 28, 2), 160) },
    button:   { name: 'Button',   size: 'small', colour: 'green', minimal: 'ink',  icon: svg(ring(27, 4) + dot(40, 40, 16)) },
    dial:     { name: 'Dial',     size: 'small', colour: 'cream', minimal: 'bone',  icon: svg(ring(17, 4) + rays(1, 5, 17, 40, 40, 0, 4) + rays(16, 24, 31, 40, 0, 22.5, 3)) },
    light:    { name: 'Light',    size: 'small', colour: 'red', minimal: 'bone',    icon: svg(dot(40, 40, 11) + rays(12, 17, 31, 40, 0, 30, 4, ' stroke-dasharray="5 3"')) },
    blank:    { name: 'Blank',    title: 'Small blank', size: 'small', colour: 'blue', minimal: 'ink',   icon: svg(mark(LOGO.small, 2.3)) },
};

// Bold has grooves and graphics on every face. Minimal has only the openings a top needs.
export const LOOKS = { bold: 'Bold', minimal: 'Minimal' };
export const withLook = (top, look) => ({ ...top, look, colour: top.colour === startColour(top.type, top.look) ? startColour(top.type, look) : top.colour });
export const startColour = (type, look) => look === 'minimal' ? TOPS[type].minimal : TOPS[type].colour;

// Styles for tops that offer a choice. The first is the default.
export const STYLES = {
    button: {
        round:  { name: 'Round',  icon: TOPS.button.icon },
        arcade: { name: 'Arcade', icon: svg(ring(30, 5) + dot(40, 40, 22)) },
        key:    { name: 'Key',    icon: svg('<rect x="13" y="13" width="54" height="54" rx="9" fill="none" stroke="currentColor" stroke-width="4"/><rect x="23" y="23" width="34" height="34" rx="5" fill="currentColor"/>') },
        toggle: { name: 'Toggle', icon: svg(ring(12, 4) + '<line x1="40" y1="40" x2="40" y2="17" stroke="currentColor" stroke-width="10" stroke-linecap="round"/>' + '<circle cx="40" cy="65" r="4" fill="none" stroke="currentColor" stroke-width="3"/>') },
    },
};
const defaultStyle = type => STYLES[type] && Object.keys(STYLES[type])[0];
export const styleOf = top => top.style || defaultStyle(top.type);
export const iconOf = top => STYLES[top.type]?.[styleOf(top)].icon ?? TOPS[top.type].icon;
export const nameOf = top => (TOPS[top.type].title ?? TOPS[top.type].name) + (STYLES[top.type] ? `, ${STYLES[top.type][styleOf(top)].name.toLowerCase()}` : '');
export const withStyle = ({ style, ...top }, next) => next === defaultStyle(top.type) ? top : { ...top, style: next };

// Knobs and buttons are bone and coral, unless that would vanish into the top.
export const boneOn = colour => colour === 'bone' ? 'ink' : 'bone';
export const coralOn = colour => colour === 'coral' || colour === 'red' ? 'bone' : 'coral';

// The small blank comes in two versions, so its logo is upright in every quarter.
export const turnedBlank = top => top.type === 'blank' && [0, 3].includes(top.cell % 4);

// What to print for a top: each part's name, colour and file in parts/.
export function printsOf(top) {
    const plain = top.look === 'minimal', style = styleOf(top), note = plain ? ', plain' : '', end = plain ? '.plain' : '';
    const knob = d => ({ text: `Knob, ${d} mm${note}`, colour: boneOn(top.colour), file: `knob-${d}${end}` });
    const parts = [{
        text: nameOf(top).replace(/^([^,]+)/, '$1 top') + (turnedBlank(top) ? ', logo turned' : '') + note,
        colour: top.colour,
        file: top.type + (style ? `-${style}` : turnedBlank(top) ? '-turned' : '') + end,
    }];
    if (top.type === 'controls') parts.push(knob(32));
    if (top.type === 'dial') parts.push(knob(24));
    if (style === 'key') parts.push({ text: 'Keycap', colour: boneOn(top.colour), file: 'keycap' });
    if (top.type === 'stick' || top.type === 'atom') parts.push({ text: `Keeper for the ${TOPS[top.type].title}`, colour: top.colour, file: `keeper-${top.type}` });
    return parts;
}

export const traySize = n => n * PITCH - GAP;
