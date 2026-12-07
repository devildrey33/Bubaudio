
// ============================================================================
// Combustible Voronoi — Bubaudio Audio Reactive 2.0
// ----------------------------------------------------------------------------
// Original shader: "Combustible Voronoi"
// Original source: https://www.shadertoy.com/view/4tlSzl
// Original author: Shane
// Original license: CC BY-NC-SA 4.0
// Adapted by: Bubaudio
//
// PHASE 1: Structural reactivity
// PHASE 2: Chromatic reactivity
// ============================================================================

precision highp float;

varying vec2 vUv;

uniform float uTime;
uniform vec2 uResolution;

// Audio
uniform float uBass;
uniform float uMid;
uniform float uTreble;

uniform float uBassPeak;
uniform float uKickPeak;
uniform float uSnarePeak;
uniform float uMidPeak;
uniform float uTreblePeak;

uniform float uVoice;
uniform float uVoicePeak;

uniform float uHiHat;
uniform float uHiHatPeak;

// ============================================================================
// FIRE PALETTE
// ============================================================================

vec3 firePalette(float i)
{
    float T = 1400. + 1300. * i;
    vec3 L = vec3(7.4, 5.6, 4.4);

    L = pow(L, vec3(5)) *
        (exp(1.43876719683e5 / (T * L)) - 1.);

    return 1. - exp(-5e8 / L);
}

// ============================================================================
// HASH
// ============================================================================

vec3 hash33(vec3 p)
{
    float n = sin(dot(p, vec3(7., 157., 113.)));
    return fract(vec3(2097152., 262144., 32768.) * n);
}

// ============================================================================
// 3D VORONOI
// ============================================================================

float voronoi(vec3 p)
{
    vec3 b, r, g = floor(p);
    p = fract(p);

    float d = 1.;

    for (int j = -1; j <= 1; j++)
    {
        for (int i = -1; i <= 1; i++)
        {
            b = vec3(float(i), float(j), -1.);
            r = b - p + hash33(g + b);
            d = min(d, dot(r, r));

            b.z = 0.;
            r = b - p + hash33(g + b);
            d = min(d, dot(r, r));

            b.z = 1.;
            r = b - p + hash33(g + b);
            d = min(d, dot(r, r));
        }
    }

    return d;
}

// ============================================================================
// AUDIO
// ============================================================================

float noiseLayers(in vec3 p)
{
    float bass = clamp(uBass, 0., 1.);
    float mid = clamp(uMid, 0., 1.);
    float treble = clamp(uTreble, 0., 1.);

    float bassPeak = clamp(uBassPeak, 0., 1.);
    float kickPeak = clamp(uKickPeak, 0., 1.);
    float snarePeak = clamp(uSnarePeak, 0., 1.);

    float expansion = bass * .075 + bassPeak * .14;
    float kickDistortion = kickPeak * .16;
    float snareDistortion = snarePeak * .10;
    float fineMovement = treble * .045;

    vec3 t = vec3(0., 0., p.z + uTime * 1.5);

    const int iter = 5;

    float tot = 0.;
    float sum = 0.;
    float amp = 1.;

    for (int i = 0; i < iter; i++)
    {
        float layer = float(i);

        float layerBass = expansion * (1. - layer * .13);
        float layerKick = kickDistortion * (1. - layer * .17);
        float layerSnare = snareDistortion * (.35 + layer * .16);
        float layerTreble = fineMovement * smoothstep(2., 4., layer);

        vec3 q = p;

        q *= 1. + layerBass;

        q += normalize(q + .0001) *
             layerKick *
             sin(q.z * 2.5 + uTime * 3.);

        q.xy += vec2(
            sin(q.z * 3. + uTime * 4.),
            cos(q.z * 2.5 - uTime * 3.5)
        ) * layerSnare;

        q.xy += vec2(
            sin(q.y * 4. + uTime * 2.),
            cos(q.x * 4. - uTime * 2.3)
        ) * layerTreble;

        float layerSpeed = 1.5;

        if (i == 1) layerSpeed += mid * .12;
        if (i == 2) layerSpeed += mid * .22;
        if (i == 3) layerSpeed += mid * .32;
        if (i == 4) layerSpeed += mid * .42 + treble * .12;

        vec3 layerTime = vec3(
            0.,
            0.,
            p.z + uTime * layerSpeed
        );

        tot += voronoi(q + layerTime) * amp;

        p *= 2.;
        t *= 1.5;

        sum += amp;
        amp *= .5;
    }

    return tot / sum;
}

