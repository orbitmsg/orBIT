const { Client } = require('pg');
const { AsyncLocalStorage } = require('node:async_hooks');

const requestDbStorage = new AsyncLocalStorage();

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

async function createConnectedClient() {
  const dsn = getConnectionString();
  if (!dsn) {
    const err = new Error('Database not configured');
    err.statusCode = 503;
    throw err;
  }
  const isLocal = dsn.includes('localhost') || dsn.includes('127.0.0.1');
  const connStr = normalizeConnectionString(dsn, isLocal);

  let lastErr = null;
  for (let attempt = 0; attempt < 4; attempt++) {
    const client = new Client({
      connectionString: connStr,
      connectionTimeoutMillis: 8000,
      statement_timeout: 12000,
      idle_in_transaction_session_timeout: 5000,
      ssl: isLocal ? false : { rejectUnauthorized: false },
    });
    client.on('error', () => {});
    try {
      await client.connect();
      return client;
    } catch (err) {
      lastErr = err;
      try { await client.end(); } catch {}
      const code = String(err?.code || '');
      const msg = String(err?.message || '');
      const isTransient =
        code === '53300' ||
        code === 'ECONNRESET' ||
        code === 'ETIMEDOUT' ||
        msg.includes('remaining connection slots');
      if (!isTransient || attempt === 3) {
        throw err;
      }
      await sleep(70 * (attempt + 1) + Math.floor(Math.random() * 60));
    }
  }
  throw lastErr;
}

async function runWithRequestDb(fn) {
  const ctx = { client: null, connecting: null };
  try {
    return await requestDbStorage.run(ctx, fn);
  } finally {
    if (ctx.client) {
      try {
        await ctx.client.end();
      } catch {}
      ctx.client = null;
    }
  }
}

async function getScopedClient() {
  const ctx = requestDbStorage.getStore();
  if (!ctx) return { client: await createConnectedClient(), ephemeral: true };
  if (ctx.client) return { client: ctx.client, ephemeral: false };
  if (!ctx.connecting) {
    ctx.connecting = createConnectedClient().then((c) => {
      ctx.client = c;
      ctx.connecting = null;
      return c;
    }).catch((err) => {
      ctx.connecting = null;
      throw err;
    });
  }
  const client = await ctx.connecting;
  return { client, ephemeral: false };
}

async function query(sql, params = []) {
  const { client, ephemeral } = await getScopedClient();
  try {
    return await client.query(sql, params);
  } finally {
    if (ephemeral) {
      await client.end().catch(() => {});
    }
  }
}

async function queryOne(sql, params = []) {
  const res = await query(sql, params);
  return res.rows[0] || null;
}

async function withTx(fn) {
  const { client, ephemeral } = await getScopedClient();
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
    if (ephemeral) {
      await client.end().catch(() => {});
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
