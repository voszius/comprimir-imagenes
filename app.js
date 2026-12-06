(function () {
  const { $, on } = Kit;
  let items = [];

  function fmtBytes(n) {
    if (n < 1024) return n + " B";
    if (n < 1048576) return (n/1024).toFixed(1) + " KB";
    return (n/1048576).toFixed(2) + " MB";
  }

  function process(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const maxw = Number($("#maxw").value) || 1920;
        const q = Number($("#quality").value) / 100;
        const mime = $("#fmt").value;
        let w = img.width, h = img.height;
        if (w > maxw) { h = Math.round(h * maxw / w); w = maxw; }
        const c = document.createElement("canvas");
        c.width = w; c.height = h;
        const ctx = c.getContext("2d");
        ctx.fillStyle = "#fff";
        ctx.fillRect(0,0,w,h);
        ctx.drawImage(img, 0, 0, w, h);
        URL.revokeObjectURL(url);
        const dataUrl = mime === "image/png" ? c.toDataURL("image/png") : c.toDataURL(mime, q);
        const raw = atob(dataUrl.split(",")[1] || "");
        resolve({ name: file.name.replace(/\.[^.]+$/, "") + (mime==="image/webp"?".webp":mime==="image/png"?".png":".jpg"),
                  src: dataUrl, w, h, size: raw.length, orig: file.size });
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("bad image")); };
      img.src = url;
    });
  }

  async function addFiles(files) {
    for (const f of files) {
      if (!f.type.startsWith("image/")) continue;
      try { items.push(await process(f)); } catch (_) {}
    }
    render();
  }

  function render() {
    $("#qv").textContent = $("#quality").value;
    $("#list").innerHTML = items.map((it,i) => `
      <article class="card">
        <img src="${it.src}" alt="" style="width:100%;border-radius:10px;max-height:220px;object-fit:contain;background:#000">
        <p><b>${it.name}</b><br><span class="hint">${fmtBytes(it.orig)} → ${fmtBytes(it.size)} · ${it.w}×${it.h}</span></p>
        <div class="actions">
          <a class="btn primary small" href="${it.src}" download="${it.name}">Descargar</a>
          <button type="button" class="btn small danger" data-del="${i}">Quitar</button>
        </div>
      </article>`).join("");
  }

  function jpegToPdf(images) {
    // Minimal PDF with one JPEG (or JPEG-converted) image per A4 page.
    function enc(s) { return new TextEncoder().encode(s); }
    const parts = [];
    const offsets = [0];
    function add(u8) { parts.push(u8); }
    function addStr(s) { parts.push(enc(s)); }
    // We'll assemble at the end with xref. Collect object strings + binary.
    const objs = [];
    function obj(s, binary) {
      const i = objs.length + 1;
      objs.push({ s, binary });
      return i;
    }
    const kids = [];
    const pageIds = [];
    const imgIds = [];
    images.forEach((im, idx) => {
      const raw = atob(im.src.split(",")[1]);
      const bytes = new Uint8Array(raw.length);
      for (let i=0;i<raw.length;i++) bytes[i] = raw.charCodeAt(i);
      // Convert non-jpeg to jpeg via the data already being jpeg if format is jpg; if webp/png, re-encode is needed.
      const imgId = obj(`<< /Type /XObject /Subtype /Image /Width ${im.w} /Height ${im.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${bytes.length} >>\nstream\n`, bytes);
      imgIds.push(imgId);
      // Fit image on A4 595x842
      const aw = 595, ah = 842, m = 24;
      const maxW = aw - 2*m, maxH = ah - 2*m;
      const s = Math.min(maxW / im.w, maxH / im.h);
      const dw = im.w * s, dh = im.h * s;
      const x = (aw - dw) / 2, y = (ah - dh) / 2;
      const content = obj(`<< /Length ${`q ${dw.toFixed(2)} 0 0 ${dh.toFixed(2)} ${x.toFixed(2)} ${y.toFixed(2)} cm /Im${idx} Do Q`.length} >>\nstream\nq ${dw.toFixed(2)} 0 0 ${dh.toFixed(2)} ${x.toFixed(2)} ${y.toFixed(2)} cm /Im${idx} Do Q\nendstream\n`);
      const page = obj(`<< /Type /Page /Parent PAGES /MediaBox [0 0 595 842] /Contents ${content} 0 R /Resources << /XObject << /Im${idx} ${imgId} 0 R >> >> >>\n`);
      pageIds.push(page);
    });
    const pages = obj(`<< /Type /Pages /Count ${pageIds.length} /Kids [${pageIds.map((id) => id + " 0 R").join(" ")}] >>\n`);
    // patch parent ref
    objs.forEach((o) => { o.s = o.s.replace("/Parent PAGES", "/Parent " + pages + " 0 R"); });
    const catalog = obj(`<< /Type /Catalog /Pages ${pages} 0 R >>\n`);
    // build
    const chunks = [enc("%PDF-1.4\n")];
    const offs = [0];
    let pos = chunks[0].length;
    function push(u8) { chunks.push(u8); pos += u8.length; }
    objs.forEach((o, i) => {
      offs.push(pos);
      const head = enc((i+1) + " 0 obj\n");
      push(head);
      push(enc(o.s));
      if (o.binary) {
        push(o.binary);
        push(enc("\nendstream\nendobj\n"));
      } else {
        if (!o.s.endsWith("\n")) push(enc("\n"));
        push(enc("endobj\n"));
      }
    });
    const xrefPos = pos;
    let xref = "xref\n0 " + (objs.length+1) + "\n0000000000 65535 f \n";
    offs.slice(1).forEach((o) => { xref += String(o).padStart(10,"0") + " 00000 n \n"; });
    push(enc(xref));
    push(enc(`trailer\n<< /Size ${objs.length+1} /Root ${catalog} 0 R >>\nstartxref\n${xrefPos}\n%%EOF`));
    let total = 0; chunks.forEach((c) => total += c.length);
    const out = new Uint8Array(total);
    let p = 0; chunks.forEach((c) => { out.set(c, p); p += c.length; });
    return new Blob([out], { type: "application/pdf" });
  }

  async function asJpegSrc(it) {
    if (it.name.endsWith(".jpg") || it.src.startsWith("data:image/jpeg")) return it;
    const img = new Image();
    await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = it.src; });
    const c = document.createElement("canvas");
    c.width = it.w; c.height = it.h;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#fff"; ctx.fillRect(0,0,it.w,it.h);
    ctx.drawImage(img,0,0);
    return { ...it, src: c.toDataURL("image/jpeg", 0.85) };
  }

  const drop = $("#drop");
  on(drop, "dragover", (e) => { e.preventDefault(); drop.classList.add("drag"); });
  on(drop, "dragleave", () => drop.classList.remove("drag"));
  on(drop, "drop", (e) => { e.preventDefault(); drop.classList.remove("drag"); addFiles(e.dataTransfer.files); });
  on($("#files"), "change", (e) => addFiles(e.target.files));
  on($("#list"), "click", (e) => {
    const i = e.target.getAttribute("data-del");
    if (i == null) return;
    items.splice(Number(i), 1); render();
  });
  on($("#btn-clear"), "click", () => { items = []; render(); });
  on($("#quality"), "input", () => { $("#qv").textContent = $("#quality").value; });
  on($("#btn-all"), "click", () => {
    items.forEach((it, i) => {
      setTimeout(() => { const a = document.createElement("a"); a.href = it.src; a.download = it.name; a.click(); }, i * 250);
    });
  });
  on($("#btn-pdf"), "click", async () => {
    if (!items.length) return;
    const jpgs = [];
    for (const it of items) jpgs.push(await asJpegSrc(it));
    const blob = jpegToPdf(jpgs);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "imagenes.pdf";
    a.click();
  });
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js");
  render();
})();
