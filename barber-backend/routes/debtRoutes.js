const express = require("express");
const requireUser = require("../middlewares/requireUser");
const requireCalendarOrAdmin = require("../middlewares/requireCalendarOrAdmin");
const requireOwner = require("../middlewares/requireOwner");
const {
  markUnpaid,
  undoUnpaid,
  settleDebts,
  getSummary,
  listDebts,
} = require("../controllers/debtController");

const router = express.Router();

// All staff: mark / undo / settle, and the calendar summary.
router.get("/summary", requireUser, requireCalendarOrAdmin, getSummary);
router.post("/", requireUser, requireCalendarOrAdmin, markUnpaid);
router.post("/pay", requireUser, requireCalendarOrAdmin, settleDebts);
router.delete("/:id", requireUser, requireCalendarOrAdmin, undoUnpaid);
// Owner-only list (Οφειλές page), same rule as Customer Counts / cancellations.
router.get("/", requireUser, requireOwner, listDebts);

module.exports = router;
