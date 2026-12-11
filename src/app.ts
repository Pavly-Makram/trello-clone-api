import { ENV } from './config/env';
import express, { Application } from 'express';
import { NotFound, errorHandler } from './middlewares/errors';
import { apiLimiter } from "./middlewares/rateLimiter";
import dotenv from 'dotenv';
import authRouter from "./routes/authRoute";
import boardRouter from "./routes/boardRoute";
import userRouter from "./routes/userRoute";
import listRouter from "./routes/listRoute";
import cardRouter from "./routes/cardRoute";
import commentRouter from "./routes/commentRoute";
import activityLogRouter from "./routes/activityLogRoute";

import swaggerUi from "swagger-ui-express";
import { swaggerSpec } from "./config/swagger";

import logger from './middlewares/logger';
import cors from 'cors';
import { corsOptions } from "./config/cors";
import helmet from 'helmet';


import cookieParser from 'cookie-parser';


dotenv.config();

const app: Application = express();

// Reverse Proxy
if (process.env.NODE_ENV === "production") {
  app.set("trust proxy", 1);
}

app.use(cors(corsOptions));

app.use(
  helmet({
    xFrameOptions: { action: "deny" },

    strictTransportSecurity:
      process.env.NODE_ENV === "production"
        ? { maxAge: 31536000, includeSubDomains: true, preload: true }
        : false,

    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'none'"],
        frameAncestors: ["'none'"],
        baseUri: ["'none'"],
        formAction: ["'none'"],
      },
    },
  })
);


// Rate Limit
app.use("/api", apiLimiter);

app.use(express.json({ limit: "16kb" }));
app.use(cookieParser());
app.use(logger);

if (process.env.NODE_ENV !== "production") {
  app.use(
    "/api-docs",
    helmet.contentSecurityPolicy({
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", "data:"],
      },
    }),
    swaggerUi.serve,
    swaggerUi.setup(swaggerSpec)
  );
}




app.use("/api/auth", authRouter);
app.use("/api/boards", boardRouter)
app.use("/api/users", userRouter)
app.use("/api/lists", listRouter)
app.use("/api/cards", cardRouter)
app.use("/api/comments", commentRouter)
app.use("/api/activities", activityLogRouter)

app.use(NotFound);
app.use(errorHandler);

export default app;