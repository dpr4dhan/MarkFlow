# MarkFlow

**Markdown Editor & Viewer** — a lightweight, offline-first desktop Markdown editor and viewer built with **Rust** and **Tauri v2**, wrapped in a strict monochrome Swiss design system.

MarkFlow renders GitHub-flavored Markdown with local syntax highlighting, lets you edit blocks directly in Preview or edit the full source with a live preview, and keeps saves explicit. The interface uses only Black, White, and neutral Gray: no gradients, glows, or chromatic accents.

[Build guide](docs/BUILDING.md) · [Release guide](docs/RELEASING.md) · [Architecture](docs/ARCHITECTURE.md) · [Design system](docs/DESIGN.md) · [Brand style guideline](assets/markflow-style-guideline.md)

---

## Highlights

- **Open Markdown files** via file picker, drag-and-drop, command-line path, Windows "Open with", or the native File menu.
- **Rendered preview** powered by `comrak` with tables, task lists, strikethrough, autolinks, footnotes, description lists, and superscript.
- **Preview block editing** — click a rendered block to edit its raw Markdown inline (outermost top-level block), then apply or cancel without losing surrounding content.
- **Source editing** — the Source view is a real Markdown editor over a highlighted backdrop, with live preview updates.
- **Explicit saves** — Save, Save As, and New (Ctrl/Cmd+S, Ctrl/Cmd+Shift+S, Ctrl/Cmd+N), a dirty indicator, and unsaved-change confirmation before destructive actions.
- **Minimal formatting toolbar** — Bold, Italic, Heading, Link, and Inline code for quick Markdown insertion.
- **Table of contents** — built from the document's headings, in Preview and Source. It docks beside the page in wide windows, tucks into a hover/click edge rail in narrow ones, and disappears when there are no headings.
- **Document zoom** — 50–300%, remembered between sessions; the app chrome keeps its size.
- **Monochrome themes** — Deep Black dark mode is the default; a strict light inverse is available via the theme toggle and persisted locally.
- **Bundled fonts** — Inter for UI and prose, JetBrains Mono for code. No network connection is needed at runtime.
- **Safe rendering** — raw HTML inside Markdown is escaped; file writes are explicit (Save / Save As).
- **Native desktop shell** — native menu, keyboard shortcuts, drag-and-drop, Windows installer with file associations, and in-app updates.
## Platform support

| Platform | Bundle(s) | Notes |
| --- | --- | --- |
| **Windows 10/11 x64** | NSIS installer, portable `.exe` | Built and smoke-tested in this repository. Installer registers file associations; in-app updates supported. |
| **macOS 11+** | `.app`, `.dmg` | Uses the system WKWebView. Build on macOS with Xcode Command Line Tools. |
| **Linux** | `.deb`, `.AppImage`, `.rpm` | Uses WebKitGTK 4.1. Build on Linux with the Tauri v2 system dependencies. |

MarkFlow's Rust and frontend code is platform-neutral; the native bundles must be produced on their target operating system. See the [build guide](docs/BUILDING.md) for per-OS prerequisites, commands, output paths, and troubleshooting.

## Quick start

### Install the Windows build

The release build is produced at:

```text
src-tauri\target\x86_64-pc-windows-gnu\release\bundle\msi\MarkFlow_0.1.1_x64_en-US.msi
```

