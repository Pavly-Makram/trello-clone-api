import { Request, Response, NextFunction } from "express";
import jwt, { JwtPayload } from "jsonwebtoken";
import prisma from "../config/prisma";
import { ENV } from "../config/env";
import redis from "../config/redis";
import { logger, sanitizeLogValue } from "../utils/logger";
import { getAuditContext, logSecurityEvent } from "../utils/auditLogger";

export interface UserPayload extends JwtPayload {
    id: number;
    email: string;
}

declare global {
    namespace Express {
        interface Request {
            user?: UserPayload;
        }
    }
}

export async function verifyToken(req: Request, res: Response, next: NextFunction) {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
        return res.status(401).json({ message: "Access denied. No token provided." });
    }

    const token = authHeader.split(" ")[1];

    let decoded: UserPayload;
    try {
        decoded = jwt.verify(token, ENV.JWT_SECRET, {
            algorithms: ["HS256"],
            issuer: ENV.JWT_ISSUER,
            audience: ENV.JWT_AUDIENCE,
        }) as UserPayload;
    } catch (error) {
        logSecurityEvent({
            event: "TOKEN_INVALID_REJECTED",
            severity: "MEDIUM",
            ...getAuditContext(req),
            reason: "Invalid or expired JWT",
        });
        return res.status(401).json({ message: "Invalid or expired token." });
    }

    try {
        if (decoded.jti) {
            const isBlacklisted = await redis.get(`bl:${decoded.jti}`);
            if (isBlacklisted) {
                logSecurityEvent({
                    event: "TOKEN_BLACKLISTED_REJECTED",
                    severity: "HIGH",
                    ...getAuditContext(req),
                    userId: decoded.id,
                    reason: "Blacklisted JWT presented after logout",
                });
                return res
                    .status(401)
                    .json({ message: "Token has been revoked. Please login again." });
            }
        }

        const revokedAt = await redis.get(`user_revoked_at:${decoded.id}`);
        if (revokedAt && decoded.iat && decoded.iat < Number(revokedAt)) {
            logSecurityEvent({
                event: "SESSION_INVALIDATED_REJECTED",
                severity: "MEDIUM",
                ...getAuditContext(req),
                userId: decoded.id,
                reason: "JWT issued before password reset or account deletion",
            });
            return res
                .status(401)
                .json({ message: "Session invalidated. Please login again." });
        }

        req.user = decoded;
        next();
    } catch (error: any) {
        logger.error(
            { requestId: req.requestId, errMessage: sanitizeLogValue(error?.message) },
            "Redis error in verifyToken"
        );
        return res.status(500).json({ message: "Internal server error verifying session." });
    }
}

export function verifySameUser(req: Request, res: Response, next: NextFunction) {
    verifyToken(req, res, () => {
        if (req.user && req.user.id === Number(req.params.id)) {
            next();
        } else {
            return res
                .status(403)
                .json({ message: "You are not authorized to perform this action!" });
        }
    });
}

export function checkUserExists(req: Request, res: Response, next: NextFunction) {
    verifyToken(req, res, async () => {
        const user = await prisma.user.findUnique({
            where: { id: req.user!.id },
        });
        if (user) {
            next();
        } else {
            return res.status(404).json({ message: "User Not Found" });
        }
    });
}