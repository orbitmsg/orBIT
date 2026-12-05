const { AccessToken, RoomServiceClient } = require('livekit-server-sdk');
const crypto = require('crypto');
const db = require('./db');
const { handleGroupsRoute } = require('./groupsHandler');
const { handleSecurityRoute } = require('./securityHandler');

const ENV = {
  LIVEKIT_API_KEY: process.env.LIVEKIT_API_KEY || '',
  LIVEKIT_API_SECRET: process.env.LIVEKIT_API_SECRET || '',
  LIVEKIT_URL: process.env.LIVEKIT_URL || 'wss://orbita-qd7zok2r.livekit.cloud',
  ABLY_API_KEY: process.env.ABLY_API_KEY || '',
  ABLY_API_KEY_2: process.env.ABLY_API_KEY_2 || '',
  PUSHER_KEY: process.env.PUSHER_KEY || 'e8f5cf13f6759775e44e',
  PUSHER_SECRET: process.env.PUSHER_SECRET || '',
  PUSHER_APP_ID: process.env.PUSHER_APP_ID || '2142120',
  PUSHER_CLUSTER: process.env.PUSHER_CLUSTER || 'eu',
  IMAGEKIT_PUBLIC_KEY: process.env.IMAGEKIT_PUBLIC_KEY || '',
  IMAGEKIT_PRIVATE_KEY: process.env.IMAGEKIT_PRIVATE_KEY || '',
  IMAGEKIT_URL_ENDPOINT: process.env.IMAGEKIT_URL_ENDPOINT || '',
  GEMINI_API_KEY: process.env.GEMINI_API_KEY || '',
};

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Requested-With, X-Admin-Token, x-user-id',
};

function applyCorsHeaders(req, res) {
  const origin = req && req.headers ? req.headers.origin : null;
  if (origin && typeof origin === 'string') {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Vary', 'Origin');
  } else {
    res.setHeader('Access-Control-Allow-Origin', CORS_HEADERS['Access-Control-Allow-Origin']);
  }
  res.setHeader('Access-Control-Allow-Methods', CORS_HEADERS['Access-Control-Allow-Methods']);
  res.setHeader('Access-Control-Allow-Headers', CORS_HEADERS['Access-Control-Allow-Headers']);
}

const PUSHER_CONFIGS = [
  {
    appId: ENV.PUSHER_APP_ID,
    key: ENV.PUSHER_KEY,
    secret: ENV.PUSHER_SECRET,
    cluster: ENV.PUSHER_CLUSTER,
  },
  {
    appId: process.env.PUSHER_APP_ID_2 || '2179076',
    key: process.env.PUSHER_KEY_2 || 'a7856d37aeac4f908167',
    secret: process.env.PUSHER_SECRET_2 || ENV.PUSHER_SECRET,
    cluster: process.env.PUSHER_CLUSTER_2 || 'eu',
  },
  {
    appId: process.env.PUSHER_APP_ID_3 || '2179077',
    key: process.env.PUSHER_KEY_3 || '6425abc10a40f7853231',
    secret: process.env.PUSHER_SECRET_3 || ENV.PUSHER_SECRET,
    cluster: process.env.PUSHER_CLUSTER_3 || 'eu',
  },
].filter((s) => Boolean(s.secret));

const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const RATE_LIMIT_MAX_REQUESTS = 240;
const MEDIA_SIGN_RATE_LIMIT_MAX = 25;
const MAX_AVATAR_BANNER_BYTES = 3 * 1024 * 1024;
const MAX_CHAT_MEDIA_BYTES = 15 * 1024 * 1024;
const rateLimitMap = new Map();
const mediaSignRateLimitMap = new Map();

const VALID_PUBLIC_ID_RE = /^[a-zA-Z0-9_\-\/.]{2,128}$/;
const VALID_SOCKET_ID_RE = /^[A-Za-z0-9_.:-]{1,64}$/;

let ed25519Module = null;
try {
  ed25519Module = require('@noble/curves/ed25519.js').ed25519;
} catch {}

function sendJson(res, data, status = 200) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  if (!res.getHeader('Access-Control-Allow-Origin')) {
    for (const [k, v] of Object.entries(CORS_HEADERS)) {
      res.setHeader(k, v);
    }
  }
  res.end(JSON.stringify(data));
}

function sendError(res, error, status = 400) {
  sendJson(res, { error }, status);
}

function safeTimingEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || !a || !b) return false;
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function toUuid(id) {
  if (!id || typeof id !== 'string') return null;
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    return id.toLowerCase();
  }
  const h = crypto.createHash('sha256').update(id).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

function normalizeUsernameInput(value) {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== 'string') return null;
  const cleaned = value.replace(/^@+/, '').trim().toLowerCase();
  return cleaned.length > 0 ? cleaned : null;
}

function parseProfileRow(row) {
  if (!row) return null;
  if (row.nickname === '__ORBITA_DELETED__') {
    return {
      ...row,
      nickname: '__ORBITA_DELETED__',
      username: null,
      avatar_url: null,
      banner_url: null,
      bio: null,
      birthday: null,
      profile_music: null,
      hide_profile_id: true,
      is_online: false,
      last_seen_ms: 0,
      is_deleted: true,
    };
  }
  let bannerUrl = row.banner_url || null;
  let profileMusic = row.profile_music || null;
  let avatars = Array.isArray(row.avatars) ? row.avatars.filter((u) => typeof u === 'string' && u.trim().length > 0) : [];
  let bio = row.bio || null;
  if (bio && typeof bio === 'string') {
    const bannerMatch = bio.match(/<!--banner:(.*?)-->/);
    if (bannerMatch) {
      if (!bannerUrl) {
        bannerUrl = bannerMatch[1] || null;
      }
    }
    const musicMatch = bio.match(/<!--music:(.*?)-->/);
    if (musicMatch) {
      if (!profileMusic) {
        try {
          profileMusic = JSON.parse(decodeURIComponent(musicMatch[1]));
        } catch {}
      }
    }
    const avatarsMatch = bio.match(/<!--avatars:(.*?)-->/);
    if (avatarsMatch && avatars.length === 0) {
      try {
        const parsedAv = JSON.parse(decodeURIComponent(avatarsMatch[1]));
        if (Array.isArray(parsedAv)) {
          avatars = parsedAv.filter((u) => typeof u === 'string' && u.trim().length > 0);
        }
      } catch {}
    }
    bio = bio
      .replace(/<!--banner:.*?-->/g, '')
      .replace(/<!--music:.*?-->/g, '')
      .replace(/<!--avatars:.*?-->/g, '')
      .replace(/<!--presence:.*?-->/g, '')
      .trim() || null;
  }
  if (avatars.length === 0 && row.avatar_url && typeof row.avatar_url === 'string' && row.avatar_url.trim()) {
    avatars = [row.avatar_url.trim()];
  }
  const username = normalizeUsernameInput(row.username);
  return {
    ...row,
    username: username === undefined ? null : username,
    avatars,
    banner_url: bannerUrl,
    profile_music: profileMusic,
    bio,
    is_deleted: false,
  };
}

function coalesceProfileRows(rows) {
  if (!rows || rows.length === 0) return null;
  const parsedRows = rows.map(parseProfileRow).filter(Boolean);
  if (parsedRows.length === 0) return null;
  const deletedRow = parsedRows.find((r) => r.is_deleted);
  if (deletedRow) return deletedRow;
  const newest = parsedRows[0];
  const pickFirst = (key) => {
    for (const r of parsedRows) {
      const val = r[key];
      if (val !== undefined && val !== null && val !== '') {
        return val;
      }
    }
    return null;
  };
  const pickBooleanOrValue = (key) => {
    for (const r of parsedRows) {
      if (r[key] !== undefined && r[key] !== null) {
        return r[key];
      }
    }
    return null;
  };
  return {
    ...newest,
    nickname: pickFirst('nickname'),
    avatar_url: pickFirst('avatar_url'),
    avatars: parsedRows.find((r) => Array.isArray(r.avatars) && r.avatars.length > 0)?.avatars || (pickFirst('avatar_url') ? [pickFirst('avatar_url')] : []),
    banner_url: pickFirst('banner_url'),
    username: pickFirst('username'),
    bio: pickFirst('bio'),
    birthday: pickFirst('birthday'),
    profile_music: parsedRows.find((r) => r.profile_music !== undefined && r.profile_music !== null)?.profile_music ?? null,
    sender_code: pickFirst('sender_code'),
    numeric_id: pickFirst('numeric_id'),
    hide_profile_id: pickBooleanOrValue('hide_profile_id'),
  };
}

function isSameProfileOwner(row, chatId, senderCode) {
  const rSender = row.sender_code ? String(row.sender_code).toLowerCase() : null;
  const rChat = row.chat_id ? String(row.chat_id).toLowerCase() : null;
  const bSender = senderCode ? String(senderCode).toLowerCase() : null;
  const bChat = chatId ? String(chatId).toLowerCase() : null;
  if (bSender && rSender) return rSender === bSender;
  if (!rSender && rChat) return rChat === bSender || rChat === bChat;
  if (!bSender && rSender) return rSender === bChat;
  return Boolean(rChat && bChat && rChat === bChat);
}

function getClientIp(req) {
  const forwarded = req.headers['x-forwarded-for'];
  return (
    (typeof forwarded === 'string' ? forwarded.split(',')[0].trim() : '') ||
    req.socket?.remoteAddress ||
    '127.0.0.1'
  );
}

function hitRateLimit(map, key, maxRequests) {
  const now = Date.now();
  let record = map.get(key);
  if (!record || now - record.resetTime > RATE_LIMIT_WINDOW_MS) {
    record = { count: 1, resetTime: now };
    map.set(key, record);
    if (map.size > 5000) {
      const oldestTime = now - RATE_LIMIT_WINDOW_MS;
      for (const [k, v] of map.entries()) {
        if (v.resetTime < oldestTime) map.delete(k);
      }
    }
    return true;
  }

  record.count += 1;
  return record.count <= maxRequests;
}

function checkRateLimit(req) {
  const clientIp = getClientIp(req);
  const userId = req.headers['x-user-id'] || '';
  return hitRateLimit(rateLimitMap, `${clientIp}:${userId}`, RATE_LIMIT_MAX_REQUESTS);
}

function isAvatarPublicIdOrPath(value) {
  const clean = String(value || '').replace(/^\/+/, '').trim().toLowerCase();
  return /^(avatars?\/|avatar_|av_|banner_)/.test(clean);
}

function getMediaMaxBytes(publicIdOrPath) {
  return isAvatarPublicIdOrPath(publicIdOrPath) ? MAX_AVATAR_BANNER_BYTES : MAX_CHAT_MEDIA_BYTES;
}

