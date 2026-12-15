import { Server as HttpServer } from "http";
import { Server } from "socket.io";
import { socketAuthMiddleware, AuthenticatedSocket } from "./socketAuth";
import prisma from "../config/prisma";
import { corsOptions } from "../config/cors";
import { logger, sanitizeLogValue } from "../utils/logger";
import { logSecurityEvent } from "../utils/auditLogger";

let io: Server | null = null;

export const initSocket = (httpServer: HttpServer): Server => {
    io = new Server(httpServer, {
        cors: corsOptions,
    });

    io.use(socketAuthMiddleware);

    io.on("connection", (socket: AuthenticatedSocket) => {
        logger.info(
            { userId: socket.user?.id ?? null, socketId: socket.id },
            "Socket connected"
        );

        // Join board Room
        socket.on("join:board", async (boardId: number) => {
            try {
                const userId = socket.user?.id;
                const numericBoardId = Number(boardId);

                if (!userId || !Number.isInteger(numericBoardId) || numericBoardId <= 0) {
                    socket.emit("error", { message: "Invalid user or board id" });
                    return;
                }

                const board = await prisma.board.findFirst({
                    where: {
                        id: numericBoardId,
                        OR: [
                            { ownerId: userId },
                            { members: { some: { userId: userId } } },
                        ],
                    },
                });

                if (!board) {
                    logSecurityEvent({
                        event: "ACCESS_DENIED_RESOURCE",
                        severity: "MEDIUM",
                        userId,
                        targetId: numericBoardId,
                        ip: socket.handshake.address,
                        reason: "Unauthorized socket join:board attempt",
                    });
                    socket.emit("error", {
                        message: "Access denied. You are not a member of this board.",
                    });
                    return;
                }

                const room = `board:${numericBoardId}`;
                socket.join(room);
                logger.debug(
                    { userId, boardId: numericBoardId, socketId: socket.id },
                    "Socket joined board room"
                );

                socket.to(room).emit("user:joined_board", {
                    userId: socket.user?.id,
                    email: socket.user?.email,
                });
            } catch (error: any) {
                logger.error(
                    {
                        userId: socket.user?.id ?? null,
                        errMessage: sanitizeLogValue(error?.message),
                    },
                    "Error joining board room"
                );
                socket.emit("error", { message: "Internal server error joining board" });
            }
        });

        // Leave board Room
        socket.on("leave:board", (boardId: number) => {
            const numericBoardId = Number(boardId);
            if (!Number.isInteger(numericBoardId) || numericBoardId <= 0) return;

            const room = `board:${numericBoardId}`;
            socket.leave(room);
            logger.debug(
                { userId: socket.user?.id ?? null, boardId: numericBoardId, socketId: socket.id },
                "Socket left board room"
            );

            socket.to(room).emit("user:left_board", {
                userId: socket.user?.id,
            });
        });

        socket.on("disconnect", () => {
            logger.info(
                { userId: socket.user?.id ?? null, socketId: socket.id },
                "Socket disconnected"
            );
        });
    });

    return io;
};

export const getIO = (): Server => {
    if (!io) {
        return {
            to: () => ({
                emit: () => {},
            }),
            emit: () => {},
        } as any;
    }
    return io;
};