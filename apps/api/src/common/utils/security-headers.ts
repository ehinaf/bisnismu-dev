import type { NextFunction, Request, Response } from "express";

/**
 * Header keamanan dasar untuk API & berkas unggahan. HSTS diurus terminator
 * HTTPS di depan (Cloudflare Tunnel / Tailscale).
 */
export function securityHeaders(_req: Request, res: Response, next: NextFunction) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  next();
}
