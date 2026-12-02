const crypto = require('crypto');
const { AccessToken, RoomServiceClient } = require('livekit-server-sdk');

let schemaReadyPromise = null;

async function ensureGroupSchema(db) {
  if (!schemaReadyPromise) {
    schemaReadyPromise = (async () => {
      const check = await db.queryOne(
        "SELECT to_regclass('public.groups') AS g, to_regclass('public.group_calls') AS gc"
      );
      if (check?.g && check?.gc) {
        return;
      }
      await db.query(`
        CREATE TABLE IF NOT EXISTS public.groups (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          description TEXT,
          avatar_url TEXT,
          avatars JSONB NOT NULL DEFAULT '[]'::jsonb,
          creator_code TEXT NOT NULL,
          invite_code TEXT UNIQUE,
          invite_revoked_at TIMESTAMPTZ,
          key_epoch INTEGER NOT NULL DEFAULT 1,
          permissions JSONB NOT NULL DEFAULT '{"canSendMessages":true,"canSendMedia":true,"canPinMessages":false,"canInviteUsers":true}'::jsonb,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS public.group_members (
          id TEXT PRIMARY KEY,
          group_id TEXT NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
          user_code TEXT NOT NULL,
          role TEXT NOT NULL DEFAULT 'member',
          added_by TEXT,
          joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          CONSTRAINT unique_group_member UNIQUE (group_id, user_code)
        );
        CREATE INDEX IF NOT EXISTS idx_group_members_user_code ON public.group_members (user_code);
        CREATE INDEX IF NOT EXISTS idx_group_members_group_id ON public.group_members (group_id, joined_at ASC);

        CREATE TABLE IF NOT EXISTS public.group_sender_key_envelopes (
          id TEXT PRIMARY KEY,
          group_id TEXT NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
          sender_code TEXT NOT NULL,
          recipient_code TEXT NOT NULL,
          key_id BIGINT NOT NULL,
          epoch INTEGER NOT NULL DEFAULT 1,
          envelope TEXT NOT NULL,
          delivered BOOLEAN NOT NULL DEFAULT FALSE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          CONSTRAINT unique_group_sender_envelope UNIQUE (group_id, sender_code, recipient_code, key_id)
        );
        CREATE INDEX IF NOT EXISTS idx_group_sk_recipient ON public.group_sender_key_envelopes (group_id, recipient_code, created_at DESC);

        CREATE TABLE IF NOT EXISTS public.group_messages (
          id TEXT PRIMARY KEY,
          group_id TEXT NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
          sender_code TEXT NOT NULL,
          key_id BIGINT NOT NULL DEFAULT 0,
          iteration INTEGER NOT NULL DEFAULT 0,
          ciphertext TEXT NOT NULL,
          reply_to_id TEXT,
          msg_kind TEXT NOT NULL DEFAULT 'chat',
          edited_at TIMESTAMPTZ,
          pinned BOOLEAN NOT NULL DEFAULT FALSE,
          deleted_for_all BOOLEAN NOT NULL DEFAULT FALSE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE INDEX IF NOT EXISTS idx_group_messages_group_created ON public.group_messages (group_id, created_at ASC);

        CREATE TABLE IF NOT EXISTS public.group_message_reads (
          id TEXT PRIMARY KEY,
          group_id TEXT NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
          message_id TEXT NOT NULL REFERENCES public.group_messages(id) ON DELETE CASCADE,
          reader_code TEXT NOT NULL,
          read_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          CONSTRAINT unique_group_message_reader UNIQUE (message_id, reader_code)
        );
        CREATE INDEX IF NOT EXISTS idx_group_reads_group_msg ON public.group_message_reads (group_id, message_id, read_at ASC);

        CREATE TABLE IF NOT EXISTS public.group_calls (
          id TEXT PRIMARY KEY,
          group_id TEXT NOT NULL UNIQUE REFERENCES public.groups(id) ON DELETE CASCADE,
          room_name TEXT NOT NULL,
          call_type TEXT NOT NULL DEFAULT 'audio',
          started_by TEXT NOT NULL,
          started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          participants JSONB NOT NULL DEFAULT '[]'::jsonb,
          is_active BOOLEAN NOT NULL DEFAULT TRUE,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
    })().catch((err) => {
      schemaReadyPromise = null;
      throw err;
    });
  }
  return schemaReadyPromise;
}

function sendJson(res, data, status = 200) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(data));
}

function sendError(res, error, status = 400) {
  sendJson(res, { error }, status);
}

function makeInviteCode() {
  return crypto.randomBytes(6).toString('base64url').replace(/[^a-zA-Z0-9_-]/g, 'x');
}

async function resolveAllAliases(db, rawCode) {
  const clean = String(rawCode || '').trim();
  if (!clean) return { canonical: '', aliases: [] };
  const set = new Set([clean]);
  let canonical = clean;
  const acc = await db.queryOne(
    'SELECT auth_user_id, public_id FROM public.user_accounts WHERE public_id = $1 OR auth_user_id = $1 LIMIT 1',
    [clean]
  );
  if (acc?.public_id) {
    set.add(acc.public_id);
    canonical = acc.public_id;
  }
  if (acc?.auth_user_id) {
    set.add(acc.auth_user_id);
  }
  return { canonical, aliases: Array.from(set) };
}

async function getMembership(db, groupId, rawUserCode) {
  const { canonical, aliases } = await resolveAllAliases(db, rawUserCode);
  if (aliases.length === 0) return { member: null, canonical, aliases };
  const member = await db.queryOne(
    `SELECT * FROM public.group_members WHERE group_id = $1 AND user_code = ANY($2) LIMIT 1`,
    [groupId, aliases]
  );
  return { member, canonical: member?.user_code || canonical, aliases };
}

async function getProfilesMap(db, codes) {
  const cleanCodes = Array.from(new Set((codes || []).map((c) => String(c || '').trim()).filter(Boolean)));
  const map = new Map();
  if (cleanCodes.length === 0) return map;
  const rows = await db.query(
    `SELECT DISTINCT ON (LOWER(sender_code))
        sender_code, numeric_id, nickname, avatar_url, username, is_online, last_seen_ms, updated_at
     FROM public.profile_updates
     WHERE sender_code = ANY($1) OR chat_id = ANY($1) OR numeric_id = ANY($1)
     ORDER BY LOWER(sender_code), updated_at DESC`,
    [cleanCodes]
  ).catch(() => ({ rows: [] }));
  for (const r of rows.rows) {
    const keys = [r.sender_code, r.numeric_id].filter(Boolean);
    const isDeleted = r.nickname === '__ORBITA_DELETED__';
    const profile = {
      userCode: r.sender_code || r.numeric_id,
      nickname: isDeleted ? 'Deleted Account' : (r.nickname || r.sender_code || 'User'),
      avatarUrl: isDeleted ? null : (r.avatar_url || null),
      username: isDeleted ? null : (r.username || null),
      isOnline: isDeleted ? false : Boolean(r.is_online),
      lastSeen: r.last_seen_ms ? Number(r.last_seen_ms) : (r.updated_at ? new Date(r.updated_at).getTime() : 0),
      isDeleted,
    };
    for (const k of keys) {
      map.set(k, profile);
    }
  }
  return map;
}

async function buildGroupDto(db, groupRow, includeMembers = true) {
  if (!groupRow) return null;
  let members = [];
  let memberCount = 0;
  if (includeMembers) {
    const memberRows = await db.query(
      'SELECT user_code, role, added_by, joined_at FROM public.group_members WHERE group_id = $1 ORDER BY joined_at ASC',
      [groupRow.id]
    );
    memberCount = memberRows.rows.length;
    const profiles = await getProfilesMap(db, memberRows.rows.map((m) => m.user_code));
    members = memberRows.rows.map((m) => {
      const p = profiles.get(m.user_code);
      return {
        userCode: m.user_code,
        role: m.role,
        addedBy: m.added_by || null,
        joinedAt: m.joined_at ? new Date(m.joined_at).getTime() : Date.now(),
        nickname: p?.nickname || m.user_code,
        avatarUrl: p?.avatarUrl || null,
        username: p?.username || null,
        isOnline: Boolean(p?.isOnline),
        lastSeen: p?.lastSeen || 0,
      };
    });
  } else {
    const cnt = await db.queryOne('SELECT COUNT(*)::INT AS c FROM public.group_members WHERE group_id = $1', [groupRow.id]);
    memberCount = cnt?.c || 0;
  }

  const callRow = await db.queryOne(
    'SELECT * FROM public.group_calls WHERE group_id = $1 AND is_active = true LIMIT 1',
    [groupRow.id]
  ).catch(() => null);

  let activeCall = null;
  if (callRow) {
    const ageMs = Date.now() - new Date(callRow.updated_at || callRow.started_at).getTime();
    const parts = Array.isArray(callRow.participants) ? callRow.participants : [];
    if (ageMs < 12 * 3600 * 1000 && parts.length > 0) {
      activeCall = {
        id: callRow.id,
        groupId: callRow.group_id,
        roomName: callRow.room_name,
        callType: callRow.call_type || 'audio',
        startedBy: callRow.started_by,
        startedAt: new Date(callRow.started_at).getTime(),
        participants: parts,
      };
    } else if (ageMs >= 60000 && parts.length === 0) {
      await db.query('UPDATE public.group_calls SET is_active = false WHERE id = $1', [callRow.id]).catch(() => {});
    }
  }

  return {
    id: groupRow.id,
    title: groupRow.title,
    description: groupRow.description || '',
    avatarUrl: groupRow.avatar_url || null,
    avatars: Array.isArray(groupRow.avatars) ? groupRow.avatars : (groupRow.avatar_url ? [groupRow.avatar_url] : []),
    creatorCode: groupRow.creator_code,
    inviteCode: groupRow.invite_code || null,
    keyEpoch: Number(groupRow.key_epoch || 1),
    createdAt: groupRow.created_at ? new Date(groupRow.created_at).getTime() : Date.now(),
    updatedAt: groupRow.updated_at ? new Date(groupRow.updated_at).getTime() : Date.now(),
    memberCount,
    members,
    activeCall,
    permissions: groupRow.permissions && typeof groupRow.permissions === 'object'
      ? {
          canSendMessages: groupRow.permissions.canSendMessages !== false,
          canSendMedia: groupRow.permissions.canSendMedia !== false,
          canPinMessages: Boolean(groupRow.permissions.canPinMessages),
          canInviteUsers: groupRow.permissions.canInviteUsers !== false,
        }
      : {
          canSendMessages: true,
          canSendMedia: true,
          canPinMessages: false,
          canInviteUsers: true,
        },
  };
}

async function createLivekitGroupToken(ENV, roomName, userCode, nickname) {
  const safeNick = nickname || userCode || 'User';
  const nonce = Math.random().toString(36).slice(2, 6);
  const identity = `${safeNick}_${userCode}_${nonce}`;
  const at = new AccessToken(ENV.LIVEKIT_API_KEY, ENV.LIVEKIT_API_SECRET, {
    identity,
    name: safeNick,
  });
  at.addGrant({
    room: roomName,
    roomJoin: true,
    canPublish: true,
    canSubscribe: true,
    canPublishData: true,
  });
  try {
    const rsClient = new RoomServiceClient(ENV.LIVEKIT_URL, ENV.LIVEKIT_API_KEY, ENV.LIVEKIT_API_SECRET);
    await rsClient.createRoom({
      name: roomName,
      emptyTimeout: 600,
      departureTimeout: 20,
      maxParticipants: 50,
    });
  } catch {}
  const token = await at.toJwt();
  return { token, url: ENV.LIVEKIT_URL, identity };
}

async function handleGroupsRoute({ req, res, pathname, query, body, db, triggerPusherEvent, triggerAblyEvent, destroyImageKitAsset, ENV }) {
  await ensureGroupSchema(db);

  async function broadcastToGroup(groupId, payload) {
    await Promise.allSettled([
      triggerPusherEvent(`private-chat-${groupId}`, 'client-message', payload),
      triggerAblyEvent(`chat:${groupId}`, 'client-message', payload),
    ]);
  }

  async function fanoutToMembers(memberCodes, payload, excludeCode) {
    const uniqueTargets = Array.from(new Set(memberCodes.map((c) => String(c || '').trim()).filter((c) => c && c !== excludeCode)));
    if (uniqueTargets.length === 0) return;
    await Promise.allSettled(
      uniqueTargets.flatMap((code) => [
        triggerPusherEvent(`private-handshake-${code}`, 'group-event', payload),
        triggerAblyEvent(`handshake:${code}`, 'group-event', payload),
      ])
    );
  }

  async function getGroupMemberCodes(groupId) {
    const rows = await db.query('SELECT user_code FROM public.group_members WHERE group_id = $1', [groupId]);
    return rows.rows.map((r) => r.user_code).filter(Boolean);
  }

  if (pathname === '/groups/create' && req.method === 'POST') {
    const title = String(body.title || '').trim().slice(0, 128);
    const description = body.description ? String(body.description).trim().slice(0, 512) : '';
    const avatarUrl = body.avatarUrl ? String(body.avatarUrl).trim() : null;
    const rawCreator = String(body.creatorCode || body.userCode || '').trim();
    const rawMembers = Array.isArray(body.memberCodes) ? body.memberCodes : [];
    if (!title || !rawCreator) {
      return sendError(res, 'Missing title or creatorCode', 400);
    }

    const { canonical: creatorCode } = await resolveAllAliases(db, rawCreator);
    const memberSet = new Set([creatorCode]);
    for (const m of rawMembers) {
      const clean = String(m || '').trim();
      if (clean) {
        const resAlias = await resolveAllAliases(db, clean);
        memberSet.add(resAlias.canonical);
      }
    }

    const groupId = String(body.id || crypto.randomUUID()).trim();
    const inviteCode = makeInviteCode();

    await db.withTx(async (client) => {
      await client.query(
        `INSERT INTO public.groups (id, title, description, avatar_url, avatars, creator_code, invite_code, key_epoch)
         VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, 1)`,
        [groupId, title, description || null, avatarUrl, JSON.stringify(avatarUrl ? [avatarUrl] : []), creatorCode, inviteCode]
      );
      for (const code of memberSet) {
        const role = code === creatorCode ? 'owner' : 'member';
        await client.query(
          `INSERT INTO public.group_members (id, group_id, user_code, role, added_by)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (group_id, user_code) DO NOTHING`,
          [`${groupId}_${code}`, groupId, code, role, creatorCode]
        );
      }
    });

    const groupRow = await db.queryOne('SELECT * FROM public.groups WHERE id = $1', [groupId]);
    const group = await buildGroupDto(db, groupRow, true);
    const allCodes = Array.from(memberSet);

    await fanoutToMembers(allCodes, {
      type: 'group-created',
      groupId,
      group,
      actorCode: creatorCode,
    }, creatorCode);

    return sendJson(res, { status: 'ok', group });
  }

  if (pathname === '/groups/my' && req.method === 'GET') {
    const rawUser = String(query.userCode || query.userId || '').trim();
    if (!rawUser) return sendError(res, 'Missing userCode', 400);
    const { aliases } = await resolveAllAliases(db, rawUser);
    const groupRows = await db.query(
      `SELECT g.*
       FROM public.groups g
       INNER JOIN public.group_members gm ON gm.group_id = g.id
       WHERE gm.user_code = ANY($1)
       ORDER BY g.updated_at DESC`,
      [aliases]
    );
    const groups = await Promise.all(groupRows.rows.map((row) => buildGroupDto(db, row, true)));
    return sendJson(res, { groups: groups.filter(Boolean) });
  }

  if (pathname === '/groups/join-by-code' && req.method === 'POST') {
    const inviteCode = String(body.inviteCode || '').trim();
    const rawUser = String(body.userCode || '').trim();
    if (!inviteCode || !rawUser) return sendError(res, 'Missing inviteCode or userCode', 400);

    const groupRow = await db.queryOne('SELECT * FROM public.groups WHERE invite_code = $1 LIMIT 1', [inviteCode]);
    if (!groupRow) return sendError(res, 'Invite link invalid or expired', 404);

    const { canonical: userCode } = await resolveAllAliases(db, rawUser);
    await db.query(
      `INSERT INTO public.group_members (id, group_id, user_code, role, added_by)
       VALUES ($1, $2, $3, 'member', 'invite')
       ON CONFLICT (group_id, user_code) DO NOTHING`,
      [`${groupRow.id}_${userCode}`, groupRow.id, userCode]
    );
    await db.query('UPDATE public.groups SET updated_at = NOW() WHERE id = $1', [groupRow.id]);

    const updatedRow = await db.queryOne('SELECT * FROM public.groups WHERE id = $1', [groupRow.id]);
    const group = await buildGroupDto(db, updatedRow, true);
    const codes = await getGroupMemberCodes(groupRow.id);

    const eventPayload = {
      type: 'group-members-changed',
      groupId: groupRow.id,
      action: 'join_link',
      targetCode: userCode,
      actorCode: userCode,
      group,
    };
    await broadcastToGroup(groupRow.id, eventPayload);
    await fanoutToMembers(codes, eventPayload, userCode);

    return sendJson(res, { status: 'ok', group });
  }

  const groupMatch = pathname.match(/^\/groups\/([^/]+)(\/.*)?$/);
  if (!groupMatch) {
    return sendError(res, 'Group endpoint not found', 404);
  }

  const groupId = decodeURIComponent(groupMatch[1]);
  const subPath = groupMatch[2] || '';

  if (subPath === '' && req.method === 'GET') {
    const rawUser = String(query.userCode || '').trim();
    const { member } = await getMembership(db, groupId, rawUser);
    if (!member) return sendError(res, 'Forbidden', 403);
    const row = await db.queryOne('SELECT * FROM public.groups WHERE id = $1', [groupId]);
    if (!row) return sendError(res, 'Group not found', 404);
    const group = await buildGroupDto(db, row, true);
    return sendJson(res, { group });
  }

  if (subPath === '/update' && req.method === 'POST') {
    const rawUser = String(body.userCode || '').trim();
    const { member, canonical } = await getMembership(db, groupId, rawUser);
    if (!member || (member.role !== 'owner' && member.role !== 'admin')) {
      return sendError(res, 'Only owner or admin can update group', 403);
    }
    const existing = await db.queryOne('SELECT * FROM public.groups WHERE id = $1', [groupId]);
    if (!existing) return sendError(res, 'Group not found', 404);

    const nextTitle = body.title !== undefined ? String(body.title).trim().slice(0, 128) : existing.title;
    const nextDesc = body.description !== undefined ? String(body.description || '').trim().slice(0, 512) : existing.description;
    let nextAvatar = existing.avatar_url;
    let nextAvatars = Array.isArray(existing.avatars) ? [...existing.avatars] : [];
    if (body.avatarUrl !== undefined) {
      nextAvatar = body.avatarUrl ? String(body.avatarUrl).trim() : null;
      if (nextAvatar) {
        nextAvatars = [nextAvatar, ...nextAvatars.filter((u) => u !== nextAvatar)].slice(0, 20);
      } else {
        nextAvatars = [];
      }
    }

    const nextPermissions = body.permissions && typeof body.permissions === 'object'
      ? {
          canSendMessages: body.permissions.canSendMessages !== false,
          canSendMedia: body.permissions.canSendMedia !== false,
          canPinMessages: Boolean(body.permissions.canPinMessages),
          canInviteUsers: body.permissions.canInviteUsers !== false,
        }
      : (existing.permissions || {
          canSendMessages: true,
          canSendMedia: true,
          canPinMessages: false,
          canInviteUsers: true,
        });

    await db.query(
      `UPDATE public.groups
       SET title = $2, description = $3, avatar_url = $4, avatars = $5::jsonb, permissions = $6::jsonb, updated_at = NOW()
       WHERE id = $1`,
      [groupId, nextTitle || existing.title, nextDesc || null, nextAvatar, JSON.stringify(nextAvatars), JSON.stringify(nextPermissions)]
    );

    const updated = await db.queryOne('SELECT * FROM public.groups WHERE id = $1', [groupId]);
    const group = await buildGroupDto(db, updated, true);
    const codes = await getGroupMemberCodes(groupId);
    const payload = { type: 'group-updated', groupId, actorCode: canonical, group };
    await broadcastToGroup(groupId, payload);
    await fanoutToMembers(codes, payload, canonical);

    return sendJson(res, { status: 'ok', group });
  }

  if (subPath === '/invite/reset' && req.method === 'POST') {
    const rawUser = String(body.userCode || '').trim();
    const { member, canonical } = await getMembership(db, groupId, rawUser);
    if (!member || (member.role !== 'owner' && member.role !== 'admin')) {
      return sendError(res, 'Forbidden', 403);
    }
    const newCode = makeInviteCode();
    await db.query(
      'UPDATE public.groups SET invite_code = $2, invite_revoked_at = NOW(), updated_at = NOW() WHERE id = $1',
      [groupId, newCode]
    );
    const updated = await db.queryOne('SELECT * FROM public.groups WHERE id = $1', [groupId]);
    const group = await buildGroupDto(db, updated, true);
    await broadcastToGroup(groupId, { type: 'group-updated', groupId, actorCode: canonical, group });
    return sendJson(res, { status: 'ok', inviteCode: newCode, group });
  }

  if (subPath === '/members/add' && req.method === 'POST') {
    const rawUser = String(body.userCode || '').trim();
    const rawTargets = Array.isArray(body.memberCodes) ? body.memberCodes : (body.targetCode ? [body.targetCode] : []);
    const { member, canonical } = await getMembership(db, groupId, rawUser);
    if (!member) return sendError(res, 'Forbidden', 403);
    if (member.role === 'member') {
      const grpRow = await db.queryOne('SELECT permissions FROM public.groups WHERE id = $1', [groupId]);
      if (grpRow?.permissions?.canInviteUsers === false) {
        return sendError(res, 'Only admins can invite members', 403);
      }
    }

    const added = [];
    for (const t of rawTargets) {
      const clean = String(t || '').trim();
      if (!clean) continue;
      const { canonical: targetCode } = await resolveAllAliases(db, clean);
      const resInsert = await db.query(
        `INSERT INTO public.group_members (id, group_id, user_code, role, added_by)
         VALUES ($1, $2, $3, 'member', $4)
         ON CONFLICT (group_id, user_code) DO NOTHING
         RETURNING user_code`,
        [`${groupId}_${targetCode}`, groupId, targetCode, canonical]
      );
      if (resInsert.rows.length > 0) {
        added.push(targetCode);
      }
    }

    await db.query('UPDATE public.groups SET updated_at = NOW() WHERE id = $1', [groupId]);
    const updatedRow = await db.queryOne('SELECT * FROM public.groups WHERE id = $1', [groupId]);
    const group = await buildGroupDto(db, updatedRow, true);
    const allCodes = await getGroupMemberCodes(groupId);

    const payload = {
      type: 'group-members-changed',
      groupId,
      action: 'add',
      addedCodes: added,
      actorCode: canonical,
      group,
    };
    await broadcastToGroup(groupId, payload);
    await fanoutToMembers(allCodes, payload, canonical);
    if (added.length > 0) {
      await fanoutToMembers(added, { type: 'group-created', groupId, group, actorCode: canonical });
    }

    return sendJson(res, { status: 'ok', added, group });
  }

  if (subPath === '/members/remove' && req.method === 'POST') {
    const rawUser = String(body.userCode || '').trim();
    const rawTarget = String(body.targetCode || '').trim();
    const { member, canonical } = await getMembership(db, groupId, rawUser);
    if (!member || (member.role !== 'owner' && member.role !== 'admin')) {
      return sendError(res, 'Forbidden', 403);
    }
    const { canonical: targetCode, aliases: targetAliases } = await resolveAllAliases(db, rawTarget);
    const targetMember = await db.queryOne(
      'SELECT * FROM public.group_members WHERE group_id = $1 AND user_code = ANY($2) LIMIT 1',
      [groupId, targetAliases]
    );
    if (!targetMember) return sendError(res, 'Member not found', 404);
    if (targetMember.role === 'owner') return sendError(res, 'Cannot kick group owner', 400);
    if (member.role === 'admin' && targetMember.role === 'admin') {
      return sendError(res, 'Admins cannot kick other admins', 403);
    }

    await db.withTx(async (client) => {
      await client.query('DELETE FROM public.group_members WHERE group_id = $1 AND user_code = ANY($2)', [groupId, targetAliases]);
      await client.query(
        'DELETE FROM public.group_sender_key_envelopes WHERE group_id = $1 AND (sender_code = ANY($2) OR recipient_code = ANY($2))',
        [groupId, targetAliases]
      );
      await client.query('UPDATE public.groups SET key_epoch = key_epoch + 1, updated_at = NOW() WHERE id = $1', [groupId]);
    });

    const updatedRow = await db.queryOne('SELECT * FROM public.groups WHERE id = $1', [groupId]);
    const group = await buildGroupDto(db, updatedRow, true);
    const remainingCodes = await getGroupMemberCodes(groupId);

    const payload = {
      type: 'group-members-changed',
      groupId,
      action: 'kick',
      targetCode: targetMember.user_code || targetCode,
      actorCode: canonical,
      rotateKeys: true,
      group,
    };
    await broadcastToGroup(groupId, payload);
    await fanoutToMembers(remainingCodes, payload, canonical);
    await fanoutToMembers(targetAliases, {
      type: 'group-kicked',
      groupId,
      actorCode: canonical,
    });

    return sendJson(res, { status: 'ok', group });
  }

  if (subPath === '/members/role' && req.method === 'POST') {
    const rawUser = String(body.userCode || '').trim();
    const rawTarget = String(body.targetCode || '').trim();
    const nextRole = body.role === 'admin' ? 'admin' : 'member';
    const { member, canonical } = await getMembership(db, groupId, rawUser);
    if (!member || member.role !== 'owner') {
      return sendError(res, 'Only group owner can change roles', 403);
    }
    const { aliases: targetAliases } = await resolveAllAliases(db, rawTarget);
    const targetMember = await db.queryOne(
      'SELECT * FROM public.group_members WHERE group_id = $1 AND user_code = ANY($2) LIMIT 1',
      [groupId, targetAliases]
    );
    if (!targetMember || targetMember.role === 'owner') {
      return sendError(res, 'Invalid target member', 400);
    }

    await db.query(
      'UPDATE public.group_members SET role = $3 WHERE group_id = $1 AND user_code = $2',
      [groupId, targetMember.user_code, nextRole]
    );
    await db.query('UPDATE public.groups SET updated_at = NOW() WHERE id = $1', [groupId]);

    const updatedRow = await db.queryOne('SELECT * FROM public.groups WHERE id = $1', [groupId]);
    const group = await buildGroupDto(db, updatedRow, true);
    const payload = {
      type: 'group-members-changed',
      groupId,
      action: nextRole === 'admin' ? 'admin' : 'unadmin',
      targetCode: targetMember.user_code,
      actorCode: canonical,
      group,
    };
    await broadcastToGroup(groupId, payload);
    return sendJson(res, { status: 'ok', group });
  }

  if (subPath === '/leave' && req.method === 'POST') {
    const rawUser = String(body.userCode || '').trim();
    const { member, canonical, aliases } = await getMembership(db, groupId, rawUser);
    if (!member) return sendJson(res, { status: 'ok', deleted: false });

    let groupDeleted = false;
    await db.withTx(async (client) => {
      await client.query('DELETE FROM public.group_members WHERE group_id = $1 AND user_code = ANY($2)', [groupId, aliases]);
      await client.query(
        'DELETE FROM public.group_sender_key_envelopes WHERE group_id = $1 AND (sender_code = ANY($2) OR recipient_code = ANY($2))',
        [groupId, aliases]
      );

      const remaining = await client.query(
        `SELECT user_code, role FROM public.group_members WHERE group_id = $1
         ORDER BY CASE WHEN role = 'admin' THEN 0 ELSE 1 END, joined_at ASC`,
        [groupId]
      );
      if (remaining.rows.length === 0) {
        await client.query('DELETE FROM public.groups WHERE id = $1', [groupId]);
        groupDeleted = true;
      } else {
        if (member.role === 'owner') {
          await client.query(
            `UPDATE public.group_members SET role = 'owner' WHERE group_id = $1 AND user_code = $2`,
            [groupId, remaining.rows[0].user_code]
          );
        }
        await client.query('UPDATE public.groups SET key_epoch = key_epoch + 1, updated_at = NOW() WHERE id = $1', [groupId]);
      }
    });

    if (!groupDeleted) {
      const updatedRow = await db.queryOne('SELECT * FROM public.groups WHERE id = $1', [groupId]);
      const group = await buildGroupDto(db, updatedRow, true);
      const remainingCodes = await getGroupMemberCodes(groupId);
      const payload = {
        type: 'group-members-changed',
        groupId,
        action: 'leave',
        targetCode: canonical,
        actorCode: canonical,
        rotateKeys: true,
        group,
      };
      await broadcastToGroup(groupId, payload);
      await fanoutToMembers(remainingCodes, payload, canonical);
    }

    return sendJson(res, { status: 'ok', deleted: groupDeleted });
  }

  if (subPath === '/delete' && req.method === 'POST') {
    const rawUser = String(body.userCode || '').trim();
    const { member, canonical, aliases } = await getMembership(db, groupId, rawUser);
    const existing = await db.queryOne('SELECT creator_code, avatar_url, avatars FROM public.groups WHERE id = $1', [groupId]);
    if (!existing) {
      return sendJson(res, { status: 'ok', deleted: true });
    }
    const isOwnerOrCreator = Boolean(
      member?.role === 'owner' ||
      aliases.includes(existing.creator_code) ||
      canonical === existing.creator_code
    );
    if (!isOwnerOrCreator) {
      return sendError(res, 'Only group owner can delete group', 403);
    }
    const memberCodes = await getGroupMemberCodes(groupId);
    const mediaUrls = new Set(Array.isArray(body.mediaUrls) ? body.mediaUrls.filter(Boolean) : []);
    if (existing?.avatar_url) mediaUrls.add(existing.avatar_url);
    if (Array.isArray(existing?.avatars)) {
      for (const av of existing.avatars) {
        if (av) mediaUrls.add(av);
      }
    }

    await db.query('DELETE FROM public.groups WHERE id = $1', [groupId]);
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

    const delPayload = { type: 'group-deleted', groupId, actorCode: canonical };
    await broadcastToGroup(groupId, delPayload);
    await fanoutToMembers(memberCodes, delPayload, canonical);
    return sendJson(res, { status: 'ok', deleted: true });
  }

  if (subPath === '/keys' && req.method === 'GET') {
    const rawUser = String(query.userCode || '').trim();
    const { member } = await getMembership(db, groupId, rawUser);
    if (!member) return sendError(res, 'Forbidden', 403);

    const memberCodes = await getGroupMemberCodes(groupId);
    const allLookupCodes = new Set(memberCodes);
    const codeToMember = new Map();
    for (const mc of memberCodes) {
      const { aliases } = await resolveAllAliases(db, mc);
      for (const a of aliases) {
        allLookupCodes.add(a);
        codeToMember.set(a, mc);
      }
    }

    const keyRows = await db.query(
      'SELECT user_code, identity_key, identity_signing_key, signed_pre_key FROM public.user_public_keys WHERE user_code = ANY($1)',
      [Array.from(allLookupCodes)]
    );

    const keys = {};
    for (const r of keyRows.rows) {
      const canonicalMember = codeToMember.get(r.user_code) || r.user_code;
      if (!keys[canonicalMember]) {
        keys[canonicalMember] = {
          userCode: canonicalMember,
          identityKey: r.identity_key,
          identitySigningKey: r.identity_signing_key || null,
          signedPreKey: r.signed_pre_key,
        };
      }
    }
    return sendJson(res, { keys });
  }

  if (subPath === '/sender-keys' && req.method === 'POST') {
    const rawSender = String(body.senderCode || body.userCode || '').trim();
    const { member, canonical: senderCode } = await getMembership(db, groupId, rawSender);
    if (!member) return sendError(res, 'Forbidden', 403);

    const envelopes = Array.isArray(body.envelopes) ? body.envelopes : [];
    const recipientSet = new Set();

    await db.withTx(async (client) => {
      for (const item of envelopes) {
        const rawRecipient = String(item.recipientCode || '').trim();
        if (!rawRecipient || !item.envelope || !item.keyId) continue;
        const { canonical: recipientCode } = await resolveAllAliases(db, rawRecipient);
        const keyIdNum = Number(item.keyId);
        if (!Number.isFinite(keyIdNum)) continue;

        await client.query(
          'DELETE FROM public.group_sender_key_envelopes WHERE group_id = $1 AND sender_code = $2 AND recipient_code = $3 AND key_id <> $4',
          [groupId, senderCode, recipientCode, keyIdNum]
        );
        await client.query(
          `INSERT INTO public.group_sender_key_envelopes
             (id, group_id, sender_code, recipient_code, key_id, epoch, envelope, delivered)
           VALUES ($1, $2, $3, $4, $5, $6, $7, false)
           ON CONFLICT (group_id, sender_code, recipient_code, key_id) DO UPDATE
           SET envelope = EXCLUDED.envelope,
               epoch = EXCLUDED.epoch,
               created_at = NOW()`,
          [
            `${groupId}_${senderCode}_${recipientCode}_${keyIdNum}`,
            groupId,
            senderCode,
            recipientCode,
            keyIdNum,
            Number(item.epoch || 1),
            String(item.envelope),
          ]
        );
        recipientSet.add(recipientCode);
      }
    });

    if (recipientSet.size > 0) {
      const notify = { type: 'group-sender-key-available', groupId, senderCode };
      await broadcastToGroup(groupId, notify);
      await fanoutToMembers(Array.from(recipientSet), notify, senderCode);
    }

    return sendJson(res, { status: 'ok', count: envelopes.length });
  }

  if (subPath === '/sender-keys' && req.method === 'GET') {
    const rawUser = String(query.userCode || '').trim();
    const { member, aliases } = await getMembership(db, groupId, rawUser);
    if (!member) return sendError(res, 'Forbidden', 403);

    const rows = await db.query(
      `SELECT id, group_id, sender_code, recipient_code, key_id, epoch, envelope, created_at
       FROM public.group_sender_key_envelopes
       WHERE group_id = $1 AND recipient_code = ANY($2)
       ORDER BY created_at DESC`,
      [groupId, aliases]
    );

    return sendJson(res, {
      envelopes: rows.rows.map((r) => ({
        id: r.id,
        groupId: r.group_id,
        senderCode: r.sender_code,
        recipientCode: r.recipient_code,
        keyId: Number(r.key_id),
        epoch: Number(r.epoch),
        envelope: r.envelope,
        createdAt: r.created_at ? new Date(r.created_at).getTime() : Date.now(),
      })),
    });
  }

  if (subPath === '/messages' && req.method === 'POST') {
    const rawSender = String(body.senderCode || body.userCode || '').trim();
    const { member, canonical: senderCode } = await getMembership(db, groupId, rawSender);
    if (!member) return sendError(res, 'Forbidden', 403);

    const messageId = String(body.id || crypto.randomUUID()).trim();
    const ciphertext = String(body.ciphertext || '');
    const keyId = Number(body.keyId || 0);
    const iteration = Number(body.iteration || 0);
    const replyToId = body.replyToId ? String(body.replyToId).trim() : null;
    const msgKind = body.msgKind === 'system' ? 'system' : 'chat';

    if (!ciphertext) return sendError(res, 'Missing ciphertext', 400);

    const row = await db.queryOne(
      `INSERT INTO public.group_messages (id, group_id, sender_code, key_id, iteration, ciphertext, reply_to_id, msg_kind)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (id) DO NOTHING
       RETURNING *`,
      [messageId, groupId, senderCode, keyId, iteration, ciphertext, replyToId, msgKind]
    );

    if (row) {
      await db.query('UPDATE public.groups SET updated_at = NOW() WHERE id = $1', [groupId]);
      await db.query(
        `INSERT INTO public.group_message_reads (id, group_id, message_id, reader_code, read_at)
         VALUES ($1, $2, $3, $4, NOW())
         ON CONFLICT (message_id, reader_code) DO NOTHING`,
        [`${messageId}_${senderCode}`, groupId, messageId, senderCode]
      ).catch(() => {});
    }

    const createdAtMs = row?.created_at ? new Date(row.created_at).getTime() : Date.now();
    const [profiles, memberCodes] = await Promise.all([
      getProfilesMap(db, [senderCode]),
      getGroupMemberCodes(groupId),
    ]);
    const senderProfile = profiles.get(senderCode);

    const msgPayload = {
      type: 'group-message',
      groupId,
      message: {
        id: messageId,
        groupId,
        senderCode,
        senderNickname: senderProfile?.nickname || senderCode,
        senderAvatarUrl: senderProfile?.avatarUrl || null,
        keyId,
        iteration,
        ciphertext,
        replyToId,
        msgKind,
        createdAt: createdAtMs,
        readBy: [],
        reactions: {},
      },
    };

    await Promise.allSettled([
      broadcastToGroup(groupId, msgPayload),
      fanoutToMembers(memberCodes, {
        type: 'group-message-notify',
        groupId,
        message: msgPayload.message,
      }, senderCode),
    ]);

    return sendJson(res, { status: 'ok', message: msgPayload.message });
  }

  if (subPath === '/messages' && req.method === 'GET') {
    const rawUser = String(query.userCode || '').trim();
    const { member } = await getMembership(db, groupId, rawUser);
    if (!member) return sendError(res, 'Forbidden', 403);

    const limit = Math.min(Math.max(Number(query.limit || 80), 1), 200);
    const beforeMs = query.before ? Number(query.before) : null;

    const msgRows = await db.query(
      beforeMs && Number.isFinite(beforeMs)
        ? `SELECT * FROM public.group_messages
           WHERE group_id = $1 AND deleted_for_all = false AND created_at < to_timestamp($2 / 1000.0)
           ORDER BY created_at DESC LIMIT $3`
        : `SELECT * FROM public.group_messages
           WHERE group_id = $1 AND deleted_for_all = false
           ORDER BY created_at DESC LIMIT $2`,
      beforeMs && Number.isFinite(beforeMs) ? [groupId, beforeMs, limit] : [groupId, limit]
    );

    const rowsAsc = msgRows.rows.slice().reverse();
    const msgIds = rowsAsc.map((r) => r.id);

    const readsByMsg = new Map();
    const reactionsByMsg = new Map();
    const profileCodes = new Set(rowsAsc.map((r) => r.sender_code));

    if (msgIds.length > 0) {
      const readRows = await db.query(
        `SELECT message_id, reader_code, read_at
         FROM public.group_message_reads
         WHERE group_id = $1 AND message_id = ANY($2)
         ORDER BY read_at DESC`,
        [groupId, msgIds]
      );
      for (const rr of readRows.rows) {
        profileCodes.add(rr.reader_code);
        if (!readsByMsg.has(rr.message_id)) readsByMsg.set(rr.message_id, []);
        readsByMsg.get(rr.message_id).push({
          userCode: rr.reader_code,
          readAt: rr.read_at ? new Date(rr.read_at).getTime() : Date.now(),
        });
      }

      const reactRows = await db.query(
        `SELECT message_id, emoji, user_id
         FROM public.message_reactions
         WHERE chat_id = $1 AND message_id = ANY($2)`,
        [groupId, msgIds]
      );
      for (const rx of reactRows.rows) {
        if (!reactionsByMsg.has(rx.message_id)) reactionsByMsg.set(rx.message_id, {});
        const mapObj = reactionsByMsg.get(rx.message_id);
        if (!mapObj[rx.emoji]) mapObj[rx.emoji] = [];
        if (!mapObj[rx.emoji].includes(rx.user_id)) mapObj[rx.emoji].push(rx.user_id);
      }
    }

    const profiles = await getProfilesMap(db, Array.from(profileCodes));

    const messages = rowsAsc.map((r) => {
      const sp = profiles.get(r.sender_code);
      const rawReads = (readsByMsg.get(r.id) || []).filter((item) => item.userCode !== r.sender_code);
      const readBy = rawReads.map((item) => {
        const rp = profiles.get(item.userCode);
        return {
          userId: item.userCode,
          userCode: item.userCode,
          readAt: item.readAt,
          nickname: rp?.nickname || item.userCode,
          avatarUrl: rp?.avatarUrl || null,
        };
      });

      return {
        id: r.id,
        groupId: r.group_id,
        senderCode: r.sender_code,
        senderNickname: sp?.nickname || r.sender_code,
        senderAvatarUrl: sp?.avatarUrl || null,
        keyId: Number(r.key_id),
        iteration: Number(r.iteration),
        ciphertext: r.ciphertext,
        replyToId: r.reply_to_id || null,
        msgKind: r.msg_kind || 'chat',
        pinned: Boolean(r.pinned),
        editedAt: r.edited_at ? new Date(r.edited_at).getTime() : null,
        createdAt: r.created_at ? new Date(r.created_at).getTime() : Date.now(),
        readBy,
        reactions: reactionsByMsg.get(r.id) || {},
      };
    });

    return sendJson(res, { messages });
  }

  if (subPath === '/messages/edit' && req.method === 'POST') {
    const rawUser = String(body.userCode || '').trim();
    const messageId = String(body.messageId || '').trim();
    const ciphertext = String(body.ciphertext || '');
    const keyId = Number(body.keyId || 0);
    const iteration = Number(body.iteration || 0);
    const { member, canonical } = await getMembership(db, groupId, rawUser);
    if (!member || !messageId || !ciphertext) return sendError(res, 'Invalid request', 400);

    const existing = await db.queryOne('SELECT sender_code FROM public.group_messages WHERE id = $1 AND group_id = $2', [messageId, groupId]);
    if (!existing) return sendError(res, 'Message not found', 404);
    const { aliases: senderAliases } = await resolveAllAliases(db, existing.sender_code);
    if (!senderAliases.includes(canonical) && existing.sender_code !== canonical) {
      return sendError(res, 'Forbidden', 403);
    }

    await db.query(
      `UPDATE public.group_messages
       SET ciphertext = $3, key_id = $4, iteration = $5, edited_at = NOW()
       WHERE id = $1 AND group_id = $2`,
      [messageId, groupId, ciphertext, keyId, iteration]
    );
    const editedAt = Date.now();
    await broadcastToGroup(groupId, {
      type: 'group-message-edited',
      groupId,
      messageId,
      senderCode: canonical,
      keyId,
      iteration,
      ciphertext,
      editedAt,
    });
    return sendJson(res, { status: 'ok', editedAt });
  }

  if (subPath === '/messages/delete' && req.method === 'POST') {
    const rawUser = String(body.userCode || '').trim();
    const messageIds = Array.isArray(body.messageIds)
      ? body.messageIds.map((m) => String(m || '').trim()).filter(Boolean)
      : (body.messageId ? [String(body.messageId).trim()] : []);
    const { member, canonical, aliases } = await getMembership(db, groupId, rawUser);
    if (!member || messageIds.length === 0) return sendError(res, 'Invalid request', 400);

    if (member.role === 'owner' || member.role === 'admin') {
      await db.query(
        'UPDATE public.group_messages SET deleted_for_all = true WHERE group_id = $1 AND id = ANY($2)',
        [groupId, messageIds]
      );
    } else {
      await db.query(
        'UPDATE public.group_messages SET deleted_for_all = true WHERE group_id = $1 AND id = ANY($2) AND sender_code = ANY($3)',
        [groupId, messageIds, aliases]
      );
    }

    await broadcastToGroup(groupId, {
      type: 'group-message-deleted',
      groupId,
      messageIds,
      actorCode: canonical,
    });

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

    return sendJson(res, { status: 'ok', messageIds });
  }

  if (subPath === '/messages/pin' && req.method === 'POST') {
    const rawUser = String(body.userCode || '').trim();
    const messageId = body.messageId ? String(body.messageId).trim() : null;
    const pinned = Boolean(body.pinned);
    const { member, canonical } = await getMembership(db, groupId, rawUser);
    if (!member) return sendError(res, 'Forbidden', 403);
    if (member.role === 'member') {
      const grpRow = await db.queryOne('SELECT permissions FROM public.groups WHERE id = $1', [groupId]);
      if (!grpRow?.permissions?.canPinMessages) {
        return sendError(res, 'Only admins can pin messages', 403);
      }
    }

    await db.query('UPDATE public.group_messages SET pinned = false WHERE group_id = $1', [groupId]);
    if (pinned && messageId) {
      await db.query('UPDATE public.group_messages SET pinned = true WHERE group_id = $1 AND id = $2', [groupId, messageId]);
    }
    await broadcastToGroup(groupId, {
      type: 'group-message-pinned',
      groupId,
      messageId: pinned ? messageId : null,
      pinned,
      actorCode: canonical,
    });
    return sendJson(res, { status: 'ok' });
  }

  if (subPath === '/read' && req.method === 'POST') {
    const rawUser = String(body.userCode || '').trim();
    const messageIds = Array.isArray(body.messageIds)
      ? Array.from(new Set(body.messageIds.map((m) => String(m || '').trim()).filter(Boolean)))
      : [];
    const { member, canonical: readerCode } = await getMembership(db, groupId, rawUser);
    if (!member) return sendError(res, 'Forbidden', 403);
    if (messageIds.length === 0) return sendJson(res, { status: 'ok', readAt: Date.now() });

    const nowIso = new Date().toISOString();
    const nowMs = Date.parse(nowIso);

    await db.withTx(async (client) => {
      for (const msgId of messageIds) {
        await client.query(
          `INSERT INTO public.group_message_reads (id, group_id, message_id, reader_code, read_at)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (message_id, reader_code) DO NOTHING`,
          [`${msgId}_${readerCode}`, groupId, msgId, readerCode, nowIso]
        );
      }
    });

    const profiles = await getProfilesMap(db, [readerCode]);
    const rp = profiles.get(readerCode);

    await broadcastToGroup(groupId, {
      type: 'group-read',
      groupId,
      readerCode,
      readerNickname: rp?.nickname || readerCode,
      readerAvatarUrl: rp?.avatarUrl || null,
      messageIds,
      readAt: nowMs,
    });

    return sendJson(res, { status: 'ok', readAt: nowMs, readerCode });
  }

  const readsMatch = subPath.match(/^\/messages\/([^/]+)\/reads$/);
  if (readsMatch && req.method === 'GET') {
    const messageId = decodeURIComponent(readsMatch[1]);
    const rawUser = String(query.userCode || '').trim();
    const { member } = await getMembership(db, groupId, rawUser);
    if (!member) return sendError(res, 'Forbidden', 403);

    const msgRow = await db.queryOne('SELECT sender_code FROM public.group_messages WHERE id = $1 AND group_id = $2', [messageId, groupId]);
    const senderCode = msgRow?.sender_code || '';

    const readRows = await db.query(
      `SELECT reader_code, read_at
       FROM public.group_message_reads
       WHERE group_id = $1 AND message_id = $2 AND reader_code <> $3
       ORDER BY read_at DESC`,
      [groupId, messageId, senderCode]
    );

    const profiles = await getProfilesMap(db, readRows.rows.map((r) => r.reader_code));
    const readers = readRows.rows.map((r) => {
      const rp = profiles.get(r.reader_code);
      return {
        userId: r.reader_code,
        userCode: r.reader_code,
        nickname: rp?.nickname || r.reader_code,
        avatarUrl: rp?.avatarUrl || null,
        readAt: r.read_at ? new Date(r.read_at).getTime() : Date.now(),
      };
    });

    return sendJson(res, { readers });
  }

  if (subPath === '/call' && req.method === 'GET') {
    const rawUser = String(query.userCode || '').trim();
    const { member } = await getMembership(db, groupId, rawUser);
    if (!member) return sendError(res, 'Forbidden', 403);

    const callRow = await db.queryOne(
      'SELECT * FROM public.group_calls WHERE group_id = $1 AND is_active = true LIMIT 1',
      [groupId]
    );
    if (!callRow) return sendJson(res, { call: null });
    return sendJson(res, {
      call: {
        id: callRow.id,
        groupId: callRow.group_id,
        roomName: callRow.room_name,
        callType: callRow.call_type || 'audio',
        startedBy: callRow.started_by,
        startedAt: new Date(callRow.started_at).getTime(),
        participants: Array.isArray(callRow.participants) ? callRow.participants : [],
      },
    });
  }

  if ((subPath === '/call/start' || subPath === '/call/join') && req.method === 'POST') {
    const rawUser = String(body.userCode || '').trim();
    const callType = body.callType === 'video' ? 'video' : 'audio';
    const shouldRing = body.ringMembers !== false && subPath === '/call/start';
    const { member, canonical: userCode } = await getMembership(db, groupId, rawUser);
    if (!member) return sendError(res, 'Forbidden', 403);

    const profiles = await getProfilesMap(db, [userCode]);
    const myProf = profiles.get(userCode);
    const groupRow = await db.queryOne('SELECT title, avatar_url FROM public.groups WHERE id = $1', [groupId]);

    let callRow = await db.queryOne('SELECT * FROM public.group_calls WHERE group_id = $1 AND is_active = true LIMIT 1', [groupId]);
    let isNewCall = false;

    const participantEntry = {
      userCode,
      nickname: body.nickname || myProf?.nickname || userCode,
      avatarUrl: body.avatarUrl || myProf?.avatarUrl || null,
      joinedAt: Date.now(),
    };

    if (!callRow) {
      isNewCall = true;
      const roomName = `group-call-${groupId}-${Date.now().toString(36)}`;
      const callId = crypto.randomUUID();
      callRow = await db.queryOne(
        `INSERT INTO public.group_calls (id, group_id, room_name, call_type, started_by, participants, is_active, started_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb, true, NOW(), NOW())
         ON CONFLICT (group_id) DO UPDATE
         SET room_name = EXCLUDED.room_name,
             call_type = EXCLUDED.call_type,
             started_by = EXCLUDED.started_by,
             participants = EXCLUDED.participants,
             is_active = true,
             started_at = NOW(),
             updated_at = NOW()
         RETURNING *`,
        [callId, groupId, roomName, callType, userCode, JSON.stringify([participantEntry])]
      );
    } else {
      const currentParts = Array.isArray(callRow.participants) ? callRow.participants : [];
      const nextParts = [
        ...currentParts.filter((p) => p && p.userCode !== userCode),
        participantEntry,
      ];
      callRow = await db.queryOne(
        `UPDATE public.group_calls
         SET participants = $2::jsonb, updated_at = NOW(), call_type = CASE WHEN $3 = 'video' THEN 'video' ELSE call_type END
         WHERE id = $1
         RETURNING *`,
        [callRow.id, JSON.stringify(nextParts), callType]
      );
    }

    const { token, url, identity } = await createLivekitGroupToken(ENV, callRow.room_name, userCode, participantEntry.nickname);
    const callDto = {
      id: callRow.id,
      groupId: callRow.group_id,
      roomName: callRow.room_name,
      callType: callRow.call_type || callType,
      startedBy: callRow.started_by,
      startedAt: new Date(callRow.started_at).getTime(),
      participants: Array.isArray(callRow.participants) ? callRow.participants : [],
    };

    const memberCodes = await getGroupMemberCodes(groupId);
    const updateEvent = {
      type: isNewCall ? 'group-call-started' : 'group-call-updated',
      groupId,
      call: callDto,
      actorCode: userCode,
    };
    await broadcastToGroup(groupId, updateEvent);
    await fanoutToMembers(memberCodes, updateEvent, userCode);

    if (shouldRing || isNewCall) {
      await fanoutToMembers(memberCodes, {
        type: 'group-call-ring',
        groupId,
        groupTitle: groupRow?.title || 'Group',
        groupAvatar: groupRow?.avatar_url || null,
        call: callDto,
        callerCode: userCode,
        callerName: participantEntry.nickname,
        callerAvatar: participantEntry.avatarUrl,
      }, userCode);
    }

    return sendJson(res, { status: 'ok', call: callDto, token, url, identity });
  }

  if (subPath === '/call/ring' && req.method === 'POST') {
    const rawUser = String(body.userCode || '').trim();
    const { member, canonical: userCode } = await getMembership(db, groupId, rawUser);
    if (!member) return sendError(res, 'Forbidden', 403);

    const callRow = await db.queryOne('SELECT * FROM public.group_calls WHERE group_id = $1 AND is_active = true LIMIT 1', [groupId]);
    if (!callRow) return sendError(res, 'No active call', 404);

    const groupRow = await db.queryOne('SELECT title, avatar_url FROM public.groups WHERE id = $1', [groupId]);
    const profiles = await getProfilesMap(db, [userCode]);
    const myProf = profiles.get(userCode);

    const targets = Array.isArray(body.targetCodes) && body.targetCodes.length > 0
      ? body.targetCodes
      : await getGroupMemberCodes(groupId);

    const callDto = {
      id: callRow.id,
      groupId: callRow.group_id,
      roomName: callRow.room_name,
      callType: callRow.call_type || 'audio',
      startedBy: callRow.started_by,
      startedAt: new Date(callRow.started_at).getTime(),
      participants: Array.isArray(callRow.participants) ? callRow.participants : [],
    };

    await fanoutToMembers(targets, {
      type: 'group-call-ring',
      groupId,
      groupTitle: groupRow?.title || 'Group',
      groupAvatar: groupRow?.avatar_url || null,
      call: callDto,
      callerCode: userCode,
      callerName: myProf?.nickname || userCode,
      callerAvatar: myProf?.avatarUrl || null,
    }, userCode);

    return sendJson(res, { status: 'ok' });
  }

  if (subPath === '/call/leave' && req.method === 'POST') {
    const rawUser = String(body.userCode || '').trim();
    const { canonical: userCode, aliases } = await getMembership(db, groupId, rawUser);
    const callRow = await db.queryOne('SELECT * FROM public.group_calls WHERE group_id = $1 AND is_active = true LIMIT 1', [groupId]);
    if (!callRow) return sendJson(res, { status: 'ok', active: false });

    const currentParts = Array.isArray(callRow.participants) ? callRow.participants : [];
    const nextParts = currentParts.filter((p) => p && !aliases.includes(p.userCode) && p.userCode !== userCode);

    if (nextParts.length === 0) {
      await db.query(
        'UPDATE public.group_calls SET participants = $2::jsonb, is_active = false, updated_at = NOW() WHERE id = $1',
        [callRow.id, '[]']
      );
      try {
        const rsClient = new RoomServiceClient(ENV.LIVEKIT_URL, ENV.LIVEKIT_API_KEY, ENV.LIVEKIT_API_SECRET);
        await rsClient.deleteRoom(callRow.room_name);
      } catch {}
      const endPayload = { type: 'group-call-ended', groupId, roomName: callRow.room_name };
      const memberCodes = await getGroupMemberCodes(groupId);
      await broadcastToGroup(groupId, endPayload);
      await fanoutToMembers(memberCodes, endPayload, userCode);
      return sendJson(res, { status: 'ok', active: false });
    }

    const updatedCall = await db.queryOne(
      'UPDATE public.group_calls SET participants = $2::jsonb, updated_at = NOW() WHERE id = $1 RETURNING *',
      [callRow.id, JSON.stringify(nextParts)]
    );
    const callDto = {
      id: updatedCall.id,
      groupId: updatedCall.group_id,
      roomName: updatedCall.room_name,
      callType: updatedCall.call_type || 'audio',
      startedBy: updatedCall.started_by,
      startedAt: new Date(updatedCall.started_at).getTime(),
      participants: nextParts,
    };
    const updatePayload = { type: 'group-call-updated', groupId, call: callDto };
    await broadcastToGroup(groupId, updatePayload);
    return sendJson(res, { status: 'ok', active: true, call: callDto });
  }

  if (subPath === '/call/end' && req.method === 'POST') {
    const rawUser = String(body.userCode || '').trim();
    const { member, canonical: userCode } = await getMembership(db, groupId, rawUser);
    if (!member) return sendError(res, 'Forbidden', 403);

    const callRow = await db.queryOne('SELECT * FROM public.group_calls WHERE group_id = $1 AND is_active = true LIMIT 1', [groupId]);
    if (!callRow) return sendJson(res, { status: 'ok' });

    if (member.role !== 'owner' && member.role !== 'admin' && callRow.started_by !== userCode) {
      return sendError(res, 'Forbidden', 403);
    }

    await db.query(
      'UPDATE public.group_calls SET participants = $2::jsonb, is_active = false, updated_at = NOW() WHERE id = $1',
      [callRow.id, '[]']
    );
    try {
      const rsClient = new RoomServiceClient(ENV.LIVEKIT_URL, ENV.LIVEKIT_API_KEY, ENV.LIVEKIT_API_SECRET);
      await rsClient.deleteRoom(callRow.room_name);
    } catch {}

    const endPayload = { type: 'group-call-ended', groupId, roomName: callRow.room_name };
    const memberCodes = await getGroupMemberCodes(groupId);
    await broadcastToGroup(groupId, endPayload);
    await fanoutToMembers(memberCodes, endPayload, userCode);
    return sendJson(res, { status: 'ok' });
  }

  return sendError(res, 'Group endpoint not found', 404);
}

module.exports = { handleGroupsRoute };
