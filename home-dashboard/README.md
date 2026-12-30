# Paper Cranes home dashboard

An example of the `cranes-home` dashboard (6 tabs: Home, Energy, Out & About, Laundry, Infrastructure, Cameras) and the extra cards it uses on top of the published `dist/paper-cranes.js` cards.

Exported 2026-12-30. The config was copied from the live Home Assistant storage dashboard `cranes-home`.

## Files

| File | What it is |
|---|---|
| `dashboard-cranes-home.json` | The dashboard config (`views`). Entity ids and meter numbers are placeholders, so swap in your own. |
| `cards/crane-panel-card.js` | Stat tiles, rows, media list and animated art (washer, dryer, PC, server, Pi, router). |
| `cards/crane-tabs-card.js` | Pill tabs that each hold another card. |
| `cards/crane-remote-card.js` | TV remote with a now-playing screen. `kind: webos` (LG) or `androidtv` (needs `remote`). Optional `info` is a media player used for the title, artwork and progress. |
| `cards/crane-page-card.js` | CSS-grid page of labelled paper sheets holding other cards. |

## Restore

1. In HA, add each `cards/*.js` as a dashboard resource of type JavaScript module (Settings > Dashboards > Resources, or inline through the API).
2. Make sure the published Paper Cranes package is installed, because the config also uses `crane-house-card`, `crane-price-card`, `crane-car-card`, `crane-solar-card`, `crane-bins-card`, `crane-homes-card`, `crane-camera-card`.
3. Create a dashboard with url `cranes-home` and paste in the `views` from the JSON.
4. Hard-refresh the browser.

## Notes

- Not here: `crane-camera-card` source (it lives in an inline HA resource).
- The cards use the Crane Cut font (Sansita Swashed) loaded from the jsDelivr CDN.
- Meter numbers, family names and personal entity ids were replaced with placeholders such as `<MPAN>` and `person.person_1`. Search the JSON for `<` and for entity ids that do not exist in your Home Assistant, and swap in your own.
- The extra cards are separate from the Marketplace package. Add them as resources by hand (step 1 above).
