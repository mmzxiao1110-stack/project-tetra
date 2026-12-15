/** Tetra's one look: dark grey, flat squares. */
export const THEME = {
  ground: "#1B1A21", panel: "#2B2932", line: "#4A4656", cell: "#232129",
  text: "#F2E8D2", dim: "#ABA1CF", you: "#7CC7BF", rival: "#EAD6A4", special: "#B4A3EE",
  gap: 1,
};

/** The CSS custom properties every screen uses. */
export const THEME_VARS = `
  --tb-ground: ${THEME.ground};
  --tb-panel: color-mix(in srgb, ${THEME.panel} 80%, transparent);
  --tb-panel-solid: ${THEME.panel};
  --tb-line: ${THEME.line};
  --tb-cell: color-mix(in srgb, ${THEME.cell} 55%, transparent);
  --tb-text: ${THEME.text};
  --tb-dim: ${THEME.dim};
  --tb-bad: #FF5A6E;
  --tb-good: #4DFFB0;
  --tb-special: ${THEME.special};
  --tb-you: ${THEME.you};
  --tb-rival: ${THEME.rival};
  --tb-edge: rgba(255,255,255,.16);
  --tb-edge-strong: rgba(255,255,255,.32);
  --tb-shade: rgba(0,0,0,.35);
`;
