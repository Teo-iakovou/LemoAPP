const mongoose = require("mongoose");

// "Δεν πλήρωσε": a customer left without paying for an appointment. Kept in its own
// collection (with a snapshot of the appointment) so the debt survives if the appointment is
// later deleted. Appointments are paid by default; a debt exists only when staff mark one.
const debtSchema = new mongoose.Schema(
  {
    appointmentId: { type: mongoose.Schema.Types.ObjectId, index: true },
    customerName: { type: String, default: "" },
    phoneNumber: { type: String, default: "", index: true },
    bookedFor: { type: String, default: undefined },
    barber: { type: String, required: true, index: true },
    appointmentDateTime: { type: Date, required: true },
    amount: { type: Number, required: true, min: 0 },
    status: { type: String, enum: ["open", "paid"], default: "open", index: true },
    markedAt: { type: Date, default: Date.now },
    markedByUserId: { type: mongoose.Schema.Types.ObjectId, default: null },
    markedByName: { type: String, default: "" },
    paidAt: { type: Date, default: null },
    paidByName: { type: String, default: "" },
  },
  { timestamps: true }
);

debtSchema.index({ status: 1, markedAt: -1 });

module.exports = mongoose.model("Debt", debtSchema);
