/**
 * assets/js/supabase-adapter.js
 * Adapter produksi untuk Supabase (Login Google OAuth, Auth Admin, Sesi Anonim opsional, dan RPC PostgreSQL + RLS).
 */

export async function createSupabaseAdapter(config) {
  if (!config.SUPABASE_URL || !config.SUPABASE_ANON_KEY) {
    throw new Error("SUPABASE_URL dan SUPABASE_ANON_KEY belum diisi pada config.js.");
  }

  const mod = await import(config.SUPABASE_CDN_URL);
  const client = mod.createClient(config.SUPABASE_URL, config.SUPABASE_ANON_KEY, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      storageKey: "ksm_simulasi_migrasi_auth_v1"
    }
  });

  async function unwrapRpc(name, params = {}) {
    const { data, error } = await client.rpc(name, params);
    if (error) {
      throw new Error(error.message || `Gagal memanggil fungsi server ${name}.`);
    }
    return data;
  }

  function mapUser(user) {
    if (!user) {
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
      uid: user.id,
      email: user.email || null,
      displayName: user.user_metadata?.full_name || user.user_metadata?.name || user.email || "Pengguna",
      provider: user.app_metadata?.provider || (user.is_anonymous ? "anonymous" : "email"),
      isAnonymous: Boolean(user.is_anonymous)
    };
  }

  return {
    modeLabel: "Supabase Live",
    supportsGoogleOAuth: true,

    async getSessionInfo() {
      const { data, error } = await client.auth.getSession();
      if (error) throw new Error(error.message);
      return mapUser(data?.session?.user || null);
    },

    async ensureVisitorSession() {
      const { data } = await client.auth.getSession();
      if (data?.session?.user) {
        return mapUser(data.session.user);
      }
      if (config.REQUIRE_GOOGLE_LOGIN) {
        return mapUser(null);
      }
      const { data: anonData, error } = await client.auth.signInAnonymously();
      if (error) {
        throw new Error(
          `Gagal membuat sesi pengunjung anonim: ${error.message}. Pastikan Anonymous Sign-Ins aktif di Supabase Auth.`
        );
      }
      return mapUser(anonData.user);
    },

    async signInWithGoogle(redirectHash = "") {
      try {
        sessionStorage.setItem(
          "ksm_post_oauth_view",
          redirectHash === "#admin" ? "admin" : "visitor"
        );
      } catch {
        // Abaikan bila sessionStorage dibatasi
      }
      // Jangan sertakan #admin pada redirectTo agar tidak bentrok dengan #access_token=... OAuth Supabase
      const redirectTo = window.location.origin + window.location.pathname;
      const { error } = await client.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo,
          queryParams: {
            prompt: "select_account"
          }
        }
      });
      if (error) {
        throw new Error(`Login Google gagal: ${error.message}`);
      }
      return { redirecting: true };
    },

    onAuthStateChange(callback) {
      const { data } = client.auth.onAuthStateChange((event, session) => {
        callback(event, mapUser(session?.user || null));
      });
      return () => data?.subscription?.unsubscribe();
    },

    async signInAdmin(email, password) {
      const { data, error } = await client.auth.signInWithPassword({
        email: email.trim(),
        password
      });
      if (error) {
        throw new Error(`Login admin gagal: ${error.message}`);
      }
      try {
        await unwrapRpc("rpc_admin_dashboard");
      } catch {
        await client.auth.signOut();
        throw new Error("Login berhasil tetapi akun ini tidak terdaftar sebagai admin di sisi server.");
      }
      return mapUser(data.user);
    },

    async signOut() {
      await client.auth.signOut();
    },

    getPublicState: () => unwrapRpc("rpc_get_public_state"),
    submitRequest: (letterType, simulationNote) =>
      unwrapRpc("rpc_submit_request", {
        p_letter_type: letterType,
        p_simulation_note: simulationNote || ""
      }),
    listMyRequests: (searchNo = null) =>
      unwrapRpc("rpc_list_my_requests", {
        p_search_request_no: searchNo || null
      }),
    getAdminDashboard: () => unwrapRpc("rpc_admin_dashboard"),
    setPortalPhase: (targetPhase) =>
      unwrapRpc("rpc_set_portal_phase", { p_target_phase: targetPhase }),
    updateRequestStatus: (requestNo, newStatus) =>
      unwrapRpc("rpc_update_request_status", {
        p_request_no: requestNo,
        p_new_status: newStatus
      }),
    startMigration: () => unwrapRpc("rpc_start_migration"),
    createBackup: () => unwrapRpc("rpc_create_backup"),
    deleteBackup: (backupId) =>
      unwrapRpc("rpc_delete_backup", { p_backup_id: backupId }),
    exportVendorA: () => unwrapRpc("rpc_export_vendor_a"),
    importCsvToB: (filename, rows) =>
      unwrapRpc("rpc_import_csv_to_b", {
        p_filename: filename,
        p_rows: rows,
        p_csv_duplicates: []
      }),
    verifyMigration: () => unwrapRpc("rpc_verify_migration"),
    cutoverToB: () => unwrapRpc("rpc_cutover_to_b"),
    purgeVendorA: () => unwrapRpc("rpc_purge_vendor_a"),
    resetSimulation: (confirmation) =>
      unwrapRpc("rpc_reset_simulation", { p_confirmation: confirmation })
  };
}
