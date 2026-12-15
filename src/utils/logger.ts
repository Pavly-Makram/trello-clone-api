import pino from "pino";
import { ENV } from "../config/env";

const LOG_INJECTION_REGEX = /[\u0000-\u001F\u007F-\u009F]/g;

export const sanitizeLogValue = (value: unknown, maxLength = 300): string => {
    if (value === null || value === undefined) return "";
    const str = String(value).replace(LOG_INJECTION_REGEX, " ").trim();
    return str.length > maxLength ? `${str.slice(0, maxLength)}...[truncated]` : str;
};

const REDACT_PATHS = [
    "password",
    "newPassword",
    "token",
    "accessToken",
    "refreshToken",
    "resetToken",
    "devResetToken",
    "mfaTicket",
    "totpSecret",
    "secret",
    "code",
    "authorization",
    "cookie",
    "*.password",
    "*.newPassword",
    "*.token",
    "*.accessToken",
    "*.refreshToken",
    "*.mfaTicket",
    "*.totpSecret",
    "*.secret",
    "*.code",
    "headers.authorization",
    "headers.cookie",
    'headers["x-csrf-token"]',
    "req.headers.authorization",
    "req.headers.cookie",
    'req.headers["x-csrf-token"]',
];

const isDev = ENV.NODE_ENV === "development";
const isTest = ENV.NODE_ENV === "test";

export const logger = pino({
    level: isTest ? "silent" : ENV.IS_PROD ? "info" : "debug",
    redact: {
        paths: REDACT_PATHS,
        censor: "[REDACTED]",
    },
    base: {
        service: "trello-todo-api",
        env: ENV.NODE_ENV,
    },
    timestamp: pino.stdTimeFunctions.isoTime,
    ...(isDev && {
        transport: {
            target: "pino-pretty",
            options: {
                colorize: true,
                translateTime: "SYS:yyyy-mm-dd HH:MM:ss",
                ignore: "pid,hostname,service,env",
            },
        },
    }),
});

export default logger;