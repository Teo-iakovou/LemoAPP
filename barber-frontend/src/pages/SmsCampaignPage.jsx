import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  fetchSmsAudience,
  fetchSmsBalance,
  fetchSmsCampaigns,
  fetchSmsCampaign,
  startSmsCampaign,
  fetchCustomers,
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
  const [mode, setMode] = useState("all"); // "all" | "selected"
  const [allCustomers, setAllCustomers] = useState(null);
  const [picked, setPicked] = useState([]); // [{ _id, name, phoneNumber }]
  const [search, setSearch] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmChecked, setConfirmChecked] = useState(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState("");
  const [forbidden, setForbidden] = useState(false);
  const [loading, setLoading] = useState(true);
  const [balance, setBalance] = useState(null); // { available, balance, currency, checkedAt }
  const [balanceBusy, setBalanceBusy] = useState(false);
  const [failures, setFailures] = useState({ id: null, items: [] });
  const pollRef = useRef(null);

  const seg = useMemo(() => smsSegments(message), [message]);
  const recipients = mode === "all" ? audience?.recipients || 0 : picked.length;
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

  const loadBalance = useCallback(async (refresh = false) => {
    setBalanceBusy(true);
    try {
      setBalance(await fetchSmsBalance(refresh));
    } catch {
      setBalance({ available: false });
    } finally {
      setBalanceBusy(false);
    }
  }, []);

  useEffect(() => {
    loadBalance(false);
  }, [loadBalance]);

  // When a send finishes, show the new balance.
  const lastStatusRef = useRef(null);
  useEffect(() => {
    const s = campaigns[0]?.status;
    if (lastStatusRef.current === "sending" && s && s !== "sending") loadBalance(true);
    lastStatusRef.current = s || null;
  }, [campaigns, loadBalance]);

  useEffect(() => {
    if (mode !== "selected" || allCustomers) return;
    fetchCustomers().then((list) =>
      setAllCustomers(
        (Array.isArray(list) ? list : [])
          .filter((c) => c?._id && c?.phoneNumber)
          .map((c) => ({ _id: c._id, name: c.name || "", phoneNumber: String(c.phoneNumber) }))
      )
    );
  }, [mode, allCustomers]);

  const matches = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q || !allCustomers) return [];
    const digits = q.replace(/\D+/g, "");
    const pickedIds = new Set(picked.map((p) => p._id));
    return allCustomers
      .filter(
        (c) =>
          !pickedIds.has(c._id) &&
          (c.name.toLowerCase().includes(q) || (digits.length >= 3 && c.phoneNumber.replace(/\D+/g, "").includes(digits)))
      )
      .slice(0, 8);
  }, [search, allCustomers, picked]);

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

  const doSend = async () => {
    setStarting(true);
    setError("");
    try {
      await startSmsCampaign({
        message,
        audience: mode,
        customerIds: mode === "selected" ? picked.map((p) => p._id) : [],
        expectedRecipients: recipients,
      });
      setConfirmOpen(false);
      setConfirmChecked(false);
      if (mode === "selected") setPicked([]);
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
            Γράψτε ένα μήνυμα και στείλτε το σε όλους ή σε όποιους πελάτες θέλετε.
          </p>
        </div>
      </div>

      <section className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-gradient-to-br from-[#a78bfa]/15 to-transparent px-4 py-3">
        <div>
          <div className="text-xs uppercase tracking-wider text-gray-400">Υπόλοιπο sms.to</div>
          <div className="mt-0.5 text-2xl font-bold tabular-nums">
            {balance === null ? (
              <span className="text-gray-500">…</span>
            ) : balance.available ? (
              balance.balance.toLocaleString("el-GR", {
                style: "currency",
                currency: balance.currency || "EUR",
              })
            ) : (
              <span className="text-base font-semibold text-gray-400">Μη διαθέσιμο</span>
            )}
          </div>
          {balance?.available && balance.balance < 5 && (
            <div className="mt-0.5 text-xs text-amber-300">Χαμηλό υπόλοιπο: κάντε ανανέωση πριν από μεγάλη αποστολή.</div>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => loadBalance(true)}
            disabled={balanceBusy}
            title="Ανανέωση υπολοίπου"
            className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/15 text-lg hover:bg-white/10 disabled:opacity-50"
          >
            <span className={balanceBusy ? "inline-block animate-spin" : ""}>↻</span>
          </button>
          <a
            href="https://app.sms.to/app#/"
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-lg border border-white/15 px-3 py-2 text-sm text-gray-200 hover:bg-white/10"
          >
            Φόρτιση ↗
          </a>
        </div>
      </section>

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
            <div className="mb-2 text-xs uppercase tracking-wider text-gray-400">Σε ποιους</div>
            <div className="mb-3 grid grid-cols-2 gap-2">
              {[
                ["all", `Όλοι οι πελάτες (${audience?.recipients || 0})`],
                ["selected", "Επιλεγμένοι πελάτες"],
              ].map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setMode(value)}
                  className={`rounded-xl border px-3 py-2.5 text-sm font-semibold transition ${
                    mode === value
                      ? "border-[#a78bfa] bg-[#a78bfa]/20 text-white"
                      : "border-white/15 text-gray-300 hover:bg-white/10"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {mode === "selected" && (
              <div className="mb-4">
                {picked.length > 0 && (
                  <div className="mb-2 flex flex-wrap gap-2">
                    {picked.map((p) => (
                      <span key={p._id} className="inline-flex items-center gap-1.5 rounded-full bg-[#a78bfa]/20 py-1 pl-3 pr-1 text-sm">
                        {p.name || p.phoneNumber}
                        <button
                          type="button"
                          aria-label={`Αφαίρεση ${p.name}`}
                          onClick={() => setPicked((prev) => prev.filter((x) => x._id !== p._id))}
                          className="flex h-6 w-6 items-center justify-center rounded-full hover:bg-white/15"
                        >
                          ✕
                        </button>
                      </span>
                    ))}
                  </div>
                )}
                <div className="relative">
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder={allCustomers ? "Αναζήτηση πελάτη (όνομα ή κινητό)…" : "Φόρτωση πελατών…"}
                    disabled={!allCustomers}
                    className="w-full rounded-xl border border-white/15 bg-[#0f1219] px-4 py-3 text-base text-white placeholder:text-gray-500 focus:border-[#a78bfa] focus:outline-none"
                  />
                  {matches.length > 0 && (
                    <ul className="absolute left-0 right-0 top-full z-20 mt-1 max-h-72 overflow-y-auto rounded-xl border border-white/10 bg-[#1d2230] shadow-2xl">
                      {matches.map((c) => (
                        <li key={c._id}>
                          <button
                            type="button"
                            onClick={() => {
                              setPicked((prev) => [...prev, c]);
                              setSearch("");
                            }}
                            className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left hover:bg-white/10"
                          >
                            <span className="truncate">{c.name || "—"}</span>
                            <span className="shrink-0 text-sm text-gray-400">{c.phoneNumber}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            )}

            <div className="mb-2 text-xs uppercase tracking-wider text-gray-400">Μήνυμα</div>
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

            {error && <p className="mt-4 rounded-lg bg-rose-500/10 px-3 py-2 text-sm text-rose-200">{error}</p>}

            <button
              type="button"
              onClick={() => setConfirmOpen(true)}
              disabled={!canSend}
              className="mt-5 flex h-12 w-full items-center justify-center rounded-xl bg-[#a78bfa] text-base font-bold text-black transition hover:bg-[#b9a3fb] disabled:cursor-not-allowed disabled:opacity-40"
            >
              {active
                ? "Περιμένετε να τελειώσει η τρέχουσα αποστολή"
                : mode === "selected" && picked.length === 1
                ? `Αποστολή σε ${picked[0].name || picked[0].phoneNumber}`
                : mode === "selected" && !picked.length
                ? "Διαλέξτε πελάτες"
                : `Αποστολή σε ${recipients} πελάτες`}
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
                      {c.audience === "selected" ? "Επιλεγμένοι · " : "Όλοι · "}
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
              Το μήνυμα θα σταλεί <b>τώρα</b> σε{" "}
              <b>{mode === "selected" && picked.length === 1 ? picked[0].name || picked[0].phoneNumber : `${recipients} πελάτες`}</b>{" "}
              ({totalSms} SMS συνολικά). Δεν αναιρείται.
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
              <span>
                Ναι, να σταλεί{" "}
                {mode === "selected" && picked.length === 1 ? `στον/στην ${picked[0].name || picked[0].phoneNumber}` : `σε ${recipients} πελάτες`}.
              </span>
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
