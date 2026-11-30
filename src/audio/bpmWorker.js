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
 * Web Worker que estima el BPM de un archivo de audio.
 *
 * Recibe los datos PCM mono (Float32Array) y la frecuencia de muestreo,
 * calcula una envolvente de onset (bombo + spectral flux) y aplica
 * autocorrelación para encontrar el intervalo de beat. También calcula
 * un chromagram y lo correlaciona con los perfiles de Krumhansl-Schmuckler
 * para estimar la tonalidad. Devuelve { bpm, confidence, interval, key,
 * mode, keyConfidence } al hilo principal.
 *
 * No usa APIs de audio: la decodificación se hace en el hilo principal
 * (AudioContext.decodeAudioData), porque OfflineAudioContext no está
 * disponible en todos los entornos de worker.
 */

const FFT_SIZE = 1024;
const HOP = 256;
const MIN_LAG_MS = 300;   // 200 BPM
const MAX_LAG_MS = 1000;  // 60 BPM
const KICK_MIN_HZ = 40;
const KICK_MAX_HZ = 100;
const ONSET_KICK_WEIGHT = 0.7;
const ONSET_FLUX_WEIGHT = 0.3;
const OCTAVE_RATIO = 0.7;

// Rango de frecuencias usado para el chromagram. Las frecuencias bajas
// (bombo, bajo) dominan las magnitudes y sesgan la tonalidad, así que se
// excluyen. Las frecuencias muy altas aportan poco.
const CHROMA_MIN_HZ = 100;
const CHROMA_MAX_HZ = 5000;

// Nombres de las 12 clases de altura (C, C#, D, ...).
const PITCH_CLASS_NAMES = [
    "C", "C#", "D", "D#", "E", "F",
    "F#", "G", "G#", "A", "A#", "B",
];

// Perfiles de Krumhansl-Schmuckler (mayor y menor).
const MAJOR_PROFILE = [
    6.35, 2.23, 3.48, 2.33, 4.38, 4.09,
    2.52, 5.19, 2.39, 3.66, 2.29, 2.88,
];
const MINOR_PROFILE = [
    6.33, 2.68, 3.52, 5.38, 2.60, 3.53,
    2.54, 4.75, 3.98, 2.69, 3.34, 3.17,
];

self.onmessage = async (event) => {
    const { type, samples, sampleRate } = event.data;
    if (type !== "analyze") return;

    try {
        const result = analyze(samples, sampleRate);
        self.postMessage({ type: "bpm", ...result });
    } catch (err) {
        self.postMessage({
            type: "error",
            message: String(err && err.message ? err.message : err),
        });
    }
};

