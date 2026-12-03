/**
 * assets/js/app.js
 * Pengendali antarmuka Loket Warga & Panel Admin (Dark/Light toggle),
 * Login Google Warga, Tab Backup Data, Pembersihan Vendor Lama (A), dan Impor CSV.
 */

import {
  CSV_COLUMNS,
  readFileAsTextRobust,
  recordsToCsv,
  recordsToOpenJson,
  parseAndValidateMigrationFile,
  buildFaultyCsvDemo,
  triggerDownload
} from "./csv.js";
import {
  LETTER_TYPES,
  PHASE_LABELS,
  ISSUE_LABELS,
  formatLocalTime,
  normalizeIsoSecond
} from "./reconcile.js";
import { createSupabaseAdapter } from "./supabase-adapter.js";
import { createHttpSimAdapter } from "./http-sim-adapter.js";
import { initAssistantWidget } from "./assistant.js";

const THEME_KEY = "ksm_ui_theme_v1";

const LETTER_META = [
  {
    type: LETTER_TYPES[0],
    sub: "Keterangan tempat tinggal fiktif",
    icon: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>'
  },
  {
    type: LETTER_TYPES[1],
    sub: "Pengantar administrasi kependudukan simulasi",
    icon: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/></svg>'
  },
  {
    type: LETTER_TYPES[2],
    sub: "Keterangan usaha mikro skala kelurahan",
    icon: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>'
  },
  {
    type: LETTER_TYPES[3],
    sub: "Keterangan status belum menikah simulasi",
    icon: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><path d="M9 15l2 2 4-4"/></svg>'
  },
  {
    type: LETTER_TYPES[4],
    sub: "Pengantar perpindahan alamat fiktif",
    icon: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg>'
  }
];

const appState = {
  adapter: null,
  config: {},
  activeView:
    window.location.hash === "#admin"
      ? "admin"
      : window.location.hash === "#asisten"
      ? "assistant"
      : "visitor",
  visitorTab: "submit", // "submit" | "list"
  adminTab: "ops",      // "ops" | "backup" | "migration" | "audit"
  visitorSession: null,
  publicState: null,
  myRequests: [],
  lastSubmittedReceipt: null,
  searchFilter: "",
  isAdminAuthed: false,
  adminEmail: null,
  dashboard: null,
  showBackupPreview: false,
  selectedBackupPreview: null,
  // File CSV yang dibaca segera saat dipilih dari File Manager HP/Laptop
  stagedCsvFile: null, // { filename, text, sizeBytes }
  readingCsvPromise: null,
  busy: false
};

function esc(val) {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function initTheme() {
  const saved = localStorage.getItem(THEME_KEY) || "dark";
  applyTheme(saved === "light" ? "light" : "dark");
}

function applyTheme(theme) {
  document.documentElement.setAttribute("data-theme", theme);
  localStorage.setItem(THEME_KEY, theme);
  const label = document.getElementById("themeToggleLabel");
  if (label) {
    label.textContent = theme === "dark" ? "Light" : "Dark";
  }
  const bgVideo = document.getElementById("bgSceneVideo");
  if (bgVideo) {
    const reduced =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (theme === "dark" && !reduced) {
      bgVideo.play().catch(() => {});
    } else {
      bgVideo.pause();
    }
  }
}

function statusBadgeHtml(status) {
  const cls =
    status === "Selesai"
      ? "badge-status-selesai"
      : status === "Diproses"
      ? "badge-status-diproses"
      : "badge-status-diterima";
  const dot =
    status === "Selesai"
      ? "dot-success"
      : status === "Diproses"
      ? "dot-warn"
      : "dot-vendor-a";
  return `<span class="badge ${cls}"><span class="status-dot ${dot}"></span>${esc(status)}</span>`;
}

function vendorBadgeHtml(vendor) {
  if (vendor === "B") {
    return `<span class="badge badge-vendor-b"><span class="status-dot dot-vendor-b"></span>Sistem Vendor B</span>`;
  }
  return `<span class="badge badge-vendor-a"><span class="status-dot dot-vendor-a"></span>Sistem Vendor A</span>`;
}

function showMessage(targetId, type, text) {
  const el = document.getElementById(targetId);
  if (!el) return;
  if (!text) {
    el.className = "msg-box hidden";
    el.textContent = "";
    return;
  }
  el.className = `msg-box msg-${type}`;
  el.textContent = text;
}

function setBusy(flag) {
  appState.busy = flag;
  if (flag) {
    document.querySelectorAll("[data-busy-lock]").forEach((btn) => {
      btn.disabled = true;
    });
  } else {
    document.querySelectorAll("[data-busy-lock]").forEach((btn) => {
      btn.disabled = false;
    });
    if (appState.activeView === "visitor") {
      renderVisitorView();
    } else {
      renderAdminView();
    }
  }
}

async function detectAdapter(cfg) {
  const params = new URLSearchParams(window.location.search);
  const forceLocal = params.get("mode") === "local-sim";
  const isLocalHost =
    window.location.hostname === "127.0.0.1" || window.location.hostname === "localhost";

  if (forceLocal || cfg.MODE === "local-sim" || isLocalHost) {
    try {
      const check = await fetch("/local-api/health");
      if (check.ok) {
        return createHttpSimAdapter("", cfg);
      }
    } catch {
      // Lanjut cek konfigurasi Supabase
    }
  }

  if (
    cfg.MODE === "supabase" &&
    cfg.SUPABASE_URL &&
    cfg.SUPABASE_ANON_KEY &&
    !cfg.SUPABASE_URL.includes("GANTI-ID-PROYEK")
  ) {
    return await createSupabaseAdapter(cfg);
  }

  return null;
}

function syncLetterTiles(selectedValue, disabled = false) {
  const grid = document.getElementById("letterTileGrid");
  if (!grid) return;
  grid.innerHTML = LETTER_META.map((item) => {
    const isSel = item.type === selectedValue;
    return `
      <button type="button" class="letter-tile ${isSel ? "selected" : ""}" data-letter-tile="${esc(item.type)}" ${disabled ? "disabled" : ""}>
        <span class="letter-tile-icon">${item.icon}</span>
        <span>
          <span class="letter-tile-name">${esc(item.type.replace(" (Simulasi)", ""))}</span>
          <span class="letter-tile-sub">${esc(item.sub)}</span>
        </span>
        <span class="letter-tile-check">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
        </span>
      </button>
    `;
  }).join("");
}

function populateLetterTypes() {
  const select = document.getElementById("letterTypeSelect");
  if (!select) return;
  select.innerHTML = LETTER_TYPES.map(
    (t) => `<option value="${esc(t)}">${esc(t)}</option>`
  ).join("");
  syncLetterTiles(select.value, false);
}

function updateTopNav() {
  const btnVisitor = document.getElementById("navVisitorBtn");
  const btnAssistant = document.getElementById("navAssistantBtn");
  const btnAdmin = document.getElementById("navAdminBtn");
  const viewVisitor = document.getElementById("visitorView");
  const viewAssistant = document.getElementById("assistantView");
  const viewAdmin = document.getElementById("adminView");

  btnVisitor.classList.toggle("active", appState.activeView === "visitor");
  btnAssistant?.classList.toggle("active", appState.activeView === "assistant");
  btnAdmin.classList.toggle("active", appState.activeView === "admin");
  viewVisitor.classList.toggle("hidden", appState.activeView !== "visitor");
  viewAssistant?.classList.toggle("hidden", appState.activeView !== "assistant");
  viewAdmin.classList.toggle("hidden", appState.activeView !== "admin");
}

function setVisitorTab(tab) {
  appState.visitorTab = tab;
  document.getElementById("tabVisitorSubmit").classList.toggle("active", tab === "submit");
  document.getElementById("tabVisitorList").classList.toggle("active", tab === "list");
  if (isVisitorAuthorized() && appState.publicState?.phase !== "PORTAL_SHUTDOWN") {
    document.getElementById("visitorSubmitCard").classList.toggle("hidden", tab !== "submit");
    document.getElementById("visitorCheckCard").classList.toggle("hidden", tab !== "list");
  }
}

function setAdminTab(tab) {
  appState.adminTab = tab;
  document.querySelectorAll("[data-admin-tab]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.adminTab === tab);
  });
  document.getElementById("adminPaneOps").classList.toggle("hidden", tab !== "ops");
  document.getElementById("adminPaneBackup").classList.toggle("hidden", tab !== "backup");
  document.getElementById("adminPaneMigration").classList.toggle("hidden", tab !== "migration");
  document.getElementById("adminPaneAudit").classList.toggle("hidden", tab !== "audit");
}

