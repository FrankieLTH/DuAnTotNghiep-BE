/* Run after build with BOOKING_QA_MYSQL_PORT pointing to a disposable loopback MySQL 8 instance. */
require('reflect-metadata');
require('../register-paths.cjs');
const assert = require('node:assert/strict');
const { randomBytes, randomUUID } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const net = require('node:net');
const bcrypt = require('bcrypt');
const mysql = require('mysql2/promise');
const { Module, ValidationPipe } = require('@nestjs/common');
const { NestFactory } = require('@nestjs/core');
const { ConfigModule } = require('@nestjs/config');
const { TypeOrmModule } = require('@nestjs/typeorm');
const { DataSource, DefaultNamingStrategy } = require('typeorm');
const dist = '../dist/backend/src/';
const entities = ['room', 'user', 'booking'].flatMap((name) =>
  Object.values(require(dist + 'entities/' + name + '.entity')),
);
const { AdminModule } = require(dist + 'modules/admin/admin.module');
const { ClosureService } = require(dist + 'modules/admin/closure.service');
const { PaymentsService } = require(dist + 'modules/payments/payments.service');
const { AuthModule } = require(dist + 'modules/auth/auth.module');
const { RoomsModule } = require(dist + 'modules/rooms/rooms.module');
const { RoomInventoryService } = require(dist + 'modules/rooms/room-inventory.service');
const { hourlyCharge, nearbyRooms } = require('../dist/shared/front-desk.js');
const options = {
  host: '127.0.0.1',
  port: Number(process.env.BOOKING_QA_MYSQL_PORT),
  user: 'root',
  password: process.env.BOOKING_QA_MYSQL_PASSWORD || '',
};
assert(options.port > 1024 && ![3306, 3307].includes(options.port));
const database = 'property_qa_' + randomBytes(6).toString('hex');
const messages = [];
let failSMTP = true;
const smtp = net.createServer((socket) => {
  socket.write('220 local ESMTP\r\n');
  let buf = '',
    data = false,
    recipient = '';
  socket.on('data', (chunk) => {
    buf += chunk.toString();
    while (true) {
      const sep = data ? '\r\n.\r\n' : '\r\n';
      const pos = buf.indexOf(sep);
      if (pos < 0) return;
      const line = buf.slice(0, pos);
      buf = buf.slice(pos + sep.length);
      if (data) {
        messages.push({ recipient, line });
        data = false;
        socket.write('250 accepted\r\n');
        continue;
      }
      if (/^RCPT/i.test(line)) {
        recipient = line;
        if (failSMTP) {
          socket.write('450 retry\r\n');
          continue;
        }
      }
      if (/^DATA/i.test(line)) {
        data = true;
        socket.write('354 send\r\n');
      } else if (/^QUIT/i.test(line)) socket.end('221 bye\r\n');
      else socket.write('250 local\r\n');
    }
  });
});
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function main() {
  let app,
    db,
    seed,
    created = false;
  try {
    const room = (id, floor, roomNumber) => ({ id, floor, roomNumber });
    const a = room(1, 1, 'B101'),
      b = room(2, 2, 'B202'),
      c = room(3, 2, 'B203'),
      d = room(4, 4, 'B401');
    assert.deepEqual(
      nearbyRooms([
        [a, b],
        [d, c],
      ]).map((r) => r.id),
      [2, 3],
    );
    assert.deepEqual(
      nearbyRooms([[a], [b, c]]).map((r) => r.id),
      [1, 2],
    );
    assert.deepEqual(
      nearbyRooms([[c], [room(8, 2, 'B240'), room(9, 2, 'B204')]]).map((r) => r.id),
      [3, 9],
    );
    const start = new Date('2026-10-10T03:00:00Z');
    assert.deepEqual(hourlyCharge(600000, start, new Date(+start + 140 * 60000)), {
      hours: 3,
      total: 360000,
    });
    assert.deepEqual(hourlyCharge(600000, start, new Date(+start + 361 * 60000)), {
      hours: 7,
      total: 600000,
    });
    console.log('PASS nearby rooms, fixed room preferences and hourly rounding beyond six hours');
    db = await mysql.createConnection(options);
    await db.query('CREATE DATABASE ?? CHARACTER SET utf8mb4', [database]);
    created = true;
    await db.query('USE ??', [database]);
    const q = async (sql, values = []) => (await db.query(sql, values))[0];
    const config = {
      type: 'mysql',
      ...options,
      username: 'root',
      database,
      entities,
      namingStrategy: new (class extends DefaultNamingStrategy {
        tableName(target, explicit) {
          return super.tableName(target, explicit).toLowerCase();
        }
      })(),
    };
    seed = new DataSource(config);
    await seed.initialize();
    await seed.synchronize();
    await seed.destroy();
    await require('../scripts/migrate-admin-crud.cjs').migrateAdminCrud(db);
    await q(
      'ALTER TABLE room_amenities DROP PRIMARY KEY, ADD COLUMN id INT AUTO_INCREMENT PRIMARY KEY FIRST, MODIFY room_id INT NULL, ADD COLUMN room_types_id INT NULL',
    );
    await q('CREATE VIEW apartment AS SELECT * FROM apartments');
    await q('ALTER TABLE room_types ADD UNIQUE KEY uq_room_type_branch (id,apartment_id)');
    await q(
      'ALTER TABLE rooms ADD CONSTRAINT fk_room_type_in_same_branch FOREIGN KEY(room_type_id,apartment_id) REFERENCES room_types(id,apartment_id)',
    );
    await q("INSERT INTO apartments(name,address,hotline) VALUES('Cơ sở cũ','Huế','0901234567')");
    await q("INSERT INTO room_types(apartment_id,name,base_price,max_occupancy) VALUES(1,'Studio',600000,2)");
    await q("INSERT INTO rooms(apartment_id,room_type_id,room_number,floor) VALUES(1,1,'B101',1)");
    const migration = readFileSync(join(__dirname, '../migrations/025_property_inventory.sql'), 'utf8');
    for (const statement of migration.replace(/^--.*$/gm, '').split(';'))
      if (statement.trim()) await q(statement);
    assert.equal((await q('SELECT grade_id FROM room_types WHERE id=1'))[0].grade_id, 1);
    assert.equal((await q('SELECT label FROM branch_floors WHERE apartment_id=1'))[0].label, 'Tầng 1');
    console.log('PASS migration with legacy room and branch FK');
    await q("INSERT INTO roles(role_id,role_name) VALUES(1,'admin'),(2,'manager')");
    for (const file of ['026_inventory_integrity.sql', '027_front_desk_stays.sql']) {
      const sql = readFileSync(join(__dirname, '../migrations', file), 'utf8');
      for (const statement of sql.replace(/^--.*$/gm, '').split(';'))
        if (statement.trim()) await q(statement);
    }
    const password = randomBytes(16).toString('hex');
    const hash = await bcrypt.hash(password, 5);
    for (const [role, branch, name] of [
      [1, null, 'admin'],
      [2, 1, 'manager'],
      [2, null, 'orphan'],
      [3, 1, 'reception'],
    ])
      await q('INSERT INTO staff(role_id,apartment_id,email,full_name,password_hash) VALUES(?,?,?,?,?)', [
        role,
        branch,
        name + '@example.invalid',
        name,
        hash,
      ]);
    await q(
      "INSERT INTO customer(full_name,email,wallet_balance) VALUES('Test','guest@example.invalid',50000)",
    );
    await q("INSERT INTO payment_methods(method_name,provider_code,is_active) VALUES('Test','test',1)");
    await q("INSERT INTO room_features(name,category) VALUES('View biển','view')");
    await q("INSERT INTO amenities(name,category) VALUES('Wifi','Chung')");
    await q('CREATE TABLE room_groups (id INT PRIMARY KEY)');
    await q('INSERT INTO room_groups(id) VALUES(1)');
    await q('ALTER TABLE rooms ADD room_group_id INT NULL, ADD CONSTRAINT qa_legacy_location_fk FOREIGN KEY(room_group_id) REFERENCES room_groups(id)');
    await q('UPDATE rooms SET room_group_id=1');
    const roomAdminMigration = readFileSync(join(__dirname, '../migrations/028_room_amenities_and_location_groups.sql'), 'utf8');
    for (let attempt = 0; attempt < 2; attempt++)
      for (const statement of roomAdminMigration.replace(/^--.*$/gm, '').split(';'))
        if (statement.trim()) await q(statement);
    for (const statement of readFileSync(join(__dirname, '../migrations/029_branch_floor_default.sql'), 'utf8').split(';'))
      if (statement.trim()) await q(statement);
    for (const statement of readFileSync(join(__dirname, '../migrations/030_room_retirements.sql'), 'utf8').split(';'))
      if (statement.trim()) await q(statement);
    for (const statement of readFileSync(join(__dirname, '../migrations/031_floor_templates.sql'), 'utf8').split(';'))
      if (statement.trim()) await q(statement);
    for (const statement of readFileSync(join(__dirname, '../migrations/032_price_zones.sql'), 'utf8').split(';'))
      if (statement.trim()) await q(statement);
    await q(readFileSync(join(__dirname, '../migrations/034_maintenance_cases.sql'), 'utf8'));
    assert.equal((await q('SELECT floor_position FROM rooms WHERE room_number="B101"'))[0].floor_position,1);
    assert.equal((await q('SHOW TABLES LIKE "room_groups"')).length, 0);
    assert.equal((await q('SHOW COLUMNS FROM rooms LIKE "room_group_id"')).length, 0);
    assert.equal((await q('SELECT COUNT(*) total FROM amenities'))[0].total, 7);
    await new Promise((r) => smtp.listen(0, '127.0.0.1', r));
    Object.assign(process.env, {
      NODE_ENV: 'test',
      SMTP_HOST: '127.0.0.1',
      SMTP_PORT: String(smtp.address().port),
      SMTP_USER: '',
      SMTP_PASS: '',
      SMTP_SECURE: 'false',
      JWT_SECRET: randomBytes(30).toString('hex'),
    });
    class TestApp {}
    Module({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        TypeOrmModule.forRoot(config),
        AuthModule,
        AdminModule,
        RoomsModule,
      ],
    })(TestApp);
    app = await NestFactory.create(TestApp, { logger: false, abortOnError: false });
    app.setGlobalPrefix('api');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        transform: true,
        transformOptions: { enableImplicitConversion: true },
      }),
    );
    await app.listen(0, '127.0.0.1');
    const origin = await app.getUrl();
    let auth;
    async function ask(path, method = 'GET', body, expected = [200, 201], token = auth) {
      const res = await fetch(origin + '/api' + path, {
        method,
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: 'Bearer ' + token } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      });
      const json = await res.json();
      assert(
        expected.includes(res.status),
        method + ' ' + path + ' ' + res.status + ' ' + JSON.stringify(json).slice(0, 250),
      );
      return json;
    }
    const login = async (name) =>
      (await ask('/auth/admin/login', 'POST', { email: name + '@example.invalid', password })).access_token;
    auth = await login('admin');
    const manager = await login('manager'),
      orphan = await login('orphan');
    const branch = {
      branch_code: 'T2', rooms_per_floor: 4,
      name: 'Đồi Mây',
      address: 'Vũng Tàu',
      hotline: '0901234567',
      floors: [4, 3, 2].map((count, i) => ({
        label: 'Tầng ' + (i + 1),
        floor: i + 1,
        numbers: Array.from({ length: count }, (_, j) => String((i + 1) * 100 + j + 1)),
      })),
    };
    await ask(
      '/admin/branches',
      'POST',
      { ...branch, floors: [...branch.floors, { floor: 4, label: 'T4', numbers: ['P101'] }] },
      [409],
    );
    assert.equal((await ask('/admin/branches')).length, 1);
    const {nextRoomPrefix}=require('../dist/shared/rooms.js');
    assert.equal(nextRoomPrefix(['','','','','','A']),'G');
    assert.equal(nextRoomPrefix(['A','B','C','D','E','F']),'G');
    assert.equal(nextRoomPrefix(['A','B','D']),'E');
    assert.equal(nextRoomPrefix(['Z']),'AA');
    const { id, room_prefix } = await ask('/admin/branches', 'POST', branch);
    assert.equal(room_prefix,'B');
    await ask('/admin/branches','POST',{...branch,branch_code:'STALE',name:'STALE',room_prefix:'B'},[409]);
    console.log('PASS prefix sequence, legacy entries, gaps, Z to AA, stale request');
    await ask('/admin/branches', 'POST', branch, [409]);
    const base = '/admin/branches/' + id;
    const board = () => ask(base + '/board');
    const configure = (data, expected, who) => ask(base + '/configuration', 'PUT', data, expected, who);
    const refs = (list) => list.map((r) => ({ id: r.room_id, version: r.updated_at }));
    assert.equal((await q('SELECT rooms_per_floor FROM apartments WHERE id=?',[id]))[0].rooms_per_floor,4);
    await configure({floors:[{floor:4,label:'Test',numbers:Array.from({length:492},(_,i)=>'Q'+(10000+i))}]},[400]);
    let rooms = (await board()).rooms;
    assert.equal(rooms.length, 9);
    assert.equal((await ask('/apartments')).length, 1);
    await ask(base + '/board', 'GET', null, [403], manager);
    await ask('/admin/branches/1/board', 'GET', null, [403], orphan);
    await ask('/admin/branches/1/board', 'GET', null, [200], manager);
    await configure({ visibility: 'active' }, [400]);
    await configure({ rooms: refs(rooms), grade_id: 1 }, [403], manager);
    await ask('/admin/rooms/' + rooms[0].room_id + '/maintenance', 'PUT', { enabled: false }, [403], manager);
    await ask('/admin/rooms/1', 'DELETE', null, [404]);
    await ask('/admin/room-types/1', 'DELETE', null, [404]);
    console.log('PASS CN01/PQ01 branch creation, rollback, authorization, retired delete routes');
    await configure({ rooms: refs(rooms), grade_id: 1 });
    const assignedRooms = await ask('/admin/grades/1/rooms');
    assert.equal(assignedRooms.length,10);
    assert.equal(new Set(assignedRooms.map(r=>r.branch_id)).size,2);
    assert.deepEqual(assignedRooms.filter(r=>r.branch_id===id).map(r=>r.room_id).sort(),rooms.map(r=>r.room_id).sort());
    await ask('/admin/grades/1/rooms','GET',null,[403],manager);
    console.log('PASS grade room assignments across branches and manager isolation');
    await configure({ visibility: 'active' });
    await configure({ rooms: refs(rooms), hidden: true }, [409]);
    rooms = (await board()).rooms;
    await configure({ rooms: refs(rooms.slice(0, 1)), feature_ids: [1], note: 'gần biển' });
    const physical = rooms[0].room_id;
    assert.equal((await ask('/rooms/' + physical)).features[0].name, 'View biển');
    assert.equal((await ask('/rooms/' + rooms[1].room_id)).features.length, 0);
    const [g] = await ask('/admin/grades');
    await ask('/admin/grades', 'POST', {
      ...g,
      description: 'Chung',
      base_price: 650000,
      area: 26,
      child_surcharge: 0,
      extra_bed_price: 0,
      is_active: true,
      amenity_ids: [1],
    });
    assert((await ask('/rooms')).every((r) => Number(r.base_price) === 650000 && r.amenities.length === 1));
    await ask('/admin/amenities', 'GET', null, [403], manager);
    assert((await ask('/admin/amenities')).some((item) => item.name === 'Máy sấy tóc'));
    const amenity = await ask('/admin/amenities', 'POST', { name: 'Bàn làm việc', category: 'Trong phòng' });
    await ask('/admin/amenities', 'POST', { name: ' bàn làm việc ' }, [409]);
    await ask('/admin/amenities/' + amenity.id, 'PUT', { name: 'Bàn làm việc', category: 'Nội thất' });
    async function gradePayload() {
      const [grade] = await ask('/admin/grades');
      return {
        ...grade,
        base_price: Number(grade.base_price),
        extra_bed_price: Number(grade.extra_bed_price),
        child_surcharge: Number(grade.child_surcharge),
        is_active: true,
      };
    }
    await ask('/admin/grades', 'POST', {
      ...(await gradePayload()),
      amenity_ids: [1, amenity.id],
    });
    assert((await ask('/rooms/' + physical)).amenities.some((a) => a.id === amenity.id));
    for (const is_active of [false, false, true]) {
      await ask('/admin/amenities/' + amenity.id + '/visibility', 'PUT', { is_active });
      assert.equal((await ask('/amenities')).some((a) => a.id === amenity.id), is_active);
      assert.equal((await ask('/rooms/' + physical)).amenities.some((a) => a.id === amenity.id), is_active);
    }
    const updatedGrade = await gradePayload();
    assert.deepEqual(updatedGrade.amenity_ids, [1, amenity.id]);
    await ask('/admin/grades', 'POST', { ...updatedGrade, amenity_ids: [1] });
    console.log('PASS shared amenity catalog, duplicate and permission checks, hide/show with assignments preserved');
    await configure({ floors: [{ ...branch.floors[0], numbers: [], hidden: true }] });
    await ask('/rooms/' + physical, 'GET', null, [404]);
    await configure({ floors: [{ ...branch.floors[0], numbers: [], hidden: false }] });
    await configure({ visibility: 'hidden' });
    await ask('/rooms/' + physical, 'GET', null, [404]);
    await configure({ visibility: 'active' });
    assert.equal((await ask('/rooms')).length, 10);
    console.log('PASS HP01/PH01/AN01 shared grade, room-only feature, visibility');
    const date = (days) => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
    const extra = {
      code: 'DLX',
      name: 'Deluxe',
      description: '',
      is_active: true,
      images: [],
      amenity_ids: [],
      bed_config: 'King',
      base_price: 850000,
      area: 30,
      max_occupancy: 2,
      child_capacity: 1,
      max_extra_beds: 0,
      extra_bed_price: 0,
      child_surcharge: 0,
    };
    const {validateGuestDocument,bedCapacity}=require('../dist/shared/occupancy');
    for (const n of [8,9,10,11,12,13]) {
      assert.equal(validateGuestDocument('1'.repeat(n),25,true,true).valid,n>=9&&n<=12);
      assert.equal(validateGuestDocument('1'.repeat(n),25,true).valid,n===12);
    }
    assert.deepEqual(bedCapacity(1,2),{bed_config:'1 giường đơn, 2 giường đôi',max_occupancy:5,child_capacity:5});
    await ask('/admin/grades','POST',{...extra,single_beds:0,double_beds:0},[400]);
    console.log('PASS bed capacity, empty bed rejection and counter-only ID lengths');
    const multi = new FormData();
    multi.append('payload', JSON.stringify({...extra,single_beds:1,double_beds:2}));
    multi.append(
      'images',
      new Blob(
        [
          Buffer.from(
            'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aVxQAAAAASUVORK5CYII=',
            'base64',
          ),
        ],
        { type: 'image/png' },
      ),
      'test.png',
    );
    const uploaded = await fetch(origin + '/api/admin/grades', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + auth },
      body: multi,
    });
    assert.equal(uploaded.status, 201);
    const newId = (await uploaded.json()).id;
    const newGrade = (await ask('/admin/grades')).find((g) => g.id === newId);
    assert.equal(newGrade.bed_config,'1 giường đơn, 2 giường đôi');
    assert.equal(newGrade.max_occupancy,5);
    assert.equal(newGrade.child_capacity,5);
    assert.deepEqual(await ask('/admin/grades/'+newId+'/rooms'),[]);
    assert.equal(newGrade.images.length, 1);
    assert.equal((await fetch(newGrade.images[0])).status, 200);
    await ask('/admin/grades', 'POST', extra, [403], manager);
    const sold = await q(
      "INSERT INTO bookings(booking_code,apartment_id,customer_id,booking_status,booked_start_time,booked_end_time,total_price) VALUES('QA-SLOTS',?,1,'confirmed',?,?,1200000)",
      [id, date(32) + ' 14:00:00', date(33) + ' 12:00:00'],
    );
    await q('INSERT INTO booking_rooms(bookings_id,room_types_id) VALUES ?', [
      Array.from({ length: 8 }, () => [sold.insertId, rooms[0].room_type_id]),
    ]);
    rooms = (await board()).rooms;
    await ask(base+'/retirements/preview','POST',{room_ids:rooms.slice(-2).map(x=>x.room_id),start:date(30)},[409]);
    {
      const path=base+'/templates';
      const limit=await ask(path,'POST',{name:'Capacity',is_default:false,items:[1,2].map(floor_position=>({floor_position,grade_id:newId,feature_ids:[]}))});
      const proposal=await ask(path+'/'+limit.id+'/preview','POST',{revision:1,floors:[1]});
      assert(proposal.warning?.includes('QA-SLOTS'),JSON.stringify(proposal));
      await ask(path+'/'+limit.id+'/confirm','POST',{revision:1,floors:[1],token:proposal.token},[409]);
      await ask(path+'/'+limit.id+'/remove','POST',{revision:1});
    }
    await configure({ rooms: refs(rooms.slice(-2)), grade_id: newId }, [409]);
    await configure({ rooms: refs(rooms.slice(-1)), grade_id: newId });
    await q("UPDATE bookings SET booking_status='cancelled' WHERE id=?", [sold.insertId]);
    console.log('PASS grade upload and capacity check for eight unassigned slots');
    const schedule = { start: date(8), end: date(9), reason: 'Sửa cơ sở' };
    await q("UPDATE staff SET apartment_id=? WHERE role_id=3",[id]);
    for (const statement of readFileSync(join(__dirname,'../migrations/035_staff_operations.sql'),'utf8').replace(/^--.*$/gm,'').split(';'))
      if (statement.trim()) await q(statement);
    assert.equal((await q('SELECT * FROM roles WHERE role_id=3')).length,0);
    const operations=await login('reception');
    await ask(base+'/configuration','PUT',{},[403],operations);
    await ask('/admin/bookings/manual-hold','POST',{},[403]);
    await ask(base+'/front-desk/hourly','POST',{},[403]);
    await ask(base+'/closure/preview','POST',{start:date(125),reason:'Test'},[403],manager);
    const preview = (body) => ask(base + '/closure/preview', 'POST', body);
    const confirm = (body, expected) => ask(base + '/closure/confirm', 'POST', body, expected);
    const booking = async (code, offset, status = 'confirmed') => {
      const result = await q(
        'INSERT INTO bookings(booking_code,apartment_id,customer_id,booking_status,booked_start_time,booked_end_time,total_price) VALUES(?,?,1,?,?,?,1200000)',
        [code, id, status, date(offset) + ' 14:00:00', date(offset + 1) + ' 12:00:00'],
      );
      await q('INSERT INTO booking_rooms(bookings_id,room_types_id,room_id) VALUES(?,?,?)', [
        result.insertId,
        rooms[0].room_type_id,
        physical,
      ]);
      return result.insertId;
    };
    const affected = await booking('QA-PAID', 7);
    await q('INSERT INTO booking_rooms(bookings_id,room_types_id,room_id) VALUES(?,?,?)', [
      affected,
      rooms[1].room_type_id,
      rooms[1].room_id,
    ]);
    await booking('QA-OUTSIDE', 10);
    const hold = await booking('QA-HOLD', 9, 'pending_payment');
    await q('UPDATE customer SET wallet_reserved=10000 WHERE customer_id=1');
    await q('INSERT INTO payments(booking_id,payment_method_id,amount,provider_data) VALUES(?,1,300000,?)', [
      hold,
      JSON.stringify({ wallet_reserved: 10000, order_code: 1234 }),
    ]);
    await q(
      "INSERT INTO transaction(booking_id,type,amount) VALUES(?,'payment',1200000),(?,'refund',200000)",
      [affected, affected],
    );
    await q(
      "INSERT INTO refunds(booking_id,refund_amount,status) VALUES(?,200000,'processed'),(?,500000,'requested')",
      [affected, affected],
    );
    const details = await preview(schedule);
    assert.equal(details.impacts.length, 2);
    assert.equal(details.total, 1000000);
    const input = { ...schedule, token: details.token, password };
    await confirm({ ...input, password: 'wrong' }, [403]);
    await confirm({ ...input, reason: 'changed' }, [409]);
    const wallet = async () =>
      Number((await q('SELECT wallet_balance FROM customer WHERE customer_id=1'))[0].wallet_balance);
    assert.equal(await wallet(), 50000);
    assert.equal((await q('SELECT * FROM closure_notices')).length, 0);
    await q(
      "CREATE TRIGGER fail_notice BEFORE INSERT ON closure_notices FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='injected failure'",
    );
    await confirm(input, [500]);
    await q('DROP TRIGGER fail_notice');
    assert.equal(await wallet(), 50000);
    console.log('PASS BT01/BT02 preview, wrong password, stale input, injected rollback');
    const race = await Promise.allSettled([confirm(input), confirm(input)]);
    assert.equal(race.filter((r) => r.status === 'fulfilled').length, 1, JSON.stringify(race));
    await confirm(input, [409]);
    assert.equal(await wallet(), 1050000);
    assert.equal(
      Number((await q('SELECT wallet_reserved FROM customer WHERE customer_id=1'))[0].wallet_reserved),
      0,
    );
    assert.equal(
      (await q("SELECT booking_status FROM bookings WHERE booking_code='QA-OUTSIDE'"))[0].booking_status,
      'confirmed',
    );
    assert.equal((await q('SELECT COUNT(*) n FROM closure_notices'))[0].n, 2);
    const payment = new PaymentsService(app.get(DataSource));
    const state = {
      id: 'QA-LATE',
      amount: 300000,
      orderCode: 1234,
      amountPaid: 300000,
      amountRemaining: 0,
      status: 'PAID',
    };
    await payment.applyState(1, state);
    await payment.applyState(1, state);
    assert.equal(await wallet(), 1350000);
    console.log('PASS HT01/HT02 concurrent confirmations, partial refund, holds, late callback replay');
    for (let i = 0; i < 60; i++) {
      if (!(await q('SELECT id FROM closure_notices WHERE attempts=0')).length) break;
      await delay(50);
    }
    await delay(100);
    assert.equal(messages.length, 0);
    failSMTP = false;
    await q('UPDATE closure_notices SET next_try=NOW()');
    await app.get(ClosureService).deliver();
    await app.get(ClosureService).deliver();
    assert.equal(messages.length, 2);
    for (const msg of messages) {
      assert.match(msg.recipient, /guest@example.invalid/);
      const [header, ...lines] = msg.line.split('\r\n\r\n');
      const body = lines.join('\r\n\r\n');
      const decoded = /encoding: base64/i.test(header)
        ? Buffer.from(body, 'base64').toString()
        : Buffer.from(
            body
              .replace(/=\r\n/g, '')
              .replace(/=([0-9A-F]{2})/gi, (_, v) => String.fromCharCode(parseInt(v, 16))),
            'latin1',
          ).toString();
      assert.match(decoded, /thành thật xin lỗi/);
      assert.match(decoded, /QA-(PAID|HOLD)/);
    }
    assert.equal(await wallet(), 1350000);
    console.log('PASS SMTP failure, retry, recipient, apology body, no duplicate wallet credit');
    assert.equal((await payment.walletHistory(1)).length, 2);
    assert.equal((await payment.walletHistory(999)).length, 0);
    assert((await ask('/admin/room-types')).length === 3);
    const periods =
      '?apartment_id=' + id + '&check_in=' + date(8) + '&check_out=' + date(9) + '&stay_type=fullday';
    assert.deepEqual(await ask('/rooms/basket-options' + periods), []);
    await ask(base + '/closure/preview', 'POST', { ...schedule, start: date(20), end: date(21) }, [409]);
    await ask(base, 'PUT', { operation: 'active' });
    const offers = await ask('/rooms/basket-options' + periods);
    assert.equal(offers[0].basePricePerNight, 650000);
    const block = { room_id: physical, start: date(16), end: date(17), reason: 'Vệ sinh' };
    const maintenance = await booking('QA-ROOM', 16);
    await q("INSERT INTO transaction(booking_id,type,amount) VALUES(?,'payment',420000)", [maintenance]);
    const mismatch = await preview(block);
    assert.match(mismatch.impacts[0].blocked,/CSKH/);
    assert.equal(mismatch.impacts[0].contact.room,rooms[0].room_number);
    await confirm({...block,password,token:mismatch.token},[409]);
    const report={...block,report_care:true,token:mismatch.token,password};
    const waiting=async()=> (await ask('/admin/bookings?tab=maintenance_pending')).items;
    await confirm({...report,password:'invalid'},[403]);
    assert.equal((await waiting()).length,0);
    assert.equal((await confirm(report)).reported,1);
    await confirm(report,[409]);
    assert.equal((await waiting())[0].maintenance_cases[0].room_id,physical);
    assert.equal((await board()).blocks.length,0);
    await q('INSERT INTO physical_room_features(room_id,feature_id) SELECT room_id,1 FROM rooms WHERE apartment_id=? AND room_id<>? AND room_type_id=? ON DUPLICATE KEY UPDATE enabled=1',[id,physical,rooms[0].room_type_id]);
    const relocation = await preview(block);
    assert.equal(relocation.total,0);
    const target=relocation.impacts[0].move;
    assert(target && target.id!==physical);
    const batchMove=await preview({start:block.start,end:block.end,reason:block.reason,room_ids:[physical,rooms[1].room_id]});
    assert(batchMove.impacts[0].move && ![physical,rooms[1].room_id].includes(batchMove.impacts[0].move.id));
    assert.equal(await wallet(), 1350000);
    assert.equal((await q('SELECT booking_status FROM bookings WHERE id=?', [maintenance]))[0].booking_status, 'confirmed');
    assert.equal(messages.length, 2);
    const batch = { room_ids: [physical, rooms[1].room_id], start: date(18), end: date(19), reason: 'QA' };
    const batchPreview = await preview(batch);
    assert.equal(batchPreview.total, 0);
    await confirm({ ...batch, room_ids: [physical], token: batchPreview.token }, [409]);
    await confirm({ ...batch, token: batchPreview.token });
    const scheduled = (await board()).blocks.filter(b => batch.room_ids.includes(b.room_id));
    assert.equal(scheduled.length, 2);
    const setupToken=auth; auth=operations;
    for (const b of scheduled) await ask('/admin/rooms/' + b.room_id + '/blocks/' + b.id + '/end', 'PUT', {});
    await confirm({...block,token:relocation.token},[409]);
    await confirm({...block,token:(await preview(block)).token});
    assert.equal((await waiting()).length,0);
    assert.equal((await q('SELECT room_id FROM booking_rooms WHERE bookings_id=?',[maintenance]))[0].room_id,target.id);
    assert.equal(await wallet(),1350000);
    for (let i=0;i<50 && messages.length<3;i++) await delay(50);
    assert.equal(messages.length,3);
    const [notice]=await q('SELECT body FROM closure_notices WHERE booking_id=?',[maintenance]);
    assert(notice.body.includes(target.number));
    const [moveBlock]=(await board()).blocks;
    await ask('/admin/rooms/'+physical+'/blocks/'+moveBlock.id+'/end','PUT',{});
    await q('UPDATE booking_rooms SET room_id=? WHERE bookings_id=?',[physical,maintenance]);
    await q("UPDATE rooms SET status='maintenance' WHERE apartment_id=? AND room_id<>? AND room_type_id=?",[id,physical,rooms[0].room_type_id]);
    const indefinite = { ...block, end: null };
    for(const input of [block,indefinite]){
      const blocked=await preview(input);
      assert.equal(blocked.total,0);
      assert.match(blocked.impacts[0].blocked,/CSKH/);
      await confirm({...input,token:blocked.token,password},[409]);
    }
    assert.equal(await wallet(),1350000);
    assert.equal(messages.length,3);
    const manual=await booking('QA-CARE-MOVE',22);
    const pendingRefund=await preview(indefinite);
    await confirm({...indefinite,report_care:true,token:pendingRefund.token,password});
    await q("UPDATE rooms SET status='available' WHERE apartment_id=? AND room_id<>? AND room_type_id=?",[id,physical,rooms[0].room_type_id]);
    assert.equal((await waiting()).length,2);
    const manualUrl='/admin/bookings/'+manual;
    const staleRefund=await ask(manualUrl+'/maintenance-refund/preview','POST',{});
    const candidates=await ask(manualUrl+'/room-candidates');
    assert.equal(candidates.rooms.find(r=>r.room_id===physical).is_available,false);
    const destination=candidates.rooms.find(r=>r.is_available);
    assert(destination);
    await ask(manualUrl+'/change-room','PUT',{new_room_id:destination.room_id,reason:'Khách đồng ý chuyển phòng'});
    assert.deepEqual((await waiting()).map(b=>b.id),[maintenance]);
    await ask(manualUrl+'/maintenance-refund/confirm','POST',{token:staleRefund.token,password},[409]);
    await q("UPDATE bookings SET booking_status='cancelled' WHERE id=?",[manual]);
    const refundUrl='/admin/bookings/'+maintenance+'/maintenance-refund/';
    await ask(refundUrl+'preview','POST',{},[403],manager);
    const quoteCare=await ask(refundUrl+'preview','POST',{});
    assert.equal(quoteCare.amount,420000);
    await ask(refundUrl+'confirm','POST',{token:quoteCare.token,password:'wrong'},[403]);
    await ask(refundUrl+'confirm','POST',{token:'expired',password},[409]);
    assert.equal(await wallet(),1350000);
    await ask(refundUrl+'confirm','POST',{token:quoteCare.token,password});
    await ask(refundUrl+'confirm','POST',{token:quoteCare.token,password},[409]);
    assert.equal(await wallet(),1770000);
    assert.equal((await waiting()).length,0);
    console.log('PASS maintenance CSKH password, pending queue, relocation, refund permission, net wallet and replay protection');
    await confirm({...indefinite,token:(await preview(indefinite)).token});
    await q('DELETE FROM physical_room_features WHERE room_id IN (?) AND room_id<>?',[rooms.map(r=>r.room_id),physical]);
    console.log('PASS maintenance preserves features, no refund on mismatch and CSKH contact');
    const [rb] = (await board()).blocks;
    await ask('/admin/rooms/' + physical + '/blocks/' + rb.id + '/end', 'PUT', {}, [403], manager);
    await ask('/admin/rooms/' + physical + '/blocks/' + rb.id + '/end', 'PUT', {});
    assert.equal((await board()).blocks.length, 0);
    await q("UPDATE rooms SET status='maintenance',housekeeping='dirty' WHERE room_id=?", [physical]);
    await q("INSERT INTO room_blocks(room_id,from_at,to_at,reason) VALUES(?,NOW()+INTERVAL 10 DAY,NULL,'Lịch tương lai')", [physical]);
    const endPath=base+'/maintenance/end';
    const group={room_ids:[physical,rooms[1].room_id]};
    await ask(endPath,'PUT',group,[403],manager);
    await ask(endPath,'PUT',group,[403],setupToken);
    await ask(endPath,'PUT',group,[409]);
    assert.equal((await board()).rooms.find(r=>r.room_id===physical).status,'maintenance');
    await q("INSERT INTO room_blocks(room_id,from_at,to_at,reason) VALUES(?,NOW()-INTERVAL 1 HOUR,NULL,'QA')",[rooms[1].room_id]);
    assert.equal((await ask(endPath,'PUT',group)).ended,2);
    assert.equal((await board()).blocks.length,1);
    await q("UPDATE rooms SET status='maintenance' WHERE room_id=?", [physical]);
    console.log('PASS atomic multi-room reopen, rollback, scope and future schedule');
    const reopen = await ask('/admin/rooms/' + physical + '/maintenance', 'PUT', { enabled: false });
    assert.equal(reopen.status, 'available');
    assert.equal(reopen.closed_blocks, 0);
    assert.equal((await board()).rooms.find((r) => r.room_id === physical).housekeeping, 'dirty');
    const [future] = (await board()).blocks;
    assert.equal(future.reason, 'Lịch tương lai');
    await ask('/admin/rooms/' + physical + '/blocks/' + future.id + '/end', 'PUT', {});
    await q("INSERT INTO room_blocks(room_id,from_at,to_at,reason) VALUES(?,NOW()-INTERVAL 1 HOUR,NULL,'Đang bảo trì')", [physical]);
    const closeActive = await ask('/admin/rooms/' + physical + '/maintenance', 'PUT', { enabled: false });
    assert.equal(closeActive.closed_blocks, 1);
    assert.equal((await board()).blocks.length, 0);
    await q("UPDATE rooms SET housekeeping='clean' WHERE room_id=?", [physical]);
    auth=setupToken;
    console.log('PASS reopen a legacy maintenance status and an active block while preserving housekeeping and future schedules');
    await configure({ floors: [{ floor: 4, label: 'Tầng 4', numbers: ['401'] }] });
    assert.equal((await board()).rooms.length, 10);
    const stay = await booking('QA-STAY', 11, 'checked_in');
    const closing = { start: date(10), reason: 'Tạm đóng' };
    const locked = await preview(closing);
    assert(locked.impacts.some((b) => b.blocked));
    await confirm({ ...closing, password, token: locked.token }, [409]);
    await q("UPDATE bookings SET booking_status='checked_out' WHERE id=?", [stay]);
    const last = await preview(closing);
    await confirm({ ...closing, password, token: last.token });
    for (let i = 0; i < 50; i++) {
      if ((await q('SELECT COUNT(*) n FROM closure_notices WHERE sent_at IS NOT NULL'))[0].n === 4) break;
      await delay(50);
    }
    assert.equal(messages.length, 4);
    assert.equal((await q('SELECT COUNT(*) n FROM closure_notices WHERE sent_at IS NOT NULL'))[0].n, 4);
    assert.deepEqual(
      await ask(
        '/rooms/basket-options?apartment_id=' +
          id +
          '&check_in=' +
          date(60) +
          '&check_out=' +
          date(61) +
          '&stay_type=fullday',
      ),
      [],
    );
    console.log(
      'PASS scheduled block, role scope, stay conflict, indefinite closure, guest inventory, wallet history and fourth email',
    );
    await ask(base, 'PUT', { operation: 'active' });
    const reception=operations;
    await ask(base+'/front-desk/arrival-warnings','GET',null,[403],manager);
    assert.equal((await ask('/admin/branches','GET',null,[200],reception)).length,1);
    const temp={start:date(250),reason:'Chi nhánh tạm đóng'};
    const planClose=await ask(base+'/closure/preview','POST',temp,[201],operations);
    await ask(base+'/closure/confirm','POST',{...temp,token:planClose.token,password},[201],operations);
    await ask(base+'/reopen','PUT',{},[403],manager);
    await ask(base+'/reopen','PUT',{},[200],operations);
    console.log('PASS manager direct closure and reopen, branch isolation and setup-only admin');
    const pair={master_id:3,duplicate_id:2};
    await ask('/admin/customers/merge/preview','POST',pair,[403],reception);
    await q("INSERT INTO customer(full_name,email,wallet_balance) VALUES('Test','other@example.invalid',15000),('Test','master@example.invalid',5000)");
    const merge=await ask('/admin/customers/merge/preview','POST',pair);
    const mergeBody={...pair,password,token:merge.token};
    await ask('/admin/customers/merge','POST',mergeBody,[403],manager);
    await q("UPDATE customer SET wallet_reserved=100 WHERE customer_id=2");
    await ask('/admin/customers/merge','POST',mergeBody,[409]);
    await q("UPDATE customer SET wallet_reserved=0 WHERE customer_id=2");
    await ask('/admin/customers/merge','POST',mergeBody);
    assert.equal(Number((await q('SELECT wallet_balance FROM customer WHERE customer_id=3'))[0].wallet_balance),20000);
    const refundOrder=await booking('QA-DESK-REFUND',120);
    await q("INSERT INTO transaction(booking_id,type,amount) VALUES(?,'payment',400000)",[refundOrder]);
    const req=await q("INSERT INTO audit_logs(actor,action,entity_type,entity_id) VALUES('test','CUSTOMER_BOOKING_REQUEST','BOOKINGS',?)",[refundOrder]);
    const endpoint='/admin/customer-requests/'+req.insertId;
    const response={status:'approved',staff_reply:'Đã kiểm tra và đồng ý hoàn tiền.'};
    const setRequest=type=>q('UPDATE bookings SET checkout_data=? WHERE id=?',[JSON.stringify({requests:[{id:req.insertId,type,status:'pending',reason:'Yêu cầu kiểm thử'}]}),refundOrder]);
    await setRequest('cancel');
    await ask(endpoint,'PUT',response,[403]);
    await setRequest('refund');
    await ask(endpoint,'PUT',{...response,status:'rejected'},[404],manager);
    await q('DELETE FROM audit_logs WHERE id=?',[req.insertId]);
    const cashBefore=await wallet();
    await ask(endpoint,'PUT',response,[200],reception);
    await ask(endpoint,'PUT',response,[409],reception);
    assert.equal(await wallet(),cashBefore+200000);
    console.log('PASS manager direct refund confirmation and no double credit');
    await ask('/admin/customers/merge','POST',mergeBody,[409]);
    console.log('PASS restricted merge, pending balance and replay guard');
    await ask('/admin/bookings/expire-overdue-holds', 'POST', {}, [403], reception);
    await ask('/admin/dashboard-stats','GET',null,[200],reception);
    const metrics=await ask('/admin/dashboard-stats?period=month&apartment_id='+id);
    assert.equal(metrics.report.received-metrics.report.returned,metrics.revenue);
    assert(metrics.report.returned>=200000 && metrics.report.available>=0);
    console.log('PASS branch report, transaction totals and reception access');
    const offerPath = base + '/front-desk/offers';
    const hourlyEnd=new Date(Date.now()+10*3600000).toISOString().slice(0,16); // 3 hours from now in UTC+7
    const offer = async (kind, from, to) =>
      ask(offerPath, 'POST', { kind, from, to, check_out:kind==='hourly'?hourlyEnd:to+(kind==='daily'?'T16:45':'T10:35'), adults: 1, children: 0 }, [201], reception);
    assert((await offer('overnight', date(22), date(23))).length);
    for (let d = 22; d < 25; d++) assert((await offer('daily', date(d), date(d))).length);
    const overnight = (await offer('overnight', date(22), date(23)))[0];
    for(const bad of [undefined,date(23),date(23)+'T25:00',date(23)+'T12:60']){
      await ask('/admin/bookings/manual-hold','POST',{apartment_id:id,room_type_id:overnight.room_type_id,num_rooms:1,
        check_in:date(22),check_out:bad,adults:1,children:0,booking_type:'overnight',guest_name:'QA'},[400],reception);
    }
    await ask(offerPath,'POST',{kind:'daily',from:date(22),to:date(22),check_out:date(22)+'T07:00',adults:1,children:0},[400],reception);
    const cashBooking = await ask(
      '/admin/bookings/manual-hold',
      'POST',
      {
        apartment_id: id,
        room_type_id: overnight.room_type_id,
        num_rooms: 1,
        check_in: date(22),
        check_out: date(23)+'T10:35',
        adults: 1,
        children: 0,
        booking_type: 'overnight',
        guest_name: 'Khách quầy qua đêm', guest_cccd:'1234567890',guest_phone:'0981112223',
      },
      [201],
      reception,
    );
    assert.equal(
      (
        await ask(
          '/admin/bookings/' + cashBooking.id + '/record-payment',
          'POST',
          { amount: cashBooking.total_price, payment_method: 'counter_cash', room_ids: [overnight.room_id] },
          [201],
          reception,
        )
      ).status,
      'confirmed',
    );
    assert.equal((await q('SELECT TIME(booked_end_time) t FROM bookings WHERE id=?',[cashBooking.id]))[0].t,'10:35:00');
    const receipt=await ask('/admin/bookings/'+cashBooking.id);
    assert(receipt.apartment_name);
    assert.equal(receipt.customer_phone,'0981112223');
    await q("UPDATE bookings SET checkout_data=JSON_OBJECT('booker',JSON_OBJECT('phone','0981112224')) WHERE id=?",[cashBooking.id]);
    assert.equal((await ask('/admin/bookings/'+cashBooking.id)).customer_phone,'0981112224');
    console.log('PASS booking branch, saved contact and phone priority');
    const choices = await offer('hourly');
    assert(choices.length >= 3);
    const selected = choices.find(
      (c) => choices.filter((r) => r.room_type_id === c.room_type_id).length >= 3,
    );
    const [alternate, spare] = choices.filter(
      (r) => r.room_type_id === selected.room_type_id && r.room_id !== selected.room_id,
    );
    const body = {
      check_out:hourlyEnd,
      room_id: selected.room_id,
      room_type_id: selected.room_type_id,
      request_id: randomUUID(),
      children: 0,
      guests: [{ name: 'Khách thử', dob: '1990-04-05', document: '00109000011' }],
    };
    const intake = base + '/front-desk/hourly';
    for(const bad of [undefined,date(1),date(-1)+'T23:59','2030-02-30T12:30']){
      await ask(offerPath,'POST',{kind:'hourly',check_out:bad,adults:1,children:0},[400],reception);
      await ask(intake,'POST',{...body,check_out:bad},[400],reception);
    }
    const started = await ask(intake, 'POST', body, [201], reception);
    const [savedDeparture]=await q('SELECT booked_end_time,end_at FROM bookings WHERE id=?',[started.id]);
    for(const end of Object.values(savedDeparture)) assert.equal(+new Date(end),Date.parse(hourlyEnd+':00+07:00'));
    console.log('PASS explicit counter checkout, invalid/missing times and exact saved departure');
    const listing = await ask(
      '/admin/bookings?tab=checked_in&search=' + started.booking_code,
      'GET',
      null,
      [200],
      reception,
    );
    assert(JSON.stringify(listing).includes(started.booking_code));
    assert.equal((await ask(intake, 'POST', body, [201], reception)).id, started.id);
    await ask(intake, 'POST', { ...body, request_id: randomUUID() }, [409], reception);
    const path = '/admin/bookings/' + started.id;
    const [line] = await q('SELECT id FROM booking_rooms WHERE bookings_id=?', [started.id]);
    const scheduleNext = async (minutes) => {
      const row = await q(
        `INSERT INTO bookings(booking_code,apartment_id,booking_status,booked_start_time,booked_end_time,total_price)
        VALUES('QA-NEXT',?,'confirmed',DATE_ADD(NOW(),INTERVAL ? MINUTE),DATE_ADD(NOW(),INTERVAL ? MINUTE),650000)`,
        [id, minutes, minutes + 60],
      );
      await q('INSERT INTO booking_rooms(bookings_id,room_types_id,room_id) VALUES(?,?,?)', [
        row.insertId,
        selected.room_type_id,
        selected.room_id,
      ]);
      return row.insertId;
    };
    const warnings = () => ask(base + '/front-desk/arrival-warnings', 'GET', null, [200], reception);
    const arrival = await scheduleNext(61);
    assert.equal((await warnings()).length, 0);
    await q('UPDATE bookings SET booked_start_time=DATE_ADD(NOW(),INTERVAL 60 MINUTE) WHERE id=?', [arrival]);
    assert.equal((await warnings())[0].booking_code, 'QA-NEXT');
    await q('UPDATE bookings SET booked_start_time=DATE_SUB(NOW(),INTERVAL 1 SECOND) WHERE id=?', [arrival]);
    await q('UPDATE bookings SET check_in_actual=DATE_SUB(NOW(),INTERVAL 125 MINUTE) WHERE id=?', [
      started.id,
    ]);
    assert.equal((await warnings())[0].overdue, 1);
    await q(
      `INSERT INTO booking_guests(bookings_id,guest_type,full_name,date_of_birth,doc_type,doc_number)
      VALUES(?,'primary','Khách tiếp theo','1991-01-01','cccd','001091000122')`,
      [arrival],
    );
    await ask('/admin/bookings/' + arrival + '/check-in', 'POST', {}, [409], reception);
    await ask(
      path + '/change-room',
      'PUT',
      { booking_room_id: line.id, new_room_id: alternate.room_id, reason: 'Đổi phòng theo yêu cầu' },
      [200],
      reception,
    );
    assert.equal((await warnings()).length, 0);
    const history = await q(
      'SELECT room_id,ended_at FROM booking_room_assignments WHERE booking_room_id=? ORDER BY id',
      [line.id],
    );
    assert.equal(history.length, 2);
    assert(history[0].ended_at);
    assert.equal(history[1].room_id, alternate.room_id);
    await q('UPDATE booking_rooms SET room_id=? WHERE bookings_id=?', [alternate.room_id, arrival]);
    assert.equal((await warnings())[0].room_id, alternate.room_id);
    await q('UPDATE booking_rooms SET room_id=? WHERE bookings_id=?', [spare.room_id, arrival]);
    assert.equal((await warnings()).length, 0);
    const quote = await ask(path + '/hourly-checkout', 'GET', null, [200], reception);
    assert.equal(quote.hours, 3);
    const [rate] = await q('SELECT base_price FROM room_types WHERE id=?', [selected.room_type_id]);
    assert.equal(quote.total, Math.round(Math.round(Number(rate.base_price) * 0.7) * 0.6));
    await ask(
      path + '/hourly-checkout',
      'POST',
      { expected_total: 1, method: 'counter_cash' },
      [409],
      reception,
    );
    const settle = { expected_total: quote.total, method: 'counter_cash' };
    await Promise.all([
      ask(path + '/hourly-checkout', 'POST', settle, [201], reception),
      ask(path + '/hourly-checkout', 'POST', settle, [201], reception),
    ]);
    assert.equal(
      (await q("SELECT COUNT(*) n FROM `transaction` WHERE booking_id=? AND type='payment'", [started.id]))[0]
        .n,
      1,
    );
    assert.equal(
      (await q('SELECT housekeeping FROM rooms WHERE room_id=?', [alternate.room_id]))[0].housekeeping,
      'dirty',
    );
    assert.equal(
      (
        await q(
          'SELECT COUNT(*) n FROM booking_room_assignments WHERE booking_room_id=? AND ended_at IS NULL',
          [line.id],
        )
      )[0].n,
      0,
    );
    await ask('/admin/bookings/' + arrival + '/check-in', 'POST', {}, [201], reception);
    console.log(
      'PASS front desk manager scope, hourly handover, 60-minute warning, blocked check-in, relocation, and one-time charge',
    );
    const online = await q(
      `INSERT INTO bookings(booking_code,apartment_id,customer_id,source,booking_status,
      booked_start_time,booked_end_time,total_price,hold_expires_at)
      VALUES('QA-ONLINE-GROUP',?,1,'online','pending_payment',?,?,600000,DATE_ADD(NOW(),INTERVAL 30 MINUTE))`,
      [id, date(50) + ' 14:00:00', date(51) + ' 12:00:00'],
    );
    await q('INSERT INTO booking_rooms(bookings_id,room_types_id) VALUES (?,?),(?,?)', [
      online.insertId,
      selected.room_type_id,
      online.insertId,
      selected.room_type_id,
    ]);
    const onlinePay = new PaymentsService(
      app.get(DataSource),
      undefined,
      undefined,
      undefined,
      app.get(RoomInventoryService),
      { ensureAndSend: async () => ({ sent: false }) },
    );
    assert.equal((await onlinePay.createPayOSUrl(1, online.insertId, true)).status, 'paid');
    const allocations = await q(
      'SELECT r.floor,r.room_id FROM booking_rooms d JOIN rooms r ON r.room_id=d.room_id WHERE d.bookings_id=?',
      [online.insertId],
    );
    assert.equal(allocations.length, 2);
    assert.equal(allocations[0].floor, allocations[1].floor);
    console.log('PASS online payment confirms and assigns nearby rooms for an unassigned group');
    const { Booking } = require(dist + 'entities/booking.entity');
    const { LocksService } = require(dist + 'modules/locks/locks.service');
    const { CronService } = require(dist + 'modules/cron/cron.service');
    const repo = app.get(DataSource).getRepository(Booking);
    const assignedIds = allocations.map(r => r.room_id);
    assert.equal(CronService.prototype.handleAutoCheckOutCron,undefined);
    {
      await q("UPDATE rooms SET status='occupied',housekeeping='clean' WHERE room_id IN (?)", [assignedIds]);
      await q(`UPDATE bookings SET booking_status='checked_in',booked_start_time=NOW()-INTERVAL 2 DAY,
        booked_end_time=NOW()-INTERVAL 1 DAY,check_out_actual=NULL WHERE id=?`, [online.insertId]);
      await app.get(require(dist+'modules/admin/admin-booking.service').AdminBookingService).expireOverdueHolds();
      assert.equal((await q("SELECT booking_status FROM bookings WHERE id=?",[online.insertId]))[0].booking_status,'checked_in');
      await new LocksService(null, null, repo).earlyCheckOut(online.insertId);
      const cleaned = await q("SELECT * FROM rooms WHERE room_id IN (?) AND housekeeping='dirty' AND status='available'", [assignedIds]);
      assert.equal(cleaned.length, 2);
    }
    console.log('PASS expired hold sweep preserves overdue guests, explicit checkout marks both rooms dirty');

    {
    const retirePath=base+'/retirements';
    const planRetire=(body)=>ask(retirePath+'/preview','POST',body);
    const retire=(body,plan,expected)=>ask(retirePath+'/confirm','POST',{...body,token:plan.token},expected);
    const log=()=>ask(retirePath);
    const restore=(entry)=>ask(retirePath+'/'+entry.id+'/restore','PUT',{});
    const nowVN=new Date(Date.now()+7*3600000).toISOString().slice(0,10);
    const inventory=(await board()).rooms.map(r=>({id:r.room_id,number:r.room_number,floor:r.floor})).sort((a,b)=>a.id-b.id);
    const future={room_ids:[physical],start:date(65),inventory};
    await ask(retirePath+'/preview','POST',{...future,inventory:inventory.slice(1)},[409]);
    await ask(retirePath+'/preview','POST',future,[403],manager);
    const futurePlan=await planRetire(future);
    await retire({...future,start:date(66)},futurePlan,[409]);
    await retire(future,futurePlan);
    assert((await board()).rooms.some(r=>r.room_id===physical));
    const [scheduledRoom]=await log();
    const bookingConflict=async (start,end)=>(await q('SELECT id FROM room_blocks WHERE room_id=? AND from_at<? AND (to_at IS NULL OR to_at>?)',[physical,date(end),date(start)])).length;
    assert.equal(await bookingConflict(61,65),0);
    assert.equal(await bookingConflict(64,66),1);
    assert.equal(await bookingConflict(66,67),1);
    assert.equal(scheduledRoom.retirement_state,'scheduled');
    await ask('/admin/rooms/'+physical+'/blocks/'+scheduledRoom.id+'/end','PUT',{},[404],operations);
    await restore(scheduledRoom);
    assert.equal((await log())[0].retirement_state,'cancelled');
    assert.equal(await bookingConflict(66,67),0);
    const secondPlan=await planRetire(future);
    await retire(future,secondPlan);
    const [pendingRoom]=await log();
    await q('UPDATE room_blocks SET from_at=NOW()-INTERVAL 1 MINUTE WHERE id=?',[pendingRoom.id]);
    await app.get(ClosureService).applyDueRetirements();
    assert.equal((await log())[0].retirement_state,'retired');
    assert(!(await board()).rooms.some(r=>r.room_id===physical));
    await restore(pendingRoom);
    assert((await board()).rooms.some(r=>r.room_id===physical));
    console.log('PASS scheduled retirement, scope, stale preview, cancellation, due job and restore');

    const movedStay=await booking('QA-RETIRE-GROUP',72);
    const group=[physical,rooms[1].room_id];
    await q('INSERT INTO booking_rooms(bookings_id,room_types_id,room_id) VALUES(?,?,?)',[movedStay,rooms[1].room_type_id,group[1]]);
    const reduction={room_ids:group,start:nowVN,floors:[{floor:5,label:'Tầng 5',numbers:['501']}]};
    const proposal=await planRetire(reduction);
    const groupChanges=proposal.impacts.filter(i=>i.id===movedStay);
    assert.equal(groupChanges.length,2);
    assert.equal(new Set(groupChanges.map(i=>i.move.id)).size,2);
    assert(proposal.impacts.every(i=>!group.includes(i.move.id)));
    const initialBalance=await wallet();
    await retire(reduction,proposal);
    const changed=await board();
    assert(changed.rooms.some(r=>r.room_number==='501'));
    assert(!changed.rooms.some(r=>group.includes(r.room_id)));
    assert.equal(await wallet(),initialBalance);
    assert.equal((await q('SELECT COUNT(*) n FROM closure_notices WHERE booking_id=?',[movedStay]))[0].n,2);
    for(const entry of (await log()).filter(e=>e.retirement_state==='retired')) await restore(entry);
    assert.equal((await q('SELECT COUNT(*) n FROM booking_rooms WHERE bookings_id=? AND room_id IN (?)',[movedStay,group]))[0].n,0);
    console.log('PASS mixed increase/decrease, two transfers in one booking, email queue, restore retains transfers');

    const single=await booking('QA-RETIRE-REFUND',85);
    await q("INSERT INTO transaction(booking_id,type,amount) VALUES(?,'payment',123000)",[single]);
    await q("UPDATE rooms SET status='maintenance' WHERE apartment_id=? AND room_id<>? AND room_type_id=?",[id,physical,rooms[0].room_type_id]);
    const refundInput={room_ids:[physical],start:date(82)};
    const lastResort=await planRetire(refundInput);
    assert.equal(lastResort.total,123000);
    await retire(refundInput,lastResort,[403]);
    await retire({...refundInput,password},lastResort);
    assert.equal(await wallet(),initialBalance+123000);
    await restore((await log())[0]);
    assert.equal((await q('SELECT booking_status FROM bookings WHERE id=?',[single]))[0].booking_status,'cancelled');
    console.log('PASS retirement refund requires password and restoration preserves settlement');
    }
    {
      const branchId=(await ask('/admin/branches','POST',{...branch,name:'QA Template',branch_code:'TEMP31',room_prefix:'C',
        floors:[1,2].map(floor=>({floor,label:'Tầng '+floor,numbers:[1,2,3].map(n=>'X'+floor+'0'+n)}))})).id;
      const root='/admin/branches/'+branchId;
      const path=root+'/templates';
      const readBoard=()=>ask(root+'/board');
      const change=data=>ask(root+'/configuration','PUT',data);
      const draft={name:'Góc',is_default:true,items:[1,2,3].map(floor_position=>({floor_position,grade_id:floor_position===2?1:newId,feature_ids:floor_position===2?[]:[1]}))};
      await ask(path,'GET',null,[403],manager);
      await ask(path,'POST',draft,[403],manager);
      const created=await ask(path,'POST',draft);
      const use=path+'/'+created.id;
      await ask(base+'/templates/'+created.id+'/preview','POST',{revision:1,floors:[1]},[409]);
      await ask(path,'POST',draft,[409]);
      await ask(path,'POST',{...draft,name:'Invalid',items:[{floor_position:1,grade_id:1,feature_ids:[999999]}]},[400]);
      const scope={revision:1,floors:[1,2]};
      const first=await ask(use+'/preview','POST',scope);
      assert.equal(first.rooms.length,6);
      assert((await readBoard()).rooms.every(r=>r.grade_id===null));
      await ask(use+'/confirm','POST',{...scope,floors:[2],token:first.token},[409]);
      await ask(use+'/confirm','POST',{...scope,token:first.token});
      const current=async name=>(await readBoard()).rooms.find(r=>r.room_number===name);
      assert.equal((await current('X101')).grade_id,newId);
      assert.equal((await current('X201')).features,'1');
      assert.equal((await current('X202')).grade_id,1);
      await change({rooms:refs([await current('X101')]),room_number:'VIP',floor_position:1,feature_ids:[1],floor:1});
      assert.equal((await current('VIP')).floor_position,1);
      assert.equal((await current('VIP')).is_customized,0);
      await ask(root+'/configuration','PUT',{rooms:refs([await current('VIP')]),floor_position:2},[409]);
      await change({rooms:refs([await current('VIP')]),grade_id:1});
      assert.equal((await current('VIP')).is_customized,1);
      const old=await ask(use+'/preview','POST',scope);
      assert(old.rooms.find(r=>r.number==='VIP').skip);
      const edited={...draft,...created,items:draft.items.map(i=>({...i,feature_ids:[]}))};
      await ask(path,'POST',edited);
      assert.equal((await current('X201')).features,'1');
      await ask(use+'/confirm','POST',{...scope,token:old.token},[409]);
      const apply=async params=>{
        const p=await ask(use+'/preview','POST',params);
        await ask(use+'/confirm','POST',{...params,token:p.token});
        return p;
      };
      await apply({revision:2,floors:[1,2]});
      assert.equal((await current('VIP')).grade_id,1);
      assert.equal((await current('X201')).features,null);
      await apply({revision:2,floors:[1],reset_room:(await current('VIP')).room_id});
      assert.equal((await current('VIP')).is_customized,0);
      assert.equal((await current('VIP')).grade_id,newId);
      await change({floors:[{floor:3,label:'T3',numbers:['X301','X302','X303']}]});
      assert.equal((await current('X303')).grade_id,newId);
      await change({floors:[{floor:4,label:'T4',template_id:null,numbers:['X401']}]});
      assert.equal((await current('X401')).grade_id,null);
      const copy=await ask(path,'POST',{...draft,name:'Copy'});
      assert.equal((await ask(path)).filter(t=>t.is_default).length,1);
      await change({floors:[{floor:5,label:'T5',numbers:['X501','X502','X503'],template_id:copy.id,template_revision:1}]});
      assert.equal((await current('X503')).features,'1');
      const live=await current('X202');
      const assigned=await q("INSERT INTO bookings(booking_code,apartment_id,customer_id,booking_status,booked_start_time,booked_end_time,total_price) VALUES('QA-FLOOR',?,1,'confirmed',?,?,1200000)",[branchId,date(100),date(101)]);
      await q('INSERT INTO booking_rooms(bookings_id,room_types_id,room_id) VALUES(?,?,?)',[assigned.insertId,live.room_type_id,live.room_id]);
      await ask(path,'POST',{...edited,revision:3,items:edited.items.map(i=>({...i,grade_id:newId}))});
      const protectedPlan=await apply({revision:4,floors:[2]});
      assert.match(protectedPlan.rooms.find(r=>r.number==='X202').skip,/QA-FLOOR/);
      assert.equal((await current('X202')).grade_id,1);
      await change({floors:[{floor:6,label:'T6',template_id:null,numbers:['X601','X603']}]});
      const gap=await apply({revision:4,floors:[6]});
      assert.deepEqual(gap.rooms.map(r=>r.position),[1,3]);
      assert(!(await current('X602')));
      const [retired,scheduled]=[(await current('X301')).room_id,(await current('X302')).room_id];
      await q('UPDATE rooms SET deleted_at=NOW() WHERE room_id=?',[retired]);
      await q("INSERT INTO room_blocks(room_id,from_at,reason,retirement_state) VALUES(?,NOW()+INTERVAL 5 DAY,'QA','scheduled')",[scheduled]);
      const protectedId=(await current('X303')).room_id;
      await q("UPDATE rooms SET housekeeping='dirty',status='maintenance',is_hidden=1 WHERE room_id=?",[protectedId]);
      const limited=await apply({revision:4,floors:[3]});
      assert.equal(limited.rooms.length,2);
      assert(limited.rooms.find(r=>r.id===scheduled).skip);
      const preserved=await current('X303');
      assert.deepEqual([preserved.floor_position,preserved.housekeeping,preserved.status,preserved.is_hidden],[3,'dirty','maintenance',1]);
      await ask(use+'/remove','POST',{revision:4});
      assert.equal((await current('VIP')).grade_id,newId);
      assert.equal((await readBoard()).floors.find(f=>f.floor===1).template_id,null);
      {
      const rates=await ask('/admin/price-zones');
      assert.deepEqual(rates,[20,10,0,-10]);
      const payload={...branch,name:'Khu vực A',branch_code:'KVA',room_prefix:'D',price_zone:1,rooms_per_floor:2,
        floors:[1,2].map(floor=>({floor,label:'Tầng '+floor,numbers:['U'+floor+'01','U'+floor+'02']})),
        initial_plan:{common:[{grade_id:1,feature_ids:[1]},{grade_id:1,feature_ids:[]}],overrides:{2:{1:{grade_id:newId,feature_ids:[]}}}}};
      await ask('/admin/branches','POST',{...payload,price_zone:5},[400]);
      await ask('/admin/branches','POST',{...payload,initial_plan:{common:[{grade_id:999999,feature_ids:[]}],overrides:{}}},[400]);
      const added=await ask('/admin/branches','POST',payload);
      const root='/admin/branches/'+added.id;
      const read=async()=> (await ask(root+'/board')).rooms;
      const first=await read();
      assert.deepEqual(first.map(r=>r.grade_id),[1,1,newId,1]);
      assert.equal(first[0].features,'1');
      assert.equal(first[2].is_customized,1);
      const defaultTemplate=(await ask(root+'/templates'))[0];
      assert.equal(defaultTemplate.items.length,2);
      await ask(root+'/configuration','PUT',{floors:[{floor:3,label:'Tầng 3',numbers:['U301','U302'],template_id:defaultTemplate.id,template_revision:defaultTemplate.revision}]});
      const addedRooms=(await read()).filter(r=>r.floor===3);
      assert.deepEqual(addedRooms.map(r=>r.grade_id),[1,1]);
      assert.equal(addedRooms[0].features,'1');
      const beforeEdit=await read();
      const customFloor={floor:4,label:'Tầng 4',numbers:['U401','U402'],template_id:defaultTemplate.id,template_revision:defaultTemplate.revision,
        assignments:[{floor_position:1,grade_id:newId,feature_ids:[]},{floor_position:2,grade_id:1,feature_ids:[1]}]};
      const plainFloor={floor:5,label:'Tầng 5',numbers:['U501','U502'],template_id:null,assignments:[{floor_position:2,grade_id:1,feature_ids:[1]}]};
      const config=(floors,expected)=>ask(root+'/configuration','PUT',{floors},expected);
      await config([customFloor,{...plainFloor,assignments:[{floor_position:3,grade_id:1,feature_ids:[]}]}],[400]);
      assert.deepEqual(await read(),beforeEdit);
      await config([plainFloor,customFloor]);
      const afterEdit=await read();
      assert.deepEqual(afterEdit.filter(r=>r.floor<=3),beforeEdit);
      assert.deepEqual(afterEdit.filter(r=>r.floor>3).map(r=>[r.grade_id,r.features,r.is_customized]),[[newId,null,1],[1,'1',1],[null,null,0],[1,'1',0]]);
      assert.deepEqual((await ask(root+'/board')).floors.map(f=>f.floor),[1,2,3,4,5]);
      await config([plainFloor],[409]);
      const afterTemplate=(await ask(root+'/templates'))[0];
      assert.equal(Number(afterTemplate.floor_count),4);
      assert.deepEqual(afterTemplate.items,defaultTemplate.items);
      assert.equal(afterTemplate.revision,defaultTemplate.revision);
      console.log('PASS ascending floors, new floor overrides, partial assignment, rollback and template protection');
      console.log('PASS future floor inherits common template without floor 2 override');
      const basePrice=Number((await q('SELECT base_price FROM room_grades WHERE id=1'))[0].base_price);
      const price=async()=>Number((await read())[0].base_price);
      for(let i=0;i<4;i++){
        await ask(root,'PUT',{price_zone:i+1});
        assert.equal(await price(),Math.round(basePrice*(100+rates[i])/100));
      }
      const edit={rates:[25,15,0,-12.5],previous:rates};
      await ask('/admin/price-zones','PUT',edit,[403],manager);
      await ask('/admin/price-zones','PUT',{...edit,rates:[0,1,2,-100]},[400]);
      await ask('/admin/price-zones','PUT',edit);
      await ask('/admin/price-zones','PUT',edit,[409]);
      assert.equal(await price(),Math.round(basePrice*.875));
      assert.equal(Number((await q('SELECT base_price FROM room_grades WHERE id=1'))[0].base_price),basePrice);
      const endpoint=root+'/templates/'+defaultTemplate.id;
      const updateDraft={id:defaultTemplate.id,revision:1,is_default:true,name:'Mẫu cập nhật',
        items:defaultTemplate.items.map(x=>({...x,feature_ids:[]}))};
      const batch={draft:updateDraft,revision:1,linkedOnly:true,floors:[1,2,3,4]};
      await ask(endpoint+'/preview','POST',{...batch,floors:[1,2,3,5]},[409]);
      const checkPlan=await ask(endpoint+'/preview','POST',batch);
      assert.equal((await ask(root+'/templates'))[0].revision,1);
      assert.equal((await read())[0].features,'1');
      await ask(endpoint+'/confirm','POST',{...batch,token:checkPlan.token,draft:{...updateDraft,name:'Stale'}},[409]);
      assert.equal((await ask(root+'/templates'))[0].revision,1);
      await ask(endpoint+'/confirm','POST',{...batch,token:checkPlan.token});
      assert.equal((await read())[0].features,null);
      assert.equal((await read()).find(r=>r.floor===2 && r.floor_position===1).grade_id,newId);
      assert.deepEqual((await ask(root+'/board')).floors.map(f=>f.template_revision),[2,2,2,2,null]);
      const one={draft:{...updateDraft,revision:2,items:defaultTemplate.items},revision:2,floors:[1]};
      const single=await ask(endpoint+'/preview','POST',one);
      await ask(endpoint+'/confirm','POST',{...one,token:single.token});
      assert.deepEqual((await ask(root+'/board')).floors.map(f=>f.template_revision),[3,2,2,2,null]);
      assert.equal((await read())[0].features,'1');
      console.log('PASS atomic template save, linked scope, cancelled preview, stale rollback and selected floor revisions');
      console.log('PASS creation grid, default + custom floor, immutable base price, 4 zones, stale edits and access');
      }
      const backupDb=await mysql.createConnection({...options,database,dateStrings:true,jsonStrings:true,supportBigNumbers:true,bigNumberStrings:true});
      try{await require('./retention-local.cjs')(backupDb,async(sql,params=[])=>(await backupDb.query(sql,params))[0],id);}
      finally{await backupDb.end()}
      console.log('PASS templates, positions, features, custom overrides, stale plan, capacity, booking protection, inheritance and detach');
    }
  } finally {
    if (app) await app.close();
    if (seed?.isInitialized) await seed.destroy();
    if (db) {
      if (created) await db.query('DROP DATABASE ??', [database]);
      await db.end();
    }
    smtp.close();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
