const mongoose = require("mongoose");

// One row per phone per campaign. The unique index is what makes a campaign safe to
// resume or retry: a phone already marked "sent" is never messaged twice.
const smsDeliverySchema = new mongoose.Schema(
  {
    campaignId: { type: mongoose.Schema.Types.ObjectId, ref: "SmsCampaign", required: true },
    phoneKey: { type: String, required: true },
    phoneNumber: { type: String, required: true },
    customerId: { type: mongoose.Schema.Types.ObjectId, ref: "Customer" },
    customerName: { type: String, default: "" },
    status: { type: String, enum: ["sent", "failed"], required: true },
    error: { type: String, default: "" },
    messageId: { type: String, default: "" },
    attempts: { type: Number, default: 0 },
  },
  { timestamps: true }
);

smsDeliverySchema.index({ campaignId: 1, phoneKey: 1 }, { unique: true });
smsDeliverySchema.index({ campaignId: 1, status: 1 });

module.exports =
  mongoose.models.SmsDelivery || mongoose.model("SmsDelivery", smsDeliverySchema);
