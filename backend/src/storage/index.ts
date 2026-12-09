import { config } from '../lib/config';
import { LocalStorageProvider } from './LocalStorageProvider';
import { StorageProvider } from './StorageProvider';

function createStorage(): StorageProvider {
  switch (config.storageDriver) {
    case 'local':
      return new LocalStorageProvider(config.storageDir, config.publicBaseUrl);
    case 's3':
      // Plug an S3StorageProvider implementing StorageProvider here (e.g. with @aws-sdk/client-s3).
      throw new Error('S3 storage driver not implemented yet; set STORAGE_DRIVER=local');
    default:
      throw new Error(`Unknown storage driver ${config.storageDriver}`);
  }
}

export const storage = createStorage();
export * from './StorageProvider';
