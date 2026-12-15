import { Request, Response, NextFunction } from "express";
import { RateLimiterRedis, RateLimiterMemory, RateLimiterRes } from "rate-limiter-flexible";
import redis from "../config/redis";
import { logger, sanitizeLogValue } from "../utils/logger";
import { getAuditContext, logSecurityEvent } from "../utils/auditLogger";

const isTestEnv = process.env.NODE_ENV === "test";

function setHeaders(res: Response, rlRes: RateLimiterRes, limit: number) {
    res.setHeader("RateLimit-Limit", limit);
    res.setHeader("RateLimit-Remaining", rlRes.remainingPoints);
    res.setHeader("RateLimit-Reset", Math.ceil(rlRes.msBeforeNext / 1000));
}

const API_LIMIT = 300;
const apiCore = new RateLimiterRedis({
    storeClient: redis,
    keyPrefix: "rl:general",
    points: API_LIMIT,
    duration: 5 * 60, // 5m
    insuranceLimiter: new RateLimiterMemory({
        points: API_LIMIT,
        duration: 5 * 60,
    }),
});

export const apiLimiter = async (req: Request, res: Response, next: NextFunction) => {
    if (isTestEnv) return next();

    try {
        const key = req.ip || "unknown";
        const rlRes = await apiCore.consume(key);
        setHeaders(res, rlRes, API_LIMIT);
        next();
    } catch (err) {
        if (err instanceof RateLimiterRes) {
            const retryAfter = Math.ceil(err.msBeforeNext / 1000) || 1;
            res.setHeader("Retry-After", retryAfter);
            setHeaders(res, err, API_LIMIT);

            logSecurityEvent({
                event: "RATE_LIMIT_EXCEEDED",
                severity: "MEDIUM",
                ...getAuditContext(req),
                metadata: { limiter: "general", retryAfter },
            });

            return res.status(429).json({
                status: "fail",
                message: "Too many requests, please slow down.",
            });
        }
        next();
    }
};

const REFRESH_LIMIT = 30;
const refreshCore = new RateLimiterRedis({
    storeClient: redis,
    keyPrefix: "rl:refresh",
    points: REFRESH_LIMIT,
    duration: 15 * 60,
    insuranceLimiter: new RateLimiterMemory({
        points: REFRESH_LIMIT,
        duration: 15 * 60,
    }),
});

export const refreshLimiter = async (req: Request, res: Response, next: NextFunction) => {
    if (isTestEnv) return next();

    try {
        const rlRes = await refreshCore.consume(req.ip || "unknown");
        setHeaders(res, rlRes, REFRESH_LIMIT);
        next();
    } catch (err) {
        if (err instanceof RateLimiterRes) {
            const retryAfter = Math.ceil(err.msBeforeNext / 1000) || 1;
            res.setHeader("Retry-After", retryAfter);

            logSecurityEvent({
                event: "RATE_LIMIT_EXCEEDED",
                severity: "MEDIUM",
                ...getAuditContext(req),
                metadata: { limiter: "refresh", retryAfter },
            });

            return res.status(429).json({
                status: "fail",
                message: "Too many refresh attempts. Please try again later.",
            });
        }
        next();
    }
};

const AUTH_LIMIT = 5;
const authCore = new RateLimiterRedis({
    storeClient: redis,
    keyPrefix: "rl:auth",
    points: AUTH_LIMIT,
    duration: 15 * 60,
    blockDuration: 15 * 60,
    insuranceLimiter: new RateLimiterMemory({
        points: AUTH_LIMIT,
        duration: 15 * 60,
    }),
});

export const authLimiter = async (req: Request, res: Response, next: NextFunction) => {
    if (isTestEnv) return next();

    try {
        const rlRes = await authCore.consume(req.ip || "unknown");
        setHeaders(res, rlRes, AUTH_LIMIT);
        next();
    } catch (err) {
        if (err instanceof RateLimiterRes) {
            const retryAfter = Math.ceil(err.msBeforeNext / 1000) || 1;
            res.setHeader("Retry-After", retryAfter);

            logSecurityEvent({
                event: "RATE_LIMIT_EXCEEDED",
                severity: "HIGH",
                ...getAuditContext(req),
                metadata: { limiter: "auth", retryAfter },
            });

            return res.status(429).json({
                status: "fail",
                message: "Too many attempts. Please try again after 15 minutes.",
            });
        }
        next();
    }
};

export const loginIpEmailLimiter = new RateLimiterRedis({
    storeClient: redis,
    keyPrefix: "rl:login_ip_email",
    points: 5,
    duration: 15 * 60,
    blockDuration: 15 * 60,
});

export const loginEmailBotnetLimiter = new RateLimiterRedis({
    storeClient: redis,
    keyPrefix: "rl:login_email",
    points: 15,
    duration: 30 * 60,
    blockDuration: 30 * 60,
});

export const loginRateLimitGuard = async (
    req: Request,
    res: Response,
    next: NextFunction
) => {
    if (isTestEnv) return next();

    const ip = req.ip || "unknown";
    const email =
        typeof req.body?.email === "string" ? req.body.email.toLowerCase().trim() : "";
    const ipEmailKey = `${ip}:${email}`;

    try {
        const [ipEmailRes, emailRes] = await Promise.all([
            loginIpEmailLimiter.get(ipEmailKey),
            email ? loginEmailBotnetLimiter.get(email) : Promise.resolve(null),
        ]);

        let retryAfter = 0;
        if (ipEmailRes && ipEmailRes.consumedPoints >= 5) {
            retryAfter = Math.ceil(ipEmailRes.msBeforeNext / 1000);
        } else if (emailRes && emailRes.consumedPoints >= 15) {
            retryAfter = Math.ceil(emailRes.msBeforeNext / 1000);
        }

        if (retryAfter > 0) {
            res.setHeader("Retry-After", retryAfter);

            logSecurityEvent({
                event: "RATE_LIMIT_EXCEEDED",
                severity: "HIGH",
                ...getAuditContext(req),
                reason: "Login brute-force protection triggered",
                metadata: { limiter: "login_guard", retryAfter },
            });

            return res.status(429).json({
                status: "fail",
                message: "Too many failed login attempts. Please try again later.",
            });
        }

        res.locals.loginLimitKeys = { ipEmailKey, email };
        next();
    } catch (err: any) {
        logger.error(
            { requestId: req.requestId, errMessage: sanitizeLogValue(err?.message) },
            "Login RateLimiter Redis Error"
        );
        next();
    }
};