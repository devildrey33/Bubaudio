
/*
 * Abstract Glassy Field — Bubaudio Audio Reactive Edition
 * Original concept: Abstract Glassy Field
 *
 * Adaptation:
 * - Shadertoy -> Bubaudio / Three.js ShaderMaterial
 * - GLSL ES 1.00
 * - Procedural replacement for iChannel0 and iChannel1
 * - Audio-reactive organic deformation, lighting and reflections
 */

precision highp float;

varying vec2 vUv;

uniform float uTime;
uniform vec2 uResolution;

// Audio
uniform float uBass;
uniform float uMid;
uniform float uTreble;
uniform float uVolume;

uniform float uBassPeak;
uniform float uMidPeak;
uniform float uTreblePeak;

#define FAR 50.0

float accum;

// ------------------------------------------------------------
// AUDIO RESPONSE
// ------------------------------------------------------------

float bassDrive;
float midDrive;
float trebleDrive;
float volumeDrive;

float bassImpact;
float midImpact;
float trebleImpact;

// ------------------------------------------------------------
// CAMERA PATH
// ------------------------------------------------------------

vec3 camPath(float t) {
    float a = sin(t * 0.11);
    float b = cos(t * 0.14);

    return vec3(
        a * 4.0 - b * 1.5,
        b * 1.7 + a * 1.5,
        t
    );
}

// ------------------------------------------------------------
// PROCEDURAL NOISE
// ------------------------------------------------------------

float n3D(vec3 p) {

    const vec3 s = vec3(7.0, 157.0, 113.0);

    vec3 ip = floor(p);
    p -= ip;

    vec4 h = vec4(0.0, s.yz, s.y + s.z) + dot(ip, s);

    p = p * p * (3.0 - 2.0 * p);

    h = mix(
        fract(sin(mod(h, 6.231589)) * 43758.5453),
        fract(sin(mod(h + s.x, 6.231589)) * 43758.5453),
        p.x
    );

    h.xy = mix(h.xz, h.yw, p.y);

    return mix(h.x, h.y, p.z);
}

// Procedural triplanar texture.
float triNoise(vec3 p, vec3 n) {

    n = max(abs(n) - 0.2, 0.001);
    n /= dot(n, vec3(1.0));

    float tx = n3D(vec3(p.zy * 2.0, p.x * 2.0));
    float ty = n3D(vec3(p.xz * 2.0, p.y * 2.0));
    float tz = n3D(vec3(p.xy * 2.0, p.z * 2.0));

    return tx * n.x + ty * n.y + tz * n.z;
}

// ------------------------------------------------------------
// DISTANCE FIELD
// ------------------------------------------------------------

float map(vec3 p) {

    p.xy -= camPath(p.z).xy;

    // Bass: subtle expansion and contraction.
    float bassScale = 1.0
        + bassDrive * 0.035
        + bassImpact * 0.025;

    p *= bassScale;

    // Mid frequencies: organic surface displacement.
    float midWave = midDrive * 0.022
                  + midImpact * 0.018;

    p += sin(
        p.yzx * 1.7 +
        vec3(
            uTime * 0.55,
            uTime * 0.42,
            -uTime * 0.48
        )
    ) * midWave;

    // Treble: finer, faster surface movement.
    float fineWave = trebleDrive * 0.007
                   + trebleImpact * 0.012;

    p += sin(
        p.zxy * 4.2 +
        vec3(
            -uTime * 1.2,
            uTime * 1.5,
            uTime * 1.1
        )
    ) * fineWave;

    const float TAU = 6.2831853;

    p = cos(
        mod(
            p * 0.315 * 1.25 +
            sin(mod(p.zxy * 0.875 * 1.25, TAU)),
            TAU
        )
    );

    float n = length(p);

    return (n - 1.025) * 1.33;
}

// ------------------------------------------------------------
// AMBIENT OCCLUSION
// ------------------------------------------------------------

