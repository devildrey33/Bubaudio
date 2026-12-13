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
import { readFile } from "@tauri-apps/plugin-fs";
import BpmAnalyzer from "./BpmAnalyzer.js";

/**
 * Reproduce audio local y expone muestras para el visualizador.
 *
 * El audio se reproduce con un HTMLAudioElement y se conecta a un
 * AnalyserNode. En cada llamada a update() se refrescan el espectro y la
 * forma de onda, además de calcular niveles suavizados para graves, medios,
 * agudos y volumen. También genera pulsos breves cuando detecta una subida
 * relativa e inesperada en graves, medios o agudos.
 *
 * El BPM se calcula offline en un Web Worker (bpmWorker.js) al cargar la
 * pista, a través de BpmAnalyzer: decodifica el archivo, calcula la
 * envolvente de onset y aplica autocorrelación para estimar el intervalo
 * de beat. Los valores de BPM, confianza y fase se actualizan cuando el
 * worker responde.
 *
 * Los valores de nivel se normalizan entre 0 y 1, pero representan los bytes
 * del analizador Web Audio; no son porcentajes de potencia acústica.
 */
export default class AudioAnalyzer {

    // Límites inclusivos en Hz de las bandas usadas para medidores y pulsos.
    // Se convierten a índices de FFT usando la frecuencia de muestreo actual.
    static BASS_MIN = 20;
    static BASS_MAX = 250;
    // Medios
    static MID_MIN = 250;
    static MID_MAX = 4000;
    // Agudos
    static TREBLE_MIN = 4000;
    static TREBLE_MAX = 16000;

    // Frecuencias centrales de las 10 bandas de ecualización.
    static EQUALIZER_FREQUENCIES = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];

    // Rango admitido de ganancia por banda, en dB.
    static EQUALIZER_MAX_GAIN_DB = 12;

    // Peso de la muestra nueva al actualizar los niveles públicos. Corresponde
    // a un suavizado exponencial: valores mayores responden más rápido, pero
    // dejan pasar más variación entre frames.
    static SMOOTHING = 0.2;

    // El detector mantiene una referencia lenta del nivel habitual de cada banda.
    // Se actualiza una vez por frame; un valor bajo evita que esa referencia
    // siga rápidamente un transitorio y lo oculte.
    static TRANSIENT_BASELINE_SMOOTHING = 0.02;

    // Evita disparos causados por variaciones diminutas cuando la señal está baja.
    static TRANSIENT_MIN_DELTA = 0.025;

    // Además del mínimo anterior, exige que la subida tenga tamaño relativo
    // respecto al nivel habitual de la banda.
    static TRANSIENT_RELATIVE_THRESHOLD = 0.05; 
//    static TRANSIENT_RELATIVE_THRESHOLD = 0.25; 

    // El detector vuelve a quedar armado cuando la subida cae por debajo de
    // esta fracción del umbral. Esta histéresis evita repetir un pulso en cada frame.
    static TRANSIENT_REARM_RATIO = 0.25;
