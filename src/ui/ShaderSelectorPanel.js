import shaders from "../shaders/index.js";

export default class ShaderSelectorPanel {

    //--------------------------------------------------------------------------
    // CONSTANTES
    //--------------------------------------------------------------------------

    // Tiempo máximo por fase del carrusel (ms) cuando la configuración no es válida.
    static DEFAULT_CAROUSEL_INTERVAL_MS = 20000;

    //--------------------------------------------------------------------------
    // REFERENCIAS PRINCIPALES
    //--------------------------------------------------------------------------

    // Visualizador de shaders.
    #renderer;

    // Configuración persistente.
    #settings;

    //--------------------------------------------------------------------------
    // CONTROLES DE SHADERS
    //--------------------------------------------------------------------------

    #btnShaderPrev;
    #btnShaderNext;
    #shaderSelect;

    // Checkbox del carrusel automático.
    #carouselCheckbox;

    // Entrada de segundos entre cambios del carrusel.
    #carouselSeconds;

    // Temporizador del carrusel.
    #carouselTimer = null;

    // Barra de progreso del carrusel.
    #shaderProgress;
    #shaderProgressFill;

    // Créditos y atribución del shader activo.
    #shaderCredits;

    // Tiempo de inicio de la fase actual del carrusel.
    #carouselStartTime = null;

    // Intervalo de actualización de la barra de progreso.
    #carouselProgressInterval = null;


    /**
     * Constructor.
     *
     * @param {Visualizer} renderer
     * @param {PlayerSettings} settings
     */
    constructor(renderer, settings) {

        this.#renderer = renderer;
        this.#settings = settings;

        this.#cacheDom();
        this.#registerEvents();
        this.#populateShaders();

        this.#carouselCheckbox.checked = this.#settings.carouselEnabled;
        this.#carouselSeconds.value = this.#settings.carouselIntervalSeconds;

        if (this.#carouselCheckbox.checked) {
            this.#startCarousel();
        }
    }


    /**
     * Obtiene todas las referencias del DOM.
     */
    #cacheDom() {

