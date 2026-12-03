import http from 'node:http';
import { readFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve, dirname, join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes, randomUUID } from 'node:crypto';
import { createStore, hash, token, draw, shuffle, releasedDay, opensAt } from './store.js';
import { COUPON_POOL } from '../coupons.js';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const fail=(status,message)=>{throw Object.assign(new Error(message),{status})};
const str=(s,max,empty=false)=>{if(typeof s!=='string'||s.length>max||(!empty&&!s.trim()))fail(422,'입력 내용을 확인해주세요.');return s.trim()};
const dayNumber=s=>{if(!/^([1-9]|1[0-9]|2[0-5])$/.test(String(s)))fail(404,'날짜를 찾을 수 없어요.');return Number(s)};
export function createApplication({dataDir=resolve(process.env.DATA_DIR||join(root,'.data')),environment=process.env.NODE_ENV||'development',clock=()=>new Date(),origin=process.env.APP_ORIGIN||'http://127.0.0.1:4174',key=process.env.SHARE_ENCRYPTION_KEY}={}) {
  if(environment==='production'&&(!key||!origin.startsWith('https://')))throw Error('Production requires SHARE_ENCRYPTION_KEY and HTTPS APP_ORIGIN');
  mkdirSync(dataDir,{recursive:true,mode:0o700});
  const keyPath=join(dataDir,'share-key');
  if(!key){if(!existsSync(keyPath))writeFileSync(keyPath,randomBytes(32).toString('hex'),{mode:0o600});key=readFileSync(keyPath,'utf8').trim()}
  if(!/^[a-f\d]{64}$/i.test(key))throw Error('SHARE_ENCRYPTION_KEY must be 64 hexadecimal characters');
  const s=createStore(join(dataDir,'santa.sqlite'),Buffer.from(key,'hex'),environment,clock);
  const limits=new Map();
  function rate(req,bucket,max){const k=bucket+req.socket.remoteAddress;const now=Date.now();let v=limits.get(k);if(!v||v.end<now){v={n:0,end:now+60000};limits.set(k,v)}if(++v.n>max)fail(429,'잠시 후 다시 시도해주세요.');if(limits.size>10000)for(const [key,v]of limits)if(v.end<now)limits.delete(key)}
  function user(req){const cookie=(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('santa_session='))?.slice(14);if(!cookie)fail(401,'이 브라우저의 저장 권한이 필요해요. 새로고침하거나 비밀 관리 링크를 열어주세요.');const session=s.one('SELECT user_id FROM sessions WHERE hash=? AND expires>?',hash(cookie),Date.now());if(!session)fail(401,'저장 권한이 만료됐어요. 비밀 관리 링크로 이어서 작성해주세요.');return session.user_id}
  function owner(req,id,draft=false){const uid=user(req),b=s.one('SELECT * FROM books WHERE id=? AND (owner=? OR id IN (SELECT book_id FROM book_grants WHERE principal=?))',id,uid,uid);if(!b)fail(404,'쿠폰북을 찾을 수 없어요.');if(draft&&b.status!=='draft')fail(409,'확정한 선물은 수정할 수 없어요.');return b}
  function browserSession(req,res){try{const id=user(req);const raw=(req.headers.cookie||'').match(/santa_session=([\w-]+)/)?.[1];s.run('UPDATE sessions SET expires=? WHERE hash=?',Date.now()+365*86400000,hash(raw));setSessionCookie(res,raw);return id}catch(e){if(e.status!==401)throw e}const id=randomUUID(),raw=token();s.tx(()=>{s.run('INSERT INTO users VALUES(?,?,?)',id,'anonymous:'+id,'!');s.run('INSERT INTO sessions VALUES(?,?,?)',hash(raw),id,Date.now()+365*86400000)});setSessionCookie(res,raw);return id}
  function setSessionCookie(res,raw){res.setHeader('Set-Cookie',`santa_session=${raw}; HttpOnly; SameSite=Lax; Path=/; Max-Age=31536000${environment==='production'?'; Secure':''}`)}
  function management(id){let k=s.one('SELECT * FROM management_keys WHERE book_id=?',id);if(!k){const raw=token();k={sealed:s.seal(raw)};s.run('INSERT INTO management_keys VALUES(?,?,?)',id,hash(raw),k.sealed)}return{url:origin+'/manage#'+s.unseal(k.sealed)}}

  function share(req){const raw=(req.headers.authorization||'').replace(/^Bearer /,'');if(!/^[\w-]{43}$/.test(raw))fail(404,'선물 링크를 확인해주세요.');const link=s.one("SELECT shares.*,books.year FROM shares JOIN books ON books.id=shares.book_id WHERE token_hash=? AND active=1 AND status='finalized'",hash(raw));if(!link)fail(404,'종료되었거나 존재하지 않는 선물 링크예요.');return link}
  function released(link,d){if(d>releasedDay(link.year,clock()))fail(423,`${link.year}년 12월 ${d}일 한국 시간 자정에 열려요.`)}
  function checkVersion(id,version){const b=s.one('SELECT version,status FROM books WHERE id=?',id);if(b.status!=='draft'||version!==b.version)fail(409,'다른 기기에서 변경되었거나 확정됐어요. 새로고침 후 다시 확인해주세요.')}
  function readGift(id,d){return s.one('SELECT *,photo IS NOT NULL AS has_photo FROM gifts WHERE book_id=? AND day=?',id,d)}
  function photo(input){if(!input||typeof input!=='object')fail(422,'사진을 다시 선택해주세요.');const {mime,base64}=input;if(typeof base64!=='string'||base64.length>7*1024*1024||!/^[A-Za-z0-9+/]+={0,2}$/.test(base64))fail(422,'사진은 5MB 이하로 골라주세요.');const bytes=Buffer.from(base64,'base64');if(bytes.length>5*1024*1024)fail(413,'사진은 5MB 이하로 골라주세요.');const png=bytes.length>33&&bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))&&bytes.toString('ascii',12,16)==='IHDR'&&bytes.readUInt32BE(16)>0&&bytes.readUInt32BE(16)<=12000&&bytes.readUInt32BE(20)>0&&bytes.readUInt32BE(20)<=12000&&bytes.subarray(-8,-4).toString()==='IEND';const jpg=bytes.length>100&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255&&bytes.at(-2)===255&&bytes.at(-1)===217;if(!((mime==='image/png'&&png)||(mime==='image/jpeg'&&jpg)))fail(422,'유효한 JPG 또는 PNG 사진을 골라주세요.');return{bytes,mime}}
  async function body(req){const chunks=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>7*1024*1024)fail(413,'요청이 너무 커요.');chunks.push(chunk)}try{return JSON.parse(Buffer.concat(chunks).toString()||'{}')}catch{fail(400,'요청 형식을 확인해주세요.')}}
  function send(res,data,status=200){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(data))}
  const server=http.createServer(async(req,res)=>{
    res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('Cache-Control','no-store');res.setHeader('X-Frame-Options','DENY');
    res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self' https://t1.kakaocdn.net; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self'; connect-src 'self' https://*.kakao.com https://*.kakaocdn.net; frame-src https://*.kakao.com; base-uri 'none'; form-action 'self'; frame-ancestors 'none'");
    try {
      const url=new URL(req.url,'http://localhost'),path=url.pathname,method=req.method;
      if(path.startsWith('/api/')){
        rate(req,'api',500);
        if(!['GET','HEAD'].includes(method)){if(req.headers.origin&&req.headers.origin!==origin)fail(403,'허용되지 않은 요청이에요.');if(req.headers['content-type']!=='application/json')fail(415,'JSON 요청이 필요해요.');if(req.headers['sec-fetch-site']==='cross-site')fail(403,'허용되지 않은 요청이에요.')}
        if(path==='/api/config'&&method==='GET')return send(res,{environment,kakaoKey:process.env.KAKAO_JS_KEY||'',kakaoSdk:process.env.KAKAO_SDK_URL||'https://t1.kakaocdn.net/kakao_js_sdk/2.8.5/kakao.min.js',kakaoIntegrity:process.env.KAKAO_SDK_INTEGRITY||'',kakaoImage:process.env.KAKAO_IMAGE_URL||'',origin,year:Number(new Intl.DateTimeFormat('en',{timeZone:'Asia/Seoul',year:'numeric'}).format(clock()))});
        if(path==='/api/session'&&method==='POST'){rate(req,'session',30);await body(req);return send(res,{id:browserSession(req,res)})}
        if(path==='/api/manage/restore'&&method==='POST'){rate(req,'restore',30);const p=await body(req);if(typeof p.token!=='string'||! /^[\w-]{43}$/.test(p.token))fail(404,'비밀 관리 링크를 확인해주세요.');const k=s.one('SELECT book_id FROM management_keys WHERE token_hash=?',hash(p.token));if(!k)fail(404,'비밀 관리 링크를 확인해주세요.');const uid=user(req);s.run('INSERT OR IGNORE INTO book_grants VALUES(?,?)',uid,k.book_id);return send(res,{bookId:k.book_id})}
        if(path==='/api/me'&&method==='GET')return send(res,{id:user(req)});
        if(path==='/api/books'&&method==='GET'){const uid=user(req);return send(res,s.all('SELECT id,sender,recipient,year,status FROM books WHERE owner=? OR id IN (SELECT book_id FROM book_grants WHERE principal=?) ORDER BY created_at DESC',uid,uid))}
        if(path==='/api/books'&&method==='POST'){
          const uid=user(req),p=await body(req),sender=str(p.from,20),recipient=str(p.to,20),year=Number(p.year);if(!Number.isInteger(year)||year<2020||year>2100)fail(422,'연도를 확인해주세요.');
          const id=randomUUID();s.tx(()=>{s.run("INSERT INTO books VALUES(?,?,?,?,?,'draft',1,?)",id,uid,sender,recipient,year,clock().toISOString());for(const[c,g]of draw().entries())s.run('INSERT INTO gifts(book_id,day,type,title,note,source) VALUES(?,?,?,?,?,?)',id,c+1,'coupon',g.title,g.note,g.id);s.event('book_created',{book:id,actor:uid,dedupe:'created:'+id})});return send(res,{...s.book(id),manage:management(id)},201)
        }
        const bm=path.match(/^\/api\/books\/([\w-]+)(?:\/(finalize|share|deactivate|reroll|gifts|manage)(?:\/(\d+)(?:\/(photo))?)?)?$/);
        if(bm){const[,id,action,day,sub]=bm;const b=owner(req,id,method!=='GET'&&!['finalize','deactivate'].includes(action));
          if(!action&&method==='GET')return send(res,s.book(id));
          if(action==='manage'&&method==='GET')return send(res,management(id));
          if(!action&&method==='PATCH'){const p=await body(req),sender=str(p.from,20),recipient=str(p.to,20),year=Number(p.year);if(!Number.isInteger(year)||year<2020||year>2100)fail(422,'연도를 확인해주세요.');checkVersion(id,p.version);s.run('UPDATE books SET sender=?,recipient=?,year=?,version=version+1 WHERE id=?',sender,recipient,year,id);return send(res,s.book(id))}
          if(action==='gifts'){
            const d=dayNumber(day),g=readGift(id,d);if(!g)fail(404,'선물을 찾을 수 없어요.');
            if(sub==='photo'&&method==='GET')return sendPhoto(res,g);
            if(method==='PUT'&&!sub){const p=await body(req);checkVersion(id,p.version);const title=str(p.title,60,true),note=str(p.note,300,true);if(!['coupon','letter'].includes(p.type))fail(422,'선물 종류를 확인해주세요.');const source=p.source??g.source;if(source!==null&&!COUPON_POOL.some(c=>c.id===source))fail(422,'추천 쿠폰을 확인해주세요.');if(source!==g.source&&s.one('SELECT 1 FROM gifts WHERE book_id=? AND source=? AND day<>?',id,source,d))fail(409,'이미 담은 쿠폰이에요.');let img=p.photo===null?{bytes:null,mime:null}:p.photo?photo(p.photo):{bytes:g.photo,mime:g.mime};
              if(g.type===p.type&&g.title===title&&g.note===note&&g.source===source&&((!g.photo&&!img.bytes)||(g.photo&&img.bytes&&Buffer.from(g.photo).equals(img.bytes))))return send(res,s.book(id));
              s.tx(()=>{s.run('UPDATE gifts SET type=?,title=?,note=?,source=?,edited=1,photo=?,mime=? WHERE book_id=? AND day=?',p.type,title,note,source,img.bytes,img.mime,id,d);s.run('UPDATE books SET version=version+1 WHERE id=?',id);s.event('gift_saved',{book:id,actor:b.owner,day:d,kind:p.type,method:'manual'})});return send(res,s.book(id))}
          }
          if(action==='reroll'&&method==='POST'){const p=await body(req);checkVersion(id,p.version);const gifts=s.all('SELECT * FROM gifts WHERE book_id=? ORDER BY day',id);const d=p.day===undefined?null:dayNumber(p.day);const target=gifts.filter(g=>d?g.day===d:!g.edited&&g.type!=='letter');const taken=new Set(gifts.map(g=>g.source));let pool=shuffle(COUPON_POOL.filter(c=>!taken.has(c.id)));s.tx(()=>{for(const g of target){const c=pool.pop();s.run("UPDATE gifts SET type='coupon',title=?,note=?,source=?,edited=0,photo=NULL,mime=NULL WHERE book_id=? AND day=?",c.title,c.note,c.id,id,g.day);s.event('coupon_rerolled',{book:id,actor:b.owner,day:g.day,kind:'coupon',method:'recommended'})}s.run('UPDATE books SET version=version+1 WHERE id=?',id)});return send(res,s.book(id))}
          if(action==='finalize'&&method==='POST'){
            const p=await body(req);const result=s.tx(()=>{const old=s.one('SELECT * FROM shares WHERE book_id=?',id);if(old)return old;checkVersion(id,p.version);const gs=s.all('SELECT * FROM gifts WHERE book_id=?',id);if(gs.length!==25||gs.some(g=>!g.title.trim()||(g.type==='letter'&&!g.note.trim())))fail(422,'비어 있는 선물을 모두 채워주세요.');const raw=token(),link={id:randomUUID(),sealed:s.seal(raw),active:1};s.run('INSERT INTO shares VALUES(?,?,?,?,1)',link.id,id,hash(raw),link.sealed);s.run("UPDATE books SET status='finalized',version=version+1 WHERE id=?",id);s.event('book_finalized',{book:id,actor:b.owner,dedupe:'finalized:'+id});return link});return send(res,{...s.book(id),share:{url:origin+'/gift#'+s.unseal(result.sealed),active:!!result.active}})
          }
          if(action==='share'&&method==='GET'){const link=s.one('SELECT * FROM shares WHERE book_id=?',id);if(!link)fail(404,'먼저 선물을 확정해주세요.');return send(res,{url:origin+'/gift#'+s.unseal(link.sealed),active:!!link.active})}
          if(action==='deactivate'&&method==='POST'){s.run('UPDATE shares SET active=0 WHERE book_id=?',id);return send(res,{ok:true})}
        }
        if(path.startsWith('/api/recipient')){
          const link=share(req),id=link.book_id;
          if(path==='/api/recipient'&&method==='GET')return send(res,s.book(id,true));
          if(path==='/api/recipient/view'&&method==='POST'){const p=await body(req);const visit=str(p.visit,80);if(!/^[\w-]{10,80}$/.test(visit))fail(422,'방문 정보를 확인해주세요.');share(req);s.event('recipient_viewed',{book:id,actor:link.id,dedupe:`view:${id}:${visit}`});return send(res,{ok:true})}
          const rm=path.match(/^\/api\/recipient\/gifts\/(\d+)\/(open|redeem|photo|download)$/);
          if(rm){const d=dayNumber(rm[1]),a=rm[2];released(link,d);const g=readGift(id,d);if(a==='photo'&&method==='GET')return sendPhoto(res,g);
            if(a==='open'&&method==='POST'){s.tx(()=>{const r=s.run('INSERT OR IGNORE INTO receipts(book_id,day,opened_at) VALUES(?,?,?)',id,d,clock().toISOString());if(r.changes)s.event('gift_opened',{book:id,actor:link.id,day:d,kind:g.type,method:g.edited?'manual':'recommended',dedupe:`opened:${id}:${d}`})});return send(res,s.book(id,true))}
            const receipt=s.one('SELECT * FROM receipts WHERE book_id=? AND day=?',id,d);if(!receipt||g.type!=='coupon')fail(409,'먼저 쿠폰을 열어주세요.');
            if(a==='redeem'&&method==='POST'){const p=await body(req);if(typeof p.used!=='boolean')fail(422,'사용 상태를 확인해주세요.');share(req);s.tx(()=>{const current=s.one('SELECT redeemed FROM receipts WHERE book_id=? AND day=?',id,d);if(!!current.redeemed!==p.used){s.run('UPDATE receipts SET redeemed=? WHERE book_id=? AND day=?',+p.used,id,d);s.event(p.used?'coupon_redeemed':'coupon_redemption_undone',{book:id,actor:link.id,day:d,kind:'coupon'})}});return send(res,s.book(id,true))}
            if(a==='download'&&method==='POST'){const p=await body(req);share(req);const attempt=str(p.attempt,80);if(!/^[\w-]{10,80}$/.test(attempt))fail(422,'저장 정보를 확인해주세요.');s.event('coupon_downloaded',{book:id,actor:link.id,day:d,kind:'coupon',dedupe:`download:${id}:${d}:${attempt}`});return send(res,{ok:true})}
          }
        }
        if(path==='/api/events'&&method==='POST'){
          const p=await body(req);const allowed=['landing_view','book_create_started','gift_link_copied','kakao_share_clicked'];if(!allowed.includes(p.name))fail(422,'허용되지 않은 이벤트예요.');const visit=str(p.visit,80);if(!/^[\w-]{10,80}$/.test(visit))fail(422,'방문 정보를 확인해주세요.');let actor=null,book=null;if(p.name!=='landing_view'){actor=user(req);if(p.name!=='book_create_started'){book=str(p.book,80);owner(req,book);if(!s.one('SELECT 1 FROM shares WHERE book_id=? AND active=1',book))fail(409,'활성 링크가 필요해요.')}}s.event(p.name,{book,actor,medium:p.name==='gift_link_copied'?'clipboard':p.name==='kakao_share_clicked'?'kakao':null,dedupe:`${p.name}:${book||actor||''}:${visit}`});return send(res,{ok:true})
        }
        fail(404,'요청을 찾을 수 없어요.');
      }
      if(!['GET','HEAD'].includes(method))fail(405,'허용되지 않은 요청이에요.');
      // Explicit allowlist: no DB, source server, environment files or prototype is web-accessible.
      let file=path==='/'||path==='/gift'||path==='/manage'?'index.html':path.slice(1);
      if(!['index.html','app.js','coupons.js','style.css','service.css','og.png'].includes(file)&&!/^assets\/[\w-]+\.(svg|ttf|txt|jpg|png)$/.test(file))fail(404,'페이지를 찾을 수 없어요.');
      const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.ttf':'font/ttf','.png':'image/png','.jpg':'image/jpeg','.txt':'text/plain'}[extname(file)];
      let bytes=readFileSync(join(root,file));if(file==='index.html')bytes=Buffer.from(bytes.toString().replaceAll('__APP_ORIGIN__',origin));res.writeHead(200,{'Content-Type':mime});res.end(method==='HEAD'?undefined:bytes);
    }catch(e){if(!res.headersSent)send(res,{error:e.status?e.message:'요청을 처리하지 못했어요. 다시 시도해주세요.'},e.status|| (e.code==='ENOENT'?404:500));else res.end()}
  });
  function sendPhoto(res,g){if(!g?.photo)fail(404,'사진이 없어요.');res.writeHead(200,{'Content-Type':g.mime,'Content-Disposition':'inline; filename="memory"'});res.end(Buffer.from(g.photo))}
  return {server,store:s};
}
if(process.argv[1]===fileURLToPath(import.meta.url)){const {server}=createApplication();const port=Number(process.env.PORT||4174);server.listen(port,process.env.HOST||'127.0.0.1',()=>console.log(`산타의 쿠폰북: ${process.env.APP_ORIGIN||'http://127.0.0.1:'+port}`))}
