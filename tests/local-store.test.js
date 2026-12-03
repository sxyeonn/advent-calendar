import {test} from 'node:test';
import assert from 'node:assert/strict';
import {gzipSync} from 'node:zlib';
import {BOOKS_KEY,createLocalAPI,releasedDay,draw} from '../local-store.js';
import {encodeGift,decodeGift} from '../share-codec.js';
import {COUPON_GROUPS} from '../coupons.js';

const baseURL='https://sxyeonn.github.io/advent-calendar/';
const memory=()=>{const map=new Map();return {map,getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v)}};
const clock=()=>new Date('2026-12-01T15:00:00Z');
async function book(api){return api('/books',{method:'POST',body:{from:'산타',to:'너'}})}

test('KST unlock boundaries and 25 unique recommendations with five per category',()=>{
 assert.equal(releasedDay(2026,new Date('2026-11-30T14:59:59Z')),0);
 assert.equal(releasedDay(2026,new Date('2026-11-30T15:00:00Z')),1);
 assert.equal(releasedDay(2026,new Date('2026-12-24T15:00:00Z')),25);
 assert.equal(releasedDay(2026,new Date('2027-01-01T00:00:00Z')),25);
 for(let i=0;i<20;i++){const gifts=draw();assert.equal(new Set(gifts.map(g=>g.id)).size,25);for(const category of Object.keys(COUPON_GROUPS))assert.equal(gifts.filter(g=>g.category===category).length,5)}
});
test('draft survives a new store instance, rejects stale edits and preserves custom letters on reroll',async()=>{
 const storage=memory(),api=createLocalAPI({storage,baseURL,now:clock});let b=await book(api);
 b=await api(`/books/${b.id}/gifts/1`,{method:'PUT',body:{version:b.version,type:'letter',source:b.gifts[0].id,title:'편지',note:'소중한 너에게'}});
 const fresh=createLocalAPI({storage,baseURL,now:clock});assert.equal((await fresh(`/books/${b.id}`)).gifts[0].note,'소중한 너에게');
 await assert.rejects(api(`/books/${b.id}`,{method:'PATCH',body:{version:1,from:'다른 이름',to:'너'}}),/다른 탭/);
 const old=b.gifts.map(g=>g.id);b=await api(`/books/${b.id}/reroll`,{method:'POST',body:{version:b.version}});
 assert.equal(b.gifts[0].type,'letter');assert.equal(b.gifts[0].note,'소중한 너에게');
 assert.ok(b.gifts.slice(1).every(g=>!old.includes(g.id)));
});
test('frozen share works in a completely different browser without the sender data',async()=>{
 const sender=createLocalAPI({storage:memory(),baseURL,now:clock});let b=await book(sender);
 b=await sender(`/books/${b.id}/finalize`,{method:'POST',body:{version:b.version}});
 const again=await sender(`/books/${b.id}/finalize`,{method:'POST',body:{version:1}});assert.equal(b.share.url,again.share.url);
 await assert.rejects(sender(`/books/${b.id}/reroll`,{method:'POST',body:{version:b.version}}),/확정/);
 const token=new URL(b.share.url).hash.split('/')[1],storage=memory();
 const receive=createLocalAPI({storage,baseURL,shareToken:token,now:clock});let incoming=await receive('/recipient');
 assert.equal(incoming.from,'산타');assert.equal(incoming.released,2);assert.ok(!('title' in incoming.gifts[2]));assert.equal(storage.getItem(BOOKS_KEY),null);
 await assert.rejects(receive('/recipient/gifts/3/open',{method:'POST'}),/자정/);
 await receive('/recipient/gifts/1/open',{method:'POST'});await receive('/recipient/gifts/1/redeem',{method:'POST',body:{used:true}});
 const reload=createLocalAPI({storage,baseURL,shareToken:token,now:clock});assert.deepEqual((await reload('/recipient')).used,[1]);
 const other=createLocalAPI({storage:memory(),baseURL,shareToken:token,now:clock});assert.deepEqual((await other('/recipient')).used,[]);
});
test('Unicode, punctuation and 25 full-length letters round trip in the gift link',async()=>{
 const b={id:'test',year:2026,from:'🤍 산타',to:'너 & 나',gifts:draw().map(g=>({...g,type:'letter',title:'<너에게> 💌',note:'한글🤍\n'.repeat(50)}))};
 const token=await encodeGift(b);assert.ok(token.length<60000);
 const decoded=await decodeGift(token);assert.equal(decoded.to,b.to);assert.equal(decoded.gifts[0][3],b.gifts[0].note);
 const plain='n.'+Buffer.from(JSON.stringify(decoded)).toString('base64url');assert.equal((await decodeGift(plain)).from,b.from);
});
test('reject malformed, truncated, oversized and decompression bomb gift links',async()=>{
 for(const token of ['','z.!','z.ABC','n.'+'a'.repeat(60001),'n.'+Buffer.from('{}').toString('base64url')])await assert.rejects(decodeGift(token),/선물 링크/);
 await assert.rejects(decodeGift('z.'+gzipSync('x'.repeat(200000)).toString('base64url')),/선물 링크/);
 const b={id:'test',year:2026,from:'산타',to:'너',gifts:draw()};b.gifts[0].type='letter';b.gifts[0].note='';await assert.rejects(encodeGift(b),/선물 링크/);
});
test('storage disabled, quota failure and corrupt data are visible and never overwrite existing data',async()=>{
 const disabled=createLocalAPI({storage:{getItem(){throw Error('blocked')}},baseURL});await assert.rejects(disabled('/books'),/저장 권한/);
 const storage=memory(),api=createLocalAPI({storage,baseURL});const b=await book(api),before=storage.getItem(BOOKS_KEY);
 storage.setItem=()=>{throw Error('quota')};await assert.rejects(api(`/books/${b.id}`,{method:'PATCH',body:{version:b.version,from:'변경',to:'너'}}),/저장 공간/);assert.equal(storage.getItem(BOOKS_KEY),before);
 storage.map.set(BOOKS_KEY,'not JSON');await assert.rejects(api('/books'),/읽지 못/);assert.equal(storage.getItem(BOOKS_KEY),'not JSON');
});

test('compact links omit default text, preserve edits, and keep original full-text links readable',async()=>{
 const b={id:'12345678-1234-1234-1234-123456789012',year:2026,from:'보내는 사람',to:'받는 사람',gifts:draw()};
 const token=await encodeGift(b);assert.ok(token.length<450,`Expected compact recommendations, got ${token.length}`);
 const decoded=await decodeGift(token);assert.deepEqual(decoded.gifts,b.gifts.map(g=>[g.id,g.type,g.title,g.note]));
 const legacy='z.'+gzipSync(JSON.stringify(decoded)).toString('base64url');assert.deepEqual(await decodeGift(legacy),decoded);
 b.gifts[0].title='새로 적은 쿠폰 🤍';b.gifts[1].note='';b.gifts[2].type='letter';b.gifts[2].note='직접 쓴 편지\n두 번째 줄';
 const edited=await decodeGift(await encodeGift(b));assert.equal(edited.gifts[0][2],b.gifts[0].title);assert.equal(edited.gifts[0][3],b.gifts[0].note);assert.equal(edited.gifts[1][3],'');assert.equal(edited.gifts[2][3],b.gifts[2].note);
});
