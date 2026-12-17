/* Versión monstruo */ 
/*
 * Black Hole with Accretion Disk — Bubaudio Edition
 * Original shader: set111 — Shadertoy tsBXW3
 * GLSL ES 1.00 — Three.js ShaderMaterial
 *
 * UNIVERSES:
 * 0 — Original cosmic
 * 1 — Celestial
 * 2 — Emerald Crystal Architecture
 * 3 — Magma
 *
 * Camera sequence: 0 -> 1 -> 2 -> 3 -> 0
 */

precision highp float;

varying vec2 vUv;

uniform float uTime;
uniform vec2 uResolution;
uniform sampler2D uWaveform;

uniform float uKickPeak;
uniform float uSnarePeak;
uniform float uHiHatPeak;
uniform float uVoicePeak;

uniform float uEvent;
uniform float uEventTime;
uniform float uEventScore;

// ============================================================================
// QUALITY AND CAMERA
// ============================================================================

#define AA 1
#define BASE_SPEED 3.0
#define _Steps 12.
#define _Size 0.3

#define CAMERA_EIGHT_SPEED 0.18
#define CAMERA_EIGHT_RADIUS 12.0
#define CAMERA_EIGHT_VERTICAL_SCALE 0.50
#define CAMERA_PASS_OFFSET_X 0.01
#define CAMERA_PASS_OFFSET_Y 0.01
#define CAMERA_DISTANCE 15.0
#define CAMERA_HEIGHT 0.0
#define CAMERA_ROLL_SPEED 0.135

#define CAMERA_EVENT_ROTATION_DEGREES 360.0
#define CAMERA_EVENT_ROTATION_DURATION 0.25

// Three synchronized global effects, triggered on events 2, 5, 8, 11, ...
#define GLOBAL_EVENT_FIRST 2.0
#define GLOBAL_EVENT_INTERVAL 3.0
#define GLOBAL_EVENT_WAVE_DURATION 2.0
#define GLOBAL_EVENT_WAVE_STRENGTH 0.122
#define GLOBAL_EVENT_WAVE_FREQUENCY 34.0

#define UNIVERSE_TRANSITION_WIDTH 0.12

#define KICK_HOLE_WIDTH 0.40
#define SNARE_HOLE_HEIGHT 0.40

// ============================================================================
// AUDIO PARAMETERS
// ============================================================================

#define U0_HIHAT_NEBULA_GAIN 3.0
#define U0_VOICE_STAR_GAIN 4.5
#define U0_DISK_HIHAT_BRIGHTNESS_GAIN 0.75
#define U0_DISK_HIHAT_SPEED 18.0

#define U1_HIHAT_NEBULA_GAIN 5.5
#define U1_VOICE_STAR_GAIN 0.6
#define U1_DISK_HIHAT_BRIGHTNESS_GAIN 0.75
#define U1_DISK_HIHAT_SPEED 18.0

#define U2_HIHAT_EDGE_GAIN 1.5
#define U2_VOICE_FACET_GAIN 1.8
#define U2_KICK_DEFORM 0.16
#define U2_SNARE_FRACTURE_GAIN 2.2
#define U2_DISK_HIHAT_BRIGHTNESS_GAIN 0.85
#define U2_DISK_HIHAT_SPEED 20.0

#define U3_KICK_EXPLOSION_GAIN 2.2
#define U3_SNARE_SHOCK_GAIN 1.7
#define U3_HIHAT_EMBER_GAIN 2.5
#define U3_VOICE_LAVA_GAIN 1.8
#define U3_DISK_HIHAT_BRIGHTNESS_GAIN 0.70
#define U3_DISK_HIHAT_SPEED 24.0

// ============================================================================
// MAGMA
// ============================================================================

#define MAGMA_FLOW_SPEED 0.12
#define MAGMA_NOISE_SCALE 2.8
#define MAGMA_DETAIL_SCALE 8.0
#define MAGMA_CLOUD_INTENSITY 0.58
#define MAGMA_CRACK_INTENSITY 0.95
#define MAGMA_EMBER_DENSITY 0.965
#define MAGMA_EMBER_SIZE 0.075
#define MAGMA_EXPLOSION_SCALE 5.0
#define MAGMA_EXPLOSION_GLOW 0.35

#define MAGMA_OVERALL_BRIGHTNESS 0.80
#define MAGMA_EMBER_BRIGHTNESS 0.75

// ============================================================================
// OSCILLOSCOPE
// ============================================================================

#define OSCILLOSCOPE_RADIUS 5.8
#define OSCILLOSCOPE_AMPLITUDE 1.42
#define OSCILLOSCOPE_WIDTH 0.12
#define OSCILLOSCOPE_GLOW 0.65
#define OSCILLOSCOPE_BRIGHTNESS 1.5
#define OSCILLOSCOPE_COLOR_MIX 0.28

// ============================================================================
// STARS AND NEBULAE
// ============================================================================

#define NEBULA_INTENSITY 0.037
#define BLACK_STAR_THRESHOLD 0.988
#define BLACK_STAR_GRID_SCALE 240.0
#define BLACK_STAR_SIZE_MIN 0.055
#define BLACK_STAR_SIZE_MAX 0.110
#define BLACK_STAR_GLOW 0.25

#define WHITE_STAR_THRESHOLD 0.972
#define WHITE_STAR_GRID_SCALE 190.0
#define WHITE_STAR_SIZE_MIN 0.13
#define WHITE_STAR_SIZE_MAX 0.22
#define WHITE_STAR_GLOW 0.55
#define WHITE_BG_BRIGHTNESS 0.90
#define WHITE_NEBULA_INTENSITY 0.82
#define WHITE_STAR_HALO 0.28
#define WHITE_STAR_CORE 1.0

// ============================================================================
// EMERALD CRYSTAL ARCHITECTURE
// ============================================================================

#define EMERALD_BACK_SCALE 9.0
#define EMERALD_MID_SCALE 17.0
#define EMERALD_FRONT_SCALE 29.0

#define EMERALD_JITTER 0.76

#define EMERALD_PANEL_PROBABILITY 0.115
#define EMERALD_PANEL_OPACITY 1.0

#define EMERALD_EDGE_WIDTH 0.045
#define EMERALD_EDGE_GLOW 0.035
#define EMERALD_EDGE_CORE 0.010

#define EMERALD_BACKGROUND 0.012

#define EMERALD_BACK_STRENGTH 0.85
#define EMERALD_MID_STRENGTH 0.95
#define EMERALD_FRONT_STRENGTH 1.15

// ============================================================================
// HASH AND NOISE
// ============================================================================

float hash(float x)
{
    return fract(sin(x) * 152754.742);
}

float hash(vec2 x)
{
    return hash(x.x + hash(x.y));
}

