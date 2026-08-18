// Design tokens lifted verbatim from "Pitwall Design System.dc.html" §01 Foundations.
// Surfaces are matte and warm; liveries carry all the saturation.

export const surface = {
  canvas: 'oklch(0.955 0.008 85)',
  panel: 'oklch(0.99 0.005 85)',
  panelAlt: 'oklch(0.965 0.006 85)',
  border: 'oklch(0.885 0.01 80)',
  borderSoft: 'oklch(0.92 0.008 80)',
  ink: 'oklch(0.25 0.02 60)',
  inkSoft: 'oklch(0.54 0.015 70)',
  body: 'oklch(0.42 0.02 65)',
  paper: 'oklch(0.94 0.01 85)',
} as const;

export const world = {
  asphalt: 'oklch(0.45 0.014 258)',
  asphaltEdge: 'oklch(0.35 0.014 258)',
  turf: 'oklch(0.8 0.075 140)',
  turfShade: 'oklch(0.72 0.08 142)',
} as const;

// Livery palette — one hue per racer, L 0.65 / C 0.17 fixed (§01, "never negotiable").
export const liveries = {
  red: 'oklch(0.65 0.17 25)',
  amber: 'oklch(0.72 0.16 75)',
  green: 'oklch(0.65 0.17 148)',
  cyan: 'oklch(0.65 0.17 205)',
  blue: 'oklch(0.62 0.16 262)',
  magenta: 'oklch(0.65 0.17 330)',
} as const;

export const font = {
  display: "'Archivo Black', Archivo, sans-serif",
  sans: 'Archivo, Helvetica, sans-serif',
  mono: "'IBM Plex Mono', monospace",
} as const;
