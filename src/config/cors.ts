import { CorsOptions } from "cors";
import { ENV } from "./env";

const ALLOWED_ORIGINS = new Set<string>(
  [
    ENV.CLIENT_URL,
  ].filter((origin): origin is string => Boolean(origin && origin !== "*"))
);

export const corsOptions: CorsOptions = {
  origin: (origin, callback) => {
    if (!origin) {
      return callback(null, false);
    }

    if (origin === "null") {
      return callback(null, false);
    }

    if (ALLOWED_ORIGINS.has(origin)) {
      return callback(null, true);
    }

    return callback(null, false);
  },
  credentials: true,
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization", "X-CSRF-Token"],
  maxAge: 600,
};

export default corsOptions;