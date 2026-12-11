import { useState, useRef, useEffect } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import {
  FaChartBar,
  FaHome,
  FaCalendarAlt,
  FaUsers,
  FaClipboard,
  FaBars,
  FaSms,
  FaTools,
  FaMoon,
  FaSun,
  FaRedoAlt,
  FaLock,
  FaUserCircle,
  FaSignOutAlt,
} from "react-icons/fa";
import { RefreshCcw } from "lucide-react";
import Swal from "sweetalert2";
import withReactContent from "sweetalert2-react-content";
import LemoLogo from "../assets/LemoLogo.png";
import CancellationsBell from "./CancellationsBell";
import DebtsNavLink from "./DebtsNavLink";

const Navbar = ({ isAuth, role, onLogout, calendarDark, onToggleCalendarDark }) => {
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const dropdownRef = useRef(null);
  const refreshTimeoutRef = useRef(null);
  const navigate = useNavigate();
  const location = useLocation();
  const isCalendarPage = location.pathname === "/calendar";
  // Limited ('calendar') users only get the Calendar, plus their own profile and
  // logout. Hiding the rest is UX only — the backend enforces the real boundary.
  const isLimited = role === "calendar";
  const MySwal = withReactContent(Swal);

  const toggleDropdown = () => {
    setIsDropdownOpen(!isDropdownOpen);
  };

  const handleClickOutside = (event) => {
    if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
      setIsDropdownOpen(false);
    }
  };

  useEffect(() => {
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  // Calendar refresh bridge: the hamburger lives here (shared Navbar) but the
  // calendar's fetch lives in CalendarPage. We dispatch "calendar:refresh" and
  // wait for CalendarPage to answer with "calendar:refresh:done". A 10s safety
  // timeout clears the spinner if nobody answers (e.g. not on /calendar yet).
  useEffect(() => {
    const onRefreshDone = () => {
      if (refreshTimeoutRef.current) {
        clearTimeout(refreshTimeoutRef.current);
        refreshTimeoutRef.current = null;
      }
      setIsRefreshing(false);
    };
    window.addEventListener("calendar:refresh:done", onRefreshDone);
    return () => {
      window.removeEventListener("calendar:refresh:done", onRefreshDone);
      if (refreshTimeoutRef.current) {
        clearTimeout(refreshTimeoutRef.current);
        refreshTimeoutRef.current = null;
      }
    };
  }, []);

  const handleCalendarRefresh = () => {
    if (isRefreshing) return; // guard against double-clicks
    setIsRefreshing(true);
    window.dispatchEvent(new CustomEvent("calendar:refresh"));
    refreshTimeoutRef.current = setTimeout(() => {
      refreshTimeoutRef.current = null;
      setIsRefreshing(false);
    }, 10000);
  };

  const handleLogout = () => {
    MySwal.fire({
      title: "Are you sure?",
      text: "You will be logged out and redirected to the login page.",
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#8B2FF0",
      cancelButtonColor: "#374151",
      confirmButtonText: "Yes, log out!",
      cancelButtonText: "Cancel",
      background: "#0b0b12",
      color: "#e5e7eb",
      iconColor: "#8B2FF0",
    }).then((result) => {
      if (result.isConfirmed) {
        localStorage.removeItem("token");
        navigate("/");
        onLogout();
        setIsDropdownOpen(false);
        MySwal.fire({
          title: "Logged Out",
          text: "You have successfully logged out.",
          icon: "success",
          timer: 1500,
          showConfirmButton: false,
          background: "#0b0b12",
          color: "#e5e7eb",
          iconColor: "#8B2FF0",
        });
      }
    });
  };

  const handleRedirectToSmsTo = () => {
    window.open("https://app.sms.to/app#/", "_blank");
  };

  return (
    <nav className="fixed top-0 left-0 w-full bg-purple-950 flex items-center justify-between px-3 md:px-6 py-3 shadow-md z-[1200] overflow-visible">
      {/* Logo */}
      <div>
        <Link to={isLimited ? "/calendar" : "/"}>
          <img
            src={LemoLogo}
            alt="Lemo Barber Shop Logo"
            className="w-12 h-12 object-cover"
          />
        </Link>
      </div>

      {/* Desktop navigation — all features inline; hidden on mobile (see hamburger) */}
      {isAuth && (
        <ul className="hidden md:flex items-center space-x-4 lg:space-x-6 text-white text-xl">
          {!isLimited && (
            <li>
              <Link
                to="/"
                className="hover:text-blue-500 transition-colors duration-300"
                title="Αρχική"
              >
                <FaHome />
              </Link>
            </li>
          )}
          <li>
            <Link
              to="/calendar"
              className="hover:text-blue-500 transition-colors duration-300"
              title="Ημερολόγιο"
            >
              <FaCalendarAlt />
            </Link>
          </li>
          {!isLimited && (
            <>
              <li>
                <Link
                  to="/customers"
                  className="hover:text-blue-500 transition-colors duration-300"
                  title="Πελάτες"
                >
                  <FaUsers />
                </Link>
              </li>
              <li>
                <Link
                  to="/CustomerCounts"
                  className="hover:text-blue-500 transition-colors duration-300"
                  title="Customer Counts"
                >
                  <FaChartBar />
                </Link>
              </li>
              <li>
                <Link
                  to="/NotePage"
                  className="hover:text-blue-500 transition-colors duration-300"
                  title="Σημειώσεις"
                >
                  <FaClipboard />
                </Link>
              </li>
              <li>
                <button
                  onClick={handleRedirectToSmsTo}
                  className="hover:text-blue-500 transition-colors duration-300 text-white"
                  title="SMS.to"
                >
                  <FaSms />
                </button>
              </li>
              <li>
                <Link
                  to="/sms-status"
                  className="hover:text-blue-500 transition-colors duration-300"
                  title="SMS Delivery Status"
                >
                  <FaTools />
                </Link>
              </li>
              <li>
                <Link
                  to="/auto-customers"
                  className="hover:text-blue-500 transition-colors duration-300"
                  title="Recurring Customers"
                >
                  <FaRedoAlt />
                </Link>
              </li>
              <li>
                <Link
                  to="/bulk-locks"
                  className="hover:text-blue-500 transition-colors duration-300"
                  title="Μαζικά κλειδώματα"
                >
                  <FaLock />
                </Link>
              </li>
            </>
          )}
          {/* Calendar theme toggle — only on the Calendar page */}
          {isCalendarPage && (
            <li>
              <button
                onClick={onToggleCalendarDark}
                className="flex items-center gap-2 text-sm bg-white/10 hover:bg-white/20 text-white px-3 py-1.5 rounded-lg border border-white/20 transition"
                title={calendarDark ? "Switch calendar to light" : "Switch calendar to dark"}
              >
                {calendarDark ? <FaSun className="text-yellow-300" /> : <FaMoon className="text-blue-300" />}
                <span className="hidden sm:inline">
                  {calendarDark ? "Light Calendar" : "Dark Calendar"}
                </span>
              </button>
            </li>
          )}
          <li className="flex items-center">
            <DebtsNavLink className="text-xl" />
          </li>
          <li className="flex items-center">
            <CancellationsBell className="text-xl" />
          </li>
          <li>
            <Link
              to="/profile"
              className="hover:text-blue-500 transition-colors duration-300"
              title="Προφίλ"
            >
              <FaUserCircle />
            </Link>
          </li>
          <li>
            <button
              onClick={handleLogout}
              className="hover:text-red-400 transition-colors duration-300 text-white"
              title="Έξοδος"
            >
              <FaSignOutAlt />
            </button>
          </li>
        </ul>
      )}

      {/* Mobile menu — hamburger only, holds ALL features; hidden on desktop */}
      {isAuth && (
        <div className="flex items-center gap-4 md:hidden">
          <DebtsNavLink className="text-2xl" onNavigate={() => setIsDropdownOpen(false)} />
          <CancellationsBell
            className="text-2xl"
            onNavigate={() => setIsDropdownOpen(false)}
          />
          {/* Calendar refresh — mobile only, next to the hamburger, on /calendar only */}
          {isCalendarPage && (
            <button
              type="button"
              onClick={handleCalendarRefresh}
              disabled={isRefreshing}
              aria-label="Ανανέωση ημερολογίου"
              title="Ανανέωση"
              className="text-white text-2xl hover:text-blue-500 transition-colors duration-300 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <RefreshCcw size={24} className={isRefreshing ? "animate-spin" : ""} />
            </button>
          )}
          <div className="relative" ref={dropdownRef}>
          <button
            className="menu-button text-white text-2xl hover:text-blue-500 transition-colors duration-300"
            onClick={toggleDropdown}
          >
            <FaBars />
          </button>
          {isDropdownOpen && (
            <div className="absolute top-12 right-0 bg-white shadow-lg rounded-3xl py-3 px-4 w-48 z-[1300] border border-gray-200">
              {!isLimited && (
                <Link
                  to="/"
                  className="block px-4 py-2 text-gray-700 hover:bg-gray-100 rounded"
                  onClick={() => setIsDropdownOpen(false)}
                >
                  ΑΡΧΙΚΗ
                </Link>
              )}
              <Link
                to="/calendar"
                className="block px-4 py-2 text-gray-700 hover:bg-gray-100 rounded"
                onClick={() => setIsDropdownOpen(false)}
              >
                ΗΜΕΡΟΛΟΓΙΟ
              </Link>
              {!isLimited && (
                <>
                  <Link
                    to="/customers"
                    className="block px-4 py-2 text-gray-700 hover:bg-gray-100 rounded"
                    onClick={() => setIsDropdownOpen(false)}
                  >
                    ΠΕΛΑΤΕΣ
                  </Link>
                  <Link
                    to="/CustomerCounts"
                    className="block px-4 py-2 text-gray-700 hover:bg-gray-100 rounded"
                    onClick={() => setIsDropdownOpen(false)}
                  >
                    CUSTOMER COUNTS
                  </Link>
                  <Link
                    to="/NotePage"
                    className="block px-4 py-2 text-gray-700 hover:bg-gray-100 rounded"
                    onClick={() => setIsDropdownOpen(false)}
                  >
                    ΣΗΜΕΙΩΣΕΙΣ
                  </Link>
                  <button
                    onClick={() => {
                      handleRedirectToSmsTo();
                      setIsDropdownOpen(false);
                    }}
                    className="w-full text-left px-4 py-2 text-gray-700 hover:bg-gray-100 rounded"
                  >
                    SMS.TO
                  </button>
                  <Link
                    to="/sms-status"
                    className="block px-4 py-2 text-gray-700 hover:bg-gray-100 rounded"
                    onClick={() => setIsDropdownOpen(false)}
                  >
                    SMS STATUS
                  </Link>
                  <Link
                    to="/auto-customers"
                    className="block px-4 py-2 text-gray-700 hover:bg-gray-100 rounded"
                    onClick={() => setIsDropdownOpen(false)}
                  >
                    AUTO CUSTOMERS
                  </Link>
                  <Link
                    to="/bulk-locks"
                    className="block px-4 py-2 text-gray-700 hover:bg-gray-100 rounded"
                    onClick={() => setIsDropdownOpen(false)}
                  >
                    BULK LOCKS
                  </Link>
                </>
              )}
              {/* Calendar theme toggle — only on the Calendar page */}
              {isCalendarPage && (
                <button
                  onClick={() => {
                    onToggleCalendarDark();
                    setIsDropdownOpen(false);
                  }}
                  className="flex w-full items-center gap-2 px-4 py-2 text-left text-gray-700 hover:bg-gray-100 rounded"
                >
                  {calendarDark ? (
                    <FaSun className="text-yellow-500" />
                  ) : (
                    <FaMoon className="text-blue-500" />
                  )}
                  {calendarDark ? "LIGHT CALENDAR" : "DARK CALENDAR"}
                </button>
              )}
              <Link
                to="/profile"
                className="block px-4 py-2 text-gray-700 hover:bg-gray-100 rounded"
                onClick={() => setIsDropdownOpen(false)}
              >
                ΠΡΟΦΙΛ
              </Link>
              {!isLimited && (
                <Link
                  to="/update-password"
                  className="block px-4 py-2 text-gray-700 hover:bg-gray-100 rounded"
                  onClick={() => setIsDropdownOpen(false)}
                >
                  ΑΛΛΑΓΗ ΚΩΔΙΚΟΥ
                </Link>
              )}
              <button
                onClick={handleLogout}
                className="w-full text-left px-4 py-2 text-gray-700 hover:bg-gray-100 rounded"
              >
                ΕΞΟΔΟΣ
              </button>
            </div>
          )}
          </div>
        </div>
      )}
    </nav>
  );
};

export default Navbar;
