# Architecture

This document describes how MarkFlow is structured and where to change things. For visual rules see [`DESIGN.md`](DESIGN.md); for building see [`BUILDING.md`](BUILDING.md).

## At a glance

```text
+-----------------------------+        invoke / events        +------------------------------+
|  Frontend (src/)            |  <--------------------------> |  Tauri backend (src-tauri/)  |
|  HTML + CSS + vanilla JS    |                               |  Rust + Tauri v2             |
|                             |                               |                              |
|  app.js: state, editing,    |  open_markdown(path)          |  lib.rs: commands, menu,     |
|          render scheduling  |  render_markdown_source(src)  |          dialogs, dirty/close |
|  styles.css: design system  |  save_markdown(path,contents) |  markdown.rs: comrak+syntect |
|  fonts/ + icon.png          |  event: open/new/save/        |              + sourcepos     |
+-----------------------------+          save-file-as         +--------------+---------------+
                                                                              | std::fs read/write
                                                                              v
                                                                      local .md files
```

- **Frontend**: static files in `src/`, embedded into the executable via `build.frontendDist: "../src"`. No bundler, framework, or runtime Node dependency.
- **Backend**: Rust crate `markflow` in `src-tauri/` (library crate `markflow_lib` + binary `markflow`). It owns file reading/writing, Markdown rendering, native menus/dialogs, dirty-close guard, and drag-and-drop.
- **Runtime**: Tauri v2 WebView (WebView2 on Windows, WKWebView on macOS, WebKitGTK 4.1 on Linux).
- **Data model**: Markdown text is the source of truth. The frontend keeps `raw` (LF-normalized) in memory, renders preview HTML through Rust, and saves explicitly. No autosave, no database, no network calls.

## Repository layout

| Path | Responsibility |
| --- | --- |
| `src/index.html` | App shell: top bar (Open/Save/theme), document header, preview container, source editor overlay, status bar, drop overlay, hidden browser file input |
| `src/styles.css` | MarkFlow monochrome design system, themes, typography, Markdown styles, source editor, formatting toolbar, block editor |
| `src/app.js` | UI state, open/save/new flows, dirty tracking, Preview block editing, Source editing, live preview scheduling, shortcuts, browser fallback |
| `src/fonts/` | Bundled Inter Variable and JetBrains Mono WOFF2 files |
| `src/icon.png` | Squircle brand mark shown in top bar and empty state |
| `src-tauri/src/lib.rs` | Tauri commands, menu construction, native file/confirm dialogs, drag-drop handler, launch arguments, dirty-close guard |
| `src-tauri/src/markdown.rs` | comrak + syntect Markdown renderer, sourcepos annotation for top-level blocks, unit tests |
| `src-tauri/src/main.rs` | Binary entry point calling `markflow_lib::run()` |
| `src-tauri/tauri.conf.json` | Product metadata, window, CSP, bundle config, icons, file associations |
| `src-tauri/capabilities/default.json` | Tauri v2 window and dialog permissions |
| `src-tauri/icons/` | Generated icons for bundling and window/taskbar use |
| `assets/` | Brand source images, masked icon master, style guideline |
| `docs/` | Build, architecture, design, and release documentation |

## Startup flow

1. `markflow` starts `markflow_lib::run()` in `lib.rs`.
2. Tauri initializes the dialog plugin and runs `.setup()`: builds the native menu and registers it.
3. The main window loads `src/index.html` with `withGlobalTauri: true`, exposing `window.__TAURI__` to `app.js`.
4. `app.js` `init()` runs:
   - `initTheme()` reads `localStorage["mdviewer.theme"]`; if unset or invalid, applies `dark`.
   - `wireUi()` binds buttons, editor events, formatting actions, and shortcuts.
   - `setView("preview")` and `showEmpty()` render the welcome state.
   - If the Tauri runtime exists, it registers menu events (`open-file`, `new-file`, `save-file`, `save-file-as`) and calls `get_launch_document`.
5. If a launch file path was provided, the backend renders it and returns a `Document`; otherwise the empty state remains.

## File-opening and save paths

All file opens converge on `loadPath(path)` -> `invoke("open_markdown", { path })` (or `get_launch_document` at startup). All saves converge on `saveToPath(path)` -> `invoke("save_markdown", { path, contents })`.

