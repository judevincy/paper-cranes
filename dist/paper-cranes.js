/*
 * Paper Cranes: cut-paper dashboard cards for Home Assistant.
 *
 * Every card is one sheet of coloured paper with a scene cut into it. Two rules:
 *   1. The first line is a plain sentence that answers the question.
 *   2. Things move only while something is really happening (washing, charging,
 *      rain, a cheap hour). Otherwise the paper is still.
 *
 * One file, no build step, no dependencies. Cards:
 *   crane-house-card  crane-price-card  crane-car-card
 *   crane-bins-card   crane-homes-card  crane-washing-card
 *   crane-solar-card
 */
const VERSION = "1.0.0";

/* ---------- helpers ---------- */

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const BAD = new Set(["unknown", "unavailable", "none", ""]);
const clamp = (n, a, b) => Math.min(b, Math.max(a, n));

/** One shape with a hard paper shadow: a second copy, nudged down. Cheaper than a blur filter. */
const cut = (d, fill, cls = "", dy = 3) =>
  `<g class="${cls}"><path class="sh" d="${d}" transform="translate(0 ${dy})"/><path d="${d}" fill="${fill}"/></g>`;

const svg = (box, inner, cls = "", fit = "xMidYMax slice") =>
  `<svg class="${cls}" viewBox="${box}" preserveAspectRatio="${fit}" aria-hidden="true">${inner}</svg>`;

const CRANE = `
  <path d="M30 34 1 15l24 23z" fill="#dfe6ee"/>
  <path d="M34 38 53 14l9 6-9-1-13 22z" fill="#fff"/>
  <path d="M21 35 19 5l21 28z" fill="#c9d3df" class="wing"/>
  <path d="M24 36 41 1l4 34z" fill="#fff" class="wing"/>
  <path d="M20 35h26L33 45z" fill="#eef2f6"/>`;

const duration = (ms) => {
  const m = Math.max(0, Math.round(ms / 6e4));
  if (m < 1) return "a moment";
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  if (h >= 48) return `${Math.round(h / 24)} days`;
  return m % 60 && h < 10 ? `${h} h ${m % 60} min` : `${h} h`;
};

/* ---------- base card ---------- */

const BASE_CSS = `
  :host { display:block; height:100%; --cut:"Crane Cut",var(--ha-font-family-body,system-ui),sans-serif; --ink:#1b2440; --paper:#fffdf8; --shade:rgba(20,24,48,.2);
    /* Lettering is two sheets of paper: the word, and a coloured sheet peeking out below it. */
    --under:rgba(20,24,48,.28); --lift:.035em .055em 0 var(--under); }
  * { box-sizing:border-box; }
  ha-card { position:relative; display:flex; flex-direction:column; height:100%; min-height:216px; overflow:hidden;
    border:0; border-radius:var(--ha-card-border-radius,20px); background:none; color:var(--on); isolation:isolate;
    backdrop-filter:none; -webkit-backdrop-filter:none; box-shadow:0 2px 0 rgba(20,24,48,.16);
    font-family:var(--ha-font-family-body,var(--paper-font-body1_-_font-family,system-ui,sans-serif)); container-type:inline-size; }
  /* The coloured sheet is its own layer: glass themes force a see-through background on ha-card itself. */
  .sheet { position:absolute; inset:0; z-index:-1; border-radius:inherit; background:var(--stock); }
  .say { position:relative; z-index:2; padding:16px 18px 0; }
  h2 { margin:0; font:400 clamp(28px,8.6cqi,42px)/1.04 var(--cut); text-wrap:balance; text-shadow:var(--lift); }
  p { margin:6px 0 0; font-size:15px; line-height:1.35; }
  .by { display:flex; align-items:center; gap:10px; margin-bottom:12px; font-size:14px; line-height:1.25; }
  .by img { width:42px; height:42px; padding:4px; border-radius:12px; background:#fffdf8; box-shadow:0 3px 0 var(--shade); object-fit:contain; }
  .by img[hidden] { display:none; } .by b { display:block; font:400 20px/1.1 var(--cut); }
  .scene { position:relative; flex:1; min-height:120px; }
  .scene > svg.fill { position:absolute; inset:0; width:100%; height:100%; }
  /* A drawing standing on the card's bottom edge. On a wide, short card it shrinks to fit, and
     its ground carries on past the drawing's own edges, so nothing is cut off. */
  svg.stand { position:absolute; left:0; bottom:0; width:100%; height:auto; max-height:100%; overflow:visible; }
  .sh { fill:var(--shade); }
  button { font:inherit; color:inherit; }
  .tap { cursor:pointer; }
  :focus-visible { outline:3px solid var(--on); outline-offset:-4px; border-radius:12px; }
  :host(.still) *, :host(.still) *::before { animation-play-state:paused !important; }
  @media (prefers-reduced-motion:reduce) { *, *::before { animation:none !important; transition:none !important; } }
`;

class CraneCard extends HTMLElement {
  setConfig(config) {
    const need = this.constructor.need.filter((k) => !config[k] || (Array.isArray(config[k]) && !config[k].length));
    if (need.length) throw new Error(`Paper Cranes: this card needs ${need.map((k) => `\u201c${LABEL[k][0]}\u201d (${k})`).join(" and ")}`);
    this.check?.(config);
    this.config = config;
    if (!this.shadowRoot) this.attachShadow({ mode: "open" });
    this.shadowRoot.innerHTML =
      `<style>${BASE_CSS}${this.constructor.css}</style><ha-card><div class="sheet"></div>${this.build(config)}</ha-card>`;
    this.ids = this.watch(config).filter(Boolean);
    this.shadowRoot.querySelectorAll("[data-more]").forEach((el) => {
      if (!el.dataset.more) return;
      el.classList.add("tap");
      el.addEventListener("click", () => this.moreInfo(el.dataset.more));
      if (el.tagName !== "BUTTON") {
        el.tabIndex = 0;
        el.setAttribute("role", "button");
        el.addEventListener("keydown", (e) => {
          if (e.key === "Enter" || e.key === " ") { e.preventDefault(); this.moreInfo(el.dataset.more); }
        });
      }
    });
    this.wire?.();
    this.seen = null;
    if (this._hass) this.hass = this._hass;
  }

  set hass(hass) {
    this._hass = hass;
    if (!this.config) return;
    this.toggleAttribute("dark", !!hass.themes?.darkMode);
    /* Home Assistant sends every state change in the house; redraw only for ours. */
    const now = this.ids.map((id) => hass.states[id]);
    if (this.seen && now.every((s, i) => s === this.seen[i])) return;
    this.seen = now;
    this.update();
  }
  get hass() { return this._hass; }

  connectedCallback() {
    this.eye = new IntersectionObserver(([e]) => this.classList.toggle("still", !e.isIntersecting));
    this.eye.observe(this);
    if (this.constructor.tick) {
      this.clock = setInterval(() => this._hass && this.config && this.update(), this.constructor.tick);
      if (this._hass && this.config) this.update();
    }
  }
  disconnectedCallback() { this.eye?.disconnect(); clearInterval(this.clock); }

  $(s) { return this.shadowRoot.querySelector(s); }
  text(sel, value) { const el = this.$(sel); if (el && el.textContent !== value) el.textContent = value; }
  say(head, sub) { this.text(".say > h2", head); this.text(".say > p", sub || ""); }

  raw(id) { const s = id && this._hass.states[id]; return s && !BAD.has(String(s.state).toLowerCase()) ? s : null; }
  num(id) { const s = this.raw(id); const n = s ? parseFloat(s.state) : NaN; return Number.isFinite(n) ? n : null; }
  on(id) { return this.raw(id)?.state === "on"; }
  unit(id) { return this.raw(id)?.attributes.unit_of_measurement || ""; }
  watts(id) { const n = this.num(id); return n === null ? null : /^kW$/i.test(this.unit(id)) ? n * 1000 : n; }

  /** A clock time in the user's own format. "short" drops :00 on a 12-hour clock; "parts" splits off AM/PM. */
  time(date, timeZone = this._hass.config?.time_zone, as = "") {
    const f = this._hass.locale?.time_format, lang = f === "system" ? undefined : this._hass.locale?.language || "en-GB";
    const hour12 = f === "12" ? true : f === "24" ? false : !!new Intl.DateTimeFormat(lang, { hour: "numeric" }).resolvedOptions().hour12;
    const parts = new Intl.DateTimeFormat(lang, { hour: hour12 ? "numeric" : "2-digit", minute: "2-digit", hour12, timeZone }).formatToParts(date);
    const get = (type) => parts.find((p) => p.type === type)?.value || "";
    const half = get("dayPeriod").toLowerCase().replace(/[^\p{L}]/gu, "");
    const clock = hour12 && as === "short" && get("minute") === "00" ? get("hour") : `${get("hour")}:${get("minute")}`;
    return as === "parts" ? [clock, half] : half ? `${clock} ${half}` : clock;
  }

  moreInfo(entityId) {
    this.dispatchEvent(new CustomEvent("hass-more-info", { bubbles: true, composed: true, detail: { entityId } }));
  }

  /** Show the first logo that loads. Home Assistant serves them; its public brand site is the fallback. */
  async logo(...domains) {
    const img = this.$(".by img"), tries = [this.config.logo];
    if (!this.config.logo) {
      let token;
      try { ({ token } = await this._hass.callWS({ type: "brands/access_token" })); } catch { /* Older Home Assistant. */ }
      for (const d of domains.filter(Boolean)) {
        if (token) tries.push(`/api/brands/integration/${d}/icon.png?placeholder=no&token=${encodeURIComponent(token)}`);
        tries.push(`https://brands.home-assistant.io/${d}/icon.png`);
      }
    }
    const next = () => { const src = tries.shift(); if (src) img.src = src; else if (tries.length) next(); else img.hidden = true; };
    img.onload = () => { img.hidden = false; };
    img.onerror = next;
    next();
  }

  watch() { return []; }
  getCardSize() { return 4; }
  getGridOptions() { return { columns: 12, rows: 4, min_columns: 6, min_rows: 4 }; }

  static need = [];
  static css = "";
  static form(...fields) {
    return { schema: fields, computeLabel: (f) => LABEL[f.name]?.[0] ?? f.name, computeHelper: (f) => LABEL[f.name]?.[1] };
  }
}
/* What each box in the dashboard editor is called, and a hint where the name isn't enough. */
const LABEL = {
  people: ["People", "A name is shown only when exactly one of them is home."],
  floors: ["Floors", "Top floor first. Filled in from your Home Assistant areas when you add the card."],
  hold_seconds: ["Seconds a room stays \u201cnow\u201d after movement"],
  keep_minutes: ["Minutes a room stays \u201clast seen\u201d"],
  homes: ["Homes", "Exactly two."],
  machines: ["Machines", "Each needs a power sensor, such as one from a smart plug."],
  keep_hours: ["Hours that finished clothes stay on the line"],
  today: ["Today's prices", "Octopus Energy's \u201ccurrent day rates\u201d event. If it isn't listed, enable it in the integration."],
  tomorrow: ["Tomorrow's prices", "The \u201cnext day rates\u201d event."],
  rate: ["Price now", "Found by itself with Octopus Energy."],
  cost: ["Running total of cost"],
  supplier: ["Supplier name"], tariff: ["Tariff name"], logo: ["Logo address", "Leave empty to use the integration's own logo."],
  battery: ["Battery %"], range: ["Range"], plugged: ["Plugged in"], power: ["Charging power"],
  charging: ["Charging now", "Something that is on while power flows."],
  target: ["Charge limit"], battery_kwh: ["Energy for 0 to 100% (kWh)", "Needed for the time left."],
  odometer: ["Odometer"], session: ["Energy added in this charge"], updated: ["Car last heard from"],
  name: ["Name"], picture: ["Picture address", "Your own image with a transparent background, facing right, such as /local/my-car.png."],
  paint: ["Paint colour", "For the built-in car. Pick one or type a CSS colour such as #7a1f2b."],
  solar: ["Solar power now", "Leave empty if there are no panels."], forecast: ["Expected today (kWh)", "From a solar forecast integration."],
  energy: ["Solar meter (kWh)", "A total that keeps growing. Only needed without the box above."],
  soc: ["Battery %", "Leave empty if there is no battery."], battery_power: ["Battery power"], battery_reserve: ["Battery reserve", "The % it stops at. 0 if left empty."], battery_inverted: ["Battery power is above zero while it charges"],
  grid: ["Grid power"], grid_inverted: ["Grid power is above zero while you sell"], home: ["Home use", "Worked out from the others if left empty."],
  fault: ["Inverter fault"], weather: ["Weather at the panels"], time_zone: ["Time zone of the panels", "Only if they are somewhere else, such as Asia/Tokyo."], scene: ["Scenery"],
  days: ["Days until collection"], kind: ["Which bin"], colour: ["Bin colour"],
  kerb: ["Bin is at the kerb", "A toggle helper. The card's button switches it."],
};
/** A list with its own small form per item. Home Assistant versions without that show a YAML box instead. */
const list = (name, label, fields) => ({ name, required: true, selector: { object: { multiple: true, label_field: label, fields } } });
const field = (label, selector, required = false) => ({ label, selector, required });
const TEXT = { text: {} };
const oneOf = (domain, device_class, multiple) => ({ entity: { filter: { domain, ...(device_class && { device_class }) }, ...(multiple && { multiple }) } });
const count = (name, max) => ({ name, selector: { number: { min: 1, max, mode: "box" } } });
const pick = (name, domain, required = false) => ({ name, required, selector: { entity: domain ? { domain } : {} } });

/* ---------- devices: one row per device in a room's window ---------- */

const ICON = {
  light: '<path d="M11 1h2v5h-2z"/><path d="M8 6h8l5 11H3z"/><path d="M9 19h6a3 3 0 0 1-6 0z"/>',
  climate: '<path d="M2 4h20v9H2z"/><path d="M5 16h2l-1 5H4zM11 16h2v5h-2zM17 16h2l1 5h-2z"/>',
  tv: '<path d="M2 4h20v13H2z"/><path d="M8 19h8v2H8z"/>',
  media_player: '<path d="M6 2h12v20H6zM12 5a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm0 6a4 4 0 1 0 0 8 4 4 0 0 0 0-8z" fill-rule="evenodd"/>',
  fan: '<path d="M12 11C8 9 8 2 12 2s4 5 0 9zM13 12c2-4 9-4 9 0s-5 4-9 0zM12 13c4 2 4 9 0 9s-4-5 0-9zM11 12c-2 4-9 4-9 0s5-4 9 0z"/>',
  other: '<path d="M12 3a9 9 0 0 1 9 9c0 3-1 5-3 7H6c-2-2-3-4-3-7a9 9 0 0 1 9-9zm4 4-5 5a2 2 0 1 0 2 2z" fill-rule="evenodd"/>',
  cold: '<path d="M6 1h12v8H6zM6 11h12v12H6z"/>',
  switch: '<path d="M8 2h2v6H8zM14 2h2v6h-2z"/><path d="M5 8h14v4a7 7 0 0 1-6 7v4h-2v-4a7 7 0 0 1-6-7z"/>',
};
/* Kinds a row can control. Any other kind shows its state, and a tap opens Home Assistant's window for it. */
const KINDS = ["light", "fan", "climate", "media_player", "switch", "input_boolean"];
/* Controlled in Home Assistant's own window. */
const ELSEWHERE = ["cover", "lock", "vacuum", "humidifier", "water_heater", "valve", "lawn_mower"];
const MODE = { off: "Off", auto: "Auto", heat_cool: "Auto", cool: "Cool", heat: "Heat", dry: "Dry", fan_only: "Fan" };
const sentence = (v) => { const t = String(v).replace(/_/g, " "); return t.charAt(0).toUpperCase() + t.slice(1); };

/** A device row: what it is, what it is doing, and the controls that suit it. Everything else is in Home Assistant's own window. */
class Device {
  constructor(card, conf) {
    this.card = card;
    this.conf = typeof conf === "string" ? { entity: conf } : conf;
    this.id = this.conf.entity;
    this.kind = this.id.split(".")[0];
    this.want = {};
    const el = this.el = document.createElement("div");
    el.className = "dev";
    el.innerHTML = `<button class="what"><svg viewBox="0 0 24 24" aria-hidden="true"></svg><span><b></b><i></i></span></button>
      <button class="flip" role="switch" hidden></button><input type="range" min="1" max="100" hidden>
      <div class="modes" hidden></div><div class="step" hidden><button>&minus;</button><output></output><button>+</button></div>`;
    const q = (x) => el.querySelector(x);
    q(".what").addEventListener("click", () => card.details(this.id));
    q(".flip").addEventListener("click", () => {
      const on = !this.on();
      /* For a freezer or a router: switching off takes a second tap within four seconds. */
      if (!on && this.conf.confirm && !this.sure) {
        this.sure = setTimeout(() => { this.sure = null; this.sync(); }, 4000);
        return this.sync();
      }
      clearTimeout(this.sure); this.sure = null;
      this.ask("on", on, this.kind === "media_player" ? this.kind : "homeassistant", on ? "turn_on" : "turn_off");
    });
    q("input").addEventListener("change", (e) => {
      const v = Number(e.target.value);
      if (this.kind === "light") this.ask("level", v, "light", "turn_on", { brightness_pct: v });
      else if (this.kind === "fan") this.ask("level", v, "fan", "set_percentage", { percentage: v });
      else this.ask("level", v, "media_player", "volume_set", { volume_level: v / 100 });
    });
    q(".step").addEventListener("click", (e) => {
      const b = e.target.closest("button"), a = this.state?.attributes || {};
      if (!b) return;
      const up = b !== b.parentElement.firstElementChild;
      if (this.kind === "media_player") return this.ask("", 0, this.kind, up ? "volume_up" : "volume_down");
      const step = a.target_temp_step || 0.5, now = this.get("temp", a.temperature);
      const t = clamp(now + (up ? step : -step), a.min_temp ?? 5, a.max_temp ?? 35);
      this.hold("temp", t);
      /* Several quick taps are one request. */
      clearTimeout(this.wait);
      this.wait = setTimeout(() => this.ask("temp", t, "climate", "set_temperature", { temperature: t }), 600);
    });
  }
  get state() { return this.card.hass.states[this.id]; }
  /* What was just asked for is shown at once, until the device answers or six seconds pass. */
  hold(key, value) { this.want[key] = { value, until: Date.now() + 6000 }; clearTimeout(this.late); this.late = setTimeout(() => this.sync(), 6100); this.sync(); }
  get(key, real) {
    const w = this.want[key];
    if (w && (w.value === real || Date.now() > w.until)) delete this.want[key];
    return this.want[key] ? this.want[key].value : real;
  }
  async ask(key, value, domain, service, data = {}) {
    this.hold(key, value);
    try { await this.card.hass.callService(domain, service, { entity_id: this.id, ...data }); }
    catch { delete this.want[key]; this.sync(); /* Home Assistant shows its own message. */ }
  }
  on() { return this.get("on", !!this.state && (KINDS.includes(this.kind) || ["on", "open", "unlocked"].includes(this.state.state)) && !["off", "standby", "unavailable", "unknown"].includes(this.state.state)); }
  sync() {
    const s = this.state, a = s?.attributes || {}, c = this.conf, k = this.kind, q = (x) => this.el.querySelector(x);
    const dead = !s || s.state === "unavailable", tv = k === "media_player" && ["tv", "receiver"].includes(a.device_class), f = a.supported_features || 0;
    const on = !dead && this.on(), mode = this.get("mode", s?.state);
    const icon = ICON[c.icon || (tv ? "tv" : KINDS.includes(k) ? k : "other")] || ICON.switch;
    if (this.icon !== icon) q("svg").innerHTML = this.icon = icon;
    this.el.classList.toggle("on", on);
    this.el.classList.toggle("dead", dead);
    q("b").textContent = c.name || a.friendly_name || this.id;

    const flip = q(".flip");
    flip.hidden = c.locked || !(["light", "switch", "input_boolean", "fan"].includes(k) || tv);
    flip.disabled = dead || (tv && !(f & (on ? 256 : 128)));
    flip.setAttribute("aria-checked", String(on));
    flip.setAttribute("aria-label", q("b").textContent);
    this.el.classList.toggle("sure", !!this.sure);

    const range = q("input");
    const real = k === "light" ? ((a.supported_color_modes || []).some((m) => m !== "onoff") && a.brightness != null ? Math.max(1, Math.round(a.brightness / 2.55)) : null)
      : k === "fan" ? (f & 1 ? a.percentage : null) : k === "media_player" && f & 4 && a.volume_level != null ? Math.round(a.volume_level * 100) : null;
    const level = this.get("level", real);
    range.hidden = c.locked || !on || real == null;
    if (!range.hidden && !range.matches(":active")) range.value = level;
    range.style.setProperty("--v", `${range.value}%`);
    range.setAttribute("aria-label", `${q("b").textContent} ${k === "light" ? "brightness" : k === "fan" ? "speed" : "volume"}`);

    const modes = q(".modes"), list = k === "climate" ? a.hvac_modes || [] : [];
    modes.hidden = dead || !list.length;
    if (this.list !== list.join()) {
      this.list = list.join();
      modes.replaceChildren(...list.map((m) => {
        const b = document.createElement("button");
        b.textContent = MODE[m] || sentence(m); b.dataset.mode = m;
        b.addEventListener("click", () => this.ask("mode", m, "climate", "set_hvac_mode", { hvac_mode: m }));
        return b;
      }));
    }
    modes.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mode === mode)));
    const temp = this.get("temp", a.temperature);
    /* Many TVs only take "louder" and "quieter", so they get buttons where a speaker gets a slider. */
    const loud = k === "media_player" && on && real == null && !!(f & 1024), warm = !dead && k === "climate" && !["off", "fan_only"].includes(mode) && typeof temp === "number";
    q(".step").hidden = !loud && !warm;
    q(".step").classList.toggle("wide", loud);
    q("output").textContent = warm ? `${temp}\u00b0` : a.volume_level != null ? `Volume ${Math.round(a.volume_level * 100)}` : "Volume";
    q(".step").firstElementChild.setAttribute("aria-label", warm ? "Cooler" : "Quieter");
    q(".step").lastElementChild.setAttribute("aria-label", warm ? "Warmer" : "Louder");

    const watts = this.card.watts(c.power);
    const doing = !KINDS.includes(k) ? (!s ? "" : s.state === "unknown" ? "No reading" : this.card.hass.formatEntityState?.(s) ?? sentence(s.state))
      : k === "climate" ? (MODE[mode] || sentence(mode)) : k === "media_player" ? (on ? a.media_title || (tv && a.source) || (s.state === "on" ? "On" : sentence(s.state)) : "Off")
      : on ? (range.hidden ? "On" : `On, ${level}%`) : s && !["on", "off"].includes(s.state) ? sentence(s.state) : "Off";
    q("i").textContent = dead ? "Not responding" : this.sure ? "Tap again to switch it off" : flip.disabled && !on ? "Off. Turn it on at the TV." : watts === null ? doing : `${doing}, using ${Math.round(watts)} W`;
  }
}

