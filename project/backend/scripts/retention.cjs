'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const z = require('node:zlib');
const mysql = require('mysql2/promise');
const assert = require('node:assert/strict');

// Keep the previous three complete calendar years / one complete quarter,
// plus the period in progress. Time boundaries are Vietnam local midnights.
function boundaries(kind, day) {
  assert(['bookings','audit'].includes(kind));
  const [y,m] = day.split('-').map(Number);
  const start = kind==='audit' ? 3*Math.floor((m-1)/3) : 0;
  const date = offset=>new Date(Date.UTC(y,start+offset,1)).toISOString().slice(0,10);
  return {period:date(0),cutoff:date(kind==='audit'?-3:-36)};
}

function open(file,key) {
  const blob=fs.readFileSync(file);
  assert.equal(blob.subarray(0,4).toString(),'DBG1');
  const cipher=crypto.createDecipheriv('aes-256-gcm',key,blob.subarray(4,16));
  cipher.setAuthTag(blob.subarray(16,32));
  return JSON.parse(z.gunzipSync(Buffer.concat([cipher.update(blob.subarray(32)),cipher.final()])));
}

function seal(file,key,doc) {
  const nonce=crypto.randomBytes(12);
  const cipher=crypto.createCipheriv('aes-256-gcm',key,nonce);
  const payload=JSON.stringify(doc);
  const data=Buffer.concat([cipher.update(z.gzipSync(payload)),cipher.final()]);
  const fd=fs.openSync(file,'wx',0o600);
  try {
    fs.writeFileSync(fd,Buffer.concat([Buffer.from('DBG1'),nonce,cipher.getAuthTag(),data]));
    fs.fsyncSync(fd);
  } finally {fs.closeSync(fd)}
  if(JSON.stringify(open(file,key))!==payload)throw Error('Archive verification failed');
}

async function snapshot(db,kind) {
  const read=async sql=>(await db.query({sql,dateStrings:true,jsonStrings:true}))[0];
  if(kind==='audit')return {audit_logs:await read('SELECT * FROM audit_logs ORDER BY id')};
  const tables={bookings:await read('SELECT * FROM bookings WHERE is_archived=0 ORDER BY id')};
  for(const [name,fk] of Object.entries({booking_guests:'bookings_id',booking_rooms:'bookings_id',
    booking_services:'booking_id',maintenance_cases:'booking_id'})){
    tables[name]=await read('SELECT x.* FROM '+name+' x JOIN bookings b ON b.id=x.'+fk+' WHERE b.is_archived=0');
  }
  // Never retain ID images, raw OCR or door codes in periodic exports.
  for(const g of tables.booking_guests){g.doc_image_front=null;g.doc_image_back=null;g.ocr_raw=null}
  tables.booking_room_assignments=await read('SELECT a.id,a.booking_room_id,a.room_id,a.started_at,a.ended_at,a.staff_id,a.reason FROM booking_room_assignments a JOIN booking_rooms r ON r.id=a.booking_room_id JOIN bookings b ON b.id=r.bookings_id WHERE b.is_archived=0');
  return tables;
}

