function node(tag,cls,text) {
  const el=document.createElement(tag);el.className=cls;if(text!=null)el.textContent=text;return el;
}
export function model(done,total){
  if(![done,total].every(n=>Number.isFinite(n)&&n>=0)||done>total)throw Error('coverage');
  return total ? done/total : null;
}
export function mount(root,[labels,done,totals]){
  labels.forEach((label,i)=>{
    const rate=model(done[i],totals[i]);
    const box=node('div','ll-coverage'),bar=node('progress','');
    bar.max=1;bar.value=rate??0;bar.setAttribute('aria-label',label);
    box.append(node('span','size-h5',label+' · '+done[i]+' / '+totals[i]),node('strong','size-h2 color-highlight',rate===null?'—':+(100*rate).toFixed(1)+'%'));
    if(rate!==null)box.append(bar);root.append(box);
  });
}
