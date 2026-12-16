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

import { invoke } from "@tauri-apps/api/core";

const TRACK_FEATURE_CACHE_LIMIT = 1;
const trackFeatureCache = new Map();

function normalizeTrackPath(path) {
    return String(path).replace(/[\\/]/g, "\\").toLowerCase();
}

function getTrackFeatures(path) {
    const key = normalizeTrackPath(path);
    if (trackFeatureCache.has(key)) {
        const cached = trackFeatureCache.get(key);
        trackFeatureCache.delete(key);
        trackFeatureCache.set(key, cached);
        return cached;
    }

    const features = invoke("analyze_audio_features", { path });
    const trackedFeatures = features.catch(error => {
        if (trackFeatureCache.get(key) === trackedFeatures) {
            trackFeatureCache.delete(key);
        }
        throw error;
    });
    trackFeatureCache.set(key, trackedFeatures);
    while (trackFeatureCache.size > TRACK_FEATURE_CACHE_LIMIT) {
        trackFeatureCache.delete(trackFeatureCache.keys().next().value);
    }
    return trackedFeatures;
}

/**
 * Encapsula el análisis de BPM en un Web Worker.
 *
 * Las pistas pequeñas se decodifican con AudioContext.decodeAudioData. Las
 * pistas largas obtienen rasgos de toda la canción mediante el decodificador
 * nativo de streaming; el worker calcula sus eventos sin retener PCM completo.
 *
 * Las respuestas obsoletas (de una carga anterior) se ignoran mediante un
 * identificador de petición.
 */
export default class BpmAnalyzer {

    /**
     * @param {AudioContext} audioContext Contexto de audio del hilo principal.
     */
    constructor(audioContext) {
        this.#audioContext = audioContext;
        this.#worker = null;
        this.#requestId = 0;
    }

