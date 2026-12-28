import { createApp } from './app.js';
import { assertServerConfig, env } from './config/env.js';
import { checkDatabase, closeDatabase } from './config/db.js';

assertServerConfig();
try {
  await checkDatabase();
} catch (error) {
  console.error('Cannot connect to PostgreSQL:', error.message);
  process.exit(1);
}

const app = createApp();
const server = app.listen(env.port, '0.0.0.0', () => {
  console.log(`SK Organics API listening on port ${env.port}`);
});

let shuttingDown = false;
async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`Received ${signal}; closing HTTP and PostgreSQL connections.`);
  server.close(async (error) => {
    if (error) console.error('HTTP server shutdown failed:', error.message);
    try {
      await closeDatabase();
      process.exit(error ? 1 : 0);
    } catch (closeError) {
      console.error('PostgreSQL pool shutdown failed:', closeError.message);
      process.exit(1);
    }
  });
}

process.once('SIGINT', () => shutdown('SIGINT'));
process.once('SIGTERM', () => shutdown('SIGTERM'));
