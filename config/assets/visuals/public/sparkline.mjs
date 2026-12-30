function node(tag,cls,text) {
  const el=document.createElement(tag);el.className=cls;if(text!=null)el.textContent=text;return el;
}
function entry(href,cls,text){
  const safe=typeof href==='string' && /^\?[^#\s]+$/.test(href);
  const n=node(safe?'a':'span',cls,text);if(safe)n.href=href;return n;
}
export function model(values){
  if(values.some(n=>!Number.isFinite(n)||n<0))throw Error('invalid series');
  const max=values.reduce((a,b)=>Math.max(a,b),0)||1;
  return values.map(n=>n/max);
}
export function mount(root,[labels,values,links=[]],{svg,tip,signal}){
  const box=node('div','ll-spark'),ticks=node('div','ll-spark-axis'),show=tip();
  const plot=svg(box,'svg',{viewBox:'0 0 480 76',preserveAspectRatio:'none','aria-hidden':'true'});
  const step=480/labels.length;
  const points=model(values).map((fraction,i)=>[(i+.5)*step,72-fraction*67]);
  svg(plot,'polyline',{points:points.join(' '),stroke:'var(--lifelog-s1)','stroke-width':2,fill:'none','vector-effect':'non-scaling-stroke'});
  const targets=node('div','ll-spark-hits');
  points.forEach(([cx,cy],i)=>{
    svg(plot,'circle',{cx,cy,r:2.8,fill:'var(--lifelog-s1)'});
    const item=entry(links[i],'',''),text=labels[i]+' · '+values[i];
    item.setAttribute('aria-label',text);if(!item.href)item.tabIndex=0;
    item.addEventListener('pointerenter',e=>show(e,text),{signal});
    item.addEventListener('focus',()=>{const r=item.getBoundingClientRect();show({clientX:r.left+r.width/2,clientY:r.top},text);},{signal});
    item.addEventListener('blur',()=>show(),{signal});targets.append(item);
  });
  ticks.append(node('span','size-h6',labels[0]),node('span','size-h6',labels.at(-1)));
  box.append(targets);root.append(box,ticks);
}
