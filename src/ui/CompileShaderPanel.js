export default class CompileShaderPanel {

    #overlay;
    #shaderName;
    #showTimer = null;

    constructor() {
        this.#overlay = document.getElementById("shader-compile-overlay");
        this.#shaderName = document.getElementById("shader-compile-name");

        if (!this.#overlay || !this.#shaderName) {
            throw new Error(
                "CompileShaderPanel: no se encontró el panel de compilación"
            );
        }
    }

    show(name) {
        this.#shaderName.textContent = name;

        if (!this.#overlay.hidden || this.#showTimer !== null) {
            return;
        }

        this.#showTimer = setTimeout(() => {
            this.#showTimer = null;
            this.#overlay.hidden = false;
        }, 200);
    }

    hide() {
        if (this.#showTimer !== null) {
            clearTimeout(this.#showTimer);
            this.#showTimer = null;
        }

        this.#overlay.hidden = true;
    }
}
