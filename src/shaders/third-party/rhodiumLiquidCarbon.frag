
// ============================================================================
// Rhodium Liquid Carbon — Bubaudio Audio Reactive Edition 2.1
// ----------------------------------------------------------------------------
// Original shader: "Rhodium Liquid Carbon"
// Original source: https://www.shadertoy.com/view/llK3Dy
// Original author: Virgill
// Original license: CC BY-NC-SA 4.0
// Adapted by: Bubaudio
//
// GEOMETRY REACTIVITY
// - Bass: broad organic deformation of the metal surface.
// - KickPeak: propagating concentric shockwaves.
// - KickPeak envelope controls impact intensity and decay.
//
// OTHER AUDIO REACTIVITY
// - Mid / Treble: retained lighting response.
// - SnarePeak: metallic lighting flashes.
// - VoicePeak: warm refraction enhancement.
// - HiHatPeak: fine specular flashes.
//
// MOTION
// - Continuous rotation in one direction.
// - No periodic rotation reversal.
//
// LIGHTING
// - Controlled specular highlights.
// - Soft highlight compression.
// ============================================================================

precision highp float;

varying vec2 vUv;

uniform float uTime;
uniform vec2 uResolution;

// Audio
uniform float uVolume;
uniform float uBass;
uniform float uMid;
uniform float uTreble;

uniform float uBeat;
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

#define time uTime
#define res uResolution

float bounce;

// Audio response variables
float aBass;
float aMid;
float aTreble;

float aKick;
float aSnare;
float aVoice;
float aHiHat;

float aBassPeak;
float aMidPeak;

// ============================================================================
// SIGNED BOX
// ============================================================================

float sdBox(vec3 p, vec3 b)
{
    vec3 d = abs(p) - b;

    return min(max(d.x, max(d.y, d.z)), 0.0)
         + length(max(d, 0.0));
}

// ============================================================================
// ROTATION
// ============================================================================

void pR(inout vec2 p, float a)
{
    p = cos(a) * p + sin(a) * vec2(p.y, -p.x);
}

// ============================================================================
// 3D NOISE (IQ)
// ============================================================================

float noise(vec3 p)
{
    vec3 ip = floor(p);
    p -= ip;

    vec3 s = vec3(7.0, 157.0, 113.0);
    vec4 h = vec4(0.0, s.yz, s.y + s.z) + dot(ip, s);

    p = p * p * (3.0 - 2.0 * p);

    h = mix(
        fract(sin(h) * 43758.5),
        fract(sin(h + s.x) * 43758.5),
        p.x
    );

    h.xy = mix(h.xz, h.yw, p.y);

    return mix(h.x, h.y, p.z);
}

// ============================================================================
// SCENE DISTANCE
// ============================================================================

float map(vec3 p)
{
    p.z -= 1.0;
    p *= 0.9;

    // Continuous rotation. Never reverses direction.
    pR(p.yz, bounce + 0.4 * p.x);

    // ------------------------------------------------------------------------
    // ORIGINAL ORGANIC MOVEMENT
    // ------------------------------------------------------------------------

    float organicWave = sin(
        1.6 * time +
        p.x * 0.12
    );

    // ------------------------------------------------------------------------
    // BASS — LARGE SCALE STRUCTURAL DEFORMATION
    // ------------------------------------------------------------------------

    float bassWave1 = sin(
        1.35 * p.x -
        1.1 * time
    );

    float bassWave2 = sin(
        2.4 * p.x +
        0.8 * p.z +
        0.7 * time
    );

    float bassWave3 = sin(
        0.65 * p.x +
        1.4 * p.z -
        0.55 * time
    );

    float bassDeformation =
        aBass * (
            0.15 * bassWave1 +
            0.085 * bassWave2 +
            0.065 * bassWave3
        );

    // ------------------------------------------------------------------------
    // KICK — PROPAGATING GEOMETRIC SHOCKWAVES
    // ------------------------------------------------------------------------

    float kickRadius = length(vec2(
        p.x * 0.55,
        p.z * 1.6
    ));

    float kickPhase =
        6.0 * kickRadius -
        4.2 * time;

    float kickAttenuation = exp(-0.24 * kickRadius);

    float kickWave = sin(kickPhase);

    float kickWave2 = sin(
        3.2 * kickRadius -
        3.0 * time +
        0.8
    );

    float kickDeformation =
        aKick *
        kickAttenuation *
        (
            0.38 * kickWave +
            0.16 * kickWave2
        );

    // ------------------------------------------------------------------------
    // COMBINED SURFACE DISPLACEMENT
    // ------------------------------------------------------------------------

    float surfaceHeight =
        0.05 * organicWave +
        bassDeformation +
        kickDeformation;

    float distortion = 0.4 * noise(
        8.0 * p +
        3.0 * bounce
    );

    vec3 surfaceP = p;
    surfaceP.y += surfaceHeight;

    return sdBox(
        surfaceP,
        vec3(20.0, 0.05, 1.2)
    ) - distortion;
}

