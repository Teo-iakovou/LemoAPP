const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const PublicUser = require("../models/publicUser");
const SignupOtp = require("../models/signupOtp");
const { sendSMS } = require("../utils/smsService");
const {
  normalizePhone,
  buildPhoneLookupVariants,
  upsertCustomerFromIdentity,
} = require("../utils/customerSync");

function getPublicJwtSecret() {
  const { PUBLIC_JWT_SECRET, JWT_SECRET } = process.env;
  if (PUBLIC_JWT_SECRET && PUBLIC_JWT_SECRET.trim()) return PUBLIC_JWT_SECRET.trim();
  if (JWT_SECRET && JWT_SECRET.trim()) return `${JWT_SECRET.trim()}_public`;
  throw new Error("Missing PUBLIC_JWT_SECRET or JWT_SECRET environment variable");
}

function signPublicToken(userId) {
  return jwt.sign({ publicUserId: userId }, getPublicJwtSecret(), {
    expiresIn: "30d",
  });
}

function generateOtpCode() {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

// ---- Signup phone verification (OTP by SMS) ----
const SIGNUP_OTP_TTL_MS = 10 * 60 * 1000; // code valid for 10 minutes
const SIGNUP_OTP_RESEND_MS = 60 * 1000; // at most one SMS per minute per phone
const SIGNUP_OTP_MAX_SENDS_PER_HOUR = 5;
const SIGNUP_OTP_MAX_ATTEMPTS = 5; // wrong tries before the code is burned
// Host of the public site, for SMS code autofill. Must be exactly the host the page runs on.
const SIGNUP_OTP_DOMAIN = (process.env.PUBLIC_SITE_HOST || "lemobarbershop.com").trim();

// Same key for "+357 96891124", "0035796891124" and "96891124", so the cooldown and
// the code follow the phone, not the way it was typed.
function phoneKeyFrom(normalized = "") {
  let digits = String(normalized || "").replace(/\D+/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.startsWith("357") && digits.length === 11) digits = digits.slice(3);
  return digits;
}

function hashSignupOtp(phoneKey, code) {
  return crypto
    .createHash("sha256")
    .update(`${phoneKey}:${String(code || "").trim()}`)
    .digest("hex");
}

function safeEqualHex(a = "", b = "") {
  const ba = Buffer.from(String(a), "hex");
  const bb = Buffer.from(String(b), "hex");
  return ba.length === bb.length && ba.length > 0 && crypto.timingSafeEqual(ba, bb);
}

const requestSignupOtp = async (req, res, next) => {
  try {
    const { normalized: phoneNumber, variants } = buildPhoneLookupVariants(
      req.body?.phoneNumber || req.body?.phone || ""
    );
    const phoneKey = phoneKeyFrom(phoneNumber);
    if (!phoneNumber || phoneKey.length < 8) {
      return res.status(400).json({ message: "Phone number is required", code: "PHONE_REQUIRED" });
    }

    // Don't spend an SMS on a signup that would fail anyway.
    const username = String(req.body?.username || req.body?.name || "").trim();
    if (username && (await PublicUser.findOne({ username }))) {
      return res.status(400).json({ message: "Username already exists", code: "USERNAME_TAKEN" });
    }
    if (variants.length && (await PublicUser.findOne({ $or: variants }))) {
      return res.status(400).json({ message: "Phone number already in use", code: "PHONE_IN_USE" });
    }

    const now = new Date();
    let doc = await SignupOtp.findOne({ phoneKey });

    if (doc) {
      const sinceLast = now - doc.lastSentAt;
      if (sinceLast < SIGNUP_OTP_RESEND_MS) {
        const retryAfterSec = Math.ceil((SIGNUP_OTP_RESEND_MS - sinceLast) / 1000);
        return res.status(429).json({
          message: `Wait ${retryAfterSec}s before requesting a new code`,
          code: "OTP_COOLDOWN",
          retryAfterSec,
        });
      }
      if (now - doc.windowStart > 60 * 60 * 1000) {
        doc.windowStart = now;
        doc.sendsInWindow = 0;
      }
      if (doc.sendsInWindow >= SIGNUP_OTP_MAX_SENDS_PER_HOUR) {
        return res.status(429).json({ message: "Too many codes requested", code: "OTP_TOO_MANY" });
      }
    } else {
      doc = new SignupOtp({ phoneKey, windowStart: now, sendsInWindow: 0 });
    }

    const otp = generateOtpCode();
    doc.codeHash = hashSignupOtp(phoneKey, otp);
    doc.expiresAt = new Date(now.getTime() + SIGNUP_OTP_TTL_MS);
    doc.attempts = 0;
    doc.lastSentAt = now;
    doc.sendsInWindow += 1;
    await doc.save();

    // Short on purpose: Greek text is sent as Unicode, where one SMS holds 70 characters.
    // The last line is the standard origin-bound format: Android Chrome (WebOTP) reads the
    // code straight into the page and iPhone offers it above the keyboard.
    const smsResult = await sendSMS(
      phoneNumber,
      `Κωδικός Lemo: ${otp} (ισχύει 10 λεπτά)\n\n@${SIGNUP_OTP_DOMAIN} #${otp}`
    );
    if (smsResult?.rateLimited) {
      // Not delivered: let them retry right away instead of waiting out the cooldown.
      doc.lastSentAt = new Date(0);
      doc.sendsInWindow = Math.max(0, doc.sendsInWindow - 1);
      await doc.save();
      return res.status(429).json({ message: "Too many attempts. Please try again shortly.", code: "SMS_RATE_LIMITED" });
    }

    res.status(200).json({ message: "OTP sent successfully", resendAfterSec: SIGNUP_OTP_RESEND_MS / 1000 });
  } catch (error) {
    next(error);
  }
};

// Returns null when the code is right, otherwise an error payload. Burns the code
// after too many wrong tries so it can't be guessed.
async function verifySignupOtp(phoneNumber, code) {
  const phoneKey = phoneKeyFrom(phoneNumber);
  const doc = phoneKey ? await SignupOtp.findOne({ phoneKey }) : null;
  if (!doc || doc.expiresAt <= new Date() || doc.attempts >= SIGNUP_OTP_MAX_ATTEMPTS) {
    return { status: 400, message: "Invalid or expired OTP", code: "OTP_EXPIRED" };
  }
  if (!safeEqualHex(doc.codeHash, hashSignupOtp(phoneKey, code))) {
    doc.attempts += 1;
    await doc.save();
    return doc.attempts >= SIGNUP_OTP_MAX_ATTEMPTS
      ? { status: 400, message: "Invalid or expired OTP", code: "OTP_EXPIRED" }
      : { status: 400, message: "Invalid OTP", code: "OTP_INVALID" };
  }
  return null;
}

function normalizeDobInput(input = "") {
  return String(input || "").trim();
}

function parseDob(input = "") {
  const normalized = normalizeDobInput(input);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(normalized)) {
    return { valid: false, message: "DOB must be in YYYY-MM-DD format" };
  }
  const [year, month, day] = normalized.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    Number.isNaN(date.getTime()) ||
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return { valid: false, message: "DOB is not a valid date" };
  }
  const minDate = new Date(Date.UTC(1900, 0, 1));
  const today = new Date();
  const todayUtc = new Date(
    Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate())
  );
  if (date < minDate) {
    return { valid: false, message: "DOB is out of allowed range" };
  }
  if (date > todayUtc) {
    return { valid: false, message: "DOB cannot be in the future" };
  }
  return { valid: true, value: normalized };
}

