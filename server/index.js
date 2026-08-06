import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import rateLimit from 'express-rate-limit';
import multer from 'multer';
import { config, validateConfig } from './config.js';
import {
  addFile,
  addMessage,
  countFiles,
  countMessages,
  createTransfer,
  findFile,
  findTransfer,
  getTransferPayload,
} from './database.js';
import { startCleanupWorker } from './cleanup.js';
import { storage } from './storage.js';
import {
  createManageToken,
  createObjectKey,
  createTransferCode,
  displayTransferCode,
  hashToken,
  isExpired,
  normalizeTransferCode,
  parseBearerToken,
  tokenMatches,
} from './utils.js';

validateConfig();
fs.mkdirSync(config.uploadPath, { recursive: true });

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '32kb' }));
app.use('/api', rateLimit({
  windowMs: 60 * 1000,
  limit: 120,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
}));

const upload = multer({
  dest: config.uploadPath,
  limits: { fileSize: config.maxFileSizeBytes, files: 1 },
});

function publicTransferPayload(payload) {
  return {
    ...payload,
    displayCode: displayTransferCode(payload.code),
    files: payload.files.map((file) => ({
      ...file,
      downloadUrl: `/api/transfers/${payload.code}/files/${file.id}/download`,
    })),
  };
}

function requireActiveTransfer(req, res, next) {
  const code = normalizeTransferCode(req.params.code);
  const transfer = findTransfer(code);
  if (!transfer || isExpired(transfer.expires_at)) {
    return res.status(404).json({ error: '传输码不存在或已经过期' });
  }
  req.transfer = transfer;
  req.transferCode = code;
  return next();
}

function requireOwner(req, res, next) {
  const token = parseBearerToken(req.get('authorization'));
  if (!tokenMatches(token, req.transfer.manage_token_hash)) {
    return res.status(403).json({ error: '无权修改这次传输' });
  }
  return next();
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, storage: config.storageDriver });
});

app.get('/api/config', (_req, res) => {
  res.json({
    maxFileSizeMb: Math.floor(config.maxFileSizeBytes / 1024 / 1024),
    maxFilesPerTransfer: config.maxFilesPerTransfer,
    defaultExpiryHours: config.defaultExpiryHours,
    maxExpiryHours: config.maxExpiryHours,
    directUpload: false,
  });
});

app.post('/api/transfers', (req, res) => {
  const requestedHours = Number(req.body?.expiresInHours || config.defaultExpiryHours);
  const expiresInHours = Math.min(
    Math.max(Number.isFinite(requestedHours) ? requestedHours : config.defaultExpiryHours, 1),
    config.maxExpiryHours,
  );
  const manageToken = createManageToken();
  const createdAt = new Date();
  const expiresAt = new Date(createdAt.getTime() + expiresInHours * 60 * 60 * 1000);

  let code;
  do {
    code = createTransferCode();
  } while (findTransfer(code));

  createTransfer({
    code,
    manageTokenHash: hashToken(manageToken),
    createdAt: createdAt.toISOString(),
    expiresAt: expiresAt.toISOString(),
  });

  res.status(201).json({
    code,
    displayCode: displayTransferCode(code),
    manageToken,
    expiresAt: expiresAt.toISOString(),
  });
});

app.get('/api/transfers/:code', requireActiveTransfer, (req, res) => {
  res.json(publicTransferPayload(getTransferPayload(req.transferCode)));
});

app.post('/api/transfers/:code/messages', requireActiveTransfer, requireOwner, (req, res) => {
  const body = String(req.body?.body || '').trim();
  if (!body || body.length > 5000) {
    return res.status(400).json({ error: '消息长度必须在 1 到 5000 个字符之间' });
  }
  if (countMessages(req.transferCode) >= 20) {
    return res.status(400).json({ error: '每次传输最多添加 20 条消息' });
  }

  addMessage({
    id: crypto.randomUUID(),
    code: req.transferCode,
    body,
    createdAt: new Date().toISOString(),
  });
  return res.status(201).json(publicTransferPayload(getTransferPayload(req.transferCode)));
});

app.post(
  '/api/transfers/:code/files',
  requireActiveTransfer,
  requireOwner,
  upload.single('file'),
  async (req, res, next) => {
    if (!req.file) return res.status(400).json({ error: '请选择文件' });
    if (countFiles(req.transferCode) >= config.maxFilesPerTransfer) {
      await fs.promises.rm(req.file.path, { force: true });
      return res.status(400).json({ error: `每次传输最多上传 ${config.maxFilesPerTransfer} 个文件` });
    }

    const objectKey = createObjectKey(req.transferCode, req.file.originalname);
    try {
      await storage.put(req.file.path, objectKey);
      addFile({
        id: crypto.randomUUID(),
        code: req.transferCode,
        objectKey,
        originalName: req.file.originalname,
        contentType: req.file.mimetype || 'application/octet-stream',
        size: req.file.size,
        createdAt: new Date().toISOString(),
      });
      return res.status(201).json(publicTransferPayload(getTransferPayload(req.transferCode)));
    } catch (error) {
      await storage.delete(objectKey).catch(() => {});
      return next(error);
    } finally {
      await fs.promises.rm(req.file.path, { force: true });
    }
  },
);

app.get('/api/transfers/:code/files/:fileId/download', requireActiveTransfer, async (req, res, next) => {
  try {
    const file = findFile(req.transferCode, req.params.fileId);
    if (!file || isExpired(file.expires_at)) {
      return res.status(404).json({ error: '文件不存在或已经过期' });
    }
    const url = await storage.getDownloadUrl(file.object_key);
    return res.redirect(302, url);
  } catch (error) {
    return next(error);
  }
});

app.get('/api/local-files/:objectKey', (req, res) => {
  if (config.storageDriver !== 'local') return res.sendStatus(404);
  const objectKey = decodeURIComponent(req.params.objectKey);
  if (!objectKey.startsWith('transfers/')) return res.sendStatus(400);
  return res.sendFile(storage.getLocalPath(objectKey));
});

app.use((error, _req, res, _next) => {
  console.error(error);
  if (error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({
      error: `文件不能超过 ${Math.floor(config.maxFileSizeBytes / 1024 / 1024)} MB`,
    });
  }
  return res.status(500).json({ error: '服务器处理失败，请稍后重试' });
});

const distPath = path.resolve('./dist');
if (fs.existsSync(distPath)) {
  app.use(express.static(distPath));
  app.get('*path', (_req, res) => res.sendFile(path.join(distPath, 'index.html')));
}

app.listen(config.port, '0.0.0.0', () => {
  console.log(`FileYao API listening on http://localhost:${config.port}`);
  console.log(`Storage driver: ${config.storageDriver}`);
});

startCleanupWorker();
