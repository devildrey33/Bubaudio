
precision highp float;

varying vec2 vUv;

uniform float uTime;
uniform vec2 uResolution;

uniform float uVolume;
uniform float uBass;
uniform float uMid;
uniform float uTreble;

uniform float uBeat;
uniform float uMidBeat;
uniform float uTrebleBeat;
uniform float uBassPeak;
uniform float uMidPeak;
uniform float uTreblePeak;

uniform float uKick;
uniform float uSnare;
uniform float uVoice;
uniform float uHiHat;

uniform float uKickPeak;
uniform float uSnarePeak;
uniform float uVoicePeak;
uniform float uHiHatPeak;

uniform sampler2D uSpectrum;
uniform sampler2D uWaveform;
uniform sampler2D uFFTHistory;
uniform float uFFTHistoryOffset;

uniform float uFlux;
uniform float uCentroid;

#define PI 3.14159265359
#define TAU 6.28318530718

// ================================================================
// HARMONIC RESONANCE
// ================================================================

// Sensibilidad de las membranas
#define KICK_GAIN          0.045
#define BASS_GAIN          0.075
#define MID_GAIN           0.055
#define TREBLE_GAIN        0.035

// Sensibilidad del núcleo
#define CORE_KICK_GAIN     0.045
#define CORE_SNARE_GAIN    0.025


// ================================================================
// UTILIDADES
// ================================================================

mat2 rotate2D(float a) {
    float s = sin(a);
    float c = cos(a);
    return mat2(c, -s, s, c);
}

vec3 palette(float t, vec3 a, vec3 b, vec3 c, vec3 d) {
    return a + b * cos(TAU * (c * t + d));
}

float readWave(float x) {
    return texture2D(
        uWaveform,
        vec2(fract(x), 0.5)
    ).r * 2.0 - 1.0;
}

float readSpectrum(float x) {
    float a = texture2D(
        uSpectrum,
        vec2(clamp(x, 0.0, 1.0), 0.5)
    ).r;

    float b = texture2D(
        uSpectrum,
        vec2(clamp(x + 0.004, 0.0, 1.0), 0.5)
    ).r;

    return mix(a, b, 0.5);
}

// Barrido circular continuo: 0 -> 1 -> 0.
// Los dos extremos coinciden al cerrar el círculo.
float mirroredAudioScan(float angle) {
    float angular01 = fract(angle / TAU + 0.5);
    return 1.0 - abs(angular01 * 2.0 - 1.0);
}

float lineGlow(float d, float thickness, float falloff) {
    float core = 1.0 - smoothstep(0.0, thickness, d);
    float glow = exp(-d * falloff);
    return core + glow * 0.35;
}

// ================================================================
// GEOMETRÍA DE LAS MEMBRANAS
// ================================================================

float membraneRadius(
    float angle,
    float baseRadius,
    float amplitude,
    float phase,
    float direction,
    float harmonic,
    float activity
) {
    float t = mirroredAudioScan(angle);

    // Forma de onda principal con recorrido espejo 0 -> 1 -> 0.
    float wave = readWave(t * direction + phase);

    // Segunda deformación: genera interferencia orgánica
    float secondary = sin(
        angle * harmonic +
        uTime * 0.45 +
        phase * TAU
    );

    // Movimiento lento independiente
    float breathing = sin(
        uTime * 0.35 +
        phase * 4.0
    );

    return baseRadius
        + wave * amplitude * 0.72
        + secondary * amplitude * 0.20 * activity
        + breathing * amplitude * 0.08;
}

float membraneLine(
    float dist,
    float angle,
    float baseRadius,
    float amplitude,
    float phase,
    float direction,
    float harmonic,
    float activity,
    float thickness
) {
    float r = membraneRadius(
        angle,
        baseRadius,
        amplitude,
        phase,
        direction,
        harmonic,
        activity
    );

    return lineGlow(
        abs(dist - r),
        thickness,
        22.0
    );
}

// ================================================================
// FONDO DE INTERFERENCIA
// ================================================================