/* ---------- 1. house: every room, coloured by how warm it is ---------- */

const HEAT = [[15, "#8db6e0"], [18, "#9fd0d6"], [20, "#f7dd8a"], [22, "#f6b765"], [24, "#f08a5d"], [27, "#e2634f"]];
const heat = (t) => {
  if (t === null) return "#d9dce3";
  let i = HEAT.findIndex(([v]) => t < v);
  if (i === 0) return HEAT[0][1];
  if (i < 0) return HEAT.at(-1)[1];
  const [a, ca] = HEAT[i - 1], [b, cb] = HEAT[i];
  const part = (c, k) => parseInt(c.slice(1 + k * 2, 3 + k * 2), 16);
  const f = (t - a) / (b - a);
  return `rgb(${[0, 1, 2].map((k) => Math.round(part(ca, k) + (part(cb, k) - part(ca, k)) * f)).join(",")})`;
};

/** "Living room" -> "in the living room", "Sam's room" -> "in Sam's room". A room can set its own words with "place". */
const placed = (r) => r.place || (/['\u2019]s\b/.test(r.name) ? `in ${r.name}` : `in the ${r.name.charAt(0).toLowerCase()}${r.name.slice(1)}`);

class CraneHouse extends CraneCard {
  static need = ["floors"];
  static tick = 15000;
  static css = `
    :host { --stock:#2f6f8f; --on:#fff; --under:#f08a5d; } :host([dark]) { --stock:#1c4559; }
    ha-card { padding-bottom:0; }
    .house { margin:14px 18px 0; flex:1; display:flex; flex-direction:column; }
    .roof { display:block; width:calc(100% + 16px); margin:0 -8px; height:44px; }
    .walls { flex:1; display:grid; gap:6px; padding:6px 6px 0; background:var(--paper); box-shadow:0 0 0 1px rgba(20,24,48,.06), 4px 0 0 var(--shade); }
    .floor { display:grid; grid-auto-flow:column; grid-auto-columns:minmax(0,1fr); gap:6px; }
    .cell { position:relative; display:grid; }
    .room { position:relative; min-width:0; min-height:78px; overflow:hidden; border:0; padding:8px 9px; text-align:left; color:var(--ink);
      background:var(--heat,#d9dce3); box-shadow:inset 0 4px 0 rgba(20,24,48,.16), inset 3px 0 0 rgba(20,24,48,.08);
      display:flex; flex-direction:column; justify-content:flex-end; transition:background 1.2s; }
    .room:focus-visible { outline-color:var(--ink); border-radius:0; }
    .room b { font:400 24px/1 var(--cut); }
    .room span { font-size:13px; line-height:1.2; }
    /* The lamp is its own button beside the room's, so a tap on it switches the light and a tap elsewhere opens the reading. */
    .bulb { position:absolute; top:0; right:0; width:46px; height:46px; padding:0; border:0; background:none; cursor:pointer; -webkit-tap-highlight-color:transparent; }
    .bulb:focus-visible { outline-color:var(--ink); }
    .lamp { position:absolute; top:0; right:8px; width:28px; height:38px; transform-origin:50% 0; }
    .lamp .beam { opacity:0; transition:opacity .4s; } .lamp .shade { fill:rgba(27,36,64,.62); transition:fill .4s; }
    .lit .lamp .beam { opacity:.75; } .lit .lamp .shade { fill:#1b2440; }
    .bulb:hover .lamp { animation:swing .9s ease-in-out; } .busy .bulb .lamp { animation:swing .9s ease-in-out infinite; }
    .bulb:disabled { cursor:default; opacity:.35; } .bulb:disabled .lamp { animation:none; }
    @keyframes swing { 25% { transform:rotate(7deg); } 75% { transform:rotate(-7deg); } }
    .who { position:absolute; opacity:0; transition:opacity .5s, transform .5s; right:8px; bottom:0; width:30px; height:46px; transform:translateY(20px); overflow:visible; }
    .home .who,.left .who { opacity:1; transform:none; }
    .left .who { opacity:.38; }
    .home .who g { transform-box:fill-box; transform-origin:50% 100%; animation:sway 1.6s ease-in-out infinite alternate; }
    @keyframes sway { from { transform:rotate(-4deg); } to { transform:rotate(4deg); } }
    .when { position:absolute; left:8px; top:10px; padding:3px 8px; border-radius:9px; background:var(--ink); color:#fff; font-size:12px !important; font-weight:600; opacity:0; transition:opacity .5s; }
    .home .when,.left .when { opacity:1; } .left .when { background:rgba(27,36,64,.62); }
    .home { box-shadow:inset 0 0 0 3px var(--ink); }
    dialog { width:min(420px,calc(100vw - 24px)); max-height:86vh; padding:0; border:0; border-radius:24px; background:var(--heat,#f4e2c4); color:#1b2440; overflow:auto; overscroll-behavior:contain;
      font-family:var(--ha-font-family-body,var(--paper-font-body1_-_font-family,system-ui,sans-serif)); box-shadow:0 6px 0 rgba(20,24,48,.35); }
    dialog[open] { animation:unfold .28s cubic-bezier(.2,.8,.3,1); }
    dialog::backdrop { background:rgba(20,24,48,.6); }
    dialog :focus-visible { outline-color:#1b2440; outline-offset:2px; }
    @keyframes unfold { from { transform:perspective(900px) rotateX(-38deg) translateY(-18px); opacity:0; } }
    .top { display:flex; gap:12px; align-items:flex-start; padding:20px 20px 14px; }
    .top div { flex:1; min-width:0; } .top h2 { font-size:34px; text-shadow:.035em .055em 0 rgba(255,253,248,.75); }
    .top p { font-size:15px; } .top .air { padding:0; border:0; background:none; text-align:left; text-decoration:underline; text-underline-offset:3px; cursor:pointer; }
    .shut { width:44px; height:44px; flex:none; border:0; border-radius:50%; background:#1b2440; color:#fff; font-size:22px; line-height:1; cursor:pointer; }
    .devs { display:grid; gap:8px; padding:0 12px 14px; }
    .dev { display:grid; grid-template-columns:minmax(0,1fr) auto; align-items:center; gap:0 10px; padding:8px 12px 8px 8px; border-radius:16px; background:#fffdf8; box-shadow:0 3px 0 rgba(20,24,48,.18); }
    .what { display:flex; align-items:center; gap:10px; min-width:0; min-height:46px; padding:0; border:0; background:none; text-align:left; cursor:pointer; }
    .what svg { flex:none; width:42px; height:42px; padding:9px; border-radius:12px; background:#e3e6ec; fill:#66708c; transition:background .3s, fill .3s; }
    .on .what svg { background:#ffd66b; fill:#1b2440; }
    .what span { min-width:0; } .what b { display:block; font-size:16px; font-weight:600; line-height:1.25; }
    .what i { display:block; font-size:13px; font-style:normal; line-height:1.3; color:#4c5573; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .dead .what { opacity:.6; }
    .dev [hidden] { display:none; }
    .flip { position:relative; width:56px; height:32px; padding:0; border:0; border-radius:16px; background:#b9bfce; cursor:pointer; transition:background .25s; }
    .flip::before { content:""; position:absolute; left:4px; top:4px; width:24px; height:24px; border-radius:50%; background:#fff; box-shadow:0 2px 0 rgba(20,24,48,.25); transition:transform .25s; }
    .flip[aria-checked=true] { background:#1f8a70; } .flip[aria-checked=true]::before { transform:translateX(24px); }
    .sure .flip { background:#c4473a !important; } .sure .what i { color:#a5352a; font-weight:600; }
    .flip:disabled { opacity:.4; cursor:default; }
    .dev input { grid-column:1/-1; width:100%; height:36px; margin:2px 0 0; background:none; appearance:none; -webkit-appearance:none; cursor:pointer; touch-action:pan-y; }
    .dev input::-webkit-slider-runnable-track { height:12px; border-radius:6px; background:linear-gradient(90deg,#f4b63f var(--v),#dfe3ea var(--v)); }
    .dev input::-moz-range-track { height:12px; border-radius:6px; background:linear-gradient(90deg,#f4b63f var(--v),#dfe3ea var(--v)); }
    .dev input::-webkit-slider-thumb { -webkit-appearance:none; width:26px; height:26px; margin-top:-7px; border-radius:50%; background:#1b2440; }
    .dev input::-moz-range-thumb { width:26px; height:26px; border:0; border-radius:50%; background:#1b2440; }
    .step { display:flex; align-items:center; gap:6px; } .step output { min-width:58px; text-align:center; font:400 24px/1 var(--cut); }
    .step button { width:44px; height:44px; border:0; border-radius:50%; background:#e3e6ec; font-size:22px; line-height:1; cursor:pointer; }
    .step.wide { grid-column:1/-1; justify-content:space-between; margin-top:4px; } .wide output { font-size:18px; }
    .modes { grid-column:1/-1; order:3; display:flex; flex-wrap:wrap; gap:5px; margin-top:8px; }
    .modes button { flex:1; min-width:48px; min-height:40px; padding:0 4px; border:0; border-radius:12px; background:#e3e6ec; font-size:14px; cursor:pointer; }
    .modes button[aria-pressed=true] { background:#1b2440; color:#fff; }
    .none { margin:0 8px 6px; }
    .devs[hidden] { display:none; }
    .rest { display:block; width:calc(100% - 24px); min-height:44px; margin:0 12px 14px; border:2px solid #1b2440; border-radius:14px; background:none; font-size:15px; font-weight:600; cursor:pointer; }
    .ground { height:12px; background:#7fae6a; box-shadow:inset 0 3px 0 rgba(255,255,255,.18); }
    :host([dark]) .ground { background:#4d7343; } :host([dark]) { --paper:#e9e6df; }
  `;
  static getConfigForm() {
    const rooms = { object: { multiple: true, label_field: "name", fields: {
      name: field("Name", TEXT, true), temperature: field("Temperature", oneOf("sensor", "temperature")), humidity: field("Humidity", oneOf("sensor", "humidity")),
      presence: field("Movement", oneOf("binary_sensor", undefined, true)), light: field("Lights", oneOf("light", undefined, true)), area: field("Area", { area: {} }),
    } } };
    const form = this.form(list("floors", "name", { name: field("Name", TEXT), rooms: field("Rooms", rooms, true) }),
      { name: "people", selector: { entity: { domain: "person", multiple: true } } }, count("hold_seconds", 3600), count("keep_minutes", 1440));
    /* The form's pickers can't open a single entity where they expect a list. Such a card stays in the code editor. */
    form.assertConfig = (c) => {
      if (c.floors?.some((f) => f.rooms?.some((r) => [r.presence, r.light].some((v) => typeof v === "string")))) throw new Error("To use the form, write presence and light as lists, such as [light.lamp]");
    };
    return form;
  }
  /** Start from the areas and floors already set up in Home Assistant: top floor first, up to three rooms side by side. */
  static getStubConfig(hass) {
    const { states, areas = {}, floors = {}, devices = {}, entities = {} } = hass;
    const cls = (id) => states[id]?.attributes.device_class, some = (l) => (l.length ? l : undefined);
    const cold = /fridge|freez|oven|kettle|boiler|water|cylinder|radiator|cpu|chip|processor|battery|device|target/i;
    const rooms = Object.values(areas).map((a) => {
      const ids = Object.values(entities).filter((e) => (e.area_id || devices[e.device_id]?.area_id) === a.area_id && !e.hidden && !e.entity_category && states[e.entity_id]).map((e) => e.entity_id).sort();
      const sensor = (c) => a[`${c}_entity_id`] || ids.find((id) => id.startsWith("sensor.") && cls(id) === c && !cold.test(id));
      const room = { name: a.name, temperature: sensor("temperature"), humidity: sensor("humidity"),
        presence: some(ids.filter((id) => id.startsWith("binary_sensor.") && ["motion", "occupancy", "presence"].includes(cls(id)))), light: some(ids.filter((id) => id.startsWith("light."))) };
      return { floor: floors[a.floor_id], room: Object.fromEntries(Object.entries(room).filter(([, v]) => v)) };
    }).filter(({ room }) => room.temperature || room.presence || room.light);
    if (!rooms.length) return { floors: [{ rooms: [{ name: "Living room" }, { name: "Kitchen" }] }] };
    const level = (f) => f?.level ?? 0, groups = new Map();
    rooms.forEach(({ floor, room }) => groups.set(floor, [...(groups.get(floor) || []), room]));
    return { floors: [...groups].sort(([a], [b]) => !a - !b || level(b) - level(a)).flatMap(([floor, all]) => {
      const rows = Math.ceil(all.length / 3), per = Math.ceil(all.length / rows);
      return Array.from({ length: rows }, (_, i) => ({ ...(floor && { name: floor.name }), rooms: all.slice(i * per, (i + 1) * per) }));
    }) };
  }
  check(c) { if (!c.floors.every((f) => Array.isArray(f.rooms) && f.rooms.length)) throw new Error("Paper Cranes: every floor needs a list of rooms"); }
  watch(c) { return c.floors.flatMap((f) => f.rooms.flatMap((r) => [r.temperature, r.humidity, r.presence, r.light, ...(r.devices || []).map((d) => [d.entity ?? d, d.power])].flat(2))).concat(c.people || []); }
  build(c) {
    const lamp = svg("0 0 40 54", `<path class="beam" d="M8 22h24l8 32H0z" fill="#fff3b0"/><path class="shade" d="M19 0h2v10h6l6 13H7l6-13h6z"/>`, "lamp");
    const who = svg("0 0 24 36", `<g><path d="M1 36c0-14 4-20 11-20s11 6 11 20z" fill="#1b2440"/><path d="M3 36c0-12 3-18 9-18s9 6 9 18z" fill="#c25a49"/><circle cx="12" cy="9" r="7.5" fill="#1b2440"/><path d="M6.500 10a5.500 5.500 0 0 0 11 0c-3 0-6-1-7-3-1 2-2 3-4 3z" fill="#f3c9a5"/></g>`, "who");
    return `<div class="say"><h2></h2><p></p></div>
      <div class="house">
        ${svg("0 0 400 44", `<path d="M300 2h30v34h-30z" fill="#8c3f36"/><path d="M295 0h40v7h-40z" fill="#a94d40"/><path d="M0 44 46 8h308l46 36z" fill="#c25a49"/><path d="M0 44 9 37h382l9 7z" fill="#a94d40"/>`, "roof", "none")}
        <div class="walls">${c.floors.map((f) => `<div class="floor">${f.rooms.map((r) =>
          `<div class="cell"><button class="room tap" aria-haspopup="dialog">${who}<span class="when"></span><b></b><span>${esc(r.name)}</span></button>${[r.light ?? []].flat().length ? `<button class="bulb">${lamp}</button>` : ""}</div>`).join("")}</div>`).join("")}</div>
      </div><div class="ground"></div>`;
  }
  /** A window onto one room: its readings and every device listed for it. A room with no list shows its lights. */
  open(i) {
    const r = this.config.floors.flatMap((f) => f.rooms)[i], box = this.box;
    box.innerHTML = `<div class="top"><div><h2>${esc(r.name)}</h2><p><button class="air"></button><span class="here"></span></p></div><button class="shut" aria-label="Close">&times;</button></div><div class="devs"></div>`;
    box.setAttribute("aria-label", r.name);
    box.querySelector(".shut").addEventListener("click", () => box.close());
    box.querySelector(".air").addEventListener("click", () => this.details(r.temperature));
    this.devices = (r.devices || [r.light ?? []].flat()).map((d) => new Device(this, d));
    if (this.devices.length) box.querySelector(".devs").append(...this.devices.map((d) => d.el));
    else box.querySelector(".devs").innerHTML = `<p class="none">Nothing to control in here yet. Add devices to this room in the card's settings.</p>`;
    const more = this.rest(r);
    if (more.length) {
      const b = document.createElement("button"), list = document.createElement("div"), mine = this.devices;
      const label = () => { b.textContent = list.hidden ? `Show ${more.length} more` : "Show less"; b.setAttribute("aria-expanded", String(!list.hidden)); };
      b.className = "rest"; list.className = "devs"; list.hidden = true; label();
      b.addEventListener("click", () => {
        const extra = list.hidden ? more.map((entity) => new Device(this, { entity, confirm: true })) : [];
        this.devices = mine.concat(extra);
        this.ids = this.mine().concat(extra.map((d) => d.id));
        list.replaceChildren(...extra.map((d) => d.el));
        list.hidden = !extra.length;
        label();
        this.update();
      });
      box.append(b, list);
    }
    this.inside = i;
    box.showModal();
    this.update();
  }
  mine() { return this.watch(this.config).filter(Boolean); }
  /** What else can be controlled in this room's area, minus settings, hidden things and anything already on the card. */
  rest(r) {
    const { areas = {}, devices = {}, entities = {}, states } = this._hass;
    const plain = (v) => String(v).toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
    const area = r.area ?? Object.values(areas).find((a) => plain(a.name) === plain(r.name))?.area_id;
    if (!area) return [];
    const used = new Set(this.mine()), kind = (id) => id.split(".")[0];
    const rank = (id) => [...KINDS, ...ELSEWHERE].indexOf(kind(id));
    /* A TV that is off and can't be woken from here has nothing to offer. */
    const usable = ({ state, attributes: a }, k) => !["unavailable", "unknown"].includes(state) && (k !== "media_player" || state !== "off" || (a.supported_features & 128));
    const name = (id) => states[id].attributes.friendly_name || id;
    return Object.values(entities).filter((e) => (e.area_id || devices[e.device_id]?.area_id) === area && !e.hidden && !e.entity_category
      && states[e.entity_id] && !used.has(e.entity_id) && rank(e.entity_id) >= 0 && usable(states[e.entity_id], kind(e.entity_id)))
      .map((e) => e.entity_id).sort((a, b) => rank(a) - rank(b) || name(a).localeCompare(name(b)));
  }
  /** Home Assistant's own window. Ours closes first, or it would sit on top. */
  details(id) { this.box.close(); if (id) this.moreInfo(id); }
  /** Keep the open window in step with the house. */
  look(r, el, t, home) {
    const box = this.box, wet = this.num(r.humidity);
    box.style.setProperty("--heat", el.style.getPropertyValue("--heat"));
    box.querySelector(".air").textContent = t === null ? "No temperature reading" : `${t.toFixed(1)}°${wet === null ? "" : ` and ${Math.round(wet)}% humidity`}`;
    box.querySelector(".here").textContent = home ? ". Someone is here now." : "";
    this.devices.forEach((d) => d.sync());
  }
  /** When was each movement sensor last on? "last_changed" can't say, because a restart resets it. Asked once, then watched. */
  async pastMoves() {
    this.moved = {};
    const ids = [...new Set(this.config.floors.flatMap((f) => f.rooms.flatMap((r) => r.presence ?? [])))], moved = this.moved;
    if (!ids.length || !this._hass.callWS) return;
    try {
      const res = await this._hass.callWS({ type: "history/history_during_period", start_time: new Date(Date.now() - (this.config.keep_minutes ?? 30) * 6e4).toISOString(), entity_ids: ids, minimal_response: true, no_attributes: true });
      for (const id of ids) (res?.[id] || []).forEach((s, i, list) => {
        if (s.s === "on") moved[id] = Math.max(moved[id] || 0, list[i + 1] ? list[i + 1].lu * 1000 : Date.now());
      });
      if (moved === this.moved) this.update();
    } catch { /* No history: the card starts with what it sees from now on. */ }
  }
  wire() {
    this.moved = null;
    const rooms = this.config.floors.flatMap((f) => f.rooms);
    const box = this.box = document.createElement("dialog");
    this.inside = null;
    box.addEventListener("close", () => { this.inside = null; this.ids = this.mine(); this.seen = null; });
    box.addEventListener("click", (e) => { if (e.target === box) box.close(); });
    this.shadowRoot.append(box);
    this.shadowRoot.querySelectorAll(".room").forEach((el, i) => el.addEventListener("click", () => this.open(i)));
    this.shadowRoot.querySelectorAll(".cell").forEach((el, i) => el.querySelector(".bulb")?.addEventListener("click", () => this.flip(rooms[i], el)));
  }
  /** Any light on: turn the room off. None on: turn every light that can be reached on. */
  async flip(r, el) {
    if (el.classList.contains("busy")) return;
    const ids = [r.light].flat().filter((id) => this.raw(id));
    if (!ids.length) return;
    const lit = ids.some((id) => this.on(id));
    el.classList.add("busy");
    /* A light that never answers must not lock its own switch. */
    setTimeout(() => el.classList.remove("busy"), 4000);
    try { await this._hass.callService("homeassistant", lit ? "turn_off" : "turn_on", { entity_id: ids }); }
    catch { /* Home Assistant shows its own message when a service fails. */ }
    el.classList.remove("busy");
  }
  update() {
    if (!this.moved) this.pastMoves();
    const rooms = this.config.floors.flatMap((f) => f.rooms);
    const els = this.shadowRoot.querySelectorAll(".room");
    const known = [], here = [], hold = (this.config.hold_seconds ?? 60) * 1e3, keep = (this.config.keep_minutes ?? 30) * 6e4;
    /* Movement sensors drop out between movements, so a room stays "now" for a short while after the last one. */
    const seen = rooms.map((r) => {
      let ago = Infinity;
      for (const id of [r.presence ?? []].flat()) {
        const s = this.raw(id);
        if (s?.state === "on") { this.moved[id] = Date.now(); return 0; }
        if (this.moved[id]) ago = Math.min(ago, Date.now() - this.moved[id]);
      }
      return ago < hold ? 0 : ago < keep ? ago : null;
    });
    const latest = Math.min(...seen.filter((s) => s !== null));
    rooms.forEach((r, i) => {
      const t = this.num(r.temperature), el = els[i];
      const lit = [r.light ?? []].flat().some((id) => this.on(id)), home = seen[i] === 0, left = latest > 0 && seen[i] === latest;
      if (home || left) here.push(r);
      if (t !== null) known.push({ name: r.name, t });
      el.style.setProperty("--heat", heat(t));
      const cell = el.parentElement, bulb = cell.querySelector(".bulb");
      cell.classList.toggle("lit", lit);
      if (bulb) {
        bulb.disabled = ![r.light].flat().some((id) => this.raw(id));
        bulb.setAttribute("aria-pressed", String(lit));
        bulb.title = bulb.disabled ? "Light not responding" : lit ? "Turn light off" : "Turn light on";
        bulb.setAttribute("aria-label", `${r.name}: ${bulb.title.toLowerCase()}`);
      }
      el.classList.toggle("home", home);
      el.classList.toggle("left", left);
      const when = el.querySelector(".when"), tag = home ? "now" : left ? duration(latest) : "";
      if (tag) when.textContent = tag;
      el.querySelector("b").textContent = t === null ? "No reading" : `${t.toFixed(1)}°`;
      el.setAttribute("aria-label", [r.name, t === null ? "no reading" : `${t.toFixed(1)} degrees`, lit && "light on", home && "someone is here now"].filter(Boolean).join(", "));
      if (this.inside === i) this.look(r, el, t, home);
    });
    const people = (this.config.people || []).map((id) => this.raw(id)).filter((p) => p?.state === "home");
    /* A sensor sees movement, not who it is. Use a name only when one tracked person is home. */
    const who = people.length === 1 ? (people[0].attributes.friendly_name || "").split(" ")[0] : "";
    const spots = here.map(placed);
    const head = !here.length ? "" : latest > 0 ? `${who ? `${who} was` : "Last"} ${spots[0]}`
      : here.length > 2 ? `Now in ${here.length} rooms` : `${who && here.length === 1 ? `${who} is now` : "Now"} ${spots.map((s, i) => (i ? s.replace(/^in /, "") : s)).join(" and ")}`;
    if (!known.length) return this.say(head || "No room readings", "Check the temperature sensors in this card.");
    known.sort((a, b) => a.t - b.t);
    const cold = known[0], warm = known.at(-1);
    const avg = known.reduce((s, r) => s + r.t, 0) / known.length;
    const spread = warm.t - cold.t < 1 ? "Every room is within a degree." : `${warm.name} is warmest, ${cold.name} is ${(warm.t - cold.t).toFixed(1)}° cooler.`;
    if (!head) return this.say(`${avg.toFixed(1)}° around the house`, spread);
    this.say(head, `${latest > 0 ? `${duration(latest).replace(/^a m/, "A m")} ago. ` : ""}${avg.toFixed(1)}° around the house. ${spread}`);
  }
  getCardSize() { return 3 + this.config.floors.length * 2; }
  getGridOptions() { return { columns: 12, rows: "auto", min_columns: 6 }; }
}

/* ---------- 2. price: the day as a paper skyline, with a crane at "now" ---------- */

/* The supplier is whichever integration made the price entity. Names it does not spell well are listed here. */
const SUPPLIER = { octopus_energy: "Octopus Energy", edf_energy: "EDF Energy", british_gas: "British Gas", ovo_energy: "OVO Energy", eon_next: "E.ON Next" };
const TARIFF = [[/IOG|INTELLI/, "Intelligent Octopus Go"], [/AGILE/, "Agile Octopus"], [/COSY/, "Cosy Octopus"], [/FLUX/, "Octopus Flux"], [/SILVER|TRACKER/, "Octopus Tracker"], [/(^|-)GO-/, "Octopus Go"], [/(^|-)VAR-/, "Flexible Octopus"]];

class CranePrice extends CraneCard {
  static need = ["today"];
  static tick = 30000;
  static css = `
    :host { --stock:#14594f; --on:#fff; --under:#e0559a; } :host([dark]) { --stock:#0d3f39; }
    .scene { margin:0 18px; min-height:112px; }
    .bars { position:absolute; inset:64px 0 24px; display:flex; align-items:flex-end; }
    .bars i { flex:1; background:#f4b63f; transition:height .6s; }
    .bars i.cheap { background:#8fe0b4; }
    .tag { position:absolute; bottom:29px; transform:translateX(-50%); font:400 20px/1 var(--cut); color:#1b2440; white-space:nowrap; }
    .tag.gone { color:#fff; }
    .bars i.gone { background:#2f7568; }
    .crane { position:absolute; width:78px; margin-left:-39px; transition:left 1s, bottom 1s; overflow:visible; }
    .crane .wing { transform-origin:32px 36px; }
    .now .crane .wing { animation:flap 2.4s ease-in-out infinite; }
    .pin { position:absolute; bottom:24px; width:2px; margin-left:-1px; background:#fff; }
    .hours { position:absolute; inset:auto 0 0; height:20px; display:flex; justify-content:space-between; font-size:13px; line-height:20px; font-variant-numeric:tabular-nums; }
    ha-card { padding-bottom:10px; }
    @keyframes flap { 50% { transform:scaleY(.72); } }
  `;
  static getConfigForm() { return this.form(pick("today", "event", true), pick("tomorrow", "event"), pick("rate", "sensor"), pick("cost", "sensor"), { name: "supplier", selector: { text: {} } }, { name: "tariff", selector: { text: {} } }, { name: "logo", selector: { text: {} } }); }
  static getStubConfig(hass) {
    const find = (s) => Object.keys(hass.states).find((id) => id.startsWith("event.") && id.includes("electricity") && id.includes(s));
    return { today: find("current_day_rates") || "", tomorrow: find("next_day_rates") || "" };
  }
  /* The integration names its sensors after the same meter, so the rest can be found from the price entity. */
  sibling(end) { return this.config.today.replace(/^event\./, "sensor.").replace(/_current_day_rates(_\d+)?$/, `_${end}$1`); }
  watch(c) { return [c.today, c.tomorrow, c.rate || this.sibling("current_rate"), c.cost || this.sibling("current_accumulative_cost")]; }
  /** Name and logo of the supplier's integration. */
  brand() {
    const domain = this._hass.entities?.[this.config.today]?.platform || (/octopus_energy/.test(this.config.today) ? "octopus_energy" : "");
    if (this.branded === domain) return;
    this.branded = domain;
    const title = domain && this._hass.localize?.(`component.${domain}.title`);
    this.text(".by b", this.config.supplier || SUPPLIER[domain] || title || domain.replace(/_/g, " ") || "Electricity");
    this.logo(domain);
  }
  build(c) {
    this.branded = null;
    return `<div class="say" data-more="${esc(c.today)}"><div class="by"><img alt="" hidden><span><b></b><span class="tariff"></span></span></div><h2></h2><p></p></div>
      <div class="scene"><div class="bars"></div><div class="tags"></div><div class="pin"></div>${svg("0 0 64 46", CRANE, "crane", "xMidYMid meet")}<div class="hours"></div></div>`;
  }
  rates(id) {
    return (this._hass.states[id]?.attributes.rates || [])
      .map((r) => ({ from: +new Date(r.start), to: +new Date(r.end), p: r.value_inc_vat * 100 }))
      .filter((r) => r.to > r.from && Number.isFinite(r.p));
  }
  update() {
    const today = this.rates(this.config.today), all = [...today, ...this.rates(this.config.tomorrow)].sort((a, b) => a.from - b.from);
    const now = Date.now(), cur = all.find((r) => now >= r.from && now < r.to);
    this.brand();
    const code = String(this._hass.states[this.config.today]?.attributes.tariff_code || "").toUpperCase();
    this.text(".tariff", this.config.tariff || (code && `${TARIFF.find(([re]) => re.test(code))?.[1] || code}${/FIX/.test(code) ? ", fixed" : ""}`) || "");
    const spent = this.num(this.config.cost || this.sibling("current_accumulative_cost"));
    const live = this.num(this.config.rate || this.sibling("current_rate"));
    /* The integration's own "current rate" is the price now; the half-hour list is the fallback. */
    if (cur && live !== null) cur.p = live * 100;
    const cost = spent === null ? "" : ` £${spent.toFixed(2)} so far today.`;
    this.$(".scene").style.visibility = today.length ? "" : "hidden";
    if (!today.length || !cur) return this.say("No prices yet", "Waiting for today's half-hour rates.");

    const low = Math.min(...today.map((r) => r.p)), high = Math.max(...today.map((r) => r.p));
    const cheap = (r) => high - low > 0.5 && r.p <= low + (high - low) * 0.2;
    const next = all.find((r) => r.from > now && cheap(r) !== cheap(cur));
    const pence = (p) => `${p.toFixed(1)}p`;
    if (high - low <= 0.5) this.say(`${pence(cur.p)} all day`, `The price does not change today.${cost}`);
    else if (cheap(cur)) this.say(`Cheap now, ${pence(cur.p)}`, next ? `Goes up to ${pence(next.p)} at ${this.time(next.from)}, in ${duration(next.from - now)}.${cost}` : `Stays cheap for as long as we can see.${cost}`);
    else this.say(next ? `Cheap from ${this.time(next.from)}` : `${pence(cur.p)} now`, next ? `${pence(cur.p)} now, then ${pence(next.p)} in ${duration(next.from - now)}.${cost}` : `No cheaper hours published yet.${cost}`);

    const h = (p) => 14 + 86 * (high > 0 ? clamp(p / high, 0, 1) : 0);
    const bars = this.$(".bars");
    if (bars.children.length !== today.length) bars.innerHTML = "<i></i>".repeat(today.length);
    today.forEach((r, i) => {
      const el = bars.children[i];
      el.style.height = `${h(r.p)}%`;
      el.className = `${cheap(r) ? "cheap" : ""} ${r.to <= now ? "gone" : ""}`;
    });
    const start = today[0].from, end = today.at(-1).to;
    const at = `${clamp((now - start) / (end - start), 0, 1) * 100}%`;
    /* The bars live between 64px from the top and 24px from the bottom of the scene. */
    const top = `calc(24px + (100% - 88px) * ${h(cur.p) / 100})`;
    Object.assign(this.$(".crane").style, { left: `clamp(30px, ${at}, calc(100% - 30px))`, bottom: `calc(${top} + 3px)` });
    Object.assign(this.$(".pin").style, { left: at, height: `calc((100% - 88px) * ${h(cur.p) / 100})` });
    this.$(".scene").classList.toggle("now", cheap(cur));
    /* Write the price once on each stretch that is wide enough to hold it. */
    const runs = [];
    today.forEach((r, i) => { const last = runs.at(-1); if (last && Math.abs(last.p - r.p) < 0.05) last.n++; else runs.push({ p: r.p, i, n: 1 }); });
    this.$(".tags").innerHTML = runs.filter((g) => g.n >= 9).map((g) => {
      const mid = (g.i + g.n / 2) / today.length * 100;
      /* Keep clear of the pin: slide the label into the longer side of it. */
      const pos = clamp((now - start) / (end - start), 0, 1) * 100, a = g.i / today.length * 100, b = (g.i + g.n) / today.length * 100;
      const x = pos > a && pos < b ? (pos - a > b - pos ? (a + pos) / 2 : (pos + b) / 2) : mid;
      return `<span class="tag ${x < pos ? "gone" : ""}" style="left:${x}%">${pence(g.p)}</span>`;
    }).join("");
    const marks = [0, 1, 2, 3, 4].map((k) => this.time(start + ((end - start) * k) / 4, undefined, "short")).join("|");
    if (marks !== this.marks) { this.marks = marks; this.$(".hours").innerHTML = marks.split("|").map((m) => `<span>${esc(m)}</span>`).join(""); }
  }
}

/* ---------- the view behind a card: one thing in depth, at night, with a slider through its past ---------- */

/* The one place in this set with light and reflections. */
const DEEP_CSS = `
    dialog { --go:#5fe3b0; --brand:#d08a5c; width:min(560px,calc(100vw - 20px)); max-height:92vh; padding:0; border:0; border-radius:26px; background:#0c1119; color:#eef2f6; overflow:hidden auto; overscroll-behavior:contain;
      font-family:var(--ha-font-family-body,var(--paper-font-body1_-_font-family,system-ui,sans-serif)); box-shadow:0 24px 70px rgba(0,0,0,.55); }
    dialog::backdrop { background:rgba(6,9,14,.72); }
    dialog[open] { animation:rise .45s cubic-bezier(.2,.8,.3,1); } @keyframes rise { from { transform:translateY(26px) scale(.97); opacity:0; } }
    dialog :focus-visible { outline-color:#eef2f6; outline-offset:2px; }
    .top { position:relative; z-index:3; display:flex; align-items:flex-start; padding:18px 18px 0 22px; }
    .top div { flex:1; min-width:0; } .top h2 { font-size:32px; text-shadow:none; } .top p { margin-top:4px; font-size:15px; color:#aab6c4; }
    .top h2:focus { outline:none; }
    .shut { width:44px; height:44px; flex:none; border:0; border-radius:50%; background:#1d2633; font-size:22px; line-height:1; cursor:pointer; }
    .deep { position:relative; margin-top:-26px; aspect-ratio:205/122; perspective:1100px; perspective-origin:50% 38%; overflow:hidden; touch-action:pan-y; -webkit-mask:linear-gradient(#000 72%,transparent 98%); mask:linear-gradient(#000 72%,transparent 98%); }
    .deep div { position:absolute; inset:0; transform-style:preserve-3d; }
    .tilt { transform:rotateX(var(--rx,0deg)) rotateY(var(--ry,0deg)); transition:transform .25s ease-out; }
    .drift { animation:drift 11s ease-in-out infinite alternate; } @keyframes drift { from { transform:rotateY(-2.2deg); } to { transform:rotateY(2.2deg) rotateX(.8deg); } }
    .deep svg { position:absolute; inset:0; width:100%; height:100%; overflow:visible; }
    .cell { fill:#0a0f16; fill-opacity:.62; stroke:#eef2f6; stroke-opacity:.2; stroke-width:2; transition:fill .35s, fill-opacity .35s; }
    .cell.full { fill:#eef2f6; fill-opacity:.82; } .cell.low { fill:#f0644c; } .live .cell.full { fill:var(--go); fill-opacity:.95; }
    .live .cell.next { fill:var(--go); animation:next 1.3s ease-in-out infinite; } @keyframes next { 0%,100% { fill-opacity:.12; } 55% { fill-opacity:.95; } }
    .big { position:relative; z-index:2; margin-top:-46px; text-align:center; font:400 clamp(66px,17vw,92px)/1 var(--cut); font-variant-numeric:tabular-nums; } .big small { font-size:.42em; margin-left:.08em; color:var(--brand); } .live .big small { color:var(--go); }
    .facts { display:flex; flex-wrap:wrap; justify-content:center; gap:6px clamp(12px,4vw,24px); min-height:42px; margin:6px 12px 0; padding:0; font-size:13px; color:#aab6c4; text-align:center; } .facts b { display:block; font-size:17px; font-weight:600; color:#eef2f6; } .live .facts .kwh b { color:var(--go); }
    .past { display:grid; grid-template-columns:44px 1fr; gap:0 14px; align-items:center; margin:16px 20px 0; }
    .play { width:44px; height:44px; padding:0; border:0; border-radius:50%; background:#1d2633; cursor:pointer; } .play svg { display:block; width:18px; margin:auto; fill:#eef2f6; }
    .track { position:relative; height:58px; } .track svg { position:absolute; inset:0; width:100%; height:100%; }
    .track .area { fill:#243041; } .track .line { fill:none; stroke:#8fa0b5; stroke-width:2; vector-effect:non-scaling-stroke; } .track .fed { fill:var(--go); opacity:.32; }
    .track input { position:absolute; inset:0; width:100%; height:100%; margin:0; background:none; appearance:none; -webkit-appearance:none; cursor:ew-resize; touch-action:pan-y; }
    .track input::-webkit-slider-runnable-track { height:58px; } .track input::-moz-range-track { height:58px; }
    .track input::-webkit-slider-thumb { -webkit-appearance:none; width:10px; height:58px; border-radius:5px; background:#eef2f6; box-shadow:0 0 0 3px #0c1119; } .track input::-moz-range-thumb { width:10px; height:58px; border:0; border-radius:5px; background:#eef2f6; box-shadow:0 0 0 3px #0c1119; }
    .spans { display:flex; gap:6px; margin:14px 20px 0; } .spans button { flex:1; min-height:44px; border:0; border-radius:14px; background:#161e2a; color:#aab6c4; font-size:15px; cursor:pointer; } .spans [aria-pressed=true] { background:#eef2f6; color:#0c1119; font-weight:600; }
    .sum { margin:14px 22px 22px; font-size:16px; line-height:1.5; min-height:3em; color:#cbd5e0; text-wrap:pretty; } .sum b { color:#fff; }
`;

class CraneDeep extends CraneCard {
  openers() {
    const box = this.box = document.createElement("dialog");
    box.addEventListener("close", () => { if (box.open) return; this.playing = false; removeEventListener("deviceorientation", this.onTip); box.replaceChildren(); });
    box.addEventListener("click", (e) => { if (e.target === box) box.close(); });
    this.shadowRoot.append(box);
    this.$(".scene").addEventListener("click", () => this.open());
    this.$(".say").addEventListener("click", () => this.open());
    this.$(".say").addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); this.open(); } });
  }
  /** Lay out the window: a scene that leans with the pointer, a big number, the strip and its summary. */
  stage(title, scene, swing = [9, 4], key = "") {
    const box = this.box;
    box.innerHTML = `<div class="top"><div><h2 tabindex="-1" autofocus>${esc(title)}</h2><p></p></div><button class="shut" aria-label="Close">&times;</button></div>
      <div class="deep" aria-hidden="true">${scene}</div>
      <div class="big"><span></span><small></small></div><div class="facts"></div>
      <div class="past"><button class="play" aria-label="Play"><svg viewBox="0 0 18 18" aria-hidden="true"><path d="M4 1.500v15L16.500 9z"/></svg></button><div class="track"><svg viewBox="0 0 1000 58" preserveAspectRatio="none" aria-hidden="true"></svg><input type="range" min="0" max="1000" value="1000" aria-label="Look back in time"></div></div>${key}
      <div class="spans">${[[1, "24 hours"], [7, "7 days"], [30, "30 days"]].map(([d, t]) => `<button data-days="${d}">${t}</button>`).join("")}</div><p class="sum"></p>`;
    const el = (x) => box.querySelector(x), slide = el("input"), tilt = el(".tilt"), deep = el(".deep");
    el(".shut").addEventListener("click", () => box.close());
    const lean = (x, y) => { tilt.style.setProperty("--ry", `${clamp(x, -1, 1) * swing[0]}deg`); tilt.style.setProperty("--rx", `${clamp(-y, -1, 1) * swing[1]}deg`); };
    deep.addEventListener("pointermove", (e) => { const b = deep.getBoundingClientRect(); lean((e.clientX - b.left) / b.width * 2 - 1, (e.clientY - b.top) / b.height * 2 - 1); });
    deep.addEventListener("pointerleave", () => lean(0, 0));
    /* Tipping the phone works where the browser gives the sensor without asking. Elsewhere, drag. */
    this.onTip = (e) => { if (e.gamma !== null) lean(e.gamma / 28, (e.beta - 45) / 40); };
    addEventListener("deviceorientation", this.onTip);
    slide.addEventListener("input", () => { this.playing = false; this.paint(); });
    el(".play").addEventListener("click", () => this.play());
    box.querySelectorAll("[data-days]").forEach((b) => b.addEventListener("click", () => this.look(Number(b.dataset.days))));
    box.showModal();
    this.look(this.days || 1);
  }
  /** Ask for one span of the past. Nothing comes back if another span was picked meanwhile, or the window closed. */
  async span(days, ask) {
    const box = this.box, end = Date.now(), start = end - days * 864e5, mine = this.asked = {};
    this.days = days; this.playing = false; this.log = null;
    box.querySelector("input").value = 1000;
    box.querySelectorAll("[data-days]").forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.days) === days)));
    box.querySelector(".sum").textContent = "Looking back\u2026";
    this.paint();
    const res = await Promise.all(ask(new Date(start).toISOString()).map((msg) => Promise.resolve(this._hass.callWS?.(msg)).catch(() => null)));
    return mine === this.asked && box.open ? { start, end, res } : null;
  }
  /** Run through the whole span in twelve seconds. */
  play() {
    if (this.playing) { this.playing = false; return; }
    if (!this.log?.seen.length) return;
    const slide = this.box.querySelector("input"), run = this.playing = {};
    let from = Number(slide.value) >= 1000 ? 0 : Number(slide.value), t0;
    const step = (t) => {
      if (this.playing !== run || !this.box.open) return;
      t0 ??= t;
      const v = Math.min(1000, from + (t - t0) / 12);
      slide.value = v; this.paint();
      if (v < 1000) requestAnimationFrame(step); else this.playing = false;
    };
    requestAnimationFrame(step);
  }
}

