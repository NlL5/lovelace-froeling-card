// Base Class
class BaseFroelingCard extends HTMLElement {
    constructor() {
        super();
        this.attachShadow({ mode: "open" });
        this._config = null;
        this._hass = null;
        this._svgLoaded = false;
        this._handleTextClick = this._handleTextClick.bind(this);
        this.shadowRoot.addEventListener("click", this._handleTextClick);
    }

    setConfig(config) {
        this._config = config;
        this.shadowRoot.innerHTML = `
      <style>

        .displayOff {
          display: none;
        }

        svg {
          width: 100%;
          height: auto;
          display: block;
        }

        .clickable-text {
          cursor: pointer;
        }

        .clickable-text:hover {
          opacity: 0.8;
        }

        .heating-element-rod {
          fill: #BBBBBB;
        }

        .heating-element-symbol {
          fill: #646464;
        }

        .heating-element-rod.heating-element-on,
        .heating-element-symbol.heating-element-on {
          fill: #FF8C00;
        }
      </style>
      <ha-card class="card-content ha-scrollbar">Loading…</ha-card>
    `;
        this._loadSvg();
    }

    set hass(hass) {
        this._hass = hass;
        currentLang = hass.language || hass.locale?.language;
        if (!this._svgLoaded || !this._config?.entities) return;
        this._updateAll();
    }

    async _loadSvg() {
        try {
            const res = await fetch(this.svgUrl);
            if (!res.ok) {
                throw new Error(`HTTP ${res.status}: Failed to load SVG`);
            }
            let svg = await res.text();
            if (this._config?.viewBox) {
                svg = this._applySvgViewBox(svg, this._config.viewBox);
            }
            this.shadowRoot.querySelector(".card-content").innerHTML = svg;
            this._renderHeatingElements();
            this._svgLoaded = true;
            if (this._hass) this._updateAll();
        } catch (error) {
            console.error(`[Froeling Card] SVG load error: ${error.message}`);
            this.shadowRoot.querySelector(".card-content").innerHTML = `<div style="color: var(--error-color); text-align: center; padding: 20px; font-size: 14px;">Failed to load SVG: ${error.message}</div>`;
        }
    }

    _applySvgViewBox(svgText, viewBox) {
        const parser = new DOMParser();
        const doc = parser.parseFromString(svgText, "image/svg+xml");
        const svg = doc.documentElement;
        if (!svg || svg.tagName?.toLowerCase() !== "svg") {
            return svgText;
        }

        let value;
        if (typeof viewBox === "string") {
            value = viewBox.trim();
        } else {
            const parts = ["x", "y", "width", "height"].map((key) => viewBox?.[key]);
            if (parts.some((part) => part === undefined || part === null || part === "")) {
                return svgText;
            }
            value = parts.join(" ");
        }

        if (value) {
            svg.setAttribute("viewBox", value);
        }
        return new XMLSerializer().serializeToString(svg);
    }

    _updateAll() {
        Object.entries(this._config.entities).forEach(([id, cfg]) => {
            const stateObj = cfg.entity ? this._hass.states[cfg.entity] : undefined;
            const state = stateObj?.state ?? "N/A";

            let formatted = "N/A";
            if (stateObj) {
                const isNumeric = stateObj.state !== "" && !isNaN(Number(stateObj.state));
                formatted = isNumeric
                    ? this._hass.formatEntityState(stateObj)
                    : stateObj.state;
            }

            if (id.startsWith("txt_")) {
                this._updateSvgText(id, formatted, cfg.entity);
            }

            if (cfg.stateClasses) {
                this._updateSvgStyle(id, state, cfg.stateClasses);
            }

            const displayId = cfg.displayId || (id.startsWith("grp_") ? id.slice(4) : undefined);
            const display = cfg.display === undefined ? true : cfg.display;
            if (displayId) {
                this._updateDisplay(displayId, display);
            }
        });
        this._updateHeatingElements();
    }

    // Heating elements, e.g. an electric heating rod run by an energy manager
    // with surplus solar power. They are not part of the Froeling controller,
    // so they are drawn on top of the SVG. Cards with a tank set
    // this.heatingElementArea to support them.
    _heatingElementConfigs() {
        const configs = this._config?.heating_elements;
        if (!configs || !this.heatingElementArea) return [];
        return (Array.isArray(configs) ? configs : Object.values(configs))
            .filter((cfg) => cfg && cfg.entity);
    }

    _renderHeatingElements() {
        const svg = this.shadowRoot.querySelector(".card-content svg");
        const area = this.heatingElementArea;
        if (!svg || !area) return;
        const ns = "http://www.w3.org/2000/svg";
        const make = (tag, attrs, parent) => {
            const el = document.createElementNS(ns, tag);
            Object.entries(attrs).forEach(([key, value]) => el.setAttribute(key, value));
            parent.appendChild(el);
            return el;
        };

        this._heatingElementConfigs().forEach((cfg, index) => {
            const y = typeof cfg.position === "number"
                ? cfg.position
                : area.positions[cfg.position] ?? area.positions.bottom;
            const rodLeft = area.wallX - area.rodLength;
            const labelRight = rodLeft - 3;
            const labelLeft = labelRight - 78;

            const group = make("g", { id: `heating-element-${index}` }, svg);
            make("title", {}, group).textContent = cfg.name || t("heizstab");

            // Flange in the tank wall and the rod pointing into the tank
            make("rect", {
                x: area.wallX - 2, y: y - 8, width: 10, height: 16, rx: 1.5,
                style: "fill:#646464",
            }, group);
            make("rect", {
                class: "heating-element-rod",
                x: rodLeft, y: y - 5, width: area.rodLength, height: 10, rx: 5,
                style: "stroke:#FFFFFF;stroke-width:1.2",
            }, group);

            // Label in the style of the other values
            const label = make("g", { "data-entity-id": cfg.entity, class: "clickable-text" }, group);
            make("path", {
                d: `M${labelRight - 3},${y + 13}h-72c-1.6,0-3-1.4-3-3v-20c0-1.6,1.4-3,3-3h72c1.6,0,3,1.4,3,3v20c0,1.6-1.4,3-3,3z`,
                style: "fill:#FFFFFF;stroke:#C8C8C8;stroke-width:1.0555",
            }, label);
            make("path", {
                d: `M${labelLeft + 26},${y + 13}h-23c-1.6,0-3-1.4-3-3v-20c0-1.6,1.4-3,3-3h23z`,
                style: "fill:#C8C8C8",
            }, label);
            make("path", {
                class: "heating-element-symbol",
                d: `M${labelLeft + 15},${y - 9}l-7,11h5l-2,8l7,-11h-5z`,
            }, label);
            make("text", {
                class: "heating-element-value",
                x: (labelLeft + 26 + labelRight) / 2,
                y: y + 5,
                style: "font-family:Roboto,Arial,Helvetica,sans-serif;font-size:14px;fill:#323232;text-anchor:middle",
            }, label);
        });
    }

