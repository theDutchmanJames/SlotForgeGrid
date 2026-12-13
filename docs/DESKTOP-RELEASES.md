# Native desktop builds

SlotForge Grid has no published download yet. The workflows below are ready for when it gets one; until then, build it from the source ([the source guide](BUILDING-FROM-SOURCE.md)).

## Desktop builds

The **Desktop builds** GitHub Actions workflow builds on Windows, macOS and Ubuntu. Each job uses `npm ci`, runs the regression suite, creates packages and loads the packaged `app.asar` code using the installed Electron runtime in an isolated profile. Linux uses a virtual display for this smoke test. This verifies packaged application code, renderer assets and the widget/Paddock UI. It does not launch the installer, mounted DMG or AppImage, test operating-system installation prompts, or certify a physical oXigen dongle or Carrera Control Unit. A universal Mac package is created, but the smoke test runs only on the runner's native architecture.

| Platform | Downloads |
| --- | --- |
| Windows x64 | `SlotForgeGrid-x.y.z-Portable-x64.exe` and `SlotForgeGrid-x.y.z-Setup-x64.exe` |
| macOS, Intel and Apple Silicon | Universal DMG and ZIP (`SlotForgeGrid-x.y.z-mac-universal`) |
| Linux x64 | AppImage and Debian package (`SlotForgeGrid-x.y.z-linux-…`) |

Publishing a release starts the workflow for that exact tag. The version in `package.json` must match the tag. Only after every platform passes does the publication job add missing files to the existing release. Existing downloads are retained; the workflow never moves tags or replaces binaries. `SHA256SUMS-desktop.txt` lists the six published desktop files, including files already supplied by a local Windows build. A separately supplied source ZIP and its existing checksum file are left intact.

For a test build, go to **Actions → Desktop builds → Run workflow**, choose a branch and leave the release tag blank. Downloads appear under the completed run's **Artifacts** for 14 days. To fill missing assets on an existing release, enter its tag (for example `v1.0.0`) and enable **Add missing downloads**. Do not use this to overwrite a released binary: publish a new version, or perform an explicitly reviewed release refresh first. Immutable releases cannot have downloads added this way.

The build jobs have read-only repository access; only the final publication job can upload release assets. No personal token is required. Release events created using another workflow's `GITHUB_TOKEN` do not trigger another workflow automatically; use manual dispatch in that case.

For a release assembled from a successful manual build before publication, the
release body can contain `<!-- desktop-downloads-verified -->` after the downloads
and checksums have been verified. The published event then skips rebuilding those
assets. Never add this marker before verification. Failed optional Mac builds are
omitted explicitly; they do not justify publishing unverified Mac downloads.

## Intel-only Mac release

The manual **Intel Mac release** workflow builds an existing release tag on `macos-15-intel`, with x64-only DMG/ZIP targets. It runs regressions, verifies the binary contains only `x86_64`, checks the ad-hoc signature and smoke-tests the packaged code before publishing. Names include `mac-x64`; `SHA256SUMS-mac-x64.txt` covers these two packages. It neither moves the tag nor changes the release's application source. An Intel-only package is not advertised as native Apple Silicon support.

## Signing and hardware

The Mac app uses an ad-hoc signature so its universal binary has a valid local signature. It is **not Apple Developer ID signed or notarized**; macOS may require approval in System Settings → Privacy & Security. Do not describe it as notarized. Windows downloads are also unsigned. Developer certificates and notarization can be added later.

The oXigen dongle and the Carrera Control Unit's PC-Unit cable are USB serial devices; the Carrera AppConnect uses Bluetooth LE. They depend on the operating system's drivers and on serial or Bluetooth access for the app. A successful build and smoke test do not certify a physical device on that OS: [the race-night hardware tests](RACE-NIGHT-HARDWARE-TESTS.md) do. Linux AppImage support also depends on the distribution's AppImage/FUSE support; Debian/Ubuntu users can choose the `.deb` instead.
