import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve,extname} from 'node:path';
import {publicFiles} from './build-pages.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
export async function handler(req,res){
  const path=new URL(req.url,'http://localhost').pathname;
  const relative=path.startsWith('/advent-calendar/')?path.slice('/advent-calendar/'.length):path.slice(1);
  const file=relative||'index.html';
  if(!['GET','HEAD'].includes(req.method)||!publicFiles.includes(file)){res.writeHead(404);res.end();return}
  try{const data=await readFile(resolve(root,file));res.writeHead(200,{'Content-Type':({'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.ttf':'font/ttf','.txt':'text/plain; charset=utf-8'})[extname(file)]||'application/octet-stream','Referrer-Policy':'no-referrer'});res.end(req.method==='HEAD'?undefined:data)}catch{res.writeHead(404);res.end()}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const port=Number(process.env.PORT||4174);http.createServer(handler).listen(port,'127.0.0.1',()=>console.log(`산타의 쿠폰북 미리보기: http://127.0.0.1:${port}/advent-calendar/`));
}
