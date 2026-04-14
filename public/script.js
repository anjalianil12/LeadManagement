// ============================================================
//  LEAD MANAGEMENT CRM — script.js
//  Firebase Authentication + Firestore Integration
// ============================================================

import {
  auth, db,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  collection, doc, setDoc, getDoc, getDocs,
  addDoc, updateDoc, deleteDoc,
  query, where, serverTimestamp
} from "./firebase.js";

// ============================================================
//  GLOBAL STATE
// ============================================================
var currentUser = null;   // { uid, name, email, role }
var allLeads = [];        // Cached leads from Firestore
var allSalespersons = []; // Cached salespersons from Firestore

// ============================================================
//  UTILITY HELPERS
// ============================================================
function escapeHtml(text) {
  var div = document.createElement("div");
  div.textContent = text || "";
  return div.innerHTML;
}

function showToast(message, type) {
  var toast = document.createElement("div");
  toast.className = "toast " + (type || "");
  toast.textContent = message;
  document.body.appendChild(toast);
  setTimeout(function () { toast.remove(); }, 3000);
}

function canEdit() { return currentUser && (currentUser.role === "admin" || currentUser.role === "sales"); }
function canDelete() { return currentUser && currentUser.role === "admin"; }
function isAdmin() { return currentUser && currentUser.role === "admin"; }

// Salesperson job role labels (NOT system auth roles)
var SP_ROLE_LABELS = {
  "sales_executive": "Sales Executive",
  "sales_manager": "Sales Manager",
  "account_manager": "Account Manager",
  "business_development": "Business Development",
  "team_lead": "Team Lead",
  "regional_manager": "Regional Manager"
};

function formatSpRole(roleValue) {
  return SP_ROLE_LABELS[roleValue] || roleValue || "-";
}

// ============================================================
//  SCREEN MANAGEMENT
// ============================================================
function showLoading()  { document.getElementById("loading-screen").style.display = "flex"; }
function hideLoading()  { document.getElementById("loading-screen").style.display = "none"; }
function showLogin()    { document.getElementById("login-screen").style.display = "flex"; document.getElementById("app-shell").style.display = "none"; }
function showApp()      { document.getElementById("login-screen").style.display = "none"; document.getElementById("app-shell").style.display = "flex"; }

// ============================================================
//  FIREBASE AUTH — LOGIN / SIGNUP / LOGOUT
// ============================================================

// Toggle between login and signup views
document.getElementById("show-signup").addEventListener("click", function (e) {
  e.preventDefault();
  document.getElementById("login-view").style.display = "none";
  document.getElementById("signup-view").style.display = "block";
});

document.getElementById("show-login").addEventListener("click", function (e) {
  e.preventDefault();
  document.getElementById("signup-view").style.display = "none";
  document.getElementById("login-view").style.display = "block";
});

// --- LOGIN ---
document.getElementById("login-form").addEventListener("submit", async function (e) {
  e.preventDefault();
  var email = document.getElementById("login-email").value.trim();
  var password = document.getElementById("login-password").value;
  var errorEl = document.getElementById("login-error");
  errorEl.textContent = "";

  try {
    await signInWithEmailAndPassword(auth, email, password);
    // onAuthStateChanged will handle the rest
  } catch (err) {
    errorEl.textContent = friendlyError(err.code);
  }
});

// --- SIGNUP ---
// All signups create a salesperson account with immediate access.
document.getElementById("signup-form").addEventListener("submit", async function (e) {
  e.preventDefault();
  var name = document.getElementById("signup-name").value.trim();
  var email = document.getElementById("signup-email").value.trim();
  var password = document.getElementById("signup-password").value;
  var errorEl = document.getElementById("signup-error");
  errorEl.textContent = "";

  try {
    var cred = await createUserWithEmailAndPassword(auth, email, password);

    await setDoc(doc(db, "users", cred.user.uid), {
      uid: cred.user.uid,
      name: name,
      email: email,
      role: "sales",
      createdAt: serverTimestamp()
    });

    showToast("Account created! Welcome, " + name, "success");
    // onAuthStateChanged will handle the rest
  } catch (err) {
    errorEl.textContent = friendlyError(err.code);
  }
});