vec3 backgroundField(vec2 p, float dist, float angle) {
    // ------------------------------------------------------------
    // AUDIO
    // ------------------------------------------------------------
    float bass = clamp(uBass * 0.65 + uKick * 0.35, 0.0, 1.0);
    float mid = clamp(uMid * 0.65 + uVoice * 0.35, 0.0, 1.0);
    float treble = clamp(uTreble * 0.65 + uHiHat * 0.35, 0.0, 1.0);
    float flux = clamp(uFlux, 0.0, 1.0);

    // Peaks percusivos: detector instantáneo + peak tracker.
    float kickPeak = clamp(uKickPeak, 0.0, 1.0);
    float snarePeak = clamp(uSnarePeak, 0.0, 1.0);
    float drumPeak = max(kickPeak, snarePeak);

    float t = uTime * 0.16;

    // La textura espectral también recorre el círculo en espejo.
    float scan = mirroredAudioScan(angle);
    float spectral = readSpectrum(scan);

    // ------------------------------------------------------------
    // DEFORMACIÓN ORGÁNICA
    // ------------------------------------------------------------
    vec2 q = p;

    float flowA = sin(p.y * 3.2 + t * 1.2);
    float flowB = cos(p.x * 3.8 - t * 0.9);
    float flowC = sin((p.x + p.y) * 2.4 + t);

    q.x += flowA * (0.045 + mid * 0.055);
    q.y += flowB * (0.045 + mid * 0.055);
    q += vec2(flowC, -flowC) * (0.018 + flux * 0.025);

    // Una pequeña expansión radial adicional con el bombo.
    q *= 1.0 - kickPeak * 0.018;

    // ------------------------------------------------------------
    // CAMPO DE CONTORNOS FLUIDOS
    // ------------------------------------------------------------
    float fieldA = sin(q.x * 5.0 + sin(q.y * 3.0 + t) * 1.5);
    float fieldB = cos(q.y * 5.5 + sin(q.x * 2.8 - t * 0.8) * 1.4);
    // Solo armónicos enteros del ángulo: periodicidad exacta al cerrar.
    float fieldC = sin(length(q) * 5.5 - t * 1.1 + sin(angle * 3.0) * 0.7);

    float organicField =
        fieldA * 0.42 +
        fieldB * 0.38 +
        fieldC * 0.20;

    // Líneas principales y secundarias del fondo.
    float contours = 1.0 - smoothstep(
        0.0,
        0.22,
        abs(sin(organicField * 5.5))
    );

    float secondaryContours = 1.0 - smoothstep(
        0.0,
        0.13,
        abs(sin(organicField * 10.0 + fieldC))
    );

    float lineMask = clamp(
        contours * 0.68 + secondaryContours * 0.32,
        0.0,
        1.0
    );

    // ------------------------------------------------------------
    // EXPANSIONES DE GRAVES
    // El bombo hace que las ondas ganen intensidad y definición.
    // ------------------------------------------------------------
    float bassPulse = sin(
        dist * 17.0 -
        t * 2.0 -
        bass * 2.5 -
        kickPeak * 1.8 +
        organicField * 1.8
    );

    float bassRings = 1.0 - smoothstep(
        0.0,
        0.24,
        abs(bassPulse)
    );

    bassRings *= 0.25 + bass * 0.75;

    // ------------------------------------------------------------
    // DETALLES DE AGUDOS
    // ------------------------------------------------------------
    float shimmer = sin(
        q.x * 17.0 +
        q.y * 13.0 +
        t * 2.0
    );

    shimmer = smoothstep(0.45, 1.0, shimmer);
    shimmer *= treble * 0.35;

    // ------------------------------------------------------------
    // COMPOSICIÓN BASE
    // ------------------------------------------------------------
    vec3 deepBlue = vec3(0.012, 0.019, 0.045);
    vec3 blue = vec3(0.025, 0.075, 0.145);
    vec3 cyan = vec3(0.035, 0.19, 0.23);
    vec3 violet = vec3(0.12, 0.065, 0.20);

    float colorMix = organicField * 0.5 + 0.5;

    vec3 background = mix(deepBlue, blue, colorMix * 0.55);
    background = mix(background, violet, secondaryContours * 0.20);
    background += cyan * contours * (0.12 + mid * 0.12);
    background += blue * bassRings * 0.16;
    background += vec3(0.035, 0.12, 0.16) * shimmer;

    // El espectro aporta relieve cromático sin crear barras.
    float spectralCloud = smoothstep(0.08, 0.72, spectral);
    background += mix(
        vec3(0.008, 0.018, 0.045),
        vec3(0.025, 0.085, 0.13),
        spectralCloud
    ) * (0.25 + bass * 0.20 + mid * 0.15);

    // ------------------------------------------------------------
    // RESPUESTA BLANCA A BOMBO Y CAJA
    // El bombo ilumina contornos + anillos; la caja da un flash
    // más incisivo sobre las líneas secundarias.
    // ------------------------------------------------------------
    float kickLineFlash = lineMask * kickPeak;
    float kickRingFlash = bassRings * kickPeak;
    float snareLineFlash = secondaryContours * snarePeak;

    float whiteLineAmount = clamp(
        kickLineFlash * 0.72 +
        snareLineFlash * 0.95 +
        kickRingFlash * 0.28,
        0.0,
        1.0
    );

    // Lleva el color de las líneas hacia blanco frío durante los peaks.
    vec3 peakWhite = vec3(0.82, 0.94, 1.0);
    background = mix(
        background,
        peakWhite * (0.28 + lineMask * 0.72),
        whiteLineAmount * 0.88
    );

    // Emisión adicional para que el golpe sea claramente visible.
    background += vec3(0.72, 0.88, 1.0) * kickLineFlash * 0.34;
    background += vec3(1.0, 0.94, 1.0) * snareLineFlash * 0.48;
    background += vec3(0.68, 0.84, 1.0) * kickRingFlash * 0.22;

    // Respiración general muy lenta.
    float breathing = 0.5 + 0.5 * sin(t * 0.7);
    background *= 0.90 + breathing * 0.10;

    // Protege el núcleo y las membranas centrales.
    float centerProtection = smoothstep(0.12, 0.65, dist);
    background *= 0.48 + centerProtection * 0.52;

    // Actividad general ligada a los cambios musicales.
    background += vec3(0.012, 0.025, 0.045) * flux * 0.35;

    // Pequeño halo blanco ambiental en el golpe, limitado al fondo.
    background += vec3(0.16, 0.22, 0.30)
        * drumPeak * lineMask * 0.12;

    return background;
}


