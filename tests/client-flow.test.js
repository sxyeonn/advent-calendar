// Lightweight client/controller harness, NOT a real-browser or layout test.
// Executes the actual client script against the actual server handler with two isolated cookie jars.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {Readable} from 'node:stream';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {webcrypto} from 'node:crypto';
import {COUPON_POOL,COUPON_GROUPS} from '../coupons.js';
import {createApplication} from '../server/index.js';

function client(server,initial='/'){
 const handlers={},storage=new Map(),elements=new Map(),download=[];
 const classes={add(){},remove(){}};
 function el(){return {textContent:'',innerHTML:'',hidden:false,classList:classes,focus(){},setAttribute(){},removeAttribute(){},showModal(){this.open=true},close(){this.open=false},querySelector(){return el()},click(){download.push({href:this.href,name:this.download})}}}
 const app=el();app.addEventListener=(name,fn)=>handlers[name]=fn;
 const location={pathname:initial.startsWith('/gift')?'/gift':initial.startsWith('/manage')?'/manage':'/',hash:initial.includes('#')?initial.slice(initial.indexOf('#')):'',href:'http://127.0.0.1:4173'+initial};
 const document={hidden:false,head:{append(){}},fonts:{load:()=>Promise.resolve()},addEventListener(){},querySelector(s){if(s==='#app')return app;if(s==='#tree')return null;if(s==='h1')return el();if(s.startsWith('#')){if(!elements.has(s))elements.set(s,el());return elements.get(s)}return null},querySelectorAll:()=>[],createElement(tag){const x=el();if(tag==='canvas'){x.getContext=()=>({scale(){},drawImage(){},fillText(){},save(){},restore(){},translate(){},rotate(){},measureText:s=>({width:s.length*20})});x.toBlob=fn=>fn(new Blob(['test-canvas-output'],{type:'image/png'}))}return x}};
 let cookie='';
 async function fetch(path,options={}){const req=Readable.from(options.body?[Buffer.from(options.body)]:[]);req.url=path;req.method=options.method||'GET';req.socket={remoteAddress:'controller-test'};req.headers={cookie};for(const[k,v]of Object.entries(options.headers||{}))req.headers[k.toLowerCase()]=v;return new Promise((resolve,reject)=>{const headers=new Map();const res={headersSent:false,status:200,setHeader(k,v){headers.set(k.toLowerCase(),v)},writeHead(status,h={}){this.status=status;this.headersSent=true;for(const[k,v]of Object.entries(h))this.setHeader(k,v)},end(bytes){if(headers.has('set-cookie'))cookie=headers.get('set-cookie').split(';')[0];let p;try{p=JSON.parse(Buffer.from(bytes||'').toString())}catch{p={}}resolve({ok:this.status>=200&&this.status<300,status:this.status,json:async()=>p,blob:async()=>new Blob([bytes])})}};Promise.resolve(server.listeners('request')[0](req,res)).catch(reject)})}
 const ctx=vm.createContext({COUPON_POOL,COUPON_GROUPS,drawTree(){},location,document,fetch,crypto:webcrypto,Blob,URL,Image:class{async decode(){}},matchMedia:()=>({matches:true}),navigator:{clipboard:{writeText:async value=>{ctx.clipboard=value}}},sessionStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)},history:{pushState(a,b,h){location.hash=h},replaceState(a,b,url){location.pathname='/';location.hash=url.slice(url.indexOf('#'))}},window:{scrollTo(){},addEventListener(){}},setTimeout(fn,n){const id=setTimeout(fn,n);id.unref();return id},clearTimeout,setInterval(){return 0},console,FormData:class{constructor(form){this.values=form.values}get(k){return this.values[k]}}});
 let source=readFileSync(new URL('../app.js',import.meta.url),'utf8').replace(/^import .*;\n/gm,'').replace(/boot\(\);\s*$/,'globalThis.ready=boot();');
 source+='\nglobalThis.inspect=()=>({route,day,data,shareInfo,dirty:dirty.size,saveError});';
 vm.runInContext(source,ctx);
 return {ctx,ready:ctx.ready,html:()=>app.innerHTML,state:()=>ctx.inspect(),download,async click(dataset){const b={dataset,disabled:false,isConnected:false,classList:classes,setAttribute(){},removeAttribute(){}};await handlers.click({target:{closest:tag=>tag==='button'?b:null}})},async submit(id,values={}){await handlers.submit({preventDefault(){},submitter:null,target:{id,values}})},input(id,value){handlers.input({target:{id,value}})}};
}

