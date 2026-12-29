# Building MarkFlow from Source

This guide covers prerequisites, development runs, release bundles, and troubleshooting for **Windows**, **macOS**, and **Linux**.

MarkFlow is a Tauri v2 application: the backend is Rust (`src-tauri/`) and the frontend is static HTML/CSS/JS (`src/`) embedded into the binary. There is no JavaScript build step and no Node.js runtime dependency for the built app; Node.js is only needed if you choose to invoke the Tauri CLI through `npx`.

## Tested toolchain

| Component | Version used for the checked-in build |
| --- | --- |
| Rust | stable `1.100.1` (edition 2021) |
| Tauri CLI | `@tauri-apps/cli` `2.10.1` (`tauri-cli` 2.10.1) |
| Node.js (optional, for `npx`) | `24.19.0` |
| Built and verified on | Windows 11 x64 using the GNU toolchain (MSVC also supported) |

macOS and Linux use the same source and Tauri configuration. Build each bundle on its target operating system; see [Cross-platform builds](#cross-platform-builds) below.

## 1. Common prerequisites

1. **Rust stable** via [rustup](https://rustup.rs/):

   ```bash
   rustup default stable
   rustc --version
   cargo --version
   ```

2. **Platform C toolchain and WebView runtime** — see the OS section below.

3. **Tauri CLI v2** — choose one:
   - **Recommended, no global install** (requires Node.js 18+):

     ```bash
     npx --yes @tauri-apps/cli@2.10.1 --version
     ```

   - **Global Cargo install**:

     ```bash
     cargo install tauri-cli --version "^2" --locked
     cargo tauri --version
     ```

All commands in this guide are run from the **repository root** (the folder containing `README.md`, `src/`, and `src-tauri/`). If the CLI does not find the Tauri config automatically, pass `--config src-tauri/tauri.conf.json` to the build/dev command.

## 2. Windows

Windows builds can use either the **MSVC toolchain** (standard, recommended) or the **GNU/MinGW toolchain** (alternative).

### 2.1 MSVC toolchain (recommended)

**Prerequisites**

1. **Visual Studio Build Tools 2022** with the **Desktop development with C++** workload (MSVC compiler, Windows SDK, and linker). If you already have Visual Studio with C++ installed, that works too.
2. **WebView2 Runtime** — preinstalled on Windows 11 and most Windows 10 systems. If missing, install the [Evergreen WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/).
3. **WiX Toolset v3** for MSI packaging:
   - Download WiX v3 binaries (3.14.x) from the [WiX v3 releases](https://github.com/wixtoolset/wix3/releases) or install through your package manager.
   - Add the folder containing `candle.exe` and `light.exe` to `PATH` so the Tauri MSI bundler can find them. WiX v4/v5 use a different CLI and are not compatible with the v3 layout expected by Tauri's MSI bundler.
4. **Rust MSVC target** — standard on 64-bit Windows installs; verify with:

   ```powershell
   rustup show active-toolchain
   rustup target list --installed
   ```

   If `x86_64-pc-windows-msvc` is not installed:

   ```powershell
   rustup target add x86_64-pc-windows-msvc
   ```

**Development**

```powershell
npx --yes @tauri-apps/cli@2.10.1 dev
# or, with the global CLI:
cargo tauri dev
```

**Release build**

```powershell
npx --yes @tauri-apps/cli@2.10.1 build --bundles nsis
# or:
cargo tauri build --bundles msi
```

**Outputs (MSVC)**

- Installer: `src-tauri\target\release\bundle\nsis\MarkFlow_<version>_x64-setup.exe` (plus a `.exe.sig` updater signature when createUpdaterArtifacts is enabled)
- Portable executable: `src-tauri\target\release\markflow.exe`

> Use `--bundles msi` only if you need an MSI (requires WiX v3). The in-app updater flow is built around the NSIS bundle.

### 2.2 GNU / MinGW-w64 toolchain (alternative)

This repository's Windows development environment used WinLibs MinGW-w64 with the `x86_64-pc-windows-gnu` target. Use this path if you do not want to install MSVC Build Tools.

**Prerequisites**

1. **WinLibs MinGW-w64** (POSIX/UCRT or MSVCRT) or an MSYS2 MinGW-w64 toolchain. Add the `mingw64\bin` folder (the one containing `x86_64-w64-mingw32-gcc.exe` and `ar.exe`) to `PATH`, ideally before other `ar.exe` installations. Verify in PowerShell:

   ```powershell
   where.exe x86_64-w64-mingw32-gcc.exe
   where.exe ar.exe
   ```

2. **GNU Rust target**:

   ```powershell
   rustup target add x86_64-pc-windows-gnu
   ```

3. **Cargo target configuration** — copy the portable template to the ignored local config file:

   ```powershell
   Copy-Item src-tauri\.cargo\config.toml.example src-tauri\.cargo\config.toml
   ```

   The template uses `x86_64-w64-mingw32-gcc.exe` and `ar.exe` from `PATH` and sets `target = "x86_64-pc-windows-gnu"`. If the tools are not first on `PATH`, edit `src-tauri\.cargo\config.toml` to use absolute paths — see the comments inside the template. This local file is gitignored so every developer can point to their own toolchain.

4. **NSIS** — required for the default updater-compatible Windows build (--bundles nsis). WiX v3 is only needed for optional MSI builds.

**Release build**

```powershell
npx --yes @tauri-apps/cli@2.10.1 build --bundles nsis
# or:
cargo tauri build --bundles msi
```

**Outputs (GNU)**

Because the build target is explicit, artifacts land under the target-triple directory:

- Installer: `src-tauri\target\x86_64-pc-windows-gnu\release\bundle\nsis\MarkFlow_<version>_x64-setup.exe`
- Portable executable: `src-tauri\target\x86_64-pc-windows-gnu\release\markflow.exe`

**Known benign GNU warnings**

- `linker stderr: ... .rsrc merge failure: multiple non-default manifests` — emitted by GNU `ld` while merging Windows resources; the exe/installer is still produced correctly.
- `STATIC_VCRUNTIME is deprecated` — Tauri build-script notice; it does not affect the result.

To return to MSVC builds later, delete or rename the local `src-tauri\.cargo\config.toml` and run the MSVC commands in section 2.1.

### 2.3 Windows file associations

The Windows installer registers `.md`, `.markdown`, `.mdown`, `.mkd`, and `.mkdn` file associations under `MarkFlow.<ext>` ProgIDs. After installing, right-click a Markdown file → **Open with** → **Choose another app** → **MarkFlow** → **Always**. The portable `markflow.exe` does not register associations on its own. Reinstall the installer after changing branding/version so Windows refreshes the registry entries.

## 3. macOS

**Prerequisites**

1. **Xcode Command Line Tools** (provides the linker, SDK, and `make`):

   ```bash
   xcode-select --install
   ```

2. **Rust stable** via rustup:

   ```bash
   curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
   rustup default stable
   ```

3. No separate WebView installation is needed: macOS uses the system **WKWebView**. Tauri CLI via `npx` (Node 18+) or `cargo install tauri-cli --version "^2" --locked`.

**Development**

```bash
npx --yes @tauri-apps/cli@2.10.1 dev
```

**Release build**

```bash
# .app and .dmg for the current machine architecture
npx --yes @tauri-apps/cli@2.10.1 build

# Or choose formats explicitly
npx --yes @tauri-apps/cli@2.10.1 build --bundles app dmg
```

**Outputs**

- App bundle: `src-tauri/target/release/bundle/macos/MarkFlow.app`
- Disk image: `src-tauri/target/release/bundle/dmg/MarkFlow_<version>_<arch>.dmg`
  - `<arch>` is typically `aarch64` on Apple Silicon or `x64` on Intel.
- Raw executable: `src-tauri/target/release/markflow`

**Universal macOS binary**

To build one app for both Apple Silicon and Intel:

```bash
rustup target add x86_64-apple-darwin aarch64-apple-darwin
npx --yes @tauri-apps/cli@2.10.1 build --target universal-apple-darwin
```

Outputs are under `src-tauri/target/universal-apple-darwin/release/bundle/`.

**Signing and Gatekeeper**

Local builds are unsigned. macOS may block first launch; right-click the app → **Open**, or remove the quarantine attribute for a locally built app:

```bash
xattr -dr com.apple.quarantine /Applications/MarkFlow.app
```

For distribution outside your machine, sign and notarize with an Apple Developer ID as described in the [Tauri macOS signing guide](https://v2.tauri.app/distribute/sign/macos/).

## 4. Linux

Linux packages use **WebKitGTK 4.1** and GTK 3. Install the development packages for your distribution before building.

### Debian / Ubuntu

```bash
sudo apt update
sudo apt install -y \
  libwebkit2gtk-4.1-dev \
  build-essential \
  curl \
  wget \
  file \
  libxdo-dev \
  libssl-dev \
  libayatana-appindicator3-dev \
  librsvg2-dev
```

This covers Ubuntu 22.04+ / Debian 12+ where `webkit2gtk-4.1` is available. For AppImage bundling/running, you may also need `patchelf` and `libfuse2` on older distributions.

### Fedora

```bash
sudo dnf install -y \
  webkit2gtk4.1-devel \
  openssl-devel \
  curl \
  wget \
  file \
  libxdo-devel \
  libappindicator-gtk3-devel \
  librsvg2-devel
sudo dnf group install -y "c-development"
```

### Arch Linux

```bash
sudo pacman -Syu
sudo pacman -S --needed \
  webkit2gtk-4.1 \
  base-devel \
  curl \
  wget \
  file \
  openssl \
  appmenu-gtk-module \
  libappindicator-gtk3 \
  librsvg
```

### Build commands

```bash
# Development
npx --yes @tauri-apps/cli@2.10.1 dev

# Release: build the bundles configured for this platform
npx --yes @tauri-apps/cli@2.10.1 build

# Or pick formats explicitly (space or comma separated)
npx --yes @tauri-apps/cli@2.10.1 build --bundles deb appimage
npx --yes @tauri-apps/cli@2.10.1 build --bundles rpm   # on Fedora/RHEL etc.
```

**Outputs**

- Portable executable: `src-tauri/target/release/markflow`
- Debian package: `src-tauri/target/release/bundle/deb/MarkFlow_<version>_<arch>.deb`
- AppImage: `src-tauri/target/release/bundle/appimage/MarkFlow_<version>_<arch>.AppImage`
- RPM: `src-tauri/target/release/bundle/rpm/MarkFlow-<version>-1.<arch>.rpm`

Architecture names in file names vary (`amd64`, `x86_64`, `aarch64`). If the bundler reports missing AppImage tools, install `patchelf` / `file` and rerun.

## 5. Run, test, and inspect artifacts

### Development with a file path

You can open/drag a file from the UI, or test CLI path loading with a built binary:

```powershell
# Windows
.\src-tauri\target\release\markflow.exe C:\path\to\note.md
```

```bash
# macOS / Linux
./src-tauri/target/release/markflow /path/to/note.md
```

### Unit tests

Markdown rendering and escaping tests live in `src-tauri/src/markdown.rs`. Run them with Cargo from `src-tauri/`:

```bash
cd src-tauri
cargo test
```

Tests do not require a GUI or WebView. The test suite verifies basic Markdown rendering, raw-HTML escaping, and that code fences use syntax classes without inline colors.

### Clean builds

If you switch toolchains or see stale artifacts, clean the Rust build output and rebuild:

```bash
cd src-tauri
cargo clean
cd ..
npx --yes @tauri-apps/cli@2.10.1 build
```

### Manual smoke test

1. Launch the built executable (or installed app).
2. Confirm the MarkFlow empty state shows the icon, wordmark, and "Open a Markdown file".
3. Open a `.md` file with headings, a list, a table, a task list, and a fenced code block.
4. Toggle **Preview / Source**, then test **Copy** in Source view.
5. Toggle the theme button and restart the app to confirm the preference persists.
6. Launch with a file path argument and drag-drop a file onto the window.

## 6. Cross-platform builds

Tauri desktop bundles are tied to the host OS and its native WebView:

- **Windows** bundles (NSIS/MSI) → build on Windows.
- **macOS** bundles (`.app` / `.dmg`) → build on macOS.
- **Linux** bundles (`.deb` / `.AppImage` / `.rpm`) → build on Linux.

Cross-compiling desktop bundles from one OS to another is not supported reliably by Tauri. To build for all three without local hardware, use CI runners or virtual machines for each OS. A typical matrix is:

| Runner | Build command |
| --- | --- |
| `windows-latest` | Install Rust + NSIS, then `npx --yes @tauri-apps/cli@2.10.1 build --bundles nsis` (with updater signing secrets) |
| `macos-latest` | `npx --yes @tauri-apps/cli@2.10.1 build` |
| `ubuntu-22.04` | Install the Debian dependencies above, then `npx --yes @tauri-apps/cli@2.10.1 build --bundles deb appimage` |

The generated bundles are under `src-tauri/target/.../release/bundle/` as described in each OS section. Build artifacts (`src-tauri/target/`) are gitignored; attach them to a release rather than committing them.

## 7. Troubleshooting

| Symptom | Likely cause and fix |
| --- | --- |
| `error: linker 'link.exe' not found` on Windows | MSVC Build Tools are not installed or you are not in a developer environment. Install the **Desktop development with C++** workload, open a new terminal, or use the GNU toolchain in section 2.2. |
| `failed to run custom build command` mentioning `WebView2` on Windows | WebView2 Runtime or the Windows SDK/WebView2 loader is missing. Install the Evergreen WebView2 Runtime and Build Tools. |
| NSIS bundling fails | Install NSIS and ensure makensis is on PATH. |
| MSI bundling fails with `candle` / `light` not found | Install WiX Toolset v3 and ensure `candle.exe` and `light.exe` are on `PATH` (only needed for optional MSI builds). |
| GNU build warns `.rsrc merge failure: multiple non-default manifests` | Benign GNU `ld` warning in this setup; the exe/installer still completes. Check the exit code and output files. |
| GNU build warns `STATIC_VCRUNTIME is deprecated` | Benign Tauri build-script notice; no action required. |
| Cargo tries to build for `x86_64-pc-windows-gnu` unexpectedly, or fails linking on non-Windows | A machine-local `src-tauri/.cargo/config.toml` exists and forces the target. Delete/rename it (it is gitignored) or copy the template only on Windows GNU setups. |
| `WebKitGTK 4.1 not found` / `webkit2gtk-4.1` pkg-config error on Linux | Install the `webkit2gtk-4.1` development package for your distro. Confirm with `pkg-config --modversion webkit2gtk-4.1`. |
| AppImage bundling fails on Linux | Install `patchelf`, `file`, and (for running AppImages on older distros) `libfuse2`; rerun the build. |
| `markflow` / Tauri CLI version mismatch | Use the pinned `npx --yes @tauri-apps/cli@2.10.1`, or install `cargo install tauri-cli --version "^2" --locked` and keep `Cargo.lock` in sync. |
| macOS blocks an unsigned app with "cannot be opened" / "damaged" | Right-click → **Open**, or run `xattr -dr com.apple.quarantine MarkFlow.app` for a locally built app. For distribution, sign and notarize. |
| CLI says it cannot find Tauri config | Run the command from the repository root or pass `--config src-tauri/tauri.conf.json`. |
| Stale output or linker cache after switching toolchains | Run `cargo clean` in `src-tauri/` and rebuild. |

## 8. Repository hygiene

The repository `.gitignore` excludes:

- `src-tauri/target/` and `/target/` — all compiled output and bundles
- `src-tauri/gen/schemas/` — Tauri-generated schemas
- `src-tauri/.cargo/config.toml` — machine-specific toolchain paths
- `node_modules/`, `dist/`, logs, environment files, and OS/editor files

The portable GNU toolchain template at `src-tauri/.cargo/config.toml.example` **is** committed and documented above. `Cargo.lock` **is** committed so application builds are reproducible.