/* ---------- the general car ----------
   A render of "CarConcept", (c) 2024 Darmstadt Graphics Group GmbH, model and textures by Eric Chadwick, CC BY 4.0 (see CREDITS.md).
   https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/CarConcept
   Changed: logos, plate and wipers removed, front wheels straightened, repainted, rendered to a flat picture. */
const PAINT = { silver: "", grey: "#8a9097", black: "#3a3d42", white: "#ffffff", red: "#c4282d", blue: "#2a62c9", green: "#2f8f62" };
const GENERAL = {
  shape: { size: [1648, 737], port: [232, 283], ground: [543, 0.165], cells: [[300, 548], [780, 636], [780, 692], [300, 604]] },
  car: "data:image/avif;base64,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",
  paint: "data:image/avif;base64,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",
  made: {},
  /** The car in one paint colour: a CSS colour or one of the names above. Silver is the picture as rendered. */
  get(paint = "silver") {
    const colour = PAINT[paint] ?? paint;
    if (!colour || !CSS.supports("color", colour)) return Promise.resolve(this.car);
    const load = (src) => new Promise((done, fail) => { const i = new Image(); i.onload = () => done(i); i.onerror = fail; i.src = src; });
    return this.made[colour] ??= Promise.all([load(this.car), load(this.paint)]).then(([car, mask]) => {
      const sheet = () => Object.assign(document.createElement("canvas"), { width: car.width, height: car.height }).getContext("2d");
      const out = sheet(), coat = sheet();
      coat.drawImage(mask, 0, 0);
      coat.globalCompositeOperation = "source-in";
      coat.fillStyle = colour;
      coat.fillRect(0, 0, car.width, car.height);
      out.drawImage(car, 0, 0);
      out.globalCompositeOperation = "multiply";
      out.drawImage(coat.canvas, 0, 0);
      return out.canvas.toDataURL();
    }).catch(() => this.car);
  },
};

