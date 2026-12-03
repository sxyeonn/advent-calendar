// Gift contents travel in the URL fragment, never in a server request.
import {COUPON_POOL} from './coupons.js';

const MAX_BYTES=64000,MAX_TOKEN=60000;
const badLink=()=>new Error('선물 링크가 올바르지 않거나 일부가 잘렸어요. 받은 링크 전체를 다시 열어주세요.');
function text(value,max,required=false){
  if(typeof value!=='string'||value.length>max||(required&&!value.trim()))throw badLink();
  return value;
}
export function validateGift(value){
  if(!value||value.v!==1||!Array.isArray(value.gifts)||value.gifts.length!==25)throw badLink();
  if(!Number.isInteger(value.year)||value.year<2020||value.year>2100)throw badLink();
  const id=text(value.id,80,true);
  if(!/^[\w-]+$/.test(id))throw badLink();
  return {v:1,id,year:value.year,from:text(value.from,20,true),to:text(value.to,20,true),
    gifts:value.gifts.map(g=>{
      if(!Array.isArray(g)||g.length!==4||!['coupon','letter'].includes(g[1]))throw badLink();
      if(g[0]!==null&&!COUPON_POOL.some(c=>c.id===g[0]))throw badLink();
      return [g[0],g[1],text(g[2],60,true),text(g[3],300,g[1]==='letter')];
    })};
}
function base64(bytes){return btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')}
async function readLimited(stream){
  const reader=stream.getReader(),parts=[];let size=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>MAX_BYTES){await reader.cancel();throw badLink()}parts.push(value)}}finally{reader.releaseLock()}
  const result=new Uint8Array(size);let offset=0;for(const part of parts){result.set(part,offset);offset+=part.length}return result;
}
export async function encodeGift(book){
  const clean=validateGift({v:1,id:book.id,year:book.year,from:book.from,to:book.to,
    gifts:book.gifts.map(g=>[g.id??null,g.type,g.title,g.note])});
  let bytes=new TextEncoder().encode(JSON.stringify(clean)),format='n';
  if(bytes.length>MAX_BYTES)throw badLink();
  if(typeof CompressionStream!=='undefined'){
    bytes=await readLimited(new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip')));format='z';
  }
  const token=format+'.'+base64(bytes);
  if(token.length>MAX_TOKEN)throw new Error('편지 내용이 길어 링크를 만들지 못했어요. 내용을 조금 줄여주세요.');
  return token;
}
export async function decodeGift(token){
  try{
    if(typeof token!=='string'||token.length>MAX_TOKEN||!/^([zn])\.[A-Za-z0-9_-]+$/.test(token))throw badLink();
    const [format,encoded]=token.split('.');
    let bytes=Uint8Array.from(atob(encoded.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
    if(format==='z'){
      if(typeof DecompressionStream==='undefined')throw new Error('이 선물은 최신 Safari, Chrome 또는 Edge에서 열어주세요.');
      bytes=await readLimited(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')));
    }
    if(bytes.length>MAX_BYTES)throw badLink();
    return validateGift(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes)));
  }catch(e){if(e.message?.includes('최신 Safari'))throw e;throw badLink()}
}
