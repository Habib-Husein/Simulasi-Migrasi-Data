/**
 * assets/js/assistant.js
 * Asisten Informasi Layanan Kelurahan — Perbandingan Arsitektur Green Computing:
 * - Mode Rule-Based (0 MB, <10 ms, tanpa GPU) untuk pertanyaan rutin KTP/KK/Domisili/SKTM/SKU.
 * - Mode Simulasi AI Besar (~210 MB / WebGPU) untuk memperlihatkan pemborosan komputasi & jeda respon.
 * Sepenuhnya terisolasi di sisi klien (0 panggilan backend, 0 ketergantungan eksternal).
 */

const QUICK_PROMPTS = [
  { label: "Syarat Domisili", query: "Apa syarat membuat Surat Keterangan Domisili?" },
  { label: "Syarat SKTM", query: "Bagaimana syarat mengurus SKTM?" },
  { label: "Pembuatan KTP", query: "Apa syarat pembuatan KTP / e-KTP?" },
  { label: "Kartu Keluarga (KK)", query: "Syarat mengurus Kartu Keluarga (KK)?" },
  { label: "Syarat SKU", query: "Apa syarat Surat Keterangan Usaha (SKU)?" },
  { label: "Biaya & Jam Layanan", query: "Berapa biaya layanan dan jam operasional kelurahan?" }
];

const RULES_KB = [
  {
    topik: "Surat Keterangan Domisili",
    keywords: ["domisili", "tinggal", "alamat", "pindah alamat"],
    jawaban:
      "Persyaratan **Surat Keterangan Domisili**:\n" +
      "1. Fotokopi KTP dan Kartu Keluarga (KK)\n" +
      "2. Surat Pengantar dari RT/RW setempat\n" +
      "3. Dokumen pendukung bila diperlukan (Surat Nikah / surat keterangan kontrak)\n\n" +
      "Estimasi proses: **1–2 hari kerja** dan **100% gratis**."
  },
  {
    topik: "SKTM",
    keywords: ["sktm", "tidak mampu", "beasiswa", "bansos", "miskin", "keringanan"],
    jawaban:
      "Persyaratan **Surat Keterangan Tidak Mampu (SKTM)**:\n" +
      "1. Fotokopi KTP dan Kartu Keluarga (KK)\n" +
      "2. Surat Pengantar dari RT/RW setempat\n" +
      "3. Dokumen pendukung keperluan (surat sekolah/kampus atau bukti tagihan)\n\n" +
      "Estimasi proses: **1–2 hari kerja** dan **100% gratis**."
  },
  {
    topik: "KTP / e-KTP",
    keywords: ["ktp", "kartu tanda penduduk", "e-ktp", "ektp", "rekam", "sidik jari"],
    jawaban:
      "Persyaratan pengantar **KTP / e-KTP**:\n" +
      "1. Berusia minimal 17 tahun atau sudah menikah\n" +
      "2. Fotokopi Kartu Keluarga (KK) terbaru\n" +
      "3. Fotokopi Akta Kelahiran & Surat Pengantar RT/RW\n\n" +
      "Perekaman biometrik (foto & sidik jari) dilanjutkan di Kecamatan atau Disdukcapil."
  },
  {
    topik: "Kartu Keluarga (KK)",
    keywords: ["kartu keluarga", "pecah kk", "tambah anggota", "perubahan kk"],
    exactWords: ["kk"],
    jawaban:
      "Persyaratan pengurusan **Kartu Keluarga (KK)**:\n" +
      "1. Kartu Keluarga (KK) asli yang lama\n" +
      "2. Fotokopi Buku Nikah / Akta Perkawinan atau Akta Kelahiran anggota baru\n" +
      "3. Surat Pengantar RT/RW (serta SKPWNI bila pindahan)\n\n" +
      "Pengantar kelurahan diproses **1–2 hari kerja** dan **gratis**."
  },
  {
    topik: "Surat Keterangan Usaha (SKU)",
    keywords: ["sku", "usaha", "dagang", "toko", "umkm", "kur", "modal"],
    jawaban:
      "Persyaratan **Surat Keterangan Usaha (SKU)**:\n" +
      "1. Fotokopi KTP dan Kartu Keluarga (KK)\n" +
      "2. Surat Pengantar dari RT/RW setempat\n" +
      "3. Surat pernyataan kepemilikan usaha & foto lokasi usaha\n\n" +
      "Estimasi proses: **1–2 hari kerja** dan **gratis**."
  },
  {
    topik: "Surat Keterangan Kematian",
    keywords: ["kematian", "meninggal", "wafat", "almarhum", "waris"],
    jawaban:
      "Persyaratan **Surat Keterangan Kematian**:\n" +
      "1. Surat keterangan kematian dari dokter, puskesmas, atau rumah sakit\n" +
      "2. Fotokopi KTP & KK almarhum/almarhumah\n" +
      "3. Fotokopi KTP pelapor, dua saksi, dan Pengantar RT/RW\n\n" +
      "Diprioritaskan selesai dalam **1 hari kerja** tanpa biaya."
  },
  {
    topik: "Di Luar Kewenangan (SIM)",
    keywords: ["surat izin mengemudi", "bikin sim", "perpanjang sim"],
    exactWords: ["sim"],
    jawaban:
      "Pembuatan atau perpanjangan **SIM** bukan kewenangan kelurahan, melainkan **Polri (Satpas / Digital Korlantas POLRI)**."
  },
  {
    topik: "Biaya & Jam Layanan",
    keywords: ["biaya", "bayar", "gratis", "tarif", "pungli", "jam", "buka", "tutup", "operasional", "jadwal"],
    jawaban:
      "**Biaya Layanan:** Seluruh pengurusan surat pengantar di kelurahan **100% GRATIS (Rp 0)**.\n\n" +
      "**Jam Operasional:**\n" +
      "• Senin – Kamis: 08.00 – 15.00 WIB (Istirahat 12.00 – 13.00 WIB)\n" +
      "• Jumat: 08.00 – 14.30 WIB\n" +
      "• Sabtu, Minggu, & hari libur nasional: Tutup"
  },
  {
    topik: "Lama Proses & Pelacakan",
    keywords: ["lama", "berapa hari", "proses", "waktu", "kapan selesai", "lacak", "cek status"],
    jawaban:
      "Estimasi penyelesaian surat kelurahan adalah **1–3 hari kerja**. Anda dapat melacak status (`Diterima` → `Diproses` → `Selesai`) kapan saja di tab **Loket Warga → Surat Saya** — bahkan ketika sistem sedang dalam jeda migrasi antarvendor."
  }
];