(MSVC builds write to `src-tauri\target\release\bundle\nsis\` instead.) Install the NSIS installer to register shortcuts and Markdown file associations.

To publish release builds (Windows NSIS + macOS DMG) and the in-app updater manifest automatically on GitHub, push a `v*` tag — see [`docs/RELEASING.md`](docs/RELEASING.md) and [`.github/workflows/release.yml`](.github/workflows/release.yml).

### Build from source

From the repository root, using the pinned Tauri v2 CLI through `npx` (requires Node.js 18+):

```bash
# Run the app in development
npx --yes @tauri-apps/cli@2.10.1 dev

# Build release bundles for the current OS
npx --yes @tauri-apps/cli@2.10.1 build
```

Windows NSIS (updater-compatible):

```powershell
npx --yes @tauri-apps/cli@2.10.1 build --bundles nsis
```

If you prefer a globally installed CLI instead of `npx`:

```bash
cargo install tauri-cli --version "^2" --locked
cargo tauri dev
cargo tauri build
```

Platform prerequisites and full per-OS instructions live in [`docs/BUILDING.md`](docs/BUILDING.md).

## Usage

- **Open a file**: click **Open file**, drag a Markdown file onto the window, use **File → Open**, or pass a path on the command line.
- **Switch views**: use the **Preview / Source** toggle or `Ctrl/Cmd + 1` and `Ctrl/Cmd + 2`.
- **Change theme**: click the sun/moon button in the top bar. The choice is stored in `localStorage` under `mdviewer.theme`; with no stored preference MarkFlow starts in the dark theme.
- **Table of contents**: click a heading to jump to it. The list button in the top bar turns the panel on or off (stored under `mdviewer.toc`).
- **Zoom**: use the status bar controls, the shortcuts below, `Ctrl/Cmd` + mouse wheel, or a trackpad pinch (stored under `mdviewer.zoom`).
- **Copy source**: switch to **Source** and click **Copy**.
- **Command line**:

  ```powershell
  # Windows (release build)
  .\src-tauri\target\release\markflow.exe C:\docs\notes.md

  # macOS / Linux
  ./src-tauri/target/release/markflow ~/docs/notes.md
  ```

  With the Windows GNU toolchain, the executable is under `src-tauri\target\x86_64-pc-windows-gnu\release\markflow.exe`.

The Open dialog accepts `.md`, `.markdown`, `.mdown`, `.mkd`, `.mkdn`, `.mdx`, and `.txt`. The installed Windows app registers `.md`, `.markdown`, `.mdown`, `.mkd`, and `.mkdn` associations.

### Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| `Ctrl/Cmd + O` | Open file |
| `Ctrl/Cmd + 1` | Preview view |
| `Ctrl/Cmd + 2` | Source view |
| `Ctrl/Cmd + Shift + O` | Show/hide table of contents |
| `Ctrl/Cmd + +` / `Ctrl/Cmd + -` | Zoom in / out |
| `Ctrl/Cmd + 0` | Reset zoom |
| `Ctrl/Cmd + Q` | Quit (native menu) |

## Markdown support

MarkFlow uses [`comrak`](https://crates.io/crates/comrak) with the following extensions enabled:

- tables, strikethrough, autolinks, task lists
- footnotes, superscript, description lists, multiline block quotes
- unique header IDs

Code fences are highlighted by [`syntect`](https://crates.io/crates/syntect) using CSS token classes only; the stylesheet maps those tokens to a monochrome palette. Fences without a recognized language fall back to plain monospaced text. Inline and block raw HTML is escaped rather than passed through.

## Design system

| Token | Hex | Purpose |
| --- | --- | --- |
| **Deep Black** | `#0D0D0D` | Canvas, window chrome, icon container |
| **Pure White** | `#FFFFFF` | Primary text, `Mark` wordmark, primary buttons |
| **Neutral Gray** | `#8E959E` | Secondary text, `Flow` wordmark, metadata, inactive states |
| **Muted Gray** | `#4A4F57` | Muted borders, dividers, subdued accents |
| **Body text** | `#E2E8F0` | Long-form Markdown prose |
| **Code text** | `#A0A5AE` | Code blocks and inline code |

The brand lockup pairs the squircle **M↓** app icon with **MarkFlow** (`Mark` bold white, `Flow` medium gray) and the tracked subtitle `MARKDOWN EDITOR & VIEWER`.

- No gradients, glows, colored highlights, or 3D/gloss effects.
- Dark theme is the default; light theme is a strict monochrome inverse.
- Source brand assets and the full guideline are in [`assets/`](assets/).
- Implementation details, type scale, and token classes are documented in [`docs/DESIGN.md`](docs/DESIGN.md).

## Project structure

```text
.
├── .github/
│   └── workflows/
│       └── release.yml              # Auto-build Windows NSIS + macOS updater artifacts and publish releases
├── assets/                          # Brand sources, guideline, icon master
│   ├── markflow-icon-source.png     # Original icon reference
│   ├── markflow-icon-master.png     # Masked squircle icon master
│   ├── markflow-logo-source.png     # Original logo lockup reference
│   └── markflow-style-guideline.md  # Authoritative visual identity rules
├── docs/
│   ├── ARCHITECTURE.md              # How the app works and where to extend it
│   ├── BUILDING.md                  # Build from source on Windows, macOS, Linux
│   ├── DESIGN.md                    # Design system implementation in CSS
│   └── RELEASING.md                 # Automated GitHub Releases (Windows NSIS + macOS + updater manifest)
├── src/                             # Vanilla HTML/CSS/JS frontend
│   ├── fonts/                       # Inter Variable + JetBrains Mono (OFL)
│   ├── app.js                       # UI state, file loading, source highlighting
│   ├── icon.png                     # Brand mark used in the UI
│   ├── index.html                   # App shell and empty state markup
│   └── styles.css                   # MarkFlow monochrome design system
├── src-tauri/                       # Rust / Tauri backend
│   ├── .cargo/config.toml.example   # Optional Windows GNU toolchain template
│   ├── capabilities/default.json    # Tauri v2 window and dialog permissions
│   ├── icons/                       # Generated Windows/UI icons
│   ├── src/
│   │   ├── lib.rs                   # Commands, menus, drag-and-drop, launch args
│   │   ├── main.rs                  # Binary entry point
│   │   └── markdown.rs              # Markdown -> HTML pipeline + unit tests
│   ├── build.rs
│   ├── Cargo.lock
│   ├── Cargo.toml
│   └── tauri.conf.json              # Product name, CSP, bundle, associations
├── .gitattributes
├── .gitignore
└── README.md
```

Build output such as `src-tauri/target/`, generated Tauri schemas, and machine-specific Cargo configuration are ignored by git.

## Windows installer and "Open with"

The Windows installer registers MarkFlow as an available handler for `.md`, `.markdown`, `.mdown`, `.mkd`, and `.mkdn`. After installing, right-click a Markdown file → **Open with** → **Choose another app** → **MarkFlow** → **Always**. The portable `markflow.exe` does not register associations by itself; reinstall the new installer after rebuilding so registry entries are refreshed.

## Status and limitations

- **Editing model (v0.1.x+)**: Markdown is the source of truth. Preview edits commit the enclosing top-level block's raw Markdown; Source edits the full document with a debounced live preview. Saves are explicit (no autosave).
- **Platform builds**: Windows and macOS release artifacts are built by CI (Windows NSIS updater installer + macOS universal DMG/app). The macOS app is unsigned/not notarized, so on first launch use right-click → **Open** (or remove quarantine). Linux is supported by the same Tauri v2 project and documented in the build guide.
- **File associations**: Verified for the Windows installer. Desktop packages for other platforms are generated by Tauri from the same bundle metadata where supported.
- **External links**: Link clicks attempt to open outside the viewer; availability depends on the desktop shell integration.
- **Known v1 limits**: No file watcher/auto-reload, no cross-block undo history, no front-matter field editor, and close/quit confirmation is Discard/Cancel (no Save action in that dialog).

## Credits

- [Tauri](https://tauri.app/) v2 desktop runtime
- [comrak](https://crates.io/crates/comrak) and [syntect](https://crates.io/crates/syntect) for Markdown parsing and syntax highlighting
- [Inter](https://rsms.me/inter/) and [JetBrains Mono](https://www.jetbrains.com/lp/mono/) via Fontsource — both under the SIL Open Font License 1.1
- [Inter Variable/JetBrains Mono font files](src/fonts/) are bundled locally for offline use

## License

No license has been selected for this project yet. If you plan to publish or distribute MarkFlow publicly, add a `LICENSE` file and update this section.
