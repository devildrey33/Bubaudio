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
import { invoke, convertFileSrc } from "@tauri-apps/api/core";
import { readFile, stat } from "@tauri-apps/plugin-fs";
import BpmAnalyzer from "./BpmAnalyzer.js";

/**
 * Reproduce audio local y expone muestras para el visualizador.
 *
 * El audio se reproduce con un HTMLAudioElement y se conecta a un
 * AnalyserNode. En cada llamada a update() se refrescan el espectro y la
 * forma de onda, además de calcular el volumen suavizado y las bandas
 * musicales específicas (bombo, caja, voz y platos) con sus picos.
 *
 * Las pistas pequeñas se analizan offline en un Web Worker. Las pistas largas
 * obtienen sus eventos de toda la canción con decodificación nativa por
 * streaming.
 *
 * Los valores de nivel se normalizan entre 0 y 1, pero representan los bytes
 * del analizador Web Audio; no son porcentajes de potencia acústica.
 */
export default class AudioAnalyzer {

    // Frecuencias centrales de las 10 bandas de ecualización.
    static EQUALIZER_FREQUENCIES = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];

    // Rango admitido de ganancia por banda, en dB.
    static EQUALIZER_MAX_GAIN_DB = 12;

    // Peso de la muestra nueva al actualizar los niveles públicos. Corresponde
    // a un suavizado exponencial: valores mayores responden más rápido, pero
    // dejan pasar más variación entre frames.
    static SMOOTHING = 0.2;

    // El detector vuelve a quedar armado cuando la subida cae por debajo de
    // esta fracción del umbral. Esta histéresis evita repetir un pulso en cada frame.
    static TRANSIENT_REARM_RATIO = 0.25;