function verifyEd25519Signature(pubKeyHex, messageStr, signatureHex) {
  if (!pubKeyHex || !signatureHex || messageStr === undefined) return false;
  try {
    const cleanPub = String(pubKeyHex).trim().toLowerCase();
    const cleanSig = String(signatureHex).trim().toLowerCase();
    const messageBytes = Buffer.from(String(messageStr), 'utf8');

    if (ed25519Module && typeof ed25519Module.verify === 'function') {
      const pubBytes = Buffer.from(cleanPub, 'hex');
      const sigBytes = Buffer.from(cleanSig, 'hex');
      return ed25519Module.verify(sigBytes, messageBytes, pubBytes);
    }

    const pubBytes = Buffer.from(cleanPub, 'hex');
    const sigBytes = Buffer.from(cleanSig, 'hex');
    const spkiPrefix = Buffer.from('302a300506032b6570032100', 'hex');
    const keyObj = crypto.createPublicKey({
      key: Buffer.concat([spkiPrefix, pubBytes]),
      format: 'der',
      type: 'spki',
    });
    return crypto.verify(null, messageBytes, keyObj, sigBytes);
  } catch {
    return false;
  }
}

function verifyServerEd25519(userIdHex, version, configBlob, signatureHex) {
  const cleanUserId = String(userIdHex || '').trim().toLowerCase();
  return verifyEd25519Signature(cleanUserId, `${cleanUserId}${version}${configBlob}`, signatureHex);
}

function createAblyTokenRequest(apiKey, clientId, capability = '{"*":["*"]}', ttl = 3600000) {
  const parts = String(apiKey || '').split(':');
  const keyName = parts[0];
  const keySecret = parts[1];
  const timestamp = Date.now();
  const nonce = crypto.randomBytes(16).toString('hex');

  const signData = [
    keyName,
    ttl,
    capability,
    clientId || '',
    timestamp,
    nonce,
  ].join('\n') + '\n';

  const mac = crypto
    .createHmac('sha256', keySecret || '')
    .update(signData)
    .digest('base64');

  return {
    keyName,
    ttl,
    capability,
    ...(clientId ? { clientId } : {}),
    timestamp,
    nonce,
    mac,
  };
}

function signPusherChannel(pusherKey, pusherSecret, socketId, channelName, channelData) {
  let stringToSign = `${socketId}:${channelName}`;
  if (channelData) {
    stringToSign += `:${channelData}`;
  }
  const hexSignature = crypto.createHmac('sha256', pusherSecret).update(stringToSign).digest('hex');
  return {
    auth: `${pusherKey}:${hexSignature}`,
    ...(channelData ? { channel_data: channelData } : {}),
  };
}

function signImageKitUpload() {
  const token = crypto.randomUUID();
  const expire = Math.floor(Date.now() / 1000) + 300;
  const signature = crypto
    .createHmac('sha1', ENV.IMAGEKIT_PRIVATE_KEY)
    .update(`${token}${expire}`)
    .digest('hex');

  return {
    provider: 'imagekit',
    token,
    expire,
    signature,
    publicKey: ENV.IMAGEKIT_PUBLIC_KEY,
    urlEndpoint: ENV.IMAGEKIT_URL_ENDPOINT,
    uploadUrl: 'https://upload.imagekit.io/api/v1/files/upload',
  };
}

async function fetchImageKitFileDetails(fileId) {
  if (!ENV.IMAGEKIT_PRIVATE_KEY || !fileId) return null;
  const authHeader = `Basic ${Buffer.from(`${ENV.IMAGEKIT_PRIVATE_KEY}:`).toString('base64')}`;
  try {
    const resp = await fetch(`https://api.imagekit.io/v1/files/${encodeURIComponent(String(fileId).trim())}/details`, {
      headers: { Authorization: authHeader },
    });
    if (!resp.ok) return null;
    return await resp.json();
  } catch {
    return null;
  }
}

async function destroyImageKitAsset({ fileId, url }) {
  if (!ENV.IMAGEKIT_PRIVATE_KEY) return false;
  const authHeader = `Basic ${Buffer.from(`${ENV.IMAGEKIT_PRIVATE_KEY}:`).toString('base64')}`;
  try {
    let targetId = fileId ? String(fileId).trim() : '';
    if (!targetId && url && String(url).includes('ik.imagekit.io')) {
      const parsed = new URL(String(url));
      const fileName = decodeURIComponent(parsed.pathname.split('/').pop() || '').replace(/"/g, '').trim();
      if (fileName) {
        const searchRes = await fetch(
          `https://api.imagekit.io/v1/files?searchQuery=${encodeURIComponent(`name="${fileName}"`)}&limit=10`,
          { headers: { Authorization: authHeader } }
        );
        if (searchRes.ok) {
          const files = await searchRes.json();
          if (Array.isArray(files) && files.length > 0) {
            const exact = files.find((f) => f && (f.url === url || f.name === fileName)) || files[0];
            if (exact?.fileId) targetId = exact.fileId;
          }
        }
      }
    }
    if (!targetId) return false;
    const delRes = await fetch(`https://api.imagekit.io/v1/files/${encodeURIComponent(targetId)}`, {
      method: 'DELETE',
      headers: { Authorization: authHeader },
    });
    return delRes.ok;
  } catch {
    return false;
  }
}

async function resolveKeyOwnerCodes(userCode) {
  const clean = String(userCode || '').trim();
  if (!clean) return [];
  const codes = new Set([clean]);
  try {
    const acc = await db.queryOne(
      'SELECT auth_user_id, public_id FROM public.user_accounts WHERE public_id = $1 OR auth_user_id = $1 LIMIT 1',
      [clean]
    );
    if (acc?.auth_user_id) codes.add(acc.auth_user_id);
    if (acc?.public_id) codes.add(acc.public_id);
  } catch {}
  return Array.from(codes);
}

async function triggerPusherEventOnServer(server, channel, event, data) {
  try {
    const bodyStr = JSON.stringify({
      name: event,
      channel,
      data: typeof data === 'string' ? data : JSON.stringify(data),
    });
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const bodyMd5 = crypto.createHash('md5').update(bodyStr).digest('hex');
    const path = `/apps/${server.appId}/events`;
    const queryParams = `auth_key=${server.key}&auth_timestamp=${timestamp}&auth_version=1.0&body_md5=${bodyMd5}`;
    const stringToSign = `POST\n${path}\n${queryParams}`;
    const authSignature = crypto.createHmac('sha256', server.secret).update(stringToSign).digest('hex');
    const url = `https://api-${server.cluster}.pusher.com${path}?${queryParams}&auth_signature=${authSignature}`;

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: bodyStr,
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function triggerPusherEvent(channel, event, data) {
  if (PUSHER_CONFIGS.length === 0) return false;
  const results = await Promise.allSettled(
    PUSHER_CONFIGS.map((server) => triggerPusherEventOnServer(server, channel, event, data))
  );
  return results.some((r) => r.status === 'fulfilled' && r.value === true);
}

async function triggerAblyEvent(channel, name, data) {
  const keys = [ENV.ABLY_API_KEY, ENV.ABLY_API_KEY_2].filter(Boolean);
  if (keys.length === 0) return false;
  for (const key of keys) {
    try {
      const basicAuth = Buffer.from(key).toString('base64');
      const url = `https://rest.ably.io/channels/${encodeURIComponent(channel)}/messages`;
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${basicAuth}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ name, data }),
      });
      if (res.ok) return true;
    } catch {}
  }
  return false;
}

async function getParsedBody(req) {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'object') return req.body;
    if (typeof req.body === 'string' && req.body.trim()) {
      try {
        return JSON.parse(req.body);
      } catch {
        return {};
      }
    }
  }
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
    });
    req.on('end', () => {
      try {
        resolve(data ? JSON.parse(data) : {});
      } catch {
        resolve({});
      }
    });
  });
}

