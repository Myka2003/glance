function node(tag,cls,text) {
  const el=document.createElement(tag);el.className=cls;if(text!=null)el.textContent=text;return el;
}
export function model(current,prior){
  if(![current,prior].every(n=>Number.isFinite(n)&&n>=0))throw Error('values');
  if(current===prior)return '持平';
  if(!prior)return '无基数';
  return (current>prior?'+':'')+Number(((current-prior)*100/prior).toFixed(1))+'%';
}
export function mount(root,[labels,values,old,notes]){
  labels.forEach((label,i)=>{
    const n=values[i],p=old[i],ratio=model(n,p),line=node('div','ll-compare');
    line.append(node('span','size-h5 color-base',label),node('span','size-h1 color-highlight',n),node('span','size-h5 color-base',notes[i]+' · '+p),node('span','size-h4 color-highlight',ratio));root.append(line);
  });
}
