
precision highp float;

// "Fractal KalIA — Audio Reactive 2.0"
// Espiral kaleidoscopica de 12 sectores.
// Deformaciones locales + expansion XY + paleta animada.

varying vec2 vUv;

uniform float uTime;
uniform vec2 uResolution;


uniform float uKick;
uniform float uSnare;
uniform float uVoice;
uniform float uHiHat;
uniform float uBass;
uniform float uMid;
uniform float uTreble;

uniform float uKickPeak;
uniform float uSnarePeak;
uniform float uVoicePeak;
uniform float uHiHatPeak;
uniform float uMidPeak;
uniform float uTreblePeak;

#define RAY_STEPS 140
#define BRIGHTNESS 1.15
#define GAMMA 1.3
#define SATURATION 0.90

// --------------------------------------------------
// AUDIO PEAK INTENSITY — TUNE THESE VALUES
// --------------------------------------------------

#define PEAK_KICK_STRENGTH          0.14
#define PEAK_SNARE_STRENGTH         0.13
#define PEAK_VOICE_DEFORM_STRENGTH  0.055
#define PEAK_HIHAT_STRENGTH         0.035
#define PEAK_MID_WIDTH_STRENGTH     0.045
#define PEAK_TREBLE_HEIGHT_STRENGTH 0.045
#define PEAK_VOICE_BLUR_STRENGTH    0.34
#define PEAK_VOICE_BLOOM_STRENGTH   1.65
#define PEAK_VOICE_BLUR_RADIUS      0.014
#define PEAK_VOICE_THRESHOLD_MIN    0.035
#define PEAK_VOICE_THRESHOLD_MAX    0.72

// Combined bass, mids and treble rotation: 6 radians at full combined activity.
#define AUDIO_ROTATION_STRENGTH     6.0

// Camera framing / field-of-view control.
#define CAMERA_FOV_Z               -0.85

const vec3 origin = vec3(0.0, 0.0, 0.0);

const float PI = 3.14159265359;
const float TAU = 6.28318530718;

// --------------------------------------------------
// ROTATION
// --------------------------------------------------

mat2 rot(float a) {
    return mat2(cos(a), sin(a), -sin(a), cos(a));
}

// --------------------------------------------------
// RANDOM
// --------------------------------------------------

float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
}

// --------------------------------------------------
// LOCALIZED DEFORMATION SPOTS
// --------------------------------------------------

float localizedSpots(float angle, float z, float seed) {

    const float ANGLE_CELLS = 24.0;
    const float ANGLE_SIZE = TAU / ANGLE_CELLS;
    const float Z_SIZE = 1.6;

    float baseA = floor(angle / ANGLE_SIZE);
    float baseZ = floor(z / Z_SIZE);

    float result = 0.0;

    for (int iz = -1; iz <= 1; iz++) {
        for (int ia = -1; ia <= 1; ia++) {

            float ai = baseA + float(ia);
            float zi = baseZ + float(iz);

            float wrappedA = mod(ai, ANGLE_CELLS);

            vec2 cell = vec2(wrappedA, zi);

            float rnd = hash21(cell + seed);

            if (rnd > 0.72) {

                float rnd2 = hash21(cell + seed + 17.3);
                float rnd3 = hash21(cell + seed + 39.7);

                float centerA =
                    (wrappedA + 0.5 + (rnd2 - 0.5) * 0.65)
                    * ANGLE_SIZE;

                float centerZ =
                    (zi + 0.5 + (rnd3 - 0.5) * 0.65)
                    * Z_SIZE;

                float da = atan(
                    sin(angle - centerA),
                    cos(angle - centerA)
                );

                float dz = z - centerZ;

                float shape =
                    (da * da) / (0.075 * 0.075) +
                    (dz * dz) / (0.24 * 0.24);

                float spot = exp(-shape * 1.5);

                result = max(result, spot);
            }
        }
    }

    return result;
}

// --------------------------------------------------
// ANIMATED COSINE PALETTE
// --------------------------------------------------

vec3 palette(float t) {

    vec3 a = vec3(0.48, 0.45, 0.52);
    vec3 b = vec3(0.48, 0.45, 0.48);
    vec3 c = vec3(1.0, 0.85, 1.0);
    vec3 d = vec3(0.02, 0.18, 0.38);

    return a + b * cos(TAU * (c * t + d));
}

// --------------------------------------------------
// DISTANCE ESTIMATOR
// --------------------------------------------------

