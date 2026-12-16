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
 * Web Worker que estima el BPM, calcula eventos desde rasgos completos o
 * analiza una envolvente en vivo.
 *
 * Recibe los datos PCM mono (Float32Array) y la frecuencia de muestreo,
 * calcula una envolvente de onset (bombo + spectral flux) y aplica
 * autocorrelación para encontrar el intervalo de beat. También resume la
 * intensidad cada 100 ms y detecta cambios estructurales destacados.
 *
 * El audio largo llega como rasgos ya reducidos; el worker no retiene su PCM.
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
const EVENT_CURVE_SAMPLE_RATE = 10;
const DEFAULT_EVENT_DETECTION_OPTIONS = {
    minimumSeparationSeconds: 3.5,
    maximumEvents: 32,
    sensitivity: 50
};

if (typeof self !== "undefined") self.onmessage = async (event) => {
    const {
        type,
        samples,
        sampleRate,
        requestId,
        intensityCurve,
        fluxByPoint,
        startSeconds,
        endSeconds,
        eventDetectionOptions
    } = event.data;
    if (type === "events") {
        try {
            self.postMessage({
                type: "events",
                requestId,
                ...analyzeEventsFromFeatures(
                    intensityCurve,
                    fluxByPoint,
                    startSeconds,
                    endSeconds,
                    eventDetectionOptions
                )
            });
        } catch (err) {
            self.postMessage({
                type: "error",
                requestId,
                message: String(err && err.message ? err.message : err),
            });
        }
        return;
    }

    if (type === "envelope") {
        try {
            self.postMessage({
                type: "bpm-update",
                ...analyzeEnvelope(samples, sampleRate)
            });
        } catch (err) {
            self.postMessage({
                type: "error",
                message: String(err && err.message ? err.message : err),
            });
        }
        return;
    }

    if (type !== "analyze") return;

    try {
        const result = analyze(samples, sampleRate, eventDetectionOptions);
        self.postMessage({ type: "bpm", ...result });
    } catch (err) {
        self.postMessage({
            type: "error",
            message: String(err && err.message ? err.message : err),
        });
    }
};

function analyzeEnvelope(samples, sampleRate) {
    if (!(samples instanceof Float32Array) || !Number.isFinite(sampleRate) || sampleRate <= 0) {
        throw new TypeError("La envolvente o su frecuencia de muestreo no son válidas");
    }

    const frameCount = samples.length;
    if (frameCount < sampleRate * 8) {
        return { bpm: 0, confidence: 0, interval: 500 };
    }

    const envelope = new Float32Array(samples);
    let smoothed = 0;
    for (let i = 0; i < frameCount; i++) {
        const target = Math.max(0, envelope[i]);
        smoothed = target > smoothed
            ? smoothed + (target - smoothed) * 0.65
            : smoothed + (target - smoothed) * 0.08;
        envelope[i] = smoothed;
    }

    let mean = 0;
    for (let i = 0; i < frameCount; i++) mean += envelope[i];
    mean /= frameCount;
    for (let i = 0; i < frameCount; i++) envelope[i] -= mean;

    const minLag = Math.max(1, Math.round(sampleRate * MIN_LAG_MS / 1000));
    const maxLag = Math.min(
        frameCount - 1,
        Math.round(sampleRate * MAX_LAG_MS / 1000)
    );
    const correlations = new Float32Array(maxLag + 1);
    let bestLag = 0;
    let bestCorrelation = 0;

    for (let lag = minLag; lag <= maxLag; lag++) {
        let sum = 0;
        for (let i = 0; i < frameCount - lag; i++) {
            sum += envelope[i] * envelope[i + lag];
        }
        correlations[lag] = sum;
        if (sum > bestCorrelation) {
            bestCorrelation = sum;
            bestLag = lag;
        }
    }

    if (!bestLag || bestCorrelation <= 0) {
        return { bpm: 0, confidence: 0, interval: 500 };
    }

    let interval = bestLag * 1000 / sampleRate;
    const halfLag = Math.round(bestLag / 2);
    const doubleLag = bestLag * 2;
    if (halfLag >= minLag && correlations[halfLag] >= bestCorrelation * OCTAVE_RATIO) {
        interval = halfLag * 1000 / sampleRate;
    } else if (doubleLag <= maxLag && correlations[doubleLag] >= bestCorrelation * OCTAVE_RATIO) {
        interval = doubleLag * 1000 / sampleRate;
    }

    let totalCorrelation = 0;
    for (let lag = minLag; lag <= maxLag; lag++) {
        totalCorrelation += correlations[lag];
    }
    const meanCorrelation = totalCorrelation / (maxLag - minLag + 1);
    const confidence = Math.max(
        0,
        Math.min(
            1,
            (bestCorrelation - meanCorrelation) /
                (bestCorrelation + meanCorrelation + 1e-9)
        )
    );

    return {
        bpm: 60000 / interval,
        confidence,
        interval
    };
}

