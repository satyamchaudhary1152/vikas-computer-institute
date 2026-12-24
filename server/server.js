import 'dotenv/config';
import app from './app.js';
import { connectDatabase } from './config/db.js';
import { closeNotificationStreams } from './services/notificationStream.js';
import { startNotificationWorker, stopNotificationWorker } from './services/notificationWorker.js';
import mongoose from 'mongoose';

const requiredSecrets = [process.env.JWT_ACCESS_SECRET, process.env.JWT_REFRESH_SECRET];
if (requiredSecrets.some((secret) => !secret || secret.length < 32)) {
  throw new Error('JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must each be at least 32 characters');
}
if (requiredSecrets[0] === requiredSecrets[1]) {
  throw new Error('JWT access and refresh secrets must be different');
}

const port = Number(process.env.PORT || 4000);
await connectDatabase();
startNotificationWorker();
const server = app.listen(port, () => {
  console.info(`Vikas Computer Institute API listening on port ${port}`);
});

let shuttingDown = false;
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    if (shuttingDown) return;
    shuttingDown = true;
    stopNotificationWorker();
    closeNotificationStreams();
    server.close(async () => {
      await mongoose.disconnect();
      process.exit(0);
    });
  });
}
