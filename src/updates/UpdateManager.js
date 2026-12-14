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

        const releaseNotes = update.body?.trim();
        const message = [
            `Está disponible Bubaudio ${update.version}.`,
            releaseNotes,
            "¿Quieres descargar e instalar la actualización ahora?"
        ].filter(Boolean).join("\n\n");

        if (!window.confirm(message)) {
            await update.close();
            return {
                supported: true,
                available: true,
                canceled: true
            };
        }

        try {
            await update.downloadAndInstall();
            await relaunch();
            return {
                supported: true,
                available: true,
                canceled: false
            };
        }
        catch (error) {
            await update.close();
            throw error;
        }
    }
}
