import { createApp } from './app.js';
import { assertServerConfig, env } from './config/env.js';
import { checkDatabase, closeDatabase, pool } from './config/db.js';
import { createPaymentService } from './payments/paymentService.js';
import { createRazorpayGateway } from './payments/razorpayGateway.js';

assertServerConfig();
try {
  await checkDatabase();
} catch (error) {
  console.error('Cannot connect to PostgreSQL:', error.message);
  process.exit(1);
}

const paymentGateway = createRazorpayGateway({
  keyId: env.razorpayKeyId,
  keySecret: env.razorpayKeySecret,
  webhookSecret: env.razorpayWebhookSecret,
});
const paymentService = createPaymentService(pool, paymentGateway);
const app = createApp({ paymentGateway });
const server = app.listen(env.port, '0.0.0.0', () => {
  console.log(`SK Organics API listening on port ${env.port}`);
});

async function runPaymentMaintenance() {
  try {
    await paymentService.expireReservations();
  } catch (error) {
    console.error('Payment reservation maintenance failed:', error.code || 'DATABASE_ERROR');
  }
}
const paymentMaintenanceTimer = setInterval(runPaymentMaintenance, 60_000);
paymentMaintenanceTimer.unref();
void runPaymentMaintenance();

let shuttingDown = false;
async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  clearInterval(paymentMaintenanceTimer);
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
