// Public projection only. No database IDs, tokens or external requests.
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const keys=['library','view','month','day','kind','year','sort','q','page','list','reviews','item','events','language'];
export function readRoute(search){
  const p=new URLSearchParams(search),id=k=>uuid.test(p.get(k))?p.get(k):'',str=k=>(p.get(k)||'').slice(0,96);
  const view=['lists','timeline','calendar','stats'].includes(str('view'))?str('view'):'';
  const month=/^(19|20)\d{2}-(0[1-9]|1[0-2])$/.test(str('month'))?str('month'):'';
  const day=/^\d{4}-\d{2}-\d{2}$/.test(str('day'))?str('day'):'';
  return {library:p.has('library')||!!view||!!id('list'),view,month,day,kind:str('kind'),year:str('year'),sort:str('sort'),q:str('q'),language:str('language'),
    page:Math.min(99999,Math.max(1,parseInt(p.get('page'),10)||1)),item:id('item'),list:id('list'),reviews:p.has('reviews'),events:p.has('events')};
}
export function routeHref(state){
  const p=new URLSearchParams();
  for(const k of keys)if(state[k]&&!(k==='page'&&state[k]===1))p.set(k,state[k]===true?'1':state[k]);
  return '?'+p.toString();
}
export function safeLink(s){try{const u=new URL(s);if(u.protocol==='https:'&&!u.username&&!u.password)return u.href;}catch{}return null;}
const rank=(r,s)=>r.memberships?.find(([k])=>k===s.list)?.[1];
export function filter(items,s){
  const q=s.q?.trim().toLowerCase();
  let rows=items.filter(r=>(!s.kind||r.kind===s.kind)&&(!s.list||rank(r,s)!=null)&&(!s.reviews||r.reviewed)&&
    (!s.language||r.meta===s.language)&&(!q||[r.title,r.by,r.meta,r.label,r.blurb,r.day].join(' ').toLowerCase().includes(q)));
  if(s.events)rows=rows.flatMap(r=>(r.dates||[]).map((day,i)=>({...r,day,score:r.scores?.[i],visit:r.dates.length-i})));
  if(s.year)rows=rows.filter(r=>(r.visit?[r.day]:r.dates||[r.day]).some(d=>d?.startsWith(s.year)));
  if(s.sort==='title')rows.sort((a,b)=>a.title.localeCompare(b.title,'zh-CN'));
  else if(s.sort==='score')rows.sort((a,b)=>(b.score||0)-(a.score||0));
  else if(s.list&&!s.sort)rows.sort((a,b)=>rank(a,s)-rank(b,s));
  else if(s.events||s.sort==='old'||s.sort==='new')rows.sort((a,b)=>{
    if(!a.day||!b.day)return Number(!a.day)-Number(!b.day);
    return (s.sort==='old'?-1:1)*(b.day.localeCompare(a.day)||(a.pos||0)-(b.pos||0));
  });
  return rows;
}
function el(tag,cls='',...children){
  const n=document.createElement(tag);n.className=cls;
  for(const c of children)if(c!=null&&c!==false)n.append(c);
  return n;
}
function link(s,cls,...children){const a=el('a',cls,...children);a.href=routeHref(s);a.dataset.arc='';return a;}
function btn(text,fn){const n=el('button','arc-button',text);n.type='button';n.onclick=fn;return n;}
const muted=t=>el('span','size-h6 color-subdue',t);
const strong=t=>el('span','size-h3 color-highlight arc-text',t);
const compact=(...parts)=>parts.filter(Boolean).join(' · ');
const stars=n=>n?el('span','arc-stars size-h6','★ '+n):null;
function image(path){
  if(!/^\/assets\/covers\/[a-z]+\/\d+\.(jpg|png)$/.test(path))return el('span','arc-empty','—');
  const img=el('img');img.alt='';img.loading='lazy';img.decoding='async';img.onload=()=>img.classList.add('loaded');img.src=path;
  img.onerror=()=>img.replaceWith(el('span','arc-empty','—'));return img;
}
function graphic(r,style){
  const cover=el('div','arc-cover arc-'+style);
  if(style==='poster')cover.append(image(r.cover));
  if(style==='track'){
    if(/^M\d+,\d+(L\d+,\d+)+$/.test(r.sig)){
      const s=document.createElementNS('http://www.w3.org/2000/svg','svg'),p=document.createElementNS(s.namespaceURI,'path');
      s.setAttribute('viewBox','0 0 252 252');s.setAttribute('aria-hidden','true');p.setAttribute('d',r.sig);s.append(p);cover.append(s);
    } else cover.append(el('span','arc-glyph',r.kind.slice(0,1)),muted('无轨迹'));
  }
  if(style==='project'){
    // Decorative mark derived from the title, not a chart or a fabricated screenshot.
    let seed=1;for(const ch of r.title)seed=(seed*31+ch.codePointAt(0))>>>0;
    cover.style.setProperty('--arc-ink','var(--lifelog-s'+(seed%6)+')');
    const grid=el('span','arc-mark');grid.setAttribute('aria-hidden','true');
    for(let j=0;j<36;j++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;grid.append(el('i',seed>>>31?'ink':''));}
    cover.append(grid,el('span','arc-code',r.title));
  }
  return cover;
}
function tile(r,style,s){
  const a=link({...s,item:r.id},'arc-tile',graphic(r,style));
  const badge=s.list?rank(r,s):null;
  const caption=el('div','arc-caption',el('span','color-highlight arc-text',badge?'#'+badge+' '+r.title:r.title),stars(r.score));
  const meta=style==='poster'?compact(r.visit?'第 '+r.visit+' 次':'',r.day||'仅收藏'):style==='track'?r.meta:compact(r.day,r.meta);
  if(style==='track')caption.append(muted(r.day));
  a.append(caption,muted(meta));a.title=compact(r.title,meta,r.blurb);return a;
}
function wall(items,style,s){
  const box=el('div','arc-wall arc-wall-'+style);
  for(const r of items)box.append(tile(r,style,s));
  return box;
}
function section(title,action){return el('div','arc-heading',el('h2','size-h2 color-highlight',title),action);}
export function groupIndex(groups,items){
  const byId=new Map(groups.map(g=>[g.id,{...g,kinds:new Set(),labels:new Set(),words:[g.title]}]));
  for(const item of items)for(const [id] of item.memberships||[]){
    const g=byId.get(id);if(!g)continue;
    g.kinds.add(item.kind);g.labels.add(item.label);g.words.push(item.title,item.by);
  }
  return [...byId.values()].map(({words,kinds,labels,...g})=>({...g,kinds:[...kinds],labels:[...labels],search:words.join(' ').toLowerCase()}));
}
export function dated(items,style){
  const rows=style==='poster'?filter(items,{events:true}):items.filter(r=>style!=='project'||r.kind==='repository');
  return rows.filter(r=>/^\d{4}-\d{2}-\d{2}$/.test(r.day)).sort((a,b)=>b.day.localeCompare(a.day));
}
export function monthShift(month,n){
  const date=new Date(month+'-01T00:00:00Z');date.setUTCMonth(date.getUTCMonth()+n);return date.toISOString().slice(0,7);
}
function visual(type,columns){
  const node=el('lifelog-visual');Object.assign(node.dataset,{scope:'public',type,values:JSON.stringify(columns)});return node;
}
function listCard(g){
  const cover=el('div','arc-stack',...Array.from({length:5},(_,i)=>image(g.covers?.[i])));
  const name=el('h3','size-h2 color-highlight',g.title);
  const row=el('div','arc-caption',name,muted('→'));
  return link({library:true,list:g.id},'arc-group-card',cover,row,muted(compact(g.labels.join(' / '),g.total+' 部作品')));
}
function analyze(rows,style,focus){
  const box=el('div','arc-analysis');
  function panel(name,type,cols,sub=''){
    const block=el('section','arc-analysis-panel',section(name,sub?muted(sub):null),visual(type,cols));box.append(block);
  }
  const byMonth=new Map(),counts=new Map(),buckets=[0,0,0,0,0,0];let covered=0;
  for(const r of rows){
    const m=r.day.slice(0,7),label=style==='project'?r.meta:r.label;
    byMonth.set(m,(byMonth.get(m)||0)+1);
    const group=counts.get(label)||{n:0,kind:r.kind};group.n++;counts.set(label,group);
    if(style==='poster'){
      const score=Number.isInteger(r.score)&&r.score>0&&r.score<=5?r.score:0;
      buckets[score]++;if(score)covered++;
    }else if(style==='track'?r.sig:r.meta&&r.meta!=='未标注')covered++;
  }
  const months=Array.from({length:12},(_,i)=>monthShift(focus,i-11));
  const values=months.map(m=>byMonth.get(m)||0);
  panel('每月记录','sparkline',[months,values,months.map(month=>routeHref({library:true,view:'calendar',month}))],'近 12 个月');
  panel('月度对比','comparison',[[focus],[values.at(-1)],[values.at(-2)],[months.at(-2)]]);
  const groups=[...counts.entries()].sort((a,b)=>b[1].n-a[1].n);
  const paths=groups.map(([label,g])=>routeHref({library:true,kind:g.kind,events:style==='poster',language:style==='project'?label:''}));
  panel(style==='project'?'仓库主语言':'分类构成','treemap',[groups.map(([k])=>k),groups.map(([,g])=>g.n),paths],'全部有日期记录');
  if(style==='poster')panel('评分分布','histogram',[[1,2,3,4,5].map(i=>i+' 星').concat('未评'),buckets.slice(1).concat(buckets[0])],'按经历');
  const label={poster:'已评分的经历',track:'有轨迹签名的运动',project:'已标注主语言的仓库'}[style];
  panel('记录覆盖率','progress',[[label],[covered],[rows.length]]);
  return box;
}
function highlights(spec,s){
  const layout=el('div','arc-highlights');
  for(const group of spec.highlights){
    const {mode,label,rows}=group;
    const action=mode==='reviews'?link({library:true,reviews:true},'arc-more size-h6','全部评价 →'):
      mode==='lists'?link({library:true,view:'lists'},'arc-more arc-all-lists size-h6','全部列表 '+spec.groups.length+' →'):null;
    const box=el('section','arc-block',section(label,action));
    if(!rows.length)box.append(muted('暂无记录'));
    for(const r of rows){
      if(mode==='lists'){
        const strip=el('span','arc-strip',...r.covers.map(image));
        box.append(link({library:true,list:r.id},'arc-row arc-list',strip,strong(r.title),muted(r.total+' →')));
      } else if(mode==='bars'){
        const bar=el('i','arc-fill');bar.style.width=100*r[1]/rows[0][1]+'%';
        box.append(link({library:true,kind:'repository',language:r[0]},'arc-row arc-bar',strong(r[0]),el('span','arc-meter',bar),muted(r[1])));
      } else if(mode==='reviews'){
        const body=el('div','arc-copy',el('div','arc-caption',strong(r.title),stars(r.score),muted(r.day)),el('p','size-h5 color-base',r.blurb));
        box.append(link({...s,item:r.id},'arc-row arc-review',image(r.cover),body));
      } else box.append(link({...s,item:r.id},'arc-row',strong(r.title),muted(r.day)));
    }
    layout.append(box);
  }
  return layout;
}
function detail(r,style,s){
  const body=el('article','arc-article');
  const info=el('div','arc-copy',muted(compact(r.label,r.day,r.meta)),el('h2','color-highlight',r.title));
  if(r.subtitle&&r.subtitle!==r.title)info.append(el('p','color-base',r.subtitle));
  if(r.by||r.text)info.append(el('p','color-base',r.by||r.text));
  if(safeLink(r.url)){const a=el('a','arc-external size-h5',style==='poster'?'豆瓣 ↗':'GitHub ↗');a.href=safeLink(r.url);a.target='_blank';a.rel='noreferrer';info.append(a);}
  body.append(el('header','arc-feature',graphic(r,style),info));
  if(r.timeline){
    body.append(section(r.section,muted(r.timeline.length+' 次')));
    if(!r.timeline.length)body.append(muted('已收录在列表中，暂无个人记录'));
    for(const e of r.timeline)body.append(el('div','arc-note',el('div','arc-caption',strong(e.day),stars(e.score)),e.text?el('p','color-paragraph',e.text):muted('无文字评价')));
  }
  if(r.metrics?.length){
    const dl=el('dl','arc-metrics');
    for(const [label,value] of r.metrics)dl.append(el('div','',el('dt','size-h6 color-subdue',label),el('dd','size-h3 color-highlight',value)));
    body.append(dl);
  }
  if(r.series){
    if(r.series[0].length>1){
      const chart=el('lifelog-visual');Object.assign(chart.dataset,{scope:'public',type:'detail',values:JSON.stringify(r.series)});
      body.append(section('运动曲线',muted('相对时间 · 抽样')),chart);
    }else body.append(muted('这次运动的公开记录暂无采样曲线。'));
  }
  if(r.links?.length){
    body.append(section(r.timeline?'所属列表':r.section));
    for(const t of r.links)body.append(link(t.list?{library:true,list:t.list}:{...s,item:t.id},'arc-row',strong(t.title),muted(t.meta||'查看 →')));
  }
  return body;
}
function select(label,pairs,current,change){
  const input=el('select','arc-input');input.setAttribute('aria-label',label);
  for(const [value,text] of pairs){const o=el('option','',text);o.value=value;input.append(o);}
  input.value=current||'';input.onchange=()=>change(input.value);return input;
}

