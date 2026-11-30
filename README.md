# JonVision

A simple presenter for running D&D sessions. The laptop shows the controls; a second screen plugged in over HDMI shows the players' view, full screen.

## For Jon

### Installing

**Mac:** open `JonVision-0.5.0-mac.dmg` and drag **JonVision** into **Applications**.

- The first time you open it, macOS will say it can't check the developer: click **Done**. Go to **System Settings → Privacy & Security**, scroll down to **Security** and click **Open Anyway** next to JonVision, then **Open Anyway** again. Right-click → Open no longer works on recent macOS, and the button only appears for about an hour after you try to open the app. You only do this once.
- If macOS says the app is "damaged", open Terminal and run `xattr -cr /Applications/JonVision.app`, then open it again.
- When asked, allow access to your Documents folder. Your library lives in `Documents/JonVision Library`. If you clicked **Don't Allow**, turn on **Documents** for JonVision in **System Settings → Privacy & Security → Files & Folders**.

**Windows:** run `JonVision-Setup-0.5.0.exe`. It installs straight away (no admin needed) and adds JonVision to the Start menu and desktop.

- Windows may show "Windows protected your PC". Click **More info**, then **Run anyway**. You only do this once.
- Your library lives in `Documents\JonVision Library`.
- On Windows the shortcuts use **Ctrl** where this guide says **⌘**. HEIC photos and AIFF sounds need converting to JPG/PNG or MP3/WAV first (a Mac converts them automatically).

### Running a session