const GREETINGS_KB = [
  {
    keywords: ["halo", "hai", "pagi", "siang", "sore", "malam", "assalamualaikum", "tes"],
    jawaban:
      "Halo! Saya asisten informasi layanan Kelurahan Suka Maju (Simulasi). Silakan pilih tombol pertanyaan cepat di bawah atau tanyakan persyaratan **Domisili, SKTM, KTP, KK, SKU, Kematian, biaya, atau jam layanan**."
  },
  {
    keywords: ["terima kasih", "makasih", "thanks", "trims"],
    jawaban: "Sama-sama! Silakan tanyakan kembali jika masih ada pertanyaan administrasi kelurahan."
  }
];

const BLOCKED_WORDS = ["anjing", "babi", "bangsat", "goblok", "tolol", "idiot", "bego", "kontol", "memek"];

function escHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatRichText(text) {
  return escHtml(text)
    .replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>")
    .replace(/`(.*?)`/g, '<code class="mono">$1</code>')
    .replace(/\n/g, "<br>");
}

function evaluateRuleQuery(rawText) {
  const t0 = performance.now();
  const clean = String(rawText || "").trim();
  const lower = clean.toLowerCase();
  const words = lower.replace(/[^a-z0-9\s-]/g, " ").split(/\s+/).filter(Boolean);

  if (BLOCKED_WORDS.some((w) => words.includes(w))) {
    return {
      topik: "Filter Etika",
      jawaban: "Mohon gunakan bahasa yang sopan. Asisten ini khusus untuk informasi pelayanan administrasi kelurahan.",
      elapsedMs: Math.max(0.2, +(performance.now() - t0).toFixed(2))
    };
  }

  for (const rule of RULES_KB) {
    const exactHit = rule.exactWords && rule.exactWords.some((w) => words.includes(w));
    const kwHit = rule.keywords.some((kw) => lower.includes(kw));
    if (exactHit || kwHit) {
      return {
        topik: rule.topik,
        jawaban: rule.jawaban,
        elapsedMs: Math.max(0.2, +(performance.now() - t0).toFixed(2))
      };
    }
  }

  for (const g of GREETINGS_KB) {
    if (g.keywords.some((kw) => lower.includes(kw))) {
      return {
        topik: "Sapaan",
        jawaban: g.jawaban,
        elapsedMs: Math.max(0.2, +(performance.now() - t0).toFixed(2))
      };
    }
  }

  return {
    topik: "Di Luar Aturan Rutin",
    jawaban:
      "Pertanyaan tersebut di luar daftar aturan layanan rutin kelurahan.\n\n" +
      "Coba tanyakan seputar **Surat Domisili, SKTM, KTP, KK, SKU, Surat Kematian, biaya gratis, lama proses, atau jam operasional**.",
    elapsedMs: Math.max(0.2, +(performance.now() - t0).toFixed(2))
  };
}