// ============================================================================
// CHROMATIC REACTIVITY
// ============================================================================

vec3 reactiveFireColor(float c, vec3 rd)
{
    float voice = clamp(uVoice, 0., 1.);
    float voicePeak = clamp(uVoicePeak, 0., 1.);

    float hiHat = clamp(uHiHat, 0., 1.);
    float hiHatPeak = clamp(uHiHatPeak, 0., 1.);

    float treblePeak = clamp(uTreblePeak, 0., 1.);
    float midPeak = clamp(uMidPeak, 0., 1.);

    // Base thermal intensity.
    float thermal = c;

    // Voice gradually increases apparent temperature.
    thermal += voice * .16;

    // Mid peaks reinforce orange/yellow combustion.
    thermal += midPeak * .055;

    // White-hot highlights are reserved for vocal peaks.
    thermal += voicePeak * .24;

    vec3 col = firePalette(thermal);

    // Original chromatic composition.
    col = mix(
        col,
        col.zyx * .15 + c * .85,
        min(pow(dot(rd.xy, rd.xy) * 1.2, 1.5), 1.)
    );

    // Voice adds a restrained golden warmth.
    vec3 gold = vec3(1.0, .72, .32);

    col = mix(
        col,
        col * gold * 1.25,
        voice * .20
    );

    // Hi-hat adds cool highlights to the fine structures.
    vec3 cool = vec3(.55, .78, 1.0);

    float fineMask = smoothstep(.16, .55, c);

    col += cool *
           fineMask *
           (hiHat * .055 + treblePeak * .12);

    // Mid peaks add a brief orange incandescent boost.
    col += vec3(1.0, .34, .06) *
           midPeak *
           fineMask *
           .10;

    // White-gold vocal flashes.
    col += vec3(1.0, .88, .66) *
           voicePeak *
           smoothstep(.25, .75, c) *
           .22;

    // Tiny cool sparks driven by hi-hat peaks.
    col += vec3(.72, .88, 1.0) *
           hiHatPeak *
           fineMask *
           .16;

    // Treble peak brightens fine detail.
    col += vec3(.48, .68, 1.0) *
           treblePeak *
           fineMask *
           .10;

    return col;
}

// ============================================================================
// MAIN
// ============================================================================

void main()
{
    vec2 fragCoord = vUv * uResolution;

    vec2 uv = (fragCoord - uResolution.xy * .5) /
              uResolution.y;

    // Original camera movement.
    uv += vec2(
        sin(uTime * .5) * .25,
        cos(uTime * .5) * .125
    );

    vec3 rd = normalize(vec3(
        uv.x,
        uv.y,
        3.1415926535898 / 8.
    ));

    // Original camera roll.
    float cs = cos(uTime * .25);
    float si = sin(uTime * .25);

    rd.xy = rd.xy * mat2(cs, -si, si, cs);

    // Structural reactivity.
    float c = noiseLayers(rd * 2.);

    // Original dust.
    c = max(
        c + dot(hash33(rd) * 2. - 1., vec3(.015)),
        0.
    );

    // Original density shaping.
    c *= sqrt(c) * 1.5;

    // Chromatic reactivity.
    vec3 col = reactiveFireColor(c, rd);

    // Original gamma correction.
    col = pow(col, vec3(1.25));

    gl_FragColor = vec4(
        sqrt(clamp(col, 0., 1.)),
        1.
    );
}
