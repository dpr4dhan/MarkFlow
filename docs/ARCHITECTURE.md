# Architecture

This document describes how MarkFlow is structured and where to change things. For visual rules see [`DESIGN.md`](DESIGN.md); for building see [`BUILDING.md`](BUILDING.md).

## At a glance

```text
┌─────────────────────────────┐        invoke / events        ┌──────────────────────────────┐
│  Frontend (src/)            │  ◄──────────────────────────► │  Tauri backend (src-tauri/)  │
│  HTML + CSS + vanilla JS    │                               │  Rust + Tauri v2             │
│                             │                               │                              │
│  app.js: state & rendering  │  open_markdown(path)          │  lib.rs: commands, menu,     │
│  styles.css: design system  │  get_launch_document()        │          drag-drop, CLI args │
│  fonts/ + icon.png          │  event: open-file             │  markdown.rs: comrak+syntect │
└─────────────────────────────┘                               └──────────────┬───────────────┘
                                                                             │ std::fs read
                                                                             ▼
                                                                     local .md files
```

- **Frontend**: static files in `src/`, embedded into the executable via `build.frontendDist: "../src"`. No bundler, framework, or runtime Node dependency.
- **Backend**: Rust crate `markflow` in `src-tauri/` (library crate `markflow_lib` + binary `markflow`). It owns file reading, Markdown rendering, native menus, and drag-and-drop.
- **Runtime**: Tauri v2 WebView (WebView2 on Windows, WKWebView on macOS, WebKitGTK 4.1 on Linux).
- **Data**: one-way read-only pipeline — local file → Rust reads UTF-8 → `render_markdown` → HTML string → frontend displays preview or raw source. No writes, no database, no network calls.

## Repository layout

| Path | Responsibility |
| --- | --- |
| `src/index.html` | App shell: top bar, document header, preview container, source view, status bar, drop overlay |
| `src/styles.css` | MarkFlow monochrome design system, themes, typography, component and Markdown styles |
| `src/app.js` | UI state, file open/load, theme persistence, view switching, source highlighter, shortcuts, browser fallback |
| `src/fonts/` | Bundled Inter Variable and JetBrains Mono WOFF2 files |
| `src/icon.png` | Squircle brand mark shown in top bar and empty state |
| `src-tauri/src/lib.rs` | Tauri commands, menu construction, file dialog handler, drag-drop handler, launch arguments |
| `src-tauri/src/markdown.rs` | comrak + syntect Markdown renderer and unit tests |
| `src-tauri/src/main.rs` | Binary entry point calling `markflow_lib::run()` |
| `src-tauri/tauri.conf.json` | Product metadata, window, CSP, bundle config, icons, file associations |
| `src-tauri/capabilities/default.json` | Tauri v2 permissions for the main window |
| `src-tauri/icons/` | Generated icons for bundling and window/taskbar use |
| `assets/` | Brand source images, masked icon master, style guideline |
| `docs/` | Build, architecture, and design documentation |

## Startup flow