export { analyzeEnvelope, analyzeEventsFromFeatures };

function analyze(mono, sampleRate, eventDetectionOptions) {
    const length = mono.length;
    const intensityCurve = buildIntensityCurve(mono, sampleRate);

    const frameCount = Math.floor((length - FFT_SIZE) / HOP) + 1;
    if (frameCount < 8) {
        return {
            bpm: 0,
            confidence: 0,
            interval: 500,
            intensityCurve,
            events: [],
        };
    }

    const binHz = sampleRate / FFT_SIZE;
    const kickMinBin = Math.floor(KICK_MIN_HZ / binHz);
    const kickMaxBin = Math.floor(KICK_MAX_HZ / binHz);

    const re = new Float32Array(FFT_SIZE);
    const im = new Float32Array(FFT_SIZE);
    const prevMag = new Float32Array(FFT_SIZE / 2);

    const kickEnv = new Float32Array(frameCount);
    const flux = new Float32Array(frameCount);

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
        }

        kickEnv[f] = kickSum / (kickMaxBin - kickMinBin + 1);
        flux[f] = fluxSum;
    }

    // Normalizar ambas señales a 0..1.
    normalize(kickEnv);
    normalize(flux);
    const fluxByPoint = aggregateFlux(flux, intensityCurve.length, sampleRate);
    const events = detectEvents(
        intensityCurve,
        fluxByPoint,
        eventDetectionOptions
    );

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
        return {
            bpm: 0,
            confidence: 0,
            interval: 500,
            intensityCurve,
            events,
        };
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

    return { bpm, confidence, interval, intensityCurve, events };
}

function buildIntensityCurve(samples, sampleRate) {
    const intervalSeconds = 0.1;
    const samplesPerInterval = Math.max(1, Math.round(sampleRate * intervalSeconds));
    const curve = [];
    let maxRms = 0;

    for (let start = 0; start < samples.length; start += samplesPerInterval) {
        const end = Math.min(start + samplesPerInterval, samples.length);
        let sumSquares = 0;
        for (let i = start; i < end; i++) {
            sumSquares += samples[i] * samples[i];
        }
        const rms = Math.sqrt(sumSquares / (end - start));
        curve.push({ time: start / sampleRate, intensity: rms });
        if (rms > maxRms) maxRms = rms;
    }

    if (maxRms > 0) {
        for (const point of curve) {
            point.intensity = Math.min(1, point.intensity / maxRms);
        }
    }

    return curve;
}

function aggregateFlux(flux, pointCount, sampleRate) {
    const fluxByPoint = new Float32Array(pointCount);
    const framesPerInterval = (sampleRate * 0.1) / HOP;

    for (let frame = 0; frame < flux.length; frame++) {
        const point = Math.min(
            pointCount - 1,
            Math.floor(frame / framesPerInterval)
        );
        if (flux[frame] > fluxByPoint[point]) {
            fluxByPoint[point] = flux[frame];
        }
    }

    return fluxByPoint;
}

