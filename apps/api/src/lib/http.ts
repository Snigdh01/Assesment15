import type { NextFunction, Request, Response } from "express";
import type { ZodType } from "zod";

export function ok(res: Response, data: unknown, status = 200, meta?: unknown) {
  res.status(status).json(meta === undefined ? { data } : { data, meta });
}

export function validate<T>(schema: ZodType<T>, value: unknown): T {
  return schema.parse(value);
}

export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>
) {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

export function parsePagination(query: Record<string, unknown>) {
  const page = Math.max(1, Number(query.page ?? 1) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(query.pageSize ?? 25) || 25));
  return { page, pageSize, offset: (page - 1) * pageSize };
}

export function pageMeta(total: number, page: number, pageSize: number) {
  return { total, page, pageSize, pageCount: Math.max(1, Math.ceil(total / pageSize)) };
}