// ================================================================
// NÚCLEO RESONANTE
// ================================================================

vec3 resonantCore(float dist, float angle) {

    float kick = max(uKick, uKickPeak * 0.8);
    float snare = max(uSnare, uSnarePeak * 0.8);

    float coreRadius = 0.075
        + kick * CORE_KICK_GAIN
        + uBeat * 0.018;

    float core = exp(
        -abs(dist - coreRadius) * 55.0
    );

    // Centro interior
    float center = exp(-dist * 24.0);

    // Ondulación interna
    float pulse = sin(
        angle * 5.0 +
        uTime * 0.8
    );

    float innerDetail = exp(-dist * 12.0)
        * (0.5 + pulse * 0.5);

    // Flash de Kick
    float kickFlash = kick
        * exp(-dist * 9.0)
        * 0.65;

    // Flash de Snare
    float snareFlash = snare
        * exp(-dist * 14.0)
        * CORE_SNARE_GAIN * 5.0;

    vec3 coreColor = vec3(0.12, 0.85, 1.0);
    vec3 kickColor = vec3(0.25, 0.65, 1.0);
    vec3 snareColor = vec3(1.0, 0.48, 0.85);

    vec3 result = coreColor * core;
    result += vec3(0.12, 0.28, 0.55) * center;
    result += vec3(0.25, 0.65, 1.0) * innerDetail * 0.25;
    result += kickColor * kickFlash;
    result += snareColor * snareFlash;

    return result;
}

// ================================================================
// MAIN
// ================================================================

