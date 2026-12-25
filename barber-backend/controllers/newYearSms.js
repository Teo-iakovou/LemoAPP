const moment = require("moment-timezone");
const Customer = require("../models/customer");
const { sendSMS } = require("../utils/smsService");

// The year comes from the date of sending: it used to be typed in ("…μέσα στο 2026"),
// which would have greeted everyone with last year's number on 1/1/2027.
const newYearMessage = (year) =>
  `Η ομάδα του Lemobarbershop σας εύχεται Καλή Χρονιά! Σας ευχαριστούμε και σας περιμένουμε ξανά μέσα στο ${year}.🎉`;

/**
 * Broadcast the New Year greeting to every customer once per year.
 * Pass `{ force: true }` when triggering manually outside 1/1 Athens time.
 */
const sendNewYearSMS = async ({ force = false } = {}) => {
  const tz = "Europe/Athens";
  const nowAthens = moment().tz(tz);
  const day = nowAthens.date();
  const month = nowAthens.month() + 1; // zero-based
  const currentYear = nowAthens.year();
  const timestamp = nowAthens.format("YYYY-MM-DD HH:mm:ss");
  // Run on 1/1 → that year. Forced in late December → the year about to start.
  const greetingYear = month === 12 ? currentYear + 1 : currentYear;
  const NEW_YEAR_MESSAGE = newYearMessage(greetingYear);

  if (!force && (day !== 1 || month !== 1)) {
    console.log(
      `[${timestamp}] 🗓️ New Year broadcast skipped — not 1/1 in ${tz}.`
    );
    return { skipped: true, reason: "not-new-year" };
  }

  const customers = await Customer.find({
    phoneNumber: { $exists: true, $ne: null },
  });

  const stats = {
    totalCustomers: customers.length,
    sent: 0,
    failed: 0,
    alreadySent: 0,
  };

  for (const customer of customers) {
    const phone = customer.phoneNumber;
    if (!phone) {
      stats.failed += 1;
      continue;
    }

    const lastYear =
      customer.lastNewYearSMS &&
      moment(customer.lastNewYearSMS).tz(tz).year();

    if (lastYear === currentYear) {
      stats.alreadySent += 1;
      continue;
    }

    try {
      const result = await sendSMS(phone, NEW_YEAR_MESSAGE);

      // 429: not sent. Do NOT stamp lastNewYearSMS — that dedup is keyed by year and would
      // suppress every resend, silently dropping the message. Count it failed and move on.
      if (result?.rateLimited) {
        stats.failed += 1;
        console.warn(
          `[${timestamp}] ⏳ New Year SMS rate limited (429) for ${phone} — not marked sent.`
        );
        continue;
      }

      customer.lastNewYearSMS = nowAthens.toDate();
      await customer.save();

      if (typeof customer.logReminder === "function") {
        await customer.logReminder("new-year", {
          messageId: result?.message_id || result?.messageId || null,
          status: result?.success ? "sent" : result?.status || "sent",
          messageText: NEW_YEAR_MESSAGE,
          senderId: "Lemobarbershop",
          retryCount: 0,
        });
      }

      stats.sent += 1;
    } catch (err) {
      stats.failed += 1;
      console.error(
        `[${timestamp}] ❌ New Year SMS failed for ${phone}: ${err.message}`
      );
      if (typeof customer.logReminder === "function") {
        await customer.logReminder("new-year", {
          messageId: null,
          status: "failed",
          messageText: NEW_YEAR_MESSAGE,
          senderId: "Lemobarbershop",
          retryCount: 0,
          error: err.message,
        });
      }
    }
  }

  console.log(
    `[${timestamp}] 🎉 New Year SMS broadcast finished: ${JSON.stringify(
      stats
    )}`
  );
  return stats;
};

module.exports = { sendNewYearSMS };
