const test = require('node:test');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');

test('demo data supports all roles, team listings, invitations, discovery, paid reviews and admin queues', async () => {
  await promisify(execFile)(process.execPath, [require.resolve('./demo.mjs'), '--check', '--teams']);
});

test('persistent dev import preserves existing users, rolls back conflicts and skips repeats', async () => {
  await promisify(execFile)(process.execPath, [require.resolve('./seed-dev.mjs'), '--check']);
});
