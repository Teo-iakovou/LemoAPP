const Debt = require("../models/debt");
const Appointment = require("../models/appointment");
const Customer = require("../models/customer");
const { resolveBarberScope } = require("../utils/appointmentScope");
const { isOwner } = require("../utils/ownerAccess");

// Barbers may mark/undo "Δεν πλήρωσε" from the appointment's start time until 24h after it.
// Owners (Customer Counts list: lemo, teo) have no time limit.
const MARK_WINDOW_MS = 24 * 60 * 60 * 1000;
const MAX_AMOUNT = 1000;
const BARBERS = ["ΛΕΜΟ", "ΦΟΡΟΥ", "ΚΟΥΣΙΗΣ"];

const phoneKey = (phone) => String(phone || "").replace(/\D+/g, "").slice(-8);
const staffName = (user) => (user ? user.barberName || user.username || "" : "");

function windowState(appointment, user) {
  const start = new Date(appointment.appointmentDateTime).getTime();
  const now = Date.now();
  if (now < start) return { ok: false, message: "Μπορεί να σημειωθεί μόνο αφού έρθει η ώρα του ραντεβού." };
  if (isOwner(user)) return { ok: true };
  if (now > start + MARK_WINDOW_MS) {
    return { ok: false, message: "Πέρασαν 24 ώρες από το ραντεβού — θεωρείται πληρωμένο." };
  }
  return { ok: true };
}

function parseAmount(value) {
  const n = Math.round(Number(value) * 100) / 100;
  if (!Number.isFinite(n) || n <= 0 || n > MAX_AMOUNT) return null;
  return n;
}

const serialize = (d) => ({
  _id: d._id,
  appointmentId: d.appointmentId,
  customerName: d.customerName,
  phoneNumber: d.phoneNumber,
  bookedFor: d.bookedFor,
  barber: d.barber,
  appointmentDateTime: d.appointmentDateTime,
  amount: d.amount,
  status: d.status,
  markedAt: d.markedAt,
  markedByName: d.markedByName,
  paidAt: d.paidAt,
  paidByName: d.paidByName,
});

// POST /api/debts { appointmentId, amount } — mark "Δεν πλήρωσε" (or change the amount of an
// existing open debt for that appointment).
const markUnpaid = async (req, res, next) => {
  try {
    const scope = resolveBarberScope(req.user);
    if (scope.status) return res.status(scope.status).json({ message: scope.message });
    const amount = parseAmount(req.body?.amount);
    if (amount == null) return res.status(400).json({ message: "Μη έγκυρο ποσό." });

    const appointment = await Appointment.findById(req.body?.appointmentId).lean();
    if (!appointment) return res.status(404).json({ message: "Appointment not found" });
    if (appointment.type !== "appointment") {
      return res.status(400).json({ message: "Μόνο ραντεβού μπορούν να σημειωθούν." });
    }
    if (scope.barber && appointment.barber !== scope.barber) {
      return res.status(403).json({ message: "Insufficient permissions" });
    }
    const win = windowState(appointment, req.user);
    if (!win.ok) return res.status(400).json({ message: win.message });

    const existing = await Debt.findOne({ appointmentId: appointment._id, status: "open" });
    if (existing) {
      existing.amount = amount;
      await existing.save();
      return res.json({ debt: serialize(existing) });
    }
    const debt = await Debt.create({
      appointmentId: appointment._id,
      customerName: appointment.customerName || "",
      phoneNumber: appointment.phoneNumber || "",
      bookedFor: appointment.bookedFor || undefined,
      barber: appointment.barber,
      appointmentDateTime: appointment.appointmentDateTime,
      amount,
      markedByUserId: req.user._id,
      markedByName: staffName(req.user),
    });
    res.status(201).json({ debt: serialize(debt) });
  } catch (error) {
    next(error);
  }
};

