const assert = require('node:assert/strict');
const { createHash, randomBytes } = require('node:crypto');
const bcrypt = require('bcrypt');
const mysql = require('mysql2/promise');

const database = process.env.IMAGE_TEST_DB;
const origin = new URL(process.env.IMAGE_TEST_API);
assert.match(database, /^dbg_image_test_[0-9a-f]{8}$/);
assert.equal(origin.hostname, '127.0.0.1');

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aVxQAAAAASUVORK5CYII=', 'base64');
const legacy = 'https://example.invalid/room-photo.jpg';

function multipart(payload, files) {
  const body = new FormData();
  body.append('payload', JSON.stringify(payload));
  for (const file of files) body.append('images', new Blob([file], { type: 'image/png' }), 'test.png');
  return body;
}

async function main() {
  const db = await mysql.createConnection({ host: '127.0.0.1', database, user: process.env.IMAGE_TEST_USER, password: process.env.IMAGE_TEST_PASSWORD });
  const query = async (sql, args) => (await db.execute(sql, args))[0];
  let token;
  async function request(path, method = 'GET', payload, expected = [200, 201]) {
    const response = await fetch(new URL(`/api${path}`, origin), { method,
      headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(payload && !(payload instanceof FormData) ? { 'Content-Type': 'application/json' } : {}) },
      body: payload instanceof FormData ? payload : payload && JSON.stringify(payload), signal: AbortSignal.timeout(10_000) });
    const data = await response.json();
    assert(expected.includes(response.status), `${method} ${path}: HTTP ${response.status} ${data.message || ''}`);
    return data;
  }

  try {
    const [{ id: apartment }] = await query('SELECT id FROM apartments ORDER BY id LIMIT 1');
    const meta = { name: 'Test uploaded photos', apartment_id: apartment, base_price: 650000, max_occupancy: 2, image_urls: [legacy] };
    await request('/admin/room-types', 'POST', multipart(meta, [png]), [401]);
    const password = randomBytes(18).toString('hex');
    const email = 'room-images@example.invalid';
    await query('INSERT INTO staff (role_id, full_name, email, password_hash, is_blocked) VALUES (1, ?, ?, ?, 0)',
      ['Upload test admin', email, await bcrypt.hash(password, 10)]);
    token = (await request('/auth/admin/login', 'POST', { email, password })).access_token;
    assert(token);

    await request('/admin/room-types', 'POST', multipart(meta, [Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')]), [400]);
    await request('/admin/room-types', 'POST', multipart(meta, [Buffer.alloc(5 * 1024 * 1024 + 1)]), [413]);
    assert.equal((await query('SELECT COUNT(*) AS total FROM room_image_files'))[0].total, 0);
    console.log('PASS upload authorization, format validation and 5 MB size limit');

    const second = Buffer.concat([png, Buffer.from('second demo photo')]);
    const { id } = await request('/admin/room-types', 'POST', multipart(meta, [png, second, png]));
    const endpoint = `/admin/room-types/${id}`;
    const stored = (await request(endpoint)).images;
    assert.equal(stored.length, 3);
    assert.equal(stored[0], legacy);
    assert.equal(new URL(stored[1]).origin, origin.origin);
    assert.equal(new URL(stored[2]).origin, origin.origin);
    const image = await fetch(stored[1]);
    assert.equal(image.status, 200);
    assert.equal(image.headers.get('content-type'), 'image/png');
    assert.equal(image.headers.get('x-content-type-options'), 'nosniff');
    assert.deepEqual(Buffer.from(await image.arrayBuffer()), png);
    assert.equal((await query('SELECT COUNT(*) AS total FROM room_image_files'))[0].total, 2);
    console.log('PASS multiple uploads, absolute URLs, duplicate handling and public image bytes');

    await request(endpoint, 'PUT', multipart({ image_urls: [legacy, stored[2]] }, [png]));
    assert.deepEqual((await request(endpoint)).images, [legacy, stored[2], stored[1]]);
    await request(endpoint, 'PUT', { image_urls: [stored[2]] });
    assert.deepEqual((await request(endpoint)).images, [stored[2]]);
    await request(endpoint, 'PUT', { name: 'Test renamed room' });
    assert.deepEqual((await request(endpoint)).images, [stored[2]]);
    console.log('PASS remove, retain, reorder existing links and compatibility with JSON edits');

    const rejectedFile = Buffer.concat([png, Buffer.from('rollback')]);
    const rejectedKey = createHash('sha256').update(rejectedFile).digest('hex');
    await db.query('ALTER TABLE room_images ADD CONSTRAINT reject_test_room_image CHECK (image_url <> ?)',
      [new URL(`/api/room-type-images/${rejectedKey}`, origin).href]);
    await request(endpoint, 'PUT', multipart({ name: 'Rejected update', image_urls: [] }, [rejectedFile]), [500]);
    assert.equal((await request(endpoint)).name, 'Test renamed room');
    assert.deepEqual((await request(endpoint)).images, [stored[2]]);
    assert.equal((await query('SELECT COUNT(*) AS total FROM room_image_files'))[0].total, 2);
    console.log('PASS rollback keeps the room type, gallery and uploaded file table consistent');
  } finally {
    await db.end();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
