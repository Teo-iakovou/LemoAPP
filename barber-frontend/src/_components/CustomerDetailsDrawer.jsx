import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import DatePicker from "react-datepicker";
import "react-datepicker/dist/react-datepicker.css";
import { registerLocale } from "react-datepicker";
import el from "date-fns/locale/el";
registerLocale("el", el);

import {
  fetchCustomer,
  uploadCustomerPhoto,
  fetchAllCustomerAppointments,
  fetchCustomerCancellations,
  fetchCustomerDebts,
  settleDebts,
  patchCustomer,
} from "../utils/api";
import {
  FaUserCircle,
  FaChevronDown,
  FaChevronUp,
  FaEdit,
  FaCheck,
  FaTimes,
} from "react-icons/fa";

const CustomerDetailsDrawer = ({ customerId, onClose }) => {
  const [customer, setCustomer] = useState(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState(null);
  const [appointments, setAppointments] = useState([]);
  const [appointmentsLoading, setAppointmentsLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [editData, setEditData] = useState({
    name: "",
    phoneNumber: "",
    dateOfBirth: "",
  });
  const [saving, setSaving] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  // null = not loaded / no access (owner-only) → section hidden.
  const [cancellations, setCancellations] = useState(null);
  const [cancellationsOpen, setCancellationsOpen] = useState(false);
  // Owner-only "Δεν πλήρωσε" history; null = no access → hidden.
  const [debts, setDebts] = useState(null);
  const [debtsOpen, setDebtsOpen] = useState(false);
  const [settling, setSettling] = useState(false);

  useEffect(() => {
    if (!customerId) return;
    setLoading(true);
    fetchCustomer(customerId)
      .then((data) => setCustomer(data))
      .finally(() => setLoading(false));
  }, [customerId]);

  useEffect(() => {
    if (customer) {
      setEditData({
        name: customer.name || "",
        phoneNumber: customer.phoneNumber || "",
        dateOfBirth: customer.dateOfBirth
          ? customer.dateOfBirth.slice(0, 10)
          : "",
      });
    }
  }, [customer]);

  useEffect(() => {
    if (!customerId) return;
    setAppointmentsLoading(true);
    fetchAllCustomerAppointments(customerId)
      .then((data) => setAppointments(data))
      .finally(() => setAppointmentsLoading(false));
  }, [customerId]);

  useEffect(() => {
    if (!customerId) return;
    setCancellations(null);
    fetchCustomerCancellations(customerId).then((items) => setCancellations(items));
    setDebts(null);
    fetchCustomerDebts(customerId).then((items) => setDebts(items));
  }, [customerId]);

  const settleCustomerDebts = async (ids) => {
    setSettling(true);
    try {
      await settleDebts(ids);
      setDebts(await fetchCustomerDebts(customerId));
      window.dispatchEvent(new CustomEvent("debts:changed"));
    } catch {
      toast.error("Αποτυχία εξόφλησης.");
    } finally {
      setSettling(false);
    }
  };

  // Lock the page behind the drawer so only the drawer scrolls (no scroll-through on phones).
  useEffect(() => {
    if (!customerId) return undefined;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e) => e.key === "Escape" && onClose?.();
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      document.removeEventListener("keydown", onKey);
    };
  }, [customerId, onClose]);

  if (!customerId) return null;

  const noShowCount = appointments.filter((a) => a.noShow).length;
  const openDebts = (debts || []).filter((d) => d.status === "open");
  const openDebtTotal =
    Math.round(openDebts.reduce((sum, d) => sum + Number(d.amount || 0), 0) * 100) / 100;
  const fmtDateTime = (value) =>
    new Date(value).toLocaleString("el-GR", {
      day: "2-digit",
      month: "2-digit",
      year: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });

  const startEditing = () => setEditing(true);
  const cancelEditing = () => {
    setEditData({
      name: customer.name || "",
      phoneNumber: customer.phoneNumber || "",
      dateOfBirth: customer.dateOfBirth
        ? customer.dateOfBirth.slice(0, 10)
        : "",
    });
    setEditing(false);
  };
  const handleChange = (field, value) => {
    setEditData((prev) => ({ ...prev, [field]: value }));
  };
  const saveEdit = async () => {
    if (!editData.name || !editData.phoneNumber) {
      toast("Name and phone are required.", { icon: "⚠️" });
      return;
    }

    setSaving(true);
    try {
      // Call PATCH API (see below for helper)
      const updated = await patchCustomer(customerId, editData);
      setCustomer(updated);
      setEditing(false);
    } catch (e) {
      toast.error("Failed to update.");
    } finally {
      setSaving(false); // <---- This is what was missing
    }
  };

  const handlePhotoChange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setUploading(true);
    setError(null);

    try {
      const updatedCustomer = await uploadCustomerPhoto(customerId, file);
      setCustomer(updatedCustomer); // update customer with new photo
    } catch (error) {
      setError("Upload failed. Try again.");
    } finally {
      setUploading(false);
    }
  };
  const dirty =
    editData.name !== (customer?.name || "") ||
    editData.phoneNumber !== (customer?.phoneNumber || "") ||
    editData.dateOfBirth !==
      (customer?.dateOfBirth ? customer.dateOfBirth.slice(0, 10) : "");

  const saveDisabled =
    !dirty || !editData.name || !editData.phoneNumber || saving;

  return (
    <div
      className="fixed inset-0 z-[1300] flex justify-end bg-black/50"
      onClick={onClose}
    >
      <div
        className="relative flex h-[100dvh] w-full flex-col items-center overflow-y-auto overscroll-contain border-[#a78bfa] bg-[#161a23] px-4 pb-[calc(env(safe-area-inset-bottom)+1.5rem)] pt-[calc(env(safe-area-inset-top)+0.5rem)] transition-all sm:max-w-sm sm:rounded-l-2xl sm:border-l sm:px-8"
        style={{
          boxShadow: "0 8px 40px #0008",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Close stays reachable while scrolling a long card. */}
        <div className="sticky top-0 z-10 -mx-4 mb-2 flex w-[calc(100%+2rem)] justify-end bg-[#161a23]/95 px-2 py-1 backdrop-blur sm:-mx-8 sm:w-[calc(100%+4rem)] sm:px-4">
          <button
            className="flex h-11 w-11 items-center justify-center rounded-full text-3xl leading-none text-[#a78bfa] hover:bg-white/5"
            onClick={onClose}
            aria-label="Κλείσιμο"
          >
            ×
          </button>
        </div>

        {loading ? (
          <div className="text-[#a78bfa] text-center mt-20">Loading...</div>
        ) : !customer ? (
          <div className="text-red-400">Customer not found.</div>
        ) : (
          <div className="w-full">
            {/* Avatar/Profile */}
            <div className="flex flex-col items-center mb-8 w-full">
              {customer.profilePicture ? (
                <img
                  src={customer.profilePicture}
                  alt="Profile"
                  className="w-28 h-28 rounded-full border-4 border-[#a78bfa] shadow-xl mb-3 object-cover"
                />
              ) : (
                <FaUserCircle className="w-28 h-28 text-[#393a50] mb-3" />
              )}

              {/* Upload Button */}
              <label
                className="bg-[#a78bfa] text-[#161a23] font-semibold px-5 py-2 rounded-lg cursor-pointer hover:bg-[#ede9fe] transition mb-2 text-base shadow-md"
                htmlFor="profilePhotoInput"
              >
                {uploading ? "Uploading..." : "Add/Change Photo"}
                <input
                  id="profilePhotoInput"
                  type="file"
                  accept="image/*"
                  onChange={handlePhotoChange}
                  disabled={uploading}
                  className="hidden"
                />
              </label>
              {error && (
                <div className="text-[#e879f9] text-xs mt-2">{error}</div>
              )}

              <h2 className="text-2xl font-bold text-[#ede9fe] text-center flex items-center gap-2 w-full justify-center mt-2 tracking-wide">
                {editing ? (
                  <input
                    value={editData.name}
                    onChange={(e) => handleChange("name", e.target.value)}
                    className="bg-[#181c2b] text-base text-[#ede9fe] border-b border-[#a78bfa] px-3 py-2 rounded w-full sm:w-44 focus:outline-none focus:ring-2 focus:ring-[#a78bfa]"
                  />
                ) : (
                  <>
                    {customer.name}
                    <button
                      onClick={startEditing}
                      className="ml-2 text-[#a78bfa] hover:text-[#ede9fe]"
                      title="Edit Profile"
                    >
                      <FaEdit />
                    </button>
                  </>
                )}
              </h2>
              <p className="text-l text-[#9ba3ce] text-center flex items-center gap-2 w-full justify-center mt-2 tracking-wide">
                {editing ? (
                  <input
                    value={editData.phoneNumber}
                    onChange={(e) =>
                      handleChange("phoneNumber", e.target.value)
                    }
                    className="bg-[#181c2b] text-base text-[#ede9fe] border-b border-[#a78bfa] px-3 py-2 rounded w-full sm:w-44 focus:outline-none focus:ring-2 focus:ring-[#a78bfa]"
                    type="tel"
                  />
                ) : (
                  customer.phoneNumber
                )}
              </p>

              {/* Birthday Row */}
              <div className="w-full flex items-center justify-between bg-[#23263b] border border-[#a78bfa] rounded-xl px-5 py-3 mt-4 mb-5">
                <span className="font-medium text-[#ede9fe]">Birthday:</span>
                {editing ? (
                  <DatePicker
                    selected={
                      editData.dateOfBirth
                        ? new Date(editData.dateOfBirth)
                        : null
                    }
                    onChange={(date) =>
                      handleChange(
                        "dateOfBirth",
                        date ? date.toISOString().slice(0, 10) : ""
                      )
                    }
                    dateFormat="dd/MM/yyyy"
                    placeholderText="Επιλέξτε ημερομηνία"
                    showYearDropdown
                    scrollableYearDropdown
                    yearDropdownItemNumber={120}
                    minDate={new Date(1920, 0, 1)}
                    maxDate={new Date()}
                    className="w-full sm:w-44"
                    calendarClassName="!bg-[#161a23] !text-[#ede9fe] !rounded-lg !border !border-[#a78bfa]"
                    locale="el"
                    weekStartsOn={1}
                  />
                ) : customer.dateOfBirth ? (
                  <span className="font-semibold text-[#a78bfa]">
                    {new Date(customer.dateOfBirth).toLocaleDateString("el-GR")}
                  </span>
                ) : (
                  <button onClick={startEditing} className="birthday-link">
                    Add Birthday
                  </button>
                )}
              </div>
            </div>

            {/* Reliability summary: no-shows (everyone) + cancellations (owner only) */}
            {(noShowCount > 0 || openDebts.length > 0 || (cancellations && cancellations.length > 0)) && (
              <div className="mb-4 flex flex-wrap justify-center gap-2">
                {openDebts.length > 0 && (
                  <span className="rounded-full border border-emerald-400/50 bg-emerald-500/10 px-3 py-1 text-sm font-semibold text-emerald-300">
                    💶 Χρωστάει: {openDebtTotal}€
                  </span>
                )}
                {noShowCount > 0 && (
                  <span className="rounded-full border border-amber-400/50 bg-amber-500/10 px-3 py-1 text-sm font-semibold text-amber-300">
                    ⚠️ Δεν ήρθε: {noShowCount}
                  </span>
                )}
                {cancellations && cancellations.length > 0 && (
                  <span className="rounded-full border border-red-400/50 bg-red-500/10 px-3 py-1 text-sm font-semibold text-red-300">
                    Ακυρώσεις: {cancellations.length}
                  </span>
                )}
              </div>
            )}

            {/* Save/Cancel controls */}
            {editing && (
              <div className="flex justify-center gap-3 mb-4">
                <button
                  onClick={saveEdit}
                  disabled={saveDisabled}
                  className={`bg-[#a78bfa] text-[#161a23] font-bold px-6 py-2 rounded-lg hover:bg-[#ede9fe] hover:text-[#181c2b] shadow transition flex items-center gap-2 ${
                    saveDisabled ? "opacity-50 cursor-not-allowed" : ""
                  }`}
                >
                  <FaCheck /> {saving ? "Saving..." : "Save"}
                </button>
                <button
                  onClick={cancelEditing}
                  className="bg-[#393a50] text-[#ede9fe] font-bold px-6 py-2 rounded-lg hover:bg-[#23263b] shadow transition flex items-center gap-2"
                >
                  <FaTimes /> Cancel
                </button>
              </div>
            )}

            {/* Appointment History Dropdown */}
            <div className="w-full mt-2">
              <button
                onClick={() => setHistoryOpen((prev) => !prev)}
                className="flex items-center justify-between w-full bg-[#a78bfa] px-6 py-4 rounded-xl cursor-pointer border-0 shadow-md text-lg font-bold text-[#161a23] tracking-wide transition"
              >
                Ιστορικό ραντεβού
                <span className="ml-3 font-extrabold">
                  ({appointments.length})
                </span>
                {historyOpen ? <FaChevronUp /> : <FaChevronDown />}
              </button>
              {historyOpen && (
                <div className="bg-[#161a23] rounded-b-xl border border-t-0 border-[#a78bfa] py-1">
                  {appointmentsLoading ? (
                    <div className="text-[#a78bfa] text-center py-3">
                      Loading...
                    </div>
                  ) : appointments.length === 0 ? (
                    <div className="text-[#7c72a6] text-center py-3">
                      No appointments found.
                    </div>
                  ) : (
                    <ul className="divide-y divide-[#23263b]">
                      {appointments.map((appt, idx) => (
                        <li
                          key={idx}
                          className="py-2 flex justify-between items-center px-4"
                        >
                          <span className={`text-[#ede9fe] ${appt.noShow ? "line-through opacity-60" : ""}`}>
                            {fmtDateTime(appt.appointmentDateTime)}
                            {appt.noShow && (
                              <span className="ml-2 rounded bg-amber-500/20 px-1.5 py-0.5 text-[11px] font-semibold text-amber-300 no-underline inline-block">
                                Δεν ήρθε
                              </span>
                            )}
                          </span>
                          <span
                            className={`font-bold ml-2 ${
                              appt.barber === "ΛΕΜΟ"
                                ? "text-[#a78bfa]"
                                : appt.barber === "ΚΟΥΣΙΗΣ" && appt.type === "break"
                                ? "text-slate-400"
                                : appt.barber === "ΚΟΥΣΙΗΣ"
                                ? "text-teal-500"
                                : "text-orange-400"
                            }`}
                          >
                            {appt.barber}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>

            {/* "Δεν πλήρωσε" debts (owner-only — hidden for everyone else) */}
            {debts && debts.length > 0 && (
              <div className="w-full mt-4">
                <button
                  onClick={() => setDebtsOpen((prev) => !prev)}
                  className="flex items-center justify-between w-full bg-[#23263b] border border-emerald-400/50 px-6 py-4 rounded-xl cursor-pointer shadow-md text-lg font-bold text-emerald-200 tracking-wide transition"
                >
                  Οφειλές
                  <span className="ml-3 font-extrabold">
                    {openDebts.length ? `${openDebtTotal}€` : "0€"}
                  </span>
                  {debtsOpen ? <FaChevronUp /> : <FaChevronDown />}
                </button>
                {debtsOpen && (
                  <div className="bg-[#161a23] rounded-b-xl border border-t-0 border-emerald-400/50 py-1">
                    {openDebts.length > 1 && (
                      <div className="flex justify-end px-4 py-2">
                        <button
                          type="button"
                          disabled={settling}
                          onClick={() => settleCustomerDebts(openDebts.map((d) => d._id))}
                          className="rounded-lg bg-emerald-500 px-3 py-1.5 text-sm font-semibold text-black hover:bg-emerald-400 disabled:opacity-50"
                        >
                          Εξόφληση όλων ({openDebtTotal}€)
                        </button>
                      </div>
                    )}
                    <ul className="divide-y divide-[#23263b]">
                      {debts.map((d) => (
                        <li key={d._id} className="flex items-center justify-between gap-2 px-4 py-2">
                          <div>
                            <div className={`text-[#ede9fe] ${d.status === "paid" ? "opacity-50" : ""}`}>
                              {fmtDateTime(d.appointmentDateTime)} · {d.barber}
                            </div>
                            <div className="text-xs text-[#9ba3ce]">
                              {d.status === "paid"
                                ? `Εξοφλήθηκε ${fmtDateTime(d.paidAt)}`
                                : `Σημείωσε: ${d.markedByName || "—"}`}
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <b className={d.status === "paid" ? "text-[#7c72a6]" : "text-emerald-300"}>
                              {d.amount}€
                            </b>
                            {d.status === "open" && (
                              <button
                                type="button"
                                disabled={settling}
                                onClick={() => settleCustomerDebts([d._id])}
                                className="rounded-md border border-emerald-400/50 px-2 py-1 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/10 disabled:opacity-50"
                              >
                                Εξοφλήθηκε
                              </button>
                            )}
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}

            {/* Cancellations (owner-only — hidden for everyone else) */}
            {cancellations && (
              <div className="w-full mt-4">
                <button
                  onClick={() => setCancellationsOpen((prev) => !prev)}
                  className="flex items-center justify-between w-full bg-[#23263b] border border-red-400/50 px-6 py-4 rounded-xl cursor-pointer shadow-md text-lg font-bold text-red-200 tracking-wide transition"
                >
                  Ακυρώσεις
                  <span className="ml-3 font-extrabold">({cancellations.length})</span>
                  {cancellationsOpen ? <FaChevronUp /> : <FaChevronDown />}
                </button>
                {cancellationsOpen && (
                  <div className="bg-[#161a23] rounded-b-xl border border-t-0 border-red-400/50 py-1">
                    {cancellations.length === 0 ? (
                      <div className="text-[#7c72a6] text-center py-3">Καμία ακύρωση.</div>
                    ) : (
                      <ul className="divide-y divide-[#23263b]">
                        {cancellations.map((c) => (
                          <li key={c._id} className="px-4 py-2">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[#ede9fe]">
                                {fmtDateTime(c.appointmentDateTime)}
                              </span>
                              <span className="font-bold text-[#a78bfa]">{c.barber}</span>
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-[#9ba3ce]">
                              <span>Ακυρώθηκε {fmtDateTime(c.cancelledAt)}</span>
                              {c.sameDay && (
                                <span className="rounded bg-red-500/20 px-1.5 py-0.5 font-semibold text-red-300">
                                  Ίδια μέρα
                                </span>
                              )}
                              <span className="rounded bg-white/10 px-1.5 py-0.5">
                                {c.cancelledBy === "barber"
                                  ? `Από barber${c.cancelledByName ? ` (${c.cancelledByName})` : ""}`
                                  : "Από πελάτη"}
                              </span>
                              {c.bookedFor && <span>για {c.bookedFor}</span>}
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default CustomerDetailsDrawer;
