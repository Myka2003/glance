// Run against a local site or an explicitly selected public HTTPS origin. Never log page contents or tokens.
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const cdp = process.env.GLANCE_CDP
  ? pathToFileURL(resolve(process.env.GLANCE_CDP))
  : new URL('../../grid-hero/tests/cdp.mjs', import.meta.url);
const { launch, waitFor } = await import(cdp);
const port = Number(process.env.PORT || 18085);
const local = process.argv.includes('--local');
const origin = process.env.GLANCE_PUBLIC_ORIGIN || `http://127.0.0.1:${port}`;
if (process.env.GLANCE_PUBLIC_ORIGIN) {
  const url = new URL(origin);
  assert.ok(!local && url.protocol === 'https:' && url.origin === origin, 'public HTTPS origin only');
  assert.notEqual(process.env.GLANCE_COVER_PROXY, '1', 'public checks must use direct images');
}
const c = await launch();
const check = (expr, what) => waitFor(() => c.evaluate(expr), what, 18000);
const stats = () =>
  c.evaluate(
    `({overflow:document.documentElement.scrollWidth-innerWidth,failed:document.querySelectorAll('[data-error],.widget-error').length,heat:document.querySelectorAll('.lifelog-heat-cell').length,posters:document.querySelectorAll('.lifelog-poster-cover').length,review:document.querySelectorAll('.lifelog-work-row').length,images:[...document.images].filter(img=>img.naturalWidth).length})`,
  );
