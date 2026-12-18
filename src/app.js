(() => {
  "use strict";

  const state = {
    path: null,
    name: null,
    raw: "",
    html: "",
    view: "preview", // "preview" | "source"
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
    sourceCode: document.getElementById("sourceCode"),
    sourceStats: document.getElementById("sourceStats"),
    btnPreview: document.getElementById("btnPreview"),
    btnSource: document.getElementById("btnSource"),
    btnOpen: document.getElementById("btnOpen"),
    btnOpenEmpty: document.getElementById("btnOpenEmpty"),
    btnTheme: document.getElementById("btnTheme"),
    btnCopy: document.getElementById("btnCopy"),
    statusLeft: document.getElementById("statusLeft"),
    statusRight: document.getElementById("statusRight"),
    dropOverlay: document.getElementById("dropOverlay"),
  };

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

  function getDialog() {
    // Tauri v2 plugin-dialog JS API
    if (window.__TAURI__ && window.__TAURI__.dialog) return window.__TAURI__.dialog;
    return null;
  }

  // ---------- Utilities ----------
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
    const lines = String(source).split(/\r\n|\r|\n/);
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
      // Inline link tinting (lightweight) while keeping the line safe.
      const withLinks = escaped.replace(
        /(\[[^\]]+\]\()([^)]+)(\))/g,
        '$1<span class="md-tok-link">$2</span>$3'
      );
      return '<span class="source-line">' + withLinks + "</span>";
    });

    return out.join("");
  }

  // ---------- Rendering ----------
  function showEmpty() {
    document.title = "MarkFlow";
    el.docHeader.classList.add("hidden");
    el.fileName.textContent = "No file open";
    el.fileName.title = "No file open";
    el.filePath.textContent = "";
    el.statusRight.textContent = "";
    el.preview.classList.add("is-empty");
    el.preview.innerHTML = `
      <div class="empty-state" id="emptyState">
        <div class="brand-lockup" aria-label="MarkFlow — Markdown Editor and Viewer">
          <img class="lockup-icon" src="icon.png" alt="" width="86" height="86" />
          <div class="lockup-text">
            <div class="lockup-wordmark"><span class="lm-mark">Mark</span><span class="lm-flow">Flow</span></div>
            <div class="lockup-sub">MARKDOWN EDITOR &amp; VIEWER</div>
          </div>
        </div>
        <div class="empty-rule"></div>
        <h2>Open a Markdown file</h2>
        <p>Drop a <code>.md</code> file anywhere, or press <span class="kbd">Ctrl</span> <span class="kbd">O</span>.</p>
        <button class="primary-btn" id="btnOpenEmpty">Open file</button>
      </div>`;
    const btn = document.getElementById("btnOpenEmpty");
    if (btn) btn.addEventListener("click", openFilePicker);
    setStatus("Ready", "ok");
  }

  function renderDocument(doc) {
    state.path = doc.path || null;
    state.name = doc.name || basename(doc.path);
    state.raw = doc.raw || "";
    state.html = doc.html || "";

    const title = titleFromPath(state.path, state.name);
    el.docTitle.textContent = title || "Untitled";
    el.docSubtitle.textContent = state.path || "Local file";
    el.fileName.textContent = state.name || "Untitled";
    el.fileName.title = state.path || state.name || "Untitled";
    el.filePath.textContent = state.path || "";
    el.docHeader.classList.remove("hidden");

    // Preview
    el.preview.classList.remove("is-empty");
    el.preview.innerHTML = state.html && state.html.trim()
      ? state.html
      : '<p class="empty-note">This document is empty.</p>';

    // Source
    el.sourceCode.innerHTML = highlightMarkdownSource(state.raw);
    el.sourceStats.textContent = formatStats(state.raw);

    // Status / title
    const stats = countStats(state.raw);
    el.statusRight.textContent = `${stats.lines} lines · ${stats.words} words`;
    document.title = `${state.name} — MarkFlow`;
    setView(state.view);

    // Ensure links inside preview open in system browser when possible
    wirePreviewLinks();
  }

  function wirePreviewLinks() {
    const links = el.preview.querySelectorAll("a[href]");
    links.forEach((a) => {
      a.addEventListener("click", async (ev) => {
        const href = a.getAttribute("href");
        if (!href) return;
        // Allow in-page anchors
        if (href.startsWith("#")) return;
        // External or absolute links: open via system shell if available
        ev.preventDefault();
        const shell = window.__TAURI__ && window.__TAURI__.shell;
        if (shell && typeof shell.open === "function") {
          try { await shell.open(href); return; } catch (_) { /* fall through */ }
        }
        // Fallback: open in a new window/tab (webview may handle it)
        window.open(href, "_blank", "noopener,noreferrer");
      });
    });
  }

  function setView(view) {
    state.view = view === "source" ? "source" : "preview";
    const isPreview = state.view === "preview";

    el.preview.classList.toggle("hidden", !isPreview);
    el.sourceView.classList.toggle("hidden", isPreview);

    el.btnPreview.classList.toggle("active", isPreview);
    el.btnSource.classList.toggle("active", !isPreview);

    setStatus(isPreview ? "Preview" : "Source", "ok");
  }

  function showError(message, detail) {
    document.title = "MarkFlow";
    el.docHeader.classList.add("hidden");
    el.fileName.textContent = "No file open";
    el.fileName.title = "No file open";
    el.filePath.textContent = "";
    el.statusRight.textContent = "";
    el.preview.classList.add("is-empty");
    el.preview.innerHTML = `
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
    const btn = document.getElementById("btnOpenError");
    if (btn) btn.addEventListener("click", openFilePicker);
    el.sourceCode.textContent = "";
    el.sourceStats.textContent = "";
    setView("preview");
    setStatus("Error", "error");
  }

  // ---------- Open / load ----------
  async function loadPath(path) {
    if (!path) return;
    setStatus("Opening…", "ok");
    try {
      const doc = await invoke("open_markdown", { path });
      renderDocument(doc);
    } catch (err) {
      const msg = typeof err === "string" ? err : (err && err.message) ? err.message : String(err);
      console.error("Failed to open file:", err);
      showError(msg, path);
    }
  }

  async function openFilePicker() {
    // Prefer the Tauri dialog plugin (works without menu)
    const dialog = getDialog();
    if (dialog && typeof dialog.open === "function") {
      try {
        const selected = await dialog.open({
          multiple: false,
          directory: false,
          filters: [
            { name: "Markdown", extensions: ["md", "markdown", "mdown", "mkd", "mkdn", "mdx", "txt"] },
            { name: "All files", extensions: ["*"] },
          ],
        });
        if (!selected) return;
        const path = Array.isArray(selected) ? selected[0] : selected;
        // plugin-dialog may return string or an object depending on version
        const resolved = typeof path === "string" ? path : (path && path.path) ? path.path : null;
        if (resolved) await loadPath(resolved);
        return;
      } catch (err) {
        console.warn("Dialog open failed, falling back to menu event:", err);
      }
    }

    // Fallback: ask the backend to show its native picker via menu event path.
    // (No-op in browser preview; in Tauri the menu still works.)
    setStatus("Use File → Open…", "ok");
  }

  async function loadLaunchDocument() {
    try {
      const doc = await invoke("get_launch_document");
      if (doc) {
        renderDocument(doc);
        return true;
      }
    } catch (err) {
      // No Tauri / no launch doc — ignore.
      console.debug("No launch document:", err);
    }
    return false;
  }

  // ---------- Events ----------
  function wireUi() {
    el.btnOpen.addEventListener("click", openFilePicker);
    el.btnOpenEmpty.addEventListener("click", openFilePicker);
    el.btnTheme.addEventListener("click", toggleTheme);

    el.btnPreview.addEventListener("click", () => setView("preview"));
    el.btnSource.addEventListener("click", () => setView("source"));

    el.btnCopy.addEventListener("click", async () => {
      const text = state.raw || "";
      try {
        await navigator.clipboard.writeText(text);
        const old = el.btnCopy.textContent;
        el.btnCopy.textContent = "Copied";
        setTimeout(() => { el.btnCopy.textContent = old; }, 1200);
      } catch (_) {
        // Fallback
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        try { document.execCommand("copy"); el.btnCopy.textContent = "Copied"; setTimeout(() => { el.btnCopy.textContent = "Copy"; }, 1200); }
        finally { document.body.removeChild(ta); }
      }
    });

    // Keyboard shortcuts
    document.addEventListener("keydown", (e) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && (e.key === "o" || e.key === "O")) {
        e.preventDefault();
        openFilePicker();
      } else if (mod && e.key === "1") {
        e.preventDefault();
        setView("preview");
      } else if (mod && e.key === "2") {
        e.preventDefault();
        setView("source");
      } else if (mod && (e.key === "c" || e.key === "C") && state.view === "source" && !window.getSelection().toString()) {
        // let normal copy work when text is selected
      }
    });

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
      if (hasFileDrag(e)) {
        e.preventDefault();
      }
    });
    window.addEventListener("drop", (e) => {
      if (hasFileDrag(e)) {
        e.preventDefault();
      }
      dragCounter = 0;
      el.dropOverlay.classList.remove("visible");
      // In browser preview (non-tauri), support dropping a file via FileReader.
      if (!hasTauri() && e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) {
        const file = e.dataTransfer.files[0];
        readBrowserFile(file);
      }
    });
  }

  function hasFileDrag(e) {
    return e.dataTransfer && Array.from(e.dataTransfer.types || []).includes("Files");
  }

  function readBrowserFile(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const raw = String(reader.result || "");
      // Basic browser preview rendering (no Rust/comrak). Show raw as escaped.
      // This is only a fallback for opening src/index.html directly in a browser.
      const html = basicMarkdownToHtml(raw);
      renderDocument({
        path: file.name,
        name: file.name,
        raw,
        html,
      });
      setStatus("Loaded (browser preview)", "ok");
    };
    reader.readAsText(file);
  }

  // Very small fallback renderer for non-Tauri browser preview only.
  function basicMarkdownToHtml(md) {
    // Escape first, then do minimal transforms. This is NOT the main renderer.
    let s = escapeHtml(md);
    // fenced code
    s = s.replace(/```([\s\S]*?)```/g, (_, code) => '<pre><code>' + code.trim() + '</code></pre>');
    // headings
    s = s.replace(/^######\s+(.*)$/gm, '<h6>$1</h6>');
    s = s.replace(/^#####\s+(.*)$/gm, '<h5>$1</h5>');
    s = s.replace(/^####\s+(.*)$/gm, '<h4>$1</h4>');
    s = s.replace(/^###\s+(.*)$/gm, '<h3>$1</h3>');
    s = s.replace(/^##\s+(.*)$/gm, '<h2>$1</h2>');
    s = s.replace(/^#\s+(.*)$/gm, '<h1>$1</h1>');
    // inline
    s = s.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/\*(.+?)\*/g, '<em>$1</em>');
    s = s.replace(/`([^`]+)`/g, '<code>$1</code>');
    // links
    s = s.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>');
    // paragraphs
    s = s.split(/\n{2,}/).map(block => {
      if (/^<h\d|^<pre|^<ul|^<ol|^<blockquote/.test(block.trim())) return block;
      return '<p>' + block.replace(/\n/g, '<br>') + '</p>';
    }).join('\n');
    return s;
  }

  async function wireTauriEvents() {
    await listen("open-file", async (event) => {
      const payload = event.payload || {};
      const path = payload.path;
      if (path) {
        await loadPath(path);
      }
    });
  }

  // ---------- Init ----------
  async function init() {
    initTheme();
    wireUi();
    setView("preview");
    showEmpty();

    if (hasTauri()) {
      await wireTauriEvents();
      const loaded = await loadLaunchDocument();
      if (!loaded) {
        setStatus("Ready", "ok");
      }
    } else {
      // Opened directly in a browser (design preview / fallback only).
      setStatus("Browser preview", "ok");
      const hint = document.querySelector("#emptyState p");
      if (hint) hint.innerHTML = 'Run the desktop app for full Markdown rendering. You can still drop a <code>.md</code> file here.';
      const btn = document.getElementById("btnOpenEmpty");
      if (btn) btn.remove();
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
