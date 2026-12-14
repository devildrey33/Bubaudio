function normalizePath(path) {
    const rawPath = String(path ?? "").replace(/\//g, "\\");
    const uncPrefix = rawPath.startsWith("\\\\");
    const normalized = rawPath.replace(/\\+/g, "\\");
    return `${uncPrefix ? "\\" : ""}${normalized}`
        .replace(/\\+$/, "")
        .toLowerCase();
}

function resolveFilePath(cuePath, filePath) {
    const referencedPath = filePath.replace(/\//g, "\\");
    let resolvedPath;
    if (/^[a-zA-Z]:\\/.test(referencedPath) || referencedPath.startsWith("\\\\")) {
        resolvedPath = referencedPath;
    } else {
        const separator = Math.max(
            cuePath.lastIndexOf("\\"),
            cuePath.lastIndexOf("/")
        );
        const directory = separator >= 0 ? cuePath.slice(0, separator + 1) : "";
        resolvedPath = `${directory}${referencedPath}`;
    }

    return normalizeResolvedPath(resolvedPath);
}

function normalizeResolvedPath(path) {
    const normalized = path.replace(/\//g, "\\");
    const isUnc = normalized.startsWith("\\\\");
    const drive = /^[a-zA-Z]:\\/.test(normalized)
        ? normalized.slice(0, 2)
        : "";
    const prefix = isUnc ? "\\\\" : drive ? `${drive}\\` : "";
    const parts = normalized.slice(prefix.length).split("\\");
    const rootSegments = isUnc ? 2 : 0;
    const segments = [];

    for (const part of parts) {
        if (!part || part === ".") {
            continue;
        }
        if (part === "..") {
            if (
                segments.length > rootSegments &&
                segments[segments.length - 1] !== ".."
            ) {
                segments.pop();
            } else if (!prefix) {
                segments.push(part);
            }
            continue;
        }
        segments.push(part);
    }

    return `${prefix}${segments.join("\\")}`;
}

function parseValue(value) {
    const trimmed = value.trim();
    if (trimmed.startsWith('"')) {
        const closingQuote = trimmed.indexOf('"', 1);
        if (closingQuote === -1) {
            throw new Error("Cadena entre comillas sin cerrar");
        }
        return trimmed.slice(1, closingQuote);
    }
    return trimmed;
}

function parseFileName(value) {
    const trimmed = value.trim();
    if (trimmed.startsWith('"')) {
        return parseValue(trimmed);
    }
    return trimmed.split(/\s+/)[0];
}

function parseTime(value) {
    const match = /^(\d+):([0-5]\d):([0-7]\d)$/.exec(value);
    if (!match) {
        throw new Error(`Tiempo CUE no válido: ${value}`);
    }

    const minutes = Number(match[1]);
    const seconds = Number(match[2]);
    const frames = Number(match[3]);
    if (frames >= 75) {
        throw new Error(`Fotograma CUE no válido: ${value}`);
    }
    return minutes * 60 + seconds + frames / 75;
}

export function decodeCueText(bytes) {
    const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    if (
        data.length >= 2 &&
        data[0] === 0xff &&
        data[1] === 0xfe
    ) {
        return new TextDecoder("utf-16le").decode(data.subarray(2));
    }
    if (
        data.length >= 2 &&
        data[0] === 0xfe &&
        data[1] === 0xff
    ) {
        return new TextDecoder("utf-16be").decode(data.subarray(2));
    }
    if (
        data.length >= 3 &&
        data[0] === 0xef &&
        data[1] === 0xbb &&
        data[2] === 0xbf
    ) {
        return new TextDecoder("utf-8").decode(data.subarray(3));
    }

    try {
        return new TextDecoder("utf-8", { fatal: true }).decode(data);
    } catch {
        return new TextDecoder("windows-1252").decode(data);
    }
}

/**
 * Parses the audio tracks and metadata from a CUE sheet.
 *
 * @param {string} contents UTF-8 CUE document.
 * @param {string} cuePath Absolute path to the CUE document.
 * @returns {{ title: string|null, performer: string|null, tracks: Array<object> }}
 */
export function parseCueSheet(contents, cuePath) {
    if (typeof contents !== "string" || typeof cuePath !== "string") {
        throw new TypeError("El contenido y la ruta CUE deben ser texto");
    }

    let albumTitle = null;
    let albumPerformer = null;
    let currentFile = null;
    let currentTrack = null;
    const tracks = [];

    for (const rawLine of contents.replace(/^\uFEFF/, "").split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line || /^REM(?:\s|$)/i.test(line)) {
            continue;
        }

        const fileMatch = /^FILE\s+(.+)$/i.exec(line);
        if (fileMatch) {
            currentFile = resolveFilePath(cuePath, parseFileName(fileMatch[1]));
            currentTrack = null;
            continue;
        }

        const trackMatch = /^TRACK\s+(\d+)\s+([A-Z0-9/]+)$/i.exec(line);
        if (trackMatch) {
            currentTrack = {
                number: Number(trackMatch[1]),
                type: trackMatch[2].toUpperCase(),
                filePath: currentFile,
                title: null,
                performer: null,
                startSeconds: null
            };
            if (currentTrack.type === "AUDIO") {
                tracks.push(currentTrack);
            }
            continue;
        }

        const metadataMatch = /^(TITLE|PERFORMER)\s+(.+)$/i.exec(line);
        if (metadataMatch) {
            const value = parseValue(metadataMatch[2]);
            if (currentTrack?.type === "AUDIO") {
                currentTrack[metadataMatch[1].toLowerCase()] = value;
            } else if (!currentTrack) {
                if (metadataMatch[1].toUpperCase() === "TITLE") {
                    albumTitle = value;
                } else {
                    albumPerformer = value;
                }
            }
            continue;
        }

        const indexMatch = /^INDEX\s+(\d{1,2})\s+(.+)$/i.exec(line);
        if (indexMatch && currentTrack?.type === "AUDIO" && indexMatch[1] === "01") {
            if (!currentTrack.filePath) {
                throw new Error(`TRACK ${currentTrack.number} no tiene FILE`);
            }
            currentTrack.startSeconds = parseTime(indexMatch[2]);
        }
    }

    const audioTracks = tracks.filter(track =>
        track.filePath && Number.isFinite(track.startSeconds)
    );
    if (audioTracks.length === 0) {
        throw new Error("El CUE no contiene pistas de audio con INDEX 01");
    }

    for (const track of audioTracks) {
        const nextTrack = audioTracks.find(candidate =>
            normalizePath(candidate.filePath) === normalizePath(track.filePath) &&
            candidate.startSeconds > track.startSeconds
        );
        track.endSeconds = nextTrack?.startSeconds ?? null;
        track.title ??= `Track ${String(track.number).padStart(2, "0")}`;
        track.performer ??= albumPerformer;
        track.albumTitle = albumTitle;
        track.stableKey =
            `cue:${normalizePath(cuePath)}:${String(track.number).padStart(2, "0")}`;
    }

    return {
        title: albumTitle,
        performer: albumPerformer,
        tracks: audioTracks
    };
}
