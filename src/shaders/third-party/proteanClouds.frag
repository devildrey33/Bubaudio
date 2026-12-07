/*
 * Protean Clouds — Bubaudio Audio Reactive Edition
 * Original shader: https://www.shadertoy.com/view/3l23Rh
 * Original author: nimitz (twitter: @stormoid)
 * Original license: CC BY-NC-SA 4.0
 * Adapted by: Bubaudio
 *
 * FEATURES
 * - Original fully procedural 3D animated volumetric clouds.
 * - BassPeak-reactive density and volume expansion.
 * - KickPeak-responsive lighting / fog surge.
 * - MidPeak-responsive color modulation.
 * - TreblePeak-responsive structural turbulence.
 * - SnarePeak geometric shimmer (color flash).
 * - VoicePeak ambient illumination.
 * - Peak-only audio reactivity.
 */

precision highp float;

varying vec2 vUv;

uniform float uTime;
uniform vec2 uResolution;

// AUDIO PEAKS ONLY
uniform float uBassPeak;
uniform float uMidPeak;
uniform float uTreblePeak;
uniform float uKickPeak;
uniform float uSnarePeak;
uniform float uVoicePeak;

mat2 rot(float a) {
    float c = cos(a), s = sin(a);
    return mat2(c, s, -s, c);
}

const mat3 m3 = mat3(
    0.33338, 0.56034, -0.71817,
   -0.87887, 0.32651, -0.15323,
    0.15162, 0.69596, 0.61339
) * 1.93;

float mag2(vec2 p) {
    return dot(p, p);
}

float linstep(float mn, float mx, float x) {
    return clamp((x - mn) / (mx - mn), 0.0, 1.0);
}

float prm1 = 0.0;

// Audio-reactive globals (set in main)
float gBass = 0.0;
float gMid = 0.0;
float gTreble = 0.0;
float gKick = 0.0;
float gSnare = 0.0;
float gVoice = 0.0;

vec2 disp(float t) {
    return vec2(
        sin(t * 0.22),
        cos(t * 0.175)
    ) * 2.0;
}

vec2 map(vec3 p) {
    vec3 p2 = p;

    p2.xy -= disp(p.z).xy;

    p.xy *= rot(
        sin(p.z + uTime) * (0.1 + prm1 * 0.05 + gTreble * 0.08)
        + uTime * 0.09
    );

    float cl = mag2(p2.xy);
    float d = 0.0;

    p *= 0.61;

    float z = 1.0;
    float trk = 1.0;
    float dspAmp = 0.1 + prm1 * 0.2 + gTreble * 0.18;

    for (int i = 0; i < 5; i++) {
        p += sin(
            p.zxy * 0.75 * trk + uTime * trk * 0.8
        ) * dspAmp;

        d -= abs(dot(cos(p), sin(p.yzx)) * z);

        z *= 0.57;
        trk *= 1.4;

        p = p * m3;
    }

    d = abs(d + prm1 * 3.0 + gKick * 0.7) + prm1 * 0.3 - 2.5;

    // Bass expands the volume core
    d -= gBass * 0.45;

    return vec2(d + cl * 0.2 + 0.25 + gBass * 0.15, cl);
}

vec4 render(vec3 ro, vec3 rd, float time) {
    vec4 rez = vec4(0.0);

    const float ldst = 8.0;

    vec3 lpos = vec3(
        disp(time + ldst) * 0.5,
        time + ldst
    );

    float t = 1.5;
    float fogT = 0.0;

    for (int i = 0; i < 130; i++) {
        if (rez.a > 0.99) break;

        vec3 pos = ro + t * rd;

        vec2 mpv = map(pos);

        float den = clamp(mpv.x - 0.3, 0.0, 1.0) * (1.12 + gBass * 0.35);
        float dn = clamp(mpv.x + 2.0, 0.0, 3.0);

        vec4 col = vec4(0.0);

        if (mpv.x > 0.6) {
            col = vec4(
                sin(
                    vec3(5.0, 0.4, 0.2)
                    + mpv.y * 0.1
                    + sin(pos.z * 0.4) * 0.5
                    + 1.8
                    + gMid * 1.4
                ) * 0.5 + 0.5,
                0.08
            );

            col *= den * den * den;

            col.rgb *= linstep(4.0, -2.5, mpv.x) * (2.3 + gKick * 0.9 + gVoice * 0.5);

            float dif = clamp(
                (den - map(pos + 0.8).x) / 9.0,
                0.001,
                1.0
            );

            dif += clamp(
                (den - map(pos + 0.35).x) / 2.5,
                0.001,
                1.0
            );

            col.xyz *= den * (
                vec3(0.005, 0.045, 0.075)
                + 1.5 * vec3(0.033, 0.07, 0.03) * dif
                + vec3(0.05, 0.03, 0.05) * gSnare
            );
        }

        float fogC = exp(t * 0.2 - 2.2 + gKick * 0.35 + gVoice * 0.15);

        col.rgba += vec4(0.06, 0.11, 0.11, 0.1)
            * clamp(fogC - fogT, 0.0, 1.0);

        fogT = fogC;

        rez += col * (1.0 - rez.a);

        t += clamp(0.5 - dn * dn * 0.05, 0.09, 0.3) * (1.0 + gTreble * 0.25);
    }

    return clamp(rez, 0.0, 1.0);
}

