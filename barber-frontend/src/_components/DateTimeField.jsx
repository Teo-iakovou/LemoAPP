import { useEffect, useMemo, useRef, useState } from "react";

// Mobile-first date & time picker for the appointment form. Everything is inline (no
// portal, no keyboard): a summary row that opens a panel with a week strip (‹ ›, or a
// month grid for far dates), a grid of hours and a grid of 5-minute steps.
// Changing the day keeps the time; changing the hour keeps the minutes.

const DAY_SHORT = ["Κυρ", "Δευ", "Τρι", "Τετ", "Πεμ", "Παρ", "Σαβ"];
const MONTHS = [
  "Ιανουάριος", "Φεβρουάριος", "Μάρτιος", "Απρίλιος", "Μάιος", "Ιούνιος",
  "Ιούλιος", "Αύγουστος", "Σεπτέμβριος", "Οκτώβριος", "Νοέμβριος", "Δεκέμβριος",
];
const HOURS = Array.from({ length: 15 }, (_, i) => 7 + i); // 07..21 = the calendar's range
const MINUTES = Array.from({ length: 12 }, (_, i) => i * 5);
const CLOSED_DAYS = new Set([0, 1]); // Sun, Mon: shown dimmer, still selectable

const pad = (n) => String(n).padStart(2, "0");
const sameDay = (a, b) =>
  a && b && a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
const startOfWeek = (d) => {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const shift = (x.getDay() + 6) % 7; // Monday first
  x.setDate(x.getDate() - shift);
  return x;
};
const addDays = (d, n) => {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
};
const toDate = (v) => {
  const d = v instanceof Date ? new Date(v) : new Date(v || Date.now());
  return Number.isNaN(d.getTime()) ? new Date() : d;
};
const withDay = (base, day) => {
  const x = new Date(day);
  x.setHours(base.getHours(), base.getMinutes(), 0, 0);
  return x;
};

