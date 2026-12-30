const count = new Intl.NumberFormat('zh-CN',{maximumFractionDigits:3});
const rate = new Intl.NumberFormat('zh-CN',{style:'percent',maximumFractionDigits:1});
const local = s => typeof s === 'string' && /^\?[^\s#]*$/.test(s) ? s : '';
function span(cls,text) {
  const n=document.createElement('span'); n.className=cls; n.textContent=text; return n;
}

export function shares([labels,values,links=[],colors=[]]) {
  if (labels.length!==values.length || new Set(labels).size!==labels.length ||
      labels.some(s=>typeof s!=='string'||!s.trim()) || values.some(n=>!Number.isFinite(n)||n<0))
    throw Error('expected unique categories and non-negative weights');
  const total=values.reduce((a,b)=>a+b,0);
  if(!Number.isFinite(total))throw Error('invalid sum');
  const rows=labels.map((label,i)=>{
    const value=values[i], share=total?value/total:0;
    const percent=!total?'—':share>0&&share<0.001?'<0.1%':share<1&&share>0.999?'>99.9%':rate.format(share);
    const c=colors[i],color=Number.isInteger(c)&&c>=0&&c<8?c:i%8;
    return {label,value,share,percent,href:local(links[i]),color};
  });
  return {total,rows};
}

export function mount(root,cols,{svg,signal}) {
  const {total,rows}=shares(cols),ring=root.dataset.shape==='ring';
  const box=document.createElement('div');box.className='ll-share '+(ring?'ll-ring':'ll-strip');
  const plot=document.createElement('div');plot.className='ll-share-plot';plot.setAttribute('aria-hidden','true');
  const chart=svg(plot,'svg',{viewBox:ring?'0 0 100 100':'0 0 100 10',preserveAspectRatio:ring?'xMidYMid meet':'none'});
  const key=document.createElement('div');key.className='ll-share-key';
  const main=span('size-h1 color-highlight',''),sub=span('size-h6 color-base','');
  if(ring){const text=span('ll-center','');text.append(main,sub);plot.append(text);}
  const targets=[],parts=[];
  let offset=0;
  rows.forEach(({label,value,share,percent,color,href},i)=>{
    const tone='var(--lifelog-s'+color+')';
    const item=document.createElement(href?'a':'div');item.className='ll-share-item';
    if(href)item.href=href;else item.tabIndex=0;
    item.style.setProperty('--share-color',tone);
    item.dataset.index=i;
    item.append(span('ll-share-label size-h5 color-base',label),span('ll-share-count size-h4 color-highlight',count.format(value)),span('ll-share-pct size-h6 color-base',percent));
    key.append(item);targets.push(item);
    if(!share)return;
    const length=share*100;
    // Symmetric seams, bounded by the arc size so a small but real category never disappears.
    const gap=share===1?0:Math.min(0.46,length*0.12);
    const attrs=ring?{
      cx:50,cy:50,r:43,'stroke-width':10,fill:'none',stroke:tone,pathLength:100,
      'stroke-dasharray':(length-gap)+' 100','stroke-dashoffset':-offset-gap/2,transform:'rotate(-90 50 50)'
    }:{x:offset+gap/2,y:0,width:length-gap,height:10,fill:tone};
    parts[i]=svg(chart,ring?'circle':'rect',{...attrs,'data-index':i,class:href?'ll-share-link':''});
    offset+=length;
  });
  let active;
  function focus(i){
    if(i===active)return;
    active=i;
    targets.forEach((el,j)=>{
      el.toggleAttribute('data-active',j===i);
      parts[j]?.toggleAttribute('data-faint',i>=0&&i!==j);
    });
    if(ring){main.textContent=rows[i]?.percent||count.format(total);sub.textContent=rows[i]?.label||root.dataset.center||'合计';}
  }
  focus(-1);
  function indexOf(n){const el=n?.closest?.('[data-index]');return el&&box.contains(el)?Number(el.dataset.index):-1;}
  for(const type of ['focusin','pointerover'])box.addEventListener(type,e=>focus(indexOf(e.target)),{signal});
  box.addEventListener('focusout',e=>focus(indexOf(e.relatedTarget)),{signal});
  box.addEventListener('pointerleave',()=>focus(indexOf(document.activeElement)),{signal});
  chart.addEventListener('click',e=>{const n=targets[indexOf(e.target)];if(n?.href)n.click()},{signal});
  box.append(plot,key);root.append(box);
}
