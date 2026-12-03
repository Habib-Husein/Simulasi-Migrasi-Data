/**
 * assets/js/mascot.js
 * Maskot interaktif "Penjaga Privasi" (SVG ringan, tanpa pustaka eksternal).
 * - Mata dan kepala mengikuti kursor secara halus.
 * - Berpaling dan menutup mata ketika pengguna mengetik kolom sensitif/pribadi
 *   (kata sandi, catatan pribadi, konfirmasi reset).
 * - Tersenyum ramah saat diarahkan ke tombol masuk Google / kirim surat.
 * - Sepenuhnya terisolasi; tidak mengubah alur formulir, auth, maupun RPC.
 */

const PRIVATE_SELECTORS = [
  'input[type="password"]',
  "#adminPasswordInput",
  "#simulationNoteInput",
  "#resetConfirmInput",
  '[data-private-field="true"]'
].join(",");

const CURIOUS_SELECTORS = [
  "#adminEmailInput",
  "#searchRequestInput"
].join(",");

const HAPPY_SELECTORS = [
  "#btnVisitorGoogleLogin",
  "#btnAdminGoogleLogin",
  "#submitRequestBtn"
].join(",");

function buildMascotSvg(uid) {
  return `
    <svg class="ksm-mascot-svg" viewBox="0 0 120 104" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <defs>
        <linearGradient id="ksmBodyGrad_${uid}" x1="20" y1="16" x2="100" y2="96" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="var(--mascot-body-top)"/>
          <stop offset="100%" stop-color="var(--mascot-body-bot)"/>
        </linearGradient>
        <linearGradient id="ksmVisorGrad_${uid}" x1="28" y1="34" x2="92" y2="76" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="var(--mascot-visor-top)"/>
          <stop offset="100%" stop-color="var(--mascot-visor-bot)"/>
        </linearGradient>
      </defs>

      <!-- Bayangan lembut bawah -->
      <ellipse class="ksm-shadow" cx="60" cy="96" rx="28" ry="4.5" fill="var(--mascot-shadow)"/>

      <!-- Grup kepala (mengikuti kursor & berpaling saat mode privasi) -->
      <g class="ksm-head">
        <!-- Antena kecil bercahaya -->
        <line x1="60" y1="19" x2="60" y2="11" stroke="var(--mascot-stroke)" stroke-width="2.6" stroke-linecap="round"/>
        <circle class="ksm-antenna-dot" cx="60" cy="8.5" r="4" fill="var(--mascot-accent)"/>

        <!-- Telinga bulat imut kiri & kanan -->
        <circle cx="29" cy="31" r="10.5" fill="url(#ksmBodyGrad_${uid})" stroke="var(--mascot-stroke)" stroke-width="2"/>
        <circle cx="29" cy="31" r="5" fill="var(--mascot-ear-inner)"/>
        <circle cx="91" cy="31" r="10.5" fill="url(#ksmBodyGrad_${uid})" stroke="var(--mascot-stroke)" stroke-width="2"/>
        <circle cx="91" cy="31" r="5" fill="var(--mascot-ear-inner)"/>

        <!-- Bentuk kepala kapsul -->
        <rect x="20" y="21" width="80" height="66" rx="31" fill="url(#ksmBodyGrad_${uid})" stroke="var(--mascot-stroke)" stroke-width="2"/>

        <!-- Visor wajah -->
        <rect x="29" y="34" width="62" height="41" rx="19" fill="url(#ksmVisorGrad_${uid})" stroke="var(--mascot-visor-stroke)" stroke-width="1.4"/>

        <!-- Pipi merona lembut -->
        <ellipse class="ksm-blush" cx="38.5" cy="61" rx="5.5" ry="3" fill="var(--mascot-blush)"/>
        <ellipse class="ksm-blush" cx="81.5" cy="61" rx="5.5" ry="3" fill="var(--mascot-blush)"/>

        <!-- Mata normal (mengikuti kursor + berkedip alami) -->
        <g class="ksm-eyes-open">
          <g class="ksm-eye-blink">
            <circle cx="45" cy="52" r="8.2" fill="#f8fafc"/>
            <circle cx="75" cy="52" r="8.2" fill="#f8fafc"/>
            <g class="ksm-pupils">
              <circle cx="45" cy="52" r="4.5" fill="#0b0d17"/>
              <circle cx="43.2" cy="50" r="1.6" fill="#ffffff"/>
              <circle cx="47.2" cy="54" r="0.9" fill="#00f0ff" opacity="0.85"/>

              <circle cx="75" cy="52" r="4.5" fill="#0b0d17"/>
              <circle cx="73.2" cy="50" r="1.6" fill="#ffffff"/>
              <circle cx="77.2" cy="54" r="0.9" fill="#00f0ff" opacity="0.85"/>
            </g>
          </g>
        </g>

        <!-- Mata senang (^ ^) saat hover tombol utama -->
        <g class="ksm-eyes-happy">
          <path d="M38.5 53.5 Q45 45.5 51.5 53.5" stroke="#ffffff" stroke-width="3" stroke-linecap="round" fill="none"/>
          <path d="M68.5 53.5 Q75 45.5 81.5 53.5" stroke="#ffffff" stroke-width="3" stroke-linecap="round" fill="none"/>
        </g>

        <!-- Mulut ekspresif -->
        <path class="ksm-mouth-normal" d="M54.5 63.5 Q60 68 65.5 63.5" stroke="#e2e8f0" stroke-width="2.2" stroke-linecap="round" fill="none"/>
        <path class="ksm-mouth-shy" d="M56.5 65.5 Q60 63.8 63.5 65.5" stroke="#cbd5e1" stroke-width="2.2" stroke-linecap="round" fill="none"/>

        <!-- Tangan kiri & kanan (naik menutup mata saat kolom pribadi aktif) -->
        <g class="ksm-paw ksm-paw-left">
          <rect x="27" y="77" width="23" height="16" rx="8" fill="var(--mascot-paw)" stroke="var(--mascot-stroke)" stroke-width="1.8"/>
          <circle cx="34" cy="85" r="2" fill="var(--mascot-ear-inner)"/>
          <circle cx="39" cy="83.5" r="2" fill="var(--mascot-ear-inner)"/>
          <circle cx="44" cy="85" r="2" fill="var(--mascot-ear-inner)"/>
        </g>
        <g class="ksm-paw ksm-paw-right">
          <rect x="70" y="77" width="23" height="16" rx="8" fill="var(--mascot-paw)" stroke="var(--mascot-stroke)" stroke-width="1.8"/>
          <circle cx="76" cy="85" r="2" fill="var(--mascot-ear-inner)"/>
          <circle cx="81" cy="83.5" r="2" fill="var(--mascot-ear-inner)"/>
          <circle cx="86" cy="85" r="2" fill="var(--mascot-ear-inner)"/>
        </g>
      </g>
    </svg>
  `;
}

