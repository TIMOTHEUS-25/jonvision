# JonVision

A simple presenter for running D&D sessions. The laptop shows the controls; a second screen plugged in over HDMI shows the players' view, full screen.

## For Jon

### Installing

1. Open `JonVision-0.1.0-universal.dmg` and drag **JonVision** into **Applications**.
2. The first time you open it, macOS will say it can't check the developer. Go to **System Settings → Privacy & Security**, scroll down and click **Open Anyway**. You only do this once.
   - If macOS says the app is "damaged", open Terminal and run `xattr -cr /Applications/JonVision.app`, then open it again.
3. When asked, allow access to your Documents folder. Your library lives in `Documents/JonVision Library`.

### Running a session

- **Plug in the screen** with HDMI. JonVision finds it and uses it automatically. If it doesn't, set the screen to **Extend** (not Mirror) in System Settings → Displays.
- **Drag files into the window.** Pictures, videos and music are sorted into their tabs automatically. You can drop whole folders too.
- **Click a picture or video** to show it full screen on the players' screen. **Click music** to play it.
- **Sound** goes to the screen's own speakers when it has them. If you hear nothing, change **Sound** at the bottom right to your Mac's speakers.
- **Right-click** anything to rename it, use it as the **Standby Screen** (what players see when nothing is live), show it in Finder, or remove it.

| Key | What it does |
| --- | --- |
| Click | Show it on screen, or play it if it's music |
| **B** | Blackout: hide the screen instantly. Press again to bring it back |
| **Esc** | Clear the screen (shows the standby picture) |
| **Space** | Play/pause the video on screen, or the music if no video is showing |
| **← →** | Show the previous / next picture or video |
| **⌘1 ⌘2 ⌘3** | Present / Music / Notes |
| **⌘F** | Search |
| **⌘I** | Import files |

## For developers

```sh
npm install
npm run dev        # run with hot reload
npm run typecheck
npm run dist       # build dist/JonVision-<version>-universal.dmg (Intel + Apple silicon)
```

Built with Electron, React and TypeScript (electron-vite). Builds are ad-hoc signed, not notarized.

| Path | What's there |
| --- | --- |
| `src/main/index.ts` | App start-up, windows, IPC |
| `src/main/presentation.ts` | Finds the second screen, owns the output window |
| `src/main/library.ts` | Import, auto-sorting, HEIC/AIFF conversion, thumbnails, `library.json` |
| `src/main/protocol.ts` | `jv://media/…` file serving with range requests (video seeking) |
| `src/renderer/src/components/Stage.tsx` | What players see, used both for the output window and the live preview |
| `src/renderer/src/stores/` | Library, live screen, music, audio output and UI state |

**The library** is a normal folder (`Images/`, `Video/`, `Music/`, `.thumbs/`, `library.json`). Back it up by copying the folder. Set `JONVISION_LIBRARY=/some/path` to use a different one.

**Automated check:** this imports sample files, sends a picture and a video to the screen, tests Blackout, standby and music, saves screenshots, then quits. By default it uses a test window. Add `JV_SMOKE_EXTERNAL=1` to use the real second screen instead; it takes the screen over for about 20 seconds and checks the window covers it and that sound is routed to it.

```sh
npm run build
JONVISION_LIBRARY=/tmp/jv-lib JV_SMOKE=/tmp/jv-shots JV_SMOKE_IMPORT=/path/to/sample/media npx electron .
```

## Roadmap

- **Phase 1, done:** second-screen output, drag-and-drop library, one-click live, fades, Blackout/Clear, standby screen, video controls, music player, sound routed to the screen's speakers, splash screen and loading spinners.
- **Phase 2, organise:** nested folders, colour/name tags, ⌘K search, Recent and Favourites.
- **Phase 3, notes:** rich-text notes with images, saved in the app and exportable.
- **Phase 4, tie it together:** show/play buttons inside notes, text to screen, ambience layer, auto-duck, soundboard, YouTube player.
- **Phase 5, map tools:** zoom and pan the live view, fog of war.
