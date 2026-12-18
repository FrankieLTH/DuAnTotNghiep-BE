const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {rotate,boundaries,open}=require('../scripts/retention.cjs');
module.exports=async(db,q,id)=>{
 const key=require('node:crypto').randomBytes(32),dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'dbg-qa-'));
 try{
 assert.deepEqual(boundaries('bookings','2027-01-01'),{period:'2027-01-01',cutoff:'2024-01-01'});
 assert.deepEqual(boundaries('audit','2027-03-31'),{period:'2027-01-01',cutoff:'2026-10-01'});
 await q("SET time_zone='+07:00'");
 const [{day}]=await q("SELECT DATE_FORMAT(CURDATE(),'%Y-%m-%d') day");
 const {cutoff}=boundaries('bookings',day);
 const old=(await q("INSERT INTO bookings(booking_code,apartment_id,customer_id,booking_status,booked_start_time,booked_end_time,total_price,check_out_actual,note) VALUES('QA-OLD',?,1,'checked_out','2010-01-01','2010-01-02',111000,'2010-01-02','old'),('QA-EDGE',?,1,'checked_out','2010-01-01',?,111000,?,'edge'),('QA-WAIT',?,1,'confirmed','2010-01-01','2010-01-02',111000,NULL,'waiting')",[id,id,cutoff,cutoff,id])).insertId;
 await q("INSERT INTO booking_guests(bookings_id,guest_type,full_name,date_of_birth,doc_type,doc_number) VALUES(?,'primary','QA','1991-01-01','cccd','001091000122')",[old]);
 await q("INSERT INTO audit_logs(actor,action,entity_type,entity_id,created_at) VALUES('system','QA_OLD','booking',1,'2010-01-01'),('system','QA_EDGE','booking',1,?)",[boundaries('audit',day).cutoff]);
 for(const kind of ['bookings','audit']){
 const file=path.join(dir,kind+'.enc');
 const result=await rotate(db,dir,key,kind);
 assert(result.removed>=1);
 assert((await rotate(db,dir,key,kind)).alreadyVerified);
 assert.throws(()=>open(file,Buffer.alloc(32)));
 }
 const {tables}=open(path.join(dir,'bookings.enc'),key);
 assert(!tables.bookings.some(b=>b.booking_code==='QA-OLD'));
 for(const code of ['QA-EDGE','QA-WAIT'])assert(tables.bookings.some(b=>b.booking_code===code));
 const [row]=await q("SELECT * FROM bookings WHERE id=?",[old]);
 assert(row.is_archived && !row.customer_id && !row.note && Number(row.total_price)===111000);
 assert.equal((await q("SELECT * FROM booking_guests WHERE bookings_id=?",[old])).length,0);
 const logs=open(path.join(dir,'audit.enc'),key).tables.audit_logs;
 assert(!logs.some(l=>l.action==='QA_OLD'));
 await q('CREATE TEMPORARY TABLE restore_audit LIKE audit_logs');
 await q('INSERT INTO restore_audit SET ?',[logs.find(l=>l.action==='QA_EDGE')]);
 assert.equal((await q("SELECT * FROM restore_audit WHERE action='QA_EDGE'")).length,1);
 console.log('PASS encrypted rotations, boundaries, active stay, finance, wrong key, restore and replay');
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
};
