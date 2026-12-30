function node(tag,cls,text) {
  const el=document.createElement(tag);el.className=cls;if(text!=null)el.textContent=text;return el;
}
function entry(href,cls,text){
  const safe=typeof href==='string' && /^\?[^#\s]+$/.test(href);
  const n=node(safe?'a':'span',cls,text);if(safe)n.href=href;return n;
}
// Split the longest edge near half the remaining weight. Rectangles partition a 100×100 plane.
export function model(values){
  if(values.some(n=>!Number.isFinite(n)||n<0))throw Error('area');
  const result=[];
  function split(rows,x,y,w,h){
    if(!rows.length)return;
    if(rows.length===1){result.push({i:rows[0].i,x,y,w,h});return;}
    const total=rows.reduce((sum,r)=>sum+r.n,0);let first=rows[0].n,k=1;
    while(k<rows.length-1&&first+rows[k].n/2<=total/2)first+=rows[k++].n;
    const cut=first/total;
    if(w>=h){split(rows.slice(0,k),x,y,w*cut,h);split(rows.slice(k),x+w*cut,y,w*(1-cut),h);}
    else {split(rows.slice(0,k),x,y,w,h*cut);split(rows.slice(k),x,y+h*cut,w,h*(1-cut));}
  }
  split(values.map((n,i)=>({i,n})).filter(r=>r.n).sort((a,b)=>b.n-a.n),0,0,100,100);
  return result;
}
export function mount(root,[labels,weights,links=[],colors=[]]){
  const plot=node('div','ll-map'),key=node('div','ll-map-key');
  const tone=i=>'var(--lifelog-s'+(Number.isInteger(colors[i])&&colors[i]>=0&&colors[i]<8?colors[i]:i%8)+')';
  const text=i=>labels[i]+' · '+weights[i];
  for(const {i,x,y,w,h} of model(weights)){
    const tile=entry(links[i],'ll-map-cell size-h5 color-highlight',w>=24&&h>=19?text(i):'');
    tile.title=text(i);tile.setAttribute('aria-hidden','true');tile.tabIndex=-1;
    Object.assign(tile.style,{left:x+'%',top:y+'%',width:w+'%',height:h+'%'});tile.style.setProperty('--tile',tone(i));plot.append(tile);
  }
  labels.forEach((s,i)=>{const item=entry(links[i],'size-h5',text(i));item.style.setProperty('--tile',tone(i));key.append(item)});
  root.append(plot,key);
}
