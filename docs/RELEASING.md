# Releasing MarkFlow

MarkFlow publishes release artifacts through GitHub Actions:

- **Windows NSIS installer** built on `windows-latest` with the MSVC Rust toolchain and NSIS (updater-compatible)
- **macOS DMG + updater bundle** built on `macos-latest` as a universal app (unsigned DMG; signed updater archive)
- **latest.json** updater manifest created from the signed builds and published to the GitHub Release

Workflow file: [`.github/workflows/release.yml`](../.github/workflows/release.yml)

## Triggers

| Trigger | Result |
| --- | --- |
| Push a tag matching `v*` (for example `v0.1.1`) | Builds both artifacts, uploads them as workflow artifacts, and creates or updates the GitHub Release for that tag |
| Manual run with `release_tag` set (for example `v0.1.0`) | Builds both artifacts and publishes them to the existing/new release for that tag |
| Manual run with `release_tag` empty | Builds both artifacts and uploads them as workflow artifacts only; no release is changed |

The publish job only runs when both platform builds succeed.

## What each job does

### Windows NSIS (`windows-nsis`)

1. Checks out the repository and installs Node.js 22.
2. Installs Rust stable with the `x86_64-pc-windows-msvc` target.
3. Installs NSIS.
4. Builds with updater signing env var set (`TAURI_SIGNING_PRIVATE_KEY`):
   ```bash
   npx --yes @tauri-apps/cli@2.10.1 build --bundles nsis --config src-tauri/tauri.conf.json
   ```
5. Uploads the NSIS installer and its `.sig` (the installer is also the updater payload).

### macOS DMG + updater (`macos-dmg`)

1. Checks out the repository and installs Node.js 22.
2. Installs Rust stable with both `aarch64-apple-darwin` and `x86_64-apple-darwin` targets.
3. Builds universal macOS bundles with updater signing env vars set:
   ```bash
   npx --yes @tauri-apps/cli@2.10.1 build \
     --target universal-apple-darwin \
     --bundles dmg,app \
     --config src-tauri/tauri.conf.json
   ```
4. Uploads the DMG and `.app.tar.gz` + `.sig`.

The macOS app is not Developer ID signed or notarized because no Apple certificate is configured. Do not pass `--no-sign`: it also skips the updater signature. The **Tauri updater signature** is separate and comes from `TAURI_SIGNING_PRIVATE_KEY`.

### Publish (`publish`)

1. Downloads both workflow artifacts into one `release-assets/` directory.
2. Uses [`softprops/action-gh-release`](https://github.com/softprops/action-gh-release) to create or update the release for:
   - `inputs.release_tag` for manual runs, or
   - `github.ref_name` for tag pushes.
3. Creates `latest.json` (in-app updater endpoint) from the signed assets, failing if one is missing or the tag does not match the app version.
4. Uploads installers, updater artifacts, and `latest.json`.

Required repository secrets for updater signing: `TAURI_SIGNING_PRIVATE_KEY` (a key without a password; for one with a password, also pass `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` in the workflow). The workflow uses the automatic `GITHUB_TOKEN` with `contents: write`.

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
     - `MarkFlow_<version>_x64-setup.exe` (NSIS installer)
     - `MarkFlow_<version>_x64-setup.exe.sig` (updater signature)
     - `MarkFlow.app.tar.gz` + `.sig` (macOS updater payload)
     - `latest.json` (updater manifest)
     - `MarkFlow_<version>_universal.dmg` (the exact architecture suffix is produced by Tauri)

5. **Verify the artifacts** (optional):

   ```powershell
   Get-FileHash .\MarkFlow_<version>_x64-setup.exe -Algorithm SHA256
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
- **macOS signing**: The default workflow produces an unsigned DMG. If you configure Apple signing/notarization, add the required secrets to the macOS build step.

## Manual release path (local)

If you need to build without CI, see [`BUILDING.md`](BUILDING.md):

```powershell
# Windows NSIS (updater-compatible)
npx --yes @tauri-apps/cli@2.10.1 build --bundles nsis
```

```bash
# macOS universal DMG (run on macOS)
npx --yes @tauri-apps/cli@2.10.1 build --target universal-apple-darwin --bundles dmg
```

Local Windows builds write under `src-tauri\target\release\bundle\nsis\` (MSVC/CI) or the GNU target equivalent. macOS universal output is under `src-tauri/target/universal-apple-darwin/release/bundle/`.