/* ---------- 3. car: the road is as long as the battery ---------- */

/* A car maker's logo is filed under an integration's name, which is not always the maker's. */
const MAKER = { cupra: "pycupra" };

class CraneCar extends CraneDeep {
  static need = ["battery"];
  static tick = 30000;
  static css = `
    :host { --stock:#f3b93c; --on:#1b2440; --under:#fff3cf; } :host([dark]) { --stock:#c98f1f; }
    .road { position:absolute; inset:auto 0 0; height:46px; background:#3a415c; box-shadow:0 -3px 0 var(--shade); }
    .left { position:absolute; inset:0 auto 0 0; background:#1f8a70; transition:width 1.2s; overflow:hidden; }
    /* Charging: paper stripes slide along the filled road, towards the car's next mile. */
    .left::before { content:""; position:absolute; inset:0 0 0 -48px; background:repeating-linear-gradient(115deg,#2fa588 0 14px,transparent 14px 43.5px); opacity:0; transition:opacity .6s; }
    .charge .left::before { opacity:1; animation:fill 1.4s linear infinite; }
    @keyframes fill { to { transform:translateX(48px); } }
    .charge .post .bolt { transform-box:fill-box; transform-origin:50% 50%; animation:bolt 1.4s ease-in-out infinite; }
    @keyframes bolt { 50% { transform:scale(1.35); } }
    .stats { display:flex; gap:clamp(8px,4cqi,18px); margin-top:10px; font-size:13px; line-height:1.25; } .stats[hidden] { display:none; }
    .stats b { display:block; font:400 clamp(18px,6.4cqi,22px)/1.1 var(--cut); white-space:nowrap; }
    .dash { position:absolute; left:0; right:0; top:23px; height:4px; background:repeating-linear-gradient(90deg,#fff 0 16px,transparent 16px 34px); opacity:.85; }
    .scene { --w:clamp(140px,46cqi,230px); } .photo { --w:clamp(190px,62cqi,330px); min-height:150px; }
    img.car { bottom:9px; height:auto; } .photo .road { height:52px; } .photo .post { bottom:52px; }
    .car { position:absolute; bottom:17px; width:var(--w); transition:left 1.2s; overflow:visible; }
    .post { position:absolute; left:14px; bottom:46px; width:34px; height:76px; overflow:visible; }
    .cable { position:absolute; bottom:46px; left:45px; height:56px; opacity:0; overflow:visible; }
    .plug .cable { opacity:1; }
    .cable path { fill:none; stroke:#1b2440; stroke-width:4; stroke-linecap:round; vector-effect:non-scaling-stroke; }
    .cable .run { stroke:#fff; stroke-width:4; stroke-dasharray:3 15; opacity:0; }
    .charge .cable .run { opacity:1; animation:run 1s linear infinite; }
    @keyframes run { to { stroke-dashoffset:-18; } }
    .scene { cursor:pointer; }

    ${DEEP_CSS}
    .wall { transform:translateZ(-190px) scale(1.32); } .floor { transform:translateZ(-10px); } .post3 { transform:translateZ(-46px) scale(1.04); } .body { transform:translateZ(0); } .cells { transform:translateZ(7px); } .lead { transform:translateZ(26px) scale(.976); }
    .slat { fill:#1a2432; } .slat.lamp { fill:var(--brand); opacity:.5; }
    .pool { opacity:.4; transition:opacity .8s; } .glow { stop-color:var(--brand); transition:stop-color .8s; }
    .live .pool { opacity:1; animation:breathe 3s ease-in-out infinite; } .live .glow { stop-color:var(--go); } @keyframes breathe { 50% { opacity:.5; } }
    .live .shine { animation:shine 2.2s cubic-bezier(.4,0,.5,1) infinite; } .shine { fill:#fff; opacity:0; } @keyframes shine { 0% { opacity:0; transform:translateX(0); } 12% { opacity:.7; } 80% { opacity:.55; } 100% { opacity:0; transform:translateX(var(--run)); } }
    .lead { opacity:0; transition:opacity .5s; } .plug .lead { opacity:1; } .lead path { fill:none; stroke-linecap:round; }
    .lead .rope { stroke:#05080c; stroke-width:19; } .lead .edge { stroke:#46536a; stroke-width:5; }
    .lead .flow { stroke:var(--go); stroke-width:9; stroke-dasharray:34 62; opacity:0; } .lead .haze { stroke:var(--go); stroke-width:26; opacity:0; }
    .live .lead .flow { opacity:1; animation:flow .95s linear infinite; } .live .lead .haze { opacity:.2; } @keyframes flow { to { stroke-dashoffset:-96; } }
    .port { fill:#46536a; } .live .port { fill:var(--go); animation:breathe 1.3s ease-in-out infinite; }
    .eye { fill:#46536a; transition:fill .5s; } .plug .eye { fill:var(--brand); } .live .eye { fill:var(--go); }
    @media (prefers-reduced-motion:reduce) { .live .cell.next { fill-opacity:.5; } }
  `;
  static getConfigForm() {
    return this.form(pick("battery", "sensor", true), pick("range", "sensor"), pick("plugged", "binary_sensor"), pick("power", "sensor"), pick("charging"), pick("target"), { name: "battery_kwh", selector: { number: { min: 1, max: 250, step: 0.5, mode: "box" } } }, pick("odometer", "sensor"), pick("session", "sensor"), pick("cost", "sensor"), pick("updated", "sensor"), { name: "name", selector: { text: {} } }, { name: "logo", selector: { text: {} } }, { name: "picture", selector: { text: {} } }, { name: "paint", selector: { select: { mode: "dropdown", custom_value: true, options: [...Object.keys(PAINT).map((value) => ({ value, label: value[0].toUpperCase() + value.slice(1) })), { value: "paper", label: "Paper drawing" }] } } });
  }
  static getStubConfig(hass) { return { battery: Object.keys(hass.states).find((id) => /car|vehicle|ev_/.test(id) && hass.states[id].attributes.device_class === "battery") || "sensor.car_battery" }; }
  watch(c) { return [c.battery, c.range, c.plugged, c.power, c.updated, c.odometer, c.charging, c.target, c.session]; }
  build(c) {
    const car = `
      ${cut("M4 40c0-9 3-13 12-15l18-4 16-15c3-3 6-4 11-4h25c6 0 10 2 13 6l12 15 8 3c6 2 8 5 8 11v8H4z", "#fffdf8")}
      <path d="M43 21 55 9c2-2 4-3 7-3h7v15zM74 6h12c4 0 7 1 9 4l8 11H74z" fill="#5fa3c4"/>
      <path d="M4 36h7v5H4zM119 33h8v6h-8z" fill="#c25a49"/><path d="M119 33h8v6h-8z" fill="#ffd84a"/><path d="M76 27h10v2H76z" fill="#1b2440"/>
      ${[31, 99].map((x) => `<circle cx="${x}" cy="45" r="12" fill="#1b2440"/><circle cx="${x}" cy="45" r="5" fill="#d9dce3"/>`).join("")}`;
    this.paper = car;
    return `<div class="say tap" role="button" tabindex="0" aria-haspopup="dialog"><div class="by"><img alt="" hidden><span><b></b><span class="miles"></span></span></div><h2></h2><p></p>
      <div class="stats" hidden><span><b class="kw"></b>speed</span><span><b class="togo"></b>left to charge</span><span class="eta"><b class="time"></b><span class="goal"></span></span></div></div>
      <div class="scene">
        ${svg("0 0 400 130", cut("M0 96C50 56 96 58 140 84c34-34 84-42 126-8 40-26 88-26 134 6v60H0z", "#e08a3c") + cut("M0 112c70-26 120-20 176-4 70-22 150-22 224 2v30H0z", "#c96a3a"), "fill")}
        <div class="road"><div class="left"></div><div class="dash"></div></div>
        ${svg("0 0 26 58", cut("M3 0h20a3 3 0 0 1 3 3v55H0V3a3 3 0 0 1 3-3z", "#fffdf8", "", 2) + `<path class="bolt" d="M15 9 8 22h5l-2 10 8-14h-5z" fill="#1f8a70"/>`, "post")}
        ${svg("0 0 100 46", `<path d="M0 14C20 52 70 54 100 20"/><path class="run" d="M0 14C20 52 70 54 100 20"/>`, "cable", "none")}
        ${svg("0 0 130 58", car, "car", "xMidYMax meet")}
      </div>`;
  }
  /** The maker comes from the car's integration, and picks the logo. An integration's own logo is the second choice. */
  brand() {
    const ent = this._hass.entities?.[this.config.battery], make = (this._hass.devices?.[ent?.device_id]?.manufacturer || "").trim();
    this.text(".by b", this.config.name || make.replace(/^./, (x) => x.toUpperCase()) || "Car");
    const far = this.num(this.config.odometer);
    this.text(".miles", far === null ? "" : `${Math.round(far).toLocaleString(this._hass.locale?.language)} ${this.distance(this.config.odometer)} driven`);
    const key = `${make}|${ent?.platform}`;
    if (this.branded === key) return;
    this.branded = key;
    const maker = make.toLowerCase();
    this.logo(MAKER[maker] || maker.replace(/[^a-z0-9]+/g, "_"), ent?.platform);
  }
  distance(id) { const u = this.unit(id); return { mi: "miles", "": "miles" }[u] ?? u; }
  wire() {
    this.branded = null; this.general = ""; this.photo(); addEventListener("crane-car", this.onCar ??= () => this.photo());
    this.openers();
  }
  disconnectedCallback() { super.disconnectedCallback(); if (this.onCar) removeEventListener("crane-car", this.onCar); }
  connectedCallback() { if (this.onCar) { addEventListener("crane-car", this.onCar); this.photo(); } super.connectedCallback(); }
  /* ----- the view behind the card ----- */

