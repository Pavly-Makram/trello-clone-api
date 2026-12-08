import { Router } from "express";
import { validate } from "../middlewares/validate";
import { verifyToken } from "../middlewares/verifyToken";
import { 
  loginSchema, 
  registerSchema, 
  forgotPasswordSchema, 
  resetPasswordSchema,
  verifyTotpSetupSchema,
  verifyTotpLoginSchema,
  disableTotpSchema
} from "../schemas";
import { 
  login, 
  register, 
  forgotPassword, 
  resetPassword,
  refresh,
  logout,
  setup2FA,
  verify2FASetup,
  verify2FALogin,
  disable2FA

} from "../controllers/authController";
import { authLimiter , refreshLimiter, loginRateLimitGuard, } from "../middlewares/rateLimiter";

const router = Router();

router.post("/register", authLimiter, validate({ body: registerSchema }), register);
router.post("/login", loginRateLimitGuard , validate({ body: loginSchema }), login);
router.post("/forgot-password", authLimiter, validate({ body: forgotPasswordSchema }), forgotPassword);
router.post("/reset-password", authLimiter, validate({ body: resetPasswordSchema }), resetPassword);
router.post("/refresh", refreshLimiter, refresh);
router.post("/logout", logout);
router.post("/2fa/setup", verifyToken, authLimiter, setup2FA);
router.post("/2fa/verify-setup", verifyToken, authLimiter, validate({ body: verifyTotpSetupSchema }), verify2FASetup);
router.post("/login/2fa", authLimiter, validate({ body: verifyTotpLoginSchema }), verify2FALogin);
router.post("/2fa/disable", verifyToken, authLimiter, validate({ body: disableTotpSchema }), disable2FA);
export default router;