function isVisitorAuthorized() {
  const s = appState.visitorSession;
  if (!s || !s.authenticated) return false;
  if (appState.config.REQUIRE_GOOGLE_LOGIN && s.isAnonymous) return false;
  return true;
}

function renderVisitorView() {
  const st = appState.publicState;
  const banner = document.getElementById("visitorStatusBanner");
  const loginGate = document.getElementById("visitorLoginGate");
  const userStrip = document.getElementById("visitorUserStrip");
  const tabsBar = document.getElementById("visitorTabsBar");
  const submitCard = document.getElementById("visitorSubmitCard");
  const checkCard = document.getElementById("visitorCheckCard");
  const shutdownCard = document.getElementById("visitorShutdownCard");
  const submitBtn = document.getElementById("submitRequestBtn");
  const submitHint = document.getElementById("submitDisabledHint");
  const select = document.getElementById("letterTypeSelect");

  if (st) {
    const phaseClass =
      st.phase === "NORMAL_OPEN"
        ? "phase-open"
        : st.phase === "PORTAL_SHUTDOWN"
        ? "phase-shutdown"
        : "phase-frozen";
    const phaseDot =
      st.phase === "NORMAL_OPEN"
        ? "dot-success"
        : st.phase === "PORTAL_SHUTDOWN"
        ? "dot-danger"
        : "dot-warn";

    banner.className = `status-banner ${phaseClass}`;
    banner.innerHTML = `
      <div class="status-banner-head">
        <span class="status-banner-title">
          <span class="status-dot ${phaseDot}"></span>
          <span>Status Loket: ${esc(PHASE_LABELS[st.phase] || st.phase)}</span>
        </span>
        ${vendorBadgeHtml(st.active_vendor)}
      </div>
      <p>${esc(st.banner_message)}</p>
    `;
  }

  // Jika portal shutdown, tutup seluruh akses pengunjung
  if (st && st.phase === "PORTAL_SHUTDOWN") {
    loginGate.classList.add("hidden");
    userStrip.classList.add("hidden");
    tabsBar.classList.add("hidden");
    submitCard.classList.add("hidden");
    checkCard.classList.add("hidden");
    shutdownCard.classList.remove("hidden");
    return;
  }

  shutdownCard.classList.add("hidden");

  // Opsi 2: Wajib Login Google untuk Warga
  if (!isVisitorAuthorized()) {
    loginGate.classList.remove("hidden");
    userStrip.classList.add("hidden");
    tabsBar.classList.add("hidden");
    submitCard.classList.add("hidden");
    checkCard.classList.add("hidden");
    return;
  }

  loginGate.classList.add("hidden");
  userStrip.classList.remove("hidden");
  const s = appState.visitorSession;
  document.getElementById("visitorUserLabel").textContent = s.email
    ? `${s.displayName && s.displayName !== s.email ? s.displayName + " · " : ""}${s.email}`
    : "Sesi Pengunjung Aktif";

  if (!st) return;

  document.getElementById("visitorCountPill").textContent = String((appState.myRequests || []).length);
  tabsBar.classList.remove("hidden");
  setVisitorTab(appState.visitorTab);

  submitBtn.disabled = !st.can_submit || appState.busy;
  select.disabled = !st.can_submit;
  document.getElementById("simulationNoteInput").disabled = !st.can_submit;
  syncLetterTiles(select.value, !st.can_submit);

  if (!st.can_submit) {
    submitHint.classList.remove("hidden");
    if (st.phase === "MIGRATION_FROZEN") {
      submitHint.textContent =
        "Pengajuan baru sedang dijeda di server selama migrasi berlangsung. Buka tab Surat Saya untuk tetap mengecek status surat Anda.";
    } else if (st.phase === "INTAKE_PAUSED") {
      submitHint.textContent =
        "Pengajuan baru sedang ditutup sementara oleh admin. Anda tetap dapat mengecek status surat di tab Surat Saya.";
    } else {
      submitHint.textContent =
        "Sesi pengajuan belum dibuka oleh admin. Silakan tunggu atau cek kembali sebentar lagi.";
    }
  } else {
    submitHint.classList.add("hidden");
  }

  // Digital ticket receipt
  const receiptBox = document.getElementById("latestReceiptBox");
  if (appState.lastSubmittedReceipt) {
    const r = appState.lastSubmittedReceipt;
    receiptBox.classList.remove("hidden");
    receiptBox.innerHTML = `
      <div class="receipt-head">
        <span class="badge badge-success"><span class="status-dot dot-success"></span>Pengajuan Diterima</span>
        ${vendorBadgeHtml(r.served_by)}
      </div>
      <div class="receipt-number mono" id="receiptRequestNo">${esc(r.request_no)}</div>
      <div style="font-size:0.9rem; font-weight:500; margin-bottom:6px;">${esc(r.letter_type)}</div>
      <div style="font-size:0.8rem; color:var(--text-muted); margin-bottom:12px;">
        Tersimpan pada akun Anda. Tetap dapat dilacak saat halaman dimuat ulang maupun pascamigrasi.
      </div>
      <button type="button" class="btn btn-outline btn-sm" id="btnGoToMyList">Lihat di Surat Saya &rarr;</button>
    `;
    const goBtn = document.getElementById("btnGoToMyList");
    if (goBtn) {
      goBtn.addEventListener("click", () => setVisitorTab("list"));
    }
  } else {
    receiptBox.classList.add("hidden");
  }

  // Request list
  const listEl = document.getElementById("visitorRequestList");
  if (!appState.myRequests || appState.myRequests.length === 0) {
    if (appState.searchFilter) {
      listEl.innerHTML = `
        <div class="msg-box msg-warn" style="margin-bottom:0;">
          Nomor pengajuan <strong class="mono">${esc(appState.searchFilter)}</strong> tidak ditemukan pada akun Anda.
          Demi keamanan, nomor surat saja tidak dapat membuka pengajuan milik warga lain.
        </div>
      `;
    } else {
      listEl.innerHTML = `
        <div style="text-align:center; padding:24px 12px; color:var(--text-muted); font-size:0.87rem;">
          Belum ada pengajuan surat pada akun ini.
        </div>
      `;
    }
    return;
  }

  listEl.innerHTML = appState.myRequests
    .map(
      (req) => `
      <div class="request-card" data-request-no="${esc(req.request_no)}">
        <div class="request-card-top">
          <span class="request-no mono">${esc(req.request_no)}</span>
          <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap;">
            ${statusBadgeHtml(req.status)}
            ${vendorBadgeHtml(req.served_by)}
          </div>
        </div>
        <div style="font-weight:500; font-size:0.92rem;">${esc(req.letter_type)}</div>
        ${
          req.simulation_note
            ? `<div style="font-size:0.82rem; color:var(--text-muted); margin-top:3px;">${esc(req.simulation_note)}</div>`
            : ""
        }
        <div class="request-meta tabular">
          <span>Diajukan: ${esc(formatLocalTime(req.created_at))}</span>
          <span>Diperbarui: ${esc(formatLocalTime(req.updated_at))}</span>
        </div>
      </div>
    `
    )
    .join("");
}

