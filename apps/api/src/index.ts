import { app } from './app.js';
import { env } from './config/env.js';

const server = app.listen(env.PORT, () => {
  console.log(`[API] Server listening on port ${env.PORT} in ${env.NODE_ENV} mode`);
});

export default server;
