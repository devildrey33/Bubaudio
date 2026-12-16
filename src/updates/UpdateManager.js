import { isTauri } from "@tauri-apps/api/core";
import { relaunch } from "@tauri-apps/plugin-process";
import { check } from "@tauri-apps/plugin-updater";

export default class UpdateManager {
    #checkPromise = null;

    async checkForUpdates() {
        if (this.#checkPromise) {
            return this.#checkPromise;
        }

        this.#checkPromise = this.#performCheck();
        try {
            return await this.#checkPromise;
        }
        finally {
            this.#checkPromise = null;
        }
    }

    async #performCheck() {
        if (!isTauri()) {
            return { supported: false, available: false };
        }

        const update = await check();
        if (!update) {
            return { supported: true, available: false };
        }

        if (!await this.#confirmUpdate(update)) {
            await update.close();
            return {
                supported: true,
                available: true,
                canceled: true
            };
        }

        try {
            let downloadedBytes = 0;
            let contentLength = 0;
            await update.downloadAndInstall(event => {
                const status = document.getElementById("update-dialog-status");
                if (!status) {
                    return;
                }

                if (event.event === "Started") {
                    contentLength = event.data.contentLength ?? 0;
                    status.textContent = "Descargando actualización...";
                }
                else if (event.event === "Progress") {
                    downloadedBytes += event.data.chunkLength;
                    status.textContent = contentLength > 0
                        ? `Descargando actualización: ${Math.min(
                            100,
                            Math.floor(downloadedBytes / contentLength * 100)
                        )}%`
                        : "Descargando actualización...";
                }
                else if (event.event === "Finished") {
                    status.textContent = "Descarga completa. Instalando...";
                }
            });
            await relaunch();
            this.#closeDialog();
            return {
                supported: true,
                available: true,
                canceled: false
            };
        }
        catch (error) {
            await update.close();
            await this.#showError(error);
            throw error;
        }
    }

    async #confirmUpdate(update) {
        const dialog = this.#getElement("update-dialog");
        const title = this.#getElement("update-dialog-title");
        const message = this.#getElement("update-dialog-message");
        const notes = this.#getElement("update-dialog-notes");
        const status = this.#getElement("update-dialog-status");
        const installButton = this.#getElement("update-dialog-install");
        const laterButton = this.#getElement("update-dialog-later");
        const closeButton = this.#getElement("update-dialog-close");

        title.textContent = `Actualización disponible: ${update.version}`;
        message.textContent =
            "¿Quieres descargar e instalar esta versión ahora?";
        notes.textContent = update.body?.trim() ?? "";
        notes.hidden = notes.textContent.length === 0;
        status.textContent = "";
        installButton.hidden = false;
        laterButton.hidden = false;
        closeButton.hidden = true;
        installButton.disabled = false;
        laterButton.disabled = false;
        dialog.showModal();

        return new Promise(resolve => {
            const onInstall = () => {
                installButton.disabled = true;
                laterButton.disabled = true;
                status.textContent = "Preparando la actualización...";
                finish(true);
            };
            const onLater = () => finish(false);
            const finish = install => {
                installButton.removeEventListener("click", onInstall);
                laterButton.removeEventListener("click", onLater);
                dialog.removeEventListener("cancel", onCancel);
                if (!install && dialog.open) {
                    dialog.close("later");
                }
                resolve(install);
            };
            const onCancel = event => {
                event.preventDefault();
                finish(false);
            };

            installButton.addEventListener("click", onInstall);
            laterButton.addEventListener("click", onLater);
            dialog.addEventListener("cancel", onCancel);
        });
    }

    async #showError(error) {
        const dialog = this.#getElement("update-dialog");
        const title = this.#getElement("update-dialog-title");
        const message = this.#getElement("update-dialog-message");
        const notes = this.#getElement("update-dialog-notes");
        const status = this.#getElement("update-dialog-status");
        const installButton = this.#getElement("update-dialog-install");
        const laterButton = this.#getElement("update-dialog-later");
        const closeButton = this.#getElement("update-dialog-close");

        if (dialog.open) {
            dialog.close();
        }

        title.textContent = "Error al instalar la actualización";
        message.textContent = String(error);
        notes.hidden = true;
        status.textContent = "";
        installButton.hidden = true;
        laterButton.hidden = true;
        closeButton.hidden = false;
        dialog.showModal();

        await new Promise(resolve => {
            const finish = () => {
                closeButton.removeEventListener("click", finish);
                dialog.removeEventListener("cancel", onCancel);
                if (dialog.open) {
                    dialog.close();
                }
                resolve();
            };
            const onCancel = event => {
                event.preventDefault();
                finish();
            };

            closeButton.addEventListener("click", finish);
            dialog.addEventListener("cancel", onCancel);
        });
    }

    #closeDialog() {
        const dialog = document.getElementById("update-dialog");
        if (dialog?.open) {
            dialog.close();
        }
    }

    #getElement(id) {
        const element = document.getElementById(id);
        if (!element) {
            throw new Error(`No se encontró el elemento de actualización '${id}'.`);
        }
        return element;
    }
}
