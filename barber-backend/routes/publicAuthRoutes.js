const express = require("express");
const {
  signup,
  login,
  requestSignupOtp,
  me,
  completeProfile,
  requestPasswordReset,
  resetPasswordWithOtp,
} = require("../controllers/publicAuthController");
const requirePublicUser = require("../middlewares/requirePublicUser");
const rateLimit = require("express-rate-limit");

// Every signup code costs an SMS. Per-phone limits live in the controller; this is a
// coarse overall cap. Requests arrive via the public site's server, so it is close to
// global: loose enough for real signups, tight enough to stop a script draining credit.
const signupOtpLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    res.status(429).json({ message: "Too many attempts. Please try again shortly.", code: "OTP_TOO_MANY" });
  },
});

const router = express.Router();

router.post("/signup/otp", signupOtpLimiter, requestSignupOtp);
router.post("/signup", signup);
router.post("/login", login);
router.get("/me", requirePublicUser, me);
router.patch("/me", requirePublicUser, completeProfile);
router.post("/forgot", requestPasswordReset);
router.post("/reset", resetPasswordWithOtp);

module.exports = router;