function serializePublicUser(user) {
  const dob = user?.dob ? String(user.dob) : null;
  return {
    id: user._id,
    username: user.username,
    displayName: user.displayName,
    phoneNumber: user.phoneNumber,
    role: user.role || "customer",
    dob,
    requiresDob: !dob,
  };
}

async function syncCustomerDobFromPublicUser(user) {
  const phoneNumber = user?.phoneNumber || "";
  const dob = user?.dob || "";
  if (!phoneNumber || !dob) return;

  const dobDate = new Date(`${dob}T00:00:00.000Z`);
  if (Number.isNaN(dobDate.getTime())) return;

  const fallbackName =
    String(
      user?.displayName || user?.username || normalizePhone(phoneNumber) || phoneNumber
    ).trim() || "Πελάτης";

  return upsertCustomerFromIdentity({
    name: fallbackName,
    phoneNumber,
    dateOfBirth: dobDate,
  });
}

const signup = async (req, res, next) => {
  try {
    const username = String(req.body?.username || req.body?.name || "").trim();
    const password = String(req.body?.password || "");
    const { normalized: phoneNumber, variants } = buildPhoneLookupVariants(
      req.body?.phoneNumber || req.body?.phone || ""
    );
    const dobInput = req.body?.dob;
    const displayName = req.body?.displayName || req.body?.name || username;
    const otp = String(req.body?.otp || "").trim();

    if (!username || !password || !phoneNumber || !dobInput) {
      return res.status(400).json({ message: "Username, password, phone, and dob are required" });
    }
    if (!otp) {
      return res.status(400).json({ message: "OTP is required", code: "OTP_REQUIRED" });
    }

    const parsedDob = parseDob(dobInput);
    if (!parsedDob.valid) {
      return res.status(400).json({ message: parsedDob.message });
    }

    const existingUser = await PublicUser.findOne({ username });
    if (existingUser) {
      return res.status(400).json({ message: "Username already exists" });
    }

    const existingByPhone = variants.length
      ? await PublicUser.findOne({ $or: variants })
      : null;
    if (existingByPhone) {
      return res.status(400).json({ message: "Phone number already in use", code: "PHONE_IN_USE" });
    }

    // The phone must be verified with the SMS code before the account is created.
    const otpError = await verifySignupOtp(phoneNumber, otp);
    if (otpError) {
      return res.status(otpError.status).json({ message: otpError.message, code: otpError.code });
    }

    const user = new PublicUser({
      username,
      password,
      displayName,
      phoneNumber,
      dob: parsedDob.value,
    });
    await user.save();
    await SignupOtp.deleteOne({ phoneKey: phoneKeyFrom(phoneNumber) }).catch(() => {});
    await syncCustomerDobFromPublicUser(user);

    const token = signPublicToken(user._id);

    res.status(201).json({
      message: "Account created successfully",
      token,
      user: serializePublicUser(user),
    });
  } catch (error) {
    next(error);
  }
};