test('sender and recipient controllers: create without login, save, restore with private link, finalize, open, download, redeem, undo',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'santa-client-'));const app=createApplication({dataDir:dir,environment:'test',clock:()=>new Date('2026-12-01T15:00:00Z')});t.after(()=>{app.store.db.close();rmSync(dir,{recursive:true,force:true})});
 const sender=client(app.server);await sender.ready;assert.ok(sender.html().includes('내 마음 담아 선물하기'));
 assert.ok(!sender.html().includes('이어서 만들기'));assert.ok(!sender.html().includes('내 쿠폰북'));assert.ok(!sender.html().includes('로그인'));await sender.click({action:'start'});assert.equal(sender.state().route,'setup');assert.ok(!sender.html().includes('type="password"'));assert.ok(!sender.html().includes('name="year"'));
 await sender.submit('setup-form',{from:'산타테스트',to:'수신테스트'});assert.equal(sender.state().data.coupons.length,25);assert.equal(sender.state().route,'progress');assert.equal(sender.state().data.year,2026);assert.ok(!sender.html().includes('비밀 관리 링크'));
 await sender.click({edit:'2'});await sender.click({type:'letter'});sender.input('coupon-title','우리의 작은 편지');sender.input('coupon-note','읽기 편한 본문\n300자까지 쓸 수 있어요.');await sender.submit('edit-form');assert.equal(sender.state().dirty,0);
 const management=sender.state().data.manage.url;
 const freshLogin=client(app.server,'/manage'+new URL(management).hash);await freshLogin.ready;assert.equal(freshLogin.state().route,'progress');assert.equal(freshLogin.state().data.coupons[1].note,'읽기 편한 본문\n300자까지 쓸 수 있어요.');

 await sender.click({go:'share'});await sender.click({action:'review-finalize'});await sender.click({action:'finalize'});assert.equal(sender.state().data.status,'finalized');const link=sender.state().shareInfo.url;assert.ok(link.includes('/gift#'));await sender.click({action:'copy'});assert.equal(sender.ctx.clipboard,link);
 const receiver=client(app.server,'/gift'+new URL(link).hash);await receiver.ready;assert.equal(receiver.state().route,'calendar',receiver.state().saveError);assert.ok(receiver.html().includes('red-calendar'));assert.ok(receiver.html().includes('수신테스트에게 온'));assert.equal((receiver.html().match(/data-open=/g)||[]).length,25);assert.ok(!receiver.html().includes('preview-day'));assert.ok(!('title' in receiver.state().data.coupons[2]));
 await receiver.click({open:'3'});assert.equal(receiver.state().route,'calendar',receiver.state().saveError);assert.equal(receiver.state().data.read.length,0);
 await receiver.click({open:'1'});assert.equal(receiver.state().route,'open');assert.ok(receiver.state().data.read.includes(1));await receiver.click({action:'download'});assert.equal(receiver.download.length,1);assert.equal(receiver.download[0].name,'산타의쿠폰북-01.png');
 await receiver.click({use:'1'});assert.ok(receiver.state().data.used.includes(1));
 const receiver2=client(app.server,'/gift'+new URL(link).hash);await receiver2.ready;assert.ok(receiver2.state().data.used.includes(1));await receiver2.click({go:'book'});assert.ok(receiver2.html().includes('사용 완료'));await receiver2.click({use:'1'});assert.ok(!receiver2.state().data.used.includes(1));
 await receiver2.click({go:'calendar'});await receiver2.click({open:'2'});assert.ok(receiver2.html().includes('letter-paper'));assert.ok(receiver2.html().includes('우리의 작은 편지'));await receiver2.click({go:'book'});assert.ok(!receiver2.html().includes('우리의 작은 편지'));
 const records=app.store.all('SELECT name FROM events').map(e=>e.name);for(const name of ['landing_view','book_create_started','book_created','gift_saved','book_finalized','gift_link_copied','recipient_viewed','gift_opened','coupon_downloaded','coupon_redeemed','coupon_redemption_undone'])assert.ok(records.includes(name),name);
 assert.equal(records.filter(e=>e==='gift_opened').length,2);
});