    _updateHeatingElements() {
        if (!this._hass) return;
        this._heatingElementConfigs().forEach((cfg, index) => {
            const group = this.shadowRoot.querySelector(`#heating-element-${index}`);
            if (!group) return;
            const stateObj = this._hass.states[cfg.entity];
            // formatEntityState also translates text states such as levels
            const text = stateObj ? this._hass.formatEntityState(stateObj) : "N/A";
            const value = group.querySelector(".heating-element-value");
            value.textContent = text;
            // Shrink long values such as "2.400 W" to fit the label
            value.style.fontSize = "14px";
            const width = value.getComputedTextLength?.() ?? 0;
            if (width > 48) value.style.fontSize = `${Math.max(9, (14 * 48) / width)}px`;

            // Active: the state of active_entity (or entity) is one of
            // active_state, or by default "on" or a number above 0
            const activeObj = cfg.active_entity ? this._hass.states[cfg.active_entity] : stateObj;
            const activeState = activeObj?.state;
            // YAML 1.1 turns a bare on/off into a boolean
            const toState = (state) => (state === true ? "on" : state === false ? "off" : String(state).trim());
            const configured = cfg.active_state;
            const activeStates = configured === undefined || configured === null || configured === ""
                ? null
                : (Array.isArray(configured)
                    ? configured
                    : typeof configured === "string" ? configured.split(",") : [configured]
                ).map(toState);
            const active = activeStates
                ? activeStates.includes(activeState)
                : activeState === "on"
                    || (activeState !== "" && !isNaN(Number(activeState)) && Number(activeState) > 0);
            group.querySelector(".heating-element-rod").classList.toggle("heating-element-on", active);
            group.querySelector(".heating-element-symbol").classList.toggle("heating-element-on", active);
        });
    }

    _updateSvgText(id, content, entity) {
        const el = this.shadowRoot.querySelector(`#${id}`);
        if (el) {
            el.textContent = content;
            
            // Make clickable if entity exists
            if (entity) {
                el.classList.add("clickable-text");
                el.setAttribute("data-entity-id", entity);
            } else {
                el.classList.remove("clickable-text");
                el.removeAttribute("data-entity-id");
            }
        }
    }

    _handleTextClick(event) {
        const target = event.composedPath?.().find(el => el instanceof Element && el.hasAttribute("data-entity-id"))
            || (event.target instanceof Element ? event.target.closest("[data-entity-id]") : null);
        const entityId = target?.getAttribute("data-entity-id");
        if (entityId && this._hass) {
            this.dispatchEvent(new CustomEvent("hass-more-info", {
                detail: { entityId },
                bubbles: true,
                composed: true,
            }));
        }
    }

    _updateSvgStyle(id, state, stateClasses) {
        const el = this.shadowRoot.querySelector(`#${id}`);
        if (!el) return;

        [...el.classList]
            .filter(c => c.startsWith("st"))
            .forEach(c => el.classList.remove(c));

        const cls = stateClasses[state] || stateClasses.default;
        if (cls) el.classList.add(cls);
    }



    _updateDisplay(id, display) {
        const el = this.shadowRoot.querySelector(`#${id}`);
        if (!el) return;

        const on = display === true || String(display).toLowerCase() === 'on';
        el.classList.toggle("displayOff", !on);
    }

    getCardSize() {
        return 3;
    }
}

let currentLang = 'en';
const TRANSLATIONS = {
    'de': {
        'kessel': 'Kessel',
        'kesseltemperatur': 'Kesseltemperatur',
        'abgastemperatur': 'Abgastemperatur',
        'restsauerstoff': 'Restsauerstoff',
        'saugzuggeblaese': 'Saugzuggebläse',
        'kesselzustand': 'Kesselzustand',
        'pufferpumpe': 'Pufferpumpe',
        'pufferpumpen-ansteuerung': 'Pufferpumpen-Ansteuerung',
        'zweitkessel': 'Zweitkessel',
        'zweitkessel-zustand': 'Zweitkessel Zustand',
        'pumpen-ansteuerung': 'Pumpen-Ansteuerung',
        'heizkreis': 'Heizkreis',
        'aussentemperatur': 'Außentemperatur',
        'raumtemperatur': 'Raumtemperatur',
        'vorlauftemperatur': 'Vorlauftemperatur',
        'solltemperatur': 'Solltemperatur',
        'heizkreispumpe': 'Heizkreispumpe',
        'austragung': 'Austragung',
        'pellet-fuellstand': 'Pellet-Füllstand',
        'pelletverbrauch': 'Pelletverbrauch',
        'restbestand-lager': 'Restbestand Lager',
        'boilertemperatur-oben': 'Boilertemperatur oben',
        'boilerpumpe': 'Boilerpumpe',
        'boiler': 'Boiler',
        'pufferspeicher': 'Pufferspeicher',
        'temperatur-oben': 'Temperatur oben',
        'temperatur-mitte': 'Temperatur Mitte',
        'temperatur-mitte-2': 'Temperatur Mitte 2',
        'temperatur-mitte-3': 'Temperatur Mitte 3',
        'temperatur-unten': 'Temperatur unten',
        'ladezustand': 'Ladezustand',
        'zirkulationspumpe': 'Zirkulationspumpe',
        'rucklauftemperatur': 'Rücklauftemperatur',
        'solarthermie': 'Solarthermie',
        'kollektortemperatur': 'Kollektortemperatur',
        'betriebsstunden': 'Betriebsstunden',
        'kollektorpumpe': 'Kollektorpumpe',
        'heizkreis_betriebsmodus': 'Heizkreis Betriebsmodus',
        'asche_entleerung': 'Verbleibende Heizstunden bis zur Asche Entleeren Warnung',
        'fuellstand_pellets': 'Füllstand im Pelletsbehälter',
        'storage': 'Lager',
        'puffer-heizelement-leistung': 'Puffer Heizelement Leistung',
        'pufferspeicher-h3': 'Hygienespeicher H3',
        'warmwassertemperatur': 'Warmwassertemperatur',
        'heizstab': 'Heizstab',
        'heizstaebe': 'Heizstab (nicht Teil der Fröling-Regelung)',
        'position-top': 'oben',
        'position-middle': 'Mitte',
        'position-bottom': 'unten',
    },
    'en': {
        'kessel': 'Boiler',
        'kesseltemperatur': 'Boiler Temperature',
        'abgastemperatur': 'Flue Gas Temperature',
        'restsauerstoff': 'Residual Oxygen',
        'saugzuggeblaese': 'Induced Draft Fan',
        'kesselzustand': 'Boiler State',
        'pufferpumpe': 'Buffer Pump',
        'pufferpumpen-ansteuerung': 'Buffer Pump Control',
        'zweitkessel': 'Second Boiler',
        'zweitkessel-zustand': 'Second Boiler State',
        'pumpen-ansteuerung': 'Pump Control',
        'heizkreis': 'Heating Circuit',
        'aussentemperatur': 'Outside Temperature',
        'raumtemperatur': 'Room Temperature',
        'vorlauftemperatur': 'Flow Temperature',
        'solltemperatur': 'Desired Temperature',
        'heizkreispumpe': 'Heating Circuit Pump',
        'austragung': 'Discharge',
        'pellet-fuellstand': 'Pellet Level',
        'pelletverbrauch': 'Pellet Consumption',
        'restbestand-lager': 'Remaining Stock in Storage',
        'boilertemperatur-oben': 'Boiler Temperature Top',
        'boilerpumpe': 'Boiler Pump',
        'boiler': 'Boiler',
        'pufferspeicher': 'Buffer Tank',
        'temperatur-oben': 'Temperature Top',
        'temperatur-mitte': 'Temperature Middle',
        'temperatur-mitte-2': 'Temperature Middle 2',
        'temperatur-mitte-3': 'Temperature Middle 3',
        'temperatur-unten': 'Temperature Bottom',
        'ladezustand': 'Charge Level',
        'zirkulationspumpe': 'Circulation Pump',
        'rucklauftemperatur': 'Return Temperature',
        'solarthermie': 'Solar Thermal',
        'kollektortemperatur': 'Collector Temperature',
        'betriebsstunden': 'Operating Hours',
        'kollektorpumpe': 'Collector Pump',
        'heizkreis_betriebsmodus': 'Heating Circuit Operating Mode',
        'asche_entleerung': 'Remaining Heating Hours until Ash Emptying Warning',
        'fuellstand_pellets': 'Level in Pellet Container',
        'storage': 'Storage',
        'puffer-heizelement-leistung': 'Buffer Heating Element Power',
        'pufferspeicher-h3': 'Hygienic Buffer Tank H3',
        'warmwassertemperatur': 'DHW Temperature',
        'heizstab': 'Heating element',
        'heizstaebe': 'Heating element (not part of the Froeling controller)',
        'position-top': 'top',
        'position-middle': 'middle',
        'position-bottom': 'bottom',
    }
};

