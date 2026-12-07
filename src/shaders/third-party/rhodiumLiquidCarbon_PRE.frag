// Rhodium Liquid Carbon — Bubaudio
// Original shader: "Rhodium Liquid Carbon"
// Original source: https://www.shadertoy.com/view/llK3Dy
// Original author: Virgill
// Original license: CC BY-NC-SA 4.0
// Adapted by: Bubaudio

precision highp float;

varying vec2 vUv;

uniform float uTime;
uniform vec2 uResolution;

#define time uTime
#define res uResolution

float bounce;

// ============================================================================
// SIGNED BOX
// ============================================================================

float sdBox(vec3 p, vec3 b)
{
    vec3 d = abs(p) - b;
    return min(max(d.x, max(d.y, d.z)), 0.0) + length(max(d, 0.0));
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

    pR(p.yz, bounce + 0.4 * p.x);

    return sdBox(
        p + vec3(0.0, sin(1.6 * time), 0.0),
        vec3(20.0, 0.05, 1.2)
    ) - 0.4 * noise(8.0 * p + 3.0 * bounce);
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

    return (
        0.5 * clamp(dot(-lig, nor2), 0.0, 1.0)
        + pow(max(dot(reflect(dir2, nor2), lig), 0.0), 8.0)
    );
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
// MAIN — SINGLE PASS
// ============================================================================

void main()
{
    bounce = abs(fract(0.05 * time) - 0.5) * 20.0;

    vec2 fragCoord = vUv * res;
    vec2 uv = fragCoord / res;

    // ------------------------------------------------------------------------
    // CAMERA
    // ------------------------------------------------------------------------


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
        color2 = vec3(
            max(dot(lig, nor), 0.0)
            + pow(max(dot(reflect(dir, nor), lig), 0.0), 16.0)
        );

        color2 *= clamp(softshadow(pos, lig), 0.0, 1.0);

        float t2;

        color2.rgb += refr(
            pos,
            lig,
            dir,
            nor,
            0.9,
            t2,
            nor2
        ) * depth;

        color2 -= clamp(0.1 * t2, 0.0, 1.0);
    }

    // ------------------------------------------------------------------------
    // VOLUMETRIC GLOW
    // ------------------------------------------------------------------------

    float tmp = 0.0;
    float T = 1.0;

    float intensity = 0.1 * -sin(0.209 * time + 1.0) + 0.05;

    for (int i = 0; i < 128; i++)
    {
        float density = 0.0;
        float nebula = noise(org + bounce);

        density = intensity - map(org + 0.5 * nor2) * nebula;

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

    T = clamp(T, 0.0, 1.5);

    color += basecol * exp(4.0 * (0.5 - T) - 0.8);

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

    gl_FragColor = vec4(finalColor, 1.0);
}
