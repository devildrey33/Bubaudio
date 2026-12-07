export default class MusicPathsSetupPanel {

    #settings;
    #pathList;
    #status;
    #addButton;
    #onChanged;
    #onRescan;
    #disabled = false;
    #scanning = false;

    constructor(settings, onChanged = () => {}, onRescan = null) {
        this.#settings = settings;
        this.#onChanged = onChanged;
        this.#onRescan = onRescan;
        this.#pathList = document.getElementById("music-path-list");
        this.#status = document.getElementById("music-path-setup-status");
        this.#addButton = document.getElementById("music-path-add");

        if (!this.#pathList || !this.#status || !this.#addButton) {
            throw new Error(
                "MusicPathsSetupPanel: no se encontró el gestor de directorios"
            );
        }

        this.#addButton.addEventListener(
            "click",
            () => this.#onAddMusicPath()
        );
        this.render();
    }

    render(statusMessage = null) {
        this.#pathList.replaceChildren();

        for (const path of this.#settings.musicPaths) {
            const item = document.createElement("div");
            item.className = "music-path-item";

            const label = document.createElement("span");
            label.textContent = path;

            const removeButton = document.createElement("button");
            removeButton.type = "button";
            removeButton.className = "music-path-remove";
            removeButton.textContent = "×";
            removeButton.setAttribute(
                "aria-label",
                `Quitar directorio ${path}`
            );
            removeButton.addEventListener("click", () => {
                if (this.#settings.removeMusicPath(path)) {
                    this.render("Directorio eliminado.");
                    this.#onChanged();
                }
            });
            removeButton.disabled = this.#disabled || this.#scanning;

            const rescanButton = document.createElement("button");
            rescanButton.type = "button";
            rescanButton.className = "music-path-rescan";
            rescanButton.textContent = "↻";
            rescanButton.setAttribute(
                "aria-label",
                `Reescanear ${path}`
            );
            rescanButton.title = "Reescanear esta carpeta";
            rescanButton.addEventListener("click", () => {
                this.#onRescanPath(path);
            });
            rescanButton.disabled = this.#disabled || this.#scanning;

            item.append(label, rescanButton, removeButton);
            this.#pathList.appendChild(item);
        }

        const pathCount = this.#settings.musicPaths.length;
        this.#status.textContent = statusMessage ??
            (pathCount === 0
                ? "Añade al menos un directorio raíz de música."
                : `${pathCount} directorio(s) configurado(s).`);
    }

    setDisabled(disabled) {
        this.#disabled = Boolean(disabled);
        const effective = this.#disabled || this.#scanning;
        this.#addButton.disabled = effective;

        for (const button of this.#pathList.querySelectorAll("button")) {
            button.disabled = effective;
        }
    }

    async #onRescanPath(path) {
        if (this.#scanning || !this.#onRescan) {
            return;
        }

        this.#scanning = true;
        this.setDisabled(this.#disabled);
        this.#status.textContent = `Reescaneando ${path}...`;

        try {
            const result = await this.#onRescan(path);
            this.#scanning = false;
            this.render(
                `${path}: ${result?.found ?? 0} canciones en la raíz.`
            );
            this.#onChanged();
        }
        catch (error) {
            console.error("No se pudo reescanear la raíz", error);
            this.#scanning = false;
            this.render(
                `No se pudo reescanear ${path}: ${String(error)}`
            );
        }
    }

    async #onAddMusicPath() {
        this.#addButton.disabled = true;

        try {
            const result = await this.#settings.selectFolder();
            if (!result) {
                return;
            }

            this.render(
                result.changed
                    ? "Directorio añadido. Las rutas anidadas se consolidan automáticamente."
                    : "Este directorio ya está cubierto por una carpeta configurada."
            );

            if (result.changed) {
                this.#onChanged();
            }
        }
        catch (error) {
            console.error("No se pudo añadir el directorio de música", error);
            this.#status.textContent =
                `No se pudo seleccionar la carpeta: ${String(error)}`;
        }
        finally {
            this.#addButton.disabled = this.#disabled;
        }
    }
}
