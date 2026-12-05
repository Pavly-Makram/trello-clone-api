import { Socket } from "socket.io";
import jwt from "jsonwebtoken";
import { UserPayload } from "../middlewares/verifyToken";
import { ENV } from "../config/env";
import redis from "../config/redis";

export interface AuthenticatedSocket extends Socket {
  user?: UserPayload;
}

export const socketAuthMiddleware = async (
  socket: AuthenticatedSocket,
  next: (err?: Error) => void
) => {
  try {
    const tokenHeader =
      socket.handshake.auth?.token || socket.handshake.headers?.authorization;

    if (!tokenHeader || typeof tokenHeader !== "string") {
      return next(new Error("Authentication error: No token provided"));
    }

    const token = tokenHeader.startsWith("Bearer ")
      ? tokenHeader.split(" ")[1]
      : tokenHeader;

    let decoded: UserPayload;
    try {
      decoded = jwt.verify(token, ENV.JWT_SECRET, {
        algorithms: ["HS256"],
        issuer: ENV.JWT_ISSUER,
        audience: ENV.JWT_AUDIENCE,
      }) as UserPayload;
    } catch {
      return next(new Error("Authentication error: Invalid or expired token"));
    }

    if (decoded.jti) {
      const isBlacklisted = await redis.get(`bl:${decoded.jti}`);
      if (isBlacklisted) {
        return next(new Error("Authentication error: Token has been revoked"));
      }
    }

    const revokedAt = await redis.get(`user_revoked_at:${decoded.id}`);
    if (revokedAt && decoded.iat && decoded.iat < Number(revokedAt)) {
      return next(new Error("Authentication error: Session invalidated"));
    }

    socket.user = decoded;
    next();
  } catch (error) {
    console.error("Socket auth error:", error);
    return next(new Error("Authentication error: Server verifying session"));
  }
};