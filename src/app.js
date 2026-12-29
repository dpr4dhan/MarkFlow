(() => {
  "use strict";

  const state = {
    hasDocument: false,
    path: null,
    name: null,
    raw: "", // internal source of truth, always LF-normalized
    savedRaw: "", // last loaded/saved content (LF-normalized)
    html: "",
    view: "preview", // "preview" | "source"
    eol: "\n", // line ending restored when writing to disk
    untitled: false,
    activeBlock: null,
    blockCommitPromise: null,
    committingBlock: false,
  };

  // ---------- Elements ----------
  const el = {
    app: document.getElementById("app"),
    fileName: document.getElementById("fileName"),
    filePath: document.getElementById("filePath"),
    docTitle: document.getElementById("docTitle"),
    docSubtitle: document.getElementById("docSubtitle"),
    docHeader: document.getElementById("docHeader"),
    preview: document.getElementById("preview"),
    sourceView: document.getElementById("sourceView"),
    sourceHighlight: document.getElementById("sourceHighlight"),
    sourceCode: document.getElementById("sourceCode"),
    sourceInput: document.getElementById("sourceInput"),
    sourceStats: document.getElementById("sourceStats"),
    btnPreview: document.getElementById("btnPreview"),
    btnSource: document.getElementById("btnSource"),
    btnOpen: document.getElementById("btnOpen"),
    btnSave: document.getElementById("btnSave"),
    btnTheme: document.getElementById("btnTheme"),
    btnCopy: document.getElementById("btnCopy"),
    browserFileInput: document.getElementById("browserFileInput"),
    statusLeft: document.getElementById("statusLeft"),
    statusRight: document.getElementById("statusRight"),
    dropOverlay: document.getElementById("dropOverlay"),
    main: document.querySelector(".main"),
    docShell: document.querySelector(".doc-shell"),
    toc: document.getElementById("toc"),
    tocRail: document.getElementById("tocRail"),
    tocList: document.getElementById("tocList"),
    btnToc: document.getElementById("btnToc"),
    btnZoomOut: document.getElementById("btnZoomOut"),
    btnZoomReset: document.getElementById("btnZoomReset"),
    btnZoomIn: document.getElementById("btnZoomIn"),
  };

  // ---------- In-app updater ----------
  const updateUi = {
    banner: document.getElementById("updateBanner"),
    title: document.getElementById("updateBannerTitle"),
    detail: document.getElementById("updateBannerDetail"),
    install: document.getElementById("btnUpdateInstall"),
    later: document.getElementById("btnUpdateLater"),
  };
  let pendingUpdate = null;
  let installingUpdate = false;

  function showUpdateBanner(title, detail, showActions) {
    if (!updateUi.banner) return;
    updateUi.title.textContent = title;
    updateUi.detail.textContent = detail || "";
    updateUi.install.style.display = showActions ? "" : "none";
    updateUi.later.textContent = showActions ? "Later" : "Close";
    updateUi.banner.classList.remove("hidden");
  }

  function hideUpdateBanner() {
    if (!updateUi.banner) return;
    updateUi.banner.classList.add("hidden");
  }

  async function checkForUpdates(options) {
    const silent = !!(options && options.silent);
    if (!hasTauri() || installingUpdate) return;
    if (!silent) setStatus("Checking for updates…", "ok");
    try {
      const info = await invoke("check_for_update");
      if (info && info.version) {
        pendingUpdate = info;
        const note = info.body ? String(info.body).trim().slice(0, 180) : "A new version of MarkFlow is ready to install.";
        showUpdateBanner("Update available: v" + info.version, note, true);
        setStatus("Update v" + info.version + " available", "ok");
      } else {
        pendingUpdate = null;
        if (!silent) {
          showUpdateBanner("You're up to date", "MarkFlow is running the latest version.", false);
          setStatus("Up to date", "ok");
        }
      }
    } catch (err) {
      const msg = errorMessage(err);
      if (!silent) {
        showUpdateBanner("Update check failed", msg, false);
        setStatus("Update check failed: " + msg, "error");
      } else {
        console.debug("Update check skipped:", err);
      }
    }
  }

  async function installUpdate() {
    if (!hasTauri() || installingUpdate) return;
    installingUpdate = true;
    if (updateUi.install) { updateUi.install.disabled = true; updateUi.install.textContent = "Installing…"; }
    if (updateUi.later) updateUi.later.disabled = true;
    setStatus("Downloading and installing update…", "ok");
    showUpdateBanner("Installing update…", "MarkFlow will restart when the update is ready.", false);
    try {
      await invoke("install_update");
      setStatus("Update installed. Restarting…", "ok");
    } catch (err) {
      installingUpdate = false;
      if (updateUi.install) { updateUi.install.disabled = false; updateUi.install.textContent = "Restart to update"; }
      if (updateUi.later) updateUi.later.disabled = false;
      const msg = errorMessage(err);
      showUpdateBanner("Update failed", msg, true);
      setStatus("Update failed: " + msg, "error");
    }
  }

  // ---------- Tauri bridge ----------
  const hasTauri = () => !!(window.__TAURI__ && window.__TAURI__.core);

  async function invoke(cmd, args) {
    if (!hasTauri()) throw new Error("Tauri runtime not available.");
    return window.__TAURI__.core.invoke(cmd, args);
  }

  async function listen(event, handler) {
    if (window.__TAURI__ && window.__TAURI__.event && window.__TAURI__.event.listen) {
      return window.__TAURI__.event.listen(event, handler);
    }
    return () => {};
  }

  // ---------- Utilities ----------
  function errorMessage(err) {
    if (!err) return "Unknown error";
    if (typeof err === "string") return err;
    if (err.message) return err.message;
    try { return JSON.stringify(err); } catch (_) { return String(err); }
  }

  function escapeHtml(text) {
    return String(text)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function basename(filePath) {
    if (!filePath) return "";
    const parts = String(filePath).split(/[\\/]/);
    return parts[parts.length - 1] || filePath;
  }

  function setStatus(message, tone) {
    el.statusLeft.textContent = message;
    el.statusLeft.title = message;
    el.statusLeft.style.color = tone === "error" ? "var(--ink)" : "";
  }

  function countStats(text) {
    const lines = text ? text.split(/\r\n|\r|\n/).length : 0;
    const words = text && text.trim() ? text.trim().split(/\s+/).length : 0;
    const chars = text ? text.length : 0;
    return { lines, words, chars };
  }

  function formatStats(text) {
    const s = countStats(text);
    const w = s.words === 1 ? "word" : "words";
    const l = s.lines === 1 ? "line" : "lines";
    return `${l}: ${s.lines}  ·  ${w}: ${s.words}  ·  chars: ${s.chars}`;
  }

  function titleFromPath(path, name) {
    const base = name || basename(path) || "Untitled";
    return base.replace(/\.(md|markdown|mdown|mkd|mkdn|mdx|txt)$/i, "");
  }

  function normalizeNewlines(text) {
    const s = String(text || "");
    const crlf = (s.match(/\r\n/g) || []).length;
    const lf = (s.match(/\n/g) || []).length - crlf;
    const cr = (s.match(/\r(?!\n)/g) || []).length;
    let eol = "\n";
    if (crlf > 0 && crlf >= lf && crlf >= cr) eol = "\r\n";
    else if (cr > 0 && cr > lf && cr > crlf) eol = "\r";
    return { normalized: s.replace(/\r\n|\r/g, "\n"), eol };
  }

  function serializeEol(text, eol) {
    return eol === "\n" ? text : text.replace(/\n/g, eol);
  }

  function ensureMarkdownExtension(path) {
    const base = basename(path);
    if (!base) return path;
    if (/\.[^./\\]+$/.test(base)) return path;
    return path + ".md";
  }

  function editorHasPendingChanges(editor) {
    return !!editor && editor.textarea.value !== editor.originalText;
  }

  function isDirty() {
    return state.hasDocument && (
      state.raw !== state.savedRaw ||
      (state.activeBlock && editorHasPendingChanges(state.activeBlock))
    );
  }

  // ---------- Theme ----------
  const THEME_KEY = "mdviewer.theme";

  function applyTheme(theme, persist) {
    const next = theme === "dark" ? "dark" : "light";
    el.app.setAttribute("data-theme", next);
    const meta = document.querySelector('meta[name="color-scheme"]');
    if (meta) meta.setAttribute("content", next);
    if (persist) {
      try { localStorage.setItem(THEME_KEY, next); } catch (_) { /* ignore */ }
    }
  }

  function initTheme() {
    let saved = null;
    try { saved = localStorage.getItem(THEME_KEY); } catch (_) { /* ignore */ }
    if (saved === "light" || saved === "dark") {
      applyTheme(saved, false);
      return;
    }
    // MarkFlow guideline: Deep Black canvas is the home aesthetic.
    applyTheme("dark", false);
  }

  function toggleTheme() {
    const current = el.app.getAttribute("data-theme") || "light";
    applyTheme(current === "dark" ? "light" : "dark", true);
  }

  // ---------- Markdown source highlighting (lightweight, for raw view) ----------
  function highlightMarkdownSource(source) {
    const lines = String(source).split("\n");
    let inFence = false;
    let fenceChar = null;

    const out = lines.map((line) => {
      const fenceMatch = line.match(/^(\s*)(```+|~~~+)/);
      if (fenceMatch) {
        const marker = fenceMatch[2];
        const char = marker[0];
        if (!inFence) {
          inFence = true;
          fenceChar = char;
          return '<span class="source-line md-tok-fence">' + escapeHtml(line) + "</span>";
        }
        if (fenceChar === char) {
          inFence = false;
          fenceChar = null;
          return '<span class="source-line md-tok-fence">' + escapeHtml(line) + "</span>";
        }
      }

      if (inFence) {
        return '<span class="source-line md-tok-code">' + escapeHtml(line) + "</span>";
      }

      let cls = "";
      if (/^\s{0,3}#{1,6}\s+/.test(line)) {
        cls = "md-tok-heading";
      } else if (/^\s{0,3}>\s?/.test(line)) {
        cls = "md-tok-quote";
      } else if (/^\s{0,3}([-*+]\s+|\d+\.\s+)/.test(line)) {
        cls = "md-tok-list";
      } else if (/^\s{0,3}((\*\s*){3,}|(-\s*){3,}|(_\s*){3,})$/.test(line)) {
        cls = "md-tok-hr";
      } else if (/^\s{0,3}(---|\.\.\.)\s*$/.test(line)) {
        cls = "md-tok-meta";
      } else if (/^\[[^\]]+\]:\s+\S+/.test(line)) {
        cls = "md-tok-link";
      } else if (/^\s{4,}\S/.test(line)) {
        cls = "md-tok-code";
      }

      const escaped = escapeHtml(line);
      if (cls) {
        return '<span class="source-line ' + cls + '">' + escaped + "</span>";
      }
      // Inline link tinting while keeping the line safe.
      const withLinks = escaped.replace(
        /(\[[^\]]+\]\()([^)]+)(\))/g,
        '$1<span class="md-tok-link">$2</span>$3'
      );
      return '<span class="source-line">' + withLinks + "</span>";
    });

    return out.join("");
  }

  function syncSourceScroll() {
    el.sourceHighlight.scrollTop = el.sourceInput.scrollTop;
    el.sourceHighlight.scrollLeft = el.sourceInput.scrollLeft;
  }

  // ---------- Dirty / header / stats UI ----------
  let lastDirtyFlag = false;

  function updateDirtyUi() {
    const dirty = isDirty();
    el.app.classList.toggle("is-dirty", dirty);
    el.btnSave.classList.toggle("is-dirty", dirty);
    el.fileName.classList.toggle("is-dirty", dirty);
    el.btnSave.disabled = !state.hasDocument;
    if (state.hasDocument) {
      document.title = `${dirty ? "• " : ""}${state.name || "Untitled.md"} — MarkFlow`;
    }
    if (lastDirtyFlag !== dirty) {
      lastDirtyFlag = dirty;
      if (hasTauri()) invoke("set_dirty", { dirty }).catch(() => {});
    }
  }

  function updateHeaderUi() {
    if (!state.hasDocument) return;
    const unsaved = state.untitled && !state.path;
    const title = titleFromPath(state.path, state.name) || "Untitled";
    el.docTitle.textContent = title;
    el.docSubtitle.textContent = unsaved ? "Unsaved document" : (state.path || "");
    el.fileName.textContent = state.name || "Untitled.md";
    el.fileName.title = state.path || state.name || "Untitled.md";
    el.filePath.textContent = unsaved ? "Unsaved" : (state.path || "");
    el.docHeader.classList.remove("hidden");
  }

  function updateStats() {
    if (!state.hasDocument) {
      el.statusRight.textContent = "";
      el.sourceStats.textContent = "";
      return;
    }
    const stats = countStats(state.raw);
    el.statusRight.textContent = `${stats.lines} lines · ${stats.words} words`;
    el.sourceStats.textContent = formatStats(state.raw);
  }

  function applyRawToEditorViews(newRaw) {
    state.raw = newRaw;
    if (el.sourceInput.value !== newRaw) el.sourceInput.value = newRaw;
    el.sourceCode.innerHTML = highlightMarkdownSource(newRaw);
    syncSourceScroll();
    updateStats();
    updateDirtyUi();
  }

  // ---------- Preview rendering pipeline ----------
  let previewRenderSeq = 0;
  let previewRenderTimer = null;

  function previewMarkup(html) {
    if (!state.hasDocument) return "";
    if (!html || !html.trim()) {
      return `<div class="empty-draft" id="emptyDraft" role="button" tabindex="0" title="Click to edit">
        <span class="empty-draft-title">This document is empty.</span>
        <span class="empty-draft-hint">Click to start writing Markdown</span>
      </div>`;
    }
    return html;
  }

  async function renderHtmlFor(raw) {
    if (hasTauri()) return invoke("render_markdown_source", { source: raw });
    return basicMarkdownToHtml(raw);
  }

  async function renderNow() {
    const seq = ++previewRenderSeq;
    if (previewRenderTimer) {
      clearTimeout(previewRenderTimer);
      previewRenderTimer = null;
    }
    const raw = state.raw;
    try {
      const html = await renderHtmlFor(raw);
      if (seq !== previewRenderSeq) return false;
      state.html = html;
      if (!state.activeBlock) {
        el.preview.classList.remove("is-empty");
        el.preview.innerHTML = previewMarkup(html);
        refreshToc();
      }
      return true;
    } catch (err) {
      if (seq === previewRenderSeq) {
        setStatus(`Preview failed: ${errorMessage(err)}`, "error");
      }
      return false;
    }
  }

  function scheduleRender(delay = 140) {
    if (previewRenderTimer) clearTimeout(previewRenderTimer);
    previewRenderTimer = setTimeout(() => {
      previewRenderTimer = null;
      renderNow();
    }, delay);
  }

  async function openExternalLink(href) {
    const shell = window.__TAURI__ && window.__TAURI__.shell;
    if (shell && typeof shell.open === "function") {
      try { await shell.open(href); return; } catch (_) { /* fall through */ }
    }
    window.open(href, "_blank", "noopener,noreferrer");
  }

  // ---------- Zoom (document only; app chrome keeps its size) ----------
  const ZOOM_KEY = "mdviewer.zoom";
  const ZOOM_LEVELS = [50, 67, 75, 80, 90, 100, 110, 125, 150, 175, 200, 250, 300];
  let zoomPercent = 100;
  const ZOOM_MIN = ZOOM_LEVELS[0];
  const ZOOM_MAX = ZOOM_LEVELS[ZOOM_LEVELS.length - 1];
  let zoomWheelDelta = 0;
  let ctrlHeld = false;
  let pinch = null; // { base, zoom, y } while a trackpad pinch is in progress; base is laid out
  let pinchFrame = 0;
  let pinchEndTimer = null;

  // Engines disagree on whether getBoundingClientRect() inside a CSS-zoomed
  // subtree is in viewport pixels (standard) or unzoomed pixels (older WebKit).
  let rectsIgnoreZoom = false; // set by initZoom()

  function detectRectZoom() {
    const outer = document.createElement("div");
    outer.style.cssText = "position:absolute;visibility:hidden;zoom:2";
    const inner = document.createElement("div");
    inner.style.cssText = "width:10px;height:10px";
    outer.appendChild(inner);
    document.body.appendChild(outer);
    const ignores = inner.getBoundingClientRect().width < 15;
    outer.remove();
    return ignores;
  }

  // Top/bottom of an element inside the document, relative to the scroll area.
  function offsetInMain(node) {
    const scale = rectsIgnoreZoom ? zoomPercent / 100 : 1;
    const rect = node.getBoundingClientRect();
    const mainTop = el.main.getBoundingClientRect().top;
    return { top: rect.top * scale - mainTop, bottom: rect.bottom * scale - mainTop };
  }

  function applyZoom() {
    el.app.style.setProperty("--doc-zoom", String(zoomPercent / 100));
    el.btnZoomReset.textContent = `${zoomPercent}%`;
    el.btnZoomOut.disabled = zoomPercent <= ZOOM_MIN;
    el.btnZoomIn.disabled = zoomPercent >= ZOOM_MAX;
  }

  // clientY: keep the content under this point in place (default: top of the page area).
  function setZoom(percent, clientY) {
    if (pinch) endPinch();
    if (!state.hasDocument || percent === zoomPercent) return;

    const pointed = typeof clientY === "number";
    const y = pointed ? clientY - el.main.getBoundingClientRect().top : 0;
    const oldScale = zoomPercent / 100;
    const sourceTop = el.sourceInput.scrollTop;
    const sourceOffset = pointed && state.view === "source"
      ? Math.max(0, y - offsetInMain(el.sourceInput).top) / oldScale
      : 0;
    let anchor = null;
    let before = null;
    if (state.view === "preview" && (pointed || el.main.scrollTop > 0)) {
      for (const child of el.preview.children) {
        const box = offsetInMain(child);
        if (box.bottom > y && box.bottom > box.top) {
          anchor = child;
          before = box;
          break;
        }
      }
    }

    zoomPercent = percent;
    applyZoom();
    try { localStorage.setItem(ZOOM_KEY, String(percent)); } catch (_) { /* ignore */ }

    if (anchor) {
      const box = offsetInMain(anchor);
      const growth = (box.bottom - box.top) / (before.bottom - before.top);
      const distance = before.top - y;
      const wanted = y + (distance < 0 ? distance * growth : distance);
      el.main.scrollTop += box.top - wanted;
    }
    if (state.view === "source") {
      const newOffset = pointed
        ? Math.max(0, y - offsetInMain(el.sourceInput).top) / (percent / 100)
        : 0;
      el.sourceInput.scrollTop = sourceTop + sourceOffset - newOffset;
      syncSourceScroll();
    }
    if (state.activeBlock) autoGrowBlock(state.activeBlock);
    scheduleTocActive();
  }

  function stepZoom(direction) {
    if (pinch) endPinch();
    const next = direction > 0
      ? ZOOM_LEVELS.find((level) => level > zoomPercent)
      : ZOOM_LEVELS.filter((level) => level < zoomPercent).pop();
    if (next) setZoom(next);
  }

  function initZoom() {
    rectsIgnoreZoom = detectRectZoom();
    let saved = NaN;
    try { saved = Number(localStorage.getItem(ZOOM_KEY)); } catch (_) { /* ignore */ }
    if (saved >= ZOOM_MIN && saved <= ZOOM_MAX) zoomPercent = Math.round(saved);
    applyZoom();
  }

  // Reflowing a long document takes far longer than a frame, so a pinch only
  // scales the page on the compositor; the real zoom is laid out once at the end.
  function startPinch(e) {
    if (pinch) endPinch();
    if (!state.hasDocument) return;
    pinch = { base: zoomPercent, zoom: zoomPercent, y: e.clientY };
    const rect = el.docShell.getBoundingClientRect();
    const scale = rectsIgnoreZoom ? 1 : zoomPercent / 100;
    const x = (e.clientX - rect.left) / scale;
    const y = (e.clientY - rect.top) / scale;
    el.docShell.style.transformOrigin = `${x}px ${y}px`;
    el.main.classList.add("is-pinching");
  }

  function pinchTo(zoom) {
    pinch.zoom = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, zoom));
    if (pinchFrame) return;
    pinchFrame = requestAnimationFrame(() => {
      pinchFrame = 0;
      if (!pinch) return;
      el.docShell.style.transform = `scale(${pinch.zoom / pinch.base})`;
      el.btnZoomReset.textContent = `${Math.round(pinch.zoom)}%`;
    });
  }

  function endPinch() {
    clearTimeout(pinchEndTimer);
    cancelAnimationFrame(pinchFrame);
    pinchFrame = 0;
    if (!pinch) return;
    const { zoom, y } = pinch;
    pinch = null;
    el.docShell.style.transform = "";
    el.docShell.style.transformOrigin = "";
    el.main.classList.remove("is-pinching");
    setZoom(Math.round(zoom), y);
    applyZoom(); // restores the label if the level ended up unchanged
  }

  // WebKit (macOS) reports trackpad pinches as gesture events.
  function handleGesture(e) {
    e.preventDefault();
    if (e.type === "gesturestart") startPinch(e);
    if (!pinch) return;
    if (e.type === "gestureend") endPinch();
    else pinchTo(pinch.base * e.scale);
  }

  function handleZoomWheel(e) {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    // Chromium reports trackpad pinches as wheel events flagged ctrlKey although
    // no key is down, with deltaY = -100 * ln(scale).
    if (e.ctrlKey && !ctrlHeld && e.deltaMode === 0) {
      if (!pinch) startPinch(e);
      if (!pinch) return;
      const delta = Math.max(-30, Math.min(30, e.deltaY));
      pinchTo(pinch.zoom * Math.exp(-delta / 100));
      clearTimeout(pinchEndTimer);
      pinchEndTimer = setTimeout(endPinch, 200);
      return;
    }
    // Accumulate so trackpads don't race through every level.
    const delta = e.deltaMode === 0 ? e.deltaY : e.deltaY * 33;
    if (delta * zoomWheelDelta < 0) zoomWheelDelta = 0;
    zoomWheelDelta += delta;
    if (Math.abs(zoomWheelDelta) < 60) return;
    stepZoom(zoomWheelDelta < 0 ? 1 : -1);
    zoomWheelDelta = 0;
  }

  // ---------- Table of contents ----------
  // Built from the rendered preview, which is kept current in both views, so
  // headings and their source lines always come from the real Markdown parser.
  const TOC_KEY = "mdviewer.toc";
  const TOC_JUMP_OFFSET = 20;
  const tocWide = window.matchMedia("(min-width: 1000px)");
  let tocEnabled = true;
  let tocOpen = false; // flyout visibility while tucked
  let tocHoverTimer = null;
  let tocItems = []; // { level, text, line, node }
  let tocSignature = "";
  let tocActive = -1;
  let tocFrame = 0;
  let tocPin = null; // keeps the clicked entry active when it can't reach the top

  function collectHeadings() {
    if (!state.hasDocument) return [];
    const items = [];
    for (const node of el.preview.querySelectorAll("h1, h2, h3, h4, h5, h6")) {
      const pos = parseSourcepos(node.getAttribute("data-sourcepos"));
      if (!pos) continue;
      const copy = node.cloneNode(true);
      copy.querySelectorAll(".footnote-ref").forEach((ref) => ref.remove());
      const text = copy.textContent.replace(/\s+/g, " ").trim();
      if (text) items.push({ level: Number(node.tagName[1]), text, line: pos.startLine, node });
    }
    return items;
  }

  function refreshToc() {
    tocItems = collectHeadings();
    const signature = JSON.stringify(tocItems.map((item) => [item.level, item.text]));
    if (signature !== tocSignature) {
      tocSignature = signature;
      tocActive = -1;
      const base = Math.min(...tocItems.map((item) => item.level));
      el.tocList.innerHTML = tocItems.map((item, index) => {
        const text = escapeHtml(item.text);
        return `<li><button type="button" class="toc-item" data-index="${index}" style="--depth:${item.level - base}" title="${text}">${text}</button></li>`;
      }).join("");
    }
    tocPin = null;
    updateTocMode();
    scheduleTocActive();
  }

  function updateTocMode() {
    const available = tocItems.length > 0;
    const mode = !available || !tocEnabled ? "hidden" : tocWide.matches ? "docked" : "tucked";
    if (mode !== "tucked") tocOpen = false;
    el.toc.dataset.mode = mode;
    el.toc.classList.toggle("is-open", tocOpen);
    el.tocRail.setAttribute("aria-expanded", String(tocOpen));
    el.btnToc.disabled = !available;
    el.btnToc.setAttribute("aria-pressed", String(available && tocEnabled));
  }

  function setTocOpen(open) {
    clearTimeout(tocHoverTimer);
    tocOpen = open;
    updateTocMode();
    if (tocOpen) revealTocActive();
  }

  function toggleToc() {
    if (!tocItems.length) return;
    tocEnabled = !tocEnabled;
    try { localStorage.setItem(TOC_KEY, tocEnabled ? "on" : "off"); } catch (_) { /* ignore */ }
    setTocOpen(tocEnabled); // in a narrow window, show what was just turned on
  }

  function sourceLineTop(line) {
    const lines = el.sourceCode.children;
    const node = lines[Math.min(line, lines.length) - 1];
    return node ? node.offsetTop - lines[0].offsetTop : 0;
  }

  function tocScrollTop() {
    return state.view === "source" ? el.sourceInput.scrollTop : el.main.scrollTop;
  }

  function scheduleTocActive() {
    if (tocFrame) return;
    tocFrame = requestAnimationFrame(() => {
      tocFrame = 0;
      updateTocActive();
    });
  }

  function updateTocActive() {
    if (!tocItems.length) return;
    let active = 0;
    if (tocPin && tocPin.view === state.view && Math.abs(tocPin.top - tocScrollTop()) < 2) {
      active = tocPin.index;
    } else {
      tocPin = null;
      const isSource = state.view === "source";
      const limit = isSource ? el.sourceInput.scrollTop + 4 : TOC_JUMP_OFFSET + 4;
      for (let i = 0; i < tocItems.length; i++) {
        const { node, line } = tocItems[i];
        if (!isSource && !node.getClientRects().length) continue; // being edited
        const top = isSource ? sourceLineTop(line) : offsetInMain(node).top;
        if (top > limit) break;
        active = i;
      }
    }
    if (active === tocActive) return;
    tocActive = active;
    el.tocList.querySelectorAll(".toc-item").forEach((btn, index) => {
      if (index === active) btn.setAttribute("aria-current", "location");
      else btn.removeAttribute("aria-current");
    });
    revealTocActive();
  }

  function revealTocActive() {
    const btn = el.tocList.querySelector('[aria-current="location"]');
    if (!btn) return;
    const box = btn.getBoundingClientRect();
    const list = el.tocList.getBoundingClientRect();
    if (box.top < list.top) el.tocList.scrollTop += box.top - list.top - 8;
    else if (box.bottom > list.bottom) el.tocList.scrollTop += box.bottom - list.bottom + 8;
  }

  async function jumpToHeading(index) {
    const wanted = tocItems[index];
    if (!wanted) return;
    // Applying an open block edit re-renders and may shift the heading list.
    await commitActiveBlock();
    let target = -1;
    tocItems.forEach((item, i) => {
      if (item.text !== wanted.text || item.level !== wanted.level) return;
      if (target < 0 || Math.abs(i - index) < Math.abs(target - index)) target = i;
    });
    if (target < 0) target = Math.min(index, tocItems.length - 1);
    const item = tocItems[target];
    if (!item) return;

    if (tocOpen) setTocOpen(false);
    if (state.view === "source") {
      const lines = state.raw.split("\n");
      const caret = lines.slice(0, item.line - 1).join("\n").length + (item.line > 1 ? 1 : 0);
      el.sourceInput.focus({ preventScroll: true });
      el.sourceInput.setSelectionRange(caret, caret);
      el.sourceInput.scrollTop = sourceLineTop(item.line);
      el.sourceInput.scrollLeft = 0;
      syncSourceScroll();
    } else {
      el.main.scrollTop += offsetInMain(item.node).top - TOC_JUMP_OFFSET;
    }
    tocPin = { index: target, view: state.view, top: tocScrollTop() };
    updateTocActive();
  }

  function initToc() {
    try { tocEnabled = localStorage.getItem(TOC_KEY) !== "off"; } catch (_) { /* ignore */ }
    updateTocMode();
  }

  function wireToc() {
    el.btnToc.addEventListener("click", toggleToc);
    tocWide.addEventListener("change", updateTocMode);
    el.main.addEventListener("scroll", scheduleTocActive, { passive: true });
    el.sourceInput.addEventListener("scroll", scheduleTocActive, { passive: true });
    window.addEventListener("resize", scheduleTocActive);

    // Keep focus in an open block editor: blurring it would re-render the list
    // between mousedown and click, and the click would be lost.
    el.toc.addEventListener("mousedown", (e) => e.preventDefault());
    el.tocList.addEventListener("click", (e) => {
      const btn = e.target instanceof Element ? e.target.closest(".toc-item") : null;
      if (btn) jumpToHeading(Number(btn.dataset.index));
    });

    el.tocRail.addEventListener("click", (e) => {
      setTocOpen(true);
      if (e.detail === 0) { // opened from the keyboard
        const first = el.tocList.querySelector('[aria-current="location"], .toc-item');
        if (first) first.focus();
      }
    });
    el.toc.addEventListener("mouseenter", () => {
      clearTimeout(tocHoverTimer);
      if (el.toc.dataset.mode === "tucked" && !tocOpen) {
        tocHoverTimer = setTimeout(() => setTocOpen(true), 120);
      }
    });
    el.toc.addEventListener("mouseleave", () => {
      clearTimeout(tocHoverTimer);
      if (tocOpen) tocHoverTimer = setTimeout(() => setTocOpen(false), 250);
    });
    document.addEventListener("pointerdown", (e) => {
      if (tocOpen && !el.toc.contains(e.target) && !el.btnToc.contains(e.target)) setTocOpen(false);
    });
    el.toc.addEventListener("focusout", (e) => {
      if (tocOpen && e.relatedTarget && !el.toc.contains(e.relatedTarget)) setTocOpen(false);
    });
  }

  // ---------- Document lifecycle ----------
  function welcomeMarkup() {
    return `
      <div class="empty-state" id="emptyState">
        <div class="brand-lockup" aria-label="MarkFlow — Markdown Editor and Viewer">
          <img class="lockup-icon" src="icon.png" alt="" width="86" height="86" />
          <div class="lockup-text">
            <div class="lockup-wordmark"><span class="lm-mark">Mark</span><span class="lm-flow">Flow</span></div>
            <div class="lockup-sub">MARKDOWN EDITOR &amp; VIEWER</div>
          </div>
        </div>
        <div class="empty-rule"></div>
        <h2>Open or create a Markdown file</h2>
        <p>Drop a <code>.md</code> file anywhere, press <span class="kbd">Ctrl</span> <span class="kbd">O</span>, or start a new one with <span class="kbd">Ctrl</span> <span class="kbd">N</span>.</p>
        <button class="primary-btn" id="btnOpenEmpty">Open file</button>
      </div>`;
  }

  function errorMarkup(message, detail) {
    return `
      <div class="empty-state is-error">
        <div class="error-mark">
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M12 8v5M12 16h.01M10.3 4.5l-7.4 12.8A2 2 0 0 0 4.62 20.3h14.76a2 2 0 0 0 1.73-3L13.7 4.5a2 2 0 0 0-3.4 0Z" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
        </div>
        <h2>Could not open file</h2>
        <p>${escapeHtml(message || "An unknown error occurred.")}</p>
        ${detail ? `<p class="error-detail">${escapeHtml(detail)}</p>` : ""}
        <button class="primary-btn" id="btnOpenError">Open another file</button>
      </div>`;
  }

  function resetDocumentState() {
    if (previewRenderTimer) {
      clearTimeout(previewRenderTimer);
      previewRenderTimer = null;
    }
    previewRenderSeq++;
    state.hasDocument = false;
    state.path = null;
    state.name = null;
    state.raw = "";
    state.savedRaw = "";
    state.html = "";
    state.eol = "\n";
    state.untitled = false;
    state.activeBlock = null;
    state.committingBlock = false;
  }

  function renderDocument(doc, { untitled = false } = {}) {
    if (state.activeBlock) cancelActiveBlock(false);
    if (previewRenderTimer) {
      clearTimeout(previewRenderTimer);
      previewRenderTimer = null;
    }
    previewRenderSeq++;

    const { normalized, eol } = normalizeNewlines(doc.raw || "");
    state.hasDocument = true;
    state.path = doc.path || null;
    state.untitled = !!untitled || !doc.path;
    state.name = doc.name || basename(doc.path) || (state.untitled ? "Untitled.md" : "Untitled");
    if (state.untitled) state.name = doc.name || "Untitled.md";
    state.eol = state.untitled ? "\n" : eol;
    state.raw = normalized;
    state.savedRaw = normalized;
    state.html = doc.html || "";
    state.activeBlock = null;
    state.committingBlock = false;

    el.preview.classList.remove("is-empty");
    el.preview.innerHTML = previewMarkup(state.html);
    refreshToc();
    el.sourceInput.value = state.raw;
    el.sourceCode.innerHTML = highlightMarkdownSource(state.raw);
    el.sourceInput.scrollTop = 0;
    el.sourceInput.scrollLeft = 0;
    syncSourceScroll();

    updateHeaderUi();
    updateStats();
    updateDirtyUi();
    setView(state.view, { force: true, focus: false });
    setStatus(state.untitled ? "New document" : "Ready", "ok");
  }

  function showEmpty() {
    if (state.activeBlock) cancelActiveBlock(false);
    resetDocumentState();
    document.title = "MarkFlow";
    el.docHeader.classList.add("hidden");
    el.fileName.textContent = "No file open";
    el.fileName.title = "No file open";
    el.filePath.textContent = "";
    el.statusRight.textContent = "";
    el.sourceInput.value = "";
    el.sourceCode.innerHTML = "";
    el.sourceStats.textContent = "";
    el.preview.classList.add("is-empty");
    el.preview.innerHTML = welcomeMarkup();
    refreshToc();
    updateDirtyUi();
    setView("preview", { force: true, focus: false });
    setStatus("Ready", "ok");
  }

  function showError(message, detail) {
    resetDocumentState();
    document.title = "MarkFlow";
    el.docHeader.classList.add("hidden");
    el.fileName.textContent = "No file open";
    el.fileName.title = "No file open";
    el.filePath.textContent = "";
    el.statusRight.textContent = "";
    el.sourceInput.value = "";
    el.sourceCode.innerHTML = "";
    el.sourceStats.textContent = "";
    el.preview.classList.add("is-empty");
    el.preview.innerHTML = errorMarkup(message, detail);
    refreshToc();
    updateDirtyUi();
    setView("preview", { force: true, focus: false });
    setStatus("Error", "error");
  }

  function setView(view, { force = false, focus = false } = {}) {
    const next = view === "source" ? "source" : "preview";
    if (!force) {
      if (state.view === "preview" && next === "source") {
        // Commit any in-progress preview block edit before leaving Preview.
        commitActiveBlock();
      } else if (state.view === "source" && next === "preview") {
        renderNow();
      }
    }
    state.view = next;
    const isPreview = next === "preview";
    el.preview.classList.toggle("hidden", !isPreview);
    el.sourceView.classList.toggle("hidden", isPreview);
    el.btnPreview.classList.toggle("active", isPreview);
    el.btnSource.classList.toggle("active", !isPreview);
    if (!isPreview) syncSourceScroll();
    if (state.hasDocument) {
      setStatus(isPreview ? "Preview" : "Source", "ok");
    }
    if (focus && !isPreview && state.hasDocument) {
      el.sourceInput.focus();
    }
    el.app.classList.toggle("has-document", state.hasDocument);
    scheduleTocActive();
  }

  // ---------- Open / load ----------
  async function loadPath(path) {
    if (!path) return false;
    setStatus("Opening…", "ok");
    try {
      const doc = await invoke("open_markdown", { path });
      renderDocument(doc);
      return true;
    } catch (err) {
      const msg = errorMessage(err);
      console.error("Failed to open file:", err);
      showError(msg, path);
      return false;
    }
  }

  async function loadLaunchDocument() {
    try {
      const doc = await invoke("get_launch_document");
      if (doc) {
        renderDocument(doc);
        return true;
      }
    } catch (err) {
      console.debug("No launch document:", err);
    }
    return false;
  }

  async function confirmDiscardIfDirty() {
    if (!isDirty()) return true;
    if (hasTauri()) {
      try {
        return !!(await invoke("confirm_discard"));
      } catch (err) {
        console.error("Discard confirmation failed:", err);
        return false;
      }
    }
    return window.confirm("You have unsaved changes. Discard them and continue?");
  }

  async function openFilePicker() {
    await commitActiveBlock();
    if (!(await confirmDiscardIfDirty())) return;
    if (hasTauri()) {
      try {
        const path = await invoke("pick_open_file");
        if (path) await loadPath(path);
      } catch (err) {
        setStatus(`Open failed: ${errorMessage(err)}`, "error");
      }
      return;
    }
    if (el.browserFileInput) {
      browserFilePickerConfirmed = true;
      el.browserFileInput.value = "";
      el.browserFileInput.click();
    }
  }

  async function handleOpenRequested(path) {
    await commitActiveBlock();
    if (!(await confirmDiscardIfDirty())) return;
    await loadPath(path);
  }

  // ---------- Save / Save As / New ----------
  function saveBrowserDownload() {
    try {
      const contents = serializeEol(state.raw, state.eol);
      const blob = new Blob([contents], { type: "text/markdown;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = state.name || "Untitled.md";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      state.savedRaw = state.raw;
      updateDirtyUi();
      setStatus("Downloaded", "ok");
      return true;
    } catch (err) {
      setStatus(`Save failed: ${errorMessage(err)}`, "error");
      return false;
    }
  }

  let saving = false;

  async function saveToPath(path) {
    saving = true;
    const snapshot = state.raw;
    const eol = state.eol;
    try {
      setStatus("Saving…", "ok");
      await invoke("save_markdown", { path, contents: serializeEol(snapshot, eol) });
      state.savedRaw = snapshot;
      state.path = path;
      state.name = basename(path) || state.name;
      state.untitled = false;
      updateHeaderUi();
      updateDirtyUi();
      setStatus("Saved", "ok");
      return true;
    } catch (err) {
      const msg = errorMessage(err);
      setStatus(`Save failed: ${msg}`, "error");
      return false;
    } finally {
      saving = false;
    }
  }

  async function saveDocumentAsInternal() {
    let chosen;
    try {
      chosen = await invoke("pick_save_file", { defaultName: state.name || "Untitled.md" });
    } catch (err) {
      setStatus(`Save failed: ${errorMessage(err)}`, "error");
      return false;
    }
    if (!chosen) return false;
    return saveToPath(ensureMarkdownExtension(chosen));
  }

  async function saveDocument() {
    if (saving) return false;
    await commitActiveBlock();
    if (!state.hasDocument) return false;
    if (!hasTauri()) return saveBrowserDownload();
    if (state.path && !state.untitled) return saveToPath(state.path);
    return saveDocumentAsInternal();
  }

  async function saveDocumentAs() {
    if (saving) return false;
    await commitActiveBlock();
    if (!state.hasDocument) return false;
    if (!hasTauri()) return saveBrowserDownload();
    return saveDocumentAsInternal();
  }

  async function newDocument() {
    await commitActiveBlock();
    if (!(await confirmDiscardIfDirty())) return;
    renderDocument({ path: null, name: "Untitled.md", raw: "", html: "" }, { untitled: true });
    if (state.view === "source") el.sourceInput.focus();
  }

  // ---------- Source editor ----------
  function handleSourceInput() {
    applyRawToEditorViews(el.sourceInput.value);
    scheduleRender(140);
  }

  function insertTextInto(ta, text, selectionStartOffset, selectionEndOffset) {
    ta.focus();
    const start = ta.selectionStart;
    const end = ta.selectionEnd;
    let inserted = false;
    try {
      inserted = document.execCommand("insertText", false, text);
    } catch (_) {
      inserted = false;
    }
    if (!inserted) {
      ta.setRangeText(text, start, end, "end");
      ta.dispatchEvent(new Event("input", { bubbles: true }));
    }
    if (typeof selectionStartOffset === "number") {
      const s = start + selectionStartOffset;
      const e = typeof selectionEndOffset === "number" ? start + selectionEndOffset : s;
      ta.setSelectionRange(s, e);
    }
  }

  function applyInlineFormat(ta, before, after, placeholder) {
    const start = ta.selectionStart;
    const end = ta.selectionEnd;
    const selected = ta.value.slice(start, end);
    const inner = selected || placeholder;
    insertTextInto(ta, before + inner + after, before.length, before.length + inner.length);
  }

  function applyHeadingFormat(ta) {
    ta.focus();
    const val = ta.value;
    const start = ta.selectionStart;
    const end = ta.selectionEnd;
    const lineStart = val.lastIndexOf("\n", Math.max(0, start - 1)) + 1;
    const nextNl = val.indexOf("\n", lineStart);
    const lineEnd = nextNl === -1 ? val.length : nextNl;
    const line = val.slice(lineStart, lineEnd);
    const m = /^#{1,6}\s+/.exec(line);
    let removeLen = 0;
    let replacement = "## ";
    if (m) {
      removeLen = m[0].length;
      replacement = "";
    }
    ta.setRangeText(replacement, lineStart, lineStart + removeLen, "preserve");
    const shift = replacement.length - removeLen;
    const adjust = (pos) => {
      if (pos < lineStart) return pos;
      if (pos >= lineStart + removeLen) return pos + shift;
      return lineStart + replacement.length;
    };
    ta.setSelectionRange(adjust(start), adjust(end));
    ta.dispatchEvent(new Event("input", { bubbles: true }));
  }

  function formatMarkdown(action, ta) {
    if (!ta) return;
    ta.focus();
    if (action === "bold") {
      applyInlineFormat(ta, "**", "**", "bold text");
    } else if (action === "italic") {
      applyInlineFormat(ta, "*", "*", "italic text");
    } else if (action === "code") {
      applyInlineFormat(ta, "`", "`", "code");
    } else if (action === "link") {
      const selected = ta.value.slice(ta.selectionStart, ta.selectionEnd);
      const label = selected || "link text";
      const text = "[" + label + "](url)";
      const urlStart = 1 + label.length + 2;
      insertTextInto(ta, text, urlStart, urlStart + 3);
    } else if (action === "heading") {
      applyHeadingFormat(ta);
    }
  }

  function handleSourceKeydown(e) {
    if (e.key === "Tab") {
      e.preventDefault();
      insertTextInto(el.sourceInput, "  ", 2, 2);
      return;
    }
    const mod = e.ctrlKey || e.metaKey;
    if (mod && !e.altKey && !e.shiftKey && (e.key === "b" || e.key === "B")) {
      e.preventDefault();
      e.stopPropagation();
      formatMarkdown("bold", el.sourceInput);
    } else if (mod && !e.altKey && !e.shiftKey && (e.key === "i" || e.key === "I")) {
      e.preventDefault();
      e.stopPropagation();
      formatMarkdown("italic", el.sourceInput);
    }
  }

  async function copySource() {
    const text = serializeEol(state.raw || "", state.eol);
    const reset = () => { el.btnCopy.textContent = "Copy"; };
    try {
      await navigator.clipboard.writeText(text);
      el.btnCopy.textContent = "Copied";
      setTimeout(reset, 1200);
    } catch (_) {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand("copy");
        el.btnCopy.textContent = "Copied";
        setTimeout(reset, 1200);
      } finally {
        document.body.removeChild(ta);
      }
    }
  }

  // ---------- Preview block editing ----------
  function parseSourcepos(str) {
    const m = /^(\d+):(\d+)-(\d+):(\d+)$/.exec(str || "");
    if (!m) return null;
    return { startLine: +m[1], startCol: +m[2], endLine: +m[3], endCol: +m[4] };
  }

  function blockRangeFor(pos) {
    const lines = state.raw.split("\n");
    const first = Math.max(0, pos.startLine - 1);
    let endExclusive = pos.endCol === 0 ? pos.endLine - 1 : pos.endLine;
    endExclusive = Math.min(lines.length, Math.max(first + 1, endExclusive));
    return {
      first,
      endExclusive,
      text: lines.slice(first, endExclusive).join("\n"),
    };
  }

  function formatToolbarMarkup() {
    return `<div class="format-toolbar" role="toolbar" aria-label="Markdown formatting">
      <button type="button" class="format-btn fmt-bold" data-format="bold" title="Bold (Ctrl+B)">B</button>
      <button type="button" class="format-btn fmt-italic" data-format="italic" title="Italic (Ctrl+I)">I</button>
      <button type="button" class="format-btn" data-format="heading" title="Heading">H</button>
      <button type="button" class="format-btn" data-format="link" title="Link">Link</button>
      <button type="button" class="format-btn fmt-code" data-format="code" title="Inline code">&lt;/&gt;</button>
    </div>`;
  }

  function createBlockEditor(text, { isRoot = false } = {}) {
    const wrapper = document.createElement("div");
    wrapper.className = "block-editor" + (isRoot ? " is-root" : "");
    wrapper.innerHTML = `
      <div class="block-editor-head">
        ${formatToolbarMarkup()}
        <span class="block-editor-hint">Ctrl+Enter apply · Esc cancel</span>
      </div>
      <textarea class="block-editor-input" spellcheck="false" autocomplete="off" autocapitalize="off" autocorrect="off" wrap="off" aria-label="Edit Markdown block"></textarea>`;
    const textarea = wrapper.querySelector("textarea");
    textarea.value = text;
    return { wrapper, textarea };
  }

  function autoGrowBlock(editor) {
    const ta = editor.textarea;
    if (!ta) return;
    ta.style.height = "auto";
    ta.style.height = Math.max(96, ta.scrollHeight) + "px";
  }

  function wireBlockEditor(editor) {
    const { textarea, wrapper } = editor;
    textarea.addEventListener("input", () => {
      autoGrowBlock(editor);
      updateDirtyUi();
    });
    textarea.addEventListener("blur", () => {
      if (state.activeBlock === editor && !editor.cancelled && !state.committingBlock) {
        commitActiveBlock();
      }
    });
    textarea.addEventListener("keydown", (e) => {
      if (e.key === "Tab") {
        e.preventDefault();
        e.stopPropagation();
        insertTextInto(textarea, "  ", 2, 2);
      } else if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        cancelActiveBlock();
      } else if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        e.stopPropagation();
        commitActiveBlock();
      } else if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && (e.key === "b" || e.key === "B")) {
        e.preventDefault();
        e.stopPropagation();
        formatMarkdown("bold", textarea);
      } else if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && (e.key === "i" || e.key === "I")) {
        e.preventDefault();
        e.stopPropagation();
        formatMarkdown("italic", textarea);
      }
    });
    wrapper.addEventListener("mousedown", (e) => {
      if (e.target === wrapper || (e.target.classList && e.target.classList.contains("block-editor-head"))) {
        e.preventDefault();
        textarea.focus();
      }
    });
  }

  function beginBlockEdit(blockEl, pos) {
    if (state.activeBlock || state.blockCommitPromise) return;
    const range = blockRangeFor(pos);
    const { wrapper, textarea } = createBlockEditor(range.text);
    blockEl.parentNode.insertBefore(wrapper, blockEl);
    blockEl.classList.add("hidden");
    const editor = {
      wrapper,
      textarea,
      blockEl,
      root: false,
      range: { first: range.first, endExclusive: range.endExclusive, originalText: range.text },
      originalText: range.text,
      cancelled: false,
    };
    state.activeBlock = editor;
    wireBlockEditor(editor);
    autoGrowBlock(editor);
    textarea.focus();
    textarea.setSelectionRange(textarea.value.length, textarea.value.length);
    setStatus("Editing block", "ok");
  }

  function beginRootEdit(placeholder) {
    if (state.activeBlock || state.blockCommitPromise) return;
    const { wrapper, textarea } = createBlockEditor(state.raw, { isRoot: true });
    placeholder.parentNode.insertBefore(wrapper, placeholder);
    placeholder.classList.add("hidden");
    const editor = {
      wrapper,
      textarea,
      blockEl: placeholder,
      root: true,
      range: null,
      originalText: state.raw,
      cancelled: false,
    };
    state.activeBlock = editor;
    wireBlockEditor(editor);
    autoGrowBlock(editor);
    textarea.focus();
    textarea.setSelectionRange(textarea.value.length, textarea.value.length);
    setStatus("Editing block", "ok");
  }

  function cancelActiveBlock(restore = true) {
    const editor = state.activeBlock;
    if (!editor) return;
    editor.cancelled = true;
    state.activeBlock = null;
    if (editor.wrapper && editor.wrapper.parentNode) editor.wrapper.remove();
    if (restore && editor.blockEl) editor.blockEl.classList.remove("hidden");
    if (restore) updateDirtyUi();
    if (state.hasDocument) {
      setStatus(state.view === "source" ? "Source" : "Preview", "ok");
    }
  }

  async function doCommitBlock(editor) {
    const { textarea, blockEl, root } = editor;
    const newText = textarea.value;
    let newRaw = state.raw;
    if (root) {
      newRaw = newText;
    } else {
      const lines = state.raw.split("\n");
      const before = lines.slice(0, editor.range.first);
      const after = lines.slice(editor.range.endExclusive);
      newRaw = before.concat(newText.split("\n"), after).join("\n");
    }

    const index = Array.prototype.indexOf.call(el.preview.children, editor.wrapper);
    const anchorTop = offsetInMain(editor.wrapper).top;

    editor.wrapper.remove();
    blockEl.classList.remove("hidden");

    if (newRaw === state.raw) {
      updateDirtyUi();
      setStatus(state.view === "source" ? "Source" : "Preview", "ok");
      return true;
    }

    applyRawToEditorViews(newRaw);
    const ok = await renderNow();
    if (ok) {
      const children = el.preview.children;
      const anchor = children[Math.min(index, children.length - 1)];
      if (anchor) {
        const nowTop = offsetInMain(anchor).top;
        el.main.scrollTop += nowTop - anchorTop;
      }
      setStatus(state.view === "source" ? "Source" : "Preview", "ok");
    }
    return true;
  }

  async function commitActiveBlock() {
    if (state.blockCommitPromise) {
      await state.blockCommitPromise;
    }
    const editor = state.activeBlock;
    if (!editor) return true;
    state.activeBlock = null;
    state.committingBlock = true;
    const promise = doCommitBlock(editor).finally(() => {
      state.committingBlock = false;
      state.blockCommitPromise = null;
    });
    state.blockCommitPromise = promise;
    return promise;
  }

  // ---------- Preview interactions ----------
  function skipHref(href) {
    return !href || href.startsWith("#");
  }

  function handlePreviewClick(e) {
    const target = e.target instanceof Element ? e.target : null;
    if (!target) return;

    // Formatting buttons live inside the block editor (and preview); handled by
    // the document-level format click listener.
    if (target.closest("[data-format]")) return;

    if (target.closest("#btnOpenEmpty, #btnOpenError")) {
      e.preventDefault();
      openFilePicker();
      return;
    }

    const link = target.closest("a[href]");
    if (link) {
      const href = link.getAttribute("href");
      if (skipHref(href)) return;
      e.preventDefault();
      openExternalLink(href);
      return;
    }

    if (!state.hasDocument) return;
    if (state.activeBlock) return; // clicks in the editor are handled by its own controls/blur
    if (state.committingBlock || state.blockCommitPromise) return;

    const draft = target.closest(".empty-draft");
    if (draft) {
      e.preventDefault();
      beginRootEdit(draft);
      return;
    }

    const checkbox = target.closest('input[type="checkbox"]');
    if (checkbox) {
      // Preview checkboxes are read-only; undo the toggle and edit the source block.
      checkbox.checked = !checkbox.checked;
    }

    let blockEl = target.closest("[data-sourcepos]");
    while (blockEl && blockEl.parentElement !== el.preview) {
      blockEl = blockEl.parentElement ? blockEl.parentElement.closest("[data-sourcepos]") : null;
    }
    if (!blockEl) return;
    const pos = parseSourcepos(blockEl.getAttribute("data-sourcepos"));
    if (!pos) return;
    e.preventDefault();
    beginBlockEdit(blockEl, pos);
  }

  function handlePreviewKeydown(e) {
    if (e.key !== "Enter" && e.key !== " ") return;
    const target = e.target instanceof Element ? e.target : null;
    if (!target) return;
    const draft = target.closest(".empty-draft");
    if (!draft) return;
    e.preventDefault();
    beginRootEdit(draft);
  }

  function getFormatTarget(btn) {
    const editor = btn.closest(".block-editor");
    if (editor) return editor.querySelector(".block-editor-input");
    if (btn.closest("#sourceView")) return el.sourceInput;
    return null;
  }

  // ---------- Browser fallback ----------
  let browserFilePickerConfirmed = false;
  function fallbackInline(text) {
    let s = escapeHtml(text);
    s = s.replace(/`([^`]+)`/g, "<code>$1</code>");
    s = s.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
    s = s.replace(/\*(.+?)\*/g, "<em>$1</em>");
    s = s.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>');
    return s;
  }

  function fallbackBlockStart(line) {
    return /^\s{0,3}(#{1,6}\s+|```|~~~|>\s?|[-*+]\s+|\d+\.\s+|((\*\s*){3,}|(-\s*){3,}|(_\s*){3,})\s*$)/.test(line);
  }

  function basicMarkdownToHtml(md) {
    // Small browser-only fallback renderer (not the real comrak pipeline).
    // Emits data-sourcepos so click-to-edit still works in Preview.
    const lines = String(md).split(/\r\n|\r|\n/);
    const out = [];
    let i = 0;
    const pos = (from, to) => `data-sourcepos="${from + 1}:1-${to + 1}:1"`;
    while (i < lines.length) {
      const line = lines[i];
      if (!line.trim()) { i++; continue; }

      const fence = /^\s{0,3}(```+|~~~+)/.exec(line);
      if (fence) {
        const marker = fence[1][0];
        let j = i + 1;
        while (j < lines.length && !new RegExp("^\\s{0,3}" + marker + "{3,}\\s*$").test(lines[j])) j++;
        const closed = j < lines.length;
        const end = closed ? j : lines.length - 1;
        const code = lines.slice(i + 1, closed ? j : lines.length).join("\n");
        out.push(`<pre ${pos(i, end)}><code>${escapeHtml(code)}</code></pre>`);
        i = end + 1;
        continue;
      }

      const heading = /^\s{0,3}(#{1,6})\s+(.*)$/.exec(line);
      if (heading) {
        const level = heading[1].length;
        out.push(`<h${level} ${pos(i, i)}>${fallbackInline(heading[2])}</h${level}>`);
        i++;
        continue;
      }

      if (/^\s{0,3}((\*\s*){3,}|(-\s*){3,}|(_\s*){3,})$/.test(line)) {
        out.push(`<hr ${pos(i, i)} />`);
        i++;
        continue;
      }

      const quote = /^\s{0,3}>\s?/.exec(line);
      if (quote) {
        let j = i;
        const parts = [];
        while (j < lines.length && /^\s{0,3}>\s?/.test(lines[j])) {
          parts.push(fallbackInline(lines[j].replace(/^\s{0,3}>\s?/, "")));
          j++;
        }
        out.push(`<blockquote ${pos(i, j - 1)}><p>${parts.join("<br>")}</p></blockquote>`);
        i = j;
        continue;
      }

      const listItem = /^\s{0,3}([-*+]|\d+\.)\s+/.exec(line);
      if (listItem) {
        const ordered = /\d/.test(listItem[1]);
        const tag = ordered ? "ol" : "ul";
        let j = i;
        const items = [];
        const itemRe = ordered ? /^\s{0,3}\d+\.\s+(.*)$/ : /^\s{0,3}[-*+]\s+(.*)$/;
        while (j < lines.length) {
          const m = itemRe.exec(lines[j]);
          if (!m) break;
          const task = /^\[([ xX])\]\s+(.*)$/.exec(m[1]);
          if (task) {
            const checked = task[1].toLowerCase() === "x" ? " checked" : "";
            items.push(`<li class="task-list-item"><input type="checkbox" disabled${checked} /> ${fallbackInline(task[2])}</li>`);
          } else {
            items.push(`<li>${fallbackInline(m[1])}</li>`);
          }
          j++;
        }
        const listClass = items.some((item) => item.includes("task-list-item")) ? ' class="contains-task-list"' : "";
        out.push(`<${tag}${listClass} ${pos(i, j - 1)}>${items.join("")}</${tag}>`);
        i = j;
        continue;
      }

      // Table-ish group: consecutive pipe lines
      if (line.includes("|") && i + 1 < lines.length && /^\s*\|?\s*:?-+/.test(lines[i + 1])) {
        let j = i;
        while (j < lines.length && lines[j].includes("|") && lines[j].trim()) j++;
        const rows = lines.slice(i, j).filter((r) => !/^\s*\|?\s*:?-+/.test(r));
        const cells = (r) => r.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
        const head = cells(rows[0] || "");
        const body = rows.slice(1);
        const html = `<table ${pos(i, j - 1)}><thead><tr>${head.map((c) => `<th>${fallbackInline(c)}</th>`).join("")}</tr></thead><tbody>${body.map((r) => `<tr>${cells(r).map((c) => `<td>${fallbackInline(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
        out.push(html);
        i = j;
        continue;
      }

      let j = i + 1;
      while (j < lines.length && lines[j].trim() && !fallbackBlockStart(lines[j])) j++;
      const para = lines.slice(i, j).map((l) => fallbackInline(l)).join("<br>");
      out.push(`<p ${pos(i, j - 1)}>${para}</p>`);
      i = j;
    }
    return out.join("\n");
  }

  function readBrowserFile(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const raw = String(reader.result || "");
      const html = basicMarkdownToHtml(raw);
      renderDocument({ path: file.name, name: file.name, raw, html });
      setStatus("Loaded (browser fallback)", "ok");
    };
    reader.onerror = () => setStatus(`Could not read ${file.name}`, "error");
    reader.readAsText(file);
  }

  async function handleBrowserFileChange() {
    const files = el.browserFileInput.files;
    const file = files && files[0];
    el.browserFileInput.value = "";
    if (!file) return;
    // openFilePicker() confirms before showing the picker; drag/drop confirms
    // separately. Only confirm here for unexpected direct picker use when dirty.
    if (browserFilePickerConfirmed) {
      browserFilePickerConfirmed = false;
      readBrowserFile(file);
      return;
    }
    await commitActiveBlock();
    if (!(await confirmDiscardIfDirty())) return;
    readBrowserFile(file);
  }

  // ---------- Events ----------
  async function wireTauriEvents() {
    await listen("open-file", (event) => {
      const payload = event && event.payload ? event.payload : {};
      if (payload.path) handleOpenRequested(payload.path);
    });
    await listen("new-file", () => { newDocument(); });
    await listen("save-file", () => { saveDocument(); });
    await listen("save-file-as", () => { saveDocumentAs(); });
    await listen("check-updates", () => { checkForUpdates({ silent: false }); });
  }

  function wireUi() {
    el.btnOpen.addEventListener("click", openFilePicker);
    el.btnSave.addEventListener("click", saveDocument);
    el.btnTheme.addEventListener("click", toggleTheme);
    el.btnPreview.addEventListener("click", () => setView("preview", { focus: false }));
    el.btnSource.addEventListener("click", () => setView("source", { focus: true }));
    el.btnCopy.addEventListener("click", copySource);
    el.btnZoomOut.addEventListener("click", () => stepZoom(-1));
    el.btnZoomIn.addEventListener("click", () => stepZoom(1));
    el.btnZoomReset.addEventListener("click", () => setZoom(100));
    window.addEventListener("wheel", handleZoomWheel, { passive: false });
    for (const type of ["gesturestart", "gesturechange", "gestureend"]) {
      window.addEventListener(type, handleGesture, { passive: false });
    }
    const trackCtrl = (e) => { ctrlHeld = e.ctrlKey; };
    window.addEventListener("keydown", trackCtrl, true);
    window.addEventListener("keyup", trackCtrl, true);
    window.addEventListener("blur", () => { ctrlHeld = false; });
    wireToc();
    if (updateUi.install) updateUi.install.addEventListener("click", installUpdate);
    if (updateUi.later) updateUi.later.addEventListener("click", hideUpdateBanner);

    el.sourceInput.addEventListener("input", handleSourceInput);
    el.sourceInput.addEventListener("scroll", syncSourceScroll);
    el.sourceInput.addEventListener("keydown", handleSourceKeydown);

    el.preview.addEventListener("click", handlePreviewClick);
    el.preview.addEventListener("keydown", handlePreviewKeydown);

    if (el.browserFileInput) {
      el.browserFileInput.addEventListener("change", handleBrowserFileChange);
    }

    // Formatting toolbar buttons (kept in source-meta and block editor heads).
    document.addEventListener("mousedown", (e) => {
      const target = e.target instanceof Element ? e.target : null;
      if (target && target.closest("[data-format]")) e.preventDefault();
    });
    document.addEventListener("click", (e) => {
      const target = e.target instanceof Element ? e.target : null;
      if (!target) return;
      const btn = target.closest("[data-format]");
      if (!btn) return;
      const ta = getFormatTarget(btn);
      if (!ta) return;
      formatMarkdown(btn.getAttribute("data-format"), ta);
    });

    // Keyboard shortcuts
    document.addEventListener("keydown", (e) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key === "1") {
        e.preventDefault();
        setView("preview", { focus: false });
        return;
      }
      if (mod && e.key === "2") {
        e.preventDefault();
        setView("source", { focus: true });
        return;
      }
      if (mod && !e.altKey && ["+", "=", "-", "_", "0"].includes(e.key)) {
        e.preventDefault();
        if (e.key === "0") setZoom(100);
        else stepZoom(e.key === "+" || e.key === "=" ? 1 : -1);
        return;
      }
      if (mod && e.shiftKey && !e.altKey && (e.key || "").toLowerCase() === "o") {
        e.preventDefault();
        toggleToc();
        return;
      }
      if (e.key === "Escape" && tocOpen) {
        e.preventDefault();
        const hadFocus = el.toc.contains(document.activeElement);
        setTocOpen(false);
        if (hadFocus) el.tocRail.focus();
        return;
      }
      if (hasTauri()) return; // native menu accelerators handle file commands
      const key = (e.key || "").toLowerCase();
      if (mod && !e.altKey && key === "s") {
        e.preventDefault();
        if (e.shiftKey) saveDocumentAs();
        else saveDocument();
      } else if (mod && !e.altKey && key === "o") {
        e.preventDefault();
        openFilePicker();
      } else if (mod && !e.altKey && key === "n") {
        e.preventDefault();
        newDocument();
      }
    });

    if (!hasTauri()) {
      window.addEventListener("beforeunload", (e) => {
        if (isDirty()) {
          e.preventDefault();
          e.returnValue = "";
        }
      });
    }

    // Drag-and-drop visual overlay (actual file open is handled by Tauri backend event)
    let dragCounter = 0;
    window.addEventListener("dragenter", (e) => {
      if (hasFileDrag(e)) {
        dragCounter++;
        el.dropOverlay.classList.add("visible");
      }
    });
    window.addEventListener("dragleave", (e) => {
      if (hasFileDrag(e)) {
        dragCounter = Math.max(0, dragCounter - 1);
        if (dragCounter === 0) el.dropOverlay.classList.remove("visible");
      }
    });
    window.addEventListener("dragover", (e) => {
      if (hasFileDrag(e)) e.preventDefault();
    });
    window.addEventListener("drop", (e) => {
      if (hasFileDrag(e)) e.preventDefault();
      dragCounter = 0;
      el.dropOverlay.classList.remove("visible");
      // In browser fallback, support dropping a file via FileReader.
      if (!hasTauri() && e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) {
        const file = e.dataTransfer.files[0];
        confirmDiscardIfDirty().then((ok) => {
          if (ok) readBrowserFile(file);
        });
      }
    });
  }

  function hasFileDrag(e) {
    return e.dataTransfer && Array.from(e.dataTransfer.types || []).includes("Files");
  }

  // Clear stale browser file-picker confirmation flag if the picker was cancelled.
  window.addEventListener("focus", () => {
    setTimeout(() => { browserFilePickerConfirmed = false; }, 300);
  });

  // ---------- Init ----------
  async function init() {
    initTheme();
    initZoom();
    initToc();
    wireUi();
    setView("preview", { force: true, focus: false });
    showEmpty();

    if (hasTauri()) {
      await wireTauriEvents();
      const loaded = await loadLaunchDocument();
      if (!loaded) setStatus("Ready", "ok");
      // Silent startup update check (non-blocking).
      checkForUpdates({ silent: true });
    } else {
      setStatus("Browser preview", "ok");
      const hint = el.preview.querySelector(".empty-state p");
      if (hint) {
        hint.innerHTML = 'Drop a <code>.md</code> file here, press <span class="kbd">Ctrl</span> <span class="kbd">O</span> to open, or <span class="kbd">Ctrl</span> <span class="kbd">N</span> for a new document. Saving downloads a copy.';
      }
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();

