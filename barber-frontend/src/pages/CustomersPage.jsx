import { useEffect, useState, useRef } from "react";
import { fetchCustomers, addCustomer, apiFetch } from "../utils/api";
import { getCustomerTextColorClass } from "../utils/customerColors";
import Select from "react-select";
import DatePicker from "react-datepicker";
import "react-datepicker/dist/react-datepicker.css";
import { registerLocale } from "react-datepicker";
import el from "date-fns/locale/el";
import { toast, ToastContainer } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";

registerLocale("el", el);

import CustomerDetailsDrawer from "../_components/CustomerDetailsDrawer";
import { FaTrash, FaEdit, FaEye, FaPlus, FaTimes } from "react-icons/fa";
import Skeleton from "react-loading-skeleton";
import "react-loading-skeleton/dist/skeleton.css";

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || "http://localhost:5002/api";

const barberOptions = [
  { value: "ΛΕΜΟ", label: "ΛΕΜΟ" },
  { value: "ΦΟΡΟΥ", label: "ΦΟΡΟΥ" },
  { value: "ΚΟΥΣΙΗΣ", label: "ΚΟΥΣΙΗΣ" },
];
const CustomersPage = () => {
  const [customers, setCustomers] = useState([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState(null);
  const [selectedCustomerOption, setSelectedCustomerOption] = useState(null);
  const [editMode, setEditMode] = useState(null);
  const [editData, setEditData] = useState({
    name: "",
    phoneNumber: "",
    barber: "",
    dateOfBirth: "",
  });
  const [isLoading, setIsLoading] = useState(true);
  const [addMode, setAddMode] = useState(false);
  const [addData, setAddData] = useState({
    name: "",
    phoneNumber: "",
    barber: "",
    dateOfBirth: "",
  });
  const [adding, setAdding] = useState(false);
  const totalCustomers = customers.length;
  const editRef = useRef(null);
  const customerRowRefs = useRef({});
 

  // Fetch customers from backend
  useEffect(() => {
    const loadCustomers = async () => {
      try {
        const customerData = await fetchCustomers();
        const updatedCustomers = customerData.map((customer) => ({
          ...customer,
          barberColor: getCustomerTextColorClass(customer),
        }));
        setCustomers(
          updatedCustomers.sort((a, b) => a.name.localeCompare(b.name))
        );
      } catch (error) {
        console.error("Error fetching customers:", error);
      } finally {
        setIsLoading(false);
      }
    };
    loadCustomers();
  }, []);

  // Click outside handler to exit edit mode
  useEffect(() => {
    const handleClickOutside = (event) => {
      // The barber menu and the date picker open in portals (outside the row), so a tap in
      // them must not count as "outside" — otherwise picking a value would close the editor.
      const inPortal = event.target.closest?.(
        ".rs__menu, .react-datepicker, .react-datepicker__portal, .react-datepicker-popper"
      );
      if (editRef.current && !editRef.current.contains(event.target) && !inPortal) {
        setEditMode(null);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  // Delete customer
 const deleteCustomer = async (id) => {
  const confirmDelete = window.confirm(
    "Θέλετε σίγουρα να διαγράψετε τον πελάτη; Η ενέργεια δεν αναιρείται."
  );
  if (!confirmDelete) return;

  try {
    const response = await apiFetch(`${API_BASE_URL}/customers/${id}`, {
      method: "DELETE",
    });
    if (!response.ok) throw new Error("Failed to delete customer");
    setCustomers((prev) => prev.filter((customer) => customer._id !== id));
    toast.success("Ο πελάτης διαγράφηκε!");
  } catch (error) {
    toast.error("Αποτυχία διαγραφής πελάτη.");
    console.error("Error deleting customer:", error);
  }
};


  // Enable edit mode for a specific customer
  const handleEditClick = (customer) => {
    setEditMode(customer._id);
    setEditData({
      name: customer.name,
      phoneNumber: customer.phoneNumber,
      barber: customer.barber || "",
      dateOfBirth: customer.dateOfBirth || "",
    });
  };

  const handleEditChange = (e) => {
    const { name, value } = e.target;
    setEditData((prev) => ({ ...prev, [name]: value }));
  };

  const handleBarberChange = (selectedOption) => {
    setEditData((prev) => ({ ...prev, barber: selectedOption.value }));
  };

 const handleEditSubmit = async (id) => {
  try {
    const response = await apiFetch(`${API_BASE_URL}/customers/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(editData),
    });

    if (!response.ok) {
      // 409 = Duplicate phone number (if handled in backend)
      if (response.status === 409) {
        toast.error("Υπάρχει ήδη πελάτης με αυτό το τηλέφωνο.");
      } else {
        toast.error("Αποτυχία ενημέρωσης πελάτη.");
      }
      return;
    }

    const updatedCustomer = await response.json();
    const updatedCustomerWithColor = {
      ...updatedCustomer,
      barberColor: getCustomerTextColorClass(updatedCustomer),
    };

    setCustomers((prev) =>
      prev.map((customer) =>
        customer._id === id ? updatedCustomerWithColor : customer
      )
    );
    setEditMode(null);
    toast.success("Επιτυχής ενημέρωση πελάτη!");
  } catch (er) {
    toast.error("Αποτυχία ενημέρωσης πελάτη.");
    console.error("Error updating customer:", er);

  }
};



  // ADD CUSTOMER
  const handleAddChange = (e) => {
    const { name, value } = e.target;
    setAddData((prev) => ({ ...prev, [name]: value }));
  };

  const handleAddBarberChange = (selectedOption) => {
    setAddData((prev) => ({ ...prev, barber: selectedOption.value }));
  };

 const handleAddSubmit = async (e) => {
  e.preventDefault();
  if (!addData.name || !addData.phoneNumber) {
    toast.error("Το όνομα και το τηλέφωνο είναι υποχρεωτικά πεδία.");
    return;
  }
  setAdding(true);
  try {
    const newCustomer = await addCustomer(addData); // Use your util
   setCustomers((prev) =>
  [...prev, {
    ...newCustomer,
    barberColor: getCustomerTextColorClass(newCustomer),
  }].sort((a, b) => a.name.localeCompare(b.name))
);

    setAddMode(false);
    setAddData({
      name: "",
      phoneNumber: "",
      barber: "",
      dateOfBirth: "",
    });
    toast.success("Ο πελάτης προστέθηκε!");
  } catch (err) {
    // 👇 Add this check for duplicate phone number (from backend)
    if (err && err.message && err.message.includes("already exists")) {
      toast.error("Υπάρχει ήδη πελάτης με αυτό το τηλέφωνο.");
    } else {
      toast.error("Αποτυχία προσθήκης πελάτη.");
    }
    console.error("Error adding customer:", err);
  } finally {
    setAdding(false);
  }
};




  const customerOptions = customers.map((customer) => ({
    value: customer._id,
    label: `${customer.name} - ${customer.phoneNumber}`,
  }));

  const scrollToCustomerRow = (customerId) => {
    if (!customerId) return;
    const row = customerRowRefs.current[customerId];
    if (row && typeof row.scrollIntoView === "function") {
      row.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  };

  // ----- shared react-select look (16px text so iOS never zooms; menu above everything)
  const selectStyles = (extra = {}) => ({
    control: (base, state) => ({
      ...base,
      backgroundColor: "#1e293b",
      borderColor: state.isFocused ? "#a78bfa" : "#3b82f6",
      boxShadow: state.isFocused ? "0 0 0 2px #a78bfa55" : "none",
      color: "white",
      borderRadius: "10px",
      minHeight: "46px",
      fontSize: "16px",
      ...(extra.control || {}),
    }),
    menuPortal: (base) => ({ ...base, zIndex: 1500 }),
    menu: (base) => ({ ...base, backgroundColor: "#1e293b", color: "white", borderRadius: "10px" }),
    option: (base, state) => ({
      ...base,
      backgroundColor: state.isFocused ? "#3b82f6" : "#1e293b",
      color: "white",
      padding: "12px",
      fontSize: "16px",
    }),
    singleValue: (base) => ({ ...base, color: "white" }),
    placeholder: (base) => ({ ...base, color: "#9ca3af" }),
    input: (base) => ({ ...base, color: "white", fontSize: "16px" }),
  });
  const portalTarget = typeof document !== "undefined" ? document.body : null;
  const fieldClass =
    "w-full rounded-lg border border-[#a78bfa] bg-[#181c2b] px-3 py-2.5 text-base text-[#ede9fe] focus:outline-none focus:ring-2 focus:ring-[#a78bfa]";

  return (
    <div className="relative mx-auto w-full max-w-5xl p-1 sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-white">
          ΠΕΛΑΤΕΣ{" "}
          <span className="text-base text-gray-300">
            ({totalCustomers.toLocaleString("el-GR")})
          </span>
        </h1>
        <button
          className="flex items-center gap-2 rounded-lg bg-green-600 px-4 py-2.5 font-semibold text-white shadow hover:bg-green-700"
          onClick={() => setAddMode((prev) => !prev)}
        >
          {addMode ? <FaTimes /> : <FaPlus />}
          <span>{addMode ? "Κλείσιμο" : "Προσθήκη"}</span>
        </button>
      </div>

      {addMode && (
        <form
          onSubmit={handleAddSubmit}
          className="mb-6 grid grid-cols-1 gap-3 rounded-xl border border-[#3b82f6] bg-[#1e293b] p-4 sm:grid-cols-2 lg:grid-cols-4"
        >
          <input
            type="text"
            name="name"
            placeholder="Όνομα"
            value={addData.name}
            onChange={handleAddChange}
            className={fieldClass}
            autoFocus
          />
          <input
            type="tel"
            name="phoneNumber"
            placeholder="Τηλέφωνο"
            value={addData.phoneNumber}
            onChange={handleAddChange}
            className={fieldClass}
          />
          <Select
            options={barberOptions}
            placeholder="Επιλέξτε Barber"
            value={barberOptions.find((option) => option.value === addData.barber)}
            onChange={handleAddBarberChange}
            isSearchable={false}
            menuPortalTarget={portalTarget}
            styles={selectStyles({ control: { backgroundColor: "#181c2b", borderColor: "#a78bfa" } })}
          />
          <DatePicker
            selected={addData.dateOfBirth ? new Date(addData.dateOfBirth) : null}
            onChange={(date) =>
              setAddData((prev) => ({
                ...prev,
                dateOfBirth: date ? date.toISOString().slice(0, 10) : "",
              }))
            }
            dateFormat="dd/MM/yyyy"
            placeholderText="Ημερ. Γέννησης"
            className={fieldClass}
            wrapperClassName="w-full"
            calendarClassName="!bg-[#161a23] !text-[#ede9fe]"
            locale="el"
            yearDropdownItemNumber={100}
            showYearDropdown
            scrollableYearDropdown
            maxDate={new Date()}
            withPortal
          />
          <div className="flex gap-2 sm:col-span-2 lg:col-span-4">
            <button
              type="submit"
              disabled={adding}
              className="flex-1 rounded-lg bg-[#a78bfa] px-6 py-3 font-bold text-[#161a23] shadow transition hover:bg-[#ede9fe] sm:flex-none"
            >
              {adding ? "Προσθήκη..." : "Αποθήκευση"}
            </button>
            <button
              type="button"
              onClick={() => setAddMode(false)}
              className="rounded-lg bg-red-500 px-4 py-3 font-semibold text-white shadow"
              aria-label="Ακύρωση"
            >
              <FaTimes />
            </button>
          </div>
        </form>
      )}

      {isLoading ? (
        <Skeleton count={5} height={30} className="mb-4" />
      ) : customers.length === 0 ? (
        <p className="text-white">ΔΕΝ ΒΡΕΘΗΚΑΝ ΠΕΛΑΤΕΣ.</p>
      ) : (
        <div>
          <div className="mb-4 w-full sm:max-w-md">
            <Select
              options={customerOptions}
              placeholder="Αναζήτηση Πελάτη"
              isClearable
              isSearchable
              value={selectedCustomerOption}
              onChange={(option) => {
                setSelectedCustomerOption(option);
                setSelectedCustomerId(option ? option.value : null);
                if (option?.value) {
                  setTimeout(() => scrollToCustomerRow(option.value), 0);
                }
              }}
              menuPortalTarget={portalTarget}
              menuPosition="fixed"
              maxMenuHeight={280}
              noOptionsMessage={() => "Δεν βρέθηκε πελάτης"}
              styles={selectStyles()}
            />
          </div>
          <ul className="max-h-[calc(100dvh-14rem)] space-y-1 overflow-y-auto overscroll-contain pr-1 sm:max-h-[60vh]">
            {customers.map((customer) => (
              <li
                key={customer._id}
                ref={(el) => {
                  if (el) customerRowRefs.current[customer._id] = el;
                }}
                className={`flex items-center justify-between gap-2 border-b border-white/10 py-2 ${customer.barberColor}`}
              >
                {editMode === customer._id ? (
                  <div className="grid min-w-0 flex-1 grid-cols-1 gap-2 sm:grid-cols-2" ref={editRef}>
                    <input
                      type="text"
                      name="name"
                      value={editData.name}
                      onChange={handleEditChange}
                      className={fieldClass}
                      placeholder="Όνομα"
                    />
                    <input
                      type="tel"
                      name="phoneNumber"
                      value={editData.phoneNumber}
                      onChange={handleEditChange}
                      className={fieldClass}
                      placeholder="Τηλέφωνο"
                    />
                    <Select
                      options={barberOptions}
                      placeholder="Επιλέξτε Barber"
                      value={barberOptions.find((option) => option.value === editData.barber)}
                      onChange={handleBarberChange}
                      isSearchable={false}
                      menuPortalTarget={portalTarget}
                      classNamePrefix="rs"
                      styles={selectStyles()}
                    />
                    <DatePicker
                      selected={editData.dateOfBirth ? new Date(editData.dateOfBirth) : null}
                      onChange={(date) =>
                        setEditData((prev) => ({
                          ...prev,
                          dateOfBirth: date ? date.toISOString().slice(0, 10) : "",
                        }))
                      }
                      dateFormat="dd/MM/yyyy"
                      placeholderText="Ημερ. Γέννησης"
                      className={fieldClass}
                      wrapperClassName="w-full"
                      calendarClassName="!bg-[#161a23] !text-[#ede9fe]"
                      locale="el"
                      yearDropdownItemNumber={100}
                      showYearDropdown
                      scrollableYearDropdown
                      maxDate={new Date()}
                      withPortal
                    />
                    <button
                      onClick={() => handleEditSubmit(customer._id)}
                      className="rounded-lg bg-green-500 px-4 py-2.5 font-semibold text-white sm:col-span-2 sm:justify-self-start"
                    >
                      ΑΠΟΘΗΚΕΥΣΗ
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setSelectedCustomerId(customer._id)}
                    className="flex min-w-0 flex-1 flex-col text-left sm:flex-row sm:items-baseline sm:gap-4"
                  >
                    <span className="truncate font-medium">{customer.name}</span>
                    <span className="truncate text-sm opacity-80 sm:text-base">{customer.phoneNumber}</span>
                  </button>
                )}
                <div className="flex shrink-0 items-center">
                  <button
                    onClick={() => handleEditClick(customer)}
                    className="flex h-10 w-10 items-center justify-center rounded-lg text-blue-500 hover:bg-white/5 hover:text-blue-400"
                    aria-label="Επεξεργασία"
                  >
                    <FaEdit size={19} />
                  </button>
                  <button
                    onClick={() => setSelectedCustomerId(customer._id)}
                    className="flex h-10 w-10 items-center justify-center rounded-lg text-cyan-400 hover:bg-white/5 hover:text-cyan-300"
                    aria-label="Προβολή"
                  >
                    <FaEye size={19} />
                  </button>
                  <button
                    onClick={() => deleteCustomer(customer._id)}
                    className="flex h-10 w-10 items-center justify-center rounded-lg text-red-500 hover:bg-white/5 hover:text-red-400"
                    aria-label="Διαγραφή"
                  >
                    <FaTrash size={18} />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
      {selectedCustomerId && (
        <CustomerDetailsDrawer
          customerId={selectedCustomerId}
          onClose={() => {
            setSelectedCustomerId(null);
            setSelectedCustomerOption(null);
          }}
        />
      )}
      <ToastContainer position="top-center" autoClose={2500} />
    </div>
  );
};

export default CustomersPage;
