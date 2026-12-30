import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
const read = (file) => readFileSync(new URL('../' + file, import.meta.url), 'utf8');

test('public config includes Home, media, sports and engineering through named projections', () => {
  const config = read('config/glance.yml');
  assert.deepEqual(
    [...config.matchAll(/\$include: (.*)/g)].map((m) => m[1]),
    ['pages/home.yml', 'pages/media.yml', 'pages/health.yml', 'pages/engineering.yml'],
  );
  assert.doesNotMatch(config, /健康体育|activity\.session|geo\.track_points/);
  assert.match(config, /port: \$\{PORT\}/);
  const home = read('config/pages/home.yml');
  assert.match(home, /^- name: Home/);
  assert.doesNotMatch(home, /^\s*url: .*LIFELOG_QUERY_URL/m);
  assert.match(home, /check-url: \$\{LIFELOG_QUERY_URL\}\/api\/health/);
});

test('all data widgets use the same runtime-only server address and token', () => {
  for (const [name, urls, queries] of [
    ['media', 1, 2],
    ['health', 3, 4],
    ['engineering', 1, 2],
  ]) {
    const page = read(`config/pages/${name}.yml`);
    assert.match(page, /^- name: /);
    assert.doesNotMatch(page,/rawSql|width: wide|size: small/);
    assert.match(page,/archive\/v1\/[a-z]+\/preview/);
    assert.match(page,/public\/collection.txt/);
    assert.equal((page.match(/\$\{LIFELOG_QUERY_URL\}\/api\/ds\/query/g) || []).length, urls);
    assert.equal((page.match(/Bearer \$\{LIFELOG_QUERY_TOKEN\}/g) || []).length, urls);
    assert.equal((page.match(name === 'health' ? /queryId: sport\./g : name === 'engineering' ? /queryId: engineering\.github\./g : /queryId: media\./g) || []).length, queries);
    if (name === 'engineering') {
      assert.match(page, /title: 工程热力/);
      assert.doesNotMatch(page,/data-activity-year|engineering-calendar|eng-stats/);
      assert.match(page, /include: .*public\/heatmap\.txt/);
      assert.doesNotMatch(page, /rawSql|repository_id|is_private|github\.com|GITHUB_TOKEN/);
    }
    if (name === 'health') assert.doesNotMatch(page, /rawSql:|activity\.session|raw\.|geo\.|location_name/);
    assert.doesNotMatch(page, /vercel\.app|DATABASE_URL/);
    if (name === 'media') assert.doesNotMatch(page, /activity\.session|geo\.|raw\.external_event/);
  }
});

test('development never falls back to a public endpoint', () => {
  const dev = read('dev.sh');
  assert.doesNotMatch(dev, /vercel\.app|GRAFANA_VIEWER_TOKEN/);
  assert.match(dev, /127\.0\.0\.1/);
  const r = spawnSync('bash', ['dev.sh'], {
    env: {
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      LIFELOG_QUERY_TOKEN: 'test',
      LIFELOG_QUERY_URL: 'http://127.0.0.1:0',
      GLANCE_BIN: '/bin/sh',
    },
    timeout: 4500,
  });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr.toString(), /lifelog-query/);
});

test('public image only copies selected files; static exports never ship', () => {
  assert.doesNotMatch(read('Dockerfile'), /COPY (?:\.\/)?config\/?\s|local\.yml|dist-static/);
  assert.match(read('.dockerignore'), /config\/pages\/media.yml/);
  assert.match(read('.dockerignore'), /!config\/pages\/health\.yml/);
  assert.doesNotMatch(read('.dockerignore'), /!.*private/);
});
