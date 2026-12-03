import {COUPON_POOL,COUPON_GROUPS} from './coupons.js';
import {encodeGift,decodeGift} from './share-codec.js?v=20261203-share3';

export const BOOKS_KEY='advent-calendar.books.v1';
export const releasedDay=(year,now=new Date())=>Math.max(0,Math.min(25,Math.floor((now.getTime()+9*3600000-Date.UTC(year,11,1))/86400000)+1));
export const opensAt=(year,day)=>new Date(Date.UTC(year,11,day)-9*3600000).toISOString();
export function shuffle(items){
  const copy=[...items];for(let i=copy.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[copy[i],copy[j]]=[copy[j],copy[i]]}return copy;
}
export const draw=()=>shuffle(Object.keys(COUPON_GROUPS).flatMap(category=>shuffle(COUPON_POOL.filter(c=>c.category===category)).slice(0,5))).map(c=>({...c,type:'coupon',edited:false}));
const copy=value=>JSON.parse(JSON.stringify(value));
function input(value,max,required=true){if(typeof value!=='string'||value.length>max||(required&&!value.trim()))throw new Error('입력 내용을 확인해주세요.');return value.trim()}

// Keeps the UI independent of persistence without making any network requests.
export function createLocalAPI({storage,baseURL,shareToken='',now=()=>new Date()}){
  const base=new URL('./',baseURL).href;
  function read(key,fallback){
    let raw;try{raw=storage.getItem(key)}catch{throw new Error('브라우저 저장을 사용할 수 없어요. 사이트의 저장 권한을 허용해주세요.')}
    if(raw===null)return copy(fallback);
    try{return JSON.parse(raw)}catch{throw new Error('브라우저에 저장된 내용을 읽지 못했어요. 기존 데이터를 지우기 전에 다른 브라우저에서 확인해주세요.')}
  }
  function write(key,value){try{storage.setItem(key,JSON.stringify(value))}catch{throw new Error('브라우저에 저장하지 못했어요. 저장 공간과 사이트 저장 권한을 확인한 뒤 다시 저장해주세요.')}}
  function allBooks(){const list=read(BOOKS_KEY,[]);if(!Array.isArray(list))throw new Error('저장된 쿠폰북을 읽지 못했어요.');return list}
  function saveBook(book){const list=allBooks(),index=list.findIndex(b=>b.id===book.id);if(index<0)list.unshift(book);else list[index]=book;write(BOOKS_KEY,list);return copy(book)}
  let decoded,receiptKey;
  async function incoming(){
    if(!decoded){const payload=await decodeGift(shareToken);decoded={...payload,status:'finalized',version:1,
      gifts:payload.gifts.map(([id,type,title,note])=>({...COUPON_POOL.find(c=>c.id===id),id,type,title,note,edited:true}))};
      const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(shareToken));
      receiptKey='advent-calendar.receipts.v1.'+Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
    }
    const receipts=read(receiptKey,{read:[],used:[]});
    if(!Array.isArray(receipts.read)||!Array.isArray(receipts.used))throw new Error('저장된 열람 기록을 읽지 못했어요.');
    const released=releasedDay(decoded.year,now());
    return {...copy(decoded),released,read:receipts.read,used:receipts.used,
      gifts:decoded.gifts.map((g,i)=>i+1>released?{locked:true,opensAt:opensAt(decoded.year,i+1)}:{...g,locked:false})};
  }
  return async function localAPI(path,{method='GET',body={}}={}){
    if(path==='/config')return {year:Number(new Intl.DateTimeFormat('en',{timeZone:'Asia/Seoul',year:'numeric'}).format(now()))};
    if(path==='/events'||path==='/session')return {};
    if(path==='/books'){
      if(method==='GET')return allBooks().map(b=>({id:b.id,sender:b.from,recipient:b.to,year:b.year,status:b.status}));
      if(method==='POST')return saveBook({id:crypto.randomUUID(),from:input(body.from,20),to:input(body.to,20),
        year:Number(new Intl.DateTimeFormat('en',{timeZone:'Asia/Seoul',year:'numeric'}).format(now())),status:'draft',version:1,gifts:draw(),read:[],used:[]});
    }
    if(path.startsWith('/recipient')){
      if(!shareToken)throw new Error('선물 링크를 다시 확인해주세요.');
      const book=await incoming();
      if(path==='/recipient')return book;
      const match=path.match(/^\/recipient\/gifts\/(\d+)\/(open|redeem)$/);
      if(!match||method!=='POST')throw new Error('선물을 열 수 없어요.');
      const d=Number(match[1]);if(d<1||d>25||book.gifts[d-1].locked)throw new Error(`${book.year}년 12월 ${d}일 한국 시간 자정에 열려요.`);
      if(match[2]==='open'){if(!book.read.includes(d))book.read.push(d)}
      else{if(!book.read.includes(d)||book.gifts[d-1].type!=='coupon'||typeof body.used!=='boolean')throw new Error('먼저 쿠폰을 열어주세요.');book.used=book.used.filter(x=>x!==d);if(body.used)book.used.push(d)}
      write(receiptKey,{read:book.read,used:book.used});return book;
    }
    const match=path.match(/^\/books\/([\w-]+)(?:\/(.*))?$/);
    if(!match)throw new Error('요청을 확인해주세요.');
    const book=allBooks().find(b=>b.id===match[1]),action=match[2];
    if(!book)throw new Error('이 브라우저에서 만든 쿠폰북을 찾을 수 없어요.');
    if(method==='GET'){
      if(!action)return copy(book);
      if(action==='share'&&book.shareToken)return {url:base+'#gift/'+book.shareToken+'/calendar'};
      throw new Error('먼저 선물을 확정해주세요.');
    }
    if(action==='finalize'&&book.status==='finalized')return {...copy(book),share:{url:base+'#gift/'+book.shareToken+'/calendar'}};
    if(book.status!=='draft')throw new Error('확정한 선물은 수정할 수 없어요.');
    if(body.version!==book.version)throw new Error('다른 탭에서 내용이 바뀌었어요. 새로고침 후 다시 확인해주세요.');
    if(!action&&method==='PATCH'){book.from=input(body.from,20);book.to=input(body.to,20)}
    else if(action?.startsWith('gifts/')&&method==='PUT'){
      const d=Number(action.slice(6));if(!Number.isInteger(d)||d<1||d>25)throw new Error('날짜를 확인해주세요.');
      if(!['coupon','letter'].includes(body.type))throw new Error('선물 종류를 확인해주세요.');
      const source=COUPON_POOL.find(c=>c.id===body.source);
      if(!source||book.gifts.some((g,i)=>i!==d-1&&g.id===source.id))throw new Error('이미 담았거나 없는 추천 쿠폰이에요.');
      book.gifts[d-1]={...source,type:body.type,title:input(body.title,60,false),note:input(body.note,300,false),edited:true};
    }else if(action==='reroll'&&method==='POST'){
      const d=body.day;if(d!==undefined&&(!Number.isInteger(d)||d<1||d>25))throw new Error('날짜를 확인해주세요.');
      const taken=new Set(book.gifts.map(g=>g.id));const pool=shuffle(COUPON_POOL.filter(c=>!taken.has(c.id)));
      book.gifts=book.gifts.map((g,i)=>(d?i+1===d:!g.edited&&g.type==='coupon')?{...pool.pop(),type:'coupon',edited:false}:g);
    }else if(action==='finalize'&&method==='POST'){
      const token=await encodeGift(book);const latest=allBooks().find(b=>b.id===book.id);if(latest?.version!==book.version)throw new Error('다른 탭에서 내용이 바뀌었어요. 새로고침 후 다시 확인해주세요.');book.shareToken=token;book.status='finalized';book.version++;
      saveBook(book);return {...copy(book),share:{url:base+'#gift/'+token+'/calendar'}};
    }else throw new Error('요청을 확인해주세요.');
    book.version++;return saveBook(book);
  };
}
