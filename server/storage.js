import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { config } from './config.js';

function runCli(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(config.oss.cliPath, ['--profile', config.oss.profile, 'oss', ...args], {
      windowsHide: true,
      shell: false,
    });
    let stdout = '';
    let stderr = '';

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) {
        resolve(stdout.trim());
      } else {
        reject(new Error(stderr.trim() || stdout.trim() || `Aliyun CLI exited with code ${code}`));
      }
    });
  });
}

function ossUrl(objectKey) {
  return `oss://${config.oss.bucket}/${objectKey}`;
}

class LocalStorageDriver {
  resolvePath(objectKey) {
    const destination = path.resolve(config.localStoragePath, ...objectKey.split('/'));
    const relative = path.relative(config.localStoragePath, destination);
    if (relative.startsWith('..') || path.isAbsolute(relative)) {
      throw new Error('Invalid local object key');
    }
    return destination;
  }

  async put(localPath, objectKey) {
    const destination = this.resolvePath(objectKey);
    await fs.mkdir(path.dirname(destination), { recursive: true });
    await fs.copyFile(localPath, destination);
  }

  async delete(objectKey) {
    const destination = this.resolvePath(objectKey);
    await fs.rm(destination, { force: true });
  }

  async getDownloadUrl(objectKey) {
    return `/api/local-files/${encodeURIComponent(objectKey)}`;
  }

  getLocalPath(objectKey) {
    return this.resolvePath(objectKey);
  }
}

class OssCliStorageDriver {
  async put(localPath, objectKey) {
    await runCli([
      'cp',
      localPath,
      ossUrl(objectKey),
      '--force',
      '--endpoint',
      config.oss.endpoint,
    ]);
  }

  async delete(objectKey) {
    await runCli([
      'rm',
      ossUrl(objectKey),
      '--force',
      '--endpoint',
      config.oss.endpoint,
    ]);
  }

  async getDownloadUrl(objectKey) {
    const output = await runCli([
      'sign',
      ossUrl(objectKey),
      '--timeout',
      String(config.downloadUrlTtlSeconds),
      '--endpoint',
      config.oss.endpoint,
    ]);
    const match = output.match(/https?:\/\/\S+/);
    if (!match) throw new Error('Aliyun CLI did not return a signed URL');
    return match[0];
  }
}

export const storage = config.storageDriver === 'oss-cli'
  ? new OssCliStorageDriver()
  : new LocalStorageDriver();
