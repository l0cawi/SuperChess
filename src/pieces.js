/**
 * Crisp geometric Staunton-inspired SVG chess pieces and superpower icons.
 * Uses CSS custom properties from tokens.css so both sides pop cleanly on the Arcade board.
 */

const PIECE_PATHS = {
  k: `
    <path d="M22.5 5v6M19.5 8h6" stroke-linecap="round"/>
    <path d="M14 20c0-5 4-8 8.5-8s8.5 3 8.5 8c0 3.5-2 6-4 7.5H18c-2-1.5-4-4-4-7.5Z"/>
    <path d="M12.5 31h20l-2-3.5h-16l-2 3.5Z"/>
    <path d="M11 35h23v4H11z"/>
  `,
  q: `
    <circle cx="9" cy="14" r="2.2"/>
    <circle cx="15.5" cy="10" r="2.2"/>
    <circle cx="22.5" cy="8.5" r="2.4"/>
    <circle cx="29.5" cy="10" r="2.2"/>
    <circle cx="36" cy="14" r="2.2"/>
    <path d="M10.5 16.5 14 29h17l3.5-12.5-6 6-6-10.5-6 10.5-6-6Z"/>
    <path d="M12 33h21v6H12z"/>
  `,
  r: `
    <path d="M11 9h5v4h4V9h5v4h4V9h5v8H11V9Z"/>
    <path d="M14 17h17l-1.5 13h-14L14 17Z"/>
    <path d="M11 30h23v4H11z"/>
    <path d="M9.5 34h26v5h-26z"/>
  `,
  b: `
    <circle cx="22.5" cy="8" r="2.5"/>
    <path d="M22.5 11.5c-5.5 3.5-8.5 8.5-7 15.5h14c1.5-7-1.5-12-7-15.5Z"/>
    <path d="M19 19l7-4" stroke-linecap="round"/>
    <path d="M13 29.5h19v3.5H13z"/>
    <path d="M10.5 35h24v4h-24z"/>
  `,
  n: `
    <path d="M14 33c1-6 4-9 6-12-3 0-6 1-8 2l-2-4c2-4 6-8 10-10l2-3 4 3c5 2 8 7 8 15v9H14Z"/>
    <circle cx="19" cy="15.5" r="1.4" fill="currentColor" stroke="none"/>
    <path d="M11 34h23v5H11z"/>
  `,
  p: `
    <circle cx="22.5" cy="13.5" r="5"/>
    <path d="M16 20h13l-2 9h-9l-2-9Z"/>
    <path d="M12 31h21v3H12z"/>
    <path d="M10.5 34h24v5h-24z"/>
  `,
};

export function renderPieceSvg(type, color) {
  const fill = color === 'w' ? 'var(--color-piece-white-fill)' : 'var(--color-piece-black-fill)';
  const stroke = color === 'w' ? 'var(--color-piece-white-stroke)' : 'var(--color-piece-black-stroke)';
  const path = PIECE_PATHS[type] || '';
  return `<svg viewBox="0 0 45 45" aria-hidden="true" style="fill:${fill};stroke:${stroke};stroke-width:2.2;stroke-linejoin:round;color:${stroke};">${path}</svg>`;
}

const POWER_SVGS = {
  freeze: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="square" aria-hidden="true"><path d="M12 2v20M2 12h20M5 5l14 14M19 5 5 19"/></svg>`,
  shield: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="miter" aria-hidden="true"><path d="M12 3 4 6v6c0 5 3.5 8.5 8 10 4.5-1.5 8-5 8-10V6l-8-3Z"/></svg>`,
  swap: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="square" aria-hidden="true"><path d="M4 8h15l-4-4M20 16H5l4 4"/></svg>`,
  blink: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="miter" aria-hidden="true"><path d="M13 2 4 14h7l-1 8 10-12h-7l0-8Z"/></svg>`,
  overdrive: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="square" aria-hidden="true"><path d="M5 18 11 12 5 6M13 18l6-6-6-6"/></svg>`,
};

export function renderPowerIcon(powerId) {
  return POWER_SVGS[powerId] || '';
}
