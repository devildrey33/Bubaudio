precision highp float;

// Coordenadas UV procedentes del vertex shader
varying vec2 vUv;

// Tiempo global y resolución
uniform float uTime;
uniform vec2 uResolution;

// Datos resumidos de audio
uniform float uVolume;

// Bandas musicales y sus picos
uniform float uKick;
uniform float uSnare;
uniform float uVoice;
uniform float uHiHat;
uniform float uKickPeak;
uniform float uSnarePeak;
uniform float uVoicePeak;
uniform float uHiHatPeak;

// Eventos estructurales
uniform float uEvent;
uniform float uEventScore;
uniform float uEventDuration;
uniform float uEventTime;

// Textura de audio fusionada (R = forma de onda, G = espectro, bytes 0-255)
uniform sampler2D uAudio;

#define PI 3.14159265359
#define TAU 6.28318530718

// ---------- Sensibilidad del fondo ----------
// Reduce estos valores para obtener un fondo más estable.
#define BG_KICK_RESPONSE       0.15
#define BG_KICK_PULSE_RESPONSE 0.03
#define BG_VOLUME_RESPONSE     0.10
#define BG_EVENT_RESPONSE      0.04
#define BG_VOICE_RESPONSE      0.006
#define BG_SNARE_RESPONSE      0.10
#define BG_SPECTRUM_RESPONSE   0.012
#define BG_BRIGHTNESS_RESPONSE 0.012

// Intensidad base del fondo y del fractal.
#define BG_BASE_INTENSITY      0.25
#define BG_FRACTAL_INTENSITY   0.40

// ---------- Sensibilidad de destellos ----------
// Controlan el detalle que irradia visualmente desde la zona central.
#define SPARK_RESPONSE         0.00001
#define CENTER_FLASH_RESPONSE  0.00010
#define SNARE_FLASH_RESPONSE   0.00008

// Paleta de color suave (estilo IQ)
vec3 palette(float t, vec3 a, vec3 b, vec3 c, vec3 d) {
    return a + b * cos(TAU * (c * t + d));
}

// Rotación 2D
mat2 rot(float a) {
    float s = sin(a), c = cos(a);
    return mat2(c, -s, s, c);
}

// Lee la amplitud de la forma de onda en una posición normalizada [0,1].
// La textura se sube como bytes 0-255, pero el GPU ya los normaliza a [0,1]
// al muestrear; el silencio queda en ~0.5. Devuelve un valor en [-1,1].
float readWave(float x) {
    return texture2D(uAudio, vec2(fract(x), 0.5)).r * 2.0 - 1.0;
}

// Lectura suavizada del espectro. El canal G llega normalizado a [0,1].
float readSpectrum(float x) {
    float a = texture2D(uAudio, vec2(clamp(x, 0.0, 1.0), 0.5)).g;
    float b = texture2D(uAudio, vec2(clamp(x + 0.006, 0.0, 1.0), 0.5)).g;
    return mix(a, b, 0.5);
}

// Distancia a un trazo de una curva polar: r(theta) = base + amp * wave(theta).
float oscilloscopeRing(float dist, float angle, float baseR, float amp, float sign, float thickness) {
    float t = angle / TAU + 0.5;
    float w = (readWave(t) * sign) * 0.75;
    float r = baseR + w * amp;
    float d = abs(dist - r);
    return smoothstep(thickness, 0.0, d);
}

// Resplandor alrededor del trazo.
float oscilloscopeGlow(float dist, float angle, float baseR, float amp, float sign, float falloff) {
    float t = angle / TAU + 0.5;
    float w = (readWave(t) * sign) * 0.5;
    float r = baseR + w * amp;
    return exp(-abs(dist - r) * falloff);
}

