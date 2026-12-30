// Local integration only. Run with the Glance dev server and a public preload query instance.
import http from 'node:http';
const port = name => {
  const number=Number(process.env[name]);
  if(!Number.isInteger(number)||number<1024||number>65535)throw Error('Provide a high port: '+name);
  return number;
};
const listen=port('PREVIEW_PORT'),web=port('WEB_PORT'),query=port('QUERY_PORT');
if(new Set([listen,web,query]).size!==3)throw Error('Overlapping ports');
http.createServer((req,res)=>{
  const archive=req.url.startsWith('/archive/');
  if(!['localhost:'+listen,'127.0.0.1:'+listen].includes(req.headers.host)||!req.url.startsWith('/')||req.url.startsWith('//')||
     (archive && (req.method!=='GET'||!/^\/archive\/v1\/(media|sport|engineering)\/(index|[0-9a-f-]{36})$/.test(req.url)))){
    res.writeHead(404);return res.end();
  }
  const upstream=http.request({hostname:'127.0.0.1',port:archive?query:web,path:req.url,method:req.method,
    headers:archive?{}:{...req.headers,authorization:''}},response=>{res.writeHead(response.statusCode,response.headers);response.pipe(res)});
  upstream.on('error',()=>{if(!res.headersSent)res.writeHead(502);res.end()});req.pipe(upstream);
}).listen(listen,'127.0.0.1');