float de(vec3 p) {

    float t = uTime;

    // --------------------------------------------------
    // AUDIO INPUTS
    // --------------------------------------------------

    float kick = clamp(uKick, 0.0, 1.0);
    float snare = clamp(uSnare, 0.0, 1.0);
    float voice = clamp(uVoice, 0.0, 1.0);
    float hat = clamp(uHiHat, 0.0, 1.0);

    float kp = clamp(uKickPeak, 0.0, 1.0);
    float sp = clamp(uSnarePeak, 0.0, 1.0);
    float vp = clamp(uVoicePeak, 0.0, 1.0);
    float hp = clamp(uHiHatPeak, 0.0, 1.0);

    float mp = clamp(uMidPeak, 0.0, 1.0);
    float tp = clamp(uTreblePeak, 0.0, 1.0);

    // --------------------------------------------------
    // 1. MID: HORIZONTAL EXPANSION / CONTRACTION
    // --------------------------------------------------

    // El movimiento solo aparece cuando hay actividad
    // en los medios.

    float midOscillation = sin(t * 15.0);

    float widthScale =
        1.0 + mp * midOscillation * PEAK_MID_WIDTH_STRENGTH;

    // --------------------------------------------------
    // 2. TREBLE: VERTICAL EXPANSION / CONTRACTION
    // --------------------------------------------------

    // Frecuencia diferente para evitar sincronizacion.

    float trebleOscillation = sin(t * 19.0 + 1.2);

    float heightScale =
        1.0 + tp * trebleOscillation * PEAK_TREBLE_HEIGHT_STRENGTH;

    // Transformacion independiente de los dos ejes.
    // La geometria mantiene su centro.

    p.x /= widthScale;
    p.y /= heightScale;

    // --------------------------------------------------
    // ORIGINAL SPIRAL GEOMETRY
    // --------------------------------------------------

    float ang = p.z * 0.5;

    mat2 m = rot(ang);

    vec2 q = p.xy * m;

    float r = length(q);
    float a = atan(q.y, q.x);

    float originalAngle = a;

    // --------------------------------------------------
    // KALEIDOSCOPE
    // --------------------------------------------------

    float sector = TAU / 12.0;

    a = abs(
        mod(a + sector * 0.5, sector)
        - sector * 0.5
    );

    // --------------------------------------------------
    // ORIGINAL SCALLOPED TUBE
    // --------------------------------------------------

    float tubeR = 0.55 + 0.30 * (a / (sector * 0.5));

    // --------------------------------------------------
    // LOCAL AUDIO DEFORMATION MAPS
    // --------------------------------------------------

    float kickSpots = localizedSpots(
        originalAngle, p.z, 12.7
    );

    float snareSpots = localizedSpots(
        originalAngle, p.z, 47.2
    );

    float voiceSpots = localizedSpots(
        originalAngle, p.z, 83.5
    );

    float hatSpots = localizedSpots(
        originalAngle, p.z, 126.8
    );

    kickSpots = pow(kickSpots, 1.4);
    snareSpots = pow(snareSpots, 1.4);
    voiceSpots = pow(voiceSpots, 1.5);
    hatSpots = pow(hatSpots, 1.7);

    // --------------------------------------------------
    // 3. KICK: LOCAL INWARD INDENTATIONS
    // --------------------------------------------------

    float kickDrive = clamp(
        kp + kick * 0.18,
        0.0,
        1.0
    );

    float kickIndent =
        kickSpots * kickDrive * PEAK_KICK_STRENGTH;

    tubeR -= kickIndent;

    // --------------------------------------------------
    // 4. SNARE: LOCAL OUTWARD PROTRUSIONS
    // --------------------------------------------------

    float snareDrive = clamp(
        sp + snare * 0.18,
        0.0,
        1.0
    );

    float snareExpansion =
        snareSpots * snareDrive * PEAK_SNARE_STRENGTH;

    tubeR += snareExpansion;

    // --------------------------------------------------
    // 5. VOICE: ORGANIC LOCAL WAVES
    // --------------------------------------------------

    float voiceDrive = clamp(
        vp + voice * 0.15,
        0.0,
        1.0
    );

    float voiceWave =
        sin(p.z * 3.0 + t * 1.2) *
        sin(originalAngle * 17.0 + t * 0.6);

    tubeR +=
        voiceWave *
        voiceSpots *
        voiceDrive *
        PEAK_VOICE_DEFORM_STRENGTH;

    // --------------------------------------------------
    // 6. HIHAT: MICRO SURFACE IRREGULARITIES
    // --------------------------------------------------

    float hatDrive = clamp(
        hp + hat * 0.12,
        0.0,
        1.0
    );

    float hatWave =
        sin(originalAngle * 65.0 + p.z * 9.0 + t * 5.0) *
        cos(p.z * 13.0 - t * 3.0);

    tubeR +=
        hatWave *
        hatSpots *
        hatDrive *
        PEAK_HIHAT_STRENGTH;

    // --------------------------------------------------
    // ORIGINAL RING RADIUS
    // --------------------------------------------------

    float R =
        1.5 + 0.4 * abs(fract(p.z * 0.75) - 0.5);

    // --------------------------------------------------
    // TORUS DISTANCE
    // --------------------------------------------------

    vec2 torus = vec2(r - R, p.z);

    // Compensacion aproximada para el escalado XY.
    float distanceScale = min(widthScale, heightScale);

    return (length(torus) - tubeR) * distanceScale;
}

