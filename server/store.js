import { DatabaseSync } from 'node:sqlite';
import { randomBytes, randomUUID, createHash, createCipheriv, createDecipheriv } from 'node:crypto';
import { COUPON_POOL, COUPON_GROUPS } from '../coupons.js';
export const hash = s => createHash('sha256').update(s).digest('hex');
export const token = () => randomBytes(32).toString('base64url');
export function releasedDay(year, now = new Date()) {
  const local = new Date(now.getTime() + 9 * 3600000);
  const start = Date.UTC(year, 11, 1);
  return Math.max(0, Math.min(25, Math.floor((local.getTime() - start) / 86400000) + 1));
}
export const opensAt = (year, day) => new Date(Date.UTC(year, 11, day) - 9 * 3600000).toISOString();
export const shuffle = a => a.map(x=>({x,r:randomBytes(4).readUInt32BE()})).sort((a,b)=>a.r-b.r).map(o=>o.x);
export function draw() { return shuffle(Object.keys(COUPON_GROUPS).flatMap(category=>shuffle(COUPON_POOL.filter(c=>c.category===category)).slice(0,5))); }
export function createStore(path, key, environment, clock) {
  const db = new DatabaseSync(path);
  db.exec(`PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,email TEXT UNIQUE NOT NULL,password TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY,user_id TEXT REFERENCES users(id),expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS books(id TEXT PRIMARY KEY,owner TEXT NOT NULL REFERENCES users(id),sender TEXT NOT NULL,recipient TEXT NOT NULL,year INTEGER NOT NULL CHECK(year BETWEEN 2020 AND 2100),status TEXT NOT NULL CHECK(status IN ('draft','finalized')),version INTEGER NOT NULL DEFAULT 1,created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS gifts(book_id TEXT REFERENCES books(id),day INTEGER CHECK(day BETWEEN 1 AND 25),type TEXT CHECK(type IN ('coupon','letter')),title TEXT NOT NULL,note TEXT NOT NULL CHECK(length(note)<=300),source TEXT,edited INTEGER NOT NULL DEFAULT 0,photo BLOB,mime TEXT,PRIMARY KEY(book_id,day));
CREATE TABLE IF NOT EXISTS management_keys(book_id TEXT PRIMARY KEY REFERENCES books(id),token_hash TEXT UNIQUE NOT NULL,sealed TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS book_grants(principal TEXT REFERENCES users(id),book_id TEXT REFERENCES books(id),PRIMARY KEY(principal,book_id));
CREATE TABLE IF NOT EXISTS shares(id TEXT PRIMARY KEY,book_id TEXT UNIQUE REFERENCES books(id),token_hash TEXT UNIQUE NOT NULL,sealed TEXT NOT NULL,active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS receipts(book_id TEXT,day INTEGER,opened_at TEXT NOT NULL,redeemed INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(book_id,day),FOREIGN KEY(book_id,day) REFERENCES gifts(book_id,day));
CREATE TABLE IF NOT EXISTS events(id TEXT PRIMARY KEY,name TEXT NOT NULL,book_id TEXT,actor TEXT,day INTEGER,kind TEXT,method TEXT,medium TEXT,environment TEXT NOT NULL,created_at TEXT NOT NULL,dedupe TEXT UNIQUE);
CREATE INDEX IF NOT EXISTS event_funnel ON events(environment,name,book_id);
CREATE TRIGGER IF NOT EXISTS immutable_gifts BEFORE UPDATE ON gifts WHEN (SELECT status FROM books WHERE id=OLD.book_id)='finalized' BEGIN SELECT RAISE(ABORT,'finalized'); END;
CREATE TRIGGER IF NOT EXISTS immutable_delete BEFORE DELETE ON gifts WHEN (SELECT status FROM books WHERE id=OLD.book_id)='finalized' BEGIN SELECT RAISE(ABORT,'finalized'); END;
CREATE TRIGGER IF NOT EXISTS immutable_insert BEFORE INSERT ON gifts WHEN (SELECT status FROM books WHERE id=NEW.book_id)='finalized' BEGIN SELECT RAISE(ABORT,'finalized'); END;
CREATE TRIGGER IF NOT EXISTS immutable_book BEFORE UPDATE ON books WHEN OLD.status='finalized' BEGIN SELECT RAISE(ABORT,'finalized'); END;`);
  const one = (sql,...args) => db.prepare(sql).get(...args);
  const all = (sql,...args) => db.prepare(sql).all(...args);
  const run = (sql,...args) => db.prepare(sql).run(...args);
  function tx(fn){db.exec('BEGIN IMMEDIATE');try{const v=fn();db.exec('COMMIT');return v}catch(e){db.exec('ROLLBACK');throw e}}
  function event(name,{book=null,actor=null,day=null,kind=null,method=null,medium=null,dedupe=null}={}) {
    run('INSERT OR IGNORE INTO events VALUES(?,?,?,?,?,?,?,?,?,?,?)',randomUUID(),name,book,actor,day,kind,method,medium,environment,clock().toISOString(),dedupe);
  }
  function seal(value){const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key,iv);const body=Buffer.concat([c.update(value,'utf8'),c.final()]);return Buffer.concat([iv,c.getAuthTag(),body]).toString('base64')}
  function unseal(value){const b=Buffer.from(value,'base64'),c=createDecipheriv('aes-256-gcm',key,b.subarray(0,12));c.setAuthTag(b.subarray(12,28));return Buffer.concat([c.update(b.subarray(28)),c.final()]).toString('utf8')}
  function gift(row){const c=COUPON_POOL.find(c=>c.id===row.source);return {day:row.day,type:row.type,title:row.title,note:row.note,id:row.source,edited:!!row.edited,emoji:c?.emoji||'🎁',category:c?.category||'직접 쓴 마음',hasPhoto:!!row.has_photo}}
  function book(id,recipient=false){const b=one('SELECT * FROM books WHERE id=?',id);if(!b)return null;const release=releasedDay(b.year,clock());const receipts=all('SELECT * FROM receipts WHERE book_id=?',id);return {id:b.id,from:b.sender,to:b.recipient,year:b.year,status:b.status,version:b.version,released:release,serverNow:clock().toISOString(),gifts:all('SELECT *,photo IS NOT NULL AS has_photo FROM gifts WHERE book_id=? ORDER BY day',id).map(g=>recipient&&g.day>release?{day:g.day,locked:true,opensAt:opensAt(b.year,g.day)}:{...gift(g),locked:false,opensAt:opensAt(b.year,g.day)}),read:receipts.map(r=>r.day),used:receipts.filter(r=>r.redeemed).map(r=>r.day)} }
  return {db,one,all,run,tx,event,seal,unseal,book,gift};
}
