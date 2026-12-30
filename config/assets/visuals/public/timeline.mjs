function node(tag,cls,text) {
  const el=document.createElement(tag);el.className=cls;if(text!=null)el.textContent=text;return el;
}
function entry(href,cls,text){
  const safe=typeof href==='string' && /^\?[^#\s]+$/.test(href);
  const n=node(safe?'a':'span',cls,text);if(safe)n.href=href;return n;
}
export function model(days){
  return days.map((s,i)=>{if(!/^\d{4}-\d\d-\d\d$/.test(s))throw Error('day');return s!==days[i-1]});
}
export function mount(root,[days,titles,notes=[],links=[]]){
  let group;
  model(days).forEach((first,i)=>{
    if(first){group=node('section','ll-period');group.append(node('h3','size-h5 color-subdue',days[i]));root.append(group);}
    const row=entry(links[i],'ll-event');
    row.append(node('span','color-highlight',titles[i]),node('span','size-h6 color-base',notes[i]));group.append(row);
  });
}
