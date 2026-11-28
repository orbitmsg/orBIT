import { AccessToken } from 'livekit-server-sdk';

export interface ExecutionContext {
  waitUntil(promise: Promise<any>): void;
  passThroughOnException(): void;
}

export interface Env {
  LIVEKIT_API_KEY?: string;
  LIVEKIT_API_SECRET?: string;
  LIVEKIT_URL?: string;
  ABLY_API_KEY?: string;
  ABLY_API_KEY_2?: string;
  PUSHER_KEY?: string;
  PUSHER_SECRET?: string;
  PUSHER_APP_ID?: string;
  PUSHER_CLUSTER?: string;
  GATEWAY_ORIGIN?: string;
}

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Requested-With, X-Admin-Token, x-user-id',
};

function jsonResponse(data: any, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...CORS_HEADERS,
    },
  });
}

function errorResponse(error: string, status = 400): Response {
  return jsonResponse({ error }, status);
}

async function createAblyTokenRequest(
  apiKey: string,
  clientId?: string,
  capability = '{"*":["*"]}',
  ttl = 3600000
) {
  const parts = apiKey.split(':');
  if (parts.length !== 2) {
    throw new Error('Invalid ABLY_API_KEY format');
  }
  const [keyName, keySecret] = parts;
  const timestamp = Date.now();

  const randomBytes = new Uint8Array(16);
  crypto.getRandomValues(randomBytes);
  let binaryNonce = '';
  for (let i = 0; i < randomBytes.byteLength; i++) {
    binaryNonce += String.fromCharCode(randomBytes[i]);
  }
  const nonce = btoa(binaryNonce);

  const ttlStr = ttl ? ttl.toString() : '';
  const clientIdStr = clientId || '';
  const signText = `${keyName}\n${ttlStr}\n${capability}\n${clientIdStr}\n${timestamp}\n${nonce}\n`;

  const encoder = new TextEncoder();
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    encoder.encode(keySecret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const signatureBuffer = await crypto.subtle.sign('HMAC', cryptoKey, encoder.encode(signText));
  const sigBytes = new Uint8Array(signatureBuffer);
  let sigBinary = '';
  for (let i = 0; i < sigBytes.byteLength; i++) {
    sigBinary += String.fromCharCode(sigBytes[i]);
  }

  return {
    keyName,
    ttl,
    capability,
    clientId: clientIdStr || undefined,
    timestamp,
    nonce,
    mac: btoa(sigBinary),
  };
}

async function signPusherChannel(
  pusherKey: string,
  pusherSecret: string,
  socketId: string,
  channelName: string,
  channelData?: string
): Promise<{ auth: string; channel_data?: string }> {
  const encoder = new TextEncoder();
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    encoder.encode(pusherSecret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );

  let stringToSign = `${socketId}:${channelName}`;
  if (channelData) {
    stringToSign += `:${channelData}`;
  }

  const signatureBuffer = await crypto.subtle.sign('HMAC', cryptoKey, encoder.encode(stringToSign));
  const sigBytes = new Uint8Array(signatureBuffer);
  const hexSignature = Array.from(sigBytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

  return {
    auth: `${pusherKey}:${hexSignature}`,
    ...(channelData ? { channel_data: channelData } : {}),
  };
}

const PUSHER_CONFIGS = (env: Env): Array<{ appId: string; key: string; secret: string; cluster: string }> =>
  [
    {
      appId: env.PUSHER_APP_ID || '',
      key: env.PUSHER_KEY || '',
      secret: env.PUSHER_SECRET || '',
      cluster: env.PUSHER_CLUSTER || 'eu',
    },
  ].filter((s) => Boolean(s.secret));

async function proxyToGateway(request: Request, env: Env, url: URL): Promise<Response> {
  const origin = (env.GATEWAY_ORIGIN || 'https://orbitad.vercel.app').replace(/\/+$/, '');
  const targetUrl = `${origin}${url.pathname}${url.search}`;
  const headers = new Headers(request.headers);
  headers.delete('host');

  const init: RequestInit = {
    method: request.method,
    headers,
    body: request.method !== 'GET' && request.method !== 'HEAD' ? request.body : undefined,
  };

  const upstream = await fetch(targetUrl, init);
  const respHeaders = new Headers(upstream.headers);
  Object.entries(CORS_HEADERS).forEach(([k, v]) => respHeaders.set(k, v));

  return new Response(upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: respHeaders,
  });
}

export default {
  async fetch(request: Request, env: Env, _ctx: ExecutionContext): Promise<Response> {
    if (request.method === 'OPTIONS') {
      return new Response(null, { headers: CORS_HEADERS });
    }

    const url = new URL(request.url);
    const pathname = url.pathname;

    try {
      if (pathname === '/' || pathname === '/health') {
        return jsonResponse({
          status: 'ok',
          service: 'orbita-edge-worker',
          capabilities: ['livekit', 'ably', 'pusher', 'gateway-proxy'],
          gateway_origin: env.GATEWAY_ORIGIN || 'https://orbitad.vercel.app',
          timestamp: Date.now(),
        });
      }

      if (pathname === '/token' || pathname === '/api/livekit/token' || pathname === '/livekit-token') {
        if (request.method !== 'POST') return errorResponse('Method not allowed', 405);
        if (!env.LIVEKIT_API_KEY || !env.LIVEKIT_API_SECRET) {
          return errorResponse('LiveKit credentials not configured', 500);
        }

        const body = (await request.json()) as { room?: string; identity?: string; name?: string };
        const { room, identity, name } = body;
        if (!room || !identity) {
          return errorResponse('Missing room or identity', 400);
        }

        const at = new AccessToken(env.LIVEKIT_API_KEY, env.LIVEKIT_API_SECRET, {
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

        const token = await at.toJwt();
        const livekitUrl = env.LIVEKIT_URL || 'wss://orbita-qd7zok2r.livekit.cloud';
        return jsonResponse({ token, url: livekitUrl });
      }

      if (pathname === '/ably-auth' || pathname === '/api/ably-auth') {
        const ablyKey = env.ABLY_API_KEY;
        if (!ablyKey) return errorResponse('Ably credentials not configured', 500);
        let clientId = url.searchParams.get('clientId') || undefined;
        let capability = url.searchParams.get('capability') || '{"*":["*"]}';
        let ttl = parseInt(url.searchParams.get('ttl') || '3600000', 10);

        if (request.method === 'POST') {
          try {
            const body = (await request.json()) as any;
            if (body.clientId) clientId = body.clientId;
            if (body.capability) capability = typeof body.capability === 'string' ? body.capability : JSON.stringify(body.capability);
            if (body.ttl) ttl = body.ttl;
          } catch {}
        }

        const tokenRequest = await createAblyTokenRequest(ablyKey, clientId, capability, ttl);
        return jsonResponse(tokenRequest);
      }

      if (pathname === '/pusher/auth' || pathname === '/api/pusher/auth') {
        const configs = PUSHER_CONFIGS(env);
        let socketId = '';
        let channelName = '';
        let userId = '';
        let userInfo: any = null;
        let requestedKey = '';

        if (request.method === 'POST') {
          const contentType = request.headers.get('content-type') || '';
          if (contentType.includes('application/json')) {
            const body = (await request.json()) as any;
            socketId = body.socket_id || body.socketId;
            channelName = body.channel_name || body.channelName;
            userId = body.user_id || body.userId;
            userInfo = body.user_info || body.userInfo;
            requestedKey = body.pusher_key || body.key;
          } else {
            const formData = await request.formData();
            socketId = formData.get('socket_id')?.toString() || '';
            channelName = formData.get('channel_name')?.toString() || '';
            userId = formData.get('user_id')?.toString() || '';
            requestedKey = formData.get('pusher_key')?.toString() || '';
          }
        } else {
          socketId = url.searchParams.get('socket_id') || '';
          channelName = url.searchParams.get('channel_name') || '';
          requestedKey = url.searchParams.get('pusher_key') || '';
        }

        if (!socketId || !channelName) {
          return errorResponse('Missing socket_id or channel_name', 400);
        }

        const targetServer = configs.find((c) => c.key === requestedKey) || configs[0];
        if (!targetServer || !targetServer.secret) {
          return errorResponse('No matching Pusher credentials configured', 500);
        }

        let channelDataStr: string | undefined;
        if (channelName.startsWith('presence-')) {
          channelDataStr = JSON.stringify({
            user_id: userId || socketId,
            user_info: userInfo || { nickname: 'user' },
          });
        }

        const authResponse = await signPusherChannel(
          targetServer.key,
          targetServer.secret,
          socketId,
          channelName,
          channelDataStr
        );
        return jsonResponse(authResponse);
      }

      if (
        pathname.startsWith('/relay/') ||
        pathname.startsWith('/groups') ||
        pathname === '/developers' ||
        pathname === '/user/config' ||
        pathname === '/api/user/config' ||
        pathname === '/media/sign' ||
        pathname === '/imagekit/sign' ||
        pathname === '/media/destroy' ||
        pathname === '/imagekit/destroy'
      ) {
        return await proxyToGateway(request, env, url);
      }

      return errorResponse('Endpoint not found', 404);
    } catch (err: any) {
      return errorResponse(err?.message || 'Internal Server Error', 500);
    }
  },
};
