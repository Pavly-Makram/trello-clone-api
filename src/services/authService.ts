import {
    hashPassword,
    verifyPassword,
    needsPasswordRehash,
    verifyDummyPassword,
} from "../utils/password";
import jwt from "jsonwebtoken";
import crypto from "crypto";
import prisma from "../config/prisma";
import redis from "../config/redis";
import { ENV } from "../config/env";
import { RegisterInput, LoginInput, ResetPasswordInput } from "../schemas/auth.schema";
import { HttpError } from "../utils/HttpError";
import * as OTPAuth from "otpauth";
import QRCode from "qrcode";
import { encryptSecret, decryptSecret } from "../utils/crypto";
import { AuditContext, logSecurityEvent } from "../utils/auditLogger";

interface StoredRefreshToken {
    userId: number;
    email: string;
    familyId: string;
    status: "ACTIVE" | "USED";
    rotatedAt?: number;
}

const ACCESS_TOKEN_TTL = "15m";
const REFRESH_TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 Days
const RACE_GRACE_PERIOD_MS = 5000;
const TOTP_ISSUER = "TrelloClone";
const TOTP_PERIOD = 30;

const generateAccessToken = (userId: number, email: string): string => {
    const secret = ENV;
    return jwt.sign({ id: userId, email }, secret.JWT_SECRET, {
        algorithm: "HS256",
        expiresIn: ACCESS_TOKEN_TTL,
        jwtid: crypto.randomUUID(),
        issuer: secret.JWT_ISSUER,
        audience: secret.JWT_AUDIENCE,
    });
};

