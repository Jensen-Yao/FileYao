const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const encoder = new TextEncoder();

function json(payload, status = 200, headers = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', ...headers },
  });
}

function normalizeCode(value = '') {
  return String(value).toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function displayCode(value = '') {
  const code = normalizeCode(value);
  return code.length > 4 ? `${code.slice(0, 4)}-${code.slice(4)}` : code;
}

function randomCode(length = 8) {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(bytes, (value) => CODE_ALPHABET[value % CODE_ALPHABET.length]).join('');
}

function randomToken(bytes = 32) {
  const values = crypto.getRandomValues(new Uint8Array(bytes));
  return bytesToBase64(values).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

function bytesToBase64(bytes) {
  let binary = '';
  for (let index = 0; index < bytes.length; index += 1) binary += String.fromCharCode(bytes[index]);
  return btoa(binary);
}

async function sha256(value) {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function hmacSha1(secret, value) {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-1' },
    false,
    ['sign'],
  );
  return bytesToBase64(new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(value))));
}

function bearerToken(request) {
  return request.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1] || '';
}

function safeExtension(filename = '') {
  const match = String(filename).toLowerCase().match(/\.[a-z0-9]{1,10}$/);
  return match?.[0] || '';
}

function encodeObjectPath(objectKey) {
  return objectKey.split('/').map(encodeURIComponent).join('/');
}

function activeTransfer(row) {
  return row && new Date(row.expires_at).getTime() > Date.now();
}

async function requireOwner(request, transfer) {
  const token = bearerToken(request);
  return token && await sha256(token) === transfer.manage_token_hash;
}

async function signedOssUrl(env, method, objectKey, ttlSeconds) {
  const expires = Math.floor(Date.now() / 1000) + ttlSeconds;
  const canonicalResource = `/${env.OSS_BUCKET}/${objectKey}`;
  const signature = await hmacSha1(
    env.OSS_ACCESS_KEY_SECRET,
    `${method}\n\n\n${expires}\n${canonicalResource}`,
  );
  const params = new URLSearchParams({
    OSSAccessKeyId: env.OSS_ACCESS_KEY_ID,
    Expires: String(expires),
    Signature: signature,
  });
  return `https://${env.OSS_BUCKET}.${env.OSS_ENDPOINT}/${encodeObjectPath(objectKey)}?${params}`;
}

async function createUploadForm(env, objectKey, maxSize) {
  const policy = bytesToBase64(encoder.encode(JSON.stringify({
    expiration: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
    conditions: [
      ['eq', '$key', objectKey],
      ['eq', '$success_action_status', '200'],
      ['content-length-range', 1, maxSize],
    ],
  })));
  return {
    uploadUrl: `https://${env.OSS_BUCKET}.${env.OSS_ENDPOINT}`,
    fields: {
      key: objectKey,
      OSSAccessKeyId: env.OSS_ACCESS_KEY_ID,
      policy,
      Signature: await hmacSha1(env.OSS_ACCESS_KEY_SECRET, policy),
      success_action_status: '200',
    },
  };
}

async function cleanupExpired(db) {
  await db.prepare('DELETE FROM transfers WHERE expires_at <= ?').bind(new Date().toISOString()).run();
  await db.prepare("DELETE FROM files WHERE status = 'pending' AND created_at <= ?")
    .bind(new Date(Date.now() - 60 * 60 * 1000).toISOString()).run();
}

async function findTransfer(db, code) {
  return db.prepare('SELECT * FROM transfers WHERE code = ?').bind(code).first();
}

async function transferPayload(db, code) {
  const transfer = await findTransfer(db, code);
  if (!activeTransfer(transfer)) return null;
  const [messages, files] = await Promise.all([
    db.prepare('SELECT id, body, created_at FROM messages WHERE transfer_code = ? ORDER BY created_at ASC')
      .bind(code).all(),
    db.prepare("SELECT id, original_name, content_type, size, created_at FROM files WHERE transfer_code = ? AND status = 'ready' ORDER BY created_at ASC")
      .bind(code).all(),
  ]);
  return {
    code,
    displayCode: displayCode(code),
    createdAt: transfer.created_at,
    expiresAt: transfer.expires_at,
    messages: messages.results.map((item) => ({ id: item.id, body: item.body, createdAt: item.created_at })),
    files: files.results.map((item) => ({
      id: item.id,
      name: item.original_name,
      type: item.content_type,
      size: item.size,
      createdAt: item.created_at,
      downloadUrl: `/api/transfers/${code}/files/${item.id}/download`,
    })),
  };
}

async function parseJson(request) {
  try { return await request.json(); } catch { return {}; }
}

