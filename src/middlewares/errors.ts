import { Request, Response, NextFunction, ErrorRequestHandler } from 'express';
import { Prisma } from '@prisma/client';
import { HttpError } from '../utils/HttpError';
import { ENV } from '../config/env';

export const NotFound = (req: Request, res: Response, next: NextFunction): void => {
    const error = new HttpError(404, `Not Found - ${req.originalUrl}`);
    next(error);
};

export const errorHandler: ErrorRequestHandler = (
    err: any,
    req: Request,
    res: Response,
    next: NextFunction
) => {
    let statusCode =
        err?.statusCode ||
        err?.status ||
        (res.statusCode && res.statusCode !== 200 ? res.statusCode : 500);

    let message = err?.message || "Internal server error";

    if (err instanceof SyntaxError && "body" in err) {
        statusCode = 400;
        message = "Invalid JSON payload";
    }
    else if (err instanceof Prisma.PrismaClientKnownRequestError) {
        if (err.code === "P2002") {
            statusCode = 409;
            message = "Resource already exists";
        } else if (err.code === "P2025") {
            statusCode = 404;
            message = "Resource not found";
        } else {
            statusCode = 400;
            message = "Database request error";
        }
    }

    const isOperational = err instanceof HttpError || statusCode < 500;

    if (!ENV.IS_PROD || statusCode >= 500) {
        console.error("Error Log:", err);
    }

    const safeMessage =
        ENV.IS_PROD && !isOperational ? "Internal server error" : message;

    res.status(statusCode).json({
        message: safeMessage,
        stack: ENV.IS_PROD ? null : err?.stack,
    });
};