  /** Where things sit on the picture, in its own pixels. A car file can bring its own; the default suits a side view. */
  shape() {
    const name = (this.config.name || "").toLowerCase();
    const s = window.craneCars?.[`${name} shape`] || (!window.craneCars?.[name] && this.config.paint !== "paper" && GENERAL.shape);
    return (!this.config.picture && s) || { size: [1648, 737], port: [90, 330], ground: [700, 0], cells: null };
  }
  open() {
    const c = this.config, src = this.own() || this.general;
    const { size: [w, h], port, ground: [gy, slope], cells } = this.shape(), n = 14;
    const ox = 345, oy = 190, frame = "0 0 2050 1220", at = (x, y) => `${ox + x} ${oy + y}`;
    const art = (extra = "") => src ? `<image href="${esc(src)}" width="${w}" height="${h}" ${extra}/>` : `<g ${extra}><g transform="scale(${w / 130} ${h / 58})">${this.paper}</g></g>`;
    /* Without a shape the cells lie on the floor in front of the car. */
    const q = cells || [[260, 770], [1390, 770], [1390, 830], [260, 830]], mix = (a, b, t) => a + (b - a) * t;
    const edge = (t) => [[mix(q[0][0], q[1][0], t), mix(q[0][1], q[1][1], t)], [mix(q[3][0], q[2][0], t), mix(q[3][1], q[2][1], t)]];
    const cell = Array.from({ length: n }, (_, i) => {
      const [a, d] = edge((i + 0.09) / n), [b, e] = edge((i + 0.91) / n);
      return `<path class="cell" d="M${[a, b, e, d].map((p) => at(...p.map(Math.round))).join("L")}Z"/>`;
    }).join("");
    const [s0, s1] = edge(0), [s2, s3] = edge(0.045), px = ox + port[0], py = oy + port[1];
    const rope = `M196 520C190 ${py + 330} ${px - 130} ${py + 300} ${px} ${py}`;
    this.stage(this.$(".by b").textContent, `<div class="tilt"><div class="drift">
        ${svg(frame, `<path d="M0 0h2050v900H0z" fill="#0f1620"/>${Array.from({ length: 17 }, (_, i) => `<path class="slat${i % 6 === 3 ? " lamp" : ""}" d="M${70 + i * 118} 90h${i % 6 === 3 ? 10 : 62}v800h-${i % 6 === 3 ? 10 : 62}z"/>`).join("")}<path d="M-400 0h2850v900H-400z" fill="url(#dusk)"/><linearGradient id="dusk" x2="0" y2="1"><stop stop-color="#0c1119"/><stop offset=".5" stop-color="#0c1119" stop-opacity=".25"/><stop offset="1" stop-color="#0c1119" stop-opacity=".9"/></linearGradient>`, "wall", "none")}
        ${svg(frame, `<radialGradient id="pool"><stop class="glow" stop-opacity=".6"/><stop class="glow" offset=".55" stop-opacity=".2"/><stop class="glow" offset="1" stop-opacity="0"/></radialGradient><linearGradient id="wet" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".75"/><stop offset=".6" stop-color="#fff" stop-opacity="0"/></linearGradient>
          <path d="M-500 800h3050v900H-500z" fill="#0a0e15"/><ellipse class="pool" fill="url(#pool)" cx="${ox + w / 2}" cy="${oy + gy + 40}" rx="1150" ry="300"/>
          <mask id="fade" maskUnits="userSpaceOnUse" x="0" y="0" width="${w}" height="${h * 2.4}"><path d="M0 ${gy - 140}h${w}v${h}H0z" fill="url(#wet)" transform="matrix(1 ${slope} 0 1 0 0)"/></mask>
          <g transform="translate(${ox} ${oy})"><g mask="url(#fade)">${art(`transform="matrix(1 ${2 * slope} 0 -1 0 ${2 * gy})"`)}</g>
          <ellipse cx="${w * 0.42}" cy="${gy + slope * w * 0.42 - 6}" rx="${w * 0.44}" ry="44" fill="#000" opacity=".72" transform="rotate(${(Math.atan(slope) * 57.3).toFixed(2)} ${w * 0.42} ${gy + slope * w * 0.42})"/></g>`, "floor")}
        ${svg(frame, `<path d="M150 470h92v440h-92z" fill="#1b2532"/><path d="M150 470h22v440h-22z" fill="#2b394b"/><rect x="104" y="250" width="184" height="290" rx="34" fill="#243143"/><rect x="104" y="250" width="184" height="290" rx="34" fill="none" stroke="#3b4c62" stroke-width="5"/><rect x="124" y="270" width="144" height="250" rx="22" fill="#0e151f"/><path class="eye" d="M206 318l-52 88h34l-12 68 56-94h-36z"/>`, "post3")}
        ${svg(frame, `<g transform="translate(${ox} ${oy})">${art()}</g>`, "body")}
        ${svg(frame, `<circle class="port" cx="${px}" cy="${py}" r="17"/>${cell}<path class="shine" style="--run:${Math.round((q[1][0] - q[0][0]) * 0.95)}px" d="M${[s0, s2, s3, s1].map((p) => at(...p.map(Math.round))).join("L")}Z"/>`, "cells")}
        ${svg(frame, `<path class="haze" d="${rope}"/><path class="rope" d="${rope}"/><path class="edge" d="${rope}"/><path class="flow" d="${rope}"/>`, "lead")}
      </div></div>`);
  }
  /** Fetch one span of the past. The battery comes from recent history, and the range stands in where that has been cleared. */
  async look(days) {
    const c = this.config;
    const got = await this.span(days, (from) => [
      { type: "recorder/statistics_during_period", start_time: from, period: days === 1 ? "5minute" : "hour", statistic_ids: [c.power, c.range, c.odometer, c.cost].filter(Boolean), types: ["mean", "max", "state", "change"] },
      { type: "history/history_during_period", start_time: from, entity_ids: [c.battery], minimal_response: true, no_attributes: true },
    ]);
    if (!got) return;
    const { start, end, res: [stats, hist] } = got;
    const row = (id) => (id && stats?.[id]) || [], kilo = /^kW$/i.test(this.unit(c.power)) ? 1000 : 1;
    const soc = (hist?.[c.battery] || []).map((x) => [Math.max(start, x.lu * 1000), parseFloat(x.s)]).filter((x) => Number.isFinite(x[1]));
    const miles = row(c.range).map((x) => [x.start, x.mean]).filter((x) => Number.isFinite(x[1]));
    const power = row(c.power).map((x) => [x.start, x.end, (x.mean || 0) * kilo]);
    const whole = soc.length > 1 && soc[0][0] - start < days * 864e5 * 0.2;
    const feeds = [];
    power.filter((x) => x[2] > 200).forEach(([a, b]) => { const l = feeds.at(-1); if (l && a - l[1] < 6e5) l[1] = b; else feeds.push([a, b]); });
    const far = row(c.odometer).map((x) => x.max ?? x.state).filter(Number.isFinite);
    this.log = { start, end, soc, miles, power, feeds, seen: whole ? soc : miles, pct: whole,
      drove: far.length > 1 ? Math.max(0, far.at(-1) - far[0]) : null,
      kwh: power.length ? power.reduce((t, [a, b, w]) => t + w * (b - a) / 36e8, 0) : null,
      cost: row(c.cost).length ? row(c.cost).reduce((t, x) => t + Math.max(0, x.change || 0), 0) /* a tracker that starts again each month steps down */ : null };
    this.draw();
    this.paint();
  }
  /** The past as a strip: a line for the battery, and bands where the car was charging. */
  draw() {
    const { start, end, seen, feeds, pct, drove, kwh, cost } = this.log, box = this.box, X = (t) => ((t - start) / (end - start) * 1000).toFixed(1);
    const top = pct ? 100 : Math.max(1, ...seen.map((p) => p[1])), Y = (v) => (55 - v / top * 50).toFixed(1);
    let line = "";
    seen.forEach(([t, v], i) => { line += i ? `H${X(t)}V${Y(v)}` : `M0 ${Y(v)}H${X(t)}`; });
    if (line) line += "H1000";
    box.querySelector(".track svg").innerHTML = line ? `<path class="area" d="${line}V58H0z"/>${feeds.map(([a, b]) => `<path class="fed" d="M${X(Math.max(a, start))} 0H${X(b)}V58H${X(Math.max(a, start))}z"/>`).join("")}<path class="line" d="${line}"/>` : "";
    const c = this.config, lang = this._hass.locale?.language, unit = this._hass.states[c.cost]?.attributes.unit_of_measurement;
    const cash = (v) => { try { return new Intl.NumberFormat(lang, { style: "currency", currency: unit }).format(v); } catch { return `${v.toFixed(2)} ${unit || ""}`.trim(); } };
    const b = (v) => `<b>${esc(v)}</b>`, some = kwh !== null && kwh >= 0.1, out = [];
    const moved = drove !== null && drove >= 0.5;
    if (moved) out.push(`You drove ${b(`${Math.round(drove)} ${this.distance(c.odometer)}`)}`);
    if (some) out.push(`charged ${b(`${Math.round(kwh * 10) / 10} kWh`)} at home${cost > 0 ? ` for ${b(cash(cost))}` : ""}`);
    if (!moved && drove !== null) out.unshift(some ? "The car hasn't moved" : "The car hasn't moved or charged at home");
    else if (!some && kwh !== null) out.push("didn't charge at home");
    const each = some && cost > 0 ? ` That's ${b(unit === "GBP" && cost < kwh ? `${(cost / kwh * 100).toFixed(1)}p` : cash(cost / kwh))} per kWh.` : "";
    const text = out.join(" and ");
    box.querySelector(".sum").innerHTML = out.length ? `${text.charAt(0).toUpperCase()}${text.slice(1)} in the last ${this.days === 1 ? "24 hours" : `${this.days} days`}.${each}${pct || !seen.length ? "" : " The strip shows range, because Home Assistant no longer has the battery % that far back."}` : "Home Assistant has no history for this car yet.";
  }
  /** Everything that depends on the moment being shown: now, or wherever the slider is. */
  paint() {
    const c = this.config, box = this.box, el = (x) => box.querySelector(x);
    if (!box.open || !el(".big")) return;
    const v = Number(el("input").value), log = this.log, now = v >= 1000 || !log, t = now ? Date.now() : log.start + (log.end - log.start) * v / 1000;
    const last = (rows) => { let hit = null; for (const p of rows || []) { if (p[0] > t) break; hit = p[1]; } return hit; };
    const soc = now ? this.num(c.battery) : last(log.soc), range = now ? this.num(c.range) : last(log.miles);
    const watts = now ? this.pace || 0 : log.power.find(([a, b]) => a <= t && t < b)?.[2] || 0;
    const live = watts > 200, plug = live || (now && this.on(c.plugged));
    box.classList.toggle("live", live); box.classList.toggle("plug", plug);
    const cells = [...box.querySelectorAll(".cell")], pct = soc ?? (range !== null && this.full() ? range / this.full() * 100 : 0), lit = Math.round(clamp(pct, 0, 100) / 100 * cells.length);
    cells.forEach((x, i) => { x.classList.toggle("full", i < lit); x.classList.toggle("next", i === lit); x.classList.toggle("low", i < lit && pct <= 15); });
    el(".shine").style.setProperty("--run", `${Math.round(lit / cells.length * (this.span ??= parseFloat(el(".shine").style.getPropertyValue("--run"))))}px`);
    el(".big span").textContent = soc !== null ? Math.round(soc) : range !== null ? Math.round(range) : "–";
    el(".big small").textContent = soc !== null ? "%" : range !== null ? ` ${this.distance(c.range)}` : "";
    const day = new Date(t).toLocaleDateString(this._hass.locale?.language, { weekday: "short", day: "numeric", month: "short", timeZone: this._hass.config?.time_zone });
    el(".top p").textContent = `${live ? "Charging" : plug ? "Plugged in, not charging" : now && c.plugged ? "Not plugged in" : now ? "Now" : "Not charging at home"}${now ? "" : `, ${day} at ${this.time(new Date(t))}`}`;
    const fact = (value, label, cls = "") => value ? `<span class="${cls}"><b>${esc(value)}</b>${esc(label)}</span>` : "";
    const put = now && plug ? (this.num(c.session) || 0) / (/^Wh$/i.test(this.unit(c.session)) ? 1000 : 1) : 0;
    const gain = live && c.battery_kwh > 0 && this.full() ? Math.round(this.full() * watts / 1000 / c.battery_kwh) : 0;
    el(".facts").innerHTML = (soc !== null && range !== null ? fact(`${Math.round(range)} ${this.distance(c.range)}`, "of range") : "") + (live ? fact(`${(watts / 1000).toFixed(1)} kW`, "speed", "kwh") + (gain ? fact(`+${gain} ${this.distance(c.range)}`, "each hour") : "") : "") + (put >= 0.1 ? fact(`${put.toFixed(1)} kWh`, "this charge") : "")
      + (now && live && !this.$(".eta").hidden ? fact(this.$(".time").textContent, this.$(".goal").textContent) : "");
    el("input").setAttribute("aria-valuetext", now ? "Now" : `${day}, ${this.time(new Date(t))}`);
  }
  /** Range on a full battery, going by the car's own estimate now. */
  full() { const s = this.num(this.config.battery), r = this.num(this.config.range); return s > 5 && r ? r / s * 100 : null; }
  /** The car picture the person brought: "picture" is an image address, or a car file that matches "name" (see the README). */
  own() { return this.config.picture || window.craneCars?.[(this.config.name || "").toLowerCase()]; }
  /** Put a picture on the road: their own, or the built-in car. "paint: paper" keeps the paper drawing. */
  photo() {
    const own = this.own(), paint = this.config.paint;
    if (!own && paint === "paper") return;
    const want = (this.asked = {});
    Promise.resolve(own || GENERAL.get(paint)).then((src) => {
      if (this.asked !== want) return;
      if (!own) this.general = src;
      const img = new Image();
      img.className = "car"; img.alt = "";
      img.onload = () => {
        const old = this.$(".car");
        if (this.asked !== want || !old?.isConnected) return;
        old.replaceWith(img); this.$(".scene").classList.add("photo");
        if (this._hass) this.update();
      };
      img.src = src;
    });
  }
  update() {
    const c = this.config, soc = this.num(c.battery), range = this.num(c.range);
    const now = this.watts(c.power) || 0;
    /* Chargers drop to nothing for a few seconds now and then. The "charging" switch, if given, rides over that. */
    if (now > 200) this.pace = now; else if (!this.on(c.charging)) this.pace = 0;
    const watts = this.pace || 0, charging = watts > 0, plugged = charging || this.on(c.plugged);
    this.brand();
    const scene = this.$(".scene"), pct = soc === null ? 0 : clamp(soc, 0, 100);
    scene.classList.toggle("plug", plugged);
    scene.classList.toggle("charge", charging);
    this.$(".left").style.width = `${pct}%`;
    /* Unplugged, the nose sits where the battery runs out. Plugged in, it parks by the post. */
    const left = plugged ? "92px" : `clamp(56px, calc(${pct}% - var(--w) * .96), calc(100% - var(--w) - 8px))`;
    this.$(".car").style.left = left;
    this.$(".cable").style.width = "52px";
    this.$(".stats").hidden = !charging || soc === null;
    this.tell(soc, range, watts, charging, plugged);
    this.paint();
  }
  /** The two lines at the top of the card. */
  tell(soc, range, watts, charging, plugged) {
    const c = this.config, name = c.name || "The car";
    if (soc === null) return this.say("No word from the car", "The battery sensor has no reading.");
    const upd = this.raw(c.updated), when = upd && new Date(upd.state);
    const age = when && !isNaN(when) ? Date.now() - when : 0;
    const heard = age > 36e5 && `Last heard ${duration(age)} ago.`;
    if (charging) return this.charge(soc, range, watts, heard);
    const link = plugged ? "Plugged in, not charging" : c.plugged ? "Not plugged in" : "";
    this.say(range === null ? `${name} is at ${Math.round(soc)}%` : `${Math.round(range)} ${this.distance(c.range)} of range`,
      [range === null ? "" : `${Math.round(soc)}% battery.`, link && `${link}.`, heard].filter(Boolean).join(" "));
  }
  /** Speed, what is left, and when it will be done if it carries on at this speed. */
  charge(soc, range, watts, heard) {
    const c = this.config, goal = clamp(this.num(c.target) ?? (Number(c.target) || 100), 1, 100), togo = Math.max(0, Math.round(goal - soc));
    this.text(".kw", `${(watts / 1000).toFixed(1)} kW`);
    this.text(".togo", `${togo}%`);
    this.text(".goal", goal === 100 ? "to full" : `to ${goal}%`);
    /* The car reports its battery now and then, so count from that report, or from when charging began if later. */
    const at = (id) => Date.parse(this._hass.states[id]?.last_changed) || 0;
    const from = c.charging ? Math.max(at(c.battery), at(c.charging), Date.now() - 36e5) : Date.now();
    const end = from + (togo / 100) * c.battery_kwh * 1e3 / watts * 36e5, known = c.battery_kwh > 0 && togo > 0;
    const step = 3e5, left = Math.ceil((end - Date.now()) / step) * step;
    this.$(".eta").hidden = !known;
    if (known) this.text(".time", left > 0 ? duration(left) : "Any minute");
    const done = known && left > 0 && `${goal === 100 ? "Full" : `At ${goal}%`} around ${this.time(new Date(Math.ceil(end / step) * step))}.`;
    this.say(`${Math.round(soc)}% and charging`, [range !== null && `${Math.round(range)} ${this.distance(c.range)} of range.`, togo ? done : goal === 100 ? "It's full." : "It has reached its target.", heard].filter(Boolean).join(" "));
  }
}

/* ---------- 4. bins: tap to move the bin to the kerb ---------- */

const LID = { black: "#2d3350", grey: "#7d8597", gray: "#7d8597", blue: "#2f6fc0", green: "#2f8f5b", brown: "#8a5a3b", red: "#c4473a", purple: "#7a4fa3", yellow: "#e9b52f", orange: "#e07b2f" };

class CraneBins extends CraneCard {
  static need = ["days"];
  static css = `
    :host { --stock:#c9dbe8; --on:#1b2440; --under:#fffdf8; } :host([dark]) { --stock:#8ba6b8; }
    .bin { transform:translate(112px,46px); transition:transform 1.1s cubic-bezier(.5,0,.3,1); }
    .out .bin { transform:translate(204px,46px); }
    .roll .tip { transform-box:fill-box; transform-origin:80% 100%; animation:tip 1.1s ease-in-out; }
    @keyframes tip { 25%,75% { transform:rotate(9deg); } }
    .lid { fill:var(--lid,#2d3350); transition:fill .6s; }
    .move { position:absolute; z-index:2; right:14px; top:14px; min-height:44px; padding:0 16px; border:0; border-radius:22px; background:var(--ink); color:#fff; font-size:14px; font-weight:600; cursor:pointer; }
    .move:focus-visible { outline-offset:2px; border-radius:22px; }
    .has .say { padding-right:150px; } .has h2 { text-wrap:wrap; }
  `;
  static getConfigForm() {
    return this.form(pick("days", "sensor", true), pick("kind", "sensor"), pick("colour", "sensor"), pick("kerb", "input_boolean"));
  }
  static getStubConfig(hass) { return { days: Object.keys(hass.states).find((id) => /days_until_collection/.test(id)) || "sensor.bin_days" }; }
  watch(c) { return [c.days, c.kind, c.colour, c.kerb]; }
  build(c) {
    const scene =
      cut("M-900 6H132v138H-900z", "#b5523f") +
      Array.from({ length: 8 }, (_, r) => `<path d="M-900 ${20 + r * 14}H132" stroke="#9c4334" stroke-width="2"/>` +
        Array.from({ length: 43 }, (_, k) => `<path d="M${(r % 2 ? 12 : 24) + (k - 38) * 24} ${6 + r * 14}v14" stroke="#9c4334" stroke-width="2"/>`).join("")).join("") +
      cut("M-900 -4H138v12H-900z", "#e7dfd0") + cut("M20 28h74v110H20z", "#1f6b5c") +
      `<path d="M32 42h20v34H32zM62 42h20v34H62z" fill="#185548"/>` +
      cut("M-900 118H268v30H-900z", "#e7dfd0") + cut("M264 118h18v30h-18z", "#fffdf8") + cut("M282 128H1300v20H282z", "#4a5270") +
      `<path d="M300 139H1300" stroke="#fffdf8" stroke-width="3" stroke-dasharray="26 18"/>`;
    return `<div class="${c.kerb ? "has" : ""}"><div class="say" data-more="${esc(c.days)}"><h2></h2><p></p></div>
        ${c.kerb ? `<button class="move"></button>` : ""}</div>
      <div class="scene">${svg("0 -8 330 152", scene + `<g class="bin"><g class="tip">${cut("M7 18h44l-5 58H13z", "#454d6b", "", 2)}<path d="M19 26h3l1 42h-3zM36 26h3l-1 42h-3z" fill="#363d58"/><path class="lid" d="M3 9c0-3 2-5 5-5h40c4 0 7 2 7 6v9H3z"/><circle cx="46" cy="74" r="6" fill="#1b2440"/></g></g>`, "stand", "xMidYMax meet")}
      </div>`;
  }
  wire() {
    this.$(".move")?.addEventListener("click", () => {
      this._hass.callService("input_boolean", this.on(this.config.kerb) ? "turn_off" : "turn_on", { entity_id: this.config.kerb });
    });
  }
  update() {
    const c = this.config, days = this.num(c.days), out = this.on(c.kerb), kind = this.raw(c.kind)?.state;
    const scene = this.$(".scene");
    const colour = (this.raw(c.colour)?.state || "").toLowerCase();
    this.style.setProperty("--lid", LID[colour] || LID.black);
    if (this.was !== undefined && this.was !== out) {
      scene.classList.add("roll");
      setTimeout(() => scene.classList.remove("roll"), 1100);
    }
    this.was = out;
    scene.classList.toggle("out", out);
    this.text(".move", out ? "Bring it in" : "It's out");
    if (days === null) return this.say("No collection date", "The bin calendar has no reading.");
    const bin = kind ? `${kind} bin` : "Bin";
    const date = new Date(); date.setDate(date.getDate() + days);
    const day = days === 0 ? "today" : days === 1 ? "tomorrow" : date.toLocaleDateString(this._hass.locale?.language || "en-GB", days < 7 ? { weekday: "long" } : { weekday: "short", day: "numeric", month: "short" });
    const eve = new Date(date); eve.setDate(eve.getDate() - 1);
    let sub = `In ${days} days.`;
    if (c.kerb && out) sub = days > 1 ? `In ${days} days. The bin is already at the kerb.` : "It is at the kerb, nothing to do.";
    else if (days === 0) sub = c.kerb ? "It is not at the kerb yet." : "Collection is today.";
    else if (days === 1) sub = "Put it out tonight.";
    else if (days < 7) sub = `Put it out on ${eve.toLocaleDateString(this._hass.locale?.language || "en-GB", { weekday: "long" })} night.`;
    this.say(`${bin} ${day}`, sub);
  }
}

