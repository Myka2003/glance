const formatter=new Intl.NumberFormat('zh-CN',{maximumFractionDigits:3});
const local = s => typeof s === 'string' && /^\?[^\s#]*$/.test(s) ? s : '';
function span(cls,text) {
  const n=document.createElement('span'); n.className=cls; n.textContent=text; return n;
}

export function numbers([labels,values,units=[],links=[]]) {
  return labels.map((label,i)=>{
    const n=values[i];
    if(n!==null && !Number.isFinite(n))throw Error('invalid number');
    return {label,number:n===null?'—':formatter.format(n),unit:units[i]||'',href:local(links[i])};
  });
}
export function mount(root,cols) {
  const group=document.createElement('div');group.className='ll-metrics';
  for(const {label,number,unit,href} of numbers(cols)) {
    const item=document.createElement(href?'a':'div');item.className='ll-metric';
    if(href)item.href=href;
    const value=span('ll-number size-h1 color-highlight',number);
    if(unit && number!=='—')value.append(span('size-h6 color-subdue',unit));
    item.append(span('size-h5 color-base',label),value);group.append(item);
  }
  root.append(group);
}
