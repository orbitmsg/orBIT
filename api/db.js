const { Pool } = require('pg');
const { AsyncLocalStorage } = require('node:async_hooks');

const requestDbStorage = new AsyncLocalStorage();
let sharedPool = null;
let sharedPoolDsn = '';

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

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getPool() {
  const dsn = getConnectionString();
  if (!dsn) {
    const err = new Error('Database not configured');
    err.statusCode = 503;
    throw err;
  }
  const isLocal = dsn.includes('localhost') || dsn.includes('127.0.0.1');
  const connStr = normalizeConnectionString(dsn, isLocal);

  if (!sharedPool || sharedPoolDsn !== connStr) {
    if (sharedPool) {
      sharedPool.end().catch(() => {});
    }
    sharedPoolDsn = connStr;
    sharedPool = new Pool({
      connectionString: connStr,
      max: 5,
      idleTimeoutMillis: 20000,
      connectionTimeoutMillis: 6000,
      statement_timeout: 12000,
      idle_in_transaction_session_timeout: 5000,
      allowExitOnIdle: true,
      ssl: isLocal ? false : { rejectUnauthorized: false },
    });
    sharedPool.on('error', () => {});
  }
  return sharedPool;
}

async function acquirePooledClient() {
  const pool = getPool();
  let lastErr = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const client = await pool.connect();
      return client;
    } catch (err) {
      lastErr = err;
      const code = String(err?.code || '');
      const msg = String(err?.message || '');
      const isTransient =
        code === '53300' ||
        code === 'ECONNRESET' ||
        code === 'ETIMEDOUT' ||
        msg.includes('remaining connection slots') ||
        msg.includes('Connection terminated');
      if (!isTransient || attempt === 2) {
        throw err;
      }
      await sleep(50 * (attempt + 1) + Math.floor(Math.random() * 40));
    }
  }
  throw lastErr;
}

async function runWithRequestDb(fn) {
  const ctx = { client: null, connecting: null, broken: false };
  try {
    return await requestDbStorage.run(ctx, fn);
  } finally {
    if (ctx.client) {
      try {
        ctx.client.release(ctx.broken);
      } catch {}
      ctx.client = null;
    }
  }
}

async function getScopedClient() {
  const ctx = requestDbStorage.getStore();
  if (!ctx) return { client: await acquirePooledClient(), ephemeral: true, ctx: null };
  if (ctx.client) return { client: ctx.client, ephemeral: false, ctx };
  if (!ctx.connecting) {
    ctx.connecting = acquirePooledClient().then((c) => {
      ctx.client = c;
      ctx.connecting = null;
      return c;
    }).catch((err) => {
      ctx.connecting = null;
      throw err;
    });
  }
  const client = await ctx.connecting;
  return { client, ephemeral: false, ctx };
}

async function query(sql, params = []) {
  const { client, ephemeral, ctx } = await getScopedClient();
  try {
    return await client.query(sql, params);
  } catch (err) {
    const msg = String(err?.message || '');
    const code = String(err?.code || '');
    if (code === 'ECONNRESET' || code === '57P01' || msg.includes('Connection terminated')) {
      if (ctx) ctx.broken = true;
      if (ephemeral) {
        try { client.release(true); } catch {}
        const fresh = await acquirePooledClient();
        try {
          return await fresh.query(sql, params);
        } finally {
          try { fresh.release(); } catch {}
        }
      }
    }
    throw err;
  } finally {
    if (ephemeral) {
      try { client.release(false); } catch {}
    }
  }
}

async function queryOne(sql, params = []) {
  const res = await query(sql, params);
  return res.rows[0] || null;
}

async function withTx(fn) {
  const { client, ephemeral, ctx } = await getScopedClient();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    if (ctx) ctx.broken = true;
    try {
      await client.query('ROLLBACK');
    } catch {}
    throw err;
  } finally {
    if (ephemeral) {
      try { client.release(false); } catch {}
    }
  }
}

module.exports = {
  getConnectionString,
  runWithRequestDb,
  query,
  queryOne,
  withTx,
};
