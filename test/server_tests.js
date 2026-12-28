// The local server writes into the repo, so check what it accepts and refuses.
// Runs against a temporary directory, never the real examples.

import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createServer } from '../tools/server.js';

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'pine-server-'));
await fs.mkdir(path.join(root, 'examples'));
const server = createServer(root);
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const { port } = server.address();

const request = (url, { method = 'GET', headers = {}, body } = {}) => new Promise((resolve, reject) => {
  const req = http.request({ host: '127.0.0.1', port, path: url, method, headers }, (res) => {
    let text = '';
    res.on('data', (chunk) => (text += chunk));
    res.on('end', () => resolve({ status: res.statusCode, text }));
  });
  req.on('error', reject);
  req.end(body);
});
const save = (payload, headers = {}) => request('/save', {
  method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(payload),
});
const read = (file) => fs.readFile(path.join(root, file), 'utf8');
const script = '//@version=6\nindicator("t")\nplot(close)\n';

try {
  const saved = await save({ name: '../../My Script.pine', code: script });
  assert.equal(saved.status, 200);
  assert.deepEqual([JSON.parse(saved.text).name, JSON.parse(saved.text).ok], ['My_Script', true]);
  assert.equal(await read('examples/My_Script.pine'), script);
  assert.match(await read('converted/My_Script.js'), /function createScript/);

  const changed = `${script}plot(open)\n`;
  assert.equal((await save({ name: 'My_Script', code: changed })).status, 409);
  assert.equal(await read('examples/My_Script.pine'), script);
  assert.equal((await save({ name: 'My_Script', code: changed, overwrite: true })).status, 200);
  assert.equal(await read('examples/My_Script.pine'), changed);

  const broken = JSON.parse((await save({ name: 'broken', code: 'x = (' })).text);
  assert.equal(broken.ok, false);
  assert.ok((await read('converted/broken.err.txt')).includes(broken.errors[0]));

  assert.deepEqual(JSON.parse((await request('/examples/manifest.json')).text), ['My_Script.pine', 'broken.pine']);
  assert.equal((await request('/examples/..%2F..%2Fpackage.json')).status, 404);
  assert.equal((await request('/local', { headers: { Host: 'attacker.example' } })).status, 403);
  assert.equal((await save({ name: 'x', code: script }, { Origin: 'http://attacker.example' })).status, 403);
  assert.equal((await save({ name: 'x', code: script }, { 'Content-Type': 'text/plain' })).status, 403);
  console.log('PASS: local server saves, converts and refuses foreign requests');
} finally {
  server.close();
  await fs.rm(root, { recursive: true, force: true });
}