function getPrivacyCaption(el) {
  if (!el) return "Privasi terjaga — saya tidak mengintip.";
  if (el.type === "password" || el.id === "adminPasswordInput") {
    return "Kata sandi rahasia — saya berpaling!";
  }
  if (el.id === "simulationNoteInput") {
    return "Catatan pribadi — saya tutup mata dulu.";
  }
  if (el.id === "resetConfirmInput") {
    return "Aksi sensitif — saya tidak mengintip.";
  }
  return "Privasi terjaga — saya berpaling!";
}

function initMascot() {
  const reducedMotion =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const instances = [];

  function mountInline(slotId, uid, defaultCaption) {
    const slot = document.getElementById(slotId);
    if (!slot) return;
    slot.innerHTML = `
      <div class="ksm-mascot-inline" data-mascot-instance="${uid}">
        <div class="ksm-mascot-stage">${buildMascotSvg(uid)}</div>
        <div class="ksm-mascot-pill" data-mascot-caption>${defaultCaption}</div>
      </div>
    `;
    const root = slot.querySelector(".ksm-mascot-inline");
    instances.push({
      kind: "inline",
      root,
      defaultCaption,
      captionEl: root.querySelector("[data-mascot-caption]"),
      headEl: root.querySelector(".ksm-head"),
      pupilsEl: root.querySelector(".ksm-pupils"),
      curX: 0,
      curY: 0
    });
  }

  function mountFloating() {
    if (document.getElementById("ksmFloatingMascot")) return;
    const dock = document.createElement("div");
    dock.id = "ksmFloatingMascot";
    dock.className = "ksm-mascot-floating hidden";
    dock.innerHTML = `
      <div class="ksm-float-bubble" data-mascot-caption>Privasi terjaga!</div>
      <button type="button" class="ksm-float-btn" title="Penjaga Privasi KSM (klik untuk menyembunyikan/menampilkan)" aria-label="Penjaga Privasi">
        ${buildMascotSvg("float")}
      </button>
    `;
    document.body.appendChild(dock);

    const btn = dock.querySelector(".ksm-float-btn");
    let minimized = false;
    btn.addEventListener("click", () => {
      minimized = !minimized;
      dock.classList.toggle("is-minimized", minimized);
    });

    instances.push({
      kind: "floating",
      root: dock,
      defaultCaption: "Siap menjaga privasi!",
      captionEl: dock.querySelector("[data-mascot-caption]"),
      headEl: dock.querySelector(".ksm-head"),
      pupilsEl: dock.querySelector(".ksm-pupils"),
      curX: 0,
      curY: 0
    });
  }

  mountInline("visitorMascotSlot", "vis", "Halo! Privasi surat Anda dijaga di sini.");
  mountInline("adminMascotSlot", "adm", "Saya akan berpaling saat Anda mengetik kata sandi.");
  mountFloating();

  let pointerX = window.innerWidth * 0.5;
  let pointerY = window.innerHeight * 0.4;
  let activeMode = "idle"; // "idle" | "shy" | "curious" | "happy"
  let activeCaption = null;

  function isElementVisible(el) {
    return Boolean(el && !el.classList.contains("hidden") && el.offsetParent !== null);
  }

  function syncFloatingVisibility() {
    const floatInst = instances.find((i) => i.kind === "floating");
    if (!floatInst) return;
    const visitorGateVisible = isElementVisible(document.getElementById("visitorLoginGate"));
    const adminLoginVisible = isElementVisible(document.getElementById("adminLoginCard"));
    const assistantVisible = isElementVisible(document.getElementById("assistantView"));
    const shouldShowFloat = !visitorGateVisible && !adminLoginVisible && !assistantVisible;
    floatInst.root.classList.toggle("hidden", !shouldShowFloat);
  }

  function applyMode(mode, captionText = null) {
    activeMode = mode;
    activeCaption = captionText;
    instances.forEach((inst) => {
      inst.root.classList.toggle("is-shy", mode === "shy");
      inst.root.classList.toggle("is-curious", mode === "curious");
      inst.root.classList.toggle("is-happy", mode === "happy");
      if (inst.captionEl) {
        inst.captionEl.textContent = captionText || inst.defaultCaption;
      }
    });
  }

  // Lacak posisi pointer/sentuhan
  window.addEventListener(
    "pointermove",
    (e) => {
      pointerX = e.clientX;
      pointerY = e.clientY;
    },
    { passive: true }
  );

  // Deteksi fokus pada kolom pribadi / sensitif
  document.addEventListener("focusin", (e) => {
    const target = e.target;
    if (!(target instanceof Element)) return;
    if (target.matches(PRIVATE_SELECTORS)) {
      applyMode("shy", getPrivacyCaption(target));
    } else if (target.matches(CURIOUS_SELECTORS)) {
      applyMode("curious", "Menyimak isian Anda...");
    }
  });

  document.addEventListener("focusout", (e) => {
    const next = e.relatedTarget;
    if (next instanceof Element && next.matches(PRIVATE_SELECTORS)) {
      return;
    }
    if (next instanceof Element && next.matches(CURIOUS_SELECTORS)) {
      return;
    }
    applyMode("idle", null);
  });

  // Ekspresi ramah saat diarahkan ke tombol utama
  document.addEventListener("pointerover", (e) => {
    if (activeMode === "shy") return;
    const target = e.target;
    if (target instanceof Element && target.closest(HAPPY_SELECTORS)) {
      applyMode("happy", "Ayo lanjut, data Anda aman!");
    }
  });

  document.addEventListener("pointerout", (e) => {
    if (activeMode !== "happy") return;
    const target = e.target;
    if (target instanceof Element && target.closest(HAPPY_SELECTORS)) {
      applyMode("idle", null);
    }
  });

  // Pantau perubahan tampilan (login gate vs dashboard) agar tidak ada 2 maskot bersamaan
  const observer = new MutationObserver(syncFloatingVisibility);
  observer.observe(document.body, {
    attributes: true,
    subtree: true,
    attributeFilter: ["class"]
  });
  syncFloatingVisibility();

  // Loop animasi halus mata mengikuti kursor
  if (!reducedMotion) {
    let rafId = 0;
    const tick = () => {
      for (const inst of instances) {
        if (!isElementVisible(inst.root)) continue;
        const rect = inst.root.getBoundingClientRect();
        const cx = rect.left + rect.width * 0.5;
        const cy = rect.top + rect.height * 0.45;

        let targetX = 0;
        let targetY = 0;

        if (activeMode === "shy") {
          // Berpaling kuat ke samping atas
          targetX = 6.2;
          targetY = -3.5;
        } else if (activeMode === "curious") {
          targetX = 0;
          targetY = 3.6;
        } else {
          const dx = pointerX - cx;
          const dy = pointerY - cy;
          const dist = Math.hypot(dx, dy) || 1;
          const strength = Math.min(1, dist / 240);
          targetX = (dx / dist) * 5.6 * strength;
          targetY = (dy / dist) * 4.2 * strength;
        }

        inst.curX += (targetX - inst.curX) * 0.16;
        inst.curY += (targetY - inst.curY) * 0.16;

        if (inst.pupilsEl) {
          inst.pupilsEl.style.transform = `translate(${inst.curX.toFixed(2)}px, ${inst.curY.toFixed(2)}px)`;
        }
        if (inst.headEl && activeMode !== "shy") {
          const tilt = (inst.curX * 0.65).toFixed(2);
          const hx = (inst.curX * 0.42).toFixed(2);
          const hy = (inst.curY * 0.35).toFixed(2);
          inst.headEl.style.transform = `translate(${hx}px, ${hy}px) rotate(${tilt}deg)`;
        } else if (inst.headEl && activeMode === "shy") {
          inst.headEl.style.transform = "";
        }
      }
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    window.addEventListener("beforeunload", () => window.cancelAnimationFrame(rafId));
  }
}

try {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initMascot);
  } else {
    initMascot();
  }
} catch {
  // Maskot bersifat dekoratif; jangan pernah mengganggu fungsi utama aplikasi.
}
