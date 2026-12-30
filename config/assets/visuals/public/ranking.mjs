const local = s => typeof s === 'string' && /^\?[^\s#]*$/.test(s) ? s : '';
function span(cls,text) {
  const n=document.createElement('span'); n.className=cls; n.textContent=text; return n;
}

// Order is authoritative: never reinterpret the display values as sortable scores.
export function ordered([labels,values,notes=[],links=[]],limit=labels.length) {
  return labels.slice(0,limit).map((label,i)=>({
    label,value:String(values[i]??'—'),note:notes[i]??'',href:local(links[i])
  }));
}
export function mount(root,cols) {
  const ol=document.createElement('ol');ol.className='ll-ranking';
  const limit=Number(root.dataset.limit);
  const rows=ordered(cols,Number.isSafeInteger(limit)&&limit>0?limit:undefined);
  rows.forEach(({label,value,note,href},i)=>{
    const li=document.createElement('li');
    const row=document.createElement(href?'a':'span');row.className='ll-rank-row';
    if(href)row.href=href;
    const pos=span('ll-rank-pos size-h6 color-subdue',String(i+1).padStart(2,'0'));
    pos.setAttribute('aria-hidden','true');
    const title=span('ll-rank-name size-h3 color-highlight',label);title.title=label;
    row.append(pos,title);
    if(note)row.append(span('ll-rank-note size-h6 color-subdue',note));
    row.append(span('ll-rank-value size-h5 color-base',value));
    li.append(row);ol.append(li);
  });
  root.append(ol);
}
