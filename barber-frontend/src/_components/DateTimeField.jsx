import { useEffect, useMemo, useRef, useState } from "react";

// iPhone-style wheel picker for the appointment form: three columns you scroll up/down —
// date, hour, minutes — with the choice in the highlighted middle row. Built on native
// scrolling + CSS scroll-snap, so it feels right with a finger, a trackpad or a mouse wheel.

const ITEM_H = 40; // px, one row
const VISIBLE = 5; // rows shown; the middle one is the selection
const HOURS = Array.from({ length: 15 }, (_, i) => 7 + i); // 07..21, the calendar's range
const MINUTES = Array.from({ length: 12 }, (_, i) => i * 5);
const DAY_SHORT = ["Κυρ", "Δευ", "Τρι", "Τετ", "Πεμ", "Παρ", "Σαβ"];
const MON_SHORT = ["Ιαν", "Φεβ", "Μαρ", "Απρ", "Μαΐ", "Ιουν", "Ιουλ", "Αυγ", "Σεπ", "Οκτ", "Νοε", "Δεκ"];

const pad = (n) => String(n).padStart(2, "0");
const dayStart = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const dayKey = (d) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
const addDays = (d, n) => {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
};
const toDate = (v) => {
  const d = v instanceof Date ? new Date(v) : new Date(v || Date.now());
  return Number.isNaN(d.getTime()) ? new Date() : d;
};

function WheelColumn({ items, index, onPick, className = "", align = "center" }) {
  const ref = useRef(null);
  const settleTimer = useRef(null);
  const lastSent = useRef(index);

  // Scroll to the selected row when it changes from outside (and on first render).
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const target = index * ITEM_H;
    if (Math.abs(el.scrollTop - target) > 1) el.scrollTo({ top: target, behavior: lastSent.current === null ? "auto" : "auto" });
    lastSent.current = index;
  }, [index, items.length]);

  const onScroll = () => {
    clearTimeout(settleTimer.current);
    settleTimer.current = setTimeout(() => {
      const el = ref.current;
      if (!el) return;
      const i = Math.max(0, Math.min(items.length - 1, Math.round(el.scrollTop / ITEM_H)));
      if (Math.abs(el.scrollTop - i * ITEM_H) > 1) el.scrollTo({ top: i * ITEM_H, behavior: "smooth" });
      if (i !== lastSent.current) {
        lastSent.current = i;
        onPick(i);
      }
    }, 110);
  };

  useEffect(() => () => clearTimeout(settleTimer.current), []);

  return (
    <div
      ref={ref}
      onScroll={onScroll}
      className={`relative h-full snap-y snap-mandatory overflow-y-scroll overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${className}`}
      style={{ paddingTop: ITEM_H * 2, paddingBottom: ITEM_H * 2 }}
    >
      {items.map((it, i) => (
        <button
          key={it.key}
          type="button"
          tabIndex={-1}
          onClick={() => ref.current?.scrollTo({ top: i * ITEM_H, behavior: "smooth" })}
          className={`flex w-full snap-center items-center px-2 text-[17px] tabular-nums transition-colors ${
            align === "left" ? "justify-start" : align === "right" ? "justify-end" : "justify-center"
          } ${i === index ? "font-semibold text-white" : "text-purple-200/45"}`}
          style={{ height: ITEM_H }}
        >
          {it.label}
        </button>
      ))}
    </div>
  );
}

