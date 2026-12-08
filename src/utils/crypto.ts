import crypto from "crypto";
import { ENV } from "../config/env";

const ALGORITHM = "aes-256-gcm";

export const encryptSecret = (plainText: string): string => {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv(ALGORITHM, ENV.TOTP_ENCRYPTION_KEY, iv);

    const encrypted = Buffer.concat([
        cipher.update(plainText, "utf8"),
        cipher.final(),
    ]);
    const authTag = cipher.getAuthTag();

    return `${iv.toString("hex")}:${authTag.toString("hex")}:${encrypted.toString("hex")}`;
};

export const decryptSecret = (cipherPayload: string): string => {
    const [ivHex, authTagHex, encryptedHex] = cipherPayload.split(":");
    if (!ivHex || !authTagHex || !encryptedHex) {
        throw new Error("Invalid encrypted secret format");
    }

    const decipher = crypto.createDecipheriv(
        ALGORITHM,
        ENV.TOTP_ENCRYPTION_KEY,
        Buffer.from(ivHex, "hex")
    );
    decipher.setAuthTag(Buffer.from(authTagHex, "hex"));

    const decrypted = Buffer.concat([
        decipher.update(Buffer.from(encryptedHex, "hex")),
        decipher.final(),
    ]);

    return decrypted.toString("utf8");
};