function analyze(mono, sampleRate) {
    const length = mono.length;

    const frameCount = Math.floor((length - FFT_SIZE) / HOP) + 1;
    if (frameCount < 8) {
        return { bpm: 0, confidence: 0, interval: 500, key: null, mode: null, keyConfidence: 0 };
    }

    const binHz = sampleRate / FFT_SIZE;
    const kickMinBin = Math.floor(KICK_MIN_HZ / binHz);
    const kickMaxBin = Math.floor(KICK_MAX_HZ / binHz);

    const re = new Float32Array(FFT_SIZE);
    const im = new Float32Array(FFT_SIZE);
    const prevMag = new Float32Array(FFT_SIZE / 2);

    const kickEnv = new Float32Array(frameCount);
    const flux = new Float32Array(frameCount);
    const chroma = new Float32Array(12);

    for (let f = 0; f < frameCount; f++) {
        const start = f * HOP;

        // Ventana Hann.
        for (let i = 0; i < FFT_SIZE; i++) {
            const w = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (FFT_SIZE - 1)));
            re[i] = mono[start + i] * w;
            im[i] = 0;
        }

        fft(re, im);

        let kickSum = 0;
        let fluxSum = 0;
        const frameChroma = new Float32Array(12);
        for (let i = 0; i < FFT_SIZE / 2; i++) {
            const mag = Math.sqrt(re[i] * re[i] + im[i] * im[i]);
            if (i >= kickMinBin && i <= kickMaxBin) {
                kickSum += mag;
            }
            if (f > 0) {
                const diff = mag - prevMag[i];
                if (diff > 0) fluxSum += diff;
            }
            prevMag[i] = mag;

            // Chromagram: proyectar la magnitud logarítmica sobre la clase
            // de altura. Solo bins en el rango útil para evitar que el bombo
            // y el bajo dominen la estimación. La magnitud se distribuye
            // linealmente entre las dos clases de altura más cercanas para
            // evitar el sesgo del redondeo (la ventana Hann dispersa la
            // energía entre bins).
            const freq = i * binHz;
            if (freq >= CHROMA_MIN_HZ && freq <= CHROMA_MAX_HZ) {
                const midi = 69 + 12 * Math.log2(freq / 440);
                const floorMidi = Math.floor(midi);
                const frac = midi - floorMidi;
                const pcLow = ((floorMidi % 12) + 12) % 12;
                const pcHigh = ((floorMidi + 1) % 12 + 12) % 12;
                const logMag = Math.log(mag + 1);
                frameChroma[pcLow] += logMag * (1 - frac);
                frameChroma[pcHigh] += logMag * frac;
            }
        }

        // Normalizar el chromagram del frame para que cada frame contribuya
        // por igual (independiente de la energía del frame).
        let frameMax = 0;
        for (let i = 0; i < 12; i++) {
            if (frameChroma[i] > frameMax) frameMax = frameChroma[i];
        }
        if (frameMax > 0) {
            for (let i = 0; i < 12; i++) {
                chroma[i] += frameChroma[i] / frameMax;
            }
        }

        kickEnv[f] = kickSum / (kickMaxBin - kickMinBin + 1);
        flux[f] = fluxSum;
    }

    // Promediar el chromagram sobre los frames.
    for (let i = 0; i < 12; i++) {
        chroma[i] /= frameCount;
    }

    // Normalizar ambas señales a 0..1.
    normalize(kickEnv);
    normalize(flux);

    // Tonalidad: chromagram + correlación con perfiles Krumhansl-Schmuckler.
    console.log(
        "C ", chroma[0].toFixed(3),
        "C#", chroma[1].toFixed(3),
        "D ", chroma[2].toFixed(3),
        "D#", chroma[3].toFixed(3),
        "E ", chroma[4].toFixed(3),
        "F ", chroma[5].toFixed(3),
        "F#", chroma[6].toFixed(3),
        "G ", chroma[7].toFixed(3),
        "G#", chroma[8].toFixed(3),
        "A ", chroma[9].toFixed(3),
        "A#", chroma[10].toFixed(3),
        "B ", chroma[11].toFixed(3)
    );
    const keyResult = detectKey(chroma);

    // Envolvente de onset con attack/release.
    const envelope = new Float32Array(frameCount);
    let env = 0;
    for (let i = 0; i < frameCount; i++) {
        const target =
            kickEnv[i] * ONSET_KICK_WEIGHT + flux[i] * ONSET_FLUX_WEIGHT;
        env = target > env
            ? env + (target - env) * 0.65
            : env + (target - env) * 0.04;
        envelope[i] = env;
    }

    // Autocorrelación.
    const hopMs = (HOP / sampleRate) * 1000;
    const minLag = Math.round(MIN_LAG_MS / hopMs);
    const maxLag = Math.round(MAX_LAG_MS / hopMs);

    let mean = 0;
    for (let i = 0; i < frameCount; i++) mean += envelope[i];
    mean /= frameCount;
    for (let i = 0; i < frameCount; i++) envelope[i] -= mean;

    const corr = new Float32Array(maxLag + 1);
    let bestLag = 0;
    let bestCorr = 0;
    for (let lag = minLag; lag <= maxLag; lag++) {
        let sum = 0;
        for (let i = 0; i < frameCount - lag; i++) {
            sum += envelope[i] * envelope[i + lag];
        }
        corr[lag] = sum;
        if (sum > bestCorr) {
            bestCorr = sum;
            bestLag = lag;
        }
    }

    if (bestLag === 0 || bestCorr <= 0) {
        return { bpm: 0, confidence: 0, interval: 500, ...keyResult };
    }

    // Corrección de octava: si el pico a la mitad o al doble del lag es
    // comparable, el intervalo real es la mitad o el doble.
    let interval = bestLag * hopMs;
    const halfLag = Math.round(bestLag / 2);
    const doubleLag = Math.round(bestLag * 2);
    if (halfLag >= minLag && corr[halfLag] >= bestCorr * OCTAVE_RATIO) {
        interval = halfLag * hopMs;
    } else if (doubleLag <= maxLag && corr[doubleLag] >= bestCorr * OCTAVE_RATIO) {
        interval = doubleLag * hopMs;
    }

    // Confianza: pico relativo al promedio de la autocorrelación.
    let totalCorr = 0;
    for (let lag = minLag; lag <= maxLag; lag++) totalCorr += corr[lag];
    const meanCorr = totalCorr / (maxLag - minLag + 1);
    const confidence = Math.max(
        0,
        Math.min(1, (bestCorr - meanCorr) / (bestCorr + meanCorr + 1e-9))
    );

    const bpm = 60000 / interval;

    return { bpm, confidence, interval, ...keyResult };
}

