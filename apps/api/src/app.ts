import express, { Express } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { env } from './config/env.js';
import { errorHandler } from './errors/errorHandler.js';

export const app: Express = express();

// Security headers (NFR-06)
app.use(helmet());

// CORS configuration (NFR-06)
app.use(
  cors({
    origin: env.CORS_ORIGIN,
    credentials: true,
  })
);

// Parsers
app.use(express.json());
app.use(cookieParser());

// Healthcheck
app.get('/health', (_req, res) => {
  res.status(200).json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Routes will be registered here (Task 4)

// Central error handler (NFR-15)
app.use(errorHandler);