/* ---------- 5. homes: two places, each under its own sky ---------- */

/* Paper does not blend, so the sky changes sheet: [until hour, paper, text]. */
const SKY = [[5.5, "#1a2350", "#fff"], [7.5, "#f3b08c", "#1b2440"], [16.5, "#8fcbe8", "#1b2440"], [18.5, "#f2a263", "#1b2440"], [20.5, "#43397a", "#fff"], [24, "#1a2350", "#fff"]];
const LAND = {
  terrace: cut(`M-616 170V118${"l22-20 22 20".repeat(32)}V170z`, "#c25a49") + cut("M-616 124H792v46H-616z", "#8c3f36") +
    Array.from({ length: 32 }, (_, i) => i * 44 - 604).map((x) => `<path d="M${x} 132h14v16h-14z" class="win"/><path d="M${x + 22} 134h10v30h-10z" fill="#1f3a55"/>`).join("") +
    `<path d="M-616 158H792v12H-616z" fill="#d7d2c6"/>`,
  coconut: cut("M-600 150Q-300 118 0 134c50-18 130-20 200-4q300 -10 600 20v20H-600z", "#1f8a70") +
    cut("M58 170c2-34 0-58-8-84l6-2c10 26 13 52 12 86z", "#7a4d33", "", 2) +
    cut("M53 86C36 70 20 74 10 88c16-6 28-4 43 0-14 4-22 14-22 28 8-14 14-20 24-26 2 12 8 20 20 24-4-12-8-18-14-26 14-2 24 2 34 12C92 80 74 72 56 84c4-12 12-18 24-20-16-6-26 4-27 22z", "#2fa36f", "palm") +
    cut("M112 132l34-20 40 20z", "#c25a49") + cut("M118 132h62v28h-62z", "#fffdf8", "", 2) + `<path d="M126 138h14v14h-14zM158 138h14v14h-14z" class="win"/><path d="M-600 158H800v12H-600z" fill="#156652"/>`,
};

class CraneHomes extends CraneCard {
  static need = ["homes"];
  static tick = 15000;
  static css = `
    :host { --stock:#1a2350; --on:#fff; --under:rgba(20,24,48,.25); }
    .pair { flex:1; display:grid; grid-template-columns:1fr 1fr; gap:4px; background:var(--paper); }
    .place { position:relative; display:flex; align-items:flex-start; overflow:hidden; min-height:240px; border:0; padding:0; text-align:left; background:var(--sky); transition:background 4s; color:var(--fg); }
    .words { position:relative; z-index:2; display:block; padding:16px 0 0 16px; }
    .words b { display:block; font:400 clamp(34px,12.5cqi,58px)/1 var(--cut); text-shadow:var(--lift); white-space:nowrap; } .words small { margin-left:.12em; font-size:.45em; }
    .words i { font-style:normal; }
    .words span { display:block; margin-top:6px; font-size:14px; line-height:1.35; }
    .place svg { max-height:calc(100% - 84px); }
    .disc { transition:transform 2s; } .win { fill:#1f3a55; } .night .win { fill:#ffd978; }
    .cloud,.rain { display:none; } .cloudy .cloud,.wet .rain,.wet .cloud { display:block; }
    .rain path { stroke:#fff; stroke-width:2; stroke-linecap:round; opacity:.7; }
    .wet .rain { animation:rain .9s linear infinite; }
    @keyframes rain { from { transform:translate(3px,-14px); } to { transform:translate(0,0); } }
  `;
  static getConfigForm() {
    return this.form(list("homes", "name", { name: field("Name", TEXT, true), weather: field("Weather", oneOf("weather"), true),
      time_zone: field("Time zone, such as Europe/London", TEXT), scene: field("Scene", { select: { mode: "dropdown", options: [{ value: "terrace", label: "Terraced houses" }, { value: "coconut", label: "Palm trees" }] } }),
      extra: field("One more reading", { entity: {} }), extra_label: field("What to call that reading", TEXT) }));
  }
  static getStubConfig(hass) {
    const w = Object.keys(hass.states).filter((id) => id.startsWith("weather."));
    return { homes: [{ name: "Here", weather: w[0], scene: "terrace" }, { name: "There", weather: w[1] || w[0], time_zone: "Asia/Makassar", scene: "coconut" }] };
  }
  check(c) { if (c.homes.length !== 2) throw new Error("Paper Cranes: this card shows exactly two homes"); }
  watch(c) { return c.homes.flatMap((h) => [h.weather, h.extra]); }
  build(c) {
    const cloud = cut("M34 78c-12 0-16-6-16-12s6-12 14-11c2-9 9-14 18-14 10 0 16 6 18 13 9-1 16 4 16 12s-6 12-14 12z", "#fffdf8", "", 2);
    return `<div class="pair">${c.homes.map((h) => `
      <button class="place" data-more="${esc(h.weather)}"><span class="words"><b><i></i><small></small></b><span class="a"></span><span class="b"></span></span>
      ${svg("0 0 200 170", `<g class="disc"><circle r="15" cy="3" class="sh"/><circle r="15" class="orb"/></g>
        <g class="cloud" transform="translate(94 -6) scale(.9)">${cloud}</g>
        <g class="rain">${Array.from({ length: 12 }, (_, i) => `<path d="M${8 + (i * 37) % 190} ${30 + (i * 23) % 62}l-2 9"/>`).join("")}</g>
        ${LAND[h.scene] || LAND.terrace}`, "stand", "xMidYMax meet")}</button>`).join("")}</div>`;
  }
  update() {
    this.config.homes.forEach((h, i) => {
      const el = this.shadowRoot.querySelectorAll(".place")[i];
      const tz = h.time_zone || this._hass.config?.time_zone, now = new Date();
      const parts = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", weekday: "short", timeZone: tz }).formatToParts(now).map((p) => [p.type, p.value]));
      const hour = +parts.hour + parts.minute / 60, night = hour < 5.5 || hour >= 18.5;
      const [, sky, fg] = SKY.find(([until]) => hour < until);
      const w = this.raw(h.weather), cond = w?.state || "", dusky = !night && (hour < 7.5 || hour >= 16.5);
      el.style.setProperty("--sky", sky);
      el.style.setProperty("--fg", fg);
      const span = night ? (hour >= 18.5 ? hour - 18.5 : hour + 5.5) / 11 : (hour - 5.5) / 13;
      el.querySelector(".disc").setAttribute("transform", `translate(${Math.round(24 + 152 * clamp(span, 0, 1))} ${Math.round(74 - 44 * Math.sin(Math.PI * clamp(span, 0, 1)))})`);
      el.querySelector(".orb").setAttribute("fill", night ? "#f3f0e2" : dusky ? "#ffd05c" : "#ffd84a");
      el.classList.toggle("night", night);
      el.classList.toggle("cloudy", /cloud|fog|overcast/.test(cond));
      el.classList.toggle("wet", /rain|pour|lightning|hail|snow/.test(cond));
      const temp = w?.attributes.temperature;
      const word = { "clear-night": "clear", partlycloudy: "some cloud", pouring: "heavy rain", "snowy-rainy": "sleet", "lightning-rainy": "thunderstorms", lightning: "lightning" }[cond] || cond.replace(/-/g, " ");
      const extra = this.raw(h.extra);
      [el.querySelector("i").textContent, el.querySelector("small").textContent] = this.time(now, tz, "parts");
      el.querySelector(".a").textContent = [h.name, w ? [Number.isFinite(temp) && `${Math.round(temp)}°`, word].filter(Boolean).join(", ") : "no weather"].join(": ");
      el.querySelector(".b").textContent = extra ? `${h.extra_label || ""} ${extra.state} ${this.unit(h.extra)}`.trim() : "";
    });
  }
  getCardSize() { return 5; }
  getGridOptions() { return { columns: 12, rows: 5, min_columns: 9, min_rows: 4 }; }
}

/* ---------- 6. washing: clothes hang on the line until they have had time to be put away ---------- */

const CLOTHES = [
  ["#f3b93c", "M0 4 12 0c4 5 14 5 18 0l12 4 6 14-9 4v28H3V22l-9-4z", 48],
  ["#2f6f8f", "M2 0h34l4 52H24l-5-32-5 32H-2z", 42],
  ["#fffdf8", "M0 0h46v44H0z", 46],
  ["#c25a49", "M4 0h12v26l12 8c4 4 0 12-7 10L4 36z", 30],
];

class CraneWashing extends CraneCard {
  static need = ["machines"];
  static tick = 60000;
  static css = `
    :host { --stock:#f2a7a0; --on:#1b2440; --under:#fde4df; } :host([dark]) { --stock:#bf736d; }
    .cloth { opacity:0; transform:translateY(-10px); transition:opacity .5s, transform .5s; }
    .up .cloth { opacity:1; transform:none; }
    .swing { transform-box:fill-box; transform-origin:50% 0; }
    .busy .swing { animation:swing 2.6s ease-in-out infinite alternate; }
    @keyframes swing { from { transform:rotate(-5deg); } to { transform:rotate(6deg); } }
  `;
  static getConfigForm() {
    return this.form(list("machines", "name", { name: field("Name", TEXT, true), power: field("Power sensor", oneOf("sensor", "power"), true), running_above: field("Counts as running above (watts)", { number: { min: 0, max: 3000, mode: "box" } }) }), count("keep_hours", 72));
  }
  static getStubConfig(hass) {
    const power = Object.keys(hass.states).find((id) => /wash/.test(id) && hass.states[id].attributes.device_class === "power");
    return { machines: [{ name: "Washing machine", power: power || "sensor.washing_machine_power" }] };
  }
  check(c) { if (!c.machines.every((m) => m.power)) throw new Error("Paper Cranes: every machine needs a power sensor"); }
  watch(c) { return c.machines.map((m) => m.power); }
  build(c) {
    let x = 62;
    const clothes = CLOTHES.map(([fill, d, w], i) => {
      const y = 36 + 15 * Math.sin((Math.PI * (x + w * 0.75 - 20)) / 360);
      const out = `<g transform="translate(${x} ${y.toFixed(1)}) scale(1.5)"><g class="cloth" style="transition-delay:${i * 90}ms"><g class="swing" style="animation-delay:-${i * 0.7}s">${cut(d, fill)}</g><path d="M6 -5h4v11H6zM${w - 16} -5h4v11h-4z" fill="#8a5a3b"/></g></g>`;
      x += w * 1.5 + 14;
      return out;
    }).join("");
    return `<div class="say" data-more="${esc(c.machines[0].power)}"><h2></h2><p></p></div>
      <div class="scene">${svg("0 8 400 172",
        cut("M-900 160Q-400 150 0 148c90-18 260-18 400 0q400 2 900 12v24H-900z", "#5f9a63") + cut("M16 18h8v136h-8zM376 18h8v136h-8z", "#8a5a3b") + cut("M6 24h28v6H6zM366 24h28v6h-28z", "#8a5a3b", "", 2) +
        `<path d="M20 30Q200 62 380 30" fill="none" stroke="#fffdf8" stroke-width="2.5"/>` + clothes, "stand", "xMidYMax meet")}</div>`;
  }
  /** When did this machine last draw real power? Asked from history, at most every ten minutes. */
  async lastRun(m) {
    const key = m.power, had = this.runs[key];
    if (had && Date.now() - had.asked < 6e5) return;
    this.runs[key] = { ...had, asked: Date.now() };
    try {
      const res = await this._hass.callWS({ type: "history/history_during_period", start_time: new Date(Date.now() - 864e5).toISOString(), entity_ids: [key], minimal_response: true, no_attributes: true });
      const list = res?.[key] || [], floor = (m.running_above ?? 5) / (/^kW$/i.test(this.unit(key)) ? 1000 : 1);
      let end = null;
      list.forEach((s, i) => { if (parseFloat(s.s) > floor) end = (list[i + 1]?.lu ?? Date.now() / 1000) * 1000; });
      this.runs[key].end = end;
      this.update();
    } catch { /* No history: the card still shows what is running now. */ }
  }
  update() {
    this.runs ??= {};
    this.busy ??= {};
    const all = this.config.machines.map((m) => {
      const w = this.watts(m.power), running = w !== null && w > (m.running_above ?? 5);
            if (this.busy[m.power] && !running) this.runs[m.power] = { asked: Date.now(), end: Date.now() };
      this.busy[m.power] = running;
      if (!running && w !== null && this._hass.callWS) this.lastRun(m);
      return { ...m, w, running, end: running ? null : this.runs[m.power]?.end ?? null };
    });
    const busy = all.filter((m) => m.running);
    const done = all.filter((m) => m.end && Date.now() - m.end < (this.config.keep_hours ?? 6) * 36e5).sort((a, b) => b.end - a.end);
    const scene = this.$(".scene").classList;
    scene.toggle("busy", busy.length > 0);
    scene.toggle("up", busy.length + done.length > 0);
    const low = (s) => s.charAt(0).toLowerCase() + s.slice(1);
    if (busy.length) return this.say(busy.length > 1 ? `${busy[0].name} and ${low(busy[1].name)} are on` : `${busy[0].name} is on`,
      [`Using ${Math.round(busy.reduce((s, m) => s + m.w, 0))} W.`, done[0] && `${done[0].name} finished ${duration(Date.now() - done[0].end)} ago.`].filter(Boolean).join(" "));
    if (done.length) return this.say(`${done[0].name} has finished`, `${duration(Date.now() - done[0].end).replace(/^a m/, "A m")} ago. Time to empty it.`);
    if (all.every((m) => m.w === null)) return this.say("No word from the machines", "The power sensors have no reading.");
    this.say("Nothing on the line", `${all.map((m, i) => (i ? low(m.name) : m.name)).join(" and ")} ${all.length > 1 ? "are" : "is"} off.`);
  }
}

/* ---------- 7. solar and battery: draws only what the home has ---------- */

/* Light on the panels, a full battery and the grid each keep one colour, on the card and in the view behind it. */
const kw = (w) => (Math.abs(w) < 995 ? `${Math.round(Math.abs(w) / 10) * 10}\u00a0W` : `${(Math.abs(w) / 1000).toFixed(1)}\u00a0kW`);
const units = (n) => `${n >= 100 ? Math.round(n) : Math.round(n * 10) / 10}\u00a0kWh`;

class CraneSolar extends CraneDeep {
  static need = [];
  static tick = 30000;
  static css = `
    :host { --stock:#8fcbe8; --on:#1b2440; --under:rgba(255,255,255,.55); --sun:#ffd84a; --bat:#1f8a70; --grid:#5a4fa3; } .sheet { transition:background 4s; } :host(.night) { --under:rgba(20,24,48,.4); }
    .scene { min-height:172px; cursor:pointer; }
    .disc { transition:transform 2s; } .win { fill:#1f3a55; transition:fill 1s; } .night .win, .fed .win { fill:#ffd978; }
    .cloud,.rain { display:none; } .cloudy .cloud,.wet .rain,.wet .cloud { display:block; }
    .rain path { stroke:#fff; stroke-width:2; stroke-linecap:round; opacity:.7; } .wet .rain { animation:rain .9s linear infinite; } @keyframes rain { from { transform:translate(3px,-14px); } to { transform:none; } }
    /* Making power: light crosses the panels one column after another. */
    .glint { fill:#fff6cf; opacity:0; } .making .glint { animation:glint var(--sp,2s) linear infinite; } @keyframes glint { 0%,46%,100% { opacity:0; } 20% { opacity:.62; } }
    .wire { fill:none; stroke:#1b2440; stroke-width:4; stroke-linejoin:round; stroke-linecap:round; }
    .night .wire { stroke:#5a6596; }
    .run { fill:none; stroke-width:4; stroke-linejoin:round; stroke-linecap:round; stroke-dasharray:3 13; opacity:0; animation:run var(--sp,1.6s) linear infinite paused; } @keyframes run { to { stroke-dashoffset:-32; } }
    .run.sun { stroke:var(--sun); } .run.bat { stroke:#8ff0cf; } .run.net { stroke:#cfc6ff; }
    .making .run.sun, .filling .run.bat, .giving .run.bat, .buying .run.net, .selling .run.net { opacity:1; animation-play-state:running; }
    .giving .run.bat, .selling .run.net { animation-direction:reverse; }
    .bar { fill:#dfe3ec; transition:fill .6s; } .bar.full { fill:#2fa588; } .bar.low { fill:#d9543f; } .filling .bar.next { animation:bar 1.4s ease-in-out infinite; } @keyframes bar { 50% { fill:#2fa588; } }
    .lamp { fill:#5fe3b0; } .fault .lamp { fill:#e0402c; } .fault .lamp { animation:blink 1.2s steps(2,jump-none) infinite; } @keyframes blink { to { opacity:.25; } }
    @media (prefers-reduced-motion:reduce) { .making .glint { opacity:.25; } .making .glint ~ .glint { opacity:0; } }
    ${DEEP_CSS}
    /* The view behind the card: the house as a solid block that turns, with light running along the ground. */
    dialog { --sun:#ffd05c; --bat:#5fe3b0; --grid:#a99bff; --brand:#ffd05c; }
    .deep { aspect-ratio:560/372; margin-top:-34px; -webkit-mask:linear-gradient(transparent,#000 16%,#000 72%,transparent 98%); mask:linear-gradient(transparent,#000 16%,#000 72%,transparent 98%); } .big { margin-top:-40px; }
    .air { background:linear-gradient(#0c1119 8%,#131d2c 58%,#0c1119 60%); } .air svg { overflow:hidden; }
    .orb3 { transition:transform .5s linear; } .star { fill:#dfe8f5; opacity:.55; } .day .star { opacity:0; }
    .deep .world { inset:auto; left:50%; top:68%; width:0; height:0; transform:scale3d(var(--k,1),var(--k,1),var(--k,1)); } .deep .face { inset:auto; } .deep .face svg { overflow:hidden; }
    .cam { transform:rotateX(-20deg) rotateY(-27deg); }
    .deep .tilt { transform:rotateX(var(--rx,0deg)) rotateY(var(--ry,0deg)); }
    .face .cell { stroke-width:1.500; } .face .cell.full { fill:var(--bat); fill-opacity:.85; } .face .cell.low { fill:#f0644c; } .fills .face .cell.next { fill:var(--bat); animation:next 1.3s ease-in-out infinite; } .live .face .cell.full { fill:var(--bat); }
    .pv { fill:#1b3a6b; stroke:#4a73ad; stroke-width:1.500; } .pvglow { fill:#6db1ff; stroke:var(--sun); stroke-width:4; opacity:var(--lit,0); transition:opacity .4s; } .sweep { fill:#fff; opacity:0; } .makes .sweep { animation:sweep 2.8s linear infinite; } @keyframes sweep { from { opacity:.34; transform:translateX(-90px); } to { opacity:.34; transform:translateX(380px); } }
    .pane { fill:#22303f; transition:fill .6s; } .uses .pane { fill:#ffcf73; }
    .vein path { fill:none; stroke-linecap:round; stroke-linejoin:round; } .vein .rope { stroke:#2a3647; stroke-width:7; } .vein .haze { stroke-width:18; opacity:0; } .vein .flow { stroke-width:5; stroke-dasharray:12 26; opacity:0; animation:vein var(--sp,1.2s) linear infinite paused; } @keyframes vein { to { stroke-dashoffset:-38; } }
    .v-sun .haze,.v-sun .flow { stroke:var(--sun); } .v-bat .haze,.v-bat .flow { stroke:var(--bat); } .v-net .haze,.v-net .flow { stroke:var(--grid); }
    .makes .v-sun .flow,.fills .v-bat .flow,.gives .v-bat .flow,.buys .v-net .flow,.sells .v-net .flow { opacity:1; animation-play-state:running; } .makes .v-sun .haze,.fills .v-bat .haze,.gives .v-bat .haze,.buys .v-net .haze,.sells .v-net .haze { opacity:.2; }
    .gives .v-bat .flow,.sells .v-net .flow { animation-direction:reverse; }
    .led { fill:var(--bat); } .fault .led { fill:#f0644c; }
    .facts .c-sun b { color:var(--sun); } .facts .c-bat b { color:var(--bat); } .facts .c-net b { color:var(--grid); }
    .big small,.live .big small { color:var(--sun); } .onbat .big small { color:var(--bat); }
    .track .made { fill:var(--sun); opacity:.8; } .track .line { stroke:var(--bat); }
    .key { display:flex; gap:16px; margin:8px 22px 0 80px; font-size:13px; color:#aab6c4; } .key span::before { content:""; display:inline-block; width:12px; height:12px; margin-right:6px; border-radius:3px; vertical-align:-1px; background:var(--c); }
  `;
  static form(...fields) {
    const own = { today: ["Made today (kWh)", "A sensor that starts again each day."], tomorrow: ["Expected tomorrow (kWh)"], battery_kwh: ["Battery size (kWh)", "Needed for the time left."] }, f = super.form(...fields);
    return { ...f, computeLabel: (x) => own[x.name]?.[0] ?? f.computeLabel(x), computeHelper: (x) => (own[x.name] ? own[x.name][1] : f.computeHelper(x)) };
  }
  static getConfigForm() {
    const yes = (name) => ({ name, selector: { boolean: {} } });
    return this.form(pick("solar", "sensor"), pick("today", "sensor"), pick("energy", "sensor"), pick("forecast", "sensor"), pick("tomorrow", "sensor"), pick("soc", "sensor"), pick("battery_power", "sensor"), yes("battery_inverted"), count("battery_kwh", 1000), { name: "battery_reserve", selector: { number: { min: 0, max: 100, mode: "box", unit_of_measurement: "%" } } },
      pick("grid", "sensor"), yes("grid_inverted"), pick("home", "sensor"), pick("fault"), pick("weather", "weather"), { name: "time_zone", selector: TEXT }, { name: "scene", selector: { select: { mode: "dropdown", options: [{ value: "hills", label: "Hills" }, { value: "terrace", label: "Terraced houses" }, { value: "coconut", label: "Palm trees" }] } } }, { name: "name", selector: TEXT });
  }
  /** Start from Home Assistant's own Energy dashboard, which already knows the panels, battery and grid. */
  static async getStubConfig(hass) {
    const out = {}, put = (k, v) => { if (v && hass.states[v]) out[k] = v; };
    try {
      const of = (await hass.callWS({ type: "energy/get_prefs" })).energy_sources, one = (t) => of.find((s) => s.type === t) || {};
      const sun = one("solar"), bat = one("battery"), net = one("grid");
      put("solar", sun.stat_rate); put(/today|daily/i.test(sun.stat_energy_from) ? "today" : "energy", sun.stat_energy_from); put("soc", bat.stat_soc); put("battery_power", bat.stat_rate); put("grid", net.stat_rate || net.power?.[0]?.stat_rate);
    } catch { /* The Energy dashboard isn't set up. */ }
    const find = (re, cls) => Object.keys(hass.states).find((id) => id.startsWith("sensor.") && re.test(id) && hass.states[id].attributes.device_class === cls);
    if (!out.solar && !out.today && !out.energy && !out.soc) { put("solar", find(/solar|pv_|inverter/, "power")); put("today", find(/solar.*(today|daily)|(today|daily).*solar/, "energy")); put("soc", find(/(house|home|solar|inverter|power).*(battery|soc)/, "battery")); }
    if (!out.solar && !out.today && !out.energy && !out.soc) out.solar = "sensor.solar_power";
    return out;
  }
  check(c) { if (![c.solar, c.today, c.energy, c.soc].some((v) => (Array.isArray(v) ? v.length : v))) throw new Error("Paper Cranes: this card needs a solar sensor, a battery % sensor, or both"); }
  watch(c) { return [c.solar, c.today, c.energy, c.forecast, c.tomorrow, c.soc, c.battery_power, c.grid, c.home, c.fault, c.weather, c.time_zone ? null : "sun.sun"].flat(); }

