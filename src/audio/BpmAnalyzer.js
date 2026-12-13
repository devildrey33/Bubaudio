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

/**
 * Encapsula el análisis offline de BPM en un Web Worker.
 *
 * La decodificación se hace en el hilo principal (AudioContext.decodeAudioData)
 * porque OfflineAudioContext no está disponible en todos los entornos de
 * worker. El worker recibe los datos PCM mono y la frecuencia de muestreo
 * (transferidos para evitar copias) y devuelve el BPM estimado, la confianza
 * y el intervalo de beat, junto con una curva de intensidad y eventos
 * estructurales destacados.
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
    #requestId = 0;

    /**
     * Inicia el análisis de un archivo de audio.
     *
     * @param {Uint8Array} data Bytes del archivo de audio.
     * @param {(result: {
     *   bpm: number,
     *   confidence: number,
     *   interval: number,
     *   intensityCurve: Array<{ time: number, intensity: number }>,
     *   events: Array<{ time: number, score: number }>
     * }) => void} onResult
     *        Callback invocado cuando el worker devuelve el resultado.
     * @param {(err: unknown) => void} [onError]
     *        Callback invocado si la decodificación o el worker fallan.
     */
    analyze(data, onResult, onError) {
        this.terminate();

        const requestId = ++this.#requestId;

        try {
            this.#worker = new Worker(
                new URL("./bpmWorker.js", import.meta.url),
                { type: "module" }
            );
        } catch (err) {
            if (onError) onError(err);
            return;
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
            if (type === "bpm") {
                console.log("BPM Worker result:", event.data);
                onResult({ bpm, confidence, interval, intensityCurve, events });
            } else if (type === "error") {
                if (onError) onError(new Error(message));
            }
        };

        this.#worker.onerror = (err) => {
            if (requestId !== this.#requestId) return;
            if (onError) onError(err);
        };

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
                { type: "analyze", samples: mono, sampleRate: audioBuffer.sampleRate },
                [mono.buffer]
            );
        }).catch((err) => {
            if (requestId !== this.#requestId) return;
            if (onError) onError(err);
        });
    }

    /**
     * Termina el worker y cancela cualquier petición pendiente.
     */
    terminate() {
        if (this.#worker) {
            this.#worker.terminate();
            this.#worker = null;
        }
        this.#requestId++;
    }
}