float value(vec2 p, float f)
{
    float bl = hash(floor(p * f));
    float br = hash(floor(p * f + vec2(1.0, 0.0)));
    float tl = hash(floor(p * f + vec2(0.0, 1.0)));
    float tr = hash(floor(p * f + vec2(1.0, 1.0)));

    vec2 fr = fract(p * f);
    fr = (3.0 - 2.0 * fr) * fr * fr;

    return mix(mix(bl, br, fr.x), mix(tl, tr, fr.x), fr.y);
}

float fbm(vec2 p)
{
    float result = 0.0;
    float amplitude = 0.5;

    for(int i = 0; i < 5; i++)
    {
        result += value(p, 3.0) * amplitude;
        p *= 2.03;
        amplitude *= 0.5;
    }

    return result;
}

// ============================================================================
// PROCEDURAL NEBULAE
// ============================================================================

vec3 proceduralNebula(vec2 uv)
{
    vec2 p = uv * 1.8;

    float warp1 = fbm(p + vec2(2.4, 1.7));
    float warp2 = fbm(p + vec2(7.1, 3.2));

    vec2 warped = p + vec2(warp1 - 0.5, warp2 - 0.5) * 0.65;

    float cloud1 = fbm(warped * 2.0 + vec2(1.3, 4.7));
    float cloud2 = fbm(warped * 3.2 + vec2(8.2, 2.1));
    float cloud3 = fbm(warped * 5.0 + vec2(3.4, 9.1));

    float clouds = cloud1 * 0.55 + cloud2 * 0.30 + cloud3 * 0.15;

    float density = smoothstep(0.43, 0.76, clouds);
    density *= smoothstep(0.32, 0.52, cloud1);
    density = pow(density, 1.5);

    float detail = fbm(warped * 9.0 + vec2(5.2, 1.8));
    density *= 0.75 + detail * 0.5;

    vec3 purple = vec3(0.22, 0.055, 0.38);
    vec3 blue = vec3(0.035, 0.12, 0.42);
    vec3 cyan = vec3(0.025, 0.24, 0.34);
    vec3 pink = vec3(0.42, 0.075, 0.20);

    vec3 color = mix(purple, blue, cloud2);
    color = mix(color, cyan, smoothstep(0.58, 0.85, cloud3));
    color = mix(color, pink, smoothstep(0.65, 0.88, cloud1));

    return color * density * NEBULA_INTENSITY;
}

// ============================================================================
// PROCEDURAL STAR FIELD
// ============================================================================

vec3 starField(
    vec2 uv,
    float threshold,
    float gridScale,
    float sizeMin,
    float sizeMax,
    float glowStrength
)
{
    vec2 p = uv * gridScale;
    vec2 cell = floor(p);
    vec2 local = fract(p);

    vec3 stars = vec3(0.0);

    for(int y = -1; y <= 1; y++)
    {
        for(int x = -1; x <= 1; x++)
        {
            vec2 neighbor = vec2(float(x), float(y));
            vec2 id = cell + neighbor;

            float presence = step(threshold, hash(id));

            vec2 randomPos = vec2(
                hash(id + vec2(17.1, 3.7)),
                hash(id + vec2(7.2, 19.3))
            );

            vec2 starPos = neighbor + mix(vec2(0.2), vec2(0.8), randomPos);
            float d = length(local - starPos);

            float randomSize = hash(id + vec2(5.3, 11.7));
            float radius = mix(sizeMin, sizeMax, randomSize);

            float core = 1.0 - smoothstep(radius * 0.12, radius * 0.75, d);
            float halo = exp(-d * d / (radius * radius * 9.0));

            float brightness = mix(0.55, 1.0, hash(id + vec2(31.7, 9.2)));
            float colorVariation = hash(id + vec2(13.4, 27.1));

            vec3 starColor = mix(
                vec3(1.0, 0.82, 0.68),
                vec3(0.62, 0.79, 1.0),
                colorVariation
            );

            stars += starColor * (core + halo * glowStrength)
                * presence * brightness;
        }
    }

    return stars;
}

// ============================================================================
// SHARED SPACE PROJECTION
// ============================================================================

void calculateSpace(
    vec3 ray,
    float starThreshold,
    float starGridScale,
    float starSizeMin,
    float starSizeMax,
    float starGlow,
    out vec3 nebulae,
    out vec3 stars
)
{
    ray = normalize(ray);

    vec3 weights = pow(abs(ray), vec3(4.0));
    weights /= max(weights.x + weights.y + weights.z, 0.0001);

    vec2 uvX = ray.zy;
    vec2 uvY = ray.xz;
    vec2 uvZ = ray.xy;

    nebulae =
          proceduralNebula(uvX * 1.5) * weights.x
        + proceduralNebula(uvY * 1.5) * weights.y
        + proceduralNebula(uvZ * 1.5) * weights.z;

    vec2 starUV = ray.xy;

    if(abs(ray.x) > 0.5)
        starUV.x = ray.z;
    else if(abs(ray.y) > 0.5)
        starUV.y = ray.z;

    stars = starField(
        starUV,
        starThreshold,
        starGridScale,
        starSizeMin,
        starSizeMax,
        starGlow
    );
}

// ============================================================================
// UNIVERSE 0 — ORIGINAL
// ============================================================================

vec3 universe0(vec3 ray)
{
    vec3 nebulae;
    vec3 stars;

    calculateSpace(
        ray,
        BLACK_STAR_THRESHOLD,
        BLACK_STAR_GRID_SCALE,
        BLACK_STAR_SIZE_MIN,
        BLACK_STAR_SIZE_MAX,
        BLACK_STAR_GLOW,
        nebulae,
        stars
    );

    nebulae *= 1.0 + clamp(uHiHatPeak, 0.0, 1.0) * U0_HIHAT_NEBULA_GAIN;
    stars *= 1.0 + clamp(uVoicePeak, 0.0, 1.0) * U0_VOICE_STAR_GAIN;

    return nebulae + stars;
}

// ============================================================================
// UNIVERSE 1 — CELESTIAL
// ============================================================================

