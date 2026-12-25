const palette = require('./theme.json');
const plugin = require('tailwindcss/plugin');

// Generate legacy utility shades from the same colours as the redesigned screens.
function mix(a, b, amount) {
  const rgb = hex => hex.slice(1).match(/../g).map(pair => parseInt(pair, 16));
  const target = rgb(b);
  return '#' + rgb(a).map((v, i) => Math.round(v + (target[i] - v) * amount)
    .toString(16).padStart(2, '0')).join('');
}
function scale(base) {
  const light = n => mix(base, palette.surface, n);
  const dark = n => mix(base, palette.shadow, n);
  return {
    50: light(.96), 100: light(.9), 200: light(.78), 300: light(.62),
    400: light(.32), 500: base, 600: dark(.1), 700: dark(.22),
    800: dark(.34), 900: dark(.46), 950: dark(.6),
  };
}
const roles = {
  amber: 'primary', orange: 'accent', yellow: 'warning', red: 'danger',
  green: 'success', blue: 'info', indigo: 'info', purple: 'highlight',
  zinc: 'ink', gray: 'ink',
};
const legacy = Object.fromEntries(Object.entries(roles).map(([name, role]) =>
  [name, scale(palette[role])]));
legacy.gray = { ...legacy.gray, 200: palette.line, 500: palette.muted, 900: palette.ink };

module.exports = {
  content: ['./src/**/*.{js,jsx,ts,tsx}'],
  theme: { extend: { colors: {
    ...legacy, ...palette, white: palette.surface, black: palette.ink,
    'primary-hover': legacy.amber[600], 'primary-soft': legacy.amber[100],
  } } },
  daisyui: { themes: [{ chefconnect: {
    primary: palette.primary, secondary: palette.accent, accent: palette.accent,
    'primary-content': palette['on-brand'], 'secondary-content': palette['on-brand'],
    'accent-content': palette['on-brand'], neutral: palette.ink,
    'base-100': palette.surface, 'base-200': palette.canvas, 'base-content': palette.ink,
    success: palette.success, info: palette.info, warning: palette.warning, error: palette.danger,
  } }] },
  plugins: [require('daisyui'), plugin(({ addBase }) => {
    addBase({ ':root': Object.fromEntries(Object.entries(palette).map(([key, value]) =>
      ['--cc-' + key, value])) });
  })],
};
