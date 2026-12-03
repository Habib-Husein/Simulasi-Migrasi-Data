/**
 * assets/js/reconcile.js
 * Fungsi bantu rekonsiliasi A vs B dan label bahasa Indonesia yang dipakai
 * oleh tampilan admin dan simulator offline.
 */

export const LETTER_TYPES = [
  "Surat Keterangan Domisili (Simulasi)",
  "Surat Pengantar Kependudukan (Simulasi)",
  "Surat Keterangan Usaha Mikro (Simulasi)",
  "Surat Keterangan Belum Menikah (Simulasi)",
  "Surat Pengantar Pindah Alamat (Simulasi)"
];

export const PHASE_LABELS = {
  CLOSED_INIT: "Belum Dibuka",
  NORMAL_OPEN: "Loket Dibuka (Normal)",
  INTAKE_PAUSED: "Pengajuan Baru Ditutup (Cek Status Aktif)",
  MIGRATION_FROZEN: "Migrasi Aktif (Pengajuan & Ubah Status Dijeda)",
  PORTAL_SHUTDOWN: "Seluruh Akses Pengunjung Dihentikan"
};

export const ISSUE_LABELS = {
  FIELD_MISMATCH: "Nilai Kolom Berbeda",
  MISSING_IN_B: "Nomor Hilang di B",
  EXTRA_IN_B: "Nomor Tambahan di B",
  DUPLICATE_IN_CSV: "Nomor Duplikat di CSV"
};

export function normalizeIsoSecond(isoStr) {
  const ms = Date.parse(isoStr);
  if (Number.isNaN(ms)) return String(isoStr || "");
  return new Date(Math.floor(ms / 1000) * 1000).toISOString().replace(/\.\d{3}Z$/, "Z");
}

export function formatLocalTime(isoStr) {
  if (!isoStr) return "-";
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return String(isoStr);
  return d.toLocaleString("id-ID", {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit"
  });
}

/**
 * Membandingkan daftar baris A dan B serta anomali duplikat CSV.
 * Logika identik dengan rpc_verify_migration() di PostgreSQL.
 */
export function reconcileDatasets(vendorARows, vendorBRows, duplicateAnomalies = []) {
  const discrepancies = [];
  for (const dup of duplicateAnomalies) {
    discrepancies.push({ ...dup });
  }

  const mapA = new Map(vendorARows.map((r) => [r.request_no, r]));
  const mapB = new Map(vendorBRows.map((r) => [r.request_no, r]));

  let missing = 0;
  let extra = 0;
  let fieldDiffs = 0;
  let matched = 0;

  const sortedA = [...vendorARows].sort((x, y) => x.request_no.localeCompare(y.request_no));
  const sortedB = [...vendorBRows].sort((x, y) => x.request_no.localeCompare(y.request_no));

  for (const a of sortedA) {
    if (!mapB.has(a.request_no)) {
      missing++;
      discrepancies.push({
        request_no: a.request_no,
        issue_type: "MISSING_IN_B",
        column: "nomor_pengajuan",
        value_a: a.request_no,
        value_b: "(Hilang / tidak ada di Sistem B)"
      });
    }
  }

  for (const b of sortedB) {
    if (!mapA.has(b.request_no)) {
      extra++;
      discrepancies.push({
        request_no: b.request_no,
        issue_type: "EXTRA_IN_B",
        column: "nomor_pengajuan",
        value_a: "(Tidak ada di Sistem A)",
        value_b: b.request_no
      });
    }
  }

  for (const a of sortedA) {
    const b = mapB.get(a.request_no);
    if (!b) continue;

    let hasDiff = false;
    const checks = [
      ["status", a.status, b.status],
      ["jenis_surat", a.letter_type, b.letter_type],
      ["catatan_simulasi", a.simulation_note || "", b.simulation_note || ""],
      [
        "kode_pemilik",
        a.owner_ref,
        b.owner_ref + (b.owner_uid ? "" : " (pemilik tidak terpetakan)")
      ],
      ["dibuat_pada", normalizeIsoSecond(a.created_at), normalizeIsoSecond(b.created_at)],
      ["diperbarui_pada", normalizeIsoSecond(a.updated_at), normalizeIsoSecond(b.updated_at)]
    ];

    for (const [col, valA, valB] of checks) {
      if (valA !== valB || (col === "kode_pemilik" && a.owner_uid !== b.owner_uid)) {
        hasDiff = true;
        fieldDiffs++;
        discrepancies.push({
          request_no: a.request_no,
          issue_type: "FIELD_MISMATCH",
          column: col,
          value_a: valA,
          value_b: valB
        });
      }
    }

    if (!hasDiff) matched++;
  }

  const duplicates = duplicateAnomalies.length;
  const passed =
    missing === 0 &&
    extra === 0 &&
    fieldDiffs === 0 &&
    duplicates === 0 &&
    vendorARows.length === vendorBRows.length;

  return {
    summary: {
      passed,
      count_a: vendorARows.length,
      count_b: vendorBRows.length,
      matched_rows: matched,
      missing_in_b: missing,
      extra_in_b: extra,
      field_mismatches: fieldDiffs,
      duplicate_in_csv: duplicates,
      total_issues: discrepancies.length,
      verified_at: new Date().toISOString()
    },
    discrepancies
  };
}