// ============================================================================
// NORMAL
// ============================================================================

vec3 calcNormal(vec3 pos)
{
    float eps = 0.0001;
    float d = map(pos);

    return normalize(vec3(
        map(pos + vec3(eps, 0.0, 0.0)) - d,
        map(pos + vec3(0.0, eps, 0.0)) - d,
        map(pos + vec3(0.0, 0.0, eps)) - d
    ));
}

// ============================================================================
// SPHERE TRACING
// ============================================================================

float castRayx(vec3 ro, vec3 rd)
{
    float function_sign = (map(ro) < 0.0) ? -1.0 : 1.0;

    float precis = 0.0001;
    float h = precis * 2.0;
    float t = 0.0;

    for (int i = 0; i < 120; i++)
    {
        if (abs(h) < precis || t > 12.0)
            break;

        h = function_sign * map(ro + rd * t);
        t += h;
    }

    return t;
}

// ============================================================================
// REFRACTION
// ============================================================================

float refr(
    vec3 pos,
    vec3 lig,
    vec3 dir,
    vec3 nor,
    float angle,
    out float t2,
    out vec3 nor2
)
{
    float h = 0.0;
    t2 = 2.0;

    vec3 dir2 = refract(dir, nor, angle);

    for (int i = 0; i < 50; i++)
    {
        if (abs(h) > 3.0)
            break;

        h = map(pos + dir2 * t2);
        t2 -= h;
    }

    nor2 = calcNormal(pos + dir2 * t2);

    float diffuse = 0.5 * clamp(dot(-lig, nor2), 0.0, 1.0);

    float specular = pow(
        max(dot(reflect(dir2, nor2), lig), 0.0),
        8.0
    );

    float voiceGlow = 0.18 * aVoice;
    float snareGlow = 0.12 * aSnare;

    // Prevent excessive refraction highlights.
    specular = min(specular, 0.75);

    return diffuse + specular * (1.0 + voiceGlow + snareGlow);
}

// ============================================================================
// SOFT SHADOW
// ============================================================================

float softshadow(vec3 ro, vec3 rd)
{
    float sh = 1.0;
    float t = 0.02;
    float h = 0.0;

    for (int i = 0; i < 22; i++)
    {
        if (t > 20.0)
            continue;

        h = map(ro + rd * t);
        sh = min(sh, 4.0 * h / t);
        t += h;
    }

    return sh;
}

// ============================================================================
// MAIN
// ============================================================================

