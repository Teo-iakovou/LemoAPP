"use strict";

const axios = require("axios");
const SmsCampaign = require("../models/smsCampaign");
const SmsDelivery = require("../models/smsDelivery");
const { sendSMS } = require("../utils/smsService");
const { smsSegments } = require("../utils/smsSegments");
const worker = require("../services/smsCampaignWorker");

const MAX_MESSAGE_LENGTH = 480;
const MAX_SELECTED = 1000;
const OBJECT_ID = /^[a-f0-9]{24}$/i;

function cleanMessage(raw) {
  return String(raw || "").replace(/\r\n/g, "\n").trim();
}

function validateMessage(message) {
  if (!message) return "Γράψτε το μήνυμα.";
  if (message.length > MAX_MESSAGE_LENGTH) {
    return `Το μήνυμα είναι πολύ μεγάλο (μέγιστο ${MAX_MESSAGE_LENGTH} χαρακτήρες).`;
  }
  return null;
}

function serialize(c) {
  if (!c) return null;
  return {
    id: String(c._id),
    message: c.message,
    parts: c.parts,
    audience: c.audience || "all",
    status: c.status,
    running: worker.isRunning(c._id),
    total: c.total,
    sent: c.sent,
    failed: c.failed,
    simulated: Boolean(c.simulated),
    createdByName: c.createdByName,
    startedAt: c.startedAt,
    finishedAt: c.finishedAt,
    lastError: c.lastError || "",
  };
}

// GET /api/sms-campaigns/balance — money left on the sms.to account.
// sms.to documents GET https://auth.sms.to/api/balance with the same API key used to send.
// Cached for a minute so the page can refresh it freely. The key never leaves the server.
let balanceCache = { at: 0, value: null };
const getBalance = async (req, res) => {
  const fresh = req.query?.refresh === "1";
  if (!fresh && balanceCache.value && Date.now() - balanceCache.at < 60 * 1000) {
    return res.json(balanceCache.value);
  }
  const key = String(process.env.SMS_TO_API_KEY || "").trim();
  if (!key) return res.json({ available: false, reason: "no-key" });
  try {
    const { data } = await axios.get("https://auth.sms.to/api/balance", {
      headers: { Authorization: `Bearer ${key}`, Accept: "application/json" },
      timeout: 8000,
    });
    // Accept the usual shapes: { balance, currency } or nested under data.
    const src = data?.data && typeof data.data === "object" ? data.data : data;
    const amount = Number(src?.balance ?? src?.amount ?? src?.credits);
    if (!Number.isFinite(amount)) {
      return res.json({ available: false, reason: "unexpected-response" });
    }
    const value = {
      available: true,
      balance: Math.round(amount * 100) / 100,
      currency: String(src?.currency || "EUR").toUpperCase(),
      checkedAt: new Date().toISOString(),
    };
    balanceCache = { at: Date.now(), value };
    res.json(value);
  } catch (err) {
    console.warn("sms.to balance check failed:", err?.response?.status || err.message);
    res.json({ available: false, reason: "provider-error" });
  }
};

// GET /api/sms-campaigns/audience — how many phones a send would reach.
const getAudience = async (req, res, next) => {
  try {
    const { recipients, totalCustomers, duplicates, invalid } = await worker.loadAudience();
    res.json({ recipients: recipients.length, totalCustomers, duplicates, invalid });
  } catch (err) {
    next(err);
  }
};

// POST /api/sms-campaigns/test { message, phone } — one SMS to check how it looks.
const sendTest = async (req, res, next) => {
  try {
    const message = cleanMessage(req.body?.message);
    const error = validateMessage(message);
    if (error) return res.status(400).json({ message: error });
    const phone = String(req.body?.phone || "").trim();
    if (worker.phoneKey(phone).length < 8) {
      return res.status(400).json({ message: "Γράψτε ένα έγκυρο κινητό για τη δοκιμή." });
    }
    const result = await sendSMS(phone, message, { smsType: "campaign-test" });
    if (result?.rateLimited) {
      return res.status(429).json({ message: "Πολλές αποστολές μαζί. Δοκιμάστε ξανά σε λίγο." });
    }
    res.json({ ok: true, simulated: Boolean(result?.simulated) });
  } catch (err) {
    next(err);
  }
};

