/*
 * BubAudio
 * Copyright (c) 2026 devildrey33
 *
 * This Source Code Form is subject to the terms of the
 * Mozilla Public License, v. 2.0.
 *
 * If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/
 */
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { stat, readDir } from "@tauri-apps/plugin-fs";

// Misma lista de formatos soportados que LibraryIndexer.
const SUPPORTED_FORMATS = ["mp3", "flac", "ogg", "opus", "wav", "m4a", "aac"];

/**
 * Normaliza una ruta para comparaciones: convierte separadores a formato
 * Windows, elimina separadores finales y compara sin distinguir mayúsculas.
 * No modifica ni valida la ruta original.
 *
 * @param {string} path Ruta que se desea normalizar.
 * @returns {string} Representación normalizada para comparar rutas.
 */
function normalizeForCompare(path) {
    return String(path ?? "")
        .replace(/[\\/]/g, "\\")
        .replace(/\\+$/, "")
        .toLowerCase();
}

/**
 * Comprueba si candidatePath coincide con parentPath o está dentro de él.
 * La comparación ignora mayúsculas y añade un separador al prefijo para no
 * confundir rutas vecinas.
 *
 * @param {string} parentPath Ruta raíz candidata.
 * @param {string} candidatePath Ruta que se compara con la raíz.
 * @returns {boolean} true si ambas rutas son iguales o una está anidada.
 */
function isSameOrNestedPath(parentPath, candidatePath) {
    const parent = normalizeForCompare(parentPath);
    const candidate = normalizeForCompare(candidatePath);
    if (!parent || !candidate) {
        return false;
    }
    const prefix = parent.endsWith("\\") ? parent : `${parent}\\`;
    return candidate === parent || candidate.startsWith(prefix);
}

/**
 * Devuelve el directorio padre de una ruta sin modificar el prefijo UNC ni la
 * raíz de una unidad. Devuelve null si la ruta no tiene padre.
 *
 * @param {string} path Ruta de un archivo o directorio.
 * @returns {string|null} Directorio padre o null.
 */
function parentDirectory(path) {
    const normalized = String(path ?? "").replace(/[\\/]+$/, "");
    const separatorIndex = Math.max(
        normalized.lastIndexOf("\\"),
        normalized.lastIndexOf("/")
    );
    if (separatorIndex <= 0) {
        return null;
    }
    return normalized.slice(0, separatorIndex);
}

/**
 * Captura los eventos de arrastrar y soltar de la ventana Tauri, clasifica los
 * archivos/directorios soltados, añade las raíces necesarias a la biblioteca y
 * crea una nueva cola para reproducirlos.
 *
 * Los elementos ya dentro de una raíz de la biblioteca no provocan cambios;
 * los que no lo están añaden su raíz (directorio soltado, o carpeta contenedora
 * de un archivo suelto) y la biblioteca se reindexa antes de reproducir.
 */
export default class ExternalDropHandler {

    // Suscripción al evento de arrastrar y soltar.
    #unlisten = null;

    /**
     * @param {object} options
     * @param {import("../settings/PlayerSettings.js").default} options.settings Ajustes.
     * @param {import("../libraryindexer/LibraryIndexer.js").default} options.library Índice de la biblioteca.
     * @param {import("../playlist/Player.js").default} options.player Reproductor.
     * @param {() => void} [options.onLibraryChanged] Callback tras el reindexado.
     */
    constructor({ settings, library, player, onLibraryChanged = null }) {
        this.settings = settings;
        this.library = library;
        this.player = player;
        this.onLibraryChanged = onLibraryChanged;
    }