| Trigger | Where handled | Flow |
| --- | --- | --- |
| UI **Open** button | Frontend (`openFilePicker`) | Confirms discard if dirty, then `invoke("pick_open_file")` (native dialog) or browser file input; loads selected path/file |
| Native **File -> Open** | Backend menu event | Rust emits `open-file`; frontend confirms discard if dirty, then loads path |
| Drag-and-drop `.md` | Backend (`on_window_event`) + frontend | Rust emits `open-file` with the dropped path and focuses window; frontend confirms discard if dirty, then loads |
| CLI arg / "Open with" | Backend (`get_launch_document`) | First existing file arg is rendered and returned during init |
| UI/shortcut **Save** | Frontend (`saveDocument`) | Commits active block edit; if untitled/browser mode uses Save As/download; else writes via `save_markdown` |
| UI/shortcut **Save As** | Frontend (`saveDocumentAs`) | Commits active block edit; picks path via `pick_save_file` (appends `.md` if missing) or triggers browser download |
| Native **File -> New/Open/Save/Save As** | Backend menu | Emits menu event; frontend performs action (and dirty confirmation where needed) |
| Close / Quit with dirty doc | Backend (`on_window_event`, quit handler) | Rust checks `AppState.dirty`; shows native Discard/Cancel confirmation (`confirm_discard`) before closing |

Unsaved-change confirmation is required before New, Open, drag-drop open, and window close/quit. The confirmation is Discard/Cancel (no Save action in that dialog) by design for v1.

## Backend command contract

```rust
pub struct Document {
    pub path: String,
    pub name: String,
    pub raw: String,  // original Markdown source
    pub html: String, // rendered safe HTML (with sourcepos on top-level blocks)
}

fn open_markdown(path: String) -> Result<Document, String>;
fn get_launch_document() -> Result<Option<Document>, String>;
fn render_markdown_source(source: String) -> Result<String, String>; // live preview
fn save_markdown(path: String, contents: String) -> Result<(), String>;
fn set_dirty(dirty: bool, state: State<AppState>) -> Result<(), String>;
fn pick_open_file(app: AppHandle) -> Result<Option<String>, String>;
fn pick_save_file(app: AppHandle, default_name: Option<String>) -> Result<Option<String>, String>;
fn confirm_discard(app: AppHandle) -> Result<bool, String>;
```

Notes:
- `open_markdown` validates path exists/is file, reads UTF-8, renders HTML.
- `save_markdown` validates non-empty path, rejects existing non-file targets, requires parent directory to exist, then writes bytes exactly as provided.
- `render_markdown_source` renders in-memory Markdown for live preview (no disk I/O).
- `set_dirty` keeps Rust-side close/quit guard in sync with frontend dirty state.
- Dialog commands are Rust-side so the frontend does not depend on JS dialog plugin globals.

## Markdown rendering and sourcepos

`render_markdown(source: &str) -> String` in `markdown.rs`:

1. Build `comrak::Options` with GFM-ish extensions enabled (`table`, `tasklist`, `strikethrough`, `autolink`, `footnotes`, `description_lists`, `superscript`, `header_ids`).
2. Enable `render.unsafe_ = false` (raw HTML escaped), `render.escape = true`, and `render.sourcepos = true`.
3. Parse once with `parse_document`.
4. Collect `NodeValue::CodeBlock` sourcepos in document order for fenced/indented code blocks whose info is not `math`.
5. Render to HTML via `format_html`, then post-process only `<pre class="syntax-highlighting">` tags by injecting `data-sourcepos="start:end"` for the corresponding code block.
6. Return the HTML string.

Why post-process code blocks: comrak's syntect adapter (`SyntectAdapter`) drops custom attributes when it writes the `<pre>` tag in classed mode. The post-pass restores sourcepos without changing escaping or highlighting.

`data-sourcepos` uses comrak's `startLine:startCol-endLine:endCol` format (1-based). Frontend block mapping:
- `startLine` maps to 0-based line `startLine - 1`.
- `endCol == 0` means the block ends at the start of `endLine` (exclusive line = `endLine - 1`).
- otherwise the exclusive line is `endLine`.
- the edited range is clamped to at least one line.

Top-level blocks rendered by comrak (paragraphs, headings, lists, tables, blockquotes, code fences, etc.) carry sourcepos. Inline/nested elements do not become separate editable regions; clicking inside a nested element resolves to its enclosing top-level block.

## Frontend state and editing

`src/app.js` keeps a small in-memory state:

