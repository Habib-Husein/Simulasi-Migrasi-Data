/**
 * assets/js/csv.js
 * Parser dan generator CSV RFC-4180 yang tahan terhadap variasi File Manager HP
 * (Android/iOS content:// URI, UTF-8 BOM, pemisah koma/titik koma, dan huruf besar-kecil header).
 * Tidak menyimpan rahasia, token, atau identitas asli.
 */

export const CSV_COLUMNS = [
  "nomor_pengajuan",
  "kode_pemilik",
  "jenis_surat",
  "catatan_simulasi",
  "status",
  "dibuat_pada",
  "diperbarui_pada"
];

export const VALID_STATUSES = ["Diterima", "Diproses", "Selesai"];

/**
 * Membaca objek File dari File Manager HP/desktop secara tangguh
 * (mencoba file.text(), fallback ke FileReader, lalu ArrayBuffer + TextDecoder).
 */
export async function readFileAsTextRobust(file) {
  if (!file) {
    throw new Error("Tidak ada file yang dipilih.");
  }

  // Jalur 1: FileReader sangat stabil untuk content:// URI pada File Manager Android/iOS
  try {
    const text = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
      reader.onerror = () => reject(reader.error || new Error("FileReader gagal membaca file."));
      reader.readAsText(file, "UTF-8");
    });
    if (typeof text === "string" && text.length > 0) {
      return text;
    }
  } catch {
    // Lanjut fallback ke file.text()
  }

  // Jalur 2: API modern file.text()
  if (typeof file.text === "function") {
    try {
      const text = await file.text();
      if (typeof text === "string") return text;
    } catch {
      // Lanjut fallback ke arrayBuffer()
    }
  }

  // Jalur 3: ArrayBuffer + TextDecoder UTF-8
  if (typeof file.arrayBuffer === "function") {
    const buf = await file.arrayBuffer();
    return new TextDecoder("utf-8", { fatal: false }).decode(buf);
  }

  throw new Error(
    "Browser perangkat gagal membaca isi file dari File Manager. Coba pindahkan file ke folder Download lalu pilih ulang."
  );
}

/**
 * Meng-escape satu sel sesuai RFC 4180.
 */
function escapeCsvCell(value) {
  const str = value === null || value === undefined ? "" : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Mengubah daftar record bisnis menjadi string CSV UTF-8 dengan header terdokumentasi.
 */
export function recordsToCsv(records) {
  const lines = [CSV_COLUMNS.join(",")];
  for (const rec of records) {
    const row = CSV_COLUMNS.map((col) => escapeCsvCell(rec[col] ?? ""));
    lines.push(row.join(","));
  }
  return lines.join("\r\n") + "\r\n";
}

/**
 * Mendeteksi delimiter baris pertama (koma ',' atau titik koma ';' dari Excel/Sheets lokal Indonesia).
 */
function detectDelimiter(cleanText) {
  const firstBreak = cleanText.search(/\r?\n/);
  const headerLine = firstBreak === -1 ? cleanText : cleanText.slice(0, firstBreak);
  let commas = 0;
  let semis = 0;
  let inQ = false;
  for (let i = 0; i < headerLine.length; i++) {
    const ch = headerLine[i];
    if (ch === '"') inQ = !inQ;
    else if (!inQ && ch === ",") commas++;
    else if (!inQ && ch === ";") semis++;
  }
  return semis > commas ? ";" : ",";
}

/**
 * Mem-parse teks CSV RFC-4180 secara ketat dan mendeteksi tanda kutip tak tertutup.
 */
export function parseRawCsv(text) {
  if (typeof text !== "string") {
    return { ok: false, error: "Isi file tidak dapat dibaca sebagai teks CSV." };
  }

  // Hapus UTF-8 BOM dan byte NUL tersembunyi jika ada
  const clean = text.replace(/^\uFEFF/, "").replace(/\u0000/g, "");
  if (!clean.trim()) {
    return { ok: false, error: "File CSV kosong (tidak memiliki header kolom)." };
  }

  const delimiter = detectDelimiter(clean);
  const rows = [];
  let row = [];
  let cell = "";
  let inQuotes = false;
  let lineNum = 1;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    const next = clean[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        if (ch === "\n") lineNum++;
        cell += ch;
      }
    } else {
      if (ch === '"') {
        if (cell.length > 0) {
          return {
            ok: false,
            error: `Format CSV rusak pada baris ${lineNum}: tanda kutip ganda muncul di tengah nilai kolom.`
          };
        }
        inQuotes = true;
      } else if (ch === delimiter) {
        row.push(cell);
        cell = "";
      } else if (ch === "\r" && next === "\n") {
        row.push(cell);
        rows.push({ line: lineNum, values: row });
        row = [];
        cell = "";
        i++;
        lineNum++;
      } else if (ch === "\n" || ch === "\r") {
        row.push(cell);
        rows.push({ line: lineNum, values: row });
        row = [];
        cell = "";
        lineNum++;
      } else {
        cell += ch;
      }
    }
  }

  if (inQuotes) {
    return {
      ok: false,
      error: `Format CSV rusak pada baris ${lineNum}: terdapat tanda kutip (") yang tidak ditutup.`
    };
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    if (!(row.length === 1 && row[0].trim() === "")) {
      rows.push({ line: lineNum, values: row });
    }
  }

  return { ok: true, rows, delimiter };
}

