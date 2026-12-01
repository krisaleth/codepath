import { Queue, createNodeRedisClient } from 'bullmq';
import { createClient } from 'redis';
import { env } from '../../config/env.js';

export type GradingJob = { key: string; attempt: number };
export const queueName = 'python-submissions';
export const queuePrefix = `codepath:grading:${env.FIREBASE_PROJECT_ID}`;
export const gradingEnabled = Boolean(env.REDIS_URL && env.sandbox);

let lastConnectionError = 0;
export function reportGradingConnectionError() {
  const now = Date.now();
  if (now - lastConnectionError < 30_000) return;
  lastConnectionError = now;
  console.error('[grading] Redis connection unavailable');
}

export function gradingRedis(producer: boolean) {
  const redis = createClient({
    url: env.REDIS_URL,
    socket: { connectTimeout: 2500, ...(producer ? { reconnectStrategy: false } : {}) },
    ...(producer ? { disableOfflineQueue: true, commandOptions: { timeout: 3000, rejectInFlight: true } } : {}),
  });
  redis.on('error', reportGradingConnectionError);
  return redis;
}

async function openQueue() {
  const redis = gradingRedis(true);
  try {
    await redis.connect();
    const queue = new Queue<GradingJob>(queueName, {
      prefix: queuePrefix,
      connection: createNodeRedisClient(redis),
      defaultJobOptions: {
        removeOnComplete: { age: 3600, count: 1000 },
        removeOnFail: { age: 86400, count: 1000 },
      },
    });
    queue.on('error', reportGradingConnectionError);
    return { queue, redis };
  } catch (error) {
    if (redis.isOpen) redis.destroy();
    throw error;
  }
}

let producer: ReturnType<typeof openQueue> | undefined;

export async function enqueueGrading(job: GradingJob) {
  if (!gradingEnabled) return;
  const opening = producer ??= openQueue();
  try {
    const { queue } = await opening;
    await queue.add('grade', job, { jobId: `${job.key}-${job.attempt}` });
  } catch (error) {
    const current = await opening.catch(() => undefined);
    if (producer === opening && !current?.redis.isOpen) {
      producer = undefined;
      await current?.queue.close().catch(() => undefined);
    }
    throw error;
  }
}

export async function closeGradingQueue() {
  const current = await producer?.catch(() => undefined);
  producer = undefined;
  if (!current) return;
  try {
    await current.queue.close();
  } finally {
    if (current.redis.isOpen) current.redis.destroy();
  }
}