// --- LOGOUT ---
async function handleLogout() {
  await signOut(auth);
  currentUser = null;
  allLeads = [];
  allSalespersons = [];
  showLogin();
  showToast("Logged out", "success");
}

document.getElementById("btn-logout").addEventListener("click", handleLogout);
document.getElementById("btn-logout-top").addEventListener("click", handleLogout);

// Friendly error messages
function friendlyError(code) {
  var map = {
    "auth/user-not-found":        "No account found with this email.",
    "auth/wrong-password":         "Incorrect password.",
    "auth/invalid-credential":     "Invalid email or password.",
    "auth/email-already-in-use":   "This email is already registered.",
    "auth/weak-password":          "Password must be at least 6 characters.",
    "auth/invalid-email":          "Please enter a valid email.",
    "auth/too-many-requests":      "Too many attempts. Try again later."
  };
  return map[code] || "Something went wrong. Please try again.";
}

// ============================================================
//  AUTH STATE LISTENER — runs on page load & login/logout
// ============================================================
onAuthStateChanged(auth, async function (firebaseUser) {
  if (firebaseUser) {
    try {
      var userDoc = await getDoc(doc(db, "users", firebaseUser.uid));
      if (userDoc.exists()) {
        currentUser = userDoc.data();
      } else {
        currentUser = { uid: firebaseUser.uid, name: firebaseUser.email, email: firebaseUser.email, role: "sales" };
      }

      hideLoading();
      showApp();
      applyRoleAccess();
      await loadAllData();
      refreshDashboard();
    } catch (err) {
      console.error("Error loading user profile:", err);
      hideLoading();
      showLogin();
    }
  } else {
    currentUser = null;
    hideLoading();
    showLogin();
  }
});

// ============================================================
//  FIRESTORE DATA — LOAD / SAVE
// ============================================================

// Load all leads and salespersons from Firestore
async function loadAllData() {
  await Promise.all([loadLeads(), loadSalespersons()]);
}

async function loadLeads() {
  try {
    var snapshot = await getDocs(collection(db, "leads"));
    allLeads = [];
    snapshot.forEach(function (docSnap) {
      var data = docSnap.data();
      data.docId = docSnap.id; // Store Firestore document ID
      allLeads.push(data);
    });
  } catch (err) {
    console.error("Error loading leads:", err);
  }
}

async function loadSalespersons() {
  try {
    allSalespersons = [];

    // 1. Load registered sales users from "users" collection
    var usersQuery = query(collection(db, "users"), where("role", "==", "sales"));
    var usersSnap = await getDocs(usersQuery);
    usersSnap.forEach(function (docSnap) {
      var data = docSnap.data();
      data.docId = docSnap.id;
      data.source = "user"; // track origin for proper deletion
      allSalespersons.push(data);
    });

    // 2. Load manually added salespersons from "salespersons" collection
    var spSnap = await getDocs(collection(db, "salespersons"));
    spSnap.forEach(function (docSnap) {
      var data = docSnap.data();
      data.docId = docSnap.id;
      data.source = "manual";
      allSalespersons.push(data);
    });
  } catch (err) {
    console.error("Error loading salespersons:", err);
  }
}

// Get leads visible to current user (role-filtered)
function getVisibleLeads() {
  if (!currentUser) return [];
  if (currentUser.role === "sales") {
    return allLeads.filter(function (l) {
      return l.assignedTo === currentUser.uid || l.assignedToName === currentUser.name;
    });
  }
  return allLeads;
}

// ============================================================
//  ROLE-BASED ACCESS CONTROL
// ============================================================
function applyRoleAccess() {
  if (!currentUser) return;
  var role = currentUser.role;

  document.getElementById("sidebar-user-name").textContent = currentUser.name;
  document.getElementById("sidebar-user-role").textContent = role;
  document.getElementById("sidebar-avatar").textContent = currentUser.name.charAt(0).toUpperCase();
  document.getElementById("topbar-user").textContent = currentUser.name;

  var badge = document.getElementById("topbar-role-badge");
  badge.textContent = role;
  badge.className = "topbar-role-badge role-" + role;

  document.querySelectorAll("[data-role]").forEach(function (el) {
    var required = el.getAttribute("data-role");
    if (required === "admin" && role !== "admin") {
      el.classList.add("role-hidden");
    } else {
      el.classList.remove("role-hidden");
    }
  });
}