/**
 * Memvalidasi struktur header, jumlah kolom per baris, status sah, dan timestamp ISO.
 */
export function parseAndValidateMigrationCsv(text) {
  const parsed = parseRawCsv(text);
  if (!parsed.ok) {
    return { ok: false, error: parsed.error };
  }

  if (parsed.rows.length === 0) {
    return { ok: false, error: "File CSV tidak memiliki baris header." };
  }

  // Normalisasi nama header (trim + lowercase) agar tahan perubahan kapitalisasi dari Excel/HP
  const headerRow = parsed.rows[0].values.map((h) => h.trim().toLowerCase());
  const missingCols = CSV_COLUMNS.filter((c) => !headerRow.includes(c));
  if (missingCols.length > 0) {
    return {
      ok: false,
      error: `Header CSV tidak sesuai standar. Kolom wajib tidak ditemukan: ${missingCols.join(", ")}.`
    };
  }

  const colIndex = {};
  CSV_COLUMNS.forEach((c) => {
    colIndex[c] = headerRow.indexOf(c);
  });

  const records = [];
  for (let i = 1; i < parsed.rows.length; i++) {
    const item = parsed.rows[i];
    if (item.values.every((v) => v.trim() === "")) {
      continue;
    }
    if (item.values.length !== headerRow.length) {
      return {
        ok: false,
        error: `File CSV rusak pada baris ${item.line}: ditemukan ${item.values.length} kolom, seharusnya ${headerRow.length} kolom.`
      };
    }

    const rec = {};
    for (const col of CSV_COLUMNS) {
      rec[col] = item.values[colIndex[col]].trim();
    }

    if (!rec.nomor_pengajuan || !rec.kode_pemilik || !rec.jenis_surat) {
      return {
        ok: false,
        error: `Baris ${item.line} tidak valid: nomor_pengajuan, kode_pemilik, dan jenis_surat wajib diisi.`
      };
    }

    if (!VALID_STATUSES.includes(rec.status)) {
      return {
        ok: false,
        error: `Baris ${item.line} (${rec.nomor_pengajuan}): status "${rec.status}" tidak sah. Hanya Diterima, Diproses, atau Selesai.`
      };
    }

    const dCreated = Date.parse(rec.dibuat_pada);
    const dUpdated = Date.parse(rec.diperbarui_pada);
    if (Number.isNaN(dCreated) || Number.isNaN(dUpdated)) {
      return {
        ok: false,
        error: `Baris ${item.line} (${rec.nomor_pengajuan}): format tanggal dibuat_pada atau diperbarui_pada tidak valid.`
      };
    }

    records.push(rec);
  }

  return { ok: true, records, delimiter: parsed.delimiter, format: "CSV" };
}

/**
 * Mengubah daftar record bisnis menjadi JSON standar terbuka (tanpa rahasia/identitas asli).
 */
export function recordsToOpenJson(records) {
  return JSON.stringify(
    {
      schema: "ksm-open-migration-v1",
      exported_at: new Date().toISOString(),
      columns: CSV_COLUMNS,
      row_count: records.length,
      records
    },
    null,
    2
  );
}

/**
 * Mem-parse dan memvalidasi file JSON standar terbuka (hasil Ekspor JSON maupun file Backup JSON).
 */