export default function DateTimeField({ value, onChange, duration, hideTime = false, label }) {
  const current = useMemo(() => toDate(value), [value]);
  const today = dayStart(new Date());

  // Stable list of days (3 months back, ~13 months ahead). Kept stable while scrolling;
  // only widened if a value outside it arrives.
  const [range, setRange] = useState(() => {
    const c = dayStart(current);
    const from = addDays(c < today ? c : today, -90);
    const to = addDays(c > today ? c : today, 400);
    return { from, to };
  });
  useEffect(() => {
    const c = dayStart(current);
    if (c < range.from || c > range.to) {
      setRange({ from: addDays(c, -90), to: addDays(c, 400) });
    }
  }, [current]); // eslint-disable-line react-hooks/exhaustive-deps

  const days = useMemo(() => {
    const list = [];
    for (let d = new Date(range.from); d <= range.to; d = addDays(d, 1)) list.push(new Date(d));
    return list;
  }, [range]);

  const dayItems = useMemo(
    () =>
      days.map((d) => ({
        key: dayKey(d),
        label:
          dayKey(d) === dayKey(today)
            ? "Σήμερα"
            : `${DAY_SHORT[d.getDay()]} ${d.getDate()} ${MON_SHORT[d.getMonth()]}`,
      })),
    [days] // eslint-disable-line react-hooks/exhaustive-deps
  );
  const hours = HOURS.includes(current.getHours()) ? HOURS : [...HOURS, current.getHours()].sort((a, b) => a - b);
  const minutes = MINUTES.includes(current.getMinutes())
    ? MINUTES
    : [...MINUTES, current.getMinutes()].sort((a, b) => a - b);
  const hourItems = useMemo(() => hours.map((h) => ({ key: h, label: pad(h) })), [hours.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const minuteItems = useMemo(() => minutes.map((m) => ({ key: m, label: pad(m) })), [minutes.join()]); // eslint-disable-line react-hooks/exhaustive-deps

  const dayIndex = Math.max(0, days.findIndex((d) => dayKey(d) === dayKey(current)));
  const hourIndex = Math.max(0, hours.indexOf(current.getHours()));
  const minuteIndex = Math.max(0, minutes.indexOf(current.getMinutes()));

  // Always build from the latest value so quick spins on two wheels don't undo each other.
  const latest = useRef(current);
  latest.current = current;
  const emit = (fn) => {
    const x = new Date(latest.current);
    fn(x);
    x.setSeconds(0, 0);
    latest.current = x;
    onChange?.(x);
  };

  const end = duration ? new Date(current.getTime() + Number(duration) * 60000) : null;
  const longDay = current.toLocaleDateString("el-GR", { weekday: "long", day: "numeric", month: "long" });

  return (
    <div>
      {label && <span className="mb-1 block text-sm font-medium text-purple-200">{label}</span>}
      <div className="overflow-hidden rounded-2xl border-2 border-purple-300 bg-[#181a23]">
        <div className="relative select-none" style={{ height: ITEM_H * VISIBLE }}>
          {/* highlighted middle row */}
          <div
            className="pointer-events-none absolute inset-x-2 rounded-xl bg-purple-500/20 ring-1 ring-purple-400/50"
            style={{ top: ITEM_H * 2, height: ITEM_H }}
          />
          <div className="relative grid h-full" style={{ gridTemplateColumns: hideTime ? "1fr" : "1.7fr 1fr 1fr" }}>
            <WheelColumn
              items={dayItems}
              index={dayIndex}
              onPick={(i) =>
                emit((x) => {
                  const d = days[i];
                  x.setFullYear(d.getFullYear(), d.getMonth(), d.getDate());
                })
              }
            />
            {!hideTime && (
              <>
                <WheelColumn items={hourItems} index={hourIndex} onPick={(i) => emit((x) => x.setHours(hours[i]))} />
                <WheelColumn items={minuteItems} index={minuteIndex} onPick={(i) => emit((x) => x.setMinutes(minutes[i]))} />
              </>
            )}
          </div>
          {/* fade top/bottom */}
          <div className="pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-[#181a23] to-transparent" />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[#181a23] to-transparent" />
        </div>
        <div className="flex items-center justify-between gap-2 border-t border-white/10 px-4 py-2 text-sm">
          <span className="truncate capitalize text-purple-200">{longDay}</span>
          {!hideTime && (
            <span className="shrink-0 font-semibold tabular-nums text-white">
              {pad(current.getHours())}:{pad(current.getMinutes())}
              {end && <span className="font-normal text-purple-300"> – {pad(end.getHours())}:{pad(end.getMinutes())}</span>}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
