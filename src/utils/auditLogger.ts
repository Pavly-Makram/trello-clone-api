import { Request } from "express";
import { logger, sanitizeLogValue } from "./logger";

const securityLogger = logger.child({ logType: "SECURITY_AUDIT" });

export type SecuritySeverity = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

export type SecurityEventType =
    | "AUTH_REGISTER_SUCCESS"
    | "AUTH_LOGIN_SUCCESS"
    | "AUTH_LOGIN_FAILED"
    | "AUTH_LOGOUT"
    | "AUTH_PASSWORD_RESET_REQUESTED"
    | "AUTH_PASSWORD_RESET_COMPLETED"
    | "AUTH_ACCOUNT_DELETED"
    | "TOKEN_REFRESH_REUSE_DETECTED"
    | "TOKEN_BLACKLISTED_REJECTED"
    | "TOKEN_INVALID_REJECTED"
    | "SESSION_INVALIDATED_REJECTED"
    | "MFA_SETUP_INITIATED"
    | "MFA_ENABLED"
    | "MFA_DISABLED"
    | "MFA_VERIFY_SUCCESS"
    | "MFA_VERIFY_FAILED"
    | "MFA_LOCKED_OUT"
    | "ACCESS_DENIED_ROLE"
    | "ACCESS_DENIED_RESOURCE"
    | "CSRF_VALIDATION_FAILED"
    | "RATE_LIMIT_EXCEEDED"
    | "BOARD_MEMBER_ADDED"
    | "BOARD_MEMBER_ROLE_CHANGED"
    | "BOARD_MEMBER_REMOVED";

export interface AuditContext {
    requestId?: string;
    ip?: string;
    method?: string;
    path?: string;
    userId?: number | null;
}

export interface AuditEventPayload {
    event: SecurityEventType;
    severity: SecuritySeverity;
    userId?: number | null;
    targetId?: number | string | null;
    requestId?: string;
    ip?: string;
    method?: string;
    path?: string;
    reason?: string;
    metadata?: Record<string, string | number | boolean | null | undefined>;
}

export const getAuditContext = (req: Request): AuditContext => ({
    requestId: req.requestId,
    ip: sanitizeLogValue(req.ip || "unknown", 64),
    method: sanitizeLogValue(req.method, 16),
    path: sanitizeLogValue(req.path, 200),
    userId: req.user?.id ?? null,
});

export const logSecurityEvent = (payload: AuditEventPayload): void => {
    const sanitizedMetadata: Record<string, string | number | boolean | null> = {};

    if (payload.metadata) {
        for (const [key, value] of Object.entries(payload.metadata)) {
            if (value === undefined || value === null) {
                sanitizedMetadata[key] = null;
            } else if (typeof value === "string") {
                sanitizedMetadata[key] = sanitizeLogValue(value, 200);
            } else {
                sanitizedMetadata[key] = value;
            }
        }
    }

    const entry = {
        event: payload.event,
        severity: payload.severity,
        userId: payload.userId ?? null,
        targetId: payload.targetId ?? null,
        requestId: payload.requestId ?? null,
        ip: payload.ip ? sanitizeLogValue(payload.ip, 64) : null,
        method: payload.method ? sanitizeLogValue(payload.method, 16) : null,
        path: payload.path ? sanitizeLogValue(payload.path, 200) : null,
        reason: payload.reason ? sanitizeLogValue(payload.reason, 250) : null,
        ...(Object.keys(sanitizedMetadata).length > 0 && { metadata: sanitizedMetadata }),
    };

    if (payload.severity === "CRITICAL" || payload.severity === "HIGH") {
        securityLogger.error(entry, `SECURITY_ALERT: ${payload.event}`);
    } else if (payload.severity === "MEDIUM") {
        securityLogger.warn(entry, `SECURITY_EVENT: ${payload.event}`);
    } else {
        securityLogger.info(entry, `SECURITY_EVENT: ${payload.event}`);
    }
};