// DELETE /api/debts/:id — undo a mistaken mark (open debts only, same time window).
const undoUnpaid = async (req, res, next) => {
  try {
    const scope = resolveBarberScope(req.user);
    if (scope.status) return res.status(scope.status).json({ message: scope.message });
    const debt = await Debt.findById(req.params.id);
    if (!debt) return res.status(404).json({ message: "Debt not found" });
    if (debt.status !== "open") {
      return res.status(400).json({ message: "Η οφειλή έχει ήδη εξοφληθεί." });
    }
    if (scope.barber && debt.barber !== scope.barber) {
      return res.status(403).json({ message: "Insufficient permissions" });
    }
    const win = windowState(debt, req.user);
    if (!win.ok) return res.status(400).json({ message: win.message });
    await Debt.deleteOne({ _id: debt._id });
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
};

// POST /api/debts/pay { ids: [...] } — settle one or more open debts. Any staff member can
// settle (the customer may pay a different barber at their next visit).
const settleDebts = async (req, res, next) => {
  try {
    const scope = resolveBarberScope(req.user);
    if (scope.status) return res.status(scope.status).json({ message: scope.message });
    const ids = Array.isArray(req.body?.ids) ? req.body.ids.slice(0, 100) : [];
    if (!ids.length) return res.status(400).json({ message: "No debts given." });
    const result = await Debt.updateMany(
      { _id: { $in: ids }, status: "open" },
      { $set: { status: "paid", paidAt: new Date(), paidByName: staffName(req.user) } }
    );
    res.json({ settled: result.modifiedCount || 0 });
  } catch (error) {
    next(error);
  }
};

// GET /api/debts/summary — open debts for the calendar (all staff):
// { byPhone: { "<last 8>": { total, count, ids } }, byAppointment: { "<apptId>": debt },
//   canMarkLate }
const getSummary = async (req, res, next) => {
  try {
    const rows = await Debt.find({ status: "open" })
      .select("appointmentId phoneNumber amount barber appointmentDateTime markedAt status")
      .lean();
    const byPhone = {};
    const byAppointment = {};
    rows.forEach((d) => {
      const key = phoneKey(d.phoneNumber);
      if (key) {
        const entry = (byPhone[key] = byPhone[key] || { total: 0, count: 0, ids: [] });
        entry.total = Math.round((entry.total + d.amount) * 100) / 100;
        entry.count += 1;
        entry.ids.push(String(d._id));
      }
      if (d.appointmentId) {
        byAppointment[String(d.appointmentId)] = {
          _id: d._id,
          amount: d.amount,
          appointmentDateTime: d.appointmentDateTime,
        };
      }
    });
    res.json({ byPhone, byAppointment, canMarkLate: isOwner(req.user) });
  } catch (error) {
    next(error);
  }
};

// GET /api/debts?status=open|paid&barber=ΛΕΜΟ&page=1&limit=50 — owner only (Οφειλές page).
const listDebts = async (req, res, next) => {
  try {
    const status = req.query.status === "paid" ? "paid" : "open";
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(200, Math.max(1, parseInt(req.query.limit, 10) || 50));
    const query = { status };
    if (BARBERS.includes(req.query.barber)) query.barber = req.query.barber;
    const sort = status === "paid" ? { paidAt: -1 } : { appointmentDateTime: -1 };
    const [rows, total, sums] = await Promise.all([
      Debt.find(query).sort(sort).skip((page - 1) * limit).limit(limit).lean(),
      Debt.countDocuments(query),
      Debt.aggregate([
        { $match: query },
        { $group: { _id: null, amount: { $sum: "$amount" }, phones: { $addToSet: "$phoneNumber" } } },
      ]),
    ]);
    res.json({
      items: rows.map(serialize),
      total,
      page,
      limit,
      totalAmount: Math.round((sums[0]?.amount || 0) * 100) / 100,
      customers: sums[0]?.phones?.length || 0,
    });
  } catch (error) {
    next(error);
  }
};

// GET /api/customers/:id/debts — owner only: all debts (open + paid) for the customer's phone.
const listCustomerDebts = async (req, res, next) => {
  try {
    const customer = await Customer.findById(req.params.id).select("phoneNumber").lean();
    if (!customer) return res.status(404).json({ message: "Customer not found." });
    const digits = phoneKey(customer.phoneNumber);
    if (!digits) return res.json({ items: [] });
    const rows = await Debt.find({ phoneNumber: new RegExp(`${digits}$`) })
      .sort({ appointmentDateTime: -1 })
      .limit(200)
      .lean();
    res.json({ items: rows.map(serialize) });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  markUnpaid,
  undoUnpaid,
  settleDebts,
  getSummary,
  listDebts,
  listCustomerDebts,
  MARK_WINDOW_MS,
};
