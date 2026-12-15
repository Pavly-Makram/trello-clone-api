import { Request, Response, NextFunction } from "express";
import prisma from "../config/prisma";
import { logger, sanitizeLogValue } from "../utils/logger";
import { getAuditContext, logSecurityEvent } from "../utils/auditLogger";

export type BoardRole = "OWNER" | "ADMIN" | "MEMBER" | "VIEWER";

export function verifyBoardAccess(requiredRole: BoardRole = "VIEWER") {
    return async (req: Request, res: Response, next: NextFunction) => {
        try {
            const userId = req.user!.id;
            const boardId = Number(req.params?.boardId || req.body?.boardId || req.params?.id);

            if (!boardId) {
                return res.status(400).json({ message: "Board ID is required" });
            }

            const board = await prisma.board.findUnique({
                where: { id: boardId },
            });

            if (!board) {
                return res.status(404).json({ message: "Board not found" });
            }

            if (board.ownerId === userId) {
                return next();
            }

            if (requiredRole === "OWNER") {
                logSecurityEvent({
                    event: "ACCESS_DENIED_ROLE",
                    severity: "HIGH",
                    ...getAuditContext(req),
                    targetId: boardId,
                    reason: "Non-owner attempted owner-only board action",
                    metadata: { resource: "board", requiredRole },
                });
                return res
                    .status(403)
                    .json({ message: "Only the board owner can perform this action" });
            }

            const member = await prisma.boardMember.findUnique({
                where: {
                    userId_boardId: {
                        userId,
                        boardId,
                    },
                },
            });

            if (!member) {
                logSecurityEvent({
                    event: "ACCESS_DENIED_RESOURCE",
                    severity: "HIGH",
                    ...getAuditContext(req),
                    targetId: boardId,
                    reason: "Non-member attempted to access board",
                    metadata: { resource: "board", requiredRole },
                });
                return res
                    .status(403)
                    .json({ message: "You are not a member of this board" });
            }

            if (requiredRole === "MEMBER" && member.role === "VIEWER") {
                logSecurityEvent({
                    event: "ACCESS_DENIED_ROLE",
                    severity: "MEDIUM",
                    ...getAuditContext(req),
                    targetId: boardId,
                    reason: "Viewer attempted member write action on board",
                    metadata: { resource: "board", requiredRole, actualRole: member.role },
                });
                return res.status(403).json({ message: "Action not allowed for viewers" });
            }

            if (requiredRole === "ADMIN" && member.role !== "ADMIN") {
                logSecurityEvent({
                    event: "ACCESS_DENIED_ROLE",
                    severity: "HIGH",
                    ...getAuditContext(req),
                    targetId: boardId,
                    reason: "Non-admin attempted admin board action",
                    metadata: { resource: "board", requiredRole, actualRole: member.role },
                });
                return res.status(403).json({ message: "Requires Board Admin privilege" });
            }

            next();
        } catch (error: any) {
            logger.error(
                { requestId: req.requestId, errMessage: sanitizeLogValue(error?.message) },
                "verifyBoardAccess Error"
            );
            return res
                .status(500)
                .json({ message: "Server error verifying board authorization" });
        }
    };
}