    #audioContext;
    #worker = null;
    #eventWorker = null;
    #requestId = 0;
    #eventRequestId = 0;
    #eventCallbacks = new Map();
    #destroyed = false;
    #eventDetectionOptions = {
        minimumSeparationSeconds: 3.5,
        maximumEvents: 32,
        sensitivity: 50
    };

    setEventDetectionOptions(options) {
        const {
            minimumSeparationSeconds,
            maximumEvents,
            sensitivity
        } = options ?? {};
        if (
            !Number.isFinite(minimumSeparationSeconds) ||
            minimumSeparationSeconds < 0.5 ||
            minimumSeparationSeconds > 30
        ) {
            throw new RangeError("Separación entre eventos no válida");
        }
        if (
            !Number.isInteger(maximumEvents) ||
            maximumEvents < 1 ||
            maximumEvents > 100
        ) {
            throw new RangeError("Número máximo de eventos no válido");
        }
        if (
            !Number.isFinite(sensitivity) ||
            sensitivity < 0 ||
            sensitivity > 100
        ) {
            throw new RangeError("Sensibilidad no válida");
        }

        this.#eventDetectionOptions = {
            minimumSeparationSeconds,
            maximumEvents,
            sensitivity
        };
    }

    /**
     * Inicia el análisis de un archivo de audio.
     *
     * @param {Uint8Array} data Bytes del archivo de audio.
     * @param {(result: {
     *   bpm: number,
     *   confidence: number,
     *   interval: number,
     *   intensityCurve?: Array<{ time: number, intensity: number }>,
     *   events?: Array<{ time: number, score: number }>
     * }) => void} onResult
     *        Callback invocado cuando el worker devuelve el resultado.
     * @param {(err: unknown) => void} [onError]
     *        Callback invocado si la decodificación o el worker fallan.
     */
    analyze(data, onResult, onError) {
        const requestId = this.#startWorker(onResult, onError);
        if (requestId === null) {
            return;
        }

        // Crear una copia del ArrayBuffer para respetar el offset/longitud
        // de la vista. decodeAudioData desconecta el buffer pasado.
        const buffer = data.buffer.slice(
            data.byteOffset,
            data.byteOffset + data.byteLength
        );

        this.#audioContext.decodeAudioData(buffer).then((audioBuffer) => {
            if (requestId !== this.#requestId || !this.#worker) return;

            // Mezclar a mono.
            const channels = audioBuffer.numberOfChannels;
            const length = audioBuffer.length;
            const mono = new Float32Array(length);
            for (let c = 0; c < channels; c++) {
                const channelData = audioBuffer.getChannelData(c);
                for (let i = 0; i < length; i++) {
                    mono[i] += channelData[i] / channels;
                }
            }

            this.#worker.postMessage(
                {
                    type: "analyze",
                    samples: mono,
                    sampleRate: audioBuffer.sampleRate,
                    eventDetectionOptions: this.#eventDetectionOptions
                },
                [mono.buffer]
            );
        }).catch((err) => {
            if (requestId !== this.#requestId) return;
            if (onError) onError(err);
        });
    }

    startEnvelopeAnalysis(onResult, onError) {
        return this.#startWorker(onResult, onError) !== null;
    }

    /**
     * Analiza eventos para una pista o un segmento CUE desde rasgos calculados
     * sobre el archivo completo mediante el decodificador nativo.
     */
    async analyzeTrackEvents(path, { startSeconds = 0, endSeconds = null } = {}) {
        const startedAt = performance.now();
        const features = await getTrackFeatures(path);
        const worker = this.#ensureEventWorker();
        const requestId = ++this.#eventRequestId;
        const intensityCurve = [];
        const flux = [];
        for (let index = 0; index < features.intensityCurve.length; index++) {
            const point = features.intensityCurve[index];
            if (
                point.time < startSeconds ||
                (endSeconds !== null && point.time >= endSeconds)
            ) {
                continue;
            }
            intensityCurve.push({
                time: point.time - startSeconds,
                intensity: point.intensity
            });
            flux.push(features.fluxByPoint[index] ?? 0);
        }
        const fluxByPoint = Float32Array.from(flux);
        return new Promise((resolve, reject) => {
            this.#eventCallbacks.set(requestId, { resolve, reject, startedAt });
            worker.postMessage({
                type: "events",
                requestId,
                intensityCurve,
                fluxByPoint,
                eventDetectionOptions: this.#eventDetectionOptions
            }, [fluxByPoint.buffer]);
        });
    }

    /**
     * Envía una ventana temporal acotada de la envolvente para actualizar BPM.
     *
     * @param {Float32Array|number[]} samples Intensidad de onset muestreada.
     * @param {number} sampleRate Frecuencia de la envolvente, en muestras/segundo.
     */
    analyzeEnvelope(samples, sampleRate) {
        if (!this.#worker) {
            return;
        }

        const envelope = samples instanceof Float32Array
            ? samples
            : Float32Array.from(samples);
        this.#worker.postMessage(
            { type: "envelope", samples: envelope, sampleRate },
            [envelope.buffer]
        );
    }

    #startWorker(onResult, onError) {
        const startedAt = performance.now();
        this.terminate();

        const requestId = ++this.#requestId;
        try {
            this.#worker = new Worker(
                new URL("./bpmWorker.js", import.meta.url),
                { type: "module" }
            );
        } catch (err) {
            if (onError) onError(err);
            return null;
        }

        this.#worker.onmessage = (event) => {
            if (requestId !== this.#requestId) return;

            const {
                type,
                bpm,
                confidence,
                interval,
                intensityCurve,
                events,
                message
            } = event.data;
            if (type === "bpm" || type === "bpm-update") {
                if (type === "bpm") {
                    console.log("[BpmAnalyzer] Resultado final del worker", {
                        ...event.data,
                        elapsedMs: performance.now() - startedAt
                    });
                }
                onResult({ bpm, confidence, interval, intensityCurve, events });
            } else if (type === "error") {
                if (onError) {
                    onError(new Error(message));
                }
            }
        };

        this.#worker.onerror = (err) => {
            if (requestId !== this.#requestId) return;
            if (onError) onError(err);
        };

        return requestId;
    }

    /**
     * Termina el worker de BPM offline/en vivo, sin cancelar análisis de eventos.
     */
    terminate() {
        if (this.#worker) {
            this.#worker.terminate();
            this.#worker = null;
        }
        this.#requestId++;
    }

    destroy() {
        this.#destroyed = true;
        this.terminate();
        if (this.#eventWorker) {
            this.#eventWorker.terminate();
            this.#eventWorker = null;
        }
        this.#rejectEventCallbacks(null);
    }

    #ensureEventWorker() {
        if (this.#destroyed) {
            throw new Error("El analizador BPM ya fue destruido");
        }
        if (this.#eventWorker) {
            return this.#eventWorker;
        }

        const worker = new Worker(
            new URL("./bpmWorker.js", import.meta.url),
            { type: "module" }
        );
        this.#eventWorker = worker;
        worker.onmessage = event => {
            const { type, requestId, intensityCurve, events, message } = event.data;
            const callback = this.#eventCallbacks.get(requestId);
            if (!callback) {
                return;
            }
            this.#eventCallbacks.delete(requestId);
            if (type === "events") {
                console.log("[BpmAnalyzer] Resultado final del worker de eventos", {
                    ...event.data,
                    elapsedMs: performance.now() - callback.startedAt
                });
                callback.resolve({ intensityCurve, events });
            } else if (type === "error") {
                callback.reject(new Error(message));
            }
        };
        worker.onerror = error => {
            if (this.#eventWorker !== worker) {
                return;
            }
            this.#eventWorker = null;
            worker.terminate();
            this.#rejectEventCallbacks(error);
        };
        return worker;
    }

    #rejectEventCallbacks(error) {
        for (const callback of this.#eventCallbacks.values()) {
            if (error) {
                callback.reject(error);
            } else {
                callback.resolve(null);
            }
        }
        this.#eventCallbacks.clear();
    }
}