export default function DateTimeField({ value, onChange, duration, hideTime = false, label }) {
  const current = useMemo(() => toDate(value), [value]);
  const [open, setOpen] = useState(false);
  const [weekStart, setWeekStart] = useState(() => startOfWeek(current));
  const [monthView, setMonthView] = useState(false);
  const [monthCursor, setMonthCursor] = useState(() => new Date(current.getFullYear(), current.getMonth(), 1));
  const today = new Date();
  const panelRef = useRef(null);

  // Bring the opened panel into view inside the (scrolling) form.
  useEffect(() => {
    if (!open) return;
    const id = requestAnimationFrame(() =>
      panelRef.current?.scrollIntoView({ block: "start", behavior: "smooth" })
    );
    return () => cancelAnimationFrame(id);
  }, [open]);

  // Keep the strip on the selected week when the value changes from outside.
  useEffect(() => {
    setWeekStart(startOfWeek(current));
    setMonthCursor(new Date(current.getFullYear(), current.getMonth(), 1));
  }, [current.getFullYear(), current.getMonth(), current.getDate()]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (d) => onChange?.(d);
  const pickDay = (day) => {
    set(withDay(current, day));
    setMonthView(false);
  };
  const pickHour = (h) => {
    const x = new Date(current);
    x.setHours(h, current.getMinutes(), 0, 0);
    set(x);
  };
  const pickMinute = (m) => {
    const x = new Date(current);
    x.setMinutes(m, 0, 0);
    set(x);
    setOpen(false); // the minute is the last choice: close
  };

  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const end = duration ? new Date(current.getTime() + Number(duration) * 60000) : null;
  const dayLabel = current.toLocaleDateString("el-GR", { weekday: "long", day: "numeric", month: "long" });
  const hours = HOURS.includes(current.getHours()) ? HOURS : [...HOURS, current.getHours()].sort((a, b) => a - b);
  const minutes = MINUTES.includes(current.getMinutes())
    ? MINUTES
    : [...MINUTES, current.getMinutes()].sort((a, b) => a - b);

  // Month grid (Mon-first), 6 rows.
  const monthDays = useMemo(() => {
    const first = startOfWeek(monthCursor);
    return Array.from({ length: 42 }, (_, i) => addDays(first, i));
  }, [monthCursor]);

  const chip = (active, extra = "") =>
    `flex items-center justify-center rounded-xl text-[15px] font-semibold tabular-nums transition active:scale-95 ${
      active
        ? "bg-purple-500 text-white shadow-[0_6px_18px_rgba(168,85,247,0.35)]"
        : "bg-white/[0.06] text-purple-100 hover:bg-white/[0.12]"
    } ${extra}`;

  return (
    <div>
      {label && <span className="block text-sm font-medium mb-1 text-purple-200">{label}</span>}

      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className={`flex w-full items-center justify-between gap-3 rounded-xl border-2 px-4 py-3 text-left transition ${
          open ? "border-purple-400 bg-purple-500/10" : "border-purple-300 bg-[#181a23]"
        }`}
      >
        <span className="min-w-0">
          <span className="block truncate text-[15px] font-semibold capitalize text-purple-100">{dayLabel}</span>
          {sameDay(current, today) && <span className="text-xs text-purple-300">Σήμερα</span>}
        </span>
        {!hideTime && (
          <span className="shrink-0 text-right">
            <span className="block text-xl font-bold tabular-nums text-white">
              {pad(current.getHours())}:{pad(current.getMinutes())}
            </span>
            {end && (
              <span className="block text-xs tabular-nums text-purple-300">
                έως {pad(end.getHours())}:{pad(end.getMinutes())}
              </span>
            )}
          </span>
        )}
      </button>

      {open && (
        <div ref={panelRef} className="mt-2 scroll-mt-2 rounded-2xl border border-purple-700/70 bg-[#13141f] p-3">
          {/* Day */}
          <div className="mb-2 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setMonthView((v) => !v)}
              className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-semibold text-purple-100 hover:bg-white/10"
            >
              {MONTHS[(monthView ? monthCursor : weekDays[3]).getMonth()]}{" "}
              {(monthView ? monthCursor : weekDays[3]).getFullYear()}
              <span className={`text-xs transition ${monthView ? "rotate-180" : ""}`}>▾</span>
            </button>
            <div className="flex items-center gap-1">
              {!sameDay(current, today) && (
                <button
                  type="button"
                  onClick={() => pickDay(today)}
                  className="rounded-lg border border-white/15 px-2.5 py-1.5 text-xs font-semibold text-purple-100 hover:bg-white/10"
                >
                  Σήμερα
                </button>
              )}
              <button
                type="button"
                aria-label="Προηγούμενο"
                onClick={() =>
                  monthView
                    ? setMonthCursor((m) => new Date(m.getFullYear(), m.getMonth() - 1, 1))
                    : setWeekStart((w) => addDays(w, -7))
                }
                className="flex h-9 w-9 items-center justify-center rounded-lg text-lg text-purple-100 hover:bg-white/10"
              >
                ‹
              </button>
              <button
                type="button"
                aria-label="Επόμενο"
                onClick={() =>
                  monthView
                    ? setMonthCursor((m) => new Date(m.getFullYear(), m.getMonth() + 1, 1))
                    : setWeekStart((w) => addDays(w, 7))
                }
                className="flex h-9 w-9 items-center justify-center rounded-lg text-lg text-purple-100 hover:bg-white/10"
              >
                ›
              </button>
            </div>
          </div>

          {monthView ? (
            <div className="grid grid-cols-7 gap-1">
              {["Δ", "Τ", "Τ", "Π", "Π", "Σ", "Κ"].map((d, i) => (
                <div key={i} className="pb-1 text-center text-[11px] font-semibold text-purple-300/70">
                  {d}
                </div>
              ))}
              {monthDays.map((d) => {
                const inMonth = d.getMonth() === monthCursor.getMonth();
                const active = sameDay(d, current);
                return (
                  <button
                    key={d.toISOString()}
                    type="button"
                    onClick={() => pickDay(d)}
                    aria-pressed={active}
                    className={chip(
                      active,
                      `h-10 ${!inMonth ? "opacity-30" : ""} ${
                        !active && CLOSED_DAYS.has(d.getDay()) ? "text-purple-300/50" : ""
                      } ${!active && sameDay(d, today) ? "ring-1 ring-purple-400" : ""}`
                    )}
                  >
                    {d.getDate()}
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="grid grid-cols-7 gap-1.5">
              {weekDays.map((d) => {
                const active = sameDay(d, current);
                return (
                  <button
                    key={d.toISOString()}
                    type="button"
                    onClick={() => pickDay(d)}
                    aria-pressed={active}
                    className={chip(
                      active,
                      `h-16 flex-col gap-0.5 ${
                        !active && CLOSED_DAYS.has(d.getDay()) ? "opacity-45" : ""
                      } ${!active && sameDay(d, today) ? "ring-1 ring-purple-400" : ""}`
                    )}
                  >
                    <span className={`text-[11px] font-medium ${active ? "text-white/85" : "text-purple-300"}`}>
                      {DAY_SHORT[d.getDay()]}
                    </span>
                    <span className="text-lg leading-none">{d.getDate()}</span>
                  </button>
                );
              })}
            </div>
          )}

          {!hideTime && (
            <>
              <div className="mb-1.5 mt-4 text-[11px] font-semibold uppercase tracking-[0.15em] text-purple-300/80">Ώρα</div>
              <div className="grid grid-cols-5 gap-1.5">
                {hours.map((h) => (
                  <button
                    key={h}
                    type="button"
                    onClick={() => pickHour(h)}
                    aria-pressed={current.getHours() === h}
                    className={chip(current.getHours() === h, "h-11")}
                  >
                    {pad(h)}
                  </button>
                ))}
              </div>

              <div className="mb-1.5 mt-4 text-[11px] font-semibold uppercase tracking-[0.15em] text-purple-300/80">Λεπτά</div>
              <div className="grid grid-cols-6 gap-1.5">
                {minutes.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => pickMinute(m)}
                    aria-pressed={current.getMinutes() === m}
                    className={chip(current.getMinutes() === m, "h-11")}
                  >
                    :{pad(m)}
                  </button>
                ))}
              </div>
            </>
          )}

          <div className="mt-4 flex items-center justify-between gap-3 border-t border-white/10 pt-3">
            <span className="text-sm text-purple-200">
              {current.toLocaleDateString("el-GR", { weekday: "short", day: "numeric", month: "short" })}
              {!hideTime && (
                <>
                  {" · "}
                  <b className="tabular-nums text-white">
                    {pad(current.getHours())}:{pad(current.getMinutes())}
                    {end && ` – ${pad(end.getHours())}:${pad(end.getMinutes())}`}
                  </b>
                </>
              )}
            </span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-lg bg-purple-600 px-4 py-2 text-sm font-bold text-white hover:bg-purple-700"
            >
              Έτοιμο
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