const hashToken = (token: string): string => {
    return crypto.createHash("sha256").update(token).digest("hex");
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const createSession = async (userId: number, email: string) => {
    const accessToken = generateAccessToken(userId, email);
    const refreshToken = crypto.randomBytes(64).toString("hex");
    const tokenHash = hashToken(refreshToken);
    const familyId = crypto.randomUUID();

    const payload: StoredRefreshToken = {
        userId,
        email,
        familyId,
        status: "ACTIVE",
    };

    await redis.setex(
        `rt:${tokenHash}`,
        REFRESH_TOKEN_TTL_SECONDS,
        JSON.stringify(payload)
    );

    await redis.sadd(`rt_family:${familyId}`, tokenHash);
    await redis.expire(`rt_family:${familyId}`, REFRESH_TOKEN_TTL_SECONDS);

    await redis.sadd(`user_families:${userId}`, familyId);
    await redis.expire(`user_families:${userId}`, REFRESH_TOKEN_TTL_SECONDS);

    return { accessToken, refreshToken };
};

export const revokeAllUserSessions = async (userId: number) => {
    const userFamiliesKey = `user_families:${userId}`;
    const familyIds = await redis.smembers(userFamiliesKey);

    for (const familyId of familyIds) {
        await revokeTokenFamily(familyId);
    }

    await redis.del(userFamiliesKey);
};

const revokeTokenFamily = async (familyId: string) => {
    const familyKey = `rt_family:${familyId}`;
    const tokenHashes = await redis.smembers(familyKey);

    if (tokenHashes.length > 0) {
        const keysToDelete = tokenHashes.map((hash) => `rt:${hash}`);
        await redis.del(...keysToDelete);
    }

    await redis.del(familyKey);
};

export const refreshSession = async (
    rawRefreshToken: string,
    retryCount = 0,
    ctx?: AuditContext
): Promise<{ accessToken: string; refreshToken?: string }> => {
    const tokenHash = hashToken(rawRefreshToken);
    const lockKey = `lock:rt:${tokenHash}`;

    const acquiredLock = await redis.set(lockKey, "1", "EX", 5, "NX");

    if (!acquiredLock) {
        if (retryCount < 3) {
            await sleep(150);
            return refreshSession(rawRefreshToken, retryCount + 1, ctx);
        }
        throw new HttpError(409, "Concurrent refresh in progress. Please retry.");
    }

    try {
        const rawData = await redis.get(`rt:${tokenHash}`);
        if (!rawData) {
            throw new HttpError(401, "Invalid or expired refresh token");
        }

        const data: StoredRefreshToken = JSON.parse(rawData);
        const userExists = await prisma.user.findUnique({
            where: { id: data.userId },
            select: { id: true },
        });

        if (!userExists) {
            await revokeTokenFamily(data.familyId);
            throw new HttpError(401, "Account no longer exists");
        }

        if (data.status === "USED") {
            const isWithinGracePeriod =
                data.rotatedAt && Date.now() - data.rotatedAt < RACE_GRACE_PERIOD_MS;

            if (isWithinGracePeriod) {
                const accessToken = generateAccessToken(data.userId, data.email);
                return { accessToken };
            }

            logSecurityEvent({
                event: "TOKEN_REFRESH_REUSE_DETECTED",
                severity: "CRITICAL",
                ...ctx,
                userId: data.userId,
                reason: "Used refresh token replayed outside grace period",
                metadata: { familyId: data.familyId },
            });

            await revokeTokenFamily(data.familyId);
            throw new HttpError(401, "Refresh token reuse detected. Session revoked.");
        }

        const remainingTtl = await redis.ttl(`rt:${tokenHash}`);
        if (remainingTtl > 0) {
            await redis.setex(
                `rt:${tokenHash}`,
                remainingTtl,
                JSON.stringify({ ...data, status: "USED", rotatedAt: Date.now() })
            );
        }

        const newAccessToken = generateAccessToken(data.userId, data.email);
        const newRefreshToken = crypto.randomBytes(64).toString("hex");
        const newTokenHash = hashToken(newRefreshToken);

        const newPayload: StoredRefreshToken = {
            userId: data.userId,
            email: data.email,
            familyId: data.familyId,
            status: "ACTIVE",
        };

        await redis.setex(
            `rt:${newTokenHash}`,
            REFRESH_TOKEN_TTL_SECONDS,
            JSON.stringify(newPayload)
        );
        await redis.sadd(`rt_family:${data.familyId}`, newTokenHash);
        await redis.expire(`rt_family:${data.familyId}`, REFRESH_TOKEN_TTL_SECONDS);

        return { accessToken: newAccessToken, refreshToken: newRefreshToken };
    } finally {
        await redis.del(lockKey);
    }
};

export const logoutSession = async (
    accessToken?: string,
    rawRefreshToken?: string,
    ctx?: AuditContext
) => {
    let loggedOutUserId: number | null = ctx?.userId ?? null;

    if (rawRefreshToken) {
        const tokenHash = hashToken(rawRefreshToken);
        const rawData = await redis.get(`rt:${tokenHash}`);
        if (rawData) {
            const data: StoredRefreshToken = JSON.parse(rawData);
            loggedOutUserId = data.userId;
            await revokeTokenFamily(data.familyId);
        }
    }

    if (accessToken) {
        try {
            const decoded = jwt.verify(accessToken, ENV.JWT_SECRET, {
                algorithms: ["HS256"],
                issuer: ENV.JWT_ISSUER,
                audience: ENV.JWT_AUDIENCE,
            }) as jwt.JwtPayload;

            if (!loggedOutUserId && decoded.id) {
                loggedOutUserId = Number(decoded.id);
            }

            const nowInSeconds = Math.floor(Date.now() / 1000);
            const remainingSeconds = (decoded.exp || 0) - nowInSeconds;

            if (decoded.jti && remainingSeconds > 0) {
                await redis.setex(`bl:${decoded.jti}`, remainingSeconds, "1");
            }
        } catch {
        }
    }

    logSecurityEvent({
        event: "AUTH_LOGOUT",
        severity: "LOW",
        ...ctx,
        userId: loggedOutUserId,
    });
};

const createTotpInstance = (email: string, base32Secret: string) => {
    return new OTPAuth.TOTP({
        issuer: TOTP_ISSUER,
        label: email,
        algorithm: "SHA1",
        digits: 6,
        period: TOTP_PERIOD,
        secret: OTPAuth.Secret.fromBase32(base32Secret),
    });
};

const getCurrentTotpStep = () => Math.floor(Date.now() / 1000 / TOTP_PERIOD);

export const register = async (data: RegisterInput, ctx?: AuditContext) => {
    const { email, username, password, avatar } = data;

    const existingUser = await prisma.user.findUnique({
        where: { email },
    });

    if (existingUser) {
        throw new HttpError(409, "Email is already registered");
    }

    const hashedPassword = await hashPassword(password);

    const user = await prisma.user.create({
        data: {
            email,
            username,
            password: hashedPassword,
            avatar,
        },
    });

    const { accessToken, refreshToken } = await createSession(user.id, user.email);
    const { password: _, totpSecret: __, ...userWithoutPassword } = user;

    logSecurityEvent({
        event: "AUTH_REGISTER_SUCCESS",
        severity: "LOW",
        ...ctx,
        userId: user.id,
    });

    return { user: userWithoutPassword, accessToken, refreshToken };
};

export const login = async (data: LoginInput, ctx?: AuditContext) => {
    const { email, password } = data;

    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) {
        await verifyDummyPassword(password);
        logSecurityEvent({
            event: "AUTH_LOGIN_FAILED",
            severity: "MEDIUM",
            ...ctx,
            userId: null,
            reason: "Account not found",
        });
        throw new HttpError(401, "Invalid email or password");
    }

    const isPasswordValid = await verifyPassword(user.password, password);
    if (!isPasswordValid) {
        logSecurityEvent({
            event: "AUTH_LOGIN_FAILED",
            severity: "MEDIUM",
            ...ctx,
            userId: user.id,
            reason: "Invalid password",
        });
        throw new HttpError(401, "Invalid email or password");
    }

    if (needsPasswordRehash(user.password)) {
        const upgradedHash = await hashPassword(password);
        await prisma.user.update({
            where: { id: user.id },
            data: { password: upgradedHash },
        });
    }

    const { password: _, totpSecret: __, ...safeUser } = user;

    if (user.totpEnabled) {
        const mfaTicket = crypto.randomBytes(32).toString("hex");
        await redis.setex(`mfa_ticket:${mfaTicket}`, 300, user.id.toString());

        logSecurityEvent({
            event: "AUTH_LOGIN_SUCCESS",
            severity: "LOW",
            ...ctx,
            userId: user.id,
            metadata: { stage: "MFA_PENDING", mfaUsed: true },
        });

        return {
            requires2FA: true as const,
            mfaTicket,
        };
    }

    const { accessToken, refreshToken } = await createSession(user.id, user.email);

    logSecurityEvent({
        event: "AUTH_LOGIN_SUCCESS",
        severity: "LOW",
        ...ctx,
        userId: user.id,
        metadata: { mfaUsed: false },
    });

    return {
        requires2FA: false as const,
        user: safeUser,
        accessToken,
        refreshToken,
    };
};

