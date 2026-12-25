import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  fetchSmsAudience,
  fetchSmsCampaigns,
  fetchSmsCampaign,
  sendSmsTest,
  startSmsCampaign,
  cancelSmsCampaign,
  resumeSmsCampaign,
} from "../utils/api";
import { smsSegments } from "../utils/smsSegments";

const TZ = "Europe/Athens";
const MAX_LENGTH = 480;
const fmt = (v) =>
  v
    ? new Date(v).toLocaleString("el-GR", {
        timeZone: TZ,
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "";

// Short on purpose: with Greek text one SMS holds 70 characters.
function templates() {
  const now = new Date();
  const year = now.getMonth() === 11 ? now.getFullYear() + 1 : now.getFullYear();
  return [
    { label: "🎄 Χριστούγεννα", text: "Καλά Χριστούγεννα από το Lemo Barbershop! 🎄" },
    { label: "🎉 Πρωτοχρονιά", text: `Καλή Χρονιά! Ευτυχισμένο ${year} από το Lemo Barbershop 🎉` },
    { label: "🎄🎉 Και τα δύο", text: `Καλά Χριστούγεννα & Ευτυχισμένο ${year} από το Lemo Barbershop!` },
    { label: "🐣 Πάσχα", text: "Καλό Πάσχα & Χρόνια Πολλά από το Lemo Barbershop! 🐣" },
  ];
}

const STATUS = {
  sending: { text: "Αποστολή σε εξέλιξη", cls: "text-sky-300" },
  done: { text: "Ολοκληρώθηκε", cls: "text-emerald-300" },
  cancelled: { text: "Ακυρώθηκε", cls: "text-amber-300" },
  interrupted: { text: "Διακόπηκε", cls: "text-rose-300" },
};

function PhoneBubble({ text }) {
  return (
    <div className="rounded-2xl bg-[#0b0d12] p-4">
      <div className="mb-2 text-center text-[11px] text-gray-500">Lemo Barber · SMS</div>
      <div className="max-w-[85%] whitespace-pre-wrap break-words rounded-2xl rounded-bl-md bg-[#2a2f3a] px-3.5 py-2.5 text-[15px] leading-snug text-gray-100">
        {text || <span className="text-gray-500">Το μήνυμά σας…</span>}
      </div>
    </div>
  );
}

function Progress({ c }) {
  const done = c.sent + c.failed;
  const pct = c.total ? Math.min(100, Math.round((done / c.total) * 100)) : 0;
  return (
    <div>
      <div className="mb-1.5 flex justify-between text-sm">
        <span className="text-gray-300">
          {done} / {c.total}
        </span>
        <span className="font-semibold">{pct}%</span>
      </div>
      <div className="h-2.5 overflow-hidden rounded-full bg-white/10">
        <div className="h-full rounded-full bg-[#a78bfa] transition-all duration-500" style={{ width: `${pct}%` }} />
      </div>
      <div className="mt-2 flex gap-4 text-sm">
        <span className="text-emerald-300">✓ {c.sent} στάλθηκαν</span>
        {c.failed > 0 && <span className="text-rose-300">✕ {c.failed} απέτυχαν</span>}
      </div>
    </div>
  );
}

// Owner-only: holiday greetings (or any notice) to every customer, sent through sms.to
// by the backend — no need to open the sms.to website.
export default function SmsCampaignPage() {
  const [audience, setAudience] = useState(null);
  const [campaigns, setCampaigns] = useState([]);
  const [message, setMessage] = useState("");
  const [testPhone, setTestPhone] = useState("");
  const [testState, setTestState] = useState({ busy: false, msg: "", ok: false });
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmChecked, setConfirmChecked] = useState(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState("");
  const [forbidden, setForbidden] = useState(false);
  const [loading, setLoading] = useState(true);
  const [failures, setFailures] = useState({ id: null, items: [] });
  const pollRef = useRef(null);

  const seg = useMemo(() => smsSegments(message), [message]);
  const recipients = audience?.recipients || 0;
  const totalSms = recipients * (seg.parts || 0);
  const active = campaigns.find((c) => c.status === "sending");
  const latest = campaigns[0];

  const loadAll = useCallback(async () => {
    try {
      const [a, list] = await Promise.all([fetchSmsAudience(), fetchSmsCampaigns()]);
      setAudience(a);
      setCampaigns(list.campaigns || []);
      setError("");
    } catch (e) {
      if (e.status === 403) setForbidden(true);
      else setError(e.message || "Αποτυχία φόρτωσης.");
    }
  }, []);

  useEffect(() => {
    loadAll().finally(() => setLoading(false));
  }, [loadAll]);

  // Live progress while a send is running.
  useEffect(() => {
    clearInterval(pollRef.current);
    if (!active) return undefined;
    pollRef.current = setInterval(async () => {
      try {
        const list = await fetchSmsCampaigns();
        setCampaigns(list.campaigns || []);
      } catch {}
    }, 2000);
    return () => clearInterval(pollRef.current);
  }, [active?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const loadFailures = async (id) => {
    if (failures.id === id) return setFailures({ id: null, items: [] });
    try {
      const res = await fetchSmsCampaign(id);
      setFailures({ id, items: res.failures || [] });
    } catch {}
  };

  const doTest = async () => {
    setTestState({ busy: true, msg: "", ok: false });
    try {
      const res = await sendSmsTest(message, testPhone);
      setTestState({
        busy: false,
        ok: true,
        msg: res.simulated ? "Δοκιμαστική λειτουργία: δεν στάλθηκε πραγματικό SMS." : "Στάλθηκε! Δείτε το κινητό σας.",
      });
    } catch (e) {
      setTestState({ busy: false, ok: false, msg: e.message || "Αποτυχία." });
    }
  };

  const doSend = async () => {
    setStarting(true);
    setError("");
    try {
      await startSmsCampaign(message, recipients);
      setConfirmOpen(false);
      setConfirmChecked(false);
      await loadAll();
    } catch (e) {
      setError(e.message || "Αποτυχία.");
      if (e.status === 409) await loadAll();
    } finally {
      setStarting(false);
    }
  };

  const act = async (fn, id) => {
    try {
      await fn(id);
      await loadAll();
    } catch (e) {
      setError(e.message || "Αποτυχία.");
    }
  };

  if (forbidden) {
    return <div className="p-6 text-center text-gray-300">Δεν έχετε πρόσβαση σε αυτή τη σελίδα.</div>;
  }

  const canSend = message.trim() && message.length <= MAX_LENGTH && recipients > 0 && !active;

  return (
    <div className="mx-auto w-full max-w-3xl p-2 text-white sm:p-6">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">ΜΑΖΙΚΑ SMS</h1>
          <p className="mt-1 text-sm text-gray-300">
            Ευχές ή ανακοινώσεις σε όλους τους πελάτες με κινητό, κατευθείαν από εδώ.
          </p>
        </div>
        <a
          href="https://app.sms.to/app#/"
          target="_blank"
          rel="noopener noreferrer"
          className="text-sm text-gray-400 underline-offset-4 hover:text-white hover:underline"
        >
          Υπόλοιπο & ανανέωση στο sms.to ↗
        </a>
      </div>

      {loading ? (
        <div className="py-10 text-center text-[#a78bfa]">Φόρτωση…</div>
      ) : (
        <>
          {/* Live / last send */}
          {latest && (latest.status !== "done" || Date.now() - new Date(latest.finishedAt || 0) < 6 * 3600e3) && (
            <section className="mb-5 rounded-2xl border border-white/10 bg-[#161a23] p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <span className={`font-semibold ${STATUS[latest.status]?.cls || ""}`}>
                  {STATUS[latest.status]?.text || latest.status}
                  {latest.simulated && <span className="ml-2 text-xs text-amber-300">(δοκιμαστική λειτουργία)</span>}
                </span>
                <span className="text-xs text-gray-400">{fmt(latest.startedAt)}</span>
              </div>
              <p className="mb-3 line-clamp-2 text-sm text-gray-300">«{latest.message}»</p>
              <Progress c={latest} />
              <div className="mt-3 flex flex-wrap gap-2">
                {latest.status === "sending" && (
                  <button
                    type="button"
                    onClick={() => act(cancelSmsCampaign, latest.id)}
                    className="rounded-lg border border-rose-400/40 px-3 py-2 text-sm font-semibold text-rose-200 hover:bg-rose-500/10"
                  >
                    Διακοπή αποστολής
                  </button>
                )}
                {(latest.status === "interrupted" || latest.status === "cancelled" || (latest.status === "done" && latest.failed > 0)) && (
                  <button
                    type="button"
                    onClick={() => act(resumeSmsCampaign, latest.id)}
                    disabled={Boolean(active)}
                    className="rounded-lg bg-[#a78bfa] px-3 py-2 text-sm font-semibold text-black hover:bg-[#b9a3fb] disabled:opacity-50"
                  >
                    {latest.status === "done" ? "Ξαναδοκίμασε τα αποτυχημένα" : "Συνέχεια αποστολής"}
                  </button>
                )}
                {latest.failed > 0 && (
                  <button
                    type="button"
                    onClick={() => loadFailures(latest.id)}
                    className="rounded-lg border border-white/15 px-3 py-2 text-sm text-gray-200 hover:bg-white/10"
                  >
                    {failures.id === latest.id ? "Απόκρυψη" : "Ποιοι απέτυχαν"}
                  </button>
                )}
              </div>
              {failures.id === latest.id && (
                <ul className="mt-3 max-h-48 space-y-1 overflow-y-auto text-sm">
                  {failures.items.map((f, i) => (
                    <li key={i} className="flex justify-between gap-3 rounded bg-white/5 px-3 py-1.5">
                      <span className="truncate">{f.name || "—"} · {f.phone}</span>
                      <span className="shrink-0 text-xs text-rose-300">{f.error}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          {/* Compose */}
          <section className="rounded-2xl border border-white/10 bg-[#161a23] p-4 sm:p-5">
            <div className="mb-4 flex items-center justify-between gap-3 rounded-xl bg-white/5 px-4 py-3">
              <span className="text-sm text-gray-300">Παραλήπτες</span>
              <span className="text-xl font-bold tabular-nums">{recipients}</span>
            </div>

            <div className="mb-2 text-xs uppercase tracking-wider text-gray-400">Έτοιμα μηνύματα</div>
            <div className="mb-4 flex flex-wrap gap-2">
              {templates().map((tpl) => (
                <button
                  key={tpl.label}
                  type="button"
                  onClick={() => setMessage(tpl.text)}
                  className="rounded-full border border-white/15 px-3 py-1.5 text-sm hover:border-[#a78bfa] hover:bg-[#a78bfa]/10"
                >
                  {tpl.label}
                </button>
              ))}
            </div>

            <textarea
              value={message}
              onChange={(e) => setMessage(e.target.value.slice(0, MAX_LENGTH))}
              rows={4}
              placeholder="Γράψτε το μήνυμα…"
              className="w-full resize-y rounded-xl border border-white/15 bg-[#0f1219] px-4 py-3 text-base text-white placeholder:text-gray-500 focus:border-[#a78bfa] focus:outline-none"
            />
            <div className="mt-1.5 flex flex-wrap justify-between gap-2 text-xs">
              <span className={seg.parts > 1 ? "text-amber-300" : "text-gray-400"}>
                {seg.length} χαρακτήρες · <b>{seg.parts || 0} SMS</b> ανά πελάτη
                {seg.parts > 0 && <> · σύνολο ≈ <b>{totalSms}</b> SMS</>}
              </span>
              <span className="text-gray-500">
                {seg.encoding === "Unicode" ? "Ελληνικά/emoji: 70 χαρακτήρες ανά SMS" : "Λατινικά: 160 χαρακτήρες ανά SMS"}
              </span>
            </div>
            {seg.parts > 1 && (
              <p className="mt-2 rounded-lg border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                Το μήνυμα θα σταλεί σε {seg.parts} κομμάτια, άρα κοστίζει {seg.parts} φορές περισσότερο. Για 1 SMS κρατήστε το έως{" "}
                {seg.encoding === "Unicode" ? 70 : 160} χαρακτήρες.
              </p>
            )}

            <div className="mt-4">
              <div className="mb-2 text-xs uppercase tracking-wider text-gray-400">Προεπισκόπηση</div>
              <PhoneBubble text={message} />
            </div>

            {/* Test */}
            <div className="mt-4 rounded-xl border border-white/10 p-3">
              <div className="mb-2 text-sm font-semibold">Δοκιμή πρώτα σε εσάς</div>
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  type="tel"
                  inputMode="tel"
                  value={testPhone}
                  onChange={(e) => setTestPhone(e.target.value)}
                  placeholder="Το κινητό σας"
                  className="min-w-0 flex-1 rounded-lg border border-white/15 bg-[#0f1219] px-3 py-2.5 text-base text-white placeholder:text-gray-500 focus:border-[#a78bfa] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={doTest}
                  disabled={!message.trim() || !testPhone.trim() || testState.busy}
                  className="rounded-lg border border-white/20 px-4 py-2.5 text-sm font-semibold hover:bg-white/10 disabled:opacity-50"
                >
                  {testState.busy ? "Αποστολή…" : "Στείλε δοκιμή"}
                </button>
              </div>
              {testState.msg && (
                <p className={`mt-2 text-sm ${testState.ok ? "text-emerald-300" : "text-rose-300"}`}>{testState.msg}</p>
              )}
            </div>

            {error && <p className="mt-4 rounded-lg bg-rose-500/10 px-3 py-2 text-sm text-rose-200">{error}</p>}

            <button
              type="button"
              onClick={() => setConfirmOpen(true)}
              disabled={!canSend}
              className="mt-5 flex h-12 w-full items-center justify-center rounded-xl bg-[#a78bfa] text-base font-bold text-black transition hover:bg-[#b9a3fb] disabled:cursor-not-allowed disabled:opacity-40"
            >
              {active ? "Περιμένετε να τελειώσει η τρέχουσα αποστολή" : `Αποστολή σε ${recipients} πελάτες`}
            </button>
          </section>

          {/* History */}
          {campaigns.length > 0 && (
            <section className="mt-6">
              <h2 className="mb-2 text-sm font-semibold uppercase tracking-wider text-gray-400">Ιστορικό</h2>
              <ul className="space-y-2">
                {campaigns.map((c) => (
                  <li key={c.id} className="rounded-xl border border-white/10 bg-[#161a23] px-4 py-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="text-gray-400">
                        {fmt(c.startedAt)}
                        {c.createdByName ? ` · ${c.createdByName}` : ""}
                      </span>
                      <span className={STATUS[c.status]?.cls}>{STATUS[c.status]?.text}</span>
                    </div>
                    <p className="mt-1 line-clamp-2 text-sm">«{c.message}»</p>
                    <p className="mt-1 text-xs text-gray-400">
                      {c.sent}/{c.total} στάλθηκαν{c.failed ? ` · ${c.failed} απέτυχαν` : ""} · {c.parts} SMS/πελάτη
                      {c.simulated ? " · δοκιμαστικά" : ""}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}

      {/* Confirm */}
      {confirmOpen && (
        <div className="fixed inset-0 z-[1300] flex items-end justify-center bg-black/70 p-0 sm:items-center sm:p-4">
          <div className="max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-white/10 bg-[#161a23] p-5 shadow-2xl sm:rounded-3xl">
            <h3 className="text-lg font-bold">Επιβεβαίωση αποστολής</h3>
            <p className="mt-1 text-sm text-gray-300">
              Το μήνυμα θα σταλεί <b>τώρα</b> σε <b>{recipients}</b> πελάτες ({totalSms} SMS συνολικά). Δεν αναιρείται.
            </p>
            <div className="mt-4">
              <PhoneBubble text={message} />
            </div>
            <label className="mt-4 flex cursor-pointer items-start gap-3 rounded-xl bg-white/5 p-3 text-sm">
              <input
                type="checkbox"
                checked={confirmChecked}
                onChange={(e) => setConfirmChecked(e.target.checked)}
                className="mt-0.5 h-5 w-5 accent-[#a78bfa]"
              />
              <span>Ναι, να σταλεί σε {recipients} πελάτες.</span>
            </label>
            <div className="mt-4 grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => {
                  setConfirmOpen(false);
                  setConfirmChecked(false);
                }}
                className="h-11 rounded-xl border border-white/20 font-semibold hover:bg-white/10"
              >
                Άκυρο
              </button>
              <button
                type="button"
                onClick={doSend}
                disabled={!confirmChecked || starting}
                className="h-11 rounded-xl bg-[#a78bfa] font-bold text-black hover:bg-[#b9a3fb] disabled:opacity-40"
              >
                {starting ? "Ξεκινάει…" : "Αποστολή"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