// --------------------------------------------------
// CAMERA PATH
// --------------------------------------------------

vec3 path(float ti) {

    ti *= 1.2;

    float z = 4.6 - 1.7 * abs(sin(ti * 0.35));

    return vec3(
        sin(ti) * 0.35,
        0.5,
        z
    );
}

// --------------------------------------------------
// NORMAL
// --------------------------------------------------

vec3 normal(vec3 p, float eps) {

    vec2 e = vec2(eps, 0.0);

    return normalize(vec3(
        de(p + e.xyy) - de(p - e.xyy),
        de(p + e.yxy) - de(p - e.yxy),
        de(p + e.yyx) - de(p - e.yyx)
    ));
}

// --------------------------------------------------
// EDGE DETECTION
// --------------------------------------------------

float edge(vec3 p) {

    float e = 0.05;

    float base = de(p);

    float nx = de(p + vec3(e, 0.0, 0.0));
    float ny = de(p + vec3(0.0, e, 0.0));
    float nz = de(p + vec3(0.0, 0.0, e));

    float v =
        abs(nx - base) +
        abs(ny - base) +
        abs(nz - base);

    return clamp(v * 3.5, 0.0, 1.0);
}

// --------------------------------------------------
// BACKGROUND
// --------------------------------------------------

vec3 bgColor(vec3 dir) {

    float s = max(
        0.0,
        dot(dir, normalize(vec3(0.3, 0.6, -1.0)))
    );

    vec3 sky = mix(
        vec3(0.025, 0.015, 0.055),
        vec3(0.12, 0.16, 0.32),
        dir.y * 0.5 + 0.5
    );

    sky += vec3(0.35, 0.45, 0.8)
         * pow(s, 24.0) * 0.7;

    return sky;
}

// --------------------------------------------------
// RAYMARCH
// --------------------------------------------------

vec3 raymarch(vec3 from, vec3 dir) {

    float dAccum = 0.0;

    vec3 col = vec3(0.0);

    for (int i = 0; i < RAY_STEPS; i++) {

        vec3 p = from + dir * dAccum;

        float d = de(p);

        dAccum += d;

        if (d < 0.001 || dAccum > 25.0) break;
    }

    if (dAccum < 25.0) {

        vec3 p = from + dir * dAccum;

        vec3 n = normal(p, 0.0018);

        float ed = edge(p);

        vec3 nrm = n * 0.5 + 0.5;

        // --------------------------------------------------
        // ANIMATED COLOR DISTRIBUTION
        // --------------------------------------------------

        float colorPosition =
            nrm.r * 0.16 +
            nrm.g * 0.22 +
            nrm.b * 0.16 +
            p.z * 0.035;

        // Desplazamiento lento de la paleta.
        float colorTime = uTime * 0.035;

        vec3 base = palette(
            colorPosition + colorTime
        );

        // Iluminacion basada en normales.
        float lighting =
            0.72 + 0.28 * max(n.y, 0.0);

        vec3 cartoon = base * lighting;

        // Contornos oscuros para conservar volumen.
        cartoon *= 1.0 - ed * 0.75;

        // Sutil brillo cromatico.
        float highlight = pow(
            max(dot(n, normalize(vec3(-0.4, 0.7, -0.5))), 0.0),
            5.0
        );

        cartoon += vec3(0.12, 0.18, 0.24) * highlight;

        col = cartoon;

    } else {

        col = bgColor(dir);
    }

    col = pow(
        max(col * BRIGHTNESS, vec3(0.0)),
        vec3(1.0 / GAMMA)
    );

    float lum = dot(
        col,
        vec3(0.299, 0.587, 0.114)
    );

    col = mix(
        vec3(lum),
        col,
        SATURATION
    );

    return col;
}

// --------------------------------------------------
// LIGHTWEIGHT RAYMARCH FOR VOICE BLOOM / BLUR
// --------------------------------------------------

