# Setting up Paper Cranes

About ten minutes for the first card. You need an administrator account in Home Assistant.

1. [Install it](#1-install-it)
2. [Add a card](#2-add-a-card)
3. [Set up each card](#3-set-up-each-card)
4. [If something is wrong](#4-if-something-is-wrong)

## 1. Install it

Which way depends on your version, shown in **Settings > About**.

### Home Assistant 2026.11 or newer

[![Open this repository in the Marketplace](https://my.home-assistant.io/badges/marketplace_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=judevincy&repository=paper-cranes&category=plugin)

HACS is built in from this version and is called the Marketplace.

1. Go to **Settings > Marketplace** and select **Add from link** at the top right.
2. Enter `https://github.com/judevincy/paper-cranes` and select **Add**. The first time, Home Assistant asks you to connect a GitHub account, which it needs for anything outside its own catalogue.
3. Open **Paper Cranes** in the list and install it.
4. Reload your browser. If a repair asks you to restart Home Assistant, do that first.

### Home Assistant 2026.10 or older, with HACS

1. In HACS, open the three-dot menu and choose **Custom repositories**.
2. Add `https://github.com/judevincy/paper-cranes` with the type **Dashboard**.
3. Find **Paper Cranes**, download it, and reload your browser.

### By hand

1. Copy `dist/paper-cranes.js` into `www/paper-cranes/` inside your Home Assistant configuration folder. If you had to create `www`, restart Home Assistant.
2. Go to **Settings > Dashboards**, open the three-dot menu and choose **Resources**. If it isn't there, turn on advanced mode in your profile.
3. Select **Add resource**, enter `/local/paper-cranes/paper-cranes.js?v=1.0.0`, choose **JavaScript module**, and select **Create**.
4. Reload your browser. After each update, raise the number after `v=`, or browsers keep the old file.

## 2. Add a card

1. Open a dashboard, select the pencil, and select **+** where the card should go.
2. Choose the **By card** tab and search for `Crane`.
3. Pick a card. It fills itself in from what it finds in your home, and you correct the rest in the form.

![The card picker](images/setup-picker.png)

The question mark at the top of each form opens this page.

## 3. Set up each card

Start with House, because it fills in the most by itself.

### House

It reads your **areas** and **floors**, so put your sensors and lights in areas first (**Settings > Areas, labels & zones**). A room appears if its area has a temperature sensor, a movement sensor or a light.

![The house form](images/setup-house.png)

- **Top floor first.** Drag to reorder. Two or three rooms to a floor fit best.
- **Select the pencil** on a floor, then on a room, to change its name, sensors or lights.
- **Check the temperature sensor** in kitchens and bathrooms, where it may have picked the wrong one.
- **Rooms you add later** don't appear by themselves. Add them here.

![The form for one room](images/setup-room.png)

Tapping a room opens a window with its lights and whatever else its area can control. To choose what is listed, or make a freezer ask twice before switching off, add `devices` in the code editor:

```yaml
- name: Kitchen
  temperature: sensor.kitchen_temperature
  presence: [binary_sensor.kitchen_motion]
  devices:
    - { entity: switch.freezer, name: Freezer, icon: cold, confirm: true, power: sensor.freezer_power }
```

### Two homes

Choose a weather entity for each place. For the far one, type its time zone, such as `Europe/London` or `Asia/Tokyo` ([list](https://en.wikipedia.org/wiki/List_of_tz_database_time_zones)). There are two scenes: terraced houses and palm trees. For a second weather entity, add the Met.no integration again with the other place's location.

### Washing line

Needs a power sensor for each machine, usually from a smart plug that measures power. If clothes appear while the machine is off, raise **Counts as running above**.

### Bins

Needs a sensor whose state is the **number of days** until the next collection, such as `2`. The [Waste Collection Schedule](https://github.com/mampfes/hacs_waste_collection_schedule) integration can make one for many councils. For the **It's out** button, create a toggle in **Settings > Devices & services > Helpers** and choose it under **Bin is at the kerb**.

### Car

Only the battery sensor is required. Each extra one adds something:

| Fill in | To get |
|---|---|
| Range | Miles or km in the headline |
| Plugged in, Charging power | The charging view with its speed |
| Energy for 0 to 100% | Time left. Start with your battery's size in kWh plus about 10% for losses |
| Charging now | A steadier count. Something that is on while power flows |
| Odometer | How far you drove in the last day, week or month |
| Running total of cost | What charging cost. The sensor needs long-term statistics |

The car's own integration usually has battery, range and odometer. The charger's has the rest.

The card shows a built-in 3D car. Pick its colour under **Paint colour**, or give **Picture address** an image of your own car. Some car apps show a render of your exact car that you can screenshot and cut out.

### Solar and battery

If your **Energy dashboard** is set up, the card fills itself in from it. Otherwise choose the sensors yourself. Any one of the first three rows is enough, and the card draws only what you fill in.

| Fill in | To get |
|---|---|
| Solar power now | What the panels make, and the moving light |
| Made today | Today's total. If you only have a total that keeps growing, use **Solar meter** instead |
| Battery % | The battery, with or without panels |
| Battery power | Charging or giving, and how fast |
| Battery size | Time to full or empty |
| Grid power | Buying or selling |
| Expected today, tomorrow | The forecast, from an integration such as [Forecast.Solar](https://www.home-assistant.io/integrations/forecast_solar/) |

If it says charging while the battery is emptying, turn on **Battery power is above zero while it charges**. There is the same switch for the grid.

### Electricity price

Works with the [Octopus Energy integration](https://github.com/BottlecapDave/HomeAssistant-OctopusEnergy) (UK). Its events normally fill in by themselves. If the form is empty, open the integration, look for **current day rates** and **next day rates** among its entities, and enable them if they are disabled. No Octopus account? Skip this card.

## 4. If something is wrong

| What you see | What to do |
|---|---|
| No Crane cards in the picker | Reload the page with Ctrl+F5 (Cmd+Shift+R on a Mac). In the phone app, open the companion app settings and look for **Reset frontend cache** |
| "Custom element doesn't exist" | The same. If you installed by hand, check the address under **Resources** |
| "This card needs …" | Fill in the box it names |
| "No reading" | That sensor is unavailable, or its name is wrong. Look it up under **Settings > Tools > States** (**Developer tools** in older versions) |
| The form is replaced by code | An option is written in a way the form can't show. The message above the code says which |
| A box of code where a list should be | Your Home Assistant is too old for that form. Copy the card from [example.yaml](example.yaml) and change the names |
| Still the old version after an update | Clear the cache as above. If you installed by hand, raise the number after `v=` |

Every option is in [example.yaml](example.yaml), and the [README](README.md#how-the-cards-find-things) explains how the cards decide what to show.