float cao(vec3 p, vec3 n) {

    float sca = 1.0;
    float occ = 0.0;

    for (int i = 0; i < 5; i++) {

        float fi = float(i);
        float hr = 0.01 + fi * 0.35 / 4.0;

        float dd = map(n * hr + p);

        occ += (hr - dd) * sca;

        sca *= 0.7;
    }

    return clamp(1.0 - occ, 0.0, 1.0);
}

// ------------------------------------------------------------
// NORMAL
// ------------------------------------------------------------

vec3 nr(vec3 p) {

    const vec2 e = vec2(0.002, 0.0);

    return normalize(vec3(
        map(p + e.xyy) - map(p - e.xyy),
        map(p + e.yxy) - map(p - e.yxy),
        map(p + e.yyx) - map(p - e.yyx)
    ));
}

// ------------------------------------------------------------
// RAYMARCHING
// ------------------------------------------------------------

float trace(vec3 ro, vec3 rd) {

    accum = 0.0;

    float t = 0.0;
    float h = 0.0;

    for (int i = 0; i < 128; i++) {

        h = map(ro + rd * t);

        if (
            abs(h) < 0.001 * (t * 0.25 + 1.0) ||
            t > FAR
        ) {
            break;
        }

        t += h;

        if (abs(h) < 0.35) {
            accum += (0.35 - abs(h)) / 24.0;
        }
    }

    return min(t, FAR);
}

// ------------------------------------------------------------
// SHADOWS
// ------------------------------------------------------------

float sha(
    vec3 ro,
    vec3 rd,
    float start,
    float end,
    float k
) {

    float shade = 1.0;

    const int maxIterationsShad = 24;

    float dist = start;

    for (int i = 0; i < maxIterationsShad; i++) {

        float h = map(ro + rd * dist);

        shade = min(
            shade,
            smoothstep(0.0, 1.0, k * h / dist)
        );

        dist += clamp(h, 0.01, 0.2);

        if (abs(h) < 0.001 || dist > end) {
            break;
        }
    }

    return min(max(shade, 0.0) + 0.4, 1.0);
}

// ------------------------------------------------------------
// PROCEDURAL BUMP MAPPING
// ------------------------------------------------------------

vec3 db(vec3 p, vec3 n, float bf) {

    const vec2 e = vec2(0.001, 0.0);

    float center = triNoise(p, n);

    vec3 g = vec3(
        triNoise(p - e.xyy, n),
        triNoise(p - e.yxy, n),
        triNoise(p - e.yyx, n)
    );

    g = (center - g) / e.x;

    g -= n * dot(n, g);

    return normalize(n + g * bf);
}

// ------------------------------------------------------------
// PROCEDURAL ENVIRONMENT
// ------------------------------------------------------------

vec3 envMap(vec3 rd, vec3 n) {

    float horizon = smoothstep(-0.65, 0.8, rd.y);

    vec3 sky = mix(
        vec3(0.035, 0.025, 0.075),
        vec3(0.12, 0.19, 0.38),
        horizon
    );

    float warmHorizon = exp(-abs(rd.y + 0.12) * 8.0);

    sky += vec3(0.35, 0.12, 0.08) * warmHorizon;

    // Environment bands react to mid and treble.
    float bands = pow(
        max(
            0.0,
            sin(
                rd.x * 9.0 +
                rd.z * 5.0 +
                rd.y * 3.0 +
                uTime * 0.12 +
                midDrive * 0.5
            )
        ),
        12.0
    );

    float detail = n3D(rd * 9.0);

    sky += vec3(0.12, 0.2, 0.42)
         * bands
         * (0.45 + trebleDrive * 0.35);

    sky += vec3(0.12, 0.16, 0.24) * detail * 0.2;

    // Directional highlights.
    float highlight = pow(
        max(dot(rd, normalize(vec3(-0.5, 0.7, 0.4))), 0.0),
        32.0
    );

    sky += vec3(0.65, 0.8, 1.0)
         * highlight
         * (0.7 + trebleDrive * 0.5 + trebleImpact * 0.8);

    // High frequency shimmer.
    float shimmer = pow(
        max(
            sin(
                rd.x * 17.0 -
                rd.y * 11.0 +
                rd.z * 13.0 +
                uTime * 1.7
            ),
            0.0
        ),
        18.0
    );

    sky += vec3(0.18, 0.35, 0.65)
         * shimmer
         * (trebleDrive * 0.12 + trebleImpact * 0.25);

    // Overall volume illumination.
    sky *= 1.0 + volumeDrive * 0.12;

    return smoothstep(0.0, 1.0, sky);
}