vec3 universe1(vec3 ray)
{
    vec3 nebulae;
    vec3 stars;

    calculateSpace(
        ray,
        WHITE_STAR_THRESHOLD,
        WHITE_STAR_GRID_SCALE,
        WHITE_STAR_SIZE_MIN,
        WHITE_STAR_SIZE_MAX,
        WHITE_STAR_GLOW,
        nebulae,
        stars
    );

    nebulae *= 1.0 + clamp(uHiHatPeak, 0.0, 1.0) * U1_HIHAT_NEBULA_GAIN;

    float nebulaMaximum = max(max(nebulae.r, nebulae.g), nebulae.b);
    float nebulaLevel = clamp(nebulaMaximum / (NEBULA_INTENSITY * 0.30), 0.0, 1.0);

    float cloudDensity = smoothstep(0.08, 0.72, nebulaLevel);
    cloudDensity *= WHITE_NEBULA_INTENSITY;

    vec3 nebulaTint = nebulae / max(nebulaMaximum, 0.00001);

    vec3 pastelColor = vec3(0.72, 0.70, 0.88);
    pastelColor = mix(pastelColor, vec3(0.62, 0.76, 0.96),
        smoothstep(0.20, 0.70, nebulaTint.b));
    pastelColor = mix(pastelColor, vec3(0.58, 0.88, 0.89),
        smoothstep(0.35, 0.85, nebulaTint.g));
    pastelColor = mix(pastelColor, vec3(0.96, 0.68, 0.82),
        smoothstep(0.40, 0.85, nebulaTint.r));

    vec3 celestialColor = vec3(
        WHITE_BG_BRIGHTNESS,
        WHITE_BG_BRIGHTNESS + 0.005,
        WHITE_BG_BRIGHTNESS + 0.025
    );

    celestialColor = mix(celestialColor, pastelColor, cloudDensity * 0.68);

    float cloudCore = smoothstep(0.48, 0.95, nebulaLevel);
    celestialColor += pastelColor * cloudCore * 0.075;
    celestialColor += vec3(0.012, 0.009, 0.025) * cloudDensity;

    stars *= 1.0 + clamp(uVoicePeak, 0.0, 1.0) * U1_VOICE_STAR_GAIN;

    float starIntensity = max(max(stars.r, stars.g), stars.b);
    float starHaloMask = smoothstep(0.008, 0.20, starIntensity);

    celestialColor = mix(
        celestialColor,
        vec3(0.67, 0.76, 0.96),
        starHaloMask * WHITE_STAR_HALO
    );

    float starCoreMask = smoothstep(0.35, 0.85, starIntensity);

    celestialColor = mix(
        celestialColor,
        vec3(0.018, 0.035, 0.095),
        starCoreMask * WHITE_STAR_CORE
    );

    celestialColor = clamp(celestialColor, 0.0, 1.0);

    return pow(max(celestialColor, vec3(0.0)), vec3(1.6666667));
}

// ============================================================================
// EMERALD — VORONOI
// ============================================================================

vec3 emeraldVoronoi(vec2 p, float jitter)
{
    vec2 baseCell = floor(p);
    vec2 local = fract(p);

    float nearest = 10.0;
    float secondNearest = 10.0;
    vec2 nearestId = vec2(0.0);

    for(int y = -1; y <= 1; y++)
    {
        for(int x = -1; x <= 1; x++)
        {
            vec2 offset = vec2(float(x), float(y));
            vec2 id = baseCell + offset;

            vec2 randomPoint = vec2(
                hash(id + vec2(17.13, 9.71)),
                hash(id + vec2(4.27, 31.83))
            );

            vec2 point = offset + vec2(0.5)
                + (randomPoint - 0.5) * jitter;

            float d = length(local - point);

            if(d < nearest)
            {
                secondNearest = nearest;
                nearest = d;
                nearestId = id;
            }
            else if(d < secondNearest)
            {
                secondNearest = d;
            }
        }
    }

    return vec3(
        secondNearest - nearest,
        hash(nearestId + vec2(8.17, 19.31)),
        nearest
    );
}

// ============================================================================
// EMERALD — CRYSTAL PLATE
// ============================================================================

vec3 emeraldCrystalPlate(
    vec2 p,
    float jitter,
    float layer,
    vec3 darkColor,
    vec3 glassColor,
    vec3 edgeColor,
    out float plateMask
)
{
    vec3 vor = emeraldVoronoi(p, jitter);

    float edgeDistance = vor.x;
    float identity = vor.y;
    float centerDistance = vor.z;

    float selected = step(1.0 - EMERALD_PANEL_PROBABILITY, identity);
    float interior = smoothstep(0.018, 0.075, edgeDistance);

    float bevel = smoothstep(0.0, 0.10, edgeDistance)
        - smoothstep(0.10, 0.19, edgeDistance);

    float facet = 0.5 + 0.5 * sin(
        p.x * 1.7 + p.y * 1.15 + identity * 18.0 + layer
    );

    float centerShade = smoothstep(0.0, 0.85, centerDistance);
    float surfaceVariation = 0.72 + facet * 0.24 + centerShade * 0.16;

    vec3 glass = glassColor * surfaceVariation;
    glass += edgeColor * bevel * 0.22;

    vec3 surface = mix(darkColor, glass, selected);

    plateMask = selected * EMERALD_PANEL_OPACITY;

    float innerFacet = smoothstep(0.34, 0.88, facet)
        * interior * selected;

    surface += edgeColor * innerFacet * 0.18;

    return surface;
}

// ============================================================================
// EMERALD — LUMINOUS EDGES
// ============================================================================

vec3 emeraldCrystalEdges(
    vec2 p,
    float jitter,
    float layer,
    vec3 edgeColor,
    float intensity
)
{
    vec3 vor = emeraldVoronoi(p, jitter);

    float edgeDistance = vor.x;
    float identity = vor.y;

    float core = 1.0 - smoothstep(
        EMERALD_EDGE_CORE * 0.35,
        EMERALD_EDGE_CORE,
        edgeDistance
    );

    float halo = exp(-edgeDistance / EMERALD_EDGE_GLOW);

    float pulse = 0.82 + 0.18 * sin(
        uTime * (1.2 + layer * 0.25)
        + identity * 25.0
    );

    float hiHat = clamp(uHiHatPeak, 0.0, 1.0);
    float snare = clamp(uSnarePeak, 0.0, 1.0);

    float audioBoost = 1.0
        + hiHat * U2_HIHAT_EDGE_GAIN
        + snare * U2_SNARE_FRACTURE_GAIN * 0.25;

    float fracture = 1.0 + snare * 1.3
        * smoothstep(0.015, 0.12, edgeDistance);

    vec3 result = edgeColor
        * (core * 1.6 + halo * 0.55)
        * pulse * intensity * audioBoost * fracture;

    return result;
}

// ============================================================================
// EMERALD — LAYER COMPOSITION
// ============================================================================

vec3 emeraldLayer(
    vec2 uv,
    float scale,
    float rotation,
    vec2 offset,
    float layer,
    float jitter,
    vec3 darkColor,
    vec3 glassColor,
    vec3 edgeColor,
    float strength,
    out float plateAlpha
)
{
    float c = cos(rotation);
    float s = sin(rotation);

    vec2 p = uv * scale;
    p = mat2(c, -s, s, c) * p;
    p += offset;

    vec3 plate = emeraldCrystalPlate(
        p, jitter, layer, darkColor, glassColor, edgeColor, plateAlpha
    );

    vec3 edges = emeraldCrystalEdges(
        p, jitter, layer, edgeColor, strength
    );

    float voice = clamp(uVoicePeak, 0.0, 1.0);

    float facetLight = 0.5 + 0.5 * sin(
        p.x * 2.4 - p.y * 1.8 + uTime * 0.35
    );

    plate += glassColor * facetLight
        * voice * U2_VOICE_FACET_GAIN * 0.22
        * plateAlpha;

    return plate * strength + edges;
}