export function initAssistantWidget() {
  const threadEl = document.getElementById("assistantChatThread");
  const promptsEl = document.getElementById("assistantQuickPrompts");
  const formEl = document.getElementById("assistantForm");
  const inputEl = document.getElementById("assistantInput");
  const btnRule = document.getElementById("btnModeRuleBased");
  const btnHeavy = document.getElementById("btnModeHeavyAi");
  const metricsEl = document.getElementById("assistantMetricsStrip");
  const heavyNoticeEl = document.getElementById("assistantHeavyNotice");

  if (!threadEl || !promptsEl || !formEl || !inputEl) return;

  let mode = "rule"; // "rule" | "heavy"
  let busy = false;

  function renderMetrics(lastLatencyText = "-") {
    if (!metricsEl) return;
    if (mode === "rule") {
      metricsEl.innerHTML = `
        <span class="badge badge-vendor-b">Model: 0 MB (Rule-Based)</span>
        <span class="badge badge-success">GPU: Tidak Diperlukan</span>
        <span class="badge badge-neutral tabular">Respon Terakhir: ${escHtml(lastLatencyText)}</span>
        <span class="badge badge-vendor-b">Konsumsi Daya: Sangat Rendah</span>
      `;
      if (heavyNoticeEl) heavyNoticeEl.classList.add("hidden");
    } else {
      metricsEl.innerHTML = `
        <span class="badge badge-danger">Model: ~210 MB (Simulasi AI Besar)</span>
        <span class="badge badge-warn">Kebutuhan: WebGPU / RAM Tinggi</span>
        <span class="badge badge-neutral tabular">Respon Terakhir: ${escHtml(lastLatencyText)}</span>
        <span class="badge badge-danger">Konsumsi Daya: Tinggi</span>
      `;
      if (heavyNoticeEl) heavyNoticeEl.classList.remove("hidden");
    }
  }

  function setMode(nextMode) {
    mode = nextMode;
    btnRule?.classList.toggle("active", mode === "rule");
    btnHeavy?.classList.toggle("active", mode === "heavy");
    renderMetrics("-");
  }

  function appendBubble(role, htmlBody, metaText = "") {
    const wrap = document.createElement("div");
    wrap.className = `chat-msg chat-msg-${role}`;
    wrap.innerHTML = `
      <div class="chat-avatar">${role === "user" ? "WG" : mode === "rule" ? "RB" : "AI"}</div>
      <div class="chat-bubble">
        <div class="chat-body">${htmlBody}</div>
        ${metaText ? `<div class="chat-meta tabular">${escHtml(metaText)}</div>` : ""}
      </div>
    `;
    threadEl.appendChild(wrap);
    threadEl.scrollTop = threadEl.scrollHeight;
    return wrap;
  }

  async function handleSend(text) {
    const q = String(text || "").trim();
    if (!q || busy) return;
    inputEl.value = "";
    appendBubble("user", escHtml(q));

    const result = evaluateRuleQuery(q);

    if (mode === "rule") {
      const lat = `${result.elapsedMs} ms`;
      renderMetrics(lat);
      appendBubble(
        "bot",
        formatRichText(result.jawaban),
        `Mesin: Rule-Based (0 MB) · Topik: ${result.topik} · ${lat} · Tanpa GPU`
      );
      return;
    }

    // Mode simulasi AI besar (~210 MB): memperlihatkan latensi & beban komputasi berlebih
    busy = true;
    const typing = appendBubble(
      "bot",
      '<span style="color:var(--warn-text);">Memuat bobot model AI (~210 MB) &amp; inferensi token (simulasi beban komputasi tinggi)...</span>',
      "Simulasi Vendor Lama · Konsumsi listrik & pendinginan lebih tinggi"
    );
    const simulatedDelayMs = 1450 + Math.floor(Math.random() * 550);
    await new Promise((r) => setTimeout(r, simulatedDelayMs));
    typing.remove();
    busy = false;

    const lat = `${simulatedDelayMs} ms (~${(simulatedDelayMs / 1000).toFixed(2)} dtk)`;
    renderMetrics(lat);
    appendBubble(
      "bot",
      formatRichText(result.jawaban),
      `Simulasi AI Besar (~210 MB) · Topik: ${result.topik} · ${lat} · Hasil sama, tapi jauh lebih boros energi dibanding Rule-Based`
    );
  }

  // Render quick prompts
  promptsEl.innerHTML = QUICK_PROMPTS.map(
    (p, i) => `<button type="button" class="btn btn-outline btn-sm" data-quick-prompt="${i}">${escHtml(p.label)}</button>`
  ).join("");

  promptsEl.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-quick-prompt]");
    if (!btn) return;
    const item = QUICK_PROMPTS[Number(btn.dataset.quickPrompt)];
    if (item) handleSend(item.query);
  });

  formEl.addEventListener("submit", (e) => {
    e.preventDefault();
    handleSend(inputEl.value);
  });

  btnRule?.addEventListener("click", () => setMode("rule"));
  btnHeavy?.addEventListener("click", () => setMode("heavy"));

  setMode("rule");
}