export function mount(root,[[domain],[spec]],{signal}) {
  const style=root.dataset.layout;
  if(!/^[a-z]+$/.test(domain)||!['poster','track','project'].includes(style))throw Error('layout');
  const main=el('div','arc-main'), popup=el('dialog','arc-dialog');
  popup.dataset.layout=style;
  popup.setAttribute('aria-label','条目详情');
  root.append(main,popup);
  const prev=history.scrollRestoration; history.scrollRestoration='manual';
  let cache,revision=0,lastView,returnTo;
  const get=async path=>{
    const res=await fetch('/archive/v1/'+domain+'/'+path,{signal:AbortSignal.any([signal,AbortSignal.timeout(12000)]),redirect:'error'});
    if(!res.ok)throw Error('unavailable');return res.json();
  };
  const state=()=>readRoute(location.search);
  function go(s,replace=false){
    const before=state();
    if(!replace) history.replaceState({...history.state,scroll:scrollY},'',location.href);
    const meta=replace?{...history.state}:{scroll:s.item?scrollY:0,from:!before.item&&!!s.item};
    if(!replace&&before.view==='lists'&&s.list)meta.directory=true;
    if(s.item&&before.item)meta.from=history.state?.from;
    history[replace?'replaceState':'pushState'](meta,'',routeHref(s));
    draw(!s.item&&!replace?0:null);
  }
  const close=()=>{if(history.state?.from)history.back();else go({...state(),item:''},true);};
  popup.addEventListener('cancel',e=>{e.preventDefault();close();},{signal});
  popup.addEventListener('click',e=>{if(e.target===popup)close();},{signal});
  // Optional sibling summary links share history with this collection. No global interception.
  const scope=root.closest('[data-collection-scope]')||root;
  scope.addEventListener('click',e=>{
    const a=e.target.closest('a[data-arc], [data-collection-links] a[href^="?"],.arc-main lifelog-visual a[href^="?"]');
    if(!a||e.button!==0||e.metaKey||e.ctrlKey||e.altKey||e.shiftKey)return;
    e.preventDefault();const next=readRoute(a.search);
    if(a.classList.contains('arc-up')&&history.state?.directory){history.back();return;}
    if(next.item&&!popup.open)returnTo=a;
    const samePreview=!next.item&&!popup.open&&!next.library&&!state().library;
    go(next,samePreview||(popup.open&&!!next.item));
  },{signal});
  window.addEventListener('popstate',()=>draw(history.state?.scroll??0),{signal});
  signal.addEventListener('abort',()=>{popup.close();history.scrollRestoration=prev;},{once:true});
  function tabs(s,active,library){
    const nav=el('nav','arc-tabs');nav.setAttribute('aria-label','分类');
    const all=(library&&!spec.tabs.some(t=>!t.id))?[{id:'',label:'全部'},...spec.tabs]:spec.tabs;
    for(const t of all){
      const a=link({...s,item:'',kind:t.id,language:'',page:1},'size-h4',t.label);
      if(t.id===active)a.setAttribute('aria-current','true');nav.append(a);
    }
    return nav;
  }
  function preview(s){
    const tab=spec.tabs.find(t=>t.id===s.kind)||spec.tabs[0];
    const title=section(spec.title,link({library:true},'arc-more size-h5','查看全部 '+spec.total+' →'));
    main.replaceChildren();
    if(spec.highlights.length)main.append(highlights(spec,s));
    const block=el('section','arc-block arc-preview',title);
    if(tab){
      block.append(tabs(s,tab.id,false));
      block.append(wall(tab.items,style,s));
      if(tab.total>tab.items.length)block.append(link({library:true,kind:tab.id},'arc-tail size-h5','浏览'+(tab.id?tab.label:'全部')+' · '+tab.total+' →'));
    }else block.append(muted('暂无记录'));
    main.append(block);
  }
  function paged(s,rows,size,unit,render){
    const pages=Math.max(1,Math.ceil(rows.length/size)),page=Math.min(pages,s.page);
    const box=el('div','arc-results'),count=el('div','arc-status size-h6 color-subdue',rows.length+' '+unit+(pages>1?' · 第 '+page+' / '+pages+' 页':''));
    count.setAttribute('role','status');box.append(count);
    if(!rows.length)box.append(el('p','arc-blank','没有匹配的'+(unit==='个列表'?'列表':'记录')));
    else box.append(render(rows.slice((page-1)*size,page*size)));
    if(pages>1){
      const jump=select('页码',Array.from({length:pages},(_,i)=>[i+1,'第 '+(i+1)+' 页']),page,p=>go({...s,page:Number(p)}));
      box.append(el('nav','arc-pages',page>1&&link({...s,page:page-1},'arc-button','上一页'),jump,page<pages&&link({...s,page:page+1},'arc-button','下一页')));
    }
    return box;
  }
  function directory(s,data){
    const groups=groupIndex(data.groups,data.items);
    const input=el('input','arc-input');input.type='search';input.placeholder='搜索列表或其中的作品';input.setAttribute('aria-label',input.placeholder);input.maxLength=96;input.value=s.q;
    const order=select('列表排序',[['','名称'],['size','作品最多']],s.sort,sort=>go({...s,page:1,sort},true));
    const body=el('div','arc-directory');
    function paint(){
      const q=s.q.trim().toLowerCase();
      const rows=groups.filter(g=>(!s.kind||g.kinds.includes(s.kind))&&g.search.includes(q));
      if(s.sort==='size')rows.sort((a,b)=>b.total-a.total);
      body.replaceChildren(paged(s,rows,12,'个列表',page=>el('div','arc-groups',...page.map(listCard))));
    }
    input.oninput=()=>{s.q=input.value;s.page=1;lastView=routeHref(s);history.replaceState({...history.state},'',lastView);paint();};
    const clear=link({library:true,view:'lists'},'arc-more size-h5','重置');
    main.append(tabs(s,s.kind,true),el('div','arc-tools',input,order,clear),body);paint();
  }
  function explore(s,data){
    const rows=dated(data.items,style);
    if(!rows.length){main.append(el('p','arc-blank','暂无带日期的记录'));return;}
    const latest=rows[0].day.slice(0,7),start=rows.at(-1).day.slice(0,7);
    const sub={poster:'按每次经历统计，不含仅收藏',track:'按运动场次统计',project:'按公开仓库创建日统计，不含项目'}[style];
    const note=el('p','arc-scope size-h5 color-base',sub+' · 最新记录 '+rows[0].day);
    if(s.view==='stats'){main.append(note,analyze(rows,style,latest));return;}
    function line(slice){
      return visual('timeline',[slice.map(r=>r.day),slice.map(r=>r.title),slice.map(r=>style==='poster'?compact(r.label,r.score?'★ '+r.score:''):r.meta),slice.map(r=>routeHref({...s,item:r.id}))]);
    }
    if(s.view==='timeline'){
      const list=s.day?rows.filter(r=>r.day===s.day):rows;
      if(s.day)main.append(section(s.day,link({library:true,view:'calendar',month:s.day.slice(0,7)},'arc-more','← 返回月历')));
      main.append(note,el('div','arc-stream',paged(s,list,24,'条',line)));return;
    }
    const month=s.month||latest,selected=rows.filter(r=>r.day.startsWith(month));
    const byDay=new Map();for(const r of selected)byDay.set(r.day,(byDay.get(r.day)||0)+1);
    const last=new Date(monthShift(month,1)+'-01T00:00:00Z');last.setUTCDate(0);
    const days=Array.from({length:last.getUTCDate()},(_,i)=>month+'-'+String(i+1).padStart(2,'0'));
    const previous=link({library:true,view:'calendar',month:monthShift(month,-1)},'arc-button','上月');
    const next=link({library:true,view:'calendar',month:monthShift(month,1)},'arc-button','下月');
    const months=[...new Set([month,...rows.map(r=>r.day.slice(0,7))])].sort().reverse();
    const picker=select('月份',months.map(m=>[m,m]),month,v=>go({library:true,view:'calendar',month:v}));
    main.append(note,el('div','arc-month-layout',el('section','arc-block',el('div','arc-tools',month>start&&previous,picker,month<latest&&next),
      visual('calendar',[days,days.map(d=>byDay.get(d)||0),days.map(day=>routeHref({library:true,view:'timeline',day}))])),
      el('section','arc-block',section('当月记录'),paged(s,selected,24,'条',line))));
  }
  function navigate(s,data){
    const collection=style==='poster';
    const group=collection&&s.list?data.groups.find(g=>g.id===s.list):null;
    const views=[['',collection?'作品库':'记录库']];
    if(collection)views.push(['lists','全部列表']);
    if(root.dataset.explore==='enabled')views.push(['timeline','时间线'],['calendar','月历'],['stats','统计']);
    const view=views.some(([k])=>k===s.view)?s.view:'';
    const nav=el('nav','arc-subnav');nav.setAttribute('aria-label','记录库浏览');
    for(const [k,label] of views){
      const a=link({library:true,view:k},'size-h4',label);
      if(k===(s.list?'lists':view))a.setAttribute('aria-current','page');nav.append(a);
    }
    const title=group?.title||(s.list?'列表不可用':view?views.find(([k])=>k===view)[1]:s.reviews?'全部评价':s.language||spec.title);
    const back=s.list?link({library:true,view:'lists'},'arc-more arc-up size-h5','← 全部列表'):link({},'arc-more size-h5','← 返回总览');
    const head=section(title,back);
    main.replaceChildren(head,nav);
    if(s.list&&!group){main.append(el('p','arc-blank','这个列表已撤下或不可用'));return;}
    if(s.list||!view)library(s,data);
    else if(view==='lists')directory(s,data);
    else explore(s,data);
  }
  function library(s,data){
    const tools=el('div','arc-tools');
    const search=el('input','arc-input');search.type='search';search.placeholder='搜索记录';search.setAttribute('aria-label','搜索记录');search.value=s.q;search.maxLength=96;
    const results=el('div','arc-results');
    const change=fields=>go({...s,...fields,item:'',page:1},true);
    const years=[...new Set(data.items.flatMap(i=>i.dates||[i.day]).filter(Boolean).map(d=>d.slice(0,4)))].sort().reverse();
    tools.append(search);
    if(years.length)tools.append(select('年份',[['','全部年份'],...years.map(y=>[y,y+' 年'])],s.year,y=>change({year:y})));
    const sorts=[['',s.list?'列表顺序':'默认顺序'],['new','最近优先'],['old','最早优先'],['title','名称']];
    if(style==='poster')sorts.push(['score','评分']);
    tools.append(select('排序',sorts,s.sort,sort=>change({sort})));
    if(style==='poster'){
      tools.append(select('浏览方式',[['','作品'],['events','经历'],['reviews','评价']],s.events?'events':s.reviews?'reviews':'',v=>change({events:v==='events',reviews:v==='reviews'})));
      if(data.groups.length)tools.append(select('列表',[['','不限制列表'],...data.groups.map(g=>[g.id,g.title])],s.list,v=>go({library:true,list:v})));
    }
    tools.append(link({library:true,list:s.list},'arc-more size-h5','重置'));
    main.append(tabs(s,s.kind,true),tools,results);
    const paint=()=>{
      const content=paged(s,filter(data.items,s),24,'条',slice=>wall(slice,style,s));
      results.replaceChildren(...content.childNodes);
    };
    search.oninput=()=>{
      s.q=search.value;s.page=1;
      history.replaceState({...history.state},'',routeHref(s));lastView=routeHref(s);paint();
    };
    paint();
  }
  async function draw(scroll){
    const s=state(),rev=++revision;
    const base={...s,item:''},signature=routeHref(base);
    const valid=()=>rev===revision&&!signal.aborted;
    if(!s.item&&popup.open){popup.close();returnTo?.focus({preventScroll:true});}
    if(s.item){
      const bar=el('div','arc-modal-bar',muted(spec.title),btn('关闭 ×',close));
      const box=el('div','arc-modal-body',muted('正在读取…'));
      popup.replaceChildren(el('div','arc-sheet',bar,box));
      if(!popup.open)popup.showModal();popup.scrollTop=0;
      get(s.item).then(r=>{if(valid())box.replaceChildren(detail(r,style,s));})
        .catch(()=>{if(valid())box.replaceChildren(el('p','arc-blank','条目已撤下或暂不可用'),btn('重试',()=>draw(null)));});
    }
    if(signature!==lastView){
      lastView=null;
      root.toggleAttribute('data-library',s.library);
      if(!s.library)preview(base);
      else {
        try{
          if(!cache)main.replaceChildren(muted('正在读取记录库…'));
          const data=await (cache??=get('index'));if(!valid())return;
          navigate(base,data);
        }catch{cache=null;if(valid())main.replaceChildren(link({},'arc-more','← 返回总览'),btn('加载失败，重试',()=>draw(null)));return;}
      }
      lastView=signature;
    }
    if(scroll!==null&&!s.item)requestAnimationFrame(()=>{if(valid())window.scrollTo({top:scroll,behavior:'instant'});});
  }
  draw(null);
}
