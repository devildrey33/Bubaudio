#ifdef GL_ES
precision highp float;
#endif

varying vec2 vUv;

uniform float uTime;
uniform vec2 uResolution;
uniform float uVolume;
uniform float uBass;
uniform float uMid;
uniform float uTreble;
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
uniform vec2 uMouse;
uniform vec2 uMouseDelta;
uniform float uMouseMiddle;
uniform float uMouseRight;
uniform float uMouseButton4;
uniform float uMouseButton5;

#define PI 3.14159265359
#define TAU 6.28318530718

// TWEAKS RÁPIDOS
#define CORE_RADIUS     0.24
#define RING_RADIUS     0.62
#define GLOW_POWER      1.35
#define WARP_STRENGTH   0.055
#define PARTICLE_GRID   22.0
#define HISTORY_SCALE   0.92

float sat(float x){ return clamp(x, 0.0, 1.0); }
mat2 rot(float a){ float s = sin(a), c = cos(a); return mat2(c, -s, s, c); }

float hash12(vec2 p){
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 34.345);
    return fract(p.x * p.y);
}

float noise(vec2 p){
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash12(i);
    float b = hash12(i + vec2(1.0, 0.0));
    float c = hash12(i + vec2(0.0, 1.0));
    float d = hash12(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float fbm(vec2 p){
    float v = 0.0;
    float a = 0.5;
    mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
    for(int i = 0; i < 4; i++){
        v += a * noise(p);
        p = m * p + 0.07 * uTime;
        a *= 0.5;
    }
    return v;
}

vec3 palette(float t, vec3 a, vec3 b, vec3 c, vec3 d){
    return a + b * cos(TAU * (c * t + d));
}

float specAt(float x){
    return texture2D(uSpectrum, vec2(clamp(x, 0.0, 1.0), 0.5)).r;
}

float waveAt(float x){
    return texture2D(uWaveform, vec2(clamp(x, 0.0, 1.0), 0.5)).r;
}

void main(){
    vec2 res = max(uResolution, vec2(1.0));
    float aspect = res.x / res.y;

    // UV centrada y corregida por aspecto.
    vec2 uv = vUv;
    vec2 p = (uv - 0.5) * vec2(aspect, 1.0);

    // Mouse en espacio centrado, si viene en píxeles.
    vec2 mouse = (uMouse / res - 0.5) * vec2(aspect, 1.0);
    float mousePush = (uMouseMiddle * 0.35) + (uMouseRight * 0.22) + (uMouseButton4 * 0.12) + (uMouseButton5 * 0.12);
    float mouseDist = length(p - mouse);

    // Energías principales.
    float volume = sat(uVolume);
    float bass = sat(uBass);
    float mid = sat(uMid);
    float treble = sat(uTreble);

    float kick = sat(max(uKick, uKickPeak * 1.15));
    float snare = sat(max(uSnare, uSnarePeak * 1.10));
    float voice = sat(max(uVoice, uVoicePeak * 1.10));
    float hihat = sat(max(uHiHat, uHiHatPeak * 1.10));

    float bassPeak = sat(uBassPeak);
    float midPeak = sat(uMidPeak);
    float treblePeak = sat(uTreblePeak);

    float kickPeak = sat(uKickPeak);
    float snarePeak = sat(uSnarePeak);
    float voicePeak = sat(uVoicePeak);
    float hihatPeak = sat(uHiHatPeak);

    float flux = sat(uFlux);
    float spectralCentroid = sat(uCentroid);

    // Lecturas puntuales del espectro.
    float sLow  = specAt(0.06);
    float sMid  = specAt(0.28);
    float sHigh = specAt(0.72);
    float sEdge = specAt(0.92);

    // Distorsión orgánica controlada por audio.
    float n1 = fbm(p * (2.2 + flux * 2.0) + vec2(0.0, uTime * (0.12 + bass * 0.10)));
    float n2 = fbm((p * 3.0) * rot(uTime * 0.08 + spectralCentroid * 2.0) + vec2(4.0, -2.0));
    float audioWarp = (bass * 0.8 + mid * 0.6 + treble * 0.35 + volume * 0.5);
    p += (vec2(n1, n2) - 0.5) * WARP_STRENGTH * (0.55 + audioWarp);
    p += normalize(vec2(0.3, 0.8)) * (mousePush * 0.05) * exp(-mouseDist * 2.8);

    float r = length(p);
    float a = atan(p.y, p.x);

    // Forma principal: núcleo pulsante y anillo elíptico.
    float corePulse = CORE_RADIUS + 0.05 * sin(uTime * (1.1 + bass * 0.7)) + 0.04 * kick + 0.03 * bassPeak;
    float core = 1.0 - smoothstep(corePulse, corePulse + 0.02, r);
    core = pow(core, 1.25 + volume * 0.45);

    float ringRadius = RING_RADIUS + 0.06 * sin(uTime * 0.65 + bass * 4.0) + 0.05 * kick + 0.03 * snare;
    float ring = 1.0 - smoothstep(0.02, 0.0, abs(r - ringRadius));
    ring *= smoothstep(1.05, 0.15, r);
    ring = pow(ring, 1.15);

    // Ondulación angular tipo corona viva.
    float petalsBase = 8.0 + 4.0 * (mid + voice) + 2.0 * spectralCentroid;
    float petals = 0.5 + 0.5 * sin(a * petalsBase + uTime * (1.7 + 1.8 * treble) + n1 * 5.0);
    petals = pow(petals, 2.5);
    petals *= smoothstep(1.02, 0.12, r);

    // Forma de onda incrustada en el campo.
    float w = waveAt(fract(uv.x + uTime * (0.02 + bass * 0.03)));
    float waveform = 1.0 - smoothstep(0.0, 0.12, abs((w - 0.5) * 2.0 - sin(a * 2.0 + uTime * 0.4) * 0.08));
    waveform *= smoothstep(0.95, 0.10, r);

    // Espectrograma / histórico como velo luminoso.
    vec2 histUv = vec2(fract(uv.x * HISTORY_SCALE + uTime * 0.02 + spectralCentroid * 0.07),
                       fract(uv.y * HISTORY_SCALE + uFFTHistoryOffset));
    vec3 hist = texture2D(uFFTHistory, histUv).rgb;
    float histGlow = dot(hist, vec3(0.333)) * (0.55 + flux * 0.9);
    histGlow *= smoothstep(1.15, 0.18, r);

    // Chispas / partículas por celda, reaccionan al hi-hat y a los peaks.
    vec2 grid = uv * vec2(PARTICLE_GRID * aspect, PARTICLE_GRID);
    vec2 id = floor(grid);
    vec2 gv = fract(grid) - 0.5;
    float rnd = hash12(id + floor(uTime * (0.8 + hihat * 2.0)));
    vec2 offs = vec2(
        sin(rnd * TAU + uTime * (1.4 + treble * 2.5)),
        cos(rnd * TAU + uTime * (1.1 + treble * 2.0))
    ) * (0.12 + 0.16 * hihat + 0.10 * treblePeak);
    float spark = smoothstep(0.09, 0.0, length(gv - offs));
    spark *= sat(hihat * 1.2 + treble * 0.8 + treblePeak * 1.4 + snarePeak * 0.5);
    spark *= 1.0 + 0.8 * hash12(id * 1.7);

    // Rayos internos impulsados por el bombo.
    float rays = pow(0.5 + 0.5 * sin(a * (6.0 + 2.5 * bass) - uTime * (1.8 + 1.8 * kick) + n2 * 4.0), 3.0);
    rays *= smoothstep(0.95, 0.10, r);
    rays *= 0.5 + 1.2 * kick + 0.6 * kickPeak;

    // Paleta principal: frío eléctrico con acentos cálidos.
    vec3 bgA = vec3(0.02, 0.03, 0.06);
    vec3 bgB = vec3(0.18, 0.08, 0.22);
    vec3 bgC = vec3(0.55, 0.25, 0.75);
    vec3 bgD = vec3(0.00, 0.15, 0.45);
    vec3 base = palette(0.12 + spectralCentroid * 0.55 + 0.08 * n1, bgA, bgB, bgC, bgD);

    // Capa atmosférica: responde al espectro y al audio global.
    vec3 aurora = palette(
        0.25 + 0.35 * flux + 0.18 * n2 + 0.12 * spectralCentroid,
        vec3(0.10, 0.06, 0.12),
        vec3(0.35, 0.42, 0.55),
        vec3(1.00, 0.75, 0.55),
        vec3(0.00, 0.10, 0.25)
    );

    // Núcleo y anillos.
    vec3 col = base;
    col += aurora * (0.12 + 0.35 * histGlow + 0.18 * volume);
    col += vec3(0.08, 0.18, 0.32) * core * (1.0 + 1.5 * kick + 0.8 * bassPeak);
    col += vec3(0.16, 0.42, 0.85) * ring * (0.6 + 1.6 * mid + 0.9 * midPeak);
    col += vec3(1.10, 0.55, 0.22) * petals * (0.35 + 1.2 * voice + 0.8 * snare + 0.6 * voicePeak);
    col += vec3(0.80, 0.95, 1.20) * waveform * (0.18 + 0.9 * treble + 0.8 * treblePeak);
    col += vec3(1.00, 0.95, 0.80) * spark * (1.0 + 1.8 * hihatPeak + 0.8 * hihat);
    col += vec3(0.55, 0.85, 1.40) * rays * (0.12 + 0.9 * kick + 0.7 * volume);
    col += vec3(0.20, 0.65, 1.00) * histGlow * (0.10 + 0.9 * flux);

    // Microdetalle: brillo fino en las zonas con más energía.
    float fine = fbm(p * 12.0 + uTime * 0.5);
    col += (0.015 + 0.06 * fine) * vec3(0.35, 0.55, 1.0) * (0.5 + treble + treblePeak);

    // Vignette y contraste final.
    float vignette = smoothstep(1.25, 0.20, r);
    vignette *= 0.85 + 0.15 * smoothstep(0.95, 0.0, mouseDist);
    col *= vignette;

    // Empuje de color según energía global.
    col += 0.06 * volume * vec3(0.18, 0.25, 0.35);
    col = pow(max(col, 0.0), vec3(0.92)); // Gamma suave para un look más limpio.

    gl_FragColor = vec4(col, 1.0);
}