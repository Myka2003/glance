function node(tag,cls,text) {
  const el=document.createElement(tag);el.className=cls;if(text!=null)el.textContent=text;return el;
}
function entry(href,cls,text){
  const safe=typeof href==='string' && /^\?[^#\s]+$/.test(href);
  const n=node(safe?'a':'span',cls,text);if(safe)n.href=href;return n;
}
export function model(days){
  const ym=days[0].slice(0,7),indexes=new Map();
  if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(ym))throw Error('month');
  days.forEach((d,i)=>{
    if(!d.startsWith(ym+'-')||new Date(d+'T00:00:00Z').toISOString().slice(0,10)!==d||indexes.has(d))throw Error('day');
    indexes.set(d,i);
  });
  const t=new Date(ym+'-01T00:00:00Z');
  const cells=Array((t.getUTCDay()+6)%7).fill(null);
  t.setUTCMonth(t.getUTCMonth()+1,0);
  for(let day=1;day<=t.getUTCDate();day++){
    const iso=ym+'-'+String(day).padStart(2,'0');cells.push({day,iso,i:indexes.get(iso)});
  }
  return cells;
}
export function mount(root,[dates,counts,links=[]]){
  const grid=node('div','ll-month');
  for(const label of '一二三四五六日')grid.append(node('span','size-h6 color-subdue',label));
  for(const cell of model(dates)){
    if(!cell){grid.append(node('span',''));continue;}
    const {day,iso,i}=cell,n=counts[i]??0;
    if(!Number.isSafeInteger(n)||n<0)throw Error('count');
    const box=entry(n&&links[i],'ll-day size-h5',day);
    box.setAttribute('aria-label',iso+' · '+n+' 条');
    if(n)box.append(node('span','size-h6 color-highlight',n));grid.append(box);
  }
  root.append(grid);
}
