const mongoose = require("mongoose");

// One bulk SMS send from the admin ("Μαζικά SMS"), e.g. holiday greetings to all customers.
const smsCampaignSchema = new mongoose.Schema(
  {
    message: { type: String, required: true, trim: true },
    parts: { type: Number, default: 1 }, // SMS per recipient
    audience: { type: String, enum: ["all", "selected"], default: "all" },
    customerIds: [{ type: mongoose.Schema.Types.ObjectId, ref: "Customer" }], // when "selected"
    status: {
      type: String,
      enum: ["sending", "done", "cancelled", "interrupted"],
      default: "sending",
      index: true,
    },
    total: { type: Number, default: 0 },
    sent: { type: Number, default: 0 },
    failed: { type: Number, default: 0 },
    simulated: { type: Boolean, default: false }, // SMS sending disabled on this server
    createdByUserId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    createdByName: { type: String, default: "" },
    startedAt: { type: Date, default: Date.now },
    finishedAt: { type: Date, default: null },
    lastError: { type: String, default: "" },
  },
  { timestamps: true }
);

module.exports =
  mongoose.models.SmsCampaign || mongoose.model("SmsCampaign", smsCampaignSchema);