// ============================================================================
// EMERALD — COMPLETE CRYSTAL ARCHITECTURE
// ============================================================================

vec3 emeraldTiles(vec2 uv, out float panelCoverage)
{
    float kick = clamp(uKickPeak, 0.0, 1.0);
    float snare = clamp(uSnarePeak, 0.0, 1.0);
    float hiHat = clamp(uHiHatPeak, 0.0, 1.0);
    float voice = clamp(uVoicePeak, 0.0, 1.0);

    float alphaBack;
    float alphaMid;
    float alphaFront;

    vec2 baseUV = uv * 6.5;

    baseUV += vec2(
        sin(uTime * 0.018),
        cos(uTime * 0.015)
    ) * 0.25;

    vec3 baseVor = emeraldVoronoi(baseUV, 0.72);

    float baseEdge = 1.0 - smoothstep(0.006, 0.042, baseVor.x);

    float baseFacet = 0.5 + 0.5 * sin(
        baseUV.x * 1.7 + baseUV.y * 1.3
        + baseVor.y * 18.0 + uTime * 0.12
    );

    float baseShade = 0.65 + baseFacet * 0.35;

    vec3 color = vec3(0.001, 0.009, 0.004);
    color += vec3(0.004, 0.055, 0.019) * baseShade * 0.55;
    color += vec3(0.012, 0.24, 0.075) * baseEdge * 0.42;

    // Back layer — large jade tiles.
    vec2 backOffset = vec2(
        sin(uTime * 0.025) * 1.5 + 11.3,
        cos(uTime * 0.021) * 1.2 + 5.7
    );

    vec3 backLayer = emeraldLayer(
        uv, EMERALD_BACK_SCALE, 0.12, backOffset,
        0.0, 0.76,
        vec3(0.001, 0.009, 0.004),
        vec3(0.008, 0.105, 0.035),
        vec3(0.015, 0.38, 0.12),
        EMERALD_BACK_STRENGTH * (1.0 + kick * 1.5),
        alphaBack
    );

    // Middle layer — medium emerald tiles.
    vec2 midOffset = vec2(
        cos(uTime * 0.019) * 1.7 + 27.4,
        sin(uTime * 0.023) * 1.4 + 16.8
    );

    vec3 midLayer = emeraldLayer(
        uv, EMERALD_MID_SCALE, 0.48, midOffset,
        1.0, 0.76,
        vec3(0.001, 0.012, 0.004),
        vec3(0.008, 0.19, 0.055),
        vec3(0.018, 0.68, 0.20),
        EMERALD_MID_STRENGTH * (1.0 + kick * 0.65 + snare * 2.0),
        alphaMid
    );

    // Front layer — fine green foreground tiles.
    vec2 frontOffset = vec2(
        sin(uTime * 0.017) * 2.0 + 43.1,
        cos(uTime * 0.020) * 1.8 + 31.6
    );

    vec3 frontLayer = emeraldLayer(
        uv, EMERALD_FRONT_SCALE, -0.34, frontOffset,
        2.0, 0.82,
        vec3(0.001, 0.018, 0.006),
        vec3(0.012, 0.32, 0.095),
        vec3(0.025, 1.0, 0.28),
        EMERALD_FRONT_STRENGTH * (1.0 + kick * 0.75 + snare * 1.7),
        alphaFront
    );

    // Composite from back to front.
    color = mix(color, backLayer, alphaBack);
    color = mix(color, midLayer, alphaMid);
    color = mix(color, frontLayer, alphaFront);

    color += backLayer * (0.08 + hiHat * 0.12);
    color += midLayer * (0.10 + snare * 0.12);
    color += frontLayer * (0.12 + hiHat * 0.20);

    float internalLight = 0.5 + 0.5 * sin(
        uv.x * 12.0 + uv.y * 9.0 + uTime * 0.45
    );

    color += vec3(0.015, 0.20, 0.065)
        * internalLight * voice * U2_VOICE_FACET_GAIN;

    color += vec3(0.008, 0.09, 0.025) * kick * 0.35;

    panelCoverage = max(
        alphaBack,
        max(alphaMid, alphaFront)
    );

    return color;
}

// ============================================================================
// UNIVERSE 2 — EMERALD TRIPLANAR PROJECTION
// ============================================================================

vec3 universe2(vec3 ray, out float panelCoverage)
{
    ray = normalize(ray);

    vec3 weights = pow(abs(ray), vec3(4.0));
    weights /= max(weights.x + weights.y + weights.z, 0.0001);

    vec2 uvX = ray.zy;
    vec2 uvY = ray.xz;
    vec2 uvZ = ray.xy;

    float coverageX;
    float coverageY;
    float coverageZ;

    vec3 tilesX = emeraldTiles(uvX, coverageX);
    vec3 tilesY = emeraldTiles(uvY, coverageY);
    vec3 tilesZ = emeraldTiles(uvZ, coverageZ);

    vec3 tiles =
          tilesX * weights.x
        + tilesY * weights.y
        + tilesZ * weights.z;

    panelCoverage =
          coverageX * weights.x
        + coverageY * weights.y
        + coverageZ * weights.z;

    return tiles;
}

// ============================================================================
// MAGMA — CLOUDS
// ============================================================================

vec3 magmaClouds(vec2 uv)
{
    float time = uTime * MAGMA_FLOW_SPEED;

    vec2 p = uv * MAGMA_NOISE_SCALE;
    p.y -= time;

    float warpA = fbm(p * 1.4 + vec2(2.7, 1.3));
    float warpB = fbm(p * 1.4 + vec2(6.1, 4.8));

    vec2 warped = p + vec2(warpA - 0.5, warpB - 0.5) * 1.15;

    float largeCloud = fbm(warped * 1.8 + vec2(1.7, 3.1));
    float mediumCloud = fbm(warped * 3.8 + vec2(5.4, 2.2));
    float fineCloud = fbm(warped * MAGMA_DETAIL_SCALE + vec2(8.3, 6.7));

    float heat = largeCloud * 0.52 + mediumCloud * 0.32 + fineCloud * 0.16;
    heat += 0.12 * (1.0 - smoothstep(-0.7, 0.8, uv.y));

    float fireMask = pow(smoothstep(0.43, 0.76, heat), 1.25);
    float detail = smoothstep(0.30, 0.78, fineCloud);

    vec3 deepRock = vec3(0.012, 0.003, 0.006);
    vec3 darkRed = vec3(0.16, 0.008, 0.012);
    vec3 lavaRed = vec3(0.68, 0.035, 0.006);
    vec3 orange = vec3(1.0, 0.19, 0.012);
    vec3 hotYellow = vec3(1.0, 0.72, 0.12);

    vec3 color = mix(deepRock, darkRed, smoothstep(0.24, 0.58, heat));
    color = mix(color, lavaRed, smoothstep(0.46, 0.68, heat));
    color = mix(color, orange, smoothstep(0.60, 0.78, heat));
    color = mix(color, hotYellow, smoothstep(0.76, 0.91, heat) * detail);

    return color * fireMask * MAGMA_CLOUD_INTENSITY;
}

