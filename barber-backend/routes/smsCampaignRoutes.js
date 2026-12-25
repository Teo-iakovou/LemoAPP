const express = require("express");
const rateLimit = require("express-rate-limit");
const requireUser = require("../middlewares/requireUser");
const requireOwner = require("../middlewares/requireOwner");
const c = require("../controllers/smsCampaignController");

const router = express.Router();

// Bulk SMS costs money and reaches every customer: owners (lemo, teo) only.
router.use(requireUser, requireOwner);

const testLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => res.status(429).json({ message: "Πολλές δοκιμές. Δοκιμάστε ξανά σε λίγο." }),
});

router.get("/balance", c.getBalance);
router.get("/audience", c.getAudience);
router.post("/test", testLimiter, c.sendTest);
router.get("/", c.listCampaigns);
router.post("/", c.createCampaign);
router.get("/:id", c.getCampaign);
router.post("/:id/cancel", c.cancelCampaign);
router.post("/:id/resume", c.resumeCampaign);

module.exports = router;
