const BAND_FREQUENCIES = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];

const PRESETS = [
    { name: "Rock", gains: [5, 4, 2, -1, -2, 2, 4, 5, 4, 2] },
    { name: "Pop", gains: [-1, 1, 3, 4, 3, 1, 2, 1, -1, -3] },
    { name: "Jazz", gains: [3, 2, 1, 2, 1, -1, 0, 2, 3, 2] },
    { name: "Electrónica", gains: [6, 5, 2, 0, -1, 2, 4, 5, 5, 4] },
    { name: "Bajos", gains: [7, 6, 5, 4, 2, 0, 0, 0, 0, 0] },
    { name: "Voz", gains: [-2, -1, 1, 3, 5, 4, 2, 0, -1, -2] },
    { name: "Agudos", gains: [-2, -2, -1, 0, 1, 3, 5, 6, 5, 4] }
];

function formatFrequency(hz) {
    return hz >= 1000 ? `${hz / 1000} kHz` : `${hz} Hz`;
}

export default class EqualizerPanel {

    #audio;
    #settings;
    #overlay;
    #bandsContainer;
    #presetsContainer;
    #enableCheckbox;
    #resetButton;
    #closeButton;
    #status;
    #sliders = [];

    constructor(audio, settings) {
        this.#audio = audio;
        this.#settings = settings;

        this.#overlay = document.getElementById("equalizer-overlay");
        this.#bandsContainer = document.getElementById("equalizer-bands");
        this.#presetsContainer = document.getElementById("equalizer-presets");
        this.#enableCheckbox = document.getElementById("equalizer-enable");
        this.#resetButton = document.getElementById("equalizer-reset");
        this.#closeButton = document.getElementById("equalizer-close");
        this.#status = document.getElementById("equalizer-status");

        if (
            !this.#overlay ||
            !this.#bandsContainer ||
            !this.#presetsContainer ||
            !this.#enableCheckbox ||
            !this.#resetButton ||
            !this.#closeButton ||
            !this.#status
        ) {
            throw new Error("EqualizerPanel: no se encontró el panel de equalización");
        }

        this.#buildBands();
        this.#buildPresets();

        this.#enableCheckbox.addEventListener("change", () => this.#onEnabledChange());
        this.#resetButton.addEventListener("click", () => this.#onReset());
        this.#closeButton.addEventListener("click", () => this.close());

        document.addEventListener("keydown", (event) => {
            if (event.key === "Escape" && this.#overlay && !this.#overlay.hidden) {
                this.close();
            }
        });
    }

    #buildBands() {
        this.#bandsContainer.innerHTML = "";
        this.#sliders = [];

        BAND_FREQUENCIES.forEach((frequency, index) => {
            const column = document.createElement("div");
            column.className = "equalizer-band";

            const slider = document.createElement("input");
            slider.type = "range";
            slider.min = "-12";
            slider.max = "12";
            slider.step = "0.5";
            slider.className = "equalizer-slider";
            slider.setAttribute("aria-label", `Banda ${formatFrequency(frequency)}`);
            slider.addEventListener("input", () => this.#onSliderInput(index, slider));

            const wrap = document.createElement("div");
            wrap.className = "equalizer-slider-wrap";
            wrap.appendChild(slider);

            const readout = document.createElement("span");
            readout.className = "equalizer-readout";
            readout.textContent = "0 dB";

            const label = document.createElement("span");
            label.className = "equalizer-label";
            label.textContent = formatFrequency(frequency);

            column.append(wrap, readout, label);
            this.#bandsContainer.appendChild(column);
            this.#sliders.push({ slider, readout });
        });
    }

    #buildPresets() {
        this.#presetsContainer.innerHTML = "";

        for (const preset of PRESETS) {
            const button = document.createElement("button");
            button.type = "button";
            button.className = "equalizer-preset";
            button.textContent = preset.name;
            button.title = `Aplicar preset ${preset.name}`;
            button.addEventListener("click", () => this.#applyPreset(preset));
            this.#presetsContainer.appendChild(button);
        }
    }

    #onSliderInput(index, slider) {
        const value = Number(slider.value);
        const current = this.#settings.equalizerBands;
        current[index] = value;
        this.#settings.equalizerBands = current;
        this.#audio.setEqualizerBand(index, value);
        this.#refreshBandDisplay(index);
        this.#status.textContent = "";
    }

    #refreshBandDisplay(index) {
        const sliders = this.#sliders[index];
        if (!sliders) return;
        const value = Number(sliders.slider.value);
        sliders.readout.textContent = value === 0
            ? "0 dB"
            : `${value > 0 ? "+" : ""}${value.toFixed(1)} dB`;
    }

    #applyPreset(preset) {
        this.#sliders.forEach((item, index) => {
            const value = preset.gains[index] ?? 0;
            item.slider.value = String(value);
            item.readout.textContent = value === 0
                ? "0 dB"
                : `${value > 0 ? "+" : ""}${value.toFixed(1)} dB`;
        });
        this.#settings.equalizerBands = [...preset.gains];
        this.#audio.setEqualizerBands(preset.gains);
        this.#status.textContent = `Preset ${preset.name} aplicado.`;
    }

    #onReset() {
        this.#sliders.forEach((item, index) => {
            item.slider.value = "0";
            this.#refreshBandDisplay(index);
        });
        this.#settings.equalizerBands = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
        this.#audio.resetEqualizer();
        this.#status.textContent = "Plano (0 dB) restaurado.";
    }

    #onEnabledChange() {
        const enabled = this.#enableCheckbox.checked;
        this.#settings.equalizerEnabled = enabled;
        this.#audio.setEqualizerEnabled(enabled);
        this.#status.textContent = enabled ? "Equalizador activo." : "Equalizador desactivado (0 dB).";
        document.dispatchEvent(new CustomEvent("equalizerchange", { detail: { enabled } }));
    }

    open() {
        const bands = this.#settings.equalizerBands;

        this.#sliders.forEach((item, index) => {
            const value = bands[index] ?? 0;
            item.slider.value = String(value);
            this.#refreshBandDisplay(index);
        });

        this.#enableCheckbox.checked = this.#settings.equalizerEnabled;
        this.#status.textContent = "";
        this.#overlay.hidden = false;
    }

    close() {
        this.#overlay.hidden = true;
        this.#status.textContent = "";
    }

    get isOpen() {
        return this.#overlay && !this.#overlay.hidden;
    }
}