function detectEvents(curve, fluxByPoint, eventDetectionOptions) {
    const events = [];
    const windowSize = 10;
    const localPeakRadius = 3;
    const options = normalizeEventDetectionOptions(eventDetectionOptions);
    const minimumSeparation = Math.ceil(
        options.minimumSeparationSeconds * EVENT_CURVE_SAMPLE_RATE
    );
    const scores = new Float32Array(curve.length);

    for (let i = windowSize; i < curve.length - windowSize; i++) {
        let before = 0;
        let after = 0;
        for (let offset = 1; offset <= windowSize; offset++) {
            before += curve[i - offset].intensity;
            after += curve[i + offset].intensity;
        }
        const energyChange = Math.abs(after - before) / windowSize;
        const surroundingIntensity = (before + after) / (windowSize * 2);
        const peakProminence = Math.max(
            0,
            curve[i].intensity - surroundingIntensity
        );
        const fluxScore = fluxByPoint[i] * 0.35;
        const transitionScore = Math.min(1, energyChange * 4) * 0.65;
        const peakScore = Math.min(1, peakProminence * 3) * 0.65;
        scores[i] = Math.max(transitionScore, peakScore) + fluxScore;
    }

    let maxScore = 0;
    for (const score of scores) {
        if (score > maxScore) maxScore = score;
    }
    if (maxScore === 0) return events;

    const sensitivity = options.sensitivity / 100;
    const minimumScore = 0.3 - sensitivity * 0.2;
    const relativeScore = 0.6 - sensitivity * 0.3;
    const candidates = [];
    for (let i = windowSize; i < curve.length - windowSize; i++) {
        const score = scores[i];
        if (score < Math.max(minimumScore, maxScore * relativeScore)) continue;

        let isLocalPeak = true;
        for (
            let j = Math.max(windowSize, i - localPeakRadius);
            j <= Math.min(curve.length - windowSize - 1, i + localPeakRadius);
            j++
        ) {
            if (scores[j] > score) {
                isLocalPeak = false;
                break;
            }
        }
        if (isLocalPeak) candidates.push({ index: i, score });
    }

    candidates.sort((a, b) => b.score - a.score);
    const selected = [];
    for (const candidate of candidates) {
        if (selected.some(
            (event) => Math.abs(event.index - candidate.index) < minimumSeparation
        )) {
            continue;
        }
        selected.push(candidate);
        if (selected.length >= options.maximumEvents) break;
    }

    selected.sort((a, b) => a.index - b.index);
    for (const event of selected) {
        events.push({
            time: curve[event.index].time,
            score: event.score,
        });
    }
    return events;
}

function analyzeEventsFromFeatures(
    intensityCurve,
    fluxByPoint,
    startSeconds = 0,
    endSeconds = null,
    eventDetectionOptions
) {
    if (
        !Array.isArray(intensityCurve) ||
        !(fluxByPoint instanceof Float32Array) ||
        !Number.isFinite(startSeconds) ||
        startSeconds < 0 ||
        (endSeconds !== null &&
            (!Number.isFinite(endSeconds) || endSeconds <= startSeconds))
    ) {
        throw new TypeError("Los rasgos de audio o el segmento no son válidos");
    }

    const segmentCurve = [];
    const segmentFlux = [];
    let maxIntensity = 0;
    let maxFlux = 0;
    for (let index = 0; index < intensityCurve.length; index++) {
        const point = intensityCurve[index];
        if (
            point.time < startSeconds ||
            (endSeconds !== null && point.time >= endSeconds)
        ) {
            continue;
        }
        segmentCurve.push({
            time: point.time - startSeconds,
            intensity: point.intensity
        });
        const flux = fluxByPoint[index] ?? 0;
        segmentFlux.push(flux);
        maxIntensity = Math.max(maxIntensity, point.intensity);
        maxFlux = Math.max(maxFlux, flux);
    }

    if (maxIntensity > 0) {
        for (const point of segmentCurve) {
            point.intensity /= maxIntensity;
        }
    }
    if (maxFlux > 0) {
        for (let index = 0; index < segmentFlux.length; index++) {
            segmentFlux[index] /= maxFlux;
        }
    }

    return {
        intensityCurve: segmentCurve,
        events: detectEvents(
            segmentCurve,
            segmentFlux,
            eventDetectionOptions
        )
    };
}

function normalizeEventDetectionOptions(options = {}) {
    const minimumSeparationSeconds =
        options.minimumSeparationSeconds ??
        DEFAULT_EVENT_DETECTION_OPTIONS.minimumSeparationSeconds;
    const maximumEvents =
        options.maximumEvents ?? DEFAULT_EVENT_DETECTION_OPTIONS.maximumEvents;
    const sensitivity =
        options.sensitivity ?? DEFAULT_EVENT_DETECTION_OPTIONS.sensitivity;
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

    return { minimumSeparationSeconds, maximumEvents, sensitivity };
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
