import {spawnSync} from 'node:child_process';
import {Readable} from 'node:stream';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createApplication} from '../server/index.js';
import {releasedDay,opensAt,draw} from '../server/store.js';

test('KST release boundaries, year transition and after Christmas',()=>{
 for(const [time,expected] of [['2026-11-30T14:59:59.999Z',0],['2026-11-30T15:00:00Z',1],['2026-12-01T14:59:59.999Z',1],['2026-12-01T15:00:00Z',2],['2026-12-24T15:00:00Z',25],['2027-01-01T00:00:00Z',25],['2025-12-25T00:00:00Z',0]]) assert.equal(releasedDay(2026,new Date(time)),expected,time);
 assert.equal(opensAt(2026,25),'2026-12-24T15:00:00.000Z');
});
test('initial pool gives five per category, unique across 100 draws',()=>{for(let n=0;n<100;n++){const g=draw();assert.equal(new Set(g.map(c=>c.id)).size,25);for(const category of new Set(g.map(c=>c.category)))assert.equal(g.filter(c=>c.category===category).length,5)}});

test('Request-handler integration (no listening socket): anonymous sessions, management-link grants, isolation, durable drafts, fixed shares, server lock, photos, receipts and private analytics',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'santa-test-'));let now=new Date('2026-11-30T14:59:59.999Z');let app=createApplication({dataDir:dir,environment:'test',clock:()=>now});

 t.after(async()=>{app.store.db.close();rmSync(dir,{recursive:true,force:true})});
 async function request(path,{method='GET',body,cookie,bearer,origin}={}){
  const req=Readable.from(body===undefined?[]:[Buffer.from(JSON.stringify(body))]);req.url=path;req.method=method;req.headers={};req.socket={remoteAddress:'127.0.0.1'};
  if(body!==undefined)req.headers['content-type']='application/json';if(cookie)req.headers.cookie=cookie;if(bearer)req.headers.authorization='Bearer '+bearer;if(origin)req.headers.origin=origin;
  return new Promise((resolve,reject)=>{const headers=new Map();const res={headersSent:false,statusCode:200,setHeader(k,v){headers.set(k.toLowerCase(),v)},writeHead(status,h={}){this.statusCode=status;this.headersSent=true;for(const[k,v]of Object.entries(h))this.setHeader(k,v)},end(bytes){let value;try{value=JSON.parse(Buffer.from(bytes||'').toString())}catch{value=Buffer.from(bytes||'')}resolve({status:this.statusCode,value,cookie:headers.get('set-cookie')?.split(';')[0],headers:{get:k=>headers.get(k)}})}};Promise.resolve(app.server.listeners('request')[0](req,res)).catch(reject)});
 }
 const ownerEmail='private-owner@example.test',password='a good secret 12345';
 const owner=await request('/api/session',{method:'POST',body:{}});assert.equal(owner.status,200);const cookie=owner.cookie;
 const other=await request('/api/session',{method:'POST',body:{}});
 const event=(name,book,visit='session-test-12345')=>request('/api/events',{method:'POST',cookie,body:{name,book,visit,title:'secret-must-not-be-stored',token:'not-allowed',email:ownerEmail}});
 await event('landing_view');await event('book_create_started');
 let b=(await request('/api/books',{method:'POST',cookie,body:{from:'비밀산타',to:'비밀수신자',year:2026}})).value;const id=b.id,manageRaw=new URL(b.manage.url).hash.slice(1);assert.equal(b.gifts.length,25);assert.equal(b.status,'draft');
 const mutate=(d,p)=>request(`/api/books/${id}/gifts/${d}`,{method:'PUT',cookie,body:{...b.gifts[d-1],source:b.gifts[d-1].id,version:b.version,...p}});
 await t.test('draft inaccessible to stranger, unauthenticated user and cross-origin mutation',async()=>{for(const path of [`/api/books/${id}`,`/api/books/${id}/gifts/1/photo`]){assert.equal((await request(path,{cookie:other.cookie})).status,404);assert.equal((await request(path)).status,401)}assert.equal((await request(`/api/books/${id}/deactivate`,{method:'POST',cookie:other.cookie,body:{}})).status,404);assert.equal((await request('/api/books',{method:'POST',cookie,origin:'https://attacker.example',body:{from:'a',to:'b',year:2026}})).status,403)});
 const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a3ioAAAAASUVORK5CYII=';
 await t.test('save letter, validate photos, reject stale writes and restore only one book without login',async()=>{
  assert.equal((await mutate(1,{note:'a'.repeat(301)})).status,422);
  assert.equal((await mutate(1,{photo:{mime:'image/svg+xml',base64:Buffer.from('<svg onload="alert(1)"/>').toString('base64')}})).status,422);
  assert.equal((await mutate(1,{photo:{mime:'image/png',base64:Buffer.from('not a photo').toString('base64')}})).status,422);
  const stale=b.version;b=(await mutate(1,{title:'나만 보는 비밀 편지',type:'letter',note:'마음 '.repeat(70),photo:{mime:'image/png',base64:png}})).value;
  assert.equal(b.gifts[0].type,'letter');assert.equal(b.gifts[0].hasPhoto,true);
  const p=await request(`/api/books/${id}/gifts/1/photo`,{cookie});assert.equal(p.status,200);assert.equal(p.headers.get('content-type'),'image/png');
  assert.equal((await request(`/api/books/${id}/gifts/1`,{method:'PUT',cookie,body:{version:stale,type:'coupon',title:'oops',note:''}})).status,409);
  const sibling=await request('/api/books',{method:'POST',cookie,body:{from:'다른 책',to:'비공개 다른 책',year:2026}});
  const fresh=await request('/api/session',{method:'POST',body:{}});assert.equal((await request(`/api/books/${id}`,{cookie:fresh.cookie})).status,404);
  assert.equal((await request('/api/manage/restore',{method:'POST',cookie:fresh.cookie,body:{token:'wrong-key'}})).status,404);
  assert.equal((await request('/api/manage/restore',{method:'POST',cookie:fresh.cookie,body:{token:manageRaw}})).status,200);
  const resumed=await request(`/api/books/${id}`,{cookie:fresh.cookie});assert.equal(resumed.value.gifts[0].title,'나만 보는 비밀 편지');
  assert.equal((await request(`/api/books/${sibling.value.id}`,{cookie:fresh.cookie})).status,404);assert.equal((await request('/api/books',{cookie:fresh.cookie})).value.length,1);
  assert.equal((await request(`/api/books/${id}/manage`,{cookie:other.cookie})).status,404);
  assert.equal((await request('/api/auth/register',{method:'POST',body:{email:ownerEmail,password}})).status,404);
  assert.equal((await request('/api/auth/login',{method:'POST',body:{email:ownerEmail,password}})).status,404);

 });
 await t.test('simultaneous edits reject the stale writer; same saved value produces no extra event',async()=>{
  const version=b.version;const outcomes=await Promise.all([mutate(3,{title:'동시 편집 첫 번째'}),mutate(3,{title:'동시 편집 두 번째'})]);assert.deepEqual(outcomes.map(r=>r.status).sort(),[200,409]);b=outcomes.find(r=>r.status===200).value;
  const before=app.store.one("SELECT COUNT(*) AS n FROM events WHERE name='gift_saved'").n;const same=await mutate(3,{});assert.equal(same.status,200);assert.equal(same.value.version,b.version);assert.equal(app.store.one("SELECT COUNT(*) AS n FROM events WHERE name='gift_saved'").n,before);
 });
 await t.test('whole reroll preserves manual letters and excludes all old sources',async()=>{const before=b;const r=await request(`/api/books/${id}/reroll`,{method:'POST',cookie,body:{version:b.version}});assert.equal(r.status,200);b=r.value;assert.deepEqual(b.gifts[0],before.gifts[0]);assert.deepEqual(b.gifts[2],before.gifts[2]);const old=new Set(before.gifts.map(g=>g.id));assert.ok(b.gifts.filter(g=>!g.edited).every(g=>!old.has(g.id)))});
 await t.test('empty letter blocks finalization; valid finalization retry returns identical link',async()=>{
  b=(await mutate(2,{type:'letter',title:'비어 있는 편지',note:''})).value;
  assert.equal((await request(`/api/books/${id}/finalize`,{method:'POST',cookie,body:{version:b.version}})).status,422);
  b=(await mutate(2,{type:'coupon',title:'실제 쿠폰 제목',note:'직접 쓴 약속'})).value;
  // A future private photo as well as a currently released one.
  b=(await mutate(25,{photo:{mime:'image/png',base64:png},title:'25일 비밀 제목'})).value;
 });
 let finalized=await request(`/api/books/${id}/finalize`,{method:'POST',cookie,body:{version:b.version}});assert.equal(finalized.status,200,JSON.stringify(finalized.value));b=finalized.value;const raw=new URL(b.share.url).hash.slice(1);assert.equal(raw.length,43);assert.notEqual(raw,manageRaw);assert.equal((await request('/api/manage/restore',{method:'POST',cookie:other.cookie,body:{token:raw}})).status,404);assert.equal((await request('/api/recipient',{bearer:manageRaw})).status,404);
 const get=()=>request('/api/recipient',{bearer:raw});const act=(d,action,body={})=>request(`/api/recipient/gifts/${d}/${action}`,{method:'POST',body,bearer:raw});
 await t.test('idempotent finalize, fixed data and no raw tokens in storage',async()=>{const retry=await request(`/api/books/${id}/finalize`,{method:'POST',cookie,body:{version:1}});assert.equal(retry.value.share.url,b.share.url);assert.equal((await mutate(1,{title:'수정 시도'})).status,409);assert.equal((await request(`/api/books/${id}/reroll`,{method:'POST',cookie,body:{version:b.version}})).status,409);assert.equal((await request(`/api/books/${id}/finalize`,{method:'POST',cookie:other.cookie,body:{}})).status,404);assert.ok(!JSON.stringify(app.store.all('SELECT * FROM shares')).includes(raw));assert.throws(()=>app.store.run('UPDATE gifts SET title=? WHERE book_id=? AND day=1','direct DB edit',id),/finalized/)});
 await t.test('GET preview is generic and has no state changes; before Dec all metadata concealed',async()=>{const n=app.store.one('SELECT COUNT(*) AS n FROM events').n;const preview=await request('/gift');assert.equal(preview.status,200);const text=preview.value.toString();assert.ok(text.includes('og:image'));assert.ok(!text.includes('비밀수신자'));assert.equal(app.store.one('SELECT COUNT(*) AS n FROM events').n,n);const r=await get();assert.equal(r.value.released,0);assert.deepEqual(Object.keys(r.value.gifts[24]).sort(),['day','locked','opensAt']);assert.ok(!JSON.stringify(r.value).includes('비밀 편지'));assert.equal((await act(1,'open')).status,423);assert.equal((await request('/api/recipient/gifts/25/photo',{bearer:raw})).status,423);assert.equal((await request('/api/recipient/gifts/1/photo',{cookie})).status,404);for(const path of ['/.env','/.data/santa.sqlite','/server/index.js','/merry-stitches.html'])assert.equal((await request(path)).status,404)});
 await t.test('exact KST midnight and open retries are idempotent; photos require unlocked day',async()=>{now=new Date('2026-11-30T15:00:00Z');assert.equal((await get()).value.released,1);assert.equal((await act(1,'open')).status,200);assert.equal((await act(1,'open')).status,200);assert.equal(app.store.one("SELECT COUNT(*) AS n FROM events WHERE name='gift_opened'").n,1);assert.equal((await request('/api/recipient/gifts/1/photo',{bearer:raw})).status,200);assert.equal((await act(2,'open')).status,423);assert.equal((await act(1,'redeem',{used:true})).status,409)});
 await t.test('mid-month catch-up, shared use state, retries and undo',async()=>{now=new Date('2026-12-14T15:00:00Z');assert.equal((await get()).value.released,15);assert.equal((await act(2,'open')).status,200);const results=await Promise.all([act(2,'redeem',{used:true}),act(2,'redeem',{used:true})]);assert.ok(results.every(r=>r.status===200));await act(2,'redeem',{used:true});assert.equal(app.store.one("SELECT COUNT(*) AS n FROM events WHERE name='coupon_redeemed'").n,1);assert.ok((await get()).value.used.includes(2));await act(2,'redeem',{used:false});await act(2,'redeem',{used:false});assert.ok(!(await get()).value.used.includes(2));assert.equal(app.store.one("SELECT COUNT(*) AS n FROM events WHERE name='coupon_redemption_undone'").n,1);await act(2,'download',{attempt:'download-test-1234'});await act(2,'download',{attempt:'download-test-1234'});assert.equal(app.store.one("SELECT COUNT(*) AS n FROM events WHERE name='coupon_downloaded'").n,1)});
 await t.test('after Christmas, 25th gift opens and private photo becomes accessible',async()=>{now=new Date('2027-01-15T00:00:00Z');const r=await get();assert.equal(r.value.released,25);assert.equal(r.value.gifts[24].title,'25일 비밀 제목');assert.equal((await act(25,'open')).status,200);assert.equal((await request('/api/recipient/gifts/25/photo',{bearer:raw})).status,200)});
 await t.test('events dedupe recipient views and exclude arbitrary/private properties',async()=>{await event('gift_link_copied',id,'copy-event-12345');await event('kakao_share_clicked',id,'kakao-event-12345');const p={method:'POST',bearer:raw,body:{visit:'recipient-session-12345',token:raw}};await request('/api/recipient/view',p);await request('/api/recipient/view',p);assert.equal(app.store.one("SELECT COUNT(*) AS n FROM events WHERE name='recipient_viewed'").n,1);const events=app.store.all('SELECT * FROM events');const text=JSON.stringify(events);for(const secret of [ownerEmail,manageRaw,raw,'비밀산타','비밀수신자','비밀 편지','직접 쓴 약속','secret-must-not-be-stored'])assert.ok(!text.includes(secret),secret);assert.ok(events.every(e=>e.environment==='test'));assert.equal(events.filter(e=>e.name==='book_finalized').length,1)});
 await t.test('read-only analysis CLI scopes test versus production and exposes only aggregates',()=>{
  const run=env=>spawnSync(process.execPath,['scripts/analytics.mjs',env],{encoding:'utf8',env:{...process.env,DATA_DIR:dir}});
  const r=run('test');assert.equal(r.status,0,r.stderr);const report=JSON.parse(r.stdout);assert.equal(report.counts.book_created,2);assert.equal(report.counts.gift_opened,3);assert.equal(report.days.length,25);assert.equal(report.days[1].downloaded_coupons,1);for(const secret of [ownerEmail,manageRaw,raw,'비밀산타','비밀수신자'])assert.ok(!r.stdout.includes(secret));const prod=run('production');assert.equal(prod.status,0,prod.stderr);assert.equal(JSON.parse(prod.stdout).counts.book_created,0);
 });
 await t.test('persistent database survives restart, and revocation blocks all recipient operations',async()=>{app.store.db.close();app=createApplication({dataDir:dir,environment:'test',clock:()=>now});assert.equal((await get()).value.read.length,3);assert.equal((await request(`/api/books/${id}/share`,{cookie})).value.url,b.share.url);assert.equal((await request(`/api/books/${id}/deactivate`,{method:'POST',cookie,body:{}})).status,200);assert.equal((await get()).status,404);assert.equal((await act(2,'open')).status,404);assert.equal((await request('/api/recipient/gifts/25/photo',{bearer:raw})).status,404);const retry=await request(`/api/books/${id}/finalize`,{method:'POST',cookie,body:{}});assert.equal(retry.value.share.active,false)});
});