const t = (key) => {
    const lang = currentLang.split('-')[0];
    return TRANSLATIONS[lang]?.[key] || TRANSLATIONS['en']?.[key] || key;
};
// SCHEMA HELPERS

// Text / Sensor Entity
const textEntity = (id, title, opts = {}) => ({
    name: id,
    title,
    type: "expandable",
    expanded: false,
    schema: [
        {
            name: "entity",
            required: true,
            selector: { entity: {} },
        },
        ...(opts.display !== false
            ? [
                {
                    name: "display",
                    title: "display",
                    selector: { boolean: {} },
                },
            ]
            : []),
    ],
});

// Binary Sensor with State Classes
const binaryEntity = (id, title) => ({
    name: id,
    title,
    type: "expandable",
    expanded: false,
    schema: [
        {
            name: "entity",
            required: true,
            selector: { entity: { domain: "binary_sensor" } },
        },
        {
            name: "stateClasses",
            title: "stateClasses",
            type: "expandable",
            expanded: false,
            schema: [
                {
                    name: 'on',
                    title: 'on',
                    selector: { text: {} },
                },
                {
                    name: 'default',
                    title: 'default',
                    selector: { text: {} },
                },
            ],
        },
    ],
});

// State Entity mit State Classes
const stateEntity = (id, title, states = []) => ({
    name: id,
    title,
    type: "expandable",
    schema: [
        {
            name: "entity",
            required: true,
            selector: { entity: {} },
        },
        {
            name: "stateClasses",
            title: "stateClasses",
            type: "expandable",
            schema: [
                ...states.map((state) => ({
                    name: state,
                    title: state,
                    selector: { text: {} },
                })),
                {
                    name: "default",
                    title: "default",
                    selector: { text: {} },
                },
            ],
        },
    ],
});

const toggleEntity = (id, title, defaultDisplayId) => ({
    name: id,
    title,
    type: "expandable",
    expanded: false,
    displayId: defaultDisplayId,
    schema: [
        {
            name: "display",
            title: "display",
            selector: { boolean: {} },
            default: true,
        },
    ],
});

const viewBoxGroup = (title, x, y, width, height) => ({
    name: "viewBox",
    title,
    type: "expandable",
    expanded: false,
    schema: [
        {
            name: "x",
            title: "x",
            selector: { number: {} },
            default: x,
        },
        {
            name: "y",
            title: "y",
            selector: { number: {} },
            default: y,
        },
        {
            name: "width",
            title: "width",
            selector: { number: {} },
            default: width,
        },
        {
            name: "height",
            title: "height",
            selector: { number: {} },
            default: height,
        },
    ],
});

// Heating elements (not part of the Froeling controller): element_1 and
// element_2 in the editor, further element_N keys in YAML
const heatingElementGroup = () => ({
    name: "heating_elements",
    title: t("heizstaebe"),
    type: "expandable",
    expanded: false,
    schema: [1, 2].map((n) => ({
        name: `element_${n}`,
        title: `${t("heizstab")} ${n}`,
        type: "expandable",
        expanded: false,
        schema: [
            { name: "entity", title: "entity", selector: { entity: {} } },
            { name: "active_entity", title: "active_entity", selector: { entity: {} } },
            { name: "active_state", title: "active_state", selector: { text: {} } },
            {
                name: "position",
                title: "position",
                selector: {
                    select: {
                        mode: "dropdown",
                        options: ["top", "middle", "bottom"].map((value) => ({
                            value,
                            label: t(`position-${value}`),
                        })),
                    },
                },
            },
            { name: "name", title: "name", selector: { text: {} } },
        ],
    })),
});

// Card Entity Group
const entityGroup = (name, title, schema) => ({
    name,
    type: "expandable",
    title,
    expanded: true,
    schema,
});

// Individual Cards
class FroelingAIOCard extends BaseFroelingCard {
    constructor() {
        super();
        this.svgUrl = "/local/community/lovelace-froeling-card/aio.svg";
    }