- `path`, `name`, `raw`, `savedRaw`, `html`, `view`, `eol`, `untitled`, `hasDocument`
- active block editor state (`activeBlock`, `blockCommitPromise`, `committingBlock`)

Key behaviors:
- **EOL preservation**: load detects dominant line ending (`\r\n`/`\n`/`\r`), normalizes internal text to `\n`, and restores original EOL on save.
- **Dirty tracking**: dirty when `raw !== savedRaw` or an uncommitted block editor differs from its original text. Dirty state updates window title (`•` prefix), Save button dot, and Rust `set_dirty`.
- **Source mode**: a transparent textarea over a highlighted `<pre>` backdrop; input updates raw state and schedules debounced preview render (140 ms).
- **Preview mode**: clicking a top-level `[data-sourcepos]` block opens an inline textarea for that block's raw Markdown slice. Commit splices the edited lines back into `raw`, re-renders preview, and restores scroll anchor.
- **Block commit safety**: active block commits are awaited before Save/Save As/New/Open/view switch; blur commits, `Esc` cancels, `Ctrl/Cmd+Enter` applies.
- **Formatting toolbar**: minimal actions (bold/italic/heading/link/inline code) applied to the focused source/block textarea.
- **Links**: normal links open externally; clicks inside the preview editor do not hijack editing.

## Browser fallback mode

When `window.__TAURI__` is unavailable, the app still runs as a static page:

- File open uses a hidden `<input type="file">`.
- Rendering uses a small local fallback Markdown renderer (not comrak) that also emits `data-sourcepos` for basic block editing.
- Save downloads a `.md` Blob (Save As equivalent).
- New/Open/drag-drop use `window.confirm` for dirty discard; close uses `beforeunload`.
- Native menus, Rust dialogs, and real on-disk overwrite are unavailable.

## Security and safety notes

- **XSS hardening**: raw HTML is escaped by comrak (`unsafe_ = false`, `escape = true`); frontend uses `textContent`/escaped HTML for dynamic strings.
- **CSP**: `tauri.conf.json` keeps a restrictive CSP (`default-src 'self'`; images/fonts/self data/blob; no connect/object/frame).
- **No silent writes**: file writes happen only on explicit Save/Save As actions.
- **Dirty close guard**: Rust checks dirty state on close/quit and asks before discarding.
- **Local-only**: no telemetry, no network fetches, no remote Markdown execution.

## Known limitations

- No file watcher / auto-reload when the file changes on disk.
- No cross-block undo/redo history beyond native textarea behavior.
- No front-matter field editor (front matter is edited as raw Markdown).
- Close/quit confirmation is Discard/Cancel only.
- Browser fallback renderer is intentionally minimal compared with comrak.
- Task-list checkboxes are not interactive toggles in Preview (click opens the list block for editing).
- Read-only/permission errors are surfaced in the status bar; Save does not force-overwrite protected files.

## Extending the app

| Goal | Where to start |
| --- | --- |
| Change Markdown options/extensions | `src-tauri/src/markdown.rs` (`options()`), then update tests and docs |
| Add save/export behavior | `src-tauri/src/lib.rs` command + `src/app.js` save flow + UI affordance |
| Add editor actions | `src/app.js` `formatMarkdown()` / toolbars + `src/index.html` + `src/styles.css` |
| Change block-edit mapping | `src-tauri/src/markdown.rs` sourcepos annotation and `src/app.js` `parseSourcepos`/`blockRangeFor` |
| Change visual design | `src/styles.css` tokens/components; keep `docs/DESIGN.md` and `assets/markflow-style-guideline.md` in sync |
| Add keyboard shortcuts | `src/app.js` key handlers and/or native menu accelerators in `lib.rs` |
| Change table of contents | `src/app.js` `collectHeadings()` / `updateTocMode()` / `jumpToHeading()`; headings come from the rendered preview and its `data-sourcepos` |
| Change zoom | `src/app.js` `setZoom()`; use `offsetInMain()` instead of raw `getBoundingClientRect()` for positions inside the zoomed document. Windows trackpad pinches also need `zoom_hotkeys_enabled`, set in `lib.rs` `run()` |
| Change window/bundle metadata | `src-tauri/tauri.conf.json` |

After changing rendering or save behavior, run `cargo test` in `src-tauri/` and smoke-test open/edit/save flows on a real desktop build.
