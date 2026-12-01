const { mkdirSync, writeFileSync } = require('node:fs');
const { randomBytes } = require('node:crypto');
const { join, resolve } = require('node:path');

const directory = resolve(__dirname, '../../secrets');
const file = join(directory, 'sample-login.json');
mkdirSync(directory, { recursive: true });

try {
  const login = (alias) => ({
    email: `${alias}@demo.codepath.example`,
    password: randomBytes(24).toString('base64url'),
  });
  writeFileSync(file, JSON.stringify({
    url: 'http://localhost:5173/login',
    instructor: login('instructor01'),
    learner: login('learner01'),
  }, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
} catch (error) {
  if (error.code !== 'EEXIST') throw error;
}
console.log('Tài khoản mẫu nằm trong secrets/sample-login.json.');