    static getStubConfig() {
        return {
            viewBox: { x: 0, y: 0, width: 800, height: 540 },
            entities: {
                // KesselCard
                'txt_ash-counter': {
                    entity: 'sensor.froeling_verbleibende_heizstunden_bis_zur_asche_entleeren_warnung',
                    displayId: 'ash-counter',
                    display: 'on'
                },
                'txt_fan-rpm': {
                    entity: 'sensor.froeling_saugzugdrehzahl',
                    displayId: 'fan-rpm',
                    display: 'on'
                },
                'txt_boiler-temp': {
                    entity: 'sensor.froeling_kesseltemperatur',
                    displayId: 'boiler-temp',
                    display: 'on'
                },
                'txt_flue-gas': {
                    entity: 'sensor.froeling_abgastemperatur',
                    displayId: 'flue-gas',
                    display: 'on'
                },
                'txt_lambda': {
                    entity: 'sensor.froeling_restsauerstoffgehalt',
                    displayId: 'lambda',
                    display: 'on'
                },
                'txt_pump-04-rpm': {
                    entity: 'sensor.froeling_puffer_1_pufferpumpen_ansteuerung',
                    displayId: 'pump-04-rpm',
                    display: 'on'
                },
                'obj_pump-04': {
                    entity: 'binary_sensor.froeling_puffer_1_pumpe_an_aus',
                    stateClasses: {
                        'on': 'stPumpActive',
                        'default': 'stPumpInActive',
                    }
                },
                'obj_flame': {
                    entity: 'sensor.froeling_kesselzustand',
                    stateClasses: {
                        'Vorheizen': 'st4',
                        'Heizen': 'stHeatingOn',
                        'SH Heizen': 'stHeatingOn',
                        'Feuererhaltung': 'st6',
                        'Feuer Aus': 'st9',
                        'default': 'stHeatingOff'
                    }
                },

                // HeizkreisCard
                'txt_outside-temp': {
                    entity: 'sensor.froeling_aussentemperatur',
                    displayId: 'outside-temp',
                    display: 'on',
                },
                'txt_room-temp': {
                    entity: 'sensor.froeling_raumtemperatur',
                    displayId: 'room-temp',
                    display: 'on',
                },
                'txt_flow-temp': {
                    entity: 'sensor.froeling_hk01_vorlauf_isttemperatur',
                    displayId: 'flow-temp',
                    display: 'on',
                },
                'obj_pump-01': {
                    entity: 'binary_sensor.froeling_puffer_1_pumpe_an_aus',
                    stateClasses: {
                        'on': 'stPumpActive',
                        'default': 'stPumpInActive',
                    }
                },
                'obj_heating': {
                    entity: 'select.froeling_hk1_operating_mode',
                    stateClasses: {
                        'aus': 'st1',
                        'automatik': 'stPumpActive',
                        'extraheizen': 'stHeatingOn',
                        'partybetrieb': 'st9',
                        'default': 'stHeatingOff'
                    }
                },

                // AustragungCard
                'grp_storage': {
                    displayId: 'storage',
                    display: true,
                },
                'txt_fuel-level': {
                    entity: 'sensor.froeling_fullstand_im_pelletsbehalter',
                    displayId: 'fuel-level',
                    display: true,
                },
                'txt_consumption': {
                    entity: 'sensor.froeling_pelletverbrauch_gesamt',
                    displayId: 'consumption',
                    display: true,
                },
                'txt_storage-counter': {
                    entity: 'number.froeling_pelletlager_restbestand',
                    displayId: 'storage-counter',
                    display: true,
                },

                // BoilerCard
                'txt_dhw-temp': {
                    entity: 'sensor.froeling_boiler_1_temperatur_oben',
                    displayId: 'dhw-temp',
                    display: true,
                },

                // PufferCard
                'txt_heating-element-power': {
                    entity: 'sensor.froeling_heating_element_power',
                    displayId: 'buffer-heating-element',
                    display: true,
                },
                'txt_buffer-upper-sensor': {
                    entity: 'sensor.froeling_puffer_1_temperatur_oben',
                    displayId: 'buffer-upper-sensor',
                    display: true,
                },
                'txt_buffer-lower-sensor': {
                    entity: 'sensor.froeling_puffer_1_temperatur_unten',
                    displayId: 'buffer-lower-sensor',
                    display: true,
                },
                'txt_buffer-load': {
                    entity: 'sensor.froeling_puffer_1_ladezustand',
                    displayId: 'buffer-load',
                    display: true,
                },
                'txt_pump-03-rpm': {
                    entity: 'sensor.froeling_puffer_1_pufferpumpen_ansteuerung',
                    displayId: 'pump-03-rpm',
                    display: true,
                },
                'obj_pump-03': {
                    entity: 'binary_sensor.froeling_puffer_1_pumpe_an_aus',
                    stateClasses: {
                        'on': 'stPumpActive',
                        'default': 'stPumpInActive',
                    }
                },
                // ZirkulationspumpeCard
                'txt_circulation-pump-rpm': {
                    entity: 'sensor.froeling_drehzahl_der_zirkulations_pumpe',
                    displayId: 'pump-02-rpm',
                    display: true,
                },
                'obj_pump-02': {
                    entity: 'binary_sensor.froeling_zirkulationspumpe_an_aus',
                    stateClasses: {
                        'on': 'stPumpActive',
                        'default': 'stPumpInActive',
                    }
                },
            }
        };
    }

    static getConfigForm() {
        return {
            schema: [
                viewBoxGroup("SVG viewBox", 0, 0, 800, 540),
                entityGroup("entities", t("kessel"), [
                    textEntity("txt_ash-counter", t("asche_entleerung")),
                    textEntity("txt_fan-rpm", t("saugzuggeblaese")),
                    textEntity("txt_boiler-temp", t("kesseltemperatur")),
                    textEntity("txt_flue-gas", t("abgastemperatur")),
                    textEntity("txt_lambda", t("restsauerstoff")),
                    textEntity("txt_pump-04-rpm", t("pufferpumpen-ansteuerung")),
                    binaryEntity("obj_pump-04", t("heizkreispumpe")),
                    stateEntity("obj_flame", t("kesselzustand"), ["Vorheizen", "Heizen", "SH Heizen", "Feuererhaltung", "Feuer Aus"]),

                ]),
                entityGroup("entities", t("heizkreis"), [
                    textEntity("txt_outside-temp", t("aussentemperatur")),
                    textEntity("txt_room-temp", t("raumtemperatur")),
                    textEntity("txt_flow-temp", t("vorlauftemperatur")),
                    binaryEntity("obj_pump-01", t("heizkreispumpe")),
                    stateEntity("obj_heating", t("heizkreis_betriebsmodus"), ["aus", "automatik", "extraheizen", "partybetrieb"]),
                ]),
                entityGroup("entities", t("austragung"), [
                    toggleEntity("grp_storage", t("storage"), "storage"),
                    textEntity("txt_fuel-level", t("pellet-fuellstand")),
                    textEntity("txt_consumption", t("pelletverbrauch")),
                    textEntity("txt_storage-counter", t("restbestand-lager")),
                ]),
                entityGroup("entities", t("boiler"), [
                    textEntity("txt_dhw-temp", t("boilertemperatur-oben")),
                ]),
                entityGroup("entities", t("pufferspeicher"), [
                    textEntity("txt_heating-element-power", t("puffer-heizelement-leistung")),
                    textEntity("txt_buffer-upper-sensor", t("temperatur-oben")),
                    textEntity("txt_buffer-lower-sensor", t("temperatur-unten")),
                    textEntity("txt_buffer-load", t("ladezustand")),
                    textEntity("txt_pump-03-rpm", t("pumpen-ansteuerung")),
                    binaryEntity("obj_pump-03", t("pufferpumpe")),
                ]),
                entityGroup("entities", t("zirkulationspumpe"), [
                    textEntity("txt_circulation-pump-rpm", t("pumpen-ansteuerung")),
                    binaryEntity("obj_pump-02", t("zirkulationspumpe")),
                ]),
            ]
        };
    }

}

