export default class WindowActivityIndicators {

    static IDLE_TIMEOUT_MS = 1800;

    #hideTimer = null;

    constructor() {
        window.addEventListener(
            "pointermove",
            () => this.#show(),
            { passive: true }
        );
    }

    #show() {
        document.documentElement.classList.add("window-activity-visible");

        if (this.#hideTimer !== null) {
            clearTimeout(this.#hideTimer);
        }

        this.#hideTimer = setTimeout(() => {
            document.documentElement.classList.remove(
                "window-activity-visible"
            );
            this.#hideTimer = null;
        }, WindowActivityIndicators.IDLE_TIMEOUT_MS);
    }
}
