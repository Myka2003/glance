// Public projection only. No database IDs, tokens or external requests.
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const keys=['library','kind','year','sort','q','page','list','reviews','item','events','language'];
export function readRoute(search){
  const p=new URLSearchParams(search),id=k=>uuid.test(p.get(k))?p.get(k):'',str=k=>(p.get(k)||'').slice(0,96);
  return {library:p.has('library'),kind:str('kind'),year:str('year'),sort:str('sort'),q:str('q'),language:str('language'),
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
function highlights(spec,s){
  const layout=el('div','arc-highlights');
  for(const group of spec.highlights){
    const {mode,label,rows}=group;
    const action=mode==='reviews'?link({library:true,reviews:true},'arc-more size-h6','全部评价 →'):null;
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
    }else body.append(muted('这次运动没有可用的时序曲线。'));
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
    const a=e.target.closest('a[data-arc], [data-collection-links] a[href^="?"]');
    if(!a||e.button!==0||e.metaKey||e.ctrlKey||e.altKey||e.shiftKey)return;
    e.preventDefault();const next=readRoute(a.search);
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
      const a=link({...s,item:'',kind:t.id,language:'',list:'',page:1},'size-h4',t.label);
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
  function library(s,data){
    const title=data.groups.find(g=>g.id===s.list)?.title|| (s.reviews?'全部评价':s.language||spec.title);
    const head=section(title,link({},'arc-more size-h5','← 返回总览'));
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
      if(data.groups.length)tools.append(select('列表',[['','所有列表'],...data.groups.map(g=>[g.id,g.title])],s.list,v=>change({list:v,kind:'',sort:''})));
    }
    tools.append(link({library:true},'arc-more size-h5','重置'));
    main.replaceChildren(head,tabs(s,s.kind,true),tools,results);
    const paint=()=>{
      const rows=filter(data.items,s),size=24,pages=Math.max(1,Math.ceil(rows.length/size)),page=Math.min(pages,s.page);
      const line=el('div','arc-status size-h6 color-subdue',rows.length+' 条 · 第 '+page+' / '+pages+' 页');
      line.setAttribute('role','status');
      results.replaceChildren(line);
      if(!rows.length){results.append(el('p','arc-blank','没有匹配的记录'));return;}
      const prev=link({...s,page:page-1},'arc-button','上一页'),next=link({...s,page:page+1},'arc-button','下一页');
      const jump=select('页码',Array.from({length:pages},(_,i)=>[i+1,'第 '+(i+1)+' 页']),page,p=>go({...s,page:Number(p)}));
      results.append(wall(rows.slice((page-1)*size,page*size),style,s));
      if(pages>1)results.append(el('nav','arc-pages',page>1&&prev,jump,page<pages&&next));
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
      root.toggleAttribute('data-library',s.library);
      if(!s.library)preview(base);
      else {
        try{
          if(!cache)main.replaceChildren(muted('正在读取记录库…'));
          const data=await (cache??=get('index'));if(!valid())return;
          library(base,data);
        }catch{cache=null;if(valid())main.replaceChildren(link({},'arc-more','← 返回总览'),btn('加载失败，重试',()=>draw(null)));return;}
      }
      lastView=signature;
    }
    if(scroll!==null&&!s.item)requestAnimationFrame(()=>{if(valid())window.scrollTo({top:scroll,behavior:'instant'});});
  }
  draw(null);
}
