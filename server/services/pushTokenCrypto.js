import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

function encryptionKey() {
  const encoded = process.env.PUSH_TOKEN_ENCRYPTION_KEY || '';
  const key = Buffer.from(encoded, 'base64');
  if (key.length !== 32) throw new Error('PUSH_TOKEN_ENCRYPTION_KEY must be a base64-encoded 32-byte key');
  return key;
}

export function hashPushToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

export function encryptPushToken(token) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const encryptedToken = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
  return {
    encryptedToken: encryptedToken.toString('base64'),
    iv: iv.toString('base64'),
    authTag: cipher.getAuthTag().toString('base64'),
  };
}

export function decryptPushToken(device) {
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), Buffer.from(device.iv, 'base64'));
  decipher.setAuthTag(Buffer.from(device.authTag, 'base64'));
  return Buffer.concat([
    decipher.update(Buffer.from(device.encryptedToken, 'base64')),
    decipher.final(),
  ]).toString('utf8');
}
