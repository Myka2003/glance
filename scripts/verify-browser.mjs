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
const stats = () => c.evaluate('({overflow:document.documentElement.scrollWidth-innerWidth,failed:document.querySelectorAll("[data-error],.widget-error").length,heat:document.querySelectorAll(".lifelog-heat-cell").length,tiles:document.querySelectorAll(".arc-tile").length})');
async function navigate(page, theme) {
  await c.send('Network.setCookie', { url: origin, name: 'theme', value: theme });
  await c.navigate(`${origin}/${page}`);
  await check(
    `document.querySelector('.lifelog-heat-cell') && document.documentElement.dataset.scheme==='${theme === 'default' ? 'dark' : 'light'}'`,
    'heatmap',
  );
}
async function verifyEngineering(width, theme) {
  await navigate('工程',theme);
  const calendar = await c.evaluate(`(() => {
    const root = document.querySelector('lifelog-visual[data-type=heatmap]');
    const years = [...root.querySelectorAll('input[type=radio]')];
    if (!years.length) throw Error('No years');
    const checks = [];
    for (const button of [...years].reverse()) {
      button.click();
      checks.push(button.checked && !!root.querySelector('.lifelog-heat-cell'));
    }
    checks.push(!document.querySelector('engineering-calendar,.eng-stats,[data-activity-year]') &&
      !!root.closest('.head-widgets') && !root.closest('.widget-content').querySelector('dl,section,[data-type=metric]'));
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
const click=async selector=>c.evaluate('document.querySelector('+JSON.stringify(selector)+').click()');
async function hoverChart(){
  for (const selector of ['.lifelog-detail-hit']) {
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

async function verifyInsights(page) {
  await check('document.querySelector(".ll-share-item") && document.querySelector(".ll-number,.ll-rank-row")','summary');
  const summary=await c.evaluate(`(()=>{
    const all=selector=>[...document.querySelectorAll(selector)];
    const n=el=>Number(el.firstChild.textContent.replaceAll(',',''));
    const rows=all('.ll-share-item'),values=all('.ll-share-count').map(n);
    const total=values.reduce((a,b)=>a+b,0);
    const metrics=all('.ll-number').map(n);
    const valid=rows.every((a,i)=>{
      const pct=a.querySelector('.ll-share-pct').textContent.replace(/[<>%]/g,'');
      return a.search.includes('library=1')&&Math.abs(Number(pct)-100*values[i]/total)<=0.101;
    });
    const ring=document.querySelector('.ll-center');
    const shown=ring?n(ring.firstChild):metrics[0];
    rows[0].focus({preventScroll:true});
    const focused=rows[0].hasAttribute('data-active')&&(!ring||ring.textContent.includes(rows[0].querySelector('.ll-share-label').textContent));
    rows[0].blur();
    return {total,shown,valid,focused,rows:rows.length,first:values[0],metrics,ranking:all('.ll-rank-row').length};
  })()`);
  assert.equal(summary.total,summary.shown);
  assert.ok(summary.valid && summary.focused && summary.total>0);
  assert.ok(page==='工程'?summary.ranking>0:summary.metrics.length>0);
  for(const [selector,expected] of [['.ll-share-item',summary.first],...(page==='文娱'?[['a.ll-metric:nth-child(2)',summary.metrics[1]]]:[])]) {
    await click(selector);
    await check('document.querySelector(".arc-status") && location.search.includes("library=1")','drill-down');
    assert.equal(await c.evaluate('parseInt(document.querySelector(".arc-status").textContent,10)'),expected);
    assert.ok(await c.evaluate('document.querySelector(".insights").offsetHeight===0'));
    await c.evaluate('history.back()');await check('document.querySelector(".arc-preview") && document.querySelector(".insights").offsetHeight','return from summary');
  }
  if(page==='工程'){
    await click('.ll-rank-row');await check('document.querySelector("dialog[open] .arc-article")','ordered item');
    await click('dialog .arc-button');await check('!document.querySelector("dialog[open]")','close ranked item');
  }
  console.log('summary',page,summary.total,summary.rows);
}
async function verifyLibrary(w,theme){
  await navigate('文娱',theme);
  await check('document.querySelector(".arc-all-lists")','directory link');
  const n=await c.evaluate('Number(document.querySelector(".arc-all-lists").textContent.match(/[0-9]+/)[0])');
  await click('.arc-all-lists');
  await check('document.querySelector(".arc-directory .arc-group-card")','directory');
  const result=await c.evaluate('({count:document.querySelectorAll(".arc-group-card").length,shown:parseInt(document.querySelector(".arc-status").innerText),preview:!!document.querySelector(".arc-preview")})');
  assert.equal(result.count,Math.min(n,12));assert.equal(result.shown,n);assert.equal(result.preview,false);
  await delay(350);await c.shot('lists-'+w+'-'+theme);
  await c.evaluate('(()=>{let i=document.querySelector(".arc-tools input");i.value=document.querySelector(".arc-group-card h3").innerText;i.dispatchEvent(new Event("input"))})()');
  const previous=await c.evaluate('location.href');await click('.arc-group-card');
  await check('document.querySelector(".arc-up") && document.querySelector(".arc-tile")?.innerText.includes("#1")','list rank order');
  await click('.arc-tile');await check('document.querySelector("dialog[open] .arc-article")','list detail');
  await click('dialog .arc-button');await check('!document.querySelector("dialog[open]")','back from list item');
  await click('.arc-up');await check('document.querySelector(".arc-group-card")','return to directory');
  assert.equal(await c.evaluate('location.href'),previous);
  await c.send('Page.reload',{ignoreCache:true});await delay(450);await check('document.querySelector(".arc-tools input")?.value && document.querySelector(".arc-group-card")','directory deep link');
  await click('.arc-subnav a[href*=stats]');await check('document.querySelector(".ll-bin") && document.querySelector(".ll-compare") && document.querySelector(".ll-spark") && document.querySelector(".ll-map")','stats');
  await c.evaluate('document.querySelector(".arc-analysis-panel:last-child").scrollIntoView({block:"center",behavior:"instant"})');
  await check('document.querySelector(".ll-coverage")','coverage');await c.evaluate('window.scrollTo({top:0,behavior:"instant"})');await delay(160);await c.shot('statistics-'+w+'-'+theme);
  await click('.ll-spark-hits a:last-child');await check('document.querySelector(".ll-day[href]")','month');
  await c.shot('calendar-'+w+'-'+theme);await click('.ll-day[href]');await check('location.search.includes("day=") && document.querySelector(".arc-stream .ll-event")','day');
  await click('.ll-event');await check('document.querySelector("dialog[open] .arc-article")','timeline detail');
  await click('dialog .arc-button');await check('!document.querySelector("dialog[open]")','close timeline detail');
  await click('.arc-subnav a[href*=timeline]');await check('!location.search.includes("day=") && document.querySelector(".arc-stream .ll-event")','timeline');
  await c.shot('timeline-'+w+'-'+theme);
  const end=await stats();assert.equal(end.failed+end.overflow,0);console.log('library',w,theme,n);
}
async function verify(page,w,theme){
  if(page==='工程')await verifyEngineering(w,theme);else await navigate(page,theme);
  await check('document.querySelector(".arc-tile") && document.querySelector(".lifelog-heat-cell")','preview');
  const box=await c.evaluate('document.querySelector(".page-columns").getBoundingClientRect().width');
  assert.ok(Math.abs(box-(w===390?358:1200))<=1);
  const initial=await stats();assert.equal(initial.failed+initial.overflow,0);assert.ok(initial.tiles>0 && initial.tiles<=8);
  if(page==='文娱') {
    await check('[...document.querySelectorAll(".arc-review img,.arc-strip img")].every(i=>i.naturalWidth && i.src.startsWith(location.origin+"/assets/covers/") && Number(getComputedStyle(i).opacity)>.99)','loaded same-origin covers');
    assert.equal(await c.evaluate('document.querySelectorAll(".arc-review").length'),3);
  }
  if(page==='健康体育')await check('document.querySelector(".lifelog-stack-hit") && document.querySelector(".lifelog-line-svg")','charts');
  await delay(400);await c.shot(page+'-'+w+'-'+theme);
  await verifyInsights(page);
  if(page==='文娱'){
    await click('.arc-list');await check('document.querySelector("[data-library] .arc-tile") && location.search.includes("list=")','rank filter');
    assert.ok(await c.evaluate('document.querySelectorAll(".arc-tile").length<=10 && document.querySelector(".arc-tile").textContent.includes("#1")'));
    await c.evaluate('history.back()');await check('document.querySelector(".arc-review")','back to preview');
  }
  await click('.arc-preview .arc-heading a');await check('document.querySelector(".arc-tools input")','library');
  if(page==='文娱'){
    await click('.arc-pages a:last-child');await check('location.search.includes("page=2")','pagination');
    await c.evaluate('window.scrollTo({top:340,behavior:"instant"})');await delay(100);
  }
  if(page==='工程'){
    await click('.arc-tabs a:last-child');await check('location.search.includes("kind=repository")','repo selection');
  }
  await delay(300);await c.shot(page+'-library-'+w+'-'+theme);
  const before=await c.evaluate('[location.href,scrollY,document.querySelector(".arc-tile").href]');
  await click('.arc-tile');await check('document.querySelector("dialog[open] .arc-article")','detail');
  assert.equal(await c.evaluate('location.href'),before[2]);
  if(page==='文娱')await check('document.querySelector(".arc-note") && document.querySelector(".arc-article img")?.naturalWidth','media detail');
  if(page==='健康体育'){
    await check('document.querySelector("dialog .lifelog-detail-hit")','detail chart');
    if(w>1000)await hoverChart();
  }
  if(page==='工程')assert.ok(await c.evaluate('document.querySelector(".arc-external").href.startsWith("https://github.com/Myka2003/")'));
  await delay(300);await c.shot(page+'-detail-'+w+'-'+theme);
  assert.ok(await c.evaluate('document.querySelector("dialog").scrollWidth<=document.querySelector("dialog").clientWidth+1'));
  await click('dialog .arc-button');await check('!document.querySelector("dialog[open]")','close');await delay(140);
  assert.equal(await c.evaluate('location.href'),before[0]);
  assert.ok(Math.abs(await c.evaluate('scrollY')-before[1])<3);
  await c.evaluate('history.forward()');await check('document.querySelector("dialog[open] .arc-article")','forward');
  if(w===1440&&theme==='default'){
    await c.send('Page.reload',{ignoreCache:true});await delay(400);await check('document.querySelector("dialog[open] .arc-article")','deep link');
  }
  await click('dialog .arc-button');await check('document.querySelector(".arc-tools input")&&!document.querySelector("dialog[open]")','return');
  await c.evaluate('(()=>{const el=document.querySelector(".arc-tools input");el.value="xyzinvalid-noresults";el.dispatchEvent(new Event("input"))})()');
  await check('document.querySelector(".arc-results .arc-blank")','empty filter');
  const end=await stats();assert.equal(end.failed,0);assert.equal(end.overflow,0);console.log(page,w,theme,initial);
}
try {
  await c.open();await c.send('Network.enable');
  await c.send('Emulation.setFocusEmulationEnabled',{enabled:true});
  for(const path of ['/api/pages/health-local/content/','/assets/visuals/private/detail.mjs','/assets/local.css','/archive/v1/media/42','/archive/v1/sport/index?sql=test'])assert.equal((await fetch(origin+path)).status,404);
  for(const w of [390,1440]){
    await c.viewport(w,w===390?844:1080,w===390);
    for(const theme of ['default','default-light']){
      await verifyLibrary(w,theme);
      for(const page of ['文娱','健康体育','工程'])await verify(page,w,theme);
    }
  }
  assert.equal(c.errors.length,0,'browser errors');
}catch(e){console.error('Browser check failed:',e.message,await stats().catch(()=>null));process.exitCode=1;}finally{await c.close()}
