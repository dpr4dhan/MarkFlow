# Releasing MarkFlow

MarkFlow uses GitHub Actions to build the Windows MSI automatically and attach it to a GitHub Release.

Workflow file: [`.github/workflows/release-windows.yml`](../.github/workflows/release-windows.yml)

## What the workflow does

The workflow runs on a clean `windows-latest` GitHub-hosted runner using the **MSVC** Rust toolchain (the machine-local GNU Cargo config is gitignored, so it is not present on CI).

1. Installs Node.js 22 for `npx` and Rust stable (`x86_64-pc-windows-msvc`).
2. Restores the Cargo cache.
3. Makes sure **WiX Toolset v3** (`candle.exe` / `light.exe`) is available; if the runner does not already provide it, downloads and extracts WiX 3.14.
4. Builds the MSI with the pinned Tauri CLI:
   ```bash
   npx --yes @tauri-apps/cli@2.10.1 build --bundles msi --config src-tauri/tauri.conf.json
   ```
5. Uploads `src-tauri/target/release/bundle/msi/*.msi` as the workflow artifact **MarkFlow-Windows-MSI**.
6. When triggered by a version tag (`v*`), creates a GitHub Release for that tag with the MSI attached and auto-generated release notes.

No repository secrets are required; the workflow uses the automatic `GITHUB_TOKEN` with `contents: write` permission declared in the YAML.

## Triggers

| Trigger | Result |
| --- | --- |
| Push a tag matching `v*` (for example `v0.1.0`) | Builds MSI, uploads workflow artifact, **creates a published GitHub Release** with the MSI |
| Manual run from the **Actions** tab | Builds MSI and uploads the workflow artifact only; no release is created |

## Release checklist

1. **Bump the version** in both files (they must match):
   - `src-tauri/tauri.conf.json` → `"version"`
   - `src-tauri/Cargo.toml` → `[package] version`

   Example for `0.1.0` → `0.1.1`:

   ```json
   "version": "0.1.1"
   ```

   ```toml
   version = "0.1.1"
   ```

   Run `cd src-tauri && cargo check` once so `Cargo.lock` records the same version, then commit all three files if the lockfile changed.

2. **Commit and push** to `main`:

   ```bash
   git add src-tauri/tauri.conf.json src-tauri/Cargo.toml src-tauri/Cargo.lock
   git commit -m "release: v0.1.1"
   git push origin main
   ```

3. **Create and push the tag:**

   ```bash
   git tag -a v0.1.1 -m "MarkFlow v0.1.1"
   git push origin v0.1.1
   ```

4. **Watch the workflow** in GitHub → **Actions** → **Release Windows MSI**.
   - Build logs show cargo compilation, MSI creation, artifact upload, and release creation.
   - The release appears at `https://github.com/<owner>/<repo>/releases` with an asset such as `MarkFlow_0.1.1_x64_en-US.msi`.

5. **Verify the downloaded MSI** (optional) on Windows:

   ```powershell
   Get-FileHash .\MarkFlow_0.1.1_x64_en-US.msi -Algorithm SHA256
   ```

   Install it to verify the app and the **Open with** file associations.

## Testing the workflow without releasing

Use **Actions → Release Windows MSI → Run workflow** on `main`.

- This runs the same build and artifact upload steps.
- Because `github.ref` is not a `refs/tags/v*` ref, the release step is skipped.
- Download the MSI from the run's **Artifacts** section (`MarkFlow-Windows-MSI`).

To exercise the release path without publishing a real release, push a test tag (for example `v0.1.0-test`) or temporarily add `draft: true` under the `Publish GitHub Release` step. Note that Tauri uses the version from `tauri.conf.json` for the MSI file name, not the tag name, so bump the version before a real release.

## Repository settings to check

- **Actions enabled**: Settings → Actions → General → Actions permissions must allow actions.
- **Workflow permissions**: The workflow requests `contents: write` in YAML. If an organization policy overrides token permissions, set Settings → Actions → General → Workflow permissions → **Read and write permissions**.
- **Tags**: The tag should match the version bumped in `tauri.conf.json`/`Cargo.toml` (for example tag `v0.1.1` ↔ version `0.1.1`), so the release name and installer filename stay consistent.

## Manual release path (local)

If you need to build the MSI on your own Windows machine without CI, follow [`BUILDING.md`](BUILDING.md#2-windows):

```powershell
npx --yes @tauri-apps/cli@2.10.1 build --bundles msi
```

With the GNU toolchain the output is `src-tauri\target\x86_64-pc-windows-gnu\release\bundle\msi\MarkFlow_<version>_x64_en-US.msi`; on CI (MSVC) it is `src-tauri\target\release\bundle\msi\MarkFlow_<version>_x64_en-US.msi`.