export const forgotPassword = async (email: string, ctx?: AuditContext) => {
    const user = await prisma.user.findUnique({
        where: { email },
    });

    logSecurityEvent({
        event: "AUTH_PASSWORD_RESET_REQUESTED",
        severity: "LOW",
        ...ctx,
        userId: user?.id ?? null,
        metadata: { accountMatched: Boolean(user) },
    });

    if (!user) {
        return { devResetToken: null };
    }

    const resetToken = crypto.randomBytes(32).toString("hex");
    await redis.setex(`pwd-reset:${resetToken}`, 900, user.id.toString());

    return { devResetToken: resetToken };
};

export const resetPassword = async (data: ResetPasswordInput, ctx?: AuditContext) => {
    const { token, newPassword } = data;

    const userId = await redis.getdel(`pwd-reset:${token}`);
    if (!userId) {
        throw new HttpError(400, "Invalid or expired password reset token");
    }

    const hashedPassword = await hashPassword(newPassword);

    await prisma.user.update({
        where: { id: Number(userId) },
        data: { password: hashedPassword },
    });

    const nowInSeconds = Math.floor(Date.now() / 1000);
    await redis.setex(`user_revoked_at:${userId}`, 15 * 60, nowInSeconds.toString());
    await revokeAllUserSessions(Number(userId));

    logSecurityEvent({
        event: "AUTH_PASSWORD_RESET_COMPLETED",
        severity: "MEDIUM",
        ...ctx,
        userId: Number(userId),
    });
};

export const setupTotp = async (userId: number, ctx?: AuditContext) => {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new HttpError(404, "User not found");
    if (user.totpEnabled) throw new HttpError(400, "2FA is already enabled");

    const secret = new OTPAuth.Secret({ size: 20 });
    const totp = createTotpInstance(user.email, secret.base32);

    await redis.setex(`totp_setup:${userId}`, 600, secret.base32);

    const otpauthUri = totp.toString();
    const qrCodeDataUrl = await QRCode.toDataURL(otpauthUri);

    logSecurityEvent({
        event: "MFA_SETUP_INITIATED",
        severity: "LOW",
        ...ctx,
        userId,
    });

    return {
        qrCodeDataUrl,
        manualEntryKey: secret.base32,
    };
};

