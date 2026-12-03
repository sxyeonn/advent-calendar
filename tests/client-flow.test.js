// Lightweight client/controller harness, NOT a real-browser or layout test.
// Executes the actual client script and local persistence with isolated browser stores.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {webcrypto} from 'node:crypto';
import {COUPON_POOL,COUPON_GROUPS} from '../coupons.js';
import {createLocalAPI} from '../local-store.js';
import {encodeGift} from '../share-codec.js';

function client({initial='https://sxyeonn.github.io/advent-calendar/',saved=new Map(),clock=()=>new Date('2026-12-01T15:00:00Z')}={}){
 const handlers={},storage=new Map(),elements=new Map(),download=[];
 const classes={add(){},remove(){}};
 function el(){return {textContent:'',innerHTML:'',hidden:false,isConnected:true,classList:classes,focus(){},select(){},setAttribute(){},removeAttribute(){},showModal(){this.open=true},close(){this.open=false},querySelector(){return el()},click(){download.push({href:this.href,name:this.download})}}}
 const app=el();app.addEventListener=(name,fn)=>handlers[name]=fn;
 const location=new URL(initial);
 const document={hidden:false,head:{append(){}},fonts:{load:()=>Promise.resolve()},addEventListener(){},querySelector(s){if(s==='#app')return app;if(s==='#tree')return null;if(s==='h1')return el();if(s.startsWith('#')){if(!elements.has(s))elements.set(s,el());return elements.get(s)}return null},querySelectorAll:()=>[],createElement(tag){const x=el();if(tag==='canvas'){x.getContext=()=>({scale(){},drawImage(){},fillText(){},save(){},restore(){},translate(){},rotate(){},measureText:s=>({width:s.length*20})});x.toBlob=fn=>fn(new Blob(['test-canvas-output'],{type:'image/png'}))}return x}};
 const ctx=vm.createContext({COUPON_POOL,COUPON_GROUPS,encodeGift,createLocalAPI:options=>createLocalAPI({...options,now:clock}),location,document,fetch(){throw Error('Unexpected network request')},crypto:webcrypto,Blob,URL,Image:class{async decode(){}},matchMedia:()=>({matches:true}),navigator:{clipboard:{writeText:async value=>{ctx.clipboard=value}}},localStorage:{getItem:k=>saved.get(k)??null,setItem:(k,v)=>saved.set(k,v)},sessionStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)},history:{pushState(a,b,h){location.hash=h},replaceState(a,b,url){location.href=new URL(url,location.href).href}},window:{scrollTo(){},addEventListener(){}},setTimeout(fn,n){const id=setTimeout(fn,n);id.unref();return id},clearTimeout,setInterval(){return 0},console,FormData:class{constructor(form){this.values=form.values}get(k){return this.values[k]}}});
 let source=readFileSync(new URL('../app.js',import.meta.url),'utf8').replace(/^import .*;\n/gm,'').replace(/boot\(\);\s*$/,'globalThis.ready=boot();');
 source+='\nglobalThis.inspect=()=>({route,day,data,shareInfo,dirty:dirty.size,saveError});';
 vm.runInContext(source,ctx);
 return {saved,ctx,ready:ctx.ready,html:()=>app.innerHTML,state:()=>ctx.inspect(),download,async click(dataset){const b={dataset,disabled:false,isConnected:false,classList:classes,setAttribute(){},removeAttribute(){}};await handlers.click({target:{closest:tag=>tag==='button'?b:null}})},async submit(id,values={}){await handlers.submit({preventDefault(){},submitter:null,target:{id,values}})},input(id,value){handlers.input({target:{id,value}})}};
}

