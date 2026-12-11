import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { FaMoneyBillWave } from "react-icons/fa";
import { fetchDebts } from "../utils/api";

const POLL_MS = 5 * 60 * 1000;

// Navbar link to the Οφειλές page, with the number of open debts. Owner-only: renders
// nothing until the first load succeeds and stays hidden on 403 (like the cancellations bell).
export default function DebtsNavLink({ className = "", onNavigate }) {
  const [count, setCount] = useState(0);
  const [allowed, setAllowed] = useState(null);
  const allowedRef = useRef(null);
  const ref = useRef(null);
  const onPage = useLocation().pathname === "/debts";

  const load = useCallback(async () => {
    if (allowedRef.current === false) return;
    if (ref.current && ref.current.offsetParent === null) return;
    try {
      const data = await fetchDebts({ status: "open", limit: 1 });
      allowedRef.current = true;
      setAllowed(true);
      setCount(Number(data.total) || 0);
    } catch (err) {
      if (err?.status === 403 || err?.status === 401) {
        allowedRef.current = false;
        setAllowed(false);
      }
    }
  }, []);

  useEffect(() => {
    load();
    const id = setInterval(load, POLL_MS);
    const refresh = () => load();
    window.addEventListener("focus", refresh);
    window.addEventListener("debts:changed", refresh);
    return () => {
      clearInterval(id);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("debts:changed", refresh);
    };
  }, [load]);

  if (allowed === false) return null;

  return (
    <span ref={ref} className={`relative inline-flex items-center ${allowed ? "" : "invisible"} ${className}`}>
      <Link
        to="/debts"
        onClick={onNavigate}
        aria-label={count ? `Οφειλές: ${count} ανοιχτές` : "Οφειλές"}
        title="Οφειλές"
        className={`relative flex items-center transition-colors duration-300 hover:text-blue-500 ${
          onPage ? "text-blue-400" : "text-white"
        }`}
      >
        <FaMoneyBillWave />
        {count > 0 && (
          <span className="absolute -right-2 -top-2 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-emerald-400 px-1 text-[11px] font-bold leading-none text-black">
            {count > 9 ? "9+" : count}
          </span>
        )}
      </Link>
    </span>
  );
}
