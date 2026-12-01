import { timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { DockerRunner, isExecutionRequest } from './DockerRunner.js';
import { Judge0Runner } from './Judge0Runner.js';
import { judge0LanguageId } from './types.js';

const token = process.env.SANDBOX_TOKEN?.trim() ?? '';
if (token.length < 32) throw new Error('SANDBOX_TOKEN must contain at least 32 characters');
const expectedAuthorization = Buffer.from(`Bearer ${token}`);
const runner = new DockerRunner();
const judge0Origin = process.env.JUDGE0_URL?.trim();
const judge0Token = process.env.JUDGE0_TOKEN?.trim();
let judge0: Judge0Runner | undefined;
if (judge0Origin || judge0Token) {
  const url = URL.parse(judge0Origin ?? '');
  if (!url || !['http:', 'https:'].includes(url.protocol) || url.origin !== judge0Origin || !judge0Token || judge0Token.length < 32) {
    throw new Error('Invalid JUDGE0_URL or JUDGE0_TOKEN');
  }
  judge0 = new Judge0Runner(url, judge0Token);
}
const concurrency = Number(process.env.SANDBOX_CONCURRENCY ?? 2);
if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 8) {
  throw new Error('SANDBOX_CONCURRENCY must be between 1 and 8');
}
let active = 0;

function send(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

async function body(req: IncomingMessage) {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > 800_000) throw new Error('Request too large');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
}

const server = createServer(async (req, res) => {
  if (req.method === 'GET' && req.url === '/health') { send(res, 200, { status: 'ok' }); return; }
  const catalogRequest = req.method === 'GET' && req.url === '/languages';
  if (!catalogRequest && (req.method !== 'POST' || req.url !== '/execute')) { send(res, 404, { error: 'NOT_FOUND' }); return; }
  const actual = Buffer.from(req.headers.authorization ?? '');
  if (actual.length !== expectedAuthorization.length || !timingSafeEqual(expectedAuthorization, actual)) {
    send(res, 401, { error: 'UNAUTHORIZED' });
    return;
  }
  if (catalogRequest) {
    try {
      if (judge0) { send(res, 200, await judge0.listLanguages()); return; }
    } catch {
      // The API shows when the runtime catalog cannot be loaded.
    }
    send(res, 503, { error: 'SANDBOX_UNAVAILABLE' });
    return;
  }
  if (active >= concurrency) { send(res, 503, { error: 'SANDBOX_BUSY' }); return; }
  active++;
  try {
    let input: unknown;
    try {
      input = await body(req);
    } catch {
      send(res, 400, { error: 'INVALID_REQUEST' });
      return;
    }
    if (!isExecutionRequest(input)) { send(res, 400, { error: 'INVALID_REQUEST' }); return; }
    const executionRunner = judge0LanguageId(input.language) ? judge0 : runner;
    if (!executionRunner) { send(res, 503, { error: 'SANDBOX_UNAVAILABLE' }); return; }
    send(res, 200, await executionRunner.run(input));
  } finally {
    active--;
  }
});

server.requestTimeout = 15_000;
server.headersTimeout = 8_000;
server.listen(8789, process.env.SANDBOX_BIND_HOST ?? '127.0.0.1');