  build(c) {
    const sun = this.sunny = !!([c.solar, c.today, c.energy].flat().filter(Boolean).length), bat = this.stored = !!c.soc, net = !!c.grid;
    this.marks = null;
    const cloud = cut("M34 78c-12 0-16-6-16-12s6-12 14-11c2-9 9-14 18-14 10 0 16 6 18 13 9-1 16 4 16 12s-6 12-14 12z", "#fffdf8", "", 2);
    const land = { terrace: `<g transform="translate(0 42)">${LAND.terrace}</g>`, coconut: `<g transform="translate(${net ? 250 : -24} -10) scale(1.3)">${LAND.coconut.replace(/<g class=""><path class="sh" d="M112[\s\S]*$/, "")}</g>`,
      hills: cut("M-600 176Q-420 110 -200 158Q-60 96 90 150Q230 92 420 152Q640 110 1000 170V214H-600z", "#4fa07a") }[c.scene] ?? "";
    const hills = c.scene ? land : cut("M-600 176Q-420 110 -200 158Q-60 96 90 150Q230 92 420 152Q640 110 1000 170V214H-600z", "#4fa07a");
    /* The roof leans back, so a point across it is worked out from how far up the slope it is. */
    const roof = (u, v) => `${(104 + 34 * v + u * (212 - 68 * v)).toFixed(1)} ${(128 - 58 * v).toFixed(1)}`, quad = (u0, v0, u1, v1) => `M${roof(u0, v0)}L${roof(u1, v0)}L${roof(u1, v1)}L${roof(u0, v1)}z`;
    const cells = [0, 1].flatMap((r) => Array.from({ length: 5 }, (_, i) => [0.075 + i * 0.172, 0.1 + r * 0.42]));
    const panels = cells.map(([u, v]) => `<path d="${quad(u, v, u + 0.16, v + 0.38)}" fill="#1f3a6b"/><path d="M${roof(u + 0.08, v)}L${roof(u + 0.08, v + 0.38)}M${roof(u, v + 0.19)}L${roof(u + 0.16, v + 0.19)}" stroke="#5f86c4" stroke-width="1.200"/>`).join("")
      + cells.map(([u, v], i) => `<path class="glint" style="animation-delay:calc(var(--sp,2s) * ${((i % 5) * 0.11).toFixed(2)})" d="${quad(u, v, u + 0.16, v + 0.38)}"/>`).join("");
    const tiles = [0.25, 0.5, 0.75].map((v) => `<path d="M${roof(0, v)}L${roof(1, v)}" stroke="#a94d40" stroke-width="2.500"/>`).join("");
    const big = bat && !sun, bx = big ? 326 : 332, bw = big ? 54 : 40, top = big ? 118 : 146, n = this.bars = big ? 8 : 6, bh = (204 - top - 12) / n;
    const pack = bat ? cut(`M${bx + bw * 0.32} ${top - 6}h${bw * 0.36}v8h-${bw * 0.36}z`, "#454d6b", "", 0) + cut(`M${bx} ${top}h${bw}v${206 - top}h-${bw}z`, "#fffdf8", "", 4) + Array.from({ length: n }, (_, i) => `<path class="bar" d="M${bx + 6} ${(206 - 6 - (i + 1) * bh + 2).toFixed(1)}h${bw - 12}v${(bh - 3).toFixed(1)}h-${bw - 12}z"/>`).join("") : "";
    const line = (d, cls) => `<path class="wire" d="${d}"/><path class="run ${cls}" d="${d}"/>`;
    return `<div class="say tap" role="button" tabindex="0" aria-haspopup="dialog"><h2></h2><p></p></div>
      <div class="scene">${svg("0 0 400 226", `<g class="disc"><circle r="19" cy="3" class="sh"/><circle r="19" class="orb"/></g>
        <g class="cloud" transform="translate(236 -34)">${cloud}</g><g class="cloud" transform="translate(6 -8) scale(.8)">${cloud}</g>
        <g class="rain">${Array.from({ length: 26 }, (_, i) => `<path d="M${-60 + (i * 53) % 520} ${26 + (i * 31) % 120}l-3 11"/>`).join("")}</g>
        ${hills}${cut("M-600 204H1000v40H-600z", "#1f8a70")}
        ${net ? cut("M44 92h6v114h-6zM26 104h42v5H26zM31 118h32v5H31z", "#7a4d33", "", 2) + `<path d="M29 98v6M65 98v6M34 112v6M60 112v6" stroke="#fffdf8" stroke-width="3"/>` : ""}
        ${cut("M236 54h18v30h-18z", "#8c3f36", "", 2)}${cut("M118 124h184v82H118z", "#fffdf8")}${cut(`M${roof(0, 0)}L${roof(1, 0)}L${roof(1, 1)}L${roof(0, 1)}z`, "#c25a49", "", 5)}${sun ? panels : tiles}
        <path class="win" d="M136 146h30v26h-30zM178 146h30v26h-30z"/><path d="M151 146v26M193 146v26" stroke="#fffdf8" stroke-width="2.500"/><path d="M222 154h26v52h-26z" fill="#c25a49"/>
        ${sun ? line("M284 128V152", "sun") : ""}${bat ? line(`M294 168H${bx + 2}`, "bat") : ""}${net ? line("M47 108Q80 142 118 138M47 108", "net") : ""}
        <path d="M273 150h22v32h-22z" fill="#454d6b"/><circle class="lamp" cx="284" cy="159" r="3.500"/><path d="M278 168h12M278 174h12" stroke="#8d98bd" stroke-width="2"/>
        ${pack}`, "stand", "xMidYMax meet")}</div>`;
  }
  wire() { this.openers(); }

  /* ----- readings ----- */

