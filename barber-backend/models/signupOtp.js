const mongoose = require("mongoose");

// One pending phone verification per phone number for public-site signups.
// The code itself is never stored, only a hash. Mongo removes the doc an hour
// after `expiresAt` (TTL index), so stale codes don't pile up but the hourly
// send limit still applies in the meantime.
const signupOtpSchema = new mongoose.Schema(
  {
    phoneKey: { type: String, required: true, unique: true }, // digits only
    codeHash: { type: String, required: true },
    expiresAt: { type: Date, required: true },
    attempts: { type: Number, default: 0 }, // wrong codes entered for the current code
    lastSentAt: { type: Date, required: true },
    windowStart: { type: Date, required: true }, // start of the current 1h send window
    sendsInWindow: { type: Number, default: 0 },
  },
  { timestamps: true }
);

signupOtpSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 60 * 60 });

module.exports = mongoose.model("SignupOtp", signupOtpSchema);
