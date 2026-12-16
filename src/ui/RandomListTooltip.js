export default class RandomListTooltip {

    #element;
    #label;
    #count;
    #hideTimer = null;

    constructor() {
        this.#element = document.getElementById("random-list-tooltip");
        this.#label = document.getElementById("random-list-tooltip-label");
        this.#count = document.getElementById("random-list-tooltip-count");

        if (!this.#element || !this.#label || !this.#count) {
            throw new Error(
                "RandomListTooltip: no se encontró el elemento del tooltip"
            );
        }
    }

    show(label, count) {
        if (!label) {
            return;
        }

        clearTimeout(this.#hideTimer);
        const match = /^(Disco|Grupo):\s*(.+)$/.exec(label);

        if (match) {
            const type = document.createElement("span");
            type.className = "random-list-tooltip-type";
            type.textContent = `${match[1]}:`;

            const name = document.createElement("span");
            name.className = "random-list-tooltip-name";
            name.textContent = match[2];

            this.#label.replaceChildren(type, name);
        }
        else {
            this.#label.textContent = label;
        }

        const countLabel = count === 1
            ? "canción añadida"
            : "canciones añadidas";
        this.#count.textContent = Number.isInteger(count) && count > 0
            ? `${count} ${countLabel}`
            : "";

        this.#element.classList.add("visible");
        this.#hideTimer = setTimeout(() => this.hide(), 5000);
    }

    hide() {
        clearTimeout(this.#hideTimer);
        this.#hideTimer = null;
        this.#element.classList.remove("visible");
    }
}
