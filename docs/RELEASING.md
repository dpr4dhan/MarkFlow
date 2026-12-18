# Releasing MarkFlow

MarkFlow publishes release artifacts through GitHub Actions:

- **Windows MSI** built on `windows-latest` with the MSVC Rust toolchain and WiX Toolset v3
- **macOS DMG** built on `macos-latest` as a universal app for Apple Silicon and Intel, then packaged as an unsigned DMG

Workflow file: [`.github/workflows/release.yml`](../.github/workflows/release.yml)

## Triggers

| Trigger | Result |
| --- | --- |
| Push a tag matching `v*` (for example `v0.1.1`) | Builds both artifacts, uploads them as workflow artifacts, and creates or updates the GitHub Release for that tag |
| Manual run with `release_tag` set (for example `v0.1.0`) | Builds both artifacts and publishes them to the existing/new release for that tag |
| Manual run with `release_tag` empty | Builds both artifacts and uploads them as workflow artifacts only; no release is changed |

The publish job only runs when both platform builds succeed.

## What each job does

### Windows MSI (`windows-msi`)

1. Checks out the repository and installs Node.js 22.
2. Installs Rust stable with the `x86_64-pc-windows-msvc` target.
3. Ensures WiX Toolset v3 (`candle.exe` / `light.exe`) is available. If the runner does not already provide it, the workflow downloads WiX 3.14 and adds it to `PATH`.
4. Runs:
   ```bash
   npx --yes @tauri-apps/cli@2.10.1 build --bundles msi --config src-tauri/tauri.conf.json
   ```
5. Uploads the MSI as the `MarkFlow-Windows-MSI` workflow artifact.

### macOS DMG (`macos-dmg`)

1. Checks out the repository and installs Node.js 22.
2. Installs Rust stable with both `aarch64-apple-darwin` and `x86_64-apple-darwin` targets.
3. Builds a universal macOS app and DMG:
   ```bash
   npx --yes @tauri-apps/cli@2.10.1 build \
     --target universal-apple-darwin \
     --bundles dmg \
     --config src-tauri/tauri.conf.json \
     --no-sign
   ```
4. Uploads the DMG as the `MarkFlow-macOS-DMG` workflow artifact.

`--no-sign` keeps the macOS build reproducible on a runner without an Apple Developer certificate. The resulting DMG is **unsigned and not notarized**; users must right-click the app and choose **Open**, or remove the quarantine attribute. For signed/notarized distribution, remove `--no-sign`, configure Apple signing/notarization secrets and environment variables, and update this workflow and the macOS section of [`BUILDING.md`](BUILDING.md#3-macos).

### Publish (`publish`)

1. Downloads both workflow artifacts into one `release-assets/` directory.
2. Uses [`softprops/action-gh-release`](https://github.com/softprops/action-gh-release) to create or update the release for:
   - `inputs.release_tag` for manual runs, or
   - `github.ref_name` for tag pushes.
3. Uploads the Windows MSI and macOS DMG, overwriting existing assets with the same names.

No repository secrets are required for unsigned builds; the workflow uses the automatic `GITHUB_TOKEN` with `contents: write` permission declared in the YAML.

## Release checklist (new version)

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

   Run `cd src-tauri && cargo check` so `Cargo.lock` records the same version, then commit all three files if the lockfile changed.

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

4. **Watch the workflow** in GitHub → **Actions** → **Release MarkFlow**.
   - The publish job appears after both build jobs succeed.
   - Release page: `https://github.com/<owner>/<repo>/releases`.
   - Expected assets:
     - `MarkFlow_<version>_x64_en-US.msi`
     - `MarkFlow_<version>_universal.dmg` (the exact architecture suffix is produced by Tauri)

5. **Verify the artifacts** (optional):

   ```powershell
   Get-FileHash .\MarkFlow_<version>_x64_en-US.msi -Algorithm SHA256
   ```

   ```bash
   shasum -a 256 MarkFlow_<version>_universal.dmg
   ```

## Backfilling an existing release

If a release was published before one of the platforms was added, run the workflow manually with the existing tag:

- **GitHub UI**: Actions → **Release MarkFlow** → **Run workflow** → set `release_tag` to the existing tag (for example `v0.1.0`) → **Run workflow**.
- **GitHub CLI**:

  ```bash
  gh workflow run release.yml -f release_tag=v0.1.0
  ```

The manual run builds from the selected branch (normally `main`), not necessarily from the tag commit. Use this for workflow/asset backfills where the app version still matches the tag. For normal releases, push a tag so the build is tied to the tag event.

## Testing without releasing

Use **Actions → Release MarkFlow → Run workflow** with `release_tag` left empty.

- Both platform builds run and upload artifacts.
- The publish job is skipped.
- Download the MSI/DMG from the run's **Artifacts** section.

## Repository settings to check

- **Actions enabled**: Settings → Actions → General → Actions permissions must allow actions.
- **Workflow permissions**: The workflow requests `contents: write` in YAML. If an organization policy overrides token permissions, set Settings → Actions → General → Workflow permissions → **Read and write permissions**.
- **Tags**: The tag should match the version in `tauri.conf.json` / `Cargo.toml` (for example tag `v0.1.1` ↔ version `0.1.1`) so the release and installer filenames stay consistent.
- **macOS signing**: The default workflow produces an unsigned DMG. If you configure Apple signing/notarization, add the required secrets and remove `--no-sign` from the macOS build step.

## Manual release path (local)

If you need to build without CI, see [`BUILDING.md`](BUILDING.md):

```powershell
# Windows MSI
npx --yes @tauri-apps/cli@2.10.1 build --bundles msi
```

```bash
# macOS universal DMG (run on macOS)
npx --yes @tauri-apps/cli@2.10.1 build --target universal-apple-darwin --bundles dmg
```

Local Windows GNU builds write to `src-tauri\target\x86_64-pc-windows-gnu\release\bundle\msi\`; local MSVC builds and CI write to `src-tauri\target\release\bundle\msi\`. macOS universal output is under `src-tauri/target/universal-apple-darwin/release/bundle/dmg/`.
