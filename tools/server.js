// Local version of the web converter that can also save scripts into the repo:
// examples/<name>.pine plus its conversion in converted/. Run: npm run local

import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { transpile } from '../src/transpiler.js';
import { reviewGeneratedCode } from '../src/reviewer.js';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MAX_BODY = 1024 * 1024;

const listExamples = async (root) =>
  (await fs.readdir(path.join(root, 'examples'))).filter((f) => f.endsWith('.pine')).sort();

// Writes the script and its conversion. A script that fails to convert is still
// saved, with the reason in converted/<name>.err.txt.
export async function saveExample(root, { name, code, overwrite = false }) {
  const base = String(name ?? '').replace(/\.pine$/i, '').replace(/[^A-Za-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 120);
  if (!base || typeof code !== 'string' || !code.trim()) {
    return { status: 400, body: { error: 'A file name and a script are required' } };
  }
  const source = path.join(root, 'examples', `${base}.pine`);
  const existing = await fs.readFile(source, 'utf8').catch(() => null);
  if (existing !== null && existing !== code && !overwrite) {
    return { status: 409, body: { error: `examples/${base}.pine already exists`, name: base } };
  }

  const result = transpile(code);
  const review = result.success ? await reviewGeneratedCode(result.code, { warnings: result.warnings }) : null;
  const errors = result.success ? review.errors : [result.error];
  const warnings = review?.warnings ?? [];

  const output = path.join(root, 'converted', base);
  await fs.mkdir(path.join(root, 'converted'), { recursive: true });
  await fs.writeFile(source, code);
  if (result.success) await fs.writeFile(`${output}.js`, result.code);
  else await fs.rm(`${output}.js`, { force: true });
  if (errors.length) await fs.writeFile(`${output}.err.txt`, `${errors.join('\n')}\n`);
  else await fs.rm(`${output}.err.txt`, { force: true });

  return { status: 200, body: { name: base, ok: errors.length === 0, errors, warnings } };
}

// Only the files the page needs; names come from directory listings, never the URL.
async function readStatic(root, url) {
  if (url === '/') return ['text/html', await fs.readFile(path.join(root, 'web', 'index.html'))];
  if (url === '/examples/manifest.json') return ['application/json', JSON.stringify(await listExamples(root))];
  const [, folder, file] = /^\/(src|examples)\/([^/]+)$/.exec(url) ?? [];
  if (!folder || !(await fs.readdir(path.join(root, folder))).includes(file)) return null;
  const type = folder === 'src' ? 'text/javascript' : 'text/plain';
  return [type, await fs.readFile(path.join(root, folder, file))];
}

async function readJson(req) {
  let text = '';
  req.setEncoding('utf8');
  for await (const chunk of req) {
    text += chunk;
    if (text.length > MAX_BODY) throw new Error('Script is too large');
  }
  return JSON.parse(text);
}

export function createServer(root = repo) {
  return http.createServer(async (req, res) => {
    const send = (status, type, body) => {
      res.writeHead(status, { 'Content-Type': `${type}; charset=utf-8`, 'Cache-Control': 'no-store' });
      res.end(body);
    };
    const json = (status, body) => send(status, 'application/json', JSON.stringify(body));
    try {
      // Other websites must not be able to reach this server: reject foreign
      // host names (DNS rebinding) and cross-origin writes.
      const { port } = req.socket.address();
      const hosts = [`localhost:${port}`, `127.0.0.1:${port}`];
      if (!hosts.includes(req.headers.host)) return json(403, { error: 'Forbidden' });
      const url = decodeURIComponent(req.url.split('?')[0]);

      if (req.method === 'POST' && url === '/save') {
        const { origin, 'content-type': type = '' } = req.headers;
        if ((origin && origin !== `http://${req.headers.host}`) || !type.startsWith('application/json')) {
          return json(403, { error: 'Forbidden' });
        }
        const { status, body } = await saveExample(root, await readJson(req));
        return json(status, body);
      }
      // Tells the page it is running locally, so it can offer saving.
      if (url === '/local') return json(200, { save: true });

      const file = req.method === 'GET' ? await readStatic(root, url) : null;
      return file ? send(200, ...file) : json(404, { error: 'Not found' });
    } catch (error) {
      return json(400, { error: error.message });
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT) || 3210;
  createServer().listen(port, '127.0.0.1', () => console.log(`Converter running at http://localhost:${port}`));
}
