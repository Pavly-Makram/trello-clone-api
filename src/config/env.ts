import dotenv from "dotenv";
dotenv.config();

const getJwtSecret = (): string => {
    const secret = process.env.JWT_SECRET;
    if (!secret || secret.length < 32) {
        throw new Error(
            "FATAL SECURITY ERROR: JWT_SECRET must be defined in .env and be at least 32 characters long!"
        );
    }
    return secret;
};

const getTotpEncryptionKey = (): Buffer => {
    const hexKey = process.env.TOTP_ENCRYPTION_KEY;
    if (!hexKey || !/^[0-9a-fA-F]{64}$/.test(hexKey)) {
        throw new Error(
            "FATAL SECURITY ERROR: TOTP_ENCRYPTION_KEY must be a 64-char hex string (32 bytes)!"
        );
    }
    return Buffer.from(hexKey, "hex");
};


const getPasswordPepper = (): Buffer => {
    const hexKey = process.env.PASSWORD_PEPPER;
    if (!hexKey || !/^[0-9a-fA-F]{64}$/.test(hexKey)) {
        throw new Error(
            "FATAL SECURITY ERROR: PASSWORD_PEPPER must be a 64-char hex string (32 bytes)!"
        );
    }
    return Buffer.from(hexKey, "hex");
};

export const ENV = {
    PORT: Number(process.env.PORT) || 5001,
    NODE_ENV: process.env.NODE_ENV || "development",
    REDIS_URL: process.env.REDIS_URL || "redis://localhost:6379",
    TOTP_ENCRYPTION_KEY: getTotpEncryptionKey(),
    PASSWORD_PEPPER: getPasswordPepper(),
    JWT_SECRET: getJwtSecret(),
    JWT_ISSUER: process.env.JWT_ISSUER || "trello-todo-api",
    JWT_AUDIENCE: process.env.JWT_AUDIENCE || "trello-todo-client",
    CLIENT_URL: process.env.CLIENT_URL || "http://localhost:5173",
    IS_PROD: process.env.NODE_ENV === "production",
};