customElements.define("froeling-aio-card", FroelingAIOCard);

// Froeling Kessel Card
class FroelingKesselCard extends BaseFroelingCard {
    constructor() {
        super();
        this.svgUrl = "/local/community/lovelace-froeling-card/kessel.svg";
    }

    static getStubConfig() {
        return {
            viewBox: { x: 40, y: 40, width: 330, height: 200 },
            entities: {
                'txt_ash-counter': {
                    entity: 'sensor.froeling_verbleibende_heizstunden_bis_zur_asche_entleeren_warnung',
                    displayId: 'ash-counter',
                    display: 'on'
                },
                'txt_fuel-level': {
                    entity: 'sensor.froeling_fullstand_im_pelletsbehalter',
                    displayId: 'fuel-level',
                    display: 'on'
                },
                'txt_fan-rpm': {
                    entity: 'sensor.froeling_saugzugdrehzahl',
                    displayId: 'fan-rpm',
                    display: 'on'
                },
                'txt_boiler-temp': {
                    entity: 'sensor.froeling_kesseltemperatur',
                    displayId: 'boiler-temp',
                    display: 'on'
                },
                'txt_flue-gas': {
                    entity: 'sensor.froeling_abgastemperatur',
                    displayId: 'flue-gas',
                    display: 'on'
                },
                'txt_lambda': {
                    entity: 'sensor.froeling_restsauerstoffgehalt',
                    displayId: 'lambda',
                    display: 'on'
                },
                'txt_pump-01-rpm': {
                    entity: 'sensor.froeling_puffer_1_pufferpumpen_ansteuerung',
                    displayId: 'pump-01-rpm',
                    display: 'on'
                },
                'txt_return-temp': {
                    entity: 'sensor.froeling_rucklauffuhler',
                    displayId: 'return-temp',
                    display: 'on'
                },
                'obj_flame': {
                    entity: 'sensor.froeling_kesselzustand',
                    stateClasses: {
                        'Vorheizen': 'st4',
                        'Heizen': 'stHeatingOn',
                        'SH Heizen': 'stHeatingOn',
                        'Feuererhaltung': 'st6',
                        'Feuer Aus': 'st9',
                        'default': 'stHeatingOff'
                    }
                },
                'obj_pump': {
                    entity: 'binary_sensor.froeling_puffer_1_pumpe_an_aus',
                    stateClasses: {
                        'on': 'stPumpActive',
                        'default': 'stPumpInActive',
                    }
                }
            }
        };
    }

    static getConfigForm() {
        return {
            schema: [
                viewBoxGroup("SVG viewBox", 40, 40, 330, 200),
                entityGroup("entities", t("kessel"), [
                    textEntity("txt_ash-counter", t("asche_entleerung")),
                    textEntity("txt_fuel-level", t("fuellstand_pellets")),
                    textEntity("txt_fan-rpm", t("saugzuggeblaese")),
                    textEntity("txt_boiler-temp", t("kesseltemperatur")),
                    textEntity("txt_flue-gas", t("abgastemperatur")),
                    textEntity("txt_lambda", t("restsauerstoff")),
                    textEntity("txt_pump-01-rpm", t("pufferpumpen-ansteuerung")),
                    textEntity("txt_return-temp", t("rucklauftemperatur")),
                    stateEntity("obj_flame", t("kesselzustand"), ["Vorheizen", "Heizen", "SH Heizen", "Feuererhaltung", "Feuer Aus"]),
                    binaryEntity("obj_pump", t("pufferpumpe")),
                ]),
            ]
        };
    }

}

customElements.define("froeling-kessel-card", FroelingKesselCard);

class FroelingZweitKesselCard extends BaseFroelingCard {
    constructor() {
        super();
        this.svgUrl = "/local/community/lovelace-froeling-card/kessel2.svg";
    }

    static getStubConfig() {
        return {
            viewBox: { x: 35, y: 15, width: 290, height: 250 },
            entities: {
                'txt_boiler2-temp': {
                    entity: 'sensor.froeling_zweitkessel_temperatur',
                    displayId: 'boiler2-temp',
                    display: true,
                },
                'obj_flame': {
                    entity: 'sensor.froeling_zweitkessel_zustand',
                    stateClasses: {
                        'Vorheizen': 'st4',
                        'Heizen': 'stHeatingOn',
                        'SH Heizen': 'stHeatingOn',
                        'Feuererhaltung': 'st6',
                        'Feuer Aus': 'st9',
                        'default': 'stHeatingOff'
                    }
                },
            },
        };
    }

    static getConfigForm() {
        return {
            schema: [
                viewBoxGroup("SVG viewBox", 35, 15, 290, 250),
                entityGroup("entities", t("zweitkessel"), [
                    textEntity("txt_boiler2-temp", "Zweitkessel Temperatur"),
                    stateEntity("obj_flame", t("zweitkessel-zustand"), ["Vorheizen", "Heizen", "SH Heizen", "Feuererhaltung", "Feuer Aus"]),
                ]),
            ]
        };
    }
}

customElements.define("froeling-zweitkessel-card", FroelingZweitKesselCard);


class FroelingKesselOhnePelletsCard extends BaseFroelingCard {
    constructor() {
        super();
        this.svgUrl = "/local/community/lovelace-froeling-card/kessel_ohne_pellets.svg";
    }

