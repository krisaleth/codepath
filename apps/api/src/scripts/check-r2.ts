import { randomUUID } from 'node:crypto';
import { DeleteObjectCommand, GetObjectCommand, ListObjectsV2Command, PutObjectCommand, S3ServiceException } from '@aws-sdk/client-s3';
import type { S3Client } from '@aws-sdk/client-s3';
import { env } from '../config/env.js';
import { createR2Client } from '../storage/r2.js';

async function checkWrite(client: S3Client, bucket: string): Promise<void> {
  const Key = `codepath-healthcheck/${randomUUID()}.txt`;
  const object = { Bucket: bucket, Key };
  const payload = `CodePath R2 check ${randomUUID()}`;

  try {
    await client.send(new PutObjectCommand({ ...object, Body: payload, ContentType: 'text/plain' }), {
      abortSignal: AbortSignal.timeout(10_000),
    });
    const downloaded = await client.send(new GetObjectCommand(object), { abortSignal: AbortSignal.timeout(10_000) });
    if (await downloaded.Body?.transformToString() !== payload) {
      throw new Error('Dữ liệu đọc lại khác với dữ liệu đã tải lên.');
    }
  } finally {
    try {
      await client.send(new DeleteObjectCommand(object), { abortSignal: AbortSignal.timeout(10_000) });
    } catch (error) {
      console.error(`Chưa dọn được tệp kiểm tra ${Key}.`);
      throw error;
    }
  }
}

const args = process.argv.slice(2);
const write = args.length === 1 && args[0] === '--write';
if (args.length && !write) {
  console.error('Cách dùng: node dist/scripts/check-r2.js [--write]');
  process.exitCode = 1;
} else if (!env.r2) {
  console.error('Chưa có cấu hình Cloudflare R2. Điền secrets/r2.env và khởi tạo lại container API.');
  process.exitCode = 1;
} else {
  const client = createR2Client(env.r2);
  try {
    await client.send(new ListObjectsV2Command({ Bucket: env.r2.bucket, MaxKeys: 1, Prefix: 'codepath-healthcheck/' }), {
      abortSignal: AbortSignal.timeout(10_000),
    });
    if (write) await checkWrite(client, env.r2.bucket);
    console.log(write ? 'R2 đã ghi, đọc và dọn tệp kiểm tra.' : 'Kết nối và quyền đọc bucket R2 đã được xác nhận.');
  } catch (error) {
    if (error instanceof S3ServiceException && error.$metadata.httpStatusCode) {
      console.error(`R2 trả về HTTP ${error.$metadata.httpStatusCode}. Kiểm tra endpoint, tên bucket và quyền của khóa R2.`);
    } else {
      console.error('Không xác nhận được kết nối hoặc dữ liệu kiểm tra R2. Kiểm tra mạng và cấu hình bucket.');
    }
    process.exitCode = 1;
  } finally {
    client.destroy();
  }
}
