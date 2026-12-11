import { useState, useEffect, useRef, forwardRef } from "react";
import { useForm, Controller } from "react-hook-form";
import DatePicker from "react-datepicker";
import "react-datepicker/dist/react-datepicker.css"; 
import { registerLocale } from "react-datepicker";
import el from "date-fns/locale/el";
registerLocale("el", el);
import Swal from "sweetalert2";
import withReactContent from "sweetalert2-react-content";
import { getCustomerHexColor } from "../utils/customerColors";
import PaymentPanel from "./PaymentPanel";
const DURATION_OPTIONS = [20, 30, 40, 60, 90, 120];

// Custom input for the date/time picker: inputMode="none" tells mobile browsers not to
// raise the virtual keyboard (which otherwise covered the portal picker), while the input
// stays focusable so the calendar still opens on tap. All react-datepicker props (value,
// onClick, onChange, onFocus/onBlur/onKeyDown, className, placeholder) are forwarded intact.
const TapOnlyInput = forwardRef((props, ref) => (
  <input ref={ref} {...props} inputMode="none" />
));
TapOnlyInput.displayName = "TapOnlyInput";
// Calendar runs from 07:00 to 21:00, so a full-day break needs 14 hours (840 minutes).
const BREAK_FULL_DAY_MINUTES = 14 * 60;
const BREAK_FULL_DAY_HOURS = BREAK_FULL_DAY_MINUTES / 60;
const BREAK_MIN_MINUTES = 5;
// A full-day lock covers the same 07:00-21:00 window, starting at 07:00 of the chosen day.
const FULL_DAY_START_HOUR = 7;
const isFullDayLock = (data) =>
  data?.type === "lock" && (data.duration || 0) >= BREAK_FULL_DAY_MINUTES;




