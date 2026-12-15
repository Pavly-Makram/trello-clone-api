import argon2 from "argon2";
import { ENV } from "../config/env";

const ARGON2_OPTIONS: argon2.HashOptions = {
    type: argon2.argon2id,
    memoryCost: 19456, // 19 MiB
    timeCost: 2,
    parallelism: 1,
    hashLength: 32,
};

let cachedDummyHash: string | null = null;

/**
 * Hash password with Argon2id + random 16-byte salt + global Pepper
 */

export const hashPassword = async (plainPassword: string): Promise<string> => {
    return argon2.hash(plainPassword, {
        ...ARGON2_OPTIONS,
        secret: ENV.PASSWORD_PEPPER,
    });
};


export const verifyPassword = async (
    storedHash: string,
    plainPassword: string
): Promise<boolean> => {
    try {
        return await argon2.verify(storedHash, plainPassword, {
            secret: ENV.PASSWORD_PEPPER,
        });
    } catch {
        return false;
    }
};


export const needsPasswordRehash = (storedHash: string): boolean => {
    try {
        return argon2.needsRehash(storedHash, ARGON2_OPTIONS);
    } catch {
        return false;
    }
};

/**
 * Mitigate Timing-Based User Enumeration when email is not found during login
 */

export const verifyDummyPassword = async (plainPassword: string): Promise<void> => {
    if (!cachedDummyHash) {
        cachedDummyHash = await hashPassword("dummy-timing-protection-password");
    }
    await verifyPassword(cachedDummyHash, plainPassword);
};