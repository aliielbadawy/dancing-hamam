# Hamam for Intel Macs

A pixel art Cairo rooftop at sunset that replaces your wallpaper: a wooden pigeon tower (gheya), a flock of pigeons that perch, peck, take little flights and scatter from your cursor, a street cat, and formations flown on the beat of whatever music is playing.

This build is made for **Intel (x86_64) Macs**. It follows the original "Build your own Hamam" spec, with the Apple Silicon parts swapped out.

## What changed from the Apple Silicon version

| Original spec | Intel version | Why |
|---|---|---|
| Needs Apple Silicon (M1 or newer) | Any Intel Mac that runs **macOS 14.2 Sonoma or newer** (2018 and later MacBook Pro/Air, 2018 Mac mini, 2019 iMac, iMac Pro, 2019 Mac Pro) | Nothing in the app needs Apple Silicon. 14.2 is still needed to hear your music, because that is when macOS added system audio capture. |
| `@electron/packager` for `darwin arm64` | `--arch=x64` | Builds a native Intel binary, so nothing runs through Rosetta. |
| (not mentioned) | Stays on the integrated GPU (`force_low_power_gpu` and `NSSupportsAutomaticGraphicsSwitching`) | Intel MacBook Pros with two GPUs would otherwise wake the power-hungry discrete GPU just to draw a wallpaper. |
| Target under 4% CPU while dancing | Same frame-rate caps, but expect a bit more on older Intel chips | Intel chips use more power for the same work. The CPU log lets you check (tray menu, Open CPU log). |
| Node.js LTS | Node.js LTS, **macOS Installer (x64)** | Pick the Intel installer on nodejs.org. |

Everything else is the same: Electron with plain HTML, CSS and JavaScript, no frameworks, no build step, no native modules.

## Set it up (about 10 minutes)

1. Put this folder on your Desktop and name it `hamam` (so the path is `~/Desktop/hamam`). That folder is also where updates come from.
2. Open Terminal and run:

   ```bash
   cd ~/Desktop/hamam
   bash scripts/setup-intel-mac.sh
   ```

   It installs Electron, builds the Intel app, creates your "Hamam Apps" signing certificate once (macOS asks for your login password to trust it), signs the app, copies it to Applications and starts it.
3. Look for the pigeon in the menu bar. Play a song: macOS asks once for **Screen & System Audio Recording**. Allow it, then pick "I turned it on, restart Hamam" from the menu if it asks. macOS may also ask once whether Hamam can read your Desktop folder: say yes, that is how updates arrive.

If macOS blocks the app on first launch: right-click Hamam in Applications, Open, Open.

### Doing it step by step instead

```bash
npm install
npm run package        # builds dist/Hamam-darwin-x64/Hamam.app (x86_64)
bash scripts/make-cert.sh   # once: self-signed "Hamam Apps" code signing certificate
npm run sign           # codesign --force --deep --sign "Hamam Apps"
npm run install-app    # ditto into /Applications, keeps symlinks
```

To try it without packaging: `npm start` (music capture needs the packaged, signed app).

## Shipping an update

Edit the files in `~/Desktop/hamam`, bump `"version"` in `package.json`, and save. Within 5 minutes the app copies the `.js`, `.html`, `.json` and `.png` files into its own folder, checks them, and relaunches. The signed app itself never changes, so the music permission stays. If an update fails to start, the app falls back to the built-in version.

## Files

- `boot.js` loader that picks the built-in or updated code
- `main.js` main process: wallpaper window, tray menu, settings, music permission, watchdog, CPU log, updater
- `preload.js` bridge with allow-listed IPC channels
- `index.html` the rooftop page, `app.js` the page's frame loop and wiring
- `scene.js` the backdrop and rooftop, painted once
- `flock.js` pigeons, cat, seeds, feathers, laundry and the formations
- `music.js` system audio capture and beat detection
- `tools/make-icons.js` draws the pixel pigeon icons, `scripts/` setup, signing and install

## Testing checklist (on your Mac)

1. The rooftop replaces your wallpaper: under all windows and desktop icons, on every Space, no Dock icon.
2. Clicks on the desktop work normally, and pigeons scatter from a fast cursor.
3. The roof floor sits just above the Dock, and both rooftops look right.
4. Play a song: permission is asked once, the flock takes off within a second or two, flaps on the beat, and keeps flying until the song ends.
5. Run Demo flight and check every formation once.
6. Throw seeds, send them for a lap, let the cat out: each works and the birds land back on their perches.
7. Lock the screen for a minute: Activity Monitor shows near 0% CPU.
8. Bump the version in `~/Desktop/hamam` and confirm the app updates itself without asking for permission again.

Logs live in `~/Library/Application Support/Hamam/` (`cpu-log.txt`, `hamam-log.txt`).
