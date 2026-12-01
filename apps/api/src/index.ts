import { app } from './app.js';
import { env } from './config/env.js';
import { startGradingWorker } from './modules/grading/grading-worker.js';
import { closeRateLimitStore } from './middlewares/rateLimiter.js';
import { recoverAssessments } from './modules/learning/assessment-attempts.js';
import { startVideoEncodes } from './modules/instructor/lesson-hls.js';

const server = app.listen(env.PORT, env.API_BIND_HOST, () => {
  console.log(`[API] Server listening on ${env.API_BIND_HOST} port ${env.PORT} in ${env.NODE_ENV} mode`);
});

const stopGrading = startGradingWorker();
const stopVideoEncodes = startVideoEncodes();
let recoveringAssessments: Promise<void> | undefined;
function checkAssessmentDeadlines() {
  recoveringAssessments ??= recoverAssessments().catch(() => console.error('[assessment] Recovery scan unavailable'))
    .finally(() => { recoveringAssessments = undefined; });
}
checkAssessmentDeadlines();
const assessmentTimer = setInterval(checkAssessmentDeadlines, env.SCHEDULER_INTERVAL_SECONDS * 1000).unref();
const shutdown = () => {
  clearInterval(assessmentTimer);
  server.close(() => {
    closeRateLimitStore();
    void Promise.all([stopGrading?.(), stopVideoEncodes?.(), recoveringAssessments])
      .then(() => process.exit(0), () => process.exit(1));
  });
};
process.once('SIGTERM', shutdown);
process.once('SIGINT', shutdown);

export default server;
