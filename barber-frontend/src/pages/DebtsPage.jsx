import { useCallback, useEffect, useState } from "react";
import { fetchDebts, settleDebts } from "../utils/api";

const TZ = "Europe/Athens";
const PAGE_SIZE = 50;
const BARBER_FILTERS = [
  ["", "Όλοι"],
  ["ΛΕΜΟ", "ΛΕΜΟ"],
  ["ΦΟΡΟΥ", "ΦΟΡΟΥ"],
  ["ΚΟΥΣΙΗΣ", "ΚΟΥΣΙΗΣ"],
];
const BARBER_TEXT = { ΛΕΜΟ: "text-[#a78bfa]", ΦΟΡΟΥ: "text-orange-400", ΚΟΥΣΙΗΣ: "text-teal-400" };
const euro = (n) => `${Number(n || 0).toLocaleString("el-GR", { maximumFractionDigits: 2 })}€`;
const fmt = (v) =>
  new Date(v).toLocaleString("el-GR", {
    timeZone: TZ,
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

// Owner-only: every "Δεν πλήρωσε" debt — open ones to collect, and the paid history.
export default function DebtsPage() {
  const [status, setStatus] = useState("open");
  const [barber, setBarber] = useState("");
  const [data, setData] = useState({ items: [], total: 0, totalAmount: 0, customers: 0 });
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState("");
  const [forbidden, setForbidden] = useState(false);

  const load = useCallback(async (nextPage, append) => {
    try {
      const res = await fetchDebts({ status, barber, page: nextPage, limit: PAGE_SIZE });
      setData((prev) => ({ ...res, items: append ? [...prev.items, ...res.items] : res.items }));
      setPage(nextPage);
      setError("");
    } catch (e) {
      if (e.status === 403) setForbidden(true);
      else setError("Αποτυχία φόρτωσης.");
    }
  }, [status, barber]);

  useEffect(() => {
    setLoading(true);
    load(1, false).finally(() => setLoading(false));
  }, [load]);

  const settle = async (ids, key) => {
    setBusyId(key);
    try {
      await settleDebts(ids);
      await load(1, false);
      window.dispatchEvent(new CustomEvent("debts:changed"));
    } catch (e) {
      setError(e.message || "Αποτυχία.");
    } finally {
      setBusyId(null);
    }
  };

  if (forbidden) {
    return <div className="p-6 text-center text-gray-300">Δεν έχετε πρόσβαση σε αυτή τη σελίδα.</div>;
  }

  // Open debts grouped by customer (phone), so "Εξόφληση όλων" settles a person at once.
  const groups = [];
  if (status === "open") {
    const map = new Map();
    data.items.forEach((d) => {
      const key = String(d.phoneNumber || "").replace(/\D+/g, "").slice(-8) || d._id;
      if (!map.has(key)) {
        map.set(key, { key, name: d.customerName, phone: d.phoneNumber, items: [], total: 0 });
        groups.push(map.get(key));
      }
      const g = map.get(key);
      g.items.push(d);
      g.total = Math.round((g.total + d.amount) * 100) / 100;
    });
  }

  const tab = (active) =>
    `rounded-lg border px-3 py-1.5 text-sm font-semibold transition ${
      active ? "border-[#a78bfa] bg-[#a78bfa]/20 text-white" : "border-white/15 text-gray-300 hover:bg-white/10"
    }`;

  return (
    <div className="mx-auto w-full max-w-3xl p-2 text-white sm:p-6">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">ΟΦΕΙΛΕΣ</h1>
          <p className="mt-1 text-sm text-gray-300">
            {status === "open" ? "Ανοιχτές" : "Εξοφλημένες"}: <b>{euro(data.totalAmount)}</b> ·{" "}
            {data.customers} {data.customers === 1 ? "πελάτης" : "πελάτες"} · {data.total}{" "}
            {data.total === 1 ? "ραντεβού" : "ραντεβού"}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={tab(status === "open")} onClick={() => setStatus("open")}>
            Ανοιχτές
          </button>
          <button type="button" className={tab(status === "paid")} onClick={() => setStatus("paid")}>
            Εξοφλημένες
          </button>
        </div>
      </div>
      <div className="mb-4 flex flex-wrap gap-2">
        {BARBER_FILTERS.map(([value, label]) => (
          <button key={value || "all"} type="button" className={tab(barber === value)} onClick={() => setBarber(value)}>
            {label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="py-10 text-center text-[#a78bfa]">Φόρτωση…</div>
      ) : error && !data.items.length ? (
        <div className="py-10 text-center text-rose-300">{error}</div>
      ) : !data.items.length ? (
        <div className="py-10 text-center text-gray-400">
          {status === "open" ? "Καμία ανοιχτή οφειλή 🎉" : "Καμία εξοφλημένη οφειλή ακόμα."}
        </div>
      ) : status === "open" ? (
        <div className="space-y-3">
          {groups.map((g) => (
            <section key={g.key} className="overflow-hidden rounded-2xl border border-white/10 bg-[#161a23]">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-3">
                <div>
                  <div className="font-semibold">{g.name || "—"}</div>
                  {g.phone && (
                    <a href={`tel:${g.phone}`} className="text-sm text-blue-300 hover:underline">
                      {g.phone}
                    </a>
                  )}
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-lg font-bold text-emerald-300">{euro(g.total)}</span>
                  {g.items.length > 1 && (
                    <button
                      type="button"
                      disabled={busyId != null}
                      onClick={() => settle(g.items.map((d) => d._id), g.key)}
                      className="rounded-lg bg-emerald-500 px-3 py-1.5 text-sm font-semibold text-black hover:bg-emerald-400 disabled:opacity-50"
                    >
                      {busyId === g.key ? "…" : "Εξόφληση όλων"}
                    </button>
                  )}
                </div>
              </div>
              <ul className="divide-y divide-white/5">
                {g.items.map((d) => (
                  <li key={d._id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm">
                    <div>
                      <span className="text-gray-200">{fmt(d.appointmentDateTime)}</span> ·{" "}
                      <span className={`font-semibold ${BARBER_TEXT[d.barber] || ""}`}>{d.barber}</span>
                      {d.bookedFor && <span className="text-gray-400"> · για {d.bookedFor}</span>}
                      {d.markedByName && (
                        <div className="text-xs text-gray-500">Σημείωσε: {d.markedByName}</div>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <b>{euro(d.amount)}</b>
                      <button
                        type="button"
                        disabled={busyId != null}
                        onClick={() => settle([d._id], d._id)}
                        className="rounded-lg border border-emerald-400/50 px-2.5 py-1 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/10 disabled:opacity-50"
                      >
                        {busyId === d._id ? "…" : "Εξοφλήθηκε"}
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      ) : (
        <ul className="divide-y divide-white/5 overflow-hidden rounded-2xl border border-white/10 bg-[#161a23]">
          {data.items.map((d) => (
            <li key={d._id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
              <div>
                <div className="font-semibold">{d.customerName || "—"}</div>
                <div className="text-gray-400">
                  Ραντεβού {fmt(d.appointmentDateTime)} · {d.barber}
                </div>
                <div className="text-xs text-gray-500">
                  Εξοφλήθηκε {d.paidAt ? fmt(d.paidAt) : ""}
                  {d.paidByName ? ` · ${d.paidByName}` : ""}
                </div>
              </div>
              <b className="text-gray-300">{euro(d.amount)}</b>
            </li>
          ))}
        </ul>
      )}

      {!loading && data.items.length < data.total && (
        <div className="mt-4 flex justify-center">
          <button
            type="button"
            onClick={() => load(page + 1, true)}
            className="rounded-lg border border-white/20 px-5 py-2 text-sm font-semibold text-gray-200 hover:bg-white/10"
          >
            Φόρτωσε περισσότερα ({data.total - data.items.length})
          </button>
        </div>
      )}
    </div>
  );
}