export function parseAndValidateMigrationJson(text) {
  let parsed;
  try {
    const clean = String(text || "").replace(/^\uFEFF/, "").replace(/\u0000/g, "").trim();
    if (!clean) {
      return { ok: false, error: "File JSON kosong." };
    }
    parsed = JSON.parse(clean);
  } catch (err) {
    return { ok: false, error: `Format JSON rusak / tidak valid: ${err.message}` };
  }

  let rawList = null;
  if (Array.isArray(parsed)) {
    rawList = parsed;
  } else if (parsed && Array.isArray(parsed.records)) {
    rawList = parsed.records;
  } else if (parsed && Array.isArray(parsed.snapshot_json)) {
    rawList = parsed.snapshot_json;
  }

  if (!rawList) {
    return {
      ok: false,
      error: 'Struktur JSON tidak dikenali. Gunakan array atau objek dengan properti "records" / "snapshot_json".'
    };
  }

  const records = [];
  for (let i = 0; i < rawList.length; i++) {
    const item = rawList[i];
    if (!item || typeof item !== "object") {
      return { ok: false, error: `Entri JSON ke-${i + 1} bukan objek data yang sah.` };
    }
    const rec = {
      nomor_pengajuan: String(item.nomor_pengajuan ?? item.request_no ?? "").trim(),
      kode_pemilik: String(item.kode_pemilik ?? item.owner_ref ?? "").trim(),
      jenis_surat: String(item.jenis_surat ?? item.letter_type ?? "").trim(),
      catatan_simulasi: String(item.catatan_simulasi ?? item.simulation_note ?? "").trim(),
      status: String(item.status ?? "").trim(),
      dibuat_pada: String(item.dibuat_pada ?? item.created_at ?? "").trim(),
      diperbarui_pada: String(item.diperbarui_pada ?? item.updated_at ?? "").trim()
    };

    if (!rec.nomor_pengajuan || !rec.kode_pemilik || !rec.jenis_surat) {
      return {
        ok: false,
        error: `Entri JSON ke-${i + 1} tidak valid: nomor_pengajuan, kode_pemilik, dan jenis_surat wajib diisi.`
      };
    }

    if (!VALID_STATUSES.includes(rec.status)) {
      return {
        ok: false,
        error: `Entri JSON ke-${i + 1} (${rec.nomor_pengajuan}): status "${rec.status}" tidak sah. Hanya Diterima, Diproses, atau Selesai.`
      };
    }

    if (Number.isNaN(Date.parse(rec.dibuat_pada)) || Number.isNaN(Date.parse(rec.diperbarui_pada))) {
      return {
        ok: false,
        error: `Entri JSON ke-${i + 1} (${rec.nomor_pengajuan}): format tanggal dibuat_pada atau diperbarui_pada tidak valid.`
      };
    }

    records.push(rec);
  }

  return { ok: true, records, format: "JSON", delimiter: null };
}

/**
 * Deteksi otomatis format file migrasi (.json atau .csv) lalu validasi ketat.
 */
export function parseAndValidateMigrationFile(filename, text) {
  const clean = String(text || "").replace(/^\uFEFF/, "").trim();
  const isJsonExt = /\.json$/i.test(String(filename || ""));
  const looksLikeJson = clean.startsWith("{") || clean.startsWith("[");
  if (isJsonExt || looksLikeJson) {
    return parseAndValidateMigrationJson(text);
  }
  return parseAndValidateMigrationCsv(text);
}

/**
 * Generator file CSV simulasi gagal untuk memudahkan demonstrasi berulang di kelas.
 */
export function buildFaultyCsvDemo(records, variant) {
  const cloned = records.map((r) => ({ ...r }));

  if (variant === "status_mismatch") {
    if (cloned.length === 0) {
      return { filename: "simulasi-gagal-status.csv", content: recordsToCsv(cloned), note: "Tidak ada data." };
    }
    const target = cloned.find((r) => r.status === "Diproses") || cloned[0];
    target.status = target.status === "Diproses" ? "Diterima" : "Diproses";
    return {
      filename: "simulasi-gagal-status-berbeda.csv",
      content: recordsToCsv(cloned),
      note: `Status ${target.nomor_pengajuan} sengaja diubah menjadi "${target.status}" sementara jumlah baris tetap sama.`
    };
  }

  if (variant === "missing_row") {
    const removed = cloned.pop();
    return {
      filename: "simulasi-gagal-nomor-hilang.csv",
      content: recordsToCsv(cloned),
      note: removed ? `Baris ${removed.nomor_pengajuan} sengaja dihilangkan dari CSV.` : "Data kosong."
    };
  }

  if (variant === "extra_row") {
    const nowIso = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
    cloned.push({
      nomor_pengajuan: "KSM-2026-9999",
      kode_pemilik: "PEMILIK-0000000000",
      jenis_surat: "Surat Keterangan Domisili (Simulasi)",
      catatan_simulasi: "Baris tambahan tidak sah di CSV",
      status: "Diterima",
      dibuat_pada: nowIso,
      diperbarui_pada: nowIso
    });
    return {
      filename: "simulasi-gagal-nomor-tambahan.csv",
      content: recordsToCsv(cloned),
      note: "Ditambahkan 1 baris asing KSM-2026-9999 yang tidak ada di Sistem A."
    };
  }

  if (variant === "duplicate_row") {
    if (cloned.length > 0) {
      cloned.push({ ...cloned[0] });
    }
    return {
      filename: "simulasi-gagal-nomor-duplikat.csv",
      content: recordsToCsv(cloned),
      note: cloned.length > 0 ? `Nomor ${cloned[0].nomor_pengajuan} sengaja digandakan di CSV.` : "Data kosong."
    };
  }

  return {
    filename: "simulasi-gagal-file-rusak.csv",
    content: "nomor_pengajuan,status\r\nKSM-2026-0001,\"Nilai rusak tanpa kutip penutup\r\n",
    note: "Header tidak lengkap dan terdapat tanda kutip tak tertutup (file CSV rusak)."
  };
}

/**
 * Mengunduh teks sebagai file lokal di browser.
 */
export function triggerDownload(filename, content, mimeType = "text/plain;charset=utf-8") {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(url);
    a.remove();
  }, 150);
}