// ============================================================
//  SIDEBAR NAVIGATION
// ============================================================
var sidebar = document.getElementById("sidebar");
var overlay = document.getElementById("sidebar-overlay");
var navLinks = document.querySelectorAll(".nav-link");
var pages = document.querySelectorAll(".page");
var pageTitle = document.getElementById("page-title");

var pageTitles = {
  "dashboard": "Dashboard", "all-leads": "All Leads", "add-lead": "Add Lead",
  "salespersons": "Salespersons", "chatbot": "AI Assistant"
};

document.getElementById("hamburger").addEventListener("click", function () {
  sidebar.classList.add("open"); overlay.classList.add("active");
});

function closeSidebar() { sidebar.classList.remove("open"); overlay.classList.remove("active"); }
document.getElementById("sidebar-close").addEventListener("click", closeSidebar);
overlay.addEventListener("click", closeSidebar);

function switchPage(pageId) {
  if (pageId === "add-lead" && !canEdit()) { showToast("No permission to add leads", "error"); return; }
  if (pageId === "salespersons" && !isAdmin()) { showToast("Admin only", "error"); return; }

  navLinks.forEach(function (l) { l.classList.toggle("active", l.getAttribute("data-page") === pageId); });
  pages.forEach(function (p) { p.classList.toggle("active", p.id === "page-" + pageId); });
  pageTitle.textContent = pageTitles[pageId] || "Dashboard";

  if (pageId === "dashboard") refreshDashboard();
  if (pageId === "all-leads") renderLeadsTable("all-leads");
  if (pageId === "salespersons") renderSalespersons();
  if (pageId === "add-lead") populateAssignDropdown();
  closeSidebar();
}

navLinks.forEach(function (link) {
  link.addEventListener("click", function (e) {
    e.preventDefault();
    switchPage(this.getAttribute("data-page"));
  });
});

// ============================================================
//  DASHBOARD VIEW TOGGLE
// ============================================================
var toggleListBtn = document.getElementById("toggle-list");
var toggleKanbanBtn = document.getElementById("toggle-kanban");
var dashListView = document.getElementById("dash-list-view");
var dashKanbanView = document.getElementById("dash-kanban-view");

function switchDashView(view) {
  if (view === "kanban") {
    dashListView.classList.remove("active"); dashKanbanView.classList.add("active");
    toggleListBtn.classList.remove("active"); toggleKanbanBtn.classList.add("active");
    renderKanban();
  } else {
    dashKanbanView.classList.remove("active"); dashListView.classList.add("active");
    toggleKanbanBtn.classList.remove("active"); toggleListBtn.classList.add("active");
    renderLeadsTable("list-view");
  }
  localStorage.setItem("crm_dash_view", view);
}

function refreshDashboard() {
  switchDashView(localStorage.getItem("crm_dash_view") || "list");
}

toggleListBtn.addEventListener("click", function () { switchDashView("list"); });
toggleKanbanBtn.addEventListener("click", function () { switchDashView("kanban"); });

