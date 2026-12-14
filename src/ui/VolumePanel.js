/**
 * Panel de volumen que aparece al cambiar el volumen con la rueda del mouse.
 *
 * Escucha los eventos de rueda sobre el canvas del visualizador y sobre el
 * contenedor de botones del reproductor, ajusta el volumen del reproductor y
 * muestra el nivel actual en un panel flotante a la derecha, centrado
 * verticalmente. El panel se desplaza hacia la izquierda cuando el panel de
 * cola está visible o fijado, para no superponer la lista de canciones.
 */
export default class VolumePanel {

    // Panel contenedor y sus partes internas.
    #element;
    #icon;
    #fill;
    #percent;

    // Temporizador del ocultado automático.
    #hideTimer = null;

    // Servicios del reproductor.
    #player;
    #settings;

    // Barra de volumen de los controles.
    #volumeBar;

    // Panel de cola para calcular el desplazamiento lateral.
    #queuePanel;
    #queueTrigger;

    // Estado de hover del panel de cola.
    #queueHovered = false;

    /**
     * Conecta la rueda del mouse con el volumen.
     *
     * @param {object} options Configuración del panel.
     * @param {Player} options.player Reproductor que posee el volumen.
     * @param {PlayerSettings} options.settings Ajustes persistentes.
     */
    constructor({ player, settings }) {

        this.#player = player;
        this.#settings = settings;

        this.#element = document.getElementById("volume-panel");
        this.#icon = document.getElementById("volume-panel-icon");
        this.#fill = document.getElementById("volume-panel-fill");
        this.#percent = document.getElementById("volume-panel-percent");
        this.#volumeBar = document.getElementById("volume-bar");

        this.#queuePanel = document.getElementById("queue-panel");
        this.#queueTrigger = document.getElementById("queue-trigger");

        if (!this.#element || !this.#fill || !this.#percent) {
            throw new Error("VolumePanel: no se encontró 'volume-panel'");
        }

        this.#setupQueueTracking();
        this.#registerEvents();
        this.#updatePosition();
    }

    /**
     * Registra la escucha de rueda en toda la ventana principal.
     */
    #registerEvents() {
        window.addEventListener("wheel", event => this.#onWheel(event), {
            passive: false
        });
    }

    /**
     * Ajusta el volumen con la rueda y muestra el panel con el valor actual.
     */
    #onWheel(event) {

        const target = event.target;
        if (
            target instanceof Element &&
            target.closest(
                "#library-panel, #queue-panel, #options-overlay, " +
                "#equalizer-overlay, #library-scan-overlay, dialog, " +
                "input, select, textarea, [contenteditable='true']"
            )
        ) {
            return;
        }

        event.preventDefault();

        const step = 0.05;
        const delta = event.deltaY < 0 ? step : -step;
        const current = this.#player.volume;
        const next = Math.max(0, Math.min(1, current + delta));

        if (next !== current) {
            this.#player.setVolume(next);
            this.#settings.volume = next;

            if (this.#volumeBar) {
                this.#volumeBar.value = Math.round(next * 100);
            }
        }

        this.show(next);
    }

    /**
     * Muestra el panel con el porcentaje de volumen indicado.
     */
    show(volume) {

        const percent = Math.round(volume * 100);

        this.#fill.style.height = `${percent}%`;
        this.#percent.textContent = `${percent}%`;

        if (this.#icon) {
            this.#icon.textContent =
                percent <= 0 ? "🔇" :
                percent < 50 ? "🔉" : "🔊";
        }

        this.#element.classList.add("visible");

        clearTimeout(this.#hideTimer);

        this.#hideTimer = setTimeout(() => {
            this.hide();
        }, 2000);
    }

    /**
     * Oculta el panel.
     */
    hide() {
        this.#element.classList.remove("visible");
    }

    /**
     * Sigue el estado del panel de cola para desplazar el panel fuera de su
     * camino cuando está fijado o visible.
     */
    #setupQueueTracking() {

        if (!this.#queuePanel || !this.#queueTrigger) {
            return;
        }

        this.#queueTrigger.addEventListener("mouseenter", () => {
            this.#queueHovered = true;
            this.#updatePosition();
        });
        this.#queueTrigger.addEventListener("mouseleave", () => {
            this.#queueHovered = false;
            this.#updatePosition();
        });
        this.#queuePanel.addEventListener("mouseenter", () => {
            this.#queueHovered = true;
            this.#updatePosition();
        });
        this.#queuePanel.addEventListener("mouseleave", () => {
            this.#queueHovered = false;
            this.#updatePosition();
        });

        const observer = new MutationObserver(() => this.#updatePosition());
        observer.observe(this.#queuePanel, {
            attributes: true,
            attributeFilter: ["class"]
        });

        window.addEventListener("resize", () => this.#updatePosition());
    }

    /**
     * Posiciona el panel a la derecha, alejado del panel de cola cuando este
     * está fijado o visible.
     */
    #updatePosition() {

        if (!this.#queuePanel) {
            return;
        }

        const pinned = this.#queuePanel.classList.contains("is-pinned");
        const visible = pinned || this.#queueHovered;

        if (!visible) {
            this.#element.style.right = "20px";
            return;
        }

        const width = this.#queuePanel.getBoundingClientRect().width;
        this.#element.style.right = `${width + 16}px`;
    }
}
