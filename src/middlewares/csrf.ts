import crypto from "crypto";
import { Request, Response, NextFunction } from "express";
import { ENV } from "../config/env";
import { HttpError } from "../utils/HttpError";
import { getAuditContext, logSecurityEvent } from "../utils/auditLogger";

export const CSRF_COOKIE_NAME = "csrfToken";
export const CSRF_HEADER_NAME = "x-csrf-token";

const getCsrfSecret = () => `csrf-hmac:${ENV.JWT_SECRET}`;

const signToken = (rawToken: string): string => {
    const signature = crypto
        .createHmac("sha256", getCsrfSecret())
        .update(rawToken)
        .digest("hex");
    return `${rawToken}.${signature}`;
};

const verifySignedToken = (token: string): boolean => {
    const parts = token.split(".");
    if (parts.length !== 2) return false;

    const [rawToken, providedSig] = parts;
    if (!rawToken || !providedSig) return false;

    const expectedSig = crypto
        .createHmac("sha256", getCsrfSecret())
        .update(rawToken)
        .digest("hex");

    const providedBuf = Buffer.from(providedSig, "utf8");
    const expectedBuf = Buffer.from(expectedSig, "utf8");

    if (providedBuf.length !== expectedBuf.length) return false;
    return crypto.timingSafeEqual(providedBuf, expectedBuf);
};

export const generateAndSetCsrfCookie = (res: Response): string => {
    const rawToken = crypto.randomBytes(32).toString("hex");
    const signedToken = signToken(rawToken);

    res.cookie(CSRF_COOKIE_NAME, signedToken, {
        httpOnly: false,
        secure: ENV.IS_PROD,
        sameSite: "strict",
        path: "/",
        maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    return signedToken;
};

export const verifyCsrf = (req: Request, res: Response, next: NextFunction) => {
    const cookieToken = req.cookies?.[CSRF_COOKIE_NAME];
    const headerToken = req.headers[CSRF_HEADER_NAME];

    if (
        typeof cookieToken !== "string" ||
        typeof headerToken !== "string" ||
        !cookieToken ||
        !headerToken
    ) {
        logSecurityEvent({
            event: "CSRF_VALIDATION_FAILED",
            severity: "HIGH",
            ...getAuditContext(req),
            reason: "CSRF token missing",
        });
        return next(new HttpError(403, "CSRF token missing"));
    }

    const cookieBuf = Buffer.from(cookieToken, "utf8");
    const headerBuf = Buffer.from(headerToken, "utf8");

    if (
        cookieBuf.length !== headerBuf.length ||
        !crypto.timingSafeEqual(cookieBuf, headerBuf) ||
        !verifySignedToken(cookieToken)
    ) {
        logSecurityEvent({
            event: "CSRF_VALIDATION_FAILED",
            severity: "HIGH",
            ...getAuditContext(req),
            reason: "Invalid or tampered CSRF token",
        });
        return next(new HttpError(403, "Invalid CSRF token"));
    }

    next();
};

export const clearCsrfCookie = (res: Response) => {
    res.clearCookie(CSRF_COOKIE_NAME, {
        httpOnly: false,
        secure: ENV.IS_PROD,
        sameSite: "strict",
        path: "/",
    });
};