//    static TRANSIENT_REARM_RATIO = 0.5;

    // =========================================================================
    // BPM (análisis offline en Web Worker)
    // =========================================================================

    // Intervalo por defecto del beat (ms) cuando aún no se conoce el BPM.
    static DEFAULT_BEAT_INTERVAL_MS = 500;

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

    // =========================================================================
    // Historial FFT
    // =========================================================================

    // Nº de fotogramas guardados en el histórico
    #fftHistoryHeight = 256;

    // Buffer lineal:
    // x = frecuencia
    // y = tiempo
    #fftHistory;

    // Posición actual del ring buffer
    #fftHistoryWriteRow = 0;    

    #volume     = 0;
    // Niveles suavizados que consumen los medidores y los shaders.
    #bass       = 0;
    #mid        = 0;
    #treble     = 0;
    // Peaks con caída lenta
    #bassPeak   = 0;
    #midPeak    = 0;
    #treblePeak = 0;

    // Referencias lentas usadas para medir subidas, no el volumen absoluto.
    #bassBaseline   = 0;
    #midBaseline    = 0;
    #trebleBaseline = 0;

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

    // Espectro FFT del frame anterior (para calcular Spectral Flux)
    #previousSpectrum = null;
    // Cantidad de cambio entre espectros consecutivos
    #flux = 0.0;
    // Centro de gravedad espectral normalizado (0-1)
    #centroid = 0.0;    

    // =========================================================================
    // BPM (análisis offline en Web Worker)
    // =========================================================================
    // BPM estimado de la canción (0 = aún no calculado).
    #bpm = 0;
    // Duración media del beat en milisegundos.
    #beatInterval = AudioAnalyzer.DEFAULT_BEAT_INTERVAL_MS;
    // Confianza del pico de autocorrelación del último cálculo (0..1).
    #bpmConfidence = 0;
    // Resumen offline de intensidad y cambios musicales de la pista.
    #intensityCurve = [];
    #events = [];
    #intensityAnalysisStatus = "idle";
    // Analizador offline de BPM (Web Worker).
    #bpmAnalyzer = null;

    // URL temporal asociada al Blob del archivo actualmente cargado.
    #blobUrl = null;


    /**
     * Crea el grafo de reproducción y los buffers del analizador.
     *
     * La fuente se conecta al AnalyserNode y este a la salida de audio, de modo
     * que el análisis no interrumpe la reproducción. El tamaño determina la
     * resolución de frecuencia y temporal del análisis; debe cumplir los
     * valores permitidos por AnalyserNode.
     *
     * @param {number} fftSize Tamaño de la FFT; por defecto, 4096 muestras.
     */
    constructor(fftSize = 4096) {

        this.#fftSize = fftSize;

        this.#audioContext = new AudioContext();

        this.#bpmAnalyzer = new BpmAnalyzer(this.#audioContext);

        this.#audioElement = new Audio();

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

        this.#fftHistory = new Uint8Array(
            this.#fftData.length * this.#fftHistoryHeight
        );
    }


    /**
     * Carga un archivo local en el elemento de audio.
     *
     * Tauri lee los bytes del archivo y se crea un Blob URL temporal. Esto
     * evita depender de que el WebView pueda resolver directamente rutas
     * locales o UNC. La URL anterior se revoca antes de reemplazarla para
     * liberar sus recursos.
     *
     * La extensión se usa para asignar el MIME type que espera el navegador;
     * si no se reconoce (incluido mp3), se conserva audio/mpeg como valor
     * predeterminado. La asignación de src y la llamada a load() inician la
     * carga multimedia, pero no esperan a que los metadatos estén disponibles
     * ni comienzan la reproducción.
     *
     * @param {string} path Ruta del archivo de audio que Tauri puede leer.
     * @returns {Promise<void>} Se resuelve al leer el archivo y configurar la
     * URL del elemento; no espera el evento canplay.
     */
    async load(path) {

        // Detener la pista anterior antes de reemplazar su origen.
        this.stop();

        // Liberar el Blob anterior para evitar fugas
        // de memoria cuando cambiamos de canción.
        if (this.#blobUrl !== null) {
            URL.revokeObjectURL(this.#blobUrl);
            this.#blobUrl = null;
        }

        // readFile devuelve los bytes que se usarán como contenido del Blob.
        const data = await readFile(path);

        // Obtener la extensión sin distinguir mayúsculas y minúsculas.
        const extension = path.split(".").pop()?.toLowerCase();

        let mimeType = "audio/mpeg";
        switch (extension) {
            case "flac" : mimeType = "audio/flac";  break;
            case "ogg"  : mimeType = "audio/ogg";   break;
            case "opus" : mimeType = "audio/ogg";   break;
            case "wav"  : mimeType = "audio/wav";   break;
            case "m4a"  : mimeType = "audio/mp4";   break;
            case "aac"  : mimeType = "audio/aac";   break;
        }

        // El Blob URL permite que HTMLAudioElement cargue los bytes locales
        // como si fueran un recurso reproducible por el navegador.
        const blob = new Blob([data], { type : mimeType });
        this.#blobUrl = URL.createObjectURL(blob);
        this.#audioElement.src = this.#blobUrl;
        this.#audioElement.load();

        // Lanzar el análisis offline de BPM en un Web Worker.
        this.#startBpmAnalysis(data);
    }

    /**
     * Inicia el análisis offline de BPM en un Web Worker.
     *
     * Delega el ciclo de vida del worker a BpmAnalyzer. El resultado se
     * aplica a los campos internos cuando el worker responde.
     *
     * @param {Uint8Array} data Bytes del archivo de audio.
     */
    #startBpmAnalysis(data) {
        this.#intensityAnalysisStatus = "analyzing";
        this.#bpmAnalyzer.analyze(
            data,
            ({ bpm, confidence, interval, intensityCurve, events }) => {
                this.#bpm = bpm;
                this.#beatInterval = interval;
                this.#bpmConfidence = confidence;
                this.#intensityCurve = intensityCurve;
                this.#events = events;
                this.#intensityAnalysisStatus = "complete";
            },
            (err) => {
                this.#intensityAnalysisStatus = "error";
                console.warn("BPM analysis failed:", err);
            }
        );
    }

    /** Termina el analizador de BPM si existe. */
    #terminateBpmWorker() {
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
     * actualiza los buffers de frecuencia y forma de onda, luego suaviza los
     * niveles para su presentación y, por separado, compara las bandas sin
     * suavizar con una referencia lenta para encontrar transitorios.
     * No agenda el siguiente frame: el bucle visualizador debe invocarlo.
     */
    update() {
        // Permite que la actualización sea inocua si el analizador no existe.
        if (!this.#analyser) {
            return;
        }

        this.#readAudioFrame();
        this.#updateSpectralMetrics();
        this.#updateFftHistory();
        this.#analyser.getByteTimeDomainData(this.#timeData);

        const levels = this.#readAudioLevels();
        const musicalBands = this.#readMusicalBands();
        const previousEnvelopes = this.#updateMusicalEnvelopes(musicalBands);

        this.#updateSmoothedLevels(levels, musicalBands);
        this.#updateTransientPeaks(levels, musicalBands, previousEnvelopes);
    }

    /** Lee el espectro de frecuencia del frame actual. */
    #readAudioFrame() {
        this.#analyser.getByteFrequencyData(this.#fftData);
    }

    /** Actualiza las métricas globales calculadas a partir del espectro. */
    #updateSpectralMetrics() {
        const flux = this.#calculateFlux();
        this.#flux = this.#envelope(this.#flux, flux, 0.35, 0.08);

        const centroid = this.#calculateCentroid();

        this.#centroid = this.#envelope(this.#centroid, centroid, 0.15, 0.08);
    }

    /** Obtiene los niveles generales de graves, medios, agudos y volumen. */
    #readAudioLevels() {
        return {
            bass: this.#averageBand(AudioAnalyzer.BASS_MIN, AudioAnalyzer.BASS_MAX),
            mid: this.#averageBand(AudioAnalyzer.MID_MIN, AudioAnalyzer.MID_MAX),
            treble: this.#averageBand(AudioAnalyzer.TREBLE_MIN, AudioAnalyzer.TREBLE_MAX),
            volume: this.#computeVolume(),
        };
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

    /** Aplica el suavizado público a los niveles generales y musicales. */
    #updateSmoothedLevels({ bass, mid, treble, volume }, { kick, snare, voice, hihat }) {
        const smoothing = AudioAnalyzer.SMOOTHING;

        this.#bass += (bass - this.#bass) * smoothing;
        this.#mid += (mid - this.#mid) * smoothing;
        this.#treble += (treble - this.#treble) * smoothing;
        this.#volume += (volume - this.#volume) * smoothing;

        this.#initializeBaselinesIfNeeded({ bass, mid, treble });

        this.#kick += (this.#kickEnv - this.#kick) * smoothing;
        this.#snare += (this.#snareEnv - this.#snare) * smoothing;
        this.#voice += (this.#voiceEnv - this.#voice) * smoothing;
        this.#hihat += (this.#hihatEnv - this.#hihat) * smoothing;
    }

    /** Inicializa las referencias transitorias con el primer frame disponible. */
    #initializeBaselinesIfNeeded({ bass, mid, treble }) {
        if (this.#bassBaseline === 0 && this.#midBaseline === 0 && this.#trebleBaseline === 0) {
            this.#bassBaseline = bass;
            this.#midBaseline = mid;
            this.#trebleBaseline = treble;
        }
    }

    /**
     * Reinicia el estado de BPM.
     * Se llama al cargar o detener una pista para que la nueva pista no
     * herede el BPM de la anterior.
     */
    #resetBpmState() {
        this.#bpm = 0;
        this.#beatInterval = AudioAnalyzer.DEFAULT_BEAT_INTERVAL_MS;
        this.#bpmConfidence = 0;
        this.#intensityCurve = [];
        this.#events = [];
        this.#intensityAnalysisStatus = "idle";
    }

    /** Calcula cambios de bandas, actualiza baselines y refresca todos los picos. */
    #updateTransientPeaks(levels, musicalBands, previousEnvelopes) {
        const peakValues = this.#calculateBandPeakValues(levels);
        this.#updateBaselines(levels);

        const musicalTransients = {
            kick: Math.max(0, musicalBands.kick - previousEnvelopes.kick),
            snare: Math.max(0, musicalBands.snare - previousEnvelopes.snare),
            voice: Math.max(0, musicalBands.voice - previousEnvelopes.voice),
            hihat: Math.max(0, musicalBands.hihat - previousEnvelopes.hihat),
        };

        this.#bassPeak = Math.max(peakValues.bass, this.#bassPeak * 0.90);
        this.#midPeak = Math.max(peakValues.mid, this.#midPeak * 0.90);
        this.#treblePeak = Math.max(peakValues.treble, this.#treblePeak * 0.90);
        this.#kickPeak = Math.max(musicalTransients.kick, this.#kickPeak * 0.90);
        this.#snarePeak = Math.max(musicalTransients.snare, this.#snarePeak * 0.90);
        this.#voicePeak = Math.max(musicalTransients.voice, this.#voicePeak * 0.90);
        this.#hihatPeak = Math.max(musicalTransients.hihat, this.#hihatPeak * 0.90);
    }

    /** Calcula la intensidad normalizada de los picos de bandas generales. */
    #calculateBandPeakValues({ bass, mid, treble }) {
        const changes = {
            bass: Math.max(0, bass - this.#bassBaseline),
            mid: Math.max(0, mid - this.#midBaseline),
            treble: Math.max(0, treble - this.#trebleBaseline),
        };

        return {
            bass: this.#peakValue(changes.bass, this.#bassBaseline),
            mid: this.#peakValue(changes.mid, this.#midBaseline),
            treble: this.#peakValue(changes.treble, this.#trebleBaseline),
        };
    }

    /** Convierte el cambio de una banda en un pico relativo limitado a 0..1. */
    #peakValue(change, baseline) {
        const threshold = Math.max(
            AudioAnalyzer.TRANSIENT_MIN_DELTA,
            baseline * AudioAnalyzer.TRANSIENT_RELATIVE_THRESHOLD
        );
        const peakSignal = Math.max(0, change - threshold);
        return Math.min(1, peakSignal / threshold);
    }

    /** Hace avanzar lentamente las referencias usadas por el detector transitorio. */
    #updateBaselines({ bass, mid, treble }) {
        const smoothing = AudioAnalyzer.TRANSIENT_BASELINE_SMOOTHING;
        this.#bassBaseline += (bass - this.#bassBaseline) * smoothing;
        this.#midBaseline += (mid - this.#midBaseline) * smoothing;
        this.#trebleBaseline += (treble - this.#trebleBaseline) * smoothing;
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

        this.#terminateBpmWorker();

        if (this.#blobUrl !== null) {
            URL.revokeObjectURL(
                this.#blobUrl
            );
            this.#blobUrl = null;
        }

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

        this.#audioElement.pause();
        this.#audioElement.currentTime = 0;
        this.#terminateBpmWorker();
        this.#resetBpmState();
    }


    /**
     * Calcula el centro de gravedad espectral.
     *
     * 0.0 = sonido grave
     * 1.0 = sonido agudo
     */
    #calculateCentroid() {
        let weightedSum = 0.0;
        let totalEnergy = 0.0;

        const bins = this.#fftData.length;

        for (let i = 0; i < bins; i++) {
            const magnitude = this.#fftData[i];

            weightedSum += i * magnitude;
            totalEnergy += magnitude;
        }

        if (totalEnergy <= 0.0) {
            return 0.0;
        }

        return (weightedSum / totalEnergy) / bins;
    }   
    
    
    /**
     * Calcula cuánto ha cambiado el espectro respecto al frame anterior.
     * Valores altos indican nuevos sonidos, golpes o transitorios.
     *
     * 0.0 = sonido estable
     * 1.0 = gran cambio espectral
     */
    #calculateFlux() {
        if (!this.#previousSpectrum) {
            this.#previousSpectrum = new Uint8Array(this.#fftData);
            return 0.0;
        }

        let flux = 0.0;

        for (let i = 0; i < this.#fftData.length; i++) {
            const diff = this.#fftData[i] - this.#previousSpectrum[i];

            // Solo consideramos cambios positivos
            if (diff > 0) {
                flux += diff;
            }

            this.#previousSpectrum[i] = this.#fftData[i];
        }

        // Normalizar aproximadamente a 0-1
        return Math.min(flux / (this.#fftData.length * 255.0), 1.0);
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
    
    #updateFftHistory() {
        const width = this.#fftData.length;
        const offset = this.#fftHistoryWriteRow * width;
        this.#fftHistory.set(this.#fftData, offset);
        this.#fftHistoryWriteRow = (this.#fftHistoryWriteRow + 1) % this.#fftHistoryHeight;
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
     * Posición actual del elemento de audio, en segundos.
     */
    get currentTime() {
        return this.#audioElement ? this.#audioElement.currentTime : 0;
    }


    /**
     * Duración total de la pista, en segundos.
     */
    get duration() {
        return this.#audioElement ? this.#audioElement.duration || 0 : 0;
    }


    /**
     * Volumen de salida del HTMLAudioElement, en el rango 0-1.
     */
    get volumeLevel() {
        return this.#audioElement.volume;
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

    get fftHistory()            { return this.#fftHistory; }
    get fftHistoryWriteRow()    { return this.#fftHistoryWriteRow; }
    get fftHistoryWidth()       { return this.#fftData.length;}
    get fftHistoryHeight()      { return this.#fftHistoryHeight;}    
    /** Nivel suavizado de graves, normalizado de 0 a 1. */
    get bass()                  {       return this.#bass;    }
    /** Nivel suavizado de medios, normalizado de 0 a 1. */
    get mid()                   {        return this.#mid;    }
    /** Nivel suavizado de agudos, normalizado de 0 a 1. */
    get treble()                {        return this.#treble;    }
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

    get flux()                  { return this.#flux * 100; }
    get centroid()              { return this.#centroid; }
    //  Máximo reciente detectado en graves.
    //  Desciende progresivamente cuando no aparecen nuevos picos.
    get bassPeak()              { return this.#bassPeak; }
    //  Máximo reciente detectado en medios.
    //  Desciende progresivamente cuando no aparecen nuevos picos.
    get midPeak()               { return this.#midPeak; }
    //  Máximo reciente detectado en agudos.
    //  Desciende progresivamente cuando no aparecen nuevos picos.
    get treblePeak()            { return this.#treblePeak; }

    /**
     * BPM estimados de la canción.
     */
    get bpm() {
        return this.#bpm;
    }

    /**
     * Confianza del pico de autocorrelación del último cálculo de BPM (0..1).
     * Valores altos indican un BPM estable; valores bajos indican que la
     * estimación es incierta.
     */
    get beatConfidence() {
        return this.#bpmConfidence;
    }

    /** Curva offline de intensidad normalizada, muestreada cada 100 ms. */
    get intensityCurve() {
        return this.#intensityCurve;
    }

    /** Estado del análisis offline de intensidad. */
    get intensityAnalysisStatus() {
        return this.#intensityAnalysisStatus;
    }

    /** Eventos estructurales destacados detectados durante el análisis. */
    get events() {
        return this.#events;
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

    /**
     * Fase actual del beat.
     *
     * 0.0 = beat recién detectado
     * 1.0 = próximo beat esperado
     *
     * Se deriva de la posición del elemento de audio y del intervalo de
     * beat estimado offline; no depende de detección en tiempo real.
     */
    get beatPhase() {
        if (this.#beatInterval <= 0 || this.#bpm <= 0 || !this.#audioElement) {
            return 0;
        }
        const intervalSec = this.#beatInterval / 1000;
        return (this.#audioElement.currentTime / intervalSec) % 1;
    }
}