async function navigate(page, theme) {
  await c.send('Network.setCookie', { url: origin, name: 'theme', value: theme });
  await c.navigate(`${origin}/${page}`);
  await check(
    `document.querySelector('.lifelog-heat-cell') && document.documentElement.dataset.scheme==='${theme === 'default' ? 'dark' : 'light'}'`,
    'heatmap',
  );
}
async function verifyMedia(width, theme) {
  await navigate('文娱', theme);
  const first = await c.evaluate(`document.querySelector('.lifelog-year-btn').textContent`);
  await c.evaluate(`document.querySelectorAll('.lifelog-year-btn')[1].click()`);
  assert.notEqual(
    await c.evaluate(`document.querySelector('.lifelog-years :checked+label').textContent`),
    first,
  );
  await c.evaluate(`document.querySelector('.lifelog-year-btn').click()`);
  if (process.env.CHECK_IMAGES === '1')
    await check(
      `[...document.querySelectorAll('.lifelog-list-covers img')].filter(i=>i.naturalWidth).length>=12`,
      'cover images',
    );
  if (process.env.GLANCE_PUBLIC_ORIGIN)
    await check(`(() => {
      const visible = [...document.images].filter(i => {
        const r = i.getBoundingClientRect();
        return r.height > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
      });
      return visible.length > 0 && visible.every(i =>
        i.naturalWidth && new URL(i.src).origin === location.origin && Number(getComputedStyle(i).opacity) > 0.95);
    })()`, 'visible same-origin images');
  await delay(350);
  await c.shot(`${width}-${theme}`);
  await c.evaluate(`document.querySelector('[data-pw-tab="2"]').click()`);
  await check(
    `document.querySelectorAll('.lifelog-poster-pager')[2].querySelector('.lifelog-poster-cover')`,
    'list jump',
  );
  const pageSize = width === 390 ? 6 : 24;
  await check(
    `document.querySelectorAll('.lifelog-poster-cover').length===${pageSize}`,
    'visible page only',
  );
  const selector = `document.querySelectorAll('.lifelog-poster-pager')[2]`;
  const before = await c.evaluate(`${selector}.querySelector('a').href`);
  await c.evaluate(`${selector}.querySelector('button[data-index="${pageSize}"]').click()`);
  assert.notEqual(await c.evaluate(`${selector}.querySelector('a').href`), before);
  const result = await stats();
  console.log(width, theme, result);
  assert.equal(result.overflow, 0);
  assert.equal(result.failed, 0);
  assert.equal(result.posters, pageSize);
  assert.equal(result.review, 20);
  assert.ok(result.heat <= 378 && result.heat >= 365);
}
async function verifyEngineering(width, theme) {
  await navigate('工程',theme);
  const calendar = await c.evaluate(`(() => {
    const root = document.querySelector('.eng-calendar');
    const years = [...root.querySelectorAll('input[type=radio]')];
    if (!years.length) throw Error('No years');
    const checks = [];
    for (const button of [...years].reverse()) {
      button.click();
      const shown = root.querySelectorAll('[data-activity-year]:not([hidden])');
      const row = shown[0];
      const metrics = [...row.querySelectorAll('dd')].map(d=>parseInt(d.innerText,10));
      checks.push(shown.length === 1 && row.dataset.activityYear === button.value &&
        metrics.length === 3 && metrics.every(Number.isFinite) && metrics[0]>=metrics[1] && metrics[1]>=metrics[2]);
    }
    const scroller = root.querySelector('.lifelog-heat-scroll');
    const x = scroller.getBoundingClientRect();
    const cell = [...root.querySelectorAll('.lifelog-heat-cell')].at(-1);
    const rect = cell.getBoundingClientRect();
    checks.push(rect.left >= x.left - 1 && rect.right <= x.right + 1);
    cell.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,clientX:100,clientY:100}));
    const tooltip = document.querySelector('.lifelog-tip:not([hidden])')?.textContent;
    scroller.dispatchEvent(new PointerEvent('pointerleave'));
    return {ok:checks.every(Boolean),tooltip,years:years.length};
  })()`);
  assert.ok(calendar.ok);
  assert.match(calendar.tooltip,/^\d{4}-\d{2}-\d{2} · \d+$/);
  const result = await stats();
  assert.equal(result.failed,0);
  assert.equal(result.overflow,0);
  assert.ok(result.heat > 0 && result.heat <= 378);
  await delay(400);
  await c.shot(`engineering-${width}-${theme}`);
  console.log('engineering',width,theme,result.heat,calendar.years);
}
async function verifyHealth(width = 1440, theme = 'default') {
  await navigate('健康体育', theme);
  const first = await stats();
  assert.ok(first.heat >= 365 && first.heat <= 378);
  assert.equal(first.overflow, 0);
  assert.equal(first.failed, 0);
  await delay(350);
  await c.shot(`sports-${width}-${theme}`);
  for (const type of ['detail', 'line', 'stack']) {
    await c.evaluate(
      `document.querySelector('[data-type="${type}"]').scrollIntoView({block:'center'})`,
    );
    await check(`document.querySelector('[data-type="${type}"][data-ready] svg')`, type);
  }
  const result = await c.evaluate(
    `({activities:document.querySelectorAll('.lifelog-act-cell').length,paths:document.querySelectorAll('.lifelog-detail-stack path').length,hits:document.querySelectorAll('.lifelog-detail-hit').length,cursors:document.querySelectorAll('.lifelog-detail-cursor').length,columns:document.querySelectorAll('.lifelog-stack-hit').length})`,
  );
  console.log('sports', width, theme, result);
  assert.equal(result.activities, 30);
  assert.ok(result.paths > 0 && result.columns > 0);
  assert.equal(result.hits, 1);
  assert.equal(result.cursors, 1);
  assert.equal((await stats()).overflow, 0);
  await c.shot(`sports-training-${width}-${theme}`);
  if (width < 1000) {
    await c.evaluate(`(() => {
      const column = document.querySelector('.lifelog-act-wall').closest('.page-column');
      const index = [...document.querySelectorAll('.page-column')].indexOf(column);
      document.querySelector('.mobile-navigation-input[value="' + index + '"]').click();
      window.scrollTo({top: 0, behavior: 'instant'});
    })()`);
    await check(`(() => {
      const rect = document.querySelector('.lifelog-act-cell').getBoundingClientRect();
      return rect.width > 0 && rect.left >= 0 && rect.right <= innerWidth && rect.top < innerHeight;
    })()`, 'mobile activity column');
    await delay(450);
    await c.shot(`sports-activities-${width}-${theme}`);
    assert.equal((await stats()).failed, 0);
    return;
  }
  for (const selector of ['.lifelog-line-svg', '.lifelog-detail-hit']) {
    await c.evaluate(
      `document.querySelector('${selector}').scrollIntoView({block:'center',behavior:'instant'})`,
    );
    await delay(250);
    const { x, y, hit } = await c.evaluate(
      `(()=>{const el=document.querySelector('${selector}');const r=el.getBoundingClientRect();const x=r.x+r.width*.45,y=r.y+r.height/2;return{x,y,hit:document.elementFromPoint(x,y)?.getAttribute('class')}})()`,
    );
    console.log('hover', selector, { x, y, hit });
    await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 2, y: 2 });
    await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    await check(
      `document.querySelector('.lifelog-tip:not([hidden])')?.textContent.length>0`,
      `${selector} tooltip`,
    );
  }
  assert.equal((await stats()).failed, 0);
}
try {
  await c.open();
  await c.send('Network.enable');
  if (process.env.GLANCE_COVER_PROXY === '1') {
    // Optional proxy for local networks where Chromium cannot fetch the public bucket directly.
    await c.send('Fetch.enable', {
      patterns: [{ urlPattern: 'https://*.neon.tech/lifelog-covers/*' }],
    });
    const cache = new Map();
    c.hooks.request.push(async ({ requestId, request }) => {
      try {
        const url = new URL(request.url);
        if (
          !url.hostname.endsWith('.neon.tech') ||
          !/^\/lifelog-covers\/[a-z]+\/\d+\.jpg$/.test(url.pathname)
        )
          throw Error();
        if (!cache.has(url.href))
          cache.set(
            url.href,
            fetch(url, { signal: AbortSignal.timeout(12000), redirect: 'error' }).then(
              async (r) => {
                if (!r.ok) throw Error();
                return Buffer.from(await r.arrayBuffer()).toString('base64');
              },
            ),
          );
        const body = await cache.get(url.href);
        await c.send('Fetch.fulfillRequest', {
          requestId,
          responseCode: 200,
          responseHeaders: [{ name: 'Content-Type', value: 'image/jpeg' }],
          body,
        });
      } catch {
        await c.send('Fetch.failRequest', { requestId, errorReason: 'Failed' }).catch(() => {});
      }
    });
  }
  if (local) {
    await c.viewport(1440, 960, false);
    await verifyHealth();
  } else {
    for (const path of [
      '/api/pages/health-local/content/',
      '/assets/visuals/private/detail.mjs',
      '/assets/local.css',
    ])
      assert.equal((await fetch(origin + path)).status, 404);
    for (const [w, h] of [
      [390, 844],
      [1440, 960],
    ]) {
      await c.viewport(w, h, w === 390);
      for (const theme of ['default', 'default-light']) {
        await verifyMedia(w, theme);
        await verifyHealth(w, theme);
        await verifyEngineering(w, theme);
      }
    }
  }
  assert.equal(c.errors.length, 0, 'browser errors');
} catch (e) {
  console.error('Browser check failed:', e.message, await stats().catch(() => null));
  process.exitCode = 1;
} finally {
  await c.close();
}