function AppointmentForm({
  initialDate,
  initialDuration = 40,
  onClose,
  onSubmit,
  onDelete,
  onToggleNoShow,
  onDebtsChanged,
  isEditing,
  appointmentData,
  defaultBarber = null,
  customers = [],
}) {
  const formRef = useRef(null);
  const flatpickrRef = useRef(null);
  const MySwal = withReactContent(Swal);

  const { register, handleSubmit, reset, setValue, control } = useForm({
    defaultValues: {
      customerName: appointmentData?.customerName || "",
      phoneNumber: appointmentData?.phoneNumber || "",
      // Editing keeps the appointment's own barber; a NEW appointment defaults to
      // the signed-in user's barber, falling back to ΛΕΜΟ when they have none.
      barber: appointmentData?.barber || defaultBarber || "ΛΕΜΟ",
      dateOfBirth: appointmentData?.dateOfBirth || "",
    },
  });
  const typeField = register("type");

  const [appointmentDateTime, setAppointmentDateTime] = useState(
    appointmentData?.appointmentDateTime || initialDate || new Date()
  );
  const [appointmentType, setAppointmentType] = useState(
    appointmentData?.type || "appointment"
  );
  const [duration, setDuration] = useState(appointmentData?.duration || initialDuration || 40);
  const [durationCustom, setDurationCustom] = useState(
    appointmentData
      ? DURATION_OPTIONS.includes(appointmentData.duration)
        ? ""
        : appointmentData.duration || ""
      : DURATION_OPTIONS.includes(initialDuration)
      ? ""
      : initialDuration
      ? String(initialDuration)
      : ""
  );
  const [recurrence, setRecurrence] = useState("none");
  const [repeatInterval, setRepeatInterval] = useState(1);
  const [repeatCount, setRepeatCount] = useState(1);
  const [breakFullDay, setBreakFullDay] = useState(() =>
    appointmentData?.type === "break"
      ? (appointmentData.duration || 0) >= BREAK_FULL_DAY_MINUTES
      : false
  );
  const [lockFullDay, setLockFullDay] = useState(() => isFullDayLock(appointmentData));
  const [lockReasonValue, setLockReasonValue] = useState(
    appointmentData?.lockReason || ""
  );
  const [error, setError] = useState(null);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [customerQuery, setCustomerQuery] = useState(
    appointmentData?.customerName || ""
  );

  // Click outside = close
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (
        formRef.current &&
        !formRef.current.contains(event.target) &&
        (!flatpickrRef.current ||
          !flatpickrRef.current.flatpickr.calendarContainer.contains(
            event.target
          ))
      ) {
        onClose();
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [onClose]);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (formRef.current && !formRef.current.contains(event.target)) {
        onClose();
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [onClose]);

  // If editing, load fields
  useEffect(() => {
    if (appointmentData) {
      setValue("customerName", appointmentData.customerName);
      setValue("phoneNumber", appointmentData.phoneNumber);
      setValue("barber", appointmentData.barber || "ΛΕΜΟ");
      setValue("dateOfBirth", appointmentData.dateOfBirth || "");
      setAppointmentDateTime(appointmentData.appointmentDateTime || new Date());
      setAppointmentType(appointmentData.type || "appointment");
      setDuration(appointmentData.duration || 40);
      if (!DURATION_OPTIONS.includes(appointmentData.duration))
        setDurationCustom(appointmentData.duration || "");
      setBreakFullDay(
        appointmentData.type === "break"
          ? (appointmentData.duration || 0) >= BREAK_FULL_DAY_MINUTES
          : false
      );
      setLockFullDay(isFullDayLock(appointmentData));
      setLockReasonValue(appointmentData.lockReason || "");
    }
  }, [appointmentData, setValue]);

  useEffect(() => {
    if (appointmentType === "break") {
      setRecurrence("none");
      setRepeatInterval(1);
      setRepeatCount(1);
    }
    if (appointmentType === "appointment" && !appointmentData) {
      setLockReasonValue("");
    }
  }, [appointmentType, appointmentData]);

  useEffect(() => {
    if (appointmentType !== "appointment") {
      setValue("customerName", "");
      setValue("phoneNumber", "");
    }
  }, [appointmentType, setValue]);

const handleCustomerSelect = (e) => {
  const displayName = e.target.value; // preserve user-entered spacing exactly as typed
  const lookupName = displayName.trim(); // normalize only for matching
  const selectedCustomer = customers.find((c) =>
    (c.name || "").trim().toLowerCase() === lookupName.toLowerCase()
  );

  setValue("customerName", displayName);
  setValue("phoneNumber", selectedCustomer?.phoneNumber || "");

  const dob = selectedCustomer?.dateOfBirth;
  if (dob) {
    let iso = "";
    if (/^\d{4}-\d{2}-\d{2}$/.test(dob)) {
      iso = dob; // already YYYY-MM-DD
    } else if (/^\d{2}\/\d{2}\/\d{4}$/.test(dob)) {
      const [dd, mm, yyyy] = dob.split("/");
      iso = `${yyyy}-${mm}-${dd}`; // dd/MM/yyyy -> YYYY-MM-DD
    } else {
      const d = new Date(dob);
      if (!isNaN(d.getTime())) iso = d.toISOString().slice(0, 10);
    }
    setValue("dateOfBirth", iso || "");
  } else {
    setValue("dateOfBirth", "");
  }
};


  // Unified duration handler
  const handleDurationChange = (e) => {
    if (e.target.value === "custom") {
      setDurationCustom("");
      setDuration("");
    } else {
      setDuration(Number(e.target.value));
      setDurationCustom("");
    }
  };

  const handleDurationCustomChange = (e) => {
    const val = e.target.value;
    setDurationCustom(val);
    setDuration(Number(val));
  };

  const submitForm = (data) => {
    const requiresCustomer = appointmentType === "appointment";
    const manualDuration =
      Number(durationCustom) || Number(duration) || 0;

    if (
      requiresCustomer &&
      (!data.customerName || !data.customerName.trim() || !data.phoneNumber)
    ) {
      setError("Πρέπει να συμπληρώσετε όνομα και τηλέφωνο για ραντεβού.");
      return;
    }
    if (!appointmentDateTime) {
      setError("Ημερομηνία/ώρα υποχρεωτικό πεδίο.");
      return;
    }
    const lockIsFullDay = appointmentType === "lock" && lockFullDay;
    if (
      (appointmentType === "appointment" || (appointmentType === "lock" && !lockIsFullDay)) &&
      (!manualDuration || manualDuration < 10 || manualDuration > 600)
    ) {
      setError("Διάρκεια 10-600 λεπτά.");
      return;
    }
    if (
      appointmentType === "break" &&
      !breakFullDay &&
      (!manualDuration ||
        manualDuration < BREAK_MIN_MINUTES ||
        manualDuration > BREAK_FULL_DAY_MINUTES)
    ) {
      setError("Διάρκεια διαλείμματος 5-600 λεπτά.");
      return;
    }

    setError(null);

    const finalDuration =
      appointmentType === "break"
        ? breakFullDay
          ? BREAK_FULL_DAY_MINUTES
          : manualDuration
        : lockIsFullDay
        ? BREAK_FULL_DAY_MINUTES
        : manualDuration;

    // Full-day lock always starts at 07:00 of the chosen day, whatever time was picked.
    const startDate = new Date(appointmentDateTime);
    if (lockIsFullDay) startDate.setHours(FULL_DAY_START_HOUR, 0, 0, 0);

    const payload = {
      ...appointmentData,
      customerName: requiresCustomer ? data.customerName.trim() : "",
      phoneNumber: requiresCustomer ? data.phoneNumber : "",
      barber: data.barber || "ΛΕΜΟ",
      duration: finalDuration,
      type: appointmentType || "appointment",
      appointmentDateTime: startDate.toISOString(),
      recurrence:
        recurrence !== "none" ? recurrence : null,
      repeatInterval:
        recurrence === "weekly" ? repeatInterval : null,
      repeatCount:
        recurrence === "weekly" ? repeatCount : null,
      dateOfBirth:
        requiresCustomer && data.dateOfBirth ? data.dateOfBirth : "",
      lockReason:
        appointmentType === "lock" ? lockReasonValue.trim() : undefined,
    };

    onSubmit(payload);
    reset();
    setLockReasonValue("");
    if (!isEditing) {
      setAppointmentType("appointment");
    }
    onClose();
  };

  // Delete handler (sweetalert confirm)
  const handleDelete = () => {
    MySwal.fire({
      title: "Είστε σίγουρος;",
      text: "Αυτό θα διαγράψει το ραντεβού οριστικά.",
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#a78bfa",
      cancelButtonColor: "#64748b",
      confirmButtonText: "Ναι, διαγραφή!",
      cancelButtonText: "Ακύρωση",
    }).then(async (result) => {
      if (result.isConfirmed) {
        const success = await onDelete(appointmentData?._id);
        if (success) {
          onClose();
          MySwal.fire({
            title: "✅ Διαγραφή",
            text: "Το ραντεβού διαγράφηκε με επιτυχία.",
            icon: "success",
            timer: 1500,
            showConfirmButton: false,
          });
        } else {
          MySwal.fire({
            title: "❌ Σφάλμα",
            text: "Η διαγραφή απέτυχε. Δοκιμάστε ξανά. / Delete failed. Please try again.",
            icon: "error",
            timer: 2500,
            showConfirmButton: false,
          });
        }
      }
    });
  };

  // Styles
  const fieldBase =
    "w-full px-4 py-2 rounded-lg border-2 bg-[#181a23] text-purple-100 border-purple-300 focus:ring-2 focus:ring-purple-300 focus:border-purple-400 outline-none placeholder:text-purple-300";
  // The modal background is always dark (#17182a), so labels must always be light —
  // text-purple-800 was invisible (dark-on-dark) whenever the app wasn't in dark mode.
  const labelClass = "block text-sm font-medium mb-1 text-purple-200";
  const buttonBase =
    "rounded-xl font-bold py-3 px-4 transition-all text-base shadow-button min-h-11";
  const primary = buttonBase + " bg-purple-600 text-white hover:bg-purple-700";
  const secondary = buttonBase + " bg-gray-200 text-gray-900 hover:bg-gray-300";
  const deleteBtn =
    buttonBase +
    " bg-red-600 text-white hover:bg-red-700 focus:outline-none";

  return (
    <div className="fixed inset-0 z-[1400] flex items-start sm:items-center justify-center bg-black/50 px-2 sm:px-3 py-3 sm:py-6 overflow-y-auto">
      <div
        ref={formRef}
        className="
      w-full max-w-lg
      sm:max-w-md
      bg-[#17182a] text-white 
      rounded-2xl sm:rounded-3xl shadow-2xl p-4 sm:p-6
      relative
      flex flex-col
      border border-purple-700
      ring-1 ring-purple-300
      transition-all
      min-h-[300px]
      max-h-[92dvh] sm:max-h-[95vh]
      overflow-y-auto
      mx-auto
      sm:mx-0
      sm:p-8
    "
        style={{
          // Ensure smooth look on big screens
          boxShadow: "0 10px 38px 0 rgba(80,16,111,0.18)",
        }}
      >
        <h2 className="text-xl sm:text-2xl font-bold text-center mb-4 text-purple-300">
          {isEditing ? "ΕΠΕΞΕΡΓΑΣΙΑ ΡΑΝΤΕΒΟΥ" : "ΚΛΕΙΣΤΕ ΕΝΑ ΡΑΝΤΕΒΟΥ"}
        </h2>

        {error && (
          <div className="mb-2 p-2 bg-red-100 text-red-700 rounded text-center">
            {error}
          </div>
        )}

        {/* "Δεν ήρθε": warning about this customer's history + the toggle (only once the
            appointment's time has come). Marking keeps the appointment and sends no SMS. */}
        {isEditing && appointmentData?.type === "appointment" && (
          <>
            {Number(appointmentData.noShowCount) > 0 && (
              <div className="mb-3 rounded-xl border border-amber-400/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-200">
                ⚠️ Ο πελάτης δεν ήρθε {appointmentData.noShowCount}{" "}
                {Number(appointmentData.noShowCount) === 1 ? "φορά" : "φορές"} στο παρελθόν.
              </div>
            )}
            {onToggleNoShow &&
              appointmentData._id &&
              new Date(appointmentData.appointmentDateTime) <= new Date() && (
                <div className="mb-4 flex flex-col gap-2 rounded-xl border border-white/10 bg-white/5 p-3 sm:flex-row sm:items-center sm:justify-between">
                  <span className="text-sm text-gray-300">
                    {appointmentData.noShow
                      ? "Σημειωμένο: ο πελάτης δεν ήρθε."
                      : "Ο πελάτης δεν εμφανίστηκε;"}
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await onToggleNoShow(appointmentData._id, !appointmentData.noShow);
                      if (ok) onClose();
                    }}
                    className={
                      appointmentData.noShow
                        ? "rounded-lg border border-white/20 px-3 py-2 text-sm font-semibold text-gray-200 hover:bg-white/10"
                        : "rounded-lg bg-amber-500 px-3 py-2 text-sm font-semibold text-black hover:bg-amber-400"
                    }
                  >
                    {appointmentData.noShow ? "Αναίρεση «Δεν ήρθε»" : "Δεν ήρθε"}
                  </button>
                </div>
              )}
            <PaymentPanel
              appointment={appointmentData}
              ownDebt={appointmentData.ownDebt || null}
              otherDebts={appointmentData.otherDebts || null}
              canMarkLate={Boolean(appointmentData.canMarkLate)}
              onChanged={onDebtsChanged}
            />
          </>
        )}

        <form onSubmit={handleSubmit(submitForm)} className="space-y-4 ">
          {/* Customer Name */}
          {appointmentType === "appointment" && (
            <div>
              <label className={labelClass}>ΟΝΟΜΑ ΠΕΛΑΤΗ</label>
              <input
                {...register("customerName")}
                value={customerQuery}
                onChange={(e) => {
                  setCustomerQuery(e.target.value);
                  setValue("customerName", e.target.value, {
                    shouldValidate: true,
                    shouldDirty: true,
                  });
                  handleCustomerSelect(e);
                }}
                onFocus={() => setShowSuggestions(true)}
                onBlur={() => setTimeout(() => setShowSuggestions(false), 100)}
                type="text"
                className={fieldBase + " placeholder:text-[#a78bfa]"}
                placeholder="Όνομα πελάτη"
                required={appointmentType === "appointment"}
              />
              {showSuggestions && (() => {
                const q = customerQuery.trim().toLowerCase();
                const filteredCustomers =
                  q.length === 0
                    ? customers
                    : customers
                        .filter((c) => (c.name || "").toLowerCase().includes(q))
                        .sort((a, b) => {
                          const aName = (a.name || "").toLowerCase();
                          const bName = (b.name || "").toLowerCase();
                          const aStarts = aName.startsWith(q);
                          const bStarts = bName.startsWith(q);
                          if (aStarts && !bStarts) return -1;
                          if (!aStarts && bStarts) return 1;
                          return aName.localeCompare(bName);
                        });
                if (filteredCustomers.length === 0) return null;
                return (
                <div className="mt-2 max-h-40 overflow-y-auto rounded border border-purple-700 bg-[#181a23]">
                  {filteredCustomers.map((customer) => (
                    <button
                      key={customer.phoneNumber}
                      type="button"
                      className="flex w-full items-center px-3 py-2 text-left text-sm text-[#ede9fe] hover:bg-[#1f2333]"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        setCustomerQuery(customer.name);
                        setValue("customerName", customer.name, {
                          shouldValidate: true,
                          shouldDirty: true,
                        });
                        handleCustomerSelect({ target: { value: customer.name } });
                        setShowSuggestions(false);
                      }}
                    >
                      <span
                        className="inline-block h-2 w-2 rounded-full mr-2"
                        style={{ backgroundColor: getCustomerHexColor(customer) }}
                      />
                      {customer.name}
                    </button>
                  ))}
                </div>
                );
              })()}
            </div>
          )}

          {/* Phone Number */}
          {appointmentType === "appointment" && (
            <div>
              <label className={labelClass}>ΤΗΛΕΦΩΝΟ</label>
              <input
                {...register("phoneNumber")}
                type="text"
                inputMode="tel"
                className={fieldBase + " placeholder:text-[#a78bfa]"}
                placeholder="Τηλέφωνο πελάτη"
                required={appointmentType === "appointment"}
              />
            </div>
          )}

          {/* Date/Time */}
          <div>
            <label className={labelClass}>ΗΜΕΡΑ & ΩΡΑ</label>
            <DatePicker
              selected={
                appointmentDateTime ? new Date(appointmentDateTime) : null
              }
              onChange={(date) => setAppointmentDateTime(date)}
              showTimeSelect
              timeFormat="HH:mm"
              timeIntervals={5}
              dateFormat="dd/MM/yyyy HH:mm"
              placeholderText="Επιλέξτε ημέρα & ώρα"
              className={fieldBase + " w-full !bg-[#181a23] !text-[#a78bfa]"}
              calendarClassName="!bg-[#161a23] !text-[#ede9fe] !rounded-lg !border !border-[#a78bfa]"
              popperClassName="z-[9999]"
              locale="el"
              popperPlacement="bottom"
              withPortal
              // Tap-only input: opens on tap but suppresses the mobile keyboard (inputMode=none).
              customInput={<TapOnlyInput />}
              wrapperClassName="w-full"
            />
          </div>

          {/* Barber */}
          <div>
            <label className={labelClass}>ΚΟΥΡΕΑΣ</label>
            <select
              {...register("barber")}
              className={fieldBase + " text-[#a78bfa]"}
              defaultValue=""
            >
              <option value="" disabled hidden className="text-[#a78bfa]">
                Επιλέξτε κουρέα
              </option>
              <option value="ΛΕΜΟ" className="text-[#a78bfa]">
                ΛΕΜΟ
              </option>
              <option value="ΦΟΡΟΥ" className="text-[#a78bfa]">
                ΦΟΡΟΥ
              </option>
              <option value="ΚΟΥΣΙΗΣ" className="text-[#10B981]">
                ΚΟΥΣΙΗΣ
              </option>
            </select>
          </div>

          {/* Type */}
          <div>
            <label className={labelClass}>ΤΥΠΟΣ ΚΑΤΑΧΩΡΗΣΗΣ</label>
            <select
              {...typeField}
              className={fieldBase + " text-[#a78bfa]"}
              value={appointmentType}
              onChange={(e) => {
                typeField.onChange(e);
                setAppointmentType(e.target.value);
              }}
            >
              <option value="" disabled hidden className="text-[#a78bfa]">
                Επιλέξτε τύπο
              </option>
              <option value="appointment">Ραντεβού</option>
              <option value="break">Διάλειμμα</option>
              <option value="lock">Κλείδωμα</option>
            </select>
            {appointmentType === "lock" && (
              <p className="text-xs text-purple-200 mt-1">
                Τα κλειδώματα αποκρύπτουν διαθέσιμα slots από το δημόσιο site,
                αλλά μπορείτε πάντα να κλείσετε ραντεβού εσωτερικά πάνω από αυτά.
              </p>
            )}
          </div>

          {appointmentType === "lock" && (
            <div>
              <label className={labelClass}>ΑΙΤΙΑ ΚΛΕΙΔΩΜΑΤΟΣ (Προαιρετικό)</label>
              <input
                type="text"
                value={lockReasonValue}
                onChange={(e) => setLockReasonValue(e.target.value)}
                className={fieldBase + " placeholder:text-[#a78bfa]"}
                placeholder="π.χ. Προσωπικές υποχρεώσεις"
              />
            </div>
          )}

          {/* Recurrence */}
          <div>
            <label className={labelClass}>ΕΠΑΝΑΛΗΨΗ ΡΑΝΤΕΒΟΥ</label>
            <select
              className={fieldBase + " text-[#a78bfa]"}
              value={recurrence}
              onChange={(e) => setRecurrence(e.target.value)}
            >
              <option value="none">Κανένα</option>
              <option value="weekly">Εβδομαδιαίο</option>
            </select>
            {recurrence === "weekly" && (
              <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                <select
                  className={fieldBase + " text-[#a78bfa]"}
                  value={repeatInterval}
                  onChange={(e) => setRepeatInterval(Number(e.target.value))}
                >
                  {[1, 2, 3, 4, 5, 10, 20].map((interval) => (
                    <option key={interval} value={interval}>
                      {interval} εβδομάδες
                    </option>
                  ))}
                </select>
                <select
                  className={fieldBase + " text-[#a78bfa]"}
                  value={repeatCount}
                  onChange={(e) => setRepeatCount(Number(e.target.value))}
                >
                  {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((count) => (
                    <option key={count} value={count}>
                      {count} ραντεβού
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Duration */}
          <div>
            <label className={labelClass}>ΔΙΑΡΚΕΙΑ (ΛΕΠΤΑ)</label>
            {appointmentType === "break" && (
              <div className="flex items-center gap-2 mt-2 mb-3 text-sm text-purple-200">
                <input
                  id="breakFullDay"
                  type="checkbox"
                  checked={breakFullDay}
                  onChange={(e) => setBreakFullDay(e.target.checked)}
                  className="h-4 w-4 rounded border-purple-400 bg-[#181a23] text-purple-400 focus:ring-purple-400"
                />
                <label htmlFor="breakFullDay" className="cursor-pointer select-none">
                  Κλείδωσε όλο το ωράριο (07:00 - 21:00)
                </label>
              </div>
            )}
            {appointmentType === "lock" && (
              <div className="flex items-center gap-2 mt-2 mb-3 text-sm text-purple-200">
                <input
                  id="lockFullDay"
                  type="checkbox"
                  checked={lockFullDay}
                  onChange={(e) => setLockFullDay(e.target.checked)}
                  className="h-4 w-4 rounded border-purple-400 bg-[#181a23] text-purple-400 focus:ring-purple-400"
                />
                <label htmlFor="lockFullDay" className="cursor-pointer select-none">
                  Κλείδωσε όλη την ημέρα (07:00 - 21:00)
                </label>
              </div>
            )}
            {(appointmentType === "break" && breakFullDay) ||
            (appointmentType === "lock" && lockFullDay) ? (
              <div className={`${fieldBase} flex items-center justify-between`}>
                <span>Ολόκληρη ημέρα</span>
                <span className="font-semibold text-purple-100">
                  {BREAK_FULL_DAY_MINUTES} λεπτά (~{BREAK_FULL_DAY_HOURS} ώρες)
                </span>
              </div>
            ) : (
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <select
                  className={fieldBase + " w-full sm:w-32 text-[#a78bfa]"}
                  value={
                    DURATION_OPTIONS.includes(Number(duration))
                      ? duration
                      : "custom"
                  }
                  onChange={handleDurationChange}
                >
                  {DURATION_OPTIONS.map((mins) => (
                    <option key={mins} value={mins}>
                      {mins} λεπτά
                    </option>
                  ))}
                  <option value="custom">Άλλο</option>
                </select>
                {(!DURATION_OPTIONS.includes(Number(duration)) ||
                  duration === "" ||
                  duration === "custom") && (
                  <input
                    className={fieldBase + " w-full sm:w-24 placeholder:text-[#a78bfa]"}
                    type="number"
                    min={
                      appointmentType === "break"
                        ? BREAK_MIN_MINUTES
                        : 10
                    }
                    max={
                      appointmentType === "break"
                        ? BREAK_FULL_DAY_MINUTES
                        : 600
                    }
                    step={5}
                    value={durationCustom}
                    onChange={handleDurationCustomChange}
                    placeholder="π.χ. 75"
                    required={
                      appointmentType === "appointment" ||
                      (appointmentType === "lock" && !lockFullDay) ||
                      (appointmentType === "break" && !breakFullDay)
                    }
                  />
                )}
              </div>
            )}
          </div>
{/* Date of Birth (optional) */}
          {appointmentType === "appointment" && (
            <div>
              <label className={labelClass}>ΗΜΕΡΟΜΗΝΙΑ ΓΕΝΝΗΣΗΣ (Προαιρετικό)</label>
             <Controller
  control={control}
  name="dateOfBirth"
  defaultValue=""
  render={({ field }) => (
    <DatePicker
      selected={field.value ? new Date(field.value) : null}
      onChange={(date) =>
        field.onChange(date ? date.toISOString().slice(0, 10) : "")
      }
     onChangeRaw={(e) => {
  let v = e.target.value.replace(/\D/g, ""); // remove non-numbers

  // Auto-pad day
  if (v.length === 1 && parseInt(v, 10) > 3) {
    v = "0" + v; // e.g. 4 → 04
  }

  // Auto-pad month when user just finished typing day
  if (v.length === 3 && parseInt(v[2], 10) > 1) {
    v = v.slice(0, 2) + "0" + v[2];
  }

  // Insert slashes
  if (v.length >= 5) {
    v = v.replace(/(\d{2})(\d{2})(\d{0,4})/, "$1/$2/$3");
  } else if (v.length >= 3) {
    v = v.replace(/(\d{2})(\d{0,2})/, "$1/$2");
  }

  e.target.value = v;
}}
      dateFormat="dd/MM/yyyy"
      placeholderText="ΗΗ/ΜΜ/ΧΧΧΧ"
      className={fieldBase + " w-full !bg-[#181a23] !text-[#a78bfa]"}
      calendarClassName="!bg-[#161a23] !text-[#ede9fe] !rounded-lg !border !border-[#a78bfa]"
      locale="el"
      showYearDropdown
      scrollableYearDropdown
      yearDropdownItemNumber={150}
      maxDate={new Date()}
      isClearable
      withPortal
    />
  )}
/>
            </div>
          )}



          {/* Buttons */}
          <div className="sticky bottom-0 z-10 mt-4 -mx-1 rounded-xl border border-purple-900/60 bg-[#17182a]/95 p-1 backdrop-blur-sm">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <button type="submit" className={`${primary} w-full sm:w-auto`}>
                {isEditing ? "Ενημέρωση" : "Προσθήκη"}
              </button>
              <button
                type="button"
                className={`${secondary} w-full sm:w-auto`}
                onClick={onClose}
              >
                Άκυρο
              </button>
              {isEditing && onDelete && (
                <button
                  type="button"
                  className={`${deleteBtn} w-full sm:w-auto sm:ml-auto`}
                  onClick={handleDelete}
                >
                  Διαγραφή
                </button>
              )}
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

export default AppointmentForm;