function getRecordsForExportFallback(dashboard) {
  return (dashboard?.vendor_a || []).map((r) => ({
    nomor_pengajuan: r.request_no,
    kode_pemilik: r.owner_ref,
    jenis_surat: r.letter_type,
    catatan_simulasi: r.simulation_note || "",
    status: r.status,
    dibuat_pada: normalizeIsoSecond(r.created_at),
    diperbarui_pada: normalizeIsoSecond(r.updated_at)
  }));
}

function renderAdminView() {
  const loginCard = document.getElementById("adminLoginCard");
  const dashWrap = document.getElementById("adminDashboardWrap");

  if (!appState.isAdminAuthed || !appState.dashboard) {
    loginCard.classList.remove("hidden");
    dashWrap.classList.add("hidden");
    return;
  }

  loginCard.classList.add("hidden");
  dashWrap.classList.remove("hidden");
  setAdminTab(appState.adminTab);

  const d = appState.dashboard;
  const st = d.state;
  const batch = d.active_batch;
  const vendorA = d.vendor_a || [];
  const vendorB = d.vendor_b || [];
  const backups = d.backups || (d.latest_backup ? [d.latest_backup] : []);
  const logs = d.audit_logs || [];

  document.getElementById("adminIdentityText").textContent =
    appState.adminEmail || "Admin Terdaftar";

  // KPIs
  const verBadge = st.last_verified_at
    ? st.last_verified_passed
      ? '<span class="badge badge-success"><span class="status-dot dot-success"></span>LOLOS 100%</span>'
      : '<span class="badge badge-danger"><span class="status-dot dot-danger"></span>GAGAL (DITAHAN)</span>'
    : '<span class="badge badge-neutral"><span class="status-dot dot-neutral"></span>Belum Diverifikasi</span>';

  document.getElementById("adminKpiGrid").innerHTML = `
    <div class="kpi-card">
      <div class="kpi-label">Sumber Aktif</div>
      <div class="kpi-value">${vendorBadgeHtml(st.active_vendor)}</div>
      <div class="kpi-sub">${st.active_vendor === "A" ? "Vendor lama (asal)" : "Vendor baru (pasca-cutover)"}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Status Loket</div>
      <div class="kpi-value" style="font-size:0.94rem;">${esc(PHASE_LABELS[st.phase] || st.phase)}</div>
      <div class="kpi-sub tabular">Versi state #${esc(st.state_version)}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Data A / B / Backup</div>
      <div class="kpi-value mono">${vendorA.length} / ${vendorB.length} / ${backups.length}</div>
      <div class="kpi-sub">Himpunan terpisah &amp; cadangan</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Verifikasi A vs B</div>
      <div class="kpi-value">${verBadge}</div>
      <div class="kpi-sub">${st.last_import_filename ? `File: ${esc(st.last_import_filename)}` : "Belum ada impor CSV"}</div>
    </div>
  `;

  // Session controls
  const isFrozen = st.phase === "MIGRATION_FROZEN";
  const cutoverDone = st.active_vendor === "B" && st.migration_step === "CUTOVER_DONE";
  document.getElementById("btnOpenIntake").disabled = isFrozen || st.phase === "NORMAL_OPEN";
  document.getElementById("btnPauseIntake").disabled = st.phase === "INTAKE_PAUSED" || isFrozen;
  document.getElementById("btnShutdownPortal").disabled = st.phase === "PORTAL_SHUTDOWN";

  // Tombol Hapus Data Vendor Lama (A) — HANYA tampil/aktif setelah cutover ke B berhasil!
  const btnPurgeOps = document.getElementById("btnPurgeVendorA");
  const purgeBoxMig = document.getElementById("postCutoverPurgeBox");
  const btnPurgeMig = document.getElementById("btnPurgeVendorAMig");

  if (cutoverDone) {
    btnPurgeOps.classList.remove("hidden");
    btnPurgeOps.disabled = vendorA.length === 0;
    btnPurgeOps.textContent = vendorA.length === 0 ? "Vendor A Sudah Bersih" : "Hapus Data Vendor Lama (A)";

    purgeBoxMig.classList.remove("hidden");
    btnPurgeMig.disabled = vendorA.length === 0;
    btnPurgeMig.textContent = vendorA.length === 0 ? "Vendor A Sudah Bersih" : "Hapus Data Vendor Lama (A)";
    document.getElementById("postCutoverPurgeDesc").textContent =
      vendorA.length === 0
        ? "Seluruh sisa data di Vendor Lama (A) telah dihapus bersih. Layanan berjalan sepenuhnya di Sistem Vendor B."
        : `Tersisa ${vendorA.length} baris arsip pada Sistem Vendor A. Anda dapat menghapusnya tanpa memengaruhi Sistem Vendor B.`;
  } else {
    btnPurgeOps.classList.add("hidden");
    purgeBoxMig.classList.add("hidden");
  }

  // Backup Data Tab (Daftar Backup + Tombol Hapus Backup)
  document.getElementById("btnCreateBackupTab").disabled = !isFrozen;
  const bkBody = document.getElementById("backupListTableBody");
  if (backups.length === 0) {
    bkBody.innerHTML = `<tr><td colspan="5" style="color:var(--text-muted); text-align:center; padding:22px;">Belum ada file backup tersimpan. Mulai migrasi (jeda server) lalu klik <strong>Buat &amp; Unduh Backup Baru</strong>.</td></tr>`;
  } else {
    bkBody.innerHTML = backups
      .map(
        (bk) => `
        <tr>
          <td class="mono"><strong>${esc(String(bk.id).slice(0, 8))}...</strong><br><small style="color:var(--text-muted);" class="tabular">${esc(formatLocalTime(bk.created_at))}</small></td>
          <td>${vendorBadgeHtml(bk.source_vendor || "A")}</td>
          <td class="mono">${esc(bk.row_count)} baris</td>
          <td class="mono" style="font-size:0.76rem; color:var(--text-muted);">${esc(String(bk.checksum_sha256 || "").slice(0, 18))}...</td>
          <td>
            <div class="btn-row">
              <button type="button" class="btn btn-outline btn-sm" data-preview-backup="${esc(bk.id)}">Pratinjau</button>
              <button type="button" class="btn btn-outline btn-sm" data-download-backup="${esc(bk.id)}">Unduh</button>
              <button type="button" class="btn btn-outline-danger btn-sm" data-delete-backup="${esc(bk.id)}" data-busy-lock>Hapus Backup</button>
            </div>
          </td>
        </tr>
      `
      )
      .join("");
  }

  const bkTabPreview = document.getElementById("backupPreviewTabWrap");
  if (appState.selectedBackupPreview) {
    const sb = appState.selectedBackupPreview;
    bkTabPreview.classList.remove("hidden");
    document.getElementById("backupPreviewTabMeta").textContent =
      `BACKUP ${String(sb.id).slice(0, 8)}... · ${sb.row_count} BARIS · SHA-256 ${sb.checksum_sha256}`;
    document.getElementById("backupPreviewTabPre").textContent = JSON.stringify(sb, null, 2);
  } else {
    bkTabPreview.classList.add("hidden");
  }

  // Migration Stepper
  const stepOrder = [
    {
      num: "1",
      name: "Jeda Server",
      done: st.phase === "MIGRATION_FROZEN" || st.active_vendor === "B",
      active: st.phase !== "MIGRATION_FROZEN" && st.active_vendor === "A",
      status: st.active_vendor === "B" ? "Selesai" : isFrozen ? "Aktif (cek di A jalan)" : "Siap dimulai"
    },
    {
      num: "2",
      name: "Cadangan",
      done: Boolean(st.last_backup_id),
      active: isFrozen && !st.last_backup_id,
      status: st.last_backup_id ? `${st.last_backup_count} baris tersimpan` : "Wajib sebelum ekspor"
    },
    {
      num: "3",
      name: "Ekspor CSV",
      done: ["EXPORTED", "IMPORTED_UNVERIFIED", "VERIFIED_FAILED", "VERIFIED_PASSED", "CUTOVER_DONE"].includes(st.migration_step),
      active: isFrozen && st.migration_step === "BACKUP_SAVED",
      status: "Standar terbuka"
    },
    {
      num: "4",
      name: "Impor ke B",
      done: Boolean(st.last_import_at),
      active: isFrozen && st.migration_step === "EXPORTED",
      status: st.last_import_at ? `${st.last_import_row_count} baris unik` : "Menunggu file CSV"
    },
    {
      num: "5",
      name: "Verifikasi",
      done: st.last_verified_passed,
      fail: Boolean(st.last_verified_at && !st.last_verified_passed),
      active: isFrozen && st.migration_step === "IMPORTED_UNVERIFIED",
      status: st.last_verified_at ? (st.last_verified_passed ? "Cocok 100%" : "Ditemukan anomali") : "Belum dicek"
    },
    {
      num: "6",
      name: "Alihkan ke B",
      done: st.active_vendor === "B",
      active: isFrozen && st.last_verified_passed && st.active_vendor === "A",
      status: st.active_vendor === "B" ? "Aktif di Sistem B" : st.last_verified_passed ? "Siap cutover" : "Terkunci"
    }
  ];

  document.getElementById("migrationStepper").innerHTML = stepOrder
    .map((s) => {
      const cls = s.fail ? "step-fail" : s.done ? "step-done" : s.active ? "step-active" : "";
      const marker = s.fail ? "!" : s.done ? "&#10003;" : esc(s.num);
      return `
        <div class="step-box ${cls}">
          <div class="step-head">
            <span class="step-circle">${marker}</span>
            <span class="step-name">${esc(s.name)}</span>
          </div>
          <div class="step-status">${esc(s.status)}</div>
        </div>
      `;
    })
    .join("");

  // Migration action buttons & dropzone state
  document.getElementById("btnStartMigration").disabled = st.active_vendor === "B" || isFrozen;
  document.getElementById("btnCreateBackup").disabled = !isFrozen;
  document.getElementById("btnToggleBackupPreview").disabled = !d.latest_backup;
  document.getElementById("btnExportCsv").disabled = !isFrozen || !st.last_backup_id;
  const btnExpJson = document.getElementById("btnExportJson");
  if (btnExpJson) btnExpJson.disabled = !isFrozen || !st.last_backup_id;

  const canImport = isFrozen && st.active_vendor === "A";
  document.getElementById("csvFileInput").disabled = !canImport;
  document.getElementById("csvDropzoneLabel").classList.toggle("disabled", !canImport);
  document.getElementById("csvDropzoneLabel").classList.toggle("has-file", Boolean(appState.stagedCsvFile && canImport));
  document.getElementById("btnImportCsv").disabled = !canImport;
  document.getElementById("btnVerifyMigration").disabled = !isFrozen || !st.last_import_at;
  document.getElementById("btnCutoverToB").disabled =
    !(isFrozen && st.active_vendor === "A" && st.last_verified_passed);

  document.querySelectorAll("[data-faulty-variant]").forEach((b) => {
    b.disabled = !isFrozen || !st.last_backup_id || vendorA.length === 0;
  });

  // Backup preview inline on Migration tab
  const backupBox = document.getElementById("backupPreviewWrap");
  if (d.latest_backup && appState.showBackupPreview) {
    backupBox.classList.remove("hidden");
    document.getElementById("backupPreviewMeta").textContent =
      `Backup ${String(d.latest_backup.id).slice(0, 8)}... | ${d.latest_backup.row_count} baris | SHA-256: ${d.latest_backup.checksum_sha256}`;
    document.getElementById("backupPreviewPre").textContent = JSON.stringify(
      {
        backup_id: d.latest_backup.id,
        source_vendor: d.latest_backup.source_vendor,
        created_at: d.latest_backup.created_at,
        row_count: d.latest_backup.row_count,
        checksum_sha256: d.latest_backup.checksum_sha256,
        records: d.latest_backup.snapshot_json
      },
      null,
      2
    );
  } else {
    backupBox.classList.add("hidden");
  }

  // Reconciliation result panel
  const recPanel = document.getElementById("reconciliationPanel");
  const summary = batch?.verification_summary || st.last_verified_summary;
  const discrepancies = batch?.discrepancies || [];

  if (summary) {
    recPanel.classList.remove("hidden");
    const verdictHtml = summary.passed
      ? st.active_vendor === "B"
        ? `<div class="msg-box msg-success">
             <strong>MIGRASI SELESAI (AKTIF DI SISTEM B):</strong> Seluruh ${summary.matched_rows} pengajuan awal telah diverifikasi cocok 100% dan layanan resmi dialihkan ke <strong>Sistem Vendor B</strong>.
           </div>`
        : `<div class="msg-box msg-success">
             <strong>VERIFIKASI LOLOS (100% COCOK):</strong> Seluruh ${summary.matched_rows} pengajuan di Sistem A dan Sistem B identik pada seluruh kolom bisnis dan pemetaan pemilik. Tombol <strong>Alihkan ke Sistem B</strong> kini terbuka.
           </div>`
      : `<div class="msg-box msg-error">
           <strong>VERIFIKASI GAGAL — PERALIHAN DITAHAN:</strong> Ditemukan <strong>${summary.total_issues}</strong> ketidaksesuaian. Layanan tetap dilayani <strong>Sistem Vendor A</strong> agar warga tetap bisa mengecek surat.
         </div>`;

    const metricsHtml = `
      <div class="btn-row" style="margin-bottom:12px;">
        <span class="badge badge-vendor-a tabular">Total A: ${summary.count_a}</span>
        <span class="badge badge-vendor-b tabular">Total B: ${summary.count_b}</span>
        <span class="badge badge-success tabular">Cocok: ${summary.matched_rows}</span>
        <span class="badge ${summary.field_mismatches ? "badge-danger" : "badge-neutral"} tabular">Beda Kolom: ${summary.field_mismatches}</span>
        <span class="badge ${summary.missing_in_b ? "badge-danger" : "badge-neutral"} tabular">Hilang: ${summary.missing_in_b}</span>
        <span class="badge ${summary.extra_in_b ? "badge-danger" : "badge-neutral"} tabular">Tambahan: ${summary.extra_in_b}</span>
        <span class="badge ${summary.duplicate_in_csv ? "badge-danger" : "badge-neutral"} tabular">Duplikat: ${summary.duplicate_in_csv}</span>
      </div>
    `;

    let tableHtml = "";
    if (discrepancies.length > 0) {
      tableHtml = `
        <div class="table-wrap">
          <table id="discrepancyTable">
            <thead>
              <tr>
                <th>Nomor Pengajuan</th>
                <th>Jenis Temuan</th>
                <th>Kolom</th>
                <th>Nilai Sistem A</th>
                <th>Nilai Sistem B</th>
              </tr>
            </thead>
            <tbody>
              ${discrepancies
                .map(
                  (item) => `
                  <tr class="row-mismatch">
                    <td class="mono"><strong>${esc(item.request_no)}</strong></td>
                    <td><span class="badge badge-danger">${esc(ISSUE_LABELS[item.issue_type] || item.issue_type)}</span></td>
                    <td class="mono">${esc(item.column)}</td>
                    <td>${esc(item.value_a)}</td>
                    <td><strong>${esc(item.value_b)}</strong></td>
                  </tr>
                `
                )
                .join("")}
            </tbody>
          </table>
        </div>
      `;
    }

    recPanel.innerHTML = verdictHtml + metricsHtml + tableHtml;
  } else {
    recPanel.classList.add("hidden");
  }

  // Vendor A table
  const canEditA = st.active_vendor === "A" && st.phase !== "MIGRATION_FROZEN";
  document.getElementById("vendorACountBadge").textContent = `${vendorA.length} surat`;
  document.getElementById("vendorATableBody").innerHTML =
    vendorA.length === 0
      ? `<tr><td colspan="4" style="color:var(--text-muted); text-align:center; padding:20px;">${cutoverDone ? "Data Vendor Lama (Sistem A) telah dibersihkan." : "Belum ada pengajuan pada Sistem Vendor A."}</td></tr>`
      : vendorA
          .map(
            (r) => `
          <tr>
            <td class="mono"><strong>${esc(r.request_no)}</strong><br><small style="color:var(--text-muted);">${esc(r.owner_ref)}</small></td>
            <td><div style="font-weight:500;">${esc(r.letter_type)}</div>${r.simulation_note ? `<small style="color:var(--text-muted);">${esc(r.simulation_note)}</small>` : ""}</td>
            <td>${statusBadgeHtml(r.status)}<br><small style="color:var(--text-muted); font-size:0.74rem;" class="tabular">${esc(formatLocalTime(r.updated_at))}</small></td>
            <td>
              ${
                canEditA
                  ? `<div style="display:flex; flex-direction:column; gap:5px; min-width:105px;">
                       <select class="form-control" style="min-height:32px; padding:4px 8px; font-size:0.82rem;" data-status-select="${esc(r.request_no)}">
                         ${["Diterima", "Diproses", "Selesai"]
                           .map((opt) => `<option value="${opt}" ${opt === r.status ? "selected" : ""}>${opt}</option>`)
                           .join("")}
                       </select>
                       <button class="btn btn-primary btn-sm" style="min-height:30px; padding:4px 8px;" data-save-status="${esc(r.request_no)}" data-busy-lock>Simpan</button>
                     </div>`
                  : `<span class="badge badge-neutral">${st.active_vendor === "B" ? "Arsip (A Beku)" : "Dijeda"}</span>`
              }
            </td>
          </tr>
        `
          )
          .join("");

  // Vendor B table
  const canEditB = st.active_vendor === "B" && st.phase !== "MIGRATION_FROZEN";
  document.getElementById("vendorBCountBadge").textContent = `${vendorB.length} surat`;
  document.getElementById("vendorBTableBody").innerHTML =
    vendorB.length === 0
      ? `<tr><td colspan="4" style="color:var(--text-muted); text-align:center; padding:20px;">Penyimpanan Sistem Vendor B masih kosong.</td></tr>`
      : vendorB
          .map(
            (r) => `
          <tr>
            <td class="mono"><strong>${esc(r.request_no)}</strong><br><small style="color:var(--text-muted);">${esc(r.owner_ref)} ${r.owner_linked ? "&middot; Terkait" : "&middot; Tidak Terkait"}</small></td>
            <td><div style="font-weight:500;">${esc(r.letter_type)}</div>${r.simulation_note ? `<small style="color:var(--text-muted);">${esc(r.simulation_note)}</small>` : ""}</td>
            <td>${statusBadgeHtml(r.status)}<br><small style="color:var(--text-muted); font-size:0.74rem;" class="tabular">${esc(formatLocalTime(r.updated_at))}</small></td>
            <td>
              ${
                canEditB
                  ? `<div style="display:flex; flex-direction:column; gap:5px; min-width:105px;">
                       <select class="form-control" style="min-height:32px; padding:4px 8px; font-size:0.82rem;" data-status-select="${esc(r.request_no)}">
                         ${["Diterima", "Diproses", "Selesai"]
                           .map((opt) => `<option value="${opt}" ${opt === r.status ? "selected" : ""}>${opt}</option>`)
                           .join("")}
                       </select>
                       <button class="btn btn-primary btn-sm" style="min-height:30px; padding:4px 8px;" data-save-status="${esc(r.request_no)}" data-busy-lock>Simpan</button>
                     </div>`
                  : `<span class="badge badge-neutral">Staging B</span>`
              }
            </td>
          </tr>
        `
          )
          .join("");

  // Audit logs
  document.getElementById("auditLogBody").innerHTML =
    logs.length === 0
      ? `<tr><td colspan="4" style="color:var(--text-muted); text-align:center; padding:20px;">Belum ada catatan audit.</td></tr>`
      : logs
          .map(
            (l) => `
          <tr>
            <td style="font-size:0.79rem; white-space:nowrap;" class="tabular">${esc(formatLocalTime(l.created_at))}</td>
            <td><span class="badge badge-neutral">${esc(l.actor_role)}</span></td>
            <td class="mono" style="font-size:0.79rem; font-weight:600;">${esc(l.action)}</td>
            <td class="mono" style="font-size:0.75rem; color:var(--text-muted);">${esc(JSON.stringify(l.detail))}</td>
          </tr>
        `
          )
          .join("");
}