1. `markflow.exe` starts `markflow_lib::run()` in `lib.rs`.
2. Tauri initializes the dialog plugin and runs `.setup()`: builds the native menu and registers it.
3. The main window loads `src/index.html` with `withGlobalTauri: true`, exposing `window.__TAURI__` to `app.js`.
4. `app.js` `init()` runs:
   - `initTheme()` reads `localStorage["mdviewer.theme"]`; if unset or invalid, applies `dark` (the style guideline's default).
   - `wireUi()` binds buttons and shortcuts.
   - `setView("preview")` and `showEmpty()` render the welcome state.
   - If the Tauri runtime exists, it registers the `open-file` event listener and calls `get_launch_document`.
5. If a launch file path was provided, the backend renders it and returns a `Document`; otherwise the empty state remains.

## File-opening paths

All paths converge on the frontend `loadPath(path)` → `invoke("open_markdown", { path })`, except that the initial launch document comes from `get_launch_document`.

| Trigger | Where handled | Flow |
| --- | --- | --- |
| UI **Open file** button | Frontend (`openFilePicker`) | `dialog.open` via `tauri-plugin-dialog` JS API with Markdown/all-files filters → `loadPath(resolved)` |
| Native **File → Open** | Backend (`lib.rs` menu handler) | Rust opens the dialog plugin picker → emits `open-file` event to the window → frontend listener calls `loadPath(path)` |
| Drag-and-drop | Backend (`on_window_event`) + frontend overlay | Rust detects `DragDropEvent::Drop`, emits `open-file` with the dropped path, focuses the window; frontend `loadPath` loads it |
| CLI argument / "Open with" | Backend (`first_md_arg`, `get_launch_document`) | Picks the first existing file path from process args, renders it, returns it to the frontend during init |
| Browser-only drag/drop | Frontend fallback | When not running under Tauri, a dropped `File` is read with `FileReader` and rendered with the minimal fallback renderer |

Backend command contract in `src-tauri/src/lib.rs`:

```rust
#[derive(Serialize)]
pub struct Document {
    pub path: String, // absolute or user-supplied path as string
    pub name: String, // file name for display
    pub raw: String,  // original Markdown text (used by Source view)
    pub html: String, // rendered safe HTML (used by Preview)
}

#[tauri::command]
fn open_markdown(path: String) -> Result<Document, String>;

#[tauri::command]
fn get_launch_document() -> Result<Option<Document>, String>;
```

`open_markdown` validates that the path exists and is a file, reads it as UTF-8 (`fs::read_to_string`), and returns the rendered `Document`. Errors are returned as strings and displayed by `showError()` in the frontend. In the picker menus/dialogs, MarkFlow offers `.md`, `.markdown`, `.mdown`, `.mkd`, `.mkdn`, `.mdx`, and `.txt`; the backend does not reject other text files passed via CLI or drag-drop as long as they are valid UTF-8.

## Markdown rendering pipeline

`render_markdown(source: &str) -> String` in `src-tauri/src/markdown.rs`:

1. **Extension options**:
   - `strikethrough`, `table`, `autolink`, `tasklist`, `superscript`, `footnotes`, `description_lists`, `multiline_block_quotes`
   - `header_ids = Some(String::new())` to generate heading IDs
2. **Parse options**: `smart = true` (typographic quotes/dashes).
3. **Render options**: `escape = true` and `unsafe_ = false` — raw HTML in Markdown is escaped instead of passed through.
4. **Code fence highlighting**: `SyntectAdapterBuilder::new().css().build()` is registered as `plugins.render.codefence_syntax_highlighter`.
   - `.css()` is required so syntect emits **CSS classes** (spaced `ClassStyle`) instead of inline GitHub-style colors or inline `<pre>` background styles.
   - Output looks like `<pre class="syntax-highlighting"><code class="language-rust"><span class="source rust">…` with nested spans such as `storage type function rust`, `entity name function rust`, `string quoted double rust`.
   - `styles.css` selects token classes (`.keyword`, `.storage`, `.string`, `.comment`, `.constant`, `.numeric`, `.entity`, `.support`, `.variable`, `.punctuation`) and maps them to monochrome shades. Missing language definitions fall back to plain text inside the same `<pre>`.
5. **Result** is inserted into `#preview` with `innerHTML` by `renderDocument`. Escaping happens on the Rust side; no raw HTML from the document is injected.

### Source view

The Source tab does not use comrak. It is a lightweight line-oriented syntax highlighter in `app.js` (`highlightMarkdownSource`) that wraps headings, quotes, list markers, code fences, inline code, links, comments, and rules in spans with `md-tok-*` classes, styled in `styles.css`. The raw source is also counted for line/word stats and can be copied with the **Copy** button.

## Frontend state and UI

`app.js` is a single IIFE with local state:

```js
const state = {
  path: null,
  name: null,
  raw: "",
  html: "",
  view: "preview", // "preview" | "source"
};
```

Key behaviors:

- **View toggle** (`setView`): toggles hidden classes on `#preview` / `#sourceView`, marks the active segmented button, and updates the status bar.
- **Themes**: `data-theme="dark|light"` on `#app`; CSS custom properties in `styles.css` switch tokens. Persisted in `localStorage` (`mdviewer.theme`). Dark is the default and matches the brand guideline.
- **Empty state**: `showEmpty()` restores the lockup/welcome markup when there is no document; initial markup also exists in `index.html`.
- **Error state**: `showError(message, detail)` replaces the preview with a monochrome error card and clears source stats.
- **Status bar**: shows "Ready" / "Opening…" / "Loaded" / "Error" on the left, and line/word statistics on the right when a document is loaded.
- **Drop overlay**: frontend shows a visual drop card while file drags are in progress; actual opening is performed by Tauri's drag-drop event in the backend.
- **Links**: `wirePreviewLinks()` leaves in-page `#` anchors alone and tries to open external links outside the WebView (`window.__TAURI__.shell.open` if available, else `window.open`). No shell plugin is currently enabled, so the `window.open` fallback applies unless a plugin is added.
- **Keyboard shortcuts**: `Ctrl/Cmd+O` opens the picker, `Ctrl/Cmd+1` switches to Preview, `Ctrl/Cmd+2` switches to Source. Native menu accelerators also map `Ctrl/Cmd+Q` to quit.
- **Browser preview fallback**: when `src/index.html` is opened directly in a browser (not inside Tauri), `hasTauri()` is false. The app shows a notice and uses `basicMarkdownToHtml` for a very small subset of Markdown. This is only a design preview convenience; the real renderer is always the Rust pipeline.

## Native menu and window setup

`build_menu()` in `lib.rs` creates:

- **File**: Open… (`CmdOrCtrl+O`), separator, Quit (`CmdOrCtrl+Q`)
- **Edit**: Cut / Copy / Paste / Select All (predefined items)
- **View**: Toggle Fullscreen (predefined item)
- **macOS only**: a **MarkFlow** app submenu with About MarkFlow, Hide MarkFlow, Hide Others, Show All, separator, Quit MarkFlow

Window setup in `tauri.conf.json`:

- `title`: `MarkFlow`
- `width`: 1100, `height`: 760, `minWidth`: 720, `minHeight`: 480
- `resizable`: true, `dragDropEnabled`: true
- `withGlobalTauri`: true so the static frontend can access the Tauri APIs without a bundler

## Security model

- **Local file reads only**: the Rust backend uses `std::fs::read_to_string` after validating path existence/type. No filesystem write or shell plugin is installed; capabilities grant only core defaults, window title, and dialog open permissions.
- **Escaped HTML**: Markdown rendering uses `render.escape = true` and `render.unsafe_ = false`, so embedded `<script>` or other raw HTML is escaped. The unit test `escapes_raw_html` guards this.
- **Content Security Policy** in `tauri.conf.json`:

  ```text
  default-src 'self';
  img-src 'self' asset: http://asset.localhost https://asset.localhost data: blob: https: http:;
  style-src 'self' 'unsafe-inline';
  script-src 'self' 'unsafe-inline';
  font-src 'self' data:;
  connect-src ipc: http://ipc.localhost
  ```

  Scripts and styles are loaded from the bundled app; no remote code is fetched. Images in Markdown may reference local/remote URLs per `img-src`.
- **Capabilities** (`src-tauri/capabilities/default.json`): `core:default`, `core:window:allow-set-title`, `dialog:default`, `dialog:allow-open`, scoped to window `main`.
- **Offline by design**: fonts and assets are bundled; the app makes no network requests on its own.
- **No editing in v0.1.x**: Source view is read-only inspection; no save/copy-to-clipboard beyond explicit user action.

## Configuration reference

`src-tauri/tauri.conf.json`:

| Key | Value / purpose |
| --- | --- |
| `productName` | `MarkFlow` (installer, app name) |
| `version` | `0.1.1` |
| `identifier` | `com.openmd.markflow` |
| `build.frontendDist` | `../src` — embed the static frontend |
| `app.windows[0]` | Main window defaults (see above) |
| `app.security.csp` | Content Security Policy |
| `bundle.active` / `targets` | `true` / `all` — platform-appropriate bundles |
| `bundle.publisher` | `MarkFlow` — MSI Manufacturer |
| `bundle.icon` | PNG/ICO list used by bundlers |
| `bundle.fileAssociations` | Registers `.md`, `.markdown`, `.mdown`, `.mkd`, `.mkdn` as `MarkFlow.<ext>` |

`src-tauri/Cargo.toml` pins the app crate and dependencies:
- `tauri` v2, `tauri-plugin-dialog` v2
- `serde` / `serde_json`
- `comrak` 0.35 with `default-features = false, features = ["syntect"]`
- `[lib] crate-type = ["rlib"]` (desktop app; avoids cdylib linking issues with the Windows GNU toolchain)

## Testing

- **Rust unit tests** in `src-tauri/src/markdown.rs`:
  - `renders_basic_markdown` — headings, bold, inline code
  - `escapes_raw_html` — raw `<script>` is escaped
  - `renders_code_fence_with_classes` — classed syntax output, no inline `background-color`
- Run with:

  ```bash
  cd src-tauri
  cargo test
  ```

- **Manual smoke test**: see `docs/BUILDING.md` §5. A quick native sanity check on Windows is launching the release exe with a sample `.md` file and confirming the window opens and responds.

## Where to extend

- **Add a Tauri command**: implement in `lib.rs`, add to `tauri::generate_handler![...]`, expose any needed permission in `capabilities/default.json`, call via `invoke("name", args)` from `app.js`.
- **Add a Markdown extension**: enable the matching field on `ExtensionOptions` in `markdown.rs` and add a test.
- **Add or adjust syntax colors**: keep `.css()` on the syntect adapter and edit the monochrome token selectors in `styles.css`; do not switch to inline theme colors.
- **Change typography or palette**: update custom properties in the `:root` / `[data-theme="light"]` blocks in `styles.css` and keep [`assets/markflow-style-guideline.md`](../assets/markflow-style-guideline.md) in sync.
- **Add a file association**: extend `bundle.fileAssociations` in `tauri.conf.json`; also update filters in `openFilePicker` (`app.js`) and the menu dialog filter (`lib.rs`) if the extension should appear in pickers.

## Known limitations

- Read-only viewer: no editing, saving, or recent-files list.
- Drop handling accepts any dropped file whose path is a file; non-UTF-8 or binary files fail at read time and show the error state.
- File associations are generated from `bundle.fileAssociations`; the Windows MSI registration has been verified. Other platforms depend on Tauri's bundle integration.
- External link opening relies on a shell/opener integration; no shell plugin is bundled, so fallback behavior is `window.open`.
