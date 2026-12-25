"use strict";

const Customer = require("../models/customer");
const SmsCampaign = require("../models/smsCampaign");
const SmsDelivery = require("../models/smsDelivery");
const { sendSMS } = require("../utils/smsService");

// Pace: ~4 SMS a second. Fast enough for ~500 customers in about two minutes, slow
// enough not to trip sms.to's rate limit. On a 429 we wait and retry the same phone.
const SEND_GAP_MS = 250;
const MAX_RATE_LIMIT_RETRIES = 6;
const DEFAULT_RATE_LIMIT_WAIT_MS = 5000;
const MAX_RATE_LIMIT_WAIT_MS = 60000;

const running = new Set(); // campaign ids being sent by THIS process
const cancelRequested = new Set();

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Same customer typed as "+357 99 123456" and "99123456" must count once.
function phoneKey(raw = "") {
  let digits = String(raw || "").replace(/\D+/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.startsWith("357") && digits.length === 11) digits = digits.slice(3);
  return digits;
}

// Customers with a usable phone, one entry per phone: everyone, or only the picked ones.
async function loadAudience(selection = null) {
  const filter = { phoneNumber: { $exists: true, $ne: null } };
  if (selection?.audience === "selected") filter._id = { $in: selection.customerIds || [] };
  const customers = await Customer.find(filter, { name: 1, phoneNumber: 1 }).lean();
  const byKey = new Map();
  let invalid = 0;
  for (const c of customers) {
    const key = phoneKey(c.phoneNumber);
    if (key.length < 8) {
      invalid += 1;
      continue;
    }
    if (!byKey.has(key)) byKey.set(key, c);
  }
  return {
    recipients: [...byKey.entries()].map(([key, c]) => ({
      phoneKey: key,
      phoneNumber: String(c.phoneNumber).trim(),
      customerId: c._id,
      customerName: c.name || "",
    })),
    totalCustomers: customers.length,
    duplicates: customers.length - invalid - byKey.size,
    invalid,
  };
}

async function sendOne(campaign, r) {
  let attempts = 0;
  for (;;) {
    attempts += 1;
    try {
      const result = await sendSMS(r.phoneNumber, campaign.message, {
        smsType: "campaign",
      });
      if (result?.rateLimited) {
        if (attempts > MAX_RATE_LIMIT_RETRIES) {
          return { status: "failed", error: "rate limited (429)", attempts };
        }
        const wait = Math.min(
          MAX_RATE_LIMIT_WAIT_MS,
          Number(result.retryAfterMs) || DEFAULT_RATE_LIMIT_WAIT_MS * attempts
        );
        await sleep(wait);
        continue;
      }
      return {
        status: "sent",
        messageId: String(result?.message_id || result?.messageId || ""),
        simulated: Boolean(result?.simulated),
        attempts,
      };
    } catch (err) {
      return { status: "failed", error: String(err?.message || err).slice(0, 300), attempts };
    }
  }
}

async function runCampaign(campaignId) {
  const id = String(campaignId);
  if (running.has(id)) return;
  running.add(id);
  cancelRequested.delete(id);
  try {
    const campaign = await SmsCampaign.findById(id);
    if (!campaign) return;

    const { recipients } = await loadAudience(campaign);
    const alreadySent = new Set(
      (await SmsDelivery.find({ campaignId: id, status: "sent" }, { phoneKey: 1 }).lean()).map(
        (d) => d.phoneKey
      )
    );
    const todo = recipients.filter((r) => !alreadySent.has(r.phoneKey));

    campaign.status = "sending";
    campaign.total = Math.max(campaign.total || 0, recipients.length);
    campaign.finishedAt = null;
    await campaign.save();

    for (const r of todo) {
      if (cancelRequested.has(id)) break;
      const outcome = await sendOne(campaign, r);
      const wasFailed = await SmsDelivery.findOneAndUpdate(
        { campaignId: id, phoneKey: r.phoneKey },
        {
          $set: {
            phoneNumber: r.phoneNumber,
            customerId: r.customerId,
            customerName: r.customerName,
            status: outcome.status,
            error: outcome.error || "",
            messageId: outcome.messageId || "",
          },
          $inc: { attempts: outcome.attempts || 1 },
        },
        { upsert: true, new: false }
      ).lean();

      // Counters: a retry that now succeeds moves one from "failed" to "sent".
      const inc = {};
      if (outcome.status === "sent") {
        inc.sent = 1;
        if (wasFailed?.status === "failed") inc.failed = -1;
      } else if (!wasFailed) {
        inc.failed = 1;
      }
      const set = {};
      if (outcome.simulated) set.simulated = true;
      if (outcome.error) set.lastError = outcome.error;
      if (Object.keys(inc).length || Object.keys(set).length) {
        await SmsCampaign.updateOne({ _id: id }, { ...(Object.keys(inc).length ? { $inc: inc } : {}), ...(Object.keys(set).length ? { $set: set } : {}) });
      }
      await sleep(SEND_GAP_MS);
    }

    await SmsCampaign.updateOne(
      { _id: id },
      { $set: { status: cancelRequested.has(id) ? "cancelled" : "done", finishedAt: new Date() } }
    );
  } catch (err) {
    console.error("SMS campaign failed:", err);
    await SmsCampaign.updateOne(
      { _id: id },
      { $set: { status: "interrupted", lastError: String(err?.message || err).slice(0, 300) } }
    ).catch(() => {});
  } finally {
    running.delete(id);
    cancelRequested.delete(id);
  }
}

function startCampaign(campaignId) {
  setImmediate(() => {
    runCampaign(campaignId).catch((err) => console.error("SMS campaign crashed:", err));
  });
}

function requestCancel(campaignId) {
  const id = String(campaignId);
  if (!running.has(id)) return false;
  cancelRequested.add(id);
  return true;
}

function isRunning(campaignId) {
  return running.has(String(campaignId));
}

// After a restart/redeploy nothing is sending any more: say so, so the owner can resume.
async function markInterruptedOnBoot() {
  const res = await SmsCampaign.updateMany(
    { status: "sending" },
    { $set: { status: "interrupted", lastError: "Ο server επανεκκινήθηκε κατά την αποστολή" } }
  );
  if (res?.modifiedCount) {
    console.warn(`⚠️ ${res.modifiedCount} SMS campaign(s) marked interrupted after restart.`);
  }
}

module.exports = {
  phoneKey,
  loadAudience,
  runCampaign,
  startCampaign,
  requestCancel,
  isRunning,
  markInterruptedOnBoot,
  _internals: { sendOne, SEND_GAP_MS },
};
