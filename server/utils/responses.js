export function sendData(res, data, status = 200, meta) {
  res.status(status).json({ success: true, data, ...(meta ? { meta } : {}) });
}

export function getPagination(query) {
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(query.limit, 10) || 20));
  return { page, limit, skip: (page - 1) * limit };
}
