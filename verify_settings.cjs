const { Pool } = require('pg');
const pool = new Pool({
  host: 'localhost',
  port: 5432,
  user: 'postgres',
  password: 'admin123',
  database: 'aa_ams_db',
});

async function verify() {
  const client = await pool.connect();
  try {
    const tables = await client.query(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name IN ('system_settings', 'system_setting_histories') ORDER BY table_name"
    );
    console.log('Tables:', tables.rows.map(r => r.table_name));

    const cols1 = await client.query(
      "SELECT column_name, data_type, is_nullable FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'system_settings' ORDER BY ordinal_position"
    );
    console.log('system_settings columns:');
    cols1.rows.forEach(r => console.log('  ', r.column_name, r.data_type, r.is_nullable));

    const cols2 = await client.query(
      "SELECT column_name, data_type, is_nullable FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'system_setting_histories' ORDER BY ordinal_position"
    );
    console.log('system_setting_histories columns:');
    cols2.rows.forEach(r => console.log('  ', r.column_name, r.data_type, r.is_nullable));

    const indexes = await client.query(
      "SELECT tablename, indexname FROM pg_indexes WHERE schemaname = 'public' AND tablename IN ('system_settings', 'system_setting_histories') ORDER BY tablename, indexname"
    );
    console.log('Indexes:');
    indexes.rows.forEach(r => console.log('  ', r.tablename, '->', r.indexname));

    const fks = await client.query(
      "SELECT tc.table_name, kcu.column_name, ccu.table_name AS referenced_table, ccu.column_name AS referenced_column FROM information_schema.table_constraints tc JOIN information_schema.key_column_usage kcu ON tc.constraint_name = kcu.constraint_name JOIN information_schema.constraint_column_usage ccu ON ccu.constraint_name = tc.constraint_name WHERE tc.constraint_type = 'FOREIGN KEY' AND tc.table_name IN ('system_settings', 'system_setting_histories')"
    );
    console.log('Foreign keys:');
    fks.rows.forEach(r => console.log('  ', r.table_name, '.', r.column_name, '->', r.referenced_table, '.', r.referenced_column));

    const checks = await client.query(
      "SELECT tc.table_name, tc.constraint_name FROM information_schema.table_constraints tc WHERE tc.constraint_type = 'CHECK' AND tc.table_name IN ('system_settings', 'system_setting_histories')"
    );
    console.log('Check constraints:');
    checks.rows.forEach(r => console.log('  ', r.table_name, '->', r.constraint_name));

    console.log('Verification completed!');
  } finally {
    client.release();
    await pool.end();
  }
}

verify().catch(err => {
  console.error('Verification failed:', err.message);
  process.exit(1);
});