// ============================================================================
// MAGMA — CRACKS
// ============================================================================

float magmaCracks(vec2 uv)
{
    vec2 p = uv * 11.0;
    p.y -= uTime * 0.025;

    float n1 = fbm(p * 0.8 + vec2(2.1, 5.7));
    float n2 = fbm(p * 1.7 + vec2(7.2, 1.4));

    vec2 warped = p + vec2(n1 - 0.5, n2 - 0.5) * 1.3;

    float crackNoise = value(warped, 3.0);
    float ridges = 1.0 - abs(crackNoise - 0.5) * 2.0;

    float cracks = smoothstep(0.76, 0.94, ridges);
    float modulation = smoothstep(0.35, 0.70, n1);

    return cracks * modulation;
}

// ============================================================================
// MAGMA — EMBERS
// ============================================================================

vec3 magmaEmbers(vec2 uv)
{
    vec2 p = uv * 95.0;
    p.y -= uTime * 0.22;

    vec2 cell = floor(p);
    vec2 local = fract(p);

    vec3 embers = vec3(0.0);
    float hiHat = clamp(uHiHatPeak, 0.0, 1.0);

    for(int y = -1; y <= 1; y++)
    {
        for(int x = -1; x <= 1; x++)
        {
            vec2 offset = vec2(float(x), float(y));
            vec2 id = cell + offset;

            float presence = step(MAGMA_EMBER_DENSITY, hash(id));
            float randomSeed = hash(id + vec2(13.7, 8.2));

            vec2 point = offset + vec2(
                hash(id + vec2(3.1, 7.4)),
                hash(id + vec2(8.2, 2.6))
            );

            point.x += sin(
                uTime * (0.7 + randomSeed * 1.5) + randomSeed * 20.0
            ) * 0.12;

            float d = length(local - point);
            float radius = MAGMA_EMBER_SIZE * mix(0.45, 1.5, randomSeed);

            float core = 1.0 - smoothstep(radius * 0.15, radius, d);
            float halo = exp(-d * d / (radius * radius * 5.0));

            float flicker = 0.65 + 0.35 * sin(
                uTime * (3.0 + randomSeed * 7.0) + randomSeed * 30.0
            );

            vec3 emberColor = mix(
                vec3(1.0, 0.12, 0.008),
                vec3(1.0, 0.78, 0.20),
                randomSeed
            );

            float intensity = (core + halo * 0.35) * flicker * presence;
            intensity *= 1.0 + hiHat * U3_HIHAT_EMBER_GAIN;

            embers += emberColor * intensity;
        }
    }

    return embers;
}

// ============================================================================
// MAGMA — EXPLOSIONS
// ============================================================================

vec3 magmaExplosions(vec2 uv)
{
    vec3 result = vec3(0.0);

    float kick = clamp(uKickPeak, 0.0, 1.0);
    float snare = clamp(uSnarePeak, 0.0, 1.0);

    for(int i = 0; i < 3; i++)
    {
        float fi = float(i);

        vec2 center = vec2(
            hash(vec2(fi, 4.3)) * 1.6 - 0.8,
            hash(vec2(fi, 8.7)) * 1.2 - 0.6
        );

        float phase = fract(
            uTime * (0.10 + fi * 0.035) + hash(vec2(fi, 12.4))
        );

        float radius = 0.08 + phase * 0.55;
        float distanceToCenter = length(uv - center);
        float ringDistance = abs(distanceToCenter - radius);

        float ring = exp(-ringDistance * MAGMA_EXPLOSION_SCALE);
        float core = exp(-distanceToCenter * distanceToCenter * 35.0);
        float fade = 1.0 - smoothstep(0.72, 1.0, phase);

        float explosion = (
            ring * MAGMA_EXPLOSION_GLOW + core * 0.25
        ) * fade;

        result += vec3(1.0, 0.12, 0.008)
            * explosion
            * (0.25 + kick * U3_KICK_EXPLOSION_GAIN);
    }

    float pulse = fract(uTime * 0.55);
    float shockRadius = 0.12 + pulse * 0.65;
    float shockDistance = abs(length(uv) - shockRadius);

    float shock = exp(-shockDistance * 45.0);
    shock *= 1.0 - smoothstep(0.78, 1.0, pulse);

    result += vec3(1.0, 0.32, 0.045)
        * shock * snare * U3_SNARE_SHOCK_GAIN;

    return result;
}

// ============================================================================
// MAGMA — COMPLETE SURFACE
// ============================================================================

vec3 magmaSurface(vec2 uv)
{
    float kick = clamp(uKickPeak, 0.0, 1.0);
    float voice = clamp(uVoicePeak, 0.0, 1.0);

    vec3 clouds = magmaClouds(uv);
    float cracks = magmaCracks(uv);

    vec3 crackColor = mix(
        vec3(0.75, 0.025, 0.003),
        vec3(1.0, 0.52, 0.045),
        smoothstep(0.45, 0.85, cracks)
    );

    vec3 color = clouds;

    color += crackColor * cracks * MAGMA_CRACK_INTENSITY;
    color *= 1.0 + voice * U3_VOICE_LAVA_GAIN * 0.45;
    color += magmaExplosions(uv) * kick;
    color += magmaEmbers(uv) * MAGMA_EMBER_BRIGHTNESS;

    return color * MAGMA_OVERALL_BRIGHTNESS;
}

// ============================================================================
// UNIVERSE 3 — MAGMA TRIPLANAR
// ============================================================================

vec3 universe3(vec3 ray)
{
    ray = normalize(ray);

    vec3 weights = pow(abs(ray), vec3(4.0));
    weights /= max(weights.x + weights.y + weights.z, 0.0001);

    return
          magmaSurface(ray.zy) * weights.x
        + magmaSurface(ray.xz) * weights.y
        + magmaSurface(ray.xy) * weights.z;
}

// ============================================================================
// UNIVERSE SELECTION
// ============================================================================

vec3 universeByIndex(
    vec3 ray,
    float index,
    out float panelMask,
    out vec3 panelColor
)
{
    panelMask = 0.0;
    panelColor = vec3(0.0);

    if(index < 0.5)
        return universe0(ray);

    if(index < 1.5)
        return universe1(ray);

    if(index < 2.5)
    {
        panelColor = universe2(ray, panelMask);
        return panelColor;
    }

    return universe3(ray);
}

// ============================================================================
// SHARED UNIVERSE TIMING
// ============================================================================

