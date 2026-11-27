const { Pool } = require('pg');

let sharedPool = null;
let sharedDsn = '';

function getConnectionString() {
  return String(
    process.env.DATABASE_URL ||
    process.env.AIVEN_DATABASE_URL ||
    process.env.POSTGRES_URL ||
    ''
  ).trim();
}

function normalizeConnectionString(dsn, isLocal) {
  if (isLocal) return dsn;
  try {
    const parsed = new URL(dsn);
    parsed.searchParams.delete('sslmode');
    return parsed.toString();
  } catch {
    return dsn.replace(/([?&])sslmode=[^&]*&?/gi, '$1').replace(/[?&]$/, '');
  }
}

function getPool() {
  const dsn = getConnectionString();
  if (!dsn) return null;
  if (sharedPool && sharedDsn === dsn) {
    return sharedPool;
  }
  const isLocal = dsn.includes('localhost') || dsn.includes('127.0.0.1');
  sharedDsn = dsn;
  sharedPool = new Pool({
    connectionString: normalizeConnectionString(dsn, isLocal),
    max: isLocal ? 5 : 1,
    idleTimeoutMillis: isLocal ? 15000 : 2000,
    connectionTimeoutMillis: 8000,
    allowExitOnIdle: !isLocal,
    ssl: isLocal ? false : { rejectUnauthorized: false },
  });
  sharedPool.on('error', () => {});
  return sharedPool;
}

async function query(sql, params = []) {
  const pool = getPool();
  if (!pool) {
    const err = new Error('Database not configured');
    err.statusCode = 503;
    throw err;
  }
  return pool.query(sql, params);
}

async function queryOne(sql, params = []) {
  const res = await query(sql, params);
  return res.rows[0] || null;
}

async function withTx(fn) {
  const pool = getPool();
  if (!pool) {
    const err = new Error('Database not configured');
    err.statusCode = 503;
    throw err;
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {}
    throw err;
  } finally {
    client.release();
  }
}

module.exports = {
  getConnectionString,
  getPool,
  query,
  queryOne,
  withTx,
};