export const verifyAndEnableTotp = async (
    userId: number,
    code: string,
    ctx?: AuditContext
) => {
    const pendingSecret = await redis.get(`totp_setup:${userId}`);
    if (!pendingSecret) {
        throw new HttpError(400, "2FA setup expired or not initiated. Please start again.");
    }

    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new HttpError(404, "User not found");

    const totp = createTotpInstance(user.email, pendingSecret);
    const delta = totp.validate({ token: code, window: 1 });

    if (delta === null) {
        throw new HttpError(400, "Invalid 2FA verification code");
    }

    const matchedStep = getCurrentTotpStep() + delta;
    const encryptedSecret = encryptSecret(pendingSecret);

    await prisma.user.update({
        where: { id: userId },
        data: {
            totpEnabled: true,
            totpSecret: encryptedSecret,
            lastTotpStep: matchedStep,
        },
    });

    await redis.del(`totp_setup:${userId}`);

    logSecurityEvent({
        event: "MFA_ENABLED",
        severity: "MEDIUM",
        ...ctx,
        userId,
    });
};

export const verifyTotpLogin = async (
    mfaTicket: string,
    code: string,
    ctx?: AuditContext
) => {
    const ticketKey = `mfa_ticket:${mfaTicket}`;
    const attemptsKey = `mfa_attempts:${mfaTicket}`;

    const userIdStr = await redis.get(ticketKey);
    if (!userIdStr) {
        throw new HttpError(401, "Invalid or expired 2FA session. Please login again.");
    }

    const user = await prisma.user.findUnique({ where: { id: Number(userIdStr) } });
    if (!user || !user.totpEnabled || !user.totpSecret) {
        await redis.del(ticketKey);
        throw new HttpError(401, "2FA is not properly configured for this account.");
    }

    const plainSecret = decryptSecret(user.totpSecret);
    const totp = createTotpInstance(user.email, plainSecret);
    const delta = totp.validate({ token: code, window: 1 });

    if (delta === null) {
        const attempts = await redis.incr(attemptsKey);
        if (attempts === 1) await redis.expire(attemptsKey, 300);

        if (attempts >= 5) {
            await redis.del(ticketKey, attemptsKey);
            logSecurityEvent({
                event: "MFA_LOCKED_OUT",
                severity: "HIGH",
                ...ctx,
                userId: user.id,
                reason: "Exceeded max 2FA verification attempts",
            });
            throw new HttpError(429, "Too many invalid 2FA codes. Please login again.");
        }

        logSecurityEvent({
            event: "MFA_VERIFY_FAILED",
            severity: "MEDIUM",
            ...ctx,
            userId: user.id,
            metadata: { attempt: attempts },
        });
        throw new HttpError(401, "Invalid 2FA code");
    }

    const matchedStep = getCurrentTotpStep() + delta;

    const updated = await prisma.user.updateMany({
        where: {
            id: user.id,
            OR: [
                { lastTotpStep: null },
                { lastTotpStep: { lt: matchedStep } },
            ],
        },
        data: { lastTotpStep: matchedStep },
    });

    if (updated.count === 0) {
        logSecurityEvent({
            event: "MFA_VERIFY_FAILED",
            severity: "HIGH",
            ...ctx,
            userId: user.id,
            reason: "TOTP replay attempt detected",
        });
        throw new HttpError(401, "This 2FA code has already been used. Wait for the next code.");
    }

    await redis.del(ticketKey, attemptsKey);

    const { accessToken, refreshToken } = await createSession(user.id, user.email);
    const { password: _, totpSecret: __, ...safeUser } = user;

    logSecurityEvent({
        event: "MFA_VERIFY_SUCCESS",
        severity: "LOW",
        ...ctx,
        userId: user.id,
    });

    return { user: safeUser, accessToken, refreshToken };
};

export const disableTotp = async (
    userId: number,
    password: string,
    code: string,
    ctx?: AuditContext
) => {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new HttpError(404, "User not found");
    if (!user.totpEnabled || !user.totpSecret) {
        throw new HttpError(400, "2FA is not enabled");
    }

    const isPasswordValid = await verifyPassword(user.password, password);
    if (!isPasswordValid) throw new HttpError(401, "Invalid password");

    const plainSecret = decryptSecret(user.totpSecret);
    const totp = createTotpInstance(user.email, plainSecret);
    const delta = totp.validate({ token: code, window: 1 });
    if (delta === null) throw new HttpError(401, "Invalid 2FA code");

    await prisma.user.update({
        where: { id: userId },
        data: {
            totpEnabled: false,
            totpSecret: null,
            lastTotpStep: null,
        },
    });

    logSecurityEvent({
        event: "MFA_DISABLED",
        severity: "HIGH",
        ...ctx,
        userId,
    });
};