void universeState(
    float cameraPhase,
    out float previous,
    out float current,
    out float blend,
    out float celestialMix,
    out float emeraldMix,
    out float magmaMix
)
{
    float sequence = (cameraPhase + 1.57079632679) / 3.14159265359;
    float segment = mod(floor(sequence), 4.0);
    float transition = fract(sequence);

    blend = smoothstep(0.0, UNIVERSE_TRANSITION_WIDTH, transition);

    previous = mod(segment + 3.0, 4.0);
    current = segment;

    celestialMix = 0.0;
    emeraldMix = 0.0;
    magmaMix = 0.0;

    if(previous > 0.5 && previous < 1.5)
        celestialMix += 1.0 - blend;

    if(current > 0.5 && current < 1.5)
        celestialMix += blend;

    if(previous > 1.5 && previous < 2.5)
        emeraldMix += 1.0 - blend;

    if(current > 1.5 && current < 2.5)
        emeraldMix += blend;

    if(previous > 2.5)
        magmaMix += 1.0 - blend;

    if(current > 2.5)
        magmaMix += blend;
}

// ============================================================================
// CALCULATE CURRENT UNIVERSE
// Emerald panels are composited above the other universe during transitions.
// ============================================================================

vec3 calculateUniverse(
    vec3 ray,
    float cameraPhase,
    out float celestialMix,
    out float emeraldMix,
    out float magmaMix
)
{
    float previous;
    float current;
    float blend;

    universeState(
        cameraPhase,
        previous,
        current,
        blend,
        celestialMix,
        emeraldMix,
        magmaMix
    );

    float previousPanelMask;
    float currentPanelMask;

    vec3 previousPanelColor;
    vec3 currentPanelColor;

    vec3 previousColor = universeByIndex(
        ray, previous, previousPanelMask, previousPanelColor
    );

    vec3 currentColor = universeByIndex(
        ray, current, currentPanelMask, currentPanelColor
    );

    vec3 color = mix(previousColor, currentColor, blend);

    float previousPanelWeight = previousPanelMask * (1.0 - blend);
    float currentPanelWeight = currentPanelMask * blend;

    float panelCoverage = clamp(
        previousPanelWeight + currentPanelWeight,
        0.0,
        1.0
    );

    vec3 panelColor = (
        previousPanelColor * previousPanelWeight
        + currentPanelColor * currentPanelWeight
    ) / max(previousPanelWeight + currentPanelWeight, 0.0001);

    color = mix(color, panelColor, panelCoverage);

    return color;
}

// ============================================================================
// BACKGROUND
// ============================================================================

vec4 background(vec3 ray, float cameraPhase)
{
    float celestialMix;
    float emeraldMix;
    float magmaMix;

    vec3 color = calculateUniverse(
        ray,
        cameraPhase,
        celestialMix,
        emeraldMix,
        magmaMix
    );

    return vec4(color, 1.0);
}

// ============================================================================
// GRAVITATIONAL OSCILLOSCOPE
// ============================================================================

float circularWaveform(vec3 position)
{
    float angle = atan(position.z, position.x);
    float angle01 = fract(angle / 6.28318530718 + 1.0);

    float waveX;

    if(angle01 < 0.5)
        waveX = angle01 * 2.0;
    else
        waveX = 2.0 - angle01 * 2.0;

    float signal = texture2D(
        uWaveform,
        vec2(clamp(waveX, 0.0, 1.0), 0.5)
    ).r;

    return signal * 2.0 - 1.0;
}

vec3 gravitationalOscilloscope(
    vec3 position,
    float radius,
    vec3 plasmaColor
)
{
    float wave = circularWaveform(position);

    float targetRadius = _Size * OSCILLOSCOPE_RADIUS
        + wave * _Size * OSCILLOSCOPE_AMPLITUDE;

    float distanceToWave = abs(radius - targetRadius);
    float lineWidth = _Size * OSCILLOSCOPE_WIDTH;

    float core = 1.0 - smoothstep(
        lineWidth * 0.30,
        lineWidth,
        distanceToWave
    );

    float halo = exp(-distanceToWave / (lineWidth * 3.0));
    float signalEnergy = 0.55 + abs(wave) * 0.45;

    vec3 oscColor = mix(
        vec3(0.08, 0.65, 1.0),
        plasmaColor,
        OSCILLOSCOPE_COLOR_MIX
    );

    vec3 coreColor = mix(oscColor, vec3(0.85, 0.96, 1.0), 0.72);

    vec3 emission = coreColor * core * OSCILLOSCOPE_BRIGHTNESS;
    emission += oscColor * halo * OSCILLOSCOPE_GLOW * 0.65;

    return emission * signalEnergy;
}

// ============================================================================
// ACCRETION DISK
// ============================================================================