async function refreshVisitorData() {
  appState.visitorSession = await appState.adapter.ensureVisitorSession();
  appState.publicState = await appState.adapter.getPublicState();
  if (isVisitorAuthorized() && appState.publicState.can_check) {
    const res = await appState.adapter.listMyRequests(appState.searchFilter || null);
    appState.myRequests = res.requests || [];
  } else {
    appState.myRequests = [];
  }
  renderVisitorView();
}

async function refreshAdminData() {
  try {
    appState.dashboard = await appState.adapter.getAdminDashboard();
    appState.isAdminAuthed = true;
    const sess = await appState.adapter.getSessionInfo();
    appState.adminEmail = sess.email || sess.displayName;
  } catch {
    appState.isAdminAuthed = false;
    appState.dashboard = null;
  }
  renderAdminView();
}

async function handleCreateBackupAction() {
  setBusy(true);
  try {
    const bk = await appState.adapter.createBackup();
    const jsonContent = JSON.stringify(bk, null, 2);
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
    triggerDownload(`cadangan-vendor-a-${stamp}.json`, jsonContent, "application/json;charset=utf-8");
    appState.showBackupPreview = true;
    await refreshAdminData();
    showMessage(
      "adminFeedback",
      "success",
      `Salinan cadangan (${bk.row_count} baris, SHA-256: ${bk.checksum_sha256.slice(0, 12)}...) disimpan di server dan diunduh.`
    );
  } catch (err) {
    showMessage("adminFeedback", "error", err.message);
  } finally {
    setBusy(false);
  }
}

