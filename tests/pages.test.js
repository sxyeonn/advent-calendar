import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {publicFiles} from '../scripts/build-pages.mjs';
import {handler} from '../scripts/serve.mjs';

test('Pages subdirectory serves every app asset and never serves local data or source metadata',async()=>{
 async function request(url,method='GET'){
  const res={status:0,headers:{},writeHead(status,headers={}){this.status=status;this.headers=headers},end(bytes){this.bytes=bytes}};
  await handler({url,method},res);return res;
 }
 const root=await request('/advent-calendar/');assert.equal(root.status,200);
 const html=root.bytes.toString();assert.ok(html.includes('src="./app.js?v=20261203-share3"'));assert.ok(html.includes('href="./style.css"'));
 for(const path of publicFiles){assert.equal((await request('/advent-calendar/'+path)).status,200,path)}
 for(const path of ['.env','.data/santa.sqlite','.git/config','worklog/private.md','server/index.js','../package.json'])assert.equal((await request('/advent-calendar/'+path)).status,404,path);
 assert.equal((await request('/advent-calendar/app.js')).headers['Content-Type'],'text/javascript; charset=utf-8');
 const source=await readFile(new URL('../app.js',import.meta.url),'utf8');
 assert.ok(!source.includes('fetch('));assert.ok(!source.includes('src="/assets/'));assert.ok(!source.includes('type="file"'));
 for(const name of ['app.js','local-store.js','share-codec.js']){
  const code=await readFile(new URL('../'+name,import.meta.url),'utf8');
  for(const match of code.matchAll(/from ['"]\.\/(.*?)['"]/g))assert.ok(publicFiles.includes(match[1].split('?')[0]),match[1]);
 }
});