// ============================================================
//  LEADS TABLE
// ============================================================
function renderLeadsTable(pageId) {
  var leads = getVisibleLeads();

  var searchId = pageId === "list-view" ? "list-search" : "all-leads-search";
  var filterId = pageId === "list-view" ? "list-status-filter" : "all-leads-status-filter";
  var tableId  = pageId === "list-view" ? "leads-table" : "all-leads-table";
  var emptyId  = pageId === "list-view" ? "no-leads-msg" : "no-all-leads-msg";

  var searchTerm = document.getElementById(searchId).value.toLowerCase();
  var statusFilter = document.getElementById(filterId).value;

  var filtered = leads.filter(function (lead) {
    var matchSearch = (lead.name || "").toLowerCase().indexOf(searchTerm) !== -1 ||
                      (lead.email || "").toLowerCase().indexOf(searchTerm) !== -1 ||
                      (formatSpRole(lead.jobRole) || "").toLowerCase().indexOf(searchTerm) !== -1;
    var matchStatus = statusFilter === "All" || lead.status === statusFilter;
    return matchSearch && matchStatus;
  });

  var tbody = document.querySelector("#" + tableId + " tbody");
  var emptyMsg = document.getElementById(emptyId);
  tbody.innerHTML = "";

  if (filtered.length === 0) { emptyMsg.style.display = "block"; return; }
  emptyMsg.style.display = "none";

  filtered.forEach(function (lead, i) {
    var row = document.createElement("tr");
    var statusCell, actionsCell;

    if (canEdit()) {
      statusCell =
        '<select class="status-select" data-doc-id="' + lead.docId + '">' +
        ['Lead','Contacted','Confirmed','Paid'].map(function(s) {
          return '<option value="' + s + '"' + (lead.status === s ? ' selected' : '') + '>' + s + '</option>';
        }).join('') + '</select>';
    } else {
      statusCell = '<span class="status-badge status-' + (lead.status || "lead").toLowerCase() + '">' + escapeHtml(lead.status) + '</span>';
    }

    actionsCell = '<div class="action-btns">';
    actionsCell += '<button class="btn btn-whatsapp btn-sm" data-wa-id="' + lead.docId + '">WhatsApp</button>';
    if (canDelete()) {
      actionsCell += '<button class="btn btn-delete btn-sm" data-del-id="' + lead.docId + '">Delete</button>';
    }
    actionsCell += '</div>';

    row.innerHTML =
      "<td>" + (i + 1) + "</td>" +
      "<td>" + escapeHtml(lead.name) + "</td>" +
      "<td>" + escapeHtml(lead.phone) + "</td>" +
      '<td><span class="lead-email-link" data-detail-id="' + lead.docId + '">' + escapeHtml(lead.email) + '</span></td>' +
      "<td>" + escapeHtml(formatSpRole(lead.jobRole || lead.requirement)) + "</td>" +
      "<td>" + statusCell + "</td>" +
      "<td>" + escapeHtml(lead.assignedToName || "-") + "</td>" +
      "<td>" + (lead.date || "") + "</td>" +
      "<td>" + actionsCell + "</td>";

    tbody.appendChild(row);
  });

  // Event delegation for status change
  tbody.querySelectorAll(".status-select").forEach(function (sel) {
    sel.addEventListener("change", function () { handleStatusChange(this.getAttribute("data-doc-id"), this.value); });
  });
  // WhatsApp buttons
  tbody.querySelectorAll("[data-wa-id]").forEach(function (btn) {
    btn.addEventListener("click", function () { handleWhatsApp(this.getAttribute("data-wa-id")); });
  });
  // Delete buttons
  tbody.querySelectorAll("[data-del-id]").forEach(function (btn) {
    btn.addEventListener("click", function () { handleDeleteLead(this.getAttribute("data-del-id")); });
  });
  // Email click → open lead detail
  tbody.querySelectorAll("[data-detail-id]").forEach(function (el) {
    el.addEventListener("click", function () { openLeadDetail(this.getAttribute("data-detail-id")); });
  });
}

// --- Status change (Firestore) ---
async function handleStatusChange(docId, newStatus) {
  try {
    await updateDoc(doc(db, "leads", docId), { status: newStatus });
    // Update local cache
    var lead = allLeads.find(function (l) { return l.docId === docId; });
    if (lead) lead.status = newStatus;
    showToast("Status updated to " + newStatus, "success");
    renderLeadsTable("list-view");
    renderKanban();
    if (document.getElementById("page-all-leads").classList.contains("active")) renderLeadsTable("all-leads");
  } catch (err) {
    showToast("Error updating status: " + err.message, "error");
  }
}

// --- WhatsApp ---
function handleWhatsApp(docId) {
  var lead = allLeads.find(function (l) { return l.docId === docId; });
  if (!lead) return;
  var msg = "Hi " + lead.name + "! Thanks for your interest. How can we help you today?";
  window.open("https://wa.me/" + lead.phone + "?text=" + encodeURIComponent(msg), "_blank");
}

