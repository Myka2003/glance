// Linux only. Replay the same in-memory API responses to both versions; never save personal data.
import { spawn, execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { gzipSync } from 'node:zlib';

const {
  GLANCE_BIN,
  LIFELOG_QUERY_TOKEN,
  LIFELOG_QUERY_URL = 'http://127.0.0.1:18083',
} = process.env;
if (!GLANCE_BIN || !LIFELOG_QUERY_TOKEN || !/^http:\/\/127\.0\.0\.1:\d+$/.test(LIFELOG_QUERY_URL))
  throw Error('Set GLANCE_BIN and LIFELOG_QUERY_TOKEN; upstream must be loopback');
const local = process.env.GLANCE_PROFILE === 'local';
const roots = process.argv.slice(2).map((path) => resolve(path));
if (!roots.length) roots.push(process.cwd());
const ticks = Number(execFileSync('getconf', ['CLK_TCK'], { encoding: 'utf8' }));
const token = randomUUID();
const responses = new Map();
async function query(q) {
  const r = await fetch(`${LIFELOG_QUERY_URL}/api/ds/query`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${LIFELOG_QUERY_TOKEN}` },
    body: JSON.stringify({ queries: [q] }),
    signal: AbortSignal.timeout(10000),
  });
  if (!r.ok) throw Error('unavailable or unapproved SQL');
  const result = (await r.json()).results[q.refId];
  if (result.status !== 200) throw Error('invalid frame');
  return result;
}
const relay = createServer(async (req, res) => {
  if (req.headers.authorization !== `Bearer ${token}`) {
    res.writeHead(401);
    res.end();
    return;
  }
  try {
    let text = '';
    for await (const chunk of req) text += chunk;
    const results = {};
    for (const q of JSON.parse(text).queries) {
      if (!responses.has(q.rawSql)) responses.set(q.rawSql, query(q));
      results[q.refId] = await responses.get(q.rawSql);
    }
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ results }));
  } catch {
    res.writeHead(502);
    res.end();
  }
});
function sample(pid) {
  const fields = readFileSync(`/proc/${pid}/stat`, 'utf8').split(' ');
  return {
    cpu: ((Number(fields[13]) + Number(fields[14])) * 1000) / ticks,
    peakKiB: Number(readFileSync(`/proc/${pid}/status`, 'utf8').match(/VmHWM:\s*(\d+)/)[1]),
  };
}
async function run(root, page, warmup) {
  const port = Number(process.env.BENCH_PORT || 18249);
  const url = `http://127.0.0.1:${port}`;
  const child = spawn(
    GLANCE_BIN,
    ['-config', resolve(root, local ? 'config/local.yml' : 'config/glance.yml')],
    {
      stdio: 'ignore',
      env: {
        PATH: process.env.PATH,
        GLANCE_HOST: '127.0.0.1',
        GLANCE_STYLE: local ? 'local' : 'app',
        GLANCE_ASSETS_PATH: resolve(root, 'config/assets'),
        PORT: String(port),
        GOMAXPROCS: '1',
        GOMEMLIMIT: '192MiB',
        LIFELOG_QUERY_URL: `http://127.0.0.1:${relay.address().port}`,
        LIFELOG_QUERY_TOKEN: token,
      },
    },
  );
  const exited = once(child, 'exit');
  try {
    for (let n = 0; ; n++) {
      if (n === 80 || child.exitCode !== null) throw Error('Glance did not start');
      try {
        if ((await fetch(url + '/api/healthz')).ok) break;
      } catch {}
      await sleep(40);
    }
    async function get() {
      const r = await fetch(`${url}/api/pages/${page}/content/`, {
        signal: AbortSignal.timeout(30000),
      });
      const html = await r.text();
      if (
        !r.ok ||
        html.includes('widget-error') ||
        !html.includes(page === '文娱' ? 'lifelog-work-row' : 'lifelog-act-cell')
      )
        throw Error(`Missing or failed widgets: ${page}`);
      return html;
    }
    const before = sample(child.pid),
      start = performance.now();
    const html = await get();
    if (warmup) return;
    const cold = sample(child.pid),
      elapsedMs = Math.round(performance.now() - start);
    for (let i = 0; i < 5; i++) await get();
    const hot = sample(child.pid);
    console.log(
      JSON.stringify({
        root,
        page,
        elapsedMs,
        coldCpuMs: cold.cpu - before.cpu,
        peakKiB: cold.peakKiB,
        hotFiveCpuMs: hot.cpu - cold.cpu,
        bytes: Buffer.byteLength(html),
        gzip: gzipSync(html).length,
      }),
    );
  } finally {
    child.kill('SIGTERM');
    await exited;
  }
}
relay.listen(0, '127.0.0.1');
await once(relay, 'listening');
try {
  for (const page of local ? ['文娱', '健康体育'] : ['文娱']) {
    for (const root of roots) await run(root, page, true);
    for (let n = 0; n < 3; n++) for (const root of roots) await run(root, page, false);
  }
} finally {
  relay.close();
  relay.closeAllConnections();
}