export async function onRequest({ request, env, params, waitUntil }) {
  const path = new URL(request.url).pathname.replace(/^\/api\/?/, '').split('/').filter(Boolean);
  const method = request.method.toUpperCase();
  waitUntil(cleanupExpired(env.DB).catch(() => {}));

  if (method === 'GET' && path[0] === 'health') {
    return json({ ok: true, storage: 'oss-direct', database: 'd1' });
  }

  if (method === 'GET' && path[0] === 'config') {
    return json({
      maxFileSizeMb: Number(env.MAX_FILE_SIZE_MB || 1024),
      maxFilesPerTransfer: Number(env.MAX_FILES_PER_TRANSFER || 20),
      defaultExpiryHours: Number(env.DEFAULT_EXPIRY_HOURS || 24),
      maxExpiryHours: Number(env.MAX_EXPIRY_HOURS || 72),
      directUpload: true,
    });
  }

  if (method === 'POST' && path.length === 1 && path[0] === 'transfers') {
    const body = await parseJson(request);
    const defaultHours = Number(env.DEFAULT_EXPIRY_HOURS || 24);
    const maxHours = Number(env.MAX_EXPIRY_HOURS || 72);
    const requestedHours = Number(body.expiresInHours || defaultHours);
    const expiryHours = Math.min(Math.max(Number.isFinite(requestedHours) ? requestedHours : defaultHours, 1), maxHours);
    const manageToken = randomToken();
    const now = new Date();
    let code = randomCode();
    while (await findTransfer(env.DB, code)) code = randomCode();
    const expiresAt = new Date(now.getTime() + expiryHours * 60 * 60 * 1000);
    await env.DB.prepare('INSERT INTO transfers (code, manage_token_hash, created_at, expires_at) VALUES (?, ?, ?, ?)')
      .bind(code, await sha256(manageToken), now.toISOString(), expiresAt.toISOString()).run();
    return json({ code, displayCode: displayCode(code), manageToken, expiresAt: expiresAt.toISOString() }, 201);
  }

  if (path[0] !== 'transfers' || !path[1]) return json({ error: '接口不存在' }, 404);
  const code = normalizeCode(path[1]);
  const transfer = await findTransfer(env.DB, code);
  if (!activeTransfer(transfer)) return json({ error: '传输码不存在或已经过期' }, 404);

  if (method === 'GET' && path.length === 2) {
    return json(await transferPayload(env.DB, code));
  }

  if (method === 'POST' && path[2] === 'messages' && path.length === 3) {
    if (!await requireOwner(request, transfer)) return json({ error: '无权修改这次传输' }, 403);
    const body = String((await parseJson(request)).body || '').trim();
    if (!body || body.length > 5000) return json({ error: '消息长度必须在 1 到 5000 个字符之间' }, 400);
    const count = await env.DB.prepare('SELECT COUNT(*) AS count FROM messages WHERE transfer_code = ?').bind(code).first();
    if (Number(count.count) >= 20) return json({ error: '每次传输最多添加 20 条消息' }, 400);
    await env.DB.prepare('INSERT INTO messages (id, transfer_code, body, created_at) VALUES (?, ?, ?, ?)')
      .bind(crypto.randomUUID(), code, body, new Date().toISOString()).run();
    return json(await transferPayload(env.DB, code), 201);
  }

  if (method === 'POST' && path[2] === 'files' && path[3] === 'presign' && path.length === 4) {
    if (!await requireOwner(request, transfer)) return json({ error: '无权修改这次传输' }, 403);
    const body = await parseJson(request);
    const name = String(body.name || '').slice(0, 255);
    const type = String(body.type || 'application/octet-stream').slice(0, 120);
    const size = Number(body.size || 0);
    const maxSize = Number(env.MAX_FILE_SIZE_MB || 1024) * 1024 * 1024;
    if (!name || !Number.isFinite(size) || size < 1 || size > maxSize) return json({ error: '文件大小或名称无效' }, 400);
    const count = await env.DB.prepare('SELECT COUNT(*) AS count FROM files WHERE transfer_code = ?').bind(code).first();
    if (Number(count.count) >= Number(env.MAX_FILES_PER_TRANSFER || 20)) return json({ error: '本次传输的文件数量已达到上限' }, 400);
    const fileId = crypto.randomUUID();
    const objectKey = `transfers/${code}/${crypto.randomUUID()}${safeExtension(name)}`;
    await env.DB.prepare('INSERT INTO files (id, transfer_code, object_key, original_name, content_type, size, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(fileId, code, objectKey, name, type, size, 'pending', new Date().toISOString()).run();
    return json({ fileId, ...(await createUploadForm(env, objectKey, maxSize)) }, 201);
  }

  if (method === 'POST' && path[2] === 'files' && path[3] && path[4] === 'complete' && path.length === 5) {
    if (!await requireOwner(request, transfer)) return json({ error: '无权修改这次传输' }, 403);
    const file = await env.DB.prepare("SELECT * FROM files WHERE id = ? AND transfer_code = ? AND status = 'pending'")
      .bind(path[3], code).first();
    if (!file) return json({ error: '待确认文件不存在' }, 404);
    const headResponse = await fetch(await signedOssUrl(env, 'HEAD', file.object_key, 60), { method: 'HEAD' });
    if (!headResponse.ok) {
      return json({ error: 'OSS 文件校验失败，请重新上传' }, 400);
    }
    await env.DB.prepare("UPDATE files SET status = 'ready' WHERE id = ?").bind(file.id).run();
    return json(await transferPayload(env.DB, code), 201);
  }

  if (method === 'GET' && path[2] === 'files' && path[3] && path[4] === 'download' && path.length === 5) {
    const file = await env.DB.prepare("SELECT object_key FROM files WHERE id = ? AND transfer_code = ? AND status = 'ready'")
      .bind(path[3], code).first();
    if (!file) return json({ error: '文件不存在或已经过期' }, 404);
    return Response.redirect(await signedOssUrl(env, 'GET', file.object_key, Number(env.DOWNLOAD_URL_TTL_SECONDS || 300)), 302);
  }

  return json({ error: '接口不存在' }, 404);
}