    /**
     * Registra el manejador de eventos de arrastrar y soltar. Los eventos
     * "enter"/"over"/"leave" se ignoran; solo se procesa "drop".
     *
     * @returns {Promise<void>}
     */
    async init() {
        const webview = getCurrentWebview();
        this.#unlisten = await webview.onDragDropEvent(async event => {
            const payload = event?.payload;
            if (payload?.type !== "drop") {
                return;
            }
            const paths = Array.isArray(payload.paths) ? payload.paths : [];
            if (paths.length === 0) {
                return;
            }
            try {
                await this.handleDrop(paths);
            }
            catch (error) {
                console.error("ExternalDropHandler: no se pudo procesar el soltar", error);
                window.alert(`No se pudo procesar el soltar de archivos: ${String(error)}`);
            }
        });
    }

    /**
     * Cancela la suscripción al evento de arrastrar y soltar.
     */
    destroy() {
        if (this.#unlisten) {
            this.#unlisten();
            this.#unlisten = null;
        }
    }

    /**
     * Procesa una lista de rutas soltadas.
     *
     * @param {string[]} paths Rutas soltadas.
     * @returns {Promise<void>}
     */
    async handleDrop(paths) {
        // Recopila archivos de audio y raíces candidatas. Los elementos ya dentro
        // de una raíz de la biblioteca no añaden ninguna raíz.
        const files = [];
        const rootCandidates = new Set();

        for (const rawPath of paths) {
            if (typeof rawPath !== "string" || !rawPath.trim()) {
                continue;
            }

            let info;
            try {
                info = await stat(rawPath);
            }
            catch {
                // Rutas inaccesibles o no existentes: se ignoran.
                continue;
            }

            const path = rawPath.trim();

            if (info.isDirectory) {
                const alreadyInLibrary = this.settings.musicPaths.some(root =>
                    isSameOrNestedPath(root, path)
                );
                if (!alreadyInLibrary) {
                    rootCandidates.add(normalizeForCompare(path));
                }
                await this.#collectAudioFiles(path, files);
                continue;
            }

            if (!info.isFile) {
                continue;
            }

            const extension = path.split(".").pop()?.toLowerCase();
            if (!SUPPORTED_FORMATS.includes(extension)) {
                continue;
            }

            const alreadyInLibrary = this.settings.musicPaths.some(root =>
                isSameOrNestedPath(root, path)
            );
            if (!alreadyInLibrary) {
                const parent = parentDirectory(path);
                if (parent) {
                    rootCandidates.add(normalizeForCompare(parent));
                }
            }
            files.push(path);
        }

        // Resuelve las raíces candidatas conservando la ruta original.
        // addMusicPath ya deduplica contra raíces existentes y entre sí.
        const previousRoots = [...this.settings.musicPaths];
        for (const normalized of rootCandidates) {
            const pathToAdd = this.#resolveCandidate(paths, normalized);
            if (!pathToAdd) {
                continue;
            }
            this.settings.addMusicPath(pathToAdd);
        }

        const currentRoots = this.settings.musicPaths;
        const normalizedPrevious = new Set(previousRoots.map(normalizeForCompare));
        const normalizedCurrent = new Set(currentRoots.map(normalizeForCompare));
        const newRoots = currentRoots.filter(root =>
            !normalizedPrevious.has(normalizeForCompare(root))
        );
        const removedRoots = previousRoots.filter(root =>
            !normalizedCurrent.has(normalizeForCompare(root))
        );

        // Si la normalización reemplaza raíces descendientes por una raíz padre,
        // el índice cambia de estructura y se necesita un escaneo completo.
        // Si no, solo se reindexan las raíces nuevas.
        if (removedRoots.length > 0) {
            await this.library.scan(currentRoots);
        } else if (newRoots.length > 0) {
            await this.library.addPaths(newRoots);
        }

        const rootsChanged = newRoots.length > 0 || removedRoots.length > 0;
        if (rootsChanged && this.onLibraryChanged) {
            this.onLibraryChanged();
        }

        // Filtra y deduplica los archivos, dando preferencia a pistas ya indexadas
        // para conservar metadatos y favoritos.
        const seen = new Set();
        const tracks = [];
        for (const filePath of files) {
            const key = normalizeForCompare(filePath);
            if (seen.has(key) || !key) {
                continue;
            }
            seen.add(key);

            const existing = this.library.tracks.find(track =>
                normalizeForCompare(track.path) === key
            );
            tracks.push(existing ?? this.#createTrack(filePath));
        }

        if (tracks.length === 0) {
            window.alert("No se soltaron archivos de audio utilizables");
            return;
        }

        await this.player.playQueue(tracks, 0);
    }

    /**
     * Recorre un directorio recursivamente recogiendo archivos de audio
     * soportados. Los errores de acceso se absorben.
     *
     * @param {string} dirPath Directorio a recorrer.
     * @param {string[]} files Acumulador de rutas de archivos.
     * @private
     */
    async #collectAudioFiles(dirPath, files) {
        let entries;
        try {
            entries = await readDir(dirPath);
        }
        catch {
            return;
        }

        for (const entry of entries) {
            const entryPath = `${dirPath}\\${entry.name}`;
            if (entry.isDirectory) {
                await this.#collectAudioFiles(entryPath, files);
                continue;
            }
            const extension = entry.name.split(".").pop()?.toLowerCase();
            if (SUPPORTED_FORMATS.includes(extension)) {
                files.push(entryPath);
            }
        }
    }

    /**
     * Resuelve la ruta original de una raíz candidata a partir de las rutas
     * soltadas, para no alterar mayúsculas ni separadores almacenados.
     *
     * @param {string[]} paths Rutas soltadas originales.
     * @param {string} normalizedNormalized Ruta normalizada de la raíz.
     * @private
     */
    #resolveCandidate(paths, normalizedPath) {
        for (const rawPath of paths) {
            if (typeof rawPath !== "string") {
                continue;
            }
            if (normalizeForCompare(rawPath) === normalizedPath) {
                return rawPath;
            }
            const parent = parentDirectory(rawPath);
            if (parent && normalizeForCompare(parent) === normalizedPath) {
                return parent;
            }
        }
        // Si no se encuentra en las rutas soltadas, devolver la normalizada como
        // fallback (addMusicPath normaliza y valida internamente).
        return normalizedPath;
    }

    /**
     * Construye una pista mínima para un archivo que no está en el índice.
     *
     * @param {string} filePath Ruta absoluta del archivo.
     * @returns {object} Registro de pista listo para la cola.
     * @private
     */
    #createTrack(filePath) {
        const fileName = filePath.split(/[\\/]/).pop() ?? "";
        const extension = fileName.split(".").pop()?.toLowerCase() ?? "";
        const title = fileName.replace(/\.[^.]+$/, "");

        return {
            id       : crypto.randomUUID(),
            artistId : null,
            artist   : null,
            album    : null,
            title,
            genre    : null,
            path     : filePath,
            favorite : false,
            format   : extension
        };
    }
}
