/* Utilidades compartidas (pesos, fechas, almacenamiento). Sin dependencias. */
(function (root) {
  const COP = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 0 });
  const COP2 = new Intl.NumberFormat("es-CO", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  function parseMoney(s) {
    if (s == null) return NaN;
    let t = String(s).trim();
    if (!t) return NaN;
    t = t.replace(/[$\s]/g, "");
    // 1.750.905,50  or  1,750,905.50  or  1750905
    if (t.includes(",") && t.includes(".")) {
      if (t.lastIndexOf(",") > t.lastIndexOf(".")) t = t.replace(/\./g, "").replace(",", ".");
      else t = t.replace(/,/g, "");
    } else if ((t.match(/\./g) || []).length > 1) {
      t = t.replace(/\./g, "");
    } else if ((t.match(/,/g) || []).length > 1) {
      t = t.replace(/,/g, "");
    } else if (t.includes(",") && !t.includes(".")) {
      const dec = t.split(",")[1];
      t = dec && dec.length <= 2 ? t.replace(",", ".") : t.replace(/,/g, "");
    } else if ((t.match(/\./g) || []).length === 1) {
      const dec = t.split(".")[1] || "";
      // En Colombia un solo punto con 3 decimales es miles: 50.000 → 50000. 1,50 se escribe con coma.
      if (dec.length === 3) t = t.replace(/\./g, "");
    }
    const n = Number(t);
    return Number.isFinite(n) ? n : NaN;
  }

  function formatCOP(n, decimals) {
    if (!Number.isFinite(n)) return "—";
    return (decimals ? COP2 : COP).format(Math.round(decimals ? n * 100 : n) / (decimals ? 100 : 1));
  }

  function formatMoney(n, currency) {
    if (!Number.isFinite(n)) return "—";
    try {
      return new Intl.NumberFormat("es-CO", {
        style: "currency",
        currency: currency || "COP",
        maximumFractionDigits: currency === "COP" || currency === "CLP" || currency === "JPY" ? 0 : 2,
      }).format(n);
    } catch {
      return formatCOP(n, currency !== "COP") + " " + (currency || "");
    }
  }

  function todayISO() {
    const d = new Date();
    const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
    return z.toISOString().slice(0, 10);
  }

  function load(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }
  function save(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (_) {}
  }
  function clear(key) {
    try { localStorage.removeItem(key); } catch (_) {}
  }

  function $(sel, rootEl) { return (rootEl || document).querySelector(sel); }
  function $$(sel, rootEl) { return Array.from((rootEl || document).querySelectorAll(sel)); }

  function on(el, ev, fn) { if (el) el.addEventListener(ev, fn); }

  function printPage() { window.print(); }

  function shareText(title, text) {
    if (navigator.share) {
      return navigator.share({ title, text }).catch(() => copy(text));
    }
    return copy(text);
  }

  async function copy(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  }

  function waLink(phone, text) {
    const digits = String(phone || "").replace(/\D/g, "");
    const msg = encodeURIComponent(text || "");
    if (digits) return "https://wa.me/" + digits + (msg ? "?text=" + msg : "");
    return "https://wa.me/?text=" + msg;
  }

  // Número a letras en español (para cuentas de cobro). Hasta 999.999.999.999,99
  const UNITS = ["", "un", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve"];
  const TEENS = ["diez", "once", "doce", "trece", "catorce", "quince", "dieciséis", "diecisiete", "dieciocho", "diecinueve"];
  const TENS = ["", "", "veinte", "treinta", "cuarenta", "cincuenta", "sesenta", "setenta", "ochenta", "noventa"];
  const HUNDS = ["", "ciento", "doscientos", "trescientos", "cuatrocientos", "quinientos", "seiscientos", "setecientos", "ochocientos", "novecientos"];

  function chunkToWords(n) {
    if (n === 0) return "";
    if (n === 100) return "cien";
    const h = Math.floor(n / 100), t = Math.floor((n % 100) / 10), u = n % 10, rem = n % 100;
    let s = h ? HUNDS[h] + (rem ? " " : "") : "";
    if (rem >= 10 && rem < 20) s += TEENS[rem - 10];
    else if (rem >= 21 && rem < 30) s += u ? "veinti" + (u === 1 ? "uno" : UNITS[u]) : "veinte";
    else {
      if (t >= 2) s += TENS[t] + (u ? " y " + (u === 1 ? "uno" : UNITS[u]) : "");
      else if (u) s += UNITS[u] === "un" ? "un" : UNITS[u];
    }
    return s.trim();
  }

  function numberToWords(n) {
    n = Math.round(Number(n));
    if (!Number.isFinite(n) || n < 0) return "";
    if (n === 0) return "cero";
    const billions = Math.floor(n / 1e9);
    const millions = Math.floor((n % 1e9) / 1e6);
    const thousands = Math.floor((n % 1e6) / 1e3);
    const rest = n % 1e3;
    const parts = [];
    if (billions) parts.push(billions === 1 ? "mil" : chunkToWords(billions) + " mil"); // not used often; below 1e12 we use mil millones
    // redo with millones / mil millones
    return "";
  }

  function amountToWordsCOP(n) {
    n = Math.round(Number(n) || 0);
    if (n === 0) return "Cero pesos m/cte";
    const millones = Math.floor(n / 1e6);
    const miles = Math.floor((n % 1e6) / 1e3);
    const rest = n % 1e3;
    const parts = [];
    if (millones) {
      if (millones === 1) parts.push("un millón");
      else parts.push(chunkToWords(millones) + " millones");
    }
    if (miles) {
      if (miles === 1) parts.push("mil");
      else parts.push(chunkToWords(miles) + " mil");
    }
    if (rest) {
      let w = chunkToWords(rest);
      if (rest === 1 && !millones && !miles) w = "un";
      else if (rest % 10 === 1 && rest !== 11) w = w.replace(/un$/, "un");
      parts.push(w);
    }
    let phrase = parts.join(" ").replace(/\s+/g, " ").trim();
    phrase = phrase.charAt(0).toUpperCase() + phrase.slice(1);
    if (n === 1) return "Un peso m/cte";
    const onlyMillions = millones && !miles && !rest;
    phrase = phrase.replace(/veintiuno$/i, "veintiún");
    phrase = phrase.charAt(0).toUpperCase() + phrase.slice(1);
    if (onlyMillions) return phrase + " de pesos m/cte";
    return phrase + " pesos m/cte";
  }

  root.Kit = {
    parseMoney, formatCOP, formatMoney, todayISO, load, save, clear,
    $, $$, on, printPage, shareText, copy, waLink, amountToWordsCOP, chunkToWords,
  };
  if (typeof module !== "undefined") module.exports = root.Kit;
})(typeof window !== "undefined" ? window : global);