vec4 raymarchDisk(
    vec3 ray,
    vec3 zeroPos,
    float speed,
    float celestialMix,
    float emeraldMix,
    float magmaMix
)
{
    vec3 position = zeroPos;
    float lengthPos = length(position.xz);

    float dist = min(1.0, lengthPos * (1.0 / _Size) * 0.5)
        * _Size * 0.4 * (1.0 / _Steps) / abs(ray.y);

    position += dist * _Steps * ray * 0.5;

    vec2 deltaPos;
    deltaPos.x = -zeroPos.z * 0.01 + zeroPos.x;
    deltaPos.y = zeroPos.x * 0.01 + zeroPos.z;
    deltaPos = normalize(deltaPos - zeroPos.xz);

    float parallel = dot(ray.xz, deltaPos);
    parallel /= sqrt(lengthPos);
    parallel *= 0.5;

    float redShift = parallel + 0.3;
    redShift *= redShift;
    redShift = clamp(redShift, 0.0, 1.0);

    float disMix = clamp(
        (lengthPos - _Size * 2.0) * (1.0 / _Size) * 0.24,
        0.0,
        1.0
    );

    vec3 originalInside = mix(
        vec3(1.0, 0.8, 0.0),
        vec3(0.5, 0.13, 0.02) * 0.2,
        disMix
    );

    originalInside *= mix(
        vec3(0.4, 0.2, 0.1),
        vec3(1.6, 2.4, 4.0),
        redShift
    );
    originalInside *= 1.25;

    vec3 celestialInside = mix(
        vec3(0.035, 0.22, 1.0),
        vec3(0.004, 0.018, 0.16),
        disMix
    );

    celestialInside *= mix(
        vec3(0.10, 0.28, 0.85),
        vec3(0.30, 0.75, 2.2),
        redShift
    );
    celestialInside *= 1.35;

    vec3 emeraldInside = mix(
        vec3(0.12, 1.0, 0.42),
        vec3(0.005, 0.075, 0.035),
        disMix
    );

    emeraldInside *= mix(
        vec3(0.12, 0.42, 0.24),
        vec3(0.45, 1.7, 1.05),
        redShift
    );
    emeraldInside *= 1.35;

    vec3 magmaInside = mix(
        vec3(1.0, 0.72, 0.08),
        vec3(0.20, 0.008, 0.002),
        disMix
    );

    magmaInside *= mix(
        vec3(0.75, 0.16, 0.015),
        vec3(2.0, 0.72, 0.12),
        redShift
    );
    magmaInside *= 1.20;

    float celestialWeight = clamp(celestialMix, 0.0, 1.0);
    float emeraldWeight = clamp(emeraldMix, 0.0, 1.0);
    float magmaWeight = clamp(magmaMix, 0.0, 1.0);

    vec3 insideCol = mix(originalInside, celestialInside, celestialWeight);
    insideCol = mix(insideCol, emeraldInside, emeraldWeight);
    insideCol = mix(insideCol, magmaInside, magmaWeight);

    float hiHat = clamp(uHiHatPeak, 0.0, 1.0);

    float pulse0 = sin(uTime * U0_DISK_HIHAT_SPEED);
    float diskBrightness0 = max(
        0.15,
        1.0 + pulse0 * hiHat * U0_DISK_HIHAT_BRIGHTNESS_GAIN
    );

    float pulse1 = sin(uTime * U1_DISK_HIHAT_SPEED);
    float diskBrightness1 = max(
        0.15,
        1.0 + pulse1 * hiHat * U1_DISK_HIHAT_BRIGHTNESS_GAIN
    );

    float pulse2 = sin(uTime * U2_DISK_HIHAT_SPEED);
    float diskBrightness2 = max(
        0.15,
        1.0 + pulse2 * hiHat * U2_DISK_HIHAT_BRIGHTNESS_GAIN
    );

    float pulse3 = sin(uTime * U3_DISK_HIHAT_SPEED);
    float diskBrightness3 = max(
        0.15,
        1.0 + pulse3 * hiHat * U3_DISK_HIHAT_BRIGHTNESS_GAIN
    );

    float diskBrightness = mix(diskBrightness0, diskBrightness1, celestialWeight);
    diskBrightness = mix(diskBrightness, diskBrightness2, emeraldWeight);
    diskBrightness = mix(diskBrightness, diskBrightness3, magmaWeight);

    insideCol *= diskBrightness;

    redShift += 0.12;
    redShift *= redShift;

    vec4 o = vec4(0.0);

    for(float i = 0.0; i < _Steps; i++)
    {
        position -= dist * ray;

        float intensity = clamp(
            1.0 - abs((i - 0.8) * (1.0 / _Steps) * 2.0),
            0.0,
            1.0
        );

        float sampleRadius = length(position.xz);
        float distMult = 1.0;

        distMult *= clamp(
            (sampleRadius - _Size * 0.75) * (1.0 / _Size) * 1.5,
            0.0,
            1.0
        );

        distMult *= clamp(
            (_Size * 10.0 - sampleRadius) * (1.0 / _Size) * 0.20,
            0.0,
            1.0
        );

        distMult *= distMult;

        float u = sampleRadius + uTime * speed * 0.3
            + intensity * _Size * 0.2;

        vec2 xy;
        float rot = mod(uTime * speed, 8192.0);

        xy.x = -position.z * sin(rot) + position.x * cos(rot);
        xy.y = position.x * sin(rot) + position.z * cos(rot);

        float x = abs(xy.x / xy.y);
        float angle = 0.02 * atan(x);

        const float f = 70.0;

        float noise = value(
            vec2(angle, u * (1.0 / _Size) * 0.05),
            f
        );

        noise = noise * 0.66 + 0.33 * value(
            vec2(angle, u * (1.0 / _Size) * 0.05),
            f * 2.0
        );

        noise = clamp(noise, 0.0, 1.0);

        float extraWidth = noise * (
            1.0 - clamp(i * (1.0 / _Steps) * 2.0 - 1.0, 0.0, 1.0)
        );

        float alpha = clamp(
            noise * (intensity + extraWidth)
            * ((1.0 / _Size) * 10.0 + 0.01)
            * dist * distMult,
            0.0,
            1.0
        );

        vec3 col = 2.0 * mix(
            vec3(0.3, 0.2, 0.15) * insideCol,
            insideCol,
            min(1.0, intensity * 2.0)
        );

        o = clamp(
            vec4(
                col * alpha + o.rgb * (1.0 - alpha),
                o.a * (1.0 - alpha) + alpha
            ),
            vec4(0.0),
            vec4(1.0)
        );

        float oscRadius = length(position.xz);

        float oscMask = smoothstep(_Size * 2.5, _Size * 3.5, oscRadius);
        oscMask *= 1.0 - smoothstep(_Size * 6.5, _Size * 8.5, oscRadius);

        vec3 oscEmission = gravitationalOscilloscope(
            position,
            oscRadius,
            insideCol
        );

        o.rgb += oscEmission * oscMask * 0.20
            * (0.65 + intensity * 0.35);

        o.rgb = clamp(o.rgb, 0.0, 1.0);

        float normalizedRadius = sampleRadius * (1.0 / _Size);

        o.rgb += redShift * (intensity + 0.5)
            * (1.0 / _Steps) * 100.0
            * distMult / (normalizedRadius * normalizedRadius);
    }

    o.rgb = clamp(o.rgb - 0.005, 0.0, 1.0);

    return o;
}

// Event cycle:
// 2 -> Rotation
// 3 -> Wave
// 4 -> Flash
// 5 -> Rotation
// 6 -> Wave
// 7 -> Flash
// ...

float eventCyclePhase()
{
    if(uEvent < GLOBAL_EVENT_FIRST)
        return -1.0;

    return mod(uEvent - GLOBAL_EVENT_FIRST, 3.0);
}

float rotationEventActive()
{
    float phase = eventCyclePhase();

    return step(-0.5, phase)
         * (1.0 - step(1.0, phase));
}

float waveEventActive()
{
    return 1.0 - rotationEventActive();
}

float eventEaseInOut(float x)
{
    x = clamp(x, 0.0, 1.0);
    return x * x * x * (x * (x * 6.0 - 15.0) + 10.0);
}

float cameraEventRotation()
{
    float activeEvent = rotationEventActive();

    float progress = eventEaseInOut(
        uEventTime / CAMERA_EVENT_ROTATION_DURATION
    );

    float completedTurns = max(
        floor(
            (uEvent - GLOBAL_EVENT_FIRST - 1.0)
            / GLOBAL_EVENT_INTERVAL
        ) + 1.0,
        0.0
    );

    return radians(
        CAMERA_EVENT_ROTATION_DEGREES
        * (completedTurns + progress * activeEvent)
    );
}

float globalEventWaveEnvelope()
{
    float activeEvent = waveEventActive();

    float progress = clamp(
        uEventTime / (GLOBAL_EVENT_WAVE_DURATION * uEventScore),
        0.0,
        1.0
    );

    return activeEvent * sin(3.14159265359 * progress);
}

