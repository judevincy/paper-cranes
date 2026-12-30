<h1 align="center">🕊️ Paper Cranes</h1>

<p align="center"><a href="https://buymeacoffee.com/judev"><img src="https://img.buymeacoffee.com/button-api/?text=Buy%20me%20a%20coffee&emoji=%E2%98%95&slug=Judev&button_colour=FFDD00&font_colour=000000&font_family=Cookie&outline_colour=000000&coffee_colour=ffffff" alt="Buy me a coffee" width="220"></a></p>

<p align="center"><strong>Home Assistant cards that look like cut paper.</strong><br>
Seven cards in one file. No dependencies, no build step.</p>

<p align="center">
  <img alt="Home Assistant custom card" src="https://img.shields.io/badge/Home%20Assistant-custom%20card-03a9f4">
  <img alt="Dependencies none" src="https://img.shields.io/badge/dependencies-none-4c1">
  <img alt="License MIT" src="https://img.shields.io/badge/license-MIT-lightgrey">
</p>

<p align="center">
  <a href="#features">Features</a> ·
  <a href="#install">Install</a> ·
  <a href="#what-you-get-after-installing">First steps</a> ·
  <a href="#the-cards">The cards</a> ·
  <a href="#how-the-cards-find-things">How they work</a> ·
  <a href="#good-to-know">Good to know</a> ·
  <a href="#licences">Licences</a>
</p>

<p align="center"><img alt="The cards" src="images/cards.png"></p>

## Features

- The first line of every card is a plain sentence that answers the question.
- Things move only while something is happening: washing, charging, rain, sun on the panels, a cheap hour.
- Flat colours and hard shadows, with no blur, so older wall tablets have less to do.

Tap the car card for a 3D view with a charging animation and a slider through the car's past.

![The car charging in the 3D view](images/car.gif)

Tap the solar card to see where the power goes. It draws only what you have: panels, a battery, or both.

![Panels, battery and grid in the 3D view](images/solar.png)

Tap a room for the things you can control in it.

![A room window](images/room.png)

## Install

**[Step-by-step setup guide](SETUP.md)**, from installing to setting up each card. In short:

- **Home Assistant 2026.11 or newer:** **Settings > Marketplace > Add from link**, enter `https://github.com/judevincy/paper-cranes`, install it, and reload your browser.
- **Older, with HACS:** **Custom repositories**, add the same address with the type **Dashboard**, download it, and reload.
- **Then:** edit a dashboard, select **+**, choose **By card** and search for `Crane`. The house card starts from your own areas and floors.

## What you get after installing

1. Install it (about two minutes, see below). Nothing else to download and no YAML to write.
2. Edit a dashboard, select **+**, choose **By card** and search for `Crane`. Every card has a live preview.

![The card picker, searched for Crane](images/setup-picker.png)

3. Pick a card. The house card fills itself in from your own areas and floors, and the others find your sensors where they can.

![The house card setup form with a live preview](images/setup-house.png)

4. Fine-tune it in the form. Every option has a plain-English label, and the code editor is there if you want it.

## The cards

| Card | Shows | Needs |
|---|---|---|
| `custom:crane-house-card` | Which room has movement now or had it last, plus temperature. Tap a room for a window with its devices, or a lamp to switch that room's lights | `floors` |
| `custom:crane-price-card` | Supplier name and logo, tariff, price now, next cheap spell, cost today | `today` (Octopus Energy "current day rates" event) |
| `custom:crane-car-card` | Range, battery and miles driven. While charging: speed, % left and time left, with your car maker's logo and a picture of your car. Tap it for a 3D view with a history slider | `battery` |
| `custom:crane-solar-card` | What the panels make now and today against the forecast, what the battery holds, and what you buy or sell. Tap it for a 3D view with a history slider | `solar`, `today`, `energy` or `soc` |
| `custom:crane-bins-card` | Which bin, which day, at the kerb or not | `days` |
| `custom:crane-homes-card` | Two places, each with its own time, sky and weather | `homes` (exactly two) |
| `custom:crane-washing-card` | What is running, and what has finished and needs emptying | `machines` |

Every card has a form in the dashboard editor. A few options, such as `devices` in a room, are set in the code editor. `example.yaml` has them all.

## How the cards find things

