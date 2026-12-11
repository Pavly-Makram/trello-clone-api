import Redis from "ioredis";
import { ENV } from "./env";

const redis = new Redis(ENV.REDIS_URL);

redis.on("connect", () => {
    console.log("⚡ Redis client connected successfully");
});

redis.on("error", (err) => {
    console.error("❌ Redis Error:", err);
});

export default redis;