    static getStubConfig() {
        return {
            viewBox: { x: 15, y: 15, width: 375, height: 250 },
            entities: {
                'txt_fan-rpm': {
                    entity: 'sensor.froeling_saugzugdrehzahl',
                    displayId: 'fan-rpm',
                    display: true,
                },
                'txt_boiler-temp': {
                    entity: 'sensor.froeling_kesseltemperatur',
                    displayId: 'boiler-temp',
                    display: true,
                },
                'txt_flue-gas': {
                    entity: 'sensor.froeling_abgastemperatur',
                    displayId: 'flue-gas',
                    display: true,
                },
                'txt_lambda': {
                    entity: 'sensor.froeling_restsauerstoffgehalt',
                    displayId: 'lambda',
                    display: true,
                },
                'txt_pump-01-rpm': {
                    entity: 'sensor.froeling_puffer_1_pufferpumpen_ansteuerung',
                    displayId: 'pump-01-rpm',
                    display: true,
                },
                'txt_return-temp': {
                    entity: 'sensor.froeling_rucklauffuhler',
                    displayId: 'return-temp',
                    display: true,
                },
                'obj_flame': {
                    entity: 'sensor.froeling_kesselzustand',
                    stateClasses: {
                        'Vorheizen': 'st4',
                        'Heizen': 'stHeatingOn',
                        'SH Heizen': 'stHeatingOn',
                        'Feuererhaltung': 'st6',
                        'Feuer Aus': 'st9',
                        'default': 'stHeatingOff'
                    }
                },
                'obj_pump': {
                    entity: 'binary_sensor.froeling_puffer_1_pumpe_an_aus',
                    stateClasses: {
                        'on': 'stPumpActive',
                        'default': 'stPumpInActive',
                    },
                },
            },
        };
    }

    static getConfigForm() {
        return {
            schema: [
                viewBoxGroup("SVG viewBox", 15, 15, 375, 250),
                entityGroup("entities", t("kessel"), [
                    textEntity("txt_boiler-temp", t("kesseltemperatur")),
                    textEntity("txt_flue-gas", t("abgastemperatur")),
                    textEntity("txt_lambda", t("restsauerstoff")),
                    textEntity("txt_fan-rpm", t("saugzuggeblaese")),
                    textEntity("txt_pump-01-rpm", t("pumpen-ansteuerung")),
                    textEntity("txt_return-temp", t("rucklauftemperatur")),
                    stateEntity("obj_flame", t("kesselzustand"), ["Vorheizen", "Heizen", "SH Heizen", "Feuererhaltung", "Feuer Aus"]),
                    binaryEntity("obj_pump", t("pufferpumpe")),
                ]),
            ]
        };
    }
}

customElements.define("froeling-kessel-ohne-pellets-card", FroelingKesselOhnePelletsCard);

class FroelingHeizkreisCard extends BaseFroelingCard {
    constructor() {
        super();
        this.svgUrl = "/local/community/lovelace-froeling-card/heizkreis.svg";
    }

    static getStubConfig() {
        return {
            viewBox: { x: 5, y: 15, width: 390, height: 245 },
            entities: {
                'txt_outside-temp': {
                    entity: 'sensor.froeling_aussentemperatur',
                    displayId: 'outside-temp',
                    display: 'on',
                },
                'txt_room-temp': {
                    entity: 'sensor.froeling_raumtemperatur',
                    displayId: 'room-temp',
                    display: 'on',
                },
                'txt_flow-temp': {
                    entity: 'sensor.froeling_hk01_vorlauf_isttemperatur',
                    displayId: 'flow-temp',
                    display: 'on',
                },
                'txt_desired-temp': {
                    entity: 'sensor.froeling_hk1_vorlauf_solltemperatur',
                    displayId: 'desired-temp',
                    display: 'on',
                },
                'obj_pump-01': {
                    entity: 'binary_sensor.froeling_hk01_pumpe_an_aus',
                    stateClasses: {
                        'on': 'stPumpActive',
                        'default': 'stPumpInActive',
                    },
                },
                'obj_heating': {
                    entity: 'select.froeling_hk1_operating_mode',
                    stateClasses: {
                        'aus': 'st1',
                        'automatik': 'stPumpActive',
                        'extraheizen': 'stHeatingOn',
                        'partybetrieb': 'st9',
                        'default': 'stHeatingOff'
                    }
                },
            },
        };
    }

    static getConfigForm() {
        return {
            schema: [
                viewBoxGroup("SVG viewBox", 5, 15, 390, 245),
                entityGroup("entities", t("heizkreis"), [
                    textEntity("txt_outside-temp", t("aussentemperatur")),
                    textEntity("txt_room-temp", t("raumtemperatur")),
                    textEntity("txt_flow-temp", t("vorlauftemperatur")),
                    textEntity("txt_desired-temp", t("solltemperatur")),
                    binaryEntity("obj_pump-01", t("heizkreispumpe")),
                    stateEntity("obj_heating", t("heizkreis_betriebsmodus"), ["aus", "automatik", "extraheizen", "partybetrieb"]),
                ]),
            ]
        };
    }

}

customElements.define("froeling-heizkreis-card", FroelingHeizkreisCard);

class FroelingAustragungCard extends BaseFroelingCard {
    constructor() {
        super();
        this.svgUrl = "/local/community/lovelace-froeling-card/austragung.svg";
    }

    static getStubConfig() {
        return {
            viewBox: { x: 10, y: 25, width: 380, height: 225 },
            entities: {
                'txt_fuel-level': {
                    entity: 'sensor.froeling_fullstand_im_pelletsbehalter',
                    displayId: 'fuel-level',
                    display: true,
                },
                'txt_consumption': {
                    entity: 'sensor.froeling_pelletverbrauch_gesamt',
                    displayId: 'consumption',
                    display: true,
                },
                'txt_storage-counter': {
                    entity: 'number.froeling_pelletlager_restbestand',
                    displayId: 'storage-counter',
                    display: true,
                },
            },
        };
    }

    static getConfigForm() {
        return {
            schema: [
                viewBoxGroup("SVG viewBox", 10, 25, 380, 225),
                entityGroup("entities", t("austragung"), [
                    textEntity("txt_fuel-level", t("pellet-fuellstand")),
                    textEntity("txt_consumption", t("pelletverbrauch")),
                    textEntity("txt_storage-counter", t("restbestand-lager")),
                ]),
            ]
        };
    }
}

customElements.define("froeling-austragung-card", FroelingAustragungCard);

class FroelingBoilerCard extends BaseFroelingCard {
    constructor() {
        super();
        this.svgUrl = "/local/community/lovelace-froeling-card/boiler.svg";
        this.heatingElementArea = { wallX: 377.7, rodLength: 36, positions: { top: 120, middle: 160, bottom: 210 } };
    }

    static getStubConfig() {
        return {
            viewBox: { x: 5, y: 15, width: 390, height: 250 },
            entities: {
                'txt_pump-01-rpm': {
                    entity: 'sensor.froeling_boiler_1_pumpe_ansteuerung',
                    displayId: 'pump-01-rpm',
                    display: true,
                },
                'txt_dhw-temp': {
                    entity: 'sensor.froeling_boiler_1_temperatur_oben',
                    displayId: 'dhw-temp',
                    display: true,
                },
                'obj_pump-01': {
                    entity: 'binary_sensor.froeling_boiler_1_pumpe_an_aus',
                    stateClasses: {
                        'on': 'stPumpActive',
                        'default': 'stPumpInActive',
                    },
                },
            },
        };
    }

