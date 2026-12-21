import MusicPathsSetupPanel from "./MusicPathsSetupPanel.js";

function samePaths(first, second) {
    const normalize = path => path
        .replace(/[\\/]/g, "\\")
        .replace(/\\+$/, "")
        .toLowerCase();

    return first.length === second.length &&
        first.every((path, index) =>
            normalize(path) === normalize(second[index])
        );
}


export default class OptionsPanel {

    #settings;
    #onMusicPathsChanged;
    #onRescanPath;
    #onCheckUpdates;
    #onEventDetectionChanged;
    #onVisualizerQualityChanged;
    #overlay;
    #startupMode;
    #theme;
    #eventSeparation;
    #maximumEvents;
    #eventSensitivity;
    #eventSensitivityValue;
    #visualizerQuality;
    #visualizerQualityValue;
    #status;
    #closeButton;
    #saveButton;
    #updatesButton;
    #updatesStatus;
    #musicPathsPanel;
    #initialMusicPaths = [];
    #resolveOpen = null;
    #openPromise = null;
    #saving = false;

    constructor(
        settings,
        onMusicPathsChanged,
        onRescanPath = null,
        onCheckUpdates = null,
        onEventDetectionChanged = null,
        onVisualizerQualityChanged = null
    ) {
        this.#settings = settings;
        this.#onMusicPathsChanged = onMusicPathsChanged;
        this.#onRescanPath = onRescanPath;
        this.#onCheckUpdates = onCheckUpdates;
        this.#onEventDetectionChanged = onEventDetectionChanged;
        this.#onVisualizerQualityChanged = onVisualizerQualityChanged;
        this.#overlay = document.getElementById("options-overlay");
        this.#startupMode = document.getElementById("startup-mode");
        this.#theme = document.getElementById("ui-theme");
        this.#eventSeparation = document.getElementById("event-min-separation");
        this.#maximumEvents = document.getElementById("event-maximum-count");
        this.#eventSensitivity = document.getElementById("event-sensitivity");
        this.#eventSensitivityValue =
            document.getElementById("event-sensitivity-value");
        this.#visualizerQuality = document.getElementById("visualizer-quality");
        this.#visualizerQualityValue =
            document.getElementById("visualizer-quality-value");
        this.#status = document.getElementById("options-status");
        this.#closeButton = document.getElementById("options-close");
        this.#saveButton = document.getElementById("options-save");
        this.#updatesButton = document.getElementById("updates-check");
        this.#updatesStatus = document.getElementById("updates-status");

        if (
            !this.#overlay ||
            !this.#startupMode ||
            !this.#theme ||
            !this.#eventSeparation ||
            !this.#maximumEvents ||
            !this.#eventSensitivity ||
            !this.#eventSensitivityValue ||
            !this.#visualizerQuality ||
            !this.#visualizerQualityValue ||
            !this.#status ||
            !this.#closeButton ||
            !this.#saveButton ||
            !this.#updatesButton ||
            !this.#updatesStatus
        ) {
            throw new Error("OptionsPanel: no se encontró el panel de opciones");
        }

        this.#musicPathsPanel = new MusicPathsSetupPanel(
            settings,
            () => this.#updateSaveButton(),
            onRescanPath
        );
        this.#closeButton.addEventListener(
            "click",
            () => this.#saveAndClose()
        );
        this.#saveButton.addEventListener(
            "click",
            () => this.#saveAndClose()
        );
        this.#theme.addEventListener("change", () => {
            document.documentElement.dataset.theme = this.#theme.value;
        });
        this.#eventSensitivity.addEventListener("input", () => {
            this.#eventSensitivityValue.value =
                `${this.#eventSensitivity.value}%`;
        });
        this.#visualizerQuality.addEventListener("input", () => {
            this.#visualizerQualityValue.value =
                `${this.#visualizerQuality.value}%`;
        });
        this.#updatesButton.addEventListener(
            "click",
            () => this.#checkForUpdates()
        );
    }

    open({ required = false } = {}) {
        if (this.#openPromise) {
            return this.#openPromise;
        }

        this.#initialMusicPaths = this.#settings.musicPaths;
        this.#startupMode.value = this.#settings.startupMode;
        this.#theme.value = this.#settings.theme;
        const eventDetectionOptions = this.#settings.eventDetectionOptions;
        this.#eventSeparation.value =
            eventDetectionOptions.minimumSeparationSeconds;
        this.#maximumEvents.value = eventDetectionOptions.maximumEvents;
        this.#eventSensitivity.value = eventDetectionOptions.sensitivity;
        this.#eventSensitivityValue.value =
            `${this.#eventSensitivity.value}%`;
        this.#visualizerQuality.value =
            Math.round(this.#settings.visualizerQuality * 100);
        this.#visualizerQualityValue.value =
            `${this.#visualizerQuality.value}%`;
        document.documentElement.dataset.theme = this.#settings.theme;
        this.#status.textContent = "";
        this.#closeButton.hidden = required;
        this.#saveButton.textContent = required
            ? "Continuar"
            : "Guardar y cerrar";
        this.#musicPathsPanel.render();
        this.#overlay.hidden = false;
        this.#updateSaveButton();

        this.#openPromise = new Promise(resolve => {
            this.#resolveOpen = resolve;
        });

        return this.#openPromise;
    }

    async #saveAndClose() {
        if (this.#saving) {
            return;
        }

        if (this.#settings.musicPaths.length === 0) {
            this.#status.textContent =
                "Añade al menos un directorio raíz de música para continuar.";
            return;
        }

        this.#saving = true;
        this.#status.textContent = "Guardando opciones...";
        this.#updateSaveButton();

        try {
            this.#settings.eventDetectionOptions = {
                minimumSeparationSeconds: Number(this.#eventSeparation.value),
                maximumEvents: Number(this.#maximumEvents.value),
                sensitivity: Number(this.#eventSensitivity.value)
            };
            this.#onEventDetectionChanged?.(
                this.#settings.eventDetectionOptions
            );
            this.#settings.visualizerQuality =
                Number(this.#visualizerQuality.value) / 100;
            this.#onVisualizerQualityChanged?.();
            this.#settings.startupMode = this.#startupMode.value;
            this.#settings.theme = this.#theme.value;

            if (
                !samePaths(
                    this.#initialMusicPaths,
                    this.#settings.musicPaths
                )
            ) {
                this.#status.textContent =
                    "Actualizando la biblioteca de música...";
                await this.#onMusicPathsChanged();
            }

            this.#overlay.hidden = true;
            this.#resolveOpen?.();
            this.#resolveOpen = null;
            this.#openPromise = null;
        }
        catch (error) {
            console.error(
                "No se pudieron aplicar las opciones de la biblioteca",
                error
            );
            this.#status.textContent =
                `No se pudieron aplicar las opciones: ${String(error)}`;
        }
        finally {
            this.#saving = false;
            this.#updateSaveButton();
        }
    }

    async #checkForUpdates() {
        if (!this.#onCheckUpdates || this.#updatesButton.disabled) {
            return;
        }

        this.#updatesButton.disabled = true;
        this.#updatesStatus.textContent = "Buscando actualizaciones...";

        try {
            const result = await this.#onCheckUpdates();
            if (!result.supported) {
                this.#updatesStatus.textContent =
                    "Las actualizaciones solo están disponibles en la aplicación instalada.";
            }
            else if (!result.available) {
                this.#updatesStatus.textContent =
                    "Ya tienes instalada la versión más reciente.";
            }
            else if (result.canceled) {
                this.#updatesStatus.textContent =
                    "Actualización cancelada.";
            }
            else {
                this.#updatesStatus.textContent =
                    "Actualización instalada.";
            }
        }
        catch (error) {
            console.error("No se pudieron comprobar las actualizaciones", error);
            this.#updatesStatus.textContent =
                `No se pudieron comprobar las actualizaciones: ${String(error)}`;
        }
        finally {
            this.#updatesButton.disabled = false;
        }
    }

    #updateSaveButton() {
        this.#saveButton.disabled =
            this.#saving || this.#settings.musicPaths.length === 0;
        this.#closeButton.disabled = this.#saving;
        this.#startupMode.disabled = this.#saving;
        this.#theme.disabled = this.#saving;
        this.#eventSeparation.disabled = this.#saving;
        this.#maximumEvents.disabled = this.#saving;
        this.#eventSensitivity.disabled = this.#saving;
        this.#visualizerQuality.disabled = this.#saving;
        this.#musicPathsPanel.setDisabled(this.#saving);
    }
}