// --- Delete lead (Firestore) ---
async function handleDeleteLead(docId) {
  if (!canDelete()) { showToast("No permission", "error"); return; }
  if (!confirm("Delete this lead?")) return;
  try {
    await deleteDoc(doc(db, "leads", docId));
    allLeads = allLeads.filter(function (l) { return l.docId !== docId; });
    showToast("Lead deleted", "error");
    renderLeadsTable("list-view");
    renderKanban();
    if (document.getElementById("page-all-leads").classList.contains("active")) renderLeadsTable("all-leads");
  } catch (err) {
    showToast("Error deleting: " + err.message, "error");
  }
}

// Filter listeners
document.getElementById("list-search").addEventListener("input", function () { renderLeadsTable("list-view"); });
document.getElementById("list-status-filter").addEventListener("change", function () { renderLeadsTable("list-view"); });
document.getElementById("all-leads-search").addEventListener("input", function () { renderLeadsTable("all-leads"); });
document.getElementById("all-leads-status-filter").addEventListener("change", function () { renderLeadsTable("all-leads"); });

// ============================================================
//  ADD LEAD FORM (Firestore)
// ============================================================
async function populateAssignDropdown() {
  var select = document.getElementById("lead-assign");
  select.innerHTML = '<option value="">-- None --</option>';
  // Use allSalespersons which already has both registered users + manual entries
  allSalespersons.forEach(function (sp) {
    var label = escapeHtml(sp.name || sp.email || "Unknown");
    select.innerHTML += '<option value="' + sp.docId + '" data-name="' + escapeHtml(sp.name || "") + '">' + label + '</option>';
  });
}

document.getElementById("lead-form").addEventListener("submit", async function (e) {
  e.preventDefault();
  if (!canEdit()) { showToast("No permission", "error"); return; }

  var assignSelect = document.getElementById("lead-assign");
  var assignUid = assignSelect.value;
  var assignName = assignSelect.selectedOptions[0] ? (assignSelect.selectedOptions[0].getAttribute("data-name") || "") : "";

  var newLead = {
    name:           document.getElementById("lead-name").value.trim(),
    phone:          document.getElementById("lead-phone").value.trim(),
    email:          document.getElementById("lead-email").value.trim(),
    jobRole:        document.getElementById("lead-jobrole").value,
    status:         document.getElementById("lead-status").value,
    date:           new Date().toISOString().split("T")[0],
    assignedTo:     assignUid,
    assignedToName: assignName,
    createdBy:      currentUser.uid,
    createdAt:      serverTimestamp()
  };

  try {
    var docRef = await addDoc(collection(db, "leads"), newLead);
    newLead.docId = docRef.id;
    allLeads.push(newLead);
    this.reset();
    showToast("Lead added!", "success");
    switchPage("dashboard");
  } catch (err) {
    showToast("Error adding lead: " + err.message, "error");
  }
});

