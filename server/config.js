import 'dotenv/config';
import path from 'node:path';

function numberFromEnv(name, fallback) {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

export const config = {
  port: numberFromEnv('PORT', 8787),
  appOrigin: process.env.APP_ORIGIN || 'http://localhost:5173',
  storageDriver: process.env.STORAGE_DRIVER || 'local',
  localStoragePath: path.resolve(process.env.LOCAL_STORAGE_PATH || './data/objects'),
  databasePath: path.resolve(process.env.DATABASE_PATH || './data/fileyao.sqlite'),
  uploadPath: path.resolve(process.env.UPLOAD_PATH || './uploads'),
  maxFileSizeBytes: numberFromEnv('MAX_FILE_SIZE_MB', 1024) * 1024 * 1024,
  maxFilesPerTransfer: numberFromEnv('MAX_FILES_PER_TRANSFER', 20),
  defaultExpiryHours: numberFromEnv('DEFAULT_EXPIRY_HOURS', 24),
  maxExpiryHours: numberFromEnv('MAX_EXPIRY_HOURS', 72),
  downloadUrlTtlSeconds: numberFromEnv('DOWNLOAD_URL_TTL_SECONDS', 300),
  oss: {
    bucket: process.env.OSS_BUCKET || '',
    endpoint: process.env.OSS_ENDPOINT || 'oss-cn-hangzhou.aliyuncs.com',
    profile: process.env.ALIYUN_PROFILE || 'default',
    cliPath: process.env.ALIYUN_CLI_PATH || 'aliyun',
  },
};

export function validateConfig() {
  if (config.storageDriver === 'oss-cli' && !config.oss.bucket) {
    throw new Error('OSS_BUCKET is required when STORAGE_DRIVER=oss-cli');
  }
}