/**
 * Detecta la tonalidad a partir del chromagram.
 *
 * Correlaciona el chromagram con los perfiles de Krumhansl-Schmuckler
 * (mayor y menor) en las 12 transposiciones y devuelve la combinación
 * con la correlación de Pearson más alta.
 *
 * @param {Float32Array} chroma Chromagram acumulado (12 clases de altura).
 * @returns {{ key: string, mode: string, keyConfidence: number }}
 */
function detectKey(chroma) {
    // Normalizar el chromagram a 0..1.
    let max = 0;
    for (let i = 0; i < 12; i++) {
        if (chroma[i] > max) max = chroma[i];
    }
    if (max <= 0) {
        return { key: null, mode: null, keyConfidence: 0 };
    }
    const normalized = new Float32Array(12);
    for (let i = 0; i < 12; i++) normalized[i] = chroma[i] / max;

    let bestCorr = -Infinity;
    let bestKey = 0;
    let bestMode = "major";

    for (let mode = 0; mode < 2; mode++) {
        const profile = mode === 0 ? MAJOR_PROFILE : MINOR_PROFILE;
        for (let k = 0; k < 12; k++) {
            const corr = pearson(normalized, profile, k);
            if (corr > bestCorr) {
                bestCorr = corr;
                bestKey = k;
                bestMode = mode === 0 ? "major" : "minor";
            }
        }
    }

    // Confianza: correlación de Pearson del mejor candidato, acotada a 0..1.
    const keyConfidence = Math.max(0, Math.min(1, bestCorr));

    return {
        key: PITCH_CLASS_NAMES[bestKey],
        mode: bestMode,
        keyConfidence,
    };
}

/**
 * Correlación de Pearson entre el chromagram y un perfil transpuesto.
 *
 * El perfil está centrado en la clase de altura 0 (tónica); la transposición
 * k significa que la tónica real es la clase de altura k, es decir,
 * profile[i] corresponde a chroma[(i + k) % 12].
 */
function pearson(chroma, profile, k) {
    let sumX = 0;
    let sumY = 0;
    for (let i = 0; i < 12; i++) {
        sumX += chroma[(i + k) % 12];
        sumY += profile[i];
    }
    const meanX = sumX / 12;
    const meanY = sumY / 12;

    let num = 0;
    let denX = 0;
    let denY = 0;
    for (let i = 0; i < 12; i++) {
        const x = chroma[(i + k) % 12] - meanX;
        const y = profile[i] - meanY;
        num += x * y;
        denX += x * x;
        denY += y * y;
    }

    const den = Math.sqrt(denX * denY);
    return den > 0 ? num / den : 0;
}

function normalize(arr) {
    let max = 0;
    for (let i = 0; i < arr.length; i++) {
        if (arr[i] > max) max = arr[i];
    }
    if (max <= 0) return arr;
    for (let i = 0; i < arr.length; i++) arr[i] /= max;
    return arr;
}

/**
 * FFT iterativa radix-2 (in-place). re e im deben tener longitud potencia de 2.
 */
function fft(re, im) {
    const n = re.length;

    // Bit-reversal.
    for (let i = 0; i < n; i++) {
        let j = 0;
        for (let k = 0; k < Math.log2(n); k++) {
            j = (j << 1) | ((i >> k) & 1);
        }
        if (i < j) {
            const tmpRe = re[i]; re[i] = re[j]; re[j] = tmpRe;
            const tmpIm = im[i]; im[i] = im[j]; im[j] = tmpIm;
        }
    }

    for (let len = 2; len <= n; len *= 2) {
        const ang = (-2 * Math.PI) / len;
        const wRe = Math.cos(ang);
        const wIm = Math.sin(ang);
        for (let i = 0; i < n; i += len) {
            let curRe = 1;
            let curIm = 0;
            for (let j = 0; j < len / 2; j++) {
                const uRe = re[i + j];
                const uIm = im[i + j];
                const vRe = re[i + j + len / 2] * curRe - im[i + j + len / 2] * curIm;
                const vIm = re[i + j + len / 2] * curIm + im[i + j + len / 2] * curRe;
                re[i + j] = uRe + vRe;
                im[i + j] = uIm + vIm;
                re[i + j + len / 2] = uRe - vRe;
                im[i + j + len / 2] = uIm - vIm;
                const newCurRe = curRe * wRe - curIm * wIm;
                curIm = curRe * wIm + curIm * wRe;
                curRe = newCurRe;
            }
        }
    }
}