    static getConfigForm() {
        return {
            schema: [
                viewBoxGroup("SVG viewBox", 5, 15, 390, 250),
                entityGroup("entities", t("boiler"), [
                    textEntity("txt_dhw-temp", t("boilertemperatur-oben")),
                    textEntity("txt_pump-01-rpm", t("pumpen-ansteuerung")),
                    binaryEntity("obj_pump-01", t("boilerpumpe")),
                ]),
                heatingElementGroup(),
            ]
        };
        };

}

customElements.define("froeling-boiler-card", FroelingBoilerCard);

class FroelingPufferCard extends BaseFroelingCard {
    constructor() {
        super();
        this.svgUrl = "/local/community/lovelace-froeling-card/puffer.svg";
        this.heatingElementArea = { wallX: 731.7, rodLength: 40, positions: { top: 60, middle: 165, bottom: 207 } };
    }

    static getStubConfig() {
        return {
            viewBox: { x: 360, y: 20, width: 460, height: 240 },
            entities: {
                'txt_pump-01-rpm': {
                    entity: 'sensor.froeling_puffer_1_pufferpumpen_ansteuerung',
                    displayId: 'pump-01-rpm',
                    display: true,
                },
                'txt_buffer-load': {
                    entity: 'sensor.froeling_puffer_1_ladezustand',
                    displayId: 'buffer-load',
                    display: true,
                },
                'txt_buffer-lower-sensor': {
                    entity: 'sensor.froeling_puffer_1_temperatur_unten',
                    displayId: 'buffer-lower-sensor',
                    display: true,
                },
                'txt_buffer-middle-sensor': {
                    entity: 'sensor.froeling_puffer_1_temperatur_mitte',
                    displayId: 'buffer-middle-sensor',
                    display: true,
                },
                'txt_buffer-middle-2-sensor': {
                    entity: 'sensor.froeling_puffer_1_temperatur_fuehler_2',
                    displayId: 'buffer-middle-2-sensor',
                    display: false,
                },
                'txt_buffer-middle-3-sensor': {
                    entity: 'sensor.froeling_puffer_1_temperatur_fuehler_3',
                    displayId: 'buffer-middle-3-sensor',
                    display: false,
                },
                'txt_buffer-upper-sensor': {
                    entity: 'sensor.froeling_puffer_1_temperatur_oben',
                    displayId: 'buffer-upper-sensor',
                    display: true,
                },
                'obj_pump': {
                    entity: 'binary_sensor.froeling_puffer_1_pumpe_an_aus',
                    stateClasses: {
                        'on': 'stPumpActive',
                        'default': 'stPumpInActive',
                    },
                },
            },
        };
    }

    static getConfigForm() {
        return {
            schema: [
                viewBoxGroup("SVG viewBox", 360, 20, 460, 240),
                entityGroup("entities", t("pufferspeicher"), [
                    textEntity("txt_buffer-upper-sensor", t("temperatur-oben")),
                    textEntity("txt_buffer-middle-sensor", t("temperatur-mitte")),
                    textEntity("txt_buffer-middle-2-sensor", t("temperatur-mitte-2")),
                    textEntity("txt_buffer-middle-3-sensor", t("temperatur-mitte-3")),
                    textEntity("txt_buffer-lower-sensor", t("temperatur-unten")),
                    textEntity("txt_buffer-load", t("ladezustand")),
                    textEntity("txt_pump-01-rpm", t("pumpen-ansteuerung")),
                    binaryEntity("obj_pump", t("pufferpumpe")),
                ]),
                heatingElementGroup(),
            ]
        };
    }
}
customElements.define("froeling-puffer-card", FroelingPufferCard);

class FroelingPufferH3Card extends BaseFroelingCard {
    constructor() {
        super();
        this.svgUrl = "/local/community/lovelace-froeling-card/puffer_h3.svg";
    }

    static getStubConfig() {
        return {
            viewBox: { x: 355, y: 8, width: 505, height: 256 },
            entities: {
                'txt_dhw-temp': {
                    entity: 'sensor.froeling_boiler_1_temperatur_oben',
                    displayId: 'dhw-temp',
                    display: true,
                },
                'txt_pump-01-rpm': {
                    entity: 'sensor.froeling_puffer_1_pufferpumpen_ansteuerung',
                    displayId: 'pump-01-rpm',
                    display: true,
                },
                'txt_buffer-load': {
                    entity: 'sensor.froeling_puffer_1_ladezustand',
                    displayId: 'buffer-load',
                    display: true,
                },
                'txt_buffer-lower-sensor': {
                    entity: 'sensor.froeling_puffer_1_temperatur_unten',
                    displayId: 'buffer-lower-sensor',
                    display: true,
                },
                'txt_buffer-middle-sensor': {
                    entity: 'sensor.froeling_puffer_1_temperatur_mitte',
                    displayId: 'buffer-middle-sensor',
                    display: true,
                },
                'txt_buffer-middle-2-sensor': {
                    entity: 'sensor.froeling_puffer_1_temperatur_fuehler_2',
                    displayId: 'buffer-middle-2-sensor',
                    display: false,
                },
                'txt_buffer-middle-3-sensor': {
                    entity: 'sensor.froeling_puffer_1_temperatur_fuehler_3',
                    displayId: 'buffer-middle-3-sensor',
                    display: false,
                },
                'txt_buffer-upper-sensor': {
                    entity: 'sensor.froeling_puffer_1_temperatur_oben',
                    displayId: 'buffer-upper-sensor',
                    display: true,
                },
                'obj_pump': {
                    entity: 'binary_sensor.froeling_puffer_1_pumpe_an_aus',
                    stateClasses: {
                        'on': 'stPumpActive',
                        'default': 'stPumpInActive',
                    },
                },
            },
        };
    }

    static getConfigForm() {
        return {
            schema: [
                viewBoxGroup("SVG viewBox", 355, 8, 505, 256),
                entityGroup("entities", t("pufferspeicher-h3"), [
                    textEntity("txt_dhw-temp", t("warmwassertemperatur")),
                    textEntity("txt_buffer-upper-sensor", t("temperatur-oben")),
                    textEntity("txt_buffer-middle-sensor", t("temperatur-mitte")),
                    textEntity("txt_buffer-middle-2-sensor", t("temperatur-mitte-2")),
                    textEntity("txt_buffer-middle-3-sensor", t("temperatur-mitte-3")),
                    textEntity("txt_buffer-lower-sensor", t("temperatur-unten")),
                    textEntity("txt_buffer-load", t("ladezustand")),
                    textEntity("txt_pump-01-rpm", t("pumpen-ansteuerung")),
                    binaryEntity("obj_pump", t("pufferpumpe")),
                ]),
            ]
        };
    }
}
customElements.define("froeling-puffer-h3-card", FroelingPufferH3Card);

