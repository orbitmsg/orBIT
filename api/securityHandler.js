const crypto = require('crypto');

const MAX_DEVICES_PER_ACCOUNT = 3;
const PRIMARY_DEVICE_MS = 96 * 60 * 60 * 1000;

let schemaReadyPromise = null;

async function ensureSecuritySchema(db) {
  if (!schemaReadyPromise) {
    schemaReadyPromise = (async () => {
      await db.query(`
        CREATE TABLE IF NOT EXISTS public.user_cloud_security (
          auth_user_id TEXT PRIMARY KEY,
          public_id TEXT,
          password_salt TEXT,
          password_hash TEXT,
          encrypted_seed_bundle TEXT,
          recovery_email TEXT,
          recovery_email_verified BOOLEAN NOT NULL DEFAULT FALSE,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      await db.query(`
        CREATE TABLE IF NOT EXISTS public.user_devices (
          id BIGSERIAL PRIMARY KEY,
          auth_user_id TEXT NOT NULL,
          device_id TEXT NOT NULL,
          device_name TEXT NOT NULL,
          app_name TEXT NOT NULL DEFAULT 'orBIT Desktop',
          app_version TEXT NOT NULL DEFAULT '2.3.2',
          platform TEXT NOT NULL DEFAULT 'desktop',
          location TEXT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          revoked_at TIMESTAMPTZ,
          UNIQUE (auth_user_id, device_id)
        );
      `);
      await db.query(`
        ALTER TABLE public.user_devices ADD COLUMN IF NOT EXISTS location TEXT;
      `);
      await db.query(`
        CREATE INDEX IF NOT EXISTS idx_user_devices_auth_active
          ON public.user_devices (auth_user_id, revoked_at, last_seen_at DESC);
      `);
    })().catch((err) => {
      schemaReadyPromise = null;
      throw err;
    });
  }
  return schemaReadyPromise;
}

function hashVerifier(verifier, saltHex) {
  return crypto.scryptSync(String(verifier), Buffer.from(saltHex, 'hex'), 64).toString('hex');
}

function verifySecret(verifier, saltHex, storedHashHex) {
  if (!verifier || !saltHex || !storedHashHex) return false;
  const computed = hashVerifier(verifier, saltHex);
  const bufA = Buffer.from(computed, 'hex');
  const bufB = Buffer.from(storedHashHex, 'hex');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function extractVercelLocation(req, bodyLocation) {
  try {
    const headers = req?.headers || {};
    const rawCity = headers['x-vercel-ip-city'];
    const rawCountry = headers['x-vercel-ip-country'];
    const city = rawCity ? decodeURIComponent(String(rawCity)).trim() : '';
    const country = rawCountry ? decodeURIComponent(String(rawCountry)).trim() : '';
    let countryName = country;
    if (country && typeof Intl !== 'undefined' && typeof Intl.DisplayNames === 'function') {
      try {
        const dn = new Intl.DisplayNames(['ru'], { type: 'region' });
        countryName = dn.of(country) || country;
      } catch {}
    }
    if (city && countryName) return `${city}, ${countryName}`;
    if (city) return city;
    if (countryName) return countryName;
  } catch {}
  return String(bodyLocation || '').trim().slice(0, 120);
}

function sanitizeDeviceMeta(body, req) {
  const deviceId = String(body.deviceId || '').trim().slice(0, 128);
  const deviceName = String(body.deviceName || 'Desktop').trim().slice(0, 120) || 'Desktop';
  const appName = String(body.appName || 'orBIT Desktop').trim().slice(0, 64) || 'orBIT Desktop';
  const appVersion = String(body.appVersion || '2.3.2').trim().slice(0, 32) || '2.3.2';
  const platform = String(body.platform || 'desktop').trim().slice(0, 32) || 'desktop';
  const location = extractVercelLocation(req, body.location);
  return { deviceId, deviceName, appName, appVersion, platform, location };
}

function formatDeviceRow(row, currentDeviceId) {
  const createdMs = new Date(row.created_at).getTime();
  const lastSeenMs = new Date(row.last_seen_at).getTime();
  const nowMs = Date.now();
  const ageMs = Math.max(0, nowMs - createdMs);
  const isPrimary = ageMs >= PRIMARY_DEVICE_MS;
  const hoursUntilPrimary = isPrimary ? 0 : Math.max(1, Math.ceil((PRIMARY_DEVICE_MS - ageMs) / 3600000));
  return {
    id: row.id,
    deviceId: row.device_id,
    deviceName: row.device_name,
    appName: row.app_name,
    appVersion: row.app_version,
    platform: row.platform,
    location: row.location || '',
    createdAt: createdMs,
    lastSeenAt: lastSeenMs,
    isCurrent: Boolean(currentDeviceId && row.device_id === currentDeviceId),
    isPrimary,
    hoursUntilPrimary,
  };
}

async function upsertDeviceSession(db, authUserId, meta) {
  if (!meta.deviceId) {
    const err = new Error('Missing deviceId');
    err.statusCode = 400;
    throw err;
  }

  const existing = await db.queryOne(
    `SELECT id, revoked_at FROM public.user_devices
     WHERE auth_user_id = $1 AND device_id = $2`,
    [authUserId, meta.deviceId]
  );

  if (existing && !existing.revoked_at) {
    const updated = await db.queryOne(
      `UPDATE public.user_devices
       SET device_name = $3,
           app_name = $4,
           app_version = $5,
           platform = $6,
           location = CASE WHEN $7 <> '' THEN $7 ELSE public.user_devices.location END,
           last_seen_at = NOW()
       WHERE auth_user_id = $1 AND device_id = $2
       RETURNING *`,
      [authUserId, meta.deviceId, meta.deviceName, meta.appName, meta.appVersion, meta.platform, meta.location || '']
    );
    return updated;
  }

  const countRow = await db.queryOne(
    `SELECT COUNT(*)::int AS cnt FROM public.user_devices
     WHERE auth_user_id = $1 AND revoked_at IS NULL`,
    [authUserId]
  );

  if ((countRow?.cnt || 0) >= MAX_DEVICES_PER_ACCOUNT) {
    const err = new Error('DEVICE_LIMIT_REACHED');
    err.statusCode = 403;
    throw err;
  }

  const inserted = await db.queryOne(
    `INSERT INTO public.user_devices (auth_user_id, device_id, device_name, app_name, app_version, platform, location, created_at, last_seen_at, revoked_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, NOW(), NOW(), NULL)
     ON CONFLICT (auth_user_id, device_id) DO UPDATE
     SET device_name = EXCLUDED.device_name,
         app_name = EXCLUDED.app_name,
         app_version = EXCLUDED.app_version,
         platform = EXCLUDED.platform,
         location = CASE WHEN EXCLUDED.location <> '' THEN EXCLUDED.location ELSE public.user_devices.location END,
         created_at = NOW(),
         last_seen_at = NOW(),
         revoked_at = NULL
     RETURNING *`,
    [authUserId, meta.deviceId, meta.deviceName, meta.appName, meta.appVersion, meta.platform, meta.location || '']
  );
  return inserted;
}

async function resolveAccountByIdentifier(db, identifier) {
  const clean = String(identifier || '').trim();
  if (!clean) return null;
  const cleanNoAt = clean.startsWith('@') ? clean.slice(1) : clean;

  if (/^\d{8}$/.test(clean)) {
    const acc = await db.queryOne(
      `SELECT auth_user_id, public_id, nickname FROM public.user_accounts WHERE public_id = $1 LIMIT 1`,
      [clean]
    );
    if (acc) return acc;
  }

  const prof = await db.queryOne(
    `SELECT DISTINCT ON (sender_code) sender_code, nickname, username
     FROM public.profile_updates
     WHERE LOWER(username) = LOWER($1) OR LOWER(nickname) = LOWER($2)
     ORDER BY sender_code, updated_at DESC
     LIMIT 1`,
    [cleanNoAt, clean]
  );

  if (prof?.sender_code) {
    const acc = await db.queryOne(
      `SELECT auth_user_id, public_id, nickname FROM public.user_accounts WHERE public_id = $1 LIMIT 1`,
      [prof.sender_code]
    );
    if (acc) return acc;
  }

  const byNick = await db.queryOne(
    `SELECT auth_user_id, public_id, nickname FROM public.user_accounts
     WHERE LOWER(nickname) = LOWER($1) OR auth_user_id = $1
     ORDER BY created_at DESC
     LIMIT 1`,
    [clean]
  );
  return byNick || null;
}

async function handleSecurityRoute({ pathname, req, res, body, query, db, sendJson, sendError }) {
  if (!pathname.startsWith('/security/') && !pathname.startsWith('/devices')) {
    return false;
  }

  await ensureSecuritySchema(db);

  if (pathname === '/security/status' && req.method === 'GET') {
    const authUserId = String(query.authUserId || '').trim();
    if (!authUserId) {
      sendError(res, 'Missing authUserId', 400);
      return true;
    }
    const row = await db.queryOne(
      `SELECT public_id, password_hash, recovery_email, recovery_email_verified, updated_at
       FROM public.user_cloud_security
       WHERE auth_user_id = $1`,
      [authUserId]
    );
    sendJson(res, {
      hasCloudPassword: Boolean(row?.password_hash),
      recoveryEmail: row?.recovery_email || null,
      recoveryEmailVerified: Boolean(row?.recovery_email_verified),
      updatedAt: row?.updated_at ? new Date(row.updated_at).getTime() : null,
    });
    return true;
  }

  if (pathname === '/security/cloud-password' && req.method === 'POST') {
    const authUserId = String(body.authUserId || '').trim();
    const publicId = body.publicId ? String(body.publicId).trim() : null;
    const action = String(body.action || 'set').trim();
    const currentVerifier = body.currentVerifier ? String(body.currentVerifier) : '';
    const newVerifier = body.newVerifier ? String(body.newVerifier) : '';
    const encryptedSeedBundle = body.encryptedSeedBundle ? String(body.encryptedSeedBundle) : null;

    if (!authUserId) {
      sendError(res, 'Missing authUserId', 400);
      return true;
    }

    const existing = await db.queryOne(
      `SELECT password_salt, password_hash FROM public.user_cloud_security WHERE auth_user_id = $1`,
      [authUserId]
    );

    if (existing?.password_hash) {
      if (!verifySecret(currentVerifier, existing.password_salt, existing.password_hash)) {
        sendError(res, 'INVALID_CURRENT_PASSWORD', 403);
        return true;
      }
    }

    if (action === 'remove') {
      await db.query(
        `UPDATE public.user_cloud_security
         SET password_salt = NULL, password_hash = NULL, encrypted_seed_bundle = NULL, updated_at = NOW()
         WHERE auth_user_id = $1`,
        [authUserId]
      );
      sendJson(res, { status: 'ok', hasCloudPassword: false });
      return true;
    }

    if (!newVerifier || !encryptedSeedBundle) {
      sendError(res, 'Missing newVerifier or encryptedSeedBundle', 400);
      return true;
    }

    const saltHex = crypto.randomBytes(16).toString('hex');
    const hashHex = hashVerifier(newVerifier, saltHex);

    await db.query(
      `INSERT INTO public.user_cloud_security (auth_user_id, public_id, password_salt, password_hash, encrypted_seed_bundle, updated_at)
       VALUES ($1, $2, $3, $4, $5, NOW())
       ON CONFLICT (auth_user_id) DO UPDATE
       SET public_id = COALESCE(EXCLUDED.public_id, public.user_cloud_security.public_id),
           password_salt = EXCLUDED.password_salt,
           password_hash = EXCLUDED.password_hash,
           encrypted_seed_bundle = EXCLUDED.encrypted_seed_bundle,
           updated_at = NOW()`,
      [authUserId, publicId, saltHex, hashHex, encryptedSeedBundle]
    );

    sendJson(res, { status: 'ok', hasCloudPassword: true });
    return true;
  }

  if (pathname === '/security/recovery-email' && req.method === 'POST') {
    const authUserId = String(body.authUserId || '').trim();
    const publicId = body.publicId ? String(body.publicId).trim() : null;
    const email = body.email === null || body.email === '' ? null : String(body.email || '').trim().toLowerCase();

    if (!authUserId) {
      sendError(res, 'Missing authUserId', 400);
      return true;
    }
    if (email !== null && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      sendError(res, 'INVALID_EMAIL', 400);
      return true;
    }

    await db.query(
      `INSERT INTO public.user_cloud_security (auth_user_id, public_id, recovery_email, recovery_email_verified, updated_at)
       VALUES ($1, $2, $3, FALSE, NOW())
       ON CONFLICT (auth_user_id) DO UPDATE
       SET public_id = COALESCE(EXCLUDED.public_id, public.user_cloud_security.public_id),
           recovery_email = EXCLUDED.recovery_email,
           recovery_email_verified = FALSE,
           updated_at = NOW()`,
      [authUserId, publicId, email]
    );

    sendJson(res, { status: 'ok', recoveryEmail: email, recoveryEmailVerified: false });
    return true;
  }

  if (pathname === '/security/login' && req.method === 'POST') {
    const identifier = String(body.identifier || '').trim();
    const verifier = String(body.verifier || '');
    const meta = sanitizeDeviceMeta(body, req);

    if (!identifier || !verifier || !meta.deviceId) {
      sendError(res, 'Missing credentials or deviceId', 400);
      return true;
    }

    const account = await resolveAccountByIdentifier(db, identifier);
    if (!account) {
      sendError(res, 'ACCOUNT_NOT_FOUND', 404);
      return true;
    }

    const sec = await db.queryOne(
      `SELECT password_salt, password_hash, encrypted_seed_bundle, recovery_email
       FROM public.user_cloud_security
       WHERE auth_user_id = $1`,
      [account.auth_user_id]
    );

    if (!sec || !sec.password_hash || !sec.encrypted_seed_bundle) {
      sendError(res, 'CLOUD_PASSWORD_NOT_SET', 403);
      return true;
    }

    if (!verifySecret(verifier, sec.password_salt, sec.password_hash)) {
      sendError(res, 'INVALID_PASSWORD', 401);
      return true;
    }

    await upsertDeviceSession(db, account.auth_user_id, meta);

    sendJson(res, {
      status: 'ok',
      authUserId: account.auth_user_id,
      publicId: account.public_id,
      nickname: account.nickname,
      encryptedSeedBundle: sec.encrypted_seed_bundle,
      recoveryEmail: sec.recovery_email || null,
    });
    return true;
  }

  if (pathname === '/devices' && req.method === 'GET') {
    const authUserId = String(query.authUserId || '').trim();
    const currentDeviceId = String(query.deviceId || '').trim();
    if (!authUserId) {
      sendError(res, 'Missing authUserId', 400);
      return true;
    }

    const { rows } = await db.query(
      `SELECT id, auth_user_id, device_id, device_name, app_name, app_version, platform, location, created_at, last_seen_at, revoked_at
       FROM public.user_devices
       WHERE auth_user_id = $1 AND revoked_at IS NULL
       ORDER BY created_at ASC`,
      [authUserId]
    );

    const devices = rows.map((r) => formatDeviceRow(r, currentDeviceId));
    const current = devices.find((d) => d.isCurrent) || null;
    sendJson(res, {
      devices,
      maxDevices: MAX_DEVICES_PER_ACCOUNT,
      currentIsPrimary: Boolean(current?.isPrimary),
      currentHoursUntilPrimary: current ? current.hoursUntilPrimary : 96,
    });
    return true;
  }

  if (pathname === '/devices/heartbeat' && req.method === 'POST') {
    const authUserId = String(body.authUserId || '').trim();
    if (!authUserId) {
      sendError(res, 'Missing authUserId', 400);
      return true;
    }
    const meta = sanitizeDeviceMeta(body, req);
    if (!meta.deviceId) {
      sendError(res, 'Missing deviceId', 400);
      return true;
    }

    const existing = await db.queryOne(
      `SELECT id, revoked_at, created_at FROM public.user_devices
       WHERE auth_user_id = $1 AND device_id = $2`,
      [authUserId, meta.deviceId]
    );

    if (existing && existing.revoked_at) {
      sendJson(res, { status: 'revoked', revoked: true }, 200);
      return true;
    }

    const row = await upsertDeviceSession(db, authUserId, meta);
    const formatted = formatDeviceRow(row, meta.deviceId);
    sendJson(res, { status: 'ok', revoked: false, device: formatted });
    return true;
  }

  if (pathname === '/devices/terminate' && req.method === 'POST') {
    const authUserId = String(body.authUserId || '').trim();
    const currentDeviceId = String(body.currentDeviceId || '').trim();
    const targetDeviceId = body.targetDeviceId ? String(body.targetDeviceId).trim() : null;
    const terminateAllOthers = Boolean(body.terminateAllOthers);

    if (!authUserId || !currentDeviceId) {
      sendError(res, 'Missing authUserId or currentDeviceId', 400);
      return true;
    }

    const currentRow = await db.queryOne(
      `SELECT id, created_at, revoked_at FROM public.user_devices
       WHERE auth_user_id = $1 AND device_id = $2`,
      [authUserId, currentDeviceId]
    );

    if (!currentRow || currentRow.revoked_at) {
      sendError(res, 'SESSION_REVOKED', 401);
      return true;
    }

    const ageMs = Date.now() - new Date(currentRow.created_at).getTime();
    if (ageMs < PRIMARY_DEVICE_MS) {
      sendError(res, 'NOT_PRIMARY_DEVICE', 403);
      return true;
    }

    if (terminateAllOthers) {
      await db.query(
        `UPDATE public.user_devices
         SET revoked_at = NOW()
         WHERE auth_user_id = $1 AND device_id <> $2 AND revoked_at IS NULL`,
        [authUserId, currentDeviceId]
      );
      sendJson(res, { status: 'ok' });
      return true;
    }

    if (!targetDeviceId) {
      sendError(res, 'Missing targetDeviceId', 400);
      return true;
    }

    if (targetDeviceId === currentDeviceId) {
      sendError(res, 'CANNOT_TERMINATE_SELF', 400);
      return true;
    }

    await db.query(
      `UPDATE public.user_devices
       SET revoked_at = NOW()
       WHERE auth_user_id = $1 AND device_id = $2 AND device_id <> $3 AND revoked_at IS NULL`,
      [authUserId, targetDeviceId, currentDeviceId]
    );

    sendJson(res, { status: 'ok' });
    return true;
  }

  if (pathname === '/devices/logout' && req.method === 'POST') {
    const authUserId = String(body.authUserId || '').trim();
    const deviceId = String(body.deviceId || '').trim();
    if (!authUserId || !deviceId) {
      sendError(res, 'Missing authUserId or deviceId', 400);
      return true;
    }
    await db.query(
      `UPDATE public.user_devices
       SET revoked_at = NOW()
       WHERE auth_user_id = $1 AND device_id = $2 AND revoked_at IS NULL`,
      [authUserId, deviceId]
    );
    sendJson(res, { status: 'ok' });
    return true;
  }

  return false;
}

module.exports = { handleSecurityRoute };
