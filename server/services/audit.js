import AuditLog from '../models/AuditLog.js';

export async function audit(req, action, targetType, targetId, metadata = {}) {
  await AuditLog.create({
    actorId: req.user._id,
    action,
    targetType,
    targetId,
    metadata,
    ipAddress: req.ip,
  });
}