class FroelingZirkulationspumpeCard extends BaseFroelingCard {
    constructor() {
        super();
        this.svgUrl = "/local/community/lovelace-froeling-card/zirkulationspumpe.svg";
    }

    static getStubConfig() {
        return {
            viewBox: { x: 25, y: 20, width: 350, height: 240 },
            entities: {
                'txt_circulation-pump-rpm': {
                    entity: 'sensor.froeling_drehzahl_der_zirkulations_pumpe',
                    displayId: 'circulation-pump-rpm',
                    display: true,
                },
                'txt_circulation-temp': {
                    entity: 'sensor.froeling_rucklauftemperatur_an_der_zirkulations_leitung',
                    displayId: 'circulation-temp',
                    display: true,
                },
                'obj_pump-01': {
                    entity: 'binary_sensor.froeling_zirkulationspumpe_an_aus',
                    stateClasses: {
                        'on': 'stPumpActive',
                        'default': 'stPumpInActive',
                    },
                },
            },
        };
    }

    static getConfigForm() {
        return {
            schema: [
                viewBoxGroup("SVG viewBox", 25, 20, 350, 240),
                entityGroup("entities", t("zirkulationspumpe"), [
                    textEntity("txt_circulation-temp", t("rucklauftemperatur")),
                    textEntity("txt_circulation-pump-rpm", t("pumpen-ansteuerung")),
                    binaryEntity("obj_pump-01", t("zirkulationspumpe")),
                ]),
            ]
        };
    }
}

customElements.define("froeling-zirkulationspumpe-card", FroelingZirkulationspumpeCard);

class FroelingSolarthermieCard extends BaseFroelingCard {
    constructor() {
        super();
        this.svgUrl = "/local/community/lovelace-froeling-card/solarthermie.svg";
    }

    static getStubConfig() {
        return {
            viewBox: { x: 60, y: 10, width: 530, height: 260 },
            entities: {
                'txt_pump-01-rpm': {
                    entity: 'sensor.froeling_kollektor_pumpe',
                    displayId: 'pump-01-rpm',
                    display: true,
                },
                'txt_operating-hours': {
                    entity: 'sensor.froeling_kollektor_pumpe_laufzeit',
                    displayId: 'operating-hours',
                    display: true,
                },
                'txt_outside-temp': {
                    entity: 'sensor.froeling_aussentemperatur',
                    displayId: 'outside-temp',
                    display: true,
                },
                'txt_solar-temp': {
                    entity: 'sensor.froeling_kollektortemperatur',
                    displayId: 'solar-temp',
                    display: true,
                },
                'txt_return-temp': {
                    entity: 'sensor.froeling_kollektor_rueklauftemperatur',
                    displayId: 'return-temp',
                    display: true,
                },
                'txt_flow-temp': {
                    entity: 'sensor.froeling_kollektor_vorlauftemperatur',
                    displayId: 'flow-temp',
                    display: true,
                },
                'obj_pump-01': {
                    entity: 'binary_sensor.froeling_kollektorpumpe_an_aus',
                    stateClasses: {
                        'on': 'stPumpActive',
                        'default': 'stPumpInActive',
                    },
                },
            },
        };
    }

    static getConfigForm() {
        return {
            schema: [
                viewBoxGroup("SVG viewBox", 60, 10, 530, 260),
                entityGroup("entities", t("solarthermie"), [
                    textEntity("txt_outside-temp", t("aussentemperatur")),
                    textEntity("txt_solar-temp", t("kollektortemperatur")),
                    textEntity("txt_flow-temp", t("vorlauftemperatur")),
                    textEntity("txt_return-temp", t("rucklauftemperatur")),
                    textEntity("txt_operating-hours", t("betriebsstunden")),
                    textEntity("txt_pump-01-rpm", t("pumpen-ansteuerung")),
                    binaryEntity("obj_pump-01", t("kollektorpumpe")),
                ]),
            ]
        };
    }
}
customElements.define("froeling-solarthermie-card", FroelingSolarthermieCard);

// Register cards in Lovelace

if (window.customCards) {
    window.customCards.push(
        {
            type: "froeling-aio-card",
            name: "Froeling AIO Card",
            description: "Visuelle Darstellung Fröling - AllInOne",
            preview: true,
            documentationURL: "https://github.com/GyroGearl00se"
        },
        {
            type: "froeling-kessel-card",
            name: "Froeling Kessel Card",
            description: "Visuelle Darstellung Fröling - Kessel",
            preview: true,
            documentationURL: "https://github.com/GyroGearl00se"
        },
        {
            type: "froeling-zweitkessel-card",
            name: "Froeling Zweitkessel Card",
            description: "Visuelle Darstellung Fröling - Zweitkessel",
            preview: true,
            documentationURL: "https://github.com/GyroGearl00se"
        },
        {
            type: "froeling-kessel-ohne-pellets-card",
            name: "Froeling Kessel ohne Pellets Card",
            description: "Visuelle Darstellung Fröling - Kessel (ohne Pellets)",
            preview: true,
            documentationURL: "https://github.com/GyroGearl00se"
        },
        {
            type: "froeling-heizkreis-card",
            name: "Froeling Heizkreis Card",
            description: "Visuelle Darstellung Fröling - Heizkreis",
            preview: true,
            documentationURL: "https://github.com/GyroGearl00se"
        },
        {
            type: "froeling-austragung-card",
            name: "Froeling Austragung Card",
            description: "Visuelle Darstellung Fröling - Austragung",
            preview: true,
            documentationURL: "https://github.com/GyroGearl00se"
        },
        {
            type: "froeling-boiler-card",
            name: "Froeling Boiler Card",
            description: "Visuelle Darstellung Fröling - Boiler",
            preview: true,
            documentationURL: "https://github.com/GyroGearl00se"
        },
        {
            type: "froeling-puffer-card",
            name: "Froeling Puffer Card",
            description: "Visuelle Darstellung Fröling - Puffer",
            preview: true,
            documentationURL: "https://github.com/GyroGearl00se"
        },
        {
            type: "froeling-puffer-h3-card",
            name: "Froeling Puffer H3 Card",
            description: "Visuelle Darstellung Fröling - Hygienespeicher H3",
            preview: true,
            documentationURL: "https://github.com/GyroGearl00se"
        },
        {
            type: "froeling-zirkulationspumpe-card",
            name: "Froeling Zirkulationspumpe Card",
            description: "Visuelle Darstellung Fröling - Zirkulationspumpe",
            preview: true,
            documentationURL: "https://github.com/GyroGearl00se"
        },
        {
            type: "froeling-solarthermie-card",
            name: "Froeling Solarthermie Card",
            description: "Visuelle Darstellung Fröling - Solarthermie",
            preview: true,
            documentationURL: "https://github.com/GyroGearl00se"
        }
    );
}