vec3 raymarchSoft(vec3 from, vec3 dir) {

    float dAccum = 0.0;
    vec3 p = from;
    bool hit = false;

    // Muestras reducidas: solo aportan el halo desenfocado.
    for (int i = 0; i < 72; i++) {

        p = from + dir * dAccum;
        float d = de(p);

        if (d < 0.0015) {
            hit = true;
            break;
        }

        dAccum += d;
        if (dAccum > 25.0) break;
    }

    vec3 softCol;

    if (hit) {
        float colorPosition = 0.42 + p.z * 0.035;
        softCol = palette(colorPosition + uTime * 0.035);
        softCol *= 0.82;
    } else {
        softCol = bgColor(dir);
    }

    return pow(
        max(softCol * BRIGHTNESS, vec3(0.0)),
        vec3(1.0 / GAMMA)
    );
}

// --------------------------------------------------
// MAIN
// --------------------------------------------------

void main() {

    vec2 uv = vUv;

    float aspect = uResolution.x / uResolution.y;

    vec2 uv2 = (uv - 0.5) * 2.0;

    uv2.x *= aspect;

    // La rotacion combina bajos, medios y agudos por igual.
    // La suma se normaliza para que las tres bandas a 1.0
    // alcancen exactamente los 6 radianes definidos en la macro.
    float bassAmount = clamp(uBass, 0.0, 1.0);
    float midAmount = clamp(uMid, 0.0, 1.0);
    float trebleAmount = clamp(uTreble, 0.0, 1.0);
    float combinedAudio = clamp(
        (bassAmount + midAmount + trebleAmount) / 3.0,
        0.0,
        1.0
    );
    float sceneRotation = combinedAudio * AUDIO_ROTATION_STRENGTH;
    uv2 = rot(sceneRotation) * uv2;

    float t = uTime * 0.5;

    vec3 camPath = path(t);

    // Encuadre controlado desde la macro CAMERA_FOV_Z.

    vec3 dir = normalize(
        vec3(uv2.x, uv2.y, CAMERA_FOV_Z)
    );

    vec3 from = origin + camPath;

    vec3 col = raymarch(from, dir);

    // --------------------------------------------------
    // VOICE PEAK: SCREEN-SPACE BLUR + BLOOM
    // --------------------------------------------------

    float voicePeak = clamp(uVoicePeak, 0.0, 1.0);
    float voiceFx = smoothstep(PEAK_VOICE_THRESHOLD_MIN, PEAK_VOICE_THRESHOLD_MAX, voicePeak);

    if (voiceFx > 0.001) {

        float blurRadius = 0.0035 + voiceFx * PEAK_VOICE_BLUR_RADIUS;
        vec2 blurX = vec2(blurRadius * aspect, 0.0);
        vec2 blurY = vec2(0.0, blurRadius);

        vec3 blurDir1 = normalize(vec3(uv2 + blurX, CAMERA_FOV_Z));
        vec3 blurDir2 = normalize(vec3(uv2 - blurX, CAMERA_FOV_Z));
        vec3 blurDir3 = normalize(vec3(uv2 + blurY, CAMERA_FOV_Z));
        vec3 blurDir4 = normalize(vec3(uv2 - blurY, CAMERA_FOV_Z));

        vec3 sample1 = raymarchSoft(from, blurDir1);
        vec3 sample2 = raymarchSoft(from, blurDir2);
        vec3 sample3 = raymarchSoft(from, blurDir3);
        vec3 sample4 = raymarchSoft(from, blurDir4);

        vec3 blurred = (sample1 + sample2 + sample3 + sample4) * 0.25;

        // Desenfoque moderado para no perder la silueta principal.
        col = mix(col, blurred, voiceFx * PEAK_VOICE_BLUR_STRENGTH);

        // Bloom selectivo a partir de las zonas luminosas.
        vec3 glow = (
            max(sample1 - vec3(0.46), vec3(0.0)) +
            max(sample2 - vec3(0.46), vec3(0.0)) +
            max(sample3 - vec3(0.46), vec3(0.0)) +
            max(sample4 - vec3(0.46), vec3(0.0))
        ) * 0.25;

        col += glow * voiceFx * PEAK_VOICE_BLOOM_STRENGTH;
    }

    // Dark border.
    vec2 b = abs(uv - 0.5) * 2.0;

    float border = smoothstep(
        0.92,
        1.0,
        max(b.x, b.y)
    );

    col = mix(
        col,
        vec3(0.02, 0.015, 0.04),
        border
    );

    gl_FragColor = vec4(col, 1.0);
}