const login = async (req, res, next) => {
  try {
    const identifier = req.body?.phoneNumber || req.body?.phone || req.body?.username || req.body?.name || "";
    const password = String(req.body?.password || "");

    if (!identifier || !password) {
      return res.status(400).json({ message: "Missing credentials" });
    }

    const { normalized: phoneNumber, variants } = buildPhoneLookupVariants(identifier);
    let user = null;

    if (phoneNumber) {
      user = variants.length
        ? await PublicUser.findOne({ $or: variants })
        : await PublicUser.findOne({ phoneNumber });
    }

    if (!user) {
      const username = String(identifier).trim();
      if (username) {
        user = await PublicUser.findOne({ username });
      }
    }

    if (!user) {
      return res.status(400).json({ message: "Invalid credentials" });
    }

    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      return res.status(400).json({ message: "Invalid credentials" });
    }
    if (user?.dob) {
      await syncCustomerDobFromPublicUser(user);
    }

    const token = signPublicToken(user._id);

    res.status(200).json({
      token,
      user: serializePublicUser(user),
    });
  } catch (error) {
    next(error);
  }
};

const me = async (req, res) => {
  const user = req.publicUser;
  res.status(200).json({
    user: serializePublicUser(user),
  });
};

const completeProfile = async (req, res, next) => {
  try {
    const parsedDob = parseDob(req.body?.dob);
    if (!parsedDob.valid) {
      return res.status(400).json({ message: parsedDob.message });
    }

    const user = await PublicUser.findByIdAndUpdate(
      req.publicUserId,
      { $set: { dob: parsedDob.value } },
      { new: true }
    );

    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }
    await syncCustomerDobFromPublicUser(user);

    res.status(200).json({
      message: "Profile updated",
      user: serializePublicUser(user),
    });
  } catch (error) {
    next(error);
  }
};

const requestPasswordReset = async (req, res, next) => {
  try {
    const { normalized: phoneNumber, variants } = buildPhoneLookupVariants(
      req.body?.phoneNumber || req.body?.phone || ""
    );
    if (!phoneNumber) {
      return res.status(400).json({ message: "Phone number is required" });
    }

    const user = variants.length
      ? await PublicUser.findOne({ $or: variants })
      : null;

    if (!user) {
      return res.status(404).json({ message: "No account found for this phone number" });
    }

    const otp = generateOtpCode();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

    user.resetToken = otp;
    user.resetTokenExpires = expiresAt;
    await user.save();

    const friendlyName = user.displayName || user.username || "πελάτη";
    const message = `Αγαπητέ/ή ${friendlyName}, ο κωδικός OTP είναι: ${otp}`;
    const smsResult = await sendSMS(user.phoneNumber, message);

    // 429: the OTP was NOT delivered. sendSMS no longer throws on rate limit, so returning 200
    // here would tell the user "sent" while they never receive the code. Surface it so they retry.
    if (smsResult?.rateLimited) {
      return res.status(429).json({
        error:
          "Πάρα πολλές προσπάθειες. Δοκιμάστε ξανά σε λίγο. / Too many attempts. Please try again shortly.",
      });
    }

    res.status(200).json({ message: "OTP sent successfully" });
  } catch (error) {
    next(error);
  }
};

const resetPasswordWithOtp = async (req, res, next) => {
  try {
    const { normalized: phoneNumber, variants } = buildPhoneLookupVariants(
      req.body?.phoneNumber || req.body?.phone || ""
    );
    const otp = String(req.body?.otp || "").trim();
    const newPassword = String(req.body?.password || "");

    if (!phoneNumber || !otp || !newPassword) {
      return res.status(400).json({ message: "Phone, OTP, and new password are required" });
    }

    const user = variants.length
      ? await PublicUser.findOne({
          $or: variants,
          resetToken: otp,
          resetTokenExpires: { $gt: new Date() },
        })
      : null;

    if (!user) {
      return res.status(400).json({ message: "Invalid or expired OTP" });
    }

    user.password = newPassword;
    user.resetToken = null;
    user.resetTokenExpires = null;
    await user.save();

    res.status(200).json({ message: "Password updated successfully" });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  signup,
  requestSignupOtp,
  login,
  me,
  completeProfile,
  requestPasswordReset,
  resetPasswordWithOtp,
};