module.exports = async function handler(req, res) {
  applyCorsHeaders(req, res);

  if (req.method === 'OPTIONS') {
    res.statusCode = 200;
    res.end();
    return;
  }

  const parsedUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const query = req.query || Object.fromEntries(parsedUrl.searchParams.entries());

  let rawPath = query.__path || req.headers['x-matched-path'] || req.headers['x-invoke-path'] || parsedUrl.pathname || '/';
  if (rawPath.startsWith('/api/index')) {
    rawPath = rawPath.replace(/^\/api\/index/, '') || '/';
  } else if (rawPath.startsWith('/api')) {
    rawPath = rawPath.replace(/^\/api/, '') || '/';
  }
  let pathname = rawPath.split('?')[0];
  if (!pathname.startsWith('/')) {
    pathname = `/${pathname}`;
  }

  const body = await getParsedBody(req);

  return await db.runWithRequestDb(async () => {
  try {
    if (pathname === '/' || pathname === '/health') {
      const dbHost = db.getConnectionString() ? (() => {
        try {
          return new URL(db.getConnectionString()).hostname;
        } catch {
          return 'configured';
        }
      })() : null;
      return sendJson(res, {
        status: 'ok',
        service: 'orbita-aiven-gateway',
        capabilities: ['livekit', 'ably', 'relay', 'pusher', 'imagekit'],
        db_host: dbHost,
        imagekit_configured: Boolean(ENV.IMAGEKIT_PUBLIC_KEY && ENV.IMAGEKIT_PRIVATE_KEY && ENV.IMAGEKIT_URL_ENDPOINT),
        timestamp: Date.now(),
      });
    }

    if (!checkRateLimit(req)) {
      return sendError(res, 'Rate limit exceeded. Please wait a minute.', 429);
    }

    if (pathname.startsWith('/groups')) {
      return await handleGroupsRoute({
        req,
        res,
        pathname,
        query,
        body,
        db,
        triggerPusherEvent,
        triggerAblyEvent,
        destroyImageKitAsset,
        ENV,
      });
    }

    if (await handleSecurityRoute({ pathname, req, res, body, query, db, sendJson, sendError })) {
      return;
    }

    if (pathname === '/relay/register-id' && req.method === 'POST') {
      const authUserId = String(body.authUserId || body.userId || '').trim();
      const signingPublicKey = body.signingPublicKey ? String(body.signingPublicKey).trim() : null;
      const nickname = body.nickname ? String(body.nickname).trim() : null;

      if (!authUserId || authUserId.length > 128) {
        return sendError(res, 'Missing or invalid authUserId', 400);
      }

      const result = await db.withTx(async (client) => {
        await client.query('SELECT pg_advisory_xact_lock(982451653)');

        const existingRes = await client.query(
          'SELECT id::TEXT AS public_id FROM public.user_accounts WHERE auth_user_id = $1 LIMIT 1',
          [authUserId]
        );
        if (existingRes.rows[0]?.public_id) {
          return { publicId: existingRes.rows[0].public_id, existing: true };
        }

        const nextIdRes = await client.query(
          `SELECT CASE
             WHEN NOT EXISTS (SELECT 1 FROM public.user_accounts WHERE id = 10000000) THEN 10000000
             ELSE (
               SELECT MIN(a.id) + 1
               FROM public.user_accounts a
               WHERE a.id >= 10000000
                 AND a.id < 99999999
                 AND NOT EXISTS (SELECT 1 FROM public.user_accounts b WHERE b.id = a.id + 1)
             )
           END AS next_id`
        );
        const nextId = nextIdRes.rows[0]?.next_id;
        if (!nextId) {
          return { publicId: null, existing: false };
        }

        const createdRes = await client.query(
          `INSERT INTO public.user_accounts (id, auth_user_id, signing_public_key, nickname)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (auth_user_id) DO UPDATE SET updated_at = NOW()
           RETURNING id::TEXT AS public_id`,
          [nextId, authUserId, signingPublicKey, nickname]
        );

        await client.query(
          `SELECT setval('public.user_public_id_seq', GREATEST(10000000, COALESCE((SELECT MAX(id) FROM public.user_accounts), 10000000)))`
        ).catch(() => {});

        return { publicId: createdRes.rows[0]?.public_id || null, existing: false };
      });

      const publicId = result?.publicId;
      if (!publicId) {
        return sendError(res, 'Failed to allocate user ID', 500);
      }

      if (!result.existing && nickname) {
        await db.query(
          `INSERT INTO public.profile_updates (chat_id, sender_code, numeric_id, nickname, updated_at)
           VALUES ($1, $1, $1, $2, NOW())`,
          [publicId, nickname]
        ).catch(() => {});
      }

      return sendJson(res, { status: 'ok', publicId, existing: result.existing });
    }

    if (pathname === '/user/config') {
      if (req.method === 'GET') {
        const userId = String(query.user_id || query.userId || '').trim().toLowerCase();
        if (!userId) return sendError(res, 'Missing user_id', 400);
        if (!/^[0-9a-f]{64}$/i.test(userId)) return sendError(res, 'Invalid user_id format', 400);

        const configData = await db.queryOne(
          'SELECT config_blob, version, updated_at FROM public.user_configs WHERE user_id = $1 LIMIT 1',
          [userId]
        );

        if (!configData) {
          return sendJson(res, { status: 'not_found', config_blob: null, version: 0, updated_at: null }, 404);
        }

        return sendJson(res, {
          status: 'ok',
          config_blob: configData.config_blob,
          version: Number(configData.version),
          updated_at: configData.updated_at,
        });
      }

      if (req.method === 'DELETE' || query.action === 'delete' || body.action === 'delete') {
        const userId = String(query.user_id || query.userId || body.user_id || body.userId || req.headers['x-user-id'] || '').trim().toLowerCase();
        if (!userId || !/^[0-9a-f]{64}$/i.test(userId)) {
          return sendError(res, 'Invalid or missing user_id', 400);
        }
        await db.query('DELETE FROM public.user_configs WHERE user_id = $1', [userId]);
        return sendJson(res, { status: 'ok', deleted: true });
      }

      if (req.method === 'PUT' || req.method === 'POST') {
        const userId = String(body.user_id || body.userId || query.user_id || query.userId || req.headers['x-user-id'] || '').trim().toLowerCase();
        const configBlob = body.config_blob || body.configBlob;
        const version = Number(body.version);
        const signature = String(body.signature || '').trim().toLowerCase();

        if (!userId || !/^[0-9a-f]{64}$/i.test(userId)) {
          return sendError(res, 'Invalid or missing user_id', 400);
        }
        if (!configBlob || typeof configBlob !== 'string') {
          return sendError(res, 'Invalid or missing config_blob', 400);
        }
        if (!Number.isSafeInteger(version) || version <= 0) {
          return sendError(res, 'Invalid version: must be a positive integer', 400);
        }
        if (!signature || !/^[0-9a-f]{128}$/i.test(signature)) {
          return sendError(res, 'Invalid or missing signature (expected 128 hex chars)', 400);
        }
        if (Buffer.byteLength(configBlob, 'utf8') > 5 * 1024 * 1024) {
          return sendError(res, 'Payload too large: config_blob exceeds 5 MB limit', 413);
        }
        if (!verifyServerEd25519(userId, version, configBlob, signature)) {
          return sendError(res, 'Invalid Ed25519 signature', 401);
        }

        const existing = await db.queryOne(
          'SELECT version FROM public.user_configs WHERE user_id = $1 LIMIT 1',
          [userId]
        );
        if (existing && existing.version !== null && existing.version !== undefined) {
          const currentVersion = Number(existing.version);
          if (version <= currentVersion) {
            return sendError(res, `Conflict: incoming version (${version}) must be strictly greater than current version (${currentVersion})`, 409);
          }
        }

        const nowIso = new Date().toISOString();
        await db.query(
          `INSERT INTO public.user_configs (user_id, config_blob, version, signature, updated_at)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (user_id) DO UPDATE
           SET config_blob = EXCLUDED.config_blob,
               version = EXCLUDED.version,
               signature = EXCLUDED.signature,
               updated_at = EXCLUDED.updated_at`,
          [userId, configBlob, version, signature, nowIso]
        );

        return sendJson(res, { status: 'ok', version, updated_at: nowIso });
      }

      return sendError(res, `Method not allowed: ${req.method}`, 405);
    }

    if (pathname === '/token' || pathname === '/livekit/token' || pathname === '/livekit-token') {
      if (req.method !== 'POST') return sendError(res, 'Method not allowed', 405);
      const { room, identity, name } = body;
      if (!room || !identity) return sendError(res, 'Missing room or identity', 400);

      const at = new AccessToken(ENV.LIVEKIT_API_KEY, ENV.LIVEKIT_API_SECRET, {
        identity,
        name: name || identity,
      });
      at.addGrant({
        room,
        roomJoin: true,
        canPublish: true,
        canSubscribe: true,
        canPublishData: true,
      });

      try {
        const rsClient = new RoomServiceClient(ENV.LIVEKIT_URL, ENV.LIVEKIT_API_KEY, ENV.LIVEKIT_API_SECRET);
        const requestedMax = Number(body.maxParticipants);
        const maxParticipants = Number.isFinite(requestedMax) && requestedMax >= 2 && requestedMax <= 100
          ? requestedMax
          : (String(room).startsWith('group-') ? 50 : 2);
        await rsClient.createRoom({ name: room, emptyTimeout: 300, departureTimeout: 20, maxParticipants });
      } catch {}

      const token = await at.toJwt();
      return sendJson(res, { token, url: ENV.LIVEKIT_URL });
    }

    if (pathname === '/support.png' || pathname === '/support-avatar') {
      res.writeHead(302, { Location: SUPPORT_AVATAR_URL });
      return res.end();
    }

    if (pathname === '/ably-auth' || pathname === '/ably/auth') {
      let clientId = query.clientId || body.clientId || undefined;
      if (clientId !== undefined) {
        clientId = String(clientId).trim().slice(0, 128);
      }
      const capability = JSON.stringify({ '*': ['subscribe', 'publish', 'presence', 'history'] });
      const rawTtl = parseInt(query.ttl || body.ttl || '3600000', 10);
      const ttl = Number.isFinite(rawTtl) ? Math.min(Math.max(rawTtl, 60000), 3600000) : 3600000;
      const keyIndex = query.keyIndex || body.keyIndex || '0';
      const keyToUse = keyIndex === '1' ? (ENV.ABLY_API_KEY_2 || ENV.ABLY_API_KEY) : (ENV.ABLY_API_KEY || ENV.ABLY_API_KEY_2);

      const tokenRequest = createAblyTokenRequest(keyToUse, clientId, capability, ttl);
      return sendJson(res, tokenRequest);
    }

    if (pathname === '/pusher/auth' || pathname === '/pusher-auth') {
      const socketId = String(body.socket_id || body.socketId || query.socket_id || '').trim();
      const channelName = String(body.channel_name || body.channelName || query.channel_name || '').trim();
      const userId = body.user_id || body.userId || '';
      const userInfo = body.user_info || body.userInfo || null;
      const requestedKey = body.pusher_key || body.key || query.pusher_key || '';

      if (!socketId || !channelName) {
        return sendError(res, 'Missing socket_id or channel_name', 400);
      }
      if (!VALID_SOCKET_ID_RE.test(socketId)) {
        return sendError(res, 'Invalid socket_id', 400);
      }
      if (!/^(private-|presence-)[A-Za-z0-9_\-:.=@,]{1,192}$/.test(channelName) || channelName.includes('support-admin')) {
        return sendError(res, 'Invalid channel_name', 403);
      }

      const targetServer = PUSHER_CONFIGS.find((c) => c.key === requestedKey) || PUSHER_CONFIGS[0];
      if (!targetServer || !targetServer.secret) {
        return sendError(res, 'No matching Pusher credentials', 500);
      }

      let channelDataStr = undefined;
      if (channelName.startsWith('presence-')) {
        channelDataStr = JSON.stringify({
          user_id: userId || socketId,
          user_info: userInfo || { nickname: 'user' },
        });
      }

      return sendJson(
        res,
        signPusherChannel(targetServer.key, targetServer.secret, socketId, channelName, channelDataStr)
      );
    }

    if (
      pathname === '/media/sign' ||
      pathname === '/imagekit/sign'
    ) {
      if (!ENV.IMAGEKIT_PUBLIC_KEY || !ENV.IMAGEKIT_PRIVATE_KEY || !ENV.IMAGEKIT_URL_ENDPOINT) {
        return sendError(res, 'ImageKit not configured', 500);
      }
      if (!hitRateLimit(mediaSignRateLimitMap, getClientIp(req), MEDIA_SIGN_RATE_LIMIT_MAX)) {
        return sendError(res, 'Too many upload signature requests', 429);
      }
      const publicId = String(query.public_id || query.publicId || body.publicId || body.public_id || '').trim();
      if (!publicId || !VALID_PUBLIC_ID_RE.test(publicId)) {
        return sendError(res, 'Invalid or missing publicId', 400);
      }
      const rawSize = query.fileSize ?? query.file_size ?? body.fileSize ?? body.file_size;
      const fileSize = Number(rawSize);
      if (!Number.isFinite(fileSize) || fileSize <= 0) {
        return sendError(res, 'Missing or invalid fileSize', 400);
      }
      const maxBytes = getMediaMaxBytes(publicId);
      if (fileSize > maxBytes) {
        return sendError(res, `File exceeds server limit (${Math.round(maxBytes / (1024 * 1024))} MB)`, 413);
      }
      return sendJson(res, signImageKitUpload());
    }

    if (
      pathname === '/media/destroy' ||
      pathname === '/imagekit/destroy'
    ) {
      const fileId = String(body.fileId || query.fileId || '').trim();
      const url = String(body.url || query.url || '').trim();
      if (!fileId && !url) {
        return sendJson(res, { success: true });
      }
      const success = await destroyImageKitAsset({ fileId, url });
      return sendJson(res, { success });
    }

    if (
      pathname === '/media/webhook' ||
      pathname === '/imagekit/webhook'
    ) {
      const fileId = String(body?.data?.fileId || body?.fileId || '').trim();
      if (!fileId) {
        return sendJson(res, { received: true, enforced: false });
      }
      const details = await fetchImageKitFileDetails(fileId);
      if (!details || !details.fileId) {
        return sendJson(res, { received: true, enforced: false });
      }
      const actualSize = Number(details.size || 0);
      const maxBytes = getMediaMaxBytes(details.filePath || details.name || '');
      if (actualSize > maxBytes) {
        const deleted = await destroyImageKitAsset({ fileId: details.fileId });
        return sendJson(res, {
          received: true,
          enforced: true,
          deleted,
          fileId: details.fileId,
          size: actualSize,
          limit: maxBytes,
        });
      }
      return sendJson(res, {
        received: true,
        enforced: false,
        fileId: details.fileId,
        size: actualSize,
        limit: maxBytes,
      });
    }

    if (pathname === '/relay/message' && req.method === 'POST') {
      const { chatId, senderId, recipientId, ciphertext, messageIndex, dhPublicKey, clientMsgId, id, prevChainCount } = body;
      if (!chatId || !senderId || !recipientId || !ciphertext) {
        return sendError(res, 'Missing required message parameters', 400);
      }
      const baseMsgId = id || clientMsgId;
      const rowId = baseMsgId ? toUuid(`${baseMsgId}:${recipientId}`) : crypto.randomUUID();
      try {
        const resQuery = await db.query(
          `INSERT INTO public.messages (id, chat_id, sender_id, recipient_id, ciphertext, message_index, dh_public_key, prev_chain_count)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
           ON CONFLICT (id) DO NOTHING
           RETURNING *`,
          [rowId, chatId, senderId, recipientId, ciphertext, messageIndex ?? 0, dhPublicKey ?? null, prevChainCount ?? null]
        );
        if (resQuery.rows.length === 0) {
          return sendJson(res, { status: 'ok', duplicate: true });
        }
        return sendJson(res, { status: 'ok', data: resQuery.rows });
      } catch (err) {
        return sendError(res, err.message, 500);
      }
    }

    if (pathname === '/relay/messages' && req.method === 'GET') {
      const rawIds = query.recipientIds || query.recipientId;
      if (!rawIds) return sendError(res, 'Missing recipientId parameter', 400);
      const recipientIds = String(rawIds).split(',').map((s) => s.trim()).filter(Boolean);
      if (recipientIds.length === 0) return sendJson(res, { messages: [] });

      const { rows } = await db.query(
        `SELECT * FROM public.messages
         WHERE delivered = false AND recipient_id = ANY($1)
         ORDER BY created_at ASC, message_index ASC`,
        [recipientIds]
      );
      return sendJson(res, { messages: rows });
    }

    if (pathname === '/relay/message/delivered' && req.method === 'POST') {
      if (!body.messageId) return sendError(res, 'Missing messageId parameter', 400);
      await db.query('DELETE FROM public.messages WHERE id = $1', [String(body.messageId)]);
      return sendJson(res, { status: 'ok' });
    }

    if (pathname === '/relay/handshake' && req.method === 'POST') {
      const { chatId, recipientCode, senderNickname, senderPublicKey, senderAvatarUrl, senderCode } = body;
      if (!chatId || !recipientCode || !senderNickname || !senderPublicKey) {
        return sendError(res, 'Missing required handshake parameters', 400);
      }
      const { rows } = await db.query(
        `INSERT INTO public.handshakes (chat_id, recipient_code, sender_nickname, sender_public_key, sender_avatar_url, sender_code)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING *`,
        [chatId, recipientCode, senderNickname, senderPublicKey, senderAvatarUrl || null, senderCode || null]
      );
      return sendJson(res, { status: 'ok', data: rows });
    }

    if (pathname === '/relay/handshakes' && req.method === 'GET') {
      const recipientCode = query.recipientCode;
      const recipientCodes = query.recipientCodes ? String(query.recipientCodes).split(',').map((s) => s.trim()).filter(Boolean) : [];
      const targetCodes = recipientCodes.length > 0 ? recipientCodes : (recipientCode ? [String(recipientCode).trim()] : []);
      if (targetCodes.length === 0) return sendError(res, 'Missing recipientCode parameter', 400);

      const { rows } = await db.query(
        `SELECT * FROM public.handshakes
         WHERE consumed = false AND recipient_code = ANY($1)
         ORDER BY created_at ASC`,
        [targetCodes]
      );
      return sendJson(res, { handshakes: rows });
    }

    if (pathname === '/relay/handshake/consumed' && req.method === 'POST') {
      if (!body.handshakeId) return sendError(res, 'Missing handshakeId parameter', 400);
      await db.query('DELETE FROM public.handshakes WHERE id = $1', [String(body.handshakeId)]);
      return sendJson(res, { status: 'ok' });
    }

    if (pathname === '/relay/chat-handshakes' && req.method === 'GET') {
      const chatId = query.chatId;
      if (!chatId) return sendError(res, 'Missing chatId parameter', 400);
      const { rows } = await db.query(
        'SELECT * FROM public.handshakes WHERE chat_id = $1 ORDER BY created_at DESC',
        [String(chatId)]
      );
      return sendJson(res, { handshakes: rows });
    }

    if (pathname === '/relay/non-message' && req.method === 'POST') {
      const { id, chatId, senderId, recipientId, ciphertext } = body;
      if (!chatId || !senderId || !recipientId || !ciphertext) {
        return sendError(res, 'Missing required non-message parameters', 400);
      }
      const rowId = id || `non_${Date.now()}_${Math.random().toString(36).slice(2, 11)}`;
      const resQuery = await db.query(
        `INSERT INTO public.non_messages (id, chat_id, sender_id, recipient_id, ciphertext, message_index, delivered)
         VALUES ($1, $2, $3, $4, $5, 0, false)
         ON CONFLICT (id) DO NOTHING
         RETURNING *`,
        [rowId, chatId, senderId, recipientId, ciphertext]
      );
      if (resQuery.rows.length === 0) {
        return sendJson(res, { status: 'ok', duplicate: true });
      }
      return sendJson(res, { status: 'ok', data: resQuery.rows });
    }

    if (pathname === '/relay/non-messages' && req.method === 'GET') {
      const recipientId = query.recipientId;
      const recipientIds = query.recipientIds ? String(query.recipientIds).split(',').map((s) => s.trim()).filter(Boolean) : [];
      const targetIds = recipientIds.length > 0 ? recipientIds : (recipientId ? [String(recipientId).trim()] : []);
      if (targetIds.length === 0) return sendError(res, 'Missing recipientId parameter', 400);

      const { rows } = await db.query(
        `SELECT * FROM public.non_messages
         WHERE delivered = false AND recipient_id = ANY($1)
         ORDER BY created_at ASC`,
        [targetIds]
      );
      return sendJson(res, { non_messages: rows });
    }

    if (pathname === '/relay/non-message/delivered' && req.method === 'POST') {
      if (!body.messageId) return sendError(res, 'Missing messageId parameter', 400);
      await db.query('DELETE FROM public.non_messages WHERE id = $1', [String(body.messageId)]);
      return sendJson(res, { status: 'ok' });
    }

    if (pathname === '/relay/profile' && req.method === 'POST') {
      if (!body.chatId) return sendError(res, 'Missing chatId parameter', 400);

      const incomingUsername = normalizeUsernameInput(body.username);
      const incomingSenderCode = body.senderCode ? String(body.senderCode).trim() : undefined;
      const canonicalChatId = incomingSenderCode || String(body.chatId).trim();

      if (incomingUsername) {
        const { rows: existingRows } = await db.query(
          'SELECT sender_code, chat_id FROM public.profile_updates WHERE LOWER(username) = LOWER($1)',
          [incomingUsername]
        );
        if (existingRows.some((row) => !isSameProfileOwner(row, canonicalChatId, incomingSenderCode))) {
          return sendError(res, 'USERNAME_TAKEN', 409);
        }
      }

      let existingProfileRows = [];
      if (incomingSenderCode) {
        const resBySender = await db.query(
          `SELECT * FROM public.profile_updates
           WHERE LOWER(sender_code) = LOWER($1) OR LOWER(chat_id) = LOWER($1)
           ORDER BY updated_at DESC LIMIT 20`,
          [incomingSenderCode]
        );
        existingProfileRows = resBySender.rows;
      } else {
        const resNoSender = await db.query(
          `SELECT * FROM public.profile_updates
           WHERE chat_id = $1 AND sender_code IS NULL
           ORDER BY updated_at DESC LIMIT 10`,
          [canonicalChatId]
        );
        existingProfileRows = resNoSender.rows;
      }

      const existingMerged = coalesceProfileRows(existingProfileRows);

      let incomingBanner = body.bannerUrl !== undefined ? (body.bannerUrl || null) : undefined;
      let incomingMusic = body.profileMusic !== undefined ? (body.profileMusic || null) : undefined;
      let incomingBio = body.bio !== undefined ? (body.bio || null) : undefined;
      if (typeof incomingBio === 'string') {
        const bannerMatch = incomingBio.match(/<!--banner:(.*?)-->/);
        if (bannerMatch && incomingBanner === undefined) {
          incomingBanner = bannerMatch[1] || null;
        }
        const musicMatch = incomingBio.match(/<!--music:(.*?)-->/);
        if (musicMatch && incomingMusic === undefined) {
          try {
            incomingMusic = JSON.parse(decodeURIComponent(musicMatch[1]));
          } catch {}
        }
        incomingBio = incomingBio
          .replace(/<!--banner:.*?-->/g, '')
          .replace(/<!--music:.*?-->/g, '')
          .replace(/<!--avatars:.*?-->/g, '')
          .replace(/<!--presence:.*?-->/g, '')
          .trim() || null;
      }

      const prevAvatarsList = Array.isArray(existingMerged?.avatars) && existingMerged.avatars.length > 0
        ? existingMerged.avatars
        : (existingMerged?.avatar_url ? [existingMerged.avatar_url] : []);
      const hasExplicitAvatars = Array.isArray(body.avatars);
      let mergedAvatars = hasExplicitAvatars
        ? Array.from(new Set(body.avatars.map((u) => String(u || '').trim()).filter(Boolean)))
        : [...prevAvatarsList];

      const mergedNickname = body.nickname !== undefined ? (body.nickname || null) : (existingMerged?.nickname ?? null);
      let mergedAvatarUrl = body.avatarUrl !== undefined ? (body.avatarUrl || null) : (hasExplicitAvatars ? (mergedAvatars[0] || null) : (existingMerged?.avatar_url ?? null));
      if (!hasExplicitAvatars) {
        if (body.avatarUrl && typeof body.avatarUrl === 'string' && body.avatarUrl.trim()) {
          const cleanNew = body.avatarUrl.trim();
          mergedAvatars = [cleanNew, ...mergedAvatars.filter((u) => u !== cleanNew)];
          mergedAvatarUrl = cleanNew;
        } else if (body.avatarUrl === null) {
          mergedAvatars = prevAvatarsList.filter((u) => u !== existingMerged?.avatar_url);
          mergedAvatarUrl = mergedAvatars[0] || null;
        }
      }
      const mergedBio = incomingBio !== undefined ? incomingBio : (existingMerged?.bio ?? null);
      const mergedUsername = incomingUsername !== undefined ? incomingUsername : (existingMerged?.username ?? null);
      const mergedBirthday = body.birthday !== undefined ? (body.birthday || null) : (existingMerged?.birthday ?? null);
      const mergedHideProfileId = body.hideProfileId !== undefined ? body.hideProfileId : (existingMerged?.hide_profile_id ?? null);
      const mergedSenderCode = incomingSenderCode !== undefined ? incomingSenderCode : (existingMerged?.sender_code ?? null);
      const mergedMusic = incomingMusic !== undefined ? incomingMusic : (existingMerged?.profile_music ?? null);
      const incomingNumericId = body.numericId !== undefined ? (body.numericId || null) : (body.numeric_id !== undefined ? (body.numeric_id || null) : undefined);
      const mergedNumericId = incomingNumericId !== undefined ? incomingNumericId : (existingMerged?.numeric_id ?? null);

      let effectiveBio = mergedBio || null;
      if (mergedMusic) {
        const musicTag = `<!--music:${encodeURIComponent(JSON.stringify(mergedMusic))}-->`;
        effectiveBio = effectiveBio ? `${effectiveBio}\n${musicTag}` : musicTag;
      }
      if (mergedAvatars.length > 0) {
        const avatarsTag = `<!--avatars:${encodeURIComponent(JSON.stringify(mergedAvatars))}-->`;
        effectiveBio = effectiveBio ? `${effectiveBio}\n${avatarsTag}` : avatarsTag;
      }

      const nowIso = new Date().toISOString();
      let savedRows = [];

      if (existingProfileRows.length > 0 && existingProfileRows[0]?.id) {
        const targetId = existingProfileRows[0].id;
        const upd = await db.query(
          `UPDATE public.profile_updates
           SET chat_id = $1, nickname = $2, avatar_url = $3,
               hide_profile_id = $4, sender_code = $5, numeric_id = $6,
               bio = $7, username = $8, birthday = $9, profile_music = $10, updated_at = $11
           WHERE id = $12
           RETURNING *`,
          [
            canonicalChatId,
            mergedNickname,
            mergedAvatarUrl,
            mergedHideProfileId,
            mergedSenderCode,
            mergedNumericId,
            effectiveBio,
            mergedUsername,
            mergedBirthday,
            mergedMusic ? JSON.stringify(mergedMusic) : null,
            nowIso,
            targetId,
          ]
        );
        savedRows = upd.rows;

        if (existingProfileRows.length > 1) {
          const duplicateIds = existingProfileRows.slice(1).map((r) => r.id).filter(Boolean);
          if (duplicateIds.length > 0) {
            await db.query('DELETE FROM public.profile_updates WHERE id = ANY($1)', [duplicateIds]).catch(() => {});
          }
        }
      } else {
        const ins = await db.query(
          `INSERT INTO public.profile_updates (
             chat_id, nickname, avatar_url, hide_profile_id,
             sender_code, numeric_id, bio, username, birthday, profile_music, updated_at
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
           RETURNING *`,
          [
            canonicalChatId,
            mergedNickname,
            mergedAvatarUrl,
            mergedHideProfileId,
            mergedSenderCode,
            mergedNumericId,
            effectiveBio,
            mergedUsername,
            mergedBirthday,
            mergedMusic ? JSON.stringify(mergedMusic) : null,
            nowIso,
          ]
        );
        savedRows = ins.rows;
      }

      const obsoleteMediaUrls = [];
      const keptAvatarsSet = new Set(mergedAvatars);
      for (const oldAv of prevAvatarsList) {
        if (oldAv && oldAv.includes('ik.imagekit.io') && !keptAvatarsSet.has(oldAv)) {
          obsoleteMediaUrls.push(oldAv);
        }
      }
      if (obsoleteMediaUrls.length > 0) {
        await Promise.allSettled(obsoleteMediaUrls.map((u) => destroyImageKitAsset({ url: u })));
      }

      return sendJson(res, { status: 'ok', data: savedRows });
    }

    if (pathname === '/relay/profiles-batch' && req.method === 'POST') {
      const rawCodes = Array.isArray(body.codes) ? body.codes : [];
      const cleanCodes = Array.from(new Set(rawCodes.map((c) => String(c || '').trim()).filter(Boolean))).slice(0, 100);
      if (cleanCodes.length === 0) return sendJson(res, { profiles: {} });

      const lowerCodes = cleanCodes.map((c) => c.toLowerCase());
      const { rows } = await db.query(
        `SELECT * FROM public.profile_updates
         WHERE LOWER(sender_code) = ANY($1) OR LOWER(chat_id) = ANY($1) OR LOWER(numeric_id) = ANY($1)
         ORDER BY updated_at DESC`,
        [lowerCodes]
      );

      const profiles = {};
      const accCreatedMap = new Map();
      try {
        const accRes = await db.query(
          'SELECT public_id, auth_user_id, created_at FROM public.user_accounts WHERE public_id = ANY($1) OR auth_user_id = ANY($1)',
          [cleanCodes]
        );
        for (const a of accRes.rows) {
          if (a.created_at) {
            if (a.public_id) accCreatedMap.set(String(a.public_id).toLowerCase(), a.created_at);
            if (a.auth_user_id) accCreatedMap.set(String(a.auth_user_id).toLowerCase(), a.created_at);
          }
        }
      } catch {}

      for (const code of cleanCodes) {
        const lc = code.toLowerCase();
        const matching = rows.filter(
          (r) =>
            (r.sender_code && String(r.sender_code).toLowerCase() === lc) ||
            (r.chat_id && String(r.chat_id).toLowerCase() === lc) ||
            (r.numeric_id && String(r.numeric_id).toLowerCase() === lc)
        );
        if (matching.length > 0) {
          const coalesced = coalesceProfileRows(matching);
          if (coalesced) {
            const accCreated =
              accCreatedMap.get(lc) ||
              (coalesced.sender_code && accCreatedMap.get(String(coalesced.sender_code).toLowerCase())) ||
              (coalesced.numeric_id && accCreatedMap.get(String(coalesced.numeric_id).toLowerCase())) ||
              null;
            if (accCreated) {
              coalesced.created_at = accCreated;
            }
          }
          profiles[code] = coalesced;
        }
      }
      return sendJson(res, { profiles });
    }

    if (pathname === '/relay/check-username' && req.method === 'GET') {
      const username = normalizeUsernameInput(query.username) || '';
      const excludeCode = query.excludeCode || null;
      if (!username || username === 'support') return sendJson(res, { available: false });

      const { rows } = await db.query(
        "SELECT sender_code, chat_id FROM public.profile_updates WHERE LOWER(username) = LOWER($1) AND (nickname IS NULL OR nickname <> '__ORBITA_DELETED__')",
        [username]
      );
      if (rows.length === 0) return sendJson(res, { available: true });

      const ex = excludeCode ? String(excludeCode).toLowerCase() : null;
      const isTaken = rows.some((row) => {
        if (!ex) return true;
        if (row.sender_code) return String(row.sender_code).toLowerCase() !== ex;
        if (row.chat_id) return String(row.chat_id).toLowerCase() !== ex;
        return true;
      });
      return sendJson(res, { available: !isTaken });
    }

    if (pathname === '/relay/resolve-username' && req.method === 'GET') {
      const username = normalizeUsernameInput(query.username) || '';
      if (!username) return sendJson(res, { user: null });

      const { rows } = await db.query(
        "SELECT * FROM public.profile_updates WHERE LOWER(username) = LOWER($1) AND (nickname IS NULL OR nickname <> '__ORBITA_DELETED__') ORDER BY updated_at DESC LIMIT 10",
        [username]
      );
      if (rows.length === 0) {
        if (username === 'support') {
          return sendJson(res, {
            user: {
              user_code: 'system_support',
              nickname: 'Техническая поддержка',
              avatar_url: SUPPORT_AVATAR_URL,
              banner_url: null,
              username: 'support',
              bio: 'Официальная служба технической поддержки мессенджера Orbita',
              updated_at: new Date().toISOString(),
            },
          });
        }
        return sendJson(res, { user: null });
      }

      const primaryOwner = String(rows[0].sender_code || rows[0].chat_id || '').toLowerCase();
      const ownerRows = rows.filter((r) => String(r.sender_code || r.chat_id || '').toLowerCase() === primaryOwner);
      const merged = coalesceProfileRows(ownerRows);
      if (!merged) return sendJson(res, { user: null });

      let createdAt = null;
      try {
        const ownerKeys = Array.from(new Set([merged.sender_code, merged.numeric_id, merged.chat_id].filter(Boolean)));
        if (ownerKeys.length > 0) {
          const accRow = await db.queryOne(
            'SELECT created_at FROM public.user_accounts WHERE public_id = ANY($1) OR auth_user_id = ANY($1) LIMIT 1',
            [ownerKeys]
          );
          if (accRow?.created_at) createdAt = accRow.created_at;
        }
      } catch {}

      return sendJson(res, {
        user: {
          user_code: merged.sender_code || merged.chat_id,
          numeric_id: merged.numeric_id || merged.sender_code || merged.chat_id || null,
          nickname: merged.nickname || 'User',
          avatar_url: merged.avatar_url || null,
          avatars: merged.avatars || [],
          banner_url: merged.banner_url || null,
          username: merged.username || null,
          bio: merged.bio || null,
          birthday: merged.birthday || null,
          profile_music: merged.profile_music || null,
          created_at: createdAt,
          updated_at: merged.updated_at,
        },
      });
    }

    if (pathname === '/relay/search-users' && req.method === 'GET') {
      const rawQ = String(query.q || '').replace(/^@+/, '').replace(/[%_]/g, '').trim();
      const q = rawQ.toLowerCase();
      const limit = Math.max(1, Math.min(50, parseInt(query.limit, 10) || 20));
      if (!q) return sendJson(res, { users: [] });

      const { rows } = await db.query(
        `SELECT * FROM public.profile_updates
         WHERE (username ILIKE $1 OR LOWER(sender_code) = $2)
           AND (nickname IS NULL OR nickname <> '__ORBITA_DELETED__')
         ORDER BY updated_at DESC
         LIMIT $3`,
        [`${q}%`, q, Math.max(limit * 3, 50)]
      );

      const grouped = new Map();
      for (const row of rows) {
        const userCode = row.sender_code || row.chat_id;
        if (!userCode) continue;
        const key = String(userCode).toLowerCase();
        const entry = grouped.get(key);
        if (entry) {
          entry.rows.push(row);
        } else if (grouped.size < limit) {
          grouped.set(key, { userCode, rows: [row] });
        }
      }

      const users = [];
      for (const { userCode, rows: uRows } of grouped.values()) {
        const merged = coalesceProfileRows(uRows);
        if (!merged) continue;
        users.push({
          user_code: userCode,
          numeric_id: merged.numeric_id || userCode || null,
          nickname: merged.nickname || 'User',
          avatar_url: merged.avatar_url || null,
          avatars: merged.avatars || [],
          banner_url: merged.banner_url || null,
          username: merged.username || null,
          bio: merged.bio || null,
          birthday: merged.birthday || null,
          profile_music: merged.profile_music || null,
          updated_at: merged.updated_at,
        });
      }

      if (q.length >= 2 && ('support'.startsWith(q) || 'system_support'.includes(q))) {
        const hasSupport = users.some((u) => u.username === 'support' || u.user_code === 'system_support');
        if (!hasSupport) {
          users.unshift({
            user_code: 'system_support',
            nickname: 'Техническая поддержка',
            username: 'support',
            bio: 'Официальная служба технической поддержки мессенджера Orbita',
            avatar_url: SUPPORT_AVATAR_URL,
            updated_at: new Date().toISOString(),
          });
        }
      }

      return sendJson(res, { users });
    }

    if (pathname === '/relay/profile' && req.method === 'GET') {
      const chatId = query.chatId ? String(query.chatId).trim() : '';
      const excludeCode = query.excludeCode;
      if (!chatId) return sendError(res, 'Missing chatId parameter', 400);
      if (chatId === 'system_support') return sendJson(res, { profile: null });

      const { rows } = await db.query(
        `SELECT * FROM public.profile_updates
         WHERE chat_id = $1 OR LOWER(sender_code) = LOWER($1) OR LOWER(numeric_id) = LOWER($1)
         ORDER BY updated_at DESC
         LIMIT 20`,
        [chatId]
      );

      const ex = excludeCode ? String(excludeCode).toLowerCase() : null;
      const filtered = rows.filter((row) => !ex || !row.sender_code || String(row.sender_code).toLowerCase() !== ex);
      if (filtered.length === 0) return sendJson(res, { profile: null });

      let prioritized = filtered;
      if (!ex) {
        const directPublicRows = filtered.filter((r) =>
          (r.sender_code && String(r.sender_code).toLowerCase() === chatId.toLowerCase()) ||
          (String(r.chat_id || '').toLowerCase() === chatId.toLowerCase() && !r.sender_code)
        );
        if (directPublicRows.length > 0) {
          prioritized = directPublicRows;
        }
      }

      const newestSender = prioritized[0].sender_code ? String(prioritized[0].sender_code).toLowerCase() : null;
      const ownerRows = prioritized.filter((r) => {
        if (!newestSender) return !r.sender_code || String(r.chat_id || '').toLowerCase() === String(prioritized[0].chat_id || '').toLowerCase();
        return !r.sender_code || String(r.sender_code).toLowerCase() === newestSender;
      });

      const coalesced = coalesceProfileRows(ownerRows);
      if (coalesced) {
        try {
          const ownerKeys = Array.from(new Set([coalesced.sender_code, coalesced.numeric_id, coalesced.chat_id, chatId].filter(Boolean)));
          if (ownerKeys.length > 0) {
            const accRow = await db.queryOne(
              'SELECT created_at FROM public.user_accounts WHERE public_id = ANY($1) OR auth_user_id = ANY($1) LIMIT 1',
              [ownerKeys]
            );
            if (accRow?.created_at) {
              coalesced.created_at = accRow.created_at;
            }
          }
        } catch {}
      }

      return sendJson(res, { profile: coalesced });
    }

    if (pathname === '/relay/presence' && req.method === 'POST') {
      const rawCode = String(body.userCode || '').trim();
      const isOnline = Boolean(body.isOnline);
      if (!rawCode) return sendError(res, 'Missing userCode', 400);

      let canonicalCode = rawCode;
      try {
        const acc = await db.queryOne(
          'SELECT public_id FROM public.user_accounts WHERE public_id = $1 OR auth_user_id = $1 LIMIT 1',
          [rawCode]
        );
        if (acc?.public_id) {
          canonicalCode = String(acc.public_id);
        }
      } catch {}

      const now = Date.now();
      const nowIso = new Date(now).toISOString();

      let row = await db.queryOne(
        'SELECT id, bio, nickname FROM public.profile_updates WHERE sender_code = $1 OR chat_id = $1 ORDER BY (nickname IS NOT NULL) DESC, updated_at DESC LIMIT 1',
        [canonicalCode]
      );
      if (!row && canonicalCode !== rawCode) {
        row = await db.queryOne(
          'SELECT id, bio, nickname FROM public.profile_updates WHERE sender_code = $1 OR chat_id = $1 LIMIT 1',
          [rawCode]
        );
      }

      if (row && row.nickname === '__ORBITA_DELETED__') {
        return sendJson(res, { status: 'deleted' });
      }

      if (row) {
        const cleanBio = typeof row.bio === 'string' && row.bio.includes('<!--presence:')
          ? (row.bio.replace(/<!--presence:.*?-->/g, '').trim() || null)
          : undefined;
        if (cleanBio !== undefined) {
          await db.query(
            'UPDATE public.profile_updates SET is_online = $1, last_seen_ms = $2, bio = $3, updated_at = $4 WHERE id = $5',
            [isOnline, now, cleanBio, nowIso, row.id]
          );
        } else {
          await db.query(
            'UPDATE public.profile_updates SET is_online = $1, last_seen_ms = $2, updated_at = $3 WHERE id = $4',
            [isOnline, now, nowIso, row.id]
          );
        }
      } else {
        await db.query(
          'INSERT INTO public.profile_updates (chat_id, sender_code, is_online, last_seen_ms, updated_at) VALUES ($1, $1, $2, $3, $4)',
          [canonicalCode, isOnline, now, nowIso]
        );
      }

      if (!global.__orbitaLastTtlSweep || now - global.__orbitaLastTtlSweep > 600000) {
        global.__orbitaLastTtlSweep = now;
        void Promise.allSettled([
          db.query('DELETE FROM public.messages WHERE expires_at IS NOT NULL AND expires_at < NOW()'),
          db.query("DELETE FROM public.non_messages WHERE created_at < NOW() - INTERVAL '30 days'"),
          db.query("UPDATE public.group_calls SET is_active = FALSE WHERE is_active = TRUE AND updated_at < NOW() - INTERVAL '12 hours'"),
        ]);
      }

      return sendJson(res, { status: 'ok' });
    }

    if (pathname === '/relay/peers-presence' && req.method === 'POST') {
      const peerCodes = Array.isArray(body.peerCodes) ? body.peerCodes.map((c) => String(c).trim()).filter(Boolean) : [];
      if (peerCodes.length === 0) return sendJson(res, { records: [] });
      const { rows } = await db.query(
        `SELECT sender_code, numeric_id, nickname, updated_at, is_online, last_seen_ms, bio FROM public.profile_updates
         WHERE sender_code = ANY($1) OR numeric_id = ANY($1)
         ORDER BY updated_at DESC
         LIMIT $2`,
        [peerCodes, peerCodes.length * 2]
      );
      const records = rows.map((r) => (
        r.nickname === '__ORBITA_DELETED__'
          ? { ...r, is_online: false, last_seen_ms: 0, is_deleted: true }
          : { ...r, is_deleted: false }
      ));
      return sendJson(res, { records });
    }

    const packOneTimePreKeys = (list, limit = 50) => {
      if (!Array.isArray(list)) return '';
      const seen = new Set();
      const parts = [];
      for (const k of list) {
        if (!k || k.keyId === undefined || !k.publicKey) continue;
        const idNum = Number(k.keyId);
        const pub = String(k.publicKey).trim();
        if (!Number.isFinite(idNum) || !pub || seen.has(idNum)) continue;
        seen.add(idNum);
        parts.push(`${idNum}:${pub}`);
        if (parts.length >= limit) break;
      }
      return parts.join('/');
    };

    const unpackOneTimePreKeys = (raw) => {
      if (!raw || typeof raw !== 'string') return [];
      return raw
        .split('/')
        .map((seg) => seg.trim())
        .filter(Boolean)
        .map((seg) => {
          const idx = seg.indexOf(':');
          if (idx <= 0) return null;
          const keyId = Number(seg.slice(0, idx));
          const publicKey = seg.slice(idx + 1);
          return Number.isFinite(keyId) && publicKey ? { keyId, publicKey } : null;
        })
        .filter(Boolean);
    };

    if (pathname === '/relay/keys/upload' && req.method === 'POST') {
      const { userCode, identityKey, signedPreKey, preKeySignature, identitySigningKey, oneTimePreKeys } = body;
      if (!userCode || !identityKey || !signedPreKey || !preKeySignature) {
        return sendError(res, 'Missing key parameters', 400);
      }
      const packedOtpk = packOneTimePreKeys(oneTimePreKeys, 50);
      await db.query(
        `INSERT INTO public.user_public_keys
           (user_code, identity_key, signed_pre_key, pre_key_signature, identity_signing_key, one_time_pre_keys, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, NOW())
         ON CONFLICT (user_code) DO UPDATE
         SET identity_key = EXCLUDED.identity_key,
             signed_pre_key = EXCLUDED.signed_pre_key,
             pre_key_signature = EXCLUDED.pre_key_signature,
             identity_signing_key = EXCLUDED.identity_signing_key,
             one_time_pre_keys = EXCLUDED.one_time_pre_keys,
             updated_at = NOW()`,
        [userCode, identityKey, signedPreKey, preKeySignature, identitySigningKey || null, packedOtpk]
      );
      return sendJson(res, { status: 'ok' });
    }

    if (pathname === '/relay/keys/count' && req.method === 'GET') {
      const userCode = String(query.userCode || '').trim();
      if (!userCode) return sendError(res, 'Missing userCode', 400);
      const ownerCodes = await resolveKeyOwnerCodes(userCode);
      const row = await db.queryOne(
        'SELECT one_time_pre_keys FROM public.user_public_keys WHERE user_code = ANY($1) ORDER BY updated_at DESC LIMIT 1',
        [ownerCodes]
      );
      return sendJson(res, { count: unpackOneTimePreKeys(row?.one_time_pre_keys).length });
    }

    if (pathname === '/relay/keys/replenish' && req.method === 'POST') {
      const { userCode, oneTimePreKeys } = body;
      if (!userCode || !Array.isArray(oneTimePreKeys) || oneTimePreKeys.length === 0) {
        return sendError(res, 'Missing key parameters', 400);
      }
      const count = await db.withTx(async (client) => {
        const resRow = await client.query(
          'SELECT one_time_pre_keys FROM public.user_public_keys WHERE user_code = $1 FOR UPDATE',
          [userCode]
        );
        if (resRow.rows.length === 0) return 0;
        const existing = unpackOneTimePreKeys(resRow.rows[0].one_time_pre_keys);
        const merged = packOneTimePreKeys([...existing, ...oneTimePreKeys.slice(0, 10)], 50);
        await client.query(
          'UPDATE public.user_public_keys SET one_time_pre_keys = $1, updated_at = NOW() WHERE user_code = $2',
          [merged, userCode]
        );
        return unpackOneTimePreKeys(merged).length;
      });
      return sendJson(res, { status: 'ok', count });
    }

    if (pathname === '/relay/keys/bundle' && req.method === 'GET') {
      const userCode = String(query.userCode || '').trim();
      if (!userCode) return sendError(res, 'Missing userCode', 400);

      const ownerCodes = await resolveKeyOwnerCodes(userCode);
      const mainKeys = await db.queryOne(
        'SELECT user_code, identity_key, signed_pre_key, pre_key_signature, identity_signing_key FROM public.user_public_keys WHERE user_code = ANY($1) ORDER BY updated_at DESC LIMIT 1',
        [ownerCodes]
      );
      if (!mainKeys) return sendJson(res, { bundle: null });

      const bundle = {
        identityKey: mainKeys.identity_key,
        signedPreKey: mainKeys.signed_pre_key,
        preKeySignature: mainKeys.pre_key_signature,
        identitySigningKey: mainKeys.identity_signing_key,
      };

      try {
        const otpkRes = await db.queryOne('SELECT public.consume_one_time_pre_key($1) AS otpk', [mainKeys.user_code]);
        if (otpkRes?.otpk) {
          bundle.oneTimePreKey = otpkRes.otpk;
        }
      } catch {}

      return sendJson(res, { bundle });
    }

    if (pathname === '/relay/delete-account' && req.method === 'POST') {
      const userId = String(body.userId || '').trim();
      const myCode = String(body.myCode || '').trim();
      const numericId = String(body.numericId || '').trim();
      const signature = String(body.signature || '').trim();
      const timestamp = Number(body.timestamp || 0);

      const initialCodes = Array.from(new Set([userId, myCode, numericId].filter(Boolean)));
      if (initialCodes.length === 0) {
        return sendError(res, 'Missing account identifiers', 400);
      }

      if (/^[0-9a-f]{64}$/i.test(userId)) {
        if (!signature || !Number.isFinite(timestamp) || Math.abs(Date.now() - timestamp) > 300000) {
          return sendError(res, 'Missing or expired signature', 403);
        }
        if (!verifyEd25519Signature(userId, `DELETE_ACCOUNT:${userId}:${timestamp}`, signature)) {
          return sendError(res, 'Invalid signature', 403);
        }
      }

      const codeSet = new Set(initialCodes);
      try {
        const accRows = await db.query(
          'SELECT auth_user_id, public_id FROM public.user_accounts WHERE auth_user_id = ANY($1) OR public_id = ANY($1)',
          [initialCodes]
        );
        for (const a of accRows.rows) {
          if (a.auth_user_id) codeSet.add(String(a.auth_user_id));
          if (a.public_id) codeSet.add(String(a.public_id));
        }
      } catch {}

      const codes = Array.from(codeSet);
      const lowerCodes = codes.map((c) => c.toLowerCase());
      const allCodes = Array.from(new Set([...codes, ...lowerCodes]));
      const mediaUrls = new Set();
      if (body.avatarUrl && String(body.avatarUrl).includes('ik.imagekit.io')) mediaUrls.add(String(body.avatarUrl));
      if (body.bannerUrl && String(body.bannerUrl).includes('ik.imagekit.io')) mediaUrls.add(String(body.bannerUrl));
      if (Array.isArray(body.avatars)) {
        for (const av of body.avatars) {
          if (av && String(av).includes('ik.imagekit.io')) mediaUrls.add(String(av));
        }
      }

      try {
        const existingProfiles = await db.query(
          'SELECT avatar_url, bio FROM public.profile_updates WHERE LOWER(sender_code) = ANY($1) OR LOWER(chat_id) = ANY($1) OR LOWER(numeric_id) = ANY($1)',
          [lowerCodes]
        );
        for (const r of existingProfiles.rows) {
          if (r.avatar_url && r.avatar_url.includes('ik.imagekit.io')) mediaUrls.add(r.avatar_url);
          const parsedRow = parseProfileRow(r);
          if (parsedRow && Array.isArray(parsedRow.avatars)) {
            for (const av of parsedRow.avatars) {
              if (av && av.includes('ik.imagekit.io')) mediaUrls.add(av);
            }
          }
          if (parsedRow?.bannerUrl && String(parsedRow.bannerUrl).includes('ik.imagekit.io')) {
            mediaUrls.add(String(parsedRow.bannerUrl));
          }
        }
      } catch {}

      await db.withTx(async (client) => {
        await client.query('DELETE FROM public.user_public_keys WHERE user_code = ANY($1)', [allCodes]);
        await client.query('DELETE FROM public.user_configs WHERE user_id = ANY($1)', [allCodes]);
        await client.query('DELETE FROM public.handshakes WHERE recipient_code = ANY($1) OR sender_code = ANY($1)', [allCodes]);
        await client.query('DELETE FROM public.messages WHERE sender_id = ANY($1) OR recipient_id = ANY($1)', [allCodes]);
        await client.query('DELETE FROM public.non_messages WHERE sender_id = ANY($1) OR recipient_id = ANY($1)', [allCodes]);
        await client.query('DELETE FROM public.message_reactions WHERE user_id = ANY($1)', [allCodes]);
        await client.query('DELETE FROM public.forwarded_message_grants WHERE grantee_code = ANY($1) OR granted_by = ANY($1)', [allCodes]);
        await client.query('DELETE FROM public.forwarded_message_refs WHERE creator_code = ANY($1)', [allCodes]);
        await client.query('DELETE FROM public.group_message_reads WHERE reader_code = ANY($1)', [allCodes]).catch(() => {});
        await client.query('DELETE FROM public.group_sender_key_envelopes WHERE sender_code = ANY($1) OR recipient_code = ANY($1)', [allCodes]).catch(() => {});
        await client.query('DELETE FROM public.group_members WHERE user_code = ANY($1)', [allCodes]).catch(() => {});
        await client.query('DELETE FROM public.profile_updates WHERE LOWER(sender_code) = ANY($1) OR LOWER(chat_id) = ANY($1) OR LOWER(numeric_id) = ANY($1)', [lowerCodes]);
        await client.query('DELETE FROM public.developers WHERE LOWER(code) = ANY($1)', [lowerCodes]);
        await client.query('DELETE FROM public.user_accounts WHERE auth_user_id = ANY($1) OR public_id = ANY($1)', [allCodes]);
      });

      if (mediaUrls.size > 0) {
        await Promise.allSettled(Array.from(mediaUrls).map((u) => destroyImageKitAsset({ url: u })));
      }

      return sendJson(res, { status: 'ok' });
    }

    if (pathname === '/relay/delete-message' && req.method === 'POST') {
      const { chatId, messageId, recipientId, senderId } = body;
      if (messageId) {
        try {
          const uuid = toUuid(messageId);
          const idsToDelete = Array.from(new Set([messageId, uuid].filter(Boolean)));
          await db.query('DELETE FROM public.messages WHERE id = ANY($1)', [idsToDelete]);
          await db.query('DELETE FROM public.non_messages WHERE id = ANY($1)', [idsToDelete]);
          if (chatId) {
            await db.query('DELETE FROM public.non_messages WHERE chat_id = $1 AND ciphertext ILIKE $2', [chatId, `%${messageId}%`]);
            await db.query('DELETE FROM public.messages WHERE chat_id = $1 AND ciphertext ILIKE $2', [chatId, `%${messageId}%`]);
          }
          const mediaUrls = new Set(Array.isArray(body.mediaUrls) ? body.mediaUrls.filter((u) => typeof u === 'string' && u.includes('ik.imagekit.io')) : []);
          if (mediaUrls.size > 0) {
            try {
              const refRes = await db.query(
                'SELECT media_url FROM public.forwarded_message_refs WHERE media_url = ANY($1)',
                [Array.from(mediaUrls)]
              );
              for (const r of refRes.rows) {
                if (r.media_url) mediaUrls.delete(r.media_url);
              }
            } catch {}
            if (mediaUrls.size > 0) {
              await Promise.allSettled(Array.from(mediaUrls).map((u) => destroyImageKitAsset({ url: u })));
            }
          }
          if (recipientId && chatId) {
            const targets = Array.isArray(recipientId) ? recipientId : [recipientId];
            for (const rId of targets) {
              await db.query(
                `INSERT INTO public.non_messages (id, chat_id, sender_id, recipient_id, ciphertext, delivered)
                 VALUES ($1, $2, $3, $4, $5, false)`,
                [
                  `del_${messageId}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
                  chatId,
                  senderId || 'system',
                  rId,
                  JSON.stringify({ type: 'delete-message', targetMessageId: messageId, chatId }),
                ]
              );
            }
          }
        } catch {}
      }
      return sendJson(res, { status: 'ok' });
    }

    if (pathname === '/relay/delete-chat' && req.method === 'POST') {
      const { chatId, recipientId, senderId, mediaUrls } = body;
      if (chatId) {
        try {
          await db.query('DELETE FROM public.messages WHERE chat_id = $1', [chatId]);
          await db.query('DELETE FROM public.handshakes WHERE chat_id = $1', [chatId]);
          await db.query('DELETE FROM public.message_reactions WHERE chat_id = $1', [chatId]);
          await db.query('DELETE FROM public.non_messages WHERE chat_id = $1', [chatId]);
          if (recipientId) {
            const targets = Array.isArray(recipientId) ? recipientId : [recipientId];
            for (const rId of targets) {
              if (!rId) continue;
              await db.query(
                `INSERT INTO public.non_messages (id, chat_id, sender_id, recipient_id, ciphertext, delivered)
                 VALUES ($1, $2, $3, $4, $5, false)`,
                [
                  `sys_del_${chatId}_${rId}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
                  chatId,
                  senderId || 'system',
                  rId,
                  JSON.stringify({ type: 'system', action: 'delete-chat', chatId }),
                ]
              );
            }
          }
          const rawCandidates = Array.isArray(mediaUrls)
            ? Array.from(new Set(mediaUrls.map((u) => String(u || '').trim()).filter((u) => u.includes('ik.imagekit.io')))).slice(0, 200)
            : [];
          if (rawCandidates.length > 0) {
            const protectedUrls = new Set();
            try {
              const refRows = await db.query(
                'SELECT media_url FROM public.forwarded_message_refs WHERE media_url = ANY($1)',
                [rawCandidates]
              );
              for (const row of refRows.rows) {
                if (row.media_url) protectedUrls.add(row.media_url);
              }
            } catch {}
            try {
              const musicRows = await db.query(
                'SELECT profile_music FROM public.profile_updates WHERE profile_music IS NOT NULL'
              );
              for (const row of musicRows.rows) {
                const pm = row.profile_music;
                if (pm && typeof pm === 'object') {
                  if (pm.url) protectedUrls.add(String(pm.url));
                  if (pm.cover) protectedUrls.add(String(pm.cover));
                  if (Array.isArray(pm.tracks)) {
                    for (const tr of pm.tracks) {
                      if (tr?.url) protectedUrls.add(String(tr.url));
                      if (tr?.cover) protectedUrls.add(String(tr.cover));
                    }
                  }
                }
              }
            } catch {}
            const deletable = rawCandidates.filter((u) => !protectedUrls.has(u));
            if (deletable.length > 0) {
              await Promise.allSettled(deletable.map((u) => destroyImageKitAsset({ url: u })));
            }
          }
        } catch {}
      }
      return sendJson(res, { status: 'ok' });
    }

    if (pathname === '/relay/clear-history' && req.method === 'POST') {
      const { chatId, recipientId, senderId } = body;
      if (chatId) {
        try {
          await db.query('DELETE FROM public.messages WHERE chat_id = $1', [chatId]);
          await db.query('DELETE FROM public.message_reactions WHERE chat_id = $1', [chatId]);
          if (recipientId) {
            const targets = Array.isArray(recipientId) ? recipientId : [recipientId];
            for (const rId of targets) {
              if (!rId) continue;
              await db.query(
                `INSERT INTO public.non_messages (id, chat_id, sender_id, recipient_id, ciphertext, delivered)
                 VALUES ($1, $2, $3, $4, $5, false)`,
                [
                  `sys_clear_${chatId}_${rId}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
                  chatId,
                  senderId || 'system',
                  rId,
                  JSON.stringify({ type: 'system', action: 'clear-history', chatId }),
                ]
              );
            }
          }
        } catch {}
      }
      return sendJson(res, { status: 'ok' });
    }

    if ((pathname === '/relay/purge-server-message' || pathname === '/relay/delete-messages') && req.method === 'POST') {
      const { chatId, messageIds, messageId } = body;
      const ids = Array.isArray(messageIds) ? messageIds : (messageId ? [messageId] : []);
      if (ids.length > 0) {
        try {
          for (const mid of ids) {
            const uuid = toUuid(mid);
            const idList = Array.from(new Set([mid, uuid].filter(Boolean)));
            await db.query('DELETE FROM public.messages WHERE id = ANY($1)', [idList]);
            await db.query('DELETE FROM public.non_messages WHERE id = ANY($1)', [idList]);
            if (chatId && typeof mid === 'string' && mid.length >= 6 && !/[%_*\\]/.test(mid)) {
              await db.query('DELETE FROM public.non_messages WHERE chat_id = $1 AND ciphertext ILIKE $2', [chatId, `%${mid}%`]);
              await db.query('DELETE FROM public.messages WHERE chat_id = $1 AND ciphertext ILIKE $2', [chatId, `%${mid}%`]);
            }
          }
        } catch {}
      }
      return sendJson(res, { status: 'ok' });
    }

    if (pathname === '/relay/reaction' && req.method === 'POST') {
      const { chatId, messageId, emoji, userId, action } = body;
      if (!chatId || !messageId || !emoji || !userId) {
        return sendError(res, 'Missing parameters', 400);
      }
      await db.query(
        'DELETE FROM public.message_reactions WHERE chat_id = $1 AND message_id = $2 AND emoji = $3 AND user_id = $4',
        [chatId, messageId, emoji, userId]
      );
      if (action === 'add') {
        await db.query(
          `INSERT INTO public.message_reactions (chat_id, message_id, emoji, user_id)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (chat_id, message_id, user_id, emoji) DO NOTHING`,
          [chatId, messageId, emoji, userId]
        );
      }
      return sendJson(res, { status: 'ok' });
    }

    if (pathname === '/relay/reactions' && req.method === 'GET') {
      const chatId = String(query.chatId || '').trim();
      if (!chatId) return sendError(res, 'Missing chatId', 400);
      const { rows } = await db.query(
        'SELECT message_id, emoji, user_id FROM public.message_reactions WHERE chat_id = $1',
        [chatId]
      );
      return sendJson(res, { reactions: rows });
    }

    if (pathname === '/relay/reaction/delete' && req.method === 'POST') {
      const { chatId, messageId, emoji } = body;
      if (!chatId) return sendError(res, 'Missing chatId', 400);
      if (messageId && emoji) {
        await db.query('DELETE FROM public.message_reactions WHERE chat_id = $1 AND message_id = $2 AND emoji = $3', [chatId, messageId, emoji]);
      } else if (messageId) {
        await db.query('DELETE FROM public.message_reactions WHERE chat_id = $1 AND message_id = $2', [chatId, messageId]);
      } else {
        await db.query('DELETE FROM public.message_reactions WHERE chat_id = $1', [chatId]);
      }
      return sendJson(res, { status: 'ok' });
    }

    if (pathname === '/relay/forward-grant' && req.method === 'POST') {
      const { refId, sourceChatId, sourceMessageId, creatorCode, granteeCodes, isAnonymous, mediaUrl, mediaKey } = body;
      if (!refId || !sourceMessageId || !creatorCode || !Array.isArray(granteeCodes) || granteeCodes.length === 0) {
        return sendError(res, 'Missing parameters', 400);
      }
      await db.withTx(async (client) => {
        await client.query(
          `INSERT INTO public.forwarded_message_refs (id, source_chat_id, source_message_id, creator_code, media_url, media_key, is_anonymous)
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           ON CONFLICT (id) DO UPDATE
           SET media_url = EXCLUDED.media_url, media_key = EXCLUDED.media_key, is_anonymous = EXCLUDED.is_anonymous`,
          [refId, sourceChatId || 'private', sourceMessageId, creatorCode, mediaUrl || null, mediaKey || null, Boolean(isAnonymous)]
        );
        for (const granteeCode of granteeCodes) {
          const cleanGrantee = String(granteeCode || '').trim();
          if (!cleanGrantee) continue;
          await client.query(
            `INSERT INTO public.forwarded_message_grants (id, ref_id, source_message_id, grantee_code, granted_by)
             VALUES ($1, $2, $3, $4, $5)
             ON CONFLICT (id) DO NOTHING`,
            [`grant_${refId}_${cleanGrantee}`, refId, sourceMessageId, cleanGrantee, creatorCode]
          );
        }
      });
      return sendJson(res, { status: 'ok' });
    }

    if (pathname === '/relay/forward-grant' && req.method === 'GET') {
      const refId = String(query.refId || '').trim();
      const sourceMessageId = String(query.sourceMessageId || '').trim();
      const granteeCodes = String(query.granteeCodes || '').split(',').map((s) => s.trim()).filter(Boolean);
      if (!refId || !sourceMessageId || granteeCodes.length === 0) {
        return sendJson(res, { ref: null });
      }
      const grant = await db.queryOne(
        `SELECT ref_id FROM public.forwarded_message_grants
         WHERE ref_id = $1 AND source_message_id = $2 AND grantee_code = ANY($3)
         LIMIT 1`,
        [refId, sourceMessageId, granteeCodes]
      );
      if (!grant) return sendJson(res, { ref: null });
      const refRow = await db.queryOne(
        `SELECT source_message_id, media_url, media_key, is_anonymous
         FROM public.forwarded_message_refs
         WHERE id = $1 AND source_message_id = $2
         LIMIT 1`,
        [refId, sourceMessageId]
      );
      return sendJson(res, { ref: refRow || null });
    }

    if (pathname.startsWith('/support/')) {
      return sendJson(res, { error: 'Support service is disabled', disabled: true }, 410);
    }

    if ((pathname === '/developers' || pathname === '/relay/developers') && req.method === 'GET') {
      const { rows } = await db.query('SELECT code FROM public.developers');
      const codes = new Set(rows.map((r) => r.code).filter(Boolean));
      const baseCodes = Array.from(codes);
      if (baseCodes.length > 0) {
        const profs = await db.query(
          'SELECT sender_code, username, nickname FROM public.profile_updates WHERE sender_code = ANY($1)',
          [baseCodes]
        ).catch(() => ({ rows: [] }));
        for (const p of profs.rows) {
          if (p.username) {
            codes.add(p.username.trim());
            codes.add(p.username.trim().toLowerCase());
          }
          if (p.nickname) codes.add(p.nickname.trim());
        }
      }
      return sendJson(res, { developers: Array.from(codes) });
    }

    return sendError(res, 'Endpoint not found', 404);
  } catch (err) {
    return sendError(res, err?.message || 'Internal Server Error', err?.statusCode || 500);
  }
  });
};
