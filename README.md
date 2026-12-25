# Hackmera

[Camera app, film simulations and installer](https://charmera.jakub.computer) · [Ko-fi](https://ko-fi.com/G2G4104TZU)

Hackmera extends the Kodak Charmera’s factory menus and photo processing. Open the app in desktop Chromium or Google Chrome. Connect a camera or choose **Skip for now** to edit film simulations locally. The app processes camera files in your browser. Photos and local firmware files are never uploaded.

**New in 0.2.3.** Gallery now has a timeline and the camera’s Date & Time menu has a scrollbar. Read the [test checklist](TESTING.md) to try both. The gallery works with existing photos. On an existing Hackmera installation, sync the new card module and restart to get the scrollbar.

**New v008 defaults.** Detail 960 is on for Normal and film simulations. RAW saving is off. To opt into DNG files, turn on **RAW + JPG**. The two settings are independent. Existing saved choices take priority.

**Experimental hardware support.** On one early camera we verified USB-C installation of the v008 loader, recovery to the public v008 firmware, switching simulations, five RAW + JPEG pairs and five JPEG-only captures. On 0.2.2, two consecutive high-detail shots used a 960 × 720 source, saved 1440 × 1080 JPEGs with their simulation records and left the RAW folder unchanged. The card capacity matched the host’s measurement. The later camera family still needs hardware testing.

## Compatibility

| Factory reference | Sensor family | Status |
| --- | --- | --- |
| [v008_test](https://github.com/the-dumping-grounds/charmera-firmware-v008_test) | SP140A | Extension and experimental RAW + JPEG |
| [v012](https://github.com/the-dumping-grounds/charmera-firmware-v012) | OV9732 | Simulation only. Standard JPEG, film simulations and controls. RAW, extra detail and the USB shot disabled |
| [v006](https://github.com/the-dumping-grounds/charmera-firmware-v006) | SP140A | Recognised as a file. No exact patch for this build |

Use an original, unedited JPEG for a sensor family hint. A positive match cannot distinguish the two early builds. Missing metadata, a logo, a USB name or the printed firmware version cannot establish that the camera uses the later sensor. Stop if uncertain. Opening a known reference confirms the file you selected, not the contents of the camera.

## Installation and recovery

1. **Identify the camera.** Insert a microSD card and connect by USB-C. Choose the top folder of its drive, one level above DCIM. With no installation record, the app checks one JPEG locally. Confirm that the photo came from this camera running its factory software. The wrong sensor driver can freeze Photo or Video. Choose a different original JPEG if needed. Only select a sensor manually if you have identified it independently.
2. **Download the Kodak firmware to hack it.** Hackmera needs a clean base to build both the installer and the recovery ZIP. A personal chip backup is optional. Choose **Get v008 from GitHub** or **Get v012 from GitHub** as appropriate, or open a matching local .bin. Only the download button requests the public file from GitHub. It uses a fixed revision and checks the full file by SHA-256 (a file fingerprint). Both paths check the program separately. Camera files stay on your computer. Never copy a raw firmware download to the card. A 2 MiB image can overwrite the start of the chip.
3. **Save a way back.** Back up all media including internal photos. Fully charge the camera. Save the recovery ZIP on your computer. It restores the selected public Kodak build, resets settings and replaces special-edition artwork. A complete copy of your own chip is the only way to preserve your exact original image.
4. **Transfer the installer.** Use a backed-up FAT32 card with a DCIM folder and no previous Hackmera files or JH_ updates. The app builds everything locally.
   - Over USB-C with direct access, select the camera drive and allow Chromium to copy the files. With read-only access, choose **Download inactive ZIP**, extract it on your computer and copy the contents next to DCIM. Keep at least one photo in DCIM so the read-only picker can see it.
   - For both USB-C options, keep the name HMXFER.DAT so an incomplete transfer cannot start an update. Eject safely, disconnect and reconnect, then verify the saved files in the app. If you have to close the tab, repeat the checks with the same settings and choose **Verify again**.
   - With a microSD reader, use the separate reader option. Extract the installation ZIP and copy its contents to the top of the card. The update is already active. Eject and reinsert the card in the reader to verify the copy before putting it into the camera.
5. **Start the update.** For USB-C, only after verification, rename HMXFER.DAT to the exact name shown. The top folder must contain exactly one JH_ update, HACK.BIN and HACKMERA.DAT. HMINTRO.DAT is optional. Eject safely and unplug. With the card inside, power on and leave the camera untouched through 100%. Hold Power for about two seconds to turn off and restart. Reconnect and use **Check installation**. Once startup is confirmed, remove the installation JH_ file. Keep the module and settings on the card.

### Going back to Kodak software

Starting without the card skips the extension for that session. The small loader stays in internal memory and replaces the normal update check. Use only a trusted card, since the loader executes HACK.BIN.

For full removal, back up media, charge completely and use the matching recovery ZIP. A separate FAT32 card keeps your working card intact. If reusing a card, back it up and remove old Hackmera files and updates first. Extract the recovery ZIP on your computer. Copy its HACK.BIN and its single JH_ update to the top of the card. Verify both copies before starting. Over USB-C, keep the update under the temporary name HMXFER.DAT until it survives a safe eject, reconnect and comparison. Restore its exact name from the ZIP before ejecting again.

Repeat the startup sequence in step 5. Once the original menu is back, remove both recovery files. Clear previous Hackmera software, preferences and startup logs from any card you reuse. Preserve DCIM, RAW and HMETA. A recovery ZIP requires a camera that can still reach its updater. A failed flash may require hardware repair.

## Controls

- Open **Date & Time** and use the arrows to go past **Set Date**. Press the shutter to change and save each camera setting. Format remains last. The shortcut is **hold Up in Photo**. In the shortcut, tap Play for the next row, use the arrows to change values and press the shutter to save.
- Choose Menu, Photo or Video at startup. Set sound switches, RAW, detail and filter memory. Power-on audio is switchable only if the installer deferred it until card loading. The startup picture and replacement sounds require a new installation. A short animation can live on the card.
- In Photo, cycle through enabled original filters and up to 16 film simulations with the arrows. Their 16 × 16 icons share the factory filter position. Hold Play for Auto, On or Off flash. A lightning bolt with A means Auto, a plain bolt means On and a crossed bolt means Off. Short Play opens the gallery. The stock video mode is retained. Continuous video lighting is disabled pending thermal and power testing.

## Connecting after installation

Turn on the camera with the card inside, wait for the menu and plug in USB-C. With the drive open, you can browse photos, read settings and review the simulations on the camera. **Sync to card → Write and verify** applies your selection, camera preferences, optional animation and card module. Eject safely before unplugging. Restart the camera to use the new settings. Reconnecting alone never writes to the card.

With direct folder access, choose **Card → Remember this card** to let Chromium reconnect to a previously verified installation. While the app is visible it checks the saved folder for a matching startup record. The browser may ask for permission again. Use **Disconnect and forget card** to clear the saved connection.

On Linux, **Connect camera** opens a read-only folder selection by default. Chrome blocks direct access to drives under `/run` and may say the folder contains system files. Choose the top folder of the camera drive. Chrome calls this “Upload” but the files stay on your computer. Re-select the folder to refresh it. For an existing installation, use **Sync to card → Download card files**, extract the ZIP, copy its contents next to DCIM and safely eject. Reconnect and choose **Verify copied files**. If your drive supports writing, **Try direct access instead** enables the direct workflow.

## Gallery and settings

**Connect** opens a folder picker. Choose the root of the card. The app checks the latest successful startup in HACKLOG.TXT, the card module and the checked configuration. The build label identifies the intended sensor family. A card moved to another camera can still contain the previous camera’s records. If there are no installation markers, the app checks the first 1,424 bytes of one JPEG and asks whether it was taken on factory firmware.

**Gallery** has JPEG and RAW tabs. Choose **Timeline** to group pictures by the date recorded by the camera. Choose a day or reverse the order. The app reads the date from the photo header, using the matching JPEG for Hackmera RAW files. It keeps the original clock time and puts missing or invalid dates under **Date unknown**. Search for a filename or photo number. Navigate with the arrows, zoom, drag, switch between paired files, download an original or open it in the editor. Matching DNG metadata can identify older images. New captures can also store a small record under HMETA for JPEG-only shooting. The app checks its checksum and JPEG length. A filename alone cannot identify a filter. Some EXIF values come from the factory encoder and can be placeholders. The camera clock can reset.

**Camera** loads preferences from the newest intact HMST0.DAT or HMST1.DAT that matches HACKMERA.DAT. Reconnecting keeps local edits and reads the remaining values from the camera. Choose **Reload settings** to discard those edits. A changed configuration carries forward the selected simulation and starts a new preference history.

The app labels the most recent recorded battery sample with its photo. It estimates free space using visible files and the capacity recorded at startup or entered through **Card**. Remaining shots are always estimates based on recent JPEG sizes and the RAW setting.

## Film simulations

**On camera → Manage** exports any single stored simulation as a PNG or removes a selection. You can undo removal marks before applying them. This path changes only HACKMERA.DAT, preserving other simulations and the most recent saved camera preferences. Removing the active simulation selects Normal. With read-only access, download the revised file, replace the copy on the drive and verify it by reselecting the card. The browser library is retained. A verified removal disables automatic inclusion of matching local copies. **Sync to card** separately lets you review additions, replacements and removals together with the other settings.

Try-X 400 is the single example. Use the eye button for inclusion in sync and the pixel editor for artwork. **Export this simulation** saves only the current simulation, including its icon and adjustments, in one PNG. Drop the PNG back into the editor to reload it. The original filter switches appear once the app reads a verified Hackmera card. Hold Space to compare.

Use the curved arrow beside a value to reset that setting alone, or double-click its label. Each of the 55 sliders returns to zero and grain size returns to Fine. **Reset all** sets every adjustment to neutral. **Undo** and **Redo** work for either kind of reset. In the icon editor, the preview shows the name as it fits on the camera. You can undo a brush stroke, icon import or clear, and use the arrow keys with Space and Delete to draw.

**Sync to card** shows what will be added, kept, updated or removed. Review this list before saving. To preserve the camera’s other simulations and settings, connect its card first. **Prepare card files manually** replaces those settings and simulations without reading the card. Only use this option when you already know which Hackmera version is installed.

Basic and Advanced offer 56 adjustments including tone curves, channel balance, split toning, colour mixing in eight ranges, texture, edge softness, sharpening and noise reduction. Exposure changes the development in thirds of a stop. A negative sharpening value softens edges. Noise reduction smooths fine texture and mild colour speckle before grain is added.

The grain process uses a fine noise component and spatially correlated clusters with a stable pattern per source image. Coarseness changes how neighbouring samples relate. Intensity tapers near black and white. The filter keeps just one row of running values, or 1,920 bytes at the maximum development width. Normal uses no added grain.

## RAW and preview

Starting with 0.2.2 on v008, **Detail** selects the source resolution and **RAW + JPG** controls whether the camera writes a DNG. The output stays 4:3 at 1440 × 1080. The gallery shows the actual JPEG source size when a capture record is available.

The high-detail JPEG needs the same raw sensor frame as the DNG, even with DNG saving disabled. The SP140A capture code and memory locations have been tested on v008. The OV9732 sensor in v012 uses a different capture process. Adapting and verifying that process is still open.

| Detail | RAW + JPG | Normal and film simulations |
| --- | --- | --- |
| 960 | Off (default) | Develop the centre 960 × 720 crop in memory, save the JPEG and release the sensor frame. |
| 960 | On | Develop the same crop and keep the full sensor frame as a DNG. |
| 800 | Off | Use the factory 800 × 600 image for faster JPEG-only shooting. |
| 800 | On | Develop at 800 × 600 and keep the full sensor frame as a DNG. |

Original filters and frames use an 800 × 600 source. Some original effects are approximated when RAW saving is on. The 960 route needs an extra block of contiguous memory. If it is unavailable the camera falls back to 800. The v012 module uses the factory JPEG path.

Each DNG keeps the full 1280 × 720 plane of 10-bit sensor values and suggests a 960 × 720 centre crop. When both files are saved, the DNG and JPEG come from the same exposure. The factory capture task still runs for filenames and gallery bookkeeping. Its later image is replaced before JPEG compression. A failed operation may leave an incomplete pair. Check DCIM and RAW before deleting either file.

**USB** in the Photo shortcut’s RAW + JPG row arms a single tethered exposure. Set it before connecting. Save, connect with the card inside and take a photo within 90 seconds. Hackmera delays the normal USB disk handoff until saving finishes. Choose **Film simulations → Camera → Latest RAW from card**. This path is experimental and needs a real cable test. For a normal capture, choose ON and connect after saving. The cardless webcam is an approximate processed video preview. There is no continuous RAW stream.

A Hackmera DNG can carry its development width, simulation name and all 56 adjustments in the TIFF ImageDescription field. Choose **Use recipe** to recover the settings even when a simulation was later changed or deleted. The gallery retains the original grain process for earlier 16-control DNGs. Importing those settings into the editor uses the new grain process. Names on the camera are abbreviated. Export a PNG to retain the full name and icon.

The editor reads compatible, single-strip Charmera DNGs, R10, RF16 and ordinary reference pictures. RAW processing uses the same C code in the browser and camera for custom film simulations. Final JPEG compression, display scaling and device colour can differ. The small LCD uses a faster approximation. With a RAW open, use the size selector beneath the preview to compare both sizes on that single exposure. “As shot” marks the recorded setting. Changing the preview leaves the camera preference alone.

### Measured capture times

Two JPEG-only shots per setting on one v008 camera with After Dark and automatic flash. The times end at JPEG completion, before writing the separate settings record and flushing the card.

| Module | JPEG source | First shot | Second shot |
| --- | --- | --- | --- |
| 0.2.1 | 800 × 600 | 0.98 s | 1.00 s |
| 0.2.2 | 960 × 720 | 1.80 s | 1.79 s |

High detail added about 0.81 s on average in this small test. Lighting, subject, card speed and software version can affect timing. Choose 800 with RAW off when quick successive shots matter more.

In a separate RAW + JPEG test with the same simulation, RAW development took 1.07 s at 800 and 0.48 s at 960. Elapsed time from shutter through DNG save was 2.97 s and 3.84 s respectively. These are individual shots. The 960 route skips a resizing step during development and processes 44% more pixels when applying a simulation.

From 0.2.1, RAWPAIR.TXT separates preparation, development, simulation, JPEG plus capture record, and DNG verification and save. Its total excludes writing the log and the final storage flush. JPEG-only shots leave this log and existing DNGs untouched. The JPEG viewer’s **Shutter to JPEG** measures through the camera’s JPEG completion callback, before the separate settings record and DNG write. Older records omit this time.

## Development

Use Node.js 22.12 or newer. The site includes compiled extension modules and a WebAssembly build of the shared image code. It contains no vendor firmware.

```sh
npm ci
npm run dev
npm test
npm run build
npx playwright install chromium firefox
npm run test:browser
npm run test:editor
npm run test:timeline
npm run test:card
node tests/browser-support.mjs
node tests/direct-browser.mjs
node tests/browser-support.mjs
```

To rebuild the camera files, use Python 3 and the Arm GNU embedded toolchain (tested with GCC 12.2 and binutils 2.40). For the browser engine, use Zig with its C frontend or Clang with a wasm32 linker.

```sh
npm run firmware
bash tools/wasm.sh
```

Optional instruction-level tests require Python Unicorn 2.1.4 and local checkouts of the two supported reference repositories under .research/repos using their names from the table. The flash model additionally uses the [EX RAW+ updater emulator](https://github.com/Jcscape/charmera-ex-raw-plus/tree/74d0c3e6d0557e41f9b9530e6130e9a59f4300b6) under .research/repos/charmera-ex-raw-plus. Review external code before running it.

```sh
npm run firmware
python3 tests/card_flush.py
python3 tests/camera.py --flash-model
python3 tests/parity.py
python3 tests/jpeg_only.py
python3 tests/detail.py
python3 tests/configuration.py
node tests/pack-local.mjs
node tests/staged-install.mjs
node tests/linux-install.mjs
node tests/install-browser.mjs
python3 tests/detail.py --direct
```

These tests exercise the real compiled ARM extension, firmware routines and browser engine. A simulator supplies storage, sensor data, display buffers and timing. It checks fallback, keys, settings, flash decisions, a complete DNG strip, cable detection, install and recovery. Synthetic test pixels have no optical or colour calibration significance.

The last test builds a temporary simulator-only variant. On v008, the task at 0x6df60 normally sets a second capture request through 0x6c204 after the native JPEG setup. For an eligible RAW frame the experiment enters frame completion directly. It counts calls to the request routine, compares the entire scaler input against the browser and checks that JPEG-only mode still requests its sensor frame. The distributed card modules exclude this experiment. Real sensor timing, interrupts and gallery completion still require physical validation.

## Credits and licensing

Original Hackmera work is [0BSD](LICENSE). The loader, SDK, parts of the build tools, RAW request sequence and supporting code derive from [Charmera EX RAW+](https://github.com/Jcscape/charmera-ex-raw-plus/tree/74d0c3e6d0557e41f9b9530e6130e9a59f4300b6), [Charmera EX](https://github.com/99z/charmera-ex) and [Charmera Film Mods](https://github.com/Hyperlite-Media/charmera-film-mods). Their MIT and 0BSD terms are preserved in [firmware/NOTICE](firmware/NOTICE). Thanks to [Charmera RAW](https://github.com/filmicgaze/charmera-raw) for format research and [Charmera Print](https://github.com/yeahdef/charmera-print) for documenting USB mode transitions.

The sample [photograph by Adrian Kusznirewicz](https://unsplash.com/photos/orange-vintage-car-parked-under-palm-trees-DBBNCKcfwsw) is used under the [Unsplash licence](https://unsplash.com/license). The [third-party notices](web/public/NOTICE.txt) cover distributed software and fonts. Vendor firmware, images, sounds and trademarks belong to their respective owners. Hackmera is independent of Kodak and GeneralPlus.