export function verifyListAccess(requiredRole: BoardRole = "VIEWER") {
    return async (req: Request, res: Response, next: NextFunction) => {
        try {
            const userId = req.user!.id;
            const listId = Number(req.params?.listId || req.body?.listId || req.params?.id);
            if (!listId) {
                return res.status(400).json({ message: "List ID is required" });
            }

            const list = await prisma.list.findUnique({
                where: { id: listId },
                include: { board: true },
            });

            if (!list || !list.board) {
                return res.status(404).json({ message: "List or Board not found" });
            }

            if (list.board.ownerId === userId) {
                return next();
            }

            if (requiredRole === "OWNER") {
                logSecurityEvent({
                    event: "ACCESS_DENIED_ROLE",
                    severity: "HIGH",
                    ...getAuditContext(req),
                    targetId: listId,
                    reason: "Non-owner attempted owner-only list action",
                    metadata: { resource: "list", boardId: list.boardId, requiredRole },
                });
                return res
                    .status(403)
                    .json({ message: "Only the board owner can perform this action" });
            }

            const member = await prisma.boardMember.findUnique({
                where: {
                    userId_boardId: {
                        userId,
                        boardId: list.boardId,
                    },
                },
            });

            if (!member) {
                logSecurityEvent({
                    event: "ACCESS_DENIED_RESOURCE",
                    severity: "HIGH",
                    ...getAuditContext(req),
                    targetId: listId,
                    reason: "Non-member attempted to access list",
                    metadata: { resource: "list", boardId: list.boardId, requiredRole },
                });
                return res
                    .status(403)
                    .json({ message: "You are not a member of this board" });
            }

            if (requiredRole === "ADMIN" && member.role !== "ADMIN") {
                logSecurityEvent({
                    event: "ACCESS_DENIED_ROLE",
                    severity: "HIGH",
                    ...getAuditContext(req),
                    targetId: listId,
                    reason: "Non-admin attempted admin list action",
                    metadata: {
                        resource: "list",
                        boardId: list.boardId,
                        requiredRole,
                        actualRole: member.role,
                    },
                });
                return res.status(403).json({ message: "Requires Board Admin privilege" });
            }

            if (requiredRole === "MEMBER" && member.role === "VIEWER") {
                logSecurityEvent({
                    event: "ACCESS_DENIED_ROLE",
                    severity: "MEDIUM",
                    ...getAuditContext(req),
                    targetId: listId,
                    reason: "Viewer attempted member write action on list",
                    metadata: {
                        resource: "list",
                        boardId: list.boardId,
                        requiredRole,
                        actualRole: member.role,
                    },
                });
                return res.status(403).json({ message: "Action not allowed for viewers" });
            }

            next();
        } catch (error: any) {
            logger.error(
                { requestId: req.requestId, errMessage: sanitizeLogValue(error?.message) },
                "verifyListAccess Error"
            );
            return res
                .status(500)
                .json({ message: "Server error verifying list authorization" });
        }
    };
}

export function verifyCardAccess(requiredRole: BoardRole = "VIEWER") {
    return async (req: Request, res: Response, next: NextFunction) => {
        try {
            const userId = req.user!.id;
            const cardId = Number(req.params?.cardId || req.body?.cardId || req.params?.id);
            if (!cardId) {
                return res.status(400).json({ message: "Card id is required" });
            }

            const card = await prisma.card.findUnique({
                where: { id: cardId },
                include: {
                    list: {
                        include: {
                            board: true,
                        },
                    },
                },
            });

            if (!card || !card.list || !card.list.board) {
                return res.status(404).json({ message: "Card, List or Board not found" });
            }

            if (card.list.board.ownerId === userId) {
                return next();
            }

            if (requiredRole === "OWNER") {
                logSecurityEvent({
                    event: "ACCESS_DENIED_ROLE",
                    severity: "HIGH",
                    ...getAuditContext(req),
                    targetId: cardId,
                    reason: "Non-owner attempted owner-only card action",
                    metadata: { resource: "card", boardId: card.list.boardId, requiredRole },
                });
                return res
                    .status(403)
                    .json({ message: "Only the board owner can perform this action" });
            }

            const member = await prisma.boardMember.findUnique({
                where: {
                    userId_boardId: {
                        userId,
                        boardId: card.list.boardId,
                    },
                },
            });

            if (!member) {
                logSecurityEvent({
                    event: "ACCESS_DENIED_RESOURCE",
                    severity: "HIGH",
                    ...getAuditContext(req),
                    targetId: cardId,
                    reason: "Non-member attempted to access card",
                    metadata: { resource: "card", boardId: card.list.boardId, requiredRole },
                });
                return res
                    .status(403)
                    .json({ message: "You are not a member of this board" });
            }

            if (requiredRole === "ADMIN" && member.role !== "ADMIN") {
                logSecurityEvent({
                    event: "ACCESS_DENIED_ROLE",
                    severity: "HIGH",
                    ...getAuditContext(req),
                    targetId: cardId,
                    reason: "Non-admin attempted admin card action",
                    metadata: {
                        resource: "card",
                        boardId: card.list.boardId,
                        requiredRole,
                        actualRole: member.role,
                    },
                });
                return res.status(403).json({ message: "Requires Board Admin privilege" });
            }

            if (requiredRole === "MEMBER" && member.role === "VIEWER") {
                logSecurityEvent({
                    event: "ACCESS_DENIED_ROLE",
                    severity: "MEDIUM",
                    ...getAuditContext(req),
                    targetId: cardId,
                    reason: "Viewer attempted member write action on card",
                    metadata: {
                        resource: "card",
                        boardId: card.list.boardId,
                        requiredRole,
                        actualRole: member.role,
                    },
                });
                return res.status(403).json({ message: "Action not allowed for viewers" });
            }

            next();
        } catch (error: any) {
            logger.error(
                { requestId: req.requestId, errMessage: sanitizeLogValue(error?.message) },
                "verifyCardAccess Error"
            );
            return res
                .status(500)
                .json({ message: "Server error verifying card authorization" });
        }
    };
}