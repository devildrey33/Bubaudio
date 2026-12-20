/**
 * Fija o suelta un panel lateral (biblioteca o cola) haciendo clic en el icono
 * de su encabezado. El panel fijado se mantiene visible sin necesidad de
 * arrastrarlo ni de mantener el ratón sobre el área de activación.
 */
export default class PanelPinController {

    #panel;
    #button;
    #label;
    #onChange;

    /**
     * Conecta el botón de fijar con su panel.
     *
     * @param {object} options Configuración del controlador.
     * @param {string} options.panelId ID del panel que se fijará.
     * @param {string} options.buttonId ID del botón de fijar.
     * @param {string} options.label Nombre del panel usado en textos accesibles.
     * @param {boolean} [options.pinned] Estado fijado inicial aplicado sin
     *  notificar al callback (los ajustes ya están cargados).
     * @param {(pinned: boolean) => void} [options.onChange] Callback invocado
     *  tras cada cambio de estado.
     * @throws {Error} Si el panel o el botón no existen.
     */
    constructor({ panelId, buttonId, label, pinned = false, onChange = null }) {
        this.#panel = document.getElementById(panelId);
        this.#button = document.getElementById(buttonId);
        this.#label = label;
        this.#onChange = onChange;

        if (!this.#panel || !this.#button) {
            throw new Error(
                `PanelPinController: no se encontró '${panelId}' o '${buttonId}'`
            );
        }

        this.#button.addEventListener("click", () => this.#toggle());
        this.setPinned(pinned);
    }

    /**
     * Indica si el panel está fijado actualmente.
     *
     * @returns {boolean} true si el panel está fijado.
     */
    isPinned() {
        return this.#panel.classList.contains("is-pinned");
    }

    /**
     * Aplica el estado fijado al panel y al botón sin notificar cambios.
     *
     * @param {boolean} pinned Estado fijado que se quiere aplicar.
     */
    setPinned(pinned) {
        const value = Boolean(pinned);

        this.#panel.classList.toggle("is-pinned", value);
        this.#button.textContent = value ? "📍" : "📌";
        this.#button.setAttribute("aria-pressed", String(value));
        this.#button.title = value ? "Soltar panel" : "Fijar panel";
        this.#button.setAttribute(
            "aria-label",
            value ? `Soltar panel de ${this.#label}` : `Fijar panel de ${this.#label}`
        );
    }

    /**
     * Alterna el estado fijado del panel, actualiza el botón y notifica el
     * cambio al callback configurado.
     */
    #toggle() {
        const pinned = !this.isPinned();

        this.setPinned(pinned);

        if (this.#onChange) {
            this.#onChange(pinned);
        }
    }
}
