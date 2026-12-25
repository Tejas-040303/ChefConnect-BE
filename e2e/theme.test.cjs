const test = require('node:test');
const assert = require('node:assert/strict');
const palette = require('../frontend/theme.json');
const colors = require('../frontend/tailwind.config.js').theme.extend.colors;

function luminance(hex) {
  const channels = hex.slice(1).match(/../g).map(pair => {
    const c = parseInt(pair, 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return channels.reduce((sum, value, i) => sum + value * [0.2126, 0.7152, 0.0722][i], 0);
}

test('Palette uses six-digit hex values and drives existing utilities', () => {
  for (const value of Object.values(palette)) assert.match(value, /^#[a-f0-9]{6}$/i);
  assert.equal(colors.amber[500], palette.primary);
  assert.equal(colors.orange[500], palette.accent);
});

test('Core foreground and background pairs meet WCAG AA for normal text', () => {
  for (const [fg, bg] of [
    ['ink', 'canvas'], ['ink', 'surface'], ['muted', 'canvas'], ['muted', 'surface'],
    ['primary', 'primary-soft'], ['on-brand', 'primary'], ['on-brand', 'primary-hover'],
    ['on-brand', 'accent'], ['accent', 'canvas'],
  ]) {
    const [dark, light] = [colors[fg], colors[bg]].map(luminance).sort((a, b) => a - b);
    const ratio = (light + 0.05) / (dark + 0.05);
    assert.ok(ratio >= 4.5, fg + ' on ' + bg + ' contrast is ' + ratio.toFixed(2));
  }
});
