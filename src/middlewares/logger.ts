import crypto from "crypto";
import { Request, Response, NextFunction } from "express";
import { logger, sanitizeLogValue } from "../utils/logger";

declare global {
    namespace Express {
        interface Request {
            requestId?: string;
        }
    }
}

const httpLogger = (req: Request, res: Response, next: NextFunction): void => {
    const startTime = process.hrtime.bigint();
    const requestId = crypto.randomUUID();

    req.requestId = requestId;
    res.setHeader("X-Request-Id", requestId);

    res.on("finish", () => {
        const durationMs = Number(process.hrtime.bigint() - startTime) / 1_000_000;
        const statusCode = res.statusCode;

        const logData = {
            requestId,
            method: sanitizeLogValue(req.method, 16),
            path: sanitizeLogValue(req.path, 200),
            statusCode,
            durationMs: Number(durationMs.toFixed(2)),
            ip: sanitizeLogValue(req.ip || "unknown", 64),
            userId: req.user?.id ?? null, 
            userAgent: sanitizeLogValue(req.get("user-agent"), 150),
        };

        if (statusCode >= 500) {
            logger.error(logData, "HTTP Request Failed");
        } else if (statusCode >= 400) {
            logger.warn(logData, "HTTP Request Rejected");
        } else {
            logger.info(logData, "HTTP Request Completed");
        }
    });

    next();
};

export default httpLogger;