const mysql = require('mysql2/promise');

async function migrateAdminCrud(db) {
  const [columns] = await db.execute(
    `SELECT COLUMN_NAME FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'customer' AND COLUMN_NAME = 'block_reason'`,
  );
  if (!columns.length) {
    await db.query('ALTER TABLE customer ADD COLUMN block_reason TEXT NULL');
  }

  await db.query(`
    CREATE TABLE IF NOT EXISTS booking_services (
      id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      booking_id INT NOT NULL,
      service_id INT NOT NULL,
      quantity INT NOT NULL,
      unit_price DECIMAL(12,2) NOT NULL,
      total_price DECIMAL(12,2) NOT NULL,
      note TEXT NULL,
      created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
      CONSTRAINT fk_booking_services_booking FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE,
      CONSTRAINT fk_booking_services_service FOREIGN KEY (service_id) REFERENCES services(id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
}

module.exports = { migrateAdminCrud };

if (require.main === module) {
  (async () => {
    const database = process.env.DB_DATABASE;
    if (!database) throw new Error('DB_DATABASE is required.');
    const db = await mysql.createConnection({
      database,
      socketPath: process.env.DB_SOCKET,
      host: process.env.DB_HOST || '127.0.0.1',
      port: Number(process.env.DB_PORT || 3306),
      user: process.env.DB_USERNAME,
      password: process.env.DB_PASSWORD,
    });
    try {
      await migrateAdminCrud(db);
      console.log(`Admin CRM schema ready in ${database}.`);
    } finally {
      await db.end();
    }
  })().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
