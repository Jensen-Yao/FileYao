import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { config } from './config.js';

fs.mkdirSync(path.dirname(config.databasePath), { recursive: true });

const database = new DatabaseSync(config.databasePath);
database.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS transfers (
    code TEXT PRIMARY KEY,
    manage_token_hash TEXT NOT NULL,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY,
    transfer_code TEXT NOT NULL REFERENCES transfers(code) ON DELETE CASCADE,
    body TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS files (
    id TEXT PRIMARY KEY,
    transfer_code TEXT NOT NULL REFERENCES transfers(code) ON DELETE CASCADE,
    object_key TEXT NOT NULL UNIQUE,
    original_name TEXT NOT NULL,
    content_type TEXT NOT NULL,
    size INTEGER NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_transfers_expires_at ON transfers(expires_at);
  CREATE INDEX IF NOT EXISTS idx_files_transfer_code ON files(transfer_code);
  CREATE INDEX IF NOT EXISTS idx_messages_transfer_code ON messages(transfer_code);
`);

const statements = {
  createTransfer: database.prepare(`
    INSERT INTO transfers (code, manage_token_hash, created_at, expires_at)
    VALUES (?, ?, ?, ?)
  `),
  findTransfer: database.prepare('SELECT * FROM transfers WHERE code = ?'),
  addMessage: database.prepare(`
    INSERT INTO messages (id, transfer_code, body, created_at)
    VALUES (?, ?, ?, ?)
  `),
  listMessages: database.prepare(`
    SELECT id, body, created_at FROM messages
    WHERE transfer_code = ? ORDER BY created_at ASC
  `),
  countMessages: database.prepare('SELECT COUNT(*) AS count FROM messages WHERE transfer_code = ?'),
  addFile: database.prepare(`
    INSERT INTO files (id, transfer_code, object_key, original_name, content_type, size, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `),
  listFiles: database.prepare(`
    SELECT id, original_name, content_type, size, created_at FROM files
    WHERE transfer_code = ? ORDER BY created_at ASC
  `),
  listFileObjects: database.prepare('SELECT id, object_key FROM files WHERE transfer_code = ?'),
  findFile: database.prepare(`
    SELECT files.*, transfers.expires_at
    FROM files JOIN transfers ON transfers.code = files.transfer_code
    WHERE files.id = ? AND files.transfer_code = ?
  `),
  countFiles: database.prepare('SELECT COUNT(*) AS count FROM files WHERE transfer_code = ?'),
  findExpired: database.prepare('SELECT code FROM transfers WHERE expires_at <= ?'),
  deleteTransfer: database.prepare('DELETE FROM transfers WHERE code = ?'),
};

export function createTransfer(record) {
  statements.createTransfer.run(record.code, record.manageTokenHash, record.createdAt, record.expiresAt);
}

export function findTransfer(code) {
  return statements.findTransfer.get(code);
}

export function getTransferPayload(code) {
  const transfer = findTransfer(code);
  if (!transfer) return null;
  return {
    code: transfer.code,
    createdAt: transfer.created_at,
    expiresAt: transfer.expires_at,
    messages: statements.listMessages.all(code).map((message) => ({
      id: message.id,
      body: message.body,
      createdAt: message.created_at,
    })),
    files: statements.listFiles.all(code).map((file) => ({
      id: file.id,
      name: file.original_name,
      type: file.content_type,
      size: file.size,
      createdAt: file.created_at,
    })),
  };
}

export function addMessage(record) {
  statements.addMessage.run(record.id, record.code, record.body, record.createdAt);
}

export function countMessages(code) {
  return Number(statements.countMessages.get(code)?.count || 0);
}

export function addFile(record) {
  statements.addFile.run(
    record.id,
    record.code,
    record.objectKey,
    record.originalName,
    record.contentType,
    record.size,
    record.createdAt,
  );
}

export function countFiles(code) {
  return Number(statements.countFiles.get(code)?.count || 0);
}

export function findFile(code, fileId) {
  return statements.findFile.get(fileId, code);
}

export function findExpiredTransferCodes() {
  return statements.findExpired.all(new Date().toISOString()).map((row) => row.code);
}

export function listTransferObjectKeys(code) {
  return statements.listFileObjects.all(code).map((row) => row.object_key);
}

export function deleteTransfer(code) {
  statements.deleteTransfer.run(code);
}
