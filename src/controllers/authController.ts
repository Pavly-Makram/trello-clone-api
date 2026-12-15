import { Request, Response } from "express";
import * as authService from "../services/authService";
import { ENV } from "../config/env";
import { HttpError } from "../utils/HttpError";
import { loginIpEmailLimiter, loginEmailBotnetLimiter } from "../middlewares/rateLimiter";
import { generateAndSetCsrfCookie, clearCsrfCookie } from "../middlewares/csrf";
import { getAuditContext } from "../utils/auditLogger";

const REFRESH_COOKIE_NAME = "refreshToken";
const REFRESH_COOKIE_MAX_AGE = 7 * 24 * 60 * 60 * 1000; // 7 Days

const COOKIE_OPTIONS = {
    httpOnly: true,
    secure: ENV.IS_PROD,
    sameSite: "strict" as const,
    path: "/api/auth",
};

const setRefreshTokenCookie = (res: Response, refreshToken: string) => {
    res.cookie(REFRESH_COOKIE_NAME, refreshToken, {
        ...COOKIE_OPTIONS,
        maxAge: REFRESH_COOKIE_MAX_AGE,
    });
};

export const register = async (req: Request, res: Response) => {
    const { user, accessToken, refreshToken } = await authService.register(
        req.body,
        getAuditContext(req)
    );

    setRefreshTokenCookie(res, refreshToken);
    const csrfToken = generateAndSetCsrfCookie(res);

    return res.status(201).json({
        message: "User registered successfully",
        user,
        accessToken,
        csrfToken,
    });
};

export const login = async (req: Request, res: Response) => {
    const keys = res.locals.loginLimitKeys;

    try {
        const result = await authService.login(req.body, getAuditContext(req));

        if (keys) {
            await loginIpEmailLimiter.delete(keys.ipEmailKey).catch(() => {});
        }

        if (result.requires2FA) {
            return res.status(200).json({
                message: "2FA verification required",
                requires2FA: true,
                mfaTicket: result.mfaTicket,
            });
        }

        setRefreshTokenCookie(res, result.refreshToken);
        const csrfToken = generateAndSetCsrfCookie(res);

        return res.status(200).json({
            message: "Login successful",
            requires2FA: false,
            accessToken: result.accessToken,
            csrfToken,
            user: result.user,
        });
    } catch (err: any) {
        if (err?.statusCode === 401 && keys) {
            await Promise.all([
                loginIpEmailLimiter.consume(keys.ipEmailKey).catch(() => {}),
                keys.email
                    ? loginEmailBotnetLimiter.consume(keys.email).catch(() => {})
                    : Promise.resolve(),
            ]);
        }
        throw err;
    }
};

export const verify2FALogin = async (req: Request, res: Response) => {
    const { user, accessToken, refreshToken } = await authService.verifyTotpLogin(
        req.body.mfaTicket,
        req.body.code,
        getAuditContext(req)
    );

    setRefreshTokenCookie(res, refreshToken);
    const csrfToken = generateAndSetCsrfCookie(res);

    return res.status(200).json({
        message: "Login successful",
        accessToken,
        csrfToken,
        user,
    });
};

export const forgotPassword = async (req: Request, res: Response) => {
    const { devResetToken } = await authService.forgotPassword(
        req.body.email,
        getAuditContext(req)
    );

    return res.status(200).json({
        message: "If that email is registered, a password reset token has been sent.",
        ...(process.env.NODE_ENV !== "production" && devResetToken && { devResetToken }),
    });
};

export const resetPassword = async (req: Request, res: Response) => {
    await authService.resetPassword(req.body, getAuditContext(req));

    return res.status(200).json({
        message: "Password has been reset successfully. You can now login.",
    });
};

export const refresh = async (req: Request, res: Response) => {
    const refreshToken = req.cookies?.[REFRESH_COOKIE_NAME];

    if (!refreshToken) {
        throw new HttpError(401, "Refresh token is missing");
    }

    try {
        const result = await authService.refreshSession(
            refreshToken,
            0,
            getAuditContext(req)
        );

        if (result.refreshToken) {
            setRefreshTokenCookie(res, result.refreshToken);
        }

        return res.status(200).json({
            accessToken: result.accessToken,
        });
    } catch (error) {
        res.clearCookie(REFRESH_COOKIE_NAME, COOKIE_OPTIONS);
        throw error;
    }
};

export const logout = async (req: Request, res: Response) => {
    const refreshToken = req.cookies?.[REFRESH_COOKIE_NAME];
    const authHeader = req.headers.authorization;
    const accessToken = authHeader?.startsWith("Bearer ")
        ? authHeader.split(" ")[1]
        : undefined;

    await authService.logoutSession(accessToken, refreshToken, getAuditContext(req));

    clearRefreshTokenCookie(res);
    clearCsrfCookie(res);

    return res.status(200).json({
        message: "Logged out successfully",
    });
};

export const setup2FA = async (req: Request, res: Response) => {
    const data = await authService.setupTotp(req.user!.id, getAuditContext(req));
    return res.status(200).json(data);
};

export const verify2FASetup = async (req: Request, res: Response) => {
    await authService.verifyAndEnableTotp(
        req.user!.id,
        req.body.code,
        getAuditContext(req)
    );
    return res.status(200).json({ message: "2FA enabled successfully" });
};

export const disable2FA = async (req: Request, res: Response) => {
    await authService.disableTotp(
        req.user!.id,
        req.body.password,
        req.body.code,
        getAuditContext(req)
    );
    return res.status(200).json({ message: "2FA disabled successfully" });
};

export const getCsrfToken = (req: Request, res: Response) => {
    const csrfToken = generateAndSetCsrfCookie(res);
    return res.status(200).json({ csrfToken });
};

export const clearRefreshTokenCookie = (res: Response) => {
    res.clearCookie(REFRESH_COOKIE_NAME, COOKIE_OPTIONS);
};