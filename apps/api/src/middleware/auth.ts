import type { NextFunction, Response } from "express";
import { verifyAccessToken, type Role } from "../lib/auth.js";
import { forbidden, unauthorized } from "../lib/errors.js";
import type { RequestWithContext } from "./requestContext.js";

export function authenticate(req: RequestWithContext, _res: Response, next: NextFunction) {
  const header = req.header("authorization") ?? "";
  const [scheme, token] = header.split(" ");
  if (scheme !== "Bearer" || !token) return next(unauthorized());
  try {
    const payload = verifyAccessToken(token);
    req.actor = {
      id: payload.sub,
      email: payload.email,
      role: payload.role,
      name: payload.name
    };
    next();
  } catch {
    next(unauthorized("Access token is invalid or expired"));
  }
}

export function authorize(...roles: Role[]) {
  return (req: RequestWithContext, _res: Response, next: NextFunction) => {
    if (!req.actor) return next(unauthorized());
    if (!roles.includes(req.actor.role)) return next(forbidden());
    next();
  };
}
