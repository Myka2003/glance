function node(tag,cls,text) {
  const el=document.createElement(tag);el.className=cls;if(text!=null)el.textContent=text;return el;
}
export function model(values){
  if(values.some(n=>!Number.isFinite(n)||n<0))throw Error('invalid bin');
  const max=values.reduce((a,b)=>Math.max(a,b),1);
  return values.map(n=>100*n/max);
}
export function mount(root,[labels,counts]){
  const bins=node('div','ll-bins');
  model(counts).forEach((p,i)=>{
    const bar=node('i','');bar.style.height=p+'%';
    const track=node('div','');track.append(bar);const bin=node('div','ll-bin');
    bin.append(node('span','size-h5 color-highlight',counts[i]),track,node('span','size-h6',labels[i]));bins.append(bin);
  });root.append(bins);
}
