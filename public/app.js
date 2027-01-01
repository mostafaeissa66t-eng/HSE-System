// =================================== */
// CLIENT-SIDE LOGIC (app.js - Secured V8)
// =================================== */

// --- التعريفات العالمية (Global Scope) ---
let initialData = null;
let evaluatedEmpIds = [];
let currentUser = null;
const API_URL = "/api";
// مصفوفة لجنة الاعتمادات (ضع الـ Usernames الصحيحة هنا)
const STORE_COMMITTEE = ["ahmed.attia", "mostafa.khaled"];
const CENTRAL_STORE_NAME = "مخزن الهندسية";

window.showLoader = function (message = "جاري التحميل...") {
  const loaderEl = document.getElementById("loader-overlay");
  if (loaderEl) {
    const loaderText = loaderEl.querySelector("p");
    if (loaderText) loaderText.textContent = message;
    loaderEl.style.zIndex = "999999"; // لضمان ظهوره فوق أي نافذة منبثقة (Modal)
    loaderEl.style.display = "flex";
  }
};
// =================================================================
// --- وحدة الحماية العالمية: تعقيم البيانات (Global XSS Sanitizer) ---
// =================================================================

// دالة لتحويل الرموز الخطيرة إلى نصوص آمنة
window.escapeHTML = function (str) {
  if (typeof str !== "string") return str;
  return str.replace(/[&<>'"]/g, function (match) {
    const escapeMap = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      "'": "&#39;",
      '"': "&quot;",
    };
    return escapeMap[match];
  });
};

// دالة ذكية تلف على كل الداتا (مهما كان حجمها أو تعقيدها) وتعقمها
window.sanitizeData = function (data) {
  if (typeof data === "string") {
    return window.escapeHTML(data);
  }
  if (Array.isArray(data)) {
    return data.map((item) => window.sanitizeData(item));
  }
  if (data !== null && typeof data === "object") {
    const sanitizedObj = {};
    for (const key in data) {
      sanitizedObj[key] = window.sanitizeData(data[key]);
    }
    return sanitizedObj;
  }
  return data; // الأرقام والبيانات الفارغة ترجع كما هي
};

window.hideLoader = function () {
  const loaderEl = document.getElementById("loader-overlay");
  if (loaderEl) {
    setTimeout(() => {
      loaderEl.style.display = "none";
    }, 100);
  }
};

window.showMessage = function (element, text, isSuccess) {
  if (element) {
    element.textContent = text;
    element.className = isSuccess ? "success-message" : "error-message";
    element.style.display = "block";
    setTimeout(() => {
      element.style.display = "none";
    }, 5000);
  }
};

// جعل دالة تعبئة القوائم مرئية للجميع
window.fillSelect = function (element, dataArray) {
  if (!element) return;
  element.innerHTML = '<option value="">-- اختر --</option>';
  if (dataArray && Array.isArray(dataArray)) {
    dataArray.forEach((item) => {
      if (typeof item === "string" || typeof item === "number") {
        element.add(new Option(item, item));
      } else if (item.id && item.name) {
        element.add(new Option(item.name, item.id));
      }
    });
  }
};

// متغير عالمي لتخزين اللوكيشن الحي (Live GPS)
window.liveGPS = { lat: null, lng: null };

// الدالة الأهم: جعل callApi عالمية وتأمينها (مع دعم الوضع الصامت للنبضات)
window.callApi = async function (action, payload = {}, isSilent = false) {
  let loaderMessage = `جاري ${action}...`;
  if (action === "checkLogin") loaderMessage = "جاري تسجيل الدخول...";
  if (action === "getInitialData") loaderMessage = "جاري تحميل البيانات...";
  if (action === "verifySession") loaderMessage = "جاري التحقق من الأمان...";

  // إظهار اللودر فقط لو مش وضع صامت
  if (!isSilent) window.showLoader(loaderMessage);

  // إرفاق التوكن والـ GPS مع كل طلب
  if (action !== "checkLogin") {
    const token = localStorage.getItem("hse_user_token");
    if (token) payload.token = token;
    payload.liveGPS = window.liveGPS;
  }

  try {
    const response = await fetch(API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: action, payload: payload }),
    });

    const responseText = await response.text();
    if (!isSilent) window.hideLoader();

    if (!response.ok) throw new Error(`API Error: ${response.status}`);

    const result = JSON.parse(responseText);

    if (result && result.status === "error") {
      if (result.message.includes("Access Denied")) {
        localStorage.removeItem("hse_user_token");
        if (action !== "verifySession" && !isSilent) {
          alert(
            "انتهت الجلسة أو تم تغيير الصلاحيات. يرجى تسجيل الدخول من جديد.",
          );
          location.reload();
        }
      }
      throw new Error(result.message);
    }
    return window.sanitizeData(result);
  } catch (error) {
    if (!isSilent) window.hideLoader();
    console.error(`API Error (${action}):`, error);
    throw error;
  }
};
// --- Run when DOM is ready ---
document.addEventListener("DOMContentLoaded", function () {
  // --- GLOBAL STATE ---
  // 1. تعريف العناصر أولاً (SELECTORS) عشان ميعملش خطأ TDZ
  const loader = document.getElementById("loader-overlay");
  const loginScreen = document.getElementById("login-screen");
  const appWrapper = document.getElementById("app-wrapper");
  const loginForm = document.getElementById("login-form");
  const loginError = document.getElementById("login-error");
  const sidebar = document.getElementById("sidebar");
  const sidebarToggle = document.getElementById("sidebar-toggle");
  const content = document.getElementById("content");
  const sidebarMenu = document.getElementById("sidebar-menu");
  const logoutBtn = document.getElementById("logout-btn");

  // ============================================================
  // 2. (التحديث الأمني) التحقق من وجود توكن صالح من السيرفر
  // ============================================================
  const savedToken = localStorage.getItem("hse_user_token");
  if (savedToken) {
    // نطلب من السيرفر يتأكد من التوكن ويرجع بيانات المستخدم الموثوقة
    window
      .callApi("verifySession", {})
      .then((res) => {
        if (res.status === "success") {
          console.log(
            "تم استعادة الجلسة بأمان للمستخدم:",
            res.userInfo.username,
          );
          onLoginSuccess({ userInfo: res.userInfo, isRestore: true });
        }
      })
      .catch((e) => {
        console.error("فشل التحقق من الجلسة:", e);
        localStorage.removeItem("hse_user_token");
        // إظهار شاشة الدخول لو التوكن غير صالح
        if (loginScreen) loginScreen.style.display = "flex";
        if (appWrapper) appWrapper.style.display = "none";
      });
  } else {
    // إظهار شاشة الدخول لو مفيش توكن خالص
    if (loginScreen) loginScreen.style.display = "flex";
    if (appWrapper) appWrapper.style.display = "none";
  }

  // Form & Message Selectors
  const permitForm = document.getElementById("permit-form");
  const permitMsg = document.getElementById("permit-message");
  const obsMsg = document.getElementById("obs-message");
  const closePermitMsg = document.getElementById("close-permit-message");
  const monNcrVioProject = document.getElementById("mon-ncrvio-project");
  const monNcrVioFrom = document.getElementById("mon-ncrvio-from");
  const monNcrVioTo = document.getElementById("mon-ncrvio-to");
  const monNcrVioBtn = document.getElementById("mon-ncrvio-btn");
  const monNcrVioTable = document.getElementById("mon-ncrvio-table");

  // Monitor Section Selectors
  const monitorProjectFilter = document.getElementById(
    "monitor-project-filter",
  );
  const monitorRequesterFilter = document.getElementById(
    "monitor-requester-filter",
  );
  const monitorFromDate = document.getElementById("monitor-from-date");
  const monitorToDate = document.getElementById("monitor-to-date");
  const monitorOpenOnly = document.getElementById("monitor-open-only");
  const monitorSearchBtn = document.getElementById("monitor-search-btn");
  const monitorResultsTable = document.getElementById("monitor-results-table");
  const monitorMessage = document.getElementById("monitor-message");

  // KPI Evaluation Selectors
  const kpiEmployeeSelect = document.getElementById("kpi-employee-select");
  const kpiPeriodSelect = document.getElementById("kpi-period-select");
  const kpiEmployeeJobTitle = document.getElementById("kpi-employee-jobtitle");
  const kpiMessageArea = document.getElementById("kpi-message-area");
  const kpiFormArea = document.getElementById("kpi-form-area");
  const kpiListContainer = document.getElementById("kpi-list-container");
  const kpiSaveBtn = document.getElementById("kpi-save-btn");
  const kpiSaveMessage = document.getElementById("kpi-save-message");

  // (جديد) PPE Section Selectors
  const ppeTransactionType = document.getElementById("ppe-transaction-type");
  const ppeForm = document.getElementById("ppe-form");
  const ppeSupplierGroup = document.getElementById("ppe-supplier-group");
  const ppeTransferGroup = document.getElementById("ppe-transfer-group");
  const ppeRecipientGroup = document.getElementById("ppe-recipient-group");
  const ppeItemsGroup = document.getElementById("ppe-items-group");
  const ppeSupplierName = document.getElementById("ppe-supplier-name");
  const ppeSupplierDate = document.getElementById("ppe-supplier-date");
  const ppeSupplierDest = document.getElementById("ppe-supplier-destination");
  const ppeTransferSource = document.getElementById("ppe-transfer-source");
  const ppeTransferDest = document.getElementById("ppe-transfer-destination");
  const ppeRecipientLocationLabel = document.getElementById(
    "ppe-recipient-location-label",
  );
  const ppeRecipientLocation = document.getElementById(
    "ppe-recipient-location",
  );
  const ppeRecipientType = document.getElementById("ppe-recipient-type");
  const ppeRecipientEmployeeGroup = document.getElementById(
    "ppe-recipient-employee-group",
  );
  const ppeRecipientEmployee = document.getElementById(
    "ppe-recipient-employee",
  );
  const ppeRecipientContractorGroup = document.getElementById(
    "ppe-recipient-contractor-group",
  );
  const ppeRecipientContractorCompany = document.getElementById(
    "ppe-recipient-contractor-company",
  );
  const ppeRecipientNid = document.getElementById("ppe-recipient-nid");
  const ppeNidSearchBtn = document.getElementById("ppe-nid-search-btn");
  const ppeRecipientName = document.getElementById("ppe-recipient-name");
  const ppeItemSelect = document.getElementById("ppe-item-select");
  const ppeItemQty = document.getElementById("ppe-item-qty");
  const ppeAddItemBtn = document.getElementById("ppe-add-item-btn");
  const ppeItemBalance = document.getElementById("ppe-item-balance");
  const ppeCartContainer = document.getElementById("ppe-cart-container");
  const ppeNotes = document.getElementById("ppe-notes");
  const ppeSaveBtn = document.getElementById("ppe-save-btn");
  const ppeMainMessage = document.getElementById("ppe-main-message");
  const ppeShowAllEmp = document.getElementById("ppe-show-all-emp"); // (جديد)
  const ppeSaveMessage = document.getElementById("ppe-save-message");

  // (جديد) Stock Report Selectors
  const stockReportProjectSelect = document.getElementById(
    "stock-report-project",
  );
  const stockReportSearchBtn = document.getElementById(
    "stock-report-search-btn",
  );
  const stockReportResultsTable = document.getElementById(
    "stock-report-results-table",
  );
  const stockReportMessage = document.getElementById("stock-report-message");

  // --- Mappings for Sections ---
  const sectionIcons = {
    Dashboard: "fas fa-tachometer-alt",
    NewPermit: "fas fa-file-signature",
    ClosePermit: "fas fa-clipboard-check",
    NewObservation: "fas fa-eye",
    MyObservations: "fas fa-list-check",
    // تقارير الخطر (Hazards)
    NewHazard: "fas fa-exclamation-circle",
    MyHazards: "fas fa-list-alt",
    MonitorPermits: "fas fa-tasks",
    KpiEvaluation: "fas fa-chart-line",
    ContractorEvaluation: "fas fa-hard-hat",
    PpeTransactions: "fas fa-boxes", // (جديد)
    ProjectStockReport: "fas fa-chart-pie", // (جديد)
    NewTraining: "fas fa-chalkboard-teacher",
    TrainingLog: "fas fa-clipboard-list", // <--- (جديد) أيقونة سجل التدريب
    MonitorObservations: "fas fa-search",
    MonitorHazards: "fas fa-search-location",
    NewNcrViolation: "fas fa-exclamation-triangle",
    MyNCRs: "fas fa-clipboard-check",
    MonitorNcrViolations: "fas fa-folder-open",
    NewContractor: "fas fa-file-upload", // أيقونة رفع ملف
    ContractorAnalytics: "fas fa-chart-pie",
    EmployeeReports: "fas fa-id-card", // (جديد)
    ManageSafetyTeam: "fas fa-user-shield", // أو يمكنك استخدام "fas fa-users-cog"
    NewNearMiss: "fas fa-exclamation-triangle", // Example
    AccidentReport: "fas fa-car-crash",
    MonitorAccidents: "fas fa-file-medical-alt",
    MYAccidents: "fas fa-folder-open",
    DailyHseReport: "fas fa-calendar-check",
    DailyApprovals: "fas fa-check-double",
    MonitorDailyReports: "fas fa-file-archive",
    MonitorKPIs: "fas fa-chart-bar",
    UserTracking: "fas fa-satellite-dish",
    VehicleRegistration: "fas fa-truck-pickup",
    VehicleInspection: "fas fa-clipboard-check",
    ManageVehicles: "fas fa-car-side",
    NewEquipment: "fas fa-snowplow",
    EquipmentInspection: "fas fa-clipboard-check",
    ManageEquipment: "fas fa-toolbox",
    ProjectsLeaderboard: "fas fa-trophy", // الأيقونة
    NewScaffold: "fas fa-layer-group",
    ActiveScaffolds: "fas fa-check-double",
    MonitorScaffolds: "fas fa-archive",
    StoreApprovals: "fas fa-clipboard-check",
    SafetyChampions: "fas fa-medal",
    AwardsManagement: "fas fa-crown",
    NewMeeting: "fas fa-plus-circle",
    FollowupMeetings: "fas fa-tasks",
    MeetingsLog: "fas fa-clipboard-list",
    NewFieldChecklist: "fas fa-camera",
    OpenFieldChecklists: "fas fa-tasks",
    FieldChecklistsLog: "fas fa-folder-open",
    KpiEngineAdmin: "fas fa-sliders-h",
    PtwAuthApplicants: "fas fa-user-check",
    PtwIssuePermit: "fas fa-file-signature",
    PtwClosePermit: "fas fa-lock",
    StarrtNewCard: "fas fa-clipboard-check",
    StarrtCloseCard: "fas fa-clock",
    PtwStarrtRegister: "fas fa-folder-open",
    UsersAccessAdmin: "fas fa-user-cog",
  };
  const sectionNames = {
    Dashboard: "لوحة التحكم",
    NewPermit: "تصريح جديد",
    ClosePermit: "إغلاق التصاريح",
    NewObservation: "تسجيل ملاحظة",
    MyObservations: "متابعة ملاحظاتي",
    NewHazard: "تسجيل خطر (Hazard)",
    MyHazards: "تقارير الخطر المفتوحة",
    MonitorPermits: "سجل التصاريح",
    KpiEvaluation: "تقييم الموظفين",
    ContractorEvaluation: "تقييم المقاولين", // (جديد)
    PpeTransactions: "حركات المخزن", // (جديد)
    ProjectStockReport: "سجل أرصدة المخازن", // (جديد)
    NewTraining: "تسجيل تدريب", // (*** جديد ***) اسم القسم
    TrainingLog: "سجل التدريب", // <--- (جديد) الاسم الظاهر
    MonitorObservations: "سجل الملاحظات",
    MonitorHazards: "سجل المخاطر",
    NewNcrViolation: "تسجيل NCR / مخالفة",
    MyNCRs: "متابعة NCR", // (جديد)
    MonitorNcrViolations: "سجل المخالفات و NCR",
    NewContractor: "تسجيل مقاولين (اشتراطات)",
    ContractorAnalytics: "تحليلات أداء المقاولين",
    EmployeeReports: "تقارير الموظفين", // (جديد)
    ManageSafetyTeam: "إدارة أفراد السلامة",
    AccidentReport: "تسجيل حادث",
    MonitorAccidents: "تقارير مفتوحة",
    NewNearMiss: "Near Miss", // Example
    MYAccidents: "سجل الحوادث",
    DailyHseReport: "تسجيل التقارير اليومية",
    DailyApprovals: "اعتماد التقارير اليومية",
    MonitorDailyReports: "سجل التقارير اليومية",
    MonitorKPIs: "سجل التقييمات", // <--- أضف هذا السطر
    UserTracking: "تتبع المستخدمين (GPS)",
    VehicleRegistration: "تسجيل السيارات",
    VehicleInspection: "فحص السيارات",
    ManageVehicles: "إدارة ومتابعة السيارات",
    NewEquipment: "تسجيل معدة",
    EquipmentInspection: "فحص المعدات",
    ManageEquipment: "إدارة ومتابعة المعدات",
    ProjectsLeaderboard: "تقييم المشروعات", // الاسم
    NewScaffold: "تسجيل سقالة جديدة",
    ActiveScaffolds: "السقالات الحالية بالموقع",
    MonitorScaffolds: "السجل الشامل للسقالات",
    StoreApprovals: "اعتمادات الهندسية",
    SafetyChampions: "فرسان السلامة",
    AwardsManagement: "إدارة التكريمات",
    NewMeeting: "تسجيل اجتماع جديد",
    FollowupMeetings: "متابعة البنود المفتوحة",
    MeetingsLog: "سجل الاجتماعات",
    NewFieldChecklist: "تسجيل فحص ميداني",
    OpenFieldChecklists: "متابعة ملاحظات الفحوصات",
    FieldChecklistsLog: "سجل الفحوصات الميدانية",
    KpiEngineAdmin: "إدارة محرك الـ KPI",
    PtwAuthApplicants: "سجل المعتمدين (AA)",
    PtwIssuePermit: "تسجيل تصريح عمل",
    PtwClosePermit: "إغلاق التصاريح المفتوحة",
    StarrtNewCard: "تسجيل كارت STARRT",
    StarrtCloseCard: "متابعة وإغلاق STARRT",
    PtwStarrtRegister: "سجل التصاريح والـ STARRT",
    UsersAccessAdmin: "صلاحيات المستخدمين",

  };

  // (معدل) هيكل القائمة الجانبية (روابط مباشرة للفردي، وقوائم للمجموعات)
  const sidebarStructure = [
    // 1. الرئيسية (رابط مباشر)
    { type: "link", id: "Dashboard" },
        {
      type: "group",
      title: "تصاريح العمل (PTW)",
      icon: "fas fa-shield-alt",
      children: [
        "PtwAuthApplicants",
        "PtwIssuePermit",
        "PtwClosePermit",
        "StarrtNewCard",
        "StarrtCloseCard",
        "PtwStarrtRegister",
      ],
    },

    // 2. مجموعة التصاريح (قائمة منسدلة - لأن تحتها 3 حاجات)
    {
      type: "group",
      title: "نظام التصاريح",
      icon: "fas fa-file-contract",
      children: ["NewPermit", "ClosePermit", "MonitorPermits"],
    },

    // 3. مجموعة الملاحظات (قائمة منسدلة - تحتها 2)
    {
      type: "group",
      title: "الملاحظات",
      icon: "fas fa-eye",
      children: ["NewObservation", "MyObservations", "MonitorObservations"], // أفناها هنا
    },

    // 4. مجموعة الهازارد (قائمة منسدلة - تحتها 2)
    {
      type: "group",
      title: "تقارير الخطر",
      icon: "fas fa-exclamation-circle",
      children: ["NewHazard", "MyHazards", "MonitorHazards"], // أضفناها هنا
    },

    // 5. مجموعة المخازن (قائمة منسدلة - تحتها 2)
    {
      type: "group",
      title: "المخازن والمهمات",
      icon: "fas fa-boxes",
      children: ["PpeTransactions", "ProjectStockReport", "StoreApprovals"],
    },

    // 6. نظام التدريب (رابط مباشر - لأنه حاجة واحدة)
    {
      type: "group",
      title: "إدارة التدريب", // غيرنا العنوان ليكون أشمل
      icon: "fas fa-chalkboard-teacher",
      children: ["NewTraining", "TrainingLog"], // <--- (تم دمج القسمين هنا)
    },
    {
      type: "group",
      title: "اجتماعات السلامة",
      icon: "fas fa-handshake",
      children: ["NewMeeting", "FollowupMeetings", "MeetingsLog"],
    },
    {
      type: "group",
      title: "نظام التقييم (KPIs)",
      icon: "fas fa-chart-line",
      children: ["KpiEvaluation", "MonitorKPIs", "ContractorEvaluation", "KpiEngineAdmin"],
    },
    {
      type: "group",
      title: "الفحوصات الميدانية",
      icon: "fas fa-clipboard-check",
      children: ["NewFieldChecklist", "OpenFieldChecklists", "FieldChecklistsLog"],
    },
    {
      type: "group",
      title: "إدارة المقاولين",
      icon: "fas fa-hard-hat",
      children: ["NewContractor", "ContractorAnalytics"],
    },
    {
      type: "group",
      title: "إدارة السيارات",
      icon: "fas fa-truck-pickup",
      children: ["VehicleRegistration", "VehicleInspection", "ManageVehicles"],
    },
    {
      type: "group",
      title: "إدارة المعدات",
      icon: "fas fa-snowplow",
      children: ["NewEquipment", "EquipmentInspection", "ManageEquipment"],
    },
    // 8. أخرى (رابط مباشر)
    { type: "link", id: "NewNearMiss" },
    {
      type: "group",
      title: "المخالفات و NCR",
      icon: "fas fa-exclamation-triangle",
      children: ["NewNcrViolation", "MyNCRs", "MonitorNcrViolations"],
    },
    {
      type: "group",
      title: "إدارة الموظفين",
      icon: "fas fa-users",
      children: ["EmployeeReports", "ManageSafetyTeam"],
    },
    {
      type: "group",
      title: "إدارة الحوادث",
      icon: "fas fa-ambulance", // أيقونة المجموعة
      children: ["AccidentReport", "MonitorAccidents", "MYAccidents"],
    },
    {
      type: "group",
      title: "إدارة التقارير اليومية",
      icon: "fas fa-chart-line",
      children: ["DailyHseReport", "DailyApprovals", "MonitorDailyReports"], // سنضيف قسم الاعتماد والسجل لاحقاً هنا
    },
    {
      type: "group",
      title: "تقيمات المشروعات",
      icon: "fas fa-trophy",
      children: ["ProjectsLeaderboard", "SafetyChampions", "AwardsManagement"],
    },
    {
      type: "group",
      title: "إدارة السقالات",
      icon: "fas fa-layer-group",
      children: ["NewScaffold", "ActiveScaffolds", "MonitorScaffolds"],
    },
        {
      type: "group",
      title: "لوحة تحكم الإدارة",
      icon: "fas fa-cogs",
      children: ["UserTracking", "UsersAccessAdmin"],
    },
  ];
  window._APP_SECTION_NAMES = sectionNames;
  window._APP_SIDEBAR_STRUCTURE = sidebarStructure;
  // --- === UTILITY FUNCTIONS (Defined FIRST!) === ---
  function showLoader(message = "جاري التحميل...") {
    const loaderText = loader ? loader.querySelector("p") : null;
    if (loaderText) loaderText.textContent = message;
    if (loader) loader.style.display = "flex";
  }
  function hideLoader() {
    setTimeout(() => {
      if (loader) loader.style.display = "none";
    }, 100);
  }

  // --- (جديد) دالة عامة لتعبئة القوائم المنسدلة ---
  function fillSelect(element, dataArray) {
    if (!element) return;
    element.innerHTML = '<option value="">-- اختر --</option>';
    if (dataArray && Array.isArray(dataArray)) {
      dataArray.forEach((item) => {
        // لو العنصر نص عادي
        if (typeof item === "string" || typeof item === "number") {
          element.add(new Option(item, item));
        }
        // لو العنصر كائن (له id و name) زي الموظفين
        else if (item.id && item.name) {
          element.add(new Option(item.name, item.id));
        }
      });
    }
  }

  // --- =================================== ---
  // --- START APPLICATION LOGIC (Defined AFTER helpers)
  // --- =================================== ---
  // 1. الدالة المساعدة لمعرفة الجهاز (نحطها فوق عشان المتصفح يشوفها الأول)
  function getSimpleDeviceInfo() {
    const ua = navigator.userAgent;
    if (/android/i.test(ua)) return "Android Device";
    if (/iPad|iPhone|iPod/.test(ua)) return "iOS Device";
    if (/Windows/.test(ua)) return "Windows PC";
    if (/Mac/.test(ua)) return "Mac";
    return "جهاز غير معروف";
  }

  // 2. كود تسجيل الدخول الصارم (يطلب GPS دقيق فقط ويرفض الدخول بدونه)
  if (loginForm) {
    loginForm.addEventListener("submit", function (e) {
      e.preventDefault();

      const u = document.getElementById("username");
      const p = document.getElementById("password");
      if (!u || !p) return;
      if (loginError) loginError.style.display = "none";

      const deviceInfo = getSimpleDeviceInfo();
      showLoader("جاري التحميل");

      if (!navigator.geolocation) {
        hideLoader();
        onLoginFailure({ message: "متصفحك لا يدعم تحديد الموقع." });
        return;
      }

      const geoOptions = {
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 0,
      };

      function onGeoSuccess(position) {
        const lat = position.coords.latitude;
        const lng = position.coords.longitude;

        showLoader("جاري تسجيل الدخول...");

        // تحديث اللوكيشن العالمي فوراً
        window.liveGPS.lat = lat;
        window.liveGPS.lng = lng;

        callApi(
          "checkLogin",
          {
            username: u.value,
            password: p.value,
            trackingData: { lat: lat, lng: lng, device: deviceInfo },
          },
          false,
        )
          .then((r) => onLoginSuccess(r))
          .catch((err) => onLoginFailure(err));
      }

      function onGeoError(error) {
        hideLoader();
        let errorMsg =
          "يجب تفعيل (الموقع/GPS) والموافقة على الصلاحية لتتمكن من الدخول.";

        if (error.code === 1) {
          errorMsg =
            "⛔ تم رفض صلاحية الموقع.\n\nللسماح للدخول:\n1. اذهب لإعدادات الهاتف.\n2. ابحث عن إعدادات المتصفح أو التطبيق.\n3. قم بتفعيل إذن (الموقع / Location) واجعله (سماح دائماً).";
        } else if (error.code === 2) {
          errorMsg =
            "⚠️ الـ GPS مغلق في جهازك. يرجى تشغيل (الموقع/Location) من ستارة الهاتف والمحاولة.";
        } else if (error.code === 3) {
          errorMsg =
            "⏳ انتهى وقت البحث عن الموقع. تأكد أنك في مكان مفتوح لتلقط إشارة الـ GPS.";
        }

        onLoginFailure({ message: errorMsg });
      }

      navigator.geolocation.getCurrentPosition(
        onGeoSuccess,
        onGeoError,
        geoOptions,
      );
    });
  }

  function onLoginSuccess(response) {
    // 1. حفظ التوكن السري فقط (لو الدخول جديد)
    if (!response.isRestore && response.token) {
      localStorage.setItem("hse_user_token", response.token);
    }

    // 2. تحديث بيانات المستخدم في النظام
    currentUser = response.userInfo;
    window.currentUser = response.userInfo;

    // 3. إخفاء شاشة اللوجن وإظهار التطبيق
    if (loginScreen) loginScreen.style.display = "none";
    if (appWrapper) appWrapper.style.display = "flex";

    // 4. تحديث واجهة المستخدم (الاسم، الصلاحيات، والتاريخ)
    const wu = document.getElementById("welcome-user");
    const ur = document.getElementById("user-role");
    if (wu) wu.textContent = `أهلاً، ${currentUser.username}`;
    if (ur) ur.textContent = currentUser.role;

    const dashWelcome = document.getElementById("dash-welcome");
    const dashRoleVal = document.getElementById("dash-role-val");
    const dashDateVal = document.getElementById("dash-date-val");

    if (dashWelcome)
      dashWelcome.textContent = `مرحباً بك، ${currentUser.username}`;
    if (dashRoleVal) dashRoleVal.textContent = currentUser.role;

    if (dashDateVal) {
      const options = {
        weekday: "long",
        year: "numeric",
        month: "long",
        day: "numeric",
      };
      dashDateVal.textContent = new Date().toLocaleDateString("ar-EG", options);
    }

    // 5. بناء القائمة الجانبية وتحميل البيانات
    buildSidebar(currentUser.sections);
    loadInitialData();
    showSection("Dashboard");

    // ==============================================================
    // 🚨 المراقبة المستمرة الصارمة للـ GPS (Strict Tracking & Auto Logout)
    // ==============================================================
    if (navigator.geolocation) {
      window.gpsWatcher = navigator.geolocation.watchPosition(
        (pos) => {
          // تحديث اللوكيشن طول ما الموقع مفتوح والـ GPS شغال
          window.liveGPS.lat = pos.coords.latitude;
          window.liveGPS.lng = pos.coords.longitude;
        },
        (err) => {
          // لو قفل الـ GPS من الستارة (Code 2) أو سحب الصلاحية (Code 1) يطرده فوراً
          if (err.code === 1 || err.code === 2) {
            console.warn("GPS Lost or Disabled. Forcing Logout.");
            alert(
              "تنبيه أمني صارم ⛔\nتم إيقاف خدمة الموقع (GPS) أو سحب الصلاحية.\nسيتم تسجيل خروجك فوراً من النظام للحماية.",
            );

            // مسح التوكن وتسجيل الخروج الإجباري
            localStorage.removeItem("hse_user_token");
            location.reload();
          } else {
            // لو الإشارة ضعيفة بس (Code 3) بنصبر عليه ومبنطردوش
            console.warn(
              "GPS signal is weak (Code: " + err.code + "). Waiting...",
            );
          }
        },
        { enableHighAccuracy: true, maximumAge: 10000, timeout: 15000 },
      );

      // نبض القلب (Heartbeat): إرسال الإحداثيات للسيرفر كل 3 دقائق
      if (window.heartbeatInterval) clearInterval(window.heartbeatInterval);
      window.heartbeatInterval = setInterval(() => {
        if (window.liveGPS.lat && window.liveGPS.lng) {
          callApi("heartbeat", { liveGPS: window.liveGPS }, true);
        }
      }, 180000);
    }
  }
  function onLoginFailure(error) {
    const errorMessage =
      error && error.message
        ? error.message
        : "فشل تسجيل الدخول. خطأ غير معروف.";
    if (loginError) {
      loginError.textContent = errorMessage;
      loginError.style.display = "block";
    } else {
      alert(errorMessage);
    }
  }
  if (logoutBtn) {
    logoutBtn.addEventListener("click", function (e) {
      e.preventDefault();
      localStorage.removeItem("hse_user_token"); // مسح التوكن
      showLoader("تسجيل الخروج...");
      location.reload();
    });
  } else {
    console.error("#logout-btn not found.");
  }
  if (sidebarToggle && sidebar) {
    sidebarToggle.addEventListener("click", function () {
      sidebar.classList.toggle("active");
    });
  } else {
    console.error("#sidebar-toggle or #sidebar not found.");
  }
  if (content && sidebar) {
    content.addEventListener("click", function (e) {
      if (
        sidebar.classList.contains("active") &&
        sidebarToggle &&
        !sidebarToggle.contains(e.target)
      ) {
        sidebar.classList.remove("active");
      }
    });
  }

  // (دالة بناء السايد بار الجديدة - تدعم القوائم المنسدلة)
  function buildSidebar(sectionsString) {
    if (!sidebarMenu) return;
    sidebarMenu.innerHTML = "";

    // 1. تحديد صلاحيات المستخدم
    if (!sectionsString) return;
    let userSections = [];
    if (sectionsString.toUpperCase() === "ALL") {
      userSections = Object.keys(sectionNames);
    } else {
      userSections = sectionsString.split(",").map((s) => s.trim());
    }

    // 2. اللف على الهيكل المحدد (sidebarStructure)
    sidebarStructure.forEach((item) => {
      // حالة أ: رابط عادي (ليس مجموعة)
      if (item.type === "link") {
        if (userSections.includes(item.id)) {
          createSingleLink(item.id, sidebarMenu);
        }
      } else if (item.type === "group") {
        // حماية القسم إذا كان مخصصاً للجنة معينة
        if (
          item.restrictedTo &&
          !item.restrictedTo.includes(currentUser.username)
        ) {
          return; // تخطي إضافة هذا القسم
        }

        const allowedChildren = item.children.filter((childId) =>
          userSections.includes(childId),
        );

        if (allowedChildren.length > 0) {
          createGroupMenu(item.title, item.icon, allowedChildren, sidebarMenu);
        }
      }
    });
  }

  // دالة مساعدة لإنشاء رابط عادي
  function createSingleLink(sectionId, parentContainer) {
    if (!sectionNames[sectionId]) return;
    const li = document.createElement("li");
    const a = document.createElement("a");
    a.href = "#";
    a.dataset.section = sectionId;
    a.innerHTML = `<i class="${sectionIcons[sectionId]}"></i> ${sectionNames[sectionId]}`;

    a.addEventListener("click", function (e) {
      e.preventDefault();
      handleMenuClick(this);
    });

    li.appendChild(a);
    parentContainer.appendChild(li);
  }

  // دالة مساعدة لإنشاء قائة منسدلة
  function createGroupMenu(title, iconClass, childrenIds, parentContainer) {
    const li = document.createElement("li");

    // 1. رأس لقائمة (العنوان)
    const aToggle = document.createElement("a");
    aToggle.href = "#";
    aToggle.className = "menu-toggle";
    aToggle.innerHTML = `<span><i class="${iconClass}"></i> ${title}</span> <i class="fas fa-chevron-down"></i>`;

    // 2. حاوية الأبناء (Submenu)
    const ulSub = document.createElement("ul");
    ulSub.className = "submenu";

    // ضافة الأبناء
    childrenIds.forEach((childId) => {
      createSingleLink(childId, ulSub);
    });

    // 3. حدث الضغط (فتح/غلق)
    aToggle.addEventListener("click", function (e) {
      e.preventDefault();
      this.classList.toggle("expanded"); // لتدوير السهم
      ulSub.classList.toggle("show"); // لإظهار القائمة
    });

    li.appendChild(aToggle);
    li.appendChild(ulSub);
    parentContainer.appendChild(li);
  }

  // دالة التعامل مع الضغط على الرابط النهائي
  function handleMenuClick(linkElement) {
    const targetId = linkElement.dataset.section;
    showSection(targetId);

    // إزالة Active من الكل
    document
      .querySelectorAll("#sidebar-menu a")
      .forEach((l) => l.classList.remove("active"));
    linkElement.classList.add("active");

    // في الموبايل، اغلق السايد بار
    if (window.innerWidth <= 768 && sidebar) {
      sidebar.classList.remove("active");
    }
  }

  // (*** هذه هي الدالة المُعدلة ***)
  function showSection(sectionId) {
    if (!sectionId) {
      console.error("showSection: no id.");
      return;
    }
    document.querySelectorAll(".page-section").forEach((section) => {
      if (section) section.style.display = "none";
    });
    const target = document.getElementById(sectionId);
    if (target) {
      target.style.display = "block";
      if (sectionId === "NewPermit") resetPermitForm();
      if (sectionId === "NewObservation") {
        window.initObservationPageFixed();
      }
      if (sectionId === "SafetyChampions") window.initSafetyChampionsPage();
      if (sectionId === "NewMeeting") window.initNewMeetingPage();
      if (sectionId === "FollowupMeetings") window.loadOpenMeetingActions();
      if (sectionId === "MeetingsLog") window.initMeetingsLogPage();
      if (sectionId === "AwardsManagement") window.initAwardsManagementPage();
      if (sectionId === "NewFieldChecklist") window.initNewFieldChecklistPage();
      if (sectionId === "KpiEngineAdmin") window.initKpiEngineAdminPage();
      if (sectionId === "OpenFieldChecklists") window.loadOpenFieldChecklists();
      if (sectionId === "FieldChecklistsLog") window.initFieldChecklistsLogPage();
      if (sectionId === "StoreApprovals") window.loadStoreRequests();
      if (sectionId === "MyObservations") loadMyOpenObservations();
      if (sectionId === "ClosePermit") loadOpenPermits();
      if (sectionId === "PtwAuthApplicants") window.initPtwAaV2Page();
      if (sectionId === "PtwIssuePermit") window.initPtwIssueV2Page();
      if (sectionId === "PtwClosePermit") window.initPtwCloseV2Page();
      if (sectionId === "StarrtNewCard") window.initStarrtNewCardPage();
      if (sectionId === "StarrtCloseCard") window.initStarrtCloseV2Page();
      if (sectionId === "UsersAccessAdmin") window.initUsersAccessAdminPage();
      if (sectionId === "PtwStarrtRegister") window.initPtwRegisterV2Page();

      if (sectionId === "MonitorPermits") {
        populateMonitorProjects();
        if (monitorResultsTable)
          monitorResultsTable.innerHTML = "<p>حدد معايير البحث...</p>";
        if (monitorMessage) monitorMessage.style.display = "none";
      }
      if (sectionId === "KpiEvaluation") {
        initKpiPage();
      }

      if (sectionId === "PpeTransactions") {
        initPpePage(); // (*** هذا هو السطر الجديد ***)
      }
      if (sectionId === "ManageSafetyTeam") window.initManageSafetyTeam();
      if (sectionId === "NewTraining") {
        initTrainingPage();
      }
      // ضف الكود هنا
      if (sectionId === "TrainingLog") {
        initTrainingLogPage();
      }
      if (sectionId === "ProjectStockReport") {
        initStockReportPage(); // (*** هذا هو السطر الجديد ***)
      }
      if (sectionId === "NewHazard") initHazardPage();
      if (sectionId === "MyHazards") loadMyOpenHazards();
      if (sectionId === "MonitorObservations")
        populateMonitorDropdowns(monObsProject);
      if (sectionId === "MonitorHazards")
        populateMonitorDropdowns(monHazProject);
      if (sectionId === "ContractorEvaluation") initContractorEvalPage();
      if (sectionId === "NewNcrViolation") {
        initNcrPage(); // تشغيل الـ NCR
        initViolationPage(); // (nهم) تشغيل المخالفات <-- ده اللي هينشط الكود الرمادي
      }
      if (sectionId === "MyNCRs") loadMyOpenNCRs();
      if (sectionId === "MonitorNcrViolations")
        populateMonitorDropdowns(monNcrVioProject);
      if (sectionId === "NewContractor") initContractorPage();
      if (sectionId === "ContractorAnalytics") {
        // دي الدالة اللي كتبناها في الرد السابق
        if (typeof initContractorAnalyticsPage === "function") {
          initContractorAnalyticsPage();
        }
      }
      if (sectionId === "EmployeeReports") initEmployeeReports();
      if (sectionId === "AccidentReport") initAccidentPage();
      if (sectionId === "MonitorAccidents") loadUserOpenAccidents();
      if (sectionId === "MYAccidents") initMonitorAccidentsPage();
      if (sectionId === "DailyHseReport") {
        initDailyHseReportPage(); // استدعاء دالة التهيئة التي برمجناها في الرد السابق
      }
      if (sectionId === "DailyApprovals") {
        initDailyApprovalsPage();
      }
      if (sectionId === "MonitorKPIs") {
        window.initMonitorKpiPage();
      }
      if (sectionId === "ManageVehicles") window.initManageVehiclesPage();
      if (sectionId === "VehicleInspection") window.initVehicleInspectionPage();
      if (sectionId === "VehicleRegistration") window.initVehiclePage();
      if (sectionId === "UserTracking") window.initUserTrackingPage();
      if (sectionId === "ManageEquipment") window.initManageEquipmentPage();
      if (sectionId === "NewEquipment") window.initNewEquipmentPage();
      if (sectionId === "EquipmentInspection")
        window.initEquipmentInspectionPage();
      if (sectionId === "NewScaffold") window.initNewScaffoldPage();
      if (sectionId === "ActiveScaffolds") window.loadActiveScaffolds();
      if (sectionId === "MonitorScaffolds") {
        populateMonitorDropdowns(document.getElementById("mon-scaf-project"));
        document.getElementById("mon-scaf-results").innerHTML =
          '<p style="text-align: center; padding: 20px; color: #666;">حدد معايير البحث...</p>';
      }
      if (sectionId === "ProjectsLeaderboard") window.initLeaderboardPage();
      if (sectionId === "MonitorDailyReports")
        window.initMonitorDailyReportsPage();
    } else {
      console.error(`Section "#${sectionId}" not found.`);
      const db = document.getElementById("Dashboard");
      if (db) db.style.display = "block"; // Fallback
      const dbl = sidebarMenu
        ? sidebarMenu.querySelector('a[data-section="Dashboard"]')
        : null;
      if (dbl) {
        sidebarMenu
          .querySelectorAll("a")
          .forEach((a) => a.classList.remove("active"));
        dbl.classList.add("active");
      }
    }
  }
  async function loadInitialData() {
    if (!currentUser) {
      console.error("Cannot load initial data: User not set.");
      return;
    }
    try {
      const r = await callApi("getInitialData", {
        userInfo: currentUser,
      });
      onDataLoaded(r);
    } catch (e) {
      onDataLoadFailure(e);
    }
  }
  function onDataLoaded(response) {
    if (response && response.status === "success") {
      initialData = response;
      populateDropdowns(initialData);
      const ms = document.getElementById("MonitorPermits");
      if (ms && ms.style.display !== "none") populateMonitorProjects();
    } else {
      alert("Failed config: " + (response ? response.message : "?"));
    }
  }
  function onDataLoadFailure(error) {
    alert("Failed config connect: " + error.message);
  }
  // ابحث عن الدالة واستبدلها أو عدلها
  function populateDropdowns(data) {
    if (!data) return;
    const fill = (id, key, defaultOption = "اختر...") => {
      const select = document.getElementById(id);
      if (select) {
        select.innerHTML = `<option value="">${defaultOption}</option>`;
        if (data[key] && Array.isArray(data[key])) {
          data[key].forEach(
            (o) => (select.innerHTML += `<option value="${o}">${o}</option>`),
          );
        } else {
          console.warn(`Data key '${key}' missing/not array for #${id}`);
        }
      } else {
        console.warn(`Select element #${id} not found.`);
      }
    };

    // تعبئة القوائم الأساسية
    fill("permit-project", "projects");
    fill("permit-type", "permitTypes");
    fill("permit-requester", "requesters");
    fill("obs-project", "projects");
    fill("monitor-requester-filter", "requesters", "الكل");

    // (جديد) تعبئة أسباب التأخير
    fill("permit-delay-reason", "delayReasons", "-- اختر السبب --");
  }

  /**
   * (جديد) تفحص الوقت الحالي، لو عدى 8 صباحاً تظهر حقول التأخير
   */
  function checkPermitDelay() {
    const delayGroup = document.getElementById("permit-delay-group");
    const delayReason = document.getElementById("permit-delay-reason");
    const delayDesc = document.getElementById("permit-delay-desc");

    if (!delayGroup) return;

    const now = new Date();
    const currentHour = now.getHours();

    // الشرط: لو الساعة كبر من أو تساوي 8 (يعني من 8:00 وأنت طالع)
    // يمكنك تعديل ا شرط لو عايزها بعد 8:30 مثلاً
    if (currentHour >= 8) {
      delayGroup.style.display = "block";
      delayReason.required = true; // اجباري
      delayDesc.required = true; // اجباري
    } else {
      delayGroup.style.display = "none";
      delayReason.required = false;
      delayDesc.required = false;
      delayReason.value = "";
      delayDesc.value = "";
    }
  }

  function resetPermitForm() {
    if (!permitForm || !currentUser) return;
    permitForm.reset();

    // تعبئة البيانات الافتراضية (المشرف، الوقت، التاريخ)
    const i = document.getElementById("permit-issuer");
    const ts = document.getElementById("permit-timestamp");
    const dt = document.getElementById("permit-date");
    if (i) i.value = currentUser.username;
    if (ts)
      ts.value = new Date().toLocaleString("ar-EG", {
        dateStyle: "short",
        timeStyle: "short",
      });
    if (dt) dt.valueAsDate = new Date();

    // (هام) إخفاء حقل المقاول عند الريسيت
    const subcontractorGroup = document.getElementById(
      "permit-subcontractor-group",
    );
    if (subcontractorGroup) subcontractorGroup.style.display = "none";

    // (هام) فحص الوقت لإظهار/إخفاء أسباب التأخير
    if (typeof checkPermitDelay === "function") {
      checkPermitDelay();
    }
  }

  // --- كود حفظ التصريح (المصحح والآمن) ---
  if (permitForm) {
    permitForm.addEventListener("submit", async function (e) {
      // 1. أهم سطر: منع تحديث الصفحة
      e.preventDefault();

      if (!currentUser) return;

      // 2. تجميع البيانات (باستخدام ?.value لمنع الأخطاء لو العنصر مش oوجود)
      const d = {
        projectName: document.getElementById("permit-project")?.value,
        permitDate: document.getElementById("permit-date")?.value,
        shift: document.getElementById("permit-shift")?.value,
        permitType: document.getElementById("permit-type")?.value,
        requester: document.getElementById("permit-requester")?.value,
        siteEngineer: document.getElementById("permit-engineer")?.value,
        // المقاول
        subcontractor: document.getElementById("permit-subcontractor")?.value,
        location: document.getElementById("permit-location")?.value,
        startTime: document.getElementById("permit-starttime")?.value,
        workersCount: document.getElementById("permit-workers")?.value,
        description: document.getElementById("permit-description")?.value,
        // أسباب التأخير
        delayReason: document.getElementById("permit-delay-reason")?.value,
        delayDescription: document.getElementById("permit-delay-desc")?.value,
      };

      // 3. التحقق من الحقول الأساسية
      if (
        !d.projectName ||
        !d.permitDate ||
        !d.shift ||
        !d.permitType ||
        !d.location ||
        !d.startTime ||
        !d.workersCount ||
        !d.description
      ) {
        showMessage(permitMsg, "الرجاء إكمال الحقول الأساسية.", false);
        return;
      }

      // 4. التحقق من سبب التأخير (فقط لو الحقل ظاهر)
      const delayGroup = document.getElementById("permit-delay-group");
      // نتأكد إن العنصر موجود (مش null) وإن الـ display مش none
      if (
        delayGroup &&
        delayGroup.style.display !== "none" &&
        delayGroup.style.display !== ""
      ) {
        if (!d.delayReason || !d.delayDescription) {
          showMessage(
            permitMsg,
            "عفواً، الوقت تجاوز 8 صباحاً. يجب ذكر سبب التأخير وتفاصيله.",
            false,
          );
          return;
        }
      }

      // 5. الإرسال للسيaفر
      try {
        const r = await callApi("savePermit", {
          permitObject: d,
          userInfo: currentUser,
        });
        onPermitSaveSuccess(r);
      } catch (err) {
        onPermitSaveFailure(err);
      }
    });
  }

  function onPermitSaveSuccess(r) {
    // إظهار رسالة النجاح
    showMessage(permitMsg, r ? r.message : "تم.", true);

    // تصفير الفورم
    resetPermitForm();

    // التكد من إخفاء المقاول
    const subcontractorGroup = document.getElementById(
      "permit-subcontractor-group",
    );
    if (subcontractorGroup) subcontractorGroup.style.display = "none";
  }

  function onPermitSaveFailure(e) {
    // إظهار رسالة الخطأ
    showMessage(permitMsg, e.message, false);
  }

  // =================================== */
  // --- منطق إظهار المقاولين الديناميكي ---
  // =================================== */
  const permitProjectSelect = document.getElementById("permit-project");
  const permitRequesterSelect = document.getElementById("permit-requester");
  const subcontractorGroup = document.getElementById(
    "permit-subcontractor-group",
  );
  const subcontractorSelect = document.getElementById("permit-subcontractor");

  async function checkContractorVisibility() {
    if (!permitProjectSelect || !permitRequesterSelect || !subcontractorGroup)
      return;

    const selectedProject = permitProjectSelect.value;
    const selectedRequester = permitRequesterSelect.value;

    const contractorRequesterName = "المقاول";

    if (selectedProject && selectedRequester === contractorRequesterName) {
      subcontractorGroup.style.display = "block";
      subcontractorSelect.innerHTML =
        '<option value="">جاري التحميل...</option>';
      subcontractorSelect.disabled = true;

      try {
        const response = await callApi("getContractorsForProject", {
          projectName: selectedProject,
        });

        if (response.contractors && response.contractors.length > 0) {
          subcontractorSelect.innerHTML =
            '<option value="">-- اختر المقاول --</option>';
          response.contractors.forEach((name) => {
            subcontractorSelect.options.add(new Option(name, name));
          });
          subcontractorSelect.disabled = false;
          subcontractorSelect.required = true;
        } else {
          subcontractorSelect.innerHTML =
            '<option value="">لا يوجد مقاولين لهذا المشروع</option>';
          subcontractorSelect.disabled = true;
          subcontractorSelect.required = false;
        }
      } catch (error) {
        subcontractorSelect.innerHTML = `<option value="">خطأ: ${error.message}</option>`;
        subcontractorSelect.disabled = true;
      }
    } else {
      subcontractorGroup.style.display = "none";
      subcontractorSelect.innerHTML = "";
      subcontractorSelect.required = false;
    }
  }
  if (permitProjectSelect && permitRequesterSelect) {
    permitProjectSelect.addEventListener("change", checkContractorVisibility);
    permitRequesterSelect.addEventListener("change", checkContractorVisibility);
  }
  // --- نهاية منطق المقاولين ---

  async function loadOpenPermits() {
    if (!currentUser) return;
    const lc = document.getElementById("open-permits-list");
    if (lc) lc.innerHTML = "<p>تحميل...</p>";
    try {
      const r = await callApi("getOpenPermits", {
        userInfo: currentUser,
      });
      onOpenPermitsLoaded(r);
    } catch (e) {
      onOpenPermitsLoadFailure(e);
    }
  }
  function onOpenPermitsLoaded(response) {
    const lc = document.getElementById("open-permits-list");
    if (!lc) return;

    if (response.permits && response.permits.length === 0) {
      lc.innerHTML =
        "<p style='text-align:center; padding:20px; color:#666;'>لا توجد تصاريح مفتوحة.</p>";
      return;
    }

    if (response.permits) {
      lc.innerHTML = "";
      response.permits.forEach((p) => {
        const card = document.createElement("div");
        card.className = "permit-card";
        card.innerHTML = `
          <div class="permit-info">
            <p><strong>المشروع:</strong> ${p.project || "-"}</p>
            <p><strong>النوع:</strong> ${p.type || "-"}</p>
            <p><strong>التاريخ:</strong> ${p.date || "-"}</p>
            <p><strong>الوصف:</strong> ${p.description || "-"}</p>
            <p><strong>ID:</strong> ${p.id || "-"}</p>
          </div>
          <button class="btn-close" data-id="${p.id}">
            <i class="fas fa-check-circle"></i> إغلاق
          </button>
        `;

        const btn = card.querySelector(".btn-close");
        if (btn) {
          btn.addEventListener("click", function () {
            // شيلنا الـ confirm المزعج من هنا، وبنستدعي النافذة المنبثقة فوراً
            window.handleClosePermit(this.dataset.id);
          });
        }
        lc.appendChild(card);
      });
    } else {
      lc.innerHTML = `<p class="error-message" style="display:block;">${(response && response.message) || "فشل تحميل."}</p>`;
    }
  }

  function onOpenPermitsLoadFailure(e) {
    const lc = document.getElementById("open-permits-list");
    if (lc)
      lc.innerHTML = `<p class="error-message" style="display:block;">${e.message}</p>`;
  }
  // =================================================================
  // دالة إغلاق التصريح مع النافذة المنبثقة الاحترافية (Custom Modal)
  // =================================================================
  let currentClosingPermitId = null;

  window.handleClosePermit = function (id) {
    if (!id) return;
    currentClosingPermitId = id; // حفظ الـ ID عشان نستخدمه وقت الحفظ

    // 1. البحث عن النافذة، لو مش موجودة نصنعها
    let closeModal = document.getElementById("custom-close-permit-modal");

    if (!closeModal) {
      closeModal = document.createElement("div");
      closeModal.id = "custom-close-permit-modal";
      closeModal.className = "modal";
      // تنسيق النافذة (خلفية شفافة وتوسيط)
      closeModal.style.cssText =
        "display: none; position: fixed; z-index: 9999; left: 0; top: 0; width: 100%; height: 100%; background-color: rgba(0,0,0,0.6); align-items: center; justify-content: center; backdrop-filter: blur(4px);";

      closeModal.innerHTML = `
              <div class="modal-content" style="background: #fff; padding: 25px; border-radius: 12px; max-width: 450px; width: 90%; text-align: center; position: relative; box-shadow: 0 10px 25px rgba(0,0,0,0.2); animation: slideDown 0.3s ease-out;">

                  <button onclick="document.getElementById('custom-close-permit-modal').style.display='none'" style="position: absolute; top: 15px; left: 15px; background: transparent; border: none; font-size: 1.8rem; color: #aaa; cursor: pointer; line-height: 1;">&times;</button>

                  <h3 style="color: #c8102e; margin-top: 0; margin-bottom: 15px; font-size: 1.4rem; border-bottom: 2px solid #eee; padding-bottom: 10px;">
                      <i class="fas fa-clipboard-check"></i> إغلاق التصريح
                  </h3>

                  <p style="font-size: 1rem; color: #444; margin-bottom: 20px;">
                      تصريح رقم: <strong id="modal-permit-id-display" style="color: #0056b3; font-size: 1.1rem;"></strong><br>
                      هل ترغب في تحديث عدد العمال الفعلي قبل الإغلاق؟
                  </p>

                  <div class="form-group" style="text-align: right; margin-bottom: 25px;">
                      <label style="font-weight: 600; color: #555; margin-bottom: 8px; display: block;">العدد الفعلي للعمال (اختياري):</label>
                      <input type="number" id="custom-close-workers-input" style="width: 100%; padding: 12px; border: 2px solid #ddd; border-radius: 8px; font-size: 1.1rem; text-align: center; outline: none; transition: 0.3s;" placeholder="اكتب العدد الجديد هنا..." min="1" onfocus="this.style.borderColor='#c8102e'" onblur="this.style.borderColor='#ddd'">
                  </div>

                  <div style="display: flex; gap: 10px; justify-content: space-between; flex-wrap: wrap;">
                      <button onclick="window.executeClosePermit(true)" class="btn" style="flex: 1; background: #28a745; color: #fff; padding: 12px; font-size: 1rem; border: none; border-radius: 6px; cursor: pointer;">
                          <i class="fas fa-check-circle"></i> تحديث وإغلاق
                      </button>
                      <button onclick="window.executeClosePermit(false)" class="btn" style="flex: 1; background: #6c757d; color: #fff; padding: 12px; font-size: 1rem; border: none; border-radius: 6px; cursor: pointer;">
                          <i class="fas fa-times-circle"></i> إغلاق كما هو
                      </button>
                  </div>
              </div>
          `;
      document.body.appendChild(closeModal);
    }

    // 2. تصفير الحقل ووضع رقم التصريح
    document.getElementById("modal-permit-id-display").textContent = id;
    document.getElementById("custom-close-workers-input").value = "";

    // 3. إظهار النافذة
    closeModal.style.display = "flex";
  };

  // دالة التنفيذ التي يتم استدعاؤها من أزرار النافذة المنبثقة
  window.executeClosePermit = async function (withUpdate) {
    const id = currentClosingPermitId;
    if (!id) return;

    let newWorkersCount = null;

    // لو المستخدم اختار "تحديث وإغلاق"
    if (withUpdate) {
      const inputVal = document.getElementById(
        "custom-close-workers-input",
      ).value;
      const parsedCount = parseInt(inputVal, 10);

      if (isNaN(parsedCount) || parsedCount <= 0) {
        alert("الرجاء إدخال رقم صحيح لعدد العمال، أو اختر 'إغلاق كما هو'.");
        document.getElementById("custom-close-workers-input").focus();
        return; // نوقفه عشان ميكملش
      }
      newWorkersCount = parsedCount;
    }

    // إخفاء النافذة المنبثقة
    document.getElementById("custom-close-permit-modal").style.display = "none";

    // تشغيل اللودر وإرسال الطلب للسيرفر
    if (typeof showLoader === "function") showLoader("جاري إغلاق التصريح...");

    try {
      const r = await callApi("closePermit", {
        permitId: id,
        updatedWorkers: newWorkersCount,
      });

      // استدعاء دالة النجاح لتحديث القائمة وإظهار الرسالة
      if (typeof onPermitClosed === "function") {
        onPermitClosed(r);
      } else {
        alert(r.message);
        if (typeof loadOpenPermits === "function") loadOpenPermits();
      }
    } catch (e) {
      if (typeof onPermitCloseFailure === "function") {
        onPermitCloseFailure(e);
      } else {
        alert("خطأ: " + e.message);
      }
    } finally {
      if (typeof hideLoader === "function") hideLoader();
    }
  };

  function onPermitClosed(r) {
    showMessage(closePermitMsg, r ? r.message : "تم.", true);
    loadOpenPermits();
  }
  function onPermitCloseFailure(e) {
    showMessage(closePermitMsg, e.message, false);
  }
  function populateMonitorProjects() {
    if (
      !monitorProjectFilter ||
      !currentUser ||
      !initialData ||
      !initialData.projects
    ) {
      if (monitorProjectFilter)
        monitorProjectFilter.innerHTML =
          '<option value="ALL_ACCESSIBLE">All</option><option disabled>Err</option>';
      return;
    }
    monitorProjectFilter.innerHTML =
      '<option value="ALL_ACCESSIBLE">All Accessible</option>';
    initialData.projects.forEach(
      (p) =>
        (monitorProjectFilter.innerHTML += `<option value="${p}">${p}</option>`),
    );
  }
  
  async function performSearch() {
    if (!currentUser || !monitorProjectFilter /*...etc*/) return;
    const f = {
      selectedProject: monitorProjectFilter.value,
      selectedRequester: monitorRequesterFilter.value || null,
      fromDate: monitorFromDate.value || null,
      toDate: monitorToDate.value || null,
      showOpenOnly: monitorOpenOnly.checked,
    };
    if (f.fromDate && f.toDate && new Date(f.fromDate) > new Date(f.toDate)) {
      showMessage(monitorMessage, "'From' before 'To'.", false);
      return;
    }
    if (monitorMessage) monitorMessage.style.display = "none";
    if (monitorResultsTable)
      monitorResultsTable.innerHTML = "<p>Searching...</p>";
    try {
      const r = await callApi("searchPermits", {
        filters: f,
        userInfo: currentUser,
      });
      onSearchSuccess(r);
    } catch (e) {
      onSearchFailure(e);
    }
  }
  function onSearchSuccess(response) {
    const countBadge = document.getElementById("monitor-count-badge");
    const countSpan = document.getElementById("permits-total-count");
    const permits = response.permits || [];

    // تحديث العداد
    if (countBadge && countSpan) {
      if (permits.length > 0) {
        countSpan.textContent = permits.length;
        countBadge.style.display = "block"; // إظهار العداد
      } else {
        countBadge.style.display = "none"; // إخفاء لو مفيش نتائج
      }
    }

    buildResultsTable(permits);
  }
  function onSearchFailure(error) {
    const countBadge = document.getElementById("monitor-count-badge");
    if (countBadge) countBadge.style.display = "none"; // إخفاء العداد في حالة الخطأ

    showMessage(monitorMessage, error.message, false);
    if (monitorResultsTable) monitorResultsTable.innerHTML = "";
  }
  if (monitorSearchBtn) {
    monitorSearchBtn.addEventListener("click", performSearch);
  } else {
    console.error("#monitor-search-btn not found.");
  }
  // =================================================================
  // --- دالة رسم جدول نتائج البحث للتصاريح (Updated Colors) ---
  // =================================================================

  function buildResultsTable(data) {
    const container = document.getElementById("monitor-results-table");
    if (!container) return;

    if (!data || data.length === 0) {
      container.innerHTML =
        '<p style="text-align:center; padding:20px; color:#666;">لا توجد تصاريح مطابقة للشروط.</p>';
      return;
    }

    // بناء الجدول
    let html = `
        <table class="results-table" style="width:100%; font-size:0.9rem;">
            <thead>
                <tr>
                    <th>رقم التصريح</th>
                    <th>التاريخ</th>
                    <th>المشروع</th>
                    <th>النوع</th>
                    <th style="width:30%;">الوصف</th>
                    <th>المصدر</th>
                    <th>الحالة</th>
                    <th>عرض</th>
                </tr>
            </thead>
            <tbody>`;

    data.forEach((row) => {
      let dateDisplay = row.permitDate || "-";

      // تنسيق لون الحالة (التعديل هنا)
      const status = String(row.status || "").trim();
      let badgeClass = "bg-secondary";
      let statusText = status;

      if (status.toLowerCase() === "open") {
        // (*** تعديل: المفتوح أصبح أحمر ***)
        badgeClass = "bg-danger";
        statusText = "مفتوح";
      } else if (
        status.toLowerCase() === "closed" ||
        status.toLowerCase() === "close"
      ) {
        // (*** تعديل: المغلق أصبح أخضر ***)
        badgeClass = "bg-success";
        statusText = "مغلق";
      }

      html += `
                <tr>
                    <td style="font-weight:bold;">${row.id}</td>

                    <td style="white-space:nowrap;">${dateDisplay}</td>

                    <td>${row.projectName || "-"}</td>

                    <td>${row.permitType || "-"}</td>

                    <td style="text-align:right; white-space: pre-wrap;">${row.description || "-"}</td>
                    <td style="color:#0056b3; font-weight:bold;">${row.issuer || "-"}</td>
                    <td><span class="badge ${badgeClass}">${statusText}</span></td>
                    <td>
                        <button type="button" class="btn-small btn-secondary" onclick="alert('تفاصيل إضافية:\\nالطالب: ${row.requester || "غير محدد"}')">
                            <i class="fas fa-eye"></i>
                        </button>
                    </td>
                </tr>
            `;
    });

    html += "</tbody></table>";
    container.innerHTML = html;
  }
  // --- =================================== ---
  // --- KPI EVALUATION LOGIC (V2.1 Module) ---
  // --- =================================== ---

  // 1. تهيئة الصفحة (تستدعى عند فتح قسم التقييم)
  window.initKpiPage = async function () {
    console.log("تحديث صفحة التقييم...");

    // جلب العناصر
    const empNameDisplay = document.getElementById("kpi-emp-name-display");
    const empIdHidden = document.getElementById("kpi-emp-id-hidden");
    const kpiPeriodSelect = document.getElementById("kpi-period-select");
    const jobTitleEl = document.getElementById("kpi-employee-jobtitle");
    const guidelines = document.getElementById("kpi-guidelines-container");
    const listContainer = document.getElementById("kpi-list-container");
    const saveBtn = document.getElementById("kpi-save-btn");

    // ريست للواجهة
    if (empNameDisplay) empNameDisplay.value = "";
    if (empIdHidden) empIdHidden.value = "";
    if (jobTitleEl) {
      jobTitleEl.innerHTML = "";
      jobTitleEl.style.display = "none";
    }
    if (guidelines) guidelines.style.display = "block"; // إظهار الإرشادات مرة أخرى
    if (listContainer)
      listContainer.innerHTML =
        "<p style='text-align:center; padding:20px; color:#777;'>الرجاء اختيار الموظف وفترة التقييم لبدء التقييم...</p>";
    if (saveBtn) saveBtn.style.display = "none";

    // ضط الشهر الحالي تلقائياً لو فاضي
    if (kpiPeriodSelect && !kpiPeriodSelect.value) {
      const now = new Date();
      kpiPeriodSelect.value = `${now.getFullYear()}-${(now.getMonth() + 1).toString().padStart(2, "0")}`;
    }

    try {
      const r = await callApi("getKpiInitData", {
        userInfo: currentUser,
        selectedPeriod: kpiPeriodSelect.value,
      });
      if (r.status === "success") {
        window.ppeEmployees = r.employees;
        evaluatedEmpIds = r.evaluatedIds;
      }
    } catch (e) {
      console.error("Error updating KPI data:", e);
    }
  };

  async function loadKpiEmployees() {
    if (!currentUser) return;
    if (kpiEmployeeSelect.options.length > 1) {
      console.log("Employees already loaded.");
      kpiEmployeeSelect.disabled = false;
      return;
    }
    kpiEmployeeSelect.innerHTML = '<option value="">جاري تحميل...</option>';
    kpiEmployeeSelect.disabled = true;
    try {
      const response = await callApi("getEmployeesToEvaluate", {
        userInfo: currentUser,
      });
      if (response.status === "success" && response.employees) {
        kpiEmployeeSelect.innerHTML =
          '<option value="">-- اختر موظفاً --</option>';
        if (response.employees.length === 0) {
          kpiEmployeeSelect.innerHTML =
            '<option value="">لا يوجد موظفين</option>';
          showMessage(
            kpiMessageArea,
            "لا يوجد موظفين مسجلين تحت إدارتك.",
            false,
          );
        } else {
          response.employees.forEach((emp) => {
            const option = new Option(`${emp.name} (${emp.id})`, emp.id);

            // (*** التعل هنا ***)
            option.dataset.jobtitle = emp.jobTitle;
            option.dataset.project = emp.project; // تخزين اسم المشروع
            // (*** نهاية التعديل ***)

            kpiEmployeeSelect.options.add(option);
          });
        }
        kpiEmployeeSelect.disabled = false;
      } else {
        throw new Error(response.message || "Failed to load employees.");
      }
    } catch (error) {
      showMessage(kpiMessageArea, error.message, false);
      kpiEmployeeSelect.innerHTML = '<option value="">خطأ في التحميل</option>';
    }
  }
  function handleKpiSelectionChange() {
    const employeeId = kpiEmployeeSelect.value;
    const periodValue = kpiPeriodSelect.value; // "YYYY-MM"
    kpiEmployeeJobTitle.textContent = "";
    kpiListContainer.innerHTML =
      "<p> الرجاء اختيار الموظف وفترة التقييم...</p>";
    kpiSaveBtn.style.display = "none";
    showMessage(kpiMessageArea, "", true);
    showMessage(kpiSaveMessage, "", true);
    if (employeeId && periodValue) {
      const period = `${periodValue}-01`;

      // (*** التعديل هنا ***)
      const selectedOption =
        kpiEmployeeSelect.options[kpiEmployeeSelect.selectedIndex];
      const jobTitle = selectedOption.dataset.jobtitle;
      const project = selectedOption.dataset.project || "غير محدد"; // جلب اسم المشروع

      // عرض الوظيفة والمشروع معاً
      kpiEmployeeJobTitle.textContent = `المسمى الوظيفي: ${jobTitle} | المشروع: ${project}`;
      // (*** نهاية التعديل ***)

      kpiEmployeeJobTitle.style.display = "block";
      loadKpisForEmployee(employeeId, period);
    }
  }

  // --- نهاية كود KPIs ---

  // =================================================================
  // --- (*** هذا هو الكود الجديد بالكامل ***) ---
  // --- (جديد) وحدة حركات المخزن (PPE) ---
  // =================================================================

  // متغيرات لحفظ البيانات (عشان منطلبهاش كل مرة)
  let ppeLocations = [];
  let ppeEmployees = [];
  let ppeContractors = [];
  let ppeItems = [];
  let ppeCart = []; // (جديد) سلة المهمات

  /**
   * دالة بدء تشغيل صفحة المخزن (يتم استدعاؤها من showSection)
   */
  /**
   * دالة بدء تشغيل صفحة المخزن
   */
  async function initPpePage() {
    console.log("بدء تشغيل صفحة المخزن...");
    ppeForm.reset();
    updatePpeFormUI();
    ppeCart = [];
    updatePpeCartUI();

    try {
      // نستخدم البيانات المحملة مسبقاً إذا وجدت، أو نحمها
      if (typeof ppeLocations === "undefined" || ppeLocations.length === 0) {
        const data = await callApi("getInventoryInitData", {
          userInfo: currentUser,
        });
        if (data.status === "success") {
          ppeLocations = data.locations;
          window.ppeEmployees = data.employees;
          ppeContractors = data.contractors;
          ppeItems = data.ppeItems;
        }
      }

      // (*** التعديل الهام ***) ملء جميع قوائم المخازن
      // 1. فلترة المشاريع المتاحة للمستخدم (للصرف العادي)
      const userProj = (currentUser.projects || "").toString();
      const availableLocs =
        userProj === "ALL"
          ? ppeLocations
          : ppeLocations.filter((p) => userProj.includes(p));

      // 2. تجهيز قائمة مخصصة لخانة "التحويل من" (تتضمن الهندسية إجبارياً)
      let transferSourceLocs = [...availableLocs];
      const centralStore = "مخزن الهندسية";

      // إذا كان المستخدم ليس لديه صلاحية "ALL" ومخزن الهندسية غير موجود في قائمته، نضيفه
      if (userProj !== "ALL" && !transferSourceLocs.includes(centralStore)) {
        // نتأكد فقط أن المخزن موجود فعلياً في قاعدة البيانات العامة
        if (ppeLocations.includes(centralStore)) {
          transferSourceLocs.push(centralStore);
        }
      }

      // 3. تعبئة القوائم
      populateSelect(ppeRecipientLocation, availableLocs); // الصرف العادي: مشاريعي فقط
      populateSelect(ppeTransferSource, transferSourceLocs); // التحويل من: مشاريعي + الهندسية

      // ب) القوائم التي تظهر كل مشاريع الشركة (إلى أين أورد أو أحول)
      populateSelect(ppeSupplierDest, ppeLocations); // التوريد قد يكون لأي مشروع
      populateSelect(ppeTransferDest, ppeLocations); // "إلى مخزن" يظهر كل المشاريع

      if (ppeContractors)
        populateSelect(ppeRecipientContractorCompany, ppeContractors);
    } catch (e) {
      showMessage(ppeMainMessage, `خطأ في تحميل البيانات: ${e.message}`, false);
    }
  }

  /**
   * (مهم) الدالة اللي بتخفي وتظهر الحقول بناءً على نوs الحركة
   */
  function updatePpeFormUI() {
    const type = ppeTransactionType.value;

    // إخفاء كل الأجزاء أولاً
    ppeSupplierGroup.style.display = "none";
    ppeTransferGroup.style.display = "none";
    ppeRecipientGroup.style.display = "none";
    ppeItemsGroup.style.display = "none";
    ppeSaveBtn.disabled = true;

    // مس كل اtرسائل
    showMessage(ppeMainMessage, "", true);
    showMessage(ppeSaveMessage, "", true);

    if (!type) return; // لو مفيش اختيار

    // إظهار الأجزاء المطلوبة
    ppeItemsGroup.style.display = "block"; // سلة المهمات ظاهرة دايماً
    ppeSaveBtn.disabled = false;

    switch (type) {
      case "صرف":
        ppeRecipientGroup.style.display = "block";
        ppeRecipientLocationLabel.textContent = "الصرف من مخزن:";
        checkRecipientTypeUI(); // إظهار الموظف أو المقاول
        break;
      case "مرتجع":
        ppeRecipientGroup.style.display = "block";
        ppeRecipientLocationLabel.textContent = "الاستلام في مخزن:";
        checkRecipientTypeUI(); // إظهار الموظف أو المقاول
        break;
      case "تحويل":
        ppeTransferGroup.style.display = "block";
        break;
      case "توريد":
        ppeSupplierGroup.style.display = "block";
        // ضبط تاريخ التوريد لليوم
        if (ppeSupplierDate) ppeSupplierDate.valueAsDate = new Date();
        break;
    }

    // (*** السطر الجديد: أضفه هنا ***)
    // --- (الكود المسؤول عن تغيير زر الحفظ إلى طلب اعتماد) ---
    const currentType = ppeTransactionType.value;
    const sourceStore = document.getElementById("ppe-transfer-source").value;
    const saveBtn = document.getElementById("ppe-save-btn");

    if (currentType === "تحويل" && sourceStore === "مخزن الهندسية") {
      saveBtn.innerHTML =
        '<i class="fas fa-paper-plane"></i> إرسال طلب للإدارة';
      saveBtn.style.backgroundColor = "#ff9800"; // لون مميز للطلبات
      saveBtn.dataset.isRequest = "true"; // علامة سرية للسيرفر
    } else {
      saveBtn.innerHTML = '<i class="fas fa-save"></i> حفظ الحركة';
      saveBtn.style.backgroundColor = "";
      saveBtn.dataset.isRequest = "false";
    }
    refreshPpeItemsDropdown();
  }

  /**
   * (معدل) دالة مساعدة لإظهار/إخفاء حقول الموظف/المقاول
   */
  window.checkRecipientTypeUI = function () {
    const type = document.getElementById("ppe-recipient-type").value;

    // إظهار وإخفاء المجموعات
    document.getElementById("ppe-recipient-employee-group").style.display =
      type === "موظف" ? "block" : "none";
    document.getElementById("ppe-recipient-contractor-group").style.display =
      type === "مقاول" ? "block" : "none";

    if (type === "موظف") {
      // حذفنo استدعاء updateEmployeeDropdown() لأنه لم يعد هناك قائمة منسدلة
      console.log(
        "تم اختيار نوع المستلم: موظف. بانتظار فتح النافذة المنبثقة للاختيار.",
      );
    } else if (type === "مقاول") {
      if (typeof updatePpeContractorDropdown === "function")
        updatePpeContractorDropdown();
    }
  };

  // --- دوال اختيار الموظف في المخزن (PPE Selector) ---

  window.openPpeEmpSelector = function () {
    const selectedProject = document.getElementById(
      "ppe-recipient-location",
    ).value;
    const showAll = document.getElementById("ppe-show-all-emp").checked;

    // التحقق من اختيار المخزن/المشروع أولاً
    if (!selectedProject && !showAll) {
      alert("الرجاء اختيار المخزن أولاً أو تفعيل خيار 'عرض الكل'");
      return;
    }

    if (!window.ppeEmployees || window.ppeEmployees.length === 0) {
      alert("جاري تحميل بيانات الموظفين... انتظر ثانية وجرب مرة أخرى.");
      return;
    }

    document.getElementById("ppe-emp-modal").style.display = "flex";
    document.getElementById("ppe-emp-search-box").value = "";
    document.getElementById("ppe-emp-search-box").focus();

    // فلترة القائمة الأولية
    const list = showAll
      ? window.ppeEmployees
      : window.ppeEmployees.filter((e) => e.project === selectedProject);
    renderPpeEmpsInModal(list);
  };

  window.closePpeEmpSelector = function () {
    document.getElementById("ppe-emp-modal").style.display = "none";
  };

  // رسم الأسماء داخل المودال
  function renderPpeEmpsInModal(list) {
    const container = document.getElementById("ppe-emp-list-container");
    if (!container) return;

    if (list.length === 0) {
      container.innerHTML =
        '<p style="text-align:center; padding:20px;">لا توجد نتائج</p>';
      return;
    }

    container.innerHTML = list
      .map(
        (e) => `
          <div class="ppe-cart-item" style="cursor:pointer; margin-bottom:8px;" 
               onclick="window.selectPpeEmployee('${e.id}', '${e.name}')">
              <div style="text-align:right;">
                  <span style="display:block; font-weight:700;">${e.name}</span>
                  <small style="color:#666;">ID: ${e.id} | Project: ${e.project}</small>
              </div>
              <i class="fas fa-hand-pointer" style="color:#ccc;"></i>
          </div>
      `,
      )
      .join("");
  }

  // بحث مباشر داخل المودال
  window.filterPpeEmpList = function () {
    const query = document
      .getElementById("ppe-emp-search-box")
      .value.toLowerCase();
    const selectedProject = document.getElementById(
      "ppe-recipient-location",
    ).value;
    const showAll = document.getElementById("ppe-show-all-emp").checked;

    // التأكد من وجود بيانات للبحث فيها
    if (!window.ppeEmployees) return;

    const baseList = showAll
      ? window.ppeEmployees
      : window.ppeEmployees.filter((e) => e.project === selectedProject);

    const filtered = baseList.filter(
      (e) =>
        (e.name && e.name.toLowerCase().includes(query)) ||
        (e.id && e.id.toString().includes(query)),
    );
    renderPpeEmpsInModal(filtered);
  };

  // عند اختيار الموظف
  window.selectPpeEmployee = function (id, name) {
    document.getElementById("ppe-emp-name-display").value = name;
    document.getElementById("ppe-emp-id-hidden").value = id;
    window.closePpeEmpSelector();
  };
  /**
   * (جديد) دالة فلترة قايمة الموظفين بناءً على المشروع المختار
   */
  /**
   * (معدل) دالة فلترة قايمة الموظفين بناءً على المشروع أو عرض الكل
   */
  /*
  function updateEmployeeDropdown() {
    // 1. هات اسم المشروع المختار
    const selectedProject = ppeRecipientLocation.value;
    const showAll = ppeShowAllEmp.checked; // هل الزرار متعلم؟

    // 2. تفريغ القائمة
    ppeRecipientEmployee.innerHTML = '<option value="">-- اختر --</option>';

    // لو مفيش مشروع ومفيش عرض للكل، نخرج
    if (!selectedProject && !showAll) {
      ppeRecipientEmployee.innerHTML =
        '<option value="">-- اختر المشروع أولاً --</option>';
      return;
    }

    // 3. تحديد القائمة (إما الكل أو المفلترة)
    let list = [];
    if (showAll) {
      list = ppeEmployees; // كل الموظفين
    } else {
      // فلترة حسب المشروع فقط
      list = ppeEmployees.filter((emp) => emp.project === selectedProject);
    }

    // 4. العرض
    if (list.length === 0) {
      ppeRecipientEmployee.innerHTML =
        '<option value="">-- لا يوجد موظفين --</option>';
      return;
    }

    // 5. ملء القائمة
    list.forEach((emp) => {
      // لو بنعرض الكل، بنكتب اسم المشروع جنب اسمه للتوضيح
      const displayText = showAll ? `${emp.name} (${emp.project})` : emp.name;

      const opt = new Option(displayText, emp.id);
      // بننقل ال٨يانات الإضافية عشان لو احتاجناها في الحفظ
      opt.dataset.company = emp.company;
      opt.dataset.project = emp.project;

      ppeRecipientEmployee.add(opt);
    });
  }
*/
  /**
   * (جديد) تحديث قائمة المقاولين بناءً على المشروع المختار
   */
  async function updatePpeContractorDropdown() {
    const selectedProject = ppeRecipientLocation.value;

    // لو Tفيش مشروع أو النوع مش مقاول، مفيش داعي نحمل
    if (!selectedProject || ppeRecipientType.value !== "مقاول") {
      return;
    }

    ppeRecipientContractorCompany.innerHTML =
      '<option value="">جاري التحميل...</option>';
    ppeRecipientContractorCompany.disabled = true;

    try {
      // استدعاء نفس الدالة الموجودة في السيرفر
      const response = await callApi("getContractorsForProject", {
        projectName: selectedProject,
      });

      ppeRecipientContractorCompany.innerHTML =
        '<option value="">-- اختر شركة المقاول --</option>';

      if (response.contractors && response.contractors.length > 0) {
        response.contractors.forEach((name) => {
          ppeRecipientContractorCompany.add(new Option(name, name));
        });
        ppeRecipientContractorCompany.disabled = false;
      } else {
        ppeRecipientContractorCompany.innerHTML =
          '<option value="">-- لا يوجد مقاولين --</option>';
      }
    } catch (e) {
      console.error(e);
      ppeRecipientContractorCompany.innerHTML =
        '<option value="">خطأ في التحميل</option>';
    }
  }
  /**
   * (جديد) الدالة الذكية لفلترة قايمة المهمات حسب نوع الحركة والمخزن
   */
  /**
   * (تحديث) الدالة الذكية لفلترة قايمة المهمات
   * تعالج مشكلة التعليق وتظهر حالة التحميل بوضوح
   */
  async function refreshPpeItemsDropdown() {
    const type = ppeTransactionType.value;
    let sourceLocation = null;

    // تحديد المخزن المصدر بناءً على العملية
    if (type === "صرف") {
      sourceLocation = ppeRecipientLocation.value;
    } else if (type === "تحويل") {
      sourceLocation = ppeTransferSource.value;
    }

    // تنظيف القائمة فوراً قبل أي حاجة
    ppeItemSelect.innerHTML = '<option value="">-- اختر --</option>';
    ppeItemSelect.disabled = true;

    // (الحالة 1: مرتجع أو توريد) - اعرض كل حاجة من القائمة المحملة مسبقاً
    if (type === "مرتجع" || type === "توريد") {
      if (ppeItems && ppeItems.length > 0) {
        populateSelect(ppeItemSelect, ppeItems, "id", "name");
        ppeItemSelect.disabled = false;
      } else {
        ppeItemSelect.innerHTML =
          '<option value="">جاري تحميل القائمة الرئيسية...</option>';
        // محاولة إعادة تحميل اليانات لو مش موجودة
        try {
          const r = await callApi("getInventoryInitData", {
            userInfo: currentUser,
          });
          ppeItems = r.ppeItems; // تحديث المتغير العام
          populateSelect(ppeItemSelect, ppeItems, "id", "name");
          ppeItemSelect.disabled = false;
        } catch (e) {
          ppeItemSelect.innerHTML =
            '<option value="">فشل تحميل المهمات</option>';
        }
      }
      return;
    }

    // (الحالة 2: صرف أو تحويل) - لازم نفلتر
    if (!sourceLocation) {
      ppeItemSelect.innerHTML =
        '<option value="">-- اختر المخزن أولاً --</option>';
      return;
    }

    // (الحالة 3: صرف/تحويل + تم اختيار مخزن) -> هنا المشكلة كانت بتحصل
    ppeItemSelect.innerHTML =
      '<option value="">⏳ جاري جلب الرصيد من المخزن...</option>';

    try {
      const response = await callApi("getAvailableItemsForLocation", {
        locationName: sourceLocation,
      });
      const availableIds = response.availableItemIds;

      if (!availableIds || availableIds.length === 0) {
        ppeItemSelect.innerHTML = '<option value="">🚫 المخزن فارغ</option>';
        return;
      }

      // فلترة القايمة الرئيسية
      const availableItems = ppeItems.filter((item) =>
        availableIds.includes(item.id),
      );

      // تعبئة القائمة
      populateSelect(ppeItemSelect, availableItems, "id", "name");

      // (إضافة) عرض عدد الأصناف المتاحة في أول خير كنوع من التأكيد
      ppeItemSelect.options[0].text = `-- اختر المهمة (${availableItems.length} صنف متاح) --`;

      ppeItemSelect.disabled = false;
    } catch (e) {
      console.error(e);
      ppeItemSelect.innerHTML = ppeItemSelect.innerHTML =
        '<option value="">⚠️ خطاء فى الاتصال</option>';
      showMessage(
        ppeMainMessage,
        "فشل جلب محتويات المخزن. حاول تغيير المشروع واختياره مرة أخرى.",
        false,
      );
    }
  }

  /**
   * (جديد) دالة البحث بالرقم القومي
   */
  async function searchByNID() {
    const nid = ppeRecipientNid.value;
    if (!nid || nid.length < 5) {
      showMessage(ppeMainMessage, "الرجاء إدخال رقم قومي/ID صحيح.", false);
      return;
    }

    showMessage(ppeMainMessage, "", true); // إخفاء الرسالة
    ppeRecipientName.value = "جاري البحث...";
    ppeRecipientName.disabled = true;

    try {
      const response = await callApi("getRecipientByNID", {
        nationalId: nid,
      });
      if (response.status === "found") {
        ppeRecipientName.value = response.name;
        ppeRecipientName.disabled = true; // موجود، اقفل الخانة
        ppeRecipientContractorCompany.value = response.contractor;
      } else if (response.status === "not_found") {
        ppeRecipientName.value = "";
        ppeRecipientName.placeholder = "مستلم جديد، الرجاء إدخال الاسم بالكامل";
        ppeRecipientName.disabled = false; // اسم جديد، افتح الخانة
        ppeRecipientName.focus();
      }
    } catch (e) {
      showMessage(ppeMainMessage, e.message, false);
      ppeRecipientName.value = "";
    }
  }

  /**
   * (معدل) دالة إضافة مهمة "لسلة التسوق"
   * (تتأكد من الرصيد أولاً قبل الإضافة)
   */
  async function addItemToCart() {
    const itemId = ppeItemSelect.value;
    const qty = parseInt(ppeItemQty.value);
    const type = ppeTransactionType.value;

    showMessage(ppeMainMessage, "", true); // إخفاء أي خطأ قديم
    const originalButtonHtml = ppeAddItemBtn.innerHTML; // حفظ شكل الزرار
    ppeAddItemBtn.disabled = true;
    ppeAddItemBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i>'; // إظهار لودر

    try {
      if (!itemId || !qty || qty <= 0) {
        throw new Error("الرجاء اختيار مهمة وكمية صحيحة.");
      }

      // (*** هذا هو المنطق الجديد  لتحق من الرصيد ***)
      // (التحقق من الرصيد مطلوب فقط في "الصرف" و "التحويل")
      if (type === "صرف" || type === "تحويل") {
        let sourceLocation = null;
        if (type === "صرف") sourceLocation = ppeRecipientLocation.value;
        if (type === "تحويل") sourceLocation = ppeTransferSource.value;

        if (!sourceLocation) {
          throw new Error(
            "الرجاء اختيار المخزن المصدر (الصرف من / من مخزن) أولاً.",
          );
        }

        // فحص الرصيد الحالي + ما تم إضافته للسلة
        const existingItem = ppeCart.find((item) => item.id === itemId);
        const qtyInCart = existingItem ? existingItem.qty : 0;
        const totalQtyNeeded = qty + qtyInCart; // الكمية المطل بة = (اللي في السلة + اللي هتضيفه)

        // استدعاء الـ API للتحقق
        const response = await callApi("checkStockBalance", {
          location: sourceLocation,
          itemId: itemId,
        });
        const availableBalance = parseFloat(response.balance) || 0;

        // المقارنة
        if (totalQtyNeeded > availableBalance) {
          throw new Error(
            `الرصيد غير كاف! المتاح: ${availableBalance}. الكمية المطلوبة (بالسلة): ${totalQtyNeeded}.`,
          );
        }
      }
      // (*** نهاية منطق التحقق من الرصيد ***)

      const itemName = ppeItemSelect.options[ppeItemSelect.selectedIndex].text;

      // إضافة الصنف للسلة (المنطق القديم)
      const existingItem = ppeCart.find((item) => item.id === itemId);
      if (existingItem) {
        existingItem.qty += qty;
      } else {
        ppeCart.push({ id: itemId, name: itemName, qty: qty });
      }

      // تحديث عرض السلة (وهذا سيحدث الرصيد المعروض أيضاً)
      updatePpeCartUI();

      // ريسيت لحقول الإضافة
      ppeItemSelect.value = "";
      ppeItemQty.value = 1;
    } catch (e) {
      showMessage(ppeMainMessage, e.message, false);
    } finally {
      // إرجاع الزرار لحالته الطبيعية
      ppeAddItemBtn.disabled = false;
      ppeAddItemBtn.innerHTML = originalButtonHtml;
    }
  }

  /**
   * (معدل) دالة تحديث عرض "سلة التسوق" + عرض الرصيد
   */
  async function updatePpeCartUI() {
    if (ppeCart.length === 0) {
      ppeCartContainer.innerHTML = "<p>لم يتم إضافة أي مهمات...</p>";
    } else {
      ppeCartContainer.innerHTML = ""; // ت ريغ
      ppeCart.forEach((item, index) => {
        const itemDiv = document.createElement("div");
        itemDiv.className = "ppe-cart-item";
        itemDiv.innerHTML = `
<span>${item.name} (<strong>الكمية: ${item.qty}</strong>)</span>
<button type="button" class="btn-small btn-danger" data-index="${index}">
<i class="fas fa-trash"></i>
</button>
`;
        itemDiv.querySelector("button").addEventListener("click", () => {
          ppeCart.splice(index, 1);
          updatePpeCartUI();
        });
        ppeCartContainer.appendChild(itemDiv);
      });
    }

    // (جديد) تحدث الرصيد المروض
    const itemId = ppeItemSelect.value;
    const type = ppeTransactionType.value;
    let location = "";

    if (type === "صرف") location = ppeRecipientLocation.value;
    if (type === "تحويل") location = ppeTransferSource.value;

    if (itemId && (type === "صرف" || type === "تحويل")) {
      ppeItemBalance.textContent = "جاري فحص الرصيد...";
      try {
        // (مهم) فحص الرصيد المتبقي فعلياً
        const existingItem = ppeCart.find((item) => item.id === itemId);
        const qtyInCart = existingItem ? existingItem.qty : 0;

        const res = await callApi("checkStockBalance", {
          location: location,
          itemId: itemId,
        });
        const availableBalance = parseFloat(res.balance) || 0;
        const remainingBalance = availableBalance - qtyInCart;

        ppeItemBalance.textContent = `الرصيد المتاح في [${location}]: ${remainingBalance} (من أصل ${availableBalance})`;
      } catch (e) {
        ppeItemBalance.textContent = `خطأ في جلب الرصيد.`;
      }
    } else {
      ppeItemBalance.textContent = ""; // إخفاء الرصيد لو مرتجع أو توريد
    }
  }

  /**
   * (جديد) دالة حفظ الحركة بالكامل
   */
  /**
   * دالة حفظ الحركة (معدلة لتقرأ الحقول الصحيحة حسب النوع)
   */
  async function handlePpeSave(event) {
    event.preventDefault();

    ppeSaveBtn.disabled = true;
    ppeSaveBtn.innerHTML =
      '<i class="fas fa-spinner fa-spin"></i> جاري الحفظ...';
    showMessage(ppeMainMessage, "", true);
    showMessage(ppeSaveMessage, "", true);

    try {
      const type = ppeTransactionType.value; // القيمة من القائمة الجديدة

      const transactionData = {
        transactionType: type,
        notes: ppeNotes ? ppeNotes.value : "",
        items: ppeCart,
        locations: {},
        recipient: {},
        supplier: {},
      };

      // 1. التحقق من السلة
      if (ppeCart.length === 0)
        throw new Error("يجب إضافة مهمة واحدة على الأقل.");

      // 2. تجميع البيانات حسب النوع

      // --- حالة: صرف أو مرتجع ---
      if (type === "صرف" || type === "مرتجع") {
        // (*** هنا كان الخطأ: لازم نقرأ من ppeRecipientLocation ***)
        const loc = ppeRecipientLocation.value;

        if (!loc)
          throw new Error(
            type === "صرف"
              ? "يجب اختيار المخزن (الصرف من)."
              : "يجب اختيار المخزن (الاستلام في).",
          );

        if (type === "صرف") transactionData.locations.source = loc;
        else transactionData.locations.destination = loc;

        // بيانات المستلم
        const recType = ppeRecipientType.value;
        transactionData.recipient.type = recType;

        if (recType === "موظف") {
          const empId = document.getElementById("ppe-emp-id-hidden").value;
          const empName = document.getElementById("ppe-emp-name-display").value;
          if (!empId || !empName) {
            throw new Error("يجب اختيار اسم الموظف من القائمة.");
          }

          transactionData.recipient.id = empId;
          transactionData.recipient.name = empName;
          transactionData.recipient.company = "السويدي"; // القيمة الافتراضية لموظفي الشركة
        } else if (recType === "مقاول") {
          const comp = ppeRecipientContractorCompany.value;
          const nid = ppeRecipientNid.value;
          const name = ppeRecipientName.value;

          if (!comp || !nid || !name)
            throw new Error(
              "بيانات المقاول ناقصة (الشركة، الرقم القومي، الاسم).",
            );

          transactionData.recipient.id = nid;
          transactionData.recipient.name = name;
          transactionData.recipient.company = comp;
          // هل الاسم كان مفتوح للكتابة؟ يبقى جديد
          transactionData.recipient.isNew = !ppeRecipientName.disabled;
        } else {
          throw new Error("يجب اختيار نوع المستلم.");
        }
      }

      // --- حالة: توريد ---
      else if (type === "توريد") {
        const loc = ppeSupplierDest.value;
        const suppName = ppeSupplierName.value;

        if (!loc) throw new Error("يجب اختيار المخزن المستلم للتوريد.");
        if (!suppName) throw new Error("يجب كتابة اسم المورد.");

        transactionData.locations.destination = loc;
        transactionData.supplier.name = suppName;
      }

      // --- حالة: تحويل ---
      else if (type === "تحويل") {
        const src = ppeTransferSource.value;
        const dst = ppeTransferDest.value;

        if (!src || !dst)
          throw new Error("يجب اختيار المخزن المحول منه والمحول إليه.");
        if (src === dst) throw new Error("لا يمكن التحويل لنفس المخزن.");

        transactionData.locations.source = src;
        transactionData.locations.destination = dst;
      }

      // 3. الإرسال
      // توجيه الطلب حسب نوعه (حفظ مباشر أم طلب اعتماد)
      const isRequest = ppeSaveBtn.dataset.isRequest === "true";
      const apiAction = isRequest ? "submitPpeRequest" : "savePpeTransaction";

      const response = await callApi(apiAction, {
        trx: transactionData,
        userInfo: currentUser,
      });

      showMessage(ppeSaveMessage, response.message, true);

      // تنظيف بعد النجاح
      setTimeout(() => {
        ppeSaveMessage.style.display = "none";
        initPpePage(); // إعادة تهيئة الصفحة بالكامل
      }, 2000);
    } catch (e) {
      showMessage(ppeMainMessage, e.message, false);
    } finally {
      ppeSaveBtn.disabled = false;
      ppeSaveBtn.innerHTML = '<i class="fas fa-save"></i> حفظ الحركة';
    }
  }

  /**
   * (جديد) دالة مساعدة للق من ffدخلات قبل الإرسال
   */
  function validateTransaction(data) {
    if (data.items.length === 0) {
      throw new Error("يجب إضافة مهمات.");
    }

    if (data.transactionType === "صرف") {
      if (!data.locations.source)
        throw new Error("يجب اختيار المخزن الذي سيتم الصرف منه.");
      if (!data.recipient.type) throw new Error("يجب اختيار نوع المستلم.");
      if (data.recipient.type === "موظف" && !data.recipient.id)
        throw new Error("يجب اختيار الموظف.");
      if (
        data.recipient.type === "مقاول" &&
        (!data.recipient.id || !data.recipient.name || !data.recipient.company)
      ) {
        throw new Error(
          "بيانات المقاول غير كاملة (الرقم القومي، الاسم، الشركة).",
        );
      }
    } else if (data.transactionType === "مرتجع") {
      if (!data.locations.destination)
        throw new Error("يSجب اختيار المخزن الذي سيتم الاستلام فيه.");
      if (!data.recipient.type) throw new Error("يجب اختيار نوع المستلم."); // نفس التحقق
    } else if (data.transactionType === "تحويل") {
      if (!data.locations.source || !data.locations.destination)
        throw new Error("يجب اختيار المخزن المصدر والمستلم.");
    } else if (data.transactionType === "توريد") {
      if (!data.supplier.name || !data.locations.destination)
        throw new Error("بيانات التوريد غير كاملة (المورد، ومخزن الاستلام).");
    }
    return true;
  }

  /**
   * (جديد) دالة مساعدة لتعبئة القوائم المنسدلة
   */
  function populateSelect(
    selectElement,
    data,
    valueKey = null,
    textKey = null,
  ) {
    if (!selectElement) return;
    const currentVal = selectElement.value; // حفظ الاختيار الحالي
    selectElement.innerHTML = `<option value="">-- اختر --</option>`;
    if (valueKey && textKey) {
      data.forEach((item) => {
        selectElement.options.add(new Option(item[textKey], item[valueKey]));
      });
    } else {
      data.forEach((item) => {
        selectElement.options.add(new Option(item, item));
      });
    }
    selectElement.value = currentVal; // محاولة إرجاع الاختيار القديم
  }

  // --- ربط كل الأحداث (مرة واحدة) ---
  if (ppeTransactionType) {
    ppeTransactionType.addEventListener("change", updatePpeFormUI);
  }

  // (*** تعديل ***) ربط الدالة الجديدة
  // (معدل) عند تغيير موقع الصرف/الاستلام
  if (ppeRecipientLocation) {
    ppeRecipientLocation.addEventListener("change", () => {
      document.getElementById("ppe-emp-name-display").value = "";
      document.getElementById("ppe-emp-id-hidden").value = "";
      updatePpeContractorDropdown(); // (جديد) فلترة المقاولين
      refreshPpeItemsDropdown(); // فلترة المهمات (الرصيد)
    });
  }
  if (ppeTransferSource) {
    ppeTransferSource.addEventListener("change", function () {
      refreshPpeItemsDropdown(); // جلب الرصيد
      updatePpeFormUI(); // تحديث شكل الزرار (حفظ ولا طلب)
    });
  }
  if (ppeRecipientType) {
    ppeRecipientType.addEventListener("change", checkRecipientTypeUI);
  }
  if (ppeNidSearchBtn) {
    ppeNidSearchBtn.addEventListener("click", searchByNID);
  }
  if (ppeAddItemBtn) {
    ppeAddItemBtn.addEventListener("click", addItemToCart);
  }
  if (ppeItemSelect) {
    // (*** جديد ***) ربط قايمة المهمات
    ppeItemSelect.addEventListener("change", updatePpeCartUI); // عشان الرصيد يتحدث
  }
  if (ppeForm) {
    ppeForm.addEventListener("submit", handlePpeSave);
  }

  // --- نهاية وحدة المخازن ---

  // =================================================================
  // --- (*** جديد***) وحدة تقرير أرصدة المخازن ---
  // =================================================================

  /**
   * دالة بدء تشغيل صفحة تقرير المخزن
   */
  async function initStockReportPage() {
    console.log("بدء تشغيل صفحة تقرير الارصدة...");
    stockReportResultsTable.innerHTML = "";
    showMessage(
      stockReportMessage,
      "الرجاء اختيار الموقع والضغط على بحث",
      true,
    ); // Reset message

    // جلب البيانات الأولية (لو مش وجودة)
    // (هذه الدالة هتستخدم نفس البيانات اللي جابتها صفحة المخزن)
    if (ppeLocations.length === 0) {
      try {
        // (مهم) هنستدعي نفس الدالة بتاعة المخزن عشان نملى المتغيرات
        const data = await callApi("getInventoryInitData", {
          userInfo: currentUser,
        });
        if (data.status === "success") {
          ppeLocations = data.locations;
          ppeEmployees = data.employees;
          ppeContractors = data.contractors;
          ppeItems = data.ppeItems;
        }
      } catch (e) {
        showMessage(
          stockReportMessage,
          `خطأ فادح في تحميل البيانات: ${e.message}`,
          false,
        );
        return;
      }
    }

    // (*** فلترة القائمة  على صلاحيات المستخدم ***)
    const userProjects = (currentUser.projects || "").toString().trim();
    let accessibleLocations = [];

    if (userProjects === "ALL") {
      accessibleLocations = ppeLocations; // متاح له كل حاجة
    } else {
      const userProjectList = userProjects.split(",");
      // فلترة قائمة المخازن بناء على صلاحيات المستخدم
      accessibleLocations = ppeLocations.filter((loc) =>
        userProjectList.includes(loc),
      );
    }

    // تعبئة قائمة المشاريع (المفلترة)
    populateSelect(stockReportProjectSelect, accessibleLocations);
  }

  /**
   * عند الضغط على زر "بحث"
   */
  /**
   * دالة البحث في أرصدة المخازن مع ميزة الطباعة الاحترافية المنفصلة
   */
  async function handleStockReportSearch() {
    const locationName = stockReportProjectSelect.value;
    const printBtn = document.getElementById("stock-report-print-btn");

    // 1. التحقق من اختيار الموقع
    if (!locationName) {
      showMessage(stockReportMessage, "الرجاء اختيار الموقع أولاً.", false);
      return;
    }

    // 2. تجهيز الواجهة (إخفاء زر الطباعة ومسح الرسائل)
    if (printBtn) printBtn.style.display = "none";
    showMessage(stockReportMessage, "", true);
    stockReportResultsTable.innerHTML =
      "<p><i class='fas fa-spinner fa-spin'></i> جاري تحميل التقرير...</p>";

    try {
      // 3. استدعاء البيانات من السيرفر
      const response = await callApi("getProjectStockReport", {
        locationName: locationName,
        userInfo: currentUser,
      });

      // 4. التحقق من وجود بيانات ورسم الجدول
      if (response.report && response.report.length > 0) {
        buildStockReportTable(response.report, locationName);

        // 5. تفعيل زر الطباعة بالنظام الجديد (النافذة المنفصلة)
        if (printBtn) {
          printBtn.style.setProperty("display", "inline-flex", "important");

          printBtn.onclick = function () {
            // نأخذ المحتوى الذي تم إنشاؤ؇ داخل حاوة النتائج فقط
            const tableHtml = stockReportResultsTable.innerHTML;

            // استدعاء دالة التوليد الاحترافية (تأكد أنها معرفة في app.js)
            window.generateProfessionalPDF(
              `تقرير رصيد مخزن: ${locationName}`,
              tableHtml,
            );
          };
        }
      } else {
        stockReportResultsTable.innerHTML = `<p style='text-align:center; padding:20px;'>المخزن [${locationName}] فارغ حالياً أو لا توجد به بيانات.</p>`;
      }
    } catch (e) {
      console.error("Stock Report Error:", e);
      showMessage(
        stockReportMessage,
        "حدث خطأ أثناء جلب البيانات: " + e.message,
        false,
      );
      stockReportResultsTable.innerHTML = "";
    }
  }
  /**
   * دالة بناء جدول النتائج
   */
  function buildStockReportTable(reportData, locationName) {
    let table = `<h3 style="text-align:center;">رصيد: ${locationName}</h3>
<table class="results-table">
<thead>
<tr>
<th>التصنيف (Category)</th>
<th>كود المهمة (Item ID)</th>
<th>اسم المهمة</th>
<th>الكمية المتاحة</th>
</tr>
</thead>
<tbody>`;

    reportData.forEach((item) => {
      table += `<tr>
<td>${item.category || "غير مصنف"}</td>
<td>${item.itemId}</td>
<td>${item.itemName}</td>
<td style="font-weight:bold; text-align:center;">${item.balance}</td>
</tr>`;
    });

    table += `</tbody></table>`;
    stockReportResultsTable.innerHTML = table;
  }

  // --- ربط الأحداث ---
  if (stockReportSearchBtn) {
    stockReportSearchBtn.addEventListener("click", handleStockReportSearch);
  }

  // --- نهاية وحدة تقرير المخازن ---
  // =================================================================
  // --- (جديد) وحدة التدريب (Training Module) ---
  // =================================================================

  // Selectors
  const trnDate = document.getElementById("trn-date");
  const trnTime = document.getElementById("trn-time");
  const trnTrainer = document.getElementById("trn-trainer");
  const trnProject = document.getElementById("trn-project");
  const trnTopic = document.getElementById("trn-topic");
  const trnAttendeeType = document.getElementById("trn-attendee-type");
  const trnEmpGroup = document.getElementById("trn-emp-group");
  const trnContGroup = document.getElementById("trn-cont-group");
  const trnEmpSelect = document.getElementById("trn-emp-select");
  const trnShowAllEmp = document.getElementById("trn-show-all-emp");
  const trnContCompany = document.getElementById("trn-cont-company");
  const trnContNid = document.getElementById("trn-cont-nid");
  const trnContSearchBtn = document.getElementById("trn-cont-search-btn");
  const trnContName = document.getElementById("trn-cont-name");
  const trnAddBtn = document.getElementById("trn-add-btn");
  const trnAddMsg = document.getElementById("trn-add-msg");
  const trnListContainer = document.getElementById("trn-list-container");
  const trnCount = document.getElementById("trn-count");
  const trnForm = document.getElementById("training-form");
  const trnSaveBtn = document.getElementById("trn-save-btn");
  const trnSaveMsg = document.getElementById("trn-save-msg");
  const trnNotes = document.getElementById("trn-notes");

  // Data
  // --- متغيرات الحالة (تأكد من وجودها في أعلى الملف أو بداية سكشن التديب) ---
  let trainingDataLoaded = false;

  async function initTrainingPage() {
    console.log("بدء تشغيل صفحة التدريب (المطورة)...");

    // 1. إعدادات التاريخ والوقت والمدرب
    const now = new Date();
    if (document.getElementById("trn-date"))
      document.getElementById("trn-date").value =
        now.toLocaleDateString("en-CA");
    if (document.getElementById("trn-time")) {
      document.getElementById("trn-time").value = now.toLocaleTimeString(
        "en-US",
        {
          hour: "2-digit",
          minute: "2-digit",
          hour12: true,
        },
      );
    }
    if (document.getElementById("trn-trainer") && currentUser)
      document.getElementById("trn-trainer").value = currentUser.username;

    // 2. تحميل البيانات الأساسية (المشاريع، المواضيع، والموظفين)
    try {
      const r = await callApi("getTrainingInitData", { userInfo: currentUser });

      if (r.status === "success") {
        // (هام جداً) تعبئة المصفوفة العالمية للموظفن ليراها المودال
        window.ppeEmployees = r.employees;

        // تعبئة  oشاريع والمواضيع والمقاولين في القوائم المنسدلة
        const userProj = (currentUser.projects || "").toString();
        let accProj =
          userProj === "ALL"
            ? r.projects
            : r.projects.filter((p) => userProj.includes(p));

        fillSelect(document.getElementById("trn-project"), accProj);
        fillSelect(document.getElementById("trn-topic"), r.topics);
        document.getElementById("trn-cont-company").innerHTML =
          '<option value="">-- اختر المشروع أولاً --</option>';

        trainingDataLoaded = true;
      }
    } catch (e) {
      console.error("فشل تحميل بيانات التدريب:", e);
    }
  }

  // دالة اختيار الموظف المحدثة (إصلاح ReferenceError)
  window.openEmpSelector = function () {
    const proj = document.getElementById("trn-project").value;
    const showAll = document.getElementById("trn-show-all-emp").checked;

    // التأكد من تحميل البيانات أولاً
    if (!window.ppeEmployees || window.ppeEmployees.length === 0) {
      alert("جاري تحميل بيانات الموظفين، يرجى الانتظار ثانية...");
      return;
    }

    if (!proj && !showAll) {
      alert("الرجاء اختيار المشروع أولاً أو تفعيل خيار 'عرض كل الموظفين'");
      return;
    }

    document.getElementById("emp-selector-modal").style.display = "flex";
    document.getElementById("emp-search-box").value = "";

    const list = showAll
      ? window.ppeEmployees
      : window.ppeEmployees.filter((e) => e.project === proj);
    renderEmployeesInModal(list);
  };

  // فلترة الموظفين والمقاولين حسب المشروع
  window.handleTrnProjectChange = async function () {
    const proj = document.getElementById("trn-project").value;
    const contSelect = document.getElementById("trn-cont-company");
    const workerNameInput = document.getElementById("trn-cont-name");
    const workerNidInput = document.getElementById("trn-cont-nid");

    // تصفير حقول الموظف والمقاول عند تغيير المشروع لضمان الدقة
    if (workerNameInput) workerNameInput.value = "";
    if (workerNidInput) workerNidInput.value = "";
    if (typeof window.resetEmpSelector === "function")
      window.resetEmpSelector();

    if (!proj) {
      contSelect.innerHTML =
        '<option value="">-- اختر المشروع أولاً --</option>';
      return;
    }

    contSelect.innerHTML = "<option>جاري تحميل مقاولي المشروع...</option>";

    try {
      const r = await callApi("getContractorsForProject", {
        projectName: proj,
      });
      if (r.status === "success") {
        fillSelect(contSelect, r.contractors);
      } else {
        contSelect.innerHTML =
          '<option value="">لا يوجد مقاولين لهذا المشروع</option>';
      }
    } catch (e) {
      console.error("خطأ في جلب مقاولي المشروع:", e);
      contSelect.innerHTML = '<option value="">خطأ في التحميل</option>';
    }
  };

  // منطق فلترة الموظفين (بالزرار)
  function filterTrnEmployees() {
    const proj = trnProject.value;
    const showAll = trnShowAllEmp.checked;

    trnEmpSelect.innerHTML = '<option value="">-- اختر --</option>';

    if (!proj && !showAll) return;

    let list = [];
    if (showAll) {
      list = ppeEmployees; // الكل
    } else {
      list = ppeEmployees.filter((e) => e.project === proj); // المشروع فقط
    }

    list.forEach((e) => {
      const opt = new Option(`${e.name} (${showAll ? e.project : ""})`, e.id);
      opt.dataset.name = e.name;
      opt.dataset.company = e.company || "الشركة";
      trnEmpSelect.add(opt);
    });
  }

  function updateTrnCartUI() {
    if (trnCount) trnCount.textContent = trnAttendeesCart.length;
    if (trnAttendeesCart.length === 0) {
      trnListContainer.innerHTML =
        '<p style="text-align: center; color: #777;">القائمة فارغة...</p>';
    } else {
      trnListContainer.innerHTML = "";
      trnAttendeesCart.forEach((att, idx) => {
        const div = document.createElement("div");
        div.className = "ppe-cart-item";
        div.innerHTML = `
                  <span><small>[${att.type}]</small> <strong>${att.name}</strong> (${att.company})</span>
                  <button type="button" class="btn-small btn-danger" onclick="removeTrnItem(${idx})">X</button>
              `;
        trnListContainer.appendChild(div);
      });
    }
  }
  window.removeTrnItem = (idx) => {
    trnAttendeesCart.splice(idx, 1);
    updateTrnCartUI();
  };

  // =========================================================
  // 1. دالة بحث المقاول (للعرض والتنبيه فقط)
  // =========================================================
  async function searchTrnCont() {
    const nid = trnContNid.value;
    if (!nid) return;

    const currentComp = trnContCompany.value;
    trnContName.value = "بحث...";
    trnContName.disabled = true;

    try {
      const r = await callApi("getRecipientByNID", { nationalId: nid });

      if (r.status === "found") {
        trnContName.value = r.name;
        // لو الشركة مختلفة، نديله تنبيه لطيف إنه هيتنقل
        if (currentComp && r.contractor !== currentComp) {
          showMessage(
            trnAddMsg,
            `ملاحظة: العامل مسجل على شركة (${r.contractor}). سيُطلب منك تحديث بياناته عند الإضافة.`,
            true,
          );
        } else {
          showMessage(trnAddMsg, "تم إيجاد بيانات العامل بنجاح.", true);
        }
      } else {
        trnContName.value = "";
        trnContName.placeholder = "اسم جديد...";
        trnContName.disabled = false;
        trnContName.focus();
        showMessage(
          trnAddMsg,
          "هذا الرقم غير مسجل، يمكنك إضافة الاسم الآن.",
          true,
        );
      }
    } catch (e) {
      trnContName.value = "";
      trnContName.disabled = false;
      showMessage(trnAddMsg, "خطأ في الاتصال بقاعدة البيانات", false);
    }
  }

  // =========================================================
  // 2. دالة إضافة الحاضر للقائمة (بها ذكاء النقل الآلي للعمالة)
  // =========================================================
  async function addTrnAttendee() {
    const type = document.getElementById("trn-attendee-type").value;
    let att = { type: type };

    if (type === "موظف") {
      // منطق موظفي السويدي
      const empName = document.getElementById("trn-emp-name-display").value;
      const empId = document.getElementById("trn-emp-id-hidden").value;
      if (!empName) {
        alert("الرجاء اختيار الموظف من القائمة أولاً");
        return;
      }
      att.id = empId;
      att.name = empName;
      att.company = "السويدي";
    } else {
      // منطق عمال المقاولين
      const nid = trnContNid.value;
      const name = trnContName.value;
      const comp = trnContCompany.value;

      if (!nid || !name || !comp) {
        showMessage(trnAddMsg, "بيانات المقاول ناقصة", false);
        return;
      }

      // إظهار لودر على الزرار أثناء الفحص في الداتا بيز
      const originalBtnText = trnAddBtn.innerHTML;
      trnAddBtn.disabled = true;
      trnAddBtn.innerHTML =
        '<i class="fas fa-spinner fa-spin"></i> جاري الفحص...';

      try {
        // الفحص الإجباري في الداتا بيز قبل الإضافة لتجنب أي تكرار
        const checkResult = await callApi("getRecipientByNID", {
          nationalId: nid,
        });

        if (checkResult && checkResult.status === "found") {
          // --- العامل مسجل في الداتا بيز ---
          if (comp !== checkResult.contractor) {
            // الشركة مختلفة (تم نقله)
            const confirmUpdate = confirm(
              `تنبيه: العامل (${checkResult.name}) مسجل مسبقاً على شركة (${checkResult.contractor}).\n\nهل تريد تحديث بياناته ونقله ليكون تابعاً لشركة (${comp}) الحالية؟`,
            );

            if (confirmUpdate) {
              att.id = nid;
              att.name = checkResult.name; // نثبت الاسم الصحيح من الداتا بيز
              att.company = comp; // الشركة الجديدة
              att.isNew = false;
              att.updateCompany = true; // أمر النقل للسيرفر
            } else {
              // رفض النقل، هنسجله تبع شركته القديمة
              att.id = nid;
              att.name = checkResult.name;
              att.company = checkResult.contractor;
              att.isNew = false;
              att.updateCompany = false;
            }
          } else {
            // الشركة متطابقة (عامل قديم لنفس المقاول)
            att.id = nid;
            att.name = checkResult.name;
            att.company = comp;
            att.isNew = false;
            att.updateCompany = false;
          }
        } else {
          // --- العامل جديد كلياً ---
          att.id = nid;
          att.name = name;
          att.company = comp;
          att.isNew = true;
          att.updateCompany = false;
        }
      } catch (e) {
        console.error("خطأ في فحص الرقم القومي:", e);
        showMessage(trnAddMsg, "خطأ في الاتصال بقاعدة البيانات", false);
        trnAddBtn.disabled = false;
        trnAddBtn.innerHTML = originalBtnText;
        return;
      }

      // إرجاع الزرار لحالته الأصلية
      trnAddBtn.disabled = false;
      trnAddBtn.innerHTML = originalBtnText;
    }

    // منع التكرار في القائمة الحالية (سلة التدريب)
    if (trnAttendeesCart.find((x) => x.id === att.id)) {
      showMessage(
        trnAddMsg,
        "هذا الشخص مضاف بالفعل في القائمة الحالية!",
        false,
      );
      return;
    }

    // الإضافة بنجاح للسلة
    trnAttendeesCart.push(att);
    updateTrnCartUI();

    // تفريغ الخانات استعداداً لعامل جديد
    if (type === "مقاول") {
      trnContNid.value = "";
      trnContName.value = "";
      trnContName.disabled = false;
      trnContNid.readOnly = false;
      trnContNid.style.backgroundColor = "#fff";
    }
  }

  // حفظ الجلسة
  if (trnForm) {
    trnForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (trnAttendeesCart.length === 0) {
        showMessage(trnAddMsg, "أضف حضور أولاً", false);
        return;
      }

      const data = {
        project: trnProject.value,
        topic: trnTopic.value,
        attendees: trnAttendeesCart,
        notes: trnNotes.value,
      };

      if (!data.project || !data.topic) {
        showMessage(trnAddMsg, "اختر المشروع والموضوع", false);
        return;
      }

      trnSaveBtn.disabled = true;
      trnSaveBtn.textContent = "جاري الحفظ...";
      try {
        const r = await callApi("saveTrainingSession", {
          sessionData: data,
          userInfo: currentUser,
        });
        showMessage(trnSaveMsg, r.message, true);
        if (trnSaveMsg) trnSaveMsg.style.whiteSpace = "pre-wrap";
        // تفريغ
        trnAttendeesCart = [];
        updateTrnCartUI();
        trnForm.reset();
        // إعادة تعيين القيم الثابتة
        if (trnTrainer) trnTrainer.value = currentUser.username;
        const now = new Date();
        if (trnDate) trnDate.value = now.toLocaleDateString("en-CA");
        if (trnTime)
          trnTime.value = now.toLocaleTimeString("en-US", {
            hour: "2-digit",
            minute: "2-digit",
            hour12: true,
          });
      } catch (err) {
        showMessage(trnSaveMsg, err.message, false);
      } finally {
        trnSaveBtn.disabled = false;
        trnSaveBtn.textContent = "حفظ جلسة التدريب";
      }
    });
  }

  // Events
  if (trnProject) trnProject.addEventListener("change", handleTrnProjectChange);
  if (trnShowAllEmp)
    trnShowAllEmp.addEventListener("change", filterTrnEmployees);
  if (trnAttendeeType)
    trnAttendeeType.addEventListener("change", () => {
      const isEmp = trnAttendeeType.value === "موظف";
      if (trnEmpGroup) trnEmpGroup.style.display = isEmp ? "block" : "none";
      if (trnContGroup) trnContGroup.style.display = isEmp ? "none" : "block";
    });
  if (trnAddBtn) trnAddBtn.addEventListener("click", addTrnAttendee);
  if (trnContSearchBtn)
    trnContSearchBtn.addEventListener("click", searchTrnCont);
  // =================================================================
  // --- (جديد ومعدل) وحدة الملاحظات (Observations V2) ---
  // =================================================================

  // Selectors
  const obsForm = document.getElementById("obs-form");
  const obsViewDate = document.getElementById("obs-view-date");
  const obsViewTime = document.getElementById("obs-view-time");
  const obsProject = document.getElementById("obs-project");
  const obsHazard = document.getElementById("obs-hazard");
  const obsRespRadios = document.getElementsByName("obs-resp");
  const obsContractorDiv = document.getElementById("obs-contractor-div");
  const obsContractorSelect = document.getElementById("obs-contractor-select");
  const obsActionText = document.getElementById("obs-action-text");
  const obsActionDate = document.getElementById("obs-action-date");
  const obsAddActionBtn = document.getElementById("obs-add-action-btn");
  const obsActionsList = document.getElementById("obs-actions-list");
  const obsSaveBtn = document.getElementById("obs-save-btn");
  const obsSaveMsg = document.getElementById("obs-save-msg");
  const monObsProject = document.getElementById("mon-obs-project");
  const monObsFrom = document.getElementById("mon-obs-from");
  const monObsTo = document.getElementById("mon-obs-to");
  const monObsOpen = document.getElementById("mon-obs-open");
  const monObsBtn = document.getElementById("mon-obs-btn");
  const monObsTable = document.getElementById("mon-obs-table");

  let obsActionsCart = []; // سلة iلإجراءات

  async function initObservationPage() {
    console.log("بدء تشغيل صفحة الملاحظات...");

    // 1. ضبط التاريخ والاسم (يدا- لضمان الشكل الصحيح)
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, "0"); // شهر 1 يبقى 01
    const day = String(now.getDate()).padStart(2, "0"); // يوم 5 يبقى 05
    const dateString = `${year}-${month}-${day}`; // النتيجة: 2025-11-30

    // تعيين التاريخ
    if (obsViewDate) obsViewDate.value = dateString;

    // تعيين اسم المستخدم (المصدر)
    const obsIssuerField = document.getElementById("obs-issuer"); // تأكدنا من الـ Selector
    if (obsIssuerField && currentUser) {
      obsIssuerField.value = currentUser.username;
    }

    // 2. تعبئة المشاريع
    if (obsProject && obsProject.options.length <= 1) {
      if (typeof ppeLocations !== "undefined" && ppeLocations.length > 0) {
        const userProj = (currentUser.projects || "").toString();
        let accProj = ppeLocations;
        if (userProj !== "ALL") {
          accProj = ppeLocations.filter((p) => userProj.includes(p));
        }
        fillSelect(obsProject, accProj);
      } else {
        try {
          const r = await callApi("getInventoryInitData", {
            userInfo: currentUser,
          });
          if (r.status === "success") {
            ppeLocations = r.locations;
            const userProj = (currentUser.projects || "").toString();
            let accProj = r.locations;
            if (userProj !== "ALL") {
              accProj = r.locations.filter((p) => userProj.includes(p));
            }
            fillSelect(obsProject, accProj);
          }
        } catch (e) {
          console.error(e);
        }
      }
    }

    // 3. تعبئة المخاطر
    if (obsHazard && obsHazard.options.length <= 1) {
      obsHazard.innerHTML = "<option>جاري التحميل...</option>";
      try {
        const r = await callApi("getHazardsList", {});
        if (r.status === "success") {
          fillSelect(obsHazard, r.hazards);
        } else {
          obsHazard.innerHTML = '<option value="">فشل التحميل</option>';
        }
      } catch (e) {
        obsHazard.innerHTML = '<option value="">خطأ اتصال</option>';
      }
    }

    // تصفير
    obsActionsCart = [];
    if (typeof renderObsActions === "function") renderObsActions();
    if (document.getElementById("resp-elsewedy"))
      document.getElementById("resp-elsewedy").checked = true;
    if (typeof toggleObsContractor === "function") toggleObsContractor();
  }
  // إظهار/إخفاl المقاول حسب الراديو
  // إظهار/إخفاء المقاول (تم تصحيح الخطأ الإملائي)
  function toggleObsContractor() {
    let isCont = false;

    // البحث عن الراديو المختار
    const checkedRadio = document.querySelector(
      'input[name="obs-resp"]:checked',
    );

    // (تصحيح هام): الكلمة كانت مكتوبةeأ "مDاول"
    if (checkedRadio && checkedRadio.value === "مقاول") {
      isCont = true;
    }

    // إظهار أو إخفاء القائمة
    if (obsContractorDiv) {
      obsContractorDiv.style.display = isCont ? "block" : "none";
    }

    // لو اخترنا مقاول، لازم نحمل القائمة بناءً على المشروع المختار حالياً
    if (isCont) {
      const currentProj = obsProject.value;
      if (currentProj) {
        loadObsContractors(currentProj);
      } else {
        obsContractorSelect.innerHTML =
          '<option value="">-- اختر المشروع أولاً --</option>';
        obsContractorSelect.disabled = true;
      }
    } else {
      // لو رجعنا للسويدي، نريست القائمة
      obsContractorSelect.innerHTML = '<option value="">-- اختر --</option>';
      obsContractorSelect.value = "";
    }
  }

  // تحميل المقاولين
  async function loadObsContractors(proj) {
    obsContractorSelect.innerHTML = "<option>جاري التحميل...</option>";
    obsContractorSelect.disabled = true;
    try {
      const r = await callApi("getContractorsForProject", {
        projectName: proj,
      });

      if (r.contractors && r.contractors.length > 0) {
        fillSelect(obsContractorSelect, r.contractors);
        obsContractorSelect.disabled = false;
      } else {
        obsContractorSelect.innerHTML =
          '<option value="">لا يوجد مقاولين</option>';
      }
    } catch (e) {
      obsContractorSelect.innerHTML = '<option value="">خطأ</option>';
      console.error(e);
    }
  }

  // إضافة إجراء للسلة
  function addObsAction() {
    const txt = obsActionText.value;
    const date = obsActionDate.value;
    if (!txt || !date) {
      alert("أدخل الإجراء والتاريخ");
      return;
    }

    obsActionsCart.push({ text: txt, targetDate: date });
    renderObsActions();
    obsActionText.value = "";
    obsActionDate.value = "";
  }

  function renderObsActions() {
    if (obsActionsList) {
      if (obsActionsCart.length === 0) {
        obsActionsList.innerHTML =
          '<p style="color:#777; font-size:0.9em;">لا توجد إجراءات مضافة.</p>';
      } else {
        obsActionsList.innerHTML = "";
        obsActionsCart.forEach((act, i) => {
          const div = document.createElement("div");
          div.className = "ppe-cart-item"; // نفس ستايل الكارت
          div.innerHTML = `<span>${act.text} <small>(${act.targetDate})</small></span> <button type="button" class="btn-small btn-danger" onclick="remObsAction(${i})">X</button>`;
          obsActionsList.appendChild(div);
        });
      }
    }
  }
  window.remObsAction = (i) => {
    obsActionsCart.splice(i, 1);
    renderObsActions();
  };

  // Events
  if (obsProject)
    obsProject.addEventListener("change", () => {
      toggleObsContractor();
    });
  if (obsRespRadios) {
    obsRespRadios.forEach((r) =>
      r.addEventListener("change", toggleObsContractor),
    );
  }
  // 4. جدول سجل تقارير الخطر المستقل (Hazards) مع عرض صورة التقرير وصورة الخطر
  function renderHazardsTable(data, container) {
    window._lastMonHazData = data || [];
    if (!data || data.length === 0) {
      container.innerHTML = '<p style="text-align:center;">لا توجد نتائج.</p>';
      return;
    }

    let html = `<table class="results-table">
          <thead>
              <tr>
                  <th>الكود</th>
                  <th>التاريخ</th>
                  <th>المسجل</th>
                  <th>المشروع</th>
                  <th>الوصف</th>
                  <th>الصور</th>
                  <th>الحالة</th>
              </tr>
          </thead>
          <tbody>`;

    data.forEach((row, idx) => {
      let dateDisplay = row.date || "-";
      if (String(dateDisplay).includes("T")) {
        const d = new Date(dateDisplay);
        if (!isNaN(d.getTime())) {
          dateDisplay = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
        }
      }

      const repUrl = String(row.reportPhotoUrl || "").trim();
      const hazUrl = String(row.hazardPhotoUrl || "").trim();
      const btns = [];

      if (repUrl) {
        btns.push(`<button type="button" onclick="window.openChecklistPhotosModal([window._lastMonHazData[${idx}].reportPhotoUrl], 'صورة التقرير: ' + window._lastMonHazData[${idx}].id)"
             style="display:inline-flex; align-items:center; gap:4px; background:#2c2a29 !important; color:#fff !important; border:none !important; border-radius:6px !important; padding:4px 9px !important; font-size:0.78rem !important; font-weight:700; cursor:pointer; width:auto !important; height:auto !important; margin:2px;">
             <i class="fas fa-file-image"></i> التقرير
           </button>`);
      }
      if (hazUrl) {
        btns.push(`<button type="button" onclick="window.openChecklistPhotosModal([window._lastMonHazData[${idx}].hazardPhotoUrl], 'صورة الخطر: ' + window._lastMonHazData[${idx}].id)"
             style="display:inline-flex; align-items:center; gap:4px; background:#0056b3 !important; color:#fff !important; border:none !important; border-radius:6px !important; padding:4px 9px !important; font-size:0.78rem !important; font-weight:700; cursor:pointer; width:auto !important; height:auto !important; margin:2px;">
             <i class="fas fa-camera"></i> الخطر
           </button>`);
      }
      const photosCell = btns.length ? btns.join(" ") : `<span style="color:#999;">-</span>`;

      html += `<tr>
              <td style="white-space:nowrap;"><strong>${row.id}</strong></td>
              <td style="white-space:nowrap;">${dateDisplay}</td>
              <td style="color:#0056b3; font-weight:500;">${row.issuer || "-"}</td>
              <td>${row.project}</td>
              <td class="desc-cell">${row.desc}</td>
              <td style="text-align:center; white-space:nowrap;">${photosCell}</td>
              <td><span class="badge ${row.status === "Open" ? "bg-danger" : "bg-success"}">${row.status}</span></td>
          </tr>`;
    });

    html += `</tbody></table>`;
    container.innerHTML = html;
  }

  // =================================================================
  // --- (جديد) وحدة متابعة وإغلاق الملاحظات ---
  // =================================================================

  const myObsList = document.getElementById("my-obs-list");
  const refreshObsBtn = document.getElementById("refresh-obs-btn");

  async function loadMyOpenObservations() {
    if (!myObsList) return;
    myObsList.innerHTML =
      '<div class="loader-small">جاري البحث عن ملاحظاتك المفتوحة...</div>';

    try {
      const r = await callApi("getUserOpenObservations", {
        userInfo: currentUser,
      });
      if (r.status === "success") {
        renderMyObsTable(r.observations);
      } else {
        myObsList.innerHTML = `<p class="error-message">${r.message}</p>`;
      }
    } catch (e) {
      myObsList.innerHTML = `<p class="error-message">${e.message}</p>`;
    }
  }

  // 2. تحديث جدول "ملاحظاتي" (My Observations Table) - إضافة التاريخ والمصدر
  function renderMyObsTable(obsArray) {
    if (obsArray.length === 0) {
      myObsList.innerHTML =
        '<p style="text-align:center; padding:20px;">🎉 لا توجد ملاحظات مفتوحة، كله تمام!</p>';
      return;
    }

    let html = `
      <table class="results-table">
        <thead>
            <tr>
                <th>الكود</th>
                <th>التاريخ</th> <th>المشروع</th>
                <th>مصدر الملاحظة</th>
                <th>الوصف</th>
                <th>إجراء</th>
            </tr>
        </thead>
        <tbody>`;

    obsArray.forEach((obs) => {
      let dateDisplay = obs.date;
      try {
        // محاولة تنسيق التاريخ
        const d = new Date(obs.date);
        if (!isNaN(d.getTime())) {
          dateDisplay = d.toLocaleDateString("en-GB"); // DD/MM/YYYY
        }
      } catch (e) {}

      html += `
        <tr>
            <td style="font-weight:bold;">${obs.id}</td>
            <td>${dateDisplay}</td> <td>${obs.project}<br><small style="color:#666;">${obs.type}</small></td>

            <td style="color:#0056b3;">${obs.source || "-"}</td>

            <td title="${obs.desc}">${obs.desc.substring(0, 50)}${obs.desc.length > 50 ? "..." : ""}</td>
            <td>
                <button class="btn-small btn-danger" onclick="handleCloseObs('${obs.id}')">
                    إغلاق
                </button>
            </td>
        </tr>`;
    });

    html += `</tbody></table>`;
    myObsList.innerHTML = html;
  }
  // دالة الإغلاق (Global عشان تتقري من الـ HTML)
  window.handleCloseObs = async function (obsId) {
    const note = prompt("الرجاء إدخال ملاحظات الإغلاق (أو ما تم تنفيذه):");

    if (note === null) return; // داس Cancel
    if (note.trim() === "") {
      alert("يجب كتابة ملاحظة للإغلاق.");
      return;
    }

    // إظهار لط
    showLoader("جاري إغلاق الملاحظة...");

    try {
      const r = await callApi("closeObservation", {
        obsId: obsId,
        closingNote: note,
      });
      alert(r.message);
      loadMyOpenObservations(); // تحديث القائمة
    } catch (e) {
      alert("خطأ: " + e.message);
    } finally {
      hideLoader();
    }
  };

  if (refreshObsBtn)
    refreshObsBtn.addEventListener("click", loadMyOpenObservations);

  // =================================================================
  // --- (جديد) وحدة Hazard Report ---
  // =================================================================

  // Selectors
  const hazForm = document.getElementById("haz-form");
  const hazViewDate = document.getElementById("haz-view-date");
  const hazViewTime = document.getElementById("haz-view-time");
  const hazIssuer = document.getElementById("haz-issuer");
  const hazProject = document.getElementById("haz-project");
  const hazReporterType = document.getElementById("haz-reporter-type");
  const hazEmpGroup = document.getElementById("haz-emp-group");
  const hazContGroup = document.getElementById("haz-cont-group");
  const hazReporterEmp = document.getElementById("haz-reporter-emp");
  const hazReporterCompany = document.getElementById("haz-reporter-company");
  const hazReporterNid = document.getElementById("haz-reporter-nid");
  const hazNidSearchBtn = document.getElementById("haz-nid-search-btn");
  const hazReporterName = document.getElementById("haz-reporter-name");
  const hazResult = document.getElementById("haz-result"); // oلقائمة المنسدلة للهازارد
  const hazActionText = document.getElementById("haz-action-text");
  const hazActionDate = document.getElementById("haz-action-date");
  const hazAddActionBtn = document.getElementById("haz-add-action-btn");
  const hazActionsList = document.getElementById("haz-actions-list");
  const hazSaveBtn = document.getElementById("haz-save-btn");
  const hazSaveMsg = document.getElementById("haz-save-msg");
  const monHazProject = document.getElementById("mon-haz-project");
  const monHazFrom = document.getElementById("mon-haz-from");
  const monHazTo = document.getElementById("mon-haz-to");
  const monHazOpen = document.getElementById("mon-haz-open");
  const monHazBtn = document.getElementById("mon-haz-btn");
  const monHazTable = document.getElementById("mon-haz-table");
  // My Hazards Selectors
  const myHazList = document.getElementById("my-haz-list");
  const refreshHazBtn = document.getElementById("refresh-haz-btn");

  let hazActionsCart = [];

  async function initHazardPage() {
    console.log("بدء تشغيل صفحة تقارير الخطر...");
    // --- إضافة: تفريغ حقول البوب أب الجديدة لضمان نظافة التقرير ---
    if (document.getElementById("haz-emp-name-display"))
      document.getElementById("haz-emp-name-display").value = "";
    if (document.getElementById("haz-emp-id-hidden"))
      document.getElementById("haz-emp-id-hidden").value = "";
    // 1. ضبط التاريخ والاسم (يدوياً)
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, "0");
    const day = String(now.getDate()).padStart(2, "0");
    const dateString = `${year}-${month}-${day}`; // النتيجة: 2025-11-30

    // تعيين التريخ
    if (document.getElementById("haz-view-date")) {
      document.getElementById("haz-view-date").value = dateString;
    }
    if (hazProject && hazProject.options.length <= 1) {
      if (typeof ppeLocations !== "undefined" && ppeLocations.length > 0) {
        const userProj = (currentUser.projects || "").toString();
        const acc =
          userProj === "ALL"
            ? ppeLocations
            : ppeLocations.filter((p) => userProj.includes(p));
        fillSelect(hazProject, acc);
      } else {
        callApi("getInventoryInitData", { userInfo: currentUser }).then((r) => {
          if (r.status === "success") {
            ppeLocations = r.locations;
            ppeEmployees = r.employees;
            ppeContractors = r.contractors;

            const userProj = (currentUser.projects || "").toString();
            const acc =
              userProj === "ALL"
                ? r.locations
                : r.locations.filter((p) => userProj.includes(p));
            fillSelect(hazProject, acc);
          }
        });
      }
    }
    // تع ين اسم مستخدم (المصدر)
    if (document.getElementById("haz-issuer") && currentUser) {
      document.getElementById("haz-issuer").value = currentUser.username;
    }
    if (!window.ppeEmployees || window.ppeEmployees.length === 0) {
      try {
        const r = await callApi("getInventoryInitData", {
          userInfo: currentUser,
        });
        if (r.status === "success") {
          window.ppeEmployees = r.employees;
        }
      } catch (e) {
        console.error("Error loading employees for Hazard:", e);
      }
    }
    // 2. تعبئة المشاريع

    // 3. تعبئة قائمة المخاطر
    if (hazResult && hazResult.options.length <= 1) {
      hazResult.innerHTML = "<option>جاري التحميل...</option>";
      callApi("getHazardsList", {}).then((r) => {
        if (r.status === "success") fillSelect(hazResult, r.hazards);
        else hazResult.innerHTML = '<option value="">فشل</option>';
      });
    }

    // 4. تصفير
    hazActionsCart = [];
    if (typeof renderHazActions === "function") renderHazActions();
    if (hazReporterType) {
      hazReporterType.value = "موظف";
      if (typeof checkHazReporterType === "function") checkHazReporterType();
    }
  }
  function checkHazReporterType() {
    const type = hazReporterType.value;
    hazEmpGroup.style.display = type === "موظف" ? "block" : "none";
    hazContGroup.style.display = type === "مقاول" ? "block" : "none";

    if (type === "مقاول") updateHazContractors();
  }
  // --- دوال اختيار الموظف في تقارير الخطر (Hazard Popup) ---

  window.openHazEmpSelector = function () {
    const proj = document.getElementById("haz-project").value;
    const showAll = document.getElementById("haz-show-all-emp").checked;

    if (!proj && !showAll) {
      alert("الرجاء اختيار المشروع أولاً");
      return;
    }

    if (!window.ppeEmployees || window.ppeEmployees.length === 0) {
      alert("جاري تحميل البيانات... حاول مرة أخرى");
      return;
    }

    document.getElementById("haz-emp-modal").style.display = "flex";
    document.getElementById("haz-emp-search-box").value = "";
    document.getElementById("haz-emp-search-box").focus();

    const list = showAll
      ? window.ppeEmployees
      : window.ppeEmployees.filter((e) => e.project === proj);
    renderHazEmpsInModal(list);
  };

  window.closeHazEmpSelector = function () {
    document.getElementById("haz-emp-modal").style.display = "none";
  };

  function renderHazEmpsInModal(list) {
    const container = document.getElementById("haz-emp-list-container");
    container.innerHTML =
      list.length === 0
        ? '<p style="text-align:center; padding:20px;">لا توجد نتائج</p>'
        : list
            .map(
              (e) => `
              <div class="ppe-cart-item" style="cursor:pointer; margin-bottom:8px;" 
                   onclick="window.selectHazEmployee('${e.id}', '${e.name}')">
                  <div style="text-align:right;">
                      <span style="display:block; font-weight:700;">${e.name}</span>
                      <small style="color:#666;">ID: ${e.id} | Project: ${e.project}</small>
                  </div>
                  <i class="fas fa-search-location" style="color:#ccc;"></i>
              </div>`,
            )
            .join("");
  }

  window.filterHazEmpList = function () {
    const query = document
      .getElementById("haz-emp-search-box")
      .value.toLowerCase();
    const proj = document.getElementById("haz-project").value;
    const showAll = document.getElementById("haz-show-all-emp").checked;

    const baseList = showAll
      ? window.ppeEmployees
      : window.ppeEmployees.filter((e) => e.project === proj);
    const filtered = baseList.filter(
      (e) =>
        e.name.toLowerCase().includes(query) || e.id.toString().includes(query),
    );
    renderHazEmpsInModal(filtered);
  };

  window.selectHazEmployee = function (id, name) {
    document.getElementById("haz-emp-name-display").value = name;
    document.getElementById("haz-emp-id-hidden").value = id;
    window.closeHazEmpSelector();
  };
  async function updateHazContractors() {
    const proj = hazProject.value;
    if (!proj) return;
    hazReporterCompany.innerHTML = "<option>جاري التحميل...</option>";
    try {
      const r = await callApi("getContractorsForProject", {
        projectName: proj,
      });
      fillSelect(hazReporterCompany, r.contractors);
    } catch (e) {}
  }

  async function searchHazNid() {
    const nid = hazReporterNid.value;
    if (!nid) return;
    hazReporterName.value = "بحث...";
    hazReporterName.disabled = true;
    try {
      const r = await callApi("getRecipientByNID", { nationalId: nid });
      if (r.status === "found") {
        hazReporterName.value = r.name;
        hazReporterCompany.value = r.contractor;
        hazReporterName.disabled = true;
      } else {
        hazReporterName.value = "";
        hazReporterName.disabled = false;
        hazReporterName.focus();
      }
    } catch (e) {
      hazReporterName.value = "";
      hazReporterName.disabled = false;
    }
  }

  function addHazAction() {
    if (!hazActionText.value || !hazActionDate.value) return;
    hazActionsCart.push({
      text: hazActionText.value,
      targetDate: hazActionDate.value,
    });
    renderHazActions();
    hazActionText.value = "";
    hazActionDate.value = "";
  }
  function renderHazActions() {
    if (hazActionsList)
      hazActionsList.innerHTML = hazActionsCart
        .map(
          (a, i) =>
            `<div>${a.text} (${a.targetDate}) <button onclick="remHazAct(${i})">X</button></div>`,
        )
        .join("");
  }
  window.remHazAct = (i) => {
    hazActionsCart.splice(i, 1);
    renderHazActions();
  };

  if (hazForm) {
    hazForm.addEventListener("submit", async (e) => {
      e.preventDefault();

      if (!window._hazReportPhotoBase64 || !window._hazHazardPhotoBase64) {
        alert("يرجى إرفاق صورة التقرير وصورة الخطر قبل الحفظ.");
        return;
      }

      const data = {
        project: hazProject.value,
        description: document.getElementById("haz-desc").value,
        hazardResult: hazResult.value,
        reporter: { type: hazReporterType.value },
        actions: hazActionsCart,
      };

      if (data.reporter.type === "موظف") {
        const empId = document.getElementById("haz-emp-id-hidden").value;
        const empName = document.getElementById("haz-emp-name-display").value;

        if (!empId || !empName) {
          alert("الرجاء الضغط على خانة الاسم واختيار الموظف من القائمة");
          return;
        }

        data.reporter.id = empId;
        data.reporter.name = empName;
        data.reporter.company = "السويدي";
      } else {
        data.reporter.id = hazReporterNid.value;
        data.reporter.name = hazReporterName.value;
        data.reporter.company = hazReporterCompany.value;
        data.reporter.isNew = !hazReporterName.disabled;
        if (
          !data.reporter.id ||
          !data.reporter.name ||
          !data.reporter.company
        ) {
          alert("بيانات المقاول ناقصة");
          return;
        }
      }

      hazSaveBtn.disabled = true;
      try {
        // 1. رفع صورة التقرير
        hazSaveBtn.textContent = "جاري رفع صورة التقرير...";
        window.showLoader("جاري رفع صورة التقرير...");
        const repUrl = await window.uploadHazPhotoToDrive(
          window._hazReportPhotoBase64,
          `HAZ_REP_${Date.now()}`
        );
        if (!repUrl) throw new Error("فشل رفع صورة التقرير، حاول مرة أخرى.");
        data.reportPhotoUrl = repUrl;

        // 2. رفع صورة الخطر
        hazSaveBtn.textContent = "جاري رفع صورة الخطر...";
        window.showLoader("جاري رفع صورة الخطر...");
        const hazUrl = await window.uploadHazPhotoToDrive(
          window._hazHazardPhotoBase64,
          `HAZ_PIC_${Date.now()}`
        );
        if (!hazUrl) throw new Error("فشل رفع صورة الخطر، حاول مرة أخرى.");
        data.hazardPhotoUrl = hazUrl;

        // 3. حفظ التقرير في الشيت
        hazSaveBtn.textContent = "جاري الحفظ...";
        window.showLoader("جاري حفظ تقرير الخطر...");
        const r = await callApi("saveHazardFull", {
          hazData: data,
          userInfo: currentUser,
        });
        showMessage(hazSaveMsg, r.message, true);
        if (typeof window.clearHazPhotos === "function") window.clearHazPhotos();
        hazForm.reset();
        initHazardPage();
      } catch (err) {
        alert(err.message);
      } finally {
        window.hideLoader();
        hazSaveBtn.disabled = false;
        hazSaveBtn.textContent = "حفظ التقرير";
      }
    });
  }

  // Events
  if (hazProject)
    hazProject.addEventListener("change", () => {
      updateHazContractors();
    });
  if (hazReporterType)
    hazReporterType.addEventListener("change", checkHazReporterType);
  if (hazNidSearchBtn) hazNidSearchBtn.addEventListener("click", searchHazNid);
  if (hazAddActionBtn) hazAddActionBtn.addEventListener("click", addHazAction);

  // --- My Hazards Logic ---
  async function loadMyOpenHazards() {
    if (!myHazList) return;
    myHazList.innerHTML = "جاري التحميل...";
    try {
      const r = await callApi("getUserOpenHazards", { userInfo: currentUser });
      window._lastMyHazData = r.hazards || [];
      let h = `<table class="results-table"><thead><tr><th>ID</th><th>المشروع</th><th>الوصف</th><th>الصور</th><th>إجراء</th></tr></thead><tbody>`;
      if (r.hazards && r.hazards.length > 0) {
        r.hazards.forEach((hz, idx) => {
          const btns = [];
          if (hz.reportPhotoUrl) {
            btns.push(`<button type="button" onclick="window.openChecklistPhotosModal([window._lastMyHazData[${idx}].reportPhotoUrl], 'صورة التقرير: ' + window._lastMyHazData[${idx}].id)" style="background:#2c2a29 !important; color:#fff !important; border:none !important; border-radius:6px !important; padding:4px 8px !important; font-size:0.78rem !important; cursor:pointer; margin:2px;"><i class="fas fa-file-image"></i> التقرير</button>`);
          }
          if (hz.hazardPhotoUrl) {
            btns.push(`<button type="button" onclick="window.openChecklistPhotosModal([window._lastMyHazData[${idx}].hazardPhotoUrl], 'صورة الخطر: ' + window._lastMyHazData[${idx}].id)" style="background:#0056b3 !important; color:#fff !important; border:none !important; border-radius:6px !important; padding:4px 8px !important; font-size:0.78rem !important; cursor:pointer; margin:2px;"><i class="fas fa-camera"></i> الخطر</button>`);
          }
          const photosHtml = btns.length ? btns.join(" ") : '<span style="color:#999;">-</span>';

          h += `<tr><td>${hz.id}</td><td>${hz.project}</td><td title="${hz.desc}">${hz.desc.substring(0, 35)}...</td>
                  <td style="white-space:nowrap;">${photosHtml}</td>
                  <td><button class="btn-small btn-danger" onclick="handleCloseHaz('${hz.id}')">إغلاق</button></td></tr>`;
        });
        h += "</tbody></table>";
        myHazList.innerHTML = h;
      } else {
        myHazList.innerHTML = "لا توجد تقارير مفتوحة.";
      }
    } catch (e) {
      myHazList.innerHTML = e.message;
    }
  }


  window.handleCloseHaz = async function (id) {
    const note = prompt("ملاحظات الإغلاق:");
    if (note === null) return;
    try {
      const r = await callApi("closeHazard", { hazId: id, closingNote: note });
      alert(r.message);
      loadMyOpenHazards();
    } catch (e) {
      alert(e.message);
    }
  };

  if (refreshHazBtn) refreshHazBtn.addEventListener("click", loadMyOpenHazards);

  // =================================================================
  // --- (جديد) وحدة متابعة الملاحظات والمخاطر (MONITORING V2) ---
  // =================================================================

  // دالة عامة لتعبئة مشاريع البحث
  function populateMonitorDropdowns(selectEl) {
    if (!selectEl || !initialData) return;
    selectEl.innerHTML = '<option value="ALL_ACCESSIBLE">الكل</option>';
    if (initialData.projects) {
      initialData.projects.forEach((p) => selectEl.add(new Option(p, p)));
    }
  }
// 1. منطق بحث الملاحظات
  async function searchObservations() {
    monObsTable.innerHTML = "جاري البحث...";
    const statsEl = document.getElementById("obs-stats-summary");
    if (statsEl) statsEl.style.display = "none";

    const filters = {
      project: monObsProject.value,
      fromDate: monObsFrom.value,
      toDate: monObsTo.value,
      openOnly: monObsOpen.checked,
    };

    try {
      const r = await callApi("searchObservations", {
        filters: filters,
        userInfo: currentUser,
      });

      renderObservationsTable(r.data, monObsTable);

      if (r.data && r.data.length > 0 && typeof window.calculateObservationStats === "function") {
        window.calculateObservationStats(r.data);
      }
    } catch (e) {
      monObsTable.innerHTML = `<p class="error-message" style="display:block;">${e.message}</p>`;
    }
  }

  // 2. منطق بحث تقارير الخطر (مفصول تماماً عن الملاحظات)
  async function searchHazards() {
    monHazTable.innerHTML = "جاري البحث...";
    const filters = {
      project: monHazProject.value,
      fromDate: monHazFrom.value,
      toDate: monHazTo.value,
      openOnly: monHazOpen.checked,
    };

    try {
      const r = await callApi("searchHazards", {
        filters: filters,
        userInfo: currentUser,
      });
      renderHazardsTable(r.data, monHazTable);
    } catch (e) {
      monHazTable.innerHTML = `<p class="error-message" style="display:block;">${e.message}</p>`;
    }
  }

  // 3. جدول سجل الملاحظات (مع عمود مستقل لعرض الصورة + زر Excel للجولات)
  function renderObservationsTable(data, container) {
    window._lastMonObsData = data || [];
    if (typeof window.updateToursAndAuditsStats === "function") {
      window.updateToursAndAuditsStats(data || []);
    }

    if (!data || data.length === 0) {
      container.innerHTML = '<p style="text-align:center;">لا توجد نتائج.</p>';
      return;
    }

    let html = `<table class="results-table">
          <thead>
              <tr>
                  <th>سريال الملاحظة</th>
                  <th>كود الجولة / الأوديت</th>
                  <th>التاريخ</th>
                  <th>المسجل</th>
                  <th>المشروع</th>
                  <th>مصدر الملاحظة</th>
                  <th>الوصف</th>
                  <th>الصورة</th>
                  <th>الحالة</th>
              </tr>
          </thead>
          <tbody>`;

    data.forEach((row, idx) => {
      let dateDisplay = row.date || "-";
      if (String(dateDisplay).includes("T")) {
        const d = new Date(dateDisplay);
        if (!isNaN(d.getTime())) {
          dateDisplay = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
        }
      }

      let sessionCode = row.sessionId || "-";
      const idStr = String(row.id || "");
      if (
        sessionCode === "-" &&
        (idStr.startsWith("WWD-") ||
          idStr.startsWith("MST-") ||
          idStr.startsWith("AUD-"))
      ) {
        sessionCode = idStr.split("-").slice(0, 3).join("-");
      }

      const isTour =
        sessionCode.startsWith("WWD-") ||
        sessionCode.startsWith("MST-") ||
        row.source === "Weekly Walk Down" ||
        row.source === "Monthly Site Tour";

      const targetKey = sessionCode !== "-" ? sessionCode : idStr;

      const excelTourBtn = isTour
        ? `<button type="button" onclick="window.downloadTourExcelDirect('${targetKey}', window._lastMonObsData)" title="تحميل تقرير الجولة كامل بالصور (Excel)"
             style="display:inline-flex; align-items:center; gap:4px; background:#1D6F42 !important; color:#fff !important; border:none !important; border-radius:6px !important; padding:4px 9px !important; font-size:0.78rem !important; font-weight:700; cursor:pointer; width:auto !important; height:auto !important; line-height:1.2; box-shadow:0 1px 3px rgba(0,0,0,0.15);">
             <i class="fas fa-file-excel"></i> Excel
           </button>`
        : "";

      const photoUrl = String(row.photoUrl || "").trim();
      const photoCell = photoUrl
        ? `<button type="button" onclick="window.openChecklistPhotosModal([window._lastMonObsData[${idx}].photoUrl], 'صورة الملاحظة: ' + window._lastMonObsData[${idx}].id)"
             style="display:inline-flex; align-items:center; gap:5px; background:#0056b3 !important; color:#fff !important; border:none !important; border-radius:6px !important; padding:5px 10px !important; font-size:0.8rem !important; font-weight:700; cursor:pointer; width:auto !important; height:auto !important; white-space:nowrap;">
             <i class="fas fa-image"></i> عرض الصورة
           </button>`
        : `<span style="color:#999;">-</span>`;

      html += `<tr>
              <td style="white-space:nowrap;"><strong>${row.id}</strong></td>
              <td style="white-space:nowrap;">
                <div style="display:inline-flex; align-items:center; gap:6px;">
                  <span class="badge" style="background:#e9ecef; color:#0056b3; font-weight:bold;">${sessionCode}</span>
                  ${excelTourBtn}
                </div>
              </td>
              <td style="white-space:nowrap;">${dateDisplay}</td>
              <td style="color:#0056b3; font-weight:500;">${row.issuer || "-"}</td>
              <td>${row.project}</td>
              <td style="font-weight:bold;">${row.source || "-"}</td>
              <td class="desc-cell">${row.desc}</td>
              <td style="text-align:center; white-space:nowrap;">${photoCell}</td>
              <td><span class="badge ${row.status === "Open" ? "bg-danger" : "bg-success"}">${row.status}</span></td>
          </tr>`;
    });

    html += `</tbody></table>`;
    container.innerHTML = html;
  }

  // Events
  if (monObsBtn) monObsBtn.addEventListener("click", searchObservations);
  if (monHazBtn) monHazBtn.addEventListener("click", searchHazards);

  // =================================================================
  // --- (جديد) وحدة تقييم المقاولي ---
  // =================================================================

  const contEvalProject = document.getElementById("cont-eval-project");
  const contEvalMonth = document.getElementById("cont-eval-month");
  const contEvalContractor = document.getElementById("cont-eval-contractor");
  const contEvalLoadBtn = document.getElementById("cont-eval-load-btn");
  const contKpiContainer = document.getElementById("cont-kpi-container");
  const contEvalFooter = document.getElementById("cont-eval-footer");
  const contTotalScoreEl = document.getElementById("cont-total-score");
  const contMaxScoreEl = document.getElementById("cont-max-score");
  const contEvalForm = document.getElementById("cont-eval-form");

  let currentContKPIs = [];

  function initContractorEvalPage() {
    // 1. ضبط الشهر الحالي
    if (!contEvalMonth.value) {
      const d = new Date();
      contEvalMonth.value = `${d.getFullYear()}-${(d.getMonth() + 1).toString().padStart(2, "0")}`;
    }

    // 2. تعبئة المشاريع (نفس منطق الصلاحيات)
    if (contEvalProject.options.length <= 1) {
      const userProj = (currentUser.projects || "").toString();
      let acc = [];
      if (initialData && initialData.projects) {
        acc =
          userProj === "ALL"
            ? initialData.projects
            : initialData.projects.filter((p) => userProj.includes(p));
        fillSelect(contEvalProject, acc);
      }
    }

    // تصفير
    contKpiContainer.innerHTML =
      '<p style="text-align:center; color:#777;">اختر البيانات واضغط "بدء التقييم"</p>';
    contEvalFooter.style.display = "none";
    contEvalContractor.innerHTML =
      '<option value="">-- اختر المشروع أولاً --</option>';
    contEvalContractor.disabled = true;
  }

  // عند تغيير المشروع -> هات المقاولين
  async function updateContEvalContractors() {
    const proj = contEvalProject.value;
    if (!proj) return;

    contEvalContractor.innerHTML = "<option>جاري التحميل...</option>";
    contEvalContractor.disabled = true;

    try {
      const r = await callApi("getContractorsForProject", {
        projectName: proj,
      });
      if (r.contractors && r.contractors.length > 0) {
        fillSelect(contEvalContractor, r.contractors);
        contEvalContractor.disabled = false;
      } else {
        contEvalContractor.innerHTML =
          '<option value="">لا يوجد مقاولين</option>';
      }
    } catch (e) {
      contEvalContractor.innerHTML = "<option>خطأ</option>";
    }
  }

  // عند الضغط على "بدء التقييم" -> هات البنود
  async function loadContractorKPIs() {
    const proj = contEvalProject.value;
    const cont = contEvalContractor.value;
    const month = contEvalMonth.value;

    if (!proj || !cont || !month) {
      alert("الرجاء اختيار المشروع والمقاول والشهر.");
      return;
    }

    contKpiContainer.innerHTML =
      '<div class="loader-small">جاري جلب بنود التقييم...</div>';
    contEvalFooter.style.display = "none";

    try {
      const r = await callApi("getContractorKPIs", { month: month });
      if (r.status === "success" && r.kpis.length > 0) {
        renderContKPIs(r.kpis);
      } else {
        contKpiContainer.innerHTML = "<p>لا توجد بنود تقييم لهذا الشهر.</p>";
      }
    } catch (e) {
      contKpiContainer.innerHTML = `<p class="error-message">${e.message}</p>`;
    }
  }

  // رسم البنود
  function renderContKPIs(kpis) {
    currentContKPIs = kpis;
    contKpiContainer.innerHTML = "";
    let totalMax = 0;

    kpis.forEach((k) => {
      totalMax += parseFloat(k.max);

      const div = document.createElement("div");
      div.className = "kpi-card"; // نفس ستايل كروت الموظفين
      div.innerHTML = `
              <div class="kpi-card-info">
                  <h4>${k.desc}</h4>
                  <p><small>${k.freq}</small> | الدرجة القصوى: <span>${k.max}</span></p>
              </div>
              <div class="kpi-card-input">
                  <input type="number" class="kpi-score-input cont-score" 
                         data-id="${k.id}" data-max="${k.max}"
                         min="0" max="${k.max}" step="any" placeholder="0">
              </div>
          `;
      contKpiContainer.appendChild(div);
    });

    // تحديث الفوتر
    contMaxScoreEl.textContent = totalMax;
    contTotalScoreEl.textContent = "0";
    contEvalFooter.style.display = "block";

    // تفعيل الحساب التلقائي للمجموع
    document.querySelectorAll(".cont-score").forEach((inp) => {
      inp.addEventListener("input", calculateContTotal);
    });
  }

  function calculateContTotal() {
    let total = 0;
    document.querySelectorAll(".cont-score").forEach((inp) => {
      let val = parseFloat(inp.value);
      if (isNaN(val)) val = 0;
      total += val;
    });
    contTotalScoreEl.textContent = total;
  }

  // حفظ التقييم
  if (contEvalForm) {
    contEvalForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!confirm("هل أنت متأكد من حفظ التقييم؟")) return;

      // تجميع الدرجات
      const scores = [];
      let validationErr = false;
      let totalScore = 0;

      document.querySelectorAll(".cont-score").forEach((inp) => {
        const val = parseFloat(inp.value);
        const max = parseFloat(inp.dataset.max);

        if (val < 0 || val > max) {
          inp.style.borderColor = "red";
          validationErr = true;
        } else {
          inp.style.borderColor = "";
          scores.push({ id: inp.dataset.id, score: val || 0 });
          totalScore += val || 0;
        }
      });

      if (validationErr) {
        alert("تأكد من صحة الدرجات (لا تتجاوز الحد الأقصى).");
        return;
      }

      const data = {
        project: contEvalProject.value,
        contractor: contEvalContractor.value,
        month: contEvalMonth.value,
        totalScore: totalScore,
        maxScore: parseFloat(contMaxScoreEl.textContent),
        scores: scores,
      };

      const btn = contEvalForm.querySelector('button[type="submit"]');
      btn.disabled = true;
      btn.textContent = "جاري الحفظ...";

      try {
        const r = await callApi("saveContractorEval", {
          evalData: data,
          userInfo: currentUser,
        });
        alert(r.message);
        contKpiContainer.innerHTML = "";
        contEvalFooter.style.display = "none";
      } catch (err) {
        alert(err.message);
      } finally {
        btn.disabled = false;
        btn.textContent = "حفظ التقييم";
      }
    });
  }

  if (contEvalProject)
    contEvalProject.addEventListener("change", updateContEvalContractors);
  if (contEvalLoadBtn)
    contEvalLoadBtn.addEventListener("click", loadContractorKPIs);
  // =================================================================
  // --- (جديد) وحدة NCR & Violations ---
  // =================================================================

  // Selectors
  const ncrForm = document.getElementById("ncr-form");
  const ncrTypeRadios = document.getElementsByName("report-type");
  const ncrFieldsDiv = document.getElementById("ncr-fields-container");

  // NCR Fields
  const ncrDate = document.getElementById("ncr-date");
  const ncrTime = document.getElementById("ncr-time");
  const ncrIssuer = document.getElementById("ncr-issuer");
  const ncrProject = document.getElementById("ncr-project");
  const ncrObserverType = document.getElementById("ncr-observer-type");
  const ncrEmpGroup = document.getElementById("ncr-emp-group");
  const ncrContGroup = document.getElementById("ncr-cont-group");
  const ncrObserverEmp = document.getElementById("ncr-observer-emp");
  const ncrShowAllEmp = document.getElementById("ncr-show-all-emp");
  const ncrObserverCompany = document.getElementById("ncr-observer-company");
  const ncrObserverNid = document.getElementById("ncr-observer-nid");
  const ncrNidSearchBtn = document.getElementById("ncr-nid-search-btn");
  const ncrObserverName = document.getElementById("ncr-observer-name");
  const ncrReportedTo = document.getElementById("ncr-reported-to");
  const ncrMethod = document.getElementById("ncr-method");
  const ncrDesc = document.getElementById("ncr-desc");
  const ncrRoot = document.getElementById("ncr-root");
  // Actions
  const ncrActText = document.getElementById("ncr-act-text");
  const ncrActResp = document.getElementById("ncr-act-resp");
  const ncrActDate = document.getElementById("ncr-act-date");
  const ncrAddActBtn = document.getElementById("ncr-add-act-btn");
  const ncrActionsList = document.getElementById("ncr-actions-list");
  const ncrSaveBtn = document.getElementById("ncr-save-btn");
  const ncrSaveMsg = document.getElementById("ncr-save-msg");

  let ncrActionsCart = [];
  function setContainerState(container, isEnabled) {
    if (!container) return;
    const elements = container.querySelectorAll(
      "input, select, textarea, button",
    );
    elements.forEach((el) => {
      // لا نعطل أزرار الراديو الخاصة باختيار النوع
      if (el.name !== "report-type" && el.name !== "vio-level") {
        el.disabled = !isEnabled;
      }
    });
  }
  async function initNcrPage() {
    console.log("بدء تشغيل صفحة NCR والمخالفات (النسخة المطورة)...");

    // 1. تصفر حقول الاختيار الجديدة (Popup Inputs) لضمان نظافة السجل
    if (document.getElementById("ncr-emp-name-display"))
      document.getElementById("ncr-emp-name-display").value = "";
    if (document.getElementById("ncr-emp-id-hidden"))
      document.getElementById("ncr-emp-id-hidden").value = "";
    if (document.getElementById("vio-emp-name-display"))
      document.getElementById("vio-emp-name-display").value = "";
    if (document.getElementById("vio-emp-id-hidden"))
      document.getElementById("vio-emp-id-hidden").value = "";

    // 2. ضبط الوقت والتاريخ واسم المصدر
    const now = new Date();
    const dateStr = now.toLocaleDateString("en-CA");
    const timeStr = now.toLocaleTimeString("en-US", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    });

    if (document.getElementById("ncr-date"))
      document.getElementById("ncr-date").value = dateStr;
    if (document.getElementById("ncr-time"))
      document.getElementById("ncr-time").value = timeStr;
    if (document.getElementById("ncr-issuer") && currentUser)
      document.getElementById("ncr-issuer").value = currentUser.username;

    // 3. التأد من جلب ينات الموظفين وتخزينها في window لكي يراها المودال
    if (!window.ppeEmployees || window.ppeEmployees.length === 0) {
      try {
        const r = await callApi("getInventoryInitData", {
          userInfo: currentUser,
        });
        if (r.status === "success") {
          window.ppeEmployees = r.employees;
          console.log("تم تحميل بيانات الموظفين بنجاح.");
        }
      } catch (e) {
        console.error("Error loading employees for NCR:", e);
      }
    }

    // 4. تحميل المشاريع في القائمة المنسدلة
    if (ncrProject && ncrProject.options.length <= 1) {
      if (typeof ppeLocations !== "undefined" && ppeLocations.length > 0) {
        fillSelect(ncrProject, ppeLocations);
      } else {
        try {
          const r = await callApi("getInventoryInitData", {
            userInfo: currentUser,
          });
          if (r.status === "success") {
            ppeLocations = r.locations;
            // تحديث ا قوائم
            fillSelect(ncrProject, r.locations);
            // تعبئة المشاريع في قسم المخالفات أيضاً لو كان له سلكتور
            if (document.getElementById("vio-project"))
              fillSelect(document.getElementById("vio-project"), r.locations);
          }
        } catch (e) {
          console.error("Error loading projects:", e);
        }
      }
    }

    // 5. تصفير سلة الإجراءات ورسمها فارغة
    ncrActionsCart = [];
    renderNcrActions();

    // 6. ضبط الحالة الأولية للفورم (إظهار NCR أو Violation بناءً على المختار)
    toggleReportType();
  }

  function toggleReportType() {
    const type = document.querySelector(
      'input[name="report-type"]:checked',
    ).value;

    if (type === "NCR") {
      ncrFieldsDiv.style.display = "block";
      vioFieldsDiv.style.display = "none";

      // تفعيل حقول NCR وتعطيل حقول Violation (لح  مشكلة الـ Submit)
      setContainerState(ncrFieldsDiv, true);
      setContainerState(vioFieldsDiv, false);

      toggleNcrObserver(); // ضبط الحقول الفرعية للـ NCR
    } else {
      ncrFieldsDiv.style.display = "none";
      vioFieldsDiv.style.display = "block";

      // تفعيل حقول Violation وتعطيل حقول NCR
      setContainerState(ncrFieldsDiv, false);
      setContainerState(vioFieldsDiv, true);

      // تهSئة صفحة المخالفات (التاريخ والوقت)
      initViolationPage();
    }
  }

  function toggleNcrObserver() {
    const type = ncrObserverType.value;

    if (type === "السويدي") {
      ncrEmpGroup.style.display = "block";
      ncrContGroup.style.display = "none";
      setContainerState(ncrEmpGroup, true);
      setContainerState(ncrContGroup, false);
    } else {
      ncrEmpGroup.style.display = "none";
      ncrContGroup.style.display = "block";
      setContainerState(ncrEmpGroup, false);
      setContainerState(ncrContGroup, true);
      updateNcrContractors();
    }
  }

  // متغير لتحديد أي حقل سيتم ملؤه (NCR أم Violation)
  let currentNcrVioContext = "";

  // دالة فتح المودال لقسم NCR
  window.openNcrEmpSelector = function () {
    const proj = document.getElementById("ncr-project").value;
    const showAll = document.getElementById("ncr-show-all-emp").checked;
    if (!proj && !showAll) {
      alert("الرجاء اختيار المشروع أولاً");
      return;
    }

    currentNcrVioContext = "NCR";
    document.getElementById("ncrvio-modal-title").innerText =
      "اختيار المُبلغ (NCR)";
    openNcrVioModalBase(proj, showAll);
  };

  // دالة فتح المودال  قس  المخالفات
  window.openVioEmpSelector = function () {
    const proj = document.getElementById("vio-project").value;
    const showAll = document.getElementById("vio-show-all-emp").checked;
    if (!proj && !showAll) {
      alert("الرجاء اختيار المشروع أولاً");
      return;
    }

    currentNcrVioContext = "VIO";
    document.getElementById("ncrvio-modal-title").innerText =
      "اختيار الموظف المخالف";
    openNcrVioModalBase(proj, showAll);
  };

  function openNcrVioModalBase(proj, showAll) {
    document.getElementById("ncrvio-emp-modal").style.display = "flex";
    document.getElementById("ncrvio-emp-search-box").value = "";
    document.getElementById("ncrvio-emp-search-box").focus();

    const list = showAll
      ? window.ppeEmployees
      : window.ppeEmployees.filter((e) => e.project === proj);
    renderNcrVioEmpsInModal(list);
  }

  window.closeNcrVioEmpSelector = function () {
    document.getElementById("ncrvio-emp-modal").style.display = "none";
  };

  function renderNcrVioEmpsInModal(list) {
    const container = document.getElementById("ncrvio-emp-list-container");
    container.innerHTML =
      list.length === 0
        ? '<p style="text-align:center; padding:20px;">لا توجد نتائج</p>'
        : list
            .map(
              (e) => `
              <div class="ppe-cart-item" style="cursor:pointer; margin-bottom:8px;" 
                   onclick="window.selectNcrVioEmployee('${e.id}', '${e.name}')">
                  <div style="text-align:right;">
                      <span style="display:block; font-weight:700;">${e.name}</span>
                      <small style="color:#666;">ID: ${e.id} | Project: ${e.project}</small>
                  </div>
              </div>`,
            )
            .join("");
  }

  window.filterNcrVioEmpList = function () {
    const query = document
      .getElementById("ncrvio-emp-search-box")
      .value.toLowerCase();
    const proj =
      currentNcrVioContext === "NCR"
        ? document.getElementById("ncr-project").value
        : document.getElementById("vio-project").value;
    const showAll =
      currentNcrVioContext === "NCR"
        ? document.getElementById("ncr-show-all-emp").checked
        : document.getElementById("vio-show-all-emp").checked;

    const baseList = showAll
      ? window.ppeEmployees
      : window.ppeEmployees.filter((e) => e.project === proj);
    const filtered = baseList.filter(
      (e) =>
        e.name.toLowerCase().includes(query) || e.id.toString().includes(query),
    );
    renderNcrVioEmpsInModal(filtered);
  };

  window.selectNcrVioEmployee = function (id, name) {
    if (currentNcrVioContext === "NCR") {
      document.getElementById("ncr-emp-name-display").value = name;
      document.getElementById("ncr-emp-id-hidden").value = id;
    } else {
      document.getElementById("vio-emp-name-display").value = name;
      document.getElementById("vio-emp-id-hidden").value = id;
    }
    window.closeNcrVioEmpSelector();
  };

  async function updateNcrContractors() {
    const proj = ncrProject.value;
    if (!proj) return;
    ncrObserverCompany.innerHTML = "<option>جاري التحميل...</option>";
    try {
      const r = await callApi("getContractorsForProject", {
        projectName: proj,
      });
      fillSelect(ncrObserverCompany, r.contractors);
    } catch (e) {}
  }

  async function searchNcrNid() {
    const nid = ncrObserverNid.value;
    if (!nid) return;
    ncrObserverName.value = "بحث...";
    ncrObserverName.disabled = true;
    try {
      const r = await callApi("getRecipientByNID", { nationalId: nid });
      if (r.status === "found") {
        ncrObserverName.value = r.name;
        ncrObserverCompany.value = r.contractor;
        ncrObserverName.disabled = true;
      } else {
        ncrObserverName.value = "";
        ncrObserverName.disabled = false;
        ncrObserverName.focus();
      }
    } catch (e) {
      ncrObserverName.value = "";
      ncrObserverName.disabled = false;
    }
  }

  function addNcrAction() {
    const txt = ncrActText.value;
    const resp = ncrActResp.value;
    const date = ncrActDate.value;
    if (!txt || !resp || !date) {
      alert("أكمل بيانات الإجراء");
      return;
    }

    ncrActionsCart.push({ text: txt, resp: resp, date: date });
    renderNcrActions();
    ncrActText.value = "";
    ncrActResp.value = "";
    ncrActDate.value = "";
  }

  function renderNcrActions() {
    if (ncrActionsList) {
      ncrActionsList.innerHTML = ncrActionsCart.length
        ? ncrActionsCart
            .map(
              (a, i) =>
                `<div class="ppe-cart-item">
                  <span>${a.text} <small>(${a.resp} - ${a.date})</small></span>
                  <button type="button" class="btn-small btn-danger" onclick="remNcrAct(${i})">X</button>
              </div>`,
            )
            .join("")
        : '<p style="text-align:center; color:#777;">لا توجد إجراءات</p>';
    }
  }
  window.remNcrAct = (i) => {
    ncrActionsCart.splice(i, 1);
    renderNcrActions();
  };

  if (ncrForm) {
    ncrForm.addEventListener("submit", async (e) => {
      e.preventDefault(); // منع تحديث الصفحة

      // معرفة نوع التقرير المختار (NCR أم Violation)
      const reportTypeElement = document.querySelector(
        'input[name="report-type"]:checked',
      );
      const reportType = reportTypeElement ? reportTypeElement.value : "NCR";

      // ============================================================
      // --- الحالة 1: NCR (عدم مطابقة) ---
      // ============================================================
      if (reportType === "NCR") {
        const data = {
          project: ncrProject.value,
          reportedTo: ncrReportedTo.value,
          method: ncrMethod.value,
          description: ncrDesc.value,
          rootCauses: ncrRoot.value,
          observer: { type: ncrObserverType.value },
          actions: ncrActionsCart,
        };

        // 1. التحقق من الحقول الأساسية
        if (
          !data.project ||
          !data.reportedTo ||
          !data.method ||
          !data.description ||
          !data.rootCauses
        ) {
          showMessage(
            ncrSaveMsg,
            "الرجاء إكمال جميع الحقول الأساسية للـ NCR.",
            false,
          );
          return;
        }

        // 2. تجهيز بيانات المُبلغ (Observer)
        if (data.observer.type === "السويدي") {
          const empId = document.getElementById("ncr-emp-id-hidden").value;
          // البحث في مصفوفة الوظفين المحملة
          const emp = ppeEmployees.find((x) => x.id == empId);
          if (!emp) {
            showMessage(
              ncrSaveMsg,
              "الرجاء اختيار اسم الموظف (المُبلغ).",
              false,
            );
            return;
          }
          data.observer.id = emp.id;
          data.observer.name = emp.name;
          data.observer.company = "السويدي";
        } else {
          // مقاول
          data.observer.id = ncrObserverNid.value;
          data.observer.name = ncrObserverName.value;
          data.observer.company = ncrObserverCompany.value;
          // هل هو جديد؟ (لو الخانة مفتوحة يبقى جديد)
          data.observer.isNew = !ncrObserverName.disabled;

          if (
            !data.observer.id ||
            !data.observer.name ||
            !data.observer.company
          ) {
            showMessage(
              ncrSaveMsg,
              "بيانات المقاول ناقصة (الرقم القومي، الاسم، الشركة).",
              false,
            );
            return;
          }
        }

        // 3. التحقق من الإجراءات
        if (data.actions.length === 0) {
          if (
            !confirm("لم تضف أي إجراءات تصحيحية. هل تريد الحفظ بدون إجراءات؟")
          )
            return;
        }

        // 4. إرسال NCR
        ncrSaveBtn.disabled = true;
        ncrSaveBtn.innerHTML =
          '<i class="fas fa-spinner fa-spin"></i> جاري الحفظ...';

        try {
          const r = await callApi("saveNCR", {
            ncrData: data,
            userInfo: currentUser,
          });
          showMessage(ncrSaveMsg, r.message, true);

          // إعادة تعيين الصفحة
          ncrForm.reset();
          initNcrPage();
        } catch (err) {
          showMessage(ncrSaveMsg, err.message, false);
        } finally {
          ncrSaveBtn.disabled = false;
          ncrSaveBtn.innerHTML = "حفظ NCR"; // إعادة نص الزر
        }
      }
      // ============================================================
      // --- لحالة 2: Violation (مخالفة) ---
      // ============================================================
      else {
        const levelEl = document.querySelector(
          'input[name="vio-level"]:checked',
        );
        const level = levelEl ? levelEl.value : "Level 1";
        const violatorType = vioType.value;

        const data = {
          project: vioProject.value,
          desc: vioDesc.value,
          hseStatement: vioHseStmt.value,
          violatorStatement: vioViolatorStmt.value,
          actionTaken: vioActionTaken.value,
          level: level,
          // بيانات الجزاءات (فقط لو Level 3)
          totalValue:
            level === "Level 3" ? parseFloat(vioTotalDisplay.textContent) : 0,
          items: level === "Level 3" ? vioCart : [],
          detailsText:
            level === "Level 3"
              ? vioCart.map((x) => x.appliedText).join(", ")
              : "N/A",
          violator: { type: violatorType },
        };

        // 1. التحقق من الحقول الأساسية
        if (
          !data.project ||
          !data.desc ||
          !data.actionTaken ||
          !data.hseStatement
        ) {
          showMessage(
            ncrSaveMsg,
            "يرجى ملء البيانات الأساسية للمخالفة (المشروع، الوصف، الأقوال، الإجراء).",
            false,
          );
          return;
        }

        // 2. تحديد بيانات المخالف
        if (violatorType === "موظف") {
          const empId = document.getElementById("vio-emp-id-hidden").value;
          const emp = ppeEmployees.find((x) => x.id == empId);
          if (!emp) {
            showMessage(ncrSaveMsg, "الرجاء اختيار الموظف المخالف.", false);
            return;
          }

          data.violator.id = emp.id;
          data.violator.name = emp.name;
          data.violator.company = "السويدي";
        } else {
          // مقاول
          data.violator.company = vioContSelect.value;
          if (!data.violator.company) {
            showMessage(ncrSaveMsg, "الرجاء اختيار شركة المقاول.", false);
            return;
          }

          // اسم العامل ورقم بطاقته (اختياري في المخالفة لو على الشركة، بس يفضل وجوده)
          data.violator.name =
            document.getElementById("vio-cont-worker-name").value ||
            data.violator.company;
          data.violator.id =
            document.getElementById("vio-cont-nid").value || "N/A";
          data.violator.isNew = false; // لا نسجل عمال مخالفين كجدد
        }

        // 3. إرسال Violation
        ncrSaveBtn.disabled = true;
        ncrSaveBtn.innerHTML =
          '<i class="fas fa-spinner fa-spin"></i> جاري الحفظ...';

        try {
          const r = await callApi("saveViolation", {
            vioData: data,
            userInfo: currentUser,
          });
          showMessage(ncrSaveMsg, r.message, true);

          // إعادة تعيين الصفحة
          ncrForm.reset();
          initNcrPage(); // يعيد ضبط الصفحة والوقت
          vioCart = [];
          updateVioCartUI(); // تصفير سلة الجزاءrت
        } catch (err) {
          showMessage(ncrSaveMsg, err.message, false);
        } finally {
          ncrSaveBtn.disabled = false;
          ncrSaveBtn.innerHTML = "حفظ المخالفة";
        }
      }
    });
  }

  // Events
  if (ncrProject) {
    ncrProject.addEventListener("change", () => {
      document.getElementById("ncr-emp-name-display").value = "";
      document.getElementById("ncr-emp-id-hidden").value = "";
    });
  }
  ncrTypeRadios.forEach((r) => r.addEventListener("change", toggleReportType));
  if (ncrObserverType)
    ncrObserverType.addEventListener("change", toggleNcrObserver);

  if (ncrNidSearchBtn) ncrNidSearchBtn.addEventListener("click", searchNcrNid);
  if (ncrAddActBtn) ncrAddActBtn.addEventListener("click", addNcrAction);
  // =================================================================
  // --- (جديد) وحدة متابعة NCR ---
  // =================================================================
  const myNcrList = document.getElementById("my-ncr-list");
  const refreshNcrBtn = document.getElementById("refresh-ncr-btn");

  async function loadMyOpenNCRs() {
    if (!myNcrList) return;
    myNcrList.innerHTML = '<div class="loader-small">جاري البحث...</div>';
    try {
      const r = await callApi("getUserOpenNCRs", { userInfo: currentUser });
      if (r.status === "success") {
        renderMyNcrTable(r.ncrs);
      } else {
        myNcrList.innerHTML = `<p class="error-message">${r.message}</p>`;
      }
    } catch (e) {
      myNcrList.innerHTML = `<p class="error-message">${e.message}</p>`;
    }
  }

  function renderMyNcrTable(data) {
    if (!data || data.length === 0) {
      myNcrList.innerHTML =
        '<p style="text-align:center; padding:20px;">لا توجد حالات مفتوحة.</p>';
      return;
    }

    let html = `<table class="results-table">
          <thead><tr><th>الكود</th><th>التاريخ</th><th>المشروع</th><th>الوصف</th><th>إجراء</th></tr></thead>
          <tbody>`;

    data.forEach((row) => {
      // تنسيق التاريخ
      let dateDisplay = row.date;
      try {
        const d = new Date(row.date);
        dateDisplay = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      } catch (e) {}

      html += `<tr>
              <td><strong>${row.id}</strong></td>
              <td style="white-space:nowrap;">${dateDisplay}</td>
              <td>${row.project}</td>
              <td class="desc-cell">${row.desc}</td>
              <td>
                  <button class="btn-small btn-danger" onclick="handleCloseNCR('${row.id}')">
                      إغلاق
                  </button>
              </td>
          </tr>`;
    });
    html += `</tbody></table>`;
    myNcrList.innerHTML = html;
  }

  window.handleCloseNCR = async function (id) {
    const note = prompt("ملاحظات الإغلاق (Corrective Action Taken):");
    if (note === null) return;
    if (note.trim() === "") {
      alert("يجب كتابة ملاحظة.");
      return;
    }

    showLoader("جاري الإغلاق...");
    try {
      const r = await callApi("closeNCR", { ncrId: id, closingNote: note });
      alert(r.message);
      loadMyOpenNCRs();
    } catch (e) {
      alert("خطأ: " + e.message);
    } finally {
      hideLoader();
    }
  };

  if (refreshNcrBtn) refreshNcrBtn.addEventListener("click", loadMyOpenNCRs);

  // =================================================================
  // --- (جديد) منطق المخالفات (Violation Logic) ---
  // =================================================================

  // Selectors
  const vioFieldsDiv = document.getElementById("violation-fields-container"); // الـ Container
  const vioDate = document.getElementById("vio-date");
  const vioTime = document.getElementById("vio-time");
  const vioIssuer = document.getElementById("vio-issuer");
  const vioProject = document.getElementById("vio-project");
  const vioType = document.getElementById("vio-type");
  const vioEmpGroup = document.getElementById("vio-emp-group");
  const vioContGroup = document.getElementById("vio-cont-group");
  const vioEmpSelect = document.getElementById("vio-emp-select");
  const vioShowAllEmp = document.getElementById("vio-show-all-emp");
  const vioContSelect = document.getElementById("vio-cont-select");
  const vioContWorker = document.getElementById("vio-cont-worker-name");
  const vioContNid = document.getElementById("vio-cont-nid");
  // Text Areas
  const vioDesc = document.getElementById("vio-desc");
  const vioHseStmt = document.getElementById("vio-hse-stmt");
  const vioViolatorStmt = document.getElementById("vio-violator-stmt");
  const vioActionTaken = document.getElementById("vio-action-taken");
  // Level & Penalty
  const vioLevelRadios = document.getElementsByName("vio-level");
  const vioPenaltyDiv = document.getElementById("vio-penalty-div");
  const vioItemSelect = document.getElementById("vio-item-select");
  const vioRepeatSelect = document.getElementById("vio-repeat-select");
  const vioQtyGroup = document.getElementById("vio-qty-group");
  const vioQtyInput = document.getElementById("vio-qty-input");
  const vioAddBtn = document.getElementById("vio-add-btn");
  const vioListContainer = document.getElementById("vio-list-container");
  const vioTotalDisplay = document.getElementById("vio-total-display");
  const vioSaveBtn = document.getElementById("vio-save-btn");

  let vioCart = [];
  let penaltyList = []; // القائمة الخام

  // =================================================================
  // --- (ناقص) دالة تهيئة صفحة المخالفات ---
  // =================================================================
  function initViolationPage() {
    // 1. التاريخ والوقت (تنسيق يدوي)
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, "0");
    const day = String(now.getDate()).padStart(2, "0");
    const dateStr = `${year}-${month}-${day}`;

    const hours = now.getHours();
    const minutes = String(now.getMinutes()).padStart(2, "0");
    const ampm = hours >= 12 ? "PM" : "AM";
    const strHours = String(hours % 12 || 12).padStart(2, "0");
    const timeStr = `${strHours}:${minutes} ${ampm}`;

    if (vioDate) vioDate.value = dateStr;
    if (vioTime) vioTime.value = timeStr;
    if (vioIssuer && currentUser) vioIssuer.value = currentUser.username;

    // 2. المشاريع (إعادة استخدام المخز
    if (vioProject && vioProject.options.length <= 1) {
      if (typeof ppeLocations !== "undefined" && ppeLocations.length > 0) {
        const userProj = (currentUser.projects || "").toString();
        const acc =
          userProj === "ALL"
            ? ppeLocations
            : ppeLocations.filter((p) => userProj.includes(p));
        fillSelect(vioProject, acc);
      } else {
        // تحميل احتياي
        callApi("getInventoryInitData", { userInfo: currentUser }).then((r) => {
          if (r.status === "success") {
            ppeLocations = r.locations;
            ppeEmployees = r.employees;
            ppeContractors = r.contractors;
            const userProj = (currentUser.projects || "").toString();
            const acc =
              userProj === "ALL"
                ? r.locations
                : r.locations.filter((p) => userProj.includes(p));
            fillSelect(vioProject, acc);
          }
        });
      }
    }

    toggleVioType();
    vioCart = [];
    updateVioCartUI();
  }

  function toggleVioType() {
    const type = vioType.value;

    if (type === "موظف") {
      vioEmpGroup.style.display = "block";
      vioContGroup.style.display = "none";
      setContainerState(vioEmpGroup, true);
      setContainerState(vioContGroup, false);
    } else {
      vioEmpGroup.style.display = "none";
      vioContGroup.style.display = "block";
      setContainerState(vioEmpGroup, false);
      setContainerState(vioContGroup, true);
      updateVioContractors();
    }
    updateVioItemDropdown();
  }

  async function updateVioContractors() {
    const proj = vioProject.value;
    if (!proj) return;
    vioContSelect.innerHTML = "<option>جاري التحميل...</option>";
    try {
      const r = await callApi("getContractorsForProject", {
        projectName: proj,
      });
      fillSelect(vioContSelect, r.contractors);
    } catch (e) {}
  }

  // --- منطق الجزاءات (The Penalty Logic) ---

  // مراقبة الـ Radio Buttons
  vioLevelRadios.forEach((r) => {
    r.addEventListener("change", () => {
      if (r.value === "Level 3") {
        vioPenaltyDiv.style.display = "block";
        loadPenaltyList();
      } else {
        vioPenaltyDiv.style.display = "none";
        vioCart = [];
        updateVioCartUI(); // تصفير السلة لو نزلنا لـ Level 2
      }
    });
  });

  async function loadPenaltyList() {
    if (penaltyList.length > 0) return; // محملة مسبقاً
    vioItemSelect.innerHTML = "<option>جاري التحميل...</option>";
    try {
      const r = await callApi("getPenaltyList", {});
      if (r.status === "success") {
        penaltyList = r.list;
        updateVioItemDropdown();
      }
    } catch (e) {
      console.error(e);
    }
  }

  function updateVioItemDropdown() {
    const target = vioType.value; // موظف / مقاول
    vioItemSelect.innerHTML = '<option value="">-- اختر المخالفة --</option>';

    if (penaltyList.length > 0) {
      // فلترة القائمة حسب الهدف (موظف ولا مقاول)
      const filtered = penaltyList.filter((p) => p.target === target);
      filtered.forEach((p, index) => {
        // (مهم) نخزن الـ index الأصلي في القائمة الكاملة أو نستخدم الـ ID
        // هنا هنخزن الـ index في المصفوفة المفلترة ونجيبها منها
        const opt = document.createElement("option");
        opt.text = p.desc;
        opt.value = index; // index في المصفوفة المفلترة
        // نخزن نوع الحساب (Fixed/Multiply) في الـ option
        opt.dataset.calc = p.calcType;
        vioItemSelect.add(opt);
      });

      // حفظ المصفوفة المفلترة الحالية لاستخدامها عند الإضافة
      vioItemSelect.dataset.currentList = JSON.stringify(filtered);
    }
  }

  // إظهار خانة العدد لو النوع Multiply
  if (vioItemSelect) {
    vioItemSelect.addEventListener("change", () => {
      const opt = vioItemSelect.selectedOptions[0];
      if (opt && opt.dataset.calc === "Multiply") {
        vioQtyGroup.style.display = "block";
      } else {
        vioQtyGroup.style.display = "none";
        vioQtyInput.value = 1;
      }
    });
  }

  // 4. إضافة بند للسلة (معدل)
  // 4. إضافة بند للسلة (معدل لضمان الحساب)
  if (vioAddBtn) {
    vioAddBtn.addEventListener("click", () => {
      const idx = vioItemSelect.value;
      if (idx === "") return;

      const currentList = JSON.parse(vioItemSelect.dataset.currentList);
      const item = currentList[idx];

      const type = vioRepeatSelect.value; // First / Repeat
      let qty = parseFloat(vioQtyInput.value) || 1;
      if (item.calcType === "Fixed") qty = 1;

      let appliedText = "";
      let unitValue = 0;
      let category = "";

      // جلب القيم (مع التأكد إنها أرقام)
      if (type === "First") {
        appliedText = item.firstTxt;
        unitValue = Number(item.firstVal) || 0; // تحويل لرقم
        category = item.firstCat;
      } else {
        appliedText = item.repTxt;
        unitValue = Number(item.repVal) || 0; // تحويل لرقم
        category = item.repCat;
      }

      // الحساب
      const totalValue = unitValue * qty;

      let finalText = `${item.desc} - ${appliedText}`;
      if (qty > 1) finalText += ` (عدد: ${qty})`;

      vioCart.push({
        desc: item.desc,
        type: type,
        appliedText: finalText,
        appliedValue: totalValue, // دي القيمة اللي هتتجمع
        qty: qty,
      });

      updateVioCartUI();

      // Reset
      vioItemSelect.value = "";
      vioQtyInput.value = 1;
      if (vioQtyGroup) vioQtyGroup.style.display = "none";
    });
  }

  // 5. تحديث واجهة ا؄سلة والحسابات (معدل لتميoز العملة/الأيام)
  function updateVioCartUI() {
    vioListContainer.innerHTML = "";
    let total = 0;
    let adminNotes = [];

    // معرفة نوع المخالف (موظف ولا مقاول) عشان نحدد التمييز
    const violatorType = document.getElementById("vio-type").value;
    const unitLabel = violatorType === "موظف" ? "يوم" : "جم";

    vioCart.forEach((item, i) => {
      total += item.appliedValue;
      adminNotes.push(item.appliedText);

      // عرض القيمة (لو أكبر من صفر بنكتبها، لو صفر بنكتب إجراء إداري)
      const valueDisplay =
        item.appliedValue > 0
          ? `${item.appliedValue} ${unitLabel}`
          : "إجراء إداري";

      const div = document.createElement("div");
      div.className = "ppe-cart-item";
      div.innerHTML = `
              <div style="flex-grow:1;">
                  <span style="font-weight:bold; display:block;">${item.desc}</span>
                  <small style="color:#666;">${item.appliedText}</small>
              </div>
              <span style="font-weight:bold; color:#C8102E; white-space:nowrap; margin:0 10px;">${valueDisplay}</span>
              <button type="button" class="btn-small btn-danger" onclick="remVioItem(${i})">X</button>
          `;
      vioListContainer.appendChild(div);
    });

    // عرض الإجمالي النهائي بالتمييز
    vioTotalDisplay.textContent = `${total} ${unitLabel}`;

    // تجميع النصوص للحفظ
    if (typeof vioAdminTextDisplay !== "undefined" && vioAdminTextDisplay) {
      vioAdminTextDisplay.value = adminNotes.join(" + ");
    }
  }
  window.remVioItem = (i) => {
    vioCart.splice(i, 1);
    updateVioCartUI();
  };

  // حفظ المخالفة
  if (ncrForm) {
    // نستخدم نفس الفورم الكبير
    // (تعديل) استمع للحدث داخل الـ Listener الموجود أصلاً في قسم NCR
    // بما أنهم في فورم واحد، سنعدل دالة الـ submit في قسم NCR
  }

  // Events
  if (vioProject) {
    vioProject.addEventListener("change", () => {
      document.getElementById("vio-emp-name-display").value = "";
      document.getElementById("vio-emp-id-hidden").value = "";
    });
  }
  if (vioType) vioType.addEventListener("change", toggleVioType);

  // =================================================================
  // --- (جديد) بحث NCR والمخالفات ---
  // =================================================================
  async function searchNcrViolations() {
    monNcrVioTable.innerHTML = "جاري البحث...";
    const filters = {
      project: monNcrVioProject.value,
      fromDate: monNcrVioFrom.value,
      toDate: monNcrVioTo.value,
    };

    try {
      const r = await callApi("searchNcrViolations", {
        filters: filters,
        userInfo: currentUser,
      });
      renderNcrVioTable(r.data);
    } catch (e) {
      monNcrVioTable.innerHTML = `<p class="error-message">${e.message}</p>`;
    }
  }

  function renderNcrVioTable(data) {
    if (!data || data.length === 0) {
      monNcrVioTable.innerHTML =
        '<p style="text-align:center; padding:20px;">لا توجد نتائج.</p>';
      return;
    }

    let html = `<table class="results-table">
          <thead>
              <tr>
                  <th>النوع</th>
                  <th>الكود</th>
                  <th>التاريخ</th>
                  <th>المشروع</th>
                  <th>المصدر</th> 
                  <th style="width:30%;">الوصف</th>
                  <th>إجراء / طباعة</th>
              </tr>
          </thead>
          <tbody>`;

    data.forEach((row) => {
      const isNCR = row.type === "NCR";
      const typeBadge = isNCR
        ? '<span class="badge bg-warning" style="color:#856404; background:#fff3cd;">NCR</span>'
        : '<span class="badge bg-danger" style="color:#fff; background:#dc3545;">Violation</span>';

      let dateDisplay = row.date;
      try {
        const d = new Date(row.date);
        dateDisplay = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      } catch (e) {}

      // تحديد الزر المناسب (لو NCR هيجيب إغلاق أو حالته، لو مخالفة هيجيب زرار طباعة PDF)
      let actionCell = `<span class="badge ${row.status === "Open" ? "bg-danger" : "bg-success"}">${row.status}</span>`;
      if (!isNCR) {
        actionCell = `<button class="btn-small btn-secondary" style="background:#C8102E; border:none;" onclick="window.printViolationPDF('${row.id}')">
                              <i class="fas fa-file-pdf"></i> استخراج التقرير
                            </button>`;
      }

      html += `<tr>
              <td>${typeBadge}</td>
              <td style="font-weight:bold;">${row.id}</td>
              <td style="white-space:nowrap;">${dateDisplay}</td>
              <td>${row.project}</td>
              <td style="color:#0056b3; font-weight:600;">${row.issuer || "-"}</td> 
              <td class="desc-cell">${row.desc}</td>
              <td style="text-align:center;">${actionCell}</td>
          </tr>`;
    });
    html += `</tbody></table>`;
    monNcrVioTable.innerHTML = html;
  }

  if (monNcrVioBtn) monNcrVioBtn.addEventListener("click", searchNcrViolations);

  // =================================================================
  // --- (معدل) حدة المقاولين والرفع (Contractors Upload) ---
  // =================================================================

  const contForm = document.getElementById("contractor-form");
  const contDate = document.getElementById("cont-date");
  const contTime = document.getElementById("cont-time");
  const contIssuer = document.getElementById("cont-issuer");
  const contProject = document.getElementById("cont-project");
  const contContractor = document.getElementById("cont-contractor"); // (جديد)
  const contFile = document.getElementById("cont-file");
  const fileNameDisplay = document.getElementById("file-name-display");
  const contSaveBtn = document.getElementById("cont-save-btn");
  const contSaveMsg = document.getElementById("cont-save-msg");

  function initContractorPage() {
    const now = new Date();
    //
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, "0");
    const day = String(now.getDate()).padStart(2, "0");
    if (contDate) contDate.value = `${year}-${month}-${day}`;

    const hours = now.getHours();
    const minutes = String(now.getMinutes()).padStart(2, "0");
    const ampm = hours >= 12 ? "PM" : "AM";
    const strHours = String(hours % 12 || 12).padStart(2, "0");
    if (contTime) contTime.value = `${strHours}:${minutes} ${ampm}`;

    if (contIssuer) contIssuer.value = currentUser.username;

    // تعبئة المشاريع
    if (contProject && contProject.options.length <= 1) {
      if (typeof ppeLocations !== "undefined" && ppeLocations.length > 0) {
        const userProj = (currentUser.projects || "").toString();
        const acc =
          userProj === "ALL"
            ? ppeLocations
            : ppeLocations.filter((p) => userProj.includes(p));
        fillSelect(contProject, acc);
      } else {
        callApi("getInventoryInitData", { userInfo: currentUser }).then((r) => {
          if (r.status === "success") fillSelect(contProject, r.locations);
        });
      }
    }

    // تصفير قائمة المقاول
    if (contContractor) {
      contContractor.innerHTML =
        '<option value="">-- اختر المشروع أولاً --</option>';
      contContractor.disabled = true;
    }
  }

  // (جديد) دالة جلب امقاولين ند تغيير اiمشروع
  async function updateContUploadContractors() {
    const proj = contProject.value;
    if (!proj) return;

    contContractor.innerHTML = "<option>جاري التحميل...</option>";
    contContractor.disabled = true;

    try {
      // نستخدم نفس الدالة الموجودة في السيرفر
      const r = await callApi("getContractorsForProject", {
        projectName: proj,
      });
      if (r.contractors && r.contractors.length > 0) {
        fillSelect(contContractor, r.contractors);
        contContractor.disabled = false;
      } else {
        contContractor.innerHTML = '<option value="">لا يوجد مقاولين</option>';
      }
    } catch (e) {
      contContractor.innerHTML = "<option>خطأ</option>";
    }
  }

  // عر  اسم الملف
  if (contFile) {
    contFile.addEventListener("change", function () {
      if (this.files && this.files[0]) {
        fileNameDisplay.textContent = this.files[0].name;
        fileNameDisplay.style.color = "#28a745";
      } else {
        fileNameDisplay.textContent = "لم يتم اختيار ملف";
        fileNameDisplay.style.color = "#555";
      }
    });
  }

  // الحفظ
  if (contForm) {
    contForm.addEventListener("submit", async (e) => {
      e.preventDefault();

      const file = contFile.files[0];
      if (!contProject.value) {
        alert("اختر المشروع");
        return;
      }
      if (!contContractor.value) {
        alert("اختر المقاول");
        return;
      }
      if (!file) {
        alert("الرجاء اختيار ملف.");
        return;
      }
      if (file.size > 5 * 1024 * 1024) {
        alert("حجم الملف كبير جداً (الحد الأقصى 5 ميجا).");
        return;
      }

      contSaveBtn.disabled = true;
      contSaveBtn.innerHTML =
        '<i class="fas fa-spinner fa-spin"></i> جاري الرفع...';

      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = async function () {
        try {
          const base64Data = reader.result.split(",")[1];

          const data = {
            project: contProject.value,
            contractor: contContractor.value, // (جديد) إرسال اسم المقاول
            fileName: file.name,
            mimeType: file.type,
            fileData: base64Data,
          };

          const r = await callApi("saveContractorUpload", {
            data: data,
            userInfo: currentUser,
          });
          showMessage(contSaveMsg, r.message, true);
          contForm.reset();
          fileNameDisplay.textContent = "لم يتم اختيار ملف";
          initContractorPage(); // إعادة تهيئة
        } catch (err) {
          alert("خطأ في الرفع: " + err.message);
        } finally {
          contSaveBtn.disabled = false;
          contSaveBtn.innerHTML = '<i class="fas fa-save"></i> حفظ ورفع الملف';
        }
      };
      reader.onerror = function (error) {
        alert("خطأ في قراءة الملف: " + error);
        contSaveBtn.disabled = false;
      };
    });
  }

  // (جديد) ربط حدث غيير المشروع
  if (contProject) {
    contProject.addEventListener("change", updateContUploadContractors);
  }

  // =================================================================
  // (app.js) منطق صفحة تحليلات المقاولين
  // =================================================================

  // Selectors
  const anaProject = document.getElementById("ana-project");
  const anaContractor = document.getElementById("ana-contractor");
  const anaMonth = document.getElementById("ana-month");
  const anaCumulative = document.getElementById("ana-cumulative");
  const anaSortKpi = document.getElementById("ana-sort-kpi");
  const anaMergeProj = document.getElementById("ana-merge-proj");
  const anaSearchBtn = document.getElementById("ana-search-btn");
  const anaResultsContainer = document.getElementById("ana-results-container");
  const anaPrintBtn = document.getElementById("ana-print-btn");

  // =================================================================
  // (app.js) إصلاح القائمة المنسدAة مشاريع + رسم الجدول
  // =================================================================

  async function initContractorAnalyticsPage() {
    console.log("Analytics Page Init...");

    // 1. ضبط الشهر احالي
    if (anaMonth && !anaMonth.value) {
      const d = new Date();
      anaMonth.value = `${d.getFullYear()}-${(d.getMonth() + 1).toString().padStart(2, "0")}`;
    }

    // 2. تعبئة قائمة المشاريع (إصلاح المشكلة)
    // نتأكد إن القائمة لسه فاضية (فيها خيار واحد بس)
    if (anaProject && anaProject.options.length <= 1) {
      anaProject.innerHTML =
        '<option value="ALL_ACCESSIBLE">كل المشاريع</option>';

      // محاولة استخدام البيانات المحلة سبقاً
      let projectsSource = [];
      if (
        initialData &&
        initialData.projects &&
        initialData.projects.length > 0
      ) {
        projectsSource = initialData.projects;
      } else if (
        typeof ppeLocations !== "undefined" &&
        ppeLocations.length > 0
      ) {
        // لو initialData مش موجودة، نجرب ppeLocations
        projectsSource = ppeLocations;
      } else {
        // لو مفيش حاجة خالص، نطلب البيانات من السيرفر
        try {
          const r = await callApi("getInventoryInitData", {
            userInfo: currentUser,
          });
          if (r.status === "success") {
            projectsSource = r.locations;
            // تحديث المتغيرات العامة بالمرة
            ppeLocations = r.locations;
            initialData = { projects: r.locations };
          }
        } catch (e) {
          console.error("Failed to load projects for analytics:", e);
        }
      }

      // الملء الفعلي
      if (projectsSource.length > 0) {
        projectsSource.forEach((p) => anaProject.add(new Option(p, p)));
      }
    }
  }

  // جلب المقاولين عند تغيير المشروع
  async function updateAnaContractors() {
    const proj = anaProject.value;
    anaContractor.innerHTML = '<option value="ALL">جاري التحميل...</option>';

    if (proj === "ALL_ACCESSIBLE") {
      anaContractor.innerHTML = '<option value="ALL">كل المقاولين</option>';
      return;
    }

    try {
      const r = await callApi("getContractorsForProject", {
        projectName: proj,
      });
      anaContractor.innerHTML = '<option value="ALL">كل المقاولين</option>';
      if (r.contractors) {
        r.contractors.forEach((c) => anaContractor.add(new Option(c, c)));
      }
    } catch (e) {
      anaContractor.innerHTML = '<option value="ALL">خطأ في التحميل</option>';
    }
  }

  // تنفيذ البحث
  async function performAnaSearch() {
    anaResultsContainer.innerHTML =
      '<div class="loader-small">جاري حساب الإحصائيات...</div>';

    const filters = {
      project: anaProject.value,
      contractor: anaContractor.value,
      month: anaMonth.value,
      isCumulative: anaCumulative.checked,
      sortKpi: anaSortKpi.checked,
      mergeProjects: anaMergeProj.checked,
    };

    try {
      const r = await callApi("getContractorAnalytics", { filters: filters });
      renderAnalyticsTable(r.data);
    } catch (e) {
      anaResultsContainer.innerHTML = `<p class="error-message">${e.message}</p>`;
    }
  }

  // رسم الجدوr (V4: PPE Details with Badges)
  function renderAnalyticsTable(data) {
    if (!data || data.length === 0) {
      anaResultsContainer.innerHTML =
        '<p style="text-align:center;">لا توجد بيانات لهذه الفترة.</p>';
      return;
    }

    const isKpiView = document.getElementById("ana-sort-kpi").checked;
    let html = "";

    // ======================================================
    // الوضع 1: عرض مختصر (KPI View)
    // ======================================================
    if (isKpiView) {
      html = `
        <table class="results-table" id="analytics-table">
          <thead>
              <tr>
                  <th style="background:#333; color:#fff; width:50px;">#</th>
                  <th>المقاول</th>
                  <th>المشروع</th>
                  <th>التقييم (KPI)</th>
              </tr>
          </thead>
          <tbody>`;

      data.forEach((row, index) => {
        let scoreVal = parseFloat(row.kpi_score).toFixed(1);
        let kpiClass = "bg-secondary";
        let scoreText = "غير مقيم";

        if (row.has_eval) {
          if (row.kpi_score < 70) kpiClass = "bg-danger";
          else if (row.kpi_score < 90) kpiClass = "bg-warning";
          else kpiClass = "bg-success";
          scoreText = `${scoreVal}%`;
        } else {
          scoreText = `0% <small>(غير مقيم)</small>`;
        }

        let rankIcon = `#${index + 1}`;
        if (index === 0 && row.kpi_score > 0) rankIcon = "🥇";
        if (index === 1 && row.kpi_score > 0) rankIcon = "🥈";
        if (index === 2 && row.kpi_score > 0) rankIcon = "🥉";

        html += `
              <tr>
                  <td style="text-align:center; font-weight:bold;">${rankIcon}</td>
                  <td style="font-weight:bold;">${row.contractor}</td>
                  <td>${row.project}</td>
                  <td style="text-align:center;">
                      <span class="badge ${kpiClass}" style="font-size:1em; padding:6px 10px;">
                          ${scoreText}
                      </span>
                  </td>
              </tr>`;
      });
      html += `</tbody></table>`;
    }
    // ======================================================
    // الوضع 2: العرض التفصيلي (Full View - with detailed PPE)
    // ======================================================
    else {
      html = `
        <table class="results-table" id="analytics-table" style="font-size:0.85rem;">
          <thead>
              <tr>
                  <th class="col-0">المقاول</th>
                  <th class="col-1">المشروع</th>
                  <th class="col-2">تصاريح</th>
                  <th class="col-3">تدريب</th>
                  <th class="col-4">Induction</th>
                  <th class="col-5">ملاحظات</th>
                  <th class="col-6">Hazards</th>
                  <th class="col-7" style="min-width:180px;">مهمات (PPE)</th>
                  <th class="col-8">مخالفات</th>
                  <th class="col-9">NCR</th>
                  <th class="col-10">KPI %</th>
                  <th class="col-11 no-print">ملف</th>
              </tr>
          </thead>
          <tbody>`;

      data.forEach((row) => {
        let scoreVal = parseFloat(row.kpi_score).toFixed(1);
        let kpiClass = "bg-secondary";
        let scoreText = "0%";

        if (row.has_eval) {
          if (row.kpi_score < 70) kpiClass = "bg-danger";
          else if (row.kpi_score < 90) kpiClass = "bg-warning";
          else kpiClass = "bg-success";
          scoreText = `${scoreVal}%`;
        }

        // عرض تفاصيل المهمات بشكل أنيق (Badges)
        let ppeDisplay = "0";
        if (row.ppe_details_text && row.ppe_details_text !== "0") {
          // الفاصل هو " | "
          const items = row.ppe_details_text.split(" | ");
          ppeDisplay = items
            .map((item) => {
              const parts = item.split(": ");
              // parts[0] = اسم المهمة، parts[1] = الكمية
              return `<div style="display:flex; justify-content:space-between; border-bottom:1px solid #eee; padding:2px 0;">
                                <span>${parts[0]}</span>
                                <span style="font-weight:bold; color:#0056b3;">${parts[1]}</span>
                            </div>`;
            })
            .join("");
        }

        html += `
              <tr>
                  <td class="col-0" style="font-weight:bold;">${row.contractor}</td>
                  <td class="col-1">${row.project}</td>
                  <td class="col-2" style="text-align:center;">${row.permits}</td>
                  <td class="col-3" style="text-align:center;">${row.training_regular}</td>
                  <td class="col-4" style="text-align:center;">${row.training_induction}</td>
                  <td class="col-5" style="text-align:center;">${row.observations}</td>
                  <td class="col-6" style="text-align:center;">${row.hazards}</td>

                  <td class="col-7">${ppeDisplay}</td>

                  <td class="col-8" style="text-align:center; color:${row.violations > 0 ? "red" : "inherit"}; font-weight:${row.violations > 0 ? "bold" : "normal"};">${row.violations}</td>
                  <td class="col-9" style="text-align:center; color:${row.ncr > 0 ? "red" : "inherit"}; font-weight:${row.ncr > 0 ? "bold" : "normal"};">${row.ncr}</td>

                  <td class="col-10" style="text-align:center;">
                      <span class="badge ${kpiClass}">
                          ${scoreText}
                      </span>
                  </td>

                  <td class="col-11 no-print">
                      ${row.req_url ? `<a href="${row.req_url}" target="_blank" class="btn-small btn-secondary"><i class="fas fa-file-pdf"></i></a>` : "-"}
                  </td>
              </tr>`;
      });
      html += `</tbody></table>`;
    }

    anaResultsContainer.innerHTML = html;
  }

  // دالة الطباعة (PDF)
  function handlePrintPDF() {
    // 1. معرفة الeعمدة المختارة
    const checkboxes = document.querySelectorAll(
      '.columns-selector input[type="checkbox"]',
    );

    // 2. إخفاء الأعمدة غير المختارة
    checkboxes.forEach((chk) => {
      const colClass = `col-${chk.dataset.col}`;
      const cells = document.querySelectorAll(`.${colClass}`);
      cells.forEach((cell) => {
        if (chk.checked)
          cell.style.display = ""; // إظهار
        else cell.style.display = "none"; // إخفاء
      });
    });

    // 3. تحديث تاريخ الطباعة
    const printDateEl = document.getElementById("print-date-display");
    if (printDateEl) {
      printDateEl.textContent = `تقرير شهر: ${anaMonth.value} | تم الاستخراج في: ${new Date().toLocaleString("ar-EG")}`;
    }

    // 4. أمر الطباعة
    window.print();

    // 5. (اختياري) إعادة إظهار كل الأعمدة بعد لطباعة (عشان لو اليوزر كنسل متب الصفحة بايظة)
    // ممكن نعمها بـ setTimeout عشان تلحق تظهر  الطباعة الأول
    setTimeout(() => {
      checkboxes.forEach((chk) => {
        const colClass = `col-${chk.dataset.col}`;
        document
          .querySelectorAll(`.${colClass}`)
          .forEach((c) => (c.style.display = ""));
      });
    }, 1000);
  }

  // Events
  if (anaProject) anaProject.addEventListener("change", updateAnaContractors);
  if (anaSearchBtn) anaSearchBtn.addEventListener("click", performAnaSearch);
  if (anaPrintBtn) anaPrintBtn.addEventListener("click", handlePrintPDF);

  // =================================================================
  // --- منطق تقارير الموظفين (Employee Reports) ---
  // =================================================================

  const empSearchInput = document.getElementById("emp-search-input");
  const empSearchResults = document.getElementById("emp-search-results");
  const empReportContainer = document.getElementById("emp-report-container");
  const empPrintBtn = document.getElementById("emp-print-btn");

  let allEmployeesCache = []; // لتخزين ا محلياً

  // دالة التهيئة (تستدعى من showSection)
  function initEmployeeReports() {
    // تحميل القائمة ل مش موجودة
    if (allEmployeesCache.length === 0) {
      callApi("getAllEmployeesForSearch", {}).then((r) => {
        if (r.status === "success") allEmployeesCache = r.list;
      });
    }
    // تصفي البحث
    if (empSearchInput) empSearchInput.value = "";
    if (empReportContainer) empReportContainer.style.display = "none";
    if (empPrintBtn) empPrintBtn.style.display = "none";
  }

  // حدث البحث (Live Search)
  if (empSearchInput) {
    empSearchInput.addEventListener("input", function () {
      const val = this.value.toLowerCase().trim();
      empSearchResults.innerHTML = "";

      if (val.length < 1) {
        empSearchResults.style.display = "none";
        return;
      }

      const filtered = allEmployeesCache.filter(
        (e) =>
          (e.name && e.name.toLowerCase().includes(val)) ||
          (e.id && String(e.id).includes(val)),
      );

      if (filtered.length > 0) {
        empSearchResults.style.display = "block";
        filtered.forEach((e) => {
          const div = document.createElement("div");
          div.className = "search-item";
          div.innerHTML = `<strong>${e.name}</strong> <small>(${e.project}) - ID: ${e.id}</small>`;
          div.addEventListener("click", () => {
            empSearchInput.value = e.name;
            empSearchResults.style.display = "none";
            loadEmployeeReport(e.id);
          });
          empSearchResults.appendChild(div);
        });
      } else {
        empSearchResults.style.display = "none";
      }
    });
  }

  // دالة تحميل التقرير
  async function loadEmployeeReport(empId) {
    showLoader("جاري جلب ملف الموظف...");
    try {
      const r = await callApi("getEmployeeFullReport", { empId: empId });
      if (r.status === "success") {
        renderEmployeeData(r);
      } else {
        alert(r.message);
      }
    } catch (e) {
      alert("خطأ: " + e.message);
    } finally {
      hideLoader();
    }
  }

function renderEmployeeData(data) {
    const info = data.info;

    // 1. البيانات الأساسية
    document.getElementById("r-emp-name").textContent = info.name;
    document.getElementById("r-emp-id").textContent = info.id;
    document.getElementById("r-emp-job").textContent = info.job;
    document.getElementById("r-emp-dept").textContent = info.dept;
    document.getElementById("r-emp-type").textContent = info.type;
    document.getElementById("r-emp-proj").textContent = info.proj;
    document.getElementById("r-emp-join").textContent = info.join;

    // 2. KPI
    const kpiVal = parseFloat(data.kpi);
    const kpiEl = document.getElementById("r-emp-kpi-val");
    const kpiCircle = document.getElementById("r-emp-kpi-circle");
    kpiEl.textContent = kpiVal + "%";

    if (kpiVal >= 90) kpiCircle.style.borderColor = "#28a745";
    else if (kpiVal >= 70) kpiCircle.style.borderColor = "#ffc107";
    else kpiCircle.style.borderColor = "#dc3545";

    // 3. الجداول الحالية
    drawSimpleTable("r-training-table", ["التاريخ", "الموضوع", "المشروع"], data.training, ["date", "topic", "project"]);
    drawSimpleTable("r-ppe-table", ["التاريخ", "الصنف", "الكمية", "المشروع"], data.ppe, ["date", "item", "qty", "project"]);
    drawSimpleTable("r-violations-table", ["التاريخ", "الوصف", "الجزاء", "المشروع"], data.violations, ["date", "desc", "penalty", "project"]);

    // إظهار المحتوى
    empReportContainer.style.display = "block";
    empPrintBtn.style.display = "block";

    // 4. تشغيل لوحة متابعة البنود الشهرية الآلية (من 15 إلى 15)
    window._currentViewingEmpId = info.id;
    if (typeof window.loadEmployeeAutoKpi === "function") {
      window.loadEmployeeAutoKpi(info.id);
    }
  }

  function drawSimpleTable(containerId, headers, data, keys) {
    const cont = document.getElementById(containerId);
    if (data.length === 0) {
      cont.innerHTML = `<p style="color:#777; text-align:center; padding:10px;">لا توجد بيانات.</p>`;
      return;
    }
    let html = `<table class="results-table" style="width:100%"><thead><tr>`;
    headers.forEach((h) => (html += `<th>${h}</th>`));
    html += `</tr></thead><tbody>`;

    data.forEach((row) => {
      html += `<tr>`;
      keys.forEach((k) => (html += `<td>${row[k] || "-"}</td>`));
      html += `</tr>`;
    });
    html += `</tbody></table>`;
    cont.innerHTML = html;
  }

  // الطباعة
  if (empPrintBtn) {
    empPrintBtn.addEventListener("click", () => {
      // 1. تميع بيانات الموظف من العناصر الموجودة في الصفحة
      const empData = {
        name: document.getElementById("r-emp-name").textContent,
        id: document.getElementById("r-emp-id").textContent,
        job: document.getElementById("r-emp-job").textContent,
        dept: document.getElementById("r-emp-dept").textContent,
        proj: document.getElementById("r-emp-proj").textContent,
        join: document.getElementById("r-emp-join").textContent,
        kpi: document.getElementById("r-emp-kpi-val").textContent,
      };

      // 2. بناء محتوى الجداول بشكل منظم للـ PDF
      const tablesHtml = `
              <div class="section-title"><i class="fas fa-chalkboard-teacher"></i> سجل التدريب</div>
              ${document.getElementById("r-training-table").innerHTML}

              <div class="section-title"><i class="fas fa-hard-hat"></i> سجل العهدة والمهمات (PPE)</div>
              ${document.getElementById("r-ppe-table").innerHTML}

              <div class="section-title"><i class="fas fa-exclamation-triangle"></i> سجل المخالفات والجزاءات</div>
              ${document.getElementById("r-violations-table").innerHTML}
          `;

      // 3. استدعاء الدالة المخصصة الجديدة
      window.generateEmployeeProfilePDF(empData, tablesHtml);
    });
  }

  // (مهم) أضف استدعاء initEmployeeReports في دالة showSection
  // ابحث عن showSection وعدل الشرط:
  // if (sectionId === "EmployeeReports") initEmployeeReports();
  // =================================================================
  // --- (جديد)دة  ومتابعة الحوادث (Accident Module) ---
  // =================================================================

  // Selectors
  const accForm = document.getElementById("accident-form");
  const accReporter = document.getElementById("acc-reporter");
  const accDate = document.getElementById("acc-date");
  const accTime = document.getElementById("acc-time");
  const accProject = document.getElementById("acc-project");
  const accClass = document.getElementById("acc-class");
  const accInjuriesGroup = document.getElementById("acc-injuries-count-group");
  const accInjuriesCount = document.getElementById("acc-injuries-count");
  // Text Areas
  const accRoutine = document.getElementById("acc-routine");
  const accWhatHappened = document.getElementById("acc-what-happened");
  const accNotification = document.getElementById("acc-notification");
  const accDamageDesc = document.getElementById("acc-damage-desc");
  // Victim Selectors
  const accVicType = document.getElementById("acc-vic-type");
  const accVicEmpSelect = document.getElementById("acc-vic-emp-select");
  const accVicEmpAll = document.getElementById("acc-vic-emp-all");
  const accVicContSelect = document.getElementById("acc-vic-cont-select");
  const accVicNid = document.getElementById("acc-vic-nid");
  const accVicContName = document.getElementById("acc-vic-cont-name");
  const accVicVisNid = document.getElementById("acc-vic-vis-nid");
  const accVicVisName = document.getElementById("acc-vic-vis-name");
  // Lists Containers
  const accInvolvedList = document.getElementById("acc-involved-list");
  const accWitnessList = document.getElementById("acc-witness-list");
  const accDirectList = document.getElementById("acc-direct-list");
  const accIndirectList = document.getElementById("acc-indirect-list");
  const accRootList = document.getElementById("acc-root-list");
  const accImmList = document.getElementById("acc-imm-list");
  const accShortList = document.getElementById("acc-short-list");
  const accLongList = document.getElementById("acc-long-list");
  const accPlanBody = document.getElementById("acc-plan-body");

  // Modal Selectors
  const personModal = document.getElementById("person-modal");
  const modalType = document.getElementById("modal-type");
  const modalEmpSelect = document.getElementById("modal-emp-select");
  const modalEmpAll = document.getElementById("modal-emp-all");
  const modalContSelect = document.getElementById("modal-cont-select");
  const modalNid = document.getElementById("modal-nid");
  const modalContName = document.getElementById("modal-cont-name");
  const modalVisNid = document.getElementById("modal-vis-nid");
  const modalVisName = document.getElementById("modal-vis-name");

  // Data
  let accInvolvedData = [];
  let accWitnessData = [];
  let accActionPlanData = [];
  let currentModalContext = ""; // 'involved' or 'witness'

  // --- 1. التهيئة (Init) ---
  async function initAccidentPage() {
    console.log("Accident Page Init...");

    // ضبط الوقت والتاريخ والمبلغ
    const now = new Date();
    if (accDate) accDate.value = now.toLocaleDateString("en-CA");

    // ضبط الوقت (HH:MM)
    const hh = String(now.getHours()).padStart(2, "0");
    const mm = String(now.getMinutes()).padStart(2, "0");
    if (accTime) accTime.value = `${hh}:${mm}`;

    if (accReporter && currentUser) accReporter.value = currentUser.username;

    // تحميل المشاريع
    if (accProject && accProject.options.length <= 1) {
      if (typeof ppeLocations !== "undefined" && ppeLocations.length > 0) {
        // استخدام الكاش الموجود
        const userProj = (currentUser.projects || "").toString();
        const acc =
          userProj === "ALL"
            ? ppeLocations
            : ppeLocations.filter((p) => userProj.includes(p));
        fillSelect(accProject, acc);
      } else {
        // طلب جديد
        try {
          const r = await callApi("getInventoryInitData", {
            userInfo: currentUser,
          });
          if (r.status === "success") {
            ppeLocations = r.locations;
            ppeEmployees = r.employees;
            ppeContractors = r.contractors;
            const userProj = (currentUser.projects || "").toString();
            const acc =
              userProj === "ALL"
                ? r.locations
                : r.locations.filter((p) => userProj.includes(p));
            fillSelect(accProject, acc);
          }
        } catch (e) {
          console.error(e);
        }
      }
    }

    // تصفير القوائم
    accInvolvedData = [];
    accWitnessData = [];
    accActionPlanData = [];
    renderSimplePersonList("acc-involved-list", []);
    renderSimplePersonList("acc-witness-list", []);
    renderActionPlan();

    // تصفير قوائم النصوص
    document
      .querySelectorAll(".simple-list")
      .forEach((ul) => (ul.innerHTML = ""));
    toggleInjuryCount();
  }

  // --- 2. تحميل بيانت المشروع (للمقاولين والموظفين) ---
  window.loadProjectDataForAccident = async function () {
    const proj = accProject.value;
    if (!proj) return;

    // تحدث قائمة الموظفين (للضحية)
    updateAccEmployeeSelect(accVicEmpSelect, accVicEmpAll.checked, proj);

    // تحديث قائمة المقاولين (للضحية)
    accVicContSelect.innerHTML = "<option>جاري التحميل...</option>";
    try {
      const r = await callApi("getContractorsForProject", {
        projectName: proj,
      });
      if (r.contractors) {
        fillSelect(accVicContSelect, r.contractors);
        fillSelect(modalContSelect, r.contractors); // نملأ المودال بالمرة
      }
    } catch (e) {
      accVicContSelect.innerHTML = "<option>خطأ</option>";
    }
  };

  // دالة تحديث قائمة الموظفين (عامة)
  function updateAccEmployeeSelect(selectEl, showAll, projName) {
    selectEl.innerHTML = '<option value="">-- اختر --</option>';
    if (typeof ppeEmployees === "undefined") return;

    const list = showAll
      ? ppeEmployees
      : ppeEmployees.filter((e) => e.project === projName);

    list.forEach((e) => {
      const opt = new Option(`${e.name} (${showAll ? e.project : ""})`, e.name); // Value is Name
      opt.dataset.id = e.id;
      opt.dataset.company = "السويدي";
      selectEl.add(opt);
    });
  }

  window.toggleInjuryCount = function () {
    const val = accClass.value;
    const victimSection = document.getElementById("acc-victim-section");
    const injuriesInput = document.getElementById("acc-injuries-count"); // الحقل المسبب للمشكلة

    if (
      val === "Property Damage" ||
      val === "Nearmiss" ||
      val === "Environmental Incident"
    ) {
      // 1. إخفاء الحقل وتصفير القيمة
      accInjuriesGroup.style.display = "none";
      injuriesInput.value = "0";

      // 2. الحل الجذري: إزالة قيود التحقق عند الإخفاء لمنع تعليق الحفظ
      injuriesInput.removeAttribute("required");
      injuriesInput.setAttribute("min", "0"); // تغيير الحد الأدنى لـ 0 مؤقتاً

      if (victimSection) victimSection.style.display = "none";
    } else {
      // 1. إظهار الحقل وضبط القيمة الافتراضية لـ 1
      accInjuriesGroup.style.display = "block";
      if (injuriesInput.value == "0" || injuriesInput.value == "") {
        injuriesInput.value = "1";
      }

      // 2. إعادة قيود التحقق عند الإظهار
      injuriesInput.setAttribute("required", "required");
      injuriesInput.setAttribute("min", "1");

      if (victimSection) victimSection.style.display = "block";
    }
  };

  window.updatePersonInputs = function (prefix) {
    const typeEl = document.getElementById(`${prefix}-type`);
    const type = typeEl.value;

    document.getElementById(`${prefix}-emp-group`).style.display =
      type === "Employee" ? "block" : "none";
    document.getElementById(`${prefix}-cont-group`).style.display =
      type === "Contractor" ? "block" : "none";
    document.getElementById(`${prefix}-vis-group`).style.display =
      type === "Visitor" || type === "Public" ? "block" : "none";

    // لو اخترنا موظف، نحدث القائمة فوراً
    if (type === "Employee") {
      const isModal = prefix === "modal";
      const proj = accProject.value;
      const selectEl = document.getElementById(`${prefix}-emp-select`);
      const checkEl = document.getElementById(`${prefix}-emp-all`);
      updateAccEmployeeSelect(selectEl, checkEl.checked, proj);
    }
  };

  window.toggleAllEmployees = function (prefix) {
    const proj = accProject.value;
    const selectEl = document.getElementById(`${prefix}-emp-select`);
    const checkEl = document.getElementById(`${prefix}-emp-all`);
    updateAccEmployeeSelect(selectEl, checkEl.checked, proj);
  };

  // --- 4. البحث عن مقاول ---
  window.searchPersonByNID = async function (prefix) {
    const nidEl = document.getElementById(`${prefix}-nid`);
    const nameEl = document.getElementById(`${prefix}-cont-name`);
    const compEl = document.getElementById(`${prefix}-cont-select`); // Select element

    if (!nidEl.value) {
      alert("أدخل الرقم القومي");
      return;
    }

    nameEl.value = "جاري البحث...";
    nameEl.readOnly = true;

    try {
      const r = await callApi("getRecipientByNID", { nationalId: nidEl.value });
      if (r.status === "found") {
        nameEl.value = r.name;
        compEl.value = r.contractor;
        nameEl.readOnly = true;
        alert("تم العثور عليه.");
      } else {
        nameEl.value = "";
        nameEl.placeholder = "اسم جديد... أدخله يدوياً";
        nameEl.readOnly = false;
        alert("غير مسجل، يرجى كتابة الاسم.");
      }
    } catch (e) {
      nameEl.value = "";
      nameEl.readOnly = false;
    }
  };

  // --- 5. Modal Logic (Add Person) ---
  window.openPersonModal = function (context) {
    currentModalContext = context;
    document.getElementById("person-modal-title").textContent =
      context === "involved" ? "إضافة شخص متداخل" : "إضافة شاهد";
    personModal.style.display = "block";

    // Reset Modal Fields
    modalType.value = "";
    updatePersonInputs("modal"); // Hide all inputs
    modalNid.value = "";
    modalContName.value = "";
    modalVisNid.value = "";
    modalVisName.value = "";
  };

  window.closePersonModal = function () {
    personModal.style.display = "none";
  };

  window.confirmAddPerson = function () {
    const type = modalType.value;
    if (!type) return;

    let p = { type: type, isNew: false };

    if (type === "Employee") {
      const sel = modalEmpSelect;
      p.name = sel.value;
      p.id = sel.options[sel.selectedIndex]?.dataset.id || "N/A";
      p.company = "السويدي";
    } else if (type === "Contractor") {
      p.company = modalContSelect.value;
      p.id = modalNid.value;
      p.name = modalContName.value;
      p.isNew = !modalContName.readOnly;
    } else {
      p.id = modalVisNid.value;
      p.name = modalVisName.value;
      p.company = "Visitor/Public";
      p.isNew = true;
    }

    if (!p.name) {
      alert("الاسم مطلوب");
      return;
    }

    if (currentModalContext === "involved") {
      accInvolvedData.push(p);
      renderSimplePersonList("acc-involved-list", accInvolvedData);
    } else {
      accWitnessData.push(p);
      renderSimplePersonList("acc-witness-list", accWitnessData);
    }
    closePersonModal();
  };

  function renderSimplePersonList(containerId, list) {
    const ul = document.getElementById(containerId);
    ul.innerHTML = "";

    // تحديد رسالة "فارغ" المناسبة بناءً على ID القائمة
    let emptyMsgId = "";
    if (containerId === "acc-involved-list") emptyMsgId = "involved-empty-msg";
    else if (containerId === "acc-witness-list")
      emptyMsgId = "witness-empty-msg";

    const emptyMsgEl = document.getElementById(emptyMsgId);

    if (list.length === 0) {
      if (emptyMsgEl) emptyMsgEl.style.display = "block"; // أظهر الرسالة
    } else {
      if (emptyMsgEl) emptyMsgEl.style.display = "none"; // أخفِ الرسا

      list.forEach((p, idx) => {
        const li = document.createElement("li");
        // تنسيق جميل للاسم والنوع والشركة
        li.innerHTML = `
                <div>
                    <span>${p.name}</span>
                    <br>
                    <small><i class="fas fa-id-badge"></i> ${p.type}</small> 
                    ${p.company ? `<small>| <i class="fas fa-building"></i> ${p.company}</small>` : ""}
                </div>
                <button type="button" class="btn-small btn-danger" onclick="removeAccPerson('${containerId}', ${idx})">
                    <i class="fas fa-trash"></i>
                </button>`;
        ul.appendChild(li);
      });
    }
  }
  window.removeAccPerson = function (containerId, idx) {
    if (containerId === "acc-involved-list") {
      accInvolvedData.splice(idx, 1);
      renderSimplePersonList(containerId, accInvolvedData);
    } else {
      accWitnessData.splice(idx, 1);
      renderSimplePersonList(containerId, accWitnessData);
    }
  };

  // --- 6. List Helper (Causes & Actions) ---
  window.addToList = function (inputId, listId) {
    const input = document.getElementById(inputId);
    const val = input.value.trim();
    if (!val) return;

    const ul = document.getElementById(listId);
    const li = document.createElement("li");
    li.innerHTML = `<span>${val}</span> <button type="button" class="btn-small btn-danger" onclick="this.parentElement.remove()">x</button>`;
    ul.appendChild(li);
    input.value = "";
  };

  // --- 7. Action Plan Table ---
  window.addActionPlanRow = function () {
    const act = document.getElementById("plan-action").value;
    const resp = document.getElementById("plan-resp").value;
    const date = document.getElementById("plan-date").value;

    if (!act || !resp) {
      alert("أكمل البيانات");
      return;
    }

    accActionPlanData.push({ action: act, resp: resp, date: date });
    renderActionPlan();

    document.getElementById("plan-action").value = "";
    document.getElementById("plan-resp").value = "";
    document.getElementById("plan-date").value = "";
  };

  function renderActionPlan() {
    accPlanBody.innerHTML = "";
    accActionPlanData.forEach((row, i) => {
      const tr = document.createElement("tr");
      tr.innerHTML = `<td>${row.action}</td><td>${row.resp}</td><td>${row.date}</td><td><button type="button" class="btn-small btn-danger" onclick="remAccPlan(${i})">x</button></td>`;
      accPlanBody.appendChild(tr);
    });
  }
  window.remAccPlan = function (i) {
    accActionPlanData.splice(i, 1);
    renderActionPlan();
  };

  // --- 8. Save Accident ---
  if (accForm) {
    accForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!confirm("هل أنت متأكد من حفظ التقرير؟")) return;

      // 1. تحديد نوع ال ادث أولاً لمعرفة هل نحتاج bيانات ضحية أم لا
      const classification = accClass.value;
      const noVictimTypes = [
        "Property Damage",
        "Environmental Incident",
        "Nearmiss",
      ];
      const isVictimRequired = !noVictimTypes.includes(classification);

      // تجميع القوائم النصية
      const getList = (id) =>
        Array.from(document.querySelectorAll(`#${id} li span`)).map(
          (el) => el.textContent,
        );

      // 2. تجميع بيانات الضحية (بشروط)
      let victim = {
        type: "N/A",
        name: "N/A",
        id: "N/A",
        company: "N/A",
        isNew: false,
      };

      if (isVictimRequired) {
        const vType = accVicType.value;
        victim.type = vType;

        if (vType === "Employee") {
          const sel = accVicEmpSelect;
          victim.name = sel.value;
          victim.id = sel.options[sel.selectedIndex]?.dataset.id || "";
          victim.company = "السويدي";
        } else if (vType === "Contractor") {
          victim.company = accVicContSelect.value;
          victim.id = accVicNid.value;
          victim.name = accVicContName.value;
          victim.isNew = !accVicContName.readOnly;
        } else if (vType === "Visitor") {
          victim.id = accVicVisNid.value;
          victim.name = accVicVisName.value;
          victim.company = "Visitor/Public";
          victim.isNew = true;
        }

        // تفعيل التنبيه فقط إذا كان نوع الحادث يتطلب ضحية
        if (!victim.name || victim.name === "N/A") {
          alert("بيانات الشخص المعني بالحادث (المصاب) ناقصة");
          return;
        }
      }

      // 3. بناء كائن البيانات النهائي
      const data = {
        date: accDate.value,
        time: accTime.value,
        project: accProject.value,
        classification: classification,
        injuriesCount: accInjuriesCount.value,
        routineActivity: accRoutine.value,
        whatHappened: accWhatHappened.value,
        notificationInfo: accNotification.value,
        injuriesDesc: accDamageDesc.value,
        victim: victim, // ستحتوي على N/A في الحوادث غير البشرية
        involved: accInvolvedData,
        witnesses: accWitnessData,
        directCauses: getList("acc-direct-list"),
        indirectCauses: getList("acc-indirect-list"),
        rootCauses: getList("acc-root-list"),
        immediateActions: getList("acc-imm-list"),
        shortTermActions: getList("acc-short-list"),
        longTermActions: getList("acc-long-list"),
        actionPlan: accActionPlanData,
      };

      const btn = accForm.querySelector('button[type="submit"]');
      btn.disabled = true;
      btn.textContent = "جاري الحفظ...";

      try {
        const r = await callApi("saveAccident", {
          accidentData: data,
          userInfo: currentUser,
        });
        alert(r.message);
        // Reset
        accForm.reset();
        initAccidentPage();
      } catch (err) {
        alert("خطأ: " + err.message);
      } finally {
        btn.disabled = false;
        btn.textContent = "حفظ التقرير";
      }
    });
  }

  // --- 9. Monitor Open Accidents ---
  window.loadUserOpenAccidents = async function () {
    const container = document.getElementById("open-accidents-list");
    if (!container) return;

    container.innerHTML = '<div class="loader-small">جاري التحميل...</div>';

    try {
      const r = await callApi("getUserOpenAccidents", {
        userInfo: currentUser,
      });
      if (r.status === "success" && r.accidents.length > 0) {
        let html = "";
        r.accidents.forEach((acc) => {
          html += `
                  <div class="permit-card" style="border-left: 5px solid #ff9800;">
                      <div class="permit-info">
                          <p><strong>المشروع:</strong> ${acc.project}</p>
                          <p><strong>التصنيف:</strong> ${acc.class}</p>
                          <p><strong>التاريخ:</strong> ${acc.date ? new Date(acc.date).toLocaleDateString("en-GB") : "-"}</p>
                          <p><strong>الوصف:</strong> ${acc.desc.substring(0, 60)}...</p>
                      </div>
                      <button class="btn-danger" onclick="closeAccidentPrompt('${acc.id}')">إغلاق الحادث</button>
                  </div>`;
        });
        container.innerHTML = html;
      } else {
        container.innerHTML = "<p>لا توجد حوادث مفتوحة.</p>";
      }
    } catch (e) {
      container.innerHTML = `<p class="error-message">${e.message}</p>`;
    }
  };

  window.closeAccidentPrompt = async function (id) {
    const note = prompt("ملاحظات الإغلاق (تم تنفيذ الخطة بالكامل):");
    if (note) {
      showLoader("جاري الإغلاق...");
      try {
        const r = await callApi("closeAccident", {
          accId: id,
          closingNote: note,
        });
        alert(r.message);
        loadUserOpenAccidents();
      } catch (e) {
        alert(e.message);
      } finally {
        hideLoader();
      }
    }
  };

  // =================================================================
  // --- (جديد) وحدة سجل الحوادث والطباعة (Monitor Accidents) ---
  // =================================================================

  const monAccProject = document.getElementById("mon-acc-project");
  const monAccFrom = document.getElementById("mon-acc-from");
  const monAccTo = document.getElementById("mon-acc-to");
  const monAccOpen = document.getElementById("mon-acc-open");
  const monAccBtn = document.getElementById("mon-acc-btn");
  const monAccResults = document.getElementById("mon-acc-results");
  const monAccPrintBtn = document.getElementById("mon-acc-print-btn");
  const accPrintDate = document.getElementById("acc-print-date");

  // 1. دالة التحميل الأولية (تعبئة المشاريع)
  function initMonitorAccidentsPage() {
    if (monAccProject && monAccProject.options.length <= 1) {
      populateMonitorDropdowns(monAccProject); // استخدام الدالة العامة الموجودة مسبقاً
    }
    monAccResults.innerHTML =
      '<p style="text-align:center; padding:20px; color:#666;">حدد معايير البحث...</p>';
    monAccPrintBtn.style.display = "none";
  }

  // 2. دالة البحث
  async function searchAccidents() {
    monAccResults.innerHTML = '<div class="loader-small">جاري البحث...</div>';
    monAccPrintBtn.style.display = "none";

    const filters = {
      project: monAccProject.value,
      fromDate: monAccFrom.value,
      toDate: monAccTo.value,
      openOnly: monAccOpen.checked,
    };

    try {
      // استدعاء الباك اند (اللي ضفناه في الخطوة السابقة)
      const r = await callApi("searchAccidents", {
        filters: filters,
        userInfo: currentUser,
      });
      renderAccidentTable(r.data);
    } catch (e) {
      monAccResults.innerHTML = `<p class="error-message">${e.message}</p>`;
    }
  }

  // 3. رسم الجدول (مع التشيك بوكس)
  function renderAccidentTable(data) {
    if (!data || data.length === 0) {
      monAccResults.innerHTML =
        '<p style="text-align:center;">لا توجد حوادث مطابقة.</p>';
      return;
    }

    let html = `
      <table class="results-table" id="acc-print-table">
        <thead>
            <tr>
                <th class="print-select-col" style="width:40px; text-align:center;">
                    <input type="checkbox" onchange="toggleAllAccidents(this)">
                </th>
                <th>الكود</th>
                <th>التاريخ</th>
                <th>المشروع</th>
                <th>التصنيف</th>
                <th>الوصف</th>
                <th>الحالة</th>
            </tr>
        </thead>
        <tbody>`;

    data.forEach((row) => {
      html += `
          <tr class="acc-row">
              <td class="print-select-col" style="text-align:center;">
                  <input type="checkbox" class="acc-print-check" checked> 
              </td>
              <td style="font-weight:bold;">${row.id}</td>
              <td style="white-space:nowrap;">${row.date}</td>
              <td>${row.project}</td>
              <td style="color:#C8102E; font-weight:600;">${row.classification}</td>
              <td class="desc-cell">${row.description}</td>
              <td>
                  <span class="badge ${row.status === "Open" ? "bg-danger" : "bg-success"}">
                    ${row.status}
                  </span>
              </td>
          </tr>`;
    });

    html += `</tbody></table>`;
    monAccResults.innerHTML = html;
    monAccPrintBtn.style.display = "block"; // إظهار زر الطباعة
  }

  // دالة تحديد الكل
  window.toggleAllAccidents = function (source) {
    const checkboxes = document.querySelectorAll(".acc-print-check");
    checkboxes.forEach((cb) => (cb.checked = source.checked));
  };

  // 4. منطق الطباعة الذكي
  function handlePrintSelectedAccidents() {
    const rows = document.querySelectorAll(".acc-row");
    let hasSelection = false;

    // أضف كلاس إخفاء للصفوف غير المحددة
    rows.forEach((row) => {
      const checkbox = row.querySelector(".acc-print-check");
      if (checkbox && !checkbox.checked) {
        row.classList.add("hide-on-print");
      } else {
        row.classList.remove("hide-on-print");
        hasSelection = true;
      }
    });

    if (!hasSelection) {
      alert("الرجاء تحديد حادث واحد على الأقل للطباعة.");
      return;
    }

    // تحديث تاريخ الطباعة في الهيدر
    if (accPrintDate) {
      accPrintDate.textContent = `تاريخ التقرير: ${new Date().toLocaleDateString("ar-EG")}`;
    }

    // طباعة
    window.print();

    // تنظيف (إزالة كلاس الإخفاء بعد الطباعة)
    // نستخدم timeout بسيط لضمان أن أمر الطباعة وصل للمتصفح
    setTimeout(() => {
      rows.forEach((row) => row.classList.remove("hide-on-print"));
    }, 1000);
  }

  // Events
  if (monAccBtn) monAccBtn.addEventListener("click", searchAccidents);
  if (monAccPrintBtn)
    monAccPrintBtn.addEventListener("click", handlePrintSelectedAccidents);

  // تهيئة الصفحة
  // --- تهيئة صفحة سجل التدريب ---
  window.initTrainingLogPage = function () {
    const filterSelect = document.getElementById("train-project-filter");
    if (filterSelect && initialData && initialData.projects) {
      fillSelect(filterSelect, initialData.projects);
    }
    document.getElementById("training-table-body").innerHTML =
      '<tr><td colspan="6" style="text-align:center; padding:20px;">حدد معايير البحث واضغط على زر بحث...</td></tr>';
  };

  // --- جلب السجلات ---
  window.fetchTrainingLogs = async function () {
    const startDate = document.getElementById("train-start-date").value;
    const endDate = document.getElementById("train-end-date").value;
    const project = document.getElementById("train-project-filter").value;

    // تصفير وإخفاء الإحصائيات قبل البحث الجديد
    const statsBox = document.getElementById("training-stats-summary");
    if (statsBox) statsBox.style.display = "none";

    showLoader("جاري جلب سجل التدريب...");
    try {
      const response = await callApi("getTrainingLogs", {
        startDate: startDate,
        endDate: endDate,
        filterProject: project || "all",
        userInfo: currentUser,
      });

      if (response.status === "success") {
        currentTrainingData = response.data.reverse();
        renderTrainingTable(response.data);

        // تشغيل الحساب فوراً بعد ظهور الجدو
        if (typeof window.calculateTrainingStats === "function") {
          window.calculateTrainingStats(response.data);
        }
      } else {
        alert("خطأ: " + response.message);
      }
    } catch (err) {
      alert(err.message);
    } finally {
      hideLoader();
    }
  };

  function renderTrainingTable(data) {
    const tbody = document.getElementById("training-table-body");
    tbody.innerHTML =
      data.length === 0
        ? "<tr><td colspan='6' style='text-align:center;'>لا توجد بيانات</td></tr>"
        : "";
    data.forEach((session, index) => {
      tbody.insertAdjacentHTML(
        "beforeend",
        `
        <tr>
          <td>${session.date}</td>
          <td>${session.project}</td>
          <td style="font-weight:bold; color:var(--primary-color)">${session.topic}</td>
          <td>${session.trainer}</td>
          <td style="text-align:center;"><span class="badge bg-danger">${session.attendees.length}</span></td>
          <td style="text-align:center;"><button class="btn-small btn-secondary" onclick="window.openAttendeesModal(${index})"><i class="fas fa-eye"></i></button></td>
        </tr>`,
      );
    });
  }

  // --- منطق المقاولين والـ Datalist ---
  // متغير عام لحفظ عمال المقاول المختار حالياً
  let currentContractorWorkers = [];
  let currentTrainingData = [];
  let trnAttendeesCart = [];
  // 1. تحميل العمال عند تغيير الشركة
  window.loadContractorWorkers = async function () {
    const contractorName = document.getElementById("trn-cont-company").value;
    const dataList = document.getElementById("trn-workers-list");
    const nameInput = document.getElementById("trn-cont-name");
    const nidInput = document.getElementById("trn-cont-nid");

    if (!contractorName) {
      dataList.innerHTML = "";
      return;
    }

    try {
      const response = await callApi("getContractorWorkers", {
        contractorName: contractorName,
      });
      if (response.status === "success") {
        currentContractorWorkers = response.workers; // حظ في المتغير العام

        // تحديث الـ Datalist
        dataList.innerHTML = response.workers
          .map((w) => `<option value="${w.name}">${w.id}</option>`)
          .join("");
        console.log(
          `تم تحميل ${response.workers.length} عامل لشركة ${contractorName}`,
        );

        nameInput.value = "";
        nidInput.value = "";
      }
    } catch (e) {
      console.error(e);
    }
  };

  // 2. الربط التلقائي بين الاسم والرقم القومي
  window.handleTrnNameInput = function () {
    const nameInput = document.getElementById("trn-cont-name");
    const nidInput = document.getElementById("trn-cont-nid");
    const nameVal = nameInput.value;

    // البحث في القائمة المحملة
    const worker = currentContractorWorkers.find((w) => w.name === nameVal);

    if (worker) {
      nidInput.value = worker.id;
      nidInput.readOnly = true;
      nidInput.style.backgroundColor = "#f0f0f0";
    } else {
      // لو بيكتب اسم جديد، نفتح خانة الرقم القومي
      nidInput.readOnly = false;
      nidInput.style.backgroundColor = "#fff";
    }
  };

  // --- التحكم في النافذة المنبثقة (المودال) ---
  window.openAttendeesModal = function (index) {
    const session = currentTrainingData[index];
    if (!session) return;
    document.getElementById("modal-session-title").innerText =
      `حضور: ${session.topic}`;
    document.getElementById("attendees-list-body").innerHTML = session.attendees
      .map(
        (p, i) => `
        <tr>
            <td>${i + 1}</td>
            <td style="font-weight:600">${p.name}</td>
            <td>${p.company}</td>
            <td><span class="badge">${p.type}</span></td>
        </tr>`,
      )
      .join("");
    document.getElementById("attendees-modal").style.display = "flex";
  };

  window.closeAttendeesModal = function () {
    document.getElementById("attendees-modal").style.display = "none";
  };

  // إغلاق عند الضغط خارج المودال
  window.addEventListener("click", (e) => {
    const modal = document.getElementById("attendees-modal");
    if (e.target === modal) window.closeAttendeesModal();
  });

  // --- دوال محرك اختيار عمال المقاولين ---

  window.openWorkerSelector = function () {
    const contractorName = document.getElementById("trn-cont-company").value;
    if (!contractorName) {
      alert("الرجاء اختيار شركة المقاول أولاً");
      return;
    }

    document.getElementById("worker-selector-modal").style.display = "flex";
    document.getElementById("worker-search-box").value = "";
    document.getElementById("worker-search-box").focus();

    renderWorkersInModal(currentContractorWorkers); // عرض القائمة المحملة مسبقاً
  };

  window.closeWorkerSelector = function () {
    document.getElementById("worker-selector-modal").style.display = "none";
  };

  // رسم قائمة العمال داخل النافذة
  function renderWorkersInModal(workers) {
    const container = document.getElementById("worker-list-container");
    if (!workers || workers.length === 0) {
      container.innerHTML =
        '<p style="text-align:center; padding:20px; color:#999;">لا يوجد عمال مسجلين لهذه الشركة</p>';
      return;
    }

    container.innerHTML = workers
      .map(
        (w) => `
          <div class="ppe-cart-item" style="cursor:pointer; margin-bottom:5px;" onclick="window.selectWorker('${w.id}', '${w.name}')">
              <div style="text-align:right;">
                  <span style="display:block; font-weight:700;">${w.name}</span>
                  <small style="color:#666;">ID: ${w.id}</small>
              </div>
              <i class="fas fa-chevron-left" style="color:#ccc;"></i>
          </div>
      `,
      )
      .join("");
  }

  // تصفية القائمة أثناء الكتابة (البحث)
  window.filterWorkerList = function () {
    const query = document
      .getElementById("worker-search-box")
      .value.toLowerCase();
    const filtered = currentContractorWorkers.filter(
      (w) => w.name.toLowerCase().includes(query) || w.id.includes(query),
    );
    renderWorkersInModal(filtered);
  };

  // عند اختيار عامل من القائمة
  window.selectWorker = function (id, name) {
    document.getElementById("trn-cont-name").value = name;
    document.getElementById("trn-cont-nid").value = id;
    document.getElementById("trn-cont-nid").readOnly = true;
    document.getElementById("trn-cont-nid").style.backgroundColor = "#f0f0f0";
    window.closeWorkerSelector();
  };

  // في حالة الرغبة في إضافة اسم غير موجود
  window.addNewWorkerManually = function () {
    const query = document.getElementById("worker-search-box").value;
    document.getElementById("trn-cont-name").value = query;
    document.getElementById("trn-cont-nid").value = "";
    document.getElementById("trn-cont-nid").readOnly = false;
    document.getElementById("trn-cont-nid").style.backgroundColor = "#fff";
    document.getElementById("trn-cont-nid").focus();
    window.closeWorkerSelector();
  };
});
// --- دوال محرك اختيار الموظفين (Employees Selector) ---

// دالة اختيار الموظف المحدثة (إصلاح ReferenceError)
window.openEmpSelector = function () {
  const proj = document.getElementById("trn-project").value;
  const showAll = document.getElementById("trn-show-all-emp").checked;

  // التأكد من تحميل البيانات أولاً
  if (!window.ppeEmployees || window.ppeEmployees.length === 0) {
    alert("جاري تحميل بيانات الموظفين، يرجى الانتظار ثانية...");
    return;
  }

  if (!proj && !showAll) {
    alert("الرجاء اختيار المشروع أولاً أو تفعيل خيار 'عرض كل الموظفين'");
    return;
  }

  document.getElementById("emp-selector-modal").style.display = "flex";
  document.getElementById("emp-search-box").value = "";

  const list = showAll
    ? window.ppeEmployees
    : window.ppeEmployees.filter((e) => e.project === proj);
  renderEmployeesInModal(list);
};

window.closeEmpSelector = function () {
  document.getElementById("emp-selector-modal").style.display = "none";
};

// رسم قائمة الموظفين داخل المودال
function renderEmployeesInModal(list) {
  const container = document.getElementById("emp-list-container");
  if (!list || list.length === 0) {
    container.innerHTML =
      '<p style="text-align:center; padding:20px; color:#999;">لا يوجد موظفين مطابقين للبحث</p>';
    return;
  }

  container.innerHTML = list
    .map(
      (e) => `
        <div class="ppe-cart-item" style="cursor:pointer; margin-bottom:8px;" onclick="window.selectEmployee('${e.id}', '${e.name}', '${e.company}')">
            <div style="text-align:right;">
                <span style="display:block; font-weight:700;">${e.name}</span>
                <small style="color:#666;">ID: ${e.id} | ${e.project}</small>
            </div>
            <i class="fas fa-chevron-left" style="color:#ccc;"></i>
        </div>
    `,
    )
    .join("");
}

// تصفية القائمة أثناء الكتابة
window.filterEmpList = function () {
  const query = document.getElementById("emp-search-box").value.toLowerCase();
  const proj = document.getElementById("trn-project").value;
  const showAll = document.getElementById("trn-show-all-emp").checked;

  // الفلترة بناءً على المشروع + كلمة البحث
  const baseList = showAll
    ? ppeEmployees
    : ppeEmployees.filter((e) => e.project === proj);

  const filtered = baseList.filter(
    (e) =>
      e.name.toLowerCase().includes(query) || e.id.toString().includes(query),
  );

  renderEmployeesInModal(filtered);
};

// عند اختيار موظف من القائمة
window.selectEmployee = function (id, name, company) {
  document.getElementById("trn-emp-name-display").value = name;
  document.getElementById("trn-emp-id-hidden").value = id;

  // حفظ البيانات في الحقول التي تستخدمها دالة trnAddBtn
  // (لأن دالة addTrnAttendee عندك تعتمد على trnEmpSelect)
  // نقوم بتعديل بسيط في trnAddBtn لاحقاً

  window.closeEmpSelector();
  if (kpiPeriodSelect) {
    kpiPeriodSelect.addEventListener("change", () => {
      // عند تغيير الشهر، نفرغ القائمة المعروضة حالياً لأن علامات الصح ستتغير
      kpiListContainer.innerHTML =
        "<p>الرجاء اختيار الموظف لبدء التقييم للفترة الجديدة...</p>";
      // تصفير معرفات الموظف المختار
      document.getElementById("kpi-emp-name-display").value = "";
      document.getElementById("kpi-emp-id-hidden").value = "";
    });
  }
  window.calculateTrainingStats = function (sessions) {
    let stats = {
      sewTrn: 0,
      sewInd: 0,
      subTrn: 0,
      subInd: 0,
    };

    sessions.forEach((session) => {
      // التحقق هل المحاضرة هي Induction أم تدريب عادي
      const isInduction = session.topic.toLowerCase().includes("induction");

      session.attendees.forEach((att) => {
        // التحقق هل ٧لشخص موظف سويدي أم مقاول
        // نعتمد على النوع (موظف) أو اسم الشركة (السويدي)
        const isSewedy = att.type === "موظف" || att.company === "السويدي";

        if (isSewedy) {
          if (isInduction) stats.sewInd++;
          else stats.sewTrn++;
        } else {
          if (isInduction) stats.subInd++;
          else stats.subTrn++;
        }
      });
    });

    // تحديث الأرقام في الواجهة
    document.getElementById("count-sewedy-trn").textContent = stats.sewTrn;
    document.getElementById("count-sewedy-ind").textContent = stats.sewInd;
    document.getElementById("count-sub-trn").textContent = stats.subTrn;
    document.getElementById("count-sub-ind").textContent = stats.subInd;

    // إظهار اللوحة
    document.getElementById("training-stats-summary").style.display = "grid";
  };
};

////////////////////////////////////////////////////////////واحد
// --- END DOMContentLoaded ---

// =================================================================
// دالة بناء فورم التقييم (مع إضافة زر لم يتواجد N/A)
// =================================================================
window.buildKpiForm = function (kpis) {
  const listContainer = document.getElementById("kpi-list-container");
  if (!listContainer) return;
  listContainer.innerHTML = "";

  // 1. إضافة بوكس "لم يتواجد (N/A)"
  const naDiv = document.createElement("div");
  naDiv.style.cssText =
    "background: #fff3cd; color: #856404; padding: 15px; border-radius: 8px; margin-bottom: 20px; border: 1px solid #ffeeba; display: flex; align-items: center; gap: 10px; font-weight: bold;";
  naDiv.innerHTML = `
      <input type="checkbox" id="kpi-na-checkbox" style="width: 22px; height: 22px; cursor: pointer;">
      <label for="kpi-na-checkbox" style="cursor: pointer; font-size: 1.1rem;">الموظف لم يتواجد في موقعي خلال هذه الفترة (N/A)</label>
  `;
  listContainer.appendChild(naDiv);

  // 2. حاوية للكروت عشان نقدر نخفيها ونظهرها مع بعض
  const cardsContainer = document.createElement("div");
  cardsContainer.id = "kpi-cards-wrapper";
  listContainer.appendChild(cardsContainer);

  // 3. رسم الكروت
  kpis.forEach((kpi, index) => {
    const card = document.createElement("div");
    card.className = "kpi-card";
    card.dataset.kpiId = kpi.kpiId;
    card.dataset.maxScore = kpi.maxScore;
    card.innerHTML = `
            <div class="kpi-card-info">
                <h4>${index + 1}. ${kpi.description || "N/A"}</h4>
                <p>التكرار: <span>${kpi.frequency || "-"}</span> | الدرجة القصوى: <span>${kpi.maxScore || 0}</span></p>
            </div>
            <div class="kpi-card-input">
                <div class="score-group">
                    <label>الدرجة:</label>
                    <input type="number" class="kpi-score-input" 
                           value="${kpi.scoreAchieved && kpi.scoreAchieved !== "N/A" ? kpi.scoreAchieved : ""}" 
                           min="0" max="${kpi.maxScore || 0}" step="0.5" placeholder="0">
                </div>
                <input type="text" class="kpi-notes-input" 
                       value="${kpi.notes || ""}" placeholder="ملاحظات (اختياري)...">
            </div>`;
    cardsContainer.appendChild(card);
  });

  // 4. برمجة البوكس (لو علم صح، يخفي الكروت)
  const naCheckbox = document.getElementById("kpi-na-checkbox");
  naCheckbox.addEventListener("change", function () {
    if (this.checked) {
      cardsContainer.style.display = "none";
    } else {
      cardsContainer.style.display = "block";
    }
  });
};

// 3. دالة تحميل البنود (إخاء الإرشاد ت وإظهار الورم)
window.loadKpisForEmployee = async function (employeeId, period) {
  const listContainer = document.getElementById("kpi-list-container");
  const guidelines = document.getElementById("kpi-guidelines-container");
  const saveBtn = document.getElementById("kpi-save-btn");
  const msgArea = document.getElementById("kpi-message-area");

  // إخفاء صندوق الإرشادات فوراً
  if (guidelines) guidelines.style.display = "none";

  if (listContainer)
    listContainer.innerHTML =
      "<div class='loader-small'>جاري جلب بنود التقييم...</div>";
  if (saveBtn) saveBtn.style.display = "none";
  if (msgArea) msgArea.style.display = "none";

  try {
    const response = await callApi("getKPIsForEmployee", {
      employeeId: employeeId,
      period: period,
      userInfo: currentUser,
    });

    if (response.status === "success" && response.kpis) {
      if (response.kpis.length > 0) {
        window.buildKpiForm(response.kpis);
        if (saveBtn) saveBtn.style.display = "block";
      } else {
        listContainer.innerHTML =
          "<p class='error-message' style='display:block'>لا توجد بنود تقييم مسجلة لهذه الوظيفة.</p>";
      }
    }
  } catch (error) {
    listContainer.innerHTML =
      "<p class='error-message' style='display:block'>حدث خطأ أثناء تحميل البيانات.</p>";
  }
};
// --- دوال النافذة امنبثقة (خارج أي نطاق مغلق لضمان العمل) ---
// --- دوال محرك تقييم الموظفين (KPI Popup Engine) ---

window.openKpiEmpSelector = async function () {
  const periodSelect = document.getElementById("kpi-period-select");
  const selectedPeriod = periodSelect ? periodSelect.value : "";

  if (!selectedPeriod) {
    alert("الرجاء اختيار فترة التقييم أولاً");
    return;
  }

  // إظهار لودر بسيط داخل الزر أو الصفحة
  showLoader("جاري تحديث قائمة الموظفين...");

  try {
    // نطلب البيانات المفلترة بهذا الشهر تحديداً
    const r = await callApi("getKpiInitData", {
      userInfo: currentUser,
      selectedPeriod: selectedPeriod,
    });

    if (r.status === "success") {
      window.ppeEmployees = r.employees;
      evaluatedEmpIds = r.evaluatedIds; // تحديث المصفوفة العالمية

      // فتح المودال ورسم القائمة بعد التحديث
      document.getElementById("kpi-emp-modal").style.display = "flex";
      document.getElementById("kpi-emp-search-box").value = "";
      renderKpiEmpsInModal(window.ppeEmployees);
    }
  } catch (e) {
    alert("خطأ في جلب البيانات: " + e.message);
  } finally {
    hideLoader();
  }
};

/**
 * رسم قائمة الموظفين داخل نافذة اختيار التقييم (KPI Modal)
 * تشمل الفلترة المسبقة من السيرفر، علامات التقييم المكتمل، والترتيب بالمشروع.
 */
function renderKpiEmpsInModal(list) {
  const container = document.getElementById("kpi-emp-list-container");
  if (!container) return;

  // 1. ترتيب القائمة حسب اسم المشروع (Current_Project) لسهولة التقييم المتتالي
  const sortedList = [...list].sort((a, b) =>
    (a.project || "").localeCompare(b.project || ""),
  );

  // 2. التحقق من وجود بيانات (بعد فلترة السيرفر للمشاريع المسموحة)
  if (sortedList.length === 0) {
    container.innerHTML = `
            <div style="text-align:center; padding:40px; color:#666;">
                <i class="fas fa-users-slash fa-3x" style="margin-bottom:15px; color:#ccc;"></i>
                <p>لا يوجد موظفين مسجلين في مشاريعك الحالية.</p>
            </div>`;
    return;
  }

  // 3. بناء واجهة القائمة
  container.innerHTML = sortedList
    .map((e) => {
      // (هام) تنظيف الكود لمطابقة البيانات المستلمة من السيرفر (Evaluated IDs)
      const currentEmpId = String(e.id).trim();
      const isDone = (evaluatedEmpIds || []).some(
        (id) => String(id).trim() === currentEmpId,
      );

      return `
        <div class="ppe-cart-item ${isDone ? "evaluated-row" : ""}" 
             style="cursor:pointer; margin-bottom:8px; display:flex; justify-content:space-between; align-items:center; transition: 0.2s;" 
             onclick="window.selectKpiEmployee('${e.id}', '${e.name}', '${e.jobTitle}', '${e.project}')">

            <div style="text-align:right; flex-grow:1;">
                <span style="display:block; font-weight:700; color:#333;">
                    ${e.name} 
                    ${isDone ? '<i class="fas fa-check-circle" style="color:#28a745; margin-right:5px;" title="تم التقييم"></i>' : ""}
                </span>
                <small style="color:#666;">
                    <i class="fas fa-id-card-alt"></i> ${e.id} | 
                    <i class="fas fa-project-diagram"></i> ${e.project}
                </small>
            </div>

            <div style="margin-right:10px;">
                ${
                  isDone
                    ? '<span class="badge bg-success" style="font-size:0.75em; color:white; padding:5px 10px; border-radius:12px;">مـكتمل</span>'
                    : '<i class="fas fa-chevron-left" style="color:#ddd;"></i>'
                }
            </div>
        </div>`;
    })
    .join("");
}

window.filterKpiEmpList = function () {
  const query = document
    .getElementById("kpi-emp-search-box")
    .value.toLowerCase();
  const filtered = window.ppeEmployees
    .filter(
      (e) =>
        e.name.toLowerCase().includes(query) || e.id.toString().includes(query),
    )
    .sort((a, b) => (a.project || "").localeCompare(b.project || ""));
  renderKpiEmpsInModal(filtered);
};

// 2. دالة اختيار الموف من البوب أب (تعديل الربط مع التصميم اoجديد)
window.selectKpiEmployee = function (id, name, job, project) {
  // تعبئة الحقول الظاهرة والمخفية
  const nameInput = document.getElementById("kpi-emp-name-display");
  const idInput = document.getElementById("kpi-emp-id-hidden");
  const jobTitleEl = document.getElementById("kpi-employee-jobtitle");

  if (nameInput) nameInput.value = name;
  if (idInput) idInput.value = id;

  // إظهار المسمى  والمشروع في " ريط المعلومات" الجديد
  if (jobTitleEl) {
    jobTitleEl.innerHTML = `
            <span><i class="fas fa-briefcase"></i> ${job || "موظف"}</span> | 
            <span><i class="fas fa-map-marker-alt"></i> المشروع: ${project || "غير محدد"}</span>
        `;
    jobTitleEl.style.display = "block";
  }

  // الانتقال للتحميل
  const periodSelect = document.getElementById("kpi-period-select");
  if (periodSelect && periodSelect.value && id) {
    const period = `${periodSelect.value}-01`;
    window.loadKpisForEmployee(id, period);
  } else {
    alert("الرجاء اختيار فترة التقييم أولاً");
  }

  window.closeKpiEmpSelector();
};

window.closeKpiEmpSelector = function () {
  document.getElementById("kpi-emp-modal").style.display = "none";
};
// --- دالة حفظ التقييم العالمية (تمنع إعادة التحميل وتؤمن البيانات) ---
// --- دالة حفظ التقييم العالمية (تمنع إعادة التحميل وتضمن استقرار البيانات) ---
// =================================================================
// دالة حفظ التقييم (تدعم حالة N/A)
// =================================================================
window.handleKpiSave = async function (event) {
  if (event) {
    event.preventDefault();
    event.stopPropagation();
  }

  const saveBtn = document.getElementById("kpi-save-btn");
  const kpiListContainer = document.getElementById("kpi-list-container");
  const empIdInput = document.getElementById("kpi-emp-id-hidden");
  const periodSelect = document.getElementById("kpi-period-select");

  if (!currentUser || !currentUser.username) {
    alert("انتهت الجلسة، يرجى إعادة تسجيل الدخول.");
    return;
  }

  const employeeId = empIdInput ? empIdInput.value : "";
  const period = periodSelect ? `${periodSelect.value}-01` : "";

  if (!employeeId || !period) {
    alert("الرجاء اختيار الموظف وفترة التقييم أولاً.");
    return;
  }

  const scoresToSave = [];

  // (*** التعديل هنا: فحص زر N/A ***)
  const isNaChecked = document.getElementById("kpi-na-checkbox")?.checked;

  if (isNaChecked) {
    // لو الموظف لم يحضر، نرسل سجل واحد يخبر السيرفر بذلك
    scoresToSave.push({
      kpiId: "N/A",
      score: "N/A",
      maxScore: 0,
      notes: "لم يتواجد بالمشروع",
    });
  } else {
    // القييم العادي (لو لم يتم تفعيل N/A)
    let validationError = false;
    const kpiCards = kpiListContainer.querySelectorAll(".kpi-card");

    kpiCards.forEach((card) => {
      const kpiId = card.dataset.kpiId;
      const maxScore = parseFloat(card.dataset.maxScore);
      const scoreInput = card.querySelector(".kpi-score-input");
      const score = scoreInput.value;
      const scoreNum = parseFloat(score);

      if (score !== "" && (scoreNum < 0 || scoreNum > maxScore)) {
        scoreInput.style.borderColor = "red";
        validationError = true;
      } else {
        scoreInput.style.borderColor = "";
      }

      scoresToSave.push({
        kpiId: kpiId,
        score: score === "" ? null : scoreNum,
        maxScore: maxScore,
        notes: card.querySelector(".kpi-notes-input")?.value || "",
      });
    });

    if (validationError) {
      alert("الدرجات المدخلة غير صحيحة، يرجى مراجعة الحقول الحمراء.");
      return;
    }
  }

  if (!confirm("هل أنت متأكد من حفظ هذا التقييم؟")) return;

  if (saveBtn) {
    saveBtn.disabled = true;
    saveBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> جاري الحفظ...';
  }

  try {
    const response = await callApi("saveEvaluations", {
      evaluationsData: { employeeId, period, scores: scoresToSave },
      userInfo: currentUser,
    });

    window.onSaveEvaluationSuccess(response);
  } catch (error) {
    alert("خطأ أثناء الحفظ: " + error.message);
  } finally {
    if (saveBtn) {
      saveBtn.disabled = false;
      saveBtn.innerHTML = '<i class="fas fa-save"></i> حفظ التقييمات';
    }
  }
};
window.onSaveEvaluationSuccess = async function (response) {
  const kpiSaveMessage = document.getElementById("kpi-save-message");
  const kpiListContainer = document.getElementById("kpi-list-container");
  const jobTitleEl = document.getElementById("kpi-employee-jobtitle");
  const guidelines = document.getElementById("kpi-guidelines-container");

  // إظهار رسالة النجاح
  showMessage(kpiSaveMessage, response.message || "تم الحفظ بنجاح!", true);

  // تنظيف الواجهة للتقييم القادم
  if (kpiListContainer) {
    kpiListContainer.innerHTML =
      "<p class='success-message'>✅ تم حفظ التقييم بنجاح. يمكنك اختيار موظف آخر الآن.</p>";
  }

  document.getElementById("kpi-emp-name-display").value = "";
  document.getElementById("kpi-emp-id-hidden").value = "";
  if (jobTitleEl) jobTitleEl.style.display = "none";
  if (guidelines) guidelines.style.display = "block"; // إعادة إظهار الإرشادات

  // تحديث علامات الصح ✅
  await window.initKpiPage();
};
window.calculateTrainingStats = function (sessions) {
  console.log("جاري حساب إحصائيات التدريب..."); // للتأكد في الـ Console

  let stats = {
    sewTrn: 0,
    sewInd: 0,
    subTrn: 0,
    subInd: 0,
  };

  if (!sessions || !Array.isArray(sessions)) return;

  sessions.forEach((session) => {
    // فحص نوع المحاضرة (بالإنجليزي أو العربي)
    const topic = (session.topic || "").toLowerCase();
    const isInduction = topic.includes("induction") || topic.includes("اندكشن");

    if (session.attendees && Array.isArray(session.attendees)) {
      session.attendees.forEach((att) => {
        // فحص هل هو سويدي (موظف) أم مقاول
        const isSewedy =
          att.type === "موظف" ||
          att.company === "السويدي" ||
          att.company === "Elsewedy";

        if (isSewedy) {
          if (isInduction) stats.sewInd++;
          else stats.sewTrn++;
        } else {
          if (isInduction) stats.subInd++;
          else stats.subTrn++;
        }
      });
    }
  });

  // تحديث الأرقام في المربعات الملونة
  const updateEl = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };

  updateEl("count-sewedy-trn", stats.sewTrn);
  updateEl("count-sewedy-ind", stats.sewInd);
  updateEl("count-sub-trn", stats.subTrn);
  updateEl("count-sub-ind", stats.subInd);

  // إظهار اللوحة
  const summaryBox = document.getElementById("training-stats-summary");
  if (summaryBox) {
    summaryBox.style.display = "grid";
  }
};

window.calculateObservationStats = function (data) {
  let stats = { sewOpen: 0, sewClosed: 0, subOpen: 0, subClosed: 0 };

  data.forEach((row) => {
    // تنظيف النص من المسافات الزائدة
    const responsibility = String(row.resp || "").trim();
    const isSewedy =
      responsibility === "السويدي" || responsibility === "Elsewedy";
    const isOpen =
      String(row.status || "")
        .trim()
        .toLowerCase() === "open";

    if (isSewedy) {
      if (isOpen) stats.sewOpen++;
      else stats.sewClosed++;
    } else {
      if (isOpen) stats.subOpen++;
      else stats.subClosed++;
    }
  });

  document.getElementById("count-sewedy-open-obs").textContent = stats.sewOpen;
  document.getElementById("count-sewedy-closed-obs").textContent =
    stats.sewClosed;
  document.getElementById("count-contractor-open-obs").textContent =
    stats.subOpen;
  document.getElementById("count-contractor-closed-obs").textContent =
    stats.subClosed;
  document.getElementById("obs-stats-summary").style.display = "grid";
};
// دالة الطباعة الشاملة
// =================================================================
// نظام توليد PDF الاحترافي المنفصؽؽٽؽ (V2.0)
// =================================================================
window.generateProfessionalPDF = function (title, contentHtml) {
  const printWindow = window.open("", "_blank", "width=1000,height=800");

  const htmlTemplate = `
    <!DOCTYPE html>
    <html lang="ar" dir="rtl">
    <head>
        <meta charset="UTF-8">
        <title>${title}</title>
        <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;800&display=swap" rel="stylesheet">
        <style>
            @page {
                size: A4;
                margin: 1.5cm;
            }
            body { 
                font-family: 'Cairo', sans-serif; 
                margin: 0;
                padding: 0;
                color: #2C2A29;
                line-height: 1.4;
                background-color: #fff;
            }
            /* حاوية التقرير */
            .report-wrapper {
                width: 100%;
            }
            /* الهيدر الاحترافي */
            .pdf-header {
                display: flex;
                justify-content: space-between;
                align-items: center;
                border-bottom: 4px solid #C8102E;
                padding-bottom: 20px;
                margin-bottom: 30px;
            }
            .header-info {
                text-align: right;
            }
            .header-info h1 { 
                color: #C8102E; 
                margin: 0; 
                font-size: 26px; 
                font-weight: 800;
            }
            .header-info p {
                margin: 5px 0 0 0;
                font-size: 14px;
                color: #555;
                font-weight: 600;
            }
            .logo-container img {
                height: 60px;
                width: auto;
            }

            /* شريط تفاصيل المشروع */
            .project-bar {
                background-color: #f8f9fa;
                padding: 12px 20px;
                border-radius: 8px;
                border-right: 6px solid #C8102E;
                margin-bottom: 25px;
                display: flex;
                justify-content: space-between;
                align-items: center;
            }
            .project-bar span {
                font-weight: 700;
                font-size: 15px;
            }
            .project-bar strong {
                color: #C8102E;
            }

            /* تنسيق الجدول */
            table { 
                width: 100%; 
                border-collapse: collapse; 
                margin-top: 10px;
                box-shadow: 0 2px 5px rgba(0,0,0,0.05);
            }
            th { 
                background-color: #2C2A29 !important; /* أسود تيرنكي */
                color: #ffffff !important; 
                font-weight: 700; 
                border: 1px solid #2C2A29; 
                padding: 14px 10px;
                font-size: 14px;
                -webkit-print-color-adjust: exact; 
            }
            td { 
                border: 1px solid #dee2e6; 
                padding: 12px 10px;
                text-align: center; 
                font-size: 13px;
                font-weight: 600;
            }
            /* تلوين الصفوف */
            tr:nth-child(even) { background-color: #fcfcfc; }

            /* تمييز عمود الكمية */
            td:last-child {
                color: #C8102E;
                font-weight: 800;
                font-size: 16px;
                background-color: rgba(200, 16, 46, 0.03);
            }

            /* فوتر التقرير */
            .pdf-footer {
                position: fixed;
                bottom: 0;
                left: 0;
                width: 100%;
                font-size: 11px;
                color: #888;
                border-top: 1px solid #eee;
                padding-top: 10px;
                display: flex;
                justify-content: space-between;
            }

            /* منع كسر الجداول في منتصف الصف */
            tr { page-break-inside: avoid; }
        </style>
    </head>
    <body>
        <div class="report-wrapper">
            <div class="pdf-header">
                <div class="header-info">
                    <h1>تقرير أرصدة المخازن</h1>
                    <p>ELSEWEDY TURNKEY | HSE DEPARTMENT</p>
                    <p>قسم السلامة والصحة المهنية والبيئة</p>
                </div>
                <div class="logo-container">
                    <img src="../turnkey.png" alt="Company Logo">
                </div>
            </div>

            <div class="project-bar">
                <span>الموقع: <strong>${title.replace("تقرير مخزن: ", "")}</strong></span>
                <span>تاريخ التقرير: <strong>${new Date().toLocaleDateString("ar-EG")}</strong></span>
            </div>

            <div class="pdf-content">
                ${contentHtml}
            </div>

            <div class="pdf-footer">
                <span>نظام الأرشفة الرقمي - قطاع المشروعات</span>
                <span>تم الاستخراج بواسطة: ${currentUser.username}</span>
                <span>الصفحة 1 من 1</span>
            </div>
        </div>

        <script>
            window.onload = function() {
                setTimeout(() => {
                    window.print();
                }, 500);
            };
        <\/script>
    </body>
    </html>
    `;

  printWindow.document.open();
  printWindow.document.write(htmlTemplate);
  printWindow.document.close();
};

// =================================================================
// دالة طباعة ملف الموظف الشامل (Professional Employee PDF)
// =================================================================
window.generateEmployeeProfilePDF = function (empData, tablesHtml) {
  const printWindow = window.open("", "_blank", "width=1000,height=800");

  const htmlTemplate = `
    <!DOCTYPE html>
    <html lang="ar" dir="rtl">
    <head>
        <meta charset="UTF-8">
        <title>ملف الموظف: ${empData.name}</title>
        <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;800&display=swap" rel="stylesheet">
        <style>
            @page { size: A4; margin: 1.2cm; }
            body { font-family: 'Cairo', sans-serif; margin: 0; padding: 0; color: #2C2A29; line-height: 1.4; }

            /* الهيدر الرسمي بلون السويدي */
            .pdf-header { display: flex; justify-content: space-between; align-items: center; border-bottom: 4px solid #C8102E; padding-bottom: 15px; margin-bottom: 25px; }
            .header-info h1 { color: #C8102E; margin: 0; font-size: 24px; font-weight: 800; }
            .header-info p { margin: 3px 0; font-size: 13px; color: #555; font-weight: 600; }
            .logo-container img { height: 75px; }

            /* كارت بيانات الموظف المطور */
            .emp-profile-box { background: #fdfdfd; border: 1px solid #dee2e6; border-right: 6px solid #C8102E; border-radius: 8px; padding: 20px; margin-bottom: 30px; display: flex; justify-content: space-between; align-items: center; }
            .emp-details { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; flex-grow: 1; }
            .detail-item { font-size: 14px; color: #444; }
            .detail-item strong { color: #2C2A29; margin-left: 5px; }

            /* دائرة KPI */
            .kpi-summary { text-align: center; border-right: 1px solid #eee; padding-right: 25px; margin-right: 20px; min-width: 130px; }
            .kpi-val { font-size: 28px; font-weight: 800; color: #C8102E; display: block; }
            .kpi-label { font-size: 11px; color: #777; font-weight: 700; text-transform: uppercase; }

            /* تنسيق الأقسام والجداول */
            .section-title { background: #2C2A29; color: #fff; padding: 8px 15px; font-size: 15px; border-radius: 4px; margin: 25px 0 10px 0; display: inline-block; -webkit-print-color-adjust: exact; }
            table { width: 100%; border-collapse: collapse; margin-bottom: 15px; }
            th { background-color: #f2f2f2 !important; color: #333; font-weight: 700; border: 1px solid #ccc; padding: 10px; font-size: 13px; -webkit-print-color-adjust: exact; }
            td { border: 1px solid #eee; padding: 8px 10px; text-align: center; font-size: 12px; }
            tr:nth-child(even) { background-color: #fafafa; }

            .pdf-footer { position: fixed; bottom: 0; left: 0; width: 100%; font-size: 10px; color: #999; border-top: 1px solid #eee; padding-top: 8px; display: flex; justify-content: space-between; }
        </style>
    </head>
    <body>
        <div class="pdf-header">
            <div class="header-info">
                <h1>سجل الموظف الشامل</h1>
                <p>ELSEWEDY ELECTRIC | HSE DEPARTMENT</p>
                <p>Digital HSE Management System</p>
            </div>
            <div class="logo-container"><img src="../turnkey.png"></div>
        </div>

        <div class="emp-profile-box">
            <div class="emp-details">
                <div class="detail-item"><strong>الاسم:</strong> ${empData.name}</div>
                <div class="detail-item"><strong>الكود:</strong> ${empData.id}</div>
                <div class="detail-item"><strong>الوظيفة:</strong> ${empData.job}</div>
                <div class="detail-item"><strong>القسم:</strong> ${empData.dept}</div>
                <div class="detail-item"><strong>المشروع الحالي:</strong> ${empData.proj}</div>
                <div class="detail-item"><strong>تاريخ التعيين:</strong> ${empData.join}</div>
            </div>
            <div class="kpi-summary">
                <span class="kpi-val">${empData.kpi}</span>
                <span class="kpi-label">معدل الأداء العام</span>
            </div>
        </div>

        ${tablesHtml}

        <div class="pdf-footer">
            <span>تم استخراج هذا التقرير بواسطة نظام الأرشفة الرقمي لقطاع المشروعات</span>
            <span>تاريخ الطباعة: ${new Date().toLocaleString("ar-EG")}</span>
        </div>

        <script>
            window.onload = function() { setTimeout(() => { window.print(); }, 500); };
        <\/script>
    </body>
    </html>`;

  printWindow.document.open();
  printWindow.document.write(htmlTemplate);
  printWindow.document.close();
};

/* =================================================================
   وحدة التقارير اليومية (Daily HSE Report Module)
   ================================================================= */

/* --- كود وحدة التقرير اليومي --- */
let drAddedEntities = [];

window.initDailyHseReportPage = async function () {
  // قفل الخانات آلياً فور فتح الصفحة
  window.lockDailyReportFields();

  const drForm = document.getElementById("daily-report-form");
  const drDateInput = document.getElementById("dr-date");

  // 1. ضبط تاريخ اليوم
  if (drDateInput && !drDateInput.value) {
    drDateInput.valueAsDate = new Date();
  }

  // 2. تحميل المشاريع الخاصة بالمستخدم
  const drProjectSelect = document.getElementById("dr-project");
  if (drProjectSelect && drProjectSelect.options.length <= 1) {
    drProjectSelect.innerHTML = '<option value="">جاري التحميل...</option>';
    try {
      // نطلب المشاريع من السيرفر لضمان وجودها
      const r = await callApi("getInventoryInitData", {
        userInfo: currentUser,
      });
      if (r.status === "success") {
        ppeLocations = r.locations; // تحديث المتغير العالمي
        const userProj = (currentUser.projects || "").toString();
        const acc =
          userProj === "ALL"
            ? r.locations
            : r.locations.filter((p) => userProj.includes(p));
        window.fillSelect(drProjectSelect, acc);
      } else {
        drProjectSelect.innerHTML = '<option value="">خطأ في التحميل</option>';
      }
    } catch (e) {
      console.error("Error loading projects:", e);
      drProjectSelect.innerHTML = '<option value="">خطأ اتصال</option>';
    }
  }

  // 3. ضبط حالة الأزرار والتنبيهات
  const submitBtn = document.getElementById("dr-submit-btn");
  const warningDiv = document.getElementById("daily-time-warning");

  if (warningDiv) warningDiv.style.display = "none";
  if (submitBtn) submitBtn.disabled = false;

  // 4. تصفير سلة المقاولين
  drAddedEntities = [];
  if (typeof renderDrEntitiesTable === "function") renderDrEntitiesTable();

  // 5. ربط مستمعات الأحداث (Event Listeners) لمنع تكرار الربط
  if (drProjectSelect && !drProjectSelect.dataset.listenerAttached) {
    // (اتعديل هنا) استخدام دالة التحكم الموحدة لضمان عمل اللودر
    drProjectSelect.addEventListener("change", window.handleDailyReportChange);
    drProjectSelect.dataset.listenerAttached = "true";
  }

  if (drDateInput && !drDateInput.dataset.listenerAttached) {
    // (التعديل هنا) استخدام دالة التحكم الموحدة عند تغيير التاريخ أيضاً
    drDateInput.addEventListener("change", window.handleDailyReportChange);
    drDateInput.dataset.listenerAttached = "true";
  }

  const drEntSelect = document.getElementById("dr-ent-name");
  if (drEntSelect && !drEntSelect.dataset.listenerAttached) {
    drEntSelect.addEventListener("change", window.onContractorSelected);
    drEntSelect.dataset.listenerAttached = "true";
  }

  // 6. تشغيل السحب التلقائي الأولي إذا كان هناك مشروع وتاريخ محددان
  if (
    drProjectSelect &&
    drProjectSelect.value &&
    drDateInput &&
    drDateInput.value
  ) {
    // (التعدل هنا) تشغيل السحب الموحد عند فتح الصفحة
    window.handleDailyReportChange();
  }

  // 7. استدعاء التنبيهات للمشرف إذا  لديه تقارير مرفوضة
  if (typeof loadRejectedReportsAlert === "function") {
    loadRejectedReportsAlert();
  }
};

window.updateDrContractors = async function () {
  const proj = document.getElementById("dr-project").value;
  const entSelect = document.getElementById("dr-ent-name");
  if (!proj) return;

  try {
    // إضافة true في النهاية ليكون الاتصال صامتاً ولا يغلق اللودر الرئيسي
    const r = await callApi(
      "getContractorsForProject",
      { projectName: proj },
      true,
    );
    entSelect.innerHTML = '<option value="">-- اختر المقاول --</option>';
    if (r.contractors) {
      r.contractors.forEach((c) => {
        if (c !== "ذاتي") entSelect.add(new Option(c, c));
      });
    }
  } catch (e) {
    console.error(e);
  }
};

// 1. دالة إضافة المقاول للسلة (تجميع 11 تصنيف للمقاول)
window.addEntityToDailyReport = function () {
  const entName = document.getElementById("dr-ent-name").value;
  const manpower = document.getElementById("dr-ent-manpower").value;

  // الشرط الجديد: يتأكد إن الاسم موجود، وإن العمالة مش اضية ومش رقم سالب (لكن الصفر مسموح)
  if (!entName || manpower === "" || parseInt(manpower) < 0) {
    alert("الرجاء اختيار المقاول وإدخال عدد العمالة (يمكن أن يكون 0).");
    return;
  }

  const entity = {
    name: entName,
    workersCount: manpower,
    trainingRegular: document.getElementById("dr-ent-train").value || 0,
    induction: document.getElementById("dr-ent-induct").value || 0,
    // الملاحظات الـ 4
    ua: document.getElementById("dr-ent-ua").value || 0,
    uc: document.getElementById("dr-ent-uc").value || 0,
    envImpact: document.getElementById("dr-ent-env").value || 0,
    positiveObs: document.getElementById("dr-ent-pos").value || 0,
    // الحوادث الـ 7
    fatality: document.getElementById("dr-ent-fatal").value || 0,
    lti: document.getElementById("dr-ent-lti").value || 0,
    mtc: document.getElementById("dr-ent-mtc").value || 0,
    fac: document.getElementById("dr-ent-fac").value || 0,
    nm: document.getElementById("dr-ent-nm").value || 0,
    pd: document.getElementById("dr-ent-pd").value || 0,
    envIncident: document.getElementById("dr-ent-env-inc").value || 0,
  };

  // منع تكرار المقاول في نفس اليوم
  if (drAddedEntities.find((e) => e.name === entName)) {
    alert("هذا المقاول مضاف بالفعل في القائمة");
    return;
  }

  drAddedEntities.push(entity);
  renderDrEntitiesTable();

  // =========================================================
  // --- التعديل هنا: تصفير جميع خانات المقاول بالكامل ---
  // =========================================================
  const fieldsToReset = [
    "dr-ent-manpower",
    "dr-ent-train",
    "dr-ent-induct",
    "dr-ent-ua",
    "dr-ent-uc",
    "dr-ent-env",
    "dr-ent-pos",
    "dr-ent-fatal",
    "dr-ent-lti",
    "dr-ent-mtc",
    "dr-ent-fac",
    "dr-ent-nm",
    "dr-ent-pd",
    "dr-ent-env-inc",
  ];

  fieldsToReset.forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.value = "0"; // تفريغ الخانة بالكامل لتعود للوضع الافتراضي
  });
};

// الإرسال النهائي
// =================================================================
// دالة إرسال التقرير اليومي - النسخة النهائية الموحدة
// =================================================================
// الإرسال النهائي للتقرير اليومي للاعتماد
// الإرسال النهائي للتقرير اليومي للاعتماد
document.getElementById("daily-report-form").onsubmit = async function (e) {
  e.preventDefault();

  if (drAddedEntities.length === 0) {
    const confirmSolo = confirm("هل تريد إرسال تقرير (طاقم السويدي) فقط ؟");
    if (!confirmSolo) return;
  }

  // 1. تجميع البيانات العالمية للموقع (تم فصل المعدات هنا)
  const globalData = {
    projectName: document.getElementById("dr-project").value,
    reportDate: document.getElementById("dr-date").value,
    shiftHours: document.getElementById("dr-shift").value,
    sewedyStaffCount: document.getElementById("dr-total-sewedy").value || 0,
    internalManpowerCount:
      document.getElementById("dr-total-internal").value || 0,
    contractorsManpowerCount:
      document.getElementById("dr-total-contractors").value || 0,
    securityTotalCount: document.getElementById("dr-total-security").value || 0,
    ptwCount: document.getElementById("dr-ptw").value || 0,
    starrtCount: document.getElementById("dr-starrt") ? document.getElementById("dr-starrt").value || 0 : 0,
    hazardReports: document.getElementById("dr-hazards").value || 0,
    totalObs: document.getElementById("dr-total-obs").value || 0,
    equipInspectionInt: document.getElementById("dr-equip-int").value || 0, // داخلي
    equipInspectionExt: document.getElementById("dr-equip-ext").value || 0, // خارجي
    internalAudit: document.getElementById("dr-int-audit").value || 0,
    externalAudit: document.getElementById("dr-ext-audit").value || 0,
    accInspection: document.getElementById("dr-acc-insp").value || 0,
    weeklyWalkdown: document.getElementById("dr-weekly-walk").value || 0,
    monthlySiteTour: document.getElementById("dr-monthly-tour").value || 0,
    drill: document.getElementById("dr-drill")
      ? document.getElementById("dr-drill").value || 0
      : 0,
    campaigns: document.getElementById("dr-campaigns")
      ? document.getElementById("dr-campaigns").value || 0
      : 0,
  };

  // 2. تجميع أداء شركة السويدي
  const sewedyPerformance = {
    trainingRegular: document.getElementById("dr-sw-train").value || 0,
    induction: document.getElementById("dr-sw-induct").value || 0,
    ua: document.getElementById("dr-sw-ua").value || 0,
    uc: document.getElementById("dr-sw-uc").value || 0,
    envImpact: document.getElementById("dr-sw-env").value || 0,
    positiveObs: document.getElementById("dr-sw-pos").value || 0,
    fatality: document.getElementById("dr-sw-fatal").value || 0,
    lti: document.getElementById("dr-sw-lti").value || 0,
    mtc: document.getElementById("dr-sw-mtc").value || 0,
    fac: document.getElementById("dr-sw-fac").value || 0,
    nm: document.getElementById("dr-sw-nm").value || 0,
    pd: document.getElementById("dr-sw-pd").value || 0,
    envIncident: document.getElementById("dr-sw-env-inc").value || 0,
  };

  const finalPayload = {
    globalData: globalData,
    sewedyData: sewedyPerformance,
    entitiesArray: drAddedEntities,
    userInfo: currentUser,
  };

  try {
    const response = await callApi("saveDailyHseReport", finalPayload);
    if (response.status === "success") {
      alert("✅ " + response.message);
      location.reload();
    } else {
      alert("❌ فشل الإرسال: " + response.message);
    }
  } catch (err) {
    console.error("Submission Error:", err);
    alert("❌ حدث خطأ فني أثناء الإرسال: " + err.message);
  }
};

function renderDrEntitiesTable() {
  const tbody = document.getElementById("dr-entities-body");
  tbody.innerHTML = drAddedEntities
    .map(
      (ent, i) => `
        <tr>
            <td><strong>${ent.name}</strong></td>
            <td>${ent.workersCount}</td>
            <td style="color:#0056b3">حساب تلقائي</td>
            <td style="text-align:center;"><i class="fas fa-eye"></i></td>
            <td style="text-align:center;"><i class="fas fa-exclamation-triangle"></i></td>
            <td><button type="button" class="btn-small btn-danger" onclick="removeDrEntity(${i})">X</button></td>
        </tr>
    `,
    )
    .join("");
}

window.removeDrEntity = (i) => {
  drAddedEntities.splice(i, 1);
  renderDrEntitiesTable();
};

function saveDailyHseReport(payload, userInfo) {
  try {
    // 1. تحقق أمان: التأكد من وصول بيانات المستخدم
    if (!userInfo || !userInfo.username) {
      throw new Error("لم يتم التعرف على المستخدم. يرجى إعادة تسجيل الدخول.");
    }

    const { globalData, sewedyData, entitiesArray } = payload;

    // 2. فحص صلاحية الوقت
    const access = checkDailySubmissionAccess(
      userInfo.username,
      globalData.projectName,
    );
    if (!access.allowed) throw new Error(access.message);

    const pendingSheet = getDailyReportsSheet(DAILY_PENDING_SHEET);
    const reportId = "REP-" + new Date().getTime();
    const rowsToAdd = [];

    // 3. بناء سطر السويدي
    const sewedyRow = buildRowForEntity(
      reportId,
      "Sewedy",
      "شركة السويدي",
      globalData.sewedyStaffCount,
      sewedyData,
      globalData,
      userInfo,
      access.isLate,
    );
    rowsToAdd.push(sewedyRow);

    // 4. بناء أسطر المقاولين
    if (entitiesArray && entitiesArray.length > 0) {
      entitiesArray.forEach((ent) => {
        const contractorRow = buildRowForEntity(
          reportId,
          "Contractor",
          ent.name,
          ent.workersCount,
          ent,
          globalData,
          userInfo,
          access.isLate,
        );
        rowsToAdd.push(contractorRow);
      });
    }

    // 5. الحفظ الفعلي
    pendingSheet
      .getRange(
        pendingSheet.getLastRow() + 1,
        1,
        rowsToAdd.length,
        rowsToAdd[0].length,
      )
      .setValues(rowsToAdd);

    return {
      status: "success",
      message: `تم إرسال التقرير بنجاح للاعتماد. رقم المرجع: ${reportId}`,
    };
  } catch (e) {
    Logger.log(`!!! saveDailyHseReport Error: ${e.message}`);
    return { status: "error", message: e.message };
  }
}
let currentPendingReports = [];

// --- دالة تشغيل صفحة الاعتمادات ومراقبة التأخير ---
/**
 /**
  * دالة تهيئة صفحة الاعتمادات وإدارة التقارير المتأخرة والمعلقة
  */
async function initDailyApprovalsPage() {
  const container = document.getElementById("pending-reports-container");
  if (!container) return;

  // 1. إظهار مؤشر التحميل
  container.innerHTML = `
         <div style="text-align:center; padding:20px;">
             <i class="fas fa-spinner fa-spin fa-2x" style="color:var(--primary-color);"></i>
             <p style="margin-top:10px;">جاري فحص حالة التقارير والمشاريع من أول الشهر...</p>
         </div>`;

  try {
    // 2. جلب البيانات من السيرفر (التأخيرات + التقارير المعلقة)
    // طلب ملخص الأيام المفقودة
    const resSummary = await callApi("getDelayedReportsSummary", {
      userInfo: currentUser,
    });
    // طلب التقارير التي تنتظر الاعتماد
    const resPending = await callApi("getPendingReports", {
      userInfo: currentUser,
    });

    container.innerHTML = ""; // تفريغ الحاوية للبدء في الرسم

    // --- الجزء الأول: لوحة المشاريع المتأخرة (Missing Reports Dashboard) ---
    if (resSummary.status === "success" && resSummary.summary.length > 0) {
      let summaryHtml = `
                 <div class="alert-box-red" style="margin-bottom:20px;">
                     <h4 style="margin-bottom:15px; color:#856404;">
                         <i class="fas fa-exclamation-triangle"></i> تنبيه: مشاريع لم تكتمل سجلاتها اليومية هذا الشهر
                     </h4>
                     <div class="delayed-projects-grid" style="display: grid; grid-template-columns: repeat(auto-fit, minmax(250px, 1fr)); gap: 15px;">
             `;

      resSummary.summary.forEach((item) => {
        // تحويل مصفوفة التواريخ لنص JSON مؤمن لإرساله للبوب أب
        const datesJson = encodeURIComponent(JSON.stringify(item.missingDates));

        summaryHtml += `
                     <div class="delay-card" onclick="window.handleMissingCardClick('${item.projectName}', '${datesJson}')" 
                          style="cursor:pointer; background:#fff; border:1px solid #ffeeba; padding:15px; border-radius:10px; border-right:6px solid #ffc107; box-shadow: 0 4px 6px rgba(0,0,0,0.05); transition:0.3s;">
                         <div style="font-weight:bold; font-size:1.1rem; margin-bottom:5px; color:#2C2A29;">${item.projectName}</div>
                         <div style="display:flex; justify-content:space-between; align-items:center;">
                             <span class="badge" style="background:#fff3cd; color:#856404; font-size:0.9rem;">
                                 <i class="fas fa-calendar-times"></i> ${item.missingCount} أيام مفقودة
                             </span>
                             <i class="fas fa-chevron-left" style="color:#ccc;"></i>
                         </div>
                     </div>
                 `;
      });
      container.innerHTML =
        summaryHtml +
        `</div></div><hr style="border:0; border-top:1px solid #eee; margin: 30px 0;">`;
    }

    // --- الجزء الثاني: جدول التقارير المعلقة (Pending for Approval) ---
    container.insertAdjacentHTML(
      "beforeend",
      `
             <h4 style="margin-bottom:15px; color:#555;">
                 <i class="fas fa-clipboard-check"></i> تقارير مرفوعة بانتظار المراجعة و الاعتماد:
             </h4>`,
    );

    if (resPending.status === "success") {
      const reports = resPending.reports || [];
      // تحديث المتغير العالمي للتقارير المعلقة لسهوة الوصول إليه عند الفلترة
      currentPendingReports = reports;

      if (reports.length === 0) {
        container.insertAdjacentHTML(
          "beforeend",
          `
                     <div class="empty-state" style="text-align:center; padding:40px; color:#28a745; background:#f6fff6; border-radius:10px;">
                         <i class="fas fa-check-double fa-4x"></i>
                         <p style="margin-top:15px; font-weight:bold; font-size:1.1rem;">ممتاز! لا توجد تقارير معلقة حالياً.</p>
                     </div>`,
        );
      } else {
        let tableHtml = `
                     <div class="results-table-container">
                         <table class="results-table">
                             <thead>
                                 <tr>
                                     <th>التاريخ</th>
                                     <th>المشروع</th>
                                     <th>المشرف</th>
                                     <th style="text-align:center;">إجراء</th>
                                 </tr>
                             </thead>
                             <tbody>`;

        reports.forEach((rep) => {
          tableHtml += `
                         <tr>
                             <td style="white-space:nowrap;">${rep.date}</td>
                             <td><strong>${rep.projectName}</strong></td>
                             <td>${rep.supervisor}</td>
                             <td style="text-align:center;">
                                 <button class="btn-small btn-secondary" 
                                         onclick="viewDailyReportDetails('${rep.logId}')">
                                     <i class="fas fa-search"></i> مراجعة
                                 </button>
                             </td>
                         </tr>`;
        });
        container.insertAdjacentHTML(
          "beforeend",
          tableHtml + "</tbody></table></div>",
        );
      }
    }
  } catch (err) {
    console.error("Critical Render Error:", err);
    container.innerHTML = `<div class="error-message" style="display:block;">حدث خطأ في معالجة البيانات: ${err.message}</div>`;
  }
}

/**
 * دالة مساعدة للتعامل مع الضغط على كرت التأخير (تفكيك البيانات وفتح المودال)
 */
window.handleMissingCardClick = function (projName, encodedDates) {
  const dates = JSON.parse(decodeURIComponent(encodedDates));
  if (typeof window.showMissingDatesDetail === "function") {
    window.showMissingDatesDetail(projName, dates);
  } else {
    console.error("Function showMissingDatesDetail not found!");
  }
};

/**
 * دالة فتح تفاصيل الأيام المتأخرة لمشروع معين
 */
window.viewDailyReportDetails = function (logId) {
  const report = currentPendingReports.find((r) => r.logId === logId);
  if (!report) return;

  const firstEntity = report.entities[0];

  // استخراج البيانات مع مراعاة الترحيل الجديد للأعمدة
  const stats = {
    security: firstEntity[20],
    ptw: firstEntity[21],
    hazards: firstEntity[22],
    obs: firstEntity[23],
    equipInt: firstEntity[24], // الداخلي (في مكانه القديم)
    intAudit: firstEntity[25], // رجع مكانه
    extAudit: firstEntity[26], // رجع مكانه
    accInsp: firstEntity[27], // رجع مكانه
    weekly: firstEntity[28], // رجع مكانه
    monthly: firstEntity[29], // رجع مكانه
    drill: firstEntity[36] || 0, // رجع مكانه
    campaigns: firstEntity[37] || 0, // رجع مكانه
    equipExt: firstEntity[38] || 0, // الخارجي (العمود الجديد في الآخر خالص)
    starrt: firstEntity[39] || 0,
  };

  const modalContent = document.querySelector(
    "#report-details-modal .modal-content",
  );
  if (modalContent) {
    modalContent.style.display = "flex";
    modalContent.style.flexDirection = "column";
    modalContent.style.maxHeight = "90vh";
    modalContent.style.overflow = "hidden";
  }

  const body = document.getElementById("report-details-body");

  let html = `
    <div style="background: #f8f9fa; border-right: 4px solid #007bff; padding: 10px; border-radius: 5px; margin-bottom: 15px;">
        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); gap: 10px; font-size: 0.85rem;">
            <div><span style="color:#666;">المشروع:</span> <br><strong>${report.projectName}</strong></div>
            <div><span style="color:#666;">التاريخ:</span> <br><strong>${report.date}</strong></div>
            <div><span style="color:#666;">المشرف:</span> <br><strong>${report.supervisor}</strong></div>
            <div><span style="color:#666;">الوردية:</span> <br><strong>${firstEntity[4]} ساعات</strong></div>
            <div><span style="color:#666;">أفراد الأمن:</span> <br><strong>${stats.security}</strong></div>
        </div>
    </div>

    <h4 style="color: #28a745; margin-bottom: 10px; font-size: 0.95rem;"><i class="fas fa-chart-pie"></i> المؤشرات الاستباقية (Proactive)</h4>
    <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(75px, 1fr)); gap: 8px; margin-bottom: 15px;">
        <div style="background:white; border:1px solid #ddd; border-radius:6px; padding:5px; text-align:center;">
            <div style="font-size:0.7rem; color:#666;">Hazards</div><div style="font-size:1.1rem; font-weight:bold; color:#d32f2f;">${stats.hazards}</div>
        </div>
        <div style="background:white; border:1px solid #ddd; border-radius:6px; padding:5px; text-align:center;">
            <div style="font-size:0.7rem; color:#666;">Site Obs.</div><div style="font-size:1.1rem; font-weight:bold; color:#f57c00;">${stats.obs}</div>
        </div>
        <div style="background:white; border:1px solid #ddd; border-radius:6px; padding:5px; text-align:center;">
            <div style="font-size:0.7rem; color:#666;">PTW</div><div style="font-size:1.1rem; font-weight:bold; color:#1976d2;">${stats.ptw}</div>
        </div>
            <div style="background:white; border:1px solid #ddd; border-radius:6px; padding:5px; text-align:center;">
        <div style="font-size:0.7rem; color:#666;">STARRT</div><div style="font-size:1.1rem; font-weight:bold; color:#1d6f42;">${stats.starrt}</div>
    </div>

        <div style="background:white; border:1px solid #ddd; border-radius:6px; padding:5px; text-align:center;">
            <div style="font-size:0.6rem; color:#666;">Eqp Insp(Int)</div><div style="font-size:1.1rem; font-weight:bold; color:#388e3c;">${stats.equipInt}</div>
        </div>
        <div style="background:white; border:1px solid #ddd; border-radius:6px; padding:5px; text-align:center;">
            <div style="font-size:0.6rem; color:#666;">Eqp Insp(Ext)</div><div style="font-size:1.1rem; font-weight:bold; color:#388e3c;">${stats.equipExt}</div>
        </div>
        <div style="background:white; border:1px solid #ddd; border-radius:6px; padding:5px; text-align:center;">
            <div style="font-size:0.7rem; color:#666;">Int Audit</div><div style="font-size:1.1rem; font-weight:bold; color:#555;">${stats.intAudit}</div>
        </div>
        <div style="background:white; border:1px solid #ddd; border-radius:6px; padding:5px; text-align:center;">
            <div style="font-size:0.7rem; color:#666;">Ext Audit</div><div style="font-size:1.1rem; font-weight:bold; color:#555;">${stats.extAudit}</div>
        </div>
        <div style="background:white; border:1px solid #ddd; border-radius:6px; padding:5px; text-align:center;">
            <div style="font-size:0.7rem; color:#666;">Week Walk</div><div style="font-size:1.1rem; font-weight:bold; color:#673ab7;">${stats.weekly}</div>
        </div>
        <div style="background:white; border:1px solid #ddd; border-radius:6px; padding:5px; text-align:center;">
            <div style="font-size:0.7rem; color:#666;">Month Tour</div><div style="font-size:1.1rem; font-weight:bold; color:#673ab7;">${stats.monthly}</div>
        </div>
        <div style="background:white; border:1px solid #ddd; border-radius:6px; padding:5px; text-align:center;">
            <div style="font-size:0.7rem; color:#666;">Acc Insp</div><div style="font-size:1.1rem; font-weight:bold; color:#009688;">${stats.accInsp}</div>
        </div>
        <div style="background:white; border:1px solid #ddd; border-radius:6px; padding:5px; text-align:center;">
            <div style="font-size:0.7rem; color:#666;">Drills</div><div style="font-size:1.1rem; font-weight:bold; color:#e91e63;">${stats.drill}</div>
        </div>
        <div style="background:white; border:1px solid #ddd; border-radius:6px; padding:5px; text-align:center;">
            <div style="font-size:0.7rem; color:#666;">Campaigns</div><div style="font-size:1.1rem; font-weight:bold; color:#e91e63;">${stats.campaigns}</div>
        </div>
    </div>
    <h4 style="color: #333; margin-bottom: 10px; font-size: 0.95rem;"><i class="fas fa-users"></i> تفاصيل العمالة، التدريب، والإصابات</h4>
    <div class="results-table-container" style="overflow-x: auto; border:1px solid #eee; border-radius:5px;">
        <table class="results-table" style="font-size: 0.75rem; min-width: 900px; margin:0;">
            <thead>
                <tr style="background:#333; color:white;">
                    <th>الجهة</th><th>عمالة</th><th>ساعات</th>
                    <th style="background:#17a2b8;">Train</th><th style="background:#17a2b8;">Induct</th>
                    <th>UA</th><th>UC</th><th>Env.I</th><th>Pos</th>
                    <th style="background:#4a0000;">Fatal</th><th style="background:#4a0000;">LTI</th><th style="background:#4a0000;">MTC</th><th style="background:#4a0000;">FAC</th><th style="background:#4a0000;">NM</th><th style="background:#4a0000;">PD</th><th style="background:#4a0000;">Env.Inc</th>
                </tr>
            </thead>
            <tbody>`;

  report.entities.forEach((row) => {
    let bg = "#fff";
    if (row[5] === "Sewedy") bg = "#f0f8ff";
    if (row[5] === "Security") bg = "#fff8e1";

    let train = row[34] || "0";
    let induct = row[35] || "0";

    html += `
        <tr style="background:${bg}; text-align:center;">
            <td style="font-weight:bold; text-align:right; white-space:nowrap;">${row[6]}</td> 
            <td style="font-weight:bold;">${row[7]}</td>  
            <td>${row[8]}</td>  
            <td style="font-weight:bold; color:#17a2b8;">${train}</td>
            <td style="font-weight:bold; color:#17a2b8;">${induct}</td>
            <td>${row[9]}</td>  
            <td>${row[10]}</td> 
            <td>${row[11]}</td> 
            <td style="color:green;">${row[12]}</td> 
            <td style="font-weight:bold; color:red;">${row[13]}</td> 
            <td style="color:red;">${row[14]}</td> 
            <td style="color:red;">${row[15]}</td> 
            <td style="color:red;">${row[16]}</td> 
            <td style="color:red;">${row[17]}</td> 
            <td style="color:red;">${row[18]}</td> 
            <td style="color:red;">${row[19]}</td> 
        </tr>`;
  });

  html += `</tbody></table></div>`;
  body.innerHTML = html;

  body.style.flexGrow = "1";
  body.style.overflowY = "auto";
  body.style.padding = "10px";

  const footerBtns = document.querySelector(".modal-footer-btns");
  if (footerBtns) {
    footerBtns.style.display = "flex";
    footerBtns.style.flexWrap = "wrap";
    footerBtns.style.gap = "10px";
    footerBtns.style.padding = "15px 10px";
    footerBtns.style.borderTop = "1px solid #eee";
    footerBtns.style.backgroundColor = "#fff";
  }

  const btnApprove = document.getElementById("btn-approve-final");
  const btnReject = document.getElementById("btn-reject-final");

  if (btnApprove) {
    btnApprove.innerHTML = '<i class="fas fa-check-circle"></i> اعتماد التقرير';
    btnApprove.style.flex = "1 1 45%";
    btnApprove.style.minWidth = "140px";
    btnApprove.onclick = () => finalizeAction(logId, "APPROVE");
  }
  if (btnReject) {
    btnReject.innerHTML = '<i class="fas fa-times-circle"></i> رفض التقرير';
    btnReject.style.flex = "1 1 45%";
    btnReject.style.minWidth = "140px";
    btnReject.onclick = () => finalizeAction(logId, "REJECT");
  }

  document.getElementById("report-details-modal").style.display = "flex";
};

async function finalizeAction(logId, action) {
  let notes = "";
  if (action === "REJECT") {
    notes = prompt("اذكر سبب الرفض ليظهر للمشرف:");
    if (notes === null) return; // لو كنسل الـ Prompt
  }

  showLoader(action === "APPROVE" ? "جاري الاعتماد..." : "جاري الرفض...");

  try {
    const res = await callApi("processReportAction", {
      reportId: logId,
      action: action,
      notes: notes,
      userInfo: currentUser,
    });

    // تم تغيير r إلى res هنا
    alert(res.message);

    // 1. إخفاء المودال
    document.getElementById("report-details-modal").style.display = "none";

    // 2. تحديث قائمة التقارير المعلقة فوراً دون إعادة تحميل الصفحة
    await initDailyApprovalsPage();
  } catch (err) {
    console.error("Action Error:", err);
    alert("❌ حدث خطأ: " + err.message);
  } finally {
    hideLoader();
  }
}

// دالة فتح التمديد
window.openExtensionModal = async function () {
  const supervisor = prompt("ادخل اسم المستخدم للمشرف (Username):");
  const proj = prompt("ادخل اسم المشروع:");
  const reason = prompt("سبب فتح التمديد:");
  if (supervisor && proj && reason) {
    const res = await callApi("grantExtension", {
      supervisor,
      proj,
      reason,
      userInfo: currentUser,
    });
    alert(res.message);
  }
};
// دالة تسجيل الإجازة عند الضغط على زر "إجازة" في التنبيهات
// دالة تسجيل الإجازة عند الضغط على زر "إجازة" في التنبيهات
window.registerProjectHoliday = async function (projectName, date) {
  if (
    confirm(
      `هل أنت متأكد من تسجيل يوم ${date} كإجازة لمشروع [${projectName}]؟ سيتم نقله للسجل النهائي فوراً.`,
    )
  ) {
    showLoader("جاري تسجيل الإجازة...");
    try {
      const res = await callApi("markDayAsHoliday", {
        project: projectName,
        date: date,
        userInfo: currentUser,
      });

      // 1. إظهار رسالة النجاح
      alert(res.message);

      // 2. إخفاء النافذة المنبثقة (المودال) فوراً
      const modal = document.getElementById("report-details-modal");
      if (modal) modal.style.display = "none";

      // 3. تحديث لوحة التنبيهات والاعتمادات في الخلفية (عشان اليوم يختفي من المربعات الحمراء)
      await initDailyApprovalsPage();
    } catch (e) {
      alert("خطأ: " + e.message);
    } finally {
      hideLoader();
    }
  }
};

// دالة تسجيل الإجازة العامة (من الزر الأزرق العلوي)
window.markHolidayPrompt = function () {
  const proj = prompt("ادخل اسم المشروع المراد تسجيل إجازة له:");
  const date = document.getElementById("dr-date").value;
  if (proj && date) {
    window.registerProjectHoliday(proj, date);
  }
};

//  الة إغلاق المودال الخاص بالتفاصيل
window.closeReportModal = function () {
  document.getElementById("report-details-modal").style.display = "none";
};

// 1. متغير عالمي مؤقت لحظ قائمy المش ين عشان نهرب من مشكلة الـ JSON في الـ HTML
let tempSupervisorsList = [];

/**
 * دالة فتح تفاصيل الأيام المتأخرة لمشروع معين
 */
window.showMissingDatesDetail = async function (projectName, dates) {
  showLoader("جاري تحميل قائمة المشرفين للمشروع...");
  try {
    // التعديل هنا: نرسل اسم المشروع كـ payload للسيرفر ليقوم بالفلترة
    const resSup = await callApi("getSupervisorsList", {
      projectName: projectName,
    });

    // حفقائمة المفلترة في المتغير العالمي لاستخدامها في البوب أب التالي
    tempSupervisorsList = resSup.list || [];

    if (tempSupervisorsList.length === 0) {
      alert(
        `تنبيه: لا يوجد مشرفين مسجلين مسموح لهم بالوصول لمشروع [${projectName}] في قاعدة البيانات.`,
      );
      // اختياري: يمكنك العودة أو الاستمرار لعرض الجدول حتى لو القائمة فارغة
    }

    let html = `
            <div style="text-align:right; direction:rtl; padding:10px;">
                <p style="margin-bottom:15px; font-size:1.1rem;">
                    إدارة أيام التأخير لمشروع: <strong style="color:var(--primary-color);">${projectName}</strong>
                </p>
                <div class="results-table-container">
                    <table class="results-table">
                        <thead>
                            <tr>
                                <th>تاريخ اليوم المتأخر</th>
                                <th>إجراء سريع</th>
                            </tr>
                        </thead>
                        <tbody>
        `;

    dates.forEach((date) => {
      html += `
                <tr>
                    <td style="font-weight:bold;">${date}</td>
                    <td>
                        <div style="display:flex; gap:8px;">
                            <button class="btn-small" style="background:#28a745; color:white;" onclick="window.registerProjectHoliday('${projectName}', '${date}')">
                                <i class="fas fa-umbrella-beach"></i> إجازة
                            </button>
                            <button class="btn-small" style="background:#007bff; color:white;" onclick="window.promptExtensionForDate('${projectName}', '${date}')">
                                <i class="fas fa-clock"></i> تمديد لمشرف
                            </button>
                        </div>
                    </td>
                </tr>
            `;
    });

    html += `</tbody></table></div></div>`;

    const body = document.getElementById("report-details-body");
    if (body) {
      body.innerHTML = html;
      document.getElementById("modal-report-title").innerText =
        "تفاصيل الأيام غير المسجلة";
      document.getElementById("report-details-modal").style.display = "block";
      const footerBtns = document.querySelector(".modal-footer-btns");
      if (footerBtns) footerBtns.style.display = "none";
    }
  } catch (e) {
    alert("خطأ في تحميل البيانات: " + e.message);
  } finally {
    hideLoader();
  }
};

/**
 * دالة عرض واجهة اختيار المشرف (تستخدم المتغير العالمي tempSupervisorsList)
 */
window.promptExtensionForDate = function (proj, date) {
  if (tempSupervisorsList.length === 0) {
    alert("تنبيه: قائمة المشرفين فارغة.");
    return;
  }

  let options = tempSupervisorsList
    .map((s) => `<option value="${s}">${s}</option>`)
    .join("");

  const modalBody = document.getElementById("report-details-body");
  modalBody.innerHTML = `
        <div style="padding: 10px; text-align: right; direction: rtl;">
            <h4 style="color: var(--primary-color); margin-bottom: 20px;">
                <i class="fas fa-user-clock"></i> تمديد الصلاحية
            </h4>
            <div style="background: #f8f9fa; padding: 15px; border-radius: 8px; border-right: 5px solid #ffc107; margin-bottom: 20px;">
                <p>المشروع: <strong>${proj}</strong> | التاريخ: <strong>${date}</strong></p>
            </div>
            <div class="form-group" style="margin-bottom: 15px;">
                <label>اختر المشرف:</label>
                <select id="selected-supervisor" class="modern-input" style="width:100%; padding:10px;">
                    ${options}
                </select>
            </div>
            <div class="form-group" style="margin-bottom: 25px;">
                <label>سبب التمديد:</label>
                <input type="text" id="extension-reason" class="modern-input" style="width:100%; padding:10px;" placeholder="اكتب السبب هنا...">
            </div>
            <div style="display: flex; gap: 10px;">
                <button class="btn" onclick="window.executeExtension('${proj}', '${date}')" style="flex:2">تأكيد التمديد</button>
                <button class="btn" onclick="initDailyApprovalsPage()" style="background:#666; flex:1">رجوع</button>
            </div>
        </div>
    `;
};

/**
 * تنفيذ عملية التمديد النهائية
 */
window.executeExtension = async function (proj, date) {
  const supervisor = document.getElementById("selected-supervisor").value;
  const reason = document.getElementById("extension-reason").value;

  if (!reason) {
    alert("يرجى كتابة سبب التمديد.");
    return;
  }

  showLoader("جاري الإرسال...");
  try {
    const res = await callApi("grantExtension", {
      proj,
      supervisor,
      reason,
      userInfo: currentUser,
    });
    alert(res.message);
    document.getElementById("report-details-modal").style.display = "none";
    initDailyApprovalsPage(); // تحديث الصفحة الرئيسية للاعتمادات
  } catch (err) {
    alert("خطأ: " + err.message);
  } finally {
    hideLoader();
  }
};

// بوب أب لاختيار المشرف وعمل تمديد
window.promptExtension = function (proj, date, supervisors) {
  let options = supervisors
    .map((s) => `<option value="${s}">${s}</option>`)
    .join("");

  let container = document.getElementById("report-details-body");
  container.innerHTML = `
      <div style="padding:20px; text-align:right;">
          <h4>تمديد صلاحية التسجيل</h4>
          <p>مشروع: ${proj} | تاريخ: ${date}</p>
          <hr>
          <div class="form-group">
              <label>اختر المشرف المسؤول:</label>
              <select id="selected-supervisor" class="modern-input">${options}</select>
          </div>
          <div class="form-group">
              <label>سبب التمديد:</label>
              <input type="text" id="extension-reason" class="modern-input" placeholder="مثال: عطل في الشبكة">
          </div>
          <div style="margin-top:20px; display:flex; gap:10px;">
              <button class="btn" onclick="executeExtension('${proj}', '${date}')">تأكيد التمديد</button>
              <button class="btn" style="background:#666;" onclick="window.closeReportModal()">إلغاء</button>
          </div>
      </div>
  `;
};

/**
 * تنفيذ عملية التمديد وإرسالها للسيرفر
 */
window.executeExtension = async function (proj, date) {
  const supervisor = document.getElementById("selected-supervisor").value;
  const reason = document.getElementById("extension-reason").value;

  if (!reason) {
    alert("يرجى ذكر سبب التمديد أولاً");
    return;
  }

  showLoader("جاري منح الصلاحية...");
  try {
    const res = await callApi("grantExtension", {
      proj: proj,
      supervisor: supervisor,
      reason: reason,
      targetDate: date, // تأكد إن لسطر ده موجود هنا
      userInfo: currentUser,
    });

    alert(res.message);
    document.getElementById("report-details-modal").style.display = "none";
    initDailyApprovalsPage(); // تحديث الصفحة
  } catch (err) {
    alert("خطأ: " + err.message);
  } finally {
    hideLoader();
  }
};
// جلب وعرض التنبيهات للتقارير ال رفوضة
// جلب وعرض الت بيهات للتقارير المرفوضة (نخة متوافقة تماماً مع الموبايل)
async function loadRejectedReportsAlert() {
  const section = document.getElementById("DailyHseReport");
  let alertDiv = document.getElementById("rejected-alerts");

  // إنشاء صندوق التنبيهات لو مش موجود
  if (!alertDiv) {
    alertDiv = document.createElement("div");
    alertDiv.id = "rejected-alerts";
    // نضعه قبn الفورم مباشرة
    const form = document.getElementById("daily-report-form");
    section.insertBefore(alertDiv, form);
  }
  alertDiv.innerHTML = ""; // مسح القديم

  try {
    const res = await callApi("getMyRejectedReports", {
      userInfo: currentUser,
    });

    if (res.status === "success" && res.rejected.length > 0) {
      let html = `
            <div style="background: #fff5f5; color: #721c24; border: 2px solid #f5c6cb; border-radius: 8px; padding: 15px; margin-bottom: 20px; box-shadow: 0 2px 8px rgba(0,0,0,0.1); width: 100%; box-sizing: border-box;">

                <h4 style="margin: 0 0 15px 0; color: #c8102e; font-size: 1.1rem; display: flex; align-items: center; gap: 8px; line-height: 1.4;">
                    <i class="fas fa-exclamation-triangle fa-lg"></i> 
                    <span>تقارير مرفوضة (تحتاج إعادة تسجيل)</span>
                </h4>

                <ul style="padding: 0; margin: 0; list-style: none; display: flex; flex-direction: column; gap: 15px;">`;

      res.rejected.forEach((r) => {
        html += `
                <li style="background: #ffffff; border: 1px solid #f5c6cb; border-radius: 6px; padding: 12px; box-shadow: 0 1px 3px rgba(0,0,0,0.05);">

                    <div style="display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 12px; font-size: 0.9rem;">
                        <span style="background: #f8f9fa; padding: 5px 10px; border-radius: 4px; border: 1px solid #ddd; flex-grow: 1;">
                            <i class="fas fa-project-diagram" style="color: #c8102e;"></i> <strong>المشروع:</strong> ${r.projectName}
                        </span>
                        <span style="background: #f8f9fa; padding: 5px 10px; border-radius: 4px; border: 1px solid #ddd; flex-grow: 1;">
                            <i class="far fa-calendar-alt" style="color: #c8102e;"></i> <strong>التاريخ:</strong> ${r.date}
                        </span>
                    </div>

                    <div style="background: #fdf5f6; border-right: 4px solid #c8102e; padding: 10px; margin-bottom: 15px; border-radius: 4px; font-size: 0.95rem;">
                        <strong style="color: #c8102e;"><i class="fas fa-comment-dots"></i> سبب الرفض/الملاحظات:</strong> 
                        <p style="margin: 5px 0 0 0; color: #333; line-height: 1.5; word-break: break-word;">${r.rejectionNote}</p>
                    </div>

                    <button type="button" class="btn btn-danger" 
                            style="width: 100%; white-space: normal; padding: 12px 10px; font-size: 0.95rem; line-height: 1.4; display: flex; align-items: center; justify-content: center; gap: 8px;" 
                            onclick="deleteRejectedReportFront('${r.logId}')">
                        <i class="fas fa-trash-alt fa-lg"></i>
                        <span>مسح التقرير</span>
                    </button>

                </li>`;
      });

      html += `</ul></div>`;
      alertDiv.innerHTML = html;
    }
  } catch (e) {
    console.error("Failed to load rejected reports", e);
  }
}

// دالة مسح التقرير المرفوض
window.deleteRejectedReportFront = async function (logId) {
  if (
    confirm(
      "هل أنت متأكد من مسح التقرير المرفوض لتبدأ في تسجيله من جديد؟\n(يجب عليك إعادة ملء الفورم بنفس التاريخ)",
    )
  ) {
    showLoader("جاري المسح...");
    try {
      const res = await callApi("deleteRejectedReport", {
        logId: logId,
        userInfo: currentUser,
      });
      alert(res.message);
      loadRejectedReportsAlert(); // تحديث التنبيهات (ستختفي الرسالة إذا لم يتبق تقارير)
    } catch (e) {
      alert(e.message);
    } finally {
      hideLoader();
    }
  }
};
// =================================================================
// --- وحدة سجل التقارير اليومية المعتمدة (Daily Reports Archive) - GLOBAL ---
// =================================================================

// متغير عالمي لتخزين التقارير المجلوبة وعرضها في الطباعة
window.loadedFinalReports = [];

window.initMonitorDailyReportsPage = async function () {
  const monDrProject = document.getElementById("mon-dr-project");
  const monDrResults = document.getElementById("mon-dr-results");
  const monDrBtn = document.getElementById("mon-dr-btn");

  // ربط الزرار بدالة البحث
  if (monDrBtn) {
    monDrBtn.onclick = window.searchFinalDailyReports;

    // --- إضافة زر التقرير المجمع برمجياً تحت زر البحث ---
    if (!document.getElementById("mon-dr-consolidated-btn")) {
      const consBtn = document.createElement("button");
      consBtn.id = "mon-dr-consolidated-btn";
      consBtn.type = "button";
      consBtn.className = "btn";
      consBtn.style.cssText =
        "width: 100%; margin-top: 10px; background-color: #ff9800; color: white;";
      consBtn.innerHTML =
        '<i class="fas fa-chart-pie"></i> استخراج تقرير مُجمّع';
      consBtn.onclick = window.generateConsolidatedDailyReport;
      monDrBtn.parentNode.insertBefore(consBtn, monDrBtn.nextSibling);
    }
  }

  // تعبئة المشاريع من السيرفر
  if (monDrProject && monDrProject.options.length <= 1) {
    monDrProject.innerHTML =
      '<option value="ALL_ACCESSIBLE">جاري التحميل...</option>';
    try {
      const r = await callApi("getInventoryInitData", {
        userInfo: currentUser,
      });
      if (r.status === "success") {
        monDrProject.innerHTML =
          '<option value="ALL_ACCESSIBLE">كل المشاريع المتاحة</option>';
        const userProj = (currentUser.projects || "").toString();
        const acc =
          userProj === "ALL"
            ? r.locations
            : r.locations.filter((p) => userProj.includes(p));
        acc.forEach((p) => monDrProject.add(new Option(p, p)));
      }
    } catch (e) {
      console.error("Error loading projects for archive:", e);
      monDrProject.innerHTML =
        '<option value="ALL_ACCESSIBLE">خطأ في التحميل</option>';
    }
  }

  // تصفير شاشة النتائج
  if (monDrResults && monDrResults.innerHTML.trim() === "") {
    monDrResults.innerHTML =
      '<p style="text-align:center; padding:20px; color:#666;">حدد معايير البحث واضغط عرض السجلات...</p>';
  }
};

window.searchFinalDailyReports = async function () {
  const monDrProject = document.getElementById("mon-dr-project");
  const monDrFrom = document.getElementById("mon-dr-from");
  const monDrTo = document.getElementById("mon-dr-to");
  const monDrResults = document.getElementById("mon-dr-results");

  if (!monDrResults) return;
  monDrResults.innerHTML =
    '<div class="loader-small">جاري البحث وجمع البيانات...</div>';

  const filters = {
    project: monDrProject ? monDrProject.value : "ALL_ACCESSIBLE",
    fromDate: monDrFrom ? monDrFrom.value : "",
    toDate: monDrTo ? monDrTo.value : "",
  };

  try {
    // نستخدم المتغيرات بشكل مباشر بدون window.
    const res = await callApi("getFinalDailyReports", {
      filters,
      userInfo: currentUser,
    });
    if (res.status === "success") {
      window.loadedFinalReports = res.reports;
      window.renderFinalDailyReportsTable(res.reports);
    } else {
      monDrResults.innerHTML = `<p class="error-message">${res.message}</p>`;
    }
  } catch (e) {
    monDrResults.innerHTML = `<p class="error-message">خطأ في الاتصال: ${e.message}</p>`;
  }
};

window.renderFinalDailyReportsTable = function (reports) {
  const monDrResults = document.getElementById("mon-dr-results");
  if (!monDrResults) return;

  if (!reports || reports.length === 0) {
    monDrResults.innerHTML =
      '<p style="text-align:center; padding:20px; color:#c8102e; font-weight:bold;">لا توجد تقارير معتمدة لهذه المعايير.</p>';
    return;
  }

  let html = `
    <div class="results-table-container" style="overflow-x: auto;">
        <table class="results-table" style="font-size:0.9rem; min-width: 600px;">
            <thead>
                <tr>
                    <th>التاريخ</th>
                    <th>المشروع</th>
                    <th>المشرف</th>
                    <th style="text-align:center;">إجمالي العمالة</th>
                    <th style="text-align:center;">إجمالي الساعات</th>
                    <th style="text-align:center;">عرض وطباعة (PDF)</th>
                </tr>
            </thead>
            <tbody>`;

  reports.forEach((rep) => {
    let totalManpower = 0;
    let totalHours = 0;

    if (rep.isHoliday) {
      totalManpower = "-";
      totalHours = "-";
    } else {
      rep.entities.forEach((ent) => {
        totalManpower += parseFloat(ent.manpower || 0);
        totalHours += parseFloat(ent.hours || 0);
      });
    }

    html += `
            <tr>
                <td style="font-weight:bold; white-space:nowrap;">${rep.date}</td>
                <td>${rep.projectName}</td>
                <td>${rep.supervisor}</td>
                <td style="text-align:center; font-weight:bold;">${totalManpower}</td>
                <td style="text-align:center; color:#0056b3;">${totalHours}</td>
                <td style="text-align:center;">
                    ${
                      rep.isHoliday
                        ? `<span class="badge bg-warning" style="color:#856404; background:#fff3cd; border:1px solid #ffeeba;">إجازة / عطلة</span>`
                        : `<button class="btn-small btn-secondary" style="background:#28a745; border:none; color:white; padding:5px 10px; border-radius:4px; cursor:pointer;" onclick="window.printDailyReportPDF('${rep.logId}')">
                            <i class="fas fa-file-pdf"></i> استخراج التقرير
                         </button>`
                    }
                </td>
            </tr>`;
  });

  html += `</tbody></table></div>`;
  monDrResults.innerHTML = html;
};

// =================================================================
// دالة توليد الـ PDF الاحترافي للتقرير اليومي (مفصّل ومصمم بعناية - داخل نافذة منبثقة)
// =================================================================
window.printDailyReportPDF = function (logId) {
  const report = window.loadedFinalReports.find((r) => r.logId === logId);
  if (!report) {
    alert("لم يتم العثور على التقرير المطلوب للطباعة.");
    return;
  }

  const g = report.globalStats;

  let entitiesHtml = "";

  // كائن لجمع كل الإجماليات
  let totals = {
    manpower: 0,
    hours: 0,
    train: 0,
    induct: 0,
    ua: 0,
    uc: 0,
    env: 0,
    pos: 0,
    fatal: 0,
    lti: 0,
    mtc: 0,
    fac: 0,
    nm: 0,
    pd: 0,
    envInc: 0,
  };

  report.entities.forEach((ent) => {
    // جمع الأرقام
    totals.manpower += parseFloat(ent.manpower || 0);
    totals.hours += parseFloat(ent.hours || 0);
    totals.train += parseFloat(ent.train || 0);
    totals.induct += parseFloat(ent.induct || 0);
    totals.ua += parseFloat(ent.ua || 0);
    totals.uc += parseFloat(ent.uc || 0);
    totals.env += parseFloat(ent.env || 0);
    totals.pos += parseFloat(ent.pos || 0);
    totals.fatal += parseFloat(ent.fatal || 0);
    totals.lti += parseFloat(ent.lti || 0);
    totals.mtc += parseFloat(ent.mtc || 0);
    totals.fac += parseFloat(ent.fac || 0);
    totals.nm += parseFloat(ent.nm || 0);
    totals.pd += parseFloat(ent.pd || 0);
    totals.envInc += parseFloat(ent.envInc || 0);

    let bg = "#fff";
    if (ent.category === "Sewedy") bg = "#f0f8ff";
    if (ent.category === "Security") bg = "#fff8e1";

    entitiesHtml += `
        <tr style="background-color: ${bg}; text-align:center;">
            <td style="text-align:right; font-weight:bold;">${ent.name}</td>
            <td style="font-weight:bold;">${ent.manpower}</td>
            <td>${ent.hours}</td>
            <td style="color:#17a2b8; font-weight:bold;">${ent.train}</td>
            <td style="color:#17a2b8; font-weight:bold;">${ent.induct}</td>
            <td>${ent.ua}</td>
            <td>${ent.uc}</td>
            <td>${ent.env}</td>
            <td style="color:green; font-weight:bold;">${ent.pos}</td>
            <td style="background:#fff5f5; color:red; font-weight:bold;">${ent.fatal}</td>
            <td style="background:#fff5f5; color:red;">${ent.lti}</td>
            <td style="background:#fff5f5; color:red;">${ent.mtc}</td>
            <td style="background:#fff5f5; color:red;">${ent.fac}</td>
            <td style="background:#fff5f5; color:red;">${ent.nm}</td>
            <td style="background:#fff5f5; color:red;">${ent.pd}</td>
            <td style="background:#fff5f5; color:red;">${ent.envInc}</td>
        </tr>`;
  });

  const printerUser = window.currentUser
    ? window.currentUser.username
    : "النظام";

  // قالب الـ HTML للتقرير
  const htmlTemplate = `
    <!DOCTYPE html>
    <html lang="ar" dir="rtl">
    <head>
        <meta charset="UTF-8">
        <title>Daily HSE Report - ${report.projectName}</title>
        <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;800&display=swap" rel="stylesheet">
        <style>
            @page { size: A4 landscape; margin: 1cm; }
            body { font-family: 'Cairo', sans-serif; margin: 0; padding: 0; color: #2C2A29; line-height: 1.4; font-size: 12px; }

            .pdf-header { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 4px solid #C8102E; padding-bottom: 10px; margin-bottom: 15px; }
            .header-info h1 { color: #C8102E; margin: 0; font-size: 22px; font-weight: 800; text-transform: uppercase; }
            .header-info p { margin: 3px 0 0 0; font-size: 13px; color: #555; font-weight: 600; }
            .logo-container img { height: 60px; }

            .info-bar { background-color: #f8f9fa; padding: 10px 15px; border-radius: 6px; border-right: 5px solid #007bff; margin-bottom: 15px; display: flex; justify-content: space-between; border: 1px solid #eee; }
            .info-bar div { display: flex; flex-direction: column; }
            .info-bar span { color: #666; font-size: 11px; }
            .info-bar strong { font-size: 14px; color: #333; }

            .section-title { background: #333; color: #fff; padding: 5px 10px; font-size: 14px; border-radius: 4px; margin: 15px 0 10px 0; -webkit-print-color-adjust: exact; display:inline-block; }

            .stats-grid { display: grid; grid-template-columns: repeat(7, 1fr); gap: 5px; margin-bottom: 20px; }
            .stat-box { border: 1px solid #ddd; padding: 8px 5px; text-align: center; border-radius: 4px; background: #fff; }
            .stat-box .title { font-size: 10px; color: #666; font-weight: bold; margin-bottom: 5px; }
            .stat-box .val { font-size: 18px; font-weight: 800; color: #C8102E; }

            table { width: 100%; border-collapse: collapse; margin-bottom: 15px; font-size: 11px; }
            th { background-color: #e9ecef !important; color: #333; font-weight: bold; border: 1px solid #ccc; padding: 8px 5px; text-align: center; -webkit-print-color-adjust: exact; }
            td { border: 1px solid #ddd; padding: 6px 5px; text-align: center; }
            .table-totals { background-color: #2C2A29 !important; color: white !important; font-weight: bold; -webkit-print-color-adjust: exact; }
            .table-totals td { border-color: #555; }

            .pdf-footer { position: fixed; bottom: 0; left: 0; width: 100%; font-size: 10px; color: #888; border-top: 1px dashed #ccc; padding-top: 5px; display: flex; justify-content: space-between; }
        </style>
    </head>
    <body>
        <div class="pdf-header">
            <div class="header-info">
                <h1>HSE Daily Report</h1>
                <p>التقرير اليومى للسلامة والصحة المهنية والبيئة</p>
            </div>
            <div class="logo-container"><img src="../turnkey.png"></div>
        </div>

        <div class="info-bar">
            <div><span>المشروع (Project)</span><strong>${report.projectName}</strong></div>
            <div><span>التاريخ (Date)</span><strong>${report.date}</strong></div>
            <div><span>مشرف السلامة (HSE Supervisor)</span><strong>${report.supervisor}</strong></div>
            <div><span>ساعات الوردية (Shift)</span><strong>${report.shift} ساعات</strong></div>
        </div>

        <div class="section-title">المؤشرات الاستباقية (Proactive Indicators)</div>
        <div class="stats-grid">
            <div class="stat-box"><div class="title">PTW</div><div class="val" style="color:#1976d2">${g.ptw}</div></div>
            <div class="stat-box"><div class="title">STARRT Cards</div><div class="val" style="color:#1d6f42">${g.starrt || 0}</div></div>
            <div class="stat-box"><div class="title">Hazards</div><div class="val">${g.hazards}</div></div>
            <div class="stat-box"><div class="title">Observations</div><div class="val" style="color:#f57c00">${g.obs}</div></div>
            <div class="stat-box"><div class="title">Equip. (Int)</div><div class="val" style="color:#388e3c">${g.equipInspectionInt || g.equipInt || 0}</div></div>
            <div class="stat-box"><div class="title">Equip. (Ext)</div><div class="val" style="color:#388e3c">${g.equipInspectionExt || g.equipExt || 0}</div></div>
            <div class="stat-box"><div class="title">Internal Audit</div><div class="val" style="color:#555">${g.intAudit}</div></div>
            <div class="stat-box"><div class="title">External Audit</div><div class="val" style="color:#555">${g.extAudit}</div></div>
            <div class="stat-box"><div class="title">Accomp. Insp.</div><div class="val" style="color:#009688">${g.accInsp}</div></div>
            <div class="stat-box"><div class="title">Weekly Walk</div><div class="val" style="color:#673ab7">${g.weekly}</div></div>
            <div class="stat-box"><div class="title">Monthly Tour</div><div class="val" style="color:#673ab7">${g.monthly}</div></div>
            <div class="stat-box"><div class="title">Security</div><div class="val" style="color:#000">${g.security}</div></div>
            <div class="stat-box"><div class="title">Drills</div><div class="val" style="color:#e91e63">${g.drill || 0}</div></div>
            <div class="stat-box"><div class="title">Campaigns</div><div class="val" style="color:#e91e63">${g.campaigns || 0}</div></div>
        </div>

        <div class="section-title">تفاصيل العمالة والإصابات والملاحظات (Entities Breakdown)</div>
        <table>
            <thead>
                <tr>
                    <th rowspan="2" style="width:20%">الجهة (Entity)</th>
                    <th rowspan="2">Manpower</th>
                    <th rowspan="2">Hours</th>
                    <th colspan="2" style="background:#d1ecf1 !important;">Training</th>
                    <th colspan="4">Observations</th>
                    <th colspan="7" style="background:#f8d7da !important; color:#721c24;">Incidents</th>
                </tr>
                <tr>
                    <th style="background:#d1ecf1 !important;">Reg</th>
                    <th style="background:#d1ecf1 !important;">Ind</th>
                    <th>UA</th><th>UC</th><th>Env</th><th>Pos</th>
                    <th style="background:#f8d7da !important; color:#721c24;">Fat</th>
                    <th style="background:#f8d7da !important; color:#721c24;">LTI</th>
                    <th style="background:#f8d7da !important; color:#721c24;">MTC</th>
                    <th style="background:#f8d7da !important; color:#721c24;">FAC</th>
                    <th style="background:#f8d7da !important; color:#721c24;">NM</th>
                    <th style="background:#f8d7da !important; color:#721c24;">PD</th>
                    <th style="background:#f8d7da !important; color:#721c24;">Env.Inc</th>
                </tr>
            </thead>
            <tbody>
                ${entitiesHtml}
                <tr class="table-totals">
                    <td style="text-align:right;">الإجمالي الكلي (Grand Total)</td>
                    <td>${totals.manpower}</td>
                    <td>${totals.hours}</td>
                    <td>${totals.train}</td>
                    <td>${totals.induct}</td>
                    <td>${totals.ua}</td>
                    <td>${totals.uc}</td>
                    <td>${totals.env}</td>
                    <td>${totals.pos}</td>
                    <td style="color:#ff6b6b;">${totals.fatal}</td>
                    <td style="color:#ff6b6b;">${totals.lti}</td>
                    <td style="color:#ff6b6b;">${totals.mtc}</td>
                    <td style="color:#ff6b6b;">${totals.fac}</td>
                    <td style="color:#ff6b6b;">${totals.nm}</td>
                    <td style="color:#ff6b6b;">${totals.pd}</td>
                    <td style="color:#ff6b6b;">${totals.envInc}</td>
                </tr>
            </tbody>
        </table>

        <div class="pdf-footer">
            <span>HSE Digitalization System - Turnkey Projects</span>
            <span>مستخرج بواسطة: ${printerUser}</span>
            <span>تاريخ الطباعة: ${new Date().toLocaleString("ar-EG")}</span>
        </div>

        <script>
            // تفعيل الطباعة التلقائية بمجرد فتح النافذة
            window.onload = function() { setTimeout(() => { window.print(); }, 500); };
        <\/script>
    </body>
    </html>`;

  // -------------------------------------------------------------
  // منطق النافذة المنبثقة (Modal/Iframe) لعرض التقرير
  // -------------------------------------------------------------

  // 1. البحث عن النافذة المنبثقة، ولو مش موجودة نصنعها
  let printModal = document.getElementById("dr-pdf-modal");
  if (!printModal) {
    printModal = document.createElement("div");
    printModal.id = "dr-pdf-modal";
    printModal.style.cssText = `
            position: fixed; top: 0; left: 0; width: 100%; height: 100%;
            background: rgba(0,0,0,0.8); z-index: 9999;
            display: none; align-items: center; justify-content: center;
            flex-direction: column; backdrop-filter: blur(4px);
        `;

    printModal.innerHTML = `
            <div style="width: 95%; max-width: 1200px; background: #fff; border-radius: 8px; overflow: hidden; display: flex; flex-direction: column; height: 90vh; box-shadow: 0 10px 30px rgba(0,0,0,0.5);">

                <div style="background: #C8102E; color: white; padding: 12px 20px; display: flex; justify-content: space-between; align-items: center;">
                    <h3 style="margin: 0; font-size: 1.2rem; font-family: 'Cairo', sans-serif;"><i class="fas fa-file-pdf"></i> معاينة التقرير للطباعة</h3>
                    <div style="display: flex; gap: 15px; align-items: center;">
                        <button onclick="document.getElementById('dr-pdf-iframe').contentWindow.print()" style="background: #fff; color: #C8102E; border: none; padding: 6px 15px; border-radius: 4px; cursor: pointer; font-weight: bold; font-family: 'Cairo', sans-serif; transition: 0.2s;">
                            <i class="fas fa-print"></i> طباعة الآن
                        </button>
                        <button onclick="document.getElementById('dr-pdf-modal').style.display='none'" style="background: transparent; border: none; color: white; font-size: 1.8rem; cursor: pointer; line-height: 1;">&times;</button>
                    </div>
                </div>

                <iframe id="dr-pdf-iframe" style="width: 100%; height: 100%; border: none; flex-grow: 1; background: #fdfdfd;"></iframe>
            </div>
        `;
    document.body.appendChild(printModal);
  }

  // 2. إظهار اناذة المنبثقة
  printModal.style.display = "flex";

  // 3. كتابة كود الـ HTML بداخل الـ iframe
  const iframe = document.getElementById("dr-pdf-iframe");
  const doc = iframe.contentWindow.document;
  doc.open();
  doc.write(htmlTemplate);
  doc.close();
};
window.generateConsolidatedDailyReport = function () {
  const reports = window.loadedFinalReports;

  if (!reports || reports.length === 0) {
    alert(
      "الرجاء الضغط على 'عرض السجلات' أولاً لجلب البيانات للفترة المطلوبة.",
    );
    return;
  }

  // 1. كائنات لتجميع البيانات (تمت إضافة starrt)
  let aggGlobal = {
    security: 0,
    ptw: 0,
    starrt: 0,
    hazards: 0,
    obs: 0,
    equipInt: 0,
    equipExt: 0,
    intAudit: 0,
    extAudit: 0,
    accInsp: 0,
    weekly: 0,
    monthly: 0,
    drill: 0,
    campaigns: 0,
  };

  let aggEntities = {
    Sewedy: {
      name: "إجمالي السويدي",
      manpower: 0,
      hours: 0,
      train: 0,
      induct: 0,
      ua: 0,
      uc: 0,
      env: 0,
      pos: 0,
      fatal: 0,
      lti: 0,
      mtc: 0,
      fac: 0,
      nm: 0,
      pd: 0,
      envInc: 0,
      bg: "#f0f8ff",
    },
    Contractors: {
      name: "إجمالي مقاولي الباطن",
      manpower: 0,
      hours: 0,
      train: 0,
      induct: 0,
      ua: 0,
      uc: 0,
      env: 0,
      pos: 0,
      fatal: 0,
      lti: 0,
      mtc: 0,
      fac: 0,
      nm: 0,
      pd: 0,
      envInc: 0,
      bg: "#fff",
    },
    Security: {
      name: "إجمالي طاقم الأمن",
      manpower: 0,
      hours: 0,
      train: 0,
      induct: 0,
      ua: 0,
      uc: 0,
      env: 0,
      pos: 0,
      fatal: 0,
      lti: 0,
      mtc: 0,
      fac: 0,
      nm: 0,
      pd: 0,
      envInc: 0,
      bg: "#fff8e1",
    },
  };

  let totalProjectsSet = new Set();
  let projectManpowerStats = {};

  // 2. عملية التجميع الدقيقة
  reports.forEach((r) => {
    if (r.isHoliday) return;

    const proj = r.projectName;
    totalProjectsSet.add(proj);

    if (!projectManpowerStats[proj]) {
      projectManpowerStats[proj] = {
        daysCount: 0,
        maxSewedy: 0,
        sumContractors: 0,
        sumSecurity: 0,
      };
    }

    projectManpowerStats[proj].daysCount++;

    // تجميع المؤشرات (تراكمي عادي)
    aggGlobal.ptw += parseFloat(r.globalStats.ptw || 0);
    aggGlobal.starrt += parseFloat(r.globalStats.starrt || 0);
    aggGlobal.hazards += parseFloat(r.globalStats.hazards || 0);
    aggGlobal.obs += parseFloat(r.globalStats.obs || 0);
    aggGlobal.equipInt += parseFloat(
      r.globalStats.equipInspectionInt || r.globalStats.equipInt || 0,
    );
    aggGlobal.equipExt += parseFloat(
      r.globalStats.equipInspectionExt || r.globalStats.equipExt || 0,
    );
    aggGlobal.intAudit += parseFloat(r.globalStats.intAudit || 0);
    aggGlobal.extAudit += parseFloat(r.globalStats.extAudit || 0);
    aggGlobal.accInsp += parseFloat(r.globalStats.accInsp || 0);
    aggGlobal.weekly += parseFloat(r.globalStats.weekly || 0);
    aggGlobal.monthly += parseFloat(r.globalStats.monthly || 0);
    aggGlobal.security += parseFloat(r.globalStats.security || 0);
    aggGlobal.drill += parseFloat(r.globalStats.drill || 0);
    aggGlobal.campaigns += parseFloat(r.globalStats.campaigns || 0);

    let dailySewedy = 0;
    let dailyContractors = 0;
    let dailySecurity = 0;

    r.entities.forEach((ent) => {
      let target = aggEntities.Contractors;
      let val = parseFloat(ent.manpower || 0);

      if (ent.category === "Sewedy") {
        target = aggEntities.Sewedy;
        dailySewedy += val;
      } else if (ent.category === "Security") {
        target = aggEntities.Security;
        dailySecurity += val;
      } else {
        dailyContractors += val;
      }

      target.hours += parseFloat(ent.hours || 0);
      target.train += parseFloat(ent.train || 0);
      target.induct += parseFloat(ent.induct || 0);
      target.ua += parseFloat(ent.ua || 0);
      target.uc += parseFloat(ent.uc || 0);
      target.env += parseFloat(ent.env || 0);
      target.pos += parseFloat(ent.pos || 0);
      target.fatal += parseFloat(ent.fatal || 0);
      target.lti += parseFloat(ent.lti || 0);
      target.mtc += parseFloat(ent.mtc || 0);
      target.fac += parseFloat(ent.fac || 0);
      target.nm += parseFloat(ent.nm || 0);
      target.pd += parseFloat(ent.pd || 0);
      target.envInc += parseFloat(ent.envInc || 0);
    });

    if (dailySewedy > projectManpowerStats[proj].maxSewedy) {
      projectManpowerStats[proj].maxSewedy = dailySewedy;
    }
    projectManpowerStats[proj].sumContractors += dailyContractors;
    projectManpowerStats[proj].sumSecurity += dailySecurity;
  });

  // 3. حساب العمالة النهائية بتجميع نتائج المشاريع
  let finalSewedyManpower = 0;
  let finalContractorsManpower = 0;
  let finalSecurityManpower = 0;

  Object.values(projectManpowerStats).forEach((pStats) => {
    finalSewedyManpower += pStats.maxSewedy;
    if (pStats.daysCount > 0) {
      finalContractorsManpower += Math.round(
        pStats.sumContractors / pStats.daysCount,
      );
      finalSecurityManpower += Math.round(
        pStats.sumSecurity / pStats.daysCount,
      );
    }
  });

  aggEntities.Sewedy.manpower = finalSewedyManpower;
  aggEntities.Contractors.manpower = finalContractorsManpower;
  aggEntities.Security.manpower = finalSecurityManpower;

  // 4. بناء صفوف الجدول والـ Grand Total
  let entitiesHtml = "";
  let grandTotals = {
    manpower: 0,
    hours: 0,
    train: 0,
    induct: 0,
    ua: 0,
    uc: 0,
    env: 0,
    pos: 0,
    fatal: 0,
    lti: 0,
    mtc: 0,
    fac: 0,
    nm: 0,
    pd: 0,
    envInc: 0,
  };

  Object.values(aggEntities).forEach((ent) => {
    if (ent.manpower === 0 && ent.hours === 0) return;

    Object.keys(grandTotals).forEach((key) => (grandTotals[key] += ent[key]));

    let calcNote = ent.name.includes("السويدي")
      ? '<span style="font-size:8px; color:#888;">(مجموع Max)</span>'
      : '<span style="font-size:8px; color:#888;">(مجموع Avg)</span>';

    entitiesHtml += `
        <tr style="background-color: ${ent.bg}; text-align:center;">
            <td style="text-align:right; font-weight:bold;">${ent.name}</td>
            <td style="font-weight:bold; font-size:1.1em;">${ent.manpower} ${calcNote}</td>
            <td>${ent.hours}</td>
            <td style="color:#17a2b8; font-weight:bold;">${ent.train}</td>
            <td style="color:#17a2b8; font-weight:bold;">${ent.induct}</td>
            <td>${ent.ua}</td>
            <td>${ent.uc}</td>
            <td>${ent.env}</td>
            <td style="color:green; font-weight:bold;">${ent.pos}</td>
            <td style="background:#fff5f5; color:red; font-weight:bold;">${ent.fatal}</td>
            <td style="background:#fff5f5; color:red;">${ent.lti}</td>
            <td style="background:#fff5f5; color:red;">${ent.mtc}</td>
            <td style="background:#fff5f5; color:red;">${ent.fac}</td>
            <td style="background:#fff5f5; color:red;">${ent.nm}</td>
            <td style="background:#fff5f5; color:red;">${ent.pd}</td>
            <td style="background:#fff5f5; color:red;">${ent.envInc}</td>
        </tr>`;
  });

  // 5. إعداد الطباعة والقالب
  const projSelect = document.getElementById("mon-dr-project");
  const titleProject =
    projSelect.value === "ALL_ACCESSIBLE"
      ? `مُجمّع لـ (${totalProjectsSet.size}) مشاريع`
      : projSelect.value;

  let dateRange = "الفترة المحددة";
  const dFrom = document.getElementById("mon-dr-from").value;
  const dTo = document.getElementById("mon-dr-to").value;
  if (dFrom && dTo) dateRange = `من ${dFrom} إلى ${dTo}`;
  else if (dFrom) dateRange = `بدءاً من ${dFrom}`;
  else if (dTo) dateRange = `حتى ${dTo}`;

  const printerUser = window.currentUser
    ? window.currentUser.username
    : "النظام";

  const htmlTemplate = `
    <!DOCTYPE html>
    <html lang="ar" dir="rtl">
    <head>
        <meta charset="UTF-8">
        <title>Consolidated HSE Report</title>
        <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;800&display=swap" rel="stylesheet">
        <style>
            @page { size: A4 landscape; margin: 1cm; }
            body { font-family: 'Cairo', sans-serif; margin: 0; padding: 0; color: #2C2A29; line-height: 1.4; font-size: 12px; }
            .pdf-header { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 4px solid #ff9800; padding-bottom: 10px; margin-bottom: 15px; }
            .header-info h1 { color: #ff9800; margin: 0; font-size: 22px; font-weight: 800; text-transform: uppercase; }
            .header-info p { margin: 3px 0 0 0; font-size: 13px; color: #555; font-weight: 600; }
            .logo-container img { height: 60px; }
            .info-bar { background-color: #fff9f0; padding: 10px 15px; border-radius: 6px; border-right: 5px solid #ff9800; margin-bottom: 15px; display: flex; justify-content: space-between; border: 1px solid #ffeeba; }
            .info-bar div { display: flex; flex-direction: column; }
            .info-bar span { color: #666; font-size: 11px; }
            .info-bar strong { font-size: 14px; color: #333; }
            .section-title { background: #333; color: #fff; padding: 5px 10px; font-size: 14px; border-radius: 4px; margin: 15px 0 10px 0; -webkit-print-color-adjust: exact; display:inline-block; }
            .stats-grid { display: grid; grid-template-columns: repeat(7, 1fr); gap: 6px; margin-bottom: 20px; }
            .stat-box { border: 1px solid #ddd; padding: 8px 5px; text-align: center; border-radius: 4px; background: #fff; box-shadow: 0 2px 4px rgba(0,0,0,0.02);}
            .stat-box .title { font-size: 10px; color: #666; font-weight: bold; margin-bottom: 5px; }
            .stat-box .val { font-size: 18px; font-weight: 800; color: #ff9800; }
            table { width: 100%; border-collapse: collapse; margin-bottom: 15px; font-size: 11px; }
            th { background-color: #e9ecef !important; color: #333; font-weight: bold; border: 1px solid #ccc; padding: 8px 5px; text-align: center; -webkit-print-color-adjust: exact; }
            td { border: 1px solid #ddd; padding: 6px 5px; text-align: center; }
            .table-totals { background-color: #2C2A29 !important; color: white !important; font-weight: bold; -webkit-print-color-adjust: exact; }
            .table-totals td { border-color: #555; }
            .pdf-footer { position: fixed; bottom: 0; left: 0; width: 100%; font-size: 10px; color: #888; border-top: 1px dashed #ccc; padding-top: 5px; display: flex; justify-content: space-between; }
        </style>
    </head>
    <body>
        <div class="pdf-header">
            <div class="header-info">
                <h1 style="color:#ff9800;">CONSOLIDATED HSE REPORT</h1>
                <p>التقرير التجميعي للسلامة والصحة المهنية والبيئة</p>
            </div>
            <div class="logo-container"><img src="../turnkey.png"></div>
        </div>

        <div class="info-bar">
            <div><span>نطاق المشاريع</span><strong>${titleProject}</strong></div>
            <div><span>الفترة الزمنية</span><strong>${dateRange}</strong></div>
            <div><span>إجمالي التقارير المدمجة</span><strong>${reports.length} تقارير</strong></div>
        </div>

        <div class="section-title">إجمالي المؤشرات الاستباقية خلال الفترة (Proactive Indicators)</div>
        <div class="stats-grid">
            <div class="stat-box"><div class="title">PTW</div><div class="val" style="color:#1976d2">${aggGlobal.ptw}</div></div>
            <div class="stat-box"><div class="title">STARRT Cards</div><div class="val" style="color:#1d6f42">${aggGlobal.starrt}</div></div>
            <div class="stat-box"><div class="title">Hazards</div><div class="val">${aggGlobal.hazards}</div></div>
            <div class="stat-box"><div class="title">Observations</div><div class="val" style="color:#f57c00">${aggGlobal.obs}</div></div>
            <div class="stat-box"><div class="title">Equip. (Int)</div><div class="val" style="color:#388e3c">${aggGlobal.equipInt}</div></div>
            <div class="stat-box"><div class="title">Equip. (Ext)</div><div class="val" style="color:#388e3c">${aggGlobal.equipExt}</div></div>
            <div class="stat-box"><div class="title">Internal Audit</div><div class="val" style="color:#555">${aggGlobal.intAudit}</div></div>
            <div class="stat-box"><div class="title">External Audit</div><div class="val" style="color:#555">${aggGlobal.extAudit}</div></div>
            <div class="stat-box"><div class="title">Accomp. Insp.</div><div class="val" style="color:#009688">${aggGlobal.accInsp}</div></div>
            <div class="stat-box"><div class="title">Weekly Walk</div><div class="val" style="color:#673ab7">${aggGlobal.weekly}</div></div>
            <div class="stat-box"><div class="title">Monthly Tour</div><div class="val" style="color:#673ab7">${aggGlobal.monthly}</div></div>
            <div class="stat-box"><div class="title">Security</div><div class="val" style="color:#000">${aggGlobal.security}</div></div>
            <div class="stat-box"><div class="title">Drills</div><div class="val" style="color:#e91e63">${aggGlobal.drill || 0}</div></div>
            <div class="stat-box"><div class="title">Campaigns</div><div class="val" style="color:#e91e63">${aggGlobal.campaigns || 0}</div></div>
        </div>

        <div class="section-title">إجمالي العمالة والإصابات والملاحظات خلال الفترة</div>
        <table>
            <thead>
                <tr>
                    <th rowspan="2" style="width:20%">الجهة (Category)</th>
                    <th rowspan="2">Total Manpower</th>
                    <th rowspan="2">Total Hours</th>
                    <th colspan="2" style="background:#d1ecf1 !important;">Training</th>
                    <th colspan="4">Observations</th>
                    <th colspan="7" style="background:#f8d7da !important; color:#721c24;">Incidents</th>
                </tr>
                <tr>
                    <th style="background:#d1ecf1 !important;">Reg</th>
                    <th style="background:#d1ecf1 !important;">Ind</th>
                    <th>UA</th><th>UC</th><th>Env</th><th>Pos</th>
                    <th style="background:#f8d7da !important; color:#721c24;">Fat</th>
                    <th style="background:#f8d7da !important; color:#721c24;">LTI</th>
                    <th style="background:#f8d7da !important; color:#721c24;">MTC</th>
                    <th style="background:#f8d7da !important; color:#721c24;">FAC</th>
                    <th style="background:#f8d7da !important; color:#721c24;">NM</th>
                    <th style="background:#f8d7da !important; color:#721c24;">PD</th>
                    <th style="background:#f8d7da !important; color:#721c24;">Env.Inc</th>
                </tr>
            </thead>
            <tbody>
                ${entitiesHtml}
                <tr class="table-totals">
                    <td style="text-align:right;">الإجمالي الكلي (Grand Total)</td>
                    <td>${grandTotals.manpower}</td>
                    <td>${grandTotals.hours}</td>
                    <td>${grandTotals.train}</td>
                    <td>${grandTotals.induct}</td>
                    <td>${grandTotals.ua}</td>
                    <td>${grandTotals.uc}</td>
                    <td>${grandTotals.env}</td>
                    <td>${grandTotals.pos}</td>
                    <td style="color:#ff6b6b;">${grandTotals.fatal}</td>
                    <td style="color:#ff6b6b;">${grandTotals.lti}</td>
                    <td style="color:#ff6b6b;">${grandTotals.mtc}</td>
                    <td style="color:#ff6b6b;">${grandTotals.fac}</td>
                    <td style="color:#ff6b6b;">${grandTotals.nm}</td>
                    <td style="color:#ff6b6b;">${grandTotals.pd}</td>
                    <td style="color:#ff6b6b;">${grandTotals.envInc}</td>
                </tr>
            </tbody>
        </table>

        <div class="pdf-footer">
            <span>HSE Digitalization System - Turnkey Projects</span>
            <span>مستخرج بواسطة: ${printerUser}</span>
            <span>تاريخ الطباعة: ${new Date().toLocaleString("ar-EG")}</span>
        </div>

        <script>
            window.onload = function() { setTimeout(() => { window.print(); }, 500); };
        <\/script>
    </body>
    </html>`;

  // 6. عرض في النافذة المنبثقة
  let printModal = document.getElementById("dr-pdf-modal");
  if (!printModal) {
    printModal = document.createElement("div");
    printModal.id = "dr-pdf-modal";
    printModal.style.cssText = `
            position: fixed; top: 0; left: 0; width: 100%; height: 100%;
            background: rgba(0,0,0,0.8); z-index: 9999;
            display: none; align-items: center; justify-content: center;
            flex-direction: column; backdrop-filter: blur(4px);
        `;
    document.body.appendChild(printModal);
  }

  printModal.innerHTML = `
        <div style="width: 95%; max-width: 1200px; background: #fff; border-radius: 8px; overflow: hidden; display: flex; flex-direction: column; height: 90vh; box-shadow: 0 10px 30px rgba(0,0,0,0.5);">
            <div style="background: #ff9800; color: white; padding: 12px 20px; display: flex; justify-content: space-between; align-items: center;" id="dr-pdf-modal-header">
                <h3 style="margin: 0; font-size: 1.2rem; font-family: 'Cairo', sans-serif;"><i class="fas fa-chart-pie"></i> معاينة التقرير المُجمّع</h3>
                <div style="display: flex; gap: 15px; align-items: center;">
                    <button onclick="document.getElementById('dr-pdf-iframe').contentWindow.print()" style="background: #fff; color: #ff9800; border: none; padding: 6px 15px; border-radius: 4px; cursor: pointer; font-weight: bold; font-family: 'Cairo', sans-serif; transition: 0.2s;" id="dr-pdf-print-btn">
                        <i class="fas fa-print"></i> طباعة الآن
                    </button>
                    <button onclick="document.getElementById('dr-pdf-modal').style.display='none'" style="background: transparent; border: none; color: white; font-size: 1.8rem; cursor: pointer; line-height: 1;">&times;</button>
                </div>
            </div>
            <iframe id="dr-pdf-iframe" style="width: 100%; height: 100%; border: none; flex-grow: 1; background: #fdfdfd;"></iframe>
        </div>
    `;

  printModal.style.display = "flex";
  const iframe = document.getElementById("dr-pdf-iframe");
  const doc = iframe.contentWindow.document;
  doc.open();
  doc.write(htmlTemplate);
  doc.close();
};


// =================================================================
// دالة طباعة تقرير المخالفات (HSE Violation Report - Formal PDF)
// =================================================================
window.printViolationPDF = async function (vioId) {
  showLoader("جاري تجهيز التقرير للطباعة...");

  try {
    const response = await callApi("getViolationFullDetails", { vioId: vioId });

    if (response.status !== "success") {
      throw new Error(response.message);
    }

    const data = response.data;

    // تجهيز علامات الصح بناءً على مستوى المخالفة (☑ للنشط، ☐ للغير نشط)
    const checkLvl1 = data.level === "Level 1" ? "☑" : "☐";
    const checkLvl2 = data.level === "Level 2" ? "☑" : "☐";
    const checkLvl3 = data.level === "Level 3" ? "☑" : "☐";

    // تجهيز جدول الجزاءات (يظهر فقط إذا كان هناك جزاءات Level 3)
    let penaltyTableHtml = "";
    if (data.level === "Level 3") {
      let rowsHtml = "";
      let unitLabel =
        data.type === "موظف" || data.type === "Employee" ? "يوم" : "جنيه";

      // إذا كان هناك بنود مفصلة من السيرفر
      if (data.items && data.items.length > 0) {
        data.items.forEach((item, index) => {
          let actionText =
            parseFloat(item.appliedValue) > 0
              ? `خصم (${item.appliedValue}) ${unitLabel}`
              : "إجراء إداري";
          rowsHtml += `
                    <tr>
                        <td style="text-align:center; font-weight:bold;">${index + 1}</td>
                        <td style="text-align:center; font-weight:bold; color:#c8102e;">${actionText}</td>
                        <td style="text-align:right; padding-right: 10px;">${item.appliedText}</td>
                    </tr>`;
        });
      } else {
        // بديل في حالة عدم وجود بنود مفصلة (للتقارير القديمة)
        rowsHtml = `
                <tr>
                    <td style="text-align:center; font-weight:bold;">1</td>
                    <td style="text-align:center; font-weight:bold; color:#c8102e;">
                        ${data.totalValue > 0 ? "خصم (" + data.totalValue + ") " + unitLabel : "إجراء إداري"}
                    </td>
                    <td style="text-align:right; padding-right: 10px;">${data.detailsText || "-"}</td>
                </tr>`;
      }

      // تجميع الجدول مع صف الإجمالي
      penaltyTableHtml = `
                <table class="form-table penalty-table" style="margin-top: 15px;">
                    <tr class="header-row">
                        <td style="width: 5%;">#</td>
                        <td style="width: 35%;">The Disciplinary Actions<br>الجزاء الإداري المطبق</td>
                        <td style="width: 60%;">Penalty List Clause<br>بند لائحة الجزاءات المطبق</td>
                    </tr>
                    ${rowsHtml}
                    <tr style="background-color: #f1f1f1;">
                        <td colspan="2" style="text-align:left; font-weight:bold; padding-left: 15px; color:#c8102e; font-size: 14px;">الإجمالي الكلي للخصم (Total Penalty)</td>
                        <td style="text-align:center; font-weight:bold; color:#c8102e; font-size: 15px;">
                            ${data.totalValue > 0 ? data.totalValue + " " + unitLabel : "إجراء إداري فقط"}
                        </td>
                    </tr>
                </table>
            `;
    }

    // بناء قالب الـ HTML المطابق تماماً للملف الرسمي
    const htmlTemplate = `
        <!DOCTYPE html>
        <html lang="ar" dir="rtl">
        <head>
            <meta charset="UTF-8">
            <title>HSE Violation Report - ${data.id}</title>
            <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;800&display=swap" rel="stylesheet">
            <style>
                @page { size: A4 portrait; margin: 1cm; }
                body { font-family: 'Cairo', sans-serif; margin: 0; padding: 0; color: #000; font-size: 13px; line-height: 1.5; }

                /* Header Styles */
                .header-container { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 3px solid #C8102E; padding-bottom: 15px; margin-bottom: 20px; }
                .logo-container { text-align: left; }
                .logo { height: 75px; }
                .title-container { text-align: right; flex-grow: 1; }
                .title-en { font-size: 22px; font-weight: 800; text-transform: uppercase; margin: 0; color: #C8102E; }
                .title-ar { font-size: 20px; font-weight: 800; margin: 5px 0; color: #000; }
                .report-num { font-size: 14px; font-weight: bold; background: #eee; padding: 5px 15px; border-radius: 4px; display: inline-block; border: 1px solid #ccc; margin-top: 5px; }

                /* Form Tables Styles */
                .form-table { width: 100%; border-collapse: collapse; margin-bottom: 15px; }
                .form-table td { border: 1px solid #000; padding: 8px 10px; vertical-align: middle; }
                .label-cell-en { font-weight: bold; text-align: left; background-color: #f8f9fa; width: 25%; font-size: 12px; }
                .label-cell-ar { font-weight: bold; text-align: right; background-color: #f8f9fa; width: 25%; font-size: 14px; }
                .value-cell { text-align: center; font-weight: bold; width: 50%; font-size: 14px; color: #C8102E; }

                /* Data Blocks */
                .data-block { border: 1px solid #000; margin-bottom: 15px; }
                .data-block-header { display: flex; justify-content: space-between; background-color: #f8f9fa; border-bottom: 1px solid #000; padding: 5px 10px; font-weight: bold; font-size: 14px; }
                .data-block-content { padding: 15px; min-height: 40px; font-size: 13px; font-weight: 600; white-space: pre-wrap; }

                /* Checkboxes Grid */
                .levels-grid { display: flex; width: 100%; border: 1px solid #000; margin-bottom: 15px; text-align: center; }
                .level-col { flex: 1; border-left: 1px solid #000; padding: 10px; }
                .level-col:last-child { border-left: none; }
                .level-title { font-weight: bold; font-size: 14px; border-bottom: 1px dashed #ccc; padding-bottom: 5px; margin-bottom: 10px; color: #C8102E; }
                .checkbox-item { font-size: 14px; margin-bottom: 5px; display: flex; align-items: center; justify-content: center; gap: 5px; font-weight: 600; }
                .checkbox-item span.box { font-size: 18px; margin-top: -3px; }

                /* Penalty Table */
                .penalty-table th, .penalty-table td { text-align: center; border: 1px solid #000; }
                .header-row td { background-color: #e9ecef; font-weight: bold; text-align: center; font-size: 13px; }

                /* Signatures Section */
                .signatures-title { background: #e9ecef; border: 1px solid #000; padding: 5px; font-weight: bold; text-align: center; font-size: 14px; margin-bottom: 0; border-bottom: none; }
                .signatures-container { display: flex; border: 1px solid #000; border-top: 1px solid #000; }
                .sig-box { flex: 1; border-left: 1px solid #000; padding: 10px; }
                .sig-box:last-child { border-left: none; }
                .sig-header { text-align: center; font-weight: bold; border-bottom: 1px solid #ccc; padding-bottom: 5px; margin-bottom: 15px; font-size: 13px; }
                .sig-line { display: flex; align-items: center; margin-bottom: 15px; font-size: 13px; }
                .sig-line span { width: 65px; font-weight: bold; }
                .sig-line div { flex-grow: 1; border-bottom: 1px dotted #000; height: 18px; }

                /* Footer */
                .pdf-footer { position: fixed; bottom: 0; left: 0; width: 100%; border-top: 2px solid #C8102E; padding-top: 5px; display: flex; justify-content: space-between; font-size: 11px; font-weight: bold; color: #555; }

                /* ---------------------------------------------------- */
                /* Smart Page Break Rules (منع قص العناصر بين الصفحات) */
                /* ---------------------------------------------------- */
                .data-block, 
                .levels-grid, 
                .penalty-table, 
                .signatures-title, 
                .signatures-container {
                    page-break-inside: avoid;
                    break-inside: avoid;
                }
            </style>
        </head>
        <body>
            <div class="header-container">
                <div class="title-container">
                    <h1 class="title-en">HSE Violations Report</h1>
                    <h2 class="title-ar">تقرير مخالفة قواعد السلامة والصحة المهنية</h2>
                    <div class="report-num">Report # ${data.id}</div>
                </div>
                <div class="logo-container">
                    <img src="../turnkey.png" alt="Elsewedy Turnkey" class="logo">
                </div>
            </div>

            <table class="form-table">
                <tr>
                    <td class="label-cell-en">Project Name:</td>
                    <td class="value-cell" dir="auto">${data.project}</td>
                    <td class="label-cell-ar">اسم المشروع</td>
                </tr>
                <tr>
                    <td class="label-cell-en">Employee/contractor Name:</td>
                    <td class="value-cell" dir="auto">${data.name}</td>
                    <td class="label-cell-ar">أسم الموظف / المقاول</td>
                </tr>
                <tr>
                    <td class="label-cell-en">Date:</td>
                    <td class="value-cell">${data.date}</td>
                    <td class="label-cell-ar">التاريخ</td>
                </tr>
                <tr>
                    <td class="label-cell-en">Company Name:</td>
                    <td class="value-cell" dir="auto">${data.company}</td>
                    <td class="label-cell-ar">أسم الشركة</td>
                </tr>
            </table>

            <div class="data-block">
                <div class="data-block-header">
                    <span>وصف المخالفة</span>
                    <span dir="ltr">Description of Violation</span>
                </div>
                <div class="data-block-content">${data.desc}</div>
            </div>

            <div class="data-block">
                <div class="data-block-header">
                    <span>ملاحظة مسؤول السلامة</span>
                    <span dir="ltr">HSE Observation</span>
                </div>
                <div class="data-block-content">${data.hseStmt}</div>
            </div>

            <div class="data-block">
                <div class="data-block-header">
                    <span>أقوال الموظف / المقاول</span>
                    <span dir="ltr">Employee/contractor Statement</span>
                </div>
                <div class="data-block-content">${data.violatorStmt}</div>
            </div>

            <div class="data-block">
                <div class="data-block-header">
                    <span>الإجراء المتخذ</span>
                    <span dir="ltr">Action Taken</span>
                </div>
                <div class="data-block-content">${data.actionTaken}</div>
            </div>

            <div class="levels-grid">
                <div class="level-col">
                    <div class="level-title">Level One</div>
                    <div class="checkbox-item"><span class="box">${checkLvl1}</span> First warning</div>
                    <div class="checkbox-item"><span class="box">${checkLvl1}</span> Re-induction</div>
                </div>
                <div class="level-col">
                    <div class="level-title">Level Two</div>
                    <div class="checkbox-item"><span class="box">${checkLvl2}</span> Second warning</div>
                    <div class="checkbox-item"><span class="box">${checkLvl2}</span> Contractor Notification</div>
                </div>
                <div class="level-col">
                    <div class="level-title">Level Three</div>
                    <div class="checkbox-item"><span class="box">${checkLvl3}</span> Disciplinary Actions</div>
                </div>
            </div>

            ${penaltyTableHtml}

            <div class="signatures-title">
                I have read this warning notice and understand it. لقد قرأت و فهمت ذلك التحذير<br>
                Signatures التوقيعات
            </div>
            <div class="signatures-container">
                <div class="sig-box">
                    <div class="sig-header">Employee/contractor<br>الموظف / المقاول الموقعة عليه المخالفة</div>
                    <div class="sig-line"><span>Name:</span> <div></div></div>
                    <div class="sig-line"><span>Title:</span> <div></div></div>
                    <div class="sig-line"><span>Signature:</span> <div></div></div>
                    <div class="sig-line"><span>Date:</span> <div></div></div>
                </div>
                <div class="sig-box">
                    <div class="sig-header">HSE Department<br>إدارة السلامة والصحة المهنية</div>
                    <div class="sig-line"><span>Name:</span> <div></div></div>
                    <div class="sig-line"><span>Title:</span> <div></div></div>
                    <div class="sig-line"><span>Signature:</span> <div></div></div>
                    <div class="sig-line"><span>Date:</span> <div></div></div>
                </div>
                <div class="sig-box">
                    <div class="sig-header">Project Manager<br>مدير المشروع</div>
                    <div class="sig-line"><span>Name:</span> <div></div></div>
                    <div class="sig-line"><span>Title:</span> <div></div></div>
                    <div class="sig-line"><span>Signature:</span> <div></div></div>
                    <div class="sig-line"><span>Date:</span> <div></div></div>
                </div>
            </div>

            <div class="pdf-footer">
                <span>ECTSF.07/REV.02/Issue Date: ${new Date().toLocaleDateString("en-GB")}</span>
                <span>Page 1 of 1</span>
            </div>

            <script>
                window.onload = function() { setTimeout(() => { window.print(); }, 500); };
            <\/script>
        </body>
        </html>`;

    // استدعاء نافذة العرض المنبثقة الشيك
    let printModal = document.getElementById("dr-pdf-modal");
    if (!printModal) {
      printModal = document.createElement("div");
      printModal.id = "dr-pdf-modal";
      printModal.style.cssText = `
                position: fixed; top: 0; left: 0; width: 100%; height: 100%;
                background: rgba(0,0,0,0.8); z-index: 9999;
                display: none; align-items: center; justify-content: center;
                flex-direction: column; backdrop-filter: blur(4px);
            `;
      document.body.appendChild(printModal);
    }

    printModal.innerHTML = `
            <div style="width: 95%; max-width: 1000px; background: #fff; border-radius: 8px; overflow: hidden; display: flex; flex-direction: column; height: 95vh; box-shadow: 0 10px 30px rgba(0,0,0,0.5);">
                <div style="background: #C8102E; color: white; padding: 12px 20px; display: flex; justify-content: space-between; align-items: center;">
                    <h3 style="margin: 0; font-size: 1.2rem; font-family: 'Cairo', sans-serif;"><i class="fas fa-file-pdf"></i> طباعة نموذج المخالفة الرسمي</h3>
                    <div style="display: flex; gap: 15px; align-items: center;">
                        <button onclick="document.getElementById('dr-pdf-iframe').contentWindow.print()" style="background: #fff; color: #C8102E; border: none; padding: 6px 15px; border-radius: 4px; cursor: pointer; font-weight: bold; font-family: 'Cairo', sans-serif; transition: 0.2s;">
                            <i class="fas fa-print"></i> طباعة الآن
                        </button>
                        <button onclick="document.getElementById('dr-pdf-modal').style.display='none'" style="background: transparent; border: none; color: white; font-size: 1.8rem; cursor: pointer; line-height: 1;">&times;</button>
                    </div>
                </div>
                <iframe id="dr-pdf-iframe" style="width: 100%; height: 100%; border: none; flex-grow: 1; background: #525659;"></iframe>
            </div>
        `;

    printModal.style.display = "flex";
    const iframe = document.getElementById("dr-pdf-iframe");
    const doc = iframe.contentWindow.document;
    doc.open();
    doc.write(htmlTemplate);
    doc.close();
  } catch (error) {
    alert("حدث خطأ أثناء إعداد الطباعة: " + error.message);
  } finally {
    hideLoader();
  }
};

// =================================================================
// --- وحدة سجل تقييمات الموظفين (Monitor KPIs) ---
// =================================================================

// =================================================================
// --- وحدة سجل تقييمات الموظفين (Monitor KPIs) ---
// =================================================================

window.initMonitorKpiPage = function () {
  const projSelect = document.getElementById("mon-kpi-project");
  const fromMonth = document.getElementById("mon-kpi-from");
  const toMonth = document.getElementById("mon-kpi-to");
  const tableContainer = document.getElementById("mon-kpi-results");
  const exportBtn = document.getElementById("mon-kpi-export-btn");

  // تصفير الواجهة
  if (tableContainer)
    tableContainer.innerHTML =
      '<p style="text-align:center; padding:20px; color:#666;">حدد معايير البحث واضغط عرض السجل...</p>';
  if (exportBtn) exportBtn.style.display = "none";

  // تعيين الشهر الحالي كافتراضي
  const now = new Date();
  const currentMonthStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  if (fromMonth) fromMonth.value = currentMonthStr;
  if (toMonth) toMonth.value = currentMonthStr;

  // تعبئة المشاريع بصلاحيات المستخدم
  if (projSelect && projSelect.options.length <= 1) {
    projSelect.innerHTML =
      '<option value="ALL_ACCESSIBLE">كل المشاريع المتاحة</option>';
    if (initialData && initialData.projects) {
      initialData.projects.forEach((p) => projSelect.add(new Option(p, p)));
    } else if (typeof ppeLocations !== "undefined" && ppeLocations.length > 0) {
      const userProj = (currentUser.projects || "").toString();
      const acc =
        userProj === "ALL"
          ? ppeLocations
          : ppeLocations.filter((p) => userProj.includes(p));
      acc.forEach((p) => projSelect.add(new Option(p, p)));
    }
  }

  // ربط زر البحث
  const searchBtn = document.getElementById("mon-kpi-search-btn");
  if (searchBtn) {
    searchBtn.onclick = async function () {
      if (!tableContainer) return;
      tableContainer.innerHTML =
        '<div class="loader-small">جاري حساب السجل النهائي...</div>';
      if (exportBtn) exportBtn.style.display = "none";

      const filters = {
        project: projSelect.value,
        fromMonth: fromMonth.value,
        toMonth: toMonth.value,
      };

      try {
        const r = await callApi("getKpiLogs", {
          filters,
          userInfo: currentUser,
        });

        // حفظ البيانات في متغير عالمي عشان نستخدمها في الإكسيل
        window.currentKpiLogsData = r.data;

        window.renderKpiLogsTable(r.data, tableContainer);

        // إظهار زر الإكسيل لو فيه بيانات
        if (exportBtn && r.data && r.data.length > 0) {
          exportBtn.style.display = "block";
        }
      } catch (e) {
        tableContainer.innerHTML = `<p class="error-message">خطأ: ${e.message}</p>`;
      }
    };
  }

  // ربط زر التصدير
  if (exportBtn) {
    exportBtn.onclick = window.exportKpiLogsToExcel;
  }
};

window.renderKpiLogsTable = function (data, container) {
  if (!data || data.length === 0) {
    container.innerHTML =
      '<p style="text-align:center; font-weight:bold; color:#c8102e; padding:20px;">لا توجد تقييمات نهائية لهذه المعاير.</p>';
    return;
  }

  let html = `
    <table class="results-table">
        <thead>
            <tr>
                <th>الشهر</th>
                <th>اسم الموظف</th>
                <th>الكود</th>
                <th>الوظيفة</th>
               <th>المشروع</th>
                <th>المُقيّمون (المديرين)</th>
                <th style="text-align:center;">النتيجة النهائية</th>
            </tr>
        </thead>
        <tbody>`;

  data.forEach((row) => {
    // اللوان الافتراضية لحالة (N/A)
    let bgColor = "#6c757d"; // رصصي قوي
    let textColor = "#ffffff"; // أبيض
    let scoreDisplay = "N/A (لم يتواجد)";

    if (row.percentage === "لم يتم التقييم") {
      bgColor = "#343a40"; // أسود/رمادي غامق جداً للمتأخرين
      textColor = "#ffffff";
      scoreDisplay = "لم يتم التقييم";
    } else if (row.percentage !== "N/A") {
      const scorePercent = parseFloat(row.percentage);

      if (scorePercent < 70) {
        bgColor = "#dc3545"; // أحمر صريح وقوي (Danger)
        textColor = "#ffffff";
      } else if (scorePercent < 90) {
        bgColor = "#ffc107"; // أصفر فاقع وواضح (Warning)
        textColor = "#212529"; // نص أسود غامق عشان يكون مقروء جداً على الأصفر
      } else {
        bgColor = "#28a745"; // أخضر صريح ومبهج (Success)
        textColor = "#ffffff";
      }
      scoreDisplay = `${row.totalScore} / ${row.totalMax}`;
    }

    html += `
          <tr style="border-bottom: 1px solid #eee;">
              <td style="font-weight:bold; white-space:nowrap; vertical-align: middle;">${row.period}</td>
              <td style="font-weight:bold; color:#2C2A29; vertical-align: middle;">${row.empName}</td>
              <td style="vertical-align: middle;">${row.empId}</td>
              <td style="vertical-align: middle;">${row.jobTitle}</td>
              <td style="vertical-align: middle;">${row.project}</td>
              <td style="font-size:0.85em; color:#555; vertical-align: middle;">${row.evaluators}</td>
              <td style="text-align:center; vertical-align: middle;">
                  <span class="badge" style="background-color: ${bgColor}; color: ${textColor}; font-size: 1.1em; padding: 8px 15px; direction: ltr; display: inline-block; border-radius: 6px; font-weight: 800; box-shadow: 0 2px 4px rgba(0,0,0,0.15); letter-spacing: 1px;">
                      ${scoreDisplay}
                  </span>
              </td>
          </tr>`;
  });

  html += `</tbody></table>`;
  container.innerHTML = html;
};
// =================================================================
// --- وحدة التقييم الجماعي الاحترافية (Real Excel - .xlsx) ---
// =================================================================

// 1. تحميل القالب المنسق
window.downloadKpiExcelTemplate = async function () {
  const periodSelect = document.getElementById("kpi-period-select");
  const periodValue = periodSelect ? periodSelect.value : "";

  if (!periodValue) {
    alert("الرجاء اختيار فترة (شهر) التقييم أولاً من الأعلى.");
    return;
  }

  showLoader("جاري تصميم وتحميل الإكسيل...");
  try {
    const period = `${periodValue}-01`;
    const response = await callApi("getBulkKpiTemplate", {
      period: period,
      userInfo: currentUser,
    });

    if (response.status === "success" && response.templateData.length > 0) {
      // تجهيز البيانات بعناوين أعمدة عربية واضحة
      const excelData = response.templateData.map((row) => ({
        "كود الموظف": row.empId,
        "اسم الموظف": row.empName,
        المشروع: row.project,
        الوظيفة: row.job,
        "كود البند": row.kpiId,
        "وصف البند": row.kpiDesc,
        "الدرجة القصوى": row.maxScore,
        "الدرجة المستحقة (اكتب رقم أو N/A)": "", // يسيبها فاضية للمدير
        "ملاحظات (اختياري)": "",
      }));

      // تحويل البيانات لورقة عمل (Worksheet)
      const worksheet = XLSX.utils.json_to_sheet(excelData);

      // (*** السحر هنا: تظبيط عرض الأعمدة عشان الكلام ميبقاش متاكل ***)
      const wscols = [
        { wch: 15 }, // كود الموظف
        { wch: 35 }, // اسم الموظف
        { wch: 25 }, // المشروع
        { wch: 25 }, // الوظيفة
        { wch: 15 }, // كود البند
        { wch: 60 }, // وصف البند (عريض جداً عشان الكلام يظهر)
        { wch: 15 }, // الدرجة القصوى
        { wch: 35 }, // الدرجة المستحقة
        { wch: 40 }, // ملاحظات
      ];
      worksheet["!cols"] = wscols;

      // إنشاء ملف الإكسيل (Workbook)
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, "سجل التقييمات");

      // تحميل الملف بصيغة xlsx الحقيقية
      XLSX.writeFile(
        workbook,
        `KPI_Evaluation_${currentUser.username}_${periodValue}.xlsx`,
      );
    } else {
      alert("لا يوجد موظفين أو بنود تقييم متاحة لك في هذا الشهر.");
    }
  } catch (e) {
    alert("خطأ: " + e.message);
  } finally {
    hideLoader();
  }
};

// 2. قراءة ملف الـ .xlsx ورفعه
window.handleKpiBulkUpload = function (event) {
  const file = event.target.files[0];
  if (!file) return;

  const periodSelect = document.getElementById("kpi-period-select");
  const periodValue = periodSelect ? periodSelect.value : "";
  if (!periodValue) {
    alert("الرجاء اختيار فترة التقييم قبل الرفع.");
    event.target.value = "";
    return;
  }

  showLoader("جاري قراءة ملف الإكسيل...");

  const reader = new FileReader();
  reader.onload = async function (e) {
    try {
      const data = new Uint8Array(e.target.result);
      // قراءة الملف باستخدام المكتبة
      const workbook = XLSX.read(data, { type: "array" });

      // أخذ أول شيت في الملف
      const firstSheetName = workbook.SheetNames[0];
      const worksheet = workbook.Sheets[firstSheetName];

      // تحويل الشيت لمصفوفة جافاسكريبت ذكية (defval بيخلي الخانات الفاضية تبقى "")
      const jsonRows = XLSX.utils.sheet_to_json(worksheet, { defval: "" });

      const parsedData = [];

      for (let i = 0; i < jsonRows.length; i++) {
        const row = jsonRows[i];

        // سحب البيانات بناءً على أسماء الأعمدة اللي إحنا حددناها فوق
        const empId = String(row["كود الموظف"]).trim();
        const kpiId = String(row["كود البند"]).trim();
        const maxScore = String(row["الدرجة القصوى"]).trim();
        const score = String(row["الدرجة المستحقة (اكتب رقم أو N/A)"]).trim();
        const notes = String(row["ملاحظات (اختياري)"]).trim();

        if (!empId || !kpiId) continue; // لو سطر فاضي نتجاهله
        if (score === "") continue; // لو المدير مقيمش البند ده، نتجاهله

        // التحقق من صحة الدرجة
        if (score.toUpperCase() !== "N/A" && isNaN(parseFloat(score))) {
          alert(
            `خطأ في الإكسيل (صف رقم ${i + 2}): الدرجة المستحقة للموظف (${row["اسم الموظف"]}) يجب أن تكون رقماً أو N/A. القيمه: ${score}`,
          );
          event.target.value = "";
          hideLoader();
          return;
        }

        parsedData.push({
          empId: empId,
          kpiId: kpiId,
          maxScore: maxScore,
          score: score.toUpperCase() === "N/A" ? "N/A" : parseFloat(score),
          notes: notes,
        });
      }

      if (parsedData.length === 0) {
        alert(
          "لم يتم العثور على تقييمات جديدة في الملف، تأكد من تعبئة عمود 'الدرجة المستحقة'.",
        );
        event.target.value = "";
        hideLoader();
        return;
      }

      if (
        !confirm(
          `تم العثور على درجات لعدد ${parsedData.length} بند. هل تريد الاعتماد والحفظ الآن؟`,
        )
      ) {
        event.target.value = "";
        hideLoader();
        return;
      }

      showLoader("جاري حفظ التقييمات في السيرفر...");
      const period = `${periodValue}-01`;
      const response = await callApi("saveBulkKpiEvaluations", {
        bulkData: { period: period, rows: parsedData },
        userInfo: currentUser,
      });

      alert("✅ " + response.message);
      window.initKpiPage();
    } catch (err) {
      alert("❌ حدث خطأ أثناء معالجة الملف: " + err.message);
    } finally {
      hideLoader();
      event.target.value = "";
    }
  };

  // نقرأ الملف كـ ArrayBuffer عشان المكتبة تقدر تتعامل معاه
  reader.readAsArrayBuffer(file);
};

// =================================================================
// --- وحدة غرفة العمليات وتتبع المستخدمين (User Tracking) ---
// =================================================================

window.initUserTrackingPage = async function () {
  const container = document.getElementById("tracking-table-container");
  if (!container) return;
  container.innerHTML =
    '<div class="loader-small">جاري الاتصال بالقمر الصناعي وتحديث البيانات...</div>';

  try {
    const res = await callApi("getUserTrackingData", { userInfo: currentUser });
    if (res.status === "success") {
      window.renderTrackingTable(res.data, container);
    } else {
      container.innerHTML = `<p class="error-message">${res.message}</p>`;
    }
  } catch (e) {
    container.innerHTML = `<p class="error-message">خطأ في الاتصال: ${e.message}</p>`;
  }
};

window.renderTrackingTable = function (data, container) {
  if (!data || data.length === 0) {
    container.innerHTML =
      '<p style="text-align:center; padding:20px;">لا توجد بيانات تتبع حتى الآن.</p>';
    return;
  }

  // 1. قاموس ترجمة الإجراءات (لتحويل أسماء السيرفر لأسماء مقروءة للمدير)
  const actionDictionary = {
    checkLogin: "تسجيل الدخول",
    verifySession: "فتح النظام",
    getInitialData: "تحديث النظام",
    savePermit: "إصدار تصريح جديد",
    closePermit: "إغلاق تصريح",
    searchPermits: "البحث في التصاريح",
    getOpenPermits: "تصفح التصاريح",
    saveTransaction: "حركة مخزنية",
    savePpeTransaction: "صرف مهمات",
    getInventoryInitData: "تصفح المخازن",
    saveEvaluations: "تقييم موظف (KPI)",
    saveBulkKpiEvaluations: "رفع تقييمات (Excel)",
    getKpiInitData: "تصفح تقييمات الموظفين",
    saveTrainingSession: "تسجيل تدريب",
    getTrainingInitData: "تصفح سجل التدريب",
    saveObservationFull: "تسجيل ملاحظة",
    searchObservations: "تصفح الملاحظات",
    saveHazardFull: "تسجيل تقرير خطر",
    searchHazards: "تصفح تقارير الخطر",
    saveViolation: "تسجيل مخالفة",
    saveNCR: "إصدار تقرير عدم مطابقة (NCR)",
    saveContractorEval: "تقييم مقاول",
    saveAccidentFull: "تسجيل حادث",
    saveDailyHseReport: "تسجيل تقرير يومي",
    getPendingReports: "تصفح التقارير اليومية",
    processReportAction: "اعتماد/رفض تقرير",
    getUserTrackingData: "مراقبة غرفة العمليات", // الإجراء اللي كان طالعلك في الصورة
  };

  let html = `
    <table class="results-table">
      <thead>
        <tr>
          <th style="text-align:center;">الحالة</th>
          <th>اسم المشرف</th>
          <th>آخر نشاط فعلي</th>
          <th>وقت النشاط</th>
          <th>الجهاز المستخدم</th>
          <th style="text-align:center;">الموقع الجغرافي (GPS)</th>
        </tr>
      </thead>
      <tbody>
  `;

  const now = new Date();

  data.forEach((row) => {
    let isOnline = false;
    let timeDisplay = "-";

    // 2. إصلاح مشكلة التاريخ (استبدال المسافة بـ T لضمان التوافق مع كل المتصفحات)
    let rawTime = String(row.actionTime || row.lastLogin).trim();
    // تحويل "2026-03-08 12:14:26" إلى "2026-03-08T12:14:26"
    let safeTimeStr = rawTime.replace(" ", "T").replace(/\//g, "-");

    const actionDate = new Date(safeTimeStr);

    if (!isNaN(actionDate.getTime())) {
      const diffMins = (now - actionDate) / (1000 * 60);

      // لو عدى أقل من 15 دقيقة يبقى أونلاين
      if (diffMins >= 0 && diffMins <= 15) {
        isOnline = true;
      }

      timeDisplay = actionDate.toLocaleTimeString("ar-EG", {
        hour: "2-digit",
        minute: "2-digit",
      });
    }

    const statusHtml = isOnline
      ? `<span style="color:#28a745; font-size:1.3em;" title="متصل الآن"><i class="fas fa-circle"></i></span>`
      : `<span style="color:#adb5bd; font-size:1.3em;" title="أوفلاين"><i class="fas fa-circle"></i></span>`;

    // 2. تظبيط زرار الخريطة (مع إصلاح الروابط القديمة الخاطئة)
    let mapLinkHtml =
      '<span style="color:#999; font-size:0.85em;">غير متاح</span>';
    let finalLink = row.mapsLink;

    // السحر هنا: لو الرابط قديم وفيه المشكلة، هنستخرج منه الإحداثيات ونبني رابط نظيف
    if (finalLink && finalLink.includes("q=")) {
      const match = finalLink.match(/q=([^&"]+)/);
      if (match && match[1]) {
        finalLink = `https://www.google.com/maps?q=${match[1]}`;
      }
    }

    if (finalLink && finalLink.startsWith("http")) {
      mapLinkHtml = `<a href="${finalLink}" target="_blank" class="btn btn-sm" style="background-color:#dc3545; color:white; padding: 5px 10px; text-decoration: none; border-radius: 4px;">
            <i class="fas fa-map-marker-alt"></i> فتح الخريطة
        </a>`;
    }

    // 3. تطبيق القاموس على اسم النشاط
    const rawAction = String(row.lastAction).trim();
    const friendlyAction = actionDictionary[rawAction] || rawAction; // لو مش في القاموس هيعرض الاسم الأصلي

    let actionBadge = `<span class="badge bg-info" style="color:#000; font-weight:normal;">${friendlyAction}</span>`;
    if (rawAction === "checkLogin" || friendlyAction === "تسجيل الدخول") {
      actionBadge = `<span class="badge bg-warning" style="color:#000; font-weight:normal;">تسجيل الدخول</span>`;
    }

    html += `
      <tr>
        <td style="text-align:center; vertical-align:middle;">${statusHtml}</td>
        <td style="font-weight:bold; color:#2C2A29;">${row.username}</td>
        <td>${actionBadge}</td>
        <td style="direction:ltr; text-align:right; font-weight:bold; color:#555;">${timeDisplay}</td>
        <td style="font-size:0.85em; color:#666;"><i class="fas fa-mobile-alt"></i> ${row.device}</td>
        <td style="text-align:center;">${mapLinkHtml}</td>
      </tr>
    `;
  });

  html += `</tbody></table>`;
  container.innerHTML = html;
};
// دالة تصدير سجل التقييمات إلى ملف Excel احترافي
// دالة تصدير سجل التقييمات إ ى ملف Excel احترافي
window.exportKpiLogsToExcel = function () {
  if (!window.currentKpiLogsData || window.currentKpiLogsData.length === 0) {
    alert("لا توجد بيانات لتصديرها.");
    return;
  }

  window.showLoader("جاري تجهيز ملف الإكسيل...");

  try {
    // 1. تجهيز اليانات بالعناوين العربية (تم إضافة القسم)
    const excelData = window.currentKpiLogsData.map((row, index) => {
      let percentageText = row.percentage + "%";
      if (row.percentage === "N/A") percentageText = "لم يتواجد (N/A)";
      if (row.percentage === "لم يتم التقييم")
        percentageText = "لم يتم التقييم";

      return {
        م: index + 1,
        "شهر التقييم": row.period,
        "كود الموظف": row.empId,
        "اسم الموظف": row.empName,
        القسم: row.department || "غير محدد", // <--- (العمود الجديد)
        "المسمى الوظيفي": row.jobTitle,
        المشروع: row.project,
        "ا؄درجة المحققة": row.totalScore,
        "الدرجة القصوى": row.totalMax,
        "النسبة المئوية": percentageText,
        "المدير المُقيّم": row.evaluators,
      };
    });

    // 2. إنشاء ورقة العمل (Worksheet)
    const worksheet = XLSX.utils.json_to_sheet(excelData);

    // 3. تظبيط عرض الأعمدة عشان الكلام ميبقاش مقصوص
    const wscols = [
      { wch: 5 }, // م
      { wch: 15 }, // شهر التقييم
      { wch: 15 }, // الكود
      { wch: 35 }, // اسم الموظف
      { wch: 25 }, // القسم  <--- (مساحة العمود الجديد)
      { wch: 25 }, // الوظيفة
      { wch: 25 }, // المشروع
      { wch: 15 }, // الدرجة المحققة
      { wch: 15 }, // الدرجة القصوى
      { wch: 20 }, // النسبة
      { wch: 40 }, // المدير
    ];
    worksheet["!cols"] = wscols;

    // 4. إنشاء الملف (Workbook) وإضافة الشيت ليه
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "سجل التقييمات");

    // 5. تحديد اسم الملف
    const projSelect = document.getElementById("mon-kpi-project");
    const projName =
      projSelect && projSelect.value !== "ALL_ACCESSIBLE"
        ? projSelect.value
        : "All_Projects";
    const dateStr = new Date().toISOString().slice(0, 10);
    const fileName = `KPI_Report_${projName}_${dateStr}.xlsx`;

    // 6. تحميل الملف
    XLSX.writeFile(workbook, fileName);
  } catch (e) {
    alert("حدث خطأ أثناء تصدير الملف: " + e.message);
  } finally {
    window.hideLoader();
  }
};
// =================================================================
// --- وحدة تسجيل السيارات (Vehicle Registration) - ذكية وموحدة ---
// =================================================================

window.activeEmpTarget = "";
window.activeWorkerTarget = "";

window.initVehiclePage = async function () {
  const vehProject = document.getElementById("veh-project");
  const vehDate = document.getElementById("veh-date");
  const vehTime = document.getElementById("veh-time");

  // 1. ضبط التاريخ والوقت
  const now = new Date();
  if (vehDate) vehDate.valueAsDate = now;
  if (vehTime) {
    const hh = String(now.getHours()).padStart(2, "0");
    const mm = String(now.getMinutes()).padStart(2, "0");
    vehTime.value = `${hh}:${mm}`;
  }

  // 2. تحميل الموظفين (للسويدي)
  if (!window.ppeEmployees || window.ppeEmployees.length === 0) {
    try {
      const r = await callApi("getInventoryInitData", {
        userInfo: currentUser,
      });
      if (r.status === "success") {
        window.ppeLocations = r.locations;
        window.ppeEmployees = r.employees;
        window.ppeContractors = r.contractors;
      }
    } catch (e) {
      console.error("فشل التحميل الأولي:", e);
    }
  }

  // 3. تعبئة المشاريع
  if (vehProject && vehProject.options.length <= 1) {
    const userProj = (currentUser.projects || "").toString();
    let acc = [];
    if (
      typeof window.ppeLocations !== "undefined" &&
      window.ppeLocations.length > 0
    ) {
      acc =
        userProj === "ALL"
          ? window.ppeLocations
          : window.ppeLocations.filter((p) => userProj.includes(p));
    } else if (initialData && initialData.projects) {
      acc =
        userProj === "ALL"
          ? initialData.projects
          : initialData.projects.filter((p) => userProj.includes(p));
    }
    fillSelect(vehProject, acc);
  }

  window.toggleVehOwner();
};

// --- التحكم في الواجهة (السويدي / مقاول) ---
window.toggleVehOwner = function () {
  const ownerType = document.getElementById("veh-owner-type").value;
  const contGroup = document.getElementById("veh-cont-group");
  const contSelect = document.getElementById("veh-contractor");

  const driverName = document.getElementById("veh-driver-name");
  const driverNid = document.getElementById("veh-driver-nid");

  const empSearchBtn = document.getElementById("veh-emp-btn");
  const workerSearchBtn = document.getElementById("veh-worker-btn");
  const nidSearchBtn = document.getElementById("veh-nid-search-btn");

  // تصفير الخانات وإغلاق الاسم
  driverName.value = "";
  driverNid.value = "";
  driverName.readOnly = true;
  driverName.style.backgroundColor = "#f0f0f0";

  if (ownerType === "السويدي") {
    contGroup.style.display = "none";
    contSelect.removeAttribute("required");

    driverNid.readOnly = true;
    driverNid.style.backgroundColor = "#f0f0f0";
    driverNid.placeholder = "يتم جلبه تلقائياً";
    driverName.placeholder = "اضغط (الموظفين) لاختيار الاسم";

    empSearchBtn.style.display = "block";
    workerSearchBtn.style.display = "none";
    nidSearchBtn.style.display = "none"; // نخفي الفحص لأن الموظف بيتجاب من القائمة
  } else {
    contGroup.style.display = "block";
    contSelect.setAttribute("required", "required");

    driverNid.readOnly = false;
    driverNid.style.backgroundColor = "#fff";
    driverNid.placeholder = "اكتب الرقم القومي وافحص...";
    driverName.placeholder = "افحص الرقم أو اختر من القائمة";

    empSearchBtn.style.display = "none";
    workerSearchBtn.style.display = "block";
    nidSearchBtn.style.display = "block"; // نظهر الفحص للمقاول

    window.updateVehContractors();
  }
};

window.updateVehContractors = async function () {
  const proj = document.getElementById("veh-project").value;
  const vehContractor = document.getElementById("veh-contractor");
  const ownerType = document.getElementById("veh-owner-type").value;

  if (ownerType === "السويدي") return;

  if (!proj) {
    vehContractor.innerHTML =
      '<option value="">-- اختر المشروع أولاً --</option>';
    vehContractor.disabled = true;
    return;
  }

  vehContractor.innerHTML = "<option>جاري التحميل...</option>";
  vehContractor.disabled = true;

  try {
    const r = await callApi("getVehicleContractors", { projectName: proj });
    if (r.status === "success" && r.contractors && r.contractors.length > 0) {
      fillSelect(vehContractor, r.contractors);
      vehContractor.disabled = false;
    } else {
      vehContractor.innerHTML =
        '<option value="">لا يوجد مقاولي سيارات</option>';
    }
  } catch (e) {
    vehContractor.innerHTML = "<option>خطأ في التحميل</option>";
  }
};

// --- (الجديد والمحسن) فحص الرقم القومي للسائق ---
window.searchVehDriverNid = async function () {
  const nidEl = document.getElementById("veh-driver-nid");
  const nameEl = document.getElementById("veh-driver-name");

  if (!nidEl.value || nidEl.value.length < 5) {
    alert("الرجاء إدخال رقم قومي/إقامة صحيح قبل الفحص.");
    return;
  }

  nameEl.value = "جاري الفحص...";
  nameEl.readOnly = true;
  nameEl.style.backgroundColor = "#f0f0f0";

  try {
    const r = await callApi("getRecipientByNID", { nationalId: nidEl.value });
    if (r.status === "found") {
      nameEl.value = r.name;
      nameEl.readOnly = true; // نخليه مقفول طالما موجود
      nameEl.style.backgroundColor = "#e8f5e9"; // أخضر خفيف دليل النجاح

      const currentCont = document.getElementById("veh-contractor").value;
      if (r.contractor !== currentCont) {
        alert(
          `تنبيه: هذا السائق مسجل مسبقاً تبع شركة (${r.contractor}).\nسيتم تسجيل سيارته الآن في عهدة (${currentCont}).`,
        );
      }
    } else {
      // العامل جديد
      nameEl.value = "";
      nameEl.placeholder = "عامل جديد.. اكتب الاسم بالكامل";
      nameEl.readOnly = false; // نفتح الخانة عشان يكتب
      nameEl.style.backgroundColor = "#fff"; // لون أبيض للكتابة
      nameEl.focus();
      alert("هذا الرقم غير مسجل مسبقاً، يرجى كتابة اسم السائق لتسجيله.");
    }
  } catch (e) {
    nameEl.value = "";
    nameEl.placeholder = "خطأ في الاتصال، يمكنك الكتابة يدوياً";
    nameEl.readOnly = false;
    nameEl.style.backgroundColor = "#fff";
  }
};

// --- فتح بوب أب عمال المقاول (تحديث لايف لمنع اقائمة الفاضية) ---
window.openVehWorkerSelector = async function () {
  const contractorName = document.getElementById("veh-contractor").value;
  if (!contractorName) {
    alert("الرجاء اختيار المقاول أولاً");
    return;
  }

  window.activeWorkerTarget = "VEHICLE";
  const modal = document.getElementById("worker-selector-modal");
  modal.style.display = "flex";
  document.getElementById("worker-search-box").value = "";

  const container = document.getElementById("worker-list-container");
  if (container) {
    container.innerHTML = `
        <div style="text-align:center; padding:30px; color:#ff9800;">
            <i class="fas fa-spinner fa-spin fa-2x"></i>
            <p style="margin-top:10px;">جاري جلب عمال المقاول...</p>
        </div>`;
  }

  try {
    const response = await callApi("getContractorWorkers", {
      contractorName: contractorName,
    });
    if (response.status === "success") {
      window.currentContractorWorkers = response.workers;

      if (!response.workers || response.workers.length === 0) {
        container.innerHTML = `
                <div style="text-align:center; padding:20px; color:#666;">
                    <p>لا يوجد عمال مسجلين لهذه الشركة حتى الآن.</p>
                    <button class="btn btn-primary" onclick="window.addNewVehWorkerManually()" style="margin-top:10px;">
                       <i class="fas fa-plus"></i> تسجيل عامل جديد
                    </button>
                </div>`;
      } else {
        let html = response.workers
          .map(
            (w) => `
                  <div class="ppe-cart-item" style="cursor:pointer; margin-bottom:5px;" onclick="window.selectWorker('${w.id}', '${w.name}')">
                      <div style="text-align:right;">
                          <span style="display:block; font-weight:700;">${w.name}</span>
                          <small style="color:#666;">ID: ${w.id}</small>
                      </div>
                      <i class="fas fa-chevron-left" style="color:#ccc;"></i>
                  </div>
              `,
          )
          .join("");

        // زرار الإضافة اليدوية في آخر القائمة
        html += `
                <button class="btn-secondary" onclick="window.addNewVehWorkerManually()" style="width:100%; margin-top:15px; background:#17a2b8; color:white; border:none; padding:10px; border-radius:4px;">
                   <i class="fas fa-plus"></i> السائق غير موجود بالقائمة؟ سجل عامل جديد
                </button>`;

        container.innerHTML = html;
      }
      document.getElementById("worker-search-box").focus();
    }
  } catch (e) {
    if (container)
      container.innerHTML =
        '<p style="text-align:center; color:red; padding:20px;">حدث خطأ في الاتصال بقاعدة البيانات.</p>';
  }
};

// زر "إضافة جديد" من داخل البوب أب
window.addNewVehWorkerManually = function () {
  if (typeof closeWorkerSelector === "function") closeWorkerSelector();
  const nidInput = document.getElementById("veh-driver-nid");
  nidInput.value = "";
  nidInput.focus();
  alert("الرجاء إدخال الرقم القومي للسائق الجديد ثم الضغط على زر (فحص)");
};

// فتح بوب أب الموظفين (للسويدي)
window.openVehEmpSelector = function () {
  const proj = document.getElementById("veh-project").value;
  if (!proj) {
    alert("الرجاء اختيار المشروع أولاً");
    return;
  }

  window.activeEmpTarget = "VEHICLE";
  document.getElementById("emp-selector-modal").style.display = "flex";
  document.getElementById("emp-search-box").value = "";

  const list = window.ppeEmployees.filter((e) => e.project === proj);
  if (typeof renderEmployeesInModal === "function")
    renderEmployeesInModal(list);
};

// توجيه الاختيارات من البوب أب
const originalSelectEmployee = window.selectEmployee;
window.selectEmployee = function (id, name, company) {
  if (window.activeEmpTarget === "VEHICLE") {
    document.getElementById("veh-driver-name").value = name;
    document.getElementById("veh-driver-nid").value = id;
    if (typeof closeEmpSelector === "function") closeEmpSelector();
    window.activeEmpTarget = "";
  } else {
    if (typeof originalSelectEmployee === "function")
      originalSelectEmployee(id, name, company);
  }
};

const originalSelectWorker = window.selectWorker;
window.selectWorker = function (id, name) {
  if (window.activeWorkerTarget === "VEHICLE") {
    const nameInput = document.getElementById("veh-driver-name");
    nameInput.value = name;
    nameInput.readOnly = true;
    nameInput.style.backgroundColor = "#e8f5e9";

    document.getElementById("veh-driver-nid").value = id;
    if (typeof closeWorkerSelector === "function") closeWorkerSelector();
    window.activeWorkerTarget = "";
  } else {
    if (typeof originalSelectWorker === "function")
      originalSelectWorker(id, name);
  }
};

// --- حفظ النموذج وإرساله للسيرفر ---
const vehForm = document.getElementById("vehicle-form");
if (vehForm) {
  const newVehForm = vehForm.cloneNode(true);
  vehForm.parentNode.replaceChild(newVehForm, vehForm);

  newVehForm.addEventListener("submit", async (e) => {
    e.preventDefault();

    const btn = document.getElementById("veh-save-btn");
    const msg = document.getElementById("veh-save-msg");
    const ownerType = document.getElementById("veh-owner-type").value;
    const nameInput = document.getElementById("veh-driver-name");

    const contractorVal =
      ownerType === "السويدي"
        ? "السويدي"
        : document.getElementById("veh-contractor").value;

    const vehData = {
      date: document.getElementById("veh-date").value,
      time: document.getElementById("veh-time").value,
      project: document.getElementById("veh-project").value,
      contractor: contractorVal,
      vehNumber: document.getElementById("veh-number").value,
      vehType: document.getElementById("veh-type").value,
      vehModel: document.getElementById("veh-model").value,
      vehLicenseExp: document.getElementById("veh-license-exp").value,
      driverName: nameInput.value,
      driverNid: document.getElementById("veh-driver-nid").value,
      drvLicenseExp: document.getElementById("veh-driver-exp").value,
      gpsApp: document.getElementById("veh-gps-app").value,
      gpsUser: document.getElementById("veh-gps-user").value,
      gpsPass: document.getElementById("veh-gps-pass").value,

      // إذا كانت خاة الاسم مفتوحة للكتابة، إذاً هذا عامل جديد يجب  فيز
      driverIsNew: !nameInput.readOnly,
    };

    if (!vehData.contractor) {
      alert("الرجاء اختيار المقاول.");
      return;
    }

    btn.disabled = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> جاري الحفظ...';

    try {
      const r = await callApi("saveVehicleRecord", {
        vehData: vehData,
        userInfo: currentUser,
      });
      showMessage(msg, r.message, true);
      newVehForm.reset();
      window.initVehiclePage();
    } catch (err) {
      showMessage(msg, err.message, false);
    } finally {
      btn.disabled = false;
      btn.innerHTML = '<i class="fas fa-save"></i> حفظ بيانات السيارة';
    }
  });
}

// =================================================================
// --- وحدة الفحص الشهري للسيارات (Vehicle Inspection) ---
// =================================================================

// مصفوفة الـ 26 نقطة بناءً على النموذج المرفق
const vehicleChecklistItems = [
  "وثائق المركبة والسائق (رخصة المركبة والسائق) - Vehicle and Driver documentation",
  "وثائق السائق (سجل جنائي / اختبار مخدرات) - Driver's paperwork",
  "زجاج السيارة الأمامي، الخلفي، والجوانب - Glass (front, back, and sides)",
  "حالة الأضواء الأمامية / الإشارة - Head/signal light Condition",
  "حالة المرايا الجانبية والأمامية - Side and front mirrors Condition",
  "حالة الإطارات - Tires Condition",
  "إطار إحتياطي - Spare tire",
  "العدة (توفر العدة الضرورية) - Suitable tools",
  "العاكس مثلث التحذير - Reflecting Triangle",
  "سترة عاكسة (سترتين) - Reflective vest",
  "قفازات قطنية - Cotton Gloves",
  "مصباح يدوي - Flashlight",
  "حالة المساحات الأمامية - Wipers Condition",
  "الحالة العامة للمركبة - General Condition",
  "صندوق الإسعافات الأولية / جهاز إطفاء الحريق - First Aid Box/Fire Extinguisher",
  "حالة حزام الأمان - Seat belts Condition",
  "تخزين المواد القابلة للاشتعال (تأكد من عدم وجودها) - Storage of flammable materials",
  "خزان الوقود (عدم وجود تسربات) - Fuel tank",
  "الفرامل والفرملة اليدوية - Brakes and Hand Brake",
  "نظام مانع الانغلاق - Antilock Brake System (ABS)",
  "وسائد هوائية (وسادتي هواء على الأقل) - Airbags",
  "عمر المركبة (لا يتجاوز 5 سنوات) - Vehicle age",
  "المؤشرات - Indicators",
  "حالة البوق (آلة التنبيه) - Horn Condition",
  "جهاز التنبيه عند الرجوع للخلف - Reverse Alarm",
  "جهاز تتبع GPS - GPS tracking device",
];
let currentProjectVehicles = [];

window.initVehicleInspectionPage = function () {
  const projSelect = document.getElementById("v-insp-project");
  const container = document.getElementById("v-insp-cards-container");

  // تعبئة المشاريع
  if (projSelect && projSelect.options.length <= 1) {
    const userProj = (currentUser.projects || "").toString();
    let acc = [];
    if (typeof ppeLocations !== "undefined" && ppeLocations.length > 0) {
      acc =
        userProj === "ALL"
          ? ppeLocations
          : ppeLocations.filter((p) => userProj.includes(p));
    } else if (initialData && initialData.projects) {
      acc =
        userProj === "ALL"
          ? initialData.projects
          : initialData.projects.filter((p) => userProj.includes(p));
    }
    fillSelect(projSelect, acc);
  }

  // رسم كروت فحص السيارات بالشكل الرايق
  if (container) {
    let html = "";
    vehicleChecklistItems.forEach((item, index) => {
      const i = index + 1;
      const parts = item.split(" - ");
      const arText = parts[0];
      const enText = parts[1]
        ? `<br><small style="color:#666; font-weight:normal; font-size:0.85rem;">${parts[1]}</small>`
        : "";

      html += `
                <div class="insp-item-card">
                    <div class="insp-item-title">
                        <span class="badge-num">${i}</span> ${arText} ${enText}
                    </div>
                    <div class="insp-options-group">
                        <label class="insp-opt-label">
                            <input type="radio" name="v-chk-${i}" value="S" required>
                            <div class="insp-opt-btn"><i class="fas fa-check"></i> S</div>
                        </label>
                        <label class="insp-opt-label">
                            <input type="radio" name="v-chk-${i}" value="U" required>
                            <div class="insp-opt-btn"><i class="fas fa-times"></i> U</div>
                        </label>
                        <label class="insp-opt-label">
                            <input type="radio" name="v-chk-${i}" value="NA" required>
                            <div class="insp-opt-btn"><i class="fas fa-minus"></i> NA</div>
                        </label>
                    </div>
                </div>`;
    });
    container.innerHTML = html;
  }
};

window.updateInspectionVehicles = async function () {
  const proj = document.getElementById("v-insp-project").value;
  const plateSelect = document.getElementById("v-insp-plate");

  document.getElementById("v-insp-cont").value = "";
  document.getElementById("v-insp-type").value = "";
  document.getElementById("v-insp-driver").value = "";

  if (!proj) {
    plateSelect.innerHTML =
      '<option value="">-- اختر المشروع أولاً --</option>';
    plateSelect.disabled = true;
    return;
  }

  plateSelect.innerHTML = "<option>جاري التحميل...</option>";
  plateSelect.disabled = true;

  try {
    const r = await callApi("getProjectVehicles", { projectName: proj });
    if (r.status === "success" && r.vehicles.length > 0) {
      currentProjectVehicles = r.vehicles;
      plateSelect.innerHTML = '<option value="">-- اختر السيارة --</option>';
      r.vehicles.forEach((v) => {
        plateSelect.add(new Option(`${v.plate} (${v.driver})`, v.plate));
      });
      plateSelect.disabled = false;
    } else {
      plateSelect.innerHTML = '<option value="">لا توجد سيارات مسجلة</option>';
    }
  } catch (e) {
    plateSelect.innerHTML = "<option>خطأ في التحميل</option>";
  }
};

window.autoFillVehicleDetails = function () {
  const plate = document.getElementById("v-insp-plate").value;
  if (!plate) return;
  const vehicle = currentProjectVehicles.find((v) => v.plate === plate);
  if (vehicle) {
    document.getElementById("v-insp-cont").value = vehicle.contractor;
    document.getElementById("v-insp-type").value = vehicle.type;
    document.getElementById("v-insp-driver").value = vehicle.driver;
  }
};

const vehInspForm = document.getElementById("veh-insp-form");
if (vehInspForm) {
  const newVehInspForm = vehInspForm.cloneNode(true);
  vehInspForm.parentNode.replaceChild(newVehInspForm, vehInspForm);

  newVehInspForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = document.getElementById("v-insp-save-btn");
    const msg = document.getElementById("v-insp-save-msg");

    let checklistResults = {};
    for (let i = 1; i <= vehicleChecklistItems.length; i++) {
      const selected = document.querySelector(
        `input[name="v-chk-${i}"]:checked`,
      );
      if (!selected) {
        alert(`الرجاء تقييم النقطة رقم ${i}`);
        return;
      }
      checklistResults[`Q${i}`] = selected.value;
    }

    const data = {
      project: document.getElementById("v-insp-project").value,
      plate: document.getElementById("v-insp-plate").value,
      contractor: document.getElementById("v-insp-cont").value,
      type: document.getElementById("v-insp-type").value,
      driver: document.getElementById("v-insp-driver").value,
      checklist: checklistResults,
      comments: {
        text: document.getElementById("v-insp-comments").value,
        targetDate: document.getElementById("v-insp-target-date").value,
      },
    };

    btn.disabled = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> جاري الحفظ...';

    try {
      const r = await callApi("saveVehicleInspection", {
        data: data,
        userInfo: currentUser,
      });
      showMessage(msg, r.message, true);
      newVehInspForm.reset();
      window.initVehicleInspectionPage();
    } catch (err) {
      showMessage(msg, err.message, false);
    } finally {
      btn.disabled = false;
      btn.innerHTML = '<i class="fas fa-save"></i> اعتماد وحفظ الفحص';
    }
  });
}

const inspForm = document.getElementById("veh-insp-form");
if (inspForm) {
  inspForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = document.getElementById("v-insp-save-btn");
    const msg = document.getElementById("v-insp-save-msg");

    // تجميع نتيجة الـ 26 نقطة
    let checklistResults = {};
    for (let i = 1; i <= 26; i++) {
      const selected = document.querySelector(`input[name="chk-${i}"]:checked`);
      if (!selected) {
        alert(`الرجاء تقييم النقطة رقم ${i}`);
        return;
      }
      checklistResults[`Q${i}`] = selected.value; // بيخزن S أو U أو NA
    }

    const data = {
      project: document.getElementById("v-insp-project").value,
      plate: document.getElementById("v-insp-plate").value,
      contractor: document.getElementById("v-insp-cont").value,
      type: document.getElementById("v-insp-type").value,
      driver: document.getElementById("v-insp-driver").value,
      checklist: checklistResults,
      comments: {
        text: document.getElementById("v-insp-comments").value,
        targetDate: document.getElementById("v-insp-target-date").value,
      },
    };

    btn.disabled = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> جاري الحفظ...';

    try {
      const r = await callApi("saveVehicleInspection", {
        data: data,
        userInfo: currentUser,
      });
      showMessage(msg, r.message, true);
      inspForm.reset();
      document.getElementById("v-insp-cont").value = "";
      document.getElementById("v-insp-type").value = "";
      document.getElementById("v-insp-driver").value = "";
    } catch (err) {
      showMessage(msg, err.message, false);
    } finally {
      btn.disabled = false;
      btn.innerHTML = '<i class="fas fa-save"></i> اعتماد وحفظ الفحص';
    }
  });
}
// =================================================================
// الحل الجذري: دوال مستقلة تماماً للبوب أب في قسم السيارات
// =================================================================

// 1. فتح بوب أب عمال المقاول (خاص بالسيارات فقط)
window.openVehWorkerSelector = async function () {
  const contractorName = document.getElementById("veh-contractor").value;
  if (!contractorName) {
    alert("الرجاء اختيار المقاول أولاً");
    return;
  }

  const modal = document.getElementById("worker-selector-modal");
  if (modal) modal.style.display = "flex";

  const searchBox = document.getElementById("worker-search-box");
  if (searchBox) {
    searchBox.value = "";
    searchBox.oninput = window.filterVehWorkerList; // ربط البحث بدالة السيارات
    searchBox.focus();
  }

  const container = document.getElementById("worker-list-container");
  if (container) {
    container.innerHTML = `
        <div style="text-align:center; padding:30px; color:#ff9800;">
            <i class="fas fa-spinner fa-spin fa-2x"></i>
            <p style="margin-top:10px;">جاري جلب عمال المقاول...</p>
        </div>`;
  }

  try {
    const response = await callApi("getContractorWorkers", {
      contractorName: contractorName,
    });
    if (response.status === "success") {
      window.currentContractorWorkers = response.workers;
      window.renderVehWorkersInModal(response.workers);
    }
  } catch (e) {
    if (container)
      container.innerHTML =
        '<p style="text-align:center; color:red; padding:20px;">حدث خطأ في الاتصال بقاعدة البيانات.</p>';
  }
};

// 2. رسم العمال في البوب أب (وتوجيه الضغطة لدالة السيارات)
window.renderVehWorkersInModal = function (workers) {
  const container = document.getElementById("worker-list-container");
  if (!container) return;

  if (!workers || workers.length === 0) {
    container.innerHTML = `
          <div style="text-align:center; padding:20px; color:#666;">
              <p>لا يوجد عمال مسجلين لهذه الشركة حتى الآن.</p>
              <button class="btn btn-primary" onclick="window.addNewVehWorkerManually()" style="margin-top:10px;">
                 <i class="fas fa-plus"></i> تسجيل سائق جديد
              </button>
          </div>`;
  } else {
    let html = workers
      .map(
        (w) => `
            <div class="ppe-cart-item" style="cursor:pointer; margin-bottom:5px;" onclick="window.selectVehWorker('${w.id}', '${w.name}')">
                <div style="text-align:right;">
                    <span style="display:block; font-weight:700;">${w.name}</span>
                    <small style="color:#666;">ID: ${w.id}</small>
                </div>
                <i class="fas fa-check-circle" style="color:#28a745;"></i>
            </div>
        `,
      )
      .join("");

    html += `
          <button class="btn-secondary" onclick="window.addNewVehWorkerManually()" style="width:100%; margin-top:15px; background:#17a2b8; color:white; border:none; padding:10px; border-radius:4px;">
             <i class="fas fa-plus"></i> السائق غير موجود بالقائمة؟ سجل سائق جديد
          </button>`;

    container.innerHTML = html;
  }
};

// 3. فلترة العمال في البوب أب (خاص بالسيارات)
window.filterVehWorkerList = function () {
  const query = document
    .getElementById("worker-search-box")
    .value.toLowerCase();
  const filtered = (window.currentContractorWorkers || []).filter(
    (w) => w.name.toLowerCase().includes(query) || w.id.includes(query),
  );
  window.renderVehWorkersInModal(filtered);
};

// 4. دالة اختيار العامل (خاصة بالسيارات فقط)
window.selectVehWorker = function (id, name) {
  const nameInput = document.getElementById("veh-driver-name");
  const nidInput = document.getElementById("veh-driver-nid");

  if (nameInput) {
    nameInput.value = name;
    nameInput.readOnly = true;
    nameInput.style.backgroundColor = "#e8f5e9"; // لون أخضر
  }
  if (nidInput) {
    nidInput.value = id;
    nidInput.readOnly = true;
    nidInput.style.backgroundColor = "#f0f0f0";
  }

  const modal = document.getElementById("worker-selector-modal");
  if (modal) modal.style.display = "none";
};

// 5. إضافة عامل يدوي (خاصة بالسيارات)
window.addNewVehWorkerManually = function () {
  const query = document.getElementById("worker-search-box").value;
  const nameInput = document.getElementById("veh-driver-name");
  const nidInput = document.getElementById("veh-driver-nid");

  if (nameInput) {
    nameInput.value = query;
    nameInput.readOnly = false;
    nameInput.style.backgroundColor = "#fff";
  }
  if (nidInput) {
    nidInput.value = "";
    nidInput.readOnly = false;
    nidInput.style.backgroundColor = "#fff";
    nidInput.focus();
  }

  const modal = document.getElementById("worker-selector-modal");
  if (modal) modal.style.display = "none";

  alert(
    "الرجاء إدخال الرقم القومي للسائق الجديد ثم الضغط على زر (فحص) للتأكد من عدم تسجيله مسبقاً.",
  );
};

// ---------------------------------------------------------------------
// 6. دوال الموظفين (للسويدي) مستقلة للسيارات
// ---------------------------------------------------------------------
window.openVehEmpSelector = function () {
  const proj = document.getElementById("veh-project").value;
  if (!proj) {
    alert("الرجاء اختيار المشروع أولاً");
    return;
  }

  const modal = document.getElementById("emp-selector-modal");
  if (modal) modal.style.display = "flex";

  const searchBox = document.getElementById("emp-search-box");
  if (searchBox) {
    searchBox.value = "";
    searchBox.oninput = window.filterVehEmpList;
    searchBox.focus();
  }

  const list = (window.ppeEmployees || []).filter((e) => e.project === proj);
  window.renderVehEmpsInModal(list);
};

window.renderVehEmpsInModal = function (list) {
  const container = document.getElementById("emp-list-container");
  if (!container) return;

  if (!list || list.length === 0) {
    container.innerHTML =
      '<p style="text-align:center; padding:20px; color:#999;">لا يوجد موظفين</p>';
    return;
  }
  container.innerHTML = list
    .map(
      (e) => `
        <div class="ppe-cart-item" style="cursor:pointer; margin-bottom:8px;" onclick="window.selectVehEmployee('${e.id}', '${e.name}')">
            <div style="text-align:right;">
                <span style="display:block; font-weight:700;">${e.name}</span>
                <small style="color:#666;">ID: ${e.id} | ${e.project}</small>
            </div>
            <i class="fas fa-check-circle" style="color:#007bff;"></i>
        </div>
    `,
    )
    .join("");
};

window.filterVehEmpList = function () {
  const query = document.getElementById("emp-search-box").value.toLowerCase();
  const proj = document.getElementById("veh-project").value;
  const baseList = (window.ppeEmployees || []).filter(
    (e) => e.project === proj,
  );
  const filtered = baseList.filter(
    (e) =>
      e.name.toLowerCase().includes(query) || e.id.toString().includes(query),
  );
  window.renderVehEmpsInModal(filtered);
};

window.selectVehEmployee = function (id, name) {
  const nameInput = document.getElementById("veh-driver-name");
  const nidInput = document.getElementById("veh-driver-nid");

  if (nameInput) {
    nameInput.value = name;
    nameInput.readOnly = true;
    nameInput.style.backgroundColor = "#e8f5e9";
  }
  if (nidInput) {
    nidInput.value = id;
    nidInput.readOnly = true;
    nidInput.style.backgroundColor = "#f0f0f0";
  }

  const modal = document.getElementById("emp-selector-modal");
  if (modal) modal.style.display = "none";
};

// =================================================================
// --- وحدة إدارة السيارات (Manage Vehicles) ---
// =================================================================

window.allVehiclesData = [];

window.initManageVehiclesPage = async function () {
  const projSelect = document.getElementById("manage-veh-project");

  // تعبئة المشاريع
  if (projSelect && projSelect.options.length <= 1) {
    const userProj = (currentUser.projects || "").toString();
    let acc = [];
    if (
      typeof window.ppeLocations !== "undefined" &&
      window.ppeLocations.length > 0
    ) {
      acc =
        userProj === "ALL"
          ? window.ppeLocations
          : window.ppeLocations.filter((p) => userProj.includes(p));
    } else if (initialData && initialData.projects) {
      acc =
        userProj === "ALL"
          ? initialData.projects
          : initialData.projects.filter((p) => userProj.includes(p));
    }
    acc.forEach((p) => projSelect.add(new Option(p, p)));
  }

  window.loadManageVehicles();
};

window.loadManageVehicles = async function () {
  const container = document.getElementById("manage-veh-results");
  const projFilter = document.getElementById("manage-veh-project").value;

  container.innerHTML =
    '<div class="loader-small">جاري جلب بيانات السيارات...</div>';

  try {
    const r = await callApi("getAllVehicles", { userInfo: currentUser });
    if (r.status === "success") {
      // فلترة حسب المشروع المختار
      if (projFilter !== "ALL_ACCESSIBLE") {
        window.allVehiclesData = r.vehicles.filter(
          (v) => v.project === projFilter,
        );
      } else {
        window.allVehiclesData = r.vehicles;
      }
      window.renderManageVehicles(window.allVehiclesData);
    } else {
      container.innerHTML = `<p class="error-message">${r.message}</p>`;
    }
  } catch (e) {
    container.innerHTML = `<p class="error-message">خطأ: ${e.message}</p>`;
  }
};

// حساب الأيام المتبقية وحالة الرخصة
function checkLicenseStatus(dateStr) {
  if (!dateStr || dateStr === "-")
    return { status: "unknown", days: 0, text: "-", badge: "bg-secondary" };

  const expDate = new Date(dateStr);
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const diffTime = expDate - today;
  const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

  if (diffDays < 0)
    return {
      status: "expired",
      days: diffDays,
      text: "منتهية",
      badge: "bg-danger",
    };
  if (diffDays <= 30)
    return {
      status: "warning",
      days: diffDays,
      text: `تنتهي خلال ${diffDays} يوم`,
      badge: "bg-warning",
    };
  return {
    status: "valid",
    days: diffDays,
    text: "سارية",
    badge: "bg-success",
  };
}

window.renderManageVehicles = function (data) {
  const container = document.getElementById("manage-veh-results");
  document.getElementById("veh-alerts-dashboard").style.display = "grid";

  let total = data.length;
  let warning = 0;
  let danger = 0;

  if (total === 0) {
    container.innerHTML =
      '<p style="text-align:center; padding:20px;">لا توجد سيارات مسجلة.</p>';
    document.getElementById("veh-count-total").textContent = "0";
    document.getElementById("veh-count-warning").textContent = "0";
    document.getElementById("veh-count-danger").textContent = "0";
    return;
  }

  let html = `<table class="results-table" style="font-size:0.85rem;">
      <thead>
          <tr>
              <th>رقم اللوحة</th>
              <th>المشروع والمقاول</th>
              <th>السائق</th>
              <th>رخصة السيارة</th>
              <th>رخصة السائق</th>
              <th style="text-align:center;">إجراءات وتفاصيل</th>
          </tr>
      </thead>
      <tbody>`;

  data.forEach((v) => {
    const vehLic = checkLicenseStatus(v.vehLicExp);
    const drvLic = checkLicenseStatus(v.drvLicExp);

    if (vehLic.status === "expired" || drvLic.status === "expired") danger++;
    else if (vehLic.status === "warning" || drvLic.status === "warning")
      warning++;

    html += `<tr>
          <td style="font-weight:bold; font-size:1.1em; color:#0056b3;">${v.plate}</td>
          <td><strong>${v.project}</strong><br><small style="color:#666;">${v.contractor}</small></td>
          <td><strong>${v.driver}</strong><br><small style="color:#666;">${v.driverNid}</small></td>
          <td>
              ${v.vehLicExp}<br>
              <span class="badge ${vehLic.badge}" style="font-size:0.7em;">${vehLic.text}</span>
          </td>
          <td>
              ${v.drvLicExp}<br>
              <span class="badge ${drvLic.badge}" style="font-size:0.7em;">${drvLic.text}</span>
          </td>
          <td style="text-align:center;">
              <div style="display:flex; justify-content:center; gap:5px; margin-bottom:5px;">
                  <button class="btn-small btn-secondary" onclick="window.viewVehicleGPS('${v.id}')" style="background:#17a2b8; border:none; color:white;" title="بيانات الـ GPS">
                      <i class="fas fa-map-marker-alt"></i> GPS
                  </button>
                  <button class="btn-small btn-secondary" onclick="window.viewVehicleInspections('${v.plate}')" style="background:#28a745; border:none; color:white;" title="سجل الفحوصات">
                      <i class="fas fa-clipboard-check"></i> الفحوصات
                  </button>
              </div>
              <div style="display:flex; justify-content:center; gap:5px;">
                  <button class="btn-small btn-secondary" onclick="window.openEditVehicle('${v.id}')" style="background:#ffc107; border:none; color:#000;" title="تعديل البيانات">
                      <i class="fas fa-edit"></i> تعديل
                  </button>
                  <button class="btn-small btn-danger" onclick="window.deleteVehicle('${v.id}', '${v.plate}')" title="مسح من الموقع">
                      <i class="fas fa-trash-alt"></i> إزالة
                  </button>
              </div>
          </td>
      </tr>`;
  });

  html += `</tbody></table>`;
  container.innerHTML = html;

  // تحديث لوحة التنبيهات
  document.getElementById("veh-count-total").textContent = total;
  document.getElementById("veh-count-warning").textContent = warning;
  document.getElementById("veh-count-danger").textContent = danger;
};

// --- دوال عرض النوافذ المنبثقة الجديدة ---

window.viewVehicleGPS = function (id) {
  const veh = window.allVehiclesData.find((v) => v.id === id);
  if (!veh) return;

  document.getElementById("gps-plate-display").textContent = veh.plate;
  document.getElementById("gps-app-display").textContent =
    veh.gpsApp || "غير مسجل";
  document.getElementById("gps-user-display").textContent =
    veh.gpsUser || "غير مسجل";
  document.getElementById("gps-pass-display").textContent =
    veh.gpsPass || "غير مسجل";

  document.getElementById("gps-veh-modal").style.display = "flex";
};

window.viewVehicleInspections = async function (plate) {
  const modal = document.getElementById("insp-history-modal");
  const container = document.getElementById("insp-history-results");

  document.getElementById("insp-history-plate").textContent = plate;
  modal.style.display = "flex";
  container.innerHTML =
    '<div class="loader-small">جاري جلب السجل التفصيلي للفحوصات...</div>';

  try {
    const r = await callApi("getVehicleInspections", { plate: plate });
    if (r.status === "success") {
      if (r.data.length === 0) {
        container.innerHTML =
          '<p style="text-align:center; padding:20px; color:#666;">لم يتم إجراء أي فحوصات لهذه السيارة حتى الآن.</p>';
      } else {
        let html = `<div style="display: flex; flex-direction: column; gap: 15px;">`;

        r.data.forEach((insp, inspIndex) => {
          // توليد الـ 26 نقطة
          let checklistHtml = "";
          if (typeof vehicleChecklistItems !== "undefined") {
            vehicleChecklistItems.forEach((item, idx) => {
              const qKey = `Q${idx + 1}`;
              const score = insp.checklist[qKey] || "-";

              let badgeColor = "#6c757d";
              let scoreLabel = score;
              if (score === "S") {
                badgeColor = "#28a745";
                scoreLabel = "تحقق (S)";
              } else if (score === "U") {
                badgeColor = "#dc3545";
                scoreLabel = "غير متحقق (U)";
              } else if (score === "NA") {
                badgeColor = "#6c757d";
                scoreLabel = "غير مطلوب";
              }

              const arText = item.split(" - ")[0]; // نأخذ الجزء العربي فقط للاختصار

              checklistHtml += `
                            <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #eee; padding: 8px 0;">
                                <span style="flex: 1; padding-left: 10px; font-size: 0.85rem; color:#333;">${idx + 1}. ${arText}</span>
                                <span class="badge" style="background-color: ${badgeColor}; color: white; padding: 4px 8px; font-size: 0.75rem;">${scoreLabel}</span>
                            </div>`;
            });
          }

          // كارت الفحص الواحد (أكورديون)
          // أول كارت نخليه مفتوح تلقائي، والباقي مقفول
          const isFirst = inspIndex === 0;
          const displayStyle = isFirst ? "block" : "none";
          const iconClass = isFirst ? "fa-chevron-up" : "fa-chevron-down";

          html += `
                    <div style="border: 1px solid #ddd; border-radius: 8px; overflow: hidden; background: #fff; box-shadow: 0 2px 4px rgba(0,0,0,0.02);">
                        <div style="background: #f8f9fa; padding: 15px; cursor: pointer; display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #eee;" 
                             onclick="const details = this.nextElementSibling; const icon = this.querySelector('.toggle-icon'); if(details.style.display === 'none'){ details.style.display = 'block'; icon.classList.replace('fa-chevron-down', 'fa-chevron-up'); } else { details.style.display = 'none'; icon.classList.replace('fa-chevron-up', 'fa-chevron-down'); }">
                            <div>
                                <strong style="color: #2C2A29; font-size: 1.1rem;">تاريخ الفحص: ${insp.date}</strong> <br>
                                <small style="color: #0056b3;"><i class="fas fa-user-shield"></i> المفتش: ${insp.inspector}</small>
                            </div>
                            <div style="color: #666; font-weight: bold; font-size: 0.9rem;">
                                عرض التفاصيل <i class="fas ${iconClass} toggle-icon" style="margin-right: 5px;"></i>
                            </div>
                        </div>

                        <div style="display: ${displayStyle}; padding: 15px;">
                            <div style="margin-bottom: 15px; background: #fff3cd; padding: 12px; border-right: 4px solid #ffc107; border-radius: 4px;">
                                <p style="margin: 0 0 8px 0; color: #333; line-height: 1.5;"><strong><i class="fas fa-comment-dots"></i> الملاحظات:</strong><br> ${insp.comments}</p>
                                <p style="margin: 0; color: #dc3545; font-weight: bold;">
                                    <i class="fas fa-calendar-times"></i> تاريخ الهدف للإصلاح: ${insp.targetDate && insp.targetDate !== "-" ? insp.targetDate : "غير محدد"}
                                </p>
                            </div>

                            <h4 style="margin-bottom: 10px; color: #17a2b8; border-bottom: 2px dashed #eee; padding-bottom: 5px;">
                                <i class="fas fa-list-ul"></i> تفاصيل الـ 26 بند:
                            </h4>

                            <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(250px, 1fr)); gap: 0 20px;">
                               ${checklistHtml}
                            </div>
                        </div>
                    </div>`;
        });

        html += `</div>`;
        container.innerHTML = html;
      }
    } else {
      container.innerHTML = `<p class="error-message">${r.message}</p>`;
    }
  } catch (e) {
    container.innerHTML = `<p class="error-message">حدث خطأ: ${e.message}</p>`;
  }
};

window.filterManageVehicles = function () {
  const query = document
    .getElementById("manage-veh-search")
    .value.toLowerCase();
  const filtered = window.allVehiclesData.filter(
    (v) =>
      v.plate.toLowerCase().includes(query) ||
      v.driver.toLowerCase().includes(query) ||
      v.contractor.toLowerCase().includes(query),
  );
  window.renderManageVehicles(filtered);
};

// --- التعديل والمسح ---
window.openEditVehicle = function (id) {
  const veh = window.allVehiclesData.find((v) => v.id === id);
  if (!veh) return;

  document.getElementById("e-veh-id").value = veh.id;
  document.getElementById("e-veh-plate").value = veh.plate;
  document.getElementById("e-veh-type").value = veh.type;

  // تحويل صيغة التاريخ لـ YYYY-MM-DD عشان الـ input date يقرأها
  try {
    document.getElementById("e-veh-lic-exp").value = new Date(
      veh.vehLicExp.split("/").reverse().join("-"),
    )
      .toISOString()
      .split("T")[0];
    document.getElementById("e-drv-lic-exp").value = new Date(
      veh.drvLicExp.split("/").reverse().join("-"),
    )
      .toISOString()
      .split("T")[0];
  } catch (e) {}

  document.getElementById("e-drv-name").value = veh.driver;
  document.getElementById("e-drv-nid").value = veh.driverNid;

  document.getElementById("edit-veh-modal").style.display = "flex";
};

// حفظ التعديلات
const eVehForm = document.getElementById("edit-veh-form");
if (eVehForm) {
  eVehForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = document.getElementById("e-veh-save-btn");
    btn.disabled = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> جاري الحفظ...';

    const data = {
      id: document.getElementById("e-veh-id").value,
      plate: document.getElementById("e-veh-plate").value,
      type: document.getElementById("e-veh-type").value,
      vehLicExp: document.getElementById("e-veh-lic-exp").value,
      drvLicExp: document.getElementById("e-drv-lic-exp").value,
      driverName: document.getElementById("e-drv-name").value,
      driverNid: document.getElementById("e-drv-nid").value,
    };

    try {
      const r = await callApi("updateVehicleData", {
        vehData: data,
        userInfo: currentUser,
      });
      alert(r.message);
      document.getElementById("edit-veh-modal").style.display = "none";
      window.loadManageVehicles(); // ريفريش الجدول
    } catch (err) {
      alert(err.message);
    } finally {
      btn.disabled = false;
      btn.innerHTML = "حفظ التعديلات";
    }
  });
}

// مسح السيارة
window.deleteVehicle = async function (id, plate) {
  if (
    !confirm(
      `هل أنت متأكد من إزالة السيارة رقم (${plate}) نهائياً من الموقع؟\n(هذا الإجراء لا يمكن التراجع عنه)`,
    )
  )
    return;

  window.showLoader("جاري إزالة السيارة...");
  try {
    const r = await callApi("deleteVehicleRecord", {
      vehId: id,
      userInfo: currentUser,
    });
    alert(r.message);
    window.loadManageVehicles(); // ريفريش الجدول
  } catch (e) {
    alert(e.message);
  } finally {
    window.hideLoader();
  }
};

// =================================================================
// --- وحدة تسجيل المعدات (Equipment Registration) ---
// =================================================================

// مصفوفة بنود فحص المعدات (يمكنك تعديل الأسئلة وزيادتها حسب الشيت الخاص بك)
const equipmentChecklistItems = [
  "وثائق المعدة (شهادة الفحص / الطرف الثالث) - Third Party Certificate",
  "رخصة المعداتي / المشغل - Operator License",
  "الهيكل الخارجي العام للمعدة - General Body Condition",
  "حالة الإطارات أو الجنزير - Tires / Tracks Condition",
  "المحرك وعدم وجود تسريب زيوت أو وقود - Engine & Leaks",
  "النظام الهيدروليكي وخراطيم الضغط - Hydraulic System & Hoses",
  "حالة الفرامل (الأساسية واليدوية) - Brakes",
  "الإضاءة الأمامية والخلفية والإشارات - Lights & Signals",
  "إنذار الرجوع للخلف وآلة التنبيه (البوق) - Reverse Alarm & Horn",
  "المرايا والرؤية من الكابينة - Mirrors & Visibility",
  "توفر وصلاحية طفاية الحريق - Fire Extinguisher",
  "حالة حزام الأمان - Seat Belt Condition",
  "حالة هوك الرفع والواير (للأوناش) - Lifting Hook & Wire Ropes",
  "مفاتيح الإيقاف الطارئ ومحددات الأمان - Emergency Stop Buttons & Limiters",
];

window.initNewEquipmentPage = async function () {
  const eqProject = document.getElementById("eq-project");
  const eqDate = document.getElementById("eq-date");
  const eqTime = document.getElementById("eq-time");

  // 1. ضبط التاريخ والوقت
  const now = new Date();
  if (eqDate) eqDate.valueAsDate = now;
  if (eqTime) {
    const hh = String(now.getHours()).padStart(2, "0");
    const mm = String(now.getMinutes()).padStart(2, "0");
    eqTime.value = `${hh}:${mm}`;
  }

  // 2. تحميل البيانات الأولية إذا لم تكن محملة
  if (!window.ppeLocations || window.ppeLocations.length === 0) {
    try {
      const r = await callApi("getInventoryInitData", {
        userInfo: currentUser,
      });
      if (r.status === "success") {
        window.ppeLocations = r.locations;
      }
    } catch (e) {
      console.error("فشل التحميل الأولي للمعدات:", e);
    }
  }

  // 3. تعبئة المشاريع
  if (eqProject && eqProject.options.length <= 1) {
    const userProj = (currentUser.projects || "").toString();
    let acc = [];
    if (
      typeof window.ppeLocations !== "undefined" &&
      window.ppeLocations.length > 0
    ) {
      acc =
        userProj === "ALL"
          ? window.ppeLocations
          : window.ppeLocations.filter((p) => userProj.includes(p));
    } else if (initialData && initialData.projects) {
      acc =
        userProj === "ALL"
          ? initialData.projects
          : initialData.projects.filter((p) => userProj.includes(p));
    }
    fillSelect(eqProject, acc);
  }

  window.toggleEqCert(); // تهيئة حقول الشهادة
};

// جلب المقاولين عند تغيير المشروع
window.updateEqContractors = async function () {
  const proj = document.getElementById("eq-project").value;
  const eqContractor = document.getElementById("eq-contractor");

  if (!proj) {
    eqContractor.innerHTML =
      '<option value="">-- اختر المشروع أولاً --</option>';
    eqContractor.disabled = true;
    return;
  }

  eqContractor.innerHTML = "<option>جاري التحميل...</option>";
  eqContractor.disabled = true;

  try {
    const r = await callApi("getContractorsForProject", { projectName: proj });
    if (r.status === "success" && r.contractors && r.contractors.length > 0) {
      fillSelect(eqContractor, r.contractors);
      eqContractor.disabled = false;
    } else {
      eqContractor.innerHTML =
        '<option value="">لا يوجد مقاولين مسجلين</option>';
    }
  } catch (e) {
    eqContractor.innerHTML = "<option>خطأ في التحميل</option>";
  }
};

// إظهار/إخفاء حقول الشهادة
window.toggleEqCert = function () {
  const hasCert = document.getElementById("eq-has-cert").value;
  const certGroup = document.getElementById("eq-cert-group");
  const certIssuer = document.getElementById("eq-cert-issuer");
  const certExp = document.getElementById("eq-cert-exp");
  const certSerial = document.getElementById("eq-cert-serial"); // السيريال الجديد

  if (hasCert === "نعم") {
    certGroup.style.display = "flex";
    certIssuer.setAttribute("required", "required");
    certExp.setAttribute("required", "required");
    certSerial.setAttribute("required", "required");
  } else {
    certGroup.style.display = "none";
    certIssuer.removeAttribute("required");
    certExp.removeAttribute("required");
    certSerial.removeAttribute("required");
    certIssuer.value = "";
    certExp.value = "";
    certSerial.value = "";
  }
};

// حفظ النموذج وإرساله للسيرفر
const eqForm = document.getElementById("equipment-form");
if (eqForm) {
  const newEqForm = eqForm.cloneNode(true);
  eqForm.parentNode.replaceChild(newEqForm, eqForm);

  newEqForm.addEventListener("submit", async (e) => {
    e.preventDefault();

    const btn = document.getElementById("eq-save-btn");
    const msg = document.getElementById("eq-save-msg");
    let checklistResults = {};
    // اللف على عدد أسئلة المعدات (تأكد أن equipmentChecklistItems معرفة لديك)
    for (let i = 1; i <= equipmentChecklistItems.length; i++) {
      const selectEl = document.getElementById(`eq-chk-${i}`);
      if (selectEl) {
        checklistResults[`Q${i}`] = selectEl.value; // سيخزن (أخضر، أصفر، أزرق، أبيض)
      }
    }
    const eqData = {
      date: document.getElementById("eq-date").value,
      time: document.getElementById("eq-time").value,
      project: document.getElementById("eq-project").value,
      contractor: document.getElementById("eq-contractor").value,
      ownerCompany: document.getElementById("eq-owner-company").value,

      type: document.getElementById("eq-type").value,
      plateChassis:
        document.getElementById("eq-plate-chassis").value || "غير محدد",
      capacity: document.getElementById("eq-capacity").value || "غير محدد",

      operatorName: document.getElementById("eq-operator-name").value,
      operatorNid: document.getElementById("eq-operator-nid").value,
      operatorLicenseExp: document.getElementById("eq-operator-license-exp")
        .value,

      hasCert: document.getElementById("eq-has-cert").value,
      colorCode: document.getElementById("eq-color-code").value,
      certSerial: document.getElementById("eq-cert-serial")
        ? document.getElementById("eq-cert-serial").value
        : "لا يوجد",
      certIssuer: document.getElementById("eq-cert-issuer").value || "لا يوجد",
      certExp: document.getElementById("eq-cert-exp").value || "لا يوجد",
      checklist: checklistResults,
    };

    if (!eqData.contractor) {
      alert("الرجاء اختيار المقاول المورد للمعدة.");
      return;
    }

    btn.disabled = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> جاري الحفظ...';

    try {
      const r = await callApi("saveEquipmentRecord", {
        eqData: eqData,
        userInfo: currentUser,
      });
      showMessage(msg, r.message, true);
      newEqForm.reset();
      window.initNewEquipmentPage();
    } catch (err) {
      showMessage(msg, err.message, false);
    } finally {
      btn.disabled = false;
      btn.innerHTML = '<i class="fas fa-save"></i> تسجيل المعدة في الموقع';
    }
  });
}
// دالة لتغيير لون القائمة المنسدلة بناءً على التقييم المختار
// دالة تلوين قائمة كود الشهر
window.updateEqColorSelect = function (selectEl) {
  const val = selectEl.value;
  selectEl.style.color = "#000"; // افتراضي

  if (val === "أخضر") {
    selectEl.style.backgroundColor = "#28a745";
    selectEl.style.color = "#fff";
  } else if (val === "أصفر") {
    selectEl.style.backgroundColor = "#ffc107";
  } else if (val === "أزرق") {
    selectEl.style.backgroundColor = "#007bff";
    selectEl.style.color = "#fff";
  } else {
    selectEl.style.backgroundColor = "#ffffff";
  }
};
// =================================================================
// --- وحدة الفحص الدوري للمعدات (Equipment Inspection) ---
// =================================================================

const heavyEqChecklistItems = [
  "شهادات المعايرة والرخص وجدول الاحمال ومرشد المستخدم - Calibration Certificates, Load Chart and manual",
  "كابينة القيادة (زجاج-مرايا-مساحات-حزام-طريق وصول) - Operating Unit status",
  "التلفيات وحالة البنوز - Damages and pins status",
  "حالة النظام الهيدروليكي - Hydraulic system condition",
  "حالة المحرك (مستوى المياه والزيت) - Engine status",
  "جنزير الكاتينة والاطارات - Crawling Parts, Tires and Wheels",
  "حالة البطاريات ومستوى ماؤها - Batteries status",
  "تسرب الزيوت - Oil leak",
  "الفرامل - Mechanical brake",
  "تانك الوقود ومستواه - Fuel tank and Level",
  "العلامات التحذيرية - Warning signs",
  "حالة الذراع - Boom status",
  "الأسلاك الكهربية والإضاءات والإشارات وسارينة الإنذار - Electrical wiring, lights, alarms",
  "وسائل حماية الأجزاء الساخنة والمتحركة - Hot/Rotating parts protection",
  "التشحيم - Lubrication",
  "طفاية الحريق - Fire Extinguishers",
  "حالة إسطوانة الدك - Roller status",
  "حالة الكبشة - Bucket Status",
  "حالة الدقاق - Jack Hammer Status",
  "حالة العادم الخارج من المعدة - Exhausts status / Emissions",
];

const liftingEqChecklistItems = [
  "شهادات المعايرة والرخص وجدول الاحمال ومرشد المستخدم - Calibration Certificates, Load chart and manual",
  "كابينة القيادة (زجاج-مرايا-مساحات-حزام-طريق وصول) - Operating Unit status",
  "حالة أسلاك الرفع وحالة الخطاف ومانع إنزلاق الحمولة - Wire, hook block and Load safety latch",
  "حالة البكرة - Sheave condition",
  "الحاسب الآلى - Computer system",
  "حالة البطاريات ومستوى ماؤها - Batteries status",
  "تسرب الزيوت - Oil leak",
  "الفرامل - Mechanical brakes",
  "الركائز والقواعد (Outrigger) - Outrigger and pads",
  "تانك الوقود ومستواه - Fuel tank and level",
  "حالة ذراع الرفع - Boom status",
  "نظام الأمان اليدوى في حالات الطوارئ - Manual system for emergency cases",
  "حالة المحرك (مستوى المياه والزيت) - Engine status",
  "الأسلاك الكهربية والإضاءات والإشارات وسارينة الإنذار - Electrical wiring, lights, alarms",
  "وسائل حماية الأجزاء الساخنة والمتحركة - Hot/Rotating parts protection",
  "مفتاح إيقاف الرفع الآلى - Limit switches",
  "التشحيم - Lubrication",
  "العلامات التحذيرية - Warning signs",
  "طفاية الحريق - Fire extinguishers",
  "جنزير الكاتينة والاطارات - Crawling parts, tires and wheels",
  "حالة النظام الهيدروليكي - Hydraulic system condition",
  "التلفيات وحالة البنوز - Mechanical damages and pins",
  "حالة الشوكة - Fork status",
  "حالة الباسكت - Basket Status",
];

let currentProjectEquipments = [];

window.initEquipmentInspectionPage = function () {
  const projSelect = document.getElementById("e-insp-project");

  // تعبئة المشاريع
  if (projSelect && projSelect.options.length <= 1) {
    const userProj = (currentUser.projects || "").toString();
    let acc = [];
    if (typeof ppeLocations !== "undefined" && ppeLocations.length > 0) {
      acc =
        userProj === "ALL"
          ? ppeLocations
          : ppeLocations.filter((p) => userProj.includes(p));
    } else if (initialData && initialData.projects) {
      acc =
        userProj === "ALL"
          ? initialData.projects
          : initialData.projects.filter((p) => userProj.includes(p));
    }
    window.fillSelect(projSelect, acc);
  }
  window.renderEquipmentChecklist();
};

window.updateEqColorSelect = function (selectEl) {
  const val = selectEl.value;
  selectEl.style.color = "#000";

  if (val === "أخضر") {
    selectEl.style.backgroundColor = "#28a745";
    selectEl.style.color = "#fff";
  } else if (val === "أصفر") {
    selectEl.style.backgroundColor = "#ffc107";
  } else if (val === "أزرق") {
    selectEl.style.backgroundColor = "#007bff";
    selectEl.style.color = "#fff";
  } else if (val === "أحمر") {
    selectEl.style.backgroundColor = "#dc3545";
    selectEl.style.color = "#fff";
  } else {
    selectEl.style.backgroundColor = "#ffffff";
  }
};

window.renderEquipmentChecklist = function () {
  const container = document.getElementById("e-insp-cards-container");
  if (!container) return;

  const typeRadio = document.querySelector(
    'input[name="eq-insp-type"]:checked',
  );
  if (!typeRadio) return;

  const type = typeRadio.value;
  const items =
    type === "Heavy" ? heavyEqChecklistItems : liftingEqChecklistItems;

  let html = "";
  items.forEach((item, index) => {
    const i = index + 1;
    const parts = item.split(" - ");
    const arText = parts[0];
    const enText = parts[1]
      ? `<br><small style="color:#666; font-weight:normal; font-size:0.85rem;">${parts[1]}</small>`
      : "";

    // رسم كروت فحص ال عدات بنفس الشكل الرايق
    html += `
            <div class="insp-item-card">
                <div class="insp-item-title">
                    <span class="badge-num">${i}</span> ${arText} ${enText}
                </div>
                <div class="insp-options-group">
                    <label class="insp-opt-label">
                        <input type="radio" name="eq-chk-${i}" value="S" required>
                        <div class="insp-opt-btn"><i class="fas fa-check"></i> S</div>
                    </label>
                    <label class="insp-opt-label">
                        <input type="radio" name="eq-chk-${i}" value="U" required>
                        <div class="insp-opt-btn"><i class="fas fa-times"></i> U</div>
                    </label>
                    <label class="insp-opt-label">
                        <input type="radio" name="eq-chk-${i}" value="NA" required>
                        <div class="insp-opt-btn"><i class="fas fa-minus"></i> NA</div>
                    </label>
                </div>
            </div>`;
  });
  container.innerHTML = html;
};

window.updateInspectionEquipments = async function () {
  const proj = document.getElementById("e-insp-project").value;
  const plateSelect = document.getElementById("e-insp-plate");

  document.getElementById("e-insp-cont").value = "";
  document.getElementById("e-insp-type").value = "";

  if (!proj) {
    plateSelect.innerHTML =
      '<option value="">-- اختر المشروع أولاً --</option>';
    plateSelect.disabled = true;
    return;
  }

  plateSelect.innerHTML = "<option>جاري التحميل...</option>";
  plateSelect.disabled = true;

  try {
    const r = await callApi("getProjectEquipments", { projectName: proj });
    if (r.status === "success" && r.equipments && r.equipments.length > 0) {
      currentProjectEquipments = r.equipments;
      plateSelect.innerHTML = '<option value="">-- اختر المعدة --</option>';
      r.equipments.forEach((e) => {
        plateSelect.add(
          new Option(`${e.plateChassis} (${e.type})`, e.plateChassis),
        );
      });
      plateSelect.disabled = false;
    } else {
      plateSelect.innerHTML = '<option value="">لا توجد معدات مسجلة</option>';
    }
  } catch (e) {
    plateSelect.innerHTML = "<option>خطأ في التحميل</option>";
  }
};

window.autoFillEquipDetails = function () {
  const plate = document.getElementById("e-insp-plate").value;
  if (!plate) return;

  const eq = currentProjectEquipments.find((v) => v.plateChassis === plate);
  if (eq) {
    document.getElementById("e-insp-cont").value =
      eq.contractor || eq.ownerCompany || "غير محدد";
    document.getElementById("e-insp-type").value = eq.type;
  }
};

const eqInspForm = document.getElementById("eq-insp-form");
if (eqInspForm) {
  const newEqInspForm = eqInspForm.cloneNode(true);
  eqInspForm.parentNode.replaceChild(newEqInspForm, eqInspForm);

  newEqInspForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = document.getElementById("e-insp-save-btn");
    const msg = document.getElementById("e-insp-save-msg");

    const type = document.querySelector(
      'input[name="eq-insp-type"]:checked',
    ).value;
    const itemsCount =
      type === "Heavy"
        ? heavyEqChecklistItems.length
        : liftingEqChecklistItems.length;

    let checklistResults = {};
    for (let i = 1; i <= itemsCount; i++) {
      const selected = document.querySelector(
        `input[name="eq-chk-${i}"]:checked`,
      );
      if (!selected) {
        alert(`الرجاء تقييم النقطة رقم ${i}`);
        return;
      }
      checklistResults[`Q${i}`] = selected.value;
    }

    const data = {
      project: document.getElementById("e-insp-project").value,
      plateChassis: document.getElementById("e-insp-plate").value,
      contractor: document.getElementById("e-insp-cont").value,
      type: document.getElementById("e-insp-type").value,
      inspectionType: type,
      colorCode: document.getElementById("e-insp-color").value,
      checklist: checklistResults,
      comments: document.getElementById("e-insp-comments").value,
      targetDate: document.getElementById("e-insp-target-date").value,
    };

    btn.disabled = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> جاري الحفظ...';

    try {
      const r = await callApi("saveEquipmentInspection", {
        data: data,
        userInfo: currentUser,
      });
      showMessage(msg, r.message, true);

      newEqInspForm.reset();
      document.getElementById("e-insp-cont").value = "";
      document.getElementById("e-insp-type").value = "";

      const colorSelect = document.getElementById("e-insp-color");
      if (colorSelect) {
        colorSelect.style.backgroundColor = "#fff";
        colorSelect.style.color = "#000";
      }
      window.renderEquipmentChecklist();
    } catch (err) {
      showMessage(msg, err.message, false);
    } finally {
      btn.disabled = false;
      btn.innerHTML = '<i class="fas fa-save"></i> اعتماد وحفظ الفحص';
    }
  });
}
// =================================================================
// --- وحدة إدارة ومتابعة المعدات (Manage Equipment) ---
// =================================================================

window.allEquipmentData = [];

window.initManageEquipmentPage = async function () {
  const projSelect = document.getElementById("manage-eq-project");

  if (projSelect && projSelect.options.length <= 1) {
    const userProj = (currentUser.projects || "").toString();
    let acc = [];
    if (typeof ppeLocations !== "undefined" && ppeLocations.length > 0) {
      acc =
        userProj === "ALL"
          ? ppeLocations
          : ppeLocations.filter((p) => userProj.includes(p));
    } else if (initialData && initialData.projects) {
      acc =
        userProj === "ALL"
          ? initialData.projects
          : initialData.projects.filter((p) => userProj.includes(p));
    }

    // تصفير الخيارات القديمة ثم إضافتها
    projSelect.innerHTML =
      '<option value="ALL_ACCESSIBLE">كل المشاريع</option>';
    acc.forEach((p) => projSelect.add(new Option(p, p)));
  }

  // استدعاء جلب البيانات فوراً
  window.loadManageEquipment();
};

window.loadManageEquipment = async function () {
  const container = document.getElementById("manage-eq-results");
  const projFilter = document.getElementById("manage-eq-project").value;

  container.innerHTML =
    '<div class="loader-small">جاري جلب بيانات المعدات...</div>';

  try {
    const r = await callApi("getAllEquipments", { userInfo: currentUser });
    if (r.status === "success") {
      if (projFilter !== "ALL_ACCESSIBLE") {
        window.allEquipmentData = r.equipments.filter(
          (e) => e.project === projFilter,
        );
      } else {
        window.allEquipmentData = r.equipments;
      }
      window.renderManageEquipment(window.allEquipmentData);
    } else {
      container.innerHTML = `<p class="error-message">${r.message}</p>`;
    }
  } catch (e) {
    container.innerHTML = `<p class="error-message">خطأ: ${e.message}</p>`;
  }
};

window.renderManageEquipment = function (data) {
  const container = document.getElementById("manage-eq-results");
  document.getElementById("eq-alerts-dashboard").style.display = "grid";

  let total = data.length;
  let warning = 0;
  let danger = 0;

  if (total === 0) {
    container.innerHTML =
      '<p style="text-align:center; padding:20px;">لا توجد معدات مسجلة.</p>';
    document.getElementById("eq-count-total").textContent = "0";
    document.getElementById("eq-count-warning").textContent = "0";
    document.getElementById("eq-count-danger").textContent = "0";
    return;
  }

  let html = `<table class="results-table" style="font-size:0.85rem;">
        <thead>
            <tr>
                <th>الكود/الشاسيه</th>
                <th>المشروع والمقاول</th>
                <th>النوع والمشغل</th>
                <th>شهادة المعايرة</th>
                <th>رخصة المشغل</th>
                <th style="text-align:center;">كود الفحص</th>
                <th style="text-align:center;">إجراءات وتفاصيل</th>
            </tr>
        </thead>
        <tbody>`;

  data.forEach((eq) => {
    const certExp = checkLicenseStatus(eq.certExp);
    const opExp = checkLicenseStatus(eq.operatorLicExp);

    let isRejected = eq.colorCode && eq.colorCode.includes("أحمر");

    if (
      isRejected ||
      certExp.status === "expired" ||
      opExp.status === "expired"
    ) {
      danger++;
    } else if (certExp.status === "warning" || opExp.status === "warning") {
      warning++;
    }

    // تجهيز شكل كود اللون
    let colorBg = "#6c757d";
    let colorTxt = "#fff";
    let colorDisplay = eq.colorCode;

    if (eq.colorCode.includes("أخضر")) colorBg = "#28a745";
    else if (eq.colorCode.includes("أصفر")) {
      colorBg = "#ffc107";
      colorTxt = "#000";
    } else if (eq.colorCode.includes("أزرق")) colorBg = "#007bff";
    else if (eq.colorCode.includes("أحمر")) {
      colorBg = "#dc3545";
      colorDisplay = "مرفوضة / إيقاف";
    } else if (eq.colorCode.includes("أبيض")) {
      colorBg = "#f8f9fa";
      colorTxt = "#000";
    }

    html += `<tr>
            <td style="font-weight:bold; font-size:1.1em; color:#0056b3;">${eq.plate}</td>
            <td><strong>${eq.project}</strong><br><small style="color:#666;">${eq.contractor}</small></td>
            <td><strong>${eq.type}</strong><br><small style="color:#666;">${eq.operator}</small></td>
            <td>
                ${eq.certExp}<br>
                <span class="badge ${certExp.badge}" style="font-size:0.7em;">${certExp.text}</span>
            </td>
            <td>
                ${eq.operatorLicExp}<br>
                <span class="badge ${opExp.badge}" style="font-size:0.7em;">${opExp.text}</span>
            </td>
            <td style="text-align:center;">
                <span class="badge" style="background-color:${colorBg}; color:${colorTxt}; padding: 6px 10px; font-size: 0.85em;">
                    ${colorDisplay}
                </span>
            </td>
            <td style="text-align:center;">
                <div style="display:flex; justify-content:center; gap:5px; margin-bottom:5px;">
                    <button class="btn-small btn-secondary" onclick="window.viewEquipmentInspections('${eq.plate}')" style="background:#28a745; border:none; color:white; width:100%;" title="سجل الفحوصات">
                        <i class="fas fa-clipboard-check"></i> الفحوصات
                    </button>
                </div>
                <div style="display:flex; justify-content:center; gap:5px;">
                    <button class="btn-small btn-secondary" onclick="window.openEditEquipment('${eq.id}')" style="background:#ffc107; border:none; color:#000; flex:1;" title=")تعديل البيانات">
                        <i class="fas fa-edit"></i> تعديل
                    </button>
                    <button class="btn-small btn-danger" onclick="window.deleteEquipment('${eq.id}', '${eq.plate}')" style="flex:1;" title="مسح من الموقع">
                        <i class="fas fa-trash-alt"></i> إزالة
                    </button>
                </div>
            </td>
        </tr>`;
  });

  html += `</tbody></table>`;
  container.innerHTML = html;

  document.getElementById("eq-count-total").textContent = total;
  document.getElementById("eq-count-warning").textContent = warning;
  document.getElementById("eq-count-danger").textContent = danger;
};

window.filterManageEquipment = function () {
  const query = document.getElementById("manage-eq-search").value.toLowerCase();
  const filtered = window.allEquipmentData.filter(
    (e) =>
      e.plate.toLowerCase().includes(query) ||
      e.operator.toLowerCase().includes(query) ||
      e.contractor.toLowerCase().includes(query),
  );
  window.renderManageEquipment(filtered);
};

// --- سجل الفحوصات للمعدة ---
window.viewEquipmentInspections = async function (plate) {
  const modal = document.getElementById("eq-insp-history-modal");
  const container = document.getElementById("eq-history-results");

  document.getElementById("eq-history-plate").textContent = plate;
  modal.style.display = "flex";
  container.innerHTML =
    '<div class="loader-small">جاري جلب سجل فحوصات المعدة...</div>';

  try {
    const r = await callApi("getEquipmentInspections", { plate: plate });
    if (r.status === "success") {
      if (r.data.length === 0) {
        container.innerHTML =
          '<p style="text-align:center; padding:20px; color:#666;">لم يتم إجراء أي فحوصات لهذه المعدة حتى الآن.</p>';
      } else {
        let html = `<div style="display: flex; flex-direction: column; gap: 15px;">`;

        r.data.forEach((insp, inspIndex) => {
          const itemsArr =
            insp.inspectionType === "Heavy"
              ? heavyEqChecklistItems
              : liftingEqChecklistItems;
          let checklistHtml = "";

          itemsArr.forEach((item, idx) => {
            const qKey = `Q${idx + 1}`;
            const score = insp.checklist[qKey] || "-";

            let badgeColor = "#6c757d";
            let scoreLabel = score;
            if (score === "S") {
              badgeColor = "#28a745";
              scoreLabel = "سليم (S)";
            } else if (score === "U") {
              badgeColor = "#dc3545";
              scoreLabel = "غير سليم (U)";
            } else if (score === "NA") {
              badgeColor = "#6c757d";
              scoreLabel = "لا ينطبق";
            }

            const arText = item.split(" - ")[0];

            checklistHtml += `
                            <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #eee; padding: 8px 0;">
                                <span style="flex: 1; padding-left: 10px; font-size: 0.85rem; color:#333;">${idx + 1}. ${arText}</span>
                                <span class="badge" style="background-color: ${badgeColor}; color: white; padding: 4px 8px; font-size: 0.75rem;">${scoreLabel}</span>
                            </div>`;
          });

          const isFirst = inspIndex === 0;
          const displayStyle = isFirst ? "block" : "none";
          const iconClass = isFirst ? "fa-chevron-up" : "fa-chevron-down";

          // لون كود الفحص في الهيدر
          let histColorBg = "#6c757d";
          if (insp.colorCode.includes("أخضر")) histColorBg = "#28a745";
          else if (insp.colorCode.includes("أصفر")) histColorBg = "#ffc107";
          else if (insp.colorCode.includes("أزرق")) histColorBg = "#007bff";
          else if (insp.colorCode.includes("أحمر")) histColorBg = "#dc3545";

          html += `
                        <div style="border: 1px solid #ddd; border-radius: 8px; overflow: hidden; background: #fff; box-shadow: 0 2px 4px rgba(0,0,0,0.02);">
                            <div style="background: #f8f9fa; padding: 15px; cursor: pointer; display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #eee; border-right: 5px solid ${histColorBg};" 
                                 onclick="const details = this.nextElementSibling; const icon = this.querySelector('.toggle-icon'); if(details.style.display === 'none'){ details.style.display = 'block'; icon.classList.replace('fa-chevron-down', 'fa-chevron-up'); } else { details.style.display = 'none'; icon.classList.replace('fa-chevron-up', 'fa-chevron-down'); }">
                                <div>
                                    <strong style="color: #2C2A29; font-size: 1.1rem;">تاريخ الفحص: ${insp.date}</strong> <br>
                                    <small style="color: #0056b3;"><i class="fas fa-user-shield"></i> المفتش: ${insp.inspector}</small><br>
                                    <small style="color: #555;"><i class="fas fa-tag"></i> كود اللون: ${insp.colorCode}</small>
                                </div>
                                <div style="color: #666; font-weight: bold; font-size: 0.9rem;">
                                    عرض التفاصيل <i class="fas ${iconClass} toggle-icon" style="margin-right: 5px;"></i>
                                </div>
                            </div>
                            <div style="display: ${displayStyle}; padding: 15px;">
                                <div style="margin-bottom: 15px; background: #fff3cd; padding: 12px; border-right: 4px solid #ffc107; border-radius: 4px;">
                                    <p style="margin: 0 0 8px 0; color: #333; line-height: 1.5;"><strong><i class="fas fa-comment-dots"></i> الملاحظات:</strong><br> ${insp.comments}</p>
                                    <p style="margin: 0; color: #dc3545; font-weight: bold;">
                                        <i class="fas fa-calendar-times"></i> تاريخ الهدف للإصلاح: ${insp.targetDate && insp.targetDate !== "-" ? insp.targetDate : "غير محدد"}
                                    </p>
                                </div>
                                <h4 style="margin-bottom: 10px; color: #17a2b8; border-bottom: 2px dashed #eee; padding-bottom: 5px;">
                                    <i class="fas fa-list-ul"></i> تفاصيل أسئلة الفحص:
                                </h4>
                                <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(250px, 1fr)); gap: 0 20px;">
                                    ${checklistHtml}
                                </div>
                            </div>
                        </div>`;
        });

        html += `</div>`;
        container.innerHTML = html;
      }
    } else {
      container.innerHTML = `<p class="error-message">${r.message}</p>`;
    }
  } catch (e) {
    container.innerHTML = `<p class="error-message">حدث خطأ: ${e.message}</p>`;
  }
};

// --- التعديل والإزالة ---
window.openEditEquipment = function (id) {
  const eq = window.allEquipmentData.find((v) => v.id === id);
  if (!eq) return;

  document.getElementById("e-eq-id").value = eq.id;
  document.getElementById("e-eq-plate").value = eq.plate;
  document.getElementById("e-eq-type").value = eq.type;

  try {
    document.getElementById("e-eq-cert-exp").value = new Date(
      eq.certExp.split("/").reverse().join("-"),
    )
      .toISOString()
      .split("T")[0];
    document.getElementById("e-eq-op-exp").value = new Date(
      eq.operatorLicExp.split("/").reverse().join("-"),
    )
      .toISOString()
      .split("T")[0];
  } catch (e) {}

  document.getElementById("e-eq-op-name").value = eq.operator;
  document.getElementById("e-eq-op-nid").value = eq.operatorNid;

  document.getElementById("edit-eq-modal").style.display = "flex";
};

const eEqForm = document.getElementById("edit-eq-form");
if (eEqForm) {
  eEqForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = document.getElementById("e-eq-save-btn");
    btn.disabled = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> جاري الحفظ...';

    const data = {
      id: document.getElementById("e-eq-id").value,
      plate: document.getElementById("e-eq-plate").value,
      type: document.getElementById("e-eq-type").value,
      certExp: document.getElementById("e-eq-cert-exp").value,
      opExp: document.getElementById("e-eq-op-exp").value,
      opName: document.getElementById("e-eq-op-name").value,
      opNid: document.getElementById("e-eq-op-nid").value,
    };

    try {
      const r = await callApi("updateEquipmentData", {
        eqData: data,
        userInfo: currentUser,
      });
      alert(r.message);
      document.getElementById("edit-eq-modal").style.display = "none";
      window.loadManageEquipment();
    } catch (err) {
      alert(err.message);
    } finally {
      btn.disabled = false;
      btn.innerHTML = "حفظ التعديلات";
    }
  });
}

window.deleteEquipment = async function (id, plate) {
  if (
    !confirm(
      `هل أنت متأكد من إزالة المعدة رقم/كود (${plate}) نهائياً من الموقع؟\n(هذا الإجراء لا يمكن التراجع عنه)`,
    )
  )
    return;

  window.showLoader("جاري إزالة المعدة...");
  try {
    const r = await callApi("deleteEquipmentRecord", {
      eqId: id,
      userInfo: currentUser,
    });
    alert(r.message);
    window.loadManageEquipment();
  } catch (e) {
    alert(e.message);
  } finally {
    window.hideLoader();
  }
};
// =================================================================
// --- وحدة لوحة شرف المشاريع التراكمية (Cumulative Leaderboard) ---
// =================================================================

window.initLeaderboardPage = function () {
  const fromInput = document.getElementById("leaderboard-from");
  const toInput = document.getElementById("leaderboard-to");
  const now = new Date();

  // افتراضياً: من بداية السنة الحالية إلى الشهر الحالي
  const currentMonthStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const startOfYearStr = `${now.getFullYear()}-01`;

  if (!fromInput.value) fromInput.value = startOfYearStr;
  if (!toInput.value) toInput.value = currentMonthStr;

  window.loadLeaderboard();
};

window.loadLeaderboard = async function () {
  const container = document.getElementById("leaderboard-results");
  const fromStr = document.getElementById("leaderboard-from").value;
  const toStr = document.getElementById("leaderboard-to").value;

  if (!fromStr || !toStr) return;

  if (new Date(fromStr) > new Date(toStr)) {
    alert("تاريخ البداية لا يمكن أن يكون بعد تاريخ النهاية!");
    return;
  }

  container.innerHTML =
    '<div style="text-align:center; padding:50px; color:#0056b3;"><i class="fas fa-spinner fa-spin fa-3x"></i><h3 style="margin-top:20px;">جاري تجميع البيانات وحساب التقييم التراكمي...</h3><p>برجاء الانتظار، يتم الآن فحص كافة السجلات للفترة المحددة.</p></div>';

  try {
    const r = await callApi("getProjectsLeaderboard", {
      fromMonth: fromStr,
      toMonth: toStr,
    });

    if (r.status === "success") {
      if (r.leaderboard.length === 0) {
        container.innerHTML =
          '<div style="text-align:center; padding:40px; color:#777;"><i class="fas fa-folder-open fa-3x" style="color:#ccc;"></i><p>لا توجد بيانات مسجلة في أي مشروع خلال هذه الفترة التراكمية.</p></div>';
        return;
      }

      let html = "";
      r.leaderboard.forEach((proj, index) => {
        let rankBadge = `<span style="font-size:1.5rem; font-weight:bold; color:#777;">#${index + 1}</span>`;
        let cardBorder = "border: 1px solid #ddd;";
        let bgTitle = "#f8f9fa";

        if (index === 0) {
          rankBadge = `<i class="fas fa-medal fa-2x" style="color:#ffd700;" title="المركز الأول"></i>`;
          cardBorder =
            "border: 2px solid #ffd700; box-shadow: 0 4px 15px rgba(255, 215, 0, 0.2);";
          bgTitle = "#fffcf0";
        } else if (index === 1) {
          rankBadge = `<i class="fas fa-medal fa-2x" style="color:#c0c0c0;" title="المركز الثاني"></i>`;
          cardBorder = "border: 2px solid #c0c0c0;";
        } else if (index === 2) {
          rankBadge = `<i class="fas fa-medal fa-2x" style="color:#cd7f32;" title="المركز الثالث"></i>`;
          cardBorder = "border: 2px solid #cd7f32;";
        }

        let scoreColor = "#28a745";
        if (proj.score < 70) scoreColor = "#dc3545";
        else if (proj.score < 90) scoreColor = "#ffc107";

        const d = proj.details;

        html += `
                    <div style="background:#fff; border-radius:12px; overflow:hidden; ${cardBorder} margin-bottom:10px;">

                        <div style="display:flex; justify-content:space-between; align-items:center; background:${bgTitle}; padding:15px 20px; border-bottom:1px solid #eee;">
                            <div style="display:flex; align-items:center; gap:15px;">
                                <div style="width:40px; text-align:center;">${rankBadge}</div>
                                <h3 style="margin:0; color:#2c2a29; font-size:1.4rem;">${proj.project}</h3>
                            </div>
                            <div style="text-align:right;">
                                <span style="font-size:0.9rem; color:#666;">التقييم التراكمي للمشروع</span><br>
                                <span style="font-size:1.8rem; font-weight:900; color:${scoreColor};">${proj.score}<small style="font-size:1rem;">%</small></span>
                            </div>
                        </div>


                        <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap:15px; padding:20px; background:#fafafa;">

                            <!-- 1. كارت الملاحظات -->
                            <div style="background:#fff; border:1px solid #eee; border-radius:8px; padding:10px; text-align:center;">
                                <div style="font-size:0.85rem; color:#666; margin-bottom:5px;"><i class="fas fa-eye" style="color:#007bff;"></i> إغلاق الملاحظات</div>
                                <div style="font-weight:bold; font-size:1.2rem; color:#333;">${d.obsRate}%</div>
                                <div style="font-size:0.75rem; color:#999;">(${d.obsClosed} من ${d.obsTotal})</div>
                            </div>

                            <!-- 2. كارت الهازرد -->
                            <div style="background:#fff; border:1px solid #eee; border-radius:8px; padding:10px; text-align:center;">
                                <div style="font-size:0.85rem; color:#666; margin-bottom:5px;"><i class="fas fa-exclamation-circle" style="color:#fd7e14;"></i> إغلاق الهازرد</div>
                                <div style="font-weight:bold; font-size:1.2rem; color:#333;">${d.hazRate}%</div>
                                <div style="font-size:0.75rem; color:#999;">(${d.hazClosed} من ${d.hazTotal})</div>
                            </div>

                            <!-- 3. كارت الـ NCR -->
                            <div style="background:#fff; border:1px solid #eee; border-radius:8px; padding:10px; text-align:center;">
                                <div style="font-size:0.85rem; color:#666; margin-bottom:5px;"><i class="fas fa-file-signature" style="color:#6f42c1;"></i> إغلاق الـ NCR</div>
                                <div style="font-weight:bold; font-size:1.2rem; color:#333;">${d.ncrRate}%</div>
                                <div style="font-size:0.75rem; color:#999;">(${d.ncrClosed} من ${d.ncrTotal})</div>
                            </div>

                            <!-- 4. كارت الحوادث -->
                            <div style="background:#fff; border:1px solid #eee; border-radius:8px; padding:10px; text-align:center;">
                                <div style="font-size:0.85rem; color:#666; margin-bottom:5px;"><i class="fas fa-ambulance" style="color:#dc3545;"></i> إغلاق الحوادث</div>
                                <div style="font-weight:bold; font-size:1.2rem; color:#333;">${d.accRate}%</div>
                                <div style="font-size:0.75rem; color:#999;">(${d.accClosed} من ${d.accTotal})</div>
                            </div>

                            <!-- 5. كارت الأوديت (الجديييييد) -->
                            <div style="background:#fff; border:1px solid #17a2b8; border-radius:8px; padding:10px; text-align:center; box-shadow: 0 2px 4px rgba(23, 162, 184, 0.1);">
                                <div style="font-size:0.85rem; color:#17a2b8; margin-bottom:5px; font-weight:bold;"><i class="fas fa-clipboard-check"></i> نتيجة التدقيق (Audit)</div>
                                <div style="font-weight:bold; font-size:1.2rem; color:#17a2b8;">${proj.details.auditScore * 100 || 0}%</div>
                                <div style="font-size:0.75rem; color:#999;">الرصيد النشط التراكمي</div>
                            </div>

                            <!-- 6. كارت التدريب والمخالفات المدمج -->
                            <div style="background:#fff; border:1px solid #eee; border-radius:8px; padding:10px; display:flex; justify-content:space-around; align-items:center;">
                                <div style="text-align:center;">
                                    <div style="font-size:0.8rem; color:#666;"><i class="fas fa-chalkboard-teacher" style="color:#20c997;"></i> دورات تدريبية</div>
                                    <div style="font-weight:bold; font-size:1.1rem; color:#333;">${d.train}</div>
                                </div>
                                <div style="width:1px; height:30px; background:#eee;"></div>
                                <div style="text-align:center;">
                                    <div style="font-size:0.8rem; color:#666;"><i class="fas fa-ban" style="color:#dc3545;"></i> المخالفات</div>
                                    <div style="font-weight:bold; font-size:1.1rem; color:${d.vio > 0 ? "#dc3545" : "#28a745"};">${d.vio}</div>
                                </div>
                            </div>

                            <!-- 7. كارت التجارب والحملات المدمج -->
                            <div style="background:#fff; border:1px solid #eee; border-radius:8px; padding:10px; display:flex; justify-content:space-around; align-items:center;">
                                <div style="text-align:center;">
                                    <div style="font-size:0.8rem; color:#666;"><i class="fas fa-fire-extinguisher" style="color:#e91e63;"></i> تجارب إخلاء</div>
                                    <div style="font-weight:bold; font-size:1.1rem; color:#333;">${d.drills}</div>
                                </div>
                                <div style="width:1px; height:30px; background:#eee;"></div>
                                <div style="text-align:center;">
                                    <div style="font-size:0.8rem; color:#666;"><i class="fas fa-bullhorn" style="color:#007bff;"></i> حملات توعية</div>
                                    <div style="font-weight:bold; font-size:1.1rem; color:#333;">${d.campaigns}</div>
                                </div>
                            </div>

                        </div>
                    </div>
                `;
      });

      container.innerHTML = html;
    } else {
      container.innerHTML = `<p class="error-message">${r.message}</p>`;
    }
  } catch (e) {
    container.innerHTML = `<p class="error-message">حدث خطأ في الاتصال بالخادم: ${e.message}</p>`;
  }
};

// ==========================================
// وحدة المساعد الذكي (النص والصوت)
// ==========================================

// إعدادات الصوت (Speech Recognition)
const SpeechRecognition =
  window.SpeechRecognition || window.webkitSpeechRecognition;
let recognition;

if (SpeechRecognition) {
  recognition = new SpeechRecognition();
  recognition.lang = "ar-EG"; // اللغة العربية
  recognition.interimResults = false;

  recognition.onstart = function () {
    document.getElementById("mic-btn").classList.add("mic-active");
  };

  recognition.onresult = function (event) {
    const transcript = event.results[0][0].transcript;
    document.getElementById("ai-chat-input").value = transcript;
    sendAiMessage(); // إرسال الرسالة تلقائياً بعد التحدث
  };

  recognition.onerror = function (event) {
    console.error("Voice Error: ", event.error);
    document.getElementById("mic-btn").classList.remove("mic-active");
  };

  recognition.onend = function () {
    document.getElementById("mic-btn").classList.remove("mic-active");
  };
}

function startVoiceRecognition() {
  if (recognition) {
    recognition.start();
  } else {
    alert("عذراً، متصفحك لا يدعم خاصية التحدث الصوتي.");
  }
}

// ==========================================
// وحدة التحكم في القراءة الصوتية (Text to Speech)
// ==========================================

// ==========================================
// وحدة التحكم في القراءة الصوتية (Text to Speech)
// ==========================================

let isAiVoiceEnabled = true; // الصوت شغال افتراضياً

// دالة تشغيل/إيقاف الصوت من الزرار
function toggleAiVoice() {
  isAiVoiceEnabled = !isAiVoiceEnabled;
  const btnIcon = document.querySelector("#ai-voice-toggle-btn i");

  if (isAiVoiceEnabled) {
    btnIcon.className = "fas fa-volume-up";
  } else {
    btnIcon.className = "fas fa-volume-mute";
    window.speechSynthesis.cancel(); // السطر ده بيسكت البوت فوراً
  }
}

// دالة نطق رد البوت (محسنة لإجبار المتصفح على قراءة العربي)
function speakText(text) {
  if (!isAiVoiceEnabled) return;

  if ("speechSynthesis" in window) {
    window.speechSynthesis.cancel(); // إيقاف أي كلام قديم

    // 1. تنظيف النص من الرموز والـ HTML
    let cleanText = text.replace(/<[^>]*>?/gm, " ");
    cleanText = cleanText.replace(/[*_#`\[\]\-]/g, "");

    // 2. إزالة الإيموجيز بشكل كامل عشان متعملش تشويش للصوت
    cleanText = cleanText.replace(
      /[\p{Emoji_Presentation}\p{Extended_Pictographic}]/gu,
      "",
    );

    const utterance = new SpeechSynthesisUtterance(cleanText);

    // 3. إجبار المتصفح على اللغة العربية
    utterance.lang = "ar-SA";
    utterance.rate = 1.0; // سرعة القراءة

    // دالة لاختيار الصوت العربي بذكاء
    function playWithArabicVoice() {
      let voices = window.speechSynthesis.getVoices();

      // البحث عن أي صوت عربي (حتى لو اسمه بالإنجليزي زي Tarik أو Laila)
      let arabicVoice = voices.find(
        (v) =>
          v.lang.startsWith("ar") ||
          v.name.includes("Arabic") ||
          v.name.includes("العربية") ||
          v.name.includes("Magid") ||
          v.name.includes("Tarik") ||
          v.name.includes("Laila"),
      );

      if (arabicVoice) {
        utterance.voice = arabicVoice;
      }

      window.speechSynthesis.speak(utterance);
    }

    // 4. حل مشكلة تأخر المتصفح في تحميل الأصوات
    if (window.speechSynthesis.getVoices().length === 0) {
      // لو الأصوات لسه محملتش، استنى لحد ما تحمل وبعدين اتكلم
      window.speechSynthesis.addEventListener(
        "voiceschanged",
        playWithArabicVoice,
        { once: true },
      );
    } else {
      // لو محملة جاهزة، اتكلم فوراً
      playWithArabicVoice();
    }
  }
}

// =================================================================
// --- وحدة إدارة أفراد السلامة (Safety Personnel Management) ---
// =================================================================

// 1. التهيئة وجلب البيانات
window.initManageSafetyTeam = async function () {
  const container = document.getElementById("safety-team-results");
  if (!container) return;

  container.innerHTML =
    '<div class="loader-small">جاري جلب بيانات القسم...</div>';

  try {
    const res = await callApi("getSafetyTeamData", { userInfo: currentUser });

    if (res.status === "success") {
      renderSafetyTeamTable(res.data);
    } else {
      container.innerHTML = `<p class="error-message" style="display:block;">${res.message}</p>`;
    }
  } catch (e) {
    container.innerHTML = `<p class="error-message" style="display:block;">${e.message}</p>`;
  }
};

// 2. رسم الجدول
function renderSafetyTeamTable(data) {
  const container = document.getElementById("safety-team-results");

  if (data.length === 0) {
    container.innerHTML =
      '<p style="text-align:center; padding:20px;">لا يوجد موظفين تحت إدارتك حالياً.</p>';
    return;
  }

  let html = `
        <table class="results-table" id="safety-team-table">
            <thead>
                <tr>
                    <th>الاسم بالكامل</th>
                    <th>المسمى الوظيفي</th>
                    <th>اسم المستخدم</th>
                    <th>تاريخ التعيين</th>
                    <th>نوع التعيين</th>
                    <th>المشروع الحالي (من التصاريح)</th>
                    <th>صلاحيات المشاريع</th>
                    <th style="text-align:center;">KPI</th>
                    <th style="text-align:center;" class="no-print">إجراءات</th>
                </tr>
            </thead>
            <tbody>
    `;

  data.forEach((emp) => {
    let kpiColor = "#dc3545";
    if (emp.kpi >= 90) kpiColor = "#28a745";
    else if (emp.kpi >= 70) kpiColor = "#ffc107";

    html += `
            <tr>
                <td style="font-weight:bold;">${emp.fullName}</td>
                <td style="font-weight:bold; color:var(--primary-color);">${emp.role}</td>
                <td style="color:#0056b3;">${emp.username}</td>
                <td>${emp.hireDate}</td>
                <td><span class="badge" style="background:#e9ecef; color:#333;">${emp.hireType}</span></td>
                <td style="font-weight:bold;">${emp.currentProject}</td>
                <td style="font-size:0.85em; max-width:150px; overflow:hidden; text-overflow:ellipsis;" title="${emp.projectsAccess}">${emp.projectsAccess}</td>

                <!-- عرض شهر التقييم كتلميح عند الوقوف على الرقم -->
                <td style="text-align:center; font-weight:bold; color:${kpiColor};" title="هذا التقييم يخص شهر: ${emp.kpiPeriod}">
                    ${emp.kpi}%
                    <div style="font-size:0.7em; color:#888; font-weight:normal;">${emp.kpiPeriod !== "غير محدد" ? emp.kpiPeriod : ""}</div>
                </td>

                <td style="text-align:center; white-space:nowrap;" class="no-print">
                    ${
                      emp.username === currentUser.username
                        ? `<span style="color:#aaa; font-size:0.8rem;">إداري النظام</span>`
                        : `<button class="btn-small" style="background:#007bff; color:white; border:none; margin-left:5px;" onclick="window.openEditProjectsModal('${emp.username}', '${emp.projectsAccess}')" title="تعديل المشاريع">
                          <i class="fas fa-edit"></i>
                      </button>
                      <button class="btn-small" style="background:#dc3545; color:white; border:none;" onclick="window.openResignModal('${emp.username}')" title="استقالة">
                          <i class="fas fa-user-times"></i>
                      </button>`
                    }
                </td>
            </tr>
        `;
  });

  html += `</tbody></table>`;
  container.innerHTML = html;
}

// فتح نافذة المشاريع بالخيارات المتاحة فقط
window.openEditProjectsModal = function (username, currentProjects) {
  document.getElementById("edit-proj-username").value = username;

  const checkboxesContainer = document.getElementById("edit-proj-checkboxes");
  checkboxesContainer.innerHTML = "";

  // 1. تحديد المشاريع التي يملكها المدير الحالي (اللي فاتح السيستم)
  let myProjects = [];
  if (currentUser.projects.toUpperCase() === "ALL") {
    myProjects = initialData.projects; // المدير العام يمتلك كل المشاريع
  } else {
    myProjects = currentUser.projects.split(",").map((p) => p.trim());
  }

  // 2. رسم القائمة
  if (myProjects && myProjects.length > 0) {
    const currentArr = currentProjects.split(",").map((p) => p.trim());
    const isCurrentAll = currentProjects.toUpperCase() === "ALL";

    myProjects.forEach((proj) => {
      const isChecked = isCurrentAll || currentArr.includes(proj);
      const div = document.createElement("div");
      div.style.cssText =
        "margin-bottom: 8px; display: flex; align-items: center; gap: 10px;";
      div.innerHTML = `
                <input type="checkbox" class="proj-cb" value="${proj}" id="cb_${proj}" ${isChecked ? "checked" : ""} style="width: 16px; height: 16px; cursor: pointer;">
                <label for="cb_${proj}" style="margin:0; cursor:pointer; font-size: 0.95rem;">${proj}</label>
            `;
      checkboxesContainer.appendChild(div);
    });
  } else {
    checkboxesContainer.innerHTML =
      '<p style="color:red; text-align:center;">لا تملك صلاحية على أي مشاريع لمنحها.</p>';
  }

  document.getElementById("edit-projects-modal").style.display = "flex";
};

// حفظ التعديلات بعد الاختيار
window.submitEditProjects = async function () {
  const username = document.getElementById("edit-proj-username").value;
  const selected = Array.from(
    document.querySelectorAll(".proj-cb:checked"),
  ).map((cb) => cb.value);
  const newProjects = selected.join(",");

  if (!newProjects) {
    alert("يرجى اختيار مشروع واحد على الأقل للمشرف!");
    return;
  }

  showLoader("جاري تحديث الصلاحيات...");
  try {
    const res = await callApi("updatePersonnelProjects", {
      username,
      newProjects,
      userInfo: currentUser,
    });
    alert(res.message);
    document.getElementById("edit-projects-modal").style.display = "none";
    window.initManageSafetyTeam();
  } catch (e) {
    alert(e.message);
  } finally {
    hideLoader();
  }
};

window.toggleAllEditProjects = function (source) {
  const cbs = document.querySelectorAll(".proj-cb");
  cbs.forEach((cb) => {
    cb.checked = false;
  });
};

window.uncheckAllToggle = function () {
  document.getElementById("edit-proj-all").checked = false;
};

// إصلاح دالة البحث بالرقم القومي (ReferenceError)
window.handleTrnNidInput = function () {
  const nidInput = document.getElementById("trn-cont-nid");
  const nameInput = document.getElementById("trn-cont-name");
  const nidVal = nidInput.value;

  const worker = currentContractorWorkers.find((w) => w.id === nidVal);

  if (worker) {
    nameInput.value = worker.name;
    nameInput.readOnly = true;
    nameInput.style.backgroundColor = "#f0f0f0";
  } else {
    nameInput.value = "";
    nameInput.readOnly = false;
    nameInput.style.backgroundColor = "#fff";
  }
};

// 4. نوافذ الاستقالة
window.openResignModal = function (username) {
  document.getElementById("resign-username").value = username;
  document.getElementById("resign-date").valueAsDate = new Date();
  document.getElementById("resign-reason").value = "";
  document.getElementById("resign-modal").style.display = "flex";
};

window.submitResignation = async function () {
  const username = document.getElementById("resign-username").value;
  const resignDate = document.getElementById("resign-date").value;
  const reason = document.getElementById("resign-reason").value;

  if (!resignDate || !reason) {
    alert("تاريخ وسبب الاستقالة مطلوبان!");
    return;
  }

  if (
    !confirm(
      `هل أنت متأكد من إنهاء خدمة "${username}" ونقله للمستقيلين؟ لا يمكن التراجع عن هذا الإجراء.`,
    )
  )
    return;

  showLoader("جاري تنفيذ الاستقالة...");
  try {
    const res = await callApi("processResignation", {
      username,
      resignDate,
      reason,
      userInfo: currentUser,
    });
    alert(res.message);
    document.getElementById("resign-modal").style.display = "none";
    initManageSafetyTeam(); // تحديث الجدول
  } catch (e) {
    alert(e.message);
  } finally {
    hideLoader();
  }
};

// 5. دالة تصدير الجدول لملف إكسيل
window.exportSafetyTeamExcel = function () {
  const table = document.getElementById("safety-team-table");
  if (!table) {
    alert("لا توجد بيانات لتصديرها!");
    return;
  }

  // استخدام مكتبة XLSX الموجودة في نظامك
  const wb = XLSX.utils.table_to_book(table, { sheet: "Safety Personnel" });

  // استبعاد عمود "الإجراءات" الأخير من الشيت المصدر (اختياري لجمال الشيت)
  const ws = wb.Sheets["Safety Personnel"];

  // توليد وتنزيل الملف
  const today = new Date().toLocaleDateString("en-GB").replace(/\//g, "-");
  XLSX.writeFile(wb, `Safety_Personnel_Report_${today}.xlsx`);
};

// لا تنسى استدعاء التهيئة في دالة showSection
// if (sectionId === "ManageSafetyTeam") initManageSafetyTeam();
// =================================================================
// --- وحدة إدارة السقالات (Scaffolding Module) ---
// =================================================================

// تهيئة صفحة السقالة الجديدة
window.initNewScaffoldPage = function () {
  const projSelect = document.getElementById("scaf-project");
  const hseSup = document.getElementById("scaf-hse-sup");
  const dateInput = document.getElementById("scaf-date");

  if (hseSup && currentUser) hseSup.value = currentUser.username;
  if (dateInput) dateInput.valueAsDate = new Date();

  if (projSelect && projSelect.options.length <= 1) {
    if (typeof ppeLocations !== "undefined" && ppeLocations.length > 0) {
      const userProj = (currentUser.projects || "").toString();
      const acc =
        userProj === "ALL"
          ? ppeLocations
          : ppeLocations.filter((p) => userProj.includes(p));
      fillSelect(projSelect, acc);
    } else {
      // كاش باك آب
      callApi("getInventoryInitData", { userInfo: currentUser }).then((r) => {
        if (r.status === "success") {
          ppeLocations = r.locations;
          const userProj = (currentUser.projects || "").toString();
          const acc =
            userProj === "ALL"
              ? r.locations
              : r.locations.filter((p) => userProj.includes(p));
          fillSelect(projSelect, acc);
        }
      });
    }
  }
};

// حفظ السقالة الجديدة
const scafForm = document.getElementById("scaffold-form");
if (scafForm) {
  scafForm.addEventListener("submit", async function (e) {
    e.preventDefault();
    const btn = document.getElementById("scaf-save-btn");
    const data = {
      project: document.getElementById("scaf-project").value,
      creationDate: document.getElementById("scaf-date").value,
      tagNumber: document.getElementById("scaf-tag").value,
      location: document.getElementById("scaf-location").value,
      executionSupervisor: document.getElementById("scaf-exec-sup").value,
    };

    btn.disabled = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> جاري التسجيل...';

    try {
      const res = await callApi(
        "saveScaffoldRecord",
        {
          project: data.project,
          creationDate: data.creationDate,
          tagNumber: data.tagNumber,
          location: data.location,
          executionSupervisor: data.executionSupervisor,
        },
        false,
      );
      alert("✅ " + res.message);
      scafForm.reset();
      window.initNewScaffoldPage();
    } catch (err) {
      alert("❌ خطأ: " + err.message);
    } finally {
      btn.disabled = false;
      btn.innerHTML = '<i class="fas fa-save"></i> تسجيل السقالة بالموقع';
    }
  });
}

// جلب السقالات الحالية
window.loadActiveScaffolds = async function () {
  const container = document.getElementById("active-scaffolds-list");
  if (!container) return;
  container.innerHTML =
    '<div class="loader-small">جاري تحميل السقالات المفتوحة...</div>';

  try {
    const res = await callApi("getActiveScaffolds", {}, false);
    if (res.status === "success") {
      if (res.data.length === 0) {
        container.innerHTML =
          '<p style="text-align:center; padding:20px; color:#28a745; font-weight:bold;">لا يوجد سقالات ، الموقع آمن!</p>';
        return;
      }

      let html = `<table class="results-table">
                <thead><tr><th>كارت الفحص</th><th>تاريخ الإنشاء</th><th>المشروع</th><th>المكان</th><th>مشرف التنفيذ</th><th>إجراء</th></tr></thead>
                <tbody>`;
      res.data.forEach((s) => {
        html += `<tr>
                    <td style="font-weight:bold; color:var(--primary-color);">${s.tag}</td>
                    <td>${s.date}</td><td>${s.project}</td><td>${s.location}</td><td>${s.execSup}</td>
                    <td><button class="btn-small" style="background:#ff9800; color:white; border:none;" onclick="window.openDismantleModal('${s.id}')"><i class="fas fa-hammer"></i> فك السقالة</button></td>
                </tr>`;
      });
      html += `</tbody></table>`;
      container.innerHTML = html;
    } else {
      container.innerHTML = `<p class="error-message">${res.message}</p>`;
    }
  } catch (e) {
    container.innerHTML = `<p class="error-message">${e.message}</p>`;
  }
};

// نوافذ الفك
window.openDismantleModal = function (id) {
  document.getElementById("dismantle-scaffold-id").value = id;
  document.getElementById("dismantle-date").valueAsDate = new Date();
  document.getElementById("dismantle-notes").value = "";
  document.getElementById("dismantle-modal").style.display = "flex";
};

window.submitDismantle = async function () {
  const scaffoldId = document.getElementById("dismantle-scaffold-id").value;
  const dismantleDate = document.getElementById("dismantle-date").value;
  const notes = document.getElementById("dismantle-notes").value;

  if (!dismantleDate) {
    alert("يرجى إدخال تاريخ الفك.");
    return;
  }

  showLoader("جاري إزالة السقالة...");
  try {
    const res = await callApi(
      "dismantleScaffold",
      { scaffoldId, dismantleDate, notes },
      false,
    );
    alert(res.message);
    document.getElementById("dismantle-modal").style.display = "none";
    window.loadActiveScaffolds();
  } catch (e) {
    alert(e.message);
  } finally {
    hideLoader();
  }
};

// السجل الشامل
window.searchScaffoldsLog = async function () {
  const container = document.getElementById("mon-scaf-results");
  container.innerHTML = '<div class="loader-small">جاري البحث...</div>';

  const filters = {
    project: document.getElementById("mon-scaf-project").value,
    status: document.getElementById("mon-scaf-status").value,
    fromDate: document.getElementById("mon-scaf-from").value,
    toDate: document.getElementById("mon-scaf-to").value,
  };

  try {
    const res = await callApi("searchScaffolds", { filters }, false);
    if (res.status === "success") {
      if (res.data.length === 0) {
        container.innerHTML =
          '<p style="text-align:center;">لا توجد سقالات مطابقة للبحث.</p>';
        return;
      }
      let html = `<table class="results-table">
                <thead><tr><th>رقم الكارت</th><th>المشروع</th><th>تاريخ الإنشاء</th><th>المكان</th><th>مشرف التنفيذ</th><th>مستلم السلامة</th><th>الحالة</th><th>تاريخ الفك</th></tr></thead>
                <tbody>`;
      res.data.forEach((s) => {
        const badge =
          s.status === "Active"
            ? '<span class="badge bg-danger">قائمة</span>'
            : '<span class="badge bg-success">تم الفك</span>';
        html += `<tr>
                    <td style="font-weight:bold;">${s.tag}</td><td>${s.project}</td><td>${s.date}</td>
                    <td>${s.location}</td><td>${s.execSup}</td><td>${s.hseSup}</td>
                    <td>${badge}</td><td>${s.dismantleDate || "-"}</td>
                </tr>`;
      });
      html += `</tbody></table>`;
      container.innerHTML = html;
    } else {
      container.innerHTML = `<p class="error-message">${res.message}</p>`;
    }
  } catch (e) {
    container.innerHTML = `<p class="error-message">${e.message}</p>`;
  }
};
// دالة فتح وإغلاق الشات وإخفاء الأيقونة
function toggleAiChat() {
  const modal = document.getElementById("ai-chat-modal");
  const triggerBtn = document.getElementById("ai-chat-trigger-btn");

  if (modal.style.display === "none" || modal.style.display === "") {
    modal.style.display = "flex"; // فتح الشات
    triggerBtn.style.display = "none"; // إخفاء الأيقونة الدائرية
  } else {
    modal.style.display = "none"; // إغلاق الشات
    triggerBtn.style.display = "flex"; // إظهار الأيقونة الدائرية
  }
}

// دالة إرسال الرسالة
async function sendAiMessage() {
  const input = document.getElementById("ai-chat-input");
  const msgsContainer = document.getElementById("ai-chat-messages");
  const query = input.value.trim();

  if (!query) return;

  // عرض رسالة المستخدم (يمين)
  msgsContainer.innerHTML += `
        <div style="align-self: flex-start; background: #c8102e; color: white; padding: 12px 15px; border-radius: 15px 15px 0 15px; max-width: 85%; font-size: 0.95rem; margin-bottom: 10px;">
            ${window.escapeHTML ? window.escapeHTML(query) : query}
        </div>
    `;
  input.value = "";

  // عرض اللودر (يسار)
  const loaderId = "loader-" + Date.now();
  msgsContainer.innerHTML += `
        <div id="${loaderId}" style="align-self: flex-end; background: #e9ecef; color: #333; padding: 12px 15px; border-radius: 15px 15px 15px 0; max-width: 85%; font-size: 0.9rem; margin-bottom: 10px;">
            <i class="fas fa-spinner fa-spin"></i> جاري فحص البيانات...
        </div>
    `;
  msgsContainer.scrollTop = msgsContainer.scrollHeight;

  try {
    // إصلاح الخطأ: تأكدنا أن اسم العملية هو 'askSmartAssistant' كما في السيرفر
    const result = await window.callApi("askSmartAssistant", { query: query });

    const loader = document.getElementById(loaderId);
    if (loader) loader.remove();

    if (result && result.status === "success") {
      msgsContainer.innerHTML += `
            <div style="align-self: flex-start; background: #fff; padding: 12px 15px; border-radius: 15px 15px 15px 0; max-width: 90%; font-size: 0.95rem; border: 1px solid #ddd; line-height: 1.6; color: #333; margin-bottom: 10px; white-space: pre-wrap;">
                ${result.answer}
            </div>
        `;
      if (typeof speakText === "function") speakText(result.answer);
    } else {
      throw new Error(result.message || "حدث خطأ غير معروف.");
    }
  } catch (err) {
    const loader = document.getElementById(loaderId);
    if (loader) loader.remove();
    msgsContainer.innerHTML += `
            <div style="align-self: flex-end; background: #fff5f5; color: #dc3545; padding: 12px 15px; border-radius: 15px 15px 15px 0; max-width: 85%; font-size: 0.9rem; border: 1px solid #f5c6cb; margin-bottom: 10px;">
                عذراً: ${err.message}
            </div>
        `;
  }
  msgsContainer.scrollTop = msgsContainer.scrollHeight;
}
// متغير عالمي لحفظ إحصائيات المقاولين لليوم المحدد
// متغير عالمي لحفظ إحصائيات المقاولين لليوم المحدد
let currentLiveDailyStats = null;

// دالة لقفل الخانات التلقائية برمجياً لمنع التعديل
window.lockDailyReportFields = function () {
  const readOnlyFields = [
    "dr-ptw",
    "dr-hazards",
    "dr-total-obs",
    "dr-sw-train",
    "dr-sw-induct",
    "dr-sw-ua",
    "dr-sw-uc",
    "dr-sw-env",
    "dr-sw-pos",
    "dr-sw-fatal",
    "dr-sw-lti",
    "dr-sw-mtc",
    "dr-sw-fac",
    "dr-sw-nm",
    "dr-sw-pd",
    "dr-sw-env-inc",
    "dr-ent-train",
    "dr-ent-induct",
    "dr-ent-ua",
    "dr-ent-uc",
    "dr-ent-env",
    "dr-ent-pos",
    "dr-ent-fatal",
    "dr-ent-lti",
    "dr-ent-mtc",
    "dr-ent-fac",
    "dr-ent-nm",
    "dr-ent-pd",
    "dr-ent-env-inc",
  ];

  readOnlyFields.forEach((id) => {
    const el = document.getElementById(id);
    if (el) {
      el.readOnly = true;
      el.style.backgroundColor = "#e9ecef"; // لون رمادي
      el.style.color = "#495057";
      el.style.cursor = "not-allowed";
    }
  });
};

// ==========================================================
// 2. دالة السحب الآلي للبيانات (تقفل الشاشة حتى الانتهاء التام)
// ==========================================================
window.fetchDailyLiveStats = async function () {
  const project = document.getElementById("dr-project")?.value;
  const reportDate = document.getElementById("dr-date")?.value;

  if (!project || !reportDate) return;

  const submitBtn = document.getElementById("dr-submit-btn");
  if (submitBtn) submitBtn.disabled = true; // إيقاف زر الحفظ لمنع الإرسال أثناء التحميل

  // إظهار اللودر بشكل إجباري وقوي
  const loaderEl = document.getElementById("loader-overlay");
  if (loaderEl) {
    const loaderText = loaderEl.querySelector("p");
    if (loaderText)
      loaderText.textContent = "جاري سحب ومطابقة السجلات آلياً...";
    loaderEl.style.display = "flex";
  }

  try {
    const res = await callApi(
      "getDailyLiveStats",
      { projectName: project, reportDate: reportDate },
      true,
    );

    if (res.status === "success") {
      currentLiveDailyStats = res.data;
      const g = res.data.global;
      const sw = res.data.sewedy;

      // تعبئة البيانات في الخانات المغلقة
            const ptwEl = document.getElementById("dr-ptw");
      if (ptwEl) {
        ptwEl.value = g.ptw || 0;
        let starrtEl = document.getElementById("dr-starrt");
        if (!starrtEl && ptwEl.parentElement && ptwEl.parentElement.parentElement) {
          const wrap = document.createElement("div");
          wrap.className = "form-group";
          wrap.innerHTML = `
            <label for="dr-starrt">كروت STARRT اليومية:</label>
            <input type="number" id="dr-starrt" value="0" readonly
                   style="background-color:#e9ecef; color:#1d6f42; font-weight:bold; cursor:not-allowed;" />`;
          ptwEl.parentElement.insertAdjacentElement("afterend", wrap);
          starrtEl = document.getElementById("dr-starrt");
        }
        if (starrtEl) starrtEl.value = g.starrt || 0;
      }

      if (document.getElementById("dr-hazards"))
        document.getElementById("dr-hazards").value = g.hazards;
      if (document.getElementById("dr-total-obs"))
        document.getElementById("dr-total-obs").value = g.totalObs;

      if (document.getElementById("dr-sw-train"))
        document.getElementById("dr-sw-train").value = sw.train.regular;
      if (document.getElementById("dr-sw-induct"))
        document.getElementById("dr-sw-induct").value = sw.train.induction;

      if (document.getElementById("dr-sw-ua"))
        document.getElementById("dr-sw-ua").value = sw.obs.ua;
      if (document.getElementById("dr-sw-uc"))
        document.getElementById("dr-sw-uc").value = sw.obs.uc;
      if (document.getElementById("dr-sw-env"))
        document.getElementById("dr-sw-env").value = sw.obs.env;
      if (document.getElementById("dr-sw-pos"))
        document.getElementById("dr-sw-pos").value = sw.obs.pos;

      if (document.getElementById("dr-sw-fatal"))
        document.getElementById("dr-sw-fatal").value = sw.acc.fatal;
      if (document.getElementById("dr-sw-lti"))
        document.getElementById("dr-sw-lti").value = sw.acc.lti;
      if (document.getElementById("dr-sw-mtc"))
        document.getElementById("dr-sw-mtc").value = sw.acc.mtc;
      if (document.getElementById("dr-sw-fac"))
        document.getElementById("dr-sw-fac").value = sw.acc.fac;
      if (document.getElementById("dr-sw-nm"))
        document.getElementById("dr-sw-nm").value = sw.acc.nm;
      if (document.getElementById("dr-sw-pd"))
        document.getElementById("dr-sw-pd").value = sw.acc.pd;
      if (document.getElementById("dr-sw-env-inc"))
        document.getElementById("dr-sw-env-inc").value = sw.acc.envInc;

      // تحديث بيانات المقاول لو كان هناك مقاول مختار
      window.onContractorSelected();
    }
  } catch (e) {
    console.error("Error fetching live stats:", e);
  } finally {
    // إخفاء اللودر وإرجاع زر الحفظ (فقط بعد تعبئة كل البيانات)
    if (submitBtn) submitBtn.disabled = false;
    if (loaderEl) loaderEl.style.display = "none";
  }
};

// دالة تعبئة خانات المقاول تلقائياً عند اختياره من القائمة
window.onContractorSelected = function () {
  const contractorName = document.getElementById("dr-ent-name")?.value;

  if (!contractorName || !currentLiveDailyStats) {
    resetContractorFields();
    return;
  }

  const cTrain = currentLiveDailyStats.contractors.train[contractorName] || {
    regular: 0,
    induction: 0,
  };
  const cObs = currentLiveDailyStats.contractors.obs[contractorName] || {
    ua: 0,
    uc: 0,
    env: 0,
    pos: 0,
  };
  const cAcc = currentLiveDailyStats.contractors.acc[contractorName] || {
    fatal: 0,
    lti: 0,
    mtc: 0,
    fac: 0,
    nm: 0,
    pd: 0,
    envInc: 0,
  };

  if (document.getElementById("dr-ent-train"))
    document.getElementById("dr-ent-train").value = cTrain.regular;
  if (document.getElementById("dr-ent-induct"))
    document.getElementById("dr-ent-induct").value = cTrain.induction;

  if (document.getElementById("dr-ent-ua"))
    document.getElementById("dr-ent-ua").value = cObs.ua;
  if (document.getElementById("dr-ent-uc"))
    document.getElementById("dr-ent-uc").value = cObs.uc;
  if (document.getElementById("dr-ent-env"))
    document.getElementById("dr-ent-env").value = cObs.env;
  if (document.getElementById("dr-ent-pos"))
    document.getElementById("dr-ent-pos").value = cObs.pos;

  if (document.getElementById("dr-ent-fatal"))
    document.getElementById("dr-ent-fatal").value = cAcc.fatal;
  if (document.getElementById("dr-ent-lti"))
    document.getElementById("dr-ent-lti").value = cAcc.lti;
  if (document.getElementById("dr-ent-mtc"))
    document.getElementById("dr-ent-mtc").value = cAcc.mtc;
  if (document.getElementById("dr-ent-fac"))
    document.getElementById("dr-ent-fac").value = cAcc.fac;
  if (document.getElementById("dr-ent-nm"))
    document.getElementById("dr-ent-nm").value = cAcc.nm;
  if (document.getElementById("dr-ent-pd"))
    document.getElementById("dr-ent-pd").value = cAcc.pd;
  if (document.getElementById("dr-ent-env-inc"))
    document.getElementById("dr-ent-env-inc").value = cAcc.envInc;
};
function resetContractorFields() {
  const ids = [
    "dr-ent-train",
    "dr-ent-induct",
    "dr-ent-ua",
    "dr-ent-uc",
    "dr-ent-env",
    "dr-ent-pos",
    "dr-ent-fatal",
    "dr-ent-lti",
    "dr-ent-mtc",
    "dr-ent-fac",
    "dr-ent-nm",
    "dr-ent-pd",
    "dr-ent-env-inc",
  ];
  ids.forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.value = "0";
  });
}

// ==========================================================
// 3. دالة التحكم الموحدة (تعمل عند اختيار المشروع)
// ==========================================================
window.handleDailyReportChange = async function () {
  const loaderEl = document.getElementById("loader-overlay");
  if (loaderEl) {
    const loaderText = loaderEl.querySelector("p");
    if (loaderText) loaderText.textContent = "جاري إعداد بيانات الموقع...";
    loaderEl.style.display = "flex";
  }

  // ننتظر تحميل المقاولين أولاً، ثم نسحب الأرقام
  await window.updateDrContractors();
  await window.fetchDailyLiveStats();
};
window.loadStoreRequests = async function () {
  const container = document.getElementById("store-requests-list");
  if (!container) return;

  container.innerHTML =
    '<div class="loader-small">جاري جلب الطلبات المعلقة...</div>';
  try {
    const r = await callApi("getPendingPpeRequests", { userInfo: currentUser });
    if (r.requests && r.requests.length > 0) {
      let html = `<table class="results-table"><thead><tr><th>التاريخ</th><th>الطالب</th><th>المشروع</th><th>التفاصيل</th><th>إجراء</th></tr></thead><tbody>`;
      r.requests.forEach((req) => {
        const itemsHtml = req.items
          .map((i) => `${i.name} (عدد: ${i.qty})`)
          .join("<br>");
        html += `<tr>
                  <td>${req.date}</td>
                  <td><strong>${req.requester}</strong></td>
                  <td>${req.destination}</td>
                  <td style="text-align:right;">${itemsHtml}</td>
                  <td>
                      <button class="btn-small" style="background:#28a745; color:white;" onclick="processStoreReq('${req.id}', 'approve')"><i class="fas fa-check"></i> قبول</button>
                      <button class="btn-small" style="background:#dc3545; color:white;" onclick="processStoreReq('${req.id}', 'reject')"><i class="fas fa-times"></i> رفض</button>
                  </td>
              </tr>`;
      });
      html += "</tbody></table>";
      container.innerHTML = html;
    } else {
      container.innerHTML =
        '<p style="text-align:center;">لا توجد طلبات معلقة.</p>';
    }
  } catch (e) {
    container.innerHTML = `<p class="error-message">${e.message}</p>`;
  }
};

window.processStoreReq = async function (reqId, action) {
  let notes = "";
  if (action === "reject") {
    notes = prompt("يرجى كتابة سبب الرفض ليتم إرساله في الإيميل:");
    if (notes === null) return;
  } else {
    if (!confirm("هل أنت متأكد من اعتماد الطلب وخصم الرصيد من الهندسية؟"))
      return;
  }

  showLoader("جاري تنفيذ الإجراء وإرسال الإيميلات...");
  try {
    const r = await callApi("processPpeRequest", {
      reqId,
      action,
      notes,
      userInfo: currentUser,
    });
    alert(r.message);
    window.loadStoreRequests();
  } catch (e) {
    alert("خطأ: " + e.message);
  } finally {
    hideLoader();
  }
};
// =================================================================
// --- وحدة فرسان السلامة وإدارة التكريمات (Safety Champions & Awards) ---
// =================================================================

// 1. شاشة العرض العامة (فرسان السلامة)
window.initSafetyChampionsPage = function () {
  const fromInput = document.getElementById("champ-from-month");
  const toInput = document.getElementById("champ-to-month");
  const now = new Date();

  // افتراضياً يحدد آخر 3 شهور
  const currentMonthStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  now.setMonth(now.getMonth() - 2); // نرجع شهرين لورا عشان نجيب ربع سنوي
  const startMonthStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;

  if (fromInput && !fromInput.value) fromInput.value = startMonthStr;
  if (toInput && !toInput.value) toInput.value = currentMonthStr;

  window.loadSafetyChampions();
};

window.loadSafetyChampions = async function () {
  const container = document.getElementById("champions-container");
  const fromMonth = document.getElementById("champ-from-month").value;
  const toMonth = document.getElementById("champ-to-month").value;

  if (!fromMonth || !toMonth) return;

  // تصغير المسافات بين الكروت وتصغير الحد الأدنى لعرض الكارت (عشان يظهروا جنب بعض أكتر)
  container.style.gridTemplateColumns = "repeat(auto-fit, minmax(220px, 1fr))";
  container.style.gap = "15px";

  container.innerHTML =
    '<div style="grid-column: 1 / -1; text-align:center; padding:30px;"><i class="fas fa-spinner fa-spin fa-2x" style="color:#c8102e;"></i><h4 style="margin-top:10px; color:#555;">جاري حساب التقييمات التراكمية...</h4></div>';

  try {
    const r = await callApi("getSafetyChampions", {
      fromMonth: fromMonth,
      toMonth: toMonth,
    });

    if (r.status === "success") {
      let html = "";

      // 1. الكارت الذهبي لمدير المشروع (حجم ملموم وأنيق)
      html += `
                <div style="grid-column: 1 / -1; background: linear-gradient(145deg, #fffcf0, #fff3cd); border-radius: 12px; border: 2px solid #ffc107; padding: 15px; box-shadow: 0 4px 10px rgba(255, 193, 7, 0.15); text-align: center; margin-bottom: 5px;">
                    <i class="fas fa-crown" style="color: #ff9800; font-size: 2.2rem; margin-bottom: 5px;"></i>
                    <h3 style="margin: 0; color: #856404; font-size: 1.2rem;">أفضل مدير مشروع (Best Project Manager)</h3>
                    <p style="color: #666; font-size: 0.85rem; margin: 3px 0 10px 0;">على مستوى الشركة بقطاع المشروعات</p>
                    <div style="font-size: 1.4rem; color: #c8102e; font-weight: 900; background: #fff; display: inline-block; padding: 8px 30px; border-radius: 30px; box-shadow: inset 0 2px 4px rgba(0,0,0,0.05); border: 1px dashed #ff9800;">
                        ${r.globalPM}
                    </div>
                </div>
            `;

      // 2. كروت المشاريع والموظفين (حجم أصغر وأشيك)
      if (r.champions.length === 0) {
        html +=
          '<p style="text-align: center; color: #666; grid-column: 1 / -1; margin-top: 20px;">لا توجد بيانات للموظفين في هذه الفترة.</p>';
      } else {
        r.champions.forEach((champ) => {
          html += `
                        <div style="background: linear-gradient(145deg, #ffffff, #f9f9f9); border-radius: 10px; border: 1px solid #e0e0e0; padding: 15px; box-shadow: 0 4px 8px rgba(0,0,0,0.05); position: relative; overflow: hidden; transition: transform 0.2s;">

                            <div style="position: absolute; top: 0; left: 0; width: 100%; height: 4px; background: linear-gradient(90deg, #28a745, #20c997);"></div>

                            <div style="text-align: center; border-bottom: 1px dashed #eee; padding-bottom: 10px; margin-bottom: 12px;">
                                <i class="fas fa-building" style="color: #007bff; font-size: 1.4rem; margin-bottom: 8px;"></i>
                                <h4 style="margin: 0; color: #2c2a29; font-size: 1.1rem;">${champ.project}</h4>
                            </div>

                            <div style="background: #e8f5e9; border: 1px solid #c3e6cb; border-radius: 6px; padding: 10px; text-align: center;">
                                <div style="font-size: 0.75rem; color: #155724; font-weight: bold; margin-bottom: 5px;"><i class="fas fa-user-check"></i> الموظف المثالي (Best Performer)</div>
                                <div style="font-size: 1.1rem; color: #28a745; font-weight: 900;">${champ.empName}</div>
                            </div>
                        </div>
                    `;
        });
      }
      container.innerHTML = html;
    } else {
      container.innerHTML = `<p class="error-message" style="grid-column: 1 / -1;">${r.message}</p>`;
    }
  } catch (e) {
    container.innerHTML = `<p class="error-message" style="grid-column: 1 / -1;">حدث خطأ: ${e.message}</p>`;
  }
};

// 2. شاشة إدارة التكريمات (لوحة التحكم)
window.initAwardsManagementPage = function () {
  const projSelect = document.getElementById("override-project");
  if (projSelect && projSelect.options.length <= 1) {
    if (initialData && initialData.projects) {
      fillSelect(projSelect, initialData.projects);
    } else if (typeof ppeLocations !== "undefined") {
      fillSelect(projSelect, ppeLocations);
    }
  }
  document.getElementById("awards-override-form").reset();
};

const overrideForm = document.getElementById("awards-override-form");
if (overrideForm) {
  overrideForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = document.getElementById("override-save-btn");
    const msg = document.getElementById("override-save-msg");

    const payload = {
      fromMonth: document.getElementById("over-from-month").value,
      toMonth: document.getElementById("over-to-month").value,
      project: document.getElementById("override-project").value,
      isHidden: document.getElementById("override-hide-project").checked,
      manualPM: document.getElementById("override-pm-name").value,
      manualEmp: document.getElementById("override-emp-name").value,
      userInfo: currentUser, // تعريف هوية المستخدم لكي يقبله السيرفر
    };

    btn.disabled = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> جاري الحفظ...';
    showMessage(msg, "", true);

    try {
      const r = await callApi("saveAwardsOverride", payload);
      showMessage(msg, r.message, true);

      // تحديث شاشة العرض لو كانت مفتوحة في الخلفية
      if (
        document.getElementById("champ-from-month") &&
        document.getElementById("champ-from-month").value === payload.fromMonth
      ) {
        window.loadSafetyChampions();
      }
    } catch (err) {
      showMessage(msg, err.message, false);
    } finally {
      btn.disabled = false;
      btn.innerHTML = '<i class="fas fa-save"></i> حفظ قرارات الإدارة';
    }
  });
}
// =================================================================
// --- وحدة الجولات المجمعة (Walkdown/Tour) وقارئ الـ Internal Audit ---
// =================================================================
window.currentTourObservations = [];
window.customObsActionsCart = [];
window.parsedAuditPayload = null;
window.isSubmittingObs = false; // قفل أمان لمنع الحفظ مرتين

// 1. تبديل وضع الشاشة حسب نوع التفتيش المختار
window.handleObsSourceModeChange = function () {
  const source = document.getElementById("obs-source")?.value || "";
  const auditModeDiv = document.getElementById("obs-audit-upload-mode");
  const manualModeDiv = document.getElementById("obs-manual-entry-mode");
  const tourBanner = document.getElementById("obs-tour-banner");
  const addToTourBtn = document.getElementById("obs-add-to-tour-btn");
  const tourBasketContainer = document.getElementById(
    "obs-tour-basket-container",
  );
  const saveBtn = document.getElementById("obs-save-btn");

  const isTourMode =
    source === "Weekly Walk Down" || source === "Monthly Site Tour";
  const isAuditMode = source === "Internal Audit";

  // التحكم في Required للحقول اليدوية حتى لا تعطل رفع الأوديت أو حفظ السلة
  const manualRequiredIds = [
    "obs-location-detail",
    "obs-type",
    "obs-hazard",
    "obs-desc",
  ];

  if (isAuditMode) {
    if (auditModeDiv) auditModeDiv.style.display = "block";
    if (manualModeDiv) manualModeDiv.style.display = "none";
    manualRequiredIds.forEach((id) =>
      document.getElementById(id)?.removeAttribute("required"),
    );
  } else {
    if (auditModeDiv) auditModeDiv.style.display = "none";
    if (manualModeDiv) manualModeDiv.style.display = "block";

    if (isTourMode) {
      if (tourBanner) tourBanner.style.display = "block";
      if (addToTourBtn) addToTourBtn.style.display = "block";
      if (tourBasketContainer) tourBasketContainer.style.display = "block";
      if (saveBtn) {
        saveBtn.innerHTML = `<i class="fas fa-check-double"></i> حفظ واعتماد الجولة بالكامل (${window.currentTourObservations.length} ملاحظات)`;
        saveBtn.style.backgroundColor = "#28a745";
      }
      manualRequiredIds.forEach((id) =>
        document.getElementById(id)?.removeAttribute("required"),
      );
    } else {
      if (tourBanner) tourBanner.style.display = "none";
      if (addToTourBtn) addToTourBtn.style.display = "none";
      if (tourBasketContainer) tourBasketContainer.style.display = "none";
      window.currentTourObservations = [];
      if (saveBtn) {
        saveBtn.innerHTML = '<i class="fas fa-save"></i> حفظ الملاحظة';
        saveBtn.style.backgroundColor = "";
      }
      manualRequiredIds.forEach((id) =>
        document.getElementById(id)?.setAttribute("required", "required"),
      );
    }
  }
};

window.renderTourBasketUI = function () {
  const listEl = document.getElementById("obs-tour-basket-list");
  const countEl = document.getElementById("tour-obs-count");
  const saveBtn = document.getElementById("obs-save-btn");

  if (countEl) countEl.textContent = window.currentTourObservations.length;
  if (saveBtn) {
    saveBtn.innerHTML = `<i class="fas fa-check-double"></i> حفظ واعتماد الجولة بالكامل (${window.currentTourObservations.length} ملاحظات)`;
  }

  if (!listEl) return;
  if (window.currentTourObservations.length === 0) {
    listEl.innerHTML =
      '<p style="color:#777; text-align:center; margin:0;">لم يتم إضافة ملاحظات للجولة بعد...</p>';
    return;
  }

  listEl.innerHTML = window.currentTourObservations
    .map(
      (item, idx) => `
        <div class="ppe-cart-item" style="margin-bottom: 8px; background: #fff;">
            <div style="text-align: right;">
                <span class="badge" style="background:#007bff; color:#fff; margin-left:5px;">#${String(idx + 1).padStart(2, "0")}</span>
                <strong>${item.type}</strong> - <small style="color:#0056b3;">[${item.locationDetail}]</small>
                <div style="font-size: 0.85rem; color: #444; margin-top: 4px;">${item.description}</div>
                <small style="color: #666;">المسؤولية: ${item.companyName} | الإجراءات: ${item.actions.length}</small>
            </div>
            <button type="button" class="btn-small btn-danger" onclick="window.removeTourBasketItem(${idx})">
                <i class="fas fa-trash"></i>
            </button>
        </div>
    `,
    )
    .join("");
};

window.removeTourBasketItem = function (idx) {
  window.currentTourObservations.splice(idx, 1);
  window.renderTourBasketUI();
};

// 3. قراءة وتحليل ملف إكسيل الـ Internal Audit أوتوماتيكياً
window.parseInternalAuditExcel = function (event) {
  const file = event.target.files[0];
  if (!file) return;

  const selectedProject = document.getElementById("obs-project")?.value;
  if (!selectedProject) {
    alert(
      "الرجاء اختيار المشروع من القائمة العلوية أولاً ليتم ربط الأوديت به.",
    );
    event.target.value = "";
    return;
  }

  window.showLoader("جاري قراءة وتحليل شيتات الـ Internal Audit...");

  const reader = new FileReader();
  reader.onload = function (e) {
    try {
      const data = new Uint8Array(e.target.result);
      const workbook = XLSX.read(data, { type: "array", cellDates: true });

      // أ) استخراج بيانات الغلاف (Cover Page)
      let excelProjectName = selectedProject;
      let auditDateStr = new Date().toISOString().slice(0, 10);

      if (workbook.Sheets["Cover Page"]) {
        const coverRows = XLSX.utils.sheet_to_json(
          workbook.Sheets["Cover Page"],
          { header: 1, defval: "" },
        );
        for (let r = 0; r < Math.min(10, coverRows.length); r++) {
          const row = coverRows[r];
          for (let c = 0; c < row.length; c++) {
            const cellVal = String(row[c]).trim();
            if (cellVal.toLowerCase().includes("project name") && row[c + 2]) {
              excelProjectName = String(row[c + 2]).trim();
            }
            if (cellVal.toLowerCase().includes("audit date") && row[c + 1]) {
              const rawD = row[c + 1];
              if (rawD instanceof Date) {
                auditDateStr = rawD.toISOString().slice(0, 10);
              } else {
                const parts = String(rawD)
                  .trim()
                  .split(/[\/\-]/);
                if (parts.length === 3) {
                  const d = parts[0].padStart(2, "0");
                  const m = parts[1].padStart(2, "0");
                  const y = parts[2].length === 2 ? "20" + parts[2] : parts[2];
                  auditDateStr = `${y}-${m}-${d}`;
                }
              }
            }
          }
        }
      }

      // ب) استخراج الاسكور النهائي من شيت (Checklist)
      let auditScoreDecimal = 0;
      if (workbook.Sheets["Checklist"]) {
        const chkRows = XLSX.utils.sheet_to_json(workbook.Sheets["Checklist"], {
          header: 1,
          defval: "",
        });
        for (let r = 0; r < chkRows.length; r++) {
          const firstCol = String(chkRows[r][0] || "")
            .trim()
            .toLowerCase();
          if (firstCol === "audit score") {
            const rawScore = parseFloat(chkRows[r][3]);
            if (!isNaN(rawScore)) {
              auditScoreDecimal = rawScore > 2 ? rawScore / 100 : rawScore;
            }
            break;
          }
        }
      }

      // ج) استخراج الملاحظات والإجراءات من شيت (Report & Action Plan)
      let extractedFindings = [];
      const reportSheetName = workbook.SheetNames.find(
        (n) =>
          n.toLowerCase().includes("report") ||
          n.toLowerCase().includes("action"),
      );
      if (reportSheetName) {
        const repRows = XLSX.utils.sheet_to_json(
          workbook.Sheets[reportSheetName],
          { header: 1, defval: "" },
        );
        // البداية من بعد صف الهيدر (عادة الصف 2)
        for (let r = 2; r < repRows.length; r++) {
          const row = repRows[r];
          const itemQuestion = String(row[0] || "").trim();
          const categoryRaw = String(row[1] || "").trim();
          const desc = String(row[2] || "").trim();
          const riskLevel = String(row[3] || "").trim();
          const reqAction = String(row[4] || "").trim();
          const rawDueDate = row[6];
          const statusRaw = String(row[7] || "").trim();

          // تجاهل الصفوف الفارغة التي لا تحتوي على وصف ملاحظة
          if (!desc) continue;

          let isGoodPractice = categoryRaw
            .toLowerCase()
            .includes("good practice");
          let obsType = isGoodPractice ? "Positive" : "Unsafe Condition";
          let finalStatus = isGoodPractice
            ? "Closed"
            : statusRaw.toLowerCase() === "closed"
              ? "Closed"
              : "Open";

          let formattedDueDate = auditDateStr;
          if (rawDueDate instanceof Date && !isNaN(rawDueDate.getTime())) {
            formattedDueDate = rawDueDate.toISOString().slice(0, 10);
          } else if (rawDueDate && String(rawDueDate).includes("-")) {
            formattedDueDate = String(rawDueDate).substring(0, 10);
          }

          extractedFindings.push({
            question: itemQuestion || "فحص ميداني عام (Audit Finding)",
            category: isGoodPractice
              ? "Good Practice"
              : categoryRaw || "Observation",
            obsType: obsType,
            description: desc,
            risk: riskLevel || (isGoodPractice ? "N/A" : "Medium"),
            actionText: reqAction,
            dueDate: formattedDueDate,
            status: finalStatus,
          });
        }
      }

      window.parsedAuditPayload = {
        project: selectedProject,
        excelProjectName: excelProjectName,
        auditDate: auditDateStr,
        scoreDecimal: auditScoreDecimal,
        findings: extractedFindings,
      };

      // عرض النتيجة في لوحة المعاينة
      document.getElementById("aud-prev-proj").textContent =
        `${selectedProject} (${excelProjectName})`;
      document.getElementById("aud-prev-date").textContent = auditDateStr;
      document.getElementById("aud-prev-score").textContent =
        (auditScoreDecimal * 100).toFixed(2) + "%";
      document.getElementById("aud-prev-count").textContent =
        `${extractedFindings.length} بند`;

      const listContainer = document.getElementById(
        "audit-findings-preview-list",
      );
      listContainer.innerHTML = extractedFindings
        .map((f, i) => {
          const badgeBg = f.obsType === "Positive" ? "#28a745" : "#dc3545";
          const statusBadge =
            f.status === "Closed"
              ? '<span class="badge bg-success">Closed</span>'
              : '<span class="badge bg-danger">Open</span>';
          return `
                    <div style="border-bottom: 1px solid #eee; padding: 10px 5px; display: flex; justify-content: space-between; align-items: flex-start; gap: 10px;">
                        <div style="flex: 1; text-align: right;">
                            <span class="badge" style="background:${badgeBg}; color:#fff;">#${String(i + 1).padStart(2, "0")} - ${f.category}</span>
                            ${statusBadge}
                            <div style="font-weight: bold; color: #2c2a29; margin-top: 5px; font-size: 0.9rem;">${f.description}</div>
                            ${f.actionText ? `<div style="font-size: 0.8rem; color: #0056b3; margin-top: 4px;"><i class="fas fa-wrench"></i> <b>الإجراء:</b> ${f.actionText} (قبل: ${f.dueDate})</div>` : ""}
                        </div>
                    </div>
                `;
        })
        .join("");

      document.getElementById("audit-preview-box").style.display = "block";
    } catch (err) {
      alert("حدث خطأ أثناء قراءة ملف الإكسيل: " + err.message);
    } finally {
      window.hideLoader();
    }
  };
  reader.readAsArrayBuffer(file);
};

// 4. إرسال الأوديت المستخرج بالكامل للسيرفر
window.submitParsedInternalAudit = async function () {
  if (
    !window.parsedAuditPayload ||
    window.parsedAuditPayload.findings.length === 0
  ) {
    alert("لا توجد بيانات صالحة للحفظ.");
    return;
  }

  const currentProject = document.getElementById("obs-project")?.value;
  if (!currentProject) {
    alert("الرجاء التأكد من اختيار المشروع.");
    return;
  }
  window.parsedAuditPayload.project = currentProject;

  if (
    !confirm(
      `هل أنت متأكد من اعتماد نتيجة الأوديت (${(window.parsedAuditPayload.scoreDecimal * 100).toFixed(2)}%) وتسجيل (${window.parsedAuditPayload.findings.length}) ملاحظة لمشروع [${currentProject}]؟`,
    )
  ) {
    return;
  }

  const btn = document.getElementById("audit-confirm-save-btn");
  btn.disabled = true;
  btn.innerHTML =
    '<i class="fas fa-spinner fa-spin"></i> جاري تسجيل الأوديت والملاحظات...';

  try {
    const res = await window.callApi("saveInternalAuditBatch", {
      auditData: window.parsedAuditPayload,
      userInfo: currentUser,
    });

    alert("✅ " + res.message);
    document.getElementById("audit-preview-box").style.display = "none";
    document.getElementById("audit-excel-file").value = "";
    window.parsedAuditPayload = null;
  } catch (e) {
    alert("❌ خطأ أثناء الحفظ: " + e.message);
  } finally {
    btn.disabled = false;
    btn.innerHTML =
      '<i class="fas fa-check-double"></i> اعتماد وحفظ الأوديت والملاحظات في النظام';
  }
};

// 5. ربط زر حفظ الفورم لدعم (الملاحظة الفردية) أو (الجولة المجمعة ذات السريال الفرعي)
document.addEventListener("DOMContentLoaded", function () {
  const obsFormEl = document.getElementById("obs-form");
  if (obsFormEl) {
    // استبدال المستمع القديم لمنع الازدواجية
    const newObsForm = obsFormEl.cloneNode(true);
    obsFormEl.parentNode.replaceChild(newObsForm, obsFormEl);

    // إعادة ربط الأحداث الداخلية للفورم بعد الـ Clone
    const projEl = document.getElementById("obs-project");
    const respRadios = document.getElementsByName("obs-resp");
    const addActBtn = document.getElementById("obs-add-action-btn");

    if (projEl)
      projEl.addEventListener("change", () => {
        if (typeof toggleObsContractor === "function") toggleObsContractor();
      });
    if (respRadios)
      respRadios.forEach((r) =>
        r.addEventListener("change", () => {
          if (typeof toggleObsContractor === "function") toggleObsContractor();
        }),
      );
    if (addActBtn)
      addActBtn.addEventListener("click", () => {
        const txt = document.getElementById("obs-action-text").value;
        const date = document.getElementById("obs-action-date").value;
        if (!txt || !date) {
          alert("أدخل الإجراء والتاريخ");
          return;
        }
        obsActionsCart.push({ text: txt, targetDate: date });
        if (typeof renderObsActions === "function") renderObsActions();
        document.getElementById("obs-action-text").value = "";
        document.getElementById("obs-action-date").value = "";
      });

    newObsForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const source = document.getElementById("obs-source").value;
      const project = document.getElementById("obs-project").value;
      const saveBtn = document.getElementById("obs-save-btn");
      const saveMsg = document.getElementById("obs-save-msg");

      if (source === "Internal Audit") return; // يتم حفظه من زر الأوديت المخصص

      const isTourMode =
        source === "Weekly Walk Down" || source === "Monthly Site Tour";

      // [حالة 1]: حفظ جولة مجمعة (Walkdown / Tour)
      if (isTourMode) {
        if (window.currentTourObservations.length === 0) {
          alert(
            "سلة الجولة فارغة! اضغط على زر (إضافة هذه الملاحظة لقائمة الجولة الحالية) أولاً.",
          );
          return;
        }

        saveBtn.disabled = true;
        saveBtn.innerHTML =
          '<i class="fas fa-spinner fa-spin"></i> جاري حفظ الجولة...';

        try {
          const r = await window.callApi("saveBatchTourObservations", {
            tourData: {
              project: project,
              source: source,
              items: window.currentTourObservations,
            },
            userInfo: currentUser,
          });
          window.showMessage(saveMsg, r.message, true);
          window.currentTourObservations = [];
          window.renderTourBasketUI();
          newObsForm.reset();
          window.handleObsSourceModeChange();
        } catch (err) {
          alert("خطأ: " + err.message);
        } finally {
          saveBtn.disabled = false;
          window.handleObsSourceModeChange();
        }
        return;
      }

      // [حالة 2]: حفظ ملاحظة فردية عادية
      const data = {
        project: project,
        locationDetail: document.getElementById("obs-location-detail").value,
        source: source,
        type: document.getElementById("obs-type").value,
        hazard: document.getElementById("obs-hazard").value,
        description: document.getElementById("obs-desc").value,
        responsibility: document.querySelector('input[name="obs-resp"]:checked')
          .value,
        actions: obsActionsCart,
      };

      if (data.responsibility === "مقاول") {
        data.companyName = document.getElementById(
          "obs-contractor-select",
        ).value;
        if (!data.companyName) {
          alert("اختر المقاول");
          return;
        }
      } else {
        data.companyName = "السويدي";
      }

      saveBtn.disabled = true;
      saveBtn.innerHTML =
        '<i class="fas fa-spinner fa-spin"></i> جاري الحفظ...';
      try {
        const r = await window.callApi("saveObservationFull", {
          obsData: data,
          userInfo: currentUser,
        });
        window.showMessage(saveMsg, r.message, true);
        newObsForm.reset();
        obsActionsCart = [];
        if (typeof renderObsActions === "function") renderObsActions();
      } catch (err) {
        alert("خطأ: " + err.message);
      } finally {
        saveBtn.disabled = false;
        saveBtn.innerHTML = '<i class="fas fa-save"></i> حفظ الملاحظة';
      }
    });
  }
});

// =================================================================
// --- وحدة الملاحظات المطورة (إصلاح التاريخ، المخاطر، المقاولين، الجولات، والأوديت) ---
// =================================================================

window.currentTourObservations = [];
window.customObsActionsCart = [];
window.parsedAuditPayload = null;

// 1. تهيئة صفحة الملاحظات (تملأ التاريخ، الوقت، المشاريع، وقائمة المخاطر بضمان 100%)
window.initObservationPageFixed = async function () {
  const now = new Date();
  const dateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const timeStr = now.toLocaleTimeString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });

  const dateEl = document.getElementById("obs-view-date");
  const timeEl = document.getElementById("obs-view-time");
  if (dateEl) dateEl.value = dateStr;
  if (timeEl) timeEl.value = timeStr;

  // فصل المستمع القديم عن زر (+) نهائياً لمنع رسالة "أدخل الإجراء والتاريخ" الكاذبة
  const oldAddBtn = document.getElementById("obs-add-action-btn");
  if (oldAddBtn && !oldAddBtn.dataset.cleaned) {
    const cleanBtn = oldAddBtn.cloneNode(true);
    cleanBtn.dataset.cleaned = "true";
    cleanBtn.onclick = function (ev) {
      ev.preventDefault();
      ev.stopImmediatePropagation();
      window.addCustomObsAction();
    };
    oldAddBtn.parentNode.replaceChild(cleanBtn, oldAddBtn);
  }

  // أ) تعبئة المشاريع
  const projEl = document.getElementById("obs-project");
  if (projEl && projEl.options.length <= 1) {
    let locs =
      typeof ppeLocations !== "undefined" && ppeLocations.length > 0
        ? ppeLocations
        : initialData && initialData.projects
          ? initialData.projects
          : [];
    if (locs.length === 0) {
      try {
        const r = await window.callApi("getInventoryInitData", {
          userInfo: currentUser,
        });
        if (r.status === "success") locs = r.locations || [];
      } catch (e) {}
    }
    const userProj = (currentUser?.projects || "").toString();
    const accProj =
      userProj === "ALL" ? locs : locs.filter((p) => userProj.includes(p));
    window.fillSelect(projEl, accProj);
  }

  // ب) تعبئة قائمة المخاطر (Hazards)
  const hazEl = document.getElementById("obs-hazard");
  if (hazEl && hazEl.options.length <= 1) {
    hazEl.innerHTML = '<option value="">جاري التحميل...</option>';
    try {
      const r = await window.callApi("getHazardsList", {});
      if (r.status === "success" && r.hazards) {
        window.fillSelect(hazEl, r.hazards);
      } else {
        hazEl.innerHTML = '<option value="">فشل التحميل</option>';
      }
    } catch (e) {
      hazEl.innerHTML = '<option value="">خطأ اتصال</option>';
    }
  }

  // ج) تصفير السلات
  window.customObsActionsCart = [];
  window.renderCustomObsActions();
  const sewedyRadio = document.getElementById("resp-elsewedy");
  if (sewedyRadio) sewedyRadio.checked = true;
  window.toggleObsContractorUI();
  window.handleObsSourceModeChange();
};

window.collectPendingActionIfAny = function () {
  const txtEl = document.getElementById("obs-action-text");
  const dateEl = document.getElementById("obs-action-date");
  const txt = txtEl ? txtEl.value.trim() : "";
  const date = dateEl ? dateEl.value : "";

  // لو كتب نص إجراء وتاريخ ولم يضغط (+)، نضمهم تلقائياً!
  if (txt && date) {
    window.customObsActionsCart.push({ text: txt, targetDate: date });
    txtEl.value = "";
    dateEl.value = "";
    window.renderCustomObsActions();
    return true;
  }
  // لو كتب نص إجراء ونسي يختار تاريخ التنفيذ، ننبهه
  if (txt && !date) {
    alert("لقد كتبت إجراءً تصحيحياً ولكن نسيت تحديد (تاريخ التنفيذ) الخاص به!");
    return false;
  }
  return true;
};
// 2. إظهار وجلب المقاولين فور الضغط على "مقاول" أو تغيير المشروع
window.toggleObsContractorUI = async function () {
  const checkedRadio = document.querySelector('input[name="obs-resp"]:checked');
  const isCont = checkedRadio && checkedRadio.value === "مقاول";
  const contDiv = document.getElementById("obs-contractor-div");
  const contSelect = document.getElementById("obs-contractor-select");
  const currentProj = document.getElementById("obs-project")?.value;

  if (!contDiv || !contSelect) return;

  if (isCont) {
    contDiv.style.display = "block";
    if (!currentProj) {
      contSelect.innerHTML =
        '<option value="">-- اختر المشروع من الأعلى أولاً --</option>';
      contSelect.disabled = true;
      return;
    }
    contSelect.innerHTML = '<option value="">جاري تحميل المقاولين...</option>';
    contSelect.disabled = true;
    try {
      const r = await window.callApi("getContractorsForProject", {
        projectName: currentProj,
      });
      if (r.contractors && r.contractors.length > 0) {
        window.fillSelect(contSelect, r.contractors);
        contSelect.disabled = false;
      } else {
        contSelect.innerHTML =
          '<option value="">لا يوجد مقاولين لهذا المشروع</option>';
      }
    } catch (e) {
      contSelect.innerHTML = '<option value="">خطأ في جلب المقاولين</option>';
    }
  } else {
    contDiv.style.display = "none";
    contSelect.innerHTML = '<option value="">-- اختر --</option>';
    contSelect.value = "";
  }
};

window.addCustomObsAction = function () {
  const txtEl = document.getElementById("obs-action-text");
  const dateEl = document.getElementById("obs-action-date");
  const txt = txtEl ? txtEl.value.trim() : "";
  const date = dateEl ? dateEl.value : "";

  if (!txt || !date) {
    alert("الرجاء كتابة الإجراء وتحديد تاريخ التنفيذ لإضافته.");
    return;
  }

  window.customObsActionsCart.push({ text: txt, targetDate: date });
  window.renderCustomObsActions();
  txtEl.value = "";
  dateEl.value = "";
};

window.renderCustomObsActions = function () {
  const listEl = document.getElementById("obs-actions-list");
  if (!listEl) return;
  if (window.customObsActionsCart.length === 0) {
    listEl.innerHTML =
      '<small style="color:#777; display:block;">💡 يمكنك كتابة الإجراء والتاريخ والضغط على حفظ مباشرة، أو الضغط على (+) إذا أردت إضافة أكثر من إجراء لنفس الملاحظة.</small>';
    return;
  }
  listEl.innerHTML = window.customObsActionsCart
    .map(
      (act, i) => `
        <div class="ppe-cart-item" style="margin-bottom:5px; background:#fff;">
            <span><i class="fas fa-check-circle" style="color:#28a745;"></i> ${act.text} <small style="color:#0056b3;">(${act.targetDate})</small></span>
            <button type="button" class="btn-small btn-danger" onclick="window.removeCustomObsAction(${i})">X</button>
        </div>
    `,
    )
    .join("");
};

window.removeCustomObsAction = function (i) {
  window.customObsActionsCart.splice(i, 1);
  window.renderCustomObsActions();
};

// 4. تبديل وضع الشاشة (فردي / جولة مجمعة / أوديت إكسيل)
window.handleObsSourceModeChange = function () {
  const source = document.getElementById("obs-source")?.value || "";
  const auditModeDiv = document.getElementById("obs-audit-upload-mode");
  const manualModeDiv = document.getElementById("obs-manual-entry-mode");
  const tourBanner = document.getElementById("obs-tour-banner");
  const addToTourBtn = document.getElementById("obs-add-to-tour-btn");
  const tourBasketContainer = document.getElementById(
    "obs-tour-basket-container",
  );
  const saveBtn = document.getElementById("obs-save-btn");

  const isTourMode =
    source === "Weekly Walk Down" || source === "Monthly Site Tour";
  const isAuditMode = source === "Internal Audit";

  const manualRequiredIds = [
    "obs-location-detail",
    "obs-type",
    "obs-hazard",
    "obs-desc",
  ];

  if (isAuditMode) {
    if (auditModeDiv) auditModeDiv.style.display = "block";
    if (manualModeDiv) manualModeDiv.style.display = "none";
    manualRequiredIds.forEach((id) =>
      document.getElementById(id)?.removeAttribute("required"),
    );
  } else {
    if (auditModeDiv) auditModeDiv.style.display = "none";
    if (manualModeDiv) manualModeDiv.style.display = "block";

    if (isTourMode) {
      if (tourBanner) tourBanner.style.display = "block";
      if (addToTourBtn) addToTourBtn.style.display = "block";
      if (tourBasketContainer) tourBasketContainer.style.display = "block";
      if (saveBtn) {
        saveBtn.innerHTML = `<i class="fas fa-check-double"></i> حفظ واعتماد الجولة بالكامل (${window.currentTourObservations.length} ملاحظات)`;
        saveBtn.style.backgroundColor = "#28a745";
      }
      manualRequiredIds.forEach((id) =>
        document.getElementById(id)?.removeAttribute("required"),
      );
    } else {
      if (tourBanner) tourBanner.style.display = "none";
      if (addToTourBtn) addToTourBtn.style.display = "none";
      if (tourBasketContainer) tourBasketContainer.style.display = "none";
      window.currentTourObservations = [];
      if (saveBtn) {
        saveBtn.innerHTML = '<i class="fas fa-save"></i> حفظ الملاحظة';
        saveBtn.style.backgroundColor = "";
      }
      manualRequiredIds.forEach((id) =>
        document.getElementById(id)?.setAttribute("required", "required"),
      );
    }
  }
};

window.addObservationToTourBasket = function () {
  const project = document.getElementById("obs-project")?.value;
  const source = document.getElementById("obs-source")?.value;
  const locationDetail = document
    .getElementById("obs-location-detail")
    ?.value.trim();
  const type = document.getElementById("obs-type")?.value;
  const hazard = document.getElementById("obs-hazard")?.value;
  const description = document.getElementById("obs-desc")?.value.trim();
  const respRadio = document.querySelector('input[name="obs-resp"]:checked');
  const responsibility = respRadio ? respRadio.value : "السويدي";
  const contractorSelect = document.getElementById("obs-contractor-select");

  if (!project || !source) {
    alert("الرجاء اختيار المشروع ونوع الجولة أولاً.");
    return false;
  }
  if (!locationDetail || !type || !hazard || !description) {
    alert(
      "الرجاء إكمال بيانات الملاحظة (المكان، النوع، الخطر، الوصف) قبل إضافتها للجولة.",
    );
    return false;
  }
  if (!window._currentObsPhotoBase64) {
    alert("الرجاء التقاط أو اختيار صورة للملاحظة قبل إضافتها للجولة.");
    return false;
  }

  let companyName = "السويدي";
  if (responsibility === "مقاول") {
    companyName = contractorSelect ? contractorSelect.value : "";
    if (!companyName) {
      alert("الرجاء اختيار اسم المقاول.");
      return false;
    }
  }

  // سحب الإجراء المكتوب في الخانة تلقائياً لو المستخدم لم يضغط على (+)
  if (!window.collectPendingActionIfAny()) return false;

  window.currentTourObservations.push({
    locationDetail: locationDetail,
    type: type,
    hazard: hazard,
    description: description,
    responsibility: responsibility,
    companyName: companyName,
    actions: [...window.customObsActionsCart],
    photoBase64: window._currentObsPhotoBase64,
  });

  // تفريغ الحقول والصورة لإدخال الملاحظة التالية في الجولة
  document.getElementById("obs-location-detail").value = "";
  document.getElementById("obs-type").value = "";
  document.getElementById("obs-desc").value = "";
  window.customObsActionsCart = [];
  if (typeof window.clearObsPhoto === "function") window.clearObsPhoto();
  window.renderCustomObsActions();
  window.renderTourBasketUI();
  return true;
};

// 5. حفظ الملاحظة الفردية أو الجولة المجمعة (مع رفع الصور تلقائياً لدرايف 5 تيرا)
window.handleCustomObsSubmit = async function (e) {
  if (e) {
    e.preventDefault();
    e.stopImmediatePropagation();
  }

  if (window.isSubmittingObs) return;

  const source = document.getElementById("obs-source").value;
  const project = document.getElementById("obs-project").value;
  const saveBtn = document.getElementById("obs-save-btn");
  const saveMsg = document.getElementById("obs-save-msg");

  if (source === "Internal Audit") return;

  const isTourMode =
    source === "Weekly Walk Down" || source === "Monthly Site Tour";

  // [حالة 1]: حفظ جولة مجمعة (Weekly Walk Down / Monthly Site Tour)
  if (isTourMode) {
    const locVal = document.getElementById("obs-location-detail")?.value.trim();
    const descVal = document.getElementById("obs-desc")?.value.trim();
    if (locVal && descVal) {
      const added = window.addObservationToTourBasket();
      if (!added) return;
    }

    if (window.currentTourObservations.length === 0) {
      alert("سلة الجولة فارغة! أضف ملاحظة واحدة على الأقل.");
      return;
    }

    window.isSubmittingObs = true;
    saveBtn.disabled = true;

    try {
      // 1. رفع صور ملاحظات الجولة واحدة تلو الأخرى لدرايف 5 تيرا
      const totalItems = window.currentTourObservations.length;
      for (let i = 0; i < totalItems; i++) {
        const item = window.currentTourObservations[i];
        if (item.photoBase64 && !item.photoUrl) {
          const progressText = `جاري رفع صورة الملاحظة (${i + 1} من ${totalItems})...`;
          saveBtn.innerHTML = `<i class="fas fa-spinner fa-spin"></i> ${progressText}`;
          window.showLoader(progressText);

          const uploadedUrl = await window.uploadObsPhotoToDrive(
            item.photoBase64,
            `TOUR_${Date.now()}_${i + 1}`,
          );
          if (!uploadedUrl) {
            throw new Error(`فشل رفع صورة الملاحظة رقم ${i + 1}، حاول مرة أخرى.`);
          }
          item.photoUrl = uploadedUrl;
          delete item.photoBase64;
        }
      }

      // 2. حفظ الجولة في الشيت بعد تجهيز روابط الصور
      saveBtn.innerHTML =
        '<i class="fas fa-spinner fa-spin"></i> جاري حفظ بيانات الجولة...';
      window.showLoader("جاري حفظ الجولة...");

      const r = await window.callApi("saveBatchTourObservations", {
        tourData: {
          project: project,
          source: source,
          items: window.currentTourObservations,
          attendees: window.obsTourAttendees || window.currentTourAttendees || [],
        },
        userInfo: currentUser,
      });

      window.showMessage(saveMsg, r.message, true);
      window.currentTourObservations = [];
      if (typeof window.clearObsPhoto === "function") window.clearObsPhoto();
      window.renderTourBasketUI();
      document.getElementById("obs-form").reset();
      window.initObservationPageFixed();
    } catch (err) {
      alert("خطأ: " + err.message);
    } finally {
      window.hideLoader();
      window.isSubmittingObs = false;
      saveBtn.disabled = false;
      window.handleObsSourceModeChange();
    }
    return;
  }

  // [حالة 2]: حفظ ملاحظة فردية (Random / Daily / Equipment)
  if (!window._currentObsPhotoBase64) {
    alert("الرجاء التقاط أو اختيار صورة للملاحظة قبل الحفظ.");
    return;
  }

  if (!window.collectPendingActionIfAny()) return;

  const data = {
    project: project,
    locationDetail: document.getElementById("obs-location-detail").value,
    source: source,
    type: document.getElementById("obs-type").value,
    hazard: document.getElementById("obs-hazard").value,
    description: document.getElementById("obs-desc").value,
    responsibility: document.querySelector('input[name="obs-resp"]:checked')
      .value,
    actions: window.customObsActionsCart,
  };

  if (data.responsibility === "مقاول") {
    data.companyName = document.getElementById("obs-contractor-select").value;
    if (!data.companyName) {
      alert("اختر المقاول");
      return;
    }
  } else {
    data.companyName = "السويدي";
  }

  if (data.actions.length === 0) {
    if (!confirm("لم تضف أي إجراءات تصحيحية. هل تريد الحفظ بدون إجراءات؟"))
      return;
  }

  window.isSubmittingObs = true;
  saveBtn.disabled = true;

  try {
    // 1. رفع صورة الملاحظة لدرايف 5 تيرا
    saveBtn.innerHTML =
      '<i class="fas fa-spinner fa-spin"></i> جاري رفع صورة الملاحظة...';
    window.showLoader("جاري رفع صورة الملاحظة...");

    const photoUrl = await window.uploadObsPhotoToDrive(
      window._currentObsPhotoBase64,
      `OBS_${Date.now()}`,
    );
    if (!photoUrl) {
      throw new Error("فشل رفع صورة الملاحظة، يرجى المحاولة مرة أخرى.");
    }
    data.photoUrl = photoUrl;

    // 2. حفظ بيانات الملاحظة مع رابط الصورة
    saveBtn.innerHTML =
      '<i class="fas fa-spinner fa-spin"></i> جاري حفظ الملاحظة...';
    window.showLoader("جاري حفظ الملاحظة...");

    const r = await window.callApi("saveObservationFull", {
      obsData: data,
      userInfo: currentUser,
    });
    window.showMessage(saveMsg, r.message, true);
    if (typeof window.clearObsPhoto === "function") window.clearObsPhoto();
    document.getElementById("obs-form").reset();
    window.initObservationPageFixed();
  } catch (err) {
    alert("خطأ: " + err.message);
  } finally {
    window.hideLoader();
    window.isSubmittingObs = false;
    saveBtn.disabled = false;
    saveBtn.innerHTML = '<i class="fas fa-save"></i> حفظ الملاحظة';
  }
};

window.renderTourBasketUI = function () {
  const listEl = document.getElementById("obs-tour-basket-list");
  const countEl = document.getElementById("tour-obs-count");
  const saveBtn = document.getElementById("obs-save-btn");

  if (countEl) countEl.textContent = window.currentTourObservations.length;
  if (saveBtn) {
    saveBtn.innerHTML = `<i class="fas fa-check-double"></i> حفظ واعتماد الجولة بالكامل (${window.currentTourObservations.length} ملاحظات)`;
  }

  if (!listEl) return;
  if (window.currentTourObservations.length === 0) {
    listEl.innerHTML =
      '<p style="color:#777; text-align:center; margin:0;">لم يتم إضافة ملاحظات للجولة بعد...</p>';
    return;
  }

  listEl.innerHTML = window.currentTourObservations
    .map(
      (item, idx) => `
        <div class="ppe-cart-item" style="margin-bottom: 8px; background: #fff;">
            <div style="text-align: right;">
                <span class="badge" style="background:#007bff; color:#fff; margin-left:5px;">#${String(idx + 1).padStart(2, "0")}</span>
                <strong>${item.type}</strong> - <small style="color:#0056b3;">[${item.locationDetail}]</small>
                <div style="font-size: 0.85rem; color: #444; margin-top: 4px;">${item.description}</div>
                <small style="color: #666;">المسؤولية: ${item.companyName} | الإجراءات: ${item.actions.length}</small>
            </div>
            <button type="button" class="btn-small btn-danger" onclick="window.removeTourBasketItem(${idx})">
                <i class="fas fa-trash"></i>
            </button>
        </div>
    `,
    )
    .join("");
};

window.removeTourBasketItem = function (idx) {
  window.currentTourObservations.splice(idx, 1);
  window.renderTourBasketUI();
};

// =================================================================
// --- محرك حساب الجولات والأوديت التلقائي (يعمل مع البحث تلقائياً) ---
// =================================================================

window.updateToursAndAuditsStats = function (observationsData) {
  const wwdEl = document.getElementById("stat-wwd-count");
  const mstEl = document.getElementById("stat-mst-count");
  const auditEl = document.getElementById("stat-audit-count");

  if (
    !observationsData ||
    !Array.isArray(observationsData) ||
    observationsData.length === 0
  ) {
    if (wwdEl) wwdEl.textContent = "0";
    if (mstEl) mstEl.textContent = "0";
    if (auditEl) auditEl.textContent = "0";
    return;
  }

  let wwdSessions = new Set();
  let mstSessions = new Set();
  let auditSessions = new Set();

  observationsData.forEach((row) => {
    // قراءة المصدر وتحويله لحروف صغيرة لتفادي أي اختلاف في المسافات أو الحروف
    let rawSource = String(row.source || "")
      .trim()
      .toLowerCase();
    let sId = String(row.sessionId || "").trim();
    let idStr = String(row.id || "").trim();
    let proj = String(row.project || "").trim();
    let dateStr = String(row.date || "")
      .trim()
      .split(" ")[0];

    // تحديد كود الجلسة الفريد (لو موجود في الشيت نأخذه، ولو داتا قديمة نجمعه بالمشروع والتاريخ تلقائياً!)
    let uniqueTourKey = sId;
    if (!uniqueTourKey || uniqueTourKey === "-") {
      if (
        idStr.startsWith("WWD-") ||
        idStr.startsWith("MST-") ||
        idStr.startsWith("AUD-")
      ) {
        uniqueTourKey = idStr.split("-").slice(0, 3).join("-");
      } else {
        // للداتا القديمة: كل ملاحظات نفس المشروع في نفس اليوم لنفس النوع تعتبر جولة واحدة
        uniqueTourKey = `${proj}_${dateStr}`;
      }
    }

    // 1. فحص الجولات الأسبوعية (Weekly Walk Down)
    if (
      rawSource.includes("weekly") ||
      rawSource.includes("walk") ||
      rawSource.includes("أسبوع") ||
      idStr.startsWith("WWD-")
    ) {
      wwdSessions.add(uniqueTourKey);
    }
    // 2. فحص الجولات الشهرية (Monthly Site Tour)
    else if (
      rawSource.includes("monthly") ||
      rawSource.includes("tour") ||
      rawSource.includes("شهر") ||
      idStr.startsWith("MST-")
    ) {
      mstSessions.add(uniqueTourKey);
    }
    // 3. فحص الأوديت الداخلي (Internal Audit)
    else if (
      rawSource.includes("audit") ||
      rawSource.includes("أوديت") ||
      rawSource.includes("مراجعة") ||
      idStr.startsWith("AUD-")
    ) {
      auditSessions.add(uniqueTourKey);
    }
  });

  if (wwdEl) wwdEl.textContent = wwdSessions.size;
  if (mstEl) mstEl.textContent = mstSessions.size;
  if (auditEl) auditEl.textContent = auditSessions.size;
};

function renderMonitorTable(data, container) {
    window._lastMonObsData = data || [];
    window.updateToursAndAuditsStats(data);
    if (!data || data.length === 0) {
      container.innerHTML = '<p style="text-align:center;">لا توجد نتائج.</p>';
      return;
    }

    let html = `<table class="results-table">
          <thead>
              <tr>
                  <th>سريال الملاحظة</th>
                  <th>كود الجولة / الأوديت</th>
                  <th>التاريخ</th>
                  <th>المسجل</th>
                  <th>المشروع</th>
                  <th>مصدر الملاحظة</th>
                  <th>الوصف</th>
                  <th>الحالة</th>
              </tr>
          </thead>
          <tbody>`;

    data.forEach((row) => {
      let dateDisplay = row.date;
      try {
        const d = new Date(row.date);
        if (!isNaN(d.getTime())) {
          dateDisplay = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
        }
      } catch (e) {}

      let sessionCode = row.sessionId || "-";
      const idStr = String(row.id || "");
      if (
        sessionCode === "-" &&
        (idStr.startsWith("WWD-") ||
          idStr.startsWith("MST-") ||
          idStr.startsWith("AUD-"))
      ) {
        sessionCode = idStr.split("-").slice(0, 3).join("-");
      }

      const isTour =
        sessionCode.startsWith("WWD-") ||
        sessionCode.startsWith("MST-") ||
        row.source === "Weekly Walk Down" ||
        row.source === "Monthly Site Tour";

      const targetKey = sessionCode !== "-" ? sessionCode : idStr;

      const excelTourBtn = isTour
        ? `<button type="button" onclick="window.downloadTourExcelDirect('${targetKey}', window._lastMonObsData)" title="تحميل تقرير الجولة كامل بالصور (Excel)"
             style="display:inline-flex; align-items:center; gap:4px; background:#1D6F42 !important; color:#fff !important; border:none !important; border-radius:6px !important; padding:4px 9px !important; font-size:0.78rem !important; font-weight:700; cursor:pointer; width:auto !important; height:auto !important; line-height:1.2; box-shadow:0 1px 3px rgba(0,0,0,0.15);">
             <i class="fas fa-file-excel"></i> Excel
           </button>`
        : "";

      const viewPhotoBtn = row.photoUrl
        ? `<button type="button" onclick="window.openChecklistPhotosModal(['${row.photoUrl}'], 'صورة الملاحظة: ${row.id}')" title="عرض صورة الملاحظة"
             style="display:inline-flex; align-items:center; background:#0056b3 !important; color:#fff !important; border:none !important; border-radius:6px !important; padding:4px 7px !important; font-size:0.78rem !important; cursor:pointer; width:auto !important; height:auto !important; margin-right:4px;">
             <i class="fas fa-image"></i>
           </button>`
        : "";

      html += `<tr>
              <td style="white-space:nowrap;"><strong>${row.id}</strong> ${viewPhotoBtn}</td>
              <td style="white-space:nowrap;">
                <div style="display:inline-flex; align-items:center; gap:6px;">
                  <span class="badge" style="background:#e9ecef; color:#0056b3; font-weight:bold;">${sessionCode}</span>
                  ${excelTourBtn}
                </div>
              </td>
              <td style="white-space:nowrap;">${dateDisplay}</td>
              <td style="color:#0056b3; font-weight:500;">${row.issuer || "-"}</td>
              <td>${row.project}</td>
              <td style="font-weight:bold;">${row.source || "-"}</td>
              <td class="desc-cell">${row.desc}</td>
              <td><span class="badge ${row.status === "Open" ? "bg-danger" : "bg-success"}">${row.status}</span></td>
          </tr>`;
    });

    html += `</tbody></table>`;
    container.innerHTML = html;
  }

// =================================================================
// --- حل جذري لمشكلة تعليق تحميل المشاريع في سجل الملاحظات (Race Condition Fix) ---
// =================================================================

window.ensureMonitorProjectsLoaded = async function () {
  // كل القوائم المنسدلة المحتملة للمشاريع في شاشات البحث والمتابعة
  const targetSelectIds = [
    "monitor-obs-project",
    "obs-monitor-project",
    "search-obs-project",
    "my-obs-project",
    "haz-monitor-project",
  ];

  // 1. التأكد من توافر قائمة المشاريع في الذاكرة، وإذا لم تكن قد وصلت من السيرفر نجلبها فوراً
  let locs = [];
  if (
    typeof ppeLocations !== "undefined" &&
    Array.isArray(ppeLocations) &&
    ppeLocations.length > 0
  ) {
    locs = ppeLocations;
  } else if (
    typeof initialData !== "undefined" &&
    initialData &&
    Array.isArray(initialData.projects) &&
    initialData.projects.length > 0
  ) {
    locs = initialData.projects;
  }

  if (locs.length === 0) {
    try {
      const r = await window.callApi("getInventoryInitData", {
        userInfo: currentUser,
      });
      if (r && r.status === "success" && Array.isArray(r.locations)) {
        locs = r.locations;
        // حفظها في المتغير العام لكي تستفيد منها باقي الشاشات فوراً
        if (typeof ppeLocations !== "undefined") ppeLocations = locs;
      }
    } catch (e) {
      console.warn("Retrying project load failed:", e);
    }
  }

  if (locs.length === 0) return;

  // 2. فلترة المشاريع حسب صلاحية المستخدم الحالي
  const userProj = (currentUser?.projects || "ALL").toString();
  const accProj =
    userProj === "ALL" || userProj === ""
      ? locs
      : locs.filter((p) => userProj.includes(p));

  // 3. فحص قوائم المشاريع في شاشة السجل؛ لو فاضية أو معلقة على "جاري التحميل" نملأها فوراً
  targetSelectIds.forEach((id) => {
    const selectEl = document.getElementById(id);
    if (!selectEl) return;

    // إذا كانت القائمة تحتوي على خيار واحد فقط (مثل "جاري التحميل..." أو فاضية)
    const firstText = selectEl.options[0]
      ? selectEl.options[0].textContent
      : "";
    const needsPopulate =
      selectEl.options.length <= 1 || firstText.includes("جاري");

    if (needsPopulate) {
      const currentVal = selectEl.value;
      selectEl.innerHTML = '<option value="ALL_ACCESSIBLE">الكل</option>';
      accProj.forEach((projName) => {
        const opt = document.createElement("option");
        opt.value = projName;
        opt.textContent = projName;
        selectEl.appendChild(opt);
      });
      if (currentVal && currentVal !== "") {
        selectEl.value = currentVal;
      }
    }
  });
};

// ربط الفحص الذكي تلقائياً عند الضغط على أي زر في القائمة الجانبية أو فتح سجل الملاحظات
document.addEventListener("click", function (e) {
  const navItem = e.target.closest(
    "[onclick*='showSection'], .nav-link, .sidebar-menu a, .sidebar-menu li",
  );
  if (navItem) {
    // تشغيل الفحص بعد جزء من الثانية من فتح القسم، وإعادة التأكيد بعد ثانية لو النت بطيء
    setTimeout(window.ensureMonitorProjectsLoaded, 150);
    setTimeout(window.ensureMonitorProjectsLoaded, 1200);
  }
});

// تشغيل الفحص أيضاً بمجرد لمس القائمة المنسدلة للمشروع لو كانت فاضية
document.addEventListener("mousedown", function (e) {
  const selectEl = e.target.closest("select");
  if (selectEl && selectEl.options.length <= 1) {
    window.ensureMonitorProjectsLoaded();
  }
});

// =================================================================
// --- نظام الخصوصية الدقيق للوحة شرف المشاريع وفرسان السلامة ---
// (يُظهر اسم المشروع + اسكور الأوديت فقط | ويخفي التراكمي والترتيب والفريمات لغير ALL)
// =================================================================

// 1. هل المستخدم يملك صلاحية رؤية كل المشاريع (ALL)؟
window.hasAllProjectsAccess = function () {
  if (!currentUser) return false;
  const role = String(currentUser.role || "").toLowerCase();
  const userProjsRaw = String(
    currentUser.projects || currentUser.accessibleProjects || "",
  )
    .trim()
    .toUpperCase();
  return role.includes("admin") || userProjsRaw === "ALL";
};

// 2. هل المستخدم يملك صلاحية رؤية هذا المشروع المحدد؟
window.canUserSeeProjectInAwards = function (projectName) {
  if (window.hasAllProjectsAccess()) return true;
  if (!currentUser) return false;
  const userProjsRaw = String(
    currentUser.projects || currentUser.accessibleProjects || "",
  ).trim();
  const allowedList = userProjsRaw.split(",").map((p) => p.trim());
  return allowedList.includes(String(projectName).trim());
};

// 3. دالة تنظيف الكروت بدقة جراحية (تحمي اسم المشروع وتخفي التراكمي والترتيب فقط)
window.sanitizeLeaderboardUIForRestrictedUser = function () {
  if (window.hasAllProjectsAccess()) return; // لو معاه ALL يشوف كل حاجة طبيعي

  const containers = document.querySelectorAll(
    "#leaderboard-container, #projects-leaderboard-container, #ProjectsLeaderboard, #ProjectHonorRoll, .leaderboard-grid, .honor-roll-container",
  );

  containers.forEach((container) => {
    // أ) إزالة الفريمات الذهبية والفضية والبرونزية وتوحيد شكل الكارت الخارجي فقط
    const cards = container.querySelectorAll(
      "div, .card, .leaderboard-card, .project-card",
    );
    cards.forEach((el) => {
      const styleAttr = (el.getAttribute("style") || "").toLowerCase();
      const classAttr = (el.getAttribute("class") || "").toLowerCase();

      if (
        classAttr.includes("gold") ||
        classAttr.includes("silver") ||
        classAttr.includes("bronze") ||
        classAttr.includes("rank-")
      ) {
        el.classList.remove(
          "gold",
          "silver",
          "bronze",
          "rank-1",
          "rank-2",
          "rank-3",
          "first-place",
          "second-place",
          "third-place",
        );
      }

      if (
        styleAttr.includes("#ffd700") ||
        styleAttr.includes("#ffc107") ||
        styleAttr.includes("gold") ||
        styleAttr.includes("#c0c0c0") ||
        styleAttr.includes("silver") ||
        styleAttr.includes("#cd7f32") ||
        styleAttr.includes("bronze") ||
        styleAttr.includes("255, 215, 0") ||
        styleAttr.includes("255, 193, 7")
      ) {
        if (
          el.tagName === "DIV" &&
          (styleAttr.includes("border") || styleAttr.includes("box-shadow"))
        ) {
          el.style.border = "1px solid #e0e0e0";
          el.style.background = "#ffffff";
          el.style.boxShadow = "0 4px 8px rgba(0,0,0,0.05)";
        }
      }
    });

    // ب) إخفاء أيقونات التيجان والميداليات والكؤوس فقط (مع ترك أيقونة المبنى fa-building الخاصة باسم المشروع!)
    const icons = container.querySelectorAll(
      ".fa-crown, .fa-trophy, .fa-medal, .fa-award, .rank-badge, .rank-number",
    );
    icons.forEach((ic) => {
      ic.style.display = "none";
    });

    // ج) إخفاء السطر/العنصر المباشر الخاص بـ "التراكمي" أو "المركز" دون المساس باسم المشروع (h2, h3, h4)
    const allElements = container.querySelectorAll(
      "span, small, p, div, td, strong, b",
    );
    allElements.forEach((el) => {
      // حماية تامة: لا نخفي أبداً أي عنصر يحتوي بداخله على عنوان المشروع (h1, h2, h3, h4, .fa-building)
      if (el.querySelector("h1, h2, h3, h4, .fa-building")) return;

      const txt = (el.textContent || "").trim();
      const lowerTxt = txt.toLowerCase();

      // 1. إخفاء النص المباشر الذي يحمل علامة HIDE_CUMULATIVE أو كلمة تراكمي أو undefined
      const isCumulativeItem =
        lowerTxt.includes("hide_cumulative") ||
        lowerTxt.includes("undefined") ||
        lowerTxt.includes("تراكمي") ||
        lowerTxt.includes("تراكمى") ||
        lowerTxt.includes("التراكمي") ||
        lowerTxt.includes("التراكمى") ||
        lowerTxt.includes("cumulative");
      const hasAuditWord =
        lowerTxt.includes("audit") ||
        lowerTxt.includes("أوديت") ||
        lowerTxt.includes("اوديت");

      if (isCumulativeItem && !hasAuditWord) {
        // نخفي فقط العنصر الصغير نفسه أو الصندوق الصغير المباشر له (بشرط ألا يكون هو الكارت الرئيسي)
        if (el.children.length === 0) {
          el.style.display = "none";
          // لو الأب المباشر هو مجرد سطر صغير (فيه عنوان التراكمي والرقم فقط وليس فيه اسم المشروع أو الأوديت) نخفي الأب المباشر
          const parent = el.parentElement;
          if (
            parent &&
            parent !== container &&
            !parent.querySelector("h1, h2, h3, h4, .fa-building")
          ) {
            const parentTxt = (parent.textContent || "").toLowerCase();
            if (
              !parentTxt.includes("audit") &&
              !parentTxt.includes("أوديت") &&
              !parentTxt.includes("اوديت")
            ) {
              parent.style.display = "none";
            }
          }
        } else if (el.children.length <= 2 && !hasAuditWord) {
          el.style.display = "none";
        }
      }

      // 2. إخفاء شارات المراكز فقط (#1, المركز الأول, المركز 1...)
      if (el.children.length === 0) {
        if (
          /^(#\d+|المركز\s*\d+|مركز\s*\d+|المركز\s*الأول|المركز\s*الثاني|المركز\s*الثالث|rank\s*#?\d+|\d+\s*(st|nd|rd|th))$/i.test(
            txt,
          )
        ) {
          el.style.display = "none";
        }
      }
    });
  });
};

// 4. اعتراض البيانات القادمة من السيرفر لفلترة المشاريع مع حماية اسم المشروع واسكور الأوديت
(function () {
  const originalCallApi = window.callApi;
  if (
    typeof originalCallApi === "function" &&
    !window._strictAwardsPrivacyV3Hooked
  ) {
    window._strictAwardsPrivacyV3Hooked = true;

    window.callApi = async function (action, payload) {
      const response = await originalCallApi(action, payload);

      try {
        const isFullAccess = window.hasAllProjectsAccess();

        if (response && response.status === "success" && !isFullAccess) {
          const listKey = Array.isArray(response.data)
            ? "data"
            : Array.isArray(response.leaderboard)
              ? "leaderboard"
              : Array.isArray(response.projects)
                ? "projects"
                : Array.isArray(response.scores)
                  ? "scores"
                  : null;

          if (
            listKey &&
            response[listKey].length > 0 &&
            (response[listKey][0].score !== undefined ||
              response[listKey][0].totalScore !== undefined ||
              response[listKey][0].finalScore !== undefined ||
              response[listKey][0].auditScore !== undefined ||
              action.toLowerCase().includes("leader") ||
              action.toLowerCase().includes("honor") ||
              action.toLowerCase().includes("rank"))
          ) {
            // 1) الإبقاء على مشاريع المستخدم فقط
            response[listKey] = response[listKey].filter((item) => {
              const pName = item.project || item.projectName || item.name || "";
              return window.canUserSeeProjectInAwards(pName);
            });

            // 2) الإبقاء على اسم المشروع (project / projectName / name) واسكور الأوديت (auditScore) كما هما تماماً!
            response[listKey] = response[listKey].map((item) => {
              let cleanItem = { ...item };
              // تأمين اسم المشروع في كل المسميات المحتملة حتى يظهر دائماً
              const ensuredName =
                item.project || item.projectName || item.name || "";
              cleanItem.project = ensuredName;
              cleanItem.projectName = ensuredName;
              cleanItem.name = ensuredName;

              // وضع علامة الحذف على التراكمي فقط
              cleanItem.totalScore = "HIDE_CUMULATIVE";
              cleanItem.finalScore = "HIDE_CUMULATIVE";
              cleanItem.kpiScore = "HIDE_CUMULATIVE";
              if (cleanItem.auditScore !== undefined) {
                cleanItem.score = "HIDE_CUMULATIVE";
              }
              return cleanItem;
            });

            // 3) تشغيل المنظف الجراحي بعد رسم الكروت
            setTimeout(window.sanitizeLeaderboardUIForRestrictedUser, 30);
            setTimeout(window.sanitizeLeaderboardUIForRestrictedUser, 200);
            setTimeout(window.sanitizeLeaderboardUIForRestrictedUser, 500);
          }

          // فلترة فرسان السلامة لمشاريع المستخدم فقط
          if (
            action === "getSafetyChampions" &&
            Array.isArray(response.champions)
          ) {
            response.champions = response.champions.filter((champ) => {
              return window.canUserSeeProjectInAwards(champ.project);
            });
          }
        }
      } catch (err) {
        console.warn("Strict Awards Privacy Warning:", err);
      }

      return response;
    };
  }
})();
// =================================================================
// --- نظام الدخول الموحد (تعيين الباسورد لأول مرة + حفظ الجلسة + استثناء الـ GPS بالعمود) ---
// =================================================================

document.addEventListener("DOMContentLoaded", function () {
  // السماح بترك خانة الباسورد فارغة في الشاشة لمن يدخل لأول مرة
  const passInput = document.querySelector(
    "#password, #login-password, input[type='password']",
  );
  if (passInput) {
    passInput.removeAttribute("required");
    passInput.placeholder = "كلمة المرور (أو اتركها فارغة في دخولك الأول)";
  }

  // استرجاع الجلسة والتوكن من localStorage ليبقى المستخدم مسجلاً دخوله على الجهاز
  const savedToken = localStorage.getItem("hse_persistent_token");
  const savedUser = localStorage.getItem("hse_persistent_user");

  if (
    savedToken &&
    !sessionStorage.getItem("sessionToken") &&
    !localStorage.getItem("sessionToken")
  ) {
    sessionStorage.setItem("sessionToken", savedToken);
    localStorage.setItem("sessionToken", savedToken);
  }
  if (savedUser) {
    try {
      const parsed = JSON.parse(savedUser);
      if (!sessionStorage.getItem("currentUser"))
        sessionStorage.setItem("currentUser", savedUser);
      window.applyGpsExemptionIfMarked(parsed);
    } catch (e) {}
  }
});

// 1. دالة تطبيق استثناء الـ GPS حصرياً لمن أمامه TRUE في عمود Exempt_GPS بشيت Users
window.applyGpsExemptionIfMarked = function (userObj) {
  if (!userObj) return;
  const isExempt =
    userObj.exemptGps === true ||
    String(userObj.exemptGps || "").toUpperCase() === "TRUE" ||
    String(userObj.Exempt_GPS || "").toUpperCase() === "TRUE";

  if (isExempt && navigator.geolocation) {
    const dummyPos = {
      coords: { latitude: 0, longitude: 0, accuracy: 0 },
      timestamp: Date.now(),
    };
    navigator.geolocation.getCurrentPosition = function (successCallback) {
      if (typeof successCallback === "function") successCallback(dummyPos);
    };
    navigator.geolocation.watchPosition = function (successCallback) {
      if (typeof successCallback === "function") successCallback(dummyPos);
      return 1;
    };
  }
};

// 2. نافذة تعيين كلمة المرور الشخصية عند الدخول الأول (Modal)
window.showFirstTimePasswordModal = function (username, displayName) {
  let existingModal = document.getElementById("first-login-setup-modal");
  if (existingModal) existingModal.remove();

  const modalHtml = `
        <div id="first-login-setup-modal" style="position:fixed; top:0; left:0; width:100%; height:100%; background:rgba(0,0,0,0.7); z-index:99999; display:flex; align-items:center; justify-content:center; padding:15px; direction:rtl;">
            <div style="background:#fff; width:100%; max-width:420px; border-radius:14px; padding:25px; box-shadow:0 10px 30px rgba(0,0,0,0.3); border-top:6px solid #c8102e; text-align:right; font-family:inherit;">
                <div style="text-align:center; margin-bottom:15px;">
                    <i class="fas fa-user-lock fa-3x" style="color:#c8102e; margin-bottom:10px;"></i>
                    <h3 style="margin:0; color:#2c2a29; font-size:1.25rem;">مرحباً بك / ${displayName}</h3>
                    <p style="color:#666; font-size:0.9rem; margin:8px 0 0 0; line-height:1.5;">
                        نظراً لأن هذا هو <b>دخولك الأول للنظام</b>، يرجى تعيين كلمة المرور الخاصة بك وتأكيدها لتتمكن من الدخول بها في كل مرة:
                    </p>
                </div>

                <div style="margin-bottom:12px;">
                    <label style="display:block; font-weight:bold; margin-bottom:5px; color:#333;">كلمة المرور الجديدة:</label>
                    <input type="password" id="ft-new-pass" placeholder="أدخل كلمة المرور الجديدة (4 رموز فأكثر)..." style="width:100%; padding:10px 12px; border:1px solid #ccc; border-radius:8px; font-size:1rem; box-sizing:border-box;" />
                </div>

                <div style="margin-bottom:15px;">
                    <label style="display:block; font-weight:bold; margin-bottom:5px; color:#333;">تأكيد كلمة المرور:</label>
                    <input type="password" id="ft-confirm-pass" placeholder="أعد كتابة كلمة المرور للتأكيد..." style="width:100%; padding:10px 12px; border:1px solid #ccc; border-radius:8px; font-size:1rem; box-sizing:border-box;" />
                </div>

                <p id="ft-error-msg" style="color:#dc3545; font-size:0.85rem; font-weight:bold; display:none; margin:0 0 12px 0; text-align:center;"></p>

                <button type="button" id="ft-submit-btn" onclick="window.submitFirstTimePassword('${username}')" style="width:100%; background:#c8102e; color:#fff; border:none; padding:12px; border-radius:8px; font-size:1.05rem; font-weight:bold; cursor:pointer;">
                    <i class="fas fa-check-circle"></i> حفظ كلمة المرور والدخول للنظام
                </button>
            </div>
        </div>
    `;
  document.body.insertAdjacentHTML("beforeend", modalHtml);
  setTimeout(() => document.getElementById("ft-new-pass")?.focus(), 100);
};

// 3. حفظ الباسورد الجديد في الشيت ثم إتمام الدخول تلقائياً
window.submitFirstTimePassword = async function (username) {
  const p1 = document.getElementById("ft-new-pass")?.value.trim() || "";
  const p2 = document.getElementById("ft-confirm-pass")?.value.trim() || "";
  const errEl = document.getElementById("ft-error-msg");
  const btn = document.getElementById("ft-submit-btn");

  if (p1.length < 4) {
    errEl.textContent = "⚠️ يجب ألا تقل كلمة المرور عن 4 حروف أو أرقام.";
    errEl.style.display = "block";
    return;
  }
  if (p1.toUpperCase() === "NEW" || p1 === "123456") {
    errEl.textContent =
      "⚠️ يرجى اختيار كلمة مرور خاصة بك غير الكلمة الافتراضية.";
    errEl.style.display = "block";
    return;
  }
  if (p1 !== p2) {
    errEl.textContent = "⚠️ كلمتا المرور غير متطابقتين!";
    errEl.style.display = "block";
    return;
  }

  errEl.style.display = "none";
  btn.disabled = true;
  btn.innerHTML =
    '<i class="fas fa-spinner fa-spin"></i> جاري الحفظ والدخول...';

  try {
    const res = await window.callApi("completeFirstLoginSetup", {
      username: username,
      newPassword: p1,
    });

    if (res && res.status === "success") {
      document.getElementById("first-login-setup-modal")?.remove();

      // وضع اليوزر والباسورد الجديد في شاشة الدخول وتشغيل الدخول الرسمي فوراً
      const userInp = document.querySelector(
        "#username, #login-username, input[type='text']",
      );
      const passInp = document.querySelector(
        "#password, #login-password, input[type='password']",
      );
      if (userInp) userInp.value = res.username || username;
      if (passInp) passInp.value = p1;

      const loginForm = document.querySelector("#login-form, form");
      if (loginForm) {
        loginForm.dispatchEvent(
          new Event("submit", { cancelable: true, bubbles: true }),
        );
      }
    } else {
      errEl.textContent = "❌ " + (res.message || "حدث خطأ أثناء الحفظ.");
      errEl.style.display = "block";
      btn.disabled = false;
      btn.innerHTML =
        '<i class="fas fa-check-circle"></i> حفظ كلمة المرور والدخول للنظام';
    }
  } catch (e) {
    errEl.textContent = "❌ " + e.message;
    errEl.style.display = "block";
    btn.disabled = false;
    btn.innerHTML =
      '<i class="fas fa-check-circle"></i> حفظ كلمة المرور والدخول للنظام';
  }
};

// 4. ربط سلس مع دالة checkLogin الأصلية بدون أي تحميل مزدوج
(function () {
  const prevCallApi = window.callApi;
  if (typeof prevCallApi === "function" && !window._unifiedLoginHooked) {
    window._unifiedLoginHooked = true;

    window.callApi = async function (action, payload) {
      const response = await prevCallApi(action, payload);

      if (
        action === "checkLogin" &&
        response &&
        response.status === "success"
      ) {
        // أ) إذا كان الحساب يدخل لأول مرة (NEW أو فارغ في الشيت): نفتح نافذة تعيين الباسورد ونمنع الدخول المباشر!
        if (response.firstLoginRequired) {
          window.showFirstTimePasswordModal(
            response.username,
            response.displayName,
          );
          // نوقف استكمال دالة الدخول الأصلية بهدوء ريثما يكتب المستخدم باسورده الجديد
          throw new Error(
            "يرجى تعيين كلمة المرور الجديدة أولاً من النافذة الظاهرة أمامك.",
          );
        }

        // ب) إذا كان دخولاً عادياً ناجحاً: نحفظ التوكن واليوزر في localStorage ونطبق استثناء الـ GPS
        if (response.token && response.userInfo) {
          localStorage.setItem("hse_persistent_token", response.token);
          localStorage.setItem(
            "hse_persistent_user",
            JSON.stringify(response.userInfo),
          );
          window.applyGpsExemptionIfMarked(response.userInfo);
        }
      }

      if (
        action === "verifySession" &&
        response &&
        response.status === "success" &&
        response.userInfo
      ) {
        window.applyGpsExemptionIfMarked(response.userInfo);
      }

      return response;
    };
  }
})();

// 5. مسح الجلسة المحفوظة عند الضغط على زر تسجيل الخروج
document.addEventListener("click", function (e) {
  const logoutBtn = e.target.closest(
    "#logout-btn, [onclick*='logout'], .logout-btn",
  );
  if (logoutBtn) {
    localStorage.removeItem("hse_persistent_token");
    localStorage.removeItem("hse_persistent_user");
  }
});
// =================================================================
// --- الحل الجذري لفحص الـ GPS عند تسجيل الدخول (قرار السماح أو المنع من الشيت مباشرة) ---
// =================================================================
(function () {
  if (!navigator.geolocation || window._smartGpsLoginPatched) return;
  window._smartGpsLoginPatched = true;

  const nativeGetCurrentPosition =
    navigator.geolocation.getCurrentPosition.bind(navigator.geolocation);
  const nativeWatchPosition = navigator.geolocation.watchPosition.bind(
    navigator.geolocation,
  );

  // تغليف دالة الـ GPS في المتصفح:
  // تحاول جلب الـ GPS الحقيقي، ولكن لو المستخدم قافل الـ GPS أثناء الدخول لا توقف الفورم، بل تبعث علامة للسيرفر ليقرر حسب عمود Exempt_GPS!
  navigator.geolocation.getCurrentPosition = function (
    successCallback,
    errorCallback,
    options,
  ) {
    // لو المستخدم سجل دخول بالفعل وهو مستثنى، نرجع إحداثيات صفرية فوراً بدون إزعاج
    const savedUserStr =
      sessionStorage.getItem("currentUser") ||
      localStorage.getItem("hse_persistent_user");
    if (savedUserStr) {
      try {
        const u = JSON.parse(savedUserStr);
        if (
          u &&
          (u.exemptGps === true || String(u.exemptGps).toUpperCase() === "TRUE")
        ) {
          if (typeof successCallback === "function") {
            successCallback({
              coords: {
                latitude: 0,
                longitude: 0,
                accuracy: 0,
                gpsBlocked: true,
              },
              timestamp: Date.now(),
            });
          }
          return;
        }
      } catch (e) {}
    }

    // محاولة جلب الـ GPS الحقيقي بمهلة سريعة (4 ثوانٍ)
    nativeGetCurrentPosition(
      function (pos) {
        if (typeof successCallback === "function") successCallback(pos);
      },
      function (err) {
        // إذا كان الـ GPS مغلقاً أو مرفوضاً:
        // نمرر إحداثيات (0, 0) حتى يصل طلب checkLogin إلى السيرفر، والسيرفر هو من يفحص عمود Exempt_GPS في الشيت!
        if (typeof successCallback === "function") {
          successCallback({
            coords: {
              latitude: 0,
              longitude: 0,
              accuracy: 0,
              gpsBlocked: true,
            },
            timestamp: Date.now(),
          });
        } else if (typeof errorCallback === "function") {
          errorCallback(err);
        }
      },
      options || { timeout: 4000, maximumAge: 60000 },
    );
  };

  navigator.geolocation.watchPosition = function (
    successCallback,
    errorCallback,
    options,
  ) {
    return nativeWatchPosition(
      function (pos) {
        if (typeof successCallback === "function") successCallback(pos);
      },
      function () {
        // صامت في حال الإغلاق لمنع الرسائل المزعجة للمستثنيين
      },
      options,
    );
  };
})();
// صامت في حال الإغلاق لمنع الرسائل المزعجة للمستثنيين
// =================================================================
// --- حماية التقرير اليومي من تداخل تواريخ السحب الآلي (Today vs Yesterday Fix) ---
// =================================================================

(function () {
  let latestLiveStatsRequestId = 0;

  // 1. دالة العثور على عناصر التقرير اليومي في الشاشة بمرونة
  function getDailyReportElements() {
    const projEl = document.querySelector(
      "#daily-project, #dr-project, #daily-report-project, [id*='daily'][id*='proj']",
    );
    const dateEl = document.querySelector(
      "#daily-date, #dr-date, #daily-report-date, [id*='daily'][id*='date']",
    );
    // البحث عن زر حفظ التقرير اليومي
    let submitBtn = null;
    if (projEl) {
      const container = projEl.closest(
        "form, .section, .card, [id*='Daily'], [id*='daily']",
      );
      if (container) {
        submitBtn = container.querySelector(
          "button[type='submit'], button[onclick*='saveDaily'], .btn-submit-daily, button.btn-primary, button.btn-danger",
        );
      }
    }
    return { projEl, dateEl, submitBtn };
  }

  // 2. عند فتح قسم التقرير اليومي: نفرغ التاريخ ونربط اختيار المشروع بالتاريخ بالترتيب
  window.resetDailyReportDateFlow = function () {
    const { projEl, dateEl } = getDailyReportElements();
    if (!projEl || !dateEl) return;

    // إذا لم يكن المشرف قد اختار مشروعاً بعد، نفرغ التاريخ ونقفله مؤقتاً
    if (!projEl.value || projEl.value === "") {
      dateEl.value = "";
      dateEl.disabled = true;
      dateEl.title = "يرجى اختيار المشروع أولاً ثم تحديد تاريخ التقرير";
    }
  };

  // مراقبة الضغط في القائمة الجانبية لتجهيز شاشة التقرير اليومي فور فتحها
  document.addEventListener("click", function (e) {
    const navItem = e.target.closest(
      "[onclick*='showSection'], .nav-link, .sidebar-menu a, .sidebar-menu li",
    );
    if (navItem) {
      setTimeout(window.resetDailyReportDateFlow, 100);
    }
  });

  // 3. التحكم الصارم عند تغيير المشروع أو التاريخ في التقرير اليومي
  document.addEventListener(
    "change",
    function (e) {
      const { projEl, dateEl } = getDailyReportElements();
      if (!projEl || !dateEl) return;

      // أ) عندما يختار المشرف "المشروع":
      // نفرغ خانة التاريخ ونفتحها له ليختار التاريخ بنفسه، ونمنع السحب التلقائي اللحظي قبل تحديد التاريخ!
      if (e.target === projEl) {
        dateEl.disabled = false;
        if (dateEl.value !== "") {
          dateEl.value = ""; // تفريغ التاريخ لإجباره على اختيار اليوم الصحيح (اليوم أو أمس)
        }
        dateEl.focus();
        dateEl.style.border = "2px solid #c8102e";
        dateEl.style.backgroundColor = "#fff8f8";

        // إيقاف أي مستمع قديم كان يسحب الداتا بمجرد اختيار المشروع والتاريخ فاضي
        e.stopImmediatePropagation();
        return;
      }

      // ب) عندما يختار المشرف "التاريخ" (بعد اختيار المشروع):
      if (e.target === dateEl) {
        dateEl.style.border = "";
        dateEl.style.backgroundColor = "";

        if (!projEl.value) {
          alert("⚠️ يرجى اختيار المشروع أولاً!");
          dateEl.value = "";
          e.stopImmediatePropagation();
          return;
        }
      }
    },
    true,
  ); // true = يعمل في مرحلة الالتقاط المبكر (Capture Phase) قبل الأكواد القديمة!

  // 4. اعتراض طلب السحب الآلي (getDailyLiveStats) لمنع تداخل الـ 10 ثواني وقفل زر الحفظ مؤقتاً
  const prevCallApiForDaily = window.callApi;
  if (
    typeof prevCallApiForDaily === "function" &&
    !window._dailyStatsRaceGuardHooked
  ) {
    window._dailyStatsRaceGuardHooked = true;

    window.callApi = async function (action, payload) {
      if (action === "getDailyLiveStats") {
        const { projEl, dateEl, submitBtn } = getDailyReportElements();

        // لو التاريخ لسه متحددش، نمنع إرسال الطلب للسيرفر أصلاً
        if (!payload || !payload.projectName || !payload.reportDate) {
          return {
            status: "success",
            data: {
              global: { ptw: 0, hazards: 0, totalObs: 0 },
              sewedy: {
                train: { regular: 0, induction: 0 },
                obs: { ua: 0, uc: 0, env: 0, pos: 0 },
                acc: {},
              },
              contractors: { train: {}, obs: {}, acc: {} },
            },
          };
        }

        // زيادة رقم الطلب الحالي لإلغاء أي طلب قديم كان شغال في الخلفية!
        const currentReqId = ++latestLiveStatsRequestId;

        // قفل زر الحفظ مؤقتاً أثناء الـ 10 ثواني حتى لا يحفظ المشرف أرقام اليوم الخاطئ
        let origBtnText = "";
        if (submitBtn) {
          origBtnText = submitBtn.innerHTML;
          submitBtn.disabled = true;
          submitBtn.innerHTML = `<i class="fas fa-spinner fa-spin"></i> جاري سحب إحصائيات يوم (${payload.reportDate})...`;
        }

        try {
          const res = await prevCallApiForDaily(action, payload);

          // إذا قام المشرف بتغيير التاريخ أثناء التحميل، نتجاهل نتيجة الطلب القديم تماماً!
          if (currentReqId !== latestLiveStatsRequestId) {
            console.log(
              "Ignored outdated getDailyLiveStats response for:",
              payload.reportDate,
            );
            return new Promise(() => {}); // إيقاف صامت للطلب القديم الملغي
          }

          return res;
        } finally {
          // إعادة فتح زر الحفظ فقط إذا كان هذا هو آخر طلب فعلي
          if (currentReqId === latestLiveStatsRequestId && submitBtn) {
            submitBtn.disabled = false;
            if (origBtnText && !origBtnText.includes("جاري سحب")) {
              submitBtn.innerHTML = origBtnText;
            } else {
              submitBtn.innerHTML =
                '<i class="fas fa-paper-plane"></i> إرسال التقرير اليومي';
            }
          }
        }
      }

      return prevCallApiForDaily(action, payload);
    };
  }
})();
// =================================================================
// --- الحل المباشر لفلتر "الجهة الطالبة" في سجل التصاريح ---
// =================================================================

(function () {
  // 1. الإمساك المباشر بقائمة "الجهة الطالبة" وقائمة "المشروع" التي تسبقها مباشرة في الصفحة
  function getExactPermitFilterSelects() {
    const allSelects = Array.from(document.querySelectorAll("select"));

    for (let i = 0; i < allSelects.length; i++) {
      const sel = allSelects[i];

      // لو كنا عدلناها قبل كده، نعرفها من العلامة الخاصة بيها
      if (sel.dataset.isSmartRequesterFilter === "true") {
        return { projSel: allSelects[i - 1] || null, reqSel: sel };
      }

      // التعرف عليها من الخيارات الظاهرة في صورتك بالظبط ("الكل" + "المقاول" + "قسم الجودة")
      const optsText = Array.from(sel.options)
        .map((o) => o.textContent.trim())
        .join("|");
      if (
        optsText.includes("الكل") &&
        (optsText.includes("المقاول") ||
          optsText.includes("قسم الجودة") ||
          optsText.includes("قسم المخازن"))
      ) {
        // نتأكد إنها قائمة الفلتر (اللي أول خيار فيها هو "الكل") ومش فورم إضافة تصريح جديد
        if (
          sel.options[0] &&
          sel.options[0].textContent.trim().includes("الكل")
        ) {
          sel.dataset.isSmartRequesterFilter = "true";
          const projSel = allSelects[i - 1] || null; // قائمة المشروع هي الـ select اللي قبلها مباشرةً!
          return { projSel, reqSel: sel };
        }
      }
    }
    return { projSel: null, reqSel: null };
  }

  // 2. دالة التحديث الفوري لقائمة الجهة الطالبة
  window.forceUpdatePermitRequesterFilter = async function (force = false) {
    const { projSel, reqSel } = getExactPermitFilterSelects();
    if (!reqSel) return;

    const selectedProj = projSel ? projSel.value.trim() : "ALL_ACCESSIBLE";
    if (
      !force &&
      reqSel.dataset.loadedForProj === selectedProj &&
      reqSel.querySelector("optgroup")
    ) {
      return;
    }

    const prevValue = reqSel.value;

    // حفظ أقسام السويدي الموجودة في القائمة الأصلية قبل مسحها
    if (!window._savedSewedyDepts) {
      window._savedSewedyDepts = Array.from(reqSel.options)
        .map((o) => o.textContent.trim())
        .filter(
          (t) =>
            t &&
            t !== "الكل" &&
            t !== "المقاول" &&
            !t.includes("تصاريح السويدي") &&
            !t.includes("جميع المقاولين") &&
            !t.includes("مقاول:"),
        );
    }

    reqSel.dataset.loadedForProj = selectedProj;

    // جلب المقاولين: أولاً من initialData، ولو مش موجودة نجيبها بـ callApi الرسمي بتاعك
    let contractors = [];
    const isAllProj =
      !selectedProj ||
      selectedProj === "ALL_ACCESSIBLE" ||
      selectedProj === "ALL" ||
      selectedProj === "الكل";

    if (
      typeof initialData !== "undefined" &&
      initialData &&
      initialData.contractorsByProject
    ) {
      if (isAllProj) {
        contractors = initialData.allContractors || [];
      } else {
        contractors = initialData.contractorsByProject[selectedProj] || [];
      }
    } else {
      // لو الكود الجديد بتاع getInitialData لسه متعملوش Deploy، نسحبهم مباشرة من getContractorsForProject
      try {
        const qProj = isAllProj ? "ALL_ACCESSIBLE" : selectedProj;
        const res = await window.callApi("getContractorsForProject", {
          projectName: qProj,
        });
        if (res && res.status === "success" && Array.isArray(res.contractors)) {
          contractors = res.contractors;
        }
      } catch (e) {
        console.warn("Error fetching contractors:", e);
      }
    }

    // رسم القائمة الجديدة
    let html = `
            <option value="">الكل (السويدي والمقاولين)</option>
            <optgroup label="📌 فلترة مجمعة">
                <option value="ALL_ELSEWEDY">🏢 تصاريح السويدي (كل الأقسام)</option>
                <option value="ALL_CONTRACTORS">👷 جميع المقاولين (الكل)</option>
            </optgroup>
        `;

    const pTitle = isAllProj ? "كل المشاريع" : selectedProj;
    if (contractors.length > 0) {
      html += `<optgroup label="🏗️ مقاولين (${pTitle})">`;
      contractors.forEach((c) => {
        html += `<option value="SUB:${c}">👷 مقاول: ${c}</option>`;
      });
      html += `</optgroup>`;
    }

    if (window._savedSewedyDepts && window._savedSewedyDepts.length > 0) {
      html += `<optgroup label="🏢 أقسام السويدي (منفردة)">`;
      window._savedSewedyDepts.forEach((d) => {
        html += `<option value="REQ:${d}">🔹 ${d}</option>`;
      });
      html += `</optgroup>`;
    }

    reqSel.innerHTML = html;

    if (
      prevValue &&
      Array.from(reqSel.options).some((o) => o.value === prevValue)
    ) {
      reqSel.value = prevValue;
    } else {
      reqSel.value = "";
    }

    // ربط قائمة المشروع عشان كل ما تغير "أبو كبير" لمشروع تاني يحدث المقاولين فوراً
    if (projSel && !projSel.dataset.boundToReqFilter) {
      projSel.dataset.boundToReqFilter = "true";
      projSel.addEventListener("change", function () {
        window.forceUpdatePermitRequesterFilter(true);
      });
    }
  };

  // فحص مستمر كل نصف ثانية يلقط القائمة أول ما تظهر فيها "الكل | المقاول | قسم الجودة" ويحولها فوراً
  setInterval(function () {
    const { reqSel } = getExactPermitFilterSelects();
    if (reqSel && !reqSel.querySelector("optgroup")) {
      window.forceUpdatePermitRequesterFilter(true);
    }
  }, 400);
})();

// =================================================================
// --- اختيار "مُلقي المحاضرة / المدرب" بنفس نافذة وتصميم "اختيار الموظف" الأصلية للموبايل ---
// =================================================================

(function () {
  window._selectedCustomTrainer = ""; // يحفظ المدرب المختار بصيغة: "ID - Name"

  // 1. حقن حقل "مُلقي المحاضرة / المدرب" بنفس ستايل حقول اختيار الموظفين في السيستم
  window.injectTrainerSelectorField = function () {
    const topicEl = document.querySelector(
      "#training-topic, #trn-topic, select[id*='topic'], input[id*='topic']",
    );
    if (!topicEl) return;

    const formContainer = topicEl.closest(
      "form, .card, .section, div[id*='training'], div[id*='Training']",
    );
    if (!formContainer) return;

    if (document.getElementById("custom-trainer-wrapper")) return;

    const currentUsername =
      typeof currentUser !== "undefined" && currentUser?.username
        ? currentUser.username
        : "مشرف السلامة الحالي";

    const wrapper = document.createElement("div");
    wrapper.id = "custom-trainer-wrapper";
    wrapper.className = "form-group";
    wrapper.style.cssText = "margin-top: 12px; margin-bottom: 15px;";

    wrapper.innerHTML = `
            <label style="display:block; font-weight:bold; color:#2c2a29; margin-bottom:6px; font-size:0.95rem;">
                <i class="fas fa-chalkboard-teacher" style="color:#c8102e; margin-left:5px;"></i> مُلقي المحاضرة / المدرب:
            </label>
            <div style="display:flex; align-items:center; gap:8px;">
                <div id="custom-trainer-display" onclick="window.openTrainerEmployeePopup()" 
                     style="flex:1; background:#fff; padding:10px 14px; border:1px solid #ced4da; border-radius:8px; cursor:pointer; display:flex; align-items:center; justify-content:space-between; transition:0.2s;">
                    <span id="custom-trainer-text" style="font-weight:bold; color:#2c2a29; font-size:0.92rem;">
                        <i class="fas fa-user-check" style="color:#28a745; margin-left:6px;"></i> أنا (${currentUsername}) - افتراضي
                    </span>
                    <span style="color:#c8102e; font-size:0.85rem; font-weight:bold;">
                        <i class="fas fa-exchange-alt"></i> تغيير
                    </span>
                </div>
                <button type="button" id="reset-trainer-btn" onclick="window.resetCustomTrainer()" 
                        style="display:none; background:#f8f9fa; color:#c8102e; border:1px solid #c8102e; padding:10px 12px; border-radius:8px; font-weight:bold; cursor:pointer;" 
                        title="إرجاع للمدرب الافتراضي">
                    <i class="fas fa-times"></i>
                </button>
            </div>
        `;

    const topicGroup = topicEl.closest(".form-group, div") || topicEl;
    topicGroup.parentNode.insertBefore(wrapper, topicGroup.nextSibling);
  };

  // 2. إعادة المدرب للوضع الافتراضي (مشرف السلامة الحالي)
  window.resetCustomTrainer = function () {
    window._selectedCustomTrainer = "";
    const currentUsername =
      typeof currentUser !== "undefined" && currentUser?.username
        ? currentUser.username
        : "مشرف السلامة الحالي";
    const textEl = document.getElementById("custom-trainer-text");
    const displayEl = document.getElementById("custom-trainer-display");
    const resetBtn = document.getElementById("reset-trainer-btn");

    if (textEl) {
      textEl.innerHTML = `<i class="fas fa-user-check" style="color:#28a745; margin-left:6px;"></i> أنا (${currentUsername}) - افتراضي`;
    }
    if (displayEl) {
      displayEl.style.borderColor = "#ced4da";
      displayEl.style.backgroundColor = "#fff";
    }
    if (resetBtn) resetBtn.style.display = "none";
  };

  // 3. عند الضغط على الموظف داخل الـ Popup
  window.selectEmployeeAsTrainer = function (empId, empName, empProj) {
    window._selectedCustomTrainer = `${empId} - ${empName}`;

    const textEl = document.getElementById("custom-trainer-text");
    const displayEl = document.getElementById("custom-trainer-display");
    const resetBtn = document.getElementById("reset-trainer-btn");

    if (textEl) {
      textEl.innerHTML = `<i class="fas fa-user-tie" style="color:#c8102e; margin-left:6px;"></i> ${empName} <small style="color:#666; font-weight:normal;">(ID: ${empId} | ${empProj || "-"})</small>`;
    }
    if (displayEl) {
      displayEl.style.borderColor = "#c8102e";
      displayEl.style.backgroundColor = "#fff8f8";
    }
    if (resetBtn) resetBtn.style.display = "inline-block";

    const modal = document.getElementById("trainer-emp-picker-modal");
    if (modal) modal.style.display = "none";
  };

  // 4. جلب قائمة الموظفين المحملة في النظام
  async function getSystemEmployeesList() {
    if (
      typeof allEmployeesList !== "undefined" &&
      Array.isArray(allEmployeesList) &&
      allEmployeesList.length > 0
    )
      return allEmployeesList;
    if (
      typeof trainingEmployees !== "undefined" &&
      Array.isArray(trainingEmployees) &&
      trainingEmployees.length > 0
    )
      return trainingEmployees;
    if (
      typeof ppeEmployees !== "undefined" &&
      Array.isArray(ppeEmployees) &&
      ppeEmployees.length > 0
    )
      return ppeEmployees;
    if (window._cachedTrainerEmps && window._cachedTrainerEmps.length > 0)
      return window._cachedTrainerEmps;

    try {
      const res = await window.callApi("getTrainingInitData", {});
      if (res && res.status === "success" && Array.isArray(res.employees)) {
        window._cachedTrainerEmps = res.employees;
        return res.employees;
      }
    } catch (e) {}
    return [];
  }

  // 5. فتح الـ Popup المطابقة 100% لنافذة "اختيار الموظف" الأصلية والمتجاوبة مع الموبايل
  window.openTrainerEmployeePopup = async function () {
    // إزالة أي نسخة قديمة
    let oldModal = document.getElementById("trainer-emp-picker-modal");
    if (oldModal) oldModal.remove();

    const modalHtml = `
            <div id="trainer-emp-picker-modal" onclick="if(event.target===this) this.style.display='none'" 
                 style="display:flex; position:fixed; top:0; left:0; width:100%; height:100%; background:rgba(0,0,0,0.55); z-index:99999; align-items:center; justify-content:center; padding:12px; box-sizing:border-box; direction:rtl;">

                <div style="background:#fff; width:100%; max-width:460px; border-radius:16px; padding:18px 16px; box-shadow:0 10px 35px rgba(0,0,0,0.25); position:relative; display:flex; flex-direction:column; max-height:86vh; box-sizing:border-box;">

                    <!-- زر الإغلاق × في أعلى اليمين مثل النافذة الأصلية -->
                    <span onclick="document.getElementById('trainer-emp-picker-modal').style.display='none'" 
                          style="position:absolute; top:14px; right:18px; color:#c8102e; font-size:1.5rem; font-weight:bold; cursor:pointer; line-height:1; user-select:none;">
                        &times;
                    </span>

                    <!-- العنوان في المنتصف باللون الأحمر مع الأيقونة -->
                    <div style="text-align:center; color:#c8102e; font-weight:bold; font-size:1.15rem; margin-bottom:14px; padding-bottom:12px; border-bottom:1px solid #f0f0f0;">
                        <i class="fas fa-user-check" style="margin-left:6px;"></i> اختيار المدرب (مُلقي المحاضرة)
                    </div>

                    <!-- حقل البحث البيضاوي مطابق للأصلي -->
                    <div style="margin-bottom:12px;">
                        <input type="text" id="trainer-popup-search" placeholder="ابحث بالاسم أو الكود..." 
                               style="width:100%; padding:10px 16px; border:1px solid #e0e0e0; border-radius:25px; font-size:0.95rem; outline:none; box-sizing:border-box; font-family:inherit; text-align:right;" />
                    </div>

                    <!-- قائمة الموظفين (الكروت البيضاء البسيطة مع السهم على اليسار) -->
                    <div id="trainer-popup-list" style="overflow-y:auto; flex:1; padding:2px 4px; max-height:60vh;">
                        <div style="text-align:center; padding:30px; color:#888;">
                            <i class="fas fa-spinner fa-spin"></i> جاري التحميل...
                        </div>
                    </div>
                </div>
            </div>
        `;

    document.body.insertAdjacentHTML("beforeend", modalHtml);

    const searchInp = document.getElementById("trainer-popup-search");
    if (searchInp) {
      searchInp.addEventListener("input", window.renderTrainerPopupList);
      setTimeout(() => searchInp.focus(), 80);
    }

    await window.renderTrainerPopupList();
  };

  // 6. رسم الكروت بنفس تصميم الكارت الأصلي (الاسم + ID: الكود | المشروع + سهم على اليسار)
  window.renderTrainerPopupList = async function () {
    const listContainer = document.getElementById("trainer-popup-list");
    if (!listContainer) return;

    const emps = await getSystemEmployeesList();
    const searchText = (
      document.getElementById("trainer-popup-search")?.value || ""
    )
      .trim()
      .toLowerCase();

    // معرفة المشروع المختار حالياً في شاشة التدريب لترتيب موظفيه أولاً تلقائياً
    const projEl = document.querySelector(
      "#training-project, #trn-project, select[id*='training'][id*='proj'], select[id*='trn'][id*='proj']",
    );
    const selectedProj = projEl ? projEl.value.trim() : "";

    let filtered = emps.filter((e) => {
      if (!e.id && !e.name) return false;
      if (!searchText) return true;
      return (
        String(e.name || "")
          .toLowerCase()
          .includes(searchText) ||
        String(e.id || "")
          .toLowerCase()
          .includes(searchText) ||
        String(e.project || "")
          .toLowerCase()
          .includes(searchText)
      );
    });

    // ترتيب موظفي المشروع المختار في الأعلى تلقائياً
    if (selectedProj) {
      filtered.sort((a, b) => {
        const aMatch = String(a.project || "").trim() === selectedProj ? 0 : 1;
        const bMatch = String(b.project || "").trim() === selectedProj ? 0 : 1;
        return aMatch - bMatch;
      });
    }

    if (filtered.length === 0) {
      listContainer.innerHTML = `<div style="text-align:center; padding:25px; color:#888; font-size:0.9rem;">لا توجد نتائج مطابقة</div>`;
      return;
    }

    let html = "";
    filtered.slice(0, 100).forEach((emp) => {
      const safeName = String(emp.name || "").replace(/'/g, "\\'");
      const safeId = String(emp.id || "").replace(/'/g, "\\'");
      const safeProj = String(emp.project || "غير محدد").replace(/'/g, "\\'");

      html += `
                <div onclick="window.selectEmployeeAsTrainer('${safeId}', '${safeName}', '${safeProj}')" 
                     style="display:flex; align-items:center; justify-content:space-between; padding:12px 16px; margin-bottom:10px; background:#fff; border:1px solid #eaeaea; border-radius:12px; cursor:pointer; transition:all 0.15s ease;"
                     onmouseover="this.style.borderColor='#c8102e'; this.style.backgroundColor='#fffcfc';" 
                     onmouseout="this.style.borderColor='#eaeaea'; this.style.backgroundColor='#fff';">

                    <div style="text-align:right;">
                        <div style="font-weight:bold; color:#111; font-size:0.98rem; margin-bottom:4px;">
                            ${emp.name}
                        </div>
                        <div style="font-size:0.82rem; color:#666;">
                            ID: ${emp.id} | ${emp.project || "-"}
                        </div>
                    </div>

                    <div style="color:#aaa; font-size:0.95rem; padding-right:8px;">
                        <i class="fas fa-chevron-left"></i>
                    </div>
                </div>
            `;
    });

    listContainer.innerHTML = html;
  };

  // 7. إرسال المدرب المختار تلقائياً مع حفظ جلسة التدريب
  const origCallApiForTrainer = window.callApi;
  if (
    typeof origCallApiForTrainer === "function" &&
    !window._trainerPopupHooked
  ) {
    window._trainerPopupHooked = true;

    window.callApi = async function (action, payload) {
      if (action === "saveTrainingSession" && payload && payload.sessionData) {
        if (window._selectedCustomTrainer) {
          payload.sessionData.customTrainer = window._selectedCustomTrainer;
        }
      }
      const res = await origCallApiForTrainer(action, payload);

      if (action === "saveTrainingSession" && res && res.status === "success") {
        window.resetCustomTrainer();
      }

      if (
        (action === "getTrainingInitData" ||
          action === "getInventoryInitData") &&
        res &&
        res.status === "success" &&
        Array.isArray(res.employees)
      ) {
        window._cachedTrainerEmps = res.employees;
      }

      return res;
    };
  }

  // إظهار حقل المدرب تلقائياً عند فتح شاشة التدريب
  setInterval(function () {
    const topicEl = document.querySelector(
      "#training-topic, #trn-topic, select[id*='topic']",
    );
    if (topicEl && (topicEl.offsetWidth || topicEl.offsetHeight)) {
      if (!document.getElementById("custom-trainer-wrapper")) {
        window.injectTrainerSelectorField();
      }
    }
  }, 500);
})();

// =================================================================
// --- تحويل "مهندس الموقع" وإضافة "المشرف المتابع للتصريح" بالـ Popup الذكية (مضبوط على savePermit) ---
// =================================================================

(function () {
  window._permitSelectedEngineer = "";
  window._permitSelectedSupervisor = "";
  window._permitPopupMode = "ENGINEER"; // "ENGINEER" أو "SUPERVISOR"

  // 1. فلترة المسميات الوظيفية الخاصة بـ (مهندس موقع / مدير موقع / مدير مشروع)
  function isEngineerOrManagerRole(jobTitle) {
    const j = String(jobTitle || "")
      .toLowerCase()
      .trim();
    if (!j) return false;
    const keywords = [
      "engineer",
      "manager",
      "head",
      "director",
      "section",
      "lead",
      "chief",
      "مهندس",
      "مدير",
      "رئيس",
      "قائد",
      "استشاري",
      "site eng",
      "project",
    ];
    const exclude = [
      "driver",
      "سائق",
      "عامل",
      "worker",
      "store",
      "مخزن",
      "فني",
      "technician",
      "electrician",
      "كهربائي",
    ];
    if (exclude.some((ex) => j.includes(ex))) return false;
    return keywords.some((k) => j.includes(k));
  }

  // 2. العثور على حقل "مهندس الموقع" في شاشة إصدار التصريح
  function findSiteEngineerInput() {
    // أ) البحث المباشر بالـ IDs الشائعة
    let inp = document.querySelector(
      "#site-engineer, #siteEngineer, #permit-site-engineer, #eng-name, input[name='siteEngineer']",
    );
    if (inp) return inp;

    // ب) البحث عن طريق الـ Label الذي يdوm على كلمة "مهندس  لموقع"
    const labels = Array.from(document.querySelectorAll("label"));
    for (let lbl of labels) {
      if ((lbl.textContent || "").includes("مهندس الموقع")) {
        const group = lbl.closest(".form-group, div");
        if (group) {
          const foundInp =
            group.querySelector("input:not([type='hidden'])") ||
            group.querySelector("input");
          if (foundInp) return foundInp;
        }
      }
    }
    return null;
  }

  // 3. حقن وتجهيز خانتي "مهندس الموقع" و "المشرف المتابع للتصريح"
  window.setupPermitEngineerAndSupervisorFields = function () {
    const siteEngInput = findSiteEngineerInput();
    if (!siteEngInput) return;

    if (siteEngInput.dataset.popupUpgraded === "true") return;
    siteEngInput.dataset.popupUpgraded = "true";

    // إخفاء حقل الكتابة اليدوية الأصلي مع إبقائه ليأخذ القيمة تلقائياً
    siteEngInput.style.display = "none";

    const engGroup =
      siteEngInput.closest(".form-group, div") || siteEngInput.parentElement;

    // أ) واجهة اختيار "مهندس الموقع" بالـ Popup
    const engPickerUI = document.createElement("div");
    engPickerUI.id = "permit-eng-picker-ui";
    engPickerUI.style.cssText =
      "display:flex; align-items:center; gap:8px; margin-top:4px;";
    engPickerUI.innerHTML = `
            <div id="permit-eng-display" onclick="window.openPermitStaffPopup('ENGINEER')" 
                 style="flex:1; background:#fff; padding:10px 14px; border:1px solid #ced4da; border-radius:8px; cursor:pointer; display:flex; align-items:center; justify-content:space-between; transition:0.2s;">
                <span id="permit-eng-text" style="color:#777; font-size:0.92rem;">
                    <i class="fas fa-hard-hat" style="color:#c8102e; margin-left:6px;"></i> اضغط لاختيار مهندس الموقع / مدير المشروع...
                </span>
                <span style="color:#c8102e; font-size:0.85rem; font-weight:bold;">
                    <i class="fas fa-search"></i> اختيار
                </span>
            </div>
            <button type="button" id="clear-permit-eng-btn" onclick="window.clearPermitStaffSelection('ENGINEER')" 
                    style="display:none; background:#f8f9fa; color:#c8102e; border:1px solid #c8102e; padding:10px 12px; border-radius:8px; cursor:pointer;" title="مسح">
                <i class="fas fa-times"></i>
            </button>
        `;
    engGroup.appendChild(engPickerUI);

    // ب) إضافة خانة "المشرف المتابع للتصريح" تحتها مباشرةً
    if (!document.getElementById("permit-supervisor-group")) {
      const supGroup = document.createElement("div");
      supGroup.id = "permit-supervisor-group";
      supGroup.className = engGroup.className || "form-group";
      supGroup.style.cssText = "margin-top:12px; margin-bottom:12px;";

      supGroup.innerHTML = `
                <label style="display:block; font-weight:bold; color:#2c2a29; margin-bottom:6px; font-size:0.95rem;">
                    المشرف المتابع للتصريح (مسؤول التنفيذ ومحاضرة الـ TBT):
                </label>
                <input type="hidden" id="permitSupervisorInput" value="" />
                <div style="display:flex; align-items:center; gap:8px;">
                    <div id="permit-sup-display" onclick="window.openPermitStaffPopup('SUPERVISOR')" 
                         style="flex:1; background:#fff; padding:10px 14px; border:1px solid #ced4da; border-radius:8px; cursor:pointer; display:flex; align-items:center; justify-content:space-between; transition:0.2s;">
                        <span id="permit-sup-text" style="color:#777; font-size:0.92rem;">
                            <i class="fas fa-user-shield" style="color:#c8102e; margin-left:6px;"></i> اضغط لاختيار المشرف المتابع للتصريح...
                        </span>
                        <span style="color:#c8102e; font-size:0.85rem; font-weight:bold;">
                            <i class="fas fa-search"></i> اختيار
                        </span>
                    </div>
                    <button type="button" id="clear-permit-sup-btn" onclick="window.clearPermitStaffSelection('SUPERVISOR')" 
                            style="display:none; background:#f8f9fa; color:#c8102e; border:1px solid #c8102e; padding:10px 12px; border-radius:8px; cursor:pointer;" title="مسح">
                        <i class="fas fa-times"></i>
                    </button>
                </div>
            `;

      engGroup.parentNode.insertBefore(supGroup, engGroup.nextSibling);
    }
  };

  // 4. مسح الاختيار
  window.clearPermitStaffSelection = function (mode) {
    if (mode === "ENGINEER") {
      window._permitSelectedEngineer = "";
      const origInput = findSiteEngineerInput();
      if (origInput) origInput.value = "";
      const txt = document.getElementById("permit-eng-text");
      const disp = document.getElementById("permit-eng-display");
      const btn = document.getElementById("clear-permit-eng-btn");
      if (txt) {
        txt.innerHTML = `<i class="fas fa-hard-hat" style="color:#c8102e; margin-left:6px;"></i> اضغط لاختيار مهندس الموقع / مدير المشروع...`;
        txt.style.color = "#777";
        txt.style.fontWeight = "normal";
      }
      if (disp) {
        disp.style.borderColor = "#ced4da";
        disp.style.backgroundColor = "#fff";
      }
      if (btn) btn.style.display = "none";
    } else {
      window._permitSelectedSupervisor = "";
      const supInp = document.getElementById("permitSupervisorInput");
      if (supInp) supInp.value = "";
      const txt = document.getElementById("permit-sup-text");
      const disp = document.getElementById("permit-sup-display");
      const btn = document.getElementById("clear-permit-sup-btn");
      if (txt) {
        txt.innerHTML = `<i class="fas fa-user-shield" style="color:#c8102e; margin-left:6px;"></i> اضغط لاختيار المشرف المتابع للتصريح...`;
        txt.style.color = "#777";
        txt.style.fontWeight = "normal";
      }
      if (disp) {
        disp.style.borderColor = "#ced4da";
        disp.style.backgroundColor = "#fff";
      }
      if (btn) btn.style.display = "none";
    }
  };

  // 5. اختيار الموظف من داخل الـ Popup
  window.selectPermitStaffMember = function (empId, empName, empProj, empJob) {
    const formattedValue = `${empId} - ${empName}`;

    if (window._permitPopupMode === "ENGINEER") {
      window._permitSelectedEngineer = formattedValue;
      const origInput = findSiteEngineerInput();
      if (origInput) {
        origInput.value = formattedValue;
        origInput.dispatchEvent(new Event("input", { bubbles: true }));
        origInput.dispatchEvent(new Event("change", { bubbles: true }));
      }

      const txt = document.getElementById("permit-eng-text");
      const disp = document.getElementById("permit-eng-display");
      const btn = document.getElementById("clear-permit-eng-btn");

      if (txt) {
        txt.innerHTML = `<i class="fas fa-user-tie" style="color:#c8102e; margin-left:6px;"></i> ${empName} <small style="color:#666; font-weight:normal;">(ID: ${empId} | ${empJob || "مهندس"})</small>`;
        txt.style.color = "#111";
        txt.style.fontWeight = "bold";
      }
      if (disp) {
        disp.style.borderColor = "#c8102e";
        disp.style.backgroundColor = "#fff8f8";
      }
      if (btn) btn.style.display = "inline-block";
    } else {
      window._permitSelectedSupervisor = formattedValue;
      const supInp = document.getElementById("permitSupervisorInput");
      if (supInp) supInp.value = formattedValue;

      const txt = document.getElementById("permit-sup-text");
      const disp = document.getElementById("permit-sup-display");
      const btn = document.getElementById("clear-permit-sup-btn");

      if (txt) {
        txt.innerHTML = `<i class="fas fa-user-check" style="color:#c8102e; margin-left:6px;"></i> ${empName} <small style="color:#666; font-weight:normal;">(ID: ${empId} | ${empProj || "-"})</small>`;
        txt.style.color = "#111";
        txt.style.fontWeight = "bold";
      }
      if (disp) {
        disp.style.borderColor = "#c8102e";
        disp.style.backgroundColor = "#fff8f8";
      }
      if (btn) btn.style.display = "inline-block";
    }

    const modal = document.getElementById("permit-staff-picker-modal");
    if (modal) modal.style.display = "none";
  };

  // 6. جلب الموظفين (من الذاكرة أو من السيرفر مرة واحدة)
  async function getEmployeesForPermitPopup() {
    if (
      typeof allEmployeesList !== "undefined" &&
      Array.isArray(allEmployeesList) &&
      allEmployeesList.length > 0
    )
      return allEmployeesList;
    if (
      typeof trainingEmployees !== "undefined" &&
      Array.isArray(trainingEmployees) &&
      trainingEmployees.length > 0
    )
      return trainingEmployees;
    if (
      typeof ppeEmployees !== "undefined" &&
      Array.isArray(ppeEmployees) &&
      ppeEmployees.length > 0
    )
      return ppeEmployees;
    if (window._cachedTrainerEmps && window._cachedTrainerEmps.length > 0)
      return window._cachedTrainerEmps;

    try {
      const res = await window.callApi("getInventoryInitData", {});
      if (res && res.status === "success" && Array.isArray(res.employees)) {
        window._cachedTrainerEmps = res.employees;
        return res.employees;
      }
    } catch (e) {}
    return [];
  }

  // 7. فتح الـ Popup المطابقة لتصميم الموبايل
  window.openPermitStaffPopup = async function (mode) {
    window._permitPopupMode = mode || "ENGINEER";

    let oldModal = document.getElementById("permit-staff-picker-modal");
    if (oldModal) oldModal.remove();

    const titleText =
      window._permitPopupMode === "ENGINEER"
        ? "اختيار مهندس الموقع / مدير المشروع"
        : "اختيار المشرف المتابع للتصريح";

    const modalHtml = `
            <div id="permit-staff-picker-modal" onclick="if(event.target===this) this.style.display='none'" 
                 style="display:flex; position:fixed; top:0; left:0; width:100%; height:100%; background:rgba(0,0,0,0.55); z-index:99999; align-items:center; justify-content:center; padding:12px; box-sizing:border-box; direction:rtl;">

                <div style="background:#fff; width:100%; max-width:460px; border-radius:16px; padding:18px 16px; box-shadow:0 10px 35px rgba(0,0,0,0.25); position:relative; display:flex; flex-direction:column; max-height:86vh; box-sizing:border-box;">

                    <span onclick="document.getElementById('permit-staff-picker-modal').style.display='none'" 
                          style="position:absolute; top:14px; right:18px; color:#c8102e; font-size:1.5rem; font-weight:bold; cursor:pointer; line-height:1; user-select:none;">
                        &times;
                    </span>

                    <div style="text-align:center; color:#c8102e; font-weight:bold; font-size:1.12rem; margin-bottom:14px; padding-bottom:12px; border-bottom:1px solid #f0f0f0;">
                        <i class="fas fa-user-check" style="margin-left:6px;"></i> ${titleText}
                    </div>

                    <div style="margin-bottom:12px;">
                        <input type="text" id="permit-staff-search" placeholder="ابحث بالاسم أو الكود أو المشروع..." 
                               style="width:100%; padding:10px 16px; border:1px solid #e0e0e0; border-radius:25px; font-size:0.95rem; outline:none; box-sizing:border-box; font-family:inherit; text-align:right;" />
                    </div>

                    <div id="permit-staff-list" style="overflow-y:auto; flex:1; padding:2px 4px; max-height:60vh;">
                        <div style="text-align:center; padding:30px; color:#888;">
                            <i class="fas fa-spinner fa-spin"></i> جاري التحميل...
                        </div>
                    </div>
                </div>
            </div>
        `;

    document.body.insertAdjacentHTML("beforeend", modalHtml);

    const searchInp = document.getElementById("permit-staff-search");
    if (searchInp) {
      searchInp.addEventListener("input", window.renderPermitStaffPopupList);
      setTimeout(() => searchInp.focus(), 80);
    }

    await window.renderPermitStaffPopupList();
  };

  // 8. رسم القائمة داخل الـ Popup مع ترتيب المشروع المختار في الأعلى
  window.renderPermitStaffPopupList = async function () {
    const listContainer = document.getElementById("permit-staff-list");
    if (!listContainer) return;

    const emps = await getEmployeesForPermitPopup();
    const searchText = (
      document.getElementById("permit-staff-search")?.value || ""
    )
      .trim()
      .toLowerCase();

    // معرفة المشروع المختار حالياً في فورم التصريح الجديد
    const siteEngInput = findSiteEngineerInput();
    const formBox = siteEngInput
      ? siteEngInput.closest("form, .card, .section, div")
      : document;
    const projEl =
      formBox.querySelector(
        "select[id*='proj'], select[name*='proj'], #project-name, #projectName",
      ) || document.querySelector("#project-name, #projectName");
    const selectedProj = projEl ? projEl.value.trim() : "";

    let filtered = emps.filter((e) => {
      if (!e.id && !e.name) return false;

      if (window._permitPopupMode === "ENGINEER") {
        if (!isEngineerOrManagerRole(e.jobTitle)) return false;
      }

      if (!searchText) return true;
      return (
        String(e.name || "")
          .toLowerCase()
          .includes(searchText) ||
        String(e.id || "")
          .toLowerCase()
          .includes(searchText) ||
        String(e.project || "")
          .toLowerCase()
          .includes(searchText) ||
        String(e.jobTitle || "")
          .toLowerCase()
          .includes(searchText)
      );
    });

    if (
      filtered.length === 0 &&
      window._permitPopupMode === "ENGINEER" &&
      !searchText
    ) {
      filtered = emps.filter((e) => e.id || e.name);
    }

    // وضع موظفي المشروع المختار في الأعلى، وتحتهم باقي المشروعات
    if (selectedProj) {
      filtered.sort((a, b) => {
        const aMatch = String(a.project || "").trim() === selectedProj ? 0 : 1;
        const bMatch = String(b.project || "").trim() === selectedProj ? 0 : 1;
        return aMatch - bMatch;
      });
    }

    if (filtered.length === 0) {
      listContainer.innerHTML = `<div style="text-align:center; padding:25px; color:#888; font-size:0.9rem;">لا توجد نتائج مطابقة</div>`;
      return;
    }

    let html = "";
    filtered.slice(0, 120).forEach((emp) => {
      const safeName = String(emp.name || "").replace(/'/g, "\\'");
      const safeId = String(emp.id || "").replace(/'/g, "\\'");
      const safeProj = String(emp.project || "غير محدد").replace(/'/g, "\\'");
      const safeJob = String(emp.jobTitle || "").replace(/'/g, "\\'");
      const isCurrentProj = selectedProj && safeProj === selectedProj;

      html += `
                <div onclick="window.selectPermitStaffMember('${safeId}', '${safeName}', '${safeProj}', '${safeJob}')" 
                     style="display:flex; align-items:center; justify-content:space-between; padding:12px 16px; margin-bottom:10px; background:${isCurrentProj ? "#fffdfd" : "#fff"}; border:1px solid ${isCurrentProj ? "#f5c2c7" : "#eaeaea"}; border-radius:12px; cursor:pointer; transition:all 0.15s ease;"
                     onmouseover="this.style.borderColor='#c8102e'; this.style.backgroundColor='#fffcfc';" 
                     onmouseout="this.style.borderColor='${isCurrentProj ? "#f5c2c7" : "#eaeaea"}'; this.style.backgroundColor='${isCurrentProj ? "#fffdfd" : "#fff"}';">

                    <div style="text-align:right;">
                        <div style="font-weight:bold; color:#111; font-size:0.98rem; margin-bottom:4px;">
                            ${emp.name}
                        </div>
                        <div style="font-size:0.82rem; color:#666;">
                            ID: ${emp.id} | ${emp.project || "-"} ${emp.jobTitle ? `(${emp.jobTitle})` : ""}
                        </div>
                    </div>

                    <div style="color:#aaa; font-size:0.95rem; padding-right:8px;">
                        <i class="fas fa-chevron-left"></i>
                    </div>
                </div>
            `;
    });

    listContainer.innerHTML = html;
  };

  // 9. اعتراض إرسال savePermit لإرفاق مهندس الموقع والمشرف المتابع داخل payload.permitObject
  const origCallApiForPermit = window.callApi;
  if (typeof origCallApiForPermit === "function" && !window._permitSaveHooked) {
    window._permitSaveHooked = true;

    window.callApi = async function (action, payload) {
      if (action === "savePermit" && payload && payload.permitObject) {
        if (window._permitSelectedEngineer) {
          payload.permitObject.siteEngineer = window._permitSelectedEngineer;
        }
        if (window._permitSelectedSupervisor) {
          payload.permitObject.permitSupervisor =
            window._permitSelectedSupervisor;
        }
      }

      const res = await origCallApiForPermit(action, payload);

      if (action === "savePermit" && res && res.status === "success") {
        window.clearPermitStaffSelection("ENGINEER");
        window.clearPermitStaffSelection("SUPERVISOR");
      }

      return res;
    };
  }

  // مراقب خفيف يجهز الحقول فور فتح شاشة "تصريح جديد"
  setInterval(function () {
    const siteEngInput = findSiteEngineerInput();
    if (siteEngInput && siteEngInput.dataset.popupUpgraded !== "true") {
      window.setupPermitEngineerAndSupervisorFields();
    }
  }, 500);
})();
// =================================================================
// --- وحدة اجتماعات السلامة (HSE Meetings Module - Native HTML Version) ---
// =================================================================

(function () {
  let mtgAttendeesCart = [];
  let mtgItemsCart = [];
  let mtgContractorWorkers = [];
  let mtgEmpModalMode = "ATTENDEE"; // "ATTENDEE" أو "ASSIGNEE"
  let loadedMeetingsList = [];

  // 1. تهيئة صفحة تسجيل اجتماع جديد
  window.initNewMeetingPage = async function () {
    const now = new Date();
    const dateEl = document.getElementById("mtg-date");
    const timeEl = document.getElementById("mtg-time");
    const issuerEl = document.getElementById("mtg-issuer");

    if (dateEl) dateEl.value = now.toLocaleDateString("en-CA");
    if (timeEl) {
      const hh = String(now.getHours()).padStart(2, "0");
      const mm = String(now.getMinutes()).padStart(2, "0");
      timeEl.value = `${hh}:${mm}`;
    }
    if (issuerEl && typeof currentUser !== "undefined" && currentUser) {
      issuerEl.value = currentUser.username;
    }

    try {
      const r = await window.callApi("getTrainingInitData", {
        userInfo: currentUser,
      });
      if (r && r.status === "success") {
        window.ppeEmployees = r.employees || [];
        const userProj = String(currentUser?.projects || "").trim();
        const accProj =
          userProj === "ALL"
            ? r.projects
            : (r.projects || []).filter((p) => userProj.includes(p));

        window.fillSelect(document.getElementById("mtg-project"), accProj);
        const contComp = document.getElementById("mtg-cont-company");
        if (contComp) {
          contComp.innerHTML =
            '<option value="">-- اختر المشروع أولاً --</option>';
        }
      }
    } catch (e) {
      console.error("Error initNewMeetingPage:", e);
    }

    mtgAttendeesCart = [];
    mtgItemsCart = [];
    window.renderMtgAttendeesCart();
    window.renderMtgItemsCart();
    window.toggleMtgAttendeeType();
    window.toggleMtgItemTypeFields();
  };

  // 2. عند تغيير المشروع -> جلب مقاولي المشروع وتصفير حقول الاختيار
  window.handleMtgProjectChange = async function () {
    const proj = document.getElementById("mtg-project")?.value || "";
    const contSelect = document.getElementById("mtg-cont-company");

    if (document.getElementById("mtg-emp-name-display"))
      document.getElementById("mtg-emp-name-display").value = "";
    if (document.getElementById("mtg-emp-id-hidden"))
      document.getElementById("mtg-emp-id-hidden").value = "";
    if (document.getElementById("mtg-cont-name"))
      document.getElementById("mtg-cont-name").value = "";
    if (document.getElementById("mtg-cont-nid"))
      document.getElementById("mtg-cont-nid").value = "";

    if (!proj || !contSelect) {
      if (contSelect)
        contSelect.innerHTML =
          '<option value="">-- اختر المشروع أولاً --</option>';
      return;
    }

    contSelect.innerHTML = "<option>جاري تحميل مقاولي المشروع...</option>";
    try {
      const r = await window.callApi("getContractorsForProject", {
        projectName: proj,
      });
      if (r && r.status === "success") {
        window.fillSelect(contSelect, r.contractors);
      } else {
        contSelect.innerHTML = '<option value="">لا يوجد مقاولين</option>';
      }
    } catch (e) {
      contSelect.innerHTML = '<option value="">خطأ في التحميل</option>';
    }
  };

  // 3. التبديل بين موظف السويدي ومقاول
  window.toggleMtgAttendeeType = function () {
    const type = document.getElementById("mtg-attendee-type")?.value || "موظف";
    const isEmp = type === "موظف";
    const empGrp = document.getElementById("mtg-emp-group");
    const contGrp = document.getElementById("mtg-cont-group");
    if (empGrp) empGrp.style.display = isEmp ? "block" : "none";
    if (contGrp) contGrp.style.display = isEmp ? "none" : "block";
  };

  // 4. بوب أب اختيار موظف السويدي (للحضور أو كمسؤول عن تنفيذ بند)
  window.openMtgEmpSelector = function (mode = "ATTENDEE") {
    mtgEmpModalMode = mode;
    const proj = document.getElementById("mtg-project")?.value || "";
    const showAll =
      mode === "ASSIGNEE" ||
      document.getElementById("mtg-show-all-emp")?.checked;

    if (!window.ppeEmployees || window.ppeEmployees.length === 0) {
      alert("جاري تحميل بيانات الموظفين، يرجى الانتظار ثانية...");
      return;
    }

    if (!proj && !showAll) {
      alert(
        "الرجاء اختيار المشروع أولاً أو تفعيل خيار 'عرض موظفي باقي المشاريع'",
      );
      return;
    }

    const titleEl = document.getElementById("mtg-emp-modal-title");
    if (titleEl) {
      titleEl.innerHTML =
        mode === "ASSIGNEE"
          ? '<i class="fas fa-user-tag"></i> اختيار المسؤول عن تنفيذ البند'
          : '<i class="fas fa-user-check"></i> اختيار الموظف الحاضر';
    }

    document.getElementById("mtg-emp-modal").style.display = "flex";
    document.getElementById("mtg-emp-search-box").value = "";

    let list = showAll
      ? [...window.ppeEmployees]
      : window.ppeEmployees.filter((e) => e.project === proj);

    // ترتيب موظفي المشروع المختار أولاً في حالة عرض الكل
    if (proj && showAll) {
      list.sort((a, b) =>
        a.project === proj ? -1 : b.project === proj ? 1 : 0,
      );
    }

    renderMtgEmployeesInModal(list);
  };

  window.closeMtgEmpSelector = function () {
    document.getElementById("mtg-emp-modal").style.display = "none";
  };

  function renderMtgEmployeesInModal(list) {
    const container = document.getElementById("mtg-emp-list-container");
    if (!container) return;
    if (!list || list.length === 0) {
      container.innerHTML =
        '<p style="text-align:center; padding:20px; color:#999;">لا يوجد موظفين مطابقين للبحث</p>';
      return;
    }

    container.innerHTML = list
      .map((e) => {
        const safeName = String(e.name || "").replace(/'/g, "\\'");
        const safeId = String(e.id || "").replace(/'/g, "\\'");
        const safeJob = String(e.jobTitle || "موظف").replace(/'/g, "\\'");
        return `
          <div class="ppe-cart-item" style="cursor:pointer; margin-bottom:8px;" onclick="window.selectMtgEmployee('${safeId}', '${safeName}', '${safeJob}')">
            <div style="text-align:right;">
              <span style="display:block; font-weight:700;">${e.name}</span>
              <small style="color:#666;">ID: ${e.id} | ${e.project || "-"} (${e.jobTitle || "موظف"})</small>
            </div>
            <i class="fas fa-chevron-left" style="color:#ccc;"></i>
          </div>
        `;
      })
      .join("");
  }

  window.filterMtgEmpList = function () {
    const query = (
      document.getElementById("mtg-emp-search-box")?.value || ""
    ).toLowerCase();
    const proj = document.getElementById("mtg-project")?.value || "";
    const showAll =
      mtgEmpModalMode === "ASSIGNEE" ||
      document.getElementById("mtg-show-all-emp")?.checked;

    const baseList = showAll
      ? window.ppeEmployees || []
      : (window.ppeEmployees || []).filter((e) => e.project === proj);

    const filtered = baseList.filter(
      (e) =>
        String(e.name || "")
          .toLowerCase()
          .includes(query) || String(e.id || "").includes(query),
    );
    renderMtgEmployeesInModal(filtered);
  };

  window.selectMtgEmployee = function (id, name, jobTitle) {
    if (mtgEmpModalMode === "ASSIGNEE") {
      const assignInp = document.getElementById("mtg-item-assign");
      if (assignInp) assignInp.value = `${id} - ${name}`; // حفظ الكود والاسم معاً لربطه بحساب الموظف
    } else {
      document.getElementById("mtg-emp-name-display").value = name;
      document.getElementById("mtg-emp-id-hidden").value = id;
      document.getElementById("mtg-emp-job-hidden").value = jobTitle || "موظف";
    }
    window.closeMtgEmpSelector();
  };

  // 5. بوب أب اختيار عمال المقاول في الاجتماع (مطابق للتدريب)
  window.loadMtgContractorWorkers = async function () {
    const contractorName = document.getElementById("mtg-cont-company")?.value;
    document.getElementById("mtg-cont-name").value = "";
    document.getElementById("mtg-cont-nid").value = "";
    if (!contractorName) {
      mtgContractorWorkers = [];
      return;
    }
    try {
      const res = await window.callApi("getContractorWorkers", {
        contractorName,
      });
      if (res && res.status === "success") {
        mtgContractorWorkers = res.workers || [];
      }
    } catch (e) {
      console.error(e);
    }
  };

  window.openMtgWorkerSelector = function () {
    const contractorName = document.getElementById("mtg-cont-company")?.value;
    if (!contractorName) {
      alert("الرجاء اختيار شركة المقاول أولاً");
      return;
    }
    document.getElementById("mtg-worker-modal").style.display = "flex";
    document.getElementById("mtg-worker-search-box").value = "";
    document.getElementById("mtg-worker-search-box").focus();
    renderMtgWorkersInModal(mtgContractorWorkers);
  };

  window.closeMtgWorkerSelector = function () {
    document.getElementById("mtg-worker-modal").style.display = "none";
  };

  function renderMtgWorkersInModal(workers) {
    const container = document.getElementById("mtg-worker-list-container");
    if (!container) return;
    if (!workers || workers.length === 0) {
      container.innerHTML =
        '<p style="text-align:center; padding:20px; color:#999;">لا يوجد أفراد مسجلون لهذه الشركة، اضغط الزر بالأسفل لإضافة اسم جديد</p>';
      return;
    }
    container.innerHTML = workers
      .map((w) => {
        const safeName = String(w.name || "").replace(/'/g, "\\'");
        const safeId = String(w.id || "").replace(/'/g, "\\'");
        return `
          <div class="ppe-cart-item" style="cursor:pointer; margin-bottom:5px;" onclick="window.selectMtgWorker('${safeId}', '${safeName}')">
            <div style="text-align:right;">
              <span style="display:block; font-weight:700;">${w.name}</span>
              <small style="color:#666;">ID: ${w.id}</small>
            </div>
            <i class="fas fa-chevron-left" style="color:#ccc;"></i>
          </div>
        `;
      })
      .join("");
  }

  window.filterMtgWorkerList = function () {
    const query = (
      document.getElementById("mtg-worker-search-box")?.value || ""
    ).toLowerCase();
    const filtered = mtgContractorWorkers.filter(
      (w) =>
        String(w.name || "")
          .toLowerCase()
          .includes(query) || String(w.id || "").includes(query),
    );
    renderMtgWorkersInModal(filtered);
  };

  window.selectMtgWorker = function (id, name) {
    const nameInp = document.getElementById("mtg-cont-name");
    const nidInp = document.getElementById("mtg-cont-nid");
    if (nameInp) {
      nameInp.value = name;
      nameInp.readOnly = true;
    }
    if (nidInp) {
      nidInp.value = id;
      nidInp.readOnly = true;
      nidInp.style.backgroundColor = "#f0f0f0";
    }
    window.closeMtgWorkerSelector();
  };

  window.addNewMtgWorkerManually = function () {
    const query = document.getElementById("mtg-worker-search-box")?.value || "";
    const nameInp = document.getElementById("mtg-cont-name");
    const nidInp = document.getElementById("mtg-cont-nid");
    if (nameInp) {
      nameInp.value = query;
      nameInp.readOnly = false;
      nameInp.placeholder = "اكتب اسم ممثل المقاول رباعي...";
    }
    if (nidInp) {
      nidInp.value = "";
      nidInp.readOnly = false;
      nidInp.style.backgroundColor = "#fff";
      nidInp.focus();
    }
    window.closeMtgWorkerSelector();
  };

  // 6. إضافة حاضر لقائمة الحضور
  window.addMtgParticipant = async function () {
    const type = document.getElementById("mtg-attendee-type")?.value || "موظف";
    const msgEl = document.getElementById("mtg-att-msg");
    const btn = document.getElementById("mtg-add-att-btn");
    let att = { type };

    if (type === "موظف") {
      const empName = document.getElementById("mtg-emp-name-display")?.value;
      const empId = document.getElementById("mtg-emp-id-hidden")?.value;
      const empJob = document.getElementById("mtg-emp-job-hidden")?.value;
      if (!empName || !empId) {
        alert("الرجاء اختيار الموظف من القائمة أولاً");
        return;
      }
      att.id = empId;
      att.name = empName;
      att.company = "السويدي";
      att.title = empJob || "موظف";
    } else {
      const nid = (document.getElementById("mtg-cont-nid")?.value || "").trim();
      const name = (
        document.getElementById("mtg-cont-name")?.value || ""
      ).trim();
      const comp = document.getElementById("mtg-cont-company")?.value || "";
      const title = (
        document.getElementById("mtg-cont-title")?.value || "ممثل المقاول"
      ).trim();

      if (!nid || !name || !comp) {
        window.showMessage(
          msgEl,
          "يرجى استكمال بيانات المقاول (الشركة، الرقم القومي، والاسم)",
          false,
        );
        return;
      }

      att.id = nid;
      att.name = name;
      att.company = comp;
      att.title = title;
      att.isNew = true;
    }

    if (mtgAttendeesCart.some((x) => String(x.id) === String(att.id))) {
      window.showMessage(
        msgEl,
        "هذا المشارك مضاف بالفعل في قائمة الحضور!",
        false,
      );
      return;
    }

    mtgAttendeesCart.push(att);
    window.renderMtgAttendeesCart();

    if (type === "موظف") {
      document.getElementById("mtg-emp-name-display").value = "";
      document.getElementById("mtg-emp-id-hidden").value = "";
    } else {
      document.getElementById("mtg-cont-nid").value = "";
      document.getElementById("mtg-cont-name").value = "";
      document.getElementById("mtg-cont-name").readOnly = true;
    }
  };

  window.renderMtgAttendeesCart = function () {
    const countEl = document.getElementById("mtg-att-count");
    const container = document.getElementById("mtg-att-list-container");
    if (countEl) countEl.textContent = mtgAttendeesCart.length;
    if (!container) return;

    if (mtgAttendeesCart.length === 0) {
      container.innerHTML =
        '<p style="text-align: center; color: #777">لم يتم إضافة حضور...</p>';
      return;
    }

    container.innerHTML = mtgAttendeesCart
      .map(
        (att, idx) => `
          <div class="ppe-cart-item">
            <span><small>[${att.company} - ${att.title}]</small> <strong>${att.name}</strong> (ID: ${att.id})</span>
            <button type="button" class="btn-small btn-danger" onclick="window.removeMtgAttendee(${idx})">X</button>
          </div>
        `,
      )
      .join("");
  };

  window.removeMtgAttendee = function (idx) {
    mtgAttendeesCart.splice(idx, 1);
    window.renderMtgAttendeesCart();
  };

  // 7. بنود الاجتماع (Action Required vs Info)
  window.toggleMtgItemTypeFields = function () {
    const type = document.getElementById("mtg-item-type")?.value || "Action";
    const fieldsBox = document.getElementById("mtg-item-action-fields");
    if (fieldsBox) {
      fieldsBox.style.display = type === "Info" ? "none" : "block";
    }
  };

  window.addMtgActionItem = function () {
    const desc = (document.getElementById("mtg-item-desc")?.value || "").trim();
    const type = document.getElementById("mtg-item-type")?.value || "Action";
    const isInfo = type === "Info";
    const actionReq = (
      document.getElementById("mtg-item-action")?.value || ""
    ).trim();
    const assign = (
      document.getElementById("mtg-item-assign")?.value || ""
    ).trim();
    const deadline = document.getElementById("mtg-item-deadline")?.value || "";

    if (!desc) {
      alert("يرجى كتابة وصف البند الذي تمت مناقشته.");
      return;
    }

    if (!isInfo && (!actionReq || !assign || !deadline)) {
      alert(
        "يرجى إدخال الإجراء المطلوب والمسؤول وتاريخ التنفيذ (أو اختر نوع البند: معلومة عامة Info).",
      );
      return;
    }

    mtgItemsCart.push({
      description: desc,
      type: isInfo ? "Info" : "Action",
      isInfo: isInfo,
      actionRequired: isInfo ? "للعلم والإحاطة (Info)" : actionReq,
      assignment: isInfo ? "-" : assign,
      deadline: isInfo ? "-" : deadline,
    });

    document.getElementById("mtg-item-desc").value = "";
    document.getElementById("mtg-item-action").value = "";
    document.getElementById("mtg-item-assign").value = "";
    document.getElementById("mtg-item-deadline").value = "";

    window.renderMtgItemsCart();
  };

  window.renderMtgItemsCart = function () {
    const countEl = document.getElementById("mtg-items-count");
    const container = document.getElementById("mtg-items-list-container");
    if (countEl) countEl.textContent = mtgItemsCart.length;
    if (!container) return;

    if (mtgItemsCart.length === 0) {
      container.innerHTML =
        '<p style="text-align: center; color: #777">لم يتم إضافة بنود للاجتماع...</p>';
      return;
    }

    container.innerHTML = mtgItemsCart
      .map(
        (it, idx) => `
          <div class="ppe-cart-item" style="flex-wrap:wrap; gap:6px;">
            <div>
              <strong>${idx + 1}. ${it.description}</strong><br>
              <small style="color:${it.isInfo ? "#0056b3" : "#c8102e"};">
                ${
                  it.isInfo
                    ? "ℹ️ معلومة عامة (Info)"
                    : `⚡ الإجراء: ${it.actionRequired} | المسؤول: ${it.assignment} | الموعد: ${it.deadline}`
                }
              </small>
            </div>
            <button type="button" class="btn-small btn-danger" onclick="window.removeMtgItem(${idx})">X</button>
          </div>
        `,
      )
      .join("");
  };

  window.removeMtgItem = function (idx) {
    mtgItemsCart.splice(idx, 1);
    window.renderMtgItemsCart();
  };

  // 8. حفظ الاجتماع بالكامل
  document.addEventListener("DOMContentLoaded", function () {
    const mtgForm = document.getElementById("meeting-form");
    if (mtgForm) {
      mtgForm.addEventListener("submit", async function (e) {
        e.preventDefault();
        const saveMsg = document.getElementById("mtg-save-msg");
        const saveBtn = document.getElementById("mtg-save-btn");

        if (mtgAttendeesCart.length === 0) {
          alert("الرجاء إضافة الحاضرين في الاجتماع أولاً.");
          return;
        }
        if (mtgItemsCart.length === 0) {
          alert("الرجاء إضافة بند واحد على الأقل من بنود الاجتماع.");
          return;
        }

        const meetingData = {
          project: document.getElementById("mtg-project")?.value,
          location: document.getElementById("mtg-location")?.value,
          date: document.getElementById("mtg-date")?.value,
          time: document.getElementById("mtg-time")?.value,
          period: document.getElementById("mtg-period")?.value,
          topic: document.getElementById("mtg-topic")?.value,
          participants: mtgAttendeesCart,
          items: mtgItemsCart,
        };

        saveBtn.disabled = true;
        saveBtn.textContent = "جاري الحفظ...";

        try {
          const r = await window.callApi("saveHseMeeting", {
            meetingData: meetingData,
          });
          window.showMessage(saveMsg, r.message, true);
          mtgForm.reset();
          window.initNewMeetingPage();
        } catch (err) {
          window.showMessage(saveMsg, err.message, false);
        } finally {
          saveBtn.disabled = false;
          saveBtn.innerHTML = '<i class="fas fa-save"></i> حفظ الاجتماع';
        }
      });
    }
  });

  // 9. شاشة متابعة وإغلاق البنود المفتوحة (FollowupMeetings)
  window.loadOpenMeetingActions = async function () {
    const listContainer = document.getElementById("mtg-open-actions-list");
    if (!listContainer) return;
    listContainer.innerHTML =
      '<div class="loader-small">جاري البحث عن بنود الاجتماعات المفتوحة...</div>';

    try {
      const r = await window.callApi("getOpenMeetingActions", {});
      const actions = r.actions || [];
      if (actions.length === 0) {
        listContainer.innerHTML =
          '<p style="text-align:center; padding:20px;">🎉 لا توجد بنود اجتماعات مفتوحة حالياً في مشاريعك!</p>';
        return;
      }

      let html = `
        <table class="results-table">
          <thead>
            <tr>
              <th>كود الاجتماع</th>
              <th>التاريخ</th>
              <th>المشروع</th>
              <th>البند والإجراء المطلوب</th>
              <th>المسؤول</th>
              <th>موعد التنفيذ</th>
              <th>إجراء</th>
            </tr>
          </thead>
          <tbody>
      `;

      actions.forEach((a) => {
        const actionCellHtml = a.canClose
          ? `<button class="btn-small btn-danger" onclick="window.handleCloseMtgAction('${a.actionId}')">
               <i class="fas fa-check-circle"></i> إغلاق
             </button>`
          : `<span class="badge" style="background:#fff3cd; color:#856404; border:1px solid #ffeeba; font-size:0.78rem; padding:5px 8px; display:inline-block;">
               🔒 يُغلق بواسطة: ${a.issuer}
             </span>`;

        const assignedBadge = a.isAssignedToMe
          ? `<span class="badge bg-danger" style="font-size:0.72rem; margin-right:5px;">مُسند إليك</span>`
          : "";

        html += `
          <tr style="${a.isAssignedToMe ? "background-color:#fff8f8;" : ""}">
            <td style="font-weight:bold;">${a.meetingId}<br><small style="color:#666;">${a.meetingTopic}</small></td>
            <td style="white-space:nowrap;">${a.date}</td>
            <td>${a.project}</td>
            <td style="text-align:right;">
              <strong>البند:</strong> ${a.description}<br>
              <small style="color:#0056b3;"><strong>الإجراء:</strong> ${a.actionRequired}</small>
            </td>
            <td style="font-weight:bold; color:#c8102e;">${a.assignment} ${assignedBadge}</td>
            <td style="white-space:nowrap;">${a.deadline}</td>
            <td style="text-align:center;">${actionCellHtml}</td>
          </tr>
        `;
      });

      html += `</tbody></table>`;
      listContainer.innerHTML = html;
    } catch (e) {
      listContainer.innerHTML = `<p class="error-message" style="display:block;">${e.message}</p>`;
    }
  };

  window.handleCloseMtgAction = async function (actionId) {
    const note = prompt("الرجاء إدخال ملاحظات الإغلاق (ما تم تنفيذه):");
    if (note === null) return;
    if (note.trim() === "") {
      alert("يجب كتابة ملاحظة للإغلاق.");
      return;
    }
    try {
      const r = await window.callApi("closeMeetingAction", {
        actionId: actionId,
        closingNote: note.trim(),
      });
      alert(r.message);
      window.loadOpenMeetingActions();
    } catch (e) {
      alert("خطأ: " + e.message);
    }
  };

  // 10. شاشة سجل الاجتماعات (MeetingsLog)
  window.initMeetingsLogPage = function () {
    const sel = document.getElementById("mon-mtg-project");
    if (sel && typeof initialData !== "undefined" && initialData?.projects) {
      sel.innerHTML =
        '<option value="ALL_ACCESSIBLE">جميع المشاريع المتاحة</option>';
      initialData.projects.forEach((p) => sel.add(new Option(p, p)));
    }
  };

  window.searchMeetingsLog = async function () {
    const container = document.getElementById("mon-mtg-table");
    if (!container) return;
    container.innerHTML = '<div class="loader-small">جاري البحث...</div>';

    const filters = {
      project:
        document.getElementById("mon-mtg-project")?.value || "ALL_ACCESSIBLE",
      fromDate: document.getElementById("mon-mtg-from")?.value || "",
      toDate: document.getElementById("mon-mtg-to")?.value || "",
      onlyWithOpenActions:
        document.getElementById("mon-mtg-open-only")?.checked || false,
    };

    try {
      const r = await window.callApi("searchHseMeetings", { filters });
      loadedMeetingsList = r.meetings || [];

      if (loadedMeetingsList.length === 0) {
        container.innerHTML =
          '<p style="text-align:center; padding:20px;">لا توجد اجتماعات مطابقة للبحث.</p>';
        return;
      }

      let html = `
        <table class="results-table">
          <thead>
            <tr>
              <th>كود الاجتماع</th>
              <th>التاريخ</th>
              <th>المشروع</th>
              <th>موضوع الاجتماع</th>
              <th>عدد الحضور</th>
              <th>حالة البنود</th>
              <th>التفاصيل والطباعة</th>
            </tr>
          </thead>
          <tbody>
      `;

      loadedMeetingsList.forEach((m, idx) => {
        const badgeHtml =
          m.openCount > 0
            ? `<span class="badge bg-danger">مفتوح: ${m.openCount} | مغلق: ${m.closedCount}</span>`
            : `<span class="badge bg-success">مكتمل (${m.totalItems} بنود)</span>`;

        html += `
          <tr>
            <td style="font-weight:bold;">${m.meetingId}</td>
            <td style="white-space:nowrap;">${m.date}</td>
            <td>${m.project}</td>
            <td style="font-weight:bold; color:var(--primary-color);">${m.topic}</td>
            <td style="text-align:center;"><span class="badge" style="background:#2c2a29; color:#fff;">${m.participants.length}</span></td>
            <td style="text-align:center;">${badgeHtml}</td>
            <td style="text-align:center;">
              <button type="button" class="btn-small btn-secondary" onclick="window.printOfficialMeetingForm(${idx})">
                <i class="fas fa-print"></i> عرض وطباعة
              </button>
            </td>
          </tr>
        `;
      });

      html += `</tbody></table>`;
      container.innerHTML = html;
    } catch (e) {
      container.innerHTML = `<p class="error-message" style="display:block;">${e.message}</p>`;
    }
  };
  // 11. طباعة محضر الاجتماع الرسمي (اللوجو شمال والعنوان يمين)
  window.printOfficialMeetingForm = function (idx) {
    const m = loadedMeetingsList[idx];
    if (!m) return;

    let cleanTime = String(m.time || "").trim();
    if (cleanTime.includes("T") || cleanTime.includes("1899")) {
      try {
        const dObj = new Date(cleanTime);
        if (!isNaN(dObj.getTime())) {
          cleanTime = dObj.toLocaleTimeString("en-US", {
            hour: "2-digit",
            minute: "2-digit",
            hour12: true,
          });
        }
      } catch (e) {}
    }

    const participantsList = m.participants || [];
    const minParticipantRows = Math.max(participantsList.length, 8);
    let participantsRows = "";

    for (let i = 0; i < minParticipantRows; i++) {
      const p = participantsList[i];
      participantsRows += `
        <tr>
          <td style="text-align:center; font-weight:700; width:35px;">${i + 1}</td>
          <td style="text-align:right; font-weight:700; padding-right:8px;">${p ? p.name : ""}</td>
          <td style="text-align:center; width:140px;">${p ? p.company : ""}</td>
          <td style="text-align:center; width:160px;">${p ? p.title || "-" : ""}</td>
          <td style="width:150px;"></td>
        </tr>
      `;
    }

    const itemsList = m.items || [];
    const minItemRows = Math.max(itemsList.length, 8);
    let itemsRows = "";

    for (let j = 0; j < minItemRows; j++) {
      const it = itemsList[j];
      if (it) {
        const isInfo = it.status === "Info" || it.itemType === "Info";
        itemsRows += `
          <tr>
            <td style="text-align:center; font-weight:700; width:35px;">${it.itemNo || j + 1}</td>
            <td style="text-align:right; padding-right:8px; font-weight:600;">${it.description || ""}</td>
            <td style="text-align:right; padding-right:8px;">${isInfo ? "Info (للعلم والإحاطة)" : it.actionRequired || ""}</td>
            <td style="text-align:center; width:95px;">${isInfo ? "-" : it.deadline || "-"}</td>
            <td style="text-align:center; width:140px; font-weight:600;">${isInfo ? "-" : it.assignment || "-"}</td>
          </tr>
        `;
      } else {
        itemsRows += `
          <tr>
            <td style="text-align:center; font-weight:700; height:24px;">${j + 1}</td>
            <td></td>
            <td></td>
            <td></td>
            <td></td>
          </tr>
        `;
      }
    }

    const printWindow = window.open("", "_blank", "width=1000,height=800");

    const htmlTemplate = `
      <!DOCTYPE html>
      <html lang="ar" dir="rtl">
      <head>
        <meta charset="UTF-8">
        <title>HSE Meeting Minutes - ${m.project} (${m.meetingId})</title>
        <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;800&display=swap" rel="stylesheet">
        <style>
          @page {
            size: A4 portrait;
            margin: 1cm;
          }
          * {
            box-sizing: border-box;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          body {
            font-family: 'Cairo', sans-serif;
            margin: 0;
            padding: 0 0 35px 0;
            color: #111;
            background: #fff;
            font-size: 11px;
            line-height: 1.35;
          }
          .page-container {
            width: 100%;
          }
          /* الهيدر: العنوان في اليمين، واللوجو في اليسار */
          .form-header {
            display: flex;
            justify-content: space-between;
            align-items: center;
            border: 2px solid #2C2A29;
            border-bottom: 4px solid #C8102E;
            padding: 10px 16px;
            margin-bottom: 10px;
            background: #fdfdfd;
          }
          .header-titles-right {
            text-align: right;
          }
          .header-titles-right .doc-title-ar {
            font-size: 15.5px;
            font-weight: 800;
            color: #2C2A29;
            white-space: nowrap;
            margin-bottom: 2px;
          }
          .header-titles-right .doc-title-en {
            font-size: 12.5px;
            font-weight: 800;
            color: #C8102E;
            white-space: nowrap;
            letter-spacing: 0.4px;
            direction: ltr;
            text-align: right;
          }
          .header-logo img {
            height: 50px;
            width: auto;
            display: block;
          }

          /* جداول النموذج */
          table {
            width: 100%;
            border-collapse: collapse;
            margin-bottom: 10px;
          }
          th, td {
            border: 1px solid #2C2A29;
            padding: 4px 6px;
            font-size: 11px;
            vertical-align: middle;
          }

          .meta-table td.meta-label {
            background-color: #f2f2f2;
            font-weight: 700;
            width: 22%;
            color: #2C2A29;
            text-align: center;
          }
          .meta-table td.meta-val {
            font-weight: 700;
            width: 28%;
            text-align: center;
            color: #000;
            font-size: 11.5px;
          }

          .section-banner {
            background-color: #C8102E;
            color: #fff;
            font-weight: 700;
            font-size: 11.5px;
            padding: 5px 12px;
            border: 1px solid #2C2A29;
            border-bottom: none;
            display: flex;
            justify-content: space-between;
            align-items: center;
          }

          .data-table thead th {
            background-color: #2C2A29;
            color: #ffffff;
            font-weight: 700;
            text-align: center;
            padding: 5px 4px;
            font-size: 10.5px;
          }
          .data-table tbody td {
            height: 24px;
          }
          .data-table tbody tr:nth-child(even) {
            background-color: #fafafa;
          }

          .form-footer {
            position: fixed;
            bottom: 0;
            left: 0;
            right: 0;
            width: 100%;
            background: #fff;
            padding-top: 6px;
            border-top: 2px solid #2C2A29;
            display: flex;
            justify-content: space-between;
            align-items: center;
            font-size: 10.5px;
            font-weight: 700;
            color: #2C2A29;
            direction: rtl;
          }
        </style>
      </head>
      <body>
        <div class="page-container">
          <!-- الهيدر: العنوان العربي والإنجليزي في اليمين، واللوجو في اليسار -->
          <div class="form-header">
            <div class="header-titles-right">
              <div class="doc-title-ar">محضر اجتماع السلامة والصحة المهنية والبيئة</div>
              <div class="doc-title-en">HSE MEETING MINUTES (${m.meetingId})</div>
            </div>
            <div class="header-logo">
              <img src="../turnkey.png" alt="Logo">
            </div>
          </div>

          <table class="meta-table">
            <tr>
              <td class="meta-label">اسم المشروع<br><small>Project Name</small></td>
              <td class="meta-val">${m.project || "-"}</td>
              <td class="meta-label">مكان الاجتماع<br><small>Meeting Location</small></td>
              <td class="meta-val">${m.location || "-"}</td>
            </tr>
            <tr>
              <td class="meta-label">التاريخ والوقت<br><small>Date and Time</small></td>
              <td class="meta-val" dir="ltr">${m.date || "-"} ${cleanTime ? " | " + cleanTime : ""}</td>
              <td class="meta-label">مدة الاجتماع<br><small>Meeting Period</small></td>
              <td class="meta-val">${m.period || "-"}</td>
            </tr>
            <tr>
              <td class="meta-label">موضوع الاجتماع<br><small>Meeting Topic</small></td>
              <td class="meta-val" colspan="3" style="color:#C8102E; font-size:12px;">${m.topic || "-"}</td>
            </tr>
          </table>

          <div class="section-banner">
            <span>أولاً: المشاركون (Participants)</span>
            <span>Attendance Sheet</span>
          </div>
          <table class="data-table">
            <thead>
              <tr>
                <th style="width:35px;">#</th>
                <th>المشاركون (Participants)</th>
                <th style="width:140px;">الشركة (Company)</th>
                <th style="width:160px;">المسمى الوظيفي (Title)</th>
                <th style="width:150px;">التوقيع (Signature)</th>
              </tr>
            </thead>
            <tbody>
              ${participantsRows}
            </tbody>
          </table>

          <div class="section-banner">
            <span>ثانياً: بنود ومخرجات الاجتماع (Meeting Items & Action Plan)</span>
            <span>Minutes of Meeting</span>
          </div>
          <table class="data-table">
            <thead>
              <tr>
                <th style="width:35px;">No.</th>
                <th style="width:36%;">وصف البند (Item Description)</th>
                <th style="width:32%;">الإجراء المطلوب (Action Required)</th>
                <th style="width:95px;">تاريخ التنفيذ (Deadline)</th>
                <th style="width:140px;">المسؤولية (Assignment)</th>
              </tr>
            </thead>
            <tbody>
              ${itemsRows}
            </tbody>
          </table>

          <div class="form-footer">
            <span dir="ltr">Page 1 of 1</span>
            <span>HSE SYSTEM</span>
            <span>Form No.: ECTSF.08_REV.04</span>
          </div>
        </div>

        <script>
          window.onload = function() {
            setTimeout(() => { window.print(); }, 400);
          };
        <\/script>
      </body>
      </html>
    `;

    printWindow.document.open();
    printWindow.document.write(htmlTemplate);
    printWindow.document.close();
  };
})();
// =================================================================
// --- وحدة تسجيل حضور الجولات الميدانية (Weekly Walk Down / Monthly Site Tour) ---
// =================================================================
(function () {
  window._obsTourAttendees = [];

  // 1. إظهار أو إخفاء صندوق حضور الجولة حسب مصدر الملاحظة
  function updateObsTourAttendeesVisibility() {
    const sourceEl = document.getElementById("obs-source");
    const box = document.getElementById("obs-tour-attendees-box");
    if (!sourceEl || !box) return;

    const val = sourceEl.value;
    const isTour = val === "Weekly Walk Down" || val === "Monthly Site Tour";
    box.style.display = isTour ? "block" : "none";
  }

  document.addEventListener("change", function (e) {
    if (e.target && e.target.id === "obs-source") {
      updateObsTourAttendeesVisibility();
    }
  });

  // 2. فتح الـ Popup لاختيار المشاركين في الجولة
  window.openObsTourEmpSelector = async function () {
    const proj = document.getElementById("obs-project")?.value || "";
    const showAll = document.getElementById("obs-tour-show-all-emp")?.checked;

    if (!proj && !showAll) {
      alert("الرجاء اختيار المشروع أولاً أو تفعيل خيار 'عرض موظفي باقي المشاريع'");
      return;
    }

    if (!window.ppeEmployees || window.ppeEmployees.length === 0) {
      try {
        const res = await window.callApi("getInventoryInitData", { userInfo: currentUser });
        if (res && res.status === "success") {
          window.ppeEmployees = res.employees || [];
        }
      } catch (e) {}
    }

    if (!window.ppeEmployees || window.ppeEmployees.length === 0) {
      alert("جاري تحميل بيانات الموظفين، يرجى المحاولة بعد ثانية...");
      return;
    }

    document.getElementById("obs-tour-emp-modal").style.display = "flex";
    const searchBox = document.getElementById("obs-tour-emp-search-box");
    if (searchBox) {
      searchBox.value = "";
      searchBox.focus();
    }

    let list = showAll
      ? [...window.ppeEmployees]
      : window.ppeEmployees.filter((e) => e.project === proj);

    if (proj && showAll) {
      list.sort((a, b) => (a.project === proj ? -1 : b.project === proj ? 1 : 0));
    }

    renderObsTourEmpsInModal(list);
  };

  window.closeObsTourEmpSelector = function () {
    const modal = document.getElementById("obs-tour-emp-modal");
    if (modal) modal.style.display = "none";
  };

  function renderObsTourEmpsInModal(list) {
    const container = document.getElementById("obs-tour-emp-list-container");
    if (!container) return;

    if (!list || list.length === 0) {
      container.innerHTML = '<p style="text-align:center; padding:20px; color:#999;">لا يوجد موظفون مطابقون للبحث</p>';
      return;
    }

    container.innerHTML = list
      .map((e) => {
        const safeId = String(e.id || "").replace(/'/g, "\\'");
        const safeName = String(e.name || "").replace(/'/g, "\\'");
        const safeJob = String(e.jobTitle || "موظف").replace(/'/g, "\\'");
        const alreadyAdded = window._obsTourAttendees.some((a) => String(a.id) === String(e.id));

        return `
          <div class="ppe-cart-item" style="cursor:pointer; margin-bottom:8px; background:${alreadyAdded ? "#e8f5e9" : "#fff"}; border-color:${alreadyAdded ? "#28a745" : "#ddd"};"
               onclick="window.selectObsTourEmployee('${safeId}', '${safeName}', '${safeJob}')">
            <div style="text-align:right;">
              <span style="display:block; font-weight:700;">${e.name} ${alreadyAdded ? "✅" : ""}</span>
              <small style="color:#666;">ID: ${e.id} | ${e.project || "-"} (${e.jobTitle || "موظف"})</small>
            </div>
            <i class="fas fa-chevron-left" style="color:#ccc;"></i>
          </div>
        `;
      })
      .join("");
  }

  window.filterObsTourEmpList = function () {
    const query = (document.getElementById("obs-tour-emp-search-box")?.value || "").toLowerCase();
    const proj = document.getElementById("obs-project")?.value || "";
    const showAll = document.getElementById("obs-tour-show-all-emp")?.checked;

    const baseList = showAll
      ? window.ppeEmployees || []
      : (window.ppeEmployees || []).filter((e) => e.project === proj);

    const filtered = baseList.filter(
      (e) =>
        String(e.name || "").toLowerCase().includes(query) ||
        String(e.id || "").includes(query)
    );
    renderObsTourEmpsInModal(filtered);
  };

  window.selectObsTourEmployee = function (id, name, jobTitle) {
    if (window._obsTourAttendees.some((a) => String(a.id) === String(id))) {
      alert("هذا الموظف مضاف بالفعل في قائمة حضور الجولة.");
      return;
    }

    window._obsTourAttendees.push({ id, name, jobTitle });
    window.renderObsTourAttendees();
    window.filterObsTourEmpList(); // لتحديث علامة الصح الخضراء داخل البوب أب
  };

  window.removeObsTourAttendee = function (idx) {
    window._obsTourAttendees.splice(idx, 1);
    window.renderObsTourAttendees();
  };

  window.renderObsTourAttendees = function () {
    const countEl = document.getElementById("obs-tour-att-count");
    const listEl = document.getElementById("obs-tour-attendees-list");
    if (countEl) countEl.textContent = window._obsTourAttendees.length;
    if (!listEl) return;

    if (window._obsTourAttendees.length === 0) {
      listEl.innerHTML =
        '<p style="text-align: center; color: #777; font-size: 0.9rem;">لم يتم إضافة مشاركين بعد... (سيتم احتسابك تلقائياً كمسجل للجولة)</p>';
      return;
    }

    listEl.innerHTML = window._obsTourAttendees
      .map(
        (a, idx) => `
          <div class="ppe-cart-item">
            <span><strong>${a.name}</strong> <small style="color:#666;">(ID: ${a.id} | ${a.jobTitle || "موظف"})</small></span>
            <button type="button" class="btn-small btn-danger" onclick="window.removeObsTourAttendee(${idx})">X</button>
          </div>
        `
      )
      .join("");
  };

  // 3. اعتراض إرسال saveBatchTourObservations لإرفاق قائمة الحضور وتصفيرها بعد الحفظ
  const prevCallApiForTour = window.callApi;
  if (typeof prevCallApiForTour === "function" && !window._obsTourAttHooked) {
    window._obsTourAttHooked = true;
    window.callApi = async function (action, payload, isSilent) {
      if (action === "saveBatchTourObservations" && payload && payload.tourData) {
        payload.tourData.attendees = window._obsTourAttendees || [];
      }

      const res = await prevCallApiForTour.call(this, action, payload, isSilent);

      if (action === "saveBatchTourObservations" && res && res.status === "success") {
        window._obsTourAttendees = [];
        window.renderObsTourAttendees();
      }
      return res;
    };
  }
})();
// =================================================================
// --- محرك صور الملاحظات + التصدير المباشر لتقرير الجولة إلى Excel بالصور ---
// =================================================================
(function () {
  window._currentObsPhotoBase64 = "";

  function compressObsImage(file, maxDim = 1200, quality = 0.65) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (ev) => {
        const img = new Image();
        img.onload = () => {
          let w = img.width, h = img.height;
          if (w > maxDim || h > maxDim) {
            if (w > h) { h = Math.round((h * maxDim) / w); w = maxDim; }
            else { w = Math.round((w * maxDim) / h); h = maxDim; }
          }
          const canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d");
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          const base64 = canvas.toDataURL("image/jpeg", quality);
          const compKB = Math.round((base64.length * 3) / 4 / 1024);
          resolve({ base64, compKB });
        };
        img.onerror = reject;
        img.src = ev.target.result;
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  window.handleObsPhotoSelect = async function (inputEl) {
    const file = inputEl.files && inputEl.files[0];
    const prev = document.getElementById("obs-photo-preview");
    if (!file || !prev) return;

    prev.innerHTML = '<small style="color:#0056b3;"><i class="fas fa-spinner fa-spin"></i> جاري ضغط الصورة...</small>';
    try {
      const { base64, compKB } = await compressObsImage(file, 1200, 0.65);
      window._currentObsPhotoBase64 = base64;
      prev.innerHTML = `
        <div style="display:inline-flex; flex-direction:column; align-items:center; gap:6px; background:#fff; padding:8px; border:1px solid #ddd; border-radius:8px;">
          <img src="${base64}" style="max-width:160px; max-height:130px; object-fit:cover; border-radius:6px;" />
          <small style="color:#166534; font-weight:bold;">جاهزة للرفع (${compKB} KB)</small>
          <button type="button" onclick="window.clearObsPhoto()"
                  style="background:#dc3545; color:#fff; border:none; padding:3px 10px; border-radius:5px; font-size:0.78rem; cursor:pointer;">
            <i class="fas fa-trash"></i> إزالة الصورة
          </button>
        </div>`;
    } catch (e) {
      window._currentObsPhotoBase64 = "";
      prev.innerHTML = '<small style="color:red;">فشل قراءة الصورة.</small>';
    }
  };

  window.clearObsPhoto = function () {
    window._currentObsPhotoBase64 = "";
    const inp = document.getElementById("obs-photo-input");
    const prev = document.getElementById("obs-photo-preview");
    if (inp) inp.value = "";
    if (prev) prev.innerHTML = "";
  };

  window.uploadObsPhotoToDrive = async function (base64, prefix) {
    if (!base64) return "";
    const res = await window.callApi("uploadObservationPhoto", { base64, prefix }, true);
    return res && res.status === "success" ? res.url : "";
  };

  window.downloadTourExcelDirect = async function (sessionId, allRowsData) {
    if (typeof ExcelJS === "undefined") {
      alert("مكتبة ExcelJS غير محملة في index.html.");
      return;
    }

    const rows = (allRowsData || []).filter(
      (r) => String(r.sessionId || r.id || "").startsWith(sessionId)
    );
    if (rows.length === 0) {
      alert("لا توجد ملاحظات لهذه الجولة.");
      return;
    }

    window.showLoader("جاري تجهيز التقرير وسحب صور الجولة تلقائياً...");

    try {
      const first = rows[0];

      if (!window.ppeEmployees || window.ppeEmployees.length === 0) {
        try {
          const empRes = await window.callApi("getInventoryInitData", { userInfo: currentUser }, true);
          if (empRes && empRes.status === "success") {
            window.ppeEmployees = empRes.employees || [];
          }
        } catch (e) {}
      }

      const uniqueUrls = [...new Set(rows.slice(0, 20).map((r) => r.photoUrl).filter(Boolean))];
      const fetchedPhotosMap = {};

      for (let i = 0; i < uniqueUrls.length; i += 4) {
        const batch = uniqueUrls.slice(i, i + 4);
        window.showLoader(`جاري سحب صور الملاحظات (${Math.min(i + 4, uniqueUrls.length)} / ${uniqueUrls.length})...`);
        try {
          const pRes = await window.callApi("getPhotosAsBase64", { urls: batch }, true);
          if (pRes && pRes.status === "success" && pRes.photos) {
            Object.assign(fetchedPhotosMap, pRes.photos);
          }
        } catch (e) {
          console.warn("Skip photo batch:", e);
        }
      }

      window.showLoader("جاري بناء ملف الإكسيل...");

      const resp = await fetch("/HSE_Site_Tour_Report_Template.xlsx");
      if (!resp.ok) throw new Error("تأكد من وجود ملف HSE_Site_Tour_Report_Template.xlsx داخل فولدر public");
      const arrayBuffer = await resp.arrayBuffer();

      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(arrayBuffer);
      const ws = workbook.getWorksheet("Site_Tour_Report");

      ws.getCell("C4").value = first.project || "";
      ws.getCell("G4").value = first.source || "";
      ws.getCell("L4").value = sessionId || "";
      ws.getCell("C5").value = first.date || "";
      ws.getCell("G5").value = first.time || "";
      ws.getCell("L5").value = first.issuer || "";

      const rawAtt = String(first.attendees || first.tourAttendees || "").trim();
      const allEmps = window.ppeEmployees || [];

      if (rawAtt) {
        const attParts = rawAtt.split("|").map((s) => s.trim()).filter(Boolean);
        attParts.slice(0, 8).forEach((entry, idx) => {
          const rNum = 9 + idx;
          const [codePart, namePart] = entry.includes("-")
            ? entry.split("-").map((x) => x.trim())
            : ["", entry];
          const empMatch = allEmps.find(
            (e) =>
              (codePart && String(e.id).trim() === codePart) ||
              (namePart && String(e.name).trim() === namePart)
          );
          ws.getCell(`B${rNum}`).value = codePart || (empMatch ? empMatch.id : "");
          ws.getCell(`C${rNum}`).value = namePart || (empMatch ? empMatch.name : entry);
          ws.getCell(`G${rNum}`).value = empMatch ? (empMatch.project || first.project) : first.project;
          ws.getCell(`J${rNum}`).value = empMatch ? (empMatch.jobTitle || "موظف") : "مشارك في الجولة";
        });
      } else if (first.issuer) {
        ws.getCell("C9").value = first.issuer;
        ws.getCell("G9").value = first.project || "";
        ws.getCell("J9").value = "HSE Inspector";
      }

      rows.slice(0, 20).forEach((obs, idx) => {
        const rNum = 22 + idx;
        ws.getCell(`B${rNum}`).value = obs.id || "";
        ws.getCell(`C${rNum}`).value = obs.locationDetail || obs.location || "";
        ws.getCell(`D${rNum}`).value = obs.type || "";
        ws.getCell(`E${rNum}`).value = obs.hazard || "";
        ws.getCell(`F${rNum}`).value = obs.desc || obs.description || "";
        ws.getCell(`G${rNum}`).value = obs.companyName || obs.company || obs.resp || "";
        ws.getCell(`H${rNum}`).value = "";
        ws.getCell(`I${rNum}`).value = obs.actionText || "";
        ws.getCell(`J${rNum}`).value = obs.targetDate || "";
        ws.getCell(`K${rNum}`).value = obs.status || "Open";

        const photoObj = obs.photoUrl ? fetchedPhotosMap[obs.photoUrl] : null;
        if (photoObj && photoObj.base64) {
          const imageId = workbook.addImage({
            base64: photoObj.base64,
            extension: photoObj.ext || "jpeg",
          });
          ws.addImage(imageId, {
            tl: { col: 7, row: rNum - 1 },
            br: { col: 8, row: rNum },
            editAs: "oneCell",
          });
        }
      });

      const buffer = await workbook.xlsx.writeBuffer();
      const blob = new Blob([buffer], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `HSE_Tour_${first.project || "Report"}_${sessionId}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      alert("خطأ أثناء تصدير الإكسيل: " + err.message);
    } finally {
      window.hideLoader();
    }
  };

  window.openTourExcelExportModal = window.downloadTourExcelDirect;
})();

// =================================================================
// --- وحدة النماذج والفحوصات الميدانية (ضغط الصور + الرفع على 5TB Drive) ---
// =================================================================
(function () {
  window._chkCompressedImages = []; // [{ base64, origKB, compKB }]

  // 1. دالة ضغط الصورة في المتصفح (تحافظ على قراءة النص بوضوح وتصغر الحجم ~95%)
  function compressImageFile(file, maxDim = 1400, quality = 0.65) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = function (ev) {
        const img = new Image();
        img.onload = function () {
          let w = img.width;
          let h = img.height;
          if (w > maxDim || h > maxDim) {
            if (w > h) {
              h = Math.round((h * maxDim) / w);
              w = maxDim;
            } else {
              w = Math.round((w * maxDim) / h);
              h = maxDim;
            }
          }
          const canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d");
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);

          const base64 = canvas.toDataURL("image/jpeg", quality);
          const origKB = Math.round(file.size / 1024);
          const compKB = Math.round((base64.length * 3) / 4 / 1024);
          resolve({ base64, origKB, compKB });
        };
        img.onerror = reject;
        img.src = ev.target.result;
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  // 2. تهيئة صفحة تسجيل فحص جديد
  window.initNewFieldChecklistPage = async function () {
    const projSel = document.getElementById("chk-project");
    const dateInp = document.getElementById("chk-date");
    if (dateInp) dateInp.value = new Date().toLocaleDateString("en-CA");

    window._chkCompressedImages = [];
    const prev = document.getElementById("chk-photos-preview");
    if (prev) prev.innerHTML = "";
    const fileInp = document.getElementById("chk-photos-input");
    if (fileInp) fileInp.value = "";
    if (document.getElementById("chk-emp-name-display")) document.getElementById("chk-emp-name-display").value = "";
    if (document.getElementById("chk-emp-id-hidden")) document.getElementById("chk-emp-id-hidden").value = "";

    // تحميل الموظفين والمشاريع إذا لم تكن محملة
    if (!window.ppeEmployees || window.ppeEmployees.length === 0) {
      try {
        const res = await window.callApi("getInventoryInitData", { userInfo: currentUser }, true);
        if (res && res.status === "success") {
          window.ppeEmployees = res.employees || [];
          if (!initialData) initialData = { projects: res.locations || [] };
        }
      } catch (e) {}
    }

    if (projSel && initialData && initialData.projects) {
      window.fillSelect(projSel, initialData.projects);
    }

    const form = document.getElementById("field-checklist-form");
    if (form && !form.dataset.bound) {
      form.addEventListener("submit", window.handleSaveFieldChecklist);
      form.dataset.bound = "true";
    }
    window.toggleChkActionFields();
  };

  // إظهار وإخفاء حقول الإجراء (Info vs Action)
  window.toggleChkActionFields = function () {
    const mode = document.querySelector('input[name="chk-entry-mode"]:checked')?.value || "Info";
    const box = document.getElementById("chk-action-fields");
    if (box) box.style.display = mode === "Action" ? "block" : "none";
  };

  // معالجة اختيار وضغط الصور (بحد أقصى 3 صور للنموذج)
  window.handleChkPhotosSelect = async function (inputEl) {
    const files = Array.from(inputEl.files || []).slice(0, 3);
    const prev = document.getElementById("chk-photos-preview");
    if (!prev) return;

    window._chkCompressedImages = [];
    prev.innerHTML = '<p style="color:#0056b3;"><i class="fas fa-spinner fa-spin"></i> جاري ضغط الصور...</p>';

    try {
      for (const f of files) {
        const compressed = await compressImageFile(f, 1400, 0.65);
        window._chkCompressedImages.push(compressed);
      }
      prev.innerHTML = window._chkCompressedImages
        .map(
          (img, i) => `
          <div style="text-align:center; background:#fff; padding:6px; border:1px solid #ddd; border-radius:8px;">
            <img src="${img.base64}" style="width:110px; height:140px; object-fit:cover; border-radius:6px; display:block;" />
            <small style="display:block; color:#166534; font-weight:bold; margin-top:4px;">
              صفحة ${i + 1}: ${img.compKB} KB
            </small>
            <small style="color:#888; font-size:0.7rem;">(بدلاً من ${img.origKB} KB)</small>
          </div>`
        )
        .join("");
    } catch (e) {
      prev.innerHTML = '<p style="color:red;">فشل قراءة الصورة.</p>';
    }
  };

  // نافذة اختيار الموظف (تعمل لكل المشاريع مع خيار عرض الكل)
  window.openChkEmpSelector = function () {
    const proj = document.getElementById("chk-project")?.value;
    const showAll = document.getElementById("chk-show-all-emp")?.checked;

    if (!proj && !showAll) {
      alert("اختر المشروع أولاً أو فعّل خيار 'عرض كل الموظفين'.");
      return;
    }
    const allEmps = window.ppeEmployees || [];
    if (allEmps.length === 0) {
      alert("جاري تحميل قائمة الموظفين، أعد المحاولة بعد ثوانٍ.");
      return;
    }

    let modal = document.getElementById("chk-emp-modal");
    if (modal) modal.remove();

    const baseList = showAll ? allEmps : allEmps.filter((e) => e.project === proj);
    const renderItems = (list) =>
      list.length === 0
        ? '<p style="text-align:center; padding:15px; color:#777;">لا توجد نتائج</p>'
        : list
            .map(
              (e) => `
              <div class="ppe-cart-item" style="cursor:pointer; margin-bottom:6px;"
                   onclick="window.selectChkEmployee('${e.id}', '${String(e.name).replace(/'/g, "")}')">
                <div style="text-align:right;">
                  <strong style="display:block;">${e.name}</strong>
                  <small style="color:#666;">الكود: ${e.id} | ${e.jobTitle || ""} | ${e.project || ""}</small>
                </div>
                <i class="fas fa-check-circle" style="color:#28a745;"></i>
              </div>`
            )
            .join("");

    document.body.insertAdjacentHTML(
      "beforeend",
      `
      <div id="chk-emp-modal" onclick="if(event.target===this) this.remove()"
           style="display:flex; position:fixed; inset:0; background:rgba(0,0,0,0.6); z-index:99999; align-items:center; justify-content:center; padding:15px;">
        <div style="background:#fff; width:100%; max-width:500px; border-radius:12px; padding:18px; max-height:85vh; display:flex; flex-direction:column;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
            <h3 style="margin:0; color:#c8102e;">اختر الموظف / الفني / السائق</h3>
            <span onclick="document.getElementById('chk-emp-modal').remove()" style="cursor:pointer; font-size:1.5rem;">&times;</span>
          </div>
          <input type="text" id="chk-emp-search" placeholder="ابحث بالاسم أو الكود..." style="margin-bottom:10px; padding:10px;" />
          <div id="chk-emp-list" style="overflow-y:auto; flex:1;">${renderItems(baseList)}</div>
        </div>
      </div>`
    );

    const searchInp = document.getElementById("chk-emp-search");
    searchInp.focus();
    searchInp.oninput = function () {
      const q = this.value.toLowerCase();
      const filtered = baseList.filter(
        (e) => String(e.name).toLowerCase().includes(q) || String(e.id).includes(q)
      );
      document.getElementById("chk-emp-list").innerHTML = renderItems(filtered);
    };
  };

  window.selectChkEmployee = function (id, name) {
    document.getElementById("chk-emp-id-hidden").value = id;
    document.getElementById("chk-emp-name-display").value = `${name} (${id})`;
    document.getElementById("chk-emp-modal")?.remove();
  };

  // حفظ النموذج وإرسال الصور
  window.handleSaveFieldChecklist = async function (e) {
    e.preventDefault();
    const project = document.getElementById("chk-project").value;
    const date = document.getElementById("chk-date").value;
    const checklistType = document.getElementById("chk-type").value;
    const employeeId = document.getElementById("chk-emp-id-hidden").value;
    const employeeName = document.getElementById("chk-emp-name-display").value.replace(/\s*\([^)]*\)\s*$/, "");
    const entryMode = document.querySelector('input[name="chk-entry-mode"]:checked')?.value || "Info";
    const comment = document.getElementById("chk-comment").value.trim();
    const responsible = document.getElementById("chk-responsible").value.trim();
    const targetDate = document.getElementById("chk-target-date").value;

    if (!employeeId) { alert("يرجى اختيار الموظف."); return; }
    if (window._chkCompressedImages.length === 0) { alert("يرجى إرفاق صورة النموذج."); return; }
    if (entryMode === "Action" && (!comment || !responsible || !targetDate)) {
      alert("في حالة وجود ملاحظة (Action)، يرجى إدخال الوصف والمسؤول وتاريخ التنفيذ.");
      return;
    }

    const btn = document.getElementById("chk-save-btn");
    const msgEl = document.getElementById("chk-save-msg");
    btn.disabled = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> جاري رفع الصور والحفظ...';

    try {
      const res = await window.callApi("saveFieldChecklist", {
        checklistData: {
          project,
          date,
          checklistType,
          employeeId,
          employeeName,
          entryMode,
          comment,
          responsible,
          targetDate,
          images: window._chkCompressedImages.map((x) => ({ base64: x.base64 }))
        }
      });
      window.showMessage(msgEl, res.message, true);
      document.getElementById("field-checklist-form").reset();
      window.initNewFieldChecklistPage();
    } catch (err) {
      window.showMessage(msgEl, err.message, false);
    } finally {
      btn.disabled = false;
      btn.innerHTML = '<i class="fas fa-cloud-upload-alt"></i> حفظ النموذج ورفع الصور';
    }
  };

  // نافذة عرض صور النموذج (Lightbox)
  window.openChecklistPhotosModal = function (photosArray, titleText) {
    let old = document.getElementById("chk-photos-lightbox");
    if (old) old.remove();

    const imgsHtml = (photosArray || [])
      .map(
        (url, idx) => `
        <div style="margin-bottom:15px; text-align:center;">
          <div style="font-weight:bold; margin-bottom:6px; color:#2c2a29;">صفحة ${idx + 1}</div>
          <a href="${url}" target="_blank" title="فتح الصورة بحجمها الكامل">
            <img src="${url}" style="max-width:100%; max-height:70vh; border-radius:8px; border:1px solid #cbd5e1; box-shadow:0 4px 12px rgba(0,0,0,0.12);" />
          </a>
        </div>`
      )
      .join("");

    document.body.insertAdjacentHTML(
      "beforeend",
      `
      <div id="chk-photos-lightbox" onclick="if(event.target===this) this.remove()"
           style="display:flex; position:fixed; inset:0; background:rgba(0,0,0,0.75); z-index:99999; align-items:center; justify-content:center; padding:15px;">
        <div style="background:#fff; width:100%; max-width:850px; border-radius:12px; padding:18px; max-height:90vh; overflow-y:auto;">
          <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:2px solid #eee; padding-bottom:10px; margin-bottom:14px;">
            <h3 style="margin:0; color:#c8102e;">${titleText || "صور النموذج"}</h3>
            <span onclick="document.getElementById('chk-photos-lightbox').remove()" style="cursor:pointer; font-size:1.6rem;">&times;</span>
          </div>
          ${imgsHtml || "<p style='text-align:center;'>لا توجد صور مرفقة.</p>"}
        </div>
      </div>`
    );
  };

  // 3. شاشة المتابعة والإغلاق (Open)
  window.loadOpenFieldChecklists = async function () {
    const cont = document.getElementById("open-checklists-container");
    if (!cont) return;
    cont.innerHTML = '<p style="text-align:center; padding:20px;">جاري تحميل الملاحظات المفتوحة...</p>';

    try {
      const res = await window.callApi("getOpenFieldChecklists", {});
      const list = res.items || [];
      window._lastOpenChecklists = list;

      if (list.length === 0) {
        cont.innerHTML = '<p style="text-align:center; padding:25px; color:#166534; font-weight:bold;">🎉 لا توجد ملاحظات فحوصات مفتوحة حالياً.</p>';
        return;
      }

      let html = `<table class="results-table">
        <thead>
          <tr>
            <th>الكود</th><th>التاريخ</th><th>المشروع</th><th>نوع الفحص</th>
            <th>الموظف</th><th>الملاحظة المطلوبة</th><th>المسؤول</th><th>تاريخ التنفيذ</th><th>الصور / الإغلاق</th>
          </tr>
        </thead><tbody>`;

      list.forEach((it, idx) => {
        html += `<tr>
          <td><strong>${it.id}</strong></td>
          <td style="white-space:nowrap;">${it.date}</td>
          <td>${it.project}</td>
          <td>${it.checklistType}</td>
          <td>${it.employeeName} <small>(${it.employeeId})</small></td>
          <td class="desc-cell">${it.comment}</td>
          <td>${it.responsible}</td>
          <td style="white-space:nowrap; color:#c8102e; font-weight:bold;">${it.targetDate}</td>
          <td style="white-space:nowrap;">
            <button type="button" onclick="window.openChecklistPhotosModal(window._lastOpenChecklists[${idx}].photos, '${it.id} - ${it.checklistType}')"
                    style="background:#0056b3; color:#fff; border:none; padding:5px 9px; border-radius:6px; cursor:pointer; margin-left:4px;">
              <i class="fas fa-images"></i> (${it.photos.length})
            </button>
            <button type="button" onclick="window.handleCloseFieldChecklist('${it.id}')"
                    style="background:#28a745; color:#fff; border:none; padding:5px 9px; border-radius:6px; cursor:pointer;">
              <i class="fas fa-check"></i> إغلاق
            </button>
          </td>
        </tr>`;
      });
      html += "</tbody></table>";
      cont.innerHTML = html;
    } catch (err) {
      cont.innerHTML = `<p class="error-message" style="display:block;">${err.message}</p>`;
    }
  };

  window.handleCloseFieldChecklist = async function (id) {
    const note = prompt("اكتب ما تم تنفيذه لإغلاق هذه الملاحظة:");
    if (note === null) return;
    if (!note.trim()) { alert("يجب كتابة ملاحظة الإغلاق."); return; }

    try {
      const res = await window.callApi("closeFieldChecklist", { checklistId: id, closingNote: note.trim() });
      alert(res.message);
      window.loadOpenFieldChecklists();
    } catch (err) {
      alert("خطأ: " + err.message);
    }
  };

  // 4. شاشة السجل والبحث
  window.initFieldChecklistsLogPage = function () {
    const projSel = document.getElementById("mon-chk-project");
    if (projSel && initialData && initialData.projects) {
      projSel.innerHTML = '<option value="ALL_ACCESSIBLE">كل المشاريع المتاحة</option>';
      initialData.projects.forEach((p) => projSel.add(new Option(p, p)));
    }
    const resBox = document.getElementById("mon-chk-results");
    if (resBox) resBox.innerHTML = '<p style="text-align:center; color:#666; padding:20px;">حدد معايير البحث واضغط بحث...</p>';
  };

  window.searchFieldChecklists = async function () {
    const resBox = document.getElementById("mon-chk-results");
    if (!resBox) return;
    resBox.innerHTML = '<p style="text-align:center; padding:20px;">جاري البحث...</p>';

    try {
      const res = await window.callApi("searchFieldChecklists", {
        filters: {
          project: document.getElementById("mon-chk-project").value,
          checklistType: document.getElementById("mon-chk-type").value,
          status: document.getElementById("mon-chk-status").value,
          fromDate: document.getElementById("mon-chk-from").value,
          toDate: document.getElementById("mon-chk-to").value
        }
      });

      const list = res.items || [];
      window._lastSearchedChecklists = list;

      if (list.length === 0) {
        resBox.innerHTML = '<p style="text-align:center; padding:20px;">لا توجد نتائج مطابقة.</p>';
        return;
      }

      let html = `<table class="results-table">
        <thead>
          <tr>
            <th>الكود</th><th>التاريخ</th><th>المشروع</th><th>نوع الفحص</th>
            <th>الموظف</th><th>المسجل</th><th>الحالة</th><th>الملاحظة / الإغلاق</th><th>الصور</th>
          </tr>
        </thead><tbody>`;

      list.forEach((it, idx) => {
        const badgeCls = it.status === "Open" ? "bg-danger" : it.status === "Closed" ? "bg-success" : "bg-secondary";
        const notesDisplay = it.status === "Closed"
          ? `${it.comment}<br><small style="color:#166534;"><b>الإغلاق:</b> ${it.closingNote} (${it.closingDate})</small>`
          : (it.comment || "-");

        html += `<tr>
          <td><strong>${it.id}</strong></td>
          <td style="white-space:nowrap;">${it.date}</td>
          <td>${it.project}</td>
          <td>${it.checklistType}</td>
          <td>${it.employeeName} <small>(${it.employeeId})</small></td>
          <td>${it.issuer}</td>
          <td><span class="badge ${badgeCls}">${it.status}</span></td>
          <td class="desc-cell">${notesDisplay}</td>
          <td style="text-align:center;">
            <button type="button" onclick="window.openChecklistPhotosModal(window._lastSearchedChecklists[${idx}].photos, '${it.id} - ${it.checklistType}')"
                    style="background:#0056b3; color:#fff; border:none; padding:5px 10px; border-radius:6px; cursor:pointer;">
              <i class="fas fa-images"></i> عرض (${it.photos.length})
            </button>
          </td>
        </tr>`;
      });

      html += "</tbody></table>";
      resBox.innerHTML = html;
    } catch (err) {
      resBox.innerHTML = `<p class="error-message" style="display:block;">${err.message}</p>`;
    }
  };
})();
// =================================================================
// --- وحدة محرك الـ KPI الآلي 2027 (الباك دور + المتابعة الخضراء/الرمادية للموظف) ---
// =================================================================
(function () {
  window._kpiAdminProfiles = [];
  window._kpiAdminEmployees = [];
  window._kpiAdminDirtyIds = new Set();
  window._kpiCycleLastResults = [];
  window._kpiCycleLastMeta = {};

  function getDefaultCycleMonthStr() {
    const now = new Date();
    const d = now.getDate();
    const target = new Date(now.getFullYear(), d >= 15 ? now.getMonth() + 1 : now.getMonth(), 1);
    return `${target.getFullYear()}-${String(target.getMonth() + 1).padStart(2, "0")}`;
  }

  // ---------------------------------------------------------------
  // أولاً: لوحة متابعة البنود (أخضر / رمادي) داخل "ملف الموظف الشامل"
  // ---------------------------------------------------------------
  window.loadEmployeeAutoKpi = async function (empId) {
    if (!empId) return;
    const cycleInp = document.getElementById("emp-auto-kpi-cycle");
    const box = document.getElementById("emp-auto-kpi-content");
    if (!box) return;

    if (cycleInp && !cycleInp.value) {
      cycleInp.value = getDefaultCycleMonthStr();
    }
    const cycleMonth = cycleInp ? cycleInp.value : getDefaultCycleMonthStr();

    box.innerHTML = '<p style="text-align:center; padding:15px; color:#555;"><i class="fas fa-spinner fa-spin"></i> جاري حساب بنود الدورة (من 15 إلى 15)...</p>';

    try {
      const res = await window.callApi("getEmployeeAutoKpi", { empId, cycleMonth }, true);
      if (res.status !== "success") throw new Error(res.message);

      const d = res.data;
      if (d.isNA) {
        box.innerHTML = `
          <div style="text-align:center; padding:15px; background:#f8f9fa; border-radius:6px; color:#555; font-weight:bold;">
            الدورة (${res.cycleRange}) — الحالة: <span class="badge" style="background:#e2e8f0; color:#334155;">معفى / غير متواجد (N/A)</span>
          </div>`;
        return;
      }

      const pctColor = d.percentage >= 85 ? "#28a745" : d.percentage >= 65 ? "#ff9800" : "#c8102e";

      let html = `
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; background:#f8f9fa; padding:12px 15px; border-radius:8px; margin-bottom:14px;">
          <div>
            <span style="color:#666; font-size:0.85rem;">نطاق الدورة:</span>
            <strong style="color:#2c2a29; margin-right:4px;">${res.cycleRange}</strong>
            <span style="margin:0 8px; color:#ccc;">|</span>
            <span style="color:#666; font-size:0.85rem;">المعيار الوظيفي:</span>
            <strong style="color:#0056b3; margin-right:4px;">${d.profileUsed}</strong>
          </div>
          <div style="font-size:1.05rem; font-weight:800; color:${pctColor};">
            التقييم الحالي: ${d.scoreAchieved} / ${d.maxScore} (${d.percentage}%)
          </div>
        </div>

        <div class="results-table-container">
          <table class="results-table" style="font-size:0.9rem;">
            <thead>
              <tr>
                <th style="width:65px; text-align:center;">الحالة</th>
                <th>بند التقييم (KPI)</th>
                <th style="text-align:center;">المحقق / المستهدف</th>
                <th style="text-align:center;">الدرجة</th>
              </tr>
            </thead>
            <tbody>`;

      (d.items || []).forEach((it) => {
        const isDone = it.status === "done";
        const isGrace = it.status === "grace";

        const iconHtml = isDone
          ? `<i class="fas fa-check-circle" style="color:#28a745; font-size:1.35rem;" title="تم التنفيذ"></i>`
          : `<i class="fas fa-check-circle" style="color:#cbd5e1; font-size:1.35rem;" title="${isGrace ? "مهلة نصف سنوية — لم يُقدّم بعد" : "لم يُنفّذ بعد"}"></i>`;

        const rowBg = isDone ? "#f0fdf4" : "#ffffff";
        const statusNote = isDone
          ? `<span class="badge bg-success">تم التنفيذ</span>`
          : isGrace
            ? `<span class="badge" style="background:#e2e8f0; color:#475569;">قيد المهلة (6 أشهر)</span>`
            : `<span class="badge" style="background:#f1f5f9; color:#64748b;">لم يتم بعد</span>`;

        html += `
          <tr style="background:${rowBg};">
            <td style="text-align:center;">${iconHtml}</td>
            <td style="font-weight:600; color:#2c2a29;">${it.desc}</td>
            <td style="text-align:center;">
              <div style="font-weight:700; margin-bottom:3px;">${it.actualText}</div>
              ${statusNote}
            </td>
            <td style="text-align:center; font-weight:800; color:${isDone ? "#28a745" : "#475569"};">
              ${it.earned} / ${it.weight}
            </td>
          </tr>`;
      });

      html += `</tbody></table></div>`;
      box.innerHTML = html;
    } catch (err) {
      box.innerHTML = `<p class="error-message" style="display:block;">${err.message}</p>`;
    }
  };

  // ---------------------------------------------------------------
  // ثانياً: شاشة الباك دور وتخصيص المسميات واعتماد الدورة (KpiEngineAdmin)
  // ---------------------------------------------------------------
  window.switchKpiAdminTab = function (tab) {
    const pDiv = document.getElementById("kpi-admin-tab-profiles");
    const cDiv = document.getElementById("kpi-admin-tab-cycle");
    const pBtn = document.getElementById("tab-btn-kpi-profiles");
    const cBtn = document.getElementById("tab-btn-kpi-cycle");
    if (!pDiv || !cDiv) return;

    const isProfiles = tab === "profiles";
    pDiv.style.display = isProfiles ? "flex" : "none";
    cDiv.style.display = isProfiles ? "none" : "flex";
    if (pBtn) pBtn.style.background = isProfiles ? "#c8102e" : "#2c2a29";
    if (cBtn) cBtn.style.background = isProfiles ? "#2c2a29" : "#c8102e";
  };

  window.initKpiEngineAdminPage = async function () {
    const cont = document.getElementById("kpi-adm-profiles-container");
    if (!cont) return;
    cont.innerHTML = '<p style="text-align:center; padding:20px;"><i class="fas fa-spinner fa-spin"></i> جاري تحميل بيانات الموظفين ومعايير 2027...</p>';

    try {
      const res = await window.callApi("getAutoKpiAdminInit", {});
      window._kpiAdminProfiles = res.profiles || [];
      window._kpiAdminEmployees = res.employees || [];
      window._kpiAdminDirtyIds = new Set();

      const cycleInp = document.getElementById("kpi-adm-cycle-month");
      if (cycleInp && !cycleInp.value) cycleInp.value = res.currentCycle || getDefaultCycleMonthStr();

      // تعبئة قوائم المشاريع في التبويبين
      const projects = [...new Set(window._kpiAdminEmployees.map((e) => e.project).filter(Boolean))].sort();
      ["kpi-adm-proj-filter", "kpi-adm-cycle-proj"].forEach((id) => {
        const sel = document.getElementById(id);
        if (!sel) return;
        sel.innerHTML = '<option value="ALL">كل المشاريع</option>';
        projects.forEach((p) => sel.add(new Option(p, p)));
      });

      window.renderKpiAdminProfilesTable();
    } catch (err) {
      cont.innerHTML = `<p class="error-message" style="display:block;">${err.message}</p>`;
    }
  };

  window.renderKpiAdminProfilesTable = function () {
    const cont = document.getElementById("kpi-adm-profiles-container");
    if (!cont) return;

    const q = (document.getElementById("kpi-adm-search")?.value || "").toLowerCase().trim();
    const projF = document.getElementById("kpi-adm-proj-filter")?.value || "ALL";

    const filtered = window._kpiAdminEmployees.filter((e) => {
      if (projF !== "ALL" && e.project !== projF) return false;
      if (q && !String(e.name).toLowerCase().includes(q) && !String(e.empId).includes(q)) return false;
      return true;
    });

    if (filtered.length === 0) {
      cont.innerHTML = '<p style="text-align:center; padding:20px;">لا توجد نتائج مطابقة.</p>';
      return;
    }

    const profiles = window._kpiAdminProfiles;

    let html = `
      <table class="results-table" style="font-size:0.86rem;">
        <thead>
          <tr>
            <th>الكود</th>
            <th>اسم الموظف</th>
            <th>المشروع</th>
            <th>المسمى في HR</th>
            <th style="min-width:230px;">المعيار المُحاسب عليه (KPI Profile)</th>
            <th style="min-width:155px;">وضع التقييم (باك دور)</th>
            <th style="width:105px;">الدرجة الثابتة</th>
            <th style="width:130px;">النطاق</th>
          </tr>
        </thead>
        <tbody>`;

    filtered.forEach((e) => {
      const idx = window._kpiAdminEmployees.findIndex((x) => x.empId === e.empId);
      const isDirty = window._kpiAdminDirtyIds.has(e.empId);

      const profileOptions = [
        `<option value="" ${!e.overrideJobTitle ? "selected" : ""}>تلقائي (${e.defaultProfile})</option>`,
        ...profiles.map(
          (p) => `<option value="${p}" ${e.overrideJobTitle === p ? "selected" : ""}>${p}</option>`
        )
      ].join("");

      const isFixed = e.backdoorMode === "FIXED_SCORE";
      const curCycle = document.getElementById("kpi-adm-cycle-month")?.value || getDefaultCycleMonthStr();

      html += `
        <tr id="kpi-adm-row-${idx}" style="${isDirty ? "background:#fffbeb;" : ""}">
          <td><strong>${e.empId}</strong></td>
          <td style="font-weight:700;">${e.name}</td>
          <td>${e.project || "-"}</td>
          <td style="color:#666; font-size:0.82rem;">${e.hrJobTitle || "-"}</td>
          <td>
            <select style="height:36px; padding:4px 8px;" onchange="window.updateKpiAdminField(${idx}, 'overrideJobTitle', this.value)">
              ${profileOptions}
            </select>
          </td>
          <td>
            <select style="height:36px; padding:4px 8px; font-weight:600;" onchange="window.updateKpiAdminField(${idx}, 'backdoorMode', this.value)">
              <option value="AUTO" ${e.backdoorMode === "AUTO" ? "selected" : ""}>آلي طبيعي (Auto)</option>
              <option value="FIXED_SCORE" ${e.backdoorMode === "FIXED_SCORE" ? "selected" : ""}>درجة ثابتة (Backdoor)</option>
              <option value="NA" ${e.backdoorMode === "NA" ? "selected" : ""}>معفى (N/A)</option>
            </select>
          </td>
          <td>
            <input type="number" step="0.5" min="0" max="70"
                   value="${e.fixedScore !== "" ? e.fixedScore : ""}"
                   placeholder="مثلاً 20"
                   ${isFixed ? "" : "disabled"}
                   style="height:36px; text-align:center; font-weight:bold; ${isFixed ? "border:2px solid #c8102e; background:#fff;" : "background:#f1f5f9;"}"
                   oninput="window.updateKpiAdminField(${idx}, 'fixedScore', this.value)" />
          </td>
          <td>
            <select style="height:36px; padding:4px 8px;" onchange="window.updateKpiAdminField(${idx}, 'applyScope', this.value)">
              <option value="ALL" ${e.applyScope === "ALL" ? "selected" : ""}>دائم كل شهر</option>
              <option value="${curCycle}" ${e.applyScope !== "ALL" ? "selected" : ""}>دورة ${e.applyScope !== "ALL" ? e.applyScope : curCycle}</option>
            </select>
          </td>
        </tr>`;
    });

    html += "</tbody></table>";
    cont.innerHTML = html;
  };

  window.updateKpiAdminField = function (idx, field, val) {
    const emp = window._kpiAdminEmployees[idx];
    if (!emp) return;
    emp[field] = val;
    window._kpiAdminDirtyIds.add(emp.empId);

    if (field === "backdoorMode") {
      if (val === "FIXED_SCORE" && emp.fixedScore === "") {
        const effProf = emp.overrideJobTitle || emp.defaultProfile;
        emp.fixedScore = String(effProf).startsWith("HSE") || String(effProf).includes("Team Leader") ? 70 : 20;
      }
      window.renderKpiAdminProfilesTable();
    } else {
      const tr = document.getElementById(`kpi-adm-row-${idx}`);
      if (tr) tr.style.background = "#fffbeb";
    }
  };

  window.saveAllKpiAdminConfigs = async function () {
    const dirtyIds = Array.from(window._kpiAdminDirtyIds);
    if (dirtyIds.length === 0) {
      alert("لم تقم بأي تعديلات جديدة للحفظ.");
      return;
    }

    const payloadList = dirtyIds
      .map((id) => window._kpiAdminEmployees.find((e) => e.empId === id))
      .filter(Boolean)
      .map((e) => ({
        empId: e.empId,
        empName: e.name,
        overrideJobTitle: e.overrideJobTitle,
        backdoorMode: e.backdoorMode,
        fixedScore: e.fixedScore,
        applyScope: e.applyScope
      }));

    try {
      const res = await window.callApi("saveKpiAdminConfigs", { configs: payloadList });
      window._kpiAdminDirtyIds.clear();
      window.showMessage(document.getElementById("kpi-adm-msg"), res.message, true);
      window.renderKpiAdminProfilesTable();
    } catch (err) {
      alert("خطأ أثناء الحفظ: " + err.message);
    }
  };

  // معاينة حساب الدورة بالكامل (15 إلى 15)
  window.runAutoKpiCyclePreview = async function () {
    const cycleMonth = document.getElementById("kpi-adm-cycle-month")?.value || getDefaultCycleMonthStr();
    const projectFilter = document.getElementById("kpi-adm-cycle-proj")?.value || "ALL";
    const cont = document.getElementById("kpi-adm-cycle-results");
    const banner = document.getElementById("kpi-adm-cycle-banner");

    cont.innerHTML = '<p style="text-align:center; padding:25px;"><i class="fas fa-spinner fa-spin"></i> جاري تجميع سجلات الدورة من جميع الشيتات...</p>';

    try {
      const res = await window.callApi("calculateAutoKpiCycle", { cycleMonth, projectFilter });
      const list = res.results || [];
      window._kpiCycleLastResults = list;
      window._kpiCycleLastMeta = { cycleMonth: res.cycleMonth, cycleRange: res.cycleRange };

      if (banner) {
        banner.style.display = "block";
        banner.innerHTML = `<i class="fas fa-calendar-alt"></i> دورة (${res.cycleMonth}) — الفترة من: ${res.cycleRange} | إجمالي الموظفين: ${list.length}`;
      }
      const expBtn = document.getElementById("kpi-adm-export-xlsx-btn");
      const arcBtn = document.getElementById("kpi-adm-archive-btn");
      if (expBtn) expBtn.style.display = list.length ? "inline-flex" : "none";
      if (arcBtn) arcBtn.style.display = list.length ? "inline-flex" : "none";

      if (list.length === 0) {
        cont.innerHTML = '<p style="text-align:center; padding:20px;">لا توجد بيانات.</p>';
        return;
      }

      let html = `
        <table class="results-table" style="font-size:0.88rem;">
          <thead>
            <tr>
              <th>الكود</th>
              <th>اسم الموظف</th>
              <th>المشروع</th>
              <th>المعيار الوظيفي</th>
              <th style="text-align:center;">الدرجة المحققة</th>
              <th style="text-align:center;">الدرجة القصوى</th>
              <th style="text-align:center;">النسبة</th>
              <th style="text-align:center;">البنود (✅ / الكل)</th>
            </tr>
          </thead>
          <tbody>`;

      list.forEach((r) => {
        const doneCnt = (r.items || []).filter((i) => i.status === "done").length;
        const totCnt = (r.items || []).length;
        const badgeCls = r.isNA ? "bg-secondary" : r.percentage >= 85 ? "bg-success" : r.percentage >= 65 ? "bg-warning" : "bg-danger";

        html += `
          <tr>
            <td><strong>${r.empId}</strong></td>
            <td style="font-weight:700;">${r.empName}</td>
            <td>${r.project || "-"}</td>
            <td style="color:#0056b3;">${r.profileUsed}</td>
            <td style="text-align:center; font-weight:800;">${r.scoreAchieved}</td>
            <td style="text-align:center;">${r.maxScore}</td>
            <td style="text-align:center;"><span class="badge ${badgeCls}">${r.isNA ? "N/A" : r.percentage + "%"}</span></td>
            <td style="text-align:center;">${r.isNA ? "-" : `${doneCnt} / ${totCnt}`}</td>
          </tr>`;
      });

      html += "</tbody></table>";
      cont.innerHTML = html;
    } catch (err) {
      cont.innerHTML = `<p class="error-message" style="display:block;">${err.message}</p>`;
    }
  };

  // تصدير نتائج الدورة إلى Excel جاهز للـ HR
  window.exportAutoKpiCycleExcel = async function () {
    if (typeof ExcelJS === "undefined") { alert("مكتبة ExcelJS غير محملة."); return; }
    const list = window._kpiCycleLastResults || [];
    if (list.length === 0) return;

    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Auto_KPI_2027");
    ws.views = [{ rightToLeft: true }];

    ws.addRow(["كود الموظف", "اسم الموظف", "المشروع", "المعيار الوظيفي", "الدرجة المحققة", "الدرجة القصوى", "النسبة %", "نطاق الدورة"]);
    ws.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
    ws.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFC8102E" } };

    list.forEach((r) => {
      ws.addRow([
        r.empId, r.empName, r.project, r.profileUsed,
        r.scoreAchieved, r.maxScore, r.isNA ? "N/A" : `${r.percentage}%`,
        window._kpiCycleLastMeta.cycleRange || ""
      ]);
    });

    ws.columns.forEach((col) => { col.width = 22; });
    const buf = await wb.xlsx.writeBuffer();
    const blob = new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `HSE_Auto_KPI_${window._kpiCycleLastMeta.cycleMonth || "Cycle"}.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // اعتماد وأرشفة الدورة رسمياً
  window.archiveAutoKpiCycleNow = async function () {
    const cycleMonth = window._kpiCycleLastMeta.cycleMonth || document.getElementById("kpi-adm-cycle-month")?.value;
    if (!cycleMonth) return;
    if (!confirm(`هل تريد اعتماد وأرشفة درجات دورة (${cycleMonth}) نهائياً في قاعدة البيانات؟`)) return;

    try {
      const res = await window.callApi("archiveAutoKpiCycle", { cycleMonth });
      alert("✅ " + res.message);
    } catch (err) {
      alert("❌ " + err.message);
    }
  };
})();
// =================================================================
// --- محرك ضغط ومعاينة ورفع صور تقارير الخطر (صورة التقرير + صورة الخطر) ---
// =================================================================
(function () {
  window._hazReportPhotoBase64 = "";
  window._hazHazardPhotoBase64 = "";

  function compressHazImage(file, maxDim = 1200, quality = 0.65) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (ev) => {
        const img = new Image();
        img.onload = () => {
          let w = img.width, h = img.height;
          if (w > maxDim || h > maxDim) {
            if (w > h) { h = Math.round((h * maxDim) / w); w = maxDim; }
            else { w = Math.round((w * maxDim) / h); h = maxDim; }
          }
          const canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d");
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          const base64 = canvas.toDataURL("image/jpeg", quality);
          const compKB = Math.round((base64.length * 3) / 4 / 1024);
          resolve({ base64, compKB });
        };
        img.onerror = reject;
        img.src = ev.target.result;
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  window.handleHazPhotoSelect = async function (slot, inputEl) {
    const file = inputEl.files && inputEl.files[0];
    const isReport = slot === "report";
    const prev = document.getElementById(
      isReport ? "haz-report-photo-preview" : "haz-hazard-photo-preview"
    );
    if (!file || !prev) return;

    prev.innerHTML = '<small style="color:#0056b3;"><i class="fas fa-spinner fa-spin"></i> جاري ضغط الصورة...</small>';
    try {
      const { base64, compKB } = await compressHazImage(file, 1200, 0.65);
      if (isReport) window._hazReportPhotoBase64 = base64;
      else window._hazHazardPhotoBase64 = base64;

      prev.innerHTML = `
        <div style="display:inline-flex; flex-direction:column; align-items:center; gap:5px; background:#fff; padding:6px; border:1px solid #ddd; border-radius:8px;">
          <img src="${base64}" style="max-width:140px; max-height:110px; object-fit:cover; border-radius:6px;" />
          <small style="color:#166534; font-weight:bold;">جاهزة (${compKB} KB)</small>
          <button type="button" onclick="window.clearHazPhoto('${slot}')"
                  style="background:#dc3545; color:#fff; border:none; padding:2px 9px; border-radius:5px; font-size:0.75rem; cursor:pointer;">
            <i class="fas fa-trash"></i> إزالة
          </button>
        </div>`;
    } catch (e) {
      if (isReport) window._hazReportPhotoBase64 = "";
      else window._hazHazardPhotoBase64 = "";
      prev.innerHTML = '<small style="color:red;">فشل قراءة الصورة.</small>';
    }
  };

  window.clearHazPhoto = function (slot) {
    const isReport = slot === "report";
    if (isReport) window._hazReportPhotoBase64 = "";
    else window._hazHazardPhotoBase64 = "";
    const inp = document.getElementById(
      isReport ? "haz-report-photo-input" : "haz-hazard-photo-input"
    );
    const prev = document.getElementById(
      isReport ? "haz-report-photo-preview" : "haz-hazard-photo-preview"
    );
    if (inp) inp.value = "";
    if (prev) prev.innerHTML = "";
  };

  window.clearHazPhotos = function () {
    window.clearHazPhoto("report");
    window.clearHazPhoto("hazard");
  };

  window.uploadHazPhotoToDrive = async function (base64, prefix) {
    if (!base64) return "";
    const res = await window.callApi("uploadObservationPhoto", { base64, prefix }, true);
    return res && res.status === "success" ? res.url : "";
  };
})();
// =================================================================
// --- منظومة تصاريح العمل (PTW) وكروت (STARRT) + تقييم المخاطر (RA) ---
// =================================================================
(function () {
  window._ptwV2Photos = {};
  window._ptwV2EmpPickerMode = "";
  window._ptwV2EmpCache = [];
  window._raMasterCache = null;

  // بيانات الشاشات المؤقتة
  window._aaV2List = [];
  window._aaV2IndResults = [];
  window._ptw2ActiveAaList = [];
  window._ptw2SelectedRaCodes = [];
  window._ptw2ScopeItems = [];
  window._ptw2Supervisors = [];
  window._ptw2OpenPermits = [];
  window._ptw2CloseSpotChecks = [];
  window._st2AvailablePermits = [];
  window._st2OpenCards = [];
  window._reg2Permits = [];
  window._reg2Starrts = [];

  // ----------------- أدوات مساعدة عامة -----------------
  function getTodayYmd() {
    return new Date().toLocaleDateString("en-CA");
  }

  function getNowTime24() {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  }

  function formatTime24To12(t24) {
    if (!t24) return "";
    const parts = String(t24).split(":");
    if (parts.length < 2) return t24;
    let h = parseInt(parts[0], 10);
    const m = parts[1].substring(0, 2);
    if (isNaN(h)) return t24;
    const ampm = h >= 12 ? "PM" : "AM";
    h = h % 12;
    if (h === 0) h = 12;
    return `${String(h).padStart(2, "0")}:${m} ${ampm}`;
  }

  function getUserProjectsArr() {
    return (typeof initialData !== "undefined" && initialData && Array.isArray(initialData.projects))
      ? initialData.projects
      : [];
  }

  function populateProjectSelect(selId, includeAll) {
    const sel = document.getElementById(selId);
    if (!sel) return;
    const projects = getUserProjectsArr();
    const prevVal = sel.value;
    sel.innerHTML = includeAll
      ? '<option value="ALL">كل المشاريع</option>'
      : '<option value="">-- اختر المشروع --</option>';
    projects.forEach((p) => sel.add(new Option(p, p)));
    if (prevVal && [...sel.options].some((o) => o.value === prevVal)) sel.value = prevVal;
  }

  function compressImageV2(file, maxDim = 1350, quality = 0.68) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (ev) => {
        const img = new Image();
        img.onload = () => {
          let w = img.width, h = img.height;
          if (w > maxDim || h > maxDim) {
            if (w > h) { h = Math.round((h * maxDim) / w); w = maxDim; }
            else { w = Math.round((w * maxDim) / h); h = maxDim; }
          }
          const canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d");
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          const base64 = canvas.toDataURL("image/jpeg", quality);
          const compKB = Math.round((base64.length * 3) / 4 / 1024);
          resolve({ base64, compKB });
        };
        img.onerror = reject;
        img.src = ev.target.result;
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  window.handlePtwV2PhotoInput = async function (slot, inputEl, previewId) {
    const file = inputEl.files && inputEl.files[0];
    const prev = document.getElementById(previewId);
    if (!file || !prev) return;
    prev.innerHTML = '<small style="color:#0056b3;"><i class="fas fa-spinner fa-spin"></i> جاري الضغط...</small>';
    try {
      const { base64, compKB } = await compressImageV2(file);
      window._ptwV2Photos[slot] = base64;
      prev.innerHTML = `
        <div style="display:inline-flex; flex-direction:column; align-items:center; gap:4px;">
          <img src="${base64}" style="max-width:130px; max-height:95px; object-fit:cover; border-radius:6px; border:1px solid #ddd;" />
          <small style="color:#166534; font-weight:bold;">جاهزة (${compKB} KB)</small>
          <button type="button" onclick="window.clearPtwV2Photo('${slot}','${inputEl.id}','${previewId}')"
                  style="background:#dc3545; color:#fff; border:none; padding:2px 8px; border-radius:4px; font-size:0.74rem; cursor:pointer;">إزالة</button>
        </div>`;
    } catch (e) {
      window._ptwV2Photos[slot] = "";
      prev.innerHTML = '<small style="color:red;">فشل قراءة الصورة.</small>';
    }
  };

  window.clearPtwV2Photo = function (slot, inputId, previewId) {
    window._ptwV2Photos[slot] = "";
    const inp = document.getElementById(inputId);
    const prev = document.getElementById(previewId);
    if (inp) inp.value = "";
    if (prev) prev.innerHTML = "";
  };

  async function uploadPhotoToDriveV2(base64, prefix) {
    if (!base64) return "";
    const res = await window.callApi("uploadObservationPhoto", { base64, prefix }, true);
    if (!res || res.status !== "success" || !res.url) {
      throw new Error("فشل رفع الصورة على درايف (" + prefix + ")");
    }
    return res.url;
  }

  function viewPhotosSafe(urls, title) {
    const clean = (urls || []).filter(Boolean);
    if (!clean.length) { alert("لا توجد صور مرفقة."); return; }
    if (typeof window.openChecklistPhotosModal === "function") {
      window.openChecklistPhotosModal(clean, title || "عرض الصور");
    } else {
      window.open(clean[0], "_blank");
    }
  }
  window._viewPtwV2Photos = viewPhotosSafe;

  async function ensureEmployeesLoadedV2() {
    if (window._ptwV2EmpCache.length > 0) return window._ptwV2EmpCache;
    if (Array.isArray(window.ppeEmployees) && window.ppeEmployees.length > 0) {
      window._ptwV2EmpCache = window.ppeEmployees;
      return window._ptwV2EmpCache;
    }
    try {
      const r = await window.callApi("getInventoryInitData", {}, true);
      window._ptwV2EmpCache = (r && r.employees) ? r.employees : [];
      if (window._ptwV2EmpCache.length > 0) window.ppeEmployees = window._ptwV2EmpCache;
    } catch (e) {
      window._ptwV2EmpCache = [];
    }
    return window._ptwV2EmpCache;
  }


  window.openPtwEmpPicker = async function (mode) {
    window._ptwV2EmpPickerMode = mode;
    const modal = document.getElementById("ptw2-emp-modal");
    const inp = document.getElementById("ptw2-emp-search-input");
    const listDiv = document.getElementById("ptw2-emp-picker-list");
    if (!modal || !listDiv) return;
    modal.style.display = "block";
    if (inp) { inp.value = ""; setTimeout(() => inp.focus(), 80); }
    listDiv.innerHTML = '<p style="text-align:center; padding:15px;"><i class="fas fa-spinner fa-spin"></i> جاري تحميل الموظفين...</p>';
    await ensureEmployeesLoadedV2();
    window.filterPtwEmpPicker();
  };

  window.filterPtwEmpPicker = function () {
    const q = (document.getElementById("ptw2-emp-search-input")?.value || "").toLowerCase().trim();
    const listDiv = document.getElementById("ptw2-emp-picker-list");
    if (!listDiv) return;

    const all = window._ptwV2EmpCache || [];
    const matched = all.filter((e) => {
      const id = String(e.id || e.empId || e.Employee_ID || "").toLowerCase();
      const name = String(e.name || e.Employee_Name || "").toLowerCase();
      const job = String(e.job || e.jobTitle || e.JobTitle || "").toLowerCase();
      const proj = String(e.project || e.Current_Project || "").toLowerCase();
      if (!q) return true;
      return name.includes(q) || id.includes(q) || job.includes(q) || proj.includes(q);
    }).slice(0, 60);

    if (matched.length === 0) {
      listDiv.innerHTML = '<p style="text-align:center; padding:15px; color:#666;">لا توجد نتائج مطابقة.</p>';
      return;
    }

    listDiv.innerHTML = matched.map((e) => {
      const id = String(e.id || e.empId || e.Employee_ID || "").replace(/'/g, "");
      const name = String(e.name || e.Employee_Name || "").replace(/'/g, "");
      const job = String(e.job || e.jobTitle || e.JobTitle || "").replace(/'/g, "");
      const proj = String(e.project || e.Current_Project || "");
      return `
        <div onclick="window.selectPtwEmpPickerItem('${id}','${name}','${job}')"
             style="padding:10px 12px; border-bottom:1px solid #f1f5f9; cursor:pointer; display:flex; justify-content:space-between; align-items:center;"
             onmouseover="this.style.background='#f8fafc'" onmouseout="this.style.background='#fff'">
          <div>
            <strong style="color:#1e293b;">${name}</strong>
            <span style="color:#c8102e; font-weight:700; margin-right:6px;">(${id})</span>
            <div style="font-size:0.8rem; color:#64748b;">${job || "-"}${proj ? " — " + proj : ""}</div>
          </div>
          <span class="badge" style="background:#e2e8f0; color:#1e293b;">اختيار</span>
        </div>`;
    }).join("");
  };

  window.selectPtwEmpPickerItem = function (id, name, job) {
    const mode = window._ptwV2EmpPickerMode;
    document.getElementById("ptw2-emp-modal").style.display = "none";

    if (mode === "aa_sewedy") {
      document.getElementById("aa2-sewedy-display").value = `${name} (${id})`;
      document.getElementById("aa2-name").value = name;
      document.getElementById("aa2-nid").value = id;
      document.getElementById("aa2-job").value = job || "";
      document.getElementById("aa2-induction-info").value = "موظف السويدي";
      const isEng = /engineer|مهندس|مدير/i.test(job || "");
      const engSel = document.getElementById("aa2-is-engineer");
      if (engSel) { engSel.value = isEng ? "TRUE" : "FALSE"; window.toggleAaV2EngineerRule(); }
    } else if (mode === "ptw_site_mgr") {
      document.getElementById("ptw2-site-mgr-id").value = id;
      document.getElementById("ptw2-site-mgr-name").value = `${name} (${id})`;
    } else if (mode === "ptw_supervisor") {
      if (!window._ptw2Supervisors.some((s) => s.id === id)) {
        window._ptw2Supervisors.push({ id, name, job });
        renderPtw2SupervisorsChips();
      }
    } else if (mode === "starrt_exec_sup") {
      document.getElementById("st2-exec-sup-id").value = id;
      document.getElementById("st2-exec-sup-name").value = `${name} (${id})`;
    } else if (mode === "ptw_spotcheck_emp") {
      document.getElementById("ptw2-sc-emp-id").value = id;
      document.getElementById("ptw2-sc-emp-name").value = `${name} (${id})`;
    }
  };

  // =================================================================
  // 1. شاشة سجل المعتمدين (PtwAuthApplicants)
  // =================================================================
  window.initPtwAaV2Page = function () {
    populateProjectSelect("aa2-project", false);
    populateProjectSelect("aa2-filter-proj", true);

    const today = getTodayYmd();
    const d = new Date();
    const nextYr = new Date(d.getFullYear() + 1, d.getMonth(), d.getDate()).toLocaleDateString("en-CA");
    if (!document.getElementById("aa2-trn-date").value) document.getElementById("aa2-trn-date").value = today;
    if (!document.getElementById("aa2-val-from").value) document.getElementById("aa2-val-from").value = today;
    if (!document.getElementById("aa2-val-to").value) document.getElementById("aa2-val-to").value = nextYr;

    window.toggleAaV2Affiliation();
    window.toggleAaV2EngineerRule();
    window.loadAaRegistryV2();
  };

    window.toggleAaV2Affiliation = function () {
    const isCont = document.getElementById("aa2-affiliation")?.value === "مقاول";
    document.getElementById("aa2-sewedy-picker-box").style.display = isCont ? "none" : "flex";
    document.getElementById("aa2-contractor-picker-box").style.display = isCont ? "block" : "none";

    // سؤال "هل المرشح مهندس؟" يظهر للمقاول فقط ويختفي تماماً للسويدي
    const engGroup = document.getElementById("aa2-is-engineer-group");
    if (engGroup) engGroup.style.display = isCont ? "block" : "none";

    const compSel = document.getElementById("aa2-company");
    if (compSel) compSel.required = isCont;
    if (isCont) window.handleAaV2ProjectChange();

    window.toggleAaV2EngineerRule();
  };

  window.toggleAaV2EngineerRule = function () {
    const isCont = document.getElementById("aa2-affiliation")?.value === "مقاول";
    const isEng = document.getElementById("aa2-is-engineer")?.value === "TRUE";
    const authBox = document.getElementById("aa2-auth-form-box");
    // مربع التفويض الكتابي يظهر فقط لو كان (مقاول + غير مهندس)
    if (authBox) authBox.style.display = (isCont && !isEng) ? "block" : "none";
  };


  window.handleAaV2ProjectChange = async function () {
    const proj = document.getElementById("aa2-project")?.value;
    const compSel = document.getElementById("aa2-company");
    if (!compSel) return;
    if (!proj) {
      compSel.innerHTML = '<option value="">-- اختر المشروع أولاً --</option>';
      return;
    }
    if (typeof initialData !== "undefined" && initialData && initialData.contractorsByProject && initialData.contractorsByProject[proj]) {
      window.fillSelect(compSel, initialData.contractorsByProject[proj]);
      return;
    }
    compSel.innerHTML = '<option value="">جاري التحميل...</option>';
    try {
      const r = await window.callApi("getContractorsForProject", { projectName: proj }, true);
      window.fillSelect(compSel, r.contractors || []);
    } catch (e) {
      compSel.innerHTML = '<option value="">خطأ في التحميل</option>';
    }
  };

  window.searchAaV2Induction = async function () {
    const project = document.getElementById("aa2-project")?.value || "";
    const company = document.getElementById("aa2-company")?.value || "";
    const query = document.getElementById("aa2-ind-search")?.value.trim() || "";
    const resDiv = document.getElementById("aa2-ind-results");
    if (!resDiv) return;

    resDiv.innerHTML = '<small style="color:#0056b3;"><i class="fas fa-spinner fa-spin"></i> جاري البحث في سجل التوعية (Induction)...</small>';
    try {
      const r = await window.callApi("searchInductedContractorsV2", { project, company, query }, true);
      const list = r.list || [];
      window._aaV2IndResults = list;
      if (list.length === 0) {
        resDiv.innerHTML = '<small style="color:#c8102e;">لم يتم العثور على اسم مطابق في سجل التدريب/التوعية لهذا المقاول. يمكنك إدخال البيانات يدوياً بعد التأكد من حصوله على Induction.</small>';
        return;
      }
      resDiv.innerHTML = `
        <div style="max-height:170px; overflow-y:auto; border:1px solid #cbd5e1; border-radius:6px; background:#fff;">
          ${list.map((x, idx) => `
            <div onclick="window.pickAaV2Inducted(${idx})" style="padding:7px 10px; border-bottom:1px solid #f1f5f9; cursor:pointer; display:flex; justify-content:space-between; align-items:center;"
                 onmouseover="this.style.background='#f0fdf4'" onmouseout="this.style.background='#fff'">
              <div>
                <strong>${x.name}</strong> <span style="color:#0056b3;">(${x.id || "-"})</span> — <small>${x.company}</small>
                <div style="font-size:0.76rem; color:#475569;">${x.inductionTopic} (${x.inductionDate || "-"})</div>
              </div>
              <span class="badge ${x.hasInduction ? "bg-success" : "bg-warning"}">${x.hasInduction ? "Induction ✓" : "تدريب"}</span>
            </div>
          `).join("")}
        </div>`;
    } catch (e) {
      resDiv.innerHTML = `<small style="color:red;">${e.message}</small>`;
    }
  };

  window.pickAaV2Inducted = function (idx) {
    const x = window._aaV2IndResults[idx];
    if (!x) return;
    document.getElementById("aa2-name").value = x.name || "";
    document.getElementById("aa2-nid").value = x.id || "";
    document.getElementById("aa2-induction-info").value = `${x.inductionTopic} (${x.inductionDate || ""})`;
    if (x.company) {
      const sel = document.getElementById("aa2-company");
      if (sel && [...sel.options].some((o) => o.value === x.company)) sel.value = x.company;
    }
    document.getElementById("aa2-ind-results").innerHTML = `<small style="color:#166534; font-weight:bold;">✓ تم اختيار (${x.name}) من سجل التوعية.</small>`;
  };

    window.handleSaveAaV2 = async function (e) {
    e.preventDefault();
    const aff = document.getElementById("aa2-affiliation").value;
    const isCont = aff === "مقاول";
    const isEng = isCont ? (document.getElementById("aa2-is-engineer").value === "TRUE") : true;

    if (!window._ptwV2Photos.aa_exam) {
      alert("إلزامي: يرجى إرفاق صورة ورقة الامتحان.");
      return;
    }
    if (isCont && !isEng && !window._ptwV2Photos.aa_auth) {
      alert("إلزامي: لمندوب المقاول غير المهندس يجب إرفاق صورة التفويض الكتابي (ECTSF.48).");
      return;
    }

    const btn = document.getElementById("aa2-save-btn");
    btn.disabled = true;
    try {
      window.showLoader("جاري رفع صورة الامتحان...");
      const examPhotoUrl = await uploadPhotoToDriveV2(window._ptwV2Photos.aa_exam, `AA_EXAM_${Date.now()}`);

      let authFormUrl = "";
      if (isCont && !isEng && window._ptwV2Photos.aa_auth) {
        window.showLoader("جاري رفع صورة التفويض الكتابي...");
        authFormUrl = await uploadPhotoToDriveV2(window._ptwV2Photos.aa_auth, `AA_AUTH48_${Date.now()}`);
      }

      window.showLoader("جاري تسجيل المعتمد في القاعدة...");
      const aaData = {
        project: document.getElementById("aa2-project").value,
        affiliation: aff,
        companyName: isCont ? document.getElementById("aa2-company").value : "السويدي للكابلات",
        isEngineer: isEng,
        fullName: document.getElementById("aa2-name").value.trim(),
        nationalId: document.getElementById("aa2-nid").value.trim(),
        mobile: document.getElementById("aa2-phone").value.trim(),
        jobTitle: document.getElementById("aa2-job").value.trim(),
        inductionInfo: document.getElementById("aa2-induction-info").value.trim(),
        examScore: document.getElementById("aa2-score").value,
        trainingDate: document.getElementById("aa2-trn-date").value,
        validityFrom: document.getElementById("aa2-val-from").value,
        validityTo: document.getElementById("aa2-val-to").value,
        examPhotoUrl,
        authFormUrl
      };

      const res = await window.callApi("saveAaCandidateV2", { aaData }, true);
      if (res.status !== "success") throw new Error(res.message);

      window.showMessage(document.getElementById("aa2-msg"), res.message, true);
      window.clearPtwV2Photo("aa_exam", "aa2-exam-photo", "aa2-exam-preview");
      window.clearPtwV2Photo("aa_auth", "aa2-auth-photo", "aa2-auth-preview");
      document.getElementById("aa2-form").reset();
      window.initPtwAaV2Page();
    } catch (err) {
      alert("❌ " + err.message);
    } finally {
      window.hideLoader();
      btn.disabled = false;
    }
  };


  window.loadAaRegistryV2 = async function () {
    const cont = document.getElementById("aa2-list-container");
    if (!cont) return;
    const project = document.getElementById("aa2-filter-proj")?.value || "ALL";
    cont.innerHTML = '<p style="text-align:center; padding:18px;"><i class="fas fa-spinner fa-spin"></i> جاري تحميل سجل المعتمدين...</p>';

    try {
      const res = await window.callApi("getAaRegistryV2", { project }, true);
      const list = res.list || [];
      window._aaV2List = list;

      if (!list.length) {
        cont.innerHTML = '<p style="text-align:center; padding:18px; color:#666;">لا يوجد معتمدون مسجلون حالياً.</p>';
        return;
      }

      let html = `
        <table class="results-table" style="font-size:0.85rem;">
          <thead>
            <tr>
              <th>الكود</th>
              <th>الاسم / الهاتف</th>
              <th>الشركة / الصفة</th>
              <th>المشروع</th>
              <th>الامتحان</th>
              <th>المخالفات</th>
              <th>المرفقات</th>
              <th>الحالة</th>
              <th>إجراء</th>
            </tr>
          </thead>
          <tbody>`;

      list.forEach((it, idx) => {
        let badge = `<span class="badge bg-success">معتمد (Active)</span>`;
        if (it.status === "Suspended") badge = `<span class="badge" style="background:#fff3cd; color:#856404;">موقوف (إعادة تأهيل)</span>`;
        else if (it.status === "Disqualified") badge = `<span class="badge bg-danger">مستبعد نهائياً</span>`;
        else if (it.status === "Rejected") badge = `<span class="badge bg-danger">مرفوض (&lt;70%)</span>`;
        else if (it.status === "Expired") badge = `<span class="badge" style="background:#e2e8f0; color:#475569;">منتهي الصلاحية</span>`;

        const filesBtns = [];
        if (it.examPhotoUrl) {
          filesBtns.push(`<button type="button" onclick="window._viewPtwV2Photos([window._aaV2List[${idx}].examPhotoUrl],'امتحان: '+window._aaV2List[${idx}].fullName)" style="background:#0056b3!important;color:#fff!important;border:none!important;border-radius:5px!important;padding:3px 7px!important;font-size:0.75rem!important;cursor:pointer;margin:2px;">الامتحان</button>`);
        }
        if (it.authFormUrl) {
          filesBtns.push(`<button type="button" onclick="window._viewPtwV2Photos([window._aaV2List[${idx}].authFormUrl],'تفويض: '+window._aaV2List[${idx}].fullName)" style="background:#2c2a29!important;color:#fff!important;border:none!important;border-radius:5px!important;padding:3px 7px!important;font-size:0.75rem!important;cursor:pointer;margin:2px;">التفويض</button>`);
        }

        let actions = "";
        if (it.status === "Active") {
          actions += `<button type="button" onclick="window.promptAaVioV2(${idx})" style="background:#dc3545!important;color:#fff!important;border:none!important;border-radius:5px!important;padding:4px 8px!important;font-size:0.76rem!important;cursor:pointer;margin:2px;">مخالفة PTW</button>`;
        }
        if (it.status === "Suspended" || it.status === "Rejected") {
          actions += `<button type="button" onclick="window.promptAaRetrainV2(${idx})" style="background:#1d6f42!important;color:#fff!important;border:none!important;border-radius:5px!important;padding:4px 8px!important;font-size:0.76rem!important;cursor:pointer;margin:2px;">إعادة تأهيل</button>`;
        }

        const warnLast = it.hasBeenRetrained && it.status === "Active"
          ? `<div style="font-size:0.72rem; color:#c8102e; font-weight:bold;">⚠️ إنذار أخير</div>` : "";

        html += `
          <tr>
            <td><strong>${it.aaId}</strong></td>
            <td><strong>${it.fullName}</strong><br><small style="color:#475569;">${it.mobile || "-"} | ${it.nationalId}</small></td>
            <td>${it.company}<br><small style="color:#64748b;">${it.isEngineer ? "مهندس (بدون تفويض)" : "غير مهندس (بتفويض)"}</small></td>
            <td>${it.project}</td>
            <td style="font-weight:bold; color:${it.examScore >= 70 ? "#166534" : "#c8102e"};">${it.examScore}%</td>
            <td style="font-weight:bold; color:${it.violationsCount > 0 ? "#c8102e" : "#333"};">${it.violationsCount}${warnLast}</td>
            <td style="white-space:nowrap;">${filesBtns.join("") || "-"}</td>
            <td>${badge}</td>
            <td style="white-space:nowrap;">${actions || "-"}</td>
          </tr>`;
      });

      html += "</tbody></table>";
      cont.innerHTML = html;
    } catch (e) {
      cont.innerHTML = `<p class="error-message" style="display:block;">${e.message}</p>`;
    }
  };

  window.promptAaVioV2 = async function (idx) {
    const it = window._aaV2List[idx];
    if (!it) return;
    const reason = prompt(`تسجيل مخالفة PTW على (${it.fullName}):\nاكتب سبب المخالفة:`);
    if (!reason || !reason.trim()) return;
    const permitNo = prompt("رقم التصريح (اختياري):") || "";
    try {
      const res = await window.callApi("logAaViolationV2", { aaId: it.aaId, permitNo, reason: reason.trim(), project: it.project });
      alert(res.message);
      window.loadAaRegistryV2();
    } catch (e) { alert("❌ " + e.message); }
  };

  window.promptAaRetrainV2 = async function (idx) {
    const it = window._aaV2List[idx];
    if (!it) return;
    const s = prompt(`إعادة تأهيل (${it.fullName}):\nأدخل نتيجة الامتحان الجديد % (الحد الأدنى 70%):`);
    if (s === null) return;
    try {
      const res = await window.callApi("retrainAaCandidateV2", { aaId: it.aaId, newExamScore: parseFloat(s), retrainDate: getTodayYmd() });
      alert(res.message);
      window.loadAaRegistryV2();
    } catch (e) { alert("❌ " + e.message); }
  };

  // =================================================================
  // 2. تحميل قاعدة تقييم المخاطر (public/ra_master.json) وتوليد الورقتين
  // =================================================================
  async function loadRaMasterJson() {
    if (window._raMasterCache) return window._raMasterCache;
    const resp = await fetch("./ra_master.json");
    if (!resp.ok) throw new Error("تعذر تحميل ملف public/ra_master.json");
    window._raMasterCache = await resp.json();
    return window._raMasterCache;
  }

  function findRaActivityByCode(code) {
    if (!window._raMasterCache) return null;
    for (const sec of window._raMasterCache.sections || []) {
      for (const act of sec.activities || []) {
        if (act.code === code) return { sec, act };
      }
    }
    return null;
  }

  function riskBadgeColor(scoreStr) {
    const n = parseInt(scoreStr, 10) || 0;
    if (n >= 15) return { bg: "#dc2626", fg: "#ffffff" };
    if (n >= 8) return { bg: "#f97316", fg: "#ffffff" };
    if (n >= 4) return { bg: "#facc15", fg: "#1e293b" };
    return { bg: "#16a34a", fg: "#ffffff" };
  }

  function buildSingleRaPageHtml(found, lang, meta) {
    const { sec, act } = found;
    const isAr = lang === "ar";
    const dir = isAr ? "rtl" : "ltr";
    const hazards = isAr ? act.hazardsAr : act.hazardsEn;
    const reqs = isAr ? act.reqsAr : act.reqsEn;
    const title = isAr ? act.titleAr : act.titleEn;
    const secTitle = isAr ? sec.titleAr : sec.titleEn;
    const equip = isAr ? act.equipAr : act.equipEn;

    const projLabel = (meta && meta.project) || (isAr ? "مشروعات تسليم المفتاح – شركة السويدي للكابلات" : "Elsewedy Cables – Turnkey Projects");
    const ptwLabel = (meta && meta.ptwNo) ? ` | PTW: ${meta.ptwNo}` : "";

    let lastStep = "";
    const hazRowsHtml = hazards.map((h) => {
      const showStep = h.step !== lastStep;
      lastStep = h.step;
      const preC = riskBadgeColor(h.pre[2]);
      const postC = riskBadgeColor(h.post[2]);
      return `
        <tr>
          <td style="font-weight:700; background:${showStep ? "#f8fafc" : "#fff"}; vertical-align:top;">${showStep ? h.step : ""}</td>
          <td style="vertical-align:top;">${String(h.hazard || "").replace(/\n/g, "<br>")}</td>
          <td style="vertical-align:top;">${String(h.risk || "").replace(/\n/g, "<br>")}</td>
          <td class="num">${h.pre[0]}</td>
          <td class="num">${h.pre[1]}</td>
          <td class="num" style="background:${preC.bg}; color:${preC.fg}; font-weight:800;">${h.pre[2]}</td>
          <td style="vertical-align:top; line-height:1.45;">${String(h.controls || "").replace(/\n/g, "<br>")}</td>
          <td class="num">${h.post[0]}</td>
          <td class="num">${h.post[1]}</td>
          <td class="num" style="background:${postC.bg}; color:${postC.fg}; font-weight:800;">${h.post[2]}</td>
        </tr>`;
    }).join("");

    const reqRowsHtml = reqs.map((r) => `
      <tr>
        <td style="width:28px; text-align:center; font-weight:800; background:#2c2a29; color:#fff;">${r.n}</td>
        <td style="width:190px; font-weight:700; background:#f1f5f9;">${r.label}</td>
        <td>${r.val}</td>
      </tr>`).join("");

    return `
      <div class="ra-sheet" dir="${dir}">
        <table class="hdr-table">
          <tr>
            <td style="width:18%; background:#c8102e; color:#fff; text-align:center; font-weight:900; font-size:13px;">
              ELSEWEDY CABLES<br><span style="font-size:10px; font-weight:600;">TURNKEY PROJECTS</span>
            </td>
            <td style="width:60%; text-align:center; background:#2c2a29; color:#fff;">
              <div style="font-size:13px; font-weight:800;">${isAr ? "تقييم المخاطر وطريقة العمل الموحّد (MSRA)" : "Master Risk Assessment & Method Statement (MSRA)"}</div>
              <div style="font-size:11px; color:#e2e8f0; margin-top:2px;">${sec.refCode} — ${secTitle}</div>
            </td>
            <td style="width:22%; font-size:10px; background:#f8fafc; line-height:1.5;">
              <b>${isAr ? "كود النشاط:" : "Activity Code:"}</b> ${act.code}<br>
              <b>${isAr ? "الإصدار:" : "Rev:"}</b> 00 | ${window._raMasterCache.date}<br>
              <b>${isAr ? "المرجع:" : "Ref:"}</b> ${window._raMasterCache.docRef}${ptwLabel}
            </td>
          </tr>
          <tr>
            <td colspan="3" style="background:#fff5f5; border-top:2px solid #c8102e; font-size:11.5px;">
              <b style="color:#c8102e;">${isAr ? "المشروع:" : "Project:"}</b> ${projLabel} &nbsp;|&nbsp;
              <b style="color:#c8102e;">${isAr ? "النشاط:" : "Activity:"}</b> ${act.code} – ${title}
            </td>
          </tr>
          ${equip ? `<tr><td colspan="3" style="font-size:10px; background:#fafafa;">${equip}</td></tr>` : ""}
        </table>

        <table class="haz-table">
          <thead>
            <tr>
              <th style="width:12%;">${isAr ? "خطوات العمل" : "Work Steps"}</th>
              <th style="width:14%;">${isAr ? "المخاطر" : "Hazards"}</th>
              <th style="width:11%;">${isAr ? "المخاطرة" : "Risk"}</th>
              <th style="width:3%;">${isAr ? "ح" : "L"}</th>
              <th style="width:3%;">${isAr ? "ش" : "S"}</th>
              <th style="width:3.5%;">${isAr ? "م" : "R"}</th>
              <th style="width:44%;">${isAr ? "التحكم (وفق هرم التحكم)" : "Control Measures (Hierarchy of Controls)"}</th>
              <th style="width:3%;">${isAr ? "ح" : "L"}</th>
              <th style="width:3%;">${isAr ? "ش" : "S"}</th>
              <th style="width:3.5%;">${isAr ? "م" : "R"}</th>
            </tr>
          </thead>
          <tbody>${hazRowsHtml}</tbody>
        </table>

        <table class="req-table">
          <thead>
            <tr><th colspan="3" style="background:#c8102e; color:#fff; text-align:${isAr ? "right" : "left"};">
              ${isAr ? "متطلبات السلامة التشغيلية والتصاريح للنشاط" : "Operational Safety Requirements & Permits"}
            </th></tr>
          </thead>
          <tbody>${reqRowsHtml}</tbody>
        </table>
      </div>`;
  }

  // دالة عامة لفتح/تحميل/طباعة ورقتي الـ RA لأي كود أو مجموعة أكواد (تعمل من كل الشاشات)
  window.downloadRaPagesV2 = async function (codes, lang, meta) {
    try {
      const codeList = Array.isArray(codes) ? codes : [codes];
      if (!codeList.length) { alert("لا توجد بنود تقييم مخاطر مرتبطة بهذا التصريح."); return; }

      window.showLoader("جاري تجهيز صفحات تقييم المخاطر (RA)...");
      await loadRaMasterJson();
      window.hideLoader();

      const pages = [];
      codeList.forEach((c) => {
        const found = findRaActivityByCode(c);
        if (!found) return;
        if (lang === "both") {
          pages.push(buildSingleRaPageHtml(found, "ar", meta));
          pages.push(buildSingleRaPageHtml(found, "en", meta));
        } else {
          pages.push(buildSingleRaPageHtml(found, lang || "ar", meta));
        }
      });

      if (!pages.length) { alert("لم يتم العثور على الأكواد داخل ملف ra_master.json."); return; }

      const win = window.open("", "_blank");
      if (!win) { alert("يرجى السماح بفتح النوافذ المنبثقة (Pop-ups) للطباعة وتحميل الـ PDF."); return; }

      win.document.write(`<!DOCTYPE html>
        <html lang="ar">
        <head>
          <meta charset="UTF-8" />
          <title>Elsewedy RA - ${codeList.join("_")}</title>
          <style>
            @page { size: A4 landscape; margin: 7mm; }
            body { font-family: 'Segoe UI', Tahoma, Arial, sans-serif; margin: 0; padding: 12px; background: #e2e8f0; color: #1e293b; }
            .top-bar { display:flex; justify-content:space-between; align-items:center; background:#2c2a29; color:#fff; padding:10px 16px; border-radius:8px; margin-bottom:14px; }
            .top-bar button { background:#c8102e; color:#fff; border:none; padding:8px 18px; border-radius:6px; font-weight:700; cursor:pointer; font-size:14px; }
            .ra-sheet { background:#fff; padding:10px; margin-bottom:18px; box-shadow:0 2px 8px rgba(0,0,0,0.12); page-break-after:always; }
            .ra-sheet:last-child { page-break-after:auto; }
            table { width:100%; border-collapse:collapse; margin-bottom:8px; }
            th, td { border:1px solid #94a3b8; padding:4px 5px; font-size:9.5px; }
            .haz-table th { background:#2c2a29; color:#fff; font-weight:700; text-align:center; }
            .haz-table td.num { text-align:center; font-weight:700; }
            .req-table td { font-size:9.5px; }
            @media print {
              body { background:#fff; padding:0; }
              .top-bar { display:none !important; }
              .ra-sheet { box-shadow:none; padding:0; margin:0; }
              * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
            }
          </style>
        </head>
        <body>
          <div class="top-bar">
            <div><strong>Elsewedy Cables — Risk Assessment Pack (${codeList.join(", ")})</strong></div>
            <button onclick="window.print()">🖨️ طباعة / حفظ PDF</button>
          </div>
          ${pages.join("")}
        </body>
        </html>`);
      win.document.close();
    } catch (e) {
      window.hideLoader();
      alert("❌ " + e.message);
    }
  };

  // =================================================================
  // 3. شاشة تسجيل تصريح عمل جديد (PtwIssuePermit — التيم ليدر)
  // =================================================================
    // =================================================================
  // 3. شاشة تسجيل تصريح عمل جديد (PtwIssuePermit — التيم ليدر)
  // =================================================================
  window.initPtwIssueV2Page = async function () {
    populateProjectSelect("ptw2-project", false);
    document.getElementById("ptw2-issue-date").value = getTodayYmd();
    document.getElementById("ptw2-issue-time").value = formatTime24To12(getNowTime24());
    document.getElementById("ptw2-hse-leader").value = (typeof currentUser !== "undefined" && currentUser) ? currentUser.username : "";

    const vf = document.getElementById("ptw2-valid-from");
    if (!vf.value) {
      vf.value = getTodayYmd();
      window.autoCalcPtw2ValidTo();
    }

    // إخفاء خانة طالب التصريح لحد ما يتم اختيار الـ AA
    const rr = document.getElementById("ptw2-requester-row");
    if (rr) rr.style.display = "none";

    // تحميل أقسام الـ RA من ra_master.json
    const secSel = document.getElementById("ptw2-ra-section");
    if (secSel && secSel.options.length <= 1) {
      try {
        const ra = await loadRaMasterJson();
        secSel.innerHTML = '<option value="">-- اختر القسم --</option>';
        (ra.sections || []).forEach((s) => {
          secSel.add(new Option(`ق${s.secNum} | ${s.titleAr} (${s.activities.length})`, s.secNum));
        });
      } catch (e) {
        secSel.innerHTML = '<option value="">تعذر تحميل ra_master.json</option>';
      }
    }
  };


  window.autoCalcPtw2ValidTo = function () {
    const vf = document.getElementById("ptw2-valid-from").value;
    const vt = document.getElementById("ptw2-valid-to");
    if (!vf || !vt) return;
    const d = new Date(vf + "T00:00:00");
    d.setDate(d.getDate() + 7);
    const maxStr = d.toLocaleDateString("en-CA");
    vt.min = vf;
    vt.max = maxStr;
    vt.value = maxStr;
  };

  window.handlePtw2ProjectChange = async function () {
    const proj = document.getElementById("ptw2-project").value;
    const serialEl = document.getElementById("ptw2-serial-badge");
    const aaSel = document.getElementById("ptw2-aa-select");
    document.getElementById("ptw2-aa-company").value = "";
    document.getElementById("ptw2-aa-phone").value = "";

    if (!proj) {
      serialEl.textContent = "-- اختر المشروع أولاً --";
      aaSel.innerHTML = '<option value="">-- اختر المشروع أولاً --</option>';
      return;
    }

    serialEl.innerHTML = '<i class="fas fa-spinner fa-spin"></i> جاري توليد السيريال...';
    aaSel.innerHTML = '<option value="">جاري تحميل المعتمدين (Active)...</option>';

    try {
      const [serRes, aaRes] = await Promise.all([
        window.callApi("getNextPtwSerialV2", { project: proj }, true),
        window.callApi("getAaRegistryV2", { project: proj, onlyActive: true }, true)
      ]);

      serialEl.textContent = serRes.serial || "PTW-NEW";
      if (serRes.serverDate) document.getElementById("ptw2-issue-date").value = serRes.serverDate;
      if (serRes.serverTime12H) document.getElementById("ptw2-issue-time").value = serRes.serverTime12H;

      window._ptw2ActiveAaList = aaRes.list || [];
      aaSel.innerHTML = '<option value="">-- اختر مقدم الطلب المعتمد (AA) --</option>';
      if (window._ptw2ActiveAaList.length === 0) {
        aaSel.innerHTML = '<option value="">⚠️ لا يوجد AA معتمدون لهذا المشروع — سجلهم أولاً</option>';
      } else {
        window._ptw2ActiveAaList.forEach((a) => {
          aaSel.add(new Option(`${a.fullName} — ${a.company} (${a.aaId})`, a.aaId));
        });
      }
    } catch (e) {
      serialEl.textContent = "خطأ في التوليد";
      alert(e.message);
    }
  };
  function populatePtw2RequesterDepts() {
    const sel = document.getElementById("ptw2-requester-dept");
    if (!sel) return;
    const rawList = (typeof initialData !== "undefined" && initialData && Array.isArray(initialData.requesters))
      ? initialData.requesters
      : [];
    // استبعاد كلمة "المقاول" من قائمة أقسام السويدي لأنها تتحدد تلقائياً من الـ AA
    const depts = rawList.filter((r) => String(r).trim() !== "المقاول");
    sel.innerHTML = '<option value="">-- اختر القسم طالب التصريح --</option>';
    depts.forEach((d) => sel.add(new Option(d, d)));
  }

  window.handlePtw2AaSelect = function () {
    const id = document.getElementById("ptw2-aa-select").value;
    const found = window._ptw2ActiveAaList.find((a) => a.aaId === id);
    document.getElementById("ptw2-aa-company").value = found ? `${found.company} (${found.affiliation})` : "";
    document.getElementById("ptw2-aa-phone").value = found ? (found.mobile || "-") : "";

    const reqRow = document.getElementById("ptw2-requester-row");
    const deptGrp = document.getElementById("ptw2-req-dept-group");
    const contGrp = document.getElementById("ptw2-req-contractor-group");
    const deptSel = document.getElementById("ptw2-requester-dept");
    const contDisp = document.getElementById("ptw2-req-contractor-display");

    if (!found) {
      if (reqRow) reqRow.style.display = "none";
      if (deptSel) { deptSel.required = false; deptSel.value = ""; }
      return;
    }

    if (reqRow) reqRow.style.display = "flex";
    const isCont = found.affiliation === "مقاول";

    if (isCont) {
      // مقاول: يُعرف تلقائياً من الـ AA بدون اختيار قسم
      if (deptGrp) deptGrp.style.display = "none";
      if (deptSel) { deptSel.required = false; deptSel.value = ""; }
      if (contGrp) contGrp.style.display = "block";
      if (contDisp) contDisp.value = `المقاول — ${found.company}`;
    } else {
      // سويدي: يختار القسم من عمود RequestersList في ConfigData
      populatePtw2RequesterDepts();
      if (contGrp) contGrp.style.display = "none";
      if (deptGrp) deptGrp.style.display = "block";
      if (deptSel) deptSel.required = true;
    }
  };

 

  window.populatePtw2RaActivities = function () {
    const secNum = document.getElementById("ptw2-ra-section").value;
    const actSel = document.getElementById("ptw2-ra-activity");
    actSel.innerHTML = '<option value="">-- اختر النشاط --</option>';
    if (!secNum || !window._raMasterCache) return;
    const sec = (window._raMasterCache.sections || []).find((s) => s.secNum === secNum);
    if (!sec) return;
    sec.activities.forEach((a) => {
      actSel.add(new Option(`${a.code} | ${a.titleAr}`, a.code));
    });
  };

  window.addPtw2RaCode = function () {
    const code = document.getElementById("ptw2-ra-activity").value;
    if (!code) return;
    if (!window._ptw2SelectedRaCodes.includes(code)) {
      window._ptw2SelectedRaCodes.push(code);
      renderPtw2RaChips();
    }
  };

  window.removePtw2RaCode = function (code) {
    window._ptw2SelectedRaCodes = window._ptw2SelectedRaCodes.filter((c) => c !== code);
    renderPtw2RaChips();
  };

  function renderPtw2RaChips() {
    const box = document.getElementById("ptw2-ra-chips");
    if (!box) return;
    if (!window._ptw2SelectedRaCodes.length) {
      box.innerHTML = '<small style="color:#64748b;">لم يتم اختيار بنود تقييم مخاطر بعد.</small>';
      return;
    }
    box.innerHTML = window._ptw2SelectedRaCodes.map((c) => {
      const f = findRaActivityByCode(c);
      const label = f ? `${c} - ${f.act.titleAr.substring(0, 48)}` : c;
      return `
        <span style="display:inline-flex; align-items:center; gap:6px; background:#dbeafe; color:#1e3a8a; padding:5px 10px; border-radius:20px; font-size:0.82rem; font-weight:700;">
          ${label}
          <i class="fas fa-times-circle" style="cursor:pointer; color:#c8102e;" onclick="window.removePtw2RaCode('${c}')"></i>
        </span>`;
    }).join("");
  }

  window.addPtw2ScopeItem = function () {
    const inp = document.getElementById("ptw2-scope-input");
    const txt = (inp?.value || "").trim();
    if (!txt) return;
    window._ptw2ScopeItems.push(txt);
    inp.value = "";
    inp.focus();
    renderPtw2ScopeList();
  };

  window.importStepsFromSelectedRa = function () {
    if (!window._ptw2SelectedRaCodes.length) {
      alert("اختر بند تقييم مخاطر (RA) أولاً لاستيراد خطواته.");
      return;
    }
    let added = 0;
    window._ptw2SelectedRaCodes.forEach((c) => {
      const f = findRaActivityByCode(c);
      if (f && Array.isArray(f.act.stepsAr)) {
        f.act.stepsAr.forEach((st) => {
          if (!window._ptw2ScopeItems.includes(st)) {
            window._ptw2ScopeItems.push(st);
            added++;
          }
        });
      }
    });
    renderPtw2ScopeList();
    if (added === 0) alert("كل خطوات البند المختار مضافة بالفعل.");
  };

  window.removePtw2ScopeItem = function (idx) {
    window._ptw2ScopeItems.splice(idx, 1);
    renderPtw2ScopeList();
  };

  function renderPtw2ScopeList() {
    const box = document.getElementById("ptw2-scope-list");
    if (!box) return;
    if (!window._ptw2ScopeItems.length) {
      box.innerHTML = '<small style="color:#64748b;">أضف بنود العمل (1، 2، 3...) لتظهر كـ Checklist للمشرف في كارت STARRT.</small>';
      return;
    }
    box.innerHTML = window._ptw2ScopeItems.map((txt, idx) => `
      <div style="display:flex; justify-content:space-between; align-items:center; padding:6px 10px; background:#f8fafc; border:1px solid #e2e8f0; border-radius:6px; margin-bottom:5px;">
        <span><strong style="color:#1d6f42;">${idx + 1}.</strong> ${txt}</span>
        <button type="button" onclick="window.removePtw2ScopeItem(${idx})" style="background:#dc3545; color:#fff; border:none; border-radius:4px; padding:2px 8px; cursor:pointer; font-size:0.75rem;">حذف</button>
      </div>`).join("");
  }

  window.removePtw2Supervisor = function (id) {
    window._ptw2Supervisors = window._ptw2Supervisors.filter((s) => s.id !== id);
    renderPtw2SupervisorsChips();
  };

  function renderPtw2SupervisorsChips() {
    const box = document.getElementById("ptw2-supervisors-chips");
    if (!box) return;
    if (!window._ptw2Supervisors.length) {
      box.innerHTML = '<small style="color:#64748b;">لم يتم اختيار مشرفين بعد.</small>';
      return;
    }
    box.innerHTML = window._ptw2Supervisors.map((s) => `
      <span style="display:inline-flex; align-items:center; gap:6px; background:#e2e8f0; color:#1e293b; padding:5px 10px; border-radius:20px; font-size:0.84rem; font-weight:700;">
        ${s.name} (${s.id})
        <i class="fas fa-times-circle" style="cursor:pointer; color:#c8102e;" onclick="window.removePtw2Supervisor('${s.id}')"></i>
      </span>`).join("");
  }

    window.handleCreatePtwV2 = async function (e) {
    e.preventDefault();
    if (!window._ptw2SelectedRaCodes.length) { alert("يرجى إضافة بند تقييم مخاطر (RA) واحد على الأقل."); return; }
    if (!window._ptw2ScopeItems.length) { alert("يرجى إضافة بند واحد على الأقل في وصف الأعمال."); return; }
    if (!window._ptw2Supervisors.length) { alert("يرجى اختيار مشرف متابع واحد على الأقل في القسم 7."); return; }

    const raSummary = window._ptw2SelectedRaCodes.map((c) => {
      const f = findRaActivityByCode(c);
      return f ? `${c}: ${f.act.titleAr}` : c;
    }).join(" | ");

    const ptwData = {
      project: document.getElementById("ptw2-project").value,
      location: document.getElementById("ptw2-location").value.trim(),
      validFrom: document.getElementById("ptw2-valid-from").value,
      validTo: document.getElementById("ptw2-valid-to").value,
      aaId: document.getElementById("ptw2-aa-select").value,
      requesterDept: document.getElementById("ptw2-requester-dept")?.value || "",
      category: document.getElementById("ptw2-category").value,
      raCodes: [...window._ptw2SelectedRaCodes],
      raSummary,
      scopeItems: [...window._ptw2ScopeItems],
      attachmentsNotes: document.getElementById("ptw2-attachments").value.trim(),
      siteManagerId: document.getElementById("ptw2-site-mgr-id").value,
      siteManagerName: document.getElementById("ptw2-site-mgr-name").value,
      supervisors: [...window._ptw2Supervisors]
    };

    const btn = document.getElementById("ptw2-issue-btn");
    btn.disabled = true;
    try {
      const res = await window.callApi("createPtwPermitV2", { ptwData });
      if (res.status !== "success") throw new Error(res.message);

      window.showMessage(document.getElementById("ptw2-issue-msg"), res.message, true);

      // إظهار أزرار تحميل الـ RA للتصريح الصادر للتو
      window._lastIssuedPtwRa = { codes: ptwData.raCodes, project: ptwData.project, ptwNo: res.ptwNo };
      const afterBox = document.getElementById("ptw2-after-save-ra");
      if (afterBox) {
        afterBox.style.display = "block";
        afterBox.innerHTML = `
          <div style="background:#f0fdf4; border:1px solid #86efac; padding:12px; border-radius:8px;">
            <strong style="color:#166534; display:block; margin-bottom:8px;">تم إصدار التصريح (${res.ptwNo}) — تحميل تقييم المخاطر المرفق:</strong>
            <button type="button" class="btn" style="background:#c8102e; margin:3px;" onclick="window.downloadRaPagesV2(window._lastIssuedPtwRa.codes,'ar',window._lastIssuedPtwRa)">📄 تحميل RA (عربي)</button>
            <button type="button" class="btn" style="background:#0056b3; margin:3px;" onclick="window.downloadRaPagesV2(window._lastIssuedPtwRa.codes,'en',window._lastIssuedPtwRa)">📄 Download RA (EN)</button>
            <button type="button" class="btn" style="background:#2c2a29; margin:3px;" onclick="window.downloadRaPagesV2(window._lastIssuedPtwRa.codes,'both',window._lastIssuedPtwRa)">📑 النسختين معاً (عربي + EN)</button>
          </div>`;
      }

      // تفريغ الفورم للتصريح التالي
      window._ptw2SelectedRaCodes = [];
      window._ptw2ScopeItems = [];
      window._ptw2Supervisors = [];
      document.getElementById("ptw2-issue-form").reset();
      renderPtw2RaChips();
      renderPtw2ScopeList();
      renderPtw2SupervisorsChips();
      document.getElementById("ptw2-serial-badge").textContent = "-- اختر المشروع أولاً --";
      const rr = document.getElementById("ptw2-requester-row");
      if (rr) rr.style.display = "none";
      window.initPtwIssueV2Page();
    } catch (err) {
      alert("❌ " + err.message);
    } finally {
      btn.disabled = false;
    }
  };


  // =================================================================
  // 4. شاشة متابعة وإغلاق التصاريح المفتوحة (PtwClosePermit — التيم ليدر)
  // =================================================================
  window.initPtwCloseV2Page = function () {
    populateProjectSelect("ptw2-close-proj", true);
    window.loadOpenPtwListV2();
  };

  window.loadOpenPtwListV2 = async function () {
    const cont = document.getElementById("ptw2-open-list-container");
    if (!cont) return;
    const project = document.getElementById("ptw2-close-proj")?.value || "ALL";
    cont.innerHTML = '<p style="text-align:center; padding:20px;"><i class="fas fa-spinner fa-spin"></i> جاري تحميل التصاريح المفتوحة...</p>';

    try {
      const res = await window.callApi("getOpenPtwListV2", { project, excludeExpired: false }, true);
      const list = res.permits || [];
      window._ptw2OpenPermits = list;

      if (!list.length) {
        cont.innerHTML = '<p style="text-align:center; padding:20px; color:#666;">لا توجد تصاريح مفتوحة أو منتهية بانتظار الإغلاق.</p>';
        return;
      }

      let html = `
        <table class="results-table" style="font-size:0.86rem;">
          <thead>
            <tr>
              <th>رقم التصريح</th>
              <th>المشروع / المكان</th>
              <th>مقدم الطلب (AA)</th>
              <th>الفئة</th>
              <th>الصلاحية (7 أيام)</th>
              <th>أيام STARRT</th>
              <th>الحالة</th>
              <th>إجراء</th>
            </tr>
          </thead>
          <tbody>`;

      list.forEach((p, idx) => {
        const stBadge = p.isExpired
          ? `<span class="badge bg-danger">منتهي الصلاحية (Expired)</span>`
          : `<span class="badge bg-success">ساري (Open)</span>`;

        html += `
          <tr style="${p.isExpired ? "background:#fef2f2;" : ""}">
            <td style="white-space:nowrap;"><strong>${p.ptwNo}</strong></td>
            <td><strong>${p.project}</strong><br><small style="color:#475569;">${p.location}</small></td>
            <td>${p.aaName}<br><small style="color:#64748b;">${p.aaCompany}</small></td>
            <td>${p.category}</td>
            <td style="white-space:nowrap;">${p.validFrom} ⬅️ ${p.validTo}</td>
            <td style="text-align:center; font-weight:bold;">${p.starrtDaysCount} يوم</td>
            <td>${stBadge}</td>
            <td style="white-space:nowrap;">
              <button type="button" onclick="window.openClosePtwModalV2(${idx})"
                      style="background:#c8102e!important; color:#fff!important; border:none!important; border-radius:6px!important; padding:5px 10px!important; font-size:0.8rem!important; cursor:pointer; margin:2px;">
                <i class="fas fa-lock"></i> إغلاق التصريح
              </button>
              <button type="button" onclick="window.downloadRaPagesV2(window._ptw2OpenPermits[${idx}].raCodes,'both',{project:window._ptw2OpenPermits[${idx}].project,ptwNo:window._ptw2OpenPermits[${idx}].ptwNo})"
                      style="background:#0056b3!important; color:#fff!important; border:none!important; border-radius:6px!important; padding:5px 9px!important; font-size:0.8rem!important; cursor:pointer; margin:2px;">
                <i class="fas fa-file-pdf"></i> RA
              </button>
            </td>
          </tr>`;
      });

      html += "</tbody></table>";
      cont.innerHTML = html;
    } catch (e) {
      cont.innerHTML = `<p class="error-message" style="display:block;">${e.message}</p>`;
    }
  };

    window.openClosePtwModalV2 = function (idx) {
    const p = window._ptw2OpenPermits[idx];
    if (!p) return;

    window._ptw2CloseSpotChecks = [];
    window.clearPtwV2Photo("ptw_p1", "ptw2-cl-p1", "ptw2-cl-p1-prev");
    window.clearPtwV2Photo("ptw_p2", "ptw2-cl-p2", "ptw2-cl-p2-prev");
    window.clearPtwV2Photo("ptw_p3", "ptw2-cl-p3", "ptw2-cl-p3-prev");

    document.getElementById("ptw2-cl-title").textContent = `${p.ptwNo} (${p.project})`;
    document.getElementById("ptw2-cl-no").value = p.ptwNo;
    document.getElementById("ptw2-cl-aa-id").value = p.aaId;
    document.getElementById("ptw2-cl-aa-name").value = p.aaName;
    document.getElementById("ptw2-cl-is-expired").value = p.isExpired ? "TRUE" : "FALSE";

    document.getElementById("ptw2-cl-expired-box").style.display = p.isExpired ? "block" : "none";
    const autoNote = document.getElementById("ptw2-cl-auto-time-note");
    if (autoNote) autoNote.style.display = p.isExpired ? "none" : "block";

    document.getElementById("ptw2-cl-exp-reason").value = "";
    document.getElementById("ptw2-cl-date").value = p.isExpired ? getTodayYmd() : "";
    document.getElementById("ptw2-cl-time").value = p.isExpired ? getNowTime24() : "";
    document.getElementById("ptw2-sc-type").value = "Info";
    document.getElementById("ptw2-sc-text").value = "";
    window.togglePtw2ScViolationFields();
    renderPtw2SpotChecksList();

    document.getElementById("ptw2-close-modal").style.display = "block";
  };


  window.togglePtw2ScViolationFields = function () {
    const isVio = document.getElementById("ptw2-sc-type").value === "Violation";
    document.getElementById("ptw2-sc-target-type-wrap").style.display = isVio ? "block" : "none";
    window.togglePtw2ScTargetPicker();
  };

  window.togglePtw2ScTargetPicker = function () {
    const isVio = document.getElementById("ptw2-sc-type").value === "Violation";
    const isEmp = document.getElementById("ptw2-sc-target-type").value === "Employee";
    document.getElementById("ptw2-sc-emp-row").style.display = (isVio && isEmp) ? "flex" : "none";
  };

  window.addPtw2SpotCheckItem = function () {
    const type = document.getElementById("ptw2-sc-type").value;
    const text = document.getElementById("ptw2-sc-text").value.trim();
    if (!text) { alert("اكتب نص الملاحظة أو المخالفة أولاً."); return; }

    let targetType = "Info", targetId = "", targetName = "", location = "";
    if (type === "Violation") {
      targetType = document.getElementById("ptw2-sc-target-type").value;
      if (targetType === "AA") {
        targetId = document.getElementById("ptw2-cl-aa-id").value;
        targetName = document.getElementById("ptw2-cl-aa-name").value;
      } else {
        targetId = document.getElementById("ptw2-sc-emp-id").value;
        targetName = document.getElementById("ptw2-sc-emp-name").value;
        location = document.getElementById("ptw2-sc-loc").value.trim();
        if (!targetId) { alert("يرجى اختيار الموظف من البوب أب."); return; }
      }
    }

    window._ptw2CloseSpotChecks.push({ type, targetType, targetId, targetName, location, text });
    document.getElementById("ptw2-sc-text").value = "";
    renderPtw2SpotChecksList();
  };

  window.removePtw2SpotCheckItem = function (idx) {
    window._ptw2CloseSpotChecks.splice(idx, 1);
    renderPtw2SpotChecksList();
  };

  function renderPtw2SpotChecksList() {
    const box = document.getElementById("ptw2-sc-list");
    if (!box) return;
    if (!window._ptw2CloseSpotChecks.length) {
      box.innerHTML = '<small style="color:#64748b;">لا توجد ملاحظات Spot Check مضافة (اختياري).</small>';
      return;
    }
    box.innerHTML = window._ptw2CloseSpotChecks.map((sc, idx) => {
      const tag = sc.type === "Violation"
        ? `<span class="badge bg-danger">مخالفة على ${sc.targetType === "AA" ? "AA: " : ""}${sc.targetName}</span>`
        : `<span class="badge" style="background:#dbeafe; color:#1e3a8a;">Info</span>`;
      return `
        <div style="display:flex; justify-content:space-between; align-items:center; padding:6px 10px; background:#fff; border:1px solid #e2e8f0; border-radius:6px; margin-bottom:4px;">
          <div>${tag} <span style="margin-right:6px;">${sc.text}</span></div>
          <button type="button" onclick="window.removePtw2SpotCheckItem(${idx})" style="background:#dc3545; color:#fff; border:none; border-radius:4px; padding:2px 7px; font-size:0.74rem; cursor:pointer;">حذف</button>
        </div>`;
    }).join("");
  }
  window.submitClosePtwV2 = async function () {
    const ptwNo = document.getElementById("ptw2-cl-no").value;
    const isExpired = document.getElementById("ptw2-cl-is-expired").value === "TRUE";
    const expiryReason = document.getElementById("ptw2-cl-exp-reason").value.trim();
    const actualCloseDate = document.getElementById("ptw2-cl-date").value;
    const actualCloseTime24 = document.getElementById("ptw2-cl-time").value;

    if (isExpired) {
      if (!expiryReason) {
        alert("⛔ هذا التصريح Expired: يجب كتابة سبب عدم الإغلاق في الموعد المحدد.");
        return;
      }
      if (!actualCloseDate || !actualCloseTime24) {
        alert("⛔ يرجى إدخال التاريخ والوقت الفعلي لإغلاق التصريح.");
        return;
      }
    }
    if (!window._ptwV2Photos.ptw_p1 || !window._ptwV2Photos.ptw_p2 || !window._ptwV2Photos.ptw_p3) {
      alert("إلزامي: يرجى رفع صور الـ 3 ورقات كاملة للتصريح المغلق.");
      return;
    }

    const btn = document.getElementById("ptw2-cl-submit-btn");
    const origBtnHtml = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> جاري الرفع والإغلاق...';

    try {
      window.showLoader("جاري رفع ورقة التصريح (1 من 3)...");
      const photo1Url = await uploadPhotoToDriveV2(window._ptwV2Photos.ptw_p1, `${ptwNo}_P1_${Date.now()}`);
      window.showLoader("جاري رفع ورقة التصريح (2 من 3)...");
      const photo2Url = await uploadPhotoToDriveV2(window._ptwV2Photos.ptw_p2, `${ptwNo}_P2_${Date.now()}`);
      window.showLoader("جاري رفع ورقة التصريح (3 من 3)...");
      const photo3Url = await uploadPhotoToDriveV2(window._ptwV2Photos.ptw_p3, `${ptwNo}_P3_${Date.now()}`);

      window.showLoader("جاري حفظ إغلاق التصريح وتحديث السجلات...");
      const closeData = {
        ptwNo,
        actualCloseDate: isExpired ? actualCloseDate : "",
        actualCloseTime: isExpired ? formatTime24To12(actualCloseTime24) : "",
        expiryReason: isExpired ? expiryReason : "",
        spotChecks: window._ptw2CloseSpotChecks,
        photo1Url, photo2Url, photo3Url
      };

      const res = await window.callApi("closePtwPermitV2", { closeData }, true);
      if (res.status !== "success") throw new Error(res.message);

      document.getElementById("ptw2-close-modal").style.display = "none";
      window.showLoader("جاري تحديث قائمة التصاريح...");
      await window.loadOpenPtwListV2();
      window.hideLoader();
      alert(res.message);
    } catch (e) {
      window.hideLoader();
      alert("❌ " + e.message);
    } finally {
      btn.disabled = false;
      btn.innerHTML = origBtnHtml;
    }
  };


  // =================================================================
  // 5. شاشة تسجيل كارت STARRT اليومي (StarrtNewCard — مشرف السلامة)
  // =================================================================
  window.initStarrtNewCardPage = async function () {
    document.getElementById("st2-date").value = getTodayYmd();
    document.getElementById("st2-hse-sup").value = (typeof currentUser !== "undefined" && currentUser) ? currentUser.username : "";
    if (!document.getElementById("st2-start-time").value) {
      document.getElementById("st2-start-time").value = getNowTime24();
    }

    const sel = document.getElementById("st2-ptw-select");
    sel.innerHTML = '<option value="">جاري تحميل التصاريح السارية (Open)...</option>';
    try {
      // استبعاد التصاريح المنتهية الصلاحية (> 7 أيام) تلقائياً
      const res = await window.callApi("getOpenPtwListV2", { project: "ALL", excludeExpired: true }, true);
      window._st2AvailablePermits = res.permits || [];

      sel.innerHTML = '<option value="">-- اختر تصريح العمل المفتوح --</option>';
      if (!window._st2AvailablePermits.length) {
        sel.innerHTML = '<option value="">⚠️ لا توجد تصاريح سارية حالياً في مشاريعك</option>';
      } else {
        window._st2AvailablePermits.forEach((p) => {
          sel.add(new Option(`${p.ptwNo} | ${p.project} — ${p.aaName} (صالح حتى ${p.validTo})`, p.ptwNo));
        });
      }
    } catch (e) {
      sel.innerHTML = '<option value="">خطأ في تحميل التصاريح</option>';
    }
  };
  window.handleStarrt2PtwSelect = function () {
    const ptwNo = document.getElementById("st2-ptw-select").value;
    const p = window._st2AvailablePermits.find((x) => x.ptwNo === ptwNo);
    const sumBox = document.getElementById("st2-ptw-summary");
    const chkBox = document.getElementById("st2-scope-checklist");
    const supSel = document.getElementById("st2-exec-sup-select");

    if (!p) {
      sumBox.style.display = "none";
      document.getElementById("st2-project").value = "";
      document.getElementById("st2-location").value = "";
      chkBox.innerHTML = '<p style="color:#666; margin:0;">اختر تصريح عمل أولاً لتظهر بنود العمل...</p>';
      if (supSel) supSel.innerHTML = '<option value="">-- اختر تصريح العمل أولاً --</option>';
      return;
    }

    document.getElementById("st2-project").value = p.project;
    document.getElementById("st2-location").value = p.location;

    sumBox.style.display = "block";
    sumBox.innerHTML = `
      <b>التصريح:</b> ${p.ptwNo} &nbsp;|&nbsp; <b>الفئة:</b> ${p.category} &nbsp;|&nbsp;
      <b>مقدم الطلب (AA):</b> ${p.aaName} (${p.aaCompany}) &nbsp;|&nbsp;
      <b>أيام العمل المسجلة حتى الآن:</b> ${p.starrtDaysCount} يوم`;

    // تعبئة قائمة مشرفي التنفيذ حصراً من المشرفين المسجلين في التصريح
    if (supSel) {
      const sups = Array.isArray(p.supervisors) ? p.supervisors : [];
      if (!sups.length) {
        supSel.innerHTML = '<option value="">⚠️ لا يوجد مشرفون مسجلون في هذا التصريح</option>';
      } else {
        supSel.innerHTML = sups.length > 1
          ? '<option value="">-- اختر مشرف التنفيذ من مشرفي التصريح --</option>'
          : "";
        sups.forEach((s) => {
          const label = `${s.name} (${s.id})${s.job ? " - " + s.job : ""}`;
          const opt = new Option(label, s.id);
          opt.dataset.supName = `${s.name} (${s.id})`;
          supSel.add(opt);
        });
        // لو التصريح فيه مشرف واحد بس يتم اختياره تلقائياً
        if (sups.length === 1) supSel.selectedIndex = 0;
      }
    }

    // تنزيل بنود وصف العمل من التصريح كـ Checklist
    const items = p.scopeItems || [];
    if (!items.length) {
      chkBox.innerHTML = '<p style="color:#c8102e;">لا توجد بنود مسجلة في التصريح.</p>';
      return;
    }

    chkBox.innerHTML = items.map((txt, idx) => `
      <label style="display:flex; align-items:flex-start; gap:10px; padding:8px 10px; border:1px solid #e2e8f0; border-radius:6px; margin-bottom:6px; cursor:pointer; background:#f8fafc;">
        <input type="checkbox" class="st2-scope-cb" value="${String(txt).replace(/"/g, "&quot;")}" style="width:18px; height:18px; margin-top:2px; accent-color:#1d6f42;" />
        <span style="font-weight:600; color:#1e293b;">${idx + 1}. ${txt}</span>
      </label>`).join("");
  };

  window.handleCreateStarrtV2 = async function (e) {
    e.preventDefault();
    const ptwNo = document.getElementById("st2-ptw-select").value;
    const checked = [...document.querySelectorAll(".st2-scope-cb:checked")].map((cb) => cb.value);
    if (!checked.length) {
      alert("يرجى التعليم على بند واحد على الأقل من قائمة أعمال اليوم (Checklist).");
      return;
    }

    const supSel = document.getElementById("st2-exec-sup-select");
    const execSupId = supSel ? supSel.value : "";
    if (!execSupId) {
      alert("يرجى اختيار مشرف التنفيذ من قائمة المشرفين المسجلين بالتصريح.");
      return;
    }
    const selectedOpt = supSel.options[supSel.selectedIndex];
    const execSupName = (selectedOpt && selectedOpt.dataset.supName) || (selectedOpt ? selectedOpt.text : "");

    const starrtData = {
      ptwNo,
      location: document.getElementById("st2-location").value.trim(),
      workersCount: document.getElementById("st2-workers").value,
      startTime: formatTime24To12(document.getElementById("st2-start-time").value),
      execSupId,
      execSupName,
      equipmentTools: document.getElementById("st2-equipment").value.trim(),
      selectedScopeItems: checked
    };

    const btn = document.getElementById("st2-save-btn");
    btn.disabled = true;
    try {
      const res = await window.callApi("createStarrtCardV2", { starrtData });
      if (res.status !== "success") throw new Error(res.message);

      window.showMessage(document.getElementById("st2-msg"), res.message, true);

      // إظهار أزرار تحميل ورقتي تقييم المخاطر (RA) الخاصة بالشغلانة فوراً
      const proj = document.getElementById("st2-project").value;
      window._lastStarrtRa = { codes: res.raCodes || [], project: proj, ptwNo: ptwNo };
      const raBox = document.getElementById("st2-after-save-ra");
      if (raBox) {
        raBox.style.display = "block";
        raBox.innerHTML = `
          <strong style="color:#1e3a8a; display:block; margin-bottom:8px;">
            <i class="fas fa-file-download"></i> تحميل تقييم المخاطر (RA) الخاص بالتصريح (${ptwNo}) لإرفاقه مع كارت STARRT:
          </strong>
          <button type="button" class="btn" style="background:#c8102e; margin:3px;" onclick="window.downloadRaPagesV2(window._lastStarrtRa.codes,'ar',window._lastStarrtRa)">📄 تحميل RA (عربي)</button>
          <button type="button" class="btn" style="background:#0056b3; margin:3px;" onclick="window.downloadRaPagesV2(window._lastStarrtRa.codes,'en',window._lastStarrtRa)">📄 Download RA (EN)</button>
          <button type="button" class="btn" style="background:#2c2a29; margin:3px;" onclick="window.downloadRaPagesV2(window._lastStarrtRa.codes,'both',window._lastStarrtRa)">📑 النسختين معاً (ورقتين)</button>`;
      }

      document.getElementById("starrt2-form").reset();
      document.getElementById("st2-ptw-summary").style.display = "none";
      document.getElementById("st2-scope-checklist").innerHTML = '<p style="color:#666; margin:0;">اختر تصريح عمل أولاً لتظهر بنود العمل...</p>';
      if (supSel) supSel.innerHTML = '<option value="">-- اختر تصريح العمل أولاً --</option>';
      window.initStarrtNewCardPage();
    } catch (err) {
      alert("❌ " + err.message);
    } finally {
      btn.disabled = false;
    }
  };


  // =================================================================
  // 6. شاشة متابعة وإغلاق كروت STARRT (StarrtCloseCard — مشرف السلامة)
  // =================================================================
  window.initStarrtCloseV2Page = function () {
    window.loadOpenStarrtListV2();
  };

  window.loadOpenStarrtListV2 = async function () {
    const cont = document.getElementById("st2-open-list-container");
    if (!cont) return;
    cont.innerHTML = '<p style="text-align:center; padding:20px;"><i class="fas fa-spinner fa-spin"></i> جاري تحميل كروت STARRT المفتوحة...</p>';

    try {
      const res = await window.callApi("getOpenStarrtListV2", {}, true);
      const list = res.cards || [];
      window._st2OpenCards = list;

      if (!list.length) {
        cont.innerHTML = '<p style="text-align:center; padding:20px; color:#666;">لا توجد كروت STARRT مفتوحة حالياً.</p>';
        return;
      }

      let html = `
        <table class="results-table" style="font-size:0.86rem;">
          <thead>
            <tr>
              <th>الكود / اليوم</th>
              <th>التصريح / المشروع</th>
              <th>التاريخ والبدء</th>
              <th>العمال / مشرف التنفيذ</th>
              <th>أعمال اليوم</th>
              <th>الحالة</th>
              <th>إجراءات (إغلاق + تحميل RA)</th>
            </tr>
          </thead>
          <tbody>`;

      list.forEach((c, idx) => {
        const badge = c.isExpired
          ? `<span class="badge bg-danger">منتهي (${c.elapsedHrs} ساعة - Expired)</span>`
          : `<span class="badge bg-success">مفتوح (${c.elapsedHrs} ساعة)</span>`;

        html += `
          <tr style="${c.isExpired ? "background:#fef2f2;" : ""}">
            <td><strong>${c.starrtId}</strong><br><small style="color:#1d6f42; font-weight:bold;">يوم رقم ${c.dayNo}</small></td>
            <td><strong>${c.ptwNo}</strong><br><small>${c.project} — ${c.location}</small></td>
            <td style="white-space:nowrap;">${c.cardDate}<br><small>بدء: ${c.startTime}</small></td>
            <td><b>${c.workersCount}</b> عامل<br><small style="color:#475569;">${c.execSupName}</small></td>
            <td style="max-width:220px; font-size:0.8rem;">${(c.selectedScope || []).map((s, i) => `${i + 1}) ${s}`).join("<br>")}</td>
            <td>${badge}</td>
            <td style="white-space:nowrap;">
              <button type="button" onclick="window.openCloseStarrtModalV2(${idx})"
                      style="background:#1d6f42!important; color:#fff!important; border:none!important; border-radius:6px!important; padding:5px 10px!important; font-size:0.8rem!important; cursor:pointer; margin:2px;">
                <i class="fas fa-lock"></i> إغلاق
              </button>
              <button type="button" onclick="window.downloadRaPagesV2(window._st2OpenCards[${idx}].raCodes,'both',{project:window._st2OpenCards[${idx}].project,ptwNo:window._st2OpenCards[${idx}].ptwNo})"
                      style="background:#0056b3!important; color:#fff!important; border:none!important; border-radius:6px!important; padding:5px 9px!important; font-size:0.8rem!important; cursor:pointer; margin:2px;">
                <i class="fas fa-file-download"></i> تحميل RA
              </button>
            </td>
          </tr>`;
      });

      html += "</tbody></table>";
      cont.innerHTML = html;
    } catch (e) {
      cont.innerHTML = `<p class="error-message" style="display:block;">${e.message}</p>`;
    }
  };

  window.openCloseStarrtModalV2 = function (idx) {
    const c = window._st2OpenCards[idx];
    if (!c) return;

    window.clearPtwV2Photo("st_card", "st2-cl-p1", "st2-cl-p1-prev");
    window.clearPtwV2Photo("st_tbt", "st2-cl-p2", "st2-cl-p2-prev");

    document.getElementById("st2-cl-title").textContent = `${c.starrtId} (${c.ptwNo})`;
    document.getElementById("st2-cl-id").value = c.starrtId;
    document.getElementById("st2-cl-is-expired").value = c.isExpired ? "TRUE" : "FALSE";

    document.getElementById("st2-cl-expired-box").style.display = c.isExpired ? "block" : "none";
    const autoNote = document.getElementById("st2-cl-auto-time-note");
    if (autoNote) autoNote.style.display = c.isExpired ? "none" : "block";

    document.getElementById("st2-cl-exp-reason").value = "";
    document.getElementById("st2-cl-date").value = c.isExpired ? getTodayYmd() : "";
    document.getElementById("st2-cl-time").value = c.isExpired ? getNowTime24() : "";

    const curW = document.getElementById("st2-cl-current-workers");
    if (curW) curW.textContent = `(المسجل حالياً: ${c.workersCount} عامل)`;
    const wInp = document.getElementById("st2-cl-workers");
    if (wInp) wInp.value = "";

    document.getElementById("starrt2-close-modal").style.display = "block";
  };

  window.submitCloseStarrtV2 = async function () {
    const starrtId = document.getElementById("st2-cl-id").value;
    const isExpired = document.getElementById("st2-cl-is-expired").value === "TRUE";
    const expiryReason = document.getElementById("st2-cl-exp-reason").value.trim();
    const actualCloseDate = document.getElementById("st2-cl-date").value;
    const actualCloseTime24 = document.getElementById("st2-cl-time").value;
    const updatedWorkersRaw = (document.getElementById("st2-cl-workers")?.value || "").trim();

    if (isExpired) {
      if (!expiryReason) {
        alert("⛔ هذا الكارت تجاوز 12 ساعة (Expired): يجب كتابة سبب التأخير.");
        return;
      }
      if (!actualCloseDate || !actualCloseTime24) {
        alert("⛔ يرجى إدخال التاريخ والوقت الفعلي للإغلاق.");
        return;
      }
    }
    if (updatedWorkersRaw !== "" && (isNaN(parseInt(updatedWorkersRaw, 10)) || parseInt(updatedWorkersRaw, 10) <= 0)) {
      alert("يرجى إدخال رقم صحيح أكبر من الصفر لتحديث عدد العمال، أو اتركه فارغاً.");
      return;
    }
    if (!window._ptwV2Photos.st_card || !window._ptwV2Photos.st_tbt) {
      alert("إلزامي: يرجى رفع صورة كارت STARRT وصورة كشف حضور TBT.");
      return;
    }

    const btn = document.getElementById("st2-cl-submit-btn");
    const origBtnHtml = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> جاري الرفع والإغلاق...';

    try {
      window.showLoader("جاري رفع صورة كارت STARRT (1 من 2)...");
      const starrtPhotoUrl = await uploadPhotoToDriveV2(window._ptwV2Photos.st_card, `${starrtId}_CARD_${Date.now()}`);
      window.showLoader("جاري رفع صورة كشف حضور TBT (2 من 2)...");
      const tbtPhotoUrl = await uploadPhotoToDriveV2(window._ptwV2Photos.st_tbt, `${starrtId}_TBT_${Date.now()}`);

      window.showLoader("جاري إغلاق الكارت وتحديث السجل...");
      const closeData = {
        starrtId,
        actualCloseDate: isExpired ? actualCloseDate : "",
        actualCloseTime: isExpired ? formatTime24To12(actualCloseTime24) : "",
        expiryReason: isExpired ? expiryReason : "",
        updatedWorkers: updatedWorkersRaw !== "" ? parseInt(updatedWorkersRaw, 10) : "",
        starrtPhotoUrl,
        tbtPhotoUrl
      };

      const res = await window.callApi("closeStarrtCardV2", { closeData }, true);
      if (res.status !== "success") throw new Error(res.message);

      document.getElementById("starrt2-close-modal").style.display = "none";
      window.showLoader("جاري تحديث كروت STARRT المفتوحة...");
      await window.loadOpenStarrtListV2();
      window.hideLoader();
      alert(res.message);
    } catch (e) {
      window.hideLoader();
      alert("❌ " + e.message);
    } finally {
      btn.disabled = false;
      btn.innerHTML = origBtnHtml;
    }
  };


  // =================================================================
  // 7. السجل الموحّد للتصاريح والـ STARRT (PtwStarrtRegister — للتيم ليدر)
  // =================================================================
  window.initPtwRegisterV2Page = function () {
    populateProjectSelect("reg2-proj", true);
    window.loadPtwStarrtRegisterV2();
  };

  window.switchPtwRegTab = function (tab) {
    const isPtw = tab === "ptw";
    document.getElementById("reg2-ptw-container").style.display = isPtw ? "block" : "none";
    document.getElementById("reg2-starrt-container").style.display = isPtw ? "none" : "block";
    document.getElementById("reg2-tab-ptw-btn").style.background = isPtw ? "#c8102e" : "#2c2a29";
    document.getElementById("reg2-tab-starrt-btn").style.background = isPtw ? "#2c2a29" : "#1d6f42";
  };

    window.loadPtwStarrtRegisterV2 = async function () {
    const pCont = document.getElementById("reg2-ptw-container");
    const sCont = document.getElementById("reg2-starrt-container");
    pCont.innerHTML = '<p style="text-align:center; padding:20px;"><i class="fas fa-spinner fa-spin"></i> جاري تحميل السجل الموحّد...</p>';

    const filters = {
      project: document.getElementById("reg2-proj")?.value || "ALL",
      status: document.getElementById("reg2-status")?.value || "ALL",
      startDate: document.getElementById("reg2-from")?.value || "",
      endDate: document.getElementById("reg2-to")?.value || ""
    };

    try {
      const res = await window.callApi("getPtwStarrtRegisterV2", { filters }, true);
      window._reg2Permits = res.permits || [];
      window._reg2Starrts = res.starrts || [];

      // جدول التصاريح
      if (!window._reg2Permits.length) {
        pCont.innerHTML = '<p style="text-align:center; padding:20px; color:#666;">لا توجد تصاريح مطابقة.</p>';
      } else {
        pCont.innerHTML = `
          <table class="results-table" style="font-size:0.84rem;">
            <thead>
              <tr>
                <th>رقم التصريح</th>
                <th>المشروع / المكان</th>
                <th>الـ AA / طالب التصريح</th>
                <th>الفئة / الصلاحية</th>
                <th>وصف الأعمال</th>
                <th>أيام العمل</th>
                <th>الحالة والإغلاق</th>
                <th>الصور والـ RA</th>
              </tr>
            </thead>
            <tbody>
              ${window._reg2Permits.map((p, idx) => {
                const stBadge = p.status === "Closed"
                  ? `<span class="badge bg-success">مغلق</span>`
                  : p.status === "Expired"
                    ? `<span class="badge bg-danger">Expired</span>`
                    : `<span class="badge" style="background:#dbeafe; color:#1e3a8a;">Open</span>`;
                const closeInfo = p.actualCloseDate
                  ? `<div style="font-size:0.75rem; color:#475569;">${p.actualCloseDate} ${p.actualCloseTime}</div>` : "";
                const expInfo = p.expiryReason
                  ? `<div style="font-size:0.74rem; color:#c8102e;">سبب التأخير: ${p.expiryReason}</div>` : "";
                const photoBtn = p.photos.length
                  ? `<button type="button" onclick="window._viewPtwV2Photos(window._reg2Permits[${idx}].photos,'تصريح: '+window._reg2Permits[${idx}].ptwNo)" style="background:#2c2a29!important;color:#fff!important;border:none!important;border-radius:5px!important;padding:4px 8px!important;font-size:0.76rem!important;cursor:pointer;margin:2px;">📸 الصور (${p.photos.length})</button>`
                  : `<small style="color:#94a3b8;">بدون صور بعد</small>`;
                const raBtn = (p.raCodes || []).length
                  ? `<button type="button" onclick="window.downloadRaPagesV2(window._reg2Permits[${idx}].raCodes,'both',{project:window._reg2Permits[${idx}].project,ptwNo:window._reg2Permits[${idx}].ptwNo})" style="background:#0056b3!important;color:#fff!important;border:none!important;border-radius:5px!important;padding:4px 8px!important;font-size:0.76rem!important;cursor:pointer;margin:2px;">📄 RA</button>`
                  : "";
                return `
                  <tr>
                    <td style="white-space:nowrap;"><strong>${p.ptwNo}</strong><br><small>${p.issueDate}</small></td>
                    <td><strong>${p.project}</strong><br><small>${p.location}</small></td>
                    <td>
                      <strong>${p.aaName}</strong><br>
                      <small style="color:#0056b3; font-weight:700;">
                        ${p.subcontractorName ? `المقاول: ${p.subcontractorName}` : (p.requesterDept || "السويدي")}
                      </small>
                      <br><small style="color:#64748b;">${p.aaPhone}</small>
                    </td>
                    <td>${p.category}<br><small>${p.validFrom} ⬅️ ${p.validTo}</small></td>
                    <td style="max-width:210px; font-size:0.78rem;">${(p.scopeItems || []).map((s, i) => `${i + 1}) ${s}`).join("<br>")}</td>
                    <td style="text-align:center;"><strong>${p.actualWorkDays}</strong> يوم<br><small>${p.totalWorkers} عامل</small></td>
                    <td>${stBadge}${closeInfo}${expInfo}</td>
                    <td style="white-space:nowrap;">${photoBtn} ${raBtn}</td>
                  </tr>`;
              }).join("")}
            </tbody>
          </table>`;
      }

      // جدول كروت STARRT
      if (!window._reg2Starrts.length) {
        sCont.innerHTML = '<p style="text-align:center; padding:20px; color:#666;">لا توجد كروت STARRT مطابقة.</p>';
      } else {
        sCont.innerHTML = `
          <table class="results-table" style="font-size:0.84rem;">
            <thead>
              <tr>
                <th>كود الكارت / اليوم</th>
                <th>التصريح / المشروع</th>
                <th>التاريخ والوقت</th>
                <th>العمال / مشرف التنفيذ</th>
                <th>المشرف السيفتي</th>
                <th>البنود المنفذة</th>
                <th>الحالة والإغلاق</th>
                <th>الصور</th>
              </tr>
            </thead>
            <tbody>
              ${window._reg2Starrts.map((s, idx) => {
                const stBadge = s.status === "Closed"
                  ? `<span class="badge bg-success">مغلق</span>`
                  : s.status === "Expired"
                    ? `<span class="badge bg-danger">Expired</span>`
                    : `<span class="badge" style="background:#dbeafe; color:#1e3a8a;">Open</span>`;
                const imgs = [s.starrtPhotoUrl, s.tbtPhotoUrl].filter(Boolean);
                const imgBtn = imgs.length
                  ? `<button type="button" onclick="window._viewPtwV2Photos([window._reg2Starrts[${idx}].starrtPhotoUrl,window._reg2Starrts[${idx}].tbtPhotoUrl].filter(Boolean),'STARRT & TBT: '+window._reg2Starrts[${idx}].starrtId)" style="background:#1d6f42!important;color:#fff!important;border:none!important;border-radius:5px!important;padding:4px 8px!important;font-size:0.76rem!important;cursor:pointer;">📸 STARRT + TBT</button>`
                  : `<small style="color:#94a3b8;">-</small>`;
                return `
                  <tr>
                    <td><strong>${s.starrtId}</strong><br><small style="color:#1d6f42;">يوم ${s.dayNo}</small></td>
                    <td><strong>${s.ptwNo}</strong><br><small>${s.project} — ${s.location}</small></td>
                    <td style="white-space:nowrap;">${s.cardDate}<br><small>بدء: ${s.startTime} | سُجل: ${s.sysRegTime}</small></td>
                    <td><b>${s.workersCount}</b> عامل<br><small>${s.execSupName}</small></td>
                    <td>${s.hseSupervisor}</td>
                    <td style="max-width:200px; font-size:0.78rem;">${(s.selectedScope || []).map((t, i) => `${i + 1}) ${t}`).join("<br>")}</td>
                    <td>${stBadge}${s.actualCloseDate ? `<div style="font-size:0.74rem;">${s.actualCloseDate} ${s.actualCloseTime}</div>` : ""}${s.expiryReason ? `<div style="font-size:0.74rem; color:#c8102e;">${s.expiryReason}</div>` : ""}</td>
                    <td style="white-space:nowrap;">${imgBtn}</td>
                  </tr>`;
              }).join("")}
            </tbody>
          </table>`;
      }
    } catch (e) {
      pCont.innerHTML = `<p class="error-message" style="display:block;">${e.message}</p>`;
    }
  };
})();
// =================================================================
// --- وحدة إدارة صلاحيات المستخدمين (الأقسام والمشاريع والـ GPS) ---
// =================================================================
(function () {
  window._uaUsersList = [];
  window._uaAllProjects = [];

  const PRESETS = {
    supervisor: [
      "Dashboard", "StarrtNewCard", "StarrtCloseCard",
      "NewPermit", "ClosePermit",
      "NewObservation", "MyObservations",
      "NewHazard", "MyHazards",
      "PpeTransactions", "ProjectStockReport",
      "NewTraining", "TrainingLog",
      "NewMeeting", "FollowupMeetings",
      "NewFieldChecklist", "OpenFieldChecklists",
      "VehicleRegistration", "VehicleInspection",
      "NewEquipment", "EquipmentInspection",
      "NewNcrViolation", "MyNCRs",
      "AccidentReport", "DailyHseReport",
      "NewScaffold", "ActiveScaffolds"
    ],
    teamleader: [
      "Dashboard", "PtwAuthApplicants", "PtwIssuePermit", "PtwClosePermit", "PtwStarrtRegister",
      "NewPermit", "ClosePermit", "MonitorPermits",
      "NewObservation", "MyObservations", "MonitorObservations",
      "NewHazard", "MyHazards", "MonitorHazards",
      "PpeTransactions", "ProjectStockReport",
      "NewTraining", "TrainingLog",
      "NewMeeting", "FollowupMeetings", "MeetingsLog",
      "KpiEvaluation", "MonitorKPIs", "ContractorEvaluation",
      "NewFieldChecklist", "OpenFieldChecklists", "FieldChecklistsLog",
      "NewContractor", "ContractorAnalytics",
      "VehicleRegistration", "VehicleInspection", "ManageVehicles",
      "NewEquipment", "EquipmentInspection", "ManageEquipment",
      "NewNcrViolation", "MyNCRs", "MonitorNcrViolations",
      "EmployeeReports", "ManageSafetyTeam",
      "AccidentReport", "MonitorAccidents", "MYAccidents",
      "DailyHseReport", "DailyApprovals", "MonitorDailyReports",
      "ProjectsLeaderboard", "SafetyChampions",
      "NewScaffold", "ActiveScaffolds", "MonitorScaffolds"
    ]
  };

  window.initUsersAccessAdminPage = async function () {
    const cont = document.getElementById("ua-users-table-container");
    if (!cont) return;
    cont.innerHTML = '<p style="text-align:center; padding:25px;"><i class="fas fa-spinner fa-spin"></i> جاري تحميل قائمة المستخدمين والصلاحيات...</p>';

    try {
      const res = await window.callApi("getUsersAccessAdminData", {}, true);
      if (res.status !== "success") throw new Error(res.message);

      window._uaUsersList = res.users || [];
      window._uaAllProjects = res.allProjects || [];

      // تعبئة فلتر الأدوار تلقائياً
      const roleSel = document.getElementById("ua-role-filter");
      if (roleSel) {
        const prev = roleSel.value;
        const roles = [...new Set(window._uaUsersList.map((u) => u.role).filter(Boolean))].sort();
        roleSel.innerHTML = '<option value="ALL">كل الأدوار</option>';
        roles.forEach((r) => roleSel.add(new Option(r, r)));
        if (prev && [...roleSel.options].some((o) => o.value === prev)) roleSel.value = prev;
      }

      window.renderUsersAccessTable();
    } catch (e) {
      cont.innerHTML = `<p class="error-message" style="display:block;">${e.message}</p>`;
    }
  };

  window.renderUsersAccessTable = function () {
    const cont = document.getElementById("ua-users-table-container");
    const statsBar = document.getElementById("ua-stats-bar");
    if (!cont) return;

    const q = (document.getElementById("ua-search-input")?.value || "").toLowerCase().trim();
    const roleF = document.getElementById("ua-role-filter")?.value || "ALL";

    const filtered = window._uaUsersList.filter((u) => {
      if (roleF !== "ALL" && u.role !== roleF) return false;
      if (!q) return true;
      return (
        u.username.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.role.toLowerCase().includes(q) ||
        u.projects.toLowerCase().includes(q)
      );
    });

    if (statsBar) {
      const allCount = window._uaUsersList.length;
      const gpsExCount = window._uaUsersList.filter((u) => u.exemptGps).length;
      statsBar.innerHTML = `
        <span><strong>إجمالي المستخدمين:</strong> ${allCount}</span>
        <span>|</span>
        <span><strong>المعروض حالياً:</strong> ${filtered.length}</span>
        <span>|</span>
        <span><strong>مستثنى من GPS:</strong> ${gpsExCount}</span>`;
    }

    if (!filtered.length) {
      cont.innerHTML = '<p style="text-align:center; padding:20px; color:#666;">لا يوجد مستخدمون مطابقون للبحث.</p>';
      return;
    }

    const secNames = window._APP_SECTION_NAMES || {};
    const totalSectionsCount = Object.keys(secNames).length;

    let html = `
      <table class="results-table" style="font-size:0.86rem;">
        <thead>
          <tr>
            <th>المستخدم</th>
            <th>الدور (Role)</th>
            <th>المشاريع المتاحة</th>
            <th>الأقسام الظاهرة</th>
            <th style="text-align:center;">GPS</th>
            <th style="text-align:center;">التحكم</th>
          </tr>
        </thead>
        <tbody>`;

    filtered.forEach((u) => {
      const origIdx = window._uaUsersList.findIndex((x) => x.username === u.username);

      const isAllProj = u.projects.toUpperCase() === "ALL";
      const projList = u.projects ? u.projects.split(",").map((s) => s.trim()).filter(Boolean) : [];
      const projBadge = isAllProj
        ? `<span class="badge bg-success">كل المشاريع (ALL)</span>`
        : projList.length > 0
          ? `<span style="font-weight:600; color:#1e293b;">${projList.slice(0, 3).join("، ")}${projList.length > 3 ? ` <small style="color:#0056b3;">(+${projList.length - 3})</small>` : ""}</span>`
          : `<span class="badge bg-danger">بدون مشاريع</span>`;

      const isAllSec = u.sections.toUpperCase() === "ALL";
      const secList = u.sections ? u.sections.split(",").map((s) => s.trim()).filter(Boolean) : [];
      const secBadge = isAllSec
        ? `<span class="badge bg-success">كل الأقسام (ALL)</span>`
        : `<span class="badge" style="background:#e2e8f0; color:#1e293b;">${secList.length} من ${totalSectionsCount || secList.length} قسم</span>`;

      const gpsBadge = u.exemptGps
        ? `<span class="badge" style="background:#fef3c7; color:#92400e;">مستثنى</span>`
        : `<span class="badge" style="background:#dcfce7; color:#166534;">مطلوب</span>`;

      const firstLoginTag = u.pendingFirstLogin
        ? `<span class="badge" style="background:#fee2e2; color:#991b1b; font-size:0.7rem; margin-right:4px;">دخول أول (NEW)</span>` : "";

      html += `
        <tr>
          <td>
            <strong style="color:#1e293b;">${u.username}</strong>${firstLoginTag}
            ${u.email ? `<div style="font-size:0.76rem; color:#64748b;">${u.email}</div>` : ""}
          </td>
          <td><span style="font-weight:600; color:#0056b3;">${u.role}</span></td>
          <td style="max-width:240px;">${projBadge}</td>
          <td>${secBadge}</td>
          <td style="text-align:center;">${gpsBadge}</td>
          <td style="text-align:center; white-space:nowrap;">
            <button type="button" onclick="window.openEditUserAccessModal(${origIdx})"
                    style="background:#c8102e!important; color:#fff!important; border:none!important; border-radius:6px!important; padding:6px 12px!important; font-size:0.8rem!important; font-weight:700; cursor:pointer;">
              <i class="fas fa-sliders-h"></i> تعديل الصلاحيات
            </button>
          </td>
        </tr>`;
    });

    html += "</tbody></table>";
    cont.innerHTML = html;
  };

  window.switchUaModalTab = function (tab) {
    const isSec = tab === "sections";
    document.getElementById("ua-tab-sections").style.display = isSec ? "block" : "none";
    document.getElementById("ua-tab-projects").style.display = isSec ? "none" : "block";
    document.getElementById("ua-tab-sec-btn").style.background = isSec ? "#c8102e" : "#2c2a29";
    document.getElementById("ua-tab-proj-btn").style.background = isSec ? "#2c2a29" : "#1d6f42";
  };

  window.openEditUserAccessModal = function (idx) {
    const u = window._uaUsersList[idx];
    if (!u) return;

    document.getElementById("ua-ed-title").textContent = u.username;
    document.getElementById("ua-ed-username").value = u.username;
    document.getElementById("ua-ed-role").value = u.role || "";
    document.getElementById("ua-ed-email").value = u.email || "";
    document.getElementById("ua-ed-exempt-gps").checked = !!u.exemptGps;
    document.getElementById("ua-ed-force-logout").checked = false;
    document.getElementById("ua-ed-reset-pass").checked = false;

    const secNames = window._APP_SECTION_NAMES || {};
    const structure = window._APP_SIDEBAR_STRUCTURE || [];

    // 1. بناء مربعات الأقسام مرتبة بنفس مجموعات السايد بار
    const isAllSec = u.sections.toUpperCase() === "ALL";
    const userSecSet = new Set(u.sections.split(",").map((s) => s.trim()).filter(Boolean));
    document.getElementById("ua-ed-sec-all").checked = isAllSec;

    const secGrid = document.getElementById("ua-ed-sections-grid");
    const renderedIds = new Set();
    let secHtml = "";

    // الروابط الفردية (مثل Dashboard)
    const singleLinks = structure.filter((x) => x.type === "link");
    if (singleLinks.length) {
      secHtml += `
        <div style="border:1px solid #cbd5e1; border-radius:8px; padding:10px; background:#fff;">
          <div style="font-weight:800; color:#2c2a29; border-bottom:1px solid #e2e8f0; padding-bottom:6px; margin-bottom:8px;">
            <i class="fas fa-home" style="color:#c8102e;"></i> أقسام رئيسية
          </div>
          ${singleLinks.map((lnk) => {
            renderedIds.add(lnk.id);
            const checked = isAllSec || userSecSet.has(lnk.id);
            return `
              <label style="display:flex; align-items:center; gap:8px; margin-bottom:6px; cursor:pointer; font-size:0.86rem;">
                <input type="checkbox" class="ua-sec-cb" value="${lnk.id}" ${checked ? "checked" : ""} onchange="window.updateUaSelectionCounters()" style="width:16px; height:16px; accent-color:#c8102e;" />
                <span>${secNames[lnk.id] || lnk.id}</span>
              </label>`;
          }).join("")}
        </div>`;
    }

    // المجموعات (مع Checkbox للمجموعة كلها)
    structure.filter((x) => x.type === "group").forEach((grp, gIdx) => {
      const children = grp.children || [];
      children.forEach((cid) => renderedIds.add(cid));
      const allGrpChecked = children.length > 0 && children.every((cid) => isAllSec || userSecSet.has(cid));

      secHtml += `
        <div style="border:1px solid #cbd5e1; border-radius:8px; padding:10px; background:#fff;">
          <label style="display:flex; align-items:center; gap:8px; font-weight:800; color:#1e293b; border-bottom:1px solid #e2e8f0; padding-bottom:6px; margin-bottom:8px; cursor:pointer;">
            <input type="checkbox" class="ua-grp-cb" data-grp="${gIdx}" ${allGrpChecked ? "checked" : ""} onchange="window.toggleUaGroup(${gIdx}, this.checked)" style="width:17px; height:17px; accent-color:#0056b3;" />
            <span><i class="${grp.icon || "fas fa-folder"}" style="color:#c8102e;"></i> ${grp.title}</span>
          </label>
          ${children.map((cid) => {
            const checked = isAllSec || userSecSet.has(cid);
            return `
              <label style="display:flex; align-items:center; gap:8px; margin-bottom:5px; cursor:pointer; font-size:0.84rem; padding-right:6px;">
                <input type="checkbox" class="ua-sec-cb" data-grp="${gIdx}" value="${cid}" ${checked ? "checked" : ""} onchange="window.onUaSectionCbChange(${gIdx})" style="width:15px; height:15px; accent-color:#c8102e;" />
                <span>${secNames[cid] || cid}</span>
              </label>`;
          }).join("")}
        </div>`;
    });

    // أي أقسام إضافية في sectionNames غير موجودة في sidebarStructure
    const orphans = Object.keys(secNames).filter((k) => !renderedIds.has(k));
    if (orphans.length) {
      secHtml += `
        <div style="border:1px solid #cbd5e1; border-radius:8px; padding:10px; background:#fff;">
          <div style="font-weight:800; border-bottom:1px solid #e2e8f0; padding-bottom:6px; margin-bottom:8px;">أقسام أخرى</div>
          ${orphans.map((cid) => `
            <label style="display:flex; align-items:center; gap:8px; margin-bottom:5px; cursor:pointer; font-size:0.84rem;">
              <input type="checkbox" class="ua-sec-cb" value="${cid}" ${isAllSec || userSecSet.has(cid) ? "checked" : ""} onchange="window.updateUaSelectionCounters()" style="width:15px; height:15px; accent-color:#c8102e;" />
              <span>${secNames[cid] || cid}</span>
            </label>`).join("")}
        </div>`;
    }
    secGrid.innerHTML = secHtml;

    // 2. بناء مربعات المشاريع
    const isAllProj = u.projects.toUpperCase() === "ALL";
    const userProjSet = new Set(u.projects.split(",").map((s) => s.trim()).filter(Boolean));
    document.getElementById("ua-ed-proj-all").checked = isAllProj;
    const pSearch = document.getElementById("ua-ed-proj-search");
    if (pSearch) pSearch.value = "";

    // دمج مشاريع ConfigData + أي مشروع قديم لدى المستخدم حتى لا يضيع
    const mergedProjs = [...new Set([...window._uaAllProjects, ...(isAllProj ? [] : [...userProjSet])])].filter(Boolean);
    const projGrid = document.getElementById("ua-ed-projects-grid");
    projGrid.innerHTML = mergedProjs.map((p) => {
      const checked = isAllProj || userProjSet.has(p);
      return `
        <label class="ua-proj-item" data-name="${p.toLowerCase()}" style="display:flex; align-items:center; gap:8px; padding:8px 10px; border:1px solid #e2e8f0; border-radius:6px; background:#fff; cursor:pointer; font-size:0.86rem;">
          <input type="checkbox" class="ua-proj-cb" value="${p.replace(/"/g, "&quot;")}" ${checked ? "checked" : ""} onchange="window.onUaProjectCbChange()" style="width:16px; height:16px; accent-color:#1d6f42;" />
          <span style="font-weight:600;">${p}</span>
        </label>`;
    }).join("");

    window.toggleUaAllSections(isAllSec, true);
    window.toggleUaAllProjects(isAllProj, true);
    window.switchUaModalTab("sections");
    document.getElementById("ua-edit-modal").style.display = "block";
  };

  window.toggleUaAllSections = function (isAll, keepExistingIfFalse) {
    const cbs = document.querySelectorAll(".ua-sec-cb, .ua-grp-cb");
    cbs.forEach((cb) => {
      if (isAll) cb.checked = true;
      else if (!keepExistingIfFalse) cb.checked = false;
      cb.disabled = isAll;
    });
    window.updateUaSelectionCounters();
  };

  window.toggleUaGroup = function (gIdx, checked) {
    document.querySelectorAll(`.ua-sec-cb[data-grp="${gIdx}"]`).forEach((cb) => {
      cb.checked = checked;
    });
    window.updateUaSelectionCounters();
  };

  window.onUaSectionCbChange = function (gIdx) {
    const children = [...document.querySelectorAll(`.ua-sec-cb[data-grp="${gIdx}"]`)];
    const grpCb = document.querySelector(`.ua-grp-cb[data-grp="${gIdx}"]`);
    if (grpCb) grpCb.checked = children.length > 0 && children.every((c) => c.checked);
    window.updateUaSelectionCounters();
  };

  window.applyUaSectionPreset = function (presetKey) {
    const allCb = document.getElementById("ua-ed-sec-all");
    if (allCb) allCb.checked = false;
    window.toggleUaAllSections(false, false);

    const list = PRESETS[presetKey] || [];
    const set = new Set(list);
    document.querySelectorAll(".ua-sec-cb").forEach((cb) => {
      cb.checked = set.has(cb.value);
    });
    document.querySelectorAll(".ua-grp-cb").forEach((gCb) => {
      const gIdx = gCb.dataset.grp;
      const children = [...document.querySelectorAll(`.ua-sec-cb[data-grp="${gIdx}"]`)];
      gCb.checked = children.length > 0 && children.every((c) => c.checked);
    });
    window.updateUaSelectionCounters();
  };

  window.toggleUaAllProjects = function (isAll, keepExistingIfFalse) {
    document.querySelectorAll(".ua-proj-cb").forEach((cb) => {
      if (isAll) cb.checked = true;
      else if (!keepExistingIfFalse) cb.checked = false;
      cb.disabled = isAll;
    });
    window.updateUaSelectionCounters();
  };

  window.clearUaProjectsSelection = function () {
    const allCb = document.getElementById("ua-ed-proj-all");
    if (allCb) allCb.checked = false;
    window.toggleUaAllProjects(false, false);
  };

  window.onUaProjectCbChange = function () {
    window.updateUaSelectionCounters();
  };

  window.filterUaProjCheckboxes = function () {
    const q = (document.getElementById("ua-ed-proj-search")?.value || "").toLowerCase().trim();
    document.querySelectorAll(".ua-proj-item").forEach((el) => {
      el.style.display = (!q || el.dataset.name.includes(q)) ? "flex" : "none";
    });
  };

  window.updateUaSelectionCounters = function () {
    const isAllSec = document.getElementById("ua-ed-sec-all")?.checked;
    const secCnt = isAllSec ? "ALL" : document.querySelectorAll(".ua-sec-cb:checked").length;
    const secSpan = document.getElementById("ua-ed-sec-count");
    if (secSpan) secSpan.textContent = secCnt;

    const isAllProj = document.getElementById("ua-ed-proj-all")?.checked;
    const projCnt = isAllProj ? "ALL" : document.querySelectorAll(".ua-proj-cb:checked").length;
    const projSpan = document.getElementById("ua-ed-proj-count");
    if (projSpan) projSpan.textContent = projCnt;
  };

  window.saveUserAccessChanges = async function () {
    const username = document.getElementById("ua-ed-username").value;
    const isAllSec = document.getElementById("ua-ed-sec-all").checked;
    const isAllProj = document.getElementById("ua-ed-proj-all").checked;

    const sectionsVal = isAllSec
      ? "ALL"
      : [...document.querySelectorAll(".ua-sec-cb:checked")].map((c) => c.value).join(", ");
    const projectsVal = isAllProj
      ? "ALL"
      : [...document.querySelectorAll(".ua-proj-cb:checked")].map((c) => c.value).join(", ");

    const userData = {
      username,
      role: document.getElementById("ua-ed-role").value.trim(),
      email: document.getElementById("ua-ed-email").value.trim(),
      sections: sectionsVal,
      projects: projectsVal,
      exemptGps: document.getElementById("ua-ed-exempt-gps").checked,
      forceLogout: document.getElementById("ua-ed-force-logout").checked,
      resetPassword: document.getElementById("ua-ed-reset-pass").checked
    };

    const btn = document.getElementById("ua-ed-save-btn");
    const origHtml = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> جاري الحفظ...';
    window.showLoader("جاري حفظ صلاحيات المستخدم...");

    try {
      const res = await window.callApi("updateUserAccessAdmin", { userData }, true);
      if (res.status !== "success") throw new Error(res.message);

      document.getElementById("ua-edit-modal").style.display = "none";
      await window.initUsersAccessAdminPage();
      window.hideLoader();
      alert(res.message);
    } catch (e) {
      window.hideLoader();
      alert("❌ " + e.message);
    } finally {
      btn.disabled = false;
      btn.innerHTML = origHtml;
    }
  };

  // --- إنشاء مستخدم جديد ---
  window.openCreateUserModal = function () {
    document.getElementById("ua-new-username").value = "";
    document.getElementById("ua-new-email").value = "";
    document.getElementById("ua-new-role").value = "HSE Supervisor";
    document.getElementById("ua-new-preset").value = "supervisor";
    document.getElementById("ua-new-exempt-gps").checked = false;
    document.getElementById("ua-create-modal").style.display = "block";
  };

  window.submitCreateNewUser = async function () {
    const username = document.getElementById("ua-new-username").value.trim();
    const role = document.getElementById("ua-new-role").value.trim();
    const email = document.getElementById("ua-new-email").value.trim();
    const preset = document.getElementById("ua-new-preset").value;
    const exemptGps = document.getElementById("ua-new-exempt-gps").checked;

    if (!username || !role) {
      alert("يرجى إدخال اسم المستخدم والوظيفة.");
      return;
    }

    let sections = "Dashboard";
    if (preset === "all") sections = "ALL";
    else if (PRESETS[preset]) sections = PRESETS[preset].join(", ");

    const btn = document.getElementById("ua-new-save-btn");
    btn.disabled = true;
    window.showLoader("جاري إنشاء الحساب...");
    try {
      const res = await window.callApi("createUserAccessAdmin", {
        userData: { username, email, role, sections, projects: preset === "all" ? "ALL" : "", exemptGps }
      }, true);
      if (res.status !== "success") throw new Error(res.message);

      document.getElementById("ua-create-modal").style.display = "none";
      await window.initUsersAccessAdminPage();
      window.hideLoader();
      alert(res.message);
    } catch (e) {
      window.hideLoader();
      alert("❌ " + e.message);
    } finally {
      btn.disabled = false;
    }
  };
})();
