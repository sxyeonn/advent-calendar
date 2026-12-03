// Generic original Christmas art. No names, gift contents, dates or share tokens.
import {deflateSync} from 'node:zlib';
import {writeFileSync} from 'node:fs';
const w=1200,h=630,rgba=Buffer.alloc(w*h*4);
const colors={red:[165,16,37,255],cream:[255,237,189,255],green:[64,109,81,255],pink:[220,129,144,255],gold:[187,139,53,255]};
function rect(x,y,ww,hh,c){for(let j=Math.max(0,y);j<Math.min(h,y+hh);j++)for(let i=Math.max(0,x);i<Math.min(w,x+ww);i++)rgba.set(c,(j*w+i)*4)}
rect(0,0,w,h,colors.red);
rect(50,50,1100,530,colors.cream);rect(55,55,1090,520,colors.red);
function cross(x,y,c){for(let i=0;i<9;i++){rect(x+i,y+i,3,3,c);rect(x+8-i,y+i,3,3,c)}}
for(let y=0;y<27;y++)for(let x=0;x<31;x++){const dx=Math.abs(x-15);if(y>2&&y<24&&dx<=(y%8+4)/1.2&&dx<(y+1)*.7)cross(365+x*15,95+y*15,(x*7+y*17)%11<4?colors.pink:colors.cream)}
rect(584,465,32,60,colors.gold);cross(591,90,colors.gold);
for(const[x,y]of [[280,385],[740,420]]){rect(x,y,130,105,colors.cream);rect(x+54,y,20,105,colors.green);rect(x,y+29,130,16,colors.green);rect(x+32,y-23,30,23,colors.pink);rect(x+67,y-23,30,23,colors.pink)}
function crc(b){let c=0xffffffff;for(const v of b){c^=v;for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xedb88320:0)}return(c^0xffffffff)>>>0}
function chunk(type,b){const t=Buffer.from(type),l=Buffer.alloc(4),c=Buffer.alloc(4);l.writeUInt32BE(b.length);c.writeUInt32BE(crc(Buffer.concat([t,b])));return Buffer.concat([l,t,b,c])}
const header=Buffer.alloc(13);header.writeUInt32BE(w);header.writeUInt32BE(h,4);header[8]=8;header[9]=6;
const rows=Buffer.alloc(h*(1+w*4));for(let y=0;y<h;y++)rgba.copy(rows,y*(1+w*4)+1,y*w*4,(y+1)*w*4);
writeFileSync(new URL('../og.png',import.meta.url),Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',deflateSync(rows)),chunk('IEND',Buffer.alloc(0))]));