async function handlePurgeVendorAAction() {
  const ok = window.confirm(
    "Hapus seluruh sisa data pada Vendor Lama (Sistem Vendor A)? Data yang sudah berpindah ke Sistem Vendor B tetap aman dan tidak tersentuh."
  );
  if (!ok) return;
  setBusy(true);
  try {
    const res = await appState.adapter.purgeVendorA();
    await refreshAdminData();
    showMessage(
      "adminFeedback",
      "success",
      res.message || `Berhasil menghapus ${res.deleted_rows} data pada Vendor Lama (Sistem A).`
    );
  } catch (err) {
    showMessage("adminFeedback", "error", err.message);
  } finally {
    setBusy(false);
  }
}

function bindEvents() {
  // Theme toggle Dark / Light
  document.getElementById("btnThemeToggle").addEventListener("click", () => {
    const cur = document.documentElement.getAttribute("data-theme") || "dark";
    applyTheme(cur === "dark" ? "light" : "dark");
  });

  // Top role switcher
  document.getElementById("navVisitorBtn").addEventListener("click", async () => {
    appState.activeView = "visitor";
    window.location.hash = "";
    updateTopNav();
    try {
      await refreshVisitorData();
    } catch (err) {
      showMessage("visitorFeedback", "error", err.message);
    }
  });

  document.getElementById("navAssistantBtn")?.addEventListener("click", () => {
    appState.activeView = "assistant";
    window.location.hash = "#asisten";
    updateTopNav();
  });

  document.getElementById("navAdminBtn").addEventListener("click", async () => {
    appState.activeView = "admin";
    window.location.hash = "#admin";
    updateTopNav();
    await refreshAdminData();
  });

  // Visitor Google Login (Opsi 2)
  document.getElementById("btnVisitorGoogleLogin").addEventListener("click", async () => {
    showMessage("visitorFeedback", "", "");
    setBusy(true);
    try {
      const res = await appState.adapter.signInWithGoogle("");
      if (!res?.redirecting) {
        await refreshVisitorData();
        showMessage("visitorFeedback", "success", "Berhasil masuk menggunakan akun Google.");
      }
    } catch (err) {
      showMessage("visitorFeedback", "error", err.message);
    } finally {
      setBusy(false);
    }
  });

  document.getElementById("btnVisitorLogout").addEventListener("click", async () => {
    await appState.adapter.signOut();
    appState.visitorSession = null;
    appState.myRequests = [];
    appState.lastSubmittedReceipt = null;
    appState.searchFilter = "";
    showMessage("visitorFeedback", "info", "Anda telah keluar dari akun warga.");
    await refreshVisitorData();
  });

  // Visitor sub-tabs
  document.getElementById("tabVisitorSubmit").addEventListener("click", () => setVisitorTab("submit"));
  document.getElementById("tabVisitorList").addEventListener("click", () => setVisitorTab("list"));

  // Letter tile selection synced to <select>
  document.getElementById("letterTileGrid").addEventListener("click", (e) => {
    const tile = e.target.closest("[data-letter-tile]");
    if (!tile || tile.disabled) return;
    const sel = document.getElementById("letterTypeSelect");
    sel.value = tile.dataset.letterTile;
    syncLetterTiles(sel.value, sel.disabled);
  });

  document.getElementById("letterTypeSelect").addEventListener("change", (e) => {
    syncLetterTiles(e.target.value, e.target.disabled);
  });

  // Admin sub-tabs
  document.querySelectorAll("[data-admin-tab]").forEach((btn) => {
    btn.addEventListener("click", () => setAdminTab(btn.dataset.adminTab));
  });

  document.getElementById("btnJumpMigration").addEventListener("click", () => {
    setAdminTab("migration");
  });

  // PERBAIKAN IMPOR MANUAL FILE MANAGER HP:
  // Baca isi file SEGERA saat event 'change' (mencegah NotReadableError content:// di Android)
  document.getElementById("csvFileInput").addEventListener("change", (e) => {
    const inputEl = e.target;
    const file = inputEl.files?.[0];
    if (!file) return;

    const nameEl = document.getElementById("csvFileNameLabel");
    const metaEl = document.getElementById("csvFileMetaLabel");
    nameEl.textContent = `Membaca ${file.name}...`;
    metaEl.textContent = "Memproses isi file dari perangkat...";

    appState.readingCsvPromise = (async () => {
      try {
        const text = await readFileAsTextRobust(file);
        appState.stagedCsvFile = {
          filename: file.name || "impor-manual.csv",
          text,
          sizeBytes: file.size || text.length
        };
        const lineCount = text.split(/\r?\n/).filter((l) => l.trim().length > 0).length;
        nameEl.textContent = appState.stagedCsvFile.filename;
        metaEl.textContent = `Siap diimpor · ${appState.stagedCsvFile.sizeBytes} byte · ${Math.max(0, lineCount - 1)} baris data terbaca`;
        document.getElementById("csvDropzoneLabel").classList.add("has-file");
        showMessage("adminFeedback", "info", `File "${appState.stagedCsvFile.filename}" siap diimpor dari perangkat. Klik "Impor ke B".`);
      } catch (err) {
        appState.stagedCsvFile = null;
        nameEl.textContent = "Gagal membaca file — coba pilih ulang";
        metaEl.textContent = err.message;
        document.getElementById("csvDropzoneLabel").classList.remove("has-file");
        showMessage("adminFeedback", "error", `Gagal membaca file dari File Manager: ${err.message}`);
      } finally {
        inputEl.value = "";
        appState.readingCsvPromise = null;
      }
    })();
  });

  // Visitor: submit form
  document.getElementById("visitorSubmitForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (appState.busy) return;
    showMessage("visitorFeedback", "", "");
    setBusy(true);
    try {
      const letterType = document.getElementById("letterTypeSelect").value;
      const note = document.getElementById("simulationNoteInput").value;
      const created = await appState.adapter.submitRequest(letterType, note);
      appState.lastSubmittedReceipt = created;
      appState.visitorTab = "submit";
      document.getElementById("simulationNoteInput").value = "";
      appState.searchFilter = "";
      document.getElementById("searchRequestInput").value = "";
      await refreshVisitorData();
    } catch (err) {
      showMessage("visitorFeedback", "error", err.message);
      await refreshVisitorData().catch(() => {});
    } finally {
      setBusy(false);
    }
  });

  async function handleRecheck() {
    showMessage("visitorFeedback", "", "");
    setBusy(true);
    try {
      appState.searchFilter = document.getElementById("searchRequestInput").value.trim();
      appState.visitorTab = "list";
      await refreshVisitorData();
      showMessage("visitorFeedback", "info", "Status pengajuan dan kondisi loket telah diperbarui dari server.");
    } catch (err) {
      showMessage("visitorFeedback", "error", err.message);
    } finally {
      setBusy(false);
    }
  }

  document.getElementById("btnRecheckStatus").addEventListener("click", handleRecheck);
  document.getElementById("btnSearchApply").addEventListener("click", handleRecheck);

  document.getElementById("btnResetSearch").addEventListener("click", async () => {
    document.getElementById("searchRequestInput").value = "";
    appState.searchFilter = "";
    showMessage("visitorFeedback", "", "");
    await refreshVisitorData().catch(() => {});
  });

  // Admin Google Login
  document.getElementById("btnAdminGoogleLogin").addEventListener("click", async () => {
    showMessage("adminLoginFeedback", "", "");
    setBusy(true);
    try {
      const res = await appState.adapter.signInWithGoogle("#admin");
      if (!res?.redirecting) {
        await refreshAdminData();
        if (!appState.isAdminAuthed) {
          showMessage("adminLoginFeedback", "error", "Akun Google tersebut belum terdaftar pada tabel admin_users di server.");
        }
      }
    } catch (err) {
      showMessage("adminLoginFeedback", "error", err.message);
    } finally {
      setBusy(false);
    }
  });

  // Admin email/password login
  document.getElementById("adminLoginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    showMessage("adminLoginFeedback", "", "");
    setBusy(true);
    try {
      const email = document.getElementById("adminEmailInput").value;
      const password = document.getElementById("adminPasswordInput").value;
      await appState.adapter.signInAdmin(email, password);
      document.getElementById("adminPasswordInput").value = "";
      await refreshAdminData();
      showMessage("adminFeedback", "success", "Login admin berhasil. Hak admin diverifikasi di sisi server.");
    } catch (err) {
      showMessage("adminLoginFeedback", "error", err.message);
    } finally {
      setBusy(false);
    }
  });

  document.getElementById("btnAdminLogout").addEventListener("click", async () => {
    await appState.adapter.signOut();
    appState.isAdminAuthed = false;
    appState.dashboard = null;
    appState.selectedBackupPreview = null;
    showMessage("adminFeedback", "", "");
    renderAdminView();
  });

  document.getElementById("btnAdminRefresh").addEventListener("click", async () => {
    setBusy(true);
    try {
      await refreshAdminData();
      showMessage("adminFeedback", "info", "Data panel admin disegarkan dari server.");
    } catch (err) {
      showMessage("adminFeedback", "error", err.message);
    } finally {
      setBusy(false);
    }
  });

  // Portal phase controls
  document.getElementById("btnOpenIntake").addEventListener("click", async () => {
    setBusy(true);
    try {
      await appState.adapter.setPortalPhase("NORMAL_OPEN");
      appState.adminTab = "ops";
      await refreshAdminData();
      showMessage("adminFeedback", "success", "Pengajuan surat baru dibuka pada sumber layanan aktif.");
    } catch (err) {
      showMessage("adminFeedback", "error", err.message);
    } finally {
      setBusy(false);
    }
  });

  document.getElementById("btnPauseIntake").addEventListener("click", async () => {
    setBusy(true);
    try {
      await appState.adapter.setPortalPhase("INTAKE_PAUSED");
      await refreshAdminData();
      showMessage("adminFeedback", "warn", "Pengajuan surat baru ditutup sementara. Pengunjung tetap dapat mengecek status surat lama.");
    } catch (err) {
      showMessage("adminFeedback", "error", err.message);
    } finally {
      setBusy(false);
    }
  });

  document.getElementById("btnShutdownPortal").addEventListener("click", async () => {
    const ok = window.confirm(
      "Hentikan SELURUH akses pengunjung (pengajuan baru maupun cek status)? Gunakan ini setelah demonstrasi selesai."
    );
    if (!ok) return;
    setBusy(true);
    try {
      await appState.adapter.setPortalPhase("PORTAL_SHUTDOWN");
      await refreshAdminData();
      showMessage("adminFeedback", "warn", "Seluruh akses pengunjung telah dihentikan di sisi server (RLS aktif).");
    } catch (err) {
      showMessage("adminFeedback", "error", err.message);
    } finally {
      setBusy(false);
    }
  });

  // Purge Vendor A buttons (Tab Loket & Data + Tab Migrasi)
  document.getElementById("btnPurgeVendorA").addEventListener("click", handlePurgeVendorAAction);
  document.getElementById("btnPurgeVendorAMig").addEventListener("click", handlePurgeVendorAAction);

  // Delegation: status update + Backup Data actions (Pratinjau, Unduh, Hapus Backup)
  document.getElementById("adminDashboardWrap").addEventListener("click", async (e) => {
    const saveBtn = e.target.closest("[data-save-status]");
    if (saveBtn && !appState.busy) {
      const reqNo = saveBtn.dataset.saveStatus;
      const sel = document.querySelector(`[data-status-select="${CSS.escape(reqNo)}"]`);
      if (!sel) return;
      setBusy(true);
      try {
        await appState.adapter.updateRequestStatus(reqNo, sel.value);
        await refreshAdminData();
        showMessage("adminFeedback", "success", `Status ${reqNo} diperbarui menjadi "${sel.value}".`);
      } catch (err) {
        showMessage("adminFeedback", "error", err.message);
      } finally {
        setBusy(false);
      }
      return;
    }

    const previewBkBtn = e.target.closest("[data-preview-backup]");
    if (previewBkBtn) {
      const id = previewBkBtn.dataset.previewBackup;
      const list =
        appState.dashboard?.backups ||
        (appState.dashboard?.latest_backup ? [appState.dashboard.latest_backup] : []);
      appState.selectedBackupPreview = list.find((b) => String(b.id) === String(id)) || null;
      renderAdminView();
      return;
    }

    const dlBkBtn = e.target.closest("[data-download-backup]");
    if (dlBkBtn) {
      const id = dlBkBtn.dataset.downloadBackup;
      const list =
        appState.dashboard?.backups ||
        (appState.dashboard?.latest_backup ? [appState.dashboard.latest_backup] : []);
      const bk = list.find((b) => String(b.id) === String(id));
      if (bk) {
        triggerDownload(`cadangan-${String(bk.id).slice(0, 8)}.json`, JSON.stringify(bk, null, 2), "application/json;charset=utf-8");
      }
      return;
    }

    const delBkBtn = e.target.closest("[data-delete-backup]");
    if (delBkBtn && !appState.busy) {
      const id = delBkBtn.dataset.deleteBackup;
      const ok = window.confirm("Hapus file backup ini dari server? Data utama Sistem A dan B tidak ikut terhapus.");
      if (!ok) return;
      setBusy(true);
      try {
        await appState.adapter.deleteBackup(id);
        if (appState.selectedBackupPreview && String(appState.selectedBackupPreview.id) === String(id)) {
          appState.selectedBackupPreview = null;
        }
        await refreshAdminData();
        showMessage("adminFeedback", "info", `File backup ${String(id).slice(0, 8)}... berhasil dihapus.`);
      } catch (err) {
        showMessage("adminFeedback", "error", err.message);
      } finally {
        setBusy(false);
      }
    }
  });

  document.getElementById("btnCloseBackupPreviewTab").addEventListener("click", () => {
    appState.selectedBackupPreview = null;
    renderAdminView();
  });

  // Step 1: Start migration freeze
  document.getElementById("btnStartMigration").addEventListener("click", async () => {
    setBusy(true);
    try {
      await appState.adapter.startMigration();
      appState.adminTab = "migration";
      await refreshAdminData();
      showMessage(
        "adminFeedback",
        "warn",
        "Migrasi dimulai: pengajuan baru dan perubahan status dijeda di sisi server, sementara cek status tetap dilayani Sistem A."
      );
    } catch (err) {
      showMessage("adminFeedback", "error", err.message);
    } finally {
      setBusy(false);
    }
  });

  // Step 2: Create & download backup (dari tab Migrasi maupun tab Backup Data)
  document.getElementById("btnCreateBackup").addEventListener("click", handleCreateBackupAction);
  document.getElementById("btnCreateBackupTab").addEventListener("click", handleCreateBackupAction);

  document.getElementById("btnToggleBackupPreview").addEventListener("click", () => {
    appState.showBackupPreview = !appState.showBackupPreview;
    renderAdminView();
  });

  // Step 3: Export CSV
  document.getElementById("btnExportCsv").addEventListener("click", async () => {
    setBusy(true);
    try {
      const exp = await appState.adapter.exportVendorA();
      const csvText = recordsToCsv(exp.records || []);
      const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
      triggerDownload(`ekspor-kelurahan-vendor-a-${stamp}.csv`, csvText, "text/csv;charset=utf-8");
      await refreshAdminData();
      showMessage(
        "adminFeedback",
        "success",
        `Ekspor CSV standar terbuka berhasil (${exp.row_count} baris, tanpa rahasia/identitas asli). Kolom: ${CSV_COLUMNS.join(", ")}.`
      );
    } catch (err) {
      showMessage("adminFeedback", "error", err.message);
    } finally {
      setBusy(false);
    }
  });

  // Step 3b: Export Open JSON
  document.getElementById("btnExportJson")?.addEventListener("click", async () => {
    setBusy(true);
    try {
      const exp = await appState.adapter.exportVendorA();
      const jsonText = recordsToOpenJson(exp.records || []);
      const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
      triggerDownload(`ekspor-kelurahan-vendor-a-${stamp}.json`, jsonText, "application/json;charset=utf-8");
      await refreshAdminData();
      showMessage(
        "adminFeedback",
        "success",
        `Ekspor JSON standar terbuka berhasil (${exp.row_count} baris, tanpa rahasia/identitas asli). File ini siap diimpor langsung ke Sistem B.`
      );
    } catch (err) {
      showMessage("adminFeedback", "error", err.message);
    } finally {
      setBusy(false);
    }
  });

  // Faulty CSV demo generators
  document.querySelectorAll("[data-faulty-variant]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const variant = btn.dataset.faultyVariant;
      const records = getRecordsForExportFallback(appState.dashboard);
      const demo = buildFaultyCsvDemo(records, variant);
      triggerDownload(demo.filename, demo.content, "text/csv;charset=utf-8");
      showMessage(
        "adminFeedback",
        "warn",
        `File simulasi gagal "${demo.filename}" diunduh: ${demo.note} Pilih file ini pada Langkah 4.`
      );
    });
  });

  // Step 4: Import CSV to Vendor B (menggunakan stagedCsvFile yang sudah terbaca penuh!)
  document.getElementById("btnImportCsv").addEventListener("click", async () => {
    if (appState.readingCsvPromise) {
      await appState.readingCsvPromise;
    }
    const fileInput = document.getElementById("csvFileInput");
    let filename = appState.stagedCsvFile?.filename || "";
    let text = appState.stagedCsvFile?.text ?? null;

    // Fallback bila pengujian otomatis menyuntikkan file tanpa event change
    if (text === null && fileInput.files?.[0]) {
      try {
        const f = fileInput.files[0];
        filename = f.name || "impor.csv";
        text = await readFileAsTextRobust(f);
      } catch (err) {
        showMessage("adminFeedback", "error", `Gagal membaca file CSV dari perangkat: ${err.message}`);
        return;
      }
    }

    if (text === null) {
      showMessage("adminFeedback", "warn", "Pilih file .csv terlebih dahulu dari perangkat / File Manager sebelum menekan Impor ke B.");
      return;
    }

    setBusy(true);
    try {
      const parsed = parseAndValidateMigrationFile(filename, text);
      if (!parsed.ok) {
        showMessage(
          "adminFeedback",
          "error",
          `Impor DITOLAK (file migrasi rusak): ${parsed.error} Data asal Sistem A dan isi Sistem B tetap aman.`
        );
        return;
      }

      const res = await appState.adapter.importCsvToB(filename, parsed.records);
      appState.adminTab = "migration";
      await refreshAdminData();
      if (res.duplicate_count > 0) {
        showMessage(
          "adminFeedback",
          "warn",
          `Impor "${res.filename}" selesai dengan peringatan: ${res.rows_imported_unique} baris unik masuk ke B dan ${res.duplicate_count} nomor duplikat ditahan agar tidak menggandakan data. Lanjut ke Verifikasi.`
        );
      } else {
        const fmtDetail = parsed.format === "JSON" ? "format JSON terbuka" : `format CSV pemisah "${parsed.delimiter}"`;
        showMessage(
          "adminFeedback",
          "info",
          `Impor "${res.filename}" berhasil (${res.rows_imported_unique} baris unik ke Sistem B; ${fmtDetail}). Lanjutkan ke Langkah 5 (Verifikasi).`
        );
      }
    } catch (err) {
      showMessage("adminFeedback", "error", `Impor DITOLAK oleh server: ${err.message}`);
    } finally {
      setBusy(false);
    }
  });

  // Step 5: Verify A vs B
  document.getElementById("btnVerifyMigration").addEventListener("click", async () => {
    setBusy(true);
    try {
      const res = await appState.adapter.verifyMigration();
      appState.adminTab = "migration";
      await refreshAdminData();
      if (res.summary.passed) {
        showMessage(
          "adminFeedback",
          "success",
          "Verifikasi selesai: seluruh data Sistem A dan Sistem B cocok 100%. Layanan siap dialihkan ke B."
        );
      } else {
        showMessage(
          "adminFeedback",
          "error",
          `Verifikasi GAGAL (${res.summary.total_issues} temuan). Peralihan ditahan di server; lihat tabel ketidakcocokan di bawah.`
        );
      }
    } catch (err) {
      showMessage("adminFeedback", "error", err.message);
    } finally {
      setBusy(false);
    }
  });

  // Step 6: Cutover to B
  document.getElementById("btnCutoverToB").addEventListener("click", async () => {
    setBusy(true);
    try {
      const res = await appState.adapter.cutoverToB();
      await refreshAdminData();
      showMessage("adminFeedback", "success", res.message || "Peralihan layanan ke Sistem Vendor B berhasil.");
    } catch (err) {
      showMessage("adminFeedback", "error", err.message);
    } finally {
      setBusy(false);
    }
  });

  // Reset simulation
  document.getElementById("btnResetSimulation").addEventListener("click", async () => {
    const confirmText = document.getElementById("resetConfirmInput").value;
    setBusy(true);
    try {
      await appState.adapter.resetSimulation(confirmText);
      document.getElementById("resetConfirmInput").value = "";
      appState.stagedCsvFile = null;
      document.getElementById("csvFileNameLabel").textContent = "Pilih file .csv dari perangkat / File Manager HP";
      document.getElementById("csvFileMetaLabel").textContent = "Mendukung pemisah koma (,) atau titik koma (;) · baca langsung saat dipilih";
      appState.showBackupPreview = false;
      appState.selectedBackupPreview = null;
      appState.adminTab = "ops";
      await refreshAdminData();
      showMessage(
        "adminFeedback",
        "info",
        "Data simulasi fiktif berhasil direset ke kondisi awal (Sistem A). Akun admin dan skema tetap utuh."
      );
    } catch (err) {
      showMessage("adminFeedback", "error", err.message);
    } finally {
      setBusy(false);
    }
  });
}