- **Who is where:** a movement sensor sees movement, not a person. The house card says "Now in the living room", and uses a name only when exactly one of the `people` you list is home. A room stays "now" for `hold_seconds` (60) and "last seen" for `keep_minutes` (30).
- **Room windows:** list what a room holds under `devices`, as entity ids or `{ entity, name, icon, locked, confirm, power }`. Lights, switches and fans get a switch, with a slider where the device takes one. Air conditioning gets modes and temperature, TVs and speakers get volume. `confirm: true` asks for a second tap within four seconds before switching off, for things like a freezer. `locked: true` hides the controls. `power` adds the watts. A room with no list shows its `light`s.
- **More in a room:** the window ends with a button for what else Home Assistant has in the area of the same name. Set `area` to the area's id if the names differ. Only things you can control are listed. Settings, diagnostics, hidden entities and anything not responding are left out. Switches found this way need the second tap to turn off, because one may feed a freezer or a router. Covers, locks, vacuums and the like open in Home Assistant's own window.
- **Supplier:** the price card reads the supplier from the integration that owns `today`, and takes its logo from Home Assistant. The Octopus Energy integration's current rate and cost sensors are found from the same meter. `supplier`, `logo`, `tariff`, `rate` and `cost` override this.
- **Car maker:** read from the car's integration in Home Assistant, which picks the logo. Set `logo` to use your own image.
- **Charging time:** set `battery_kwh` to the energy a 0 to 100% charge takes at the charger. It is an estimate from the current speed. `target` is a % or an entity (100 if left out). `charging` is an on/off entity that is on while power flows; it steadies the count between the car's reports.
- **Car picture:** without any setting you get a built-in 3D-rendered car that belongs to no maker. `paint` sets its colour: `silver` (default), `grey`, `black`, `white`, `red`, `blue`, `green` or any CSS colour such as `"#7a1f2b"`. `paint: paper` gives the flat paper drawing. For your own car, set `picture` to the address of an image with a transparent background, facing right; it always wins.
- **3D view:** tap the car card. The car tilts with the pointer or a drag, and with the phone itself where the browser allows it. While charging, light runs along the cable and the battery cells fill. The slider goes back 24 hours, 7 days or 30 days, from Home Assistant's own history. Battery % lasts as long as your recorder keeps it (10 days by default); beyond that the strip shows range.
- **Solar and battery:** set the solar options, the battery options, or both, and the card leaves out the rest. It starts from the sensors in your Energy dashboard. Power counts as above zero when it reaches the house (panels making, battery giving, grid buying), as in Home Assistant. If a sensor of yours works the other way round, set `battery_inverted` or `grid_inverted`. `solar`, `battery_power`, `grid` and `home` each take one sensor or a list to add up. `home` is worked out if left out.
- **Made today:** `today` is a sensor that starts again each day. With only a total that keeps growing, set `energy` and the card counts from midnight. `time_zone` is for panels somewhere else, and decides their midnight and their daylight.
- **Battery time left:** needs `battery_kwh`. It is an estimate from the current power, down to `battery_reserve` (0% if left out).
- **Charger figures:** `power`, `plugged`, `charging` and `session` (energy added in this charge) come from the charger. `cost` is a running total of charging cost with long-term statistics, and gives the cost and price per kWh of each period.
- **Lining up your own picture:** to put the charge port and battery cells in the right place in the 3D view, load a small module as a second resource and set the card's `name` to match, without `picture`. Positions are in pixels of `size`:

  ```js
  (window.craneCars ??= {})["my car"] = "/local/my-car.png";
  window.craneCars["my car shape"] = {
    size: [1648, 737],
    port: [176, 300],                 // charge port
    ground: [628, 0.084],             // where the wheels meet the floor: height, slope
    cells: [[372, 452], [935, 520], [935, 586], [372, 530]], // battery corners, clockwise from top left
  };
  dispatchEvent(new Event("crane-car"));
  ```

## A full home dashboard (optional)

`home-dashboard/` holds a six-tab dashboard built from these cards (Home, Energy, Out & About, Laundry, Infrastructure, Cameras), plus four extra cards it uses: a TV remote with a now-playing screen, stat panels, tabs, and a page layout. It is the author's own setup, so the entity ids are placeholders you replace with yours. See [home-dashboard/README.md](home-dashboard/README.md).

## Good to know

- The wording is English only.
- The price card is built around the Octopus Energy integration (UK).
- Runs on Home Assistant 2026.12.4. Reports from other versions, browsers and phones are welcome.

## Preview

Run `python3 -m http.server` in this folder and open `index.html`. It uses sample values.

Paper Cranes is free. If it is useful to you, you can [buy me a coffee](https://buymeacoffee.com/judev).

## Licences

- **Code and drawings:** MIT, see `LICENSE`.
- **Headline lettering:** a subset of Sansita Swashed, SIL Open Font License, see `FONT-LICENSE.txt`.

Not connected to Home Assistant, Octopus Energy or any other brand named here.

The built-in car is a render of a third-party model under CC BY 4.0, see [CREDITS.md](CREDITS.md).
