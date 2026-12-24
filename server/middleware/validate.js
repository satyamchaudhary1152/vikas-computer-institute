import { AppError } from '../utils/AppError.js';

export function validateBody(schema) {
  return (req, _res, next) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      return next(new AppError(400, 'Invalid request data', result.error.flatten()));
    }
    req.body = result.data;
    return next();
  };
}