async function rotate(db,dir,key,kind) {
  const query=async(sql,params=[]) => (await db.query(sql,params))[0];
  await query("SET time_zone='+07:00'");
  const [{day,dbName}]=await query("SELECT DATE_FORMAT(CURDATE(),'%Y-%m-%d') day,DATABASE() dbName");
  const {period,cutoff}=boundaries(kind,day);
  const file=path.join(dir,kind+'.enc');
  const lock='retention:'+dbName;
  if(Number((await query('SELECT GET_LOCK(?,0) ok',[lock]))[0].ok)!==1)throw Error('Backup busy');
  try {
    if(fs.existsSync(file)){
      const last=open(file,key);
      assert(last.kind===kind&&last.dbName===dbName&&last.period<=period);
      if(last.period===period)return {kind,period,alreadyVerified:true};
    }
    await query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
    await db.beginTransaction();
    const tmp=file+'.pending', before=file+'.before';
    try {
      for(const name of [tmp,before])if(fs.existsSync(name))fs.unlinkSync(name);
      const audit=kind==='audit';
      const due=audit ? 'created_at < ?' :
        "is_archived=0 AND booking_status IN ('checked_out','cancelled','expired') AND COALESCE(check_out_actual,cancelled_at,booked_end_time) < ? AND NOT EXISTS (SELECT 1 FROM refunds r WHERE r.booking_id=bookings.id AND r.status IN ('requested','approved')) AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.booking_id=bookings.id AND (p.payment_status='pending' OR JSON_EXTRACT(p.provider_data,'$.review_required')=true)) AND COALESCE(JSON_SEARCH(checkout_data,'one','pending',NULL,'$.requests[*].status'),JSON_SEARCH(checkout_data,'one','reviewing',NULL,'$.requests[*].status')) IS NULL";
      const ids=(await query('SELECT id FROM '+(audit?'audit_logs':'bookings')+' WHERE '+due+' ORDER BY id FOR UPDATE',[cutoff])).map(x=>x.id);
      const meta={version:1,kind,period,cutoff,dbName,day,removed:ids.length};
      // Only proceed if the encrypted pre-cleanup copy can be read back.
      if(ids.length)seal(before,key,{...meta,tables:await snapshot(db,kind)});
      for(let n=0;n<ids.length;n+=250){
        const args=[ids.slice(n,n+250)];
        if(audit) {
          await query('DELETE FROM audit_logs WHERE id IN (?)',args);
        } else {
          await query('DELETE FROM booking_guests WHERE bookings_id IN (?)',args);
          await query('DELETE FROM maintenance_cases WHERE booking_id IN (?)',args);
          await query('DELETE FROM closure_notices WHERE booking_id IN (?)',args);
          await query('DELETE FROM lock_pin WHERE booking_id IN (?)',args);
          await query('UPDATE booking_room_assignments a JOIN booking_rooms r ON r.id=a.booking_room_id SET a.reason=NULL WHERE r.bookings_id IN (?)',args);
          await query('UPDATE booking_services SET note=NULL WHERE booking_id IN (?)',args);
          // Keep the non-identifying booking and amounts required by financial foreign keys.
          await query('UPDATE bookings SET is_archived=1,customer_id=NULL,user_id=NULL,lock_email=NULL,guests_list=NULL,checkout_data=NULL,note=NULL,cancel_reason=NULL,stay_reason=NULL,front_desk_key=NULL WHERE id IN (?)',args);
        }
      }
      const tables=await snapshot(db,kind);
      seal(tmp,key,{...meta,tables});
      await db.commit();
      fs.renameSync(tmp,file);
      if(fs.existsSync(before))fs.unlinkSync(before);
      return {...meta,rows:tables[audit?'audit_logs':'bookings'].length};
    } catch(e) {await db.rollback();throw e}
  } finally {await query('SELECT RELEASE_LOCK(?)',[lock])}
}

async function run(){
  const [kind,action='run']=process.argv.slice(2);
  assert(['bookings','audit'].includes(kind));
  process.umask(0o077);
  const dir=process.env.STATE_DIRECTORY;
  const key=fs.readFileSync(path.join(process.env.CREDENTIALS_DIRECTORY,'archive.key'));
  assert.equal(key.length,32);
  if(action==='verify'||action==='export'){
    const {tables,...meta}=open(path.join(dir,kind+'.enc'),key);
    assert.equal(kind,meta.kind);
    if(action==='export'){
      assert(!process.stdout.isTTY);
      process.stdout.write(JSON.stringify({...meta,tables}));
    } else console.log({...meta,counts:Object.fromEntries(Object.entries(tables).map(([k,v])=>[k,v.length]))});
    return;
  }
  assert.equal(action,'run');
  const env=require('dotenv').parse(fs.readFileSync(path.resolve(__dirname,'../.env')));
  const db=await mysql.createConnection({host:env.DB_HOST,port:env.DB_PORT,user:env.DB_USERNAME,password:env.DB_PASSWORD,database:env.DB_DATABASE,dateStrings:true,jsonStrings:true,supportBigNumbers:true,bigNumberStrings:true});
  try{console.log(await rotate(db,dir,key,kind))}finally{await db.end()}
}
module.exports={open,rotate,boundaries};
if(require.main===module)run().catch(e=>{console.error('Retention failed',e.code||e.name);process.exitCode=1});
