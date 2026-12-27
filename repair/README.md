# Charmera check

[repair.hackmera.jakub.computer](https://repair.hackmera.jakub.computer/) creates a text report on the owner's device. It has no upload endpoint, camera controls or updater. Share the report only after reviewing it, including any text entered under Other.

Record each restore in order. A successful transfer does not prove that the camera showed Upgrade or reached 100%. The long JPEG header is shared by v006 and v008. The short header cannot prove an OV9732 sensor. A saved log can describe a previous startup. Neither the files nor the report can establish which software currently runs on the camera.

Run these from the repository root with Node 22 or newer and the project dependencies installed.

- `npm run dev:repair` serves the form locally.
- `npm run test:repair` checks the file readers using synthetic data and the project's card modules.
- `npm run build:repair` builds the separate static site in `repair/dist`.
- `npm run test:repair-browser` checks the build with Chromium and Firefox, including report contents and absence of network requests during file checks. Set `REPAIR_URL` to test an existing deployment.
- With the local stock images in the research directory, `REPAIR_LAB=1 npm run test:repair` also checks generated installer and restore packages. Those images stay local.

The Vercel project uses `repair` as its root with access to shared files in the parent directory. Only the static output is published. The main camera app has its own build.
