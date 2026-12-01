import { S3Client } from '@aws-sdk/client-s3';
import type { env } from '../config/env.js';

export type R2StorageConfig = NonNullable<typeof env.r2>;

export function createR2Client({ endpoint, credentials }: R2StorageConfig): S3Client {
  return new S3Client({
    endpoint,
    credentials,
    region: 'auto',
    forcePathStyle: true,
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
  });
}
