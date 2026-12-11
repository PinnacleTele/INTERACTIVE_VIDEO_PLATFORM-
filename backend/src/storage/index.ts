import { config } from '../lib/config';
import { LocalStorageProvider } from './LocalStorageProvider';
import { S3StorageProvider } from './S3StorageProvider';
import { BlobStorageProvider } from './BlobStorageProvider';
import { StorageProvider } from './StorageProvider';

function createStorage(): StorageProvider {
  switch (config.storageDriver) {
    case 'local':
      return new LocalStorageProvider(config.storageDir, config.publicBaseUrl, config.cdnBaseUrl);
    case 's3':
      return new S3StorageProvider(config.s3, config.publicBaseUrl, config.cdnBaseUrl);
    case 'blob':
      return new BlobStorageProvider(config.blobToken, config.cdnBaseUrl);
    default:
      throw new Error(`Unknown storage driver ${config.storageDriver}`);
  }
}

export const storage = createStorage();
export * from './StorageProvider';