float getsat(vec3 c) {
    float mi = min(min(c.x, c.y), c.z);
    float ma = max(max(c.x, c.y), c.z);

    return (ma - mi) / (ma + 1e-7);
}

vec3 iLerp(vec3 a, vec3 b, float x) {
    vec3 ic = mix(a, b, x) + vec3(1e-6, 0.0, 0.0);

    float sd = abs(
        getsat(ic) - mix(getsat(a), getsat(b), x)
    );

    vec3 dir = normalize(vec3(
        2.0 * ic.x - ic.y - ic.z,
        2.0 * ic.y - ic.x - ic.z,
        2.0 * ic.z - ic.x - ic.y
    ));

    float lgt = dot(vec3(1.0), ic);
    float ff = dot(dir, normalize(ic));

    ic += 1.5 * dir * sd * ff * lgt;

    return clamp(ic, 0.0, 1.0);
}

void main() {
    vec2 q = vUv;

    vec2 p = (vUv * uResolution - 0.5 * uResolution)
        / uResolution.y;

    float time = uTime * 3.0;

    gBass = clamp(uBassPeak, 0.0, 1.0);
    gMid = clamp(uMidPeak, 0.0, 1.0);
    gTreble = clamp(uTreblePeak, 0.0, 1.0);
    gKick = clamp(uKickPeak, 0.0, 1.0);
    gSnare = clamp(uSnarePeak, 0.0, 1.0);
    gVoice = clamp(uVoicePeak, 0.0, 1.0);

    vec3 ro = vec3(0.0, 0.0, time);

    ro += vec3(
        sin(uTime) * 0.5,
        0.0,
        0.0
    );

    float dspAmp = 0.85 + gTreble * 0.2;

    ro.xy += disp(ro.z) * dspAmp;

    float tgtDst = 3.5;

    vec3 target = normalize(
        ro - vec3(
            disp(time + tgtDst) * dspAmp,
            time + tgtDst
        )
    );

    vec3 rightdir = normalize(
        cross(target, vec3(0.0, 1.0, 0.0))
    );

    vec3 updir = normalize(
        cross(rightdir, target)
    );

    rightdir = normalize(cross(updir, target));

    vec3 rd = normalize(
        p.x * rightdir + p.y * updir - target
    );

    rd.xy *= rot(-disp(time + 3.5).x * 0.2);

    prm1 = smoothstep(
        -0.4,
        0.4,
        sin(uTime * 0.3)
    );

    vec4 scn = render(ro, rd, time);

    vec3 col = scn.rgb;

    col = iLerp(
        col.bgr,
        col.rgb,
        clamp(1.0 - prm1, 0.05, 1.0)
    );

    // MidPeak shifts the palette / hue balance
    col = mix(col, col.bgr, gMid * 0.35);

    // SnarePeak adds a brief shimmer
    col += vec3(0.12, 0.10, 0.14) * gSnare;

    // KickPeak pushes overall brightness
    col *= 1.0 + gKick * 0.35;

    col = pow(col, vec3(0.55, 0.65, 0.6))
        * vec3(1.0, 0.97, 0.9);

    col *= pow(
        16.0 * q.x * q.y * (1.0 - q.x) * (1.0 - q.y),
        0.12
    ) * 0.7 + 0.3;

    gl_FragColor = vec4(col, 1.0);
}