- **Plug in the screen** with HDMI. JonVision finds it and uses it automatically. If it doesn't, set the screen to **Extend** (not Mirror) in System Settings → Displays.
- **Drag files into the window.** Pictures, videos and music are sorted into their tabs automatically. You can drop whole folders too.
- **Click a picture or video** to show it full screen on the players' screen. **Click music** to play it.
- **Sound** goes to the screen's own speakers when it has them. If you hear nothing, change **Sound** at the bottom right to your Mac's speakers.
- **Right-click** anything to rename it, tag it, file it, use it as the **Standby Screen** (what players see when nothing is live; by default that's the JonVision holding slide), show it in Finder, or remove it.

### Notes

- **Notes tab (⌘3):** press **New** (or ⌘N) to start a note. It saves as you type.
- **Formatting:** text style (Title, Heading, Subheading), size, bold, italic, underline, strikethrough, colour, highlight, lists, checklists, quotes for read-aloud text, and dividers.
- **Pictures:** paste them, drag them in from Finder, or use the picture button. Drag a corner to resize.
- **Folders and tags** work the same as on the Present tab, so a "Session 4" folder can hold the map, the music and the prep notes. A folder's notes show as links at the top of it on the Present tab.
- **Save to your Mac:** **Export** saves a note as a PDF, Word document or web page, or prints it.
- **While a note is open,** the top bar shows what's on the players' screen, with Blackout and Clear buttons.

### Running the session from your notes

- **Show buttons:** in a note, press **From library** and pick a picture, video or track. It goes into the text as a button: click it during the session to show it on the players' screen or play it. It glows while it's live. (⌥↵ in the picker adds music as ambience.)
- **Text on screen:** select text in a note, or just click inside a read-aloud quote, and press **Show on screen**. It appears large over the holding slide, ready for the players to read.

### Music tab extras

- **Ambience:** a second sound that loops quietly under the music (rain, a busy tavern). Hover a track and press the cloud, or right-click → Play as Ambience.
- **Sound effects:** hover a track and press the lightning bolt to make it a pad. Keys **1–9** play the first nine pads from any tab.
- **Music dips under video:** while a video with sound plays, music and ambience turn down, then come back. Switch it off on the Music tab.
- **YouTube:** paste a video or playlist link. It plays in a small player in the corner that stays visible on every tab. YouTube sound plays through the Mac's default speakers.

### Organising

- **Folders:** press **+** next to Folders, or drop a folder from Finder (its subfolders come too). Drop files while a folder is open, or onto a folder in the sidebar, to put them there.
- **Drag** anything onto a folder or tag in the sidebar. Dragging out of a folder moves it; hold **⌥** to keep it in both.
- **Select several** with ⌘-click or ⇧-click, then drag them or right-click.
- **Tags:** press **+** next to Tags and pick a colour; a name is optional. Or right-click anything → Tags.
- **Favourites:** click the ☆ on any picture. **Recent** shows what you've shown or played lately.
- **Quick Find (⌘K):** type part of a name, tag or folder and press Enter to show it, play it or open it.

| Key | What it does |
| --- | --- |
| Click | Show it on screen, or play it if it's music |
| **B** | Blackout: hide the screen instantly. Press again to bring it back |
| **Esc** | Clear the screen (shows the standby picture) |
| **Space** | Play/pause the video on screen, or the music if no video is showing |
| **← →** | Show the previous / next picture or video |
| **⌘1 ⌘2 ⌘3** | Present / Music / Notes |
| **⌘N** | New note |
| **1–9** | Play sound-effect pads |
| **⌘K** | Quick Find: find anything and show it |
| **⌘F** | Search what's on screen in the library |
| **⌘-click / ⇧-click** | Select several items |
| **⌘A** | Select everything in view |
| **⇧⌘N** | New folder |
| **⌘I** | Import files |

## For developers

```sh
npm install
npm run dev        # run with hot reload
npm run typecheck
npm run dist       # build both installers into dist/
npm run dist:mac   # JonVision-<version>-mac.dmg (Intel + Apple silicon)
npm run dist:win   # JonVision-Setup-<version>.exe (Windows 64-bit)
```

Built with Electron, React and TypeScript (electron-vite). Mac builds are ad-hoc signed, not notarized; Windows builds are unsigned. Both build from a Mac.

| Path | What's there |
| --- | --- |
| `src/main/index.ts` | App start-up, windows, IPC |
| `src/main/presentation.ts` | Finds the second screen, owns the output window |
| `src/main/library.ts` | Import, auto-sorting, HEIC/AIFF conversion, thumbnails, `library.json` |
| `src/main/protocol.ts` | `jv://media/…` file serving with range requests (video seeking) |
| `src/renderer/src/components/Stage.tsx` | What players see, used both for the output window and the live preview |
| `src/main/contextMenus.ts` | Right-click menus for items, folders and tags |
| `src/renderer/src/components/Sidebar.tsx` | Library, folder tree and tags |
| `src/renderer/src/components/QuickFind.tsx` | ⌘K Quick Find |
| `src/renderer/src/components/NoteEditor.tsx` | The notes editor and its toolbar |
| `src/main/noteExport.ts` | Note export: PDF, Word, web page, print |
| `src/renderer/src/components/MediaCue.tsx` | Show buttons inside notes |
| `src/renderer/src/components/MusicExtras.tsx` | Ambience, sound effects, YouTube |
| `src/renderer/src/audioRouting.ts` | Sends every sound to the chosen speakers |
| `src/renderer/src/stores/` | Library, views, live screen, music, audio output and UI state |

**The library** is a normal folder (`Images/`, `Video/`, `Music/`, `.thumbs/`, `library.json`). Back it up by copying the folder. Set `JONVISION_LIBRARY=/some/path` to use a different one.

**Automated check:** this imports sample files, sends a picture and a video to the screen, tests Blackout, standby and music, then folders, tags, Favourites, Quick Find and drag-and-drop, then writes, saves and exports a note, then show buttons, text on screen, sound effects, ambience and YouTube, saves screenshots, then quits. By default it uses a test window. Add `JV_SMOKE_EXTERNAL=1` to use the real second screen instead; it takes the screen over for about 20 seconds and checks the window covers it and that sound is routed to it.

```sh
npm run build
JONVISION_LIBRARY=/tmp/jv-lib JV_SMOKE=/tmp/jv-shots JV_SMOKE_IMPORT=/path/to/sample/media npx electron .
```

## Roadmap

- **Phase 1, done:** second-screen output, drag-and-drop library, one-click live, fades, Blackout/Clear, standby screen, video controls, music player, sound routed to the screen's speakers, splash screen and loading spinners.
- **Phase 2, done:** nested folders (Finder folders kept as folders), colour/name tags, Favourites, Recent, ⌘K Quick Find, multi-select and drag-and-drop.
- **Phase 3, done:** notes with formatting, checklists and pictures; autosave; same folders and tags as the library; export to PDF, Word and web page, and print.
- **Phase 4, done:** show buttons inside notes, text on screen, ambience, music dipping under video sound, sound-effect pads, YouTube player.