void main() {

    vec2 uv = vUv;

    vec2 p = (uv - 0.5) *
        vec2(uResolution.x / uResolution.y, 1.0);

    float dist = length(p);
    float angle = atan(p.y, p.x);

    // ------------------------------------------------------------
    // 1. SEÑALES DE AUDIO
    // ------------------------------------------------------------

    float kick = max(uKick, uKickPeak * 0.8);
    float snare = max(uSnare, uSnarePeak * 0.8);

    float voice = uVoice * 0.7 + uVoicePeak * 0.3;
    float hihat = uHiHat * 0.7 + uHiHatPeak * 0.3;

    float bassActivity = clamp(
        uBass + kick * 0.45 + uBassPeak * 0.25,
        0.0,
        1.0
    );

    float midActivity = clamp(
        uMid + uMidBeat * 0.35,
        0.0,
        1.0
    );

    float trebleActivity = clamp(
        uTreble + uTrebleBeat * 0.3 + hihat * 0.25,
        0.0,
        1.0
    );

    float globalActivity = clamp(
        uVolume * 0.5 + uFlux * 0.25,
        0.0,
        1.0
    );

    // ------------------------------------------------------------
    // 2. FONDO
    // ------------------------------------------------------------

    vec3 color = backgroundField(p, dist, angle);

    // ------------------------------------------------------------
    // 3. MEMBRANA INTERIOR — KICK / BASS
    // ------------------------------------------------------------

    float innerBase = 0.205
        + kick * KICK_GAIN
        + bassActivity * 0.018;

    float innerAmp = 0.025
        + bassActivity * BASS_GAIN;

    float inner = membraneLine(
        dist,
        angle,
        innerBase,
        innerAmp,
        0.0,
        1.0,
        5.0,
        bassActivity,
        0.0045
    );

    float innerGlow = membraneLine(
        dist,
        angle,
        innerBase,
        innerAmp,
        0.0,
        1.0,
        5.0,
        bassActivity,
        0.018
    );

    vec3 innerColor = mix(
        vec3(0.05, 0.65, 1.0),
        vec3(0.25, 0.95, 1.0),
        bassActivity * 0.7
    );

    // ------------------------------------------------------------
    // 4. MEMBRANA MEDIA — WAVEFORM / MID
    // ------------------------------------------------------------

    float middleBase = 0.355
        + midActivity * 0.018;

    float middleAmp = 0.025
        + midActivity * MID_GAIN
        + voice * 0.012;

    float middle = membraneLine(
        dist,
        angle,
        middleBase,
        middleAmp,
        0.32,
        -1.0,
        7.0,
        midActivity + voice,
        0.005
    );

    float middleGlow = membraneLine(
        dist,
        angle,
        middleBase,
        middleAmp,
        0.32,
        -1.0,
        7.0,
        midActivity + voice,
        0.021
    );

    vec3 middleColor = mix(
        vec3(0.48, 0.25, 1.0),
        vec3(0.85, 0.48, 1.0),
        voice * 0.6
    );

    // ------------------------------------------------------------
    // 5. MEMBRANA EXTERIOR — TREBLE / HIHAT
    // ------------------------------------------------------------

    float outerBase = 0.475
        + trebleActivity * 0.012;

    float outerAmp = 0.018
        + trebleActivity * TREBLE_GAIN;

    float outer = membraneLine(
        dist,
        angle,
        outerBase,
        outerAmp,
        0.67,
        1.0,
        11.0,
        trebleActivity,
        0.004
    );

    float outerGlow = membraneLine(
        dist,
        angle,
        outerBase,
        outerAmp,
        0.67,
        1.0,
        11.0,
        trebleActivity,
        0.019
    );

    vec3 outerColor = mix(
        vec3(1.0, 0.35, 0.68),
        vec3(1.0, 0.78, 0.48),
        hihat * 0.7
    );


    // ------------------------------------------------------------
    // 7. INTERFERENCIAS ENTRE MEMBRANAS
    // ------------------------------------------------------------

    float interference = exp(
        -abs(
            dist -
            (0.29 +
             sin(angle * 4.0 + uTime * 0.3) * 0.012)
        ) * 45.0
    );

    interference *= midActivity * 0.35;

    vec3 interferenceColor = vec3(0.45, 0.35, 1.0);

    // ------------------------------------------------------------
    // 8. NÚCLEO
    // ------------------------------------------------------------

    vec3 core = resonantCore(dist, angle);

    // ------------------------------------------------------------
    // 9. ONDA DE REFERENCIA HORIZONTAL
    // ------------------------------------------------------------

    float wave = readWave(uv.x);

    float waveY = 0.5
        + wave * 0.055
        * (0.5 + uVolume + voice * 0.3);

    float waveDistance = abs(uv.y - waveY);

    float waveLine = 1.0 - smoothstep(
        0.0015,
        0.004,
        waveDistance
    );

    float waveGlow = exp(
        -waveDistance * 42.0
    );

    // La onda queda detrás de las membranas.
    float waveVisibility = 1.0 - smoothstep(
        0.12,
        0.38,
        dist
    );

    vec3 waveColor = vec3(0.25, 0.95, 0.75);


    // ------------------------------------------------------------
    // 11. COMPOSICIÓN
    // ------------------------------------------------------------

    // Membrana interior
    color += innerColor * (
        inner * 1.25 +
        innerGlow * 0.30
    );

    // Membrana media
    color += middleColor * (
        middle * 1.15 +
        middleGlow * 0.35
    );

    // Membrana exterior
    color += outerColor * (
        outer * 1.2 +
        outerGlow * 0.30
    );

    // Interferencia
    color += interferenceColor * interference;


    // Núcleo resonante
    color += core;

    // Onda horizontal secundaria
    color += waveColor * (
        waveLine * 0.25 +
        waveGlow * 0.12
    ) * waveVisibility;

    // Destellos
/*    color += vec3(0.45, 0.85, 1.0) * spark;
    color += vec3(0.2, 0.65, 1.0) * flash;
    color += vec3(1.0, 0.65, 0.9) * snareFlash;*/

    // ------------------------------------------------------------
    // 12. VIÑETA Y GAMMA
    // ------------------------------------------------------------

    float vignette = 1.0 - smoothstep(
        0.65,
        0.95,
        dist
    );

    color *= vignette;

    color = pow(
        max(color, 0.0),
        vec3(0.9)
    );

    gl_FragColor = vec4(color, 1.0);
}
