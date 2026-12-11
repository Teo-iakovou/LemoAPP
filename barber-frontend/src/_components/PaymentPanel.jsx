import { useState } from "react";
import { fetchBarberPrice, markAppointmentUnpaid, settleDebts, undoUnpaid } from "../utils/api";

const WINDOW_MS = 24 * 60 * 60 * 1000;
const euro = (n) => `${Number(n).toLocaleString("el-GR", { maximumFractionDigits: 2 })}€`;

// "Δεν πλήρωσε" block in the appointment form. Appointments count as paid unless marked
// within 24h of their start (owners: any time). Also shows the customer's older open debts
// so whoever has them in the chair can collect and settle them.
export default function PaymentPanel({ appointment, ownDebt, otherDebts, canMarkLate, onChanged }) {
  const [editing, setEditing] = useState(false);
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (!appointment?._id || appointment.noShow) return null;
  const start = new Date(appointment.appointmentDateTime).getTime();
  const now = Date.now();
  const started = now >= start;
  const inWindow = started && (canMarkLate || now <= start + WINDOW_MS);
  const hasOthers = otherDebts && otherDebts.count > 0;

  if (!ownDebt && !hasOthers && !inWindow) return null;

  const run = async (fn) => {
    setBusy(true);
    setError("");
    try {
      await fn();
      setEditing(false);
      await onChanged?.();
    } catch (e) {
      setError(e.message || "Αποτυχία.");
    } finally {
      setBusy(false);
    }
  };

  const startMarking = async () => {
    setEditing(true);
    setAmount(String(await fetchBarberPrice(appointment.barber)));
  };

  const btn = "rounded-lg px-3 py-2 text-sm font-semibold disabled:opacity-50";

  return (
    <div className="mb-4 space-y-2">
      {hasOthers && (
        <div className="flex flex-col gap-2 rounded-xl border border-emerald-400/40 bg-emerald-500/10 p-3 sm:flex-row sm:items-center sm:justify-between">
          <span className="text-sm text-emerald-100">
            💶 Χρωστάει <b>{euro(otherDebts.total)}</b> από{" "}
            {otherDebts.count === 1 ? "προηγούμενο ραντεβού" : `${otherDebts.count} προηγούμενα ραντεβού`}.
          </span>
          <button
            type="button"
            disabled={busy}
            onClick={() => run(() => settleDebts(otherDebts.ids))}
            className={`${btn} bg-emerald-500 text-black hover:bg-emerald-400`}
          >
            Εξοφλήθηκε
          </button>
        </div>
      )}

      {ownDebt ? (
        <div className="flex flex-col gap-2 rounded-xl border border-white/10 bg-white/5 p-3 sm:flex-row sm:items-center sm:justify-between">
          <span className="text-sm text-gray-200">
            💶 Δεν πλήρωσε αυτό το ραντεβού: <b>{euro(ownDebt.amount)}</b>
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => run(() => settleDebts([ownDebt._id]))}
              className={`${btn} bg-emerald-500 text-black hover:bg-emerald-400`}
            >
              Εξοφλήθηκε
            </button>
            {inWindow && (
              <button
                type="button"
                disabled={busy}
                onClick={() => run(() => undoUnpaid(ownDebt._id))}
                className={`${btn} border border-white/20 text-gray-200 hover:bg-white/10`}
              >
                Αναίρεση
              </button>
            )}
          </div>
        </div>
      ) : (
        inWindow && (
          <div className="rounded-xl border border-white/10 bg-white/5 p-3">
            {!editing ? (
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <span className="text-sm text-gray-300">Ο πελάτης έφυγε χωρίς να πληρώσει;</span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={startMarking}
                  className={`${btn} bg-rose-500 text-white hover:bg-rose-400`}
                >
                  Δεν πλήρωσε
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm text-gray-300">Ποσό που χρωστάει:</span>
                <input
                  type="number"
                  inputMode="decimal"
                  min="0.5"
                  step="0.5"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="w-24 rounded-lg border border-purple-400/60 bg-[#181a23] px-3 py-2 text-sm text-white"
                />
                <span className="text-sm text-gray-400">€</span>
                <button
                  type="button"
                  disabled={busy || !(Number(amount) > 0)}
                  onClick={() => run(() => markAppointmentUnpaid(appointment._id, Number(amount)))}
                  className={`${btn} bg-rose-500 text-white hover:bg-rose-400`}
                >
                  Αποθήκευση
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setEditing(false)}
                  className={`${btn} border border-white/20 text-gray-200 hover:bg-white/10`}
                >
                  Άκυρο
                </button>
              </div>
            )}
            {!canMarkLate && (
              <p className="mt-1.5 text-xs text-gray-500">
                Μετά από 24 ώρες από το ραντεβού θεωρείται πληρωμένο.
              </p>
            )}
          </div>
        )
      )}
      {error && <p className="text-xs text-rose-300">{error}</p>}
    </div>
  );
}