// ============================================================
//  KANBAN BOARD
// ============================================================
function renderKanban() {
  var leads = getVisibleLeads();
  var statuses = ["Lead", "Contacted", "Confirmed", "Paid"];

  statuses.forEach(function (status) {
    var container = document.querySelector('.kanban-cards[data-status="' + status + '"]');
    container.innerHTML = "";
    var statusLeads = leads.filter(function (l) { return l.status === status; });

    var countEl = document.getElementById("count-" + status);
    if (countEl) countEl.textContent = statusLeads.length;

    statusLeads.forEach(function (lead) {
      var card = document.createElement("div");
      card.className = "kanban-card";
      card.setAttribute("data-doc-id", lead.docId);
      card.setAttribute("data-status", lead.status);
      if (canEdit()) card.draggable = true;

      var actionsHtml = '<div class="kanban-card-actions">';
      actionsHtml += '<button class="btn btn-whatsapp btn-sm" data-wa-id="' + lead.docId + '">WhatsApp</button>';
      if (canDelete()) actionsHtml += '<button class="btn btn-delete btn-sm" data-del-id="' + lead.docId + '">Delete</button>';
      actionsHtml += '</div>';

      card.innerHTML =
        '<div class="kanban-card-name clickable" data-detail-id="' + lead.docId + '">' + escapeHtml(lead.name) + '</div>' +
        '<div class="kanban-card-detail">Phone: ' + escapeHtml(lead.phone) + '</div>' +
        '<div class="kanban-card-detail">Role: ' + escapeHtml(formatSpRole(lead.jobRole || lead.requirement)) + '</div>' +
        (lead.assignedToName ? '<div class="kanban-card-detail">Assigned: ' + escapeHtml(lead.assignedToName) + '</div>' : '') +
        actionsHtml;

      if (canEdit()) {
        card.addEventListener("dragstart", function (e) {
          e.dataTransfer.setData("text/plain", lead.docId);
          card.classList.add("dragging");
        });
        card.addEventListener("dragend", function () { card.classList.remove("dragging"); });
      }

      // Button listeners
      // Name click → open lead detail
      var nameEl = card.querySelector("[data-detail-id]");
      if (nameEl) nameEl.addEventListener("click", function (e) { e.stopPropagation(); openLeadDetail(lead.docId); });

      var waBtn = card.querySelector("[data-wa-id]");
      if (waBtn) waBtn.addEventListener("click", function () { handleWhatsApp(lead.docId); });
      var delBtn = card.querySelector("[data-del-id]");
      if (delBtn) delBtn.addEventListener("click", function () { handleDeleteLead(lead.docId); });

      container.appendChild(card);
    });
  });

  // Drop zones
  if (canEdit()) {
    document.querySelectorAll(".kanban-cards").forEach(function (zone) {
      zone.addEventListener("dragover", function (e) { e.preventDefault(); zone.classList.add("drag-over"); });
      zone.addEventListener("dragleave", function () { zone.classList.remove("drag-over"); });
      zone.addEventListener("drop", function (e) {
        e.preventDefault();
        zone.classList.remove("drag-over");
        var docId = e.dataTransfer.getData("text/plain");
        var newStatus = zone.getAttribute("data-status");
        handleStatusChange(docId, newStatus);
      });
    });
  }
}

// ============================================================
//  SALESPERSONS (Simple list from Firestore)
// ============================================================
function renderSalespersons() {
  var tbody = document.querySelector("#sp-table tbody");
  var emptyMsg = document.getElementById("no-sp-msg");
  tbody.innerHTML = "";

  if (allSalespersons.length === 0) { emptyMsg.style.display = "block"; return; }
  emptyMsg.style.display = "none";

  allSalespersons.forEach(function (sp, i) {
    var assignedCount = allLeads.filter(function (l) {
      return l.assignedToName === sp.name || l.assignedTo === sp.docId;
    }).length;
    var sourceLabel = sp.source === "user" ? "Registered" : "Manual";
    var row = document.createElement("tr");
    row.innerHTML =
      "<td>" + (i + 1) + "</td>" +
      "<td>" + escapeHtml(sp.name || "") + "</td>" +
      "<td>" + escapeHtml(sp.email || "") + "</td>" +
      "<td><span class='badge badge-" + sp.source + "'>" + sourceLabel + "</span></td>" +
      "<td>" + assignedCount + "</td>" +
      '<td><button class="btn btn-delete btn-sm" data-sp-del="' + sp.docId + '" data-sp-source="' + sp.source + '">Delete</button></td>';
    tbody.appendChild(row);
  });

  tbody.querySelectorAll("[data-sp-del]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      handleDeleteSP(this.getAttribute("data-sp-del"), this.getAttribute("data-sp-source"));
    });
  });
}

async function handleDeleteSP(docId, source) {
  if (!confirm("Delete this salesperson?")) return;
  try {
    if (source === "user") {
      // Delete from users collection (registered sales user)
      await deleteDoc(doc(db, "users", docId));
    } else {
      // Delete from salespersons collection (manually added)
      await deleteDoc(doc(db, "salespersons", docId));
    }
    allSalespersons = allSalespersons.filter(function (s) { return s.docId !== docId; });
    showToast("Salesperson deleted", "success");
    renderSalespersons();
  } catch (err) {
    showToast("Error: " + err.message, "error");
  }
}