// POST /api/sms-campaigns { message, audience: "all"|"selected", customerIds?, expectedRecipients }
const createCampaign = async (req, res, next) => {
  try {
    const message = cleanMessage(req.body?.message);
    const error = validateMessage(message);
    if (error) return res.status(400).json({ message: error });

    const active = await SmsCampaign.findOne({ status: "sending" }).lean();
    if (active) {
      return res.status(409).json({ message: "Υπάρχει ήδη αποστολή σε εξέλιξη.", campaign: serialize(active) });
    }

    const audience = req.body?.audience === "selected" ? "selected" : "all";
    let customerIds = [];
    if (audience === "selected") {
      customerIds = [...new Set((Array.isArray(req.body?.customerIds) ? req.body.customerIds : []).map(String))]
        .filter((id) => OBJECT_ID.test(id));
      if (!customerIds.length) return res.status(400).json({ message: "Διαλέξτε τουλάχιστον έναν πελάτη." });
      if (customerIds.length > MAX_SELECTED) {
        return res.status(400).json({ message: `Μέχρι ${MAX_SELECTED} επιλεγμένοι πελάτες.` });
      }
    }

    const { recipients } = await worker.loadAudience({ audience, customerIds });
    if (!recipients.length) {
      return res.status(400).json({ message: "Δεν βρέθηκε κινητό για τους παραλήπτες." });
    }
    // "All": the confirm dialog showed a number; refuse if the list changed in between.
    if (audience === "all" && Number(req.body?.expectedRecipients) !== recipients.length) {
      return res.status(409).json({
        message: "Ο αριθμός πελατών άλλαξε. Ελέγξτε ξανά και επιβεβαιώστε.",
        recipients: recipients.length,
      });
    }

    const campaign = await SmsCampaign.create({
      message,
      parts: smsSegments(message).parts,
      audience,
      customerIds,
      status: "sending",
      total: recipients.length,
      createdByUserId: req.user?._id,
      createdByName: req.user?.name || req.user?.username || "",
    });
    worker.startCampaign(campaign._id);
    res.status(201).json({ campaign: serialize(campaign) });
  } catch (err) {
    next(err);
  }
};

// GET /api/sms-campaigns — latest sends.
const listCampaigns = async (req, res, next) => {
  try {
    const items = await SmsCampaign.find({}).sort({ createdAt: -1 }).limit(15).lean();
    res.json({ campaigns: items.map(serialize) });
  } catch (err) {
    next(err);
  }
};

// GET /api/sms-campaigns/:id — progress + who failed.
const getCampaign = async (req, res, next) => {
  try {
    const c = await SmsCampaign.findById(req.params.id).lean();
    if (!c) return res.status(404).json({ message: "Δεν βρέθηκε." });
    const failures = await SmsDelivery.find(
      { campaignId: c._id, status: "failed" },
      { customerName: 1, phoneNumber: 1, error: 1 }
    )
      .limit(50)
      .lean();
    res.json({
      campaign: serialize(c),
      failures: failures.map((f) => ({ name: f.customerName, phone: f.phoneNumber, error: f.error })),
    });
  } catch (err) {
    next(err);
  }
};

// POST /api/sms-campaigns/:id/cancel
const cancelCampaign = async (req, res, next) => {
  try {
    const c = await SmsCampaign.findById(req.params.id);
    if (!c) return res.status(404).json({ message: "Δεν βρέθηκε." });
    if (!worker.requestCancel(c._id) && c.status === "sending") {
      c.status = "cancelled";
      c.finishedAt = new Date();
      await c.save();
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
};

// POST /api/sms-campaigns/:id/resume — finish an interrupted/cancelled send and retry
// failures. Phones already sent are skipped (unique delivery per phone).
const resumeCampaign = async (req, res, next) => {
  try {
    const c = await SmsCampaign.findById(req.params.id);
    if (!c) return res.status(404).json({ message: "Δεν βρέθηκε." });
    if (worker.isRunning(c._id)) return res.json({ campaign: serialize(c) });
    const other = await SmsCampaign.findOne({ status: "sending", _id: { $ne: c._id } }).lean();
    if (other) return res.status(409).json({ message: "Υπάρχει άλλη αποστολή σε εξέλιξη." });
    c.status = "sending";
    c.lastError = "";
    await c.save();
    worker.startCampaign(c._id);
    res.json({ campaign: serialize(c) });
  } catch (err) {
    next(err);
  }
};

module.exports = {
  getBalance,
  getAudience,
  sendTest,
  createCampaign,
  listCampaigns,
  getCampaign,
  cancelCampaign,
  resumeCampaign,
  MAX_MESSAGE_LENGTH,
};