void main() {
    // Coordenadas centradas y corregidas por aspecto
    vec2 uv = vUv;
    vec2 p = (uv - 0.5) * vec2(uResolution.x / uResolution.y, 1.0);
    float dist = length(p);
    float angle = atan(p.y, p.x);

    // Señales derivadas: cada una controla una familia visual distinta.
    float globalActivity = clamp(uVolume * BG_VOLUME_RESPONSE + uEventScore * BG_EVENT_RESPONSE, 0.0, 1.0);
    float kickPulse = max(uKick, uKickPeak * 0.8);
    float snarePulse = max(uSnare, uSnarePeak * 0.8);
    float voiceMotion = uVoice * 0.7 + uVoicePeak * 0.3;
    float airDetail = uHiHat * 0.7 + uHiHatPeak * 0.3;

    // ---------- 1. Fondo fractal deformado por graves y actividad global ----------
    vec2 q = p * (1.5 + uKick * BG_KICK_RESPONSE + kickPulse * BG_KICK_PULSE_RESPONSE);
    q *= rot(uTime * (0.05 + globalActivity * BG_EVENT_RESPONSE) + uSnarePeak * BG_SNARE_RESPONSE);
    float f = 0.0;
    for (int i = 0; i < 4; i++) {
        q = abs(q) / dot(q, q) - vec2(0.7 + uKickPeak * BG_KICK_RESPONSE * 0.375, 0.6);
        q *= rot(uTime * (0.02 + voiceMotion * BG_VOICE_RESPONSE) + float(i) * 0.3);
        f += exp(-length(q) * 2.0);
    }

    // La voz desplaza la paleta sin alterar su identidad cromática.
    float paletteTime = f * 0.3 + uTime * 0.05 + uVoice * 0.12;
    vec3 bg = palette(
        paletteTime,
        vec3(0.5), vec3(0.5),
        vec3(1.0, 1.0, 0.5),
        vec3(0.8, 0.9, 0.3)
    );
    bg *= BG_BASE_INTENSITY + BG_FRACTAL_INTENSITY * f + globalActivity * BG_BRIGHTNESS_RESPONSE;

    // Banda del espectro casi imperceptible: crea profundidad sin cambiar la composición.
    float spectrumBand = readSpectrum(0.12 + dist * 0.72);
    bg += vec3(0.08, 0.12, 0.16) * spectrumBand * BG_SPECTRUM_RESPONSE * globalActivity * (1.0 - smoothstep(0.25, 0.9, dist));

    // ---------- 2. Dos osciloscopios circulares invertidos ----------
    // Kick y su pico controlan la expansión principal.
    float baseR = 0.25 + uKick * 0.04 + uVolume * 0.03 + kickPulse * 0.018;
    float amp = 0.07 + uKick * 0.12 + uVolume * 0.08 + kickPulse * 0.035;
    float ringThickness = 0.012 + snarePulse * 0.003;

    // Osciloscopio A: forma de onda normal
    float scopeA = oscilloscopeRing(dist, angle, baseR, amp, 1.0, ringThickness);
    float scopeAGlow = oscilloscopeGlow(dist, angle, baseR, amp, 1.0, 14.0 - globalActivity * 3.0);

    // Osciloscopio B: invertido (espejo)
    float scopeB = oscilloscopeRing(dist, angle, baseR, amp, -1.0, ringThickness);
    float scopeBGlow = oscilloscopeGlow(dist, angle, baseR, amp, -1.0, 14.0 - globalActivity * 3.0);

    // La voz y el kick modifican la mezcla, no la paleta base.
    vec3 colA = mix(vec3(0.2, 0.8, 1.0), vec3(1.0, 0.95, 0.6), uVoice * 0.6);
    vec3 colB = mix(vec3(1.0, 0.2, 0.6), vec3(1.0, 0.6, 0.2), uKick);

    // ---------- 2b. Anillo del espectro: radio modulado por la FFT ----------
    // El ángulo mapea la frecuencia (graves -> agudos) y cada bin dibuja
    // un saliente del anillo, de modo que el espectro se ve pintado.
    float specT     = fract(angle / TAU + 0.5 + uTime * 0.02);
    float specValue = readSpectrum(specT);
    float specBaseR = 0.42 + uVolume * 0.05;
    float specAmp   = 0.10 + airDetail * 0.10;
    float specRing  = smoothstep(0.014, 0.0, abs(dist - (specBaseR + specValue * specAmp)));
    vec3  specColor = mix(vec3(0.30, 0.65, 1.0), vec3(1.0, 0.45, 0.15), specValue);

    // Relleno sutil dentro del área del osciloscopio A
    float fillA = smoothstep(
        0.0,
        0.02,
        baseR + readWave(angle / TAU + 0.5) * amp - dist
    ) * (0.08 + uVoice * 0.025);

    // ---------- 3. Forma de onda horizontal de referencia ----------
    float wave = readWave(uv.x) * 0.5 + 0.5;
    float waveY = 0.5 + (wave - 0.5) * 0.15 * (0.5 + uVolume + voiceMotion * 0.25);
    float waveLine = smoothstep(0.008 - snarePulse * 0.002, 0.0, abs(uv.y - waveY));
    float waveGlow = exp(-abs(uv.y - waveY) * (30.0 - globalActivity * 7.0)) * (0.4 + uSnare * 0.12);
    vec3 waveColor = mix(vec3(0.4, 1.0, 0.7), vec3(1.0), uSnare);

    // ---------- 4. Detalle espectral y destello secundario ----------
    // El espectro sólo añade microdetalle en los bordes; no crea una visualización nueva.
    float spectralX = fract(angle / TAU + 0.5 + uTime * 0.008);
    float spectralDetail = readSpectrum(spectralX) * airDetail;
    float fineGrain = sin(angle * 48.0 + uTime * 2.0) * 0.5 + 0.5;
    float spark = spectralDetail * fineGrain * smoothstep(0.78, 0.18, dist) * SPARK_RESPONSE;

    // El kick mantiene el destello central; snare añade un rebote breve.
    float flash = (uKick + uKickPeak * 0.35) * exp(-dist * 3.0) * CENTER_FLASH_RESPONSE;
    float snareFlash = snarePulse * exp(-dist * 7.0) * (SNARE_FLASH_RESPONSE + uVoice * 0.015);

    // ---------- Composición final ----------
    vec3 color = bg;
    color += colA * (scopeA * 1.2 + scopeAGlow * (0.4 + uVoice + uVoicePeak * 0.2));
    color += colB * (scopeB * 1.2 + scopeBGlow * (0.4 + uKick + uKickPeak * 0.2));
    color += colA * fillA;
    color += waveColor * (waveLine + waveGlow);
    color += vec3(0.45, 0.85, 1.0) * spark;
    color += vec3(1.0, 0.8, 0.5) * flash;
    color += vec3(1.0, 0.9, 1.0) * snareFlash;

    // Viñeta suave
    color *= smoothstep(1.2, 0.3, dist);

    // Corrección gamma aproximada
    color = pow(max(color, 0.0), vec3(0.9));

    gl_FragColor = vec4(color, 1.0);
}