// ============================================================
//  AI CHATBOT
// ============================================================
function addChatBubble(text, sender) {
  var messagesDiv = document.getElementById("chat-messages");
  var bubble = document.createElement("div");
  bubble.className = "chat-bubble " + sender;
  bubble.textContent = text;
  messagesDiv.appendChild(bubble);
  messagesDiv.scrollTop = messagesDiv.scrollHeight;
  return bubble;
}

document.getElementById("chat-form").addEventListener("submit", async function (e) {
  e.preventDefault();
  var input = document.getElementById("chat-input");
  var message = input.value.trim();
  if (!message) return;

  addChatBubble(message, "user");
  input.value = "";
  var loadingBubble = addChatBubble("Thinking...", "loading");

  try {
    var response = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: message, leads: getVisibleLeads() })
    });
    var data = await response.json();
    loadingBubble.remove();
    addChatBubble(data.error ? "Error: " + data.error : data.reply, "ai");
  } catch (err) {
    loadingBubble.remove();
    addChatBubble("Could not reach the server. Make sure it is running.", "ai");
  }
});

// ============================================================
//  LEAD DETAIL VIEW (Modal with Edit/Save/Cancel/Delete)
// ============================================================
var detailOverlay = document.getElementById("lead-detail-overlay");
var detailForm = document.getElementById("lead-detail-form");
var detailEditBtn = document.getElementById("detail-edit-btn");
var detailSaveBtn = document.getElementById("detail-save-btn");
var detailCancelBtn = document.getElementById("detail-cancel-btn");
var detailDeleteBtn = document.getElementById("detail-delete-btn");
var detailCloseBtn = document.getElementById("detail-close");

// Store original values for cancel
var detailOriginalData = {};
var detailIsEditing = false;

// Open the lead detail modal
async function openLeadDetail(docId) {
  var lead = allLeads.find(function (l) { return l.docId === docId; });
  if (!lead) { showToast("Lead not found", "error"); return; }

  // Store original data for cancel
  detailOriginalData = Object.assign({}, lead);

  // Fill form fields
  document.getElementById("detail-doc-id").value = lead.docId;
  document.getElementById("detail-name").value = lead.name || "";
  document.getElementById("detail-phone").value = lead.phone || "";
  document.getElementById("detail-email").value = lead.email || "";
  document.getElementById("detail-jobrole").value = lead.jobRole || lead.requirement || "sales_executive";
  document.getElementById("detail-status").value = lead.status || "Lead";
  document.getElementById("detail-date").value = lead.date || "";

  // Populate assign dropdown
  await populateDetailAssignDropdown(lead.assignedTo || "");

  // Set to read-only mode
  setDetailReadOnly(true);

  // Show/hide buttons based on role
  detailEditBtn.style.display = canEdit() ? "inline-block" : "none";
  detailDeleteBtn.style.display = canDelete() ? "inline-block" : "none";
  detailSaveBtn.classList.add("detail-hidden");
  detailCancelBtn.classList.add("detail-hidden");

  // Show modal
  detailOverlay.classList.add("active");
}

// Populate the assign dropdown in the detail modal
function populateDetailAssignDropdown(selectedValue) {
  var select = document.getElementById("detail-assign");
  select.innerHTML = '<option value="">-- None --</option>';
  allSalespersons.forEach(function (sp) {
    var opt = document.createElement("option");
    opt.value = sp.docId;
    opt.setAttribute("data-name", sp.name || "");
    opt.textContent = sp.name || sp.email || "Unknown";
    if (sp.docId === selectedValue) opt.selected = true;
    select.appendChild(opt);
  });
}

// Toggle read-only mode
function setDetailReadOnly(readOnly) {
  detailIsEditing = !readOnly;
  var inputs = ["detail-name", "detail-phone", "detail-email"];
  var selects = ["detail-jobrole", "detail-status", "detail-assign"];

  inputs.forEach(function (id) {
    var el = document.getElementById(id);
    if (readOnly) { el.setAttribute("readonly", ""); } else { el.removeAttribute("readonly"); }
  });

  selects.forEach(function (id) {
    var el = document.getElementById(id);
    if (readOnly) { el.setAttribute("disabled", ""); } else { el.removeAttribute("disabled"); }
  });
}

