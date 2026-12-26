# Hackmera 0.2.3 test checklist

Start with the gallery. You can finish sections 1 and 2 in desktop Chrome or Chromium without changing your camera. The two main things to check in this release are **Timeline** and the **Date & Time scrollbar**.

## 1. Gallery and timeline

- [ ] Open [Gallery](https://charmera.jakub.computer/#gallery). Choose **Connect camera** and select a backup folder that contains `DCIM` and preferably `RAW`. Chrome may call this “Upload”. The app reads the files locally. Keep backups separate from the card you use for installation.
- [ ] **Grid** should show the usual filename order. Choose **Timeline**. Compare the day headings and times beside the filenames with the camera clock shown when you open a photo. Times should stay the same even on a computer in a different time zone.
- [ ] Switch **Newest first** to **Oldest first**. Both the order of the days and the order within each day should reverse. Files without a usable date should remain together at the end under **Date unknown**.
- [ ] Select one date, type part of a filename or photo number and clear the search. Check that the selected day stays active. Return to **All dates**.
- [ ] Open a JPEG. Use the arrow keys to step across a day boundary. Zoom to 100%, drag around, fit the photo again and press Escape. The gallery should return to the photo you just viewed.
- [ ] On a paired shot, use **View RAW** and **View JPEG**. Check the same photo number, day and time. The RAW view should show **Time source** as **Paired JPEG**. A JPEG without a matching RAW should have no pairing button.
- [ ] Try the **RAW** tab and the day selector. Check the filter or simulation name against a known shot. Older Kodak photos can have a date without a filter record.
- [ ] If you have more than 80 files, choose **Show more**. The second batch should continue in order without duplicate day headings. Try switching to Grid while dates are loading.
- [ ] Use **Card → Disconnect**. The gallery should clear. Original filters and on-camera simulations should disappear from Film simulations.

The timeline uses the clock recorded at capture. An incorrect clock can put photos on the wrong day. Correcting the clock affects future photos. A file's copy time is never used as a substitute.

## 2. Film simulation editor

- [ ] Open [Film simulations](https://charmera.jakub.computer/#films) with the camera disconnected. You should be able to edit locally. The original filter checkboxes should be hidden.
- [ ] Adjust two sliders. Reset one with its curved arrow. Only that value should change. Use Undo and Redo. Repeat on an Advanced colour channel. Resetting grain size should select Fine.
- [ ] Try **Reset all**, then Undo. Slider defaults are zero. Reset all produces a neutral image, so Undo is how you return to your previous look.
- [ ] Toggle the original preview, then edit a value. The edited preview should return. Resize the window and open Advanced. **Export this simulation** and **Sync to card** should remain reachable without scrolling the whole page.
- [ ] Create a test simulation. Try a long name, draw an icon, clear it and undo. Check the camera name preview. Export the simulation and import its PNG. Only the chosen simulation should be in that PNG, with its adjustments and icon intact. Remove any test copies you do not want before syncing.

## 3. Get the new menu on the camera

**If Hackmera is already running**, review **Sync to card** to update the card module. Read the proposed changes before applying them. Restart the camera after a verified copy. No new internal installation is needed for the scrollbar.

**If the camera runs Kodak software**, the following installation is optional. It replaces camera software and can reset settings. Only proceed on a fully charged camera with a media backup and a confirmed sensor. You can download the public Kodak software separately in Restore. Opening the gallery or backing up photos leaves the camera unchanged.

- [ ] Open [Install](https://charmera.jakub.computer/#install) and choose the camera drive containing `DCIM`. Check the photo and sensor identification. With a matching JPEG, expect an unchecked box with a red frame and a disabled download in step 3. Use the reminder in step 3 to focus the checkbox. Confirm only a photo you know came from this camera with Kodak software. If the result is uncertain, stop before choosing a build.
- [ ] Check that all six steps appear in one vertical timeline on wide and narrow screens. Reading ahead should leave your progress unchanged. Visit Film simulations and click the Hackmera logo. Expect the home address with your install progress preserved. Get the Kodak firmware and check that the correct sensor and version appear. No restore download is required.
- [ ] Choose **Back up photos**. With the card connected you should only need one click for a small backup. For a large one, Chrome may ask where to save the ZIP. Choose your computer. Open the photo ZIP, check JPEG, RAW and video counts and try opening a few photos. Keep any photos stored inside the camera separately. No installer should appear in the photo ZIP.
- [ ] Once your backup and battery are ready, tick the confirmation. **Download installer ZIP** should be the only installation method. Extract this ZIP on your computer. Compare **Before copying** and **After copying** with the card. `SPIDCIM` may be missing. Copy the files themselves beside `DCIM`, including `HMINTRO.DAT` only if present in the ZIP.
- [ ] The drive illustration should match the extracted files, including exactly one `JH_` file. No temporary file, manual rename, second folder selection or cable reconnection should be needed to install.
- [ ] Wait for copying to finish without errors, then safely eject and unplug. Leave the card inside and turn on the camera. Leave it untouched until Upgrade reaches 100%. If it stalls, keep it powered and report the percentage.
- [ ] At 100%, hold Power for about two seconds to turn off. Restart and confirm that **Start In** appears below **Set Date** in **Date & Time**. This completes the installation.
- [ ] Next time you open the card in the app, expect **0.2.3-dev** in the status bar. Remove only the completed `JH_` update. Keep `HACK.BIN` and `HACKMERA.DAT`. If prompted, choose **Refresh card** with the cable still connected. Sync should become available.

## 4. Date & Time on the physical LCD

- [ ] Open **Date & Time**. A white position marker should already be visible near the top of the right edge, with a yellow arrow pointing down. Check that the date, labels and selection are unobstructed.
- [ ] Step through the clock entries. Check the clock controls still work. At **Set Date**, check that the down arrow still suggests more settings. Move down one more time. Expect **Start In** and **7/17**.
- [ ] Follow the rows below. The marker should move with every step and the counter should match the row. Move up again and check that the same rows are reachable in reverse.

| Position | Setting |
| --- | --- |
| 1–6 | Original clock controls through Set Date |
| 7 | Start In |
| 8 | RAW + JPG |
| 9 | Detail |
| 10 | Flash |
| 11 | Remember |
| 12–16 | Power On, Power Off, Shutter, Buttons, Beep |
| 17 | Format |

- [ ] At **Format**, the marker should be at the bottom and only the up arrow should remain. **Do not press the shutter on Format.** Use the arrows to check wraparound in both directions.
- [ ] On **Beep**, press the shutter once to change it. Exit, restart and verify that the choice persists. Change it back. Check for flicker, clipped text, leftover pixels or slow responses, especially at the transitions between clock, camera controls and Format.

## 5. Capture and sync

- [ ] Set the correct camera clock. In Normal, take one JPEG of a non-private subject with detail and colour. On a fresh SP140A setup, RAW should be off and Detail should be 960. The finished JPEG should retain its 4:3 framing.
- [ ] If your sensor supports it, switch **RAW + JPG** on and take a second shot with a film simulation. Wait for saving to finish. Reconnect and check for one JPEG-only shot and one JPEG/RAW pair. Confirm the new timestamps, simulation name and source size. Restore your preferred RAW setting.
- [ ] Compare the app's camera settings with the LCD. Change one reversible option in the app. In the sync review, check which simulations are marked Keep, Add, Update or Remove.
- [ ] With direct access, choose **Write and verify**. With read-only access, choose **Download card files**, extract the ZIP, copy its contents beside `DCIM`, safely eject, reconnect and choose **Verify copied files**. Restart and check the new setting on the camera.
- [ ] Check that your test simulation appears alongside the original filters with the right icon. Try exporting it individually under **On camera**. In **Manage**, mark only the test simulation for removal, undo the mark and optionally apply removal. Check that the other simulations and photos remain.

## 6. Restore tab without changing your camera

- [ ] Open [Restore](https://charmera.jakub.computer/#restore) after Camera. Select an unedited JPEG from before installing Hackmera. Check that the app identifies the earlier sensor where supported. Try a photo from a different camera. An inconclusive result should clear the old choice and hide the download.
- [ ] Read a card with a successful Hackmera installation. Check the detected version and confirm the card came from the camera you want to restore. You can also choose another original JPEG.
- [ ] Choose **Download Kodak restore ZIP**. Open it on your computer. It should contain exactly `HACK.BIN` and `HMXFER.DAT`. The archive option for the original .bin is separate. Keep that .bin off the camera card.
- [ ] Reopen Restore and identify the camera again. Open **Have a saved ZIP or Kodak file?** and select the extracted `HMXFER.DAT` to resume. Stop here for a test. You don’t need to copy restore files onto the card or reinstall Kodak software.

If something looks wrong, record the step, browser, camera build shown in the status bar, what you expected and what you saw. A close-up of the menu is especially useful for scrollbar issues. You do not need to share private photos.
