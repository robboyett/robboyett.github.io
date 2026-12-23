// The kit: sizes in mm, matching the printable parts.
export const PITCH = 80;
export const GAP = 0.5;          // between tops; the base stops flush with their outer sides
export const MAX = 3;            // 3 bays = 239.5 mm, the most a 256 mm printer bed takes

export const COLOURS = {
    green:  { name: 'Green',  hex: '#37b24d' },
    coral:  { name: 'Coral',  hex: '#e8502f' },
    red:    { name: 'Red',    hex: '#d3222a' },
    yellow: { name: 'Yellow', hex: '#f5c63c' },
    cream:  { name: 'Cream',  hex: '#efe6a6' },
    blue:   { name: 'Blue',   hex: '#2f6bd8' },
    bone:   { name: 'Bone',   hex: '#e9e2d2' },
    ink:    { name: 'Ink',    hex: '#2b2b2d' },
};

const ring = (r, w = 2) => `<circle cx="40" cy="40" r="${r}" fill="none" stroke="currentColor" stroke-width="${w}"/>`;

function bars() {
    let s = '';
    for (let x = -21; x <= 21; x += 6) {
        const h = Math.sqrt(25 * 25 - x * x);
        s += `<rect x="${40 + x - 1.5}" y="${40 - h}" width="3" height="${2 * h}" fill="currentColor"/>`;
    }
    return s;
}
function dots() {
    let s = '';
    for (let row = 0; row < 5; row++)
        for (let i = 0; i <= row; i++)
            s += `<circle cx="${40 + (i - row / 2) * 10}" cy="${20 + row * 9.5}" r="2.9" fill="currentColor"/>`;
    return s;
}
function dashes() {
    let s = '';
    for (let a = 0; a < 360; a += 15)
        s += `<line x1="40" y1="25" x2="40" y2="11" transform="rotate(${a} 40 40)" stroke="currentColor" stroke-width="2" stroke-dasharray="3 1.6"/>`;
    return s;
}

const svg = inner => `<svg viewBox="0 0 80 80" aria-hidden="true">${inner}</svg>`;

export const TOPS = {
    fan:      { name: 'Fan',      colour: 'green',  icon: svg(bars()) },
    camera:   { name: 'Camera',   colour: 'coral',  icon: svg(ring(25) + ring(17) + '<circle cx="40" cy="40" r="7" fill="currentColor"/>') },
    speaker:  { name: 'Speaker',  colour: 'blue',   icon: svg(dots()) },
    controls: { name: 'Controls', colour: 'yellow', icon: svg(dashes()) },
};

export const traySize = n => n * PITCH - GAP;
