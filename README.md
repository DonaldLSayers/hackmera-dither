# Hackmera

[Film editor and installer](https://charmera.jakub.computer) · [Ko-fi](https://ko-fi.com/G2G4104TZU)

Hackmera extends the Kodak Charmera’s factory menus and photo pipeline. The editor runs locally in the browser. Try a film, edit an icon and export it as a PNG without touching a camera. Drop that PNG back into the editor to recover the recipe. A messaging app that re-encodes pictures may strip the recipe, so send it as a file.

**Experimental hardware support.** The v008 loader, four-film configuration, film cycling and a JPEG capture have been exercised on an early camera over USB-C. The newer features below are still under test. v012 has only been simulated here. An interrupted or incorrect installation can leave a camera unable to start. Recovery may require opening it and programming the flash chip directly.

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
3. For USB-C, use **Prepare connected card** with a clean FAT32 card in a compatible desktop browser. It writes the update under an inactive name. Eject, disconnect and reconnect. Verify every file, then rename HMXFER.DAT in your file manager using the exact filename shown. For a reader, extract the installation archive and verify the copies. The top folder must contain exactly one JH_ update, HACK.BIN and HACKMERA.DAT. HMINTRO.DAT is optional.
4. Eject and disconnect. Power on. Leave the camera undisturbed through 100%. Hold power for about two seconds to turn off and start it again. Look for “Ready” in HACKLOG.TXT. Remove the installation JH_ file after success. Keep the module and settings on the card.
5. For subsequent films and preferences use **Sync to card**. The browser checks the installed build, refuses a pending update and reads the files back. Reconnect and verify before relying on USB writes. Replacing the configuration resets saved camera preferences. Back up your card first.

Starting without the card skips the extension. The small loader stays in internal memory and replaces the normal update check. Use only a trusted card, since the loader executes HACK.BIN. To restore, use a separate card with just the matching recovery ZIP contents, including HACK.BIN and exactly one JH_ file. Repeat the charged installation sequence. The restore module accepts the specific original reference for its build. A restore ZIP does not rescue a camera that cannot reach the updater.

## Controls

- **Hold Play on the main menu** or **hold Up in Photo** to open extra settings. Short Play advances. Arrows change a value. Shutter saves. Date and time remain in their original menu.
- Choose Menu, Photo or Video at startup. Set sound switches, RAW and film memory. Power-on audio can be switched on the camera only if the installer deferred it until card loading. The startup image and replacement sounds require a new installation. A short animation can live on the card.
- In Photo, cycle through the enabled original filters and up to 16 films with the arrows. Hold Play for Auto, On or Off flash. A lightning bolt with A means Auto, a plain bolt means On and a crossed bolt means Off. The extension searches for free rows after the camera draws its own icons. Short Play opens the gallery. The stock video mode is retained. Continuous video lighting is disabled pending thermal and power testing.
- In Films, hold Space over the workspace or use Compare. The preview, histogram and colour samples update locally. A double-click resets a slider. Grain strength and grain size are independent. The button for each film with an eye controls inclusion on the card.

## RAW and preview

The v008 module captures a packed 10-bit sensor frame, keeps the full 1280 × 720 plane in a DNG with a 960 × 720 default centre crop, and develops that same frame into the 800 × 600 input used for the camera JPEG. The factory capture task still runs for filenames and gallery bookkeeping. Its later image is replaced before JPEG compression on a successful pair. Check for both files under DCIM and RAW. A failed operation may leave an incomplete pair.

**USB** in the RAW + JPG row arms a single tethered exposure. Set it before connecting. Save, connect with the card inside and take a photo within 90 seconds. Hackmera delays the normal USB disk handoff until saving finishes. Choose **Films → Camera → Latest RAW from card**. This path is experimental and needs a real cable test. For a normal capture, choose ON and connect after saving. The cardless webcam is an approximate processed video preview. There is no continuous RAW stream.

A Hackmera DNG can carry its development width, camera film name and all 16 adjustments in the TIFF ImageDescription field. Choose **Use recipe** to recover the settings even when a film was later changed or deleted. Names in the camera are abbreviated. Export a PNG to retain the full name and icon.

The editor reads compatible, single-strip Charmera DNGs, R10, RF16 and ordinary reference pictures. RAW processing uses the same C code in the browser and camera for custom films. Final JPEG compression, display scaling and device colour can differ. The small LCD uses a faster approximation. The original modes use stock processing when RAW is off. Some native effects are approximated when RAW is on. The 960 × 720 development path is opt-in for bench tests only. It needs an additional contiguous buffer and falls back to 800 × 600 when memory is tight. The public editor keeps camera capture at 800 × 600 by default.

## Development

Use Node.js 22.12 or newer. The site includes compiled extension modules and a WebAssembly build of the shared image code. It contains no vendor firmware.

```sh
npm ci
npm run dev
npm test
npm run build
npx playwright install chromium
npm run test:browser
```

To rebuild the camera files, use Python 3 and the Arm GNU embedded toolchain (tested with GCC 12.2 and binutils 2.40). For the browser engine, use Zig with its C frontend or Clang with a wasm32 linker.

```sh
npm run firmware
bash tools/wasm.sh
```

Optional instruction-level tests require Python Unicorn 2.1.4 and local checkouts of the two supported reference repositories under .research/repos using their names from the table. The flash model additionally uses the [EX RAW+ updater emulator](https://github.com/Jcscape/charmera-ex-raw-plus/tree/74d0c3e6d0557e41f9b9530e6130e9a59f4300b6) under .research/repos/charmera-ex-raw-plus. Review external code before running it.

```sh
npm run firmware
python3 tests/camera.py --flash-model
python3 tests/parity.py
python3 tests/detail.py
python3 tests/configuration.py
node tests/pack-local.mjs
python3 tests/detail.py --direct
```

These tests exercise the real compiled ARM extension, firmware routines and browser engine. A simulator supplies storage, sensor data, display buffers and timing. It checks fallback, keys, settings, flash decisions, a complete DNG strip, cable detection, install and recovery. Synthetic test pixels have no optical or colour calibration significance.

The last test builds a temporary simulator-only variant. On v008, the task at 0x6df60 normally sets a second capture request through 0x6c204 after the native JPEG setup. For an eligible RAW frame the experiment enters frame completion directly. It counts calls to the request routine, compares the entire scaler input against the browser and checks that JPEG-only mode still requests its sensor frame. The distributed card modules exclude this experiment. Real sensor timing, interrupts and gallery completion still require physical validation.

## Credits and licensing

Original Hackmera work is [0BSD](LICENSE). The loader, SDK, parts of the build tools, RAW request sequence and supporting code derive from [Charmera EX RAW+](https://github.com/Jcscape/charmera-ex-raw-plus/tree/74d0c3e6d0557e41f9b9530e6130e9a59f4300b6), [Charmera EX](https://github.com/99z/charmera-ex) and [Charmera Film Mods](https://github.com/Hyperlite-Media/charmera-film-mods). Their MIT and 0BSD terms are preserved in [firmware/NOTICE](firmware/NOTICE). Thanks to [Charmera RAW](https://github.com/filmicgaze/charmera-raw) for format research and [Charmera Print](https://github.com/yeahdef/charmera-print) for documenting USB mode transitions.

The sample [photograph by Adrian Kusznirewicz](https://unsplash.com/photos/orange-vintage-car-parked-under-palm-trees-DBBNCKcfwsw) is used under the [Unsplash licence](https://unsplash.com/license). The [third-party notices](web/public/NOTICE.txt) cover distributed software and fonts. Vendor firmware, images, sounds and trademarks belong to their respective owners. Hackmera is independent of Kodak and GeneralPlus.
