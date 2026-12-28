import { mkdirSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';

export async function measure(post, login, date) {
  const tokens = [];
  for (let i = 2; i <= 6; i++) tokens.push((await login('Customer', '0' + i)).jwtToken);
  const samples = [];
  const body = { date, start: '09:00', guests: 2, hours: 2 };
  for (let round = 0; round < 4; round++) {
    await Promise.all(tokens.map(async token => {
      const start = performance.now();
      const page = await post('/customer/discovery', body, token);
      samples.push(performance.now() - start);
      assert.equal(page.code, 'checked');
      assert.equal(page.ids.length, 5);
      assert.equal(new Set(page.ids).size, 5);
      assert.equal(page.bookingEnabled, false);
      assert.equal(page.balanced, true);
    }));
  }
  samples.sort((a, b) => a - b);
  const percentile = p => Math.ceil(samples[Math.ceil(samples.length * p) - 1]);
  const report = [
    'ChefConnect discovery benchmark — ' + new Date().toISOString(),
    'Local replica set, 15 chefs, 45 customers, simulated road provider.',
    'Four rounds of five concurrent customers. First group only. No browser rendering.',
    samples.length + ' valid responses. Five distinct eligible matches each.',
    'Median ' + percentile(.5) + ' ms | p95 ' + percentile(.95) + ' ms | maximum ' + percentile(1) + ' ms',
  ].join('\n');
  mkdirSync(new URL('./reports/', import.meta.url), { recursive: true });
  writeFileSync(new URL('./reports/discovery-performance.txt', import.meta.url), report + '\n');
  console.log(report);
}