// ------------------------------------------------------------
// MAIN
// ------------------------------------------------------------

void main() {

    vec2 fragCoord = vUv * uResolution;

    vec2 u = (
        fragCoord - uResolution * 0.5
    ) / uResolution.y;

    // --------------------------------------------------------
    // AUDIO INPUT
    // --------------------------------------------------------

    bassDrive = clamp(uBass, 0.0, 1.0);
    midDrive = clamp(uMid, 0.0, 1.0);
    trebleDrive = clamp(uTreble, 0.0, 1.0);
    volumeDrive = clamp(uVolume, 0.0, 1.0);

    bassImpact = clamp(uBassPeak, 0.0, 1.0);
    midImpact = clamp(uMidPeak, 0.0, 1.0);
    trebleImpact = clamp(uTreblePeak, 0.0, 1.0);

    // --------------------------------------------------------
    // CAMERA SETUP
    // --------------------------------------------------------

    float speed = 4.0;

    vec3 o = camPath(uTime * speed);

    vec3 lk = camPath(uTime * speed + 0.25);

    vec3 l = camPath(uTime * speed + 2.0)
           + vec3(0.0, 1.0, 0.0);

    float FOV = 3.14159 / 2.0;

    vec3 fwd = normalize(lk - o);

    vec3 rgt = normalize(
        vec3(fwd.z, 0.0, -fwd.x)
    );

    vec3 up = cross(fwd, rgt);

    // --------------------------------------------------------
    // RAY DIRECTION
    // --------------------------------------------------------

    vec3 r = fwd + FOV * (
        u.x * rgt +
        u.y * up
    );

    r = normalize(
        vec3(
            r.xy,
            r.z - length(r.xy) * 0.125
        )
    );

    // --------------------------------------------------------
    // RAYMARCH
    // --------------------------------------------------------

    float t = trace(o, r);

    vec3 col = vec3(0.0);

    if (t < FAR) {

        vec3 p = o + r * t;

        vec3 n = nr(p);

        vec3 svn = n;

        // ----------------------------------------------------
        // BUMP MAPPING
        // ----------------------------------------------------

        float sz = 1.0 / 3.0;

        float bumpStrength = 0.1
                           + trebleDrive * 0.075
                           + trebleImpact * 0.09;

        n = db(
            p * sz,
            n,
            bumpStrength / (1.0 + t * 0.25 / FAR)
        );

        // ----------------------------------------------------
        // LIGHTING
        // ----------------------------------------------------

        l -= p;

        float d = max(length(l), 0.001);

        l /= d;

        float at = 1.0 / (
            1.0 + d * 0.05 + d * d * 0.0125
        );

        float ao = cao(p, n);

        float sh = sha(p, l, 0.04, d, 16.0);

        float di = max(dot(l, n), 0.0);

        // Treble sharpens the specular highlights.
        float specPower = mix(64.0, 92.0, trebleDrive);

        float sp = pow(
            max(dot(reflect(r, n), l), 0.0),
            specPower
        );

        float fr = clamp(
            1.0 + dot(r, n),
            0.0,
            1.0
        );

        // ----------------------------------------------------
        // BASE GLASS COLOR
        // ----------------------------------------------------

        vec3 tx = vec3(0.05);

        float lightBoost = 1.0
                         + volumeDrive * 0.25
                         + midImpact * 0.12;

        col = tx * (di * 0.1 + ao * 0.25)
            + vec3(0.5, 0.7, 1.0)
            * sp
            * (2.0 + trebleDrive * 0.7 + trebleImpact * 1.1)
            + vec3(1.0, 0.7, 0.4)
            * pow(fr, 8.0)
            * (0.25 + bassImpact * 0.12);

        col *= lightBoost;

        // Additional spectral highlight.
        col += vec3(0.22, 0.42, 0.8)
             * sp
             * trebleImpact
             * 0.8;

        // ----------------------------------------------------
        // REFLECTION AND REFRACTION
        // ----------------------------------------------------

        vec3 glassNormal = svn * 0.5 + n * 0.5;

        vec3 refl = envMap(
            normalize(reflect(r, glassNormal)),
            glassNormal
        );

        vec3 refr = envMap(
            normalize(refract(r, glassNormal, 1.0 / 1.35)),
            glassNormal
        );

        vec3 refCol = mix(
            refr,
            refl,
            pow(fr, 5.0)
        );

        float reflectionBoost = 1.0
                              + volumeDrive * 0.15
                              + midImpact * 0.15
                              + trebleImpact * 0.18;

        col += refCol * (
            (di * di * 0.25 + 0.75) + ao * 0.25
        ) * 1.5 * reflectionBoost;

        // ----------------------------------------------------
        // COLOR DEPTH
        // ----------------------------------------------------

        col = mix(
            col.xzy,
            col,
            di * 0.85 + 0.15
        );

        // ----------------------------------------------------
        // ACCUMULATED GLOW
        // ----------------------------------------------------

        vec3 accCol = vec3(1.0, 0.3, 0.1) * accum;

        vec3 gc = pow(
            min(vec3(1.5, 1.0, 1.0) * accum, 1.0),
            vec3(1.0, 2.5, 12.0)
        ) * 0.5 + accCol * 0.5;

        float glowBoost = 12.0
                        + bassDrive * 2.0
                        + bassImpact * 3.0
                        + midImpact * 1.5;

        col += col * gc * glowBoost;

        // ----------------------------------------------------
        // PURPLE ELECTRIC CHARGE
        // ----------------------------------------------------

        float chargeSpeed = 1.0
                          + trebleDrive * 0.35
                          + trebleImpact * 0.8;

        float hi = abs(
            mod(t + uTime * chargeSpeed / 3.0, 8.0) - 4.0
        ) * 2.0;

        vec3 cCol = vec3(0.01, 0.05, 1.0)
                  * col
                  / (0.001 + hi * hi * 0.2);

        float chargeIntensity = 1.0
                              + trebleDrive * 0.35
                              + trebleImpact * 1.5;

        col += mix(
            cCol.yxz,
            cCol,
            n3D(p * 3.0)
        ) * chargeIntensity;

        // ----------------------------------------------------
        // BASS ENERGY IN THE GLASS
        // ----------------------------------------------------

        float bassGlow = bassImpact
                       * (0.5 + 0.5 * sin(uTime * 3.0 + p.z * 2.0));

        col += vec3(0.12, 0.2, 0.55)
             * bassGlow
             * (0.15 + fr * 0.35);

        // ----------------------------------------------------
        // FINAL LIGHTING
        // ----------------------------------------------------

        col *= ao * sh * at;
    }

    // --------------------------------------------------------
    // ATMOSPHERIC FOG
    // --------------------------------------------------------

    vec3 fog = vec3(0.125, 0.04, 0.05)
             * (r.y * 0.5 + 0.5);

    // Subtle spectral color in the distant atmosphere.
    fog += vec3(0.025, 0.045, 0.12)
         * trebleImpact
         * 0.2;

    fog *= 1.0 + volumeDrive * 0.12;

    col = mix(
        col,
        fog,
        smoothstep(0.0, 0.95, t / FAR)
    );

    // --------------------------------------------------------
    // VIGNETTE
    // --------------------------------------------------------

    u = fragCoord / uResolution;

    float vignette = pow(
        16.0 * u.x * u.y
        * (1.0 - u.x)
        * (1.0 - u.y),
        0.125
    ) * 0.5 + 0.5;

    col = mix(
        vec3(0.0),
        col,
        vignette
    );

    // --------------------------------------------------------
    // GAMMA CORRECTION
    // --------------------------------------------------------

    gl_FragColor = vec4(
        sqrt(clamp(col, 0.0, 1.0)),
        1.0
    );
}
