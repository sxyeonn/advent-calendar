import {COUPON_POOL,COUPON_GROUPS} from './coupons.js';
import {createLocalAPI} from './local-store.js?v=20261203-share3';
import {encodeGift} from './share-codec.js?v=20261203-share3';
const $=s=>document.querySelector(s),app=$('#app');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let config={},books=[],data=null,route='home',day=1,bookFilter='all',suggestCategory=Object.keys(COUPON_GROUPS)[0],toastTimer,shareInfo=null,previewDay=25,saveTimer,busy=false,saveError='';
const recipient=location.hash.startsWith('#gift/');
const shareToken=recipient?location.hash.split('/')[1]:'';
const api=createLocalAPI({storage:{getItem:key=>localStorage.getItem(key),setItem:(key,value)=>localStorage.setItem(key,value)},baseURL:location.href,shareToken});
const dirty=new Map();
let queue=Promise.resolve(),shareReady=Promise.resolve(),preparedShareKey='';
function toast(message){$('#toast').textContent=message;$('#toast').classList.add('visible');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').classList.remove('visible'),4000)}
function accept(b){if(data?.id!==b.id){shareInfo=null}data={...b,coupons:b.gifts,created:true};shareInfo=b.share||shareInfo;if(!recipient)try{sessionStorage.setItem('santa-selected-book',b.id)}catch{}}
function serialize(fn){const task=queue.then(fn);queue=task.catch(()=>{});return task}
function status(message){const el=$('#save-status');if(el)el.textContent=message;const banner=$('#save-alert');if(banner){banner.hidden=!saveError;banner.querySelector('span').textContent=saveError}}
function mark(d){dirty.set(d,{...data.coupons[d-1]});saveError='';status('저장 대기 중…');clearTimeout(saveTimer);saveTimer=setTimeout(()=>flush().catch(()=>{}),850)}
async function flush(){clearTimeout(saveTimer);return serialize(async()=>{if(!data||recipient)return;while(dirty.size){const [d,g]=dirty.entries().next().value;status('이 브라우저에 저장 중…');const payload={type:g.type,title:g.title,note:g.note,source:g.id,version:data.version};try{const saved=await api(`/books/${data.id}/gifts/${d}`,{method:'PUT',body:payload});data.version=saved.version;if(dirty.get(d)===g){dirty.delete(d)}saveError='';status(dirty.size?'저장 대기 중…':'이 브라우저에 저장됨')}catch(e){saveError=e.message;status('저장 실패');throw e}}})}
async function go(r){try{await flush();history.pushState(null,'',recipient?'#gift/'+shareToken+'/'+r:'#/'+r);await readRoute()}catch(e){toast(e.message)}}
function readBits(){return recipient?location.hash.slice(1).split('/').slice(2).join('/')||'calendar':location.hash.replace(/^#\/?/,'')||'home'}
async function readRoute(){const bits=readBits().split('/');route=['home','library','setup','progress','editor','share','calendar','open','book','error'].includes(bits[0])?bits[0]:'home';day=Math.max(1,Math.min(25,Number(bits[1])||1));if(recipient&&!['calendar','open','book'].includes(route))route='calendar';if(!data&&['progress','editor','share','calendar','book','open'].includes(route))route='library';if(route==='share')route='progress';if(route==='open'&&data?.coupons[day-1]?.locked)route='calendar';if(recipient&&route==='open'&&!data.read.includes(day)){try{accept(await api(`/recipient/gifts/${day}/open`,{method:'POST',body:{},receive:true}))}catch(e){route='calendar';toast(e.message)}}render();await shareReady;window.scrollTo(0,0)}
const bow=`<svg viewBox="0 0 88 54" fill="none" aria-hidden="true"><path d="M44 29C25 3 1 6 9 21s24 12 35 8C66 1 91 7 79 23S57 34 44 29Zm0 0L18 48m26-19 25 20" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const tree=`<svg viewBox="0 0 90 110" fill="none" aria-hidden="true"><path d="m45 17-17 22h10L20 60h13L12 87q33 15 65 0L57 60h13L52 39h10Z" fill="#fff" stroke="#255f36" stroke-width="4" stroke-linejoin="round"/><path d="M38 95v12h14V95" stroke="#255f36" stroke-width="4"/><path d="m45 0 3 7 8 1-6 5 2 8-7-4-7 4 2-8-6-5 8-1Z" fill="#c52227"/><g fill="#c52227"><circle cx="44" cy="39" r="4"/><circle cx="34" cy="61" r="4"/><circle cx="55" cy="74" r="4"/><circle cx="31" cy="83" r="4"/></g></svg>`;
const gift=`<svg viewBox="0 0 80 90" fill="none" aria-hidden="true"><rect x="11" y="30" width="58" height="51" rx="7" stroke="#255f36" stroke-width="4" fill="#fff"/><path d="M40 30v51M11 47h58M40 30C9 20 25-5 40 30Zm0 0C71 20 55-5 40 30Z" stroke="#c52227" stroke-width="5" stroke-linejoin="round"/></svg>`;

function titleLines(c){if(c.type==='letter')return '너에게 쓴\n작은 편지';const title=c.title.trim(),chars=Array.from(title);if(chars.length<=6)return title+'\n쿠폰';const middle=Math.ceil(chars.length/2);let split=middle;for(let i=0;i<Math.floor(chars.length/5);i++){if(chars[middle-i]===' '){split=middle-i;break}if(chars[middle+i]===' '){split=middle+i;break}}return chars.slice(0,split).join('').trim()+'\n'+chars.slice(split).join('').trim()}
function coupon(c,{hero=false,number=day}={}){return `<div class="coupon ${hero?'hero-ticket':''}" role="img" aria-label="${esc(c.type==='letter'?'너에게 쓴 작은 편지':c.title)} 쿠폰"><img class="coupon-background" src="assets/${c.emoji==='🐟'?'coupon-base.svg':'coupon-blank.svg'}" alt=""><span class="coupon-brand">산타의 쿠폰북</span><span class="coupon-greeting">Merry Christmas!</span><span class="coupon-title" style="--ticket-font:${Math.min(8.6,56/Math.max(...titleLines(c).split('\n').map(s=>s.length)))}cqw">${esc(titleLines(c))}</span>${c.emoji!=='🐟'?`<span class="coupon-doodle" aria-hidden="true">${esc(c.emoji)}</span>`:''}<span class="coupon-stub">LOVE COUPON</span></div>`}function heading(kicker,title,sub=''){return `<div class="page-heading"><p class="eyebrow">${kicker}</p><h1 tabindex="-1">${title}</h1>${sub?`<p class="subcopy">${sub}</p>`:''}</div>`}
function header(){return `<header class="site-header"><a class="wordmark" href="${recipient?'#gift/'+shareToken+'/calendar':'#/home'}">산타의 쿠폰북<small>25 LITTLE CHRISTMAS GIFTS</small></a><nav aria-label="주 메뉴">${recipient||(data&&route!=='home')?`<a href="${recipient?'#gift/'+shareToken:'#'}/calendar" ${route==='calendar'?'aria-current="page"':''}>캘린더</a><a href="${recipient?'#gift/'+shareToken:'#'}/book" ${route==='book'?'aria-current="page"':''}>쿠폰함</a>`:''}${!recipient&&route!=='home'?`<a href="#/library">내 쿠폰북</a>`:''}</nav></header>`}
function hero(){const samples=[{type:'coupon',title:'붕어빵 사주기',emoji:'🐟'},{type:'coupon',title:'꼭 안아주기',emoji:'🤍'},{type:'coupon',title:'다음 영화 고르기',emoji:'🎬'}];return `<section class="christmas-hero" aria-labelledby="intro-title"><div class="intro-copy"><p class="intro-kicker">A LITTLE GIFT, EVERY DAY</p><h1 id="intro-title" tabindex="-1">크리스마스까지,<br>매일 설레게<br>해줄게.</h1><p class="intro-description">붕어빵 사주기부터 꼭 안아주기까지.<br>너를 위한 작은 약속 25개를 선물해요.</p><button class="primary intro-cta" data-action="start">내 마음 담아 선물하기</button><p class="intro-note">이름만 적으면, 25개의 추천 쿠폰이 준비돼요.</p></div><div class="intro-gifts"><span class="intro-handwriting">All I want for Christmas is you</span><div class="intro-ribbon" aria-hidden="true">${bow}</div><div class="intro-ticket-stack">${samples.map((c,i)=>`<div class="intro-ticket intro-ticket-${i}">${coupon(c)}</div>`).join('')}</div><div class="intro-seal" aria-hidden="true"><span>매일 하나씩</span><strong>25</strong><span>작은 설렘</span></div><div class="intro-doodles" aria-hidden="true">${doorDoodle(5)}<span>✧</span>${doorDoodle(18)}</div><p class="intro-gift-caption">링크 하나로 전하는, 우리의 크리스마스.</p></div></section>`}
function validGift(c){return c.title?.trim()&&(c.type!=='letter'||c.note?.trim())}
function count(){return data.coupons.filter(validGift).length}
function doorDoodle(d){
 const paths={
  3:'<path d="M24 64 14 36q-2-8 4-10t11 7L24 15q0-10 9-10t10 10l7 31-5 18Z"/><path d="m22 57 24-6m-19 9-1-5m7 4-1-5m7 4-1-5"/>',
  5:'<path d="M5 35C13 12 37 11 51 29q17-18 13 0l-3 7q11 22-10 8C32 65 9 54 5 35Z"/><circle cx="18" cy="33" r="2" fill="currentColor"/><path d="M32 25q8 5 0 10 9 5 0 11m12-21q8 5 0 10 9 5 0 11M30 7q-5-5 0-9m10 9q-5-5 0-9"/>',
  7:'<path d="M12 31h39v20q-1 14-19 14T12 51ZM51 35q19-1 13 13-3 6-13 6M17 70h40M20 25q-7-5 0-11t0-11m14 20q-7-5 0-11t0-11m10 26q-6-4 0-9"/><path d="M24 43q5-8 10 0 5-8 9 0 1 5-9 11-11-6-10-11Z"/>',
  8:'<path d="M25 66 47 22q6-14-5-18-12-4-18 12l-3 9 9 4 3-9q2-7 6-5t1 7L16 62Z"/><path d="m31 10 12 6m-9 12 9 5m-16 5 10 5m-16 5 10 5m-16 5 10 5"/>',
 12:'<path d="M35 4v62M8 19l54 32M8 51l54-32M26 8l9 9 9-9M26 62l9-9 9 9M9 29l12-3-1-12m41 27-12 3 1 12M9 41l12 3-1 12m41-27-12-3 1-12"/>',
 13:'<path d="M35 0v17m-6 0h12v9H29Z"/><circle cx="35" cy="46" r="23"/><path d="M35 32v28M23 39l24 14m-24 0 24-14"/>',
 15:'<path d="m25 8 27 5-7 33q-3 16-14 18L9 64Q1 57 8 50l19-11Z"/><path d="m23 18 27 5m-19-2 1-9m6 10 1-9m6 10 1-9"/>',
 18:'<path d="M34 61C-8 35 7 4 23 19l11 11 11-11c21-17 35 18-11 42Z"/>',
 20:'<path d="m30 35-14-5 2-8-11-5 4-12 15 10-1 8 10 3Zm8-1 7-16 10 1 1-11 10-2-1 15-8 3 1 10Z"/><circle cx="29" cy="45" r="5"/><circle cx="40" cy="43" r="5"/><circle cx="34" cy="56" r="5"/>'
 };
 if(d===10||d===23)return bow;
 if(d===21)return doorDoodle(7);
 if(d===24)return doorDoodle(18);
 return paths[d]?`<svg viewBox="0 -5 70 80" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[d]}</svg>`:'';
}
function doorMarkup(c,i){
 const d=i+1,locked=recipient?c.locked:d>previewDay,seen=!locked&&data.read.includes(d);
 const date=String(d).padStart(2,'0');
 const label=locked?'잠김':seen?'다시 보기':'선물 열기';
 const content=seen
  ? `<span class="tiny-ticket"><span>LOVE COUPON ♡</span><b>${esc(c.type==='letter'?'작은 편지':c.title)}</b></span>`
  : '<span class="tiny-ticket"><span>LOVE COUPON ♡</span><b>작은 선물</b></span>';
 return `<button class="gift-door ${locked?'locked':'ready'} ${seen?'is-open':''} ${d===25?'special-door':''}" data-open="${d}" aria-label="${data.year}년 12월 ${d}일 ${d===25?'크리스마스 특별 선물 · ':''}${label}">
   ${locked?'':`<span class="door-inside" aria-hidden="true"><span class="inside-label">${date} · ${seen?'열어본 선물':'오늘의 선물'}</span>${content}</span>`}
   <span class="door-flap" aria-hidden="true"><img class="door-paper" src="assets/gift-door.svg" alt=""><span class="door-date">${date}</span>
     ${d===25?`<span class="christmas-bow">${bow}</span><span class="christmas-word">MERRY CHRISTMAS</span>`:`<span class="door-art">${doorDoodle(d)}</span>`}
   </span>
   <span class="door-status">${d===25?'크리스마스 · ':''}${locked?'잠김':seen?'열어봄':'열기'}</span>
 </button>`;
}
function previewBanner(){return !recipient?`<aside class="preview-banner">보내는 사람 미리보기 · 열람·사용 기록에 반영되지 않아요.<label for="preview-day">미리 볼 날짜</label><select id="preview-day">${Array.from({length:25},(_,i)=>`<option value="${i+1}" ${previewDay===i+1?'selected':''}>12월 ${i+1}일</option>`).join('')}</select><a href="#/progress">작성 화면</a></aside>`:''}
function saveAlert(){return `<aside id="save-alert" class="error-banner" role="alert" ${saveError?'':'hidden'}><span>${esc(saveError)}</span><button data-action="retry" class="secondary">다시 저장</button></aside>`}
function render(){let body='';document.title=recipient?'산타의 쿠폰북 · 선물이 도착했어요':'산타의 쿠폰북';
if(route==='home')body=`<main class="intro-main">${hero()}</main>`;
if(route==='library')body=`<main class="stitch-main">${heading('SANTA’S WORKSHOP','나의 쿠폰북','이 브라우저에 저장된 선물이에요. 브라우저 데이터를 지우면 사라져요.')}<div class="library">${books.map(b=>`<button class="library-book" data-load="${esc(b.id)}"><span>${b.year} CHRISTMAS · ${b.status==='draft'?'작성 중':'확정됨'}</span><h2>${esc(b.recipient)}에게</h2><p>${esc(b.sender)} 산타의 25개 선물</p></button>`).join('')||'<p>아직 만든 쿠폰북이 없어요.</p>'}</div><button class="primary" data-action="new">새 쿠폰북 만들기</button></main>`;
if(route==='setup')body=`<main class="narrow">${heading('A GIFT, JUST FOR YOU','누구의 산타가<br>되어볼까요?','이름을 적으면 25개의 작은 약속이 준비돼요.')}<form id="setup-form" class="setup-form"><div class="ribbon-mark">${bow}</div><label for="sender">선물하는 사람</label><input id="sender" name="from" maxlength="20" required value="${esc(data?.from||'')}"><label for="recipient">선물받는 사람</label><input id="recipient" name="to" maxlength="20" required value="${esc(data?.to||'')}"><button class="primary full" type="submit">${data?'이름 저장':'25개의 선물 준비하기'}</button></form></main>`;
if(route==='progress')body=`<main class="wide">${heading('SANTA’S WORKSHOP',esc(data.to)+'에게 줄 작은 약속',`${data.year}년 크리스마스 · ${count()} / 25 준비 완료`)}${saveAlert()}<div class="workshop-toolbar"><button class="refresh-coupons" data-action="redraw"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 7v5h-5M4 17v-5h5"/><path d="M6.1 6.1A8 8 0 0 1 19.5 10M4.5 14A8 8 0 0 0 17.9 17.9"/></svg>새로고침</button></div><div class="workshop-grid">${data.coupons.map((c,i)=>`<button class="mini-coupon ${validGift(c)?'':'invalid-gift'}" data-edit="${i+1}"><span class="mini-date">12월 ${i+1}일</span><span class="mini-emoji">${c.type==='letter'?'💌':esc(c.emoji)}</span><strong>${esc(c.title)||'제목을 채워주세요'}</strong><span class="mini-type">${!validGift(c)?'내용 확인 필요':c.type==='letter'?'편지':c.edited?'직접 쓴 쿠폰':'추천 쿠폰'}</span></button>`).join('')}</div><div class="workshop-bottom"><button class="secondary" data-go="calendar">미리보기</button><button class="primary" data-action="send-gift" disabled>선물 보내기</button></div><dialog id="share-dialog" aria-labelledby="share-title"><div class="share-dialog-header"><h2 id="share-title">선물 보내기</h2><button class="share-dialog-close" data-action="close-share" aria-label="닫기"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button></div><div class="share-link-field"><label for="gift-url">선물 링크</label><input id="gift-url" readonly aria-label="선물 링크"></div><div class="dialog-action"><button class="primary" data-action="copy">링크 복사</button>${navigator.share?'<button class="secondary" data-action="share-link">공유하기</button>':''}</div></dialog></main>`;
if(route==='editor'){const c=data.coupons[day-1];body=`<main class="editor-page"><a class="back-link" href="#/progress">쿠폰북 전체 보기</a>${heading(`DECEMBER ${String(day).padStart(2,'0')}`,'이날의 약속은 뭘로 할까?')}${saveAlert()}<div class="editor-layout"><div class="editor-preview"><div id="live-coupon">${c.type==='letter'?'<div class="letter-preview">💌<p>너에게 쓰는 작은 편지</p></div>':coupon(c)}</div></div><form id="edit-form"><div class="type-tabs" aria-label="내용 종류"><button type="button" data-type="coupon" aria-pressed="${c.type==='coupon'}" class="${c.type==='coupon'?'selected':''}">귀여운 쿠폰</button><button type="button" data-type="letter" aria-pressed="${c.type==='letter'}" class="${c.type==='letter'?'selected':''}">직접 쓴 편지</button></div><label for="coupon-title">${c.type==='letter'?'편지 제목':'쿠폰 제목'}</label><input id="coupon-title" maxlength="60" value="${esc(c.title)}" required><label for="coupon-note">${c.type==='letter'?'전하고 싶은 마음':'살짝 덧붙일 한마디'}</label><textarea id="coupon-note" maxlength="300" rows="6">${esc(c.note)}</textarea><div class="input-meta"><span id="save-status">${dirty.size?'저장 대기 중…':'이 브라우저에 저장됨'}</span><span id="note-count">${c.note.length} / 300</span></div><div class="editor-bottom"><button class="secondary" type="button" data-action="reroll">이 쿠폰 다시 뽑기</button><button class="primary" type="submit">저장하고 돌아가기</button></div><p class="micro">다시 뽑기는 이 날짜의 직접 작성한 내용을 바꿉니다.</p><details class="suggestions"><summary>준비된 쿠폰에서 고르기</summary><label for="suggest-category">추천 쿠폰 종류</label><select id="suggest-category">${Object.keys(COUPON_GROUPS).map(k=>`<option ${k===suggestCategory?'selected':''}>${esc(k)}</option>`).join('')}</select><div class="suggestion-list">${suggestions()}</div></details></form></div><div class="day-pagination"><button class="text-button" data-edit="${day-1}" ${day===1?'disabled':''}>이전 날짜</button><span>${day} / 25</span><button class="text-button" data-edit="${day+1}" ${day===25?'disabled':''}>다음 날짜</button></div></main>`}
if(route==='calendar')body=`<main class="red-calendar"><div class="red-intro"><div class="red-heading-bow">${bow}</div><p class="red-brand">산타의 쿠폰북</p><h1 tabindex="-1">${esc(data.to)}에게 온<br><span>25개의 작은 선물</span></h1><p class="red-subtitle">${esc(data.from)} 산타가 하나씩 담아두었어요.</p></div><section class="giftbox" aria-label="날짜별 선물 문"><svg class="giftbox-outline" viewBox="0 0 800 1000" preserveAspectRatio="none" aria-hidden="true"><path d="M66 39H163Q230 39 278 18Q400-20 522 18Q570 39 637 39H734Q792 39 792 103V968Q792 992 766 992H34Q8 992 8 968V103Q8 39 66 39Z"/></svg><div class="gift-door-grid">${data.coupons.map(doorMarkup).join('')}</div></section><div class="red-calendar-bottom"><button class="cream-button" data-go="book">모아둔 쿠폰 보기</button><p>오늘까지 ${data.read.length}개의 선물을 열었어요</p>${recipient
  ? '<p class="red-unlock-note">매일 한국 시간 자정에 새로운 선물이 열려요.<br>열람·사용 표시는 이 브라우저에 저장돼요.</p>'
  : `<details class="red-demo"><summary>미리 볼 날짜 · 12월 ${previewDay}일</summary>${previewBanner()}</details>`}
 </div></main>`;
if(route==='open'){const c=data.coupons[day-1];body=`<main class="open-page">${previewBanner()}<a class="back-link" href="${recipient?'#gift/'+shareToken:'#'}/calendar">캘린더로 돌아가기</a>${heading(`DECEMBER ${String(day).padStart(2,'0')}`,day===25?'메리 크리스마스!':'오늘의 작은 선물이야.',`${esc(data.to)}에게, ${esc(data.from)} 산타가`)}${c.type==='letter'?`<article class="letter-paper"><h2>${esc(c.title)}</h2><p>${esc(c.note)}</p></article>`:`<div class="reveal-ticket">${coupon(c)}</div><div class="coupon-detail"><span class="category-tag">${esc(c.category)}</span><p>${esc(c.note)}</p><span class="no-expiry">이 약속은 쓸 때까지, 계속 유효해요.</span></div>`}${c.type==='coupon'?`<div class="open-actions"><button class="primary" data-action="download">쿠폰 PNG 저장</button>${recipient?`<button class="secondary" data-use="${day}">${data.used.includes(day)?'사용 완료 · 되돌리기':'사용 완료 표시'}</button>`:''}</div><p class="micro center">열어본 쿠폰은 쿠폰함에 자동으로 모여요.</p>`:''}<div class="day-pagination"><button class="text-button" data-read="${day-1}" ${day===1?'disabled':''}>이전 선물</button><span>${day} / 25</span><button class="text-button" data-read="${day+1}" ${day===25?'disabled':''}>다음 선물</button></div></main>`}
if(route==='book'){const all=data.read.filter(d=>data.coupons[d-1].type==='coupon'),ids=all.filter(d=>bookFilter==='unused'?!data.used.includes(d):bookFilter==='used'?data.used.includes(d):true).sort((a,b)=>a-b);body=`<main class="stitch-main">${previewBanner()}${heading('LITTLE PROMISES, ALL YOURS','차곡차곡, 내 쿠폰함','크리스마스가 지나도 쓸 수 있는 우리의 약속.')}<div class="filter-tabs" aria-label="쿠폰 사용 상태">${[['all','전체 '+all.length],['unused','미사용'],['used','사용 완료']].map(([key,label])=>`<button data-filter="${key}" aria-pressed="${bookFilter===key}" class="${bookFilter===key?'selected':''}">${label}</button>`).join('')}</div>${ids.length?`<ul class="stitch-coupon-list">${ids.map(d=>`<li class="ticket ${data.used.includes(d)?'redeemed':''}"><div><small>12월 ${d}일 · ${data.used.includes(d)?'사용 완료':'미사용'}</small><h2>${esc(data.coupons[d-1].title)}</h2><button class="text-button" data-read="${d}">쿠폰 보기 · PNG 저장</button></div>${recipient?`<button class="secondary" data-use="${d}">${data.used.includes(d)?'되돌리기':'사용 완료'}</button>`:''}</li>`).join('')}</ul>`:'<div class="empty-state"><h2>아직 모아둔 쿠폰이 없어요.</h2><p>캘린더에서 선물을 열어봐요. 편지는 캘린더에서 다시 읽을 수 있어요.</p><button class="primary" data-go="calendar">캘린더 보기</button></div>'}</main>`}
if(route==='error')body=`<main class="narrow">${heading('SPECIAL DELIVERY','선물을 열 수 없어요',esc(saveError||'선물 링크를 다시 확인해주세요.'))}<button class="secondary" data-action="refresh">다시 확인</button></main>`;
app.innerHTML=header()+body;if(route==='progress')shareReady=prepareGiftLink();document.querySelector('h1')?.focus({preventScroll:true});}
function suggestions(){const taken=new Set(data.coupons.filter((_,i)=>i!==day-1).map(c=>c.id));return COUPON_POOL.filter(c=>c.category===suggestCategory&&!taken.has(c.id)).map(c=>`<button type="button" data-pick="${c.id}"><span>${c.emoji}</span><span>${esc(c.title)}</span><span aria-hidden="true">＋</span></button>`).join('')}
async function openDay(d){if(d<1||d>25)return;if(recipient){const b=await api('/recipient',{receive:true});accept(b);const g=data.coupons[d-1];if(g.locked){render();toast(`${data.year}년 12월 ${d}일 한국 시간 자정에 열려요.`);return}accept(await api(`/recipient/gifts/${d}/open`,{method:'POST',body:{},receive:true}))}else{if(d>previewDay){toast(`미리 볼 날짜를 12월 ${d}일 이후로 선택해주세요.`);return}if(!data.read.includes(d))data.read.push(d)}await go('open/'+d)}
async function library(){books=await api('/books');await go('library')}
async function refreshRecipient(){try{const b=await api('/recipient',{receive:true});const changed=!data||data.released!==b.released||JSON.stringify(data.read)!==JSON.stringify(b.read)||JSON.stringify(data.used)!==JSON.stringify(b.used)||route==='error';accept(b);if(changed)await readRoute()}catch(e){saveError=e.message;route='error';render()}}
async function prepareGiftLink(){
 const button=app.querySelector('[data-action="send-gift"]');
 if(!data||count()<25)return;
 const snapshot={id:data.id,year:data.year,from:data.from,to:data.to,gifts:data.coupons};
 const key=JSON.stringify(snapshot);preparedShareKey=key;shareInfo=null;
 try{const token=await encodeGift(snapshot);if(preparedShareKey!==key)return;shareInfo={url:new URL('./',location.href).href+'#gift/'+token+'/calendar'};if(button?.isConnected)button.disabled=false}
 catch(e){toast(e.message)}
}
function showShareLink(){const dialog=$('#share-dialog');$('#gift-url').value=shareInfo.url;dialog.showModal();$('#gift-url').scrollLeft=0;dialog.querySelector('[data-action="copy"]').focus()}
function sendGift(){
 if(!shareInfo)throw Error('선물 내용을 확인한 뒤 다시 눌러주세요.');
 showShareLink();
}
async function shareGiftLink(){
 try{await navigator.share({title:'산타의 쿠폰북',text:'25개의 작은 선물이 도착했어요',url:shareInfo.url})}
 catch(e){if(e.name!=='AbortError')toast('링크 복사 버튼으로 선물을 전달해주세요.')}
}
async function reroll(d){await flush();const b=await api(`/books/${data.id}/reroll`,{method:'POST',body:{day:d,version:data.version}});accept(b);render();await shareReady;toast('새로운 약속을 담았어요.')}
async function pick(id){await flush();const c=COUPON_POOL.find(c=>c.id===id);if(data.coupons.some((g,i)=>i!==day-1&&g.id===id))throw Error('이미 담은 쿠폰이에요.');data.coupons[day-1]={...data.coupons[day-1],...c,edited:true};mark(day);await flush();render()}
app.addEventListener('submit',async e=>{e.preventDefault();if(busy)return;busy=true;const btn=e.submitter;if(btn)btn.disabled=true;try{
if(e.target.id==='setup-form'){const f=new FormData(e.target),payload={from:f.get('from').trim(),to:f.get('to').trim(),year:data?.year||config.year,version:data?.version};accept(await api(data?`/books/${data.id}`:'/books',{method:data?'PATCH':'POST',body:payload}));await go('progress')}
if(e.target.id==='edit-form'){await flush();await go('progress');toast('이 브라우저에 저장했어요.')}
}catch(e){toast(e.message)}finally{busy=false;if(btn?.isConnected)btn.disabled=false}});
app.addEventListener('click',async e=>{const anchor=e.target.closest('a');if(anchor?.getAttribute('href')?.startsWith('#')){e.preventDefault();const raw=anchor.getAttribute('href');const r=recipient?raw.slice(1).split('/').slice(2).join('/'):raw.replace(/^#\/?/,'');if(r==='library')try{await flush();books=await api('/books')}catch(err){toast(err.message);return}await go(r);return}
const b=e.target.closest('button');if(!b||b.disabled||busy)return;const action=b.dataset.action;busy=true;b.disabled=true;try{
if(b.dataset.go)await go(b.dataset.go);
else if(b.dataset.edit)await go('editor/'+b.dataset.edit);
else if(b.dataset.load){await flush();accept(await api('/books/'+b.dataset.load));shareInfo=null;await go('progress')}
else if(b.dataset.open){
 const d=+b.dataset.open,locked=recipient?data.coupons[d-1].locked:d>previewDay;
 if(!locked&&!data.read.includes(d)&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
  const hash=location.hash;
  b.classList.add('opening');
  b.setAttribute('aria-busy','true');
  await new Promise(resolve=>setTimeout(resolve,600));
  if(route!=='calendar'||location.hash!==hash)return;
 }
 await openDay(d);
}
else if(b.dataset.read)await openDay(+b.dataset.read);
else if(b.dataset.filter){bookFilter=b.dataset.filter;render()}
else if(b.dataset.use){const d=+b.dataset.use;accept(await api(`/recipient/gifts/${d}/redeem`,{method:'POST',body:{used:!data.used.includes(d)},receive:true}));render()}
else if(b.dataset.type){data.coupons[day-1].type=b.dataset.type;data.coupons[day-1].edited=true;mark(day);render()}
else if(b.dataset.pick)await pick(b.dataset.pick);
else switch(action){
case'start':await flush();data=null;shareInfo=null;await go('setup');break;
case'new':await flush();data=null;shareInfo=null;await go('setup');break;
case'retry':await flush();toast('이 브라우저에 저장했어요.');break;
case'redraw':await reroll();break;
case'reroll':await reroll(day);break;
case'send-gift':sendGift();break;
case'share-link':await shareGiftLink();break;
case'close-share':$('#share-dialog').close();break;
case'copy':if(!navigator.clipboard?.writeText)throw Error('자동 복사를 지원하지 않는 브라우저예요. 아래 선물 링크를 길게 눌러 복사해주세요.');await navigator.clipboard.writeText(shareInfo.url);toast('선물 링크를 복사했어요.');break;
case'download':await downloadCoupon();break;
case'refresh':if(recipient)await refreshRecipient();else await boot();break;
}
}catch(err){toast(err.message)}finally{busy=false;if(b.isConnected){b.disabled=false;b.removeAttribute('aria-busy');b.classList.remove('opening')}}});
app.addEventListener('input',e=>{if(!['coupon-title','coupon-note'].includes(e.target.id))return;const c=data.coupons[day-1];if(e.target.id==='coupon-title')c.title=e.target.value;else{c.note=e.target.value;$('#note-count').textContent=c.note.length+' / 300'}c.edited=true;mark(day);if(c.type==='coupon')$('#live-coupon').innerHTML=coupon(c)});
app.addEventListener('change',async e=>{try{if(e.target.id==='preview-day'){previewDay=+e.target.value;render()}if(e.target.id==='suggest-category'){suggestCategory=e.target.value;$('.suggestion-list').innerHTML=suggestions()}}catch(err){toast(err.message)}});
async function downloadCoupon(){const c={...data.coupons[day-1]},d=day;try{await document.fonts.load('700 104px Gaegu');await document.fonts.load('400 42px Caveat');const img=new Image();img.src='assets/'+(c.emoji==='🐟'?'coupon-base.svg':'coupon-blank.svg');await img.decode();const canvas=document.createElement('canvas');canvas.width=1800;canvas.height=810;const ctx=canvas.getContext('2d');ctx.scale(1.5,1.5);ctx.drawImage(img,0,0,1200,540);ctx.textAlign='center';ctx.fillStyle='#c52227';ctx.font='700 32px Gaegu';ctx.fillText('산타의 쿠폰북',166,82);ctx.fillStyle='#171717';ctx.font='400 42px Caveat';ctx.fillText('Merry Christmas!',540,90);ctx.fillStyle='#c52227';const lines=titleLines(c).split('\n');let size=104;ctx.font=`700 ${size}px Gaegu`;while(lines.some(s=>ctx.measureText(s).width>535)&&size>12){size--;ctx.font=`700 ${size}px Gaegu`}ctx.fillText(lines[0],490,246);ctx.fillText(lines[1]||'',490,352);if(c.emoji!=='🐟'){ctx.font='56px sans-serif';ctx.fillText(c.emoji,805,278)}ctx.save();ctx.translate(950,402);ctx.rotate(-Math.PI/2);ctx.font='500 25px sans-serif';ctx.fillText('LOVE COUPON',150,0);ctx.restore();const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));if(!blob)throw Error();const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`산타의쿠폰북-${String(d).padStart(2,'0')}.png`;a.click();setTimeout(()=>URL.revokeObjectURL(url),10000);toast('쿠폰 PNG 저장을 시작했어요.');}catch{toast('이미지 저장을 다시 시도해주세요.')}}
document.querySelector('.skip-link')?.addEventListener('click',e=>{e.preventDefault();const main=app.querySelector('main');main?.setAttribute('tabindex','-1');main?.focus()});
window.addEventListener('popstate',()=>{flush().then(readRoute).catch(e=>toast(e.message))});
window.addEventListener('hashchange',()=>{const next=location.hash.startsWith('#gift/');if(next!==recipient||(next&&location.hash.split('/')[1]!==shareToken)){location.reload();return}flush().then(readRoute).catch(e=>toast(e.message))});
window.addEventListener('beforeunload',e=>{if(dirty.size){e.preventDefault();e.returnValue=''}});
async function boot(){try{config=await api('/config');if(recipient){await refreshRecipient();if(data)await readRoute();setInterval(()=>{if(!document.hidden)refreshRecipient()},30000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshRecipient()})}else{books=await api('/books');let selected=books[0];try{selected=books.find(b=>b.id===sessionStorage.getItem('santa-selected-book'))||selected}catch{}if(selected)accept(await api('/books/'+selected.id));await readRoute()}}catch(e){saveError=e.message;route='error';render()}}
boot();
