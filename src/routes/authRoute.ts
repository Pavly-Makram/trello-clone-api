import { Router } from "express";
import { validate } from "../middlewares/validate";
import { 
  loginSchema, 
  registerSchema, 
  forgotPasswordSchema, 
  resetPasswordSchema,
} from "../schemas";
import { 
  login, 
  register, 
  forgotPassword, 
  resetPassword,
  refresh,
  logout
} from "../controllers/authController";
import { authLimiter , refreshLimiter, loginRateLimitGuard, } from "../middlewares/rateLimiter";

const router = Router();

router.post("/register", authLimiter, validate({ body: registerSchema }), register);
router.post("/login", loginRateLimitGuard , validate({ body: loginSchema }), login);
router.post("/forgot-password", authLimiter, validate({ body: forgotPasswordSchema }), forgotPassword);
router.post("/reset-password", authLimiter, validate({ body: resetPasswordSchema }), resetPassword);
router.post("/refresh", refreshLimiter, refresh);
router.post("/logout", logout);

export default router;