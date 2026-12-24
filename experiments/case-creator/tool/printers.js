// Bed sizes in mm, from Bambu Studio's own printer profiles. `corner` is the front left
// patch that some printers keep clear for cutting filament.
export const PRINTERS = {
    p1:   { name: 'P1P, P1S', bed: [256, 256], corner: [18, 28] },
    x1:   { name: 'X1, X1 Carbon, X1E', bed: [256, 256], corner: [18, 28] },
    p2s:  { name: 'P2S', bed: [256, 256] },
    p3c:  { name: 'P3C', bed: [256, 256] },
    a1:   { name: 'A1', bed: [256, 256] },
    mini: { name: 'A1 mini', bed: [180, 180] },
    h2s:  { name: 'H2S', bed: [340, 320] },
    h2d:  { name: 'H2D, H2D Pro', bed: [325, 320] },    // the area that one nozzle reaches
};