//    static TRANSIENT_REARM_RATIO = 0.5;

    // Contexto y nodos de Web Audio API:
    // HTMLAudioElement -> MediaElementAudioSourceNode -> AnalyserNode -> salida.
    #audioContext;

    // Elemento que carga y reproduce el archivo decodificado por el navegador.
    #audioElement;

    // Convierte el HTMLAudioElement en una fuente conectable al grafo de audio.
    #source;

    // Calcula los datos de frecuencia y de dominio temporal.
    #analyser;

    // Cadena de 10 filtros biquad peaking (fuente -> bandas -> analizador -> salida).
    #equalizerFilters = [];

    // Ganancias actuales por banda, en dB, en el orden de EQUALIZER_FREQUENCIES.
    #equalizerBands = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];

    // Indica si el equalizador está activo; si está apagado el grafo aplica 0 dB.
    #equalizerEnabled = false;

    // Bytes de magnitud por bin de frecuencia; Web Audio los entrega en el rango 0-255.
    #fftData;

    // Bytes de la forma de onda en el tiempo; el silencio suele estar alrededor de 128.
    #timeData;

    // Número de muestras de la FFT. El analizador produce fftSize / 2 bins.
    #fftSize;

    // Volumen suavizado que consumen los medidores y los shaders.
    #volume     = 0;

    // =========================================================================
    // Bandas musicales específicas
    // =========================================================================
    #kick = 0;              // Bombo (40-100 Hz).
    #snare = 0;             // Caja (150-300 Hz).
    #voice = 0;             // Voz principal (500-3000 Hz).
    #hihat = 0;             // Platos / HiHat (6000-12000 Hz).


    // =========================================================================
    // Envolventes Attack / Release
    // =========================================================================

    // Seguimiento rápido/subida y lento/bajada para estabilizar.
    #kickEnv = 0;
    #snareEnv = 0;
    #voiceEnv = 0;
    #hihatEnv = 0;


    // =========================================================================
    // Picos transitorios musicales
    // =========================================================================

    // Pulsos instantáneos ideales para shaders.
    #kickPeak = 0;
    #snarePeak = 0;
    #voicePeak = 0;
    #hihatPeak = 0;    

    // =========================================================================
    // Análisis de eventos (Web Worker)
    // =========================================================================
    // Resumen de intensidad y cambios musicales acumulado para la pista.
    #intensityCurve = [];
    #events = [];
    #intensityAnalysisStatus = "idle";
    // Analizador de eventos en Web Worker.
    #bpmAnalyzer = null;

    // Cancela la espera de metadatos cuando se reemplaza una carga.
    #loadAbortController = null;
    #trackStartSeconds = 0;
    #trackEndSeconds = null;

    // Límites para usar el análisis offline (pistas cortas) o el decodificador
    // nativo por streaming (pistas largas).
    static EVENT_ANALYSIS_MAX_FILE_BYTES = 32 * 1024 * 1024;
    static EVENT_ANALYSIS_MAX_DURATION_SECONDS = 120;


    /**
     * Crea el grafo de reproducción y los buffers del analizador.
     *
     * La fuente se conecta al AnalyserNode y este a la salida de audio, de modo
     * que el análisis no interrumpe la reproducción. El tamaño determina la
     * resolución de frecuencia y temporal del análisis; debe cumplir los
     * valores permitidos por AnalyserNode.
     *
     * @param {number} fftSize Tamaño de la FFT; por defecto, 2048 muestras.
     */
    constructor(fftSize = 2048) {

        this.#fftSize = fftSize;

        this.#audioContext = new AudioContext();

        this.#bpmAnalyzer = new BpmAnalyzer(this.#audioContext);

        this.#audioElement = new Audio();
        this.#audioElement.crossOrigin = "anonymous";

        this.#source = this.#audioContext.createMediaElementSource(this.#audioElement);

        // Cadena de ecualización: fuente -> 10 biquads peaking -> analizador -> salida.
        this.#equalizerFilters = AudioAnalyzer.EQUALIZER_FREQUENCIES.map(frequency => {
            const filter = this.#audioContext.createBiquadFilter();
            filter.type = "peaking";
            filter.frequency.value = frequency;
            filter.Q.value = 1.3;
            filter.gain.value = 0;
            return filter;
        });

        this.#analyser = this.#audioContext.createAnalyser();
        this.#analyser.fftSize = this.#fftSize;

        // El analizador sigue observando el mismo audio que se escucha; la
        // cadena de ecualización conserva esa ruta sin reemplazar la reproducción.
        let chainNode = this.#source;
        for (const filter of this.#equalizerFilters) {
            chainNode.connect(filter);
            chainNode = filter;
        }
        chainNode.connect(this.#analyser);
        this.#analyser.connect(this.#audioContext.destination);

        // frequencyBinCount y el número de muestras temporales son fftSize / 2.
        this.#fftData = new Uint8Array(fftSize / 2);
        this.#timeData = new Uint8Array(fftSize / 2);
    }


    /**
     * Abre un archivo local mediante el protocolo de recursos de Tauri, que
     * permite al WebView cargarlo por rangos sin leerlo entero a memoria.
     *
     * @param {string} path Ruta del archivo de audio que Tauri puede leer.
     * @param {{startSeconds?: number, endSeconds?: number|null, isCueTrack?: boolean}} [options]
     *        Límites del corte y si el archivo representa una pista CUE.
     * @returns {Promise<void>} Se resuelve cuando los metadatos están listos.
     */
    async load(
        path,
        { startSeconds = 0, endSeconds = null, isCueTrack = false } = {}
    ) {
        // Detener la pista anterior antes de reemplazar su origen.
        this.stop();
        this.#trackStartSeconds = Math.max(0, startSeconds);
        this.#trackEndSeconds = Number.isFinite(endSeconds)
            ? endSeconds
            : null;

        const abortController = new AbortController();
        this.#loadAbortController = abortController;
        const allowedPath = await invoke("allow_media_file", { path });
        if (abortController.signal.aborted) {
            return;
        }

        this.#audioElement.src = convertFileSrc(allowedPath);
        this.#audioElement.load();

        await this.#waitForMetadata(abortController.signal);
        if (abortController.signal.aborted) {
            return;
        }

        const duration = this.#audioElement.duration;
        if (!Number.isFinite(duration)) {
            throw new Error("El audio no tiene una duración válida");
        }
        if (
            this.#trackStartSeconds > 0 &&
            this.#trackStartSeconds >= duration
        ) {
            throw new RangeError("El inicio del corte CUE supera la duración del audio");
        }
        if (
            Number.isFinite(this.#trackEndSeconds) &&
            this.#trackEndSeconds <= this.#trackStartSeconds
        ) {
            throw new RangeError("El final del corte CUE debe ser posterior al inicio");
        }
        if (this.#trackStartSeconds > 0) {
            this.#audioElement.currentTime = this.#trackStartSeconds;
        }

        if (!isCueTrack && duration <= AudioAnalyzer.EVENT_ANALYSIS_MAX_DURATION_SECONDS) {
            void this.#analyzeSmallFile(path, abortController.signal, {
                startSeconds: this.#trackStartSeconds,
                endSeconds: this.#trackEndSeconds
            });
            return;
        }

        if (!abortController.signal.aborted) {
            void this.#analyzeFullTrackEvents(
                path,
                abortController.signal,
                this.#trackStartSeconds,
                this.#trackEndSeconds
            );
        }
    }

    async #analyzeSmallFile(path, signal, segment) {
        this.#intensityAnalysisStatus = "analyzing";
        try {
            const fileInfo = await stat(path);
            if (signal.aborted) {
                return;
            }
            if (fileInfo.size <= AudioAnalyzer.EVENT_ANALYSIS_MAX_FILE_BYTES) {
                const data = await readFile(path);
                if (!signal.aborted) {
                    this.#startEventAnalysis(data);
                }
                return;
            }
        } catch (error) {
            if (signal.aborted) {
                return;
            }
            console.warn("Event analysis could not read the file:", error);
        }

        if (!signal.aborted) {
            void this.#analyzeFullTrackEvents(
                path,
                signal,
                segment.startSeconds,
                segment.endSeconds
            );
        }
    }

    async #analyzeFullTrackEvents(path, signal, startSeconds, endSeconds) {
        this.#intensityAnalysisStatus = "analyzing";
        try {
            const result = await this.#bpmAnalyzer.analyzeTrackEvents(path, {
                startSeconds,
                endSeconds
            });
            if (signal.aborted || !result) {
                return;
            }
            this.#intensityCurve = result.intensityCurve;
            this.#events = result.events;
        } catch (error) {
            if (signal.aborted) {
                return;
            }
            this.#intensityAnalysisStatus = "error";
            console.warn("Full-track event analysis failed:", error);
        } finally {
            if (!signal.aborted && this.#intensityAnalysisStatus !== "error") {
                this.#intensityAnalysisStatus = "complete";
            }
        }
    }

    #waitForMetadata(signal) {
        if (this.#audioElement.readyState >= HTMLMediaElement.HAVE_METADATA) {
            return Promise.resolve();
        }

        return new Promise((resolve, reject) => {
            const cleanup = () => {
                this.#audioElement.removeEventListener("loadedmetadata", onLoaded);
                this.#audioElement.removeEventListener("error", onError);
                signal.removeEventListener("abort", onAbort);
            };
            const onLoaded = () => {
                cleanup();
                resolve();
            };
            const onError = () => {
                cleanup();
                reject(new Error("No se pudieron leer los metadatos del audio"));
            };
            const onAbort = () => {
                cleanup();
                resolve();
            };

            this.#audioElement.addEventListener("loadedmetadata", onLoaded, { once: true });
            this.#audioElement.addEventListener("error", onError, { once: true });
            signal.addEventListener("abort", onAbort, { once: true });
        });
    }

    /**
     * Inicia el análisis de eventos de una pista pequeña en un Web Worker.
     *
     * Delega el ciclo de vida del worker a BpmAnalyzer. El resultado se
     * aplica a los campos internos cuando el worker responde.
     *
     * @param {Uint8Array} data Bytes del archivo de audio.
     */
    #startEventAnalysis(data) {
        this.#intensityAnalysisStatus = "analyzing";
        this.#bpmAnalyzer.analyze(
            data,
            ({ intensityCurve, events }) => {
                if (Array.isArray(intensityCurve)) {
                    this.#intensityCurve = intensityCurve;
                }
                if (Array.isArray(events)) {
                    this.#events = events;
                }
                this.#intensityAnalysisStatus = "complete";
            },
            (err) => {
                this.#intensityAnalysisStatus = "error";
                console.warn("Event analysis failed:", err);
            }
        );
    }

    /** Termina el analizador de eventos si existe. */
    #terminateEventWorker() {
        if (this.#bpmAnalyzer) {
            this.#bpmAnalyzer.terminate();
        }
    }


    /**
     * Inicia o reanuda la reproducción del archivo cargado.
     *
     * Se devuelve la Promise de HTMLMediaElement.play() para que el llamador
     * pueda esperar el inicio o gestionar errores del navegador, por ejemplo
     * cuando el navegador bloquea la reproducción automática.
     *
     * @returns {Promise<void>} Promesa nativa de inicio de reproducción.
     */
    play() { return this.#audioElement.play(); }

    /**
     * Pausa el elemento de audio sin reiniciar su posición.
     * Para detenerlo y volver al comienzo se usa stop().
     */
    pause() { this.#audioElement.pause(); }

    /**
     * Reactiva el contexto de Web Audio si el sistema o el navegador lo
     * dejaron suspendido. Esto es independiente de iniciar la pista:
     * play() controla el elemento y este método el grafo de análisis/salida.
     * Si el contexto ya está activo, no realiza ninguna operación.
     *
     * @returns {Promise<void>}
     */
    async resume() {
        if (this.#audioContext && this.#audioContext.state === "suspended") {
            await this.#audioContext.resume();
        }
    }

    /**
     * Aplica un envolvente Attack/Release a una señal.
     *
     * Las subidas y bajadas no se procesan a la misma velocidad:
     *
     * - Attack: velocidad utilizada cuando la señal aumenta.
     * - Release: velocidad utilizada cuando la señal disminuye.
     *
     * Esto permite reaccionar rápidamente a transitorios (bombos,
     * cajas, golpes, etc.) sin que la señal caiga bruscamente entre
     * frames, produciendo un resultado mucho más estable para
     * animaciones, shaders y efectos visuales.
     *
     * @param {number} current  Valor actual de la envolvente.
     * @param {number} target   Nuevo valor medido.
     * @param {number} attack   Factor de subida (0..1).
     * @param {number} release  Factor de bajada (0..1).
     *
     * @returns {number} Valor actualizado de la envolvente.
     */
    #envelope(current, target, attack, release) {
        // Si la señal está subiendo, aplicar el factor de ataque
        // para acercarse rápidamente al nuevo valor.
        if (target > current) {
            return current + (target - current) * attack;
        }
        // Si la señal está bajando, aplicar el factor de liberación
        // para que la caída sea más suave y estable.
        return current + (target - current) * release;
    }


    /**
     * Lee una nueva muestra de audio y actualiza todos los valores públicos.
     *
     * Debe llamarse una vez por frame desde el bucle del visualizador. Primero
     * actualiza los buffers de frecuencia y forma de onda, luego suaviza el
     * volumen y las bandas musicales y, por separado, compara las bandas sin
     * suavizar con sus envolventes para encontrar transitorios.
     * No agenda el siguiente frame: el bucle visualizador debe invocarlo.
     */
    update() {
        // Permite que la actualización sea inocua si el analizador no existe.
        if (!this.#analyser) {
            return;
        }

        this.#readAudioFrame();
        this.#analyser.getByteTimeDomainData(this.#timeData);

        const volume = this.#computeVolume();
        const musicalBands = this.#readMusicalBands();
        const previousEnvelopes = this.#updateMusicalEnvelopes(musicalBands);

        this.#updateSmoothedLevels(volume, musicalBands);
        this.#updateTransientPeaks(musicalBands, previousEnvelopes);
    }

    /** Lee el espectro de frecuencia del frame actual. */
    #readAudioFrame() {
        this.#analyser.getByteFrequencyData(this.#fftData);
    }

    /** Obtiene las bandas musicales específicas usadas por los visualizadores. */
    #readMusicalBands() {
        return {
            kick: this.#averageBand(40, 100),
            snare: this.#averageBand(150, 300),
            voice: this.#averageBand(500, 3000),
            hihat: this.#averageBand(6000, 12000),
        };
    }

    /** Actualiza las envolventes attack/release y devuelve sus valores anteriores. */
    #updateMusicalEnvelopes({ kick, snare, voice, hihat }) {
        const previous = {
            kick: this.#kickEnv,
            snare: this.#snareEnv,
            voice: this.#voiceEnv,
            hihat: this.#hihatEnv,
        };

        this.#kickEnv = this.#envelope(this.#kickEnv, kick, 0.65, 0.04);
        this.#snareEnv = this.#envelope(this.#snareEnv, snare, 0.65, 0.04);
        this.#voiceEnv = this.#envelope(this.#voiceEnv, voice, 0.65, 0.04);
        this.#hihatEnv = this.#envelope(this.#hihatEnv, hihat, 0.65, 0.04);

        return previous;
    }

    /** Aplica el suavizado público al volumen y a las bandas musicales. */
    #updateSmoothedLevels(volume, { kick, snare, voice, hihat }) {
        const smoothing = AudioAnalyzer.SMOOTHING;

        this.#volume += (volume - this.#volume) * smoothing;

        this.#kick += (this.#kickEnv - this.#kick) * smoothing;
        this.#snare += (this.#snareEnv - this.#snare) * smoothing;
        this.#voice += (this.#voiceEnv - this.#voice) * smoothing;
        this.#hihat += (this.#hihatEnv - this.#hihat) * smoothing;
    }

    /**
     * Reinicia el estado de análisis de eventos.
     * Se llama al cargar o detener una pista para que la nueva pista no
     * herede el resultado de la anterior.
     */
    #resetEventState() {
        this.#intensityCurve = [];
        this.#events = [];
        this.#intensityAnalysisStatus = "idle";
    }

    /** Refresca los picos de transitorios de las bandas musicales. */
    #updateTransientPeaks(musicalBands, previousEnvelopes) {
        const musicalTransients = {
            kick: Math.max(0, musicalBands.kick - previousEnvelopes.kick),
            snare: Math.max(0, musicalBands.snare - previousEnvelopes.snare),
            voice: Math.max(0, musicalBands.voice - previousEnvelopes.voice),
            hihat: Math.max(0, musicalBands.hihat - previousEnvelopes.hihat),
        };

        this.#kickPeak = Math.max(musicalTransients.kick, this.#kickPeak * 0.90);
        this.#snarePeak = Math.max(musicalTransients.snare, this.#snarePeak * 0.90);
        this.#voicePeak = Math.max(musicalTransients.voice, this.#voicePeak * 0.90);
        this.#hihatPeak = Math.max(musicalTransients.hihat, this.#hihatPeak * 0.90);
    }

    /**
     * Convierte el exceso sobre el umbral en la amplitud del pulso.
     *
     * Una subida apenas superior al umbral empieza en 0.35; al crecer el
     * exceso, la intensidad sube linealmente hasta 1. El shader recibe así
     * una envolvente suave en lugar de un simple valor booleano.
     *
     * @param {Number} change Subida actual por encima de la referencia lenta.
     * @param {Number} threshold Umbral que debe superar esa subida.
     * @returns {Number} Intensidad limitada al intervalo 0-1.
     */
    #transientStrength(change, threshold) {
        return Math.min(1, 0.35 + (change - threshold) / (threshold * 2) * 0.65);
    }


    /**
     * Calcula el promedio de todos los bins del espectro.
     *
     * El resultado se normaliza al rango 0-1 a partir de los bytes de
     * getByteFrequencyData. Incluye todos los bins, no es una medición
     * calibrada en sonoridad ni un porcentaje de potencia acústica.
     * Si los bytes son todos cero, el resultado también es cero.
     */
    #computeVolume() {
        let total = 0;
        for (let i = 0; i < this.#fftData.length; i++) {
            total += this.#fftData[i];
        }

        return (total / this.#fftData.length / 255);
    }


    /**
     * Calcula el promedio normalizado de los bins entre dos frecuencias.
     *
     * La separación de bins se obtiene a partir de Nyquist (la mitad de la
     * frecuencia de muestreo) y del tamaño del buffer. El límite superior es
     * inclusivo. Se promedian los bytes y se dividen entre 255 para devolver
     * un valor entre 0 y 1 comparable entre bandas.
     * Los rangos solicitados deben corresponder a bins existentes en el
     * analizador; este método no limita índices fuera del buffer.
     *
     * @param {number} minFreq Frecuencia inferior en Hz.
     * @param {number} maxFreq Frecuencia superior en Hz.
     * @returns {number} Media de la banda normalizada.
     */
    #averageBand(minFreq, maxFreq) {
        const nyquist = this.#audioContext.sampleRate * 0.5;
        const minIndex = Math.floor(minFreq / nyquist * this.#fftData.length);
        const maxIndex = Math.floor(maxFreq / nyquist * this.#fftData.length);

        let total = 0;
        let count = 0;

        for (let i = minIndex; i <= maxIndex; i++) {
            total += this.#fftData[i];
            count++;
        }

        if (count === 0) {
            return 0;
        }

        return (total / count / 255);
    }




    /**
     * Libera los recursos del analizador y la URL del Blob.
     *
     * Pausa el elemento, revoca la URL temporal y cierra AudioContext. Después
     * de destruir la instancia, debe crearse otra para volver a usar el grafo.
     *
     * @returns {Promise<void>}
     */
    async destroy() {
        this.pause();

        this.#bpmAnalyzer.destroy();
        this.#loadAbortController?.abort();
        this.#loadAbortController = null;

        if (this.#audioContext) {
            await this.#audioContext.close();
        }
    }

    /**
     * Detiene la reproducción y devuelve la posición de la pista al inicio.
     * No descarga el origen ni libera la URL temporal, por lo que la pista
     * puede volver a reproducirse sin volver a leer el archivo.
     */
    stop() {
        if (!this.#audioElement) {
            return;
        }

        this.#loadAbortController?.abort();
        this.#loadAbortController = null;
        this.#audioElement.pause();
        this.#audioElement.currentTime = 0;
        this.#trackStartSeconds = 0;
        this.#trackEndSeconds = null;
        this.#terminateEventWorker();
        this.#resetEventState();
    }


    /**
     * Busca una posición de la pista, expresada en segundos.
     * La validez de la posición depende de los metadatos y del medio cargado;
     * el elemento HTMLAudioElement gestiona el ajuste/error correspondiente.
     *
     * @param {number} seconds Posición solicitada en segundos.
     */
    seek(seconds) {
        if (!this.#audioElement) {
            return;
        }
        this.#audioElement.currentTime = seconds;
    }

/**
     * Ajusta el volumen de salida y limita el valor al rango admitido.
     * El cambio afecta al elemento de audio, no a las muestras normalizadas
     * que ya se obtuvieron en buffers previos del analizador.
     *
     * @param {number} value Volumen solicitado; se limita a 0-1.
     */
    set volumeLevel(value) {
        this.#audioElement.volume = Math.min(1, Math.max(0, value));
    }


    /**
     * Posición relativa al inicio de la pista lógica, en segundos.
     */
    get currentTime() {
        return this.#audioElement
            ? Math.max(0, this.#audioElement.currentTime - this.#trackStartSeconds)
            : 0;
    }


    /**
     * Duración lógica de la pista, en segundos.
     */
    get duration() {
        if (!this.#audioElement || !Number.isFinite(this.#audioElement.duration)) {
            return 0;
        }
        const end = Number.isFinite(this.#trackEndSeconds)
            ? Math.min(this.#trackEndSeconds, this.#audioElement.duration)
            : this.#audioElement.duration;
        return Math.max(0, end - this.#trackStartSeconds);
    }


    /**
     * Volumen de salida del HTMLAudioElement, en el rango 0-1.
     */
    get volumeLevel() {
        return this.#audioElement.volume;
    }

    setEventDetectionOptions(options) {
        this.#bpmAnalyzer.setEventDetectionOptions(options);
    }

    /**
     * Aplica las ganancias guardadas al grafo. Cuando el equalizador está
     * desactivado, todos los filtros reciben 0 dB (planos).
     *
     * @private
     */
    #applyEqualizer() {
        const multiplier = this.#equalizerEnabled ? 1 : 0;
        for (let index = 0; index < this.#equalizerFilters.length; index++) {
            this.#equalizerFilters[index].gain.setTargetAtTime(
                this.#equalizerBands[index] * multiplier,
                this.#audioContext.currentTime,
                0.03
            );
        }
    }

    /**
     * Establece la ganancia de una banda y la aplica al grafo inmediatamente.
     *
     * @param {number} index Índice de banda (0-9).
     * @param {number} gainDb Ganancia en dB; se limita a [-12, +12].
     * @returns {number|null} Ganancia aplicada, o null si la banda no existe.
     */
    setEqualizerBand(index, gainDb) {
        if (!Number.isInteger(index) || index < 0 || index >= this.#equalizerFilters.length) {
            return null;
        }

        const value = Number(gainDb);
        if (!Number.isFinite(value)) {
            return null;
        }

        this.#equalizerBands[index] = Math.max(
            -AudioAnalyzer.EQUALIZER_MAX_GAIN_DB,
            Math.min(AudioAnalyzer.EQUALIZER_MAX_GAIN_DB, value)
        );
        this.#applyEqualizer();
        return this.#equalizerBands[index];
    }

    /**
     * Establece las ganancias de todas las bandas con un array de 10 valores.
     *
     * @param {number[]} gains Ganancias en dB; se limitan y rellenan con 0.
     * @returns {number[]} Lista normalizada de 10 ganancias.
     */
    setEqualizerBands(gains) {
        const source = Array.isArray(gains) ? gains : [];
        this.#equalizerBands = Array.from({ length: this.#equalizerFilters.length }, (_, index) => {
            const value = Number(source[index]);
            return Number.isFinite(value)
                ? Math.max(-AudioAnalyzer.EQUALIZER_MAX_GAIN_DB, Math.min(AudioAnalyzer.EQUALIZER_MAX_GAIN_DB, value))
                : 0;
        });
        this.#applyEqualizer();
        return [...this.#equalizerBands];
    }

    /**
     * Activa o desactiva el equalizador. Desactivado equivale a aplicar 0 dB.
     *
     * @param {boolean} enabled
     */
    setEqualizerEnabled(enabled) {
        this.#equalizerEnabled = Boolean(enabled);
        this.#applyEqualizer();
    }

    /** Indica si el equalizador está activo. */
    get equalizerEnabled() {
        return this.#equalizerEnabled;
    }

    /** Devuelve una copia de las ganancias actuales por banda (dB). */
    get equalizerBands() {
        return [...this.#equalizerBands];
    }

    /** Restablece todas las bandas a 0 dB conservando la activación. */
    resetEqualizer() {
        this.#equalizerBands = Array(this.#equalizerFilters.length).fill(0);
        this.#applyEqualizer();
        return [...this.#equalizerBands];
    }

    /**
     * Devuelve el número de bandas que soporta el equalizador.
     */
    get equalizerBandCount() {
        return this.#equalizerFilters.length;
    }

    /**
     * Indica si el elemento está reproduciendo en este momento.
     * Devuelve true si está reproduciendo y false si está pausado.
     */
    get isPlaying() {
        return (this.#audioElement && !this.#audioElement.paused);
    }    

    /**
     * Expone el HTMLAudioElement para que Player pueda consultar su estado y
     * conectar sus propios manejadores de eventos.
     */
    get audioElement()  { return this.#audioElement; }    
    get fftSize()       { return this.#fftSize; }    

    /** Promedio normalizado de todo el espectro de frecuencias. */
    get volume()                {        return this.#volume;    }

    //  Buffer de frecuencia actual. Se reutiliza cada frame para evitar
    //  reservar memoria; quien lo lea no debe conservarlo como una instantánea.
    get spectrum()              {        return this.#fftData;    }
    //  Buffer de forma de onda actual, también reutilizado cada frame.
    get waveform()              {        return this.#timeData;    }
    //  Estos gets solo se utilizan para el modo DEBUG
    get kick()                  { return this.#kick; }
    get snare()                 { return this.#snare; }
    get voice()                 { return this.#voice; }
    get hihat()                 { return this.#hihat; }
    //  Estos valores van de 0 a 1, y para que se vean bien en el DebugPanel los multiplico por 100
    get kickPeak()              { return this.#kickPeak * 100; }
    get snarePeak()             { return this.#snarePeak * 100; }
    get voicePeak()             { return this.#voicePeak * 100; }
    get hihatPeak()             { return this.#hihatPeak * 100; }

    /** Curva de intensidad de la pista, acumulada cada 100 ms. */
    get intensityCurve() {
        return this.#intensityCurve;
    }

    /** Estado del análisis de intensidad. */
    get intensityAnalysisStatus() {
        return this.#intensityAnalysisStatus;
    }

    /** Eventos estructurales destacados detectados durante el análisis. */
    get events() {
        return this.#events;
    }

    #getCurrentEventTiming() {
        const events = this.#events;
        if (events.length === 0) return null;

        const time = this.currentTime;
        if (time < events[0].time) return null;

        for (let i = 0; i < events.length; i++) {
            const start = events[i].time;
            const end = i + 1 < events.length
                ? events[i + 1].time
                : this.duration;
            if (time < end) return { start, end, time };
        }

        const start = events[events.length - 1].time;
        return { start, end: this.duration, time };
    }

    /** Duración en segundos del evento actual, o 0 antes del primero. */
    get eventDuration() {
        const timing = this.#getCurrentEventTiming();
        return timing
            ? Math.max(0, timing.end - timing.start)
            : 0;
    }

    /** Tiempo transcurrido en segundos del evento actual, limitado a su duración. */
    get eventTime() {
        const timing = this.#getCurrentEventTiming();
        if (!timing) return 0;

        const duration = Math.max(0, timing.end - timing.start);
        return Math.max(0, Math.min(duration, timing.time - timing.start));
    }

    /** Fase interpolada entre eventos, compartida con el uniform uEvent. */
    get eventPhase() {
        const events = this.#events;
        if (events.length === 0) return 0;

        const time = this.currentTime;
        if (time < events[0].time) return 0;

        for (let i = 0; i < events.length; i++) {
            const start = events[i].time;
            const end = i + 1 < events.length
                ? events[i + 1].time
                : this.duration;
            if (time < end) {
                if (end <= start) return i;
                const progress = (time - start) / (end - start);
                return i + Math.max(0, Math.min(1, progress));
            }
        }

        return events.length;
    }

    /** Puntuación normalizada del evento actual, o 0 antes del primero. */
    get eventScore() {
        const events = this.#events;
        if (events.length === 0) return 0;

        const time = this.currentTime;
        if (time < events[0].time) return 0;

        for (let i = 0; i < events.length; i++) {
            const end = i + 1 < events.length
                ? events[i + 1].time
                : this.duration;
            if (time < end) return events[i].score;
        }

        return events[events.length - 1].score;
    }
}

