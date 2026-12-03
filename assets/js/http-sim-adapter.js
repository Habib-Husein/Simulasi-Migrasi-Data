/**
 * assets/js/http-sim-adapter.js
 * Adapter pengujian lokal (/local-api/*) termasuk simulasi Login Google warga,
 * penghapusan backup, dan penghapusan data vendor lama pasca-cutover.
 */

const SESSION_KEY = "ksm_local_sim_session_v1";

export function createHttpSimAdapter(baseUrl = "", config = {}) {
  function loadSession() {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function saveSession(sess) {
    if (!sess) {
      localStorage.removeItem(SESSION_KEY);
    } else {
      localStorage.setItem(SESSION_KEY, JSON.stringify(sess));
    }
  }

  async function apiCall(path, body = {}) {
    const sess = loadSession();
    const headers = { "Content-Type": "application/json" };
    if (sess?.token) {
      headers["Authorization"] = `Bearer ${sess.token}`;
    }

    const res = await fetch(`${baseUrl}/local-api/${path}`, {
      method: "POST",
      headers,
      body: JSON.stringify(body)
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `Kesalahan server lokal (${res.status}).`);
    }
    return data;
  }

  function mapSess(sess) {
    if (!sess) {
      return {
        authenticated: false,
        uid: null,
        email: null,
        displayName: null,
        provider: null,
        isAnonymous: false
      };
    }
    return {
      authenticated: true,
      uid: sess.uid,
      email: sess.email || null,
      displayName: sess.displayName || sess.email || "Pengguna",
      provider: sess.provider || (sess.isAnonymous ? "anonymous" : "email"),
      isAnonymous: Boolean(sess.isAnonymous)
    };
  }

  return {
    modeLabel: "Server Uji Lokal",
    supportsGoogleOAuth: true,

    async getSessionInfo() {
      return mapSess(loadSession());
    },

    async ensureVisitorSession() {
      const existing = loadSession();
      if (existing?.token) {
        return mapSess(existing);
      }
      if (config.REQUIRE_GOOGLE_LOGIN) {
        return mapSess(null);
      }
      const created = await apiCall("auth/anonymous", {});
      saveSession(created);
      return mapSess(created);
    },

    async signInWithGoogle(_redirectHash = "", mockEmail = null) {
      const created = await apiCall("auth/google-sim", { email: mockEmail || "" });
      saveSession(created);
      return { redirecting: false, user: mapSess(created) };
    },

    async signInAdmin(email, password) {
      const res = await apiCall("auth/admin-login", {
        email: email.trim(),
        password
      });
      saveSession(res);
      return mapSess(res);
    },

    async signOut() {
      saveSession(null);
    },

    getPublicState: () => apiCall("rpc/get_public_state", {}),
    submitRequest: (letterType, simulationNote) =>
      apiCall("rpc/submit_request", {
        p_letter_type: letterType,
        p_simulation_note: simulationNote || ""
      }),
    listMyRequests: (searchNo = null) =>
      apiCall("rpc/list_my_requests", { p_search_request_no: searchNo || null }),
    getAdminDashboard: () => apiCall("rpc/admin_dashboard", {}),
    setPortalPhase: (targetPhase) =>
      apiCall("rpc/set_portal_phase", { p_target_phase: targetPhase }),
    updateRequestStatus: (requestNo, newStatus) =>
      apiCall("rpc/update_request_status", {
        p_request_no: requestNo,
        p_new_status: newStatus
      }),
    startMigration: () => apiCall("rpc/start_migration", {}),
    createBackup: () => apiCall("rpc/create_backup", {}),
    deleteBackup: (backupId) =>
      apiCall("rpc/delete_backup", { p_backup_id: backupId }),
    exportVendorA: () => apiCall("rpc/export_vendor_a", {}),
    importCsvToB: (filename, rows) =>
      apiCall("rpc/import_csv_to_b", { p_filename: filename, p_rows: rows }),
    verifyMigration: () => apiCall("rpc/verify_migration", {}),
    cutoverToB: () => apiCall("rpc/cutover_to_b", {}),
    purgeVendorA: () => apiCall("rpc/purge_vendor_a", {}),
    resetSimulation: (confirmation) =>
      apiCall("rpc/reset_simulation", { p_confirmation: confirmation })
  };
}