void main()
{
    // ------------------------------------------------------------------------
    // AUDIO RESPONSE
    // ------------------------------------------------------------------------

    aBass = clamp(uBass, 0.0, 1.0);
    aMid = clamp(uMid, 0.0, 1.0);
    aTreble = clamp(uTreble, 0.0, 1.0);

    aKick = clamp(uKickPeak, 0.0, 1.0);
    aSnare = clamp(uSnarePeak, 0.0, 1.0);
    aVoice = clamp(uVoicePeak, 0.0, 1.0);
    aHiHat = clamp(uHiHatPeak, 0.0, 1.0);

    aBassPeak = clamp(uBassPeak, 0.0, 1.0);
    aMidPeak = clamp(uMidPeak, 0.0, 1.0);

    // ------------------------------------------------------------------------
    // CONTINUOUS ORIGINAL ROTATION
    // ------------------------------------------------------------------------

    // Original angular speed, but without the triangular reversal.
    bounce = time;

    // ------------------------------------------------------------------------
    // CAMERA — ORIGINAL
    // ------------------------------------------------------------------------

    vec2 fragCoord = vUv * res;
    vec2 uv = fragCoord / res;

    vec3 dir = normalize(vec3(
        2.0 * fragCoord - res,
        res.y
    ));

    vec3 org = vec3(0.0, 0.0, -3.0);

    // ------------------------------------------------------------------------
    // RAYMARCHING
    // ------------------------------------------------------------------------

    vec3 color = vec3(0.0);
    vec3 color2 = vec3(0.0);

    float t = castRayx(org, dir);

    vec3 pos = org + dir * t;
    vec3 nor = calcNormal(pos);

    // ------------------------------------------------------------------------
    // LIGHTING
    // ------------------------------------------------------------------------

    vec3 lig = normalize(vec3(0.2, 6.0, 0.5));

    float depth = clamp(1.0 - 0.09 * t, 0.0, 1.0);

    vec3 nor2 = vec3(0.0);

    if (t < 12.0)
    {
        float diffuse = max(dot(lig, nor), 0.0);

        float specular = pow(
            max(dot(reflect(dir, nor), lig), 0.0),
            16.0
        );

        // Softer specular response.
        specular = min(specular, 0.65);

        float specularBoost =
            1.0 +
            0.22 * aTreble +
            0.28 * aSnare +
            0.18 * aHiHat;

        color2 = vec3(
            diffuse * 0.85 +
            specular * specularBoost * 0.75
        );

        color2 *= clamp(softshadow(pos, lig), 0.0, 1.0);

        float t2;

        float refraction = refr(
            pos,
            lig,
            dir,
            nor,
            0.9 - 0.035 * aBass,
            t2,
            nor2
        );

        color2.rgb += min(refraction, 1.15) * depth;

        color2 -= clamp(0.1 * t2, 0.0, 1.0);

        float flash = max(aSnare, aHiHat);

        color2 += vec3(1.0, 0.78, 0.42)
                * flash
                * 0.22
                * depth;

        color2 += vec3(1.0, 0.48, 0.16)
                * aVoice
                * 0.12
                * depth;
    }

    // ------------------------------------------------------------------------
    // VOLUMETRIC GLOW
    // ------------------------------------------------------------------------

    float tmp = 0.0;
    float T = 1.0;

    float intensity =
        0.1 * -sin(0.209 * time + 1.0) +
        0.05;

    intensity *=
        1.0 +
        0.55 * aBass +
        0.65 * aKick +
        0.25 * aBassPeak;

    intensity +=
        0.025 * aSnare +
        0.018 * aVoice;

    for (int i = 0; i < 128; i++)
    {
        float density = 0.0;

        float nebula = noise(org + bounce);

        density = intensity -
                  map(org + 0.5 * nor2) * nebula;

        if (density > 0.0)
        {
            tmp = density / 128.0;
            T *= 1.0 - tmp * 100.0;

            if (T <= 0.0)
                break;
        }

        org += dir * 0.078;
    }

    // ------------------------------------------------------------------------
    // COLOR
    // ------------------------------------------------------------------------

    vec3 basecol = vec3(
        1.0,
        1.0 / 4.0,
        1.0 / 16.0
    );

    basecol *=
        1.0 +
        0.18 * aBass +
        0.25 * aKick;

    vec3 trebleColor = vec3(1.0, 0.78, 0.48)
                     * aTreble
                     * 0.08;

    T = clamp(T, 0.0, 1.5);

    color += basecol * exp(4.0 * (0.5 - T) - 0.8);

    color += trebleColor * (1.0 - T);

    color2 *= depth;

    color2 += (
        (1.0 - depth)
        * noise(6.0 * dir + 0.3 * time)
        * 0.1
    );

    // ------------------------------------------------------------------------
    // FINAL COMPOSITION
    // ------------------------------------------------------------------------

    vec3 finalColor = (color + 0.8 * color2) * 1.3;

    float peakFlash = max(
        max(aKick, aSnare),
        max(aVoice, aHiHat)
    );

    finalColor +=
        vec3(1.0, 0.72, 0.38) *
        peakFlash *
        0.055;

    // ------------------------------------------------------------------------
    // SOFT HIGHLIGHT COMPRESSION
    // ------------------------------------------------------------------------

    // Preserve darker values while gently compressing over-bright regions.
    vec3 excess = max(finalColor - vec3(0.75), vec3(0.0));

    finalColor -= excess * (0.28 * excess) /
                  (vec3(1.0) + 0.28 * excess);

    gl_FragColor = vec4(finalColor, 1.0);
}
