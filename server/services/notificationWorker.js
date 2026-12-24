import { enqueueFeeReminders } from './feeReminderScheduler.js';
import { processNotificationQueue } from './notificationProviders.js';

let timer;
let running = false;
let lastReminderDay = '';

function reminderHourUtc() {
  const hour = Number(process.env.FEE_REMINDER_HOUR_UTC || 3);
  if (!Number.isInteger(hour) || hour < 0 || hour > 23) {
    const error = new Error('FEE_REMINDER_HOUR_UTC must be an integer from 0 to 23');
    error.code = 'invalid_fee_reminder_hour';
    throw error;
  }
  return hour;
}

async function runWorkerCycle() {
  if (running) return;
  running = true;
  try {
    await processNotificationQueue();
    const now = new Date();
    const hour = reminderHourUtc();
    const day = now.toISOString().slice(0, 10);
    if (now.getUTCHours() === hour && lastReminderDay !== day) {
      await enqueueFeeReminders(now);
      lastReminderDay = day;
    }
  } catch (error) {
    console.error('Notification worker cycle failed', {
      errorCode: String(error.code || error.name || 'unknown').slice(0, 40),
    });
  } finally {
    running = false;
  }
}

export function startNotificationWorker() {
  if (timer) return () => stopNotificationWorker();
  reminderHourUtc();
  timer = setInterval(runWorkerCycle, 30000);
  timer.unref();
  void runWorkerCycle();
  return () => stopNotificationWorker();
}

export function stopNotificationWorker() {
  if (timer) clearInterval(timer);
  timer = undefined;
}