test('Pages client: create, edit, reload, share to isolated browser, unlock, download and keep local receipts',async()=>{
 const sender=client();await sender.ready;assert.ok(sender.html().includes('내 마음 담아 선물하기'));
 assert.ok(!sender.html().includes('이어서 만들기'));assert.ok(!sender.html().includes('내 쿠폰북'));
 await sender.click({action:'start'});assert.equal(sender.state().route,'setup');assert.ok(!sender.html().includes('name="year"'));
 await sender.submit('setup-form',{from:'산타테스트',to:'수신테스트'});assert.equal(sender.state().data.coupons.length,25);assert.equal(sender.state().route,'progress');
 await sender.click({edit:'2'});assert.ok(!sender.html().includes('type="file"'));assert.ok(!sender.html().includes('추억 사진'));
 await sender.click({type:'letter'});sender.input('coupon-title','우리의 작은 편지');sender.input('coupon-note','한글 편지 🤍\n다음 줄도 그대로.');await sender.submit('edit-form');assert.equal(sender.state().dirty,0);
 const reload=client({saved:sender.saved,initial:'https://sxyeonn.github.io/advent-calendar/#/progress'});await reload.ready;
 assert.equal(reload.state().data.coupons[1].note,'한글 편지 🤍\n다음 줄도 그대로.');
 assert.ok(reload.html().includes('data-action="send-gift"'));assert.ok(!reload.html().includes('선물 검토하기'));assert.ok(reload.html().includes('data-go="calendar">미리보기'));assert.ok(!reload.html().includes('confirm-dialog'));
 await reload.click({action:'send-gift'});assert.equal(reload.state().data.status,'draft');const link=reload.state().shareInfo.url;assert.equal(reload.ctx.document.querySelector('#share-dialog').open,true);assert.equal(reload.ctx.document.querySelector('#gift-url').value,link);
 assert.ok(link.startsWith('https://sxyeonn.github.io/advent-calendar/#gift/'));assert.ok(!reload.html().includes('비활성화'));
 await reload.click({action:'copy'});assert.equal(reload.ctx.clipboard,link);
 const receiver=client({initial:link});await receiver.ready;assert.equal(receiver.state().route,'calendar',receiver.state().saveError);
 assert.equal((receiver.html().match(/data-open=/g)||[]).length,25);assert.ok(!receiver.html().includes('preview-day'));assert.ok(!('title' in receiver.state().data.coupons[2]));
 await receiver.click({open:'3'});assert.equal(receiver.state().route,'calendar');assert.equal(receiver.state().data.read.length,0);
 await receiver.click({open:'1'});assert.equal(receiver.state().route,'open');await receiver.click({action:'download'});assert.equal(receiver.download.length,1);
 await receiver.click({use:'1'});assert.ok(receiver.state().data.used.includes(1));
 const reopen=client({initial:link,saved:receiver.saved});await reopen.ready;assert.ok(reopen.state().data.used.includes(1));
 const differentBrowser=client({initial:link});await differentBrowser.ready;assert.equal(differentBrowser.state().data.used.length,0);
 await reopen.click({go:'book'});assert.ok(reopen.html().includes('사용 완료'));await reopen.click({use:'1'});assert.equal(reopen.state().data.used.length,0);
 await reopen.click({go:'calendar'});await reopen.click({open:'2'});assert.ok(reopen.html().includes('letter-paper'));assert.ok(reopen.html().includes('한글 편지 🤍'));
 await reopen.click({go:'book'});assert.ok(!reopen.html().includes('우리의 작은 편지'));
 assert.ok(!sender.saved.has('advent-calendar.receipts.v1'));
});
test('invalid gift link shows recovery message instead of an endless loading screen',async()=>{
 const receiver=client({initial:'https://sxyeonn.github.io/advent-calendar/#gift/z.truncated/calendar'});await receiver.ready;
 assert.equal(receiver.state().route,'error');assert.ok(receiver.html().includes('선물 링크가 올바르지'));
});
test('render user text safely and keep header navigation working',async()=>{
 const sender=client();await sender.ready;await sender.click({action:'start'});await sender.submit('setup-form',{from:'<script>',to:'<img>'});
 assert.ok(sender.html().includes('&lt;img&gt;'));assert.ok(!sender.html().includes('<img>에게'));
});

test('preview returns to workshop; send always shows a visible gift link before optional native sharing',async()=>{
 const sender=client();await sender.ready;await sender.click({action:'start'});await sender.submit('setup-form',{from:'산타',to:'너'});
 assert.ok(sender.html().includes('data-go="calendar">미리보기'));
 await sender.click({go:'calendar'});assert.equal(sender.state().route,'calendar');
 await sender.click({open:'25'});assert.equal(sender.state().route,'open');await sender.click({go:'progress'});
 const shares=[];sender.ctx.navigator.share=async payload=>{shares.push(payload)};
 await sender.click({action:'send-gift'});assert.equal(shares.length,0);
 assert.equal(sender.ctx.document.querySelector('#share-dialog').open,true);
 assert.equal(sender.ctx.document.querySelector('#gift-url').value,sender.state().shareInfo.url);
 await sender.click({action:'copy'});assert.equal(sender.ctx.clipboard,sender.state().shareInfo.url);
 await sender.click({action:'share-link'});assert.equal(shares.length,1);assert.equal(shares[0].url,sender.state().shareInfo.url);
 sender.ctx.navigator.share=async()=>{throw Object.assign(new Error('cancel'),{name:'AbortError'})};await sender.click({action:'share-link'});
 assert.equal(sender.ctx.document.querySelector('#share-dialog').open,true);
 await sender.click({action:'close-share'});assert.equal(sender.ctx.document.querySelector('#share-dialog').open,false);
 await sender.click({edit:'1'});sender.input('coupon-title','보낸 뒤에도 수정');await sender.submit('edit-form');assert.equal(sender.state().data.coupons[0].title,'보낸 뒤에도 수정');assert.notEqual(sender.state().shareInfo.url,shares[0].url);
});