async function init() {
  initTheme();
  populateLetterTypes();
  initAssistantWidget();
  const cfg = window.APP_CONFIG || {};
  appState.config = cfg;
  document.getElementById("brandKelurahan").textContent =
    cfg.KELURAHAN_NAME || "Kelurahan Suka Maju (Simulasi Fiktif)";

  try {
    appState.adapter = await detectAdapter(cfg);
  } catch (err) {
    document.getElementById("unconfiguredCard").classList.remove("hidden");
    document.getElementById("unconfiguredDetail").textContent = err.message;
    document.getElementById("visitorView").classList.add("hidden");
    document.getElementById("adminView").classList.add("hidden");
    document.getElementById("runtimeModeBadge").textContent = "BELUM TERKONFIGURASI";
    return;
  }

  if (!appState.adapter) {
    document.getElementById("unconfiguredCard").classList.remove("hidden");
    document.getElementById("visitorView").classList.add("hidden");
    document.getElementById("adminView").classList.add("hidden");
    document.getElementById("runtimeModeBadge").textContent = "BELUM TERKONFIGURASI";
    return;
  }

  document.getElementById("runtimeModeBadge").textContent = appState.adapter.modeLabel.toUpperCase();
  bindEvents();

  // Pulihkan tujuan tampilan pasca-redirect OAuth Google (Admin vs Warga) & baca error OAuth bila ada
  let oauthErrorDesc = null;
  try {
    const searchParams = new URLSearchParams(window.location.search);
    const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    oauthErrorDesc =
      searchParams.get("error_description") ||
      hashParams.get("error_description") ||
      searchParams.get("error") ||
      hashParams.get("error");
    const savedPostView = sessionStorage.getItem("ksm_post_oauth_view");
    if (savedPostView === "admin" || savedPostView === "visitor") {
      appState.activeView = savedPostView;
      sessionStorage.removeItem("ksm_post_oauth_view");
    }
  } catch {
    // Abaikan bila sessionStorage dibatasi
  }

  updateTopNav();

  if (typeof appState.adapter.onAuthStateChange === "function") {
    appState.adapter.onAuthStateChange(async (event) => {
      if (event === "SIGNED_IN" || event === "TOKEN_REFRESHED" || event === "SIGNED_OUT") {
        if (appState.activeView === "admin") {
          if (event === "SIGNED_IN" && window.location.hash !== "#admin") {
            window.history.replaceState(null, "", window.location.pathname + "#admin");
          }
          await refreshAdminData();
        } else {
          await refreshVisitorData().catch(() => {});
        }
      }
    });
  }

  if (appState.activeView === "admin") {
    await refreshAdminData();
    if (oauthErrorDesc) {
      showMessage("adminLoginFeedback", "error", `Login Google dibatalkan/gagal: ${oauthErrorDesc}`);
    }
  } else {
    try {
      await refreshVisitorData();
      if (oauthErrorDesc) {
        showMessage("visitorFeedback", "error", `Login Google dibatalkan/gagal: ${oauthErrorDesc}`);
      }
    } catch (err) {
      showMessage("visitorFeedback", "error", err.message);
    }
  }
}

init();