  /** Watts from one sensor, or from several added together. */
  sum(ids) { const all = [ids].flat().filter(Boolean).map((id) => this.watts(id)).filter((v) => v !== null); return all.length ? all.reduce((a, b) => a + b, 0) : null; }
  kwh(id) { const n = this.num(id), u = this.unit(id); return n === null ? null : /^Wh$/i.test(u) ? n / 1000 : /^MWh$/i.test(u) ? n * 1000 : n; }
  /** Home Assistant's own sign: a battery or the grid is above zero while it gives power to the house. */
  now() {
    const c = this.config, sun = this.sum(c.solar), bat = this.sum(c.battery_power), net = this.sum(c.grid);
    const s = { sun: sun === null ? null : Math.max(0, sun), soc: this.num(c.soc), bat: bat === null ? null : bat * (c.battery_inverted ? -1 : 1), net: net === null ? null : net * (c.grid_inverted ? -1 : 1) };
    const parts = [this.sunny && s.sun, this.stored && s.bat, s.net];
    s.home = this.sum(c.home) ?? (c.grid && parts.every((v) => v !== null) ? Math.max(0, parts.reduce((a, b) => a + (b || 0), 0)) : null);
    return s;
  }
  /** Small readings are the inverter ticking over, not power. */
  flows({ sun, bat, net, home }) { return { make: sun > 20, fill: bat < -20, give: bat > 20, buy: net > 50, sell: net < -50, use: home > 20 }; }
  /** Where the sun is at the panels, from 0 at one horizon to 1 at the other. The moon crosses the same way at night. */
  sky(at = new Date()) {
    const c = this.config, tz = c.time_zone || this._hass.config?.time_zone;
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: tz }).formatToParts(at).map((x) => [x.type, x.value])), hour = +p.hour + p.minute / 60;
    const hours = (v) => { const q = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: tz }).formatToParts(new Date(v)).map((x) => [x.type, x.value])); return +q.hour + q.minute / 60; };
    /* Home Assistant knows sunrise and sunset for its own place only. */
    const s = !c.time_zone && this._hass.states["sun.sun"]?.attributes, ok = s && s.next_rising && s.next_setting;
    let up = ok ? hours(s.next_rising) : 6, down = ok ? hours(s.next_setting) : 18.5;
    if (!(down > up + 1)) { up = 6; down = 18.5; }
    const night = hour < up || hour >= down;
    return { hour, night, dusk: !night && (hour < up + 1.5 || hour > down - 1.5), at: clamp(night ? ((hour - down + 24) % 24) / (24 - down + up) : (hour - up) / (down - up), 0, 1), up };
  }
  day(at, tz) { return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(at); }
  /** Today's total, unless the inverter went to sleep before midnight and still shows yesterday's. A forecast counts days at the panels. */
  tally() {
    const c = this.config, there = c.time_zone || this._hass.config?.time_zone, now = new Date(), s = this.raw(c.today), due = this.kwh(c.forecast), next = this.kwh(c.tomorrow);
    if (!c.today) return { made: this.metered?.day === this.day(now, there) ? this.metered.kwh : null, old: false, due, next };
    const old = !!s && this.sky().night && this.day(new Date(s.last_changed), there) < this.day(now, there) && this.kwh(c.today) > 0;
    return { made: this.kwh(c.today), old, due, next };
  }
  /**
   * How far a meter climbed. A drop is a new day starting from nothing. Inverters also flicker between
   * today's figure and yesterday's around dawn, so no step may be bigger than "most" allows.
   */
  climb(rows, id, most = () => Infinity) {
    const k = /^Wh$/i.test(this.unit(id)) ? 1e-3 : /^MWh$/i.test(this.unit(id)) ? 1e3 : 1;
    let was = null, total = 0;
    for (const x of rows) { if (!Number.isFinite(x.state)) continue; const v = x.state * k; if (was !== null) total += Math.min(v < was ? v : v - was, most(x)); was = v; }
    return was === null ? null : total;
  }
  /** Without a "today" sensor, count from the panels' midnight on the meter that never resets. */
  async meter() {
    const c = this.config, id = c.energy, tz = c.time_zone || this._hass.config?.time_zone, now = Date.now();
    if (!id || c.today || !this._hass.callWS || now - (this.read || 0) < 3e5) return;
    this.read = now;
    const day = this.day(new Date(now), tz), from = now - this.sky(new Date(now)).hour * 36e5 - 36e5;
    try {
      const res = await this._hass.callWS({ type: "recorder/statistics_during_period", start_time: new Date(from).toISOString(), period: "hour", statistic_ids: [id], types: ["state"] });
      const rows = (res[id] || []).filter((x) => x.end >= from + 36e5 - 6e4), live = this.num(id);
      this.metered = { day, kwh: this.climb(live === null ? rows : [...rows, { state: live }], id) };
      this.update();
    } catch { /* Try again in five minutes. */ }
  }
  faulty() { const s = this.raw(this.config.fault)?.state; return !!s && !/^(off|ok|normal|no.?fault|no.?error|no.?alarm|none|0|0\.0|running|standby|waiting|online|on.?grid|generating)$/i.test(s.trim()); }

  update() {
    const c = this.config, s = this.now(), f = this.flows(s), sky = this.sky(), scene = this.$(".scene"), night = sky.night && !f.make;
    const [, stock, on] = night ? SKY[0] : sky.dusk ? [0, "#f2a263", "#1b2440"] : [0, "#8fcbe8", "#1b2440"];
    this.style.setProperty("--stock", stock); this.style.setProperty("--on", on);
    this.classList.toggle("night", night);
    const a = night === sky.night ? sky.at : 0.95, cond = this.raw(c.weather)?.state || "";
    this.$(".disc").setAttribute("transform", `translate(${Math.round(20 + 360 * a)} ${Math.round(96 - 84 * Math.sin(Math.PI * a))})`);
    this.$(".orb").setAttribute("fill", night ? "#f3f0e2" : "#ffd84a");
    const set = { night, cloudy: /cloud|fog|overcast/.test(cond), wet: /rain|pour|lightning|hail|snow/.test(cond), making: f.make, filling: f.fill, giving: f.give, buying: f.buy, selling: f.sell, fed: f.use && night, fault: this.faulty() };
    Object.entries(set).forEach(([k, v]) => scene.classList.toggle(k, !!v));
    const pace = `${clamp(2.6 - (s.sun || Math.abs(s.bat || 0)) / 2200, 0.8, 2.6).toFixed(1)}s`;
    if (this.pace !== pace) { this.pace = pace; scene.style.setProperty("--sp", pace); }
    this.fillBars(".bar", s.soc);
    this.meter();
    this.tell(s, f, night);
    this.paint();
  }
  fillBars(sel, soc, root = this.shadowRoot) {
    const all = [...root.querySelectorAll(sel)], lit = Math.round(clamp(soc ?? 0, 0, 100) / 100 * all.length);
    all.forEach((x, i) => { x.classList.toggle("full", i < lit); x.classList.toggle("next", i === lit); x.classList.toggle("low", i < lit && soc <= 15); });
  }
  /** How long until the battery is full, or down to its reserve, at the present rate. */
  left(s) {
    const size = this.config.battery_kwh * 1000, share = s.bat < 0 ? 100 - s.soc : Math.max(0, s.soc - (this.config.battery_reserve ?? 0));
    if (!(size > 0) || !s.bat) return "";
    const ms = (share / 100) * size / Math.abs(s.bat) * 36e5, step = s.bat < 0 ? 3e5 : 6e5;
    return duration(Math.max(step, Math.round(ms / step) * step));
  }
  /** How the battery is doing, as a sentence. Empty when nothing is known beyond its charge. */
  battery(s, f) {
    const t = this.left(s);
    if (s.soc >= 99.5 && !f.give) return "It's full.";
    if (f.fill) return `Charging at ${kw(s.bat)}${t && `, full in ${t}`}.`;
    if (f.give) return `${f.sell && -s.net > s.bat * 0.6 ? "Selling" : "Giving the house"} ${kw(s.bat)}${t && `, about ${t} left`}.`;
    return s.bat === null ? "" : "Resting.";
  }
  /** The two lines at the top. */
  tell(s, f, night) {
    const c = this.config, t = this.sunny ? this.tally() : {}, made = t.made !== null && t.made !== undefined, line = [];
    const grid = f.sell ? `Selling ${kw(s.net)}.` : f.buy ? `Buying ${kw(s.net)}.` : "";
    if (this.faulty()) return this.say("The inverter has a fault", [`It says ${sentence(this.raw(c.fault).state)}.`, made && !t.old && `${units(t.made)} made today.`].filter(Boolean).join(" "));
    if (this.stored && s.soc === null && !(this.sunny && (s.sun !== null || made))) return this.say("No word from the battery", "The battery sensor has no reading.");
    const soc = s.soc === null ? "" : `${Math.round(s.soc)}%`;
    if (!this.sunny) return this.say(`Battery at ${soc}`, [this.battery(s, f), grid].filter(Boolean).join(" "));
    const total = made && !t.old && t.made > 0 ? `${units(t.made)} so far${t.due ? `, ${units(t.due).split("\u00a0")[0]} expected` : " today"}.` : t.due ? `${units(t.due)} expected today.` : "";
    if (f.make) {
      const with_ = !this.stored || s.soc === null ? "" : f.fill ? ", battery filling" : f.give ? ", battery helping" : s.soc >= 99.5 ? ", battery full" : "";
      return this.say(`Making ${kw(s.sun)}${with_}`, [this.stored && soc && s.soc < 99.5 && `Battery ${soc}${f.fill && this.left(s) ? `, full in ${this.left(s)}` : f.give ? `, giving ${kw(s.bat)}` : ""}.`, grid, total].filter(Boolean).join(" "));
    }
    if (this.stored && soc) return this.say(`Battery at ${soc}`, [this.battery(s, f), grid, made && t.made > 0 && `Made ${units(t.made)} ${t.old ? "yesterday" : "today"}.`].filter(Boolean).join(" "));
    if (!made && s.sun === null) return this.say("No word from the panels", "The solar sensor has no reading.");
    const next = t.next ? ` ${units(t.next)} expected tomorrow.` : "";
    if (made && t.made > 0 && (night || s.sun === null)) {
      if (t.old) return this.say(`Made ${units(t.made)} yesterday`, t.due ? `${units(t.due)} expected today.` : grid);
      const gap = t.due ? t.made - t.due : 0;
      return this.say(`Made ${units(t.made)} today`, `${!t.due ? "" : Math.abs(gap) < t.due * 0.03 ? "Just as expected." : `${units(Math.abs(gap))} ${gap > 0 ? "more" : "less"} than expected.`}${next}`.trim() || grid);
    }
    this.say(night ? "Waiting for the sun" : "No power just now", total || grid);
  }

  /* ----- the view behind the card ----- */

  open() {
    const sun = this.sunny, bat = this.stored, net = !!this.config.grid, n = this.cells = 10;
    const W = 250, H = 104, D = 170, R = 78, o = 16, slope = Math.atan2(R, D / 2), eave = [D / 2 + o, -H + o * Math.tan(slope)], L = Math.hypot(eave[0], H + R + eave[1]), RW = W + 2 * o;
    const face = (w, h, at, inner, extra = "") => `<div class="face" style="left:${-w / 2}px;top:${-h / 2}px;width:${w}px;height:${h}px;transform:${at};${extra}">${inner}</div>`, art = (w, h, inner, cls = "") => svg(`0 0 ${w} ${h}`, inner, cls, "none");
    const deg = 90 - slope * 180 / Math.PI, mid = `${((-(H + R) + eave[1]) / 2).toFixed(1)}px`, cw = (RW - 36) / 5, ch = (L - 26) / 2;
    const pv = [0, 1].map((r) => Array.from({ length: 5 }, (_, i) => { const x = 14 + i * (cw + 2), y = 10 + r * (ch + 4); return `<path class="pv" d="M${x} ${y}h${cw}v${ch}h-${cw}z"/><path d="M${x + cw / 2} ${y}v${ch}M${x} ${y + ch / 2}h${cw}M${x} ${y + ch / 4}h${cw}M${x} ${y + ch * 0.75}h${cw}" stroke="#35598f"/>`; }).join("")).join("");
    const box = (w, h, d, x, z, front, tone) => face(w, h, `translate3d(${x}px,${-h / 2}px,${z + d / 2}px)`, art(w, h, front)) + face(d, h, `translate3d(${x + w / 2}px,${-h / 2}px,${z}px) rotateY(90deg)`, "", `background:${tone[0]}`) + face(d, h, `translate3d(${x - w / 2}px,${-h / 2}px,${z}px) rotateY(-90deg)`, "", `background:${tone[1]}`) + face(w, d, `translate3d(${x}px,${-h}px,${z}px) rotateX(90deg)`, "", `background:${tone[2]}`);
    const big = !sun, pw = big ? 82 : 60, ph = big ? 122 : 92, px = 196, pz = 60, cellH = (ph - 18) / n;
    const vein = (d, cls) => `<g class="vein ${cls}"><path class="haze" d="${d}"/><path class="rope" d="${d}"/><path class="flow" d="${d}"/></g>`;
    const G = 760, g = (x, z) => `${G / 2 + x} ${G / 2 + z}`, ix = W / 2 - 34;
    const side = `polygon(0 ${R}px,50% 0,100% ${R}px,100% 100%,0 100%)`, gable = (x, turn, tone) => face(D, H + R, `translate3d(${x}px,${-(H + R) / 2}px,0) rotateY(${turn}deg)`, art(D, H + R, `<path d="M0 0h${D}v${H + R}H0z" fill="${tone}"/><path class="pane" d="M${D / 2 - 17} ${R + 24}h34v34h-34z"/><path d="M${D / 2} ${R + 24}v34M${D / 2 - 17} ${R + 41}h34" stroke="${tone}" stroke-width="3"/>`), `clip-path:${side}`);
    this.stage(this.config.name || (sun ? (bat ? "Solar and battery" : "Solar") : "Battery"), `<div class="air">${svg("0 0 560 372", `<radialGradient id="halo"><stop class="h0" stop-color="#ffd05c" stop-opacity=".75"/><stop class="h0" offset=".22" stop-color="#ffd05c" stop-opacity=".28"/><stop class="h0" offset="1" stop-color="#ffd05c" stop-opacity="0"/></radialGradient>${Array.from({ length: 34 }, (_, i) => `<circle class="star" cx="${(i * 97 + 31) % 560}" cy="${(i * 53 + 12) % 170}" r="${i % 5 ? 0.9 : 1.6}"/>`).join("")}<g class="orb3"><circle r="150" fill="url(#halo)"/><circle class="ball" r="15"/></g><path d="M0 222Q90 176 190 206Q300 160 400 204Q480 178 560 210V372H0z" fill="#101925"/>`, "", "xMidYMid slice")}</div>
      <div class="world"><div class="tilt"><div class="cam"><div class="drift">
        ${face(G, G, "rotateX(90deg)", art(G, G, `<radialGradient id="lawn"><stop stop-color="#26364a"/><stop offset=".55" stop-color="#16202d"/><stop offset="1" stop-color="#0c1119" stop-opacity="0"/></radialGradient><circle cx="${G / 2}" cy="${G / 2}" r="${G / 2}" fill="url(#lawn)"/><path d="M${g(-W / 2 - 12, -D / 2 + 6)}h${W + 40}v${D + 8}h-${W + 40}z" fill="#05080c" opacity=".55"/>
          ${bat ? vein(`M${g(ix, D / 2)}V${G / 2 + D / 2 + 34}H${G / 2 + px}V${G / 2 + pz + 18}`, "v-bat") : ""}${net ? vein(`M${g(-215, 70)}V${G / 2 + D / 2 + 34}H${G / 2 - W / 2 + 40}V${G / 2 + D / 2}`, "v-net") : ""}`))}
        ${gable(W / 2, 90, "#33445a")}${gable(-W / 2, -90, "#1d2938")}
        ${face(W, H, `translate3d(0,${-H / 2}px,${D / 2}px)`, art(W, H, `<path d="M0 0h${W}v${H}H0z" fill="#2a394d"/><path class="pane" d="M24 32h40v34H24zM80 32h40v34H80z"/><path d="M44 32v34M100 32v34" stroke="#2a394d" stroke-width="3"/><path d="M140 34h32v70h-32z" fill="#182231"/><circle cx="165" cy="72" r="2" fill="#aab6c4"/>
          ${sun ? vein(`M${W - 34} 0V34`, "v-sun") : ""}${bat ? vein(`M${W - 34} 66V${H}`, "v-bat") : ""}${net ? vein(`M40 ${H}V84H12V22`, "v-net") : ""}<rect x="${W - 50}" y="32" width="32" height="42" rx="5" fill="#e8edf4"/><circle class="led" cx="${W - 34}" cy="43" r="3"/><path d="M${W - 43} 54h18M${W - 43} 61h18" stroke="#8fa0b5" stroke-width="2"/>`))}
        ${face(RW, L, `translate3d(0,${mid},${-eave[0] / 2}px) rotateX(${-deg}deg)`, "", "background:#1c2736")}
        ${face(RW, L, `translate3d(0,${mid},${eave[0] / 2}px) rotateX(${deg}deg)`, art(RW, L, `<path d="M0 0h${RW}v${L}H0z" fill="#3a2f38"/>${sun ? `${pv}<path class="pvglow" d="M14 10h${RW - 28}v${L - 20}H14z"/><clipPath id="glass"><path d="M14 10h${RW - 28}v${L - 20}H14z"/></clipPath><g clip-path="url(#glass)"><path class="sweep" d="M0 0h26l-30 ${L}h-26z"/></g>` : Array.from({ length: 7 }, (_, i) => `<path d="M0 ${(i + 1) * L / 8}h${RW}" stroke="#54434c" stroke-width="2"/>`).join("")}`))}
        ${bat ? box(pw, ph, 34, px, pz, `<rect width="${pw}" height="${ph}" rx="4" fill="#dfe6ee"/><rect x="6" y="6" width="${pw - 12}" height="${ph - 12}" rx="3" fill="#0e151f"/>${Array.from({ length: n }, (_, i) => `<path class="cell" d="M10 ${(ph - 9 - (i + 1) * cellH + 1).toFixed(1)}h${pw - 20}v${(cellH - 2.5).toFixed(1)}h-${pw - 20}z"/>`).join("")}`, ["#aab6c4", "#7f8da0", "#f4f7fb"]) : ""}
        ${net ? face(90, 190, "translate3d(-215px,-95px,70px) rotateY(27deg)", art(90, 190, `<path d="M42 6h7v184h-7z" fill="#5d4a42"/><path d="M8 24h74v6H8zM16 44h58v6H16z" fill="#75605a"/><path d="M12 14v10M78 14v10M20 34v10M70 34v10" stroke="#dfe6ee" stroke-width="4"/>`)) : ""}
      </div></div></div></div>`, [32, 9], sun && bat ? `<div class="key"><span style="--c:var(--sun)">Solar</span><span style="--c:var(--bat)">Battery %</span></div>` : "");
    const deep = this.box.querySelector(".deep"), fit = () => this.box.querySelector(".world")?.style.setProperty("--k", (deep.clientWidth / 640).toFixed(3));
    fit(); this.sized?.disconnect(); (this.sized = new ResizeObserver(fit)).observe(deep);
  }
  async look(days) {
    const c = this.config, ids = { sun: [c.solar].flat().filter(Boolean), bat: [c.battery_power].flat().filter(Boolean), net: [c.grid].flat().filter(Boolean), home: [c.home].flat().filter(Boolean) }, total = c.today || c.energy;
    const got = await this.span(days, (from) => [{ type: "recorder/statistics_during_period", start_time: from, period: days === 1 ? "5minute" : "hour", statistic_ids: [...Object.values(ids).flat(), c.soc, total].filter(Boolean), types: ["mean", "state"] }]);
    if (!got) return;
    const { start, end, res: [stats] } = got, row = (id) => (id && stats?.[id]) || [];
    /* Several sensors of one kind are added up, slot by slot. */
    const add = (list, sign = 1) => { const m = new Map(); list.forEach((id) => { const k = (/^kW$/i.test(this.unit(id)) ? 1000 : 1) * sign; row(id).forEach((x) => Number.isFinite(x.mean) && m.set(x.start, [x.start, x.end, (m.get(x.start)?.[2] || 0) + x.mean * k])); }); return [...m.values()].sort((a, b) => a[0] - b[0]); };
    const sun = add(ids.sun).map(([a, b, w]) => [a, b, Math.max(0, w)]), bat = add(ids.bat, c.battery_inverted ? -1 : 1), net = add(ids.net, c.grid_inverted ? -1 : 1), home = add(ids.home);
    const soc = row(c.soc).map((x) => [x.start, x.mean]).filter((x) => Number.isFinite(x[1])), work = (rows, sign) => (rows.length ? rows.reduce((t, [a, b, w]) => t + Math.max(0, w * sign) * (b - a) / 36e8, 0) : null);
    const peak = Math.max(0, ...sun.map((x) => x[2])) / 1000, made = this.climb(row(total), total, sun.length ? (x) => (peak * (x.end - x.start)) / 36e5 * 1.2 + 0.1 : undefined);
    this.log = { start, end, sun, bat, net, home, soc, seen: sun.length ? sun : soc, made: made ?? work(sun, 1), put: work(bat, -1), gave: work(bat, 1), bought: work(net, 1), sold: work(net, -1) };
    this.draw(); this.paint();
  }
  draw() {
    const { start, end, sun, soc, made, put, gave, bought, sold } = this.log, box = this.box, X = (t) => (clamp((t - start) / (end - start), 0, 1) * 1000).toFixed(1), top = Math.max(1, ...sun.map((x) => x[2])), b = (v) => `<b>${esc(v)}</b>`;
    let area = "", line = "", last = null;
    sun.forEach(([a, z, w]) => { const y = (57 - w / top * 53).toFixed(1); area += last === null || a - last > 6e4 ? `${last === null ? "" : `V58z`}M${X(a)} 58V${y}H${X(z)}` : `V${y}H${X(z)}`; last = z; });
    soc.forEach(([t, v], i) => { const y = (55 - v / 100 * 50).toFixed(1); line += i ? `L${X(t)} ${y}` : `M${X(t)} ${y}`; });
    box.querySelector(".track svg").innerHTML = (area ? `<path class="made" d="${area}V58z"/>` : `<path class="area" d="M0 57h1000v1H0z"/>`) + (line ? `<path class="line" d="${line}"/>` : "");
    const out = [], when = this.days === 1 ? "the last 24 hours" : `the last ${this.days} days`, peak = sun.reduce((p, x) => (x[2] > (p?.[2] || 0) ? x : p), null);
    if (made !== null && this.sunny) out.push(made < 0.05 ? `The panels made nothing in ${when}.` : `The panels made ${b(units(made))} in ${when}${this.days > 1 ? `, about ${b(units(made / this.days))} a day` : peak ? `, with a best of ${b(kw(peak[2]))} at ${this.time(new Date(peak[0]), this.config.time_zone)}` : ""}.`);
    if (put !== null) out.push(`${this.sunny ? "The battery" : `In ${when} the battery`} took in ${b(units(put))} and gave back ${b(units(gave))}.`);
    if (bought !== null) out.push(`You bought ${b(units(bought))}${sold >= 0.05 ? ` and sold ${b(units(sold))}` : ""}.`);
    box.querySelector(".sum").innerHTML = out.join(" ") || (soc.length ? `Battery % over ${when}.` : "Home Assistant has no history for this yet.");
  }
  paint() {
    const c = this.config, box = this.box, el = (x) => box?.querySelector(x);
    if (!box?.open || !el(".big")) return;
    const v = Number(el("input").value), log = this.log, now = v >= 1000 || !log, t = now ? Date.now() : log.start + (log.end - log.start) * v / 1000;
    const at = (rows) => rows.find(([a, b]) => a <= t && t < b)?.[2] ?? null, before = (rows) => { let hit = null; for (const p of rows) { if (p[0] > t) break; hit = p[1]; } return hit; };
    const s = now ? this.now() : { sun: at(log.sun), bat: at(log.bat), net: at(log.net), soc: before(log.soc), home: at(log.home) };
    if (!now && s.home === null && log.net.length) s.home = Math.max(0, (s.sun || 0) + (s.bat || 0) + (s.net || 0));
    const f = this.flows(s), sky = this.sky(new Date(t)), day = !sky.night || f.make;
    Object.entries({ day, makes: f.make, fills: f.fill, gives: f.give, buys: f.buy, sells: f.sell, uses: f.use || (s.home === null && !day), fault: now && this.faulty(), onbat: !this.sunny || (!f.make && s.soc !== null) }).forEach(([k, on]) => box.classList.toggle(k, !!on));
    this.best = Math.max(this.best || 0, s.sun || 0, log ? Math.max(0, ...log.sun.map((x) => x[2])) : 0);
    box.style.setProperty("--lit", f.make ? (0.15 + 0.45 * s.sun / Math.max(1, this.best)).toFixed(2) : 0);
    this.fillBars(".cell", s.soc, box);
    const a = day === !sky.night ? sky.at : 0.95;
    el(".orb3").setAttribute("transform", `translate(${(50 + 460 * a).toFixed(0)} ${(196 - 128 * Math.sin(Math.PI * a)).toFixed(0)})`);
    el(".ball").setAttribute("fill", day ? "#ffe08a" : "#dfe6ee");
    box.querySelectorAll(".h0").forEach((x) => x.setAttribute("stop-color", day ? "#ffb84a" : "#5a74a0"));
    /* The big number is what the panels make, or the battery's charge while they make nothing. */
    const power = this.sunny && (f.make || s.soc === null), txt = power ? (s.sun === null ? (now && this.tally().made !== null ? units(this.tally().made) : "–") : kw(f.make ? s.sun : 0)) : s.soc === null ? "–" : `${Math.round(s.soc)}\u00a0%`, [n, u] = txt.split("\u00a0");
    el(".big span").textContent = n; el(".big small").textContent = u ? (u === "%" ? u : ` ${u}`) : "";
    const zone = c.time_zone || this._hass.config?.time_zone, date = new Date(t).toLocaleDateString(this._hass.locale?.language, { weekday: "short", day: "numeric", month: "short", timeZone: zone });
    const does = this.sunny && f.make ? "Making power" : f.fill ? "Charging" : f.give ? "On battery" : this.sunny ? (day ? "No power" : "Dark") : "Resting";
    el(".top p").textContent = `${now && this.faulty() ? "Inverter fault" : does}${now ? "" : `, ${date} at ${this.time(new Date(t), zone)}`}`;
    const fact = (value, label, cls) => `<span class="${cls}"><b>${esc(value)}</b>${label}</span>`, tally = now && this.sunny ? this.tally() : {};
    el(".facts").innerHTML = [power && s.soc !== null && fact(`${Math.round(s.soc)}%`, "battery", "c-bat"), (f.fill || f.give) && fact(kw(s.bat), f.fill ? "into battery" : "from battery", "c-bat"), (f.buy || f.sell) && fact(kw(s.net), f.buy ? "buying" : "selling", "c-net"), s.home !== null && fact(kw(s.home), "home is using", ""),
      tally.made > 0 && fact(units(tally.made), tally.old ? "yesterday" : "today", "c-sun"), tally.due > 0 && !this.stored && fact(units(tally.due), "expected today", ""), tally.next > 0 && !this.stored && !f.make && fact(units(tally.next), "tomorrow", "")].filter(Boolean).join("");
    el("input").setAttribute("aria-valuetext", now ? "Now" : `${date}, ${this.time(new Date(t), zone)}`);
  }
  getCardSize() { return 5; }
  getGridOptions() { return { columns: 12, rows: 5, min_columns: 6, min_rows: 4 }; }
}

/* ---------- register ---------- */

window.customCards = window.customCards || [];
[
  ["crane-house-card", CraneHouse, "Crane: House", "Every room in a cut-open house, coloured by temperature"],
  ["crane-price-card", CranePrice, "Crane: Electricity price", "Today's half-hour prices and when it gets cheap"],
  ["crane-car-card", CraneCar, "Crane: Car", "Range, battery and charging on a paper road"],
  ["crane-bins-card", CraneBins, "Crane: Bins", "Which bin, which day, and whether it is at the kerb"],
  ["crane-homes-card", CraneHomes, "Crane: Two homes", "Two places side by side, each with its own time and sky"],
  ["crane-solar-card", CraneSolar, "Crane: Solar and battery", "What the panels make and what the battery holds, with either one or both"],
  ["crane-washing-card", CraneWashing, "Crane: Washing line", "What is washing, drying or waiting to be emptied"],
].forEach(([type, cls, name, description]) => {
  if (customElements.get(type)) return;
  customElements.define(type, cls);
  window.customCards.push({ type, name, description, preview: true, documentationURL: "https://github.com/judevincy/paper-cranes-1/blob/main/SETUP.md" });
});
/* Headline lettering: a subset of Sansita Swashed Bold under the SIL Open Font License, see FONT-LICENSE.txt.
   Fonts cannot be declared inside a shadow root, so it is added to the page once. */
if (![...document.fonts].some((f) => f.family.replace(/"/g, "") === "Crane Cut")) {
  const face = new FontFace("Crane Cut", "url(data:font/woff2;base64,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)");
  document.fonts.add(face);
  face.load().catch(() => {});
}
console.info(`Paper Cranes ${VERSION}`);