        this.#btnShaderPrev = document.getElementById("btn-shader-prev");
        this.#btnShaderNext = document.getElementById("btn-shader-next");
        this.#shaderSelect = document.getElementById("shader-select");
        this.#carouselCheckbox = document.getElementById("shader-carousel-checkbox");
        this.#carouselSeconds = document.getElementById("shader-carousel-seconds");
        this.#shaderProgress = document.getElementById("shader-progress");
        this.#shaderProgressFill = document.getElementById("shader-progress-fill");
        this.#shaderCredits = document.getElementById("shader-credits");
    }


    /**
     * Registra todos los eventos de la interfaz.
     */
    #registerEvents() {

        this.#btnShaderPrev.addEventListener("click", () => this.#onPreviousShader());
        this.#btnShaderNext.addEventListener("click", () => this.#onNextShader());
        this.#shaderSelect.addEventListener("change", () => this.#onShaderChanged());
        this.#carouselCheckbox.addEventListener("change", () => this.#onCarouselToggle());
        this.#carouselSeconds.addEventListener("change", () => this.#onCarouselSecondsChange());
    }


    /**
     * Rellena el selector con todos los shaders.
     */
    #populateShaders() {

        this.#shaderSelect.innerHTML = "";

        shaders.shaders.forEach((shader, index) => {

            const option = document.createElement("option");

            option.value = index;
            option.textContent = shader.name;

            this.#shaderSelect.appendChild(option);
        });

        this.#shaderSelect.value =
            this.#renderer.shaderIndex;

        this.#updateCredits();
    }


    /**
     * Muestra los créditos y la atribución del shader activo.
     */
    #updateCredits() {

        const shader = shaders.shaders[this.#renderer.shaderIndex];

        if (!shader) {
            this.#shaderCredits.textContent = "";
            return;
        }

        const meta = shader.metadata;

        if (!meta) {
            this.#shaderCredits.textContent = "";
            return;
        }

        if (meta.category === "third-party") {
            const src = meta.source ?? {};
            const link = src.url
                ? `<a href="${src.url}" target="_blank" rel="noopener">${src.url}</a>`
                : "fuente desconocida";
            this.#shaderCredits.innerHTML =
                `<div class="credit-row"><span class="credit-label">Original</span><span class="credit-value"><strong>${src.originalAuthor ?? "autor desconocido"}</strong></span></div>` +
                `<div class="credit-row"><span class="credit-label">Licencia</span><span class="credit-value">${meta.license?.spdx ?? "licencia desconocida"} · Adaptado para Bubaudio</span></div>` +
                `<div class="credit-row"><span class="credit-label">Fuente</span><span class="credit-value">${link}</span></div>`;
            return;
        }

        this.#shaderCredits.textContent = "Código propio · MPL-2.0";
    }


    /**
     * Aplica el shader seleccionado en el selector.
     */
    #onShaderChanged() {

        const index = parseInt(
            this.#shaderSelect.value
        );

        this.#renderer.setShader(index);

        this.#settings.shaderIndex = index;

        this.#settings.save();

        this.#updateCredits();

        this.#resetCarouselTimer();
    }


    /**
     * Selecciona el siguiente shader.
     */
    #onNextShader() {

        this.#renderer.nextShader();

        this.#shaderSelect.value =
            this.#renderer.shaderIndex;

        this.#settings.shaderIndex =
            this.#renderer.shaderIndex;

        this.#settings.save();

        this.#updateCredits();

        this.#resetCarouselTimer();
    }


    /**
     * Selecciona el shader anterior.
     */
    #onPreviousShader() {

        this.#renderer.previousShader();

        this.#shaderSelect.value =
            this.#renderer.shaderIndex;

        this.#settings.shaderIndex =
            this.#renderer.shaderIndex;

        this.#settings.save();

        this.#updateCredits();

        this.#resetCarouselTimer();
    }


    /**
     * Devuelve el intervalo del carrusel en ms, según la configuración.
     */
    #carouselIntervalMs() {

        const seconds = Number(this.#settings.carouselIntervalSeconds);

        return Number.isFinite(seconds) && seconds > 0
            ? seconds * 1000
            : ShaderSelectorPanel.DEFAULT_CAROUSEL_INTERVAL_MS;
    }


    /**
     * Maneja el cambio del valor de segundos del carrusel.
     */
    #onCarouselSecondsChange() {

        const seconds = parseInt(this.#carouselSeconds.value, 10);

        this.#settings.carouselIntervalSeconds = Number.isFinite(seconds)
            ? seconds
            : 20;

        this.#carouselSeconds.value =
            this.#settings.carouselIntervalSeconds;

        if (this.#carouselCheckbox.checked) {
            this.#startCarousel();
        }
    }


    /**
     * Activa o desactiva el carrusel automático.
     */
    #onCarouselToggle() {

        this.#settings.carouselEnabled = this.#carouselCheckbox.checked;

        if (this.#carouselCheckbox.checked) {
            this.#startCarousel();
        }
        else {
            this.#stopCarousel();
        }
    }


    /**
     * Inicia el temporizador del carrusel (segundos según la configuración).
     */
    #startCarousel() {

        this.#stopCarousel();

        this.#carouselStartTime = Date.now();
        this.#shaderProgress.hidden = false;
        this.#updateCarouselProgress();

        this.#carouselTimer = setTimeout(() => {
            if (!this.#carouselCheckbox.checked) {
                return;
            }

            this.#renderer.nextShader();

            this.#shaderSelect.value =
                this.#renderer.shaderIndex;

            this.#settings.shaderIndex =
                this.#renderer.shaderIndex;

            this.#settings.save();

            this.#updateCredits();

            this.#startCarousel();
        }, this.#carouselIntervalMs());

        this.#carouselProgressInterval = setInterval(() => {
            this.#updateCarouselProgress();
        }, 100);
    }


    /**
     * Actualiza el ancho de la barra de progreso con el tiempo restante.
     */
    #updateCarouselProgress() {

        if (this.#carouselStartTime === null) {
            return;
        }

        const elapsed = Date.now() - this.#carouselStartTime;
        const remaining = Math.max(0, this.#carouselIntervalMs() - elapsed);

        this.#shaderProgressFill.style.width =
            (remaining / this.#carouselIntervalMs()) * 100 + "%";
    }


    /**
     * Detiene el temporizador del carrusel.
     */
    #stopCarousel() {

        if (this.#carouselTimer !== null) {
            clearTimeout(this.#carouselTimer);
            this.#carouselTimer = null;
        }

        if (this.#carouselProgressInterval !== null) {
            clearInterval(this.#carouselProgressInterval);
            this.#carouselProgressInterval = null;
        }

        this.#carouselStartTime = null;
        this.#shaderProgress.hidden = true;
        this.#shaderProgressFill.style.width = "100%";
    }


    /**
     * Reinicia el temporizador del carrusel si el carrusel está activo.
     * Se llama tras cada cambio manual para dar varios segundos desde el último cambio.
     */
    #resetCarouselTimer() {

        if (this.#carouselCheckbox.checked) {
            this.#startCarousel();
        }
    }
}
