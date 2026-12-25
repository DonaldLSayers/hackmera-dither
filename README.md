# Hackmera

[Camera app, film simulations and installer](https://charmera.jakub.computer) · [Ko-fi](https://ko-fi.com/G2G4104TZU)

Hackmera extends the Kodak Charmera’s factory menus and photo processing. Connect a camera or choose **Skip for now** to edit film simulations locally. The app reads files in your browser. Photos and firmware stay on your computer.

**New v008 defaults.** Detail 960 is on for Normal and film simulations. RAW saving is off. To opt into DNG files, turn on **RAW + JPG**. The two settings are independent. Existing saved choices take priority.

**Experimental hardware support.** On one early camera we verified USB-C installation of the v008 loader, switching simulations, five RAW + JPEG pairs and five JPEG-only captures. On 0.2.2, two consecutive high-detail shots used a 960 × 720 source, saved 1440 × 1080 JPEGs with their simulation records and left the RAW folder unchanged. The card capacity matched the host’s measurement. The later camera family still needs hardware testing.

## Compatibility

| Factory reference | Sensor family | Status |
| --- | --- | --- |
| [v008_test](https://github.com/the-dumping-grounds/charmera-firmware-v008_test) | SP140A | Extension and experimental RAW + JPEG |
| [v012](https://github.com/the-dumping-grounds/charmera-firmware-v012) | OV9732 | Extension, factory JPEG and video. RAW capture disabled |
| [v006](https://github.com/the-dumping-grounds/charmera-firmware-v006) | SP140A | Recognised as a file. No exact patch for this build |

Use an original, unedited JPEG for a sensor family hint. A positive match cannot distinguish the two early builds. Missing metadata, a logo, a USB name or the printed firmware version cannot establish that the camera uses the later sensor. Stop if uncertain. Opening a known reference confirms the file you selected, not the contents of the camera.

## Installation and recovery

1. Back up all media, including internal photos. Fully charge the camera. A complete chip backup is the only way to preserve the **exact** original image. Stock files are not included here. Installing a standard build changes special-edition artwork and resets camera settings.
2. In **Install**, identify the sensor, choose your own matching firmware and save the recovery ZIP off the card. The browser verifies the reference program by SHA-256 (a file fingerprint). It builds a separate installation package. **Never send a complete 2 MiB backup to the SD updater.** Each generated update must be exactly 1,478,656 bytes.
3. For USB-C, use **Prepare connected card** with a clean FAT32 card. A browser with direct write access can stage the files. In Zen and Firefox, download the **inactive ZIP**, extract it and copy its contents to the drive. The folder picker needs at least one original picture in DCIM to see that folder. Keep the tab open. Eject, disconnect and reconnect. Verify the files and only then rename HMXFER.DAT in your file manager using the exact filename shown. For a reader, extract the installation archive and verify the copies. The top folder must contain exactly one JH_ update, HACK.BIN and HACKMERA.DAT. HMINTRO.DAT is optional.
4. Eject and disconnect. Power on. Leave the camera undisturbed through 100%. Hold power for about two seconds to turn off and start it again. Look for “Ready” in HACKLOG.TXT. Remove the installation JH_ file after success. Keep the module and settings on the card.
5. For subsequent changes, back up your card and connect it before using **Sync to card**. Review the list of simulations. Unchecked simulations will be omitted. In browsers with direct access the app checks the boot log, refuses a pending update and reads the files back. In read-only browsers, extract the card ZIP and copy the files manually. After the next startup, reconnect to check the saved settings.

Starting without the card skips the extension. The small loader stays in internal memory and replaces the normal update check. Use only a trusted card, since the loader executes HACK.BIN. To restore, use a separate card with just the matching recovery ZIP contents, including HACK.BIN and exactly one JH_ file. Repeat the charged installation sequence. The restore module accepts the specific original reference for its build. A restore ZIP does not rescue a camera that cannot reach the updater.

## Controls

- Open **Date & Time** and use the arrows to go past **Set Date**. Press the shutter to change and save each camera setting. Format remains last. The shortcut is **hold Up in Photo**. In the shortcut, tap Play for the next row, use the arrows to change values and press the shutter to save.
- Choose Menu, Photo or Video at startup. Set sound switches, RAW, detail and filter memory. Power-on audio is switchable only if the installer deferred it until card loading. The startup picture and replacement sounds require a new installation. A short animation can live on the card.
- In Photo, cycle through enabled original filters and up to 16 film simulations with the arrows. Their 16 × 16 icons share the factory filter position. Hold Play for Auto, On or Off flash. A lightning bolt with A means Auto, a plain bolt means On and a crossed bolt means Off. Short Play opens the gallery. The stock video mode is retained. Continuous video lighting is disabled pending thermal and power testing.

## Gallery and settings

**Connect** opens a folder picker. Choose the root of the card. The app checks the latest successful startup in HACKLOG.TXT, the card module and the checked configuration. The build label identifies the intended sensor family. A card moved to another camera can still contain the previous camera’s records. If there are no installation markers, the app checks the first 1,424 bytes of one JPEG and asks whether it was taken on factory firmware.

**Gallery** has JPEG and RAW tabs. Navigate with the arrows, zoom, drag, switch between paired files, download an original or open it in the editor. Matching DNG metadata can identify older images. New captures can also store a small record under HMETA for JPEG-only shooting. The app checks its checksum and JPEG length. A filename alone cannot identify a filter. Some EXIF values come from the factory encoder and can be placeholders. The camera clock can reset.

**Camera** loads preferences from the newest intact HMST0.DAT or HMST1.DAT that matches HACKMERA.DAT. A changed configuration carries forward the selected simulation and starts a new preference history. The app marks pending changes until a write or a fresh card read. It does not poll USB continuously. The battery indicator, when present, is a capture-time sample. The card module reports capacity from the mounted card at startup when available. Otherwise, enter capacity through **Card**. Free space and remaining shots are estimates based on visible files, recent JPEG sizes, allocation units and RAW settings.

## Film simulations

Try-X 400 is the single example. Use the eye button for inclusion in sync, the pixel editor for artwork, and PNG export to share an icon and recipe in one file. Drop the PNG back into the editor to reload it. Hold Space to compare. Double-click a slider to reset it.

Basic and Advanced offer 56 adjustments including tone curves, channel balance, split toning, colour mixing in eight ranges, texture, edge softness, sharpening and noise reduction. Exposure changes the development in thirds of a stop. A negative sharpening value softens edges. Noise reduction smooths fine texture and mild colour speckle before grain is added.

The grain process uses a fine noise component and spatially correlated clusters with a stable pattern per source image. Coarseness changes how neighbouring samples relate. Intensity tapers near black and white. The filter keeps just one row of running values, or 1,920 bytes at the maximum development width. Normal uses no added grain.

## RAW and preview

Starting with 0.2.2 on v008, **Detail** selects the source resolution and **RAW + JPG** controls whether the camera writes a DNG. The output stays 4:3 at 1440 × 1080. The gallery shows the actual JPEG source size when a capture record is available.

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
npm run test:card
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
python3 tests/detail.py --direct
```

These tests exercise the real compiled ARM extension, firmware routines and browser engine. A simulator supplies storage, sensor data, display buffers and timing. It checks fallback, keys, settings, flash decisions, a complete DNG strip, cable detection, install and recovery. Synthetic test pixels have no optical or colour calibration significance.

The last test builds a temporary simulator-only variant. On v008, the task at 0x6df60 normally sets a second capture request through 0x6c204 after the native JPEG setup. For an eligible RAW frame the experiment enters frame completion directly. It counts calls to the request routine, compares the entire scaler input against the browser and checks that JPEG-only mode still requests its sensor frame. The distributed card modules exclude this experiment. Real sensor timing, interrupts and gallery completion still require physical validation.

## Credits and licensing

Original Hackmera work is [0BSD](LICENSE). The loader, SDK, parts of the build tools, RAW request sequence and supporting code derive from [Charmera EX RAW+](https://github.com/Jcscape/charmera-ex-raw-plus/tree/74d0c3e6d0557e41f9b9530e6130e9a59f4300b6), [Charmera EX](https://github.com/99z/charmera-ex) and [Charmera Film Mods](https://github.com/Hyperlite-Media/charmera-film-mods). Their MIT and 0BSD terms are preserved in [firmware/NOTICE](firmware/NOTICE). Thanks to [Charmera RAW](https://github.com/filmicgaze/charmera-raw) for format research and [Charmera Print](https://github.com/yeahdef/charmera-print) for documenting USB mode transitions.

The sample [photograph by Adrian Kusznirewicz](https://unsplash.com/photos/orange-vintage-car-parked-under-palm-trees-DBBNCKcfwsw) is used under the [Unsplash licence](https://unsplash.com/license). The [third-party notices](web/public/NOTICE.txt) cover distributed software and fonts. Vendor firmware, images, sounds and trademarks belong to their respective owners. Hackmera is independent of Kodak and GeneralPlus.