// ============================================================================
// MAIN
// ============================================================================

void main()
{
    float speed = BASE_SPEED;

    float kickExpansion = clamp(uKickPeak, 0.0, 1.0) * KICK_HOLE_WIDTH;
    float snareExpansion = clamp(uSnarePeak, 0.0, 1.0) * SNARE_HOLE_HEIGHT;

    vec3 holeScale = vec3(
        1.0 + kickExpansion,
        1.0 + snareExpansion,
        1.0 + snareExpansion
    );

    float cameraPhase = uTime * CAMERA_EIGHT_SPEED;

    float sinPhase = sin(cameraPhase);
    float cosPhase = cos(cameraPhase);

    float cameraDistance = CAMERA_DISTANCE * cosPhase;
    float orbitX = CAMERA_EIGHT_RADIUS * sinPhase * cosPhase;

    float orbitY = CAMERA_EIGHT_RADIUS
        * CAMERA_EIGHT_VERTICAL_SCALE
        * sin(2.0 * cameraPhase)
        * cosPhase;

    vec3 cameraPos = vec3(
        orbitX + CAMERA_PASS_OFFSET_X,
        CAMERA_HEIGHT + orbitY + CAMERA_PASS_OFFSET_Y,
        cameraDistance
    );

    vec3 blackHolePosition = vec3(0.0, 0.0, 0.0);

    vec3 cameraForward = normalize(blackHolePosition - cameraPos);
    vec3 worldUp = vec3(0.0, 1.0, 0.0);

    vec3 cameraRight = normalize(cross(cameraForward, worldUp));
    vec3 cameraUp = normalize(cross(cameraRight, cameraForward));

    // Both camera rotations share the local Z axis, so their angles add.
    float eventRotation = cameraEventRotation();
    float cameraRollZ = uTime * CAMERA_ROLL_SPEED + eventRotation;
    float rollCos = cos(cameraRollZ);
    float rollSin = sin(cameraRollZ);

    vec3 tiltedRight =
        cameraRight * rollCos - cameraUp * rollSin;

    vec3 tiltedUp =
        cameraRight * rollSin + cameraUp * rollCos;

    vec3 tiltedForward = cameraForward;

    vec2 fragCoord = vUv * uResolution;
    vec4 colOut = vec4(0.0);

    for(int j = 0; j < AA; j++)
    for(int i = 0; i < AA; i++)
    {
        vec2 screenCoord = (
            fragCoord - uResolution.xy * 0.5
            + vec2(float(i), float(j)) / float(AA)
        ) / uResolution.x;

        // A radial gravitational ripple distorts the view before ray creation,
        // so it affects the black hole, disk and every universe consistently.
        float waveProgress = clamp(
            uEventTime / GLOBAL_EVENT_WAVE_DURATION,
            0.0,
            1.0
        );
        float waveEnvelope = globalEventWaveEnvelope();
        float screenRadius = length(screenCoord);
        float waveFront = waveProgress * 1.65;
        float waveDistance = screenRadius - waveFront;
        float waveOscillation = sin(
            waveDistance * GLOBAL_EVENT_WAVE_FREQUENCY * uEventScore
        );
        float waveFalloff = exp(-abs(waveDistance) * 5.0);
        float radialDisplacement = waveOscillation * waveFalloff
            * waveEnvelope * GLOBAL_EVENT_WAVE_STRENGTH * uEventScore;
        vec2 radialDirection = screenCoord
            / max(screenRadius, 0.00001);
        screenCoord += radialDirection * radialDisplacement;

        vec3 worldRay = normalize(
            tiltedForward
            + screenCoord.x * tiltedRight
            + screenCoord.y * tiltedUp
        );

        vec3 pos = cameraPos / holeScale;
        vec3 ray = normalize(worldRay / holeScale);

        vec4 col = vec4(0.0);
        vec4 glow = vec4(0.0);
        vec4 outCol = vec4(100.0);

        for(int disks = 0; disks < 20; disks++)
        {
            for(int h = 0; h < 6; h++)
            {
                float dotpos = max(dot(pos, pos), 0.000001);
                float invDist = inversesqrt(dotpos);
                float centDist = dotpos * invDist;

                float stepDist = 0.92 * abs(pos.y / ray.y);
                float farLimit = centDist * 0.5;

                float closeLimit = centDist * 0.1
                    + 0.05 * centDist * centDist * (1.0 / _Size);

                stepDist = min(stepDist, min(farLimit, closeLimit));

                float invDistSqr = invDist * invDist;
                float bendForce = stepDist * invDistSqr * _Size * 0.625;

                ray = normalize(ray - (bendForce * invDist) * pos);
                pos += stepDist * ray;

                glow += vec4(1.2, 1.1, 1.0, 1.0)
                    * (0.01 * stepDist * invDistSqr * invDistSqr
                    * clamp(centDist * 2.0 - 1.2, 0.0, 1.0));
            }

            float dist2 = length(pos);

            if(dist2 < _Size * 0.1)
            {
                outCol = vec4(
                    col.rgb * col.a + glow.rgb * (1.0 - col.a),
                    1.0
                );

                break;
            }
            else if(dist2 > _Size * 1000.0)
            {
                vec3 backgroundRay = normalize(ray * holeScale);
                vec4 bg = background(backgroundRay, cameraPhase);

                outCol = vec4(
                    col.rgb * col.a
                    + bg.rgb * (1.0 - col.a)
                    + glow.rgb * (1.0 - col.a),
                    1.0
                );

                break;
            }
            else if(abs(pos.y) <= _Size * 0.002)
            {
                float previous;
                float current;
                float blend;

                float celestialMix;
                float emeraldMix;
                float magmaMix;

                universeState(
                    cameraPhase,
                    previous,
                    current,
                    blend,
                    celestialMix,
                    emeraldMix,
                    magmaMix
                );

                vec4 diskCol = raymarchDisk(
                    ray,
                    pos,
                    speed,
                    celestialMix,
                    emeraldMix,
                    magmaMix
                );

                pos.y = 0.0;
                pos += abs(_Size * 0.001 / ray.y) * ray;

                col = vec4(
                    diskCol.rgb * (1.0 - col.a) + col.rgb,
                    col.a + diskCol.a * (1.0 - col.a)
                );
            }
        }

        if(outCol.r == 100.0)
        {
            outCol = vec4(
                col.rgb + glow.rgb * (col.a + glow.a),
                1.0
            );
        }

        col = outCol;
        col.rgb = pow(max(col.rgb, 0.0), vec3(0.6));

        colOut += col / float(AA * AA);
    }

    // A brief global flash is applied after compositing, independent of
    // universe-specific shading and therefore identical in all four worlds.
    colOut.rgb = clamp(colOut.rgb, 0.0, 1.0);

    gl_FragColor = vec4(colOut.rgb, 1.0);
}
