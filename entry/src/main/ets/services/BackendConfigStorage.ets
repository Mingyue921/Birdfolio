import fs from '@ohos.file.fs';
import { SafeLogger } from './SafeLogger';

const FILE_NAME = 'birdfolio-backend-url.txt';
const DEFAULT_URL = 'http://127.0.0.1:8787';

export class BackendConfigStorage {
  /** The host-side endpoint exposed through an HDC reverse port. */
  static localUrl(): string { return DEFAULT_URL; }

  static normalize(value: string): string {
    const cleaned = value.trim().replace(/\/+$/, '');
    if (!cleaned.startsWith('http://') && !cleaned.startsWith('https://')) return '';
    return cleaned;
  }

  static async load(storageDir: string): Promise<string> {
    try {
      if (storageDir.length === 0) throw new Error('STORAGE_DIR_MISSING');
      const value = fs.readTextSync(storageDir + '/' + FILE_NAME);
      SafeLogger.info('BirdfolioBackendStorage', 'load_succeeded');
      return BackendConfigStorage.normalize(value).length > 0 ? BackendConfigStorage.normalize(value) : DEFAULT_URL;
    } catch (_error) {
      SafeLogger.info('BirdfolioBackendStorage', 'load_default');
      return DEFAULT_URL;
    }
  }

  static async save(storageDir: string, value: string): Promise<boolean> {
    const normalized = BackendConfigStorage.normalize(value);
    if (normalized.length === 0 || storageDir.length === 0) return false;
    let file: fs.File | undefined = undefined;
    try {
      file = fs.openSync(storageDir + '/' + FILE_NAME,
        fs.OpenMode.CREATE | fs.OpenMode.READ_WRITE | fs.OpenMode.TRUNC);
      fs.writeSync(file.fd, normalized);
      SafeLogger.info('BirdfolioBackendStorage', 'save_succeeded');
      return true;
    } catch (_error) {
      SafeLogger.error('BirdfolioBackendStorage', 'save_failed');
      return false;
    } finally {
      if (file !== undefined) {
        try { fs.closeSync(file.fd); } catch (_closeError) {}
      }
    }
  }
}
