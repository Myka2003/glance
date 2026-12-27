import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { yearModel } from '../config/assets/visuals/public/heatmap.mjs';
import { pathData } from '../config/assets/visuals/public/line.mjs';
import { paginate, safeURL } from '../config/assets/visuals/public/poster-wall.mjs';
import { nearest, area } from '../config/assets/visuals/public/detail.mjs';
import { totals } from '../config/assets/visuals/public/stack.mjs';

test('calendar indexes dates once, handles a 54th partial week and per-series normalisation', () => {
  const rows = [
    ['2012-01-01', '2012-12-31', '2026-01-01'],
    [0, 53, 730],
    [6, 0, 3],
    [1, 2, 3],
    [1, 3, 0],
    [0, 1, 8],
    ['a', 'b', 'c'],
  ];
  const model = yearModel(rows);
  assert.deepEqual(model.max, [3, 8]);
  assert.equal(model.years.get('2012').weeks, 54);
  assert.equal(model.years.get('2012').start, 0);
  assert.equal(model.years.get('2026').start, 730);
  assert.equal(yearModel([]).years.size, 0);
});
test('bounded poster pagination and untrusted URLs', () => {
  assert.deepEqual(paginate(72, 390, 71), { start: 66, size: 6, pages: 12 });
  assert.deepEqual(paginate(19, 1200, 66), { start: 0, size: 24, pages: 1 });
  assert.equal(safeURL('javascript:alert(1)'), null);
  assert.equal(safeURL('/assets/covers/film/1.jpg'), '/assets/covers/film/1.jpg');
  for (const path of ['//host.invalid/a', '/\\host.invalid/a', '/\thost.invalid/a', '/assets/../secret']) {
    assert.equal(safeURL(path), null);
  }
  assert.equal(safeURL('https://example.org/'), 'https://example.org/');
});
test('line and area preserve missing-data breaks, nearest point has bounded lookup', () => {
  assert.equal(
    pathData([0, null, 1, 2], (v, i) => `${i},${v}`),
    'M0,0 M2,1 L3,2',
  );
  assert.equal(
    (
      area(
        [1, 2, null, 3, 4],
        (i) => i,
        (v) => v,
        10,
      ).match(/Z/g) || []
    ).length,
    2,
  );
  assert.equal(nearest([0, 1, 3, 8], 2.7), 2);
  assert.equal(nearest([0, 1, 3, 8], 99), 3);
  assert.deepEqual(
    totals(
      [
        [0, 3, 2],
        [1, null, 4],
      ],
      3,
    ),
    [1, 3, 6],
  );
});
test('public image has no private charts; idle probes do not hit a page', () => {
  const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
  assert.match(read('Dockerfile'), /\/api\/healthz/);
  assert.doesNotMatch(read('Dockerfile'), /visuals\/private|components\/private|local\.yml/);
  assert.doesNotMatch(
    read('config/pages/media.yml'),
    /range \$i, \$d := \$dates|activity\.session/,
  );
});
