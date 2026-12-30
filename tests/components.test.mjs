import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registry, validate, verify } from '../scripts/components.mjs';
const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const manifest = JSON.parse(read('components.json'));
const lock = JSON.parse(read('components.lock.json'));

test('registry supports new names, rejects ambiguous bindings and traversal', () => {
  assert.equal(registry({ public: { spark: 'Myka2003/any-chart' } }).size, 1);
  assert.throws(() => registry({ public: manifest.public, private: manifest.public }));
  assert.throws(() => registry({ public: { '../path': 'Myka2003/x' } }));
  assert.throws(() => registry({ untrusted: manifest.private }));
});

test('rejects upstream configuration, missing renderers and mismatched checksums', () => {
  const base = { 'template.txt': '<p>safe</p>', 'style.css': 'p{}' };
  validate('demo', base);
  for (const body of [
    '${TOKEN}',
    'rawSql: query',
    '$include: wrong',
    '<script>alert(1)</script>',
    '<lifelog-visual data-type="demo">',
  ]) {
    assert.throws(() => validate('demo', { ...base, 'template.txt': body }));
  }
  assert.throws(() => verify(lock.packages.heatmap, base));
});

test('locked packages and profiles match actual page bindings', () => {
  const media = read('config/pages/media.yml'),
    health = read('config/pages/health.yml');
  assert.doesNotMatch(media, /components\/private|activity\.session|geo\./);
  assert.match(read('config/assets/app.css'), /lifelog-detail-/);
  assert.match(read('config/assets/app.css'), /lifelog-act-cell/);
  assert.doesNotMatch(health, /components\/private|rawSql:/);
  for (const [name, { scope, repo }] of registry(manifest)) {
    const pin = lock.packages[name];
    assert.equal(pin.repo, repo);
    assert.equal(pin.scope, scope);
    assert.match(pin.ref, /^[a-f0-9]{40}$/);
    const path = `components/${scope}/${name}.txt`;
    // Summary pages include templates. Library-only components load on demand.
    const inside=['sparkline','comparison','progress','histogram','treemap','timeline','calendar'].includes(name);
    if(inside){
      assert.ok(read('config/assets/visuals/public/collection.mjs').includes("'"+name+"'"));
      assert.ok([media,health,read('config/pages/engineering.yml')].every(s=>s.includes('explore: enabled')));
    }
    assert.ok(inside || health.includes(path) || media.includes(path) || read('config/pages/engineering.yml').includes(path) || ['rating-card','poster-wall','list-strip','track-vector','detail'].includes(name),name);
    const body = read('config/' + path);
    if (pin.files['view.mjs'])
      assert.ok(body.includes(`data-scope="${scope}" data-type="${name}"`));
  }
});

test('one reusable wall per domain; no detail preload', () => {
  for(const file of ['health','media','engineering']){
    const p=read('config/pages/'+file+'.yml');
    assert.equal(p.split('components/public/collection.txt').length-1,1);
    assert.doesNotMatch(p,/sport\.(points|latest)|rawSql:|engineering-calendar|eng-stats/);
    assert.match(p,/head-widgets:[\s\S]+heatmap\.txt\n  columns:/);
    assert.match(p,/components\/public\/distribution\.txt/);
    assert.ok(p.includes('components/public/'+(file==='engineering'?'ranking':'metric')+'.txt'));
  }
  assert.match(read('config/assets/app.css'),/--archive-standard: 1200px/);
});
