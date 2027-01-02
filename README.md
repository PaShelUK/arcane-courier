# Still Hot

A hands-free spin bike game for Chrome on Android: you deliver pizza by hover bike over a neon city. Cadence and heart rate arrive over Bluetooth.

```
npm install
npm run dev     # http://localhost:5173
npm test
npm run build   # static site in dist/
```

Web Bluetooth only works over HTTPS or on localhost, so a phone or tablet needs the hosted build.
Pushing to `main` publishes it with GitHub Pages (Settings > Pages > Source: GitHub Actions).

## Layout

- `src/shell/`: sensors, telemetry, save bank and wake lock. Knows nothing about any game.
- `src/cartridges/courier/`: the game. Its contract with the shell is documented in `index.js`.
- `src/main.js`: the menu, desk test drawer, HUD and frame loop.
- `scripts/single-file.mjs`: folds a build into one HTML file for the desk test preview.

## Behaviour worth knowing

- With no heart rate, `bpm` is `null` and `hrZone` is estimated from sustained cadence.
- A paired sensor overrides the simulator. Desk test rides are logged but never earn anything.
- Achievements live in `src/shell/log.js` and are recalculated from the saved rides, so their rules can change safely.
- A ride is checkpointed every 10 seconds and recovered on the next load if Chrome was closed.
- Each finished ride becomes the ghost for that shift length. Desk tests race their own ghosts.
- Story lines play recordings from `courier/voices/`, named by `clipName` in `story.js`. Edit a line and its recording must be made again; `npm test` lists any that are missing.
- Installed from Chrome's menu, the game opens full screen from the home screen and shares its saves with the same site in Chrome (`public/manifest.webmanifest`).
- Shift bonuses (`contracts.js`) and radio chapters (`story.js`) belong to the cartridge; one of each per shift.
- Quality steps down when frames average below 45 FPS. The Desk test button shows the current rate. Add `?quality=high` to stop that.
- Deliveries, brass marks and cartridge trophies return zero until their rules are specified.