// Close modal
function closeLeadDetail() {
  detailOverlay.classList.remove("active");
  detailIsEditing = false;
  setDetailReadOnly(true);
}

detailCloseBtn.addEventListener("click", closeLeadDetail);
detailOverlay.addEventListener("click", function (e) {
  if (e.target === detailOverlay) closeLeadDetail();
});

// Edit button
detailEditBtn.addEventListener("click", function () {
  setDetailReadOnly(false);
  detailEditBtn.style.display = "none";
  detailSaveBtn.classList.remove("detail-hidden");
  detailCancelBtn.classList.remove("detail-hidden");
});

// Cancel button — revert to original values
detailCancelBtn.addEventListener("click", function () {
  document.getElementById("detail-name").value = detailOriginalData.name || "";
  document.getElementById("detail-phone").value = detailOriginalData.phone || "";
  document.getElementById("detail-email").value = detailOriginalData.email || "";
  document.getElementById("detail-jobrole").value = detailOriginalData.jobRole || detailOriginalData.requirement || "sales_executive";
  document.getElementById("detail-status").value = detailOriginalData.status || "Lead";

  // Re-select original assign value
  var assignSelect = document.getElementById("detail-assign");
  var assignVal = detailOriginalData.assignedTo || "";
  for (var i = 0; i < assignSelect.options.length; i++) {
    assignSelect.options[i].selected = (assignSelect.options[i].value === assignVal);
  }

  setDetailReadOnly(true);
  detailEditBtn.style.display = canEdit() ? "inline-block" : "none";
  detailSaveBtn.classList.add("detail-hidden");
  detailCancelBtn.classList.add("detail-hidden");
});

// Save button — update in Firestore
detailForm.addEventListener("submit", async function (e) {
  e.preventDefault();
  if (!detailIsEditing) return;

  var docId = document.getElementById("detail-doc-id").value;
  var assignSelect = document.getElementById("detail-assign");
  var assignUid = assignSelect.value;
  var assignName = assignSelect.selectedOptions[0] ? (assignSelect.selectedOptions[0].getAttribute("data-name") || "") : "";

  var updatedData = {
    name:           document.getElementById("detail-name").value.trim(),
    phone:          document.getElementById("detail-phone").value.trim(),
    email:          document.getElementById("detail-email").value.trim(),
    jobRole:        document.getElementById("detail-jobrole").value,
    status:         document.getElementById("detail-status").value,
    assignedTo:     assignUid,
    assignedToName: assignName
  };

  try {
    await updateDoc(doc(db, "leads", docId), updatedData);

    // Update local cache
    var lead = allLeads.find(function (l) { return l.docId === docId; });
    if (lead) {
      lead.name = updatedData.name;
      lead.phone = updatedData.phone;
      lead.email = updatedData.email;
      lead.jobRole = updatedData.jobRole;
      lead.status = updatedData.status;
      lead.assignedTo = updatedData.assignedTo;
      lead.assignedToName = updatedData.assignedToName;
    }

    showToast("Lead updated successfully!", "success");
    closeLeadDetail();

    // Refresh all views
    renderLeadsTable("list-view");
    renderKanban();
    if (document.getElementById("page-all-leads").classList.contains("active")) renderLeadsTable("all-leads");
  } catch (err) {
    showToast("Error updating lead: " + err.message, "error");
  }
});

// Delete button (admin only)
detailDeleteBtn.addEventListener("click", async function () {
  if (!canDelete()) { showToast("No permission", "error"); return; }
  var docId = document.getElementById("detail-doc-id").value;
  if (!confirm("Are you sure you want to delete this lead?")) return;

  try {
    await deleteDoc(doc(db, "leads", docId));
    allLeads = allLeads.filter(function (l) { return l.docId !== docId; });
    showToast("Lead deleted", "error");
    closeLeadDetail();

    renderLeadsTable("list-view");
    renderKanban();
    if (document.getElementById("page-all-leads").classList.contains("active")) renderLeadsTable("all-leads");
  } catch (err) {
    showToast("Error deleting lead: " + err.message, "error");
  }
});
