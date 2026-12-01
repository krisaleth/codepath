import express, { Express } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { env } from './config/env.js';
import { errorHandler } from './errors/errorHandler.js';
import { authRouter } from './modules/auth/auth.routes.js';
import { instructorRouter } from './modules/instructor/instructor.routes.js';
import { adminRouter } from './modules/admin/admin.routes.js';
import { learningRouter, publicCourseRouter } from './modules/learning/learning.routes.js';
import { openapi } from './openapi.js';

export const app: Express = express();

if (env.TRUSTED_PROXY) {
  app.set('trust proxy', env.TRUSTED_PROXY);
}

// Security headers (NFR-06)
app.use(helmet());

// CORS configuration (NFR-06)
app.use(
  cors({
    origin: env.corsOrigins,
    credentials: true,
  })
);

// Parsers
app.use(cookieParser());

// Healthcheck
app.get('/health', (_req, res) => {
  res.status(200).json({ status: 'ok', timestamp: new Date().toISOString() });
});
app.get('/api/docs', (_req, res) => { res.json(openapi); });

// Auth Routes (UC-01 & UC-02)
app.use('/api/v1/auth', express.json(), authRouter);
app.use('/api/v1/instructor', instructorRouter);
app.use('/api/v1/admin', adminRouter);
app.use('/api/v1/courses', publicCourseRouter);
app.use('/api/v1/learning', learningRouter);

// Central error handler (NFR-15)
app.use(errorHandler);
