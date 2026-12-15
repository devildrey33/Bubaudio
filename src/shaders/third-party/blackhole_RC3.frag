
/*
 * Black Hole with Accretion Disk — Bubaudio Edition
 * Original shader: set111
 * Original source: https://www.shadertoy.com/view/tsBXW3
 *
 * GLSL ES 1.00 — Three.js ShaderMaterial
 * Procedural nebulae and jittered-grid stars.
 * Modular universe architecture.
 *
 * Audio reactivity:
 * - Kick peak: horizontal expansion of black hole and accretion disk.
 * - Snare peak: vertical expansion of black hole and accretion disk.
 * - Gravitational oscilloscope.
 */

precision highp float;

varying vec2 vUv;

uniform float uTime;
uniform vec2 uResolution;
uniform sampler2D uWaveform;

uniform float uKickPeak;
uniform float uSnarePeak;

// ============================================================================
// QUALITY
// ============================================================================

#define AA 1
#define BASE_SPEED 3.0
#define _Steps 12.
#define _Size 0.3

// ============================================================================
// CAMERA — FIGURE EIGHT
// ============================================================================

#define CAMERA_EIGHT_SPEED 0.18
#define CAMERA_EIGHT_RADIUS 12.0
#define CAMERA_EIGHT_VERTICAL_SCALE 0.50

#define CAMERA_DISTANCE 25.0
#define CAMERA_HEIGHT 0.0

// ============================================================================
// CAMERA ROLL
// ============================================================================

#define CAMERA_ROLL_SPEED 0.135

// ============================================================================
// REALITY INVERSION
// ============================================================================

#define REALITY_TRANSITION_WIDTH 0.08

// ============================================================================
// AUDIO DEFORMATION
// ============================================================================

// Maximum horizontal expansion from kick peaks.
#define KICK_HOLE_WIDTH 0.40

// Maximum vertical expansion from snare peaks.
#define SNARE_HOLE_HEIGHT 0.40

// ============================================================================
// GRAVITATIONAL OSCILLOSCOPE
// ============================================================================

#define OSCILLOSCOPE_RADIUS 5.8
#define OSCILLOSCOPE_AMPLITUDE 1.42
#define OSCILLOSCOPE_WIDTH 0.12
#define OSCILLOSCOPE_GLOW 0.65
#define OSCILLOSCOPE_BRIGHTNESS 1.5
#define OSCILLOSCOPE_COLOR_MIX 0.28

// ============================================================================
// PROCEDURAL NEBULAE
// ============================================================================

#define NEBULA_INTENSITY 0.037

// ============================================================================
// STAR FIELD — ORIGINAL UNIVERSE
// ============================================================================

#define BLACK_STAR_THRESHOLD 0.988
#define BLACK_STAR_GRID_SCALE 240.0
#define BLACK_STAR_SIZE_MIN 0.055
#define BLACK_STAR_SIZE_MAX 0.110
#define BLACK_STAR_GLOW 0.25

// ============================================================================
// STAR FIELD — CELESTIAL UNIVERSE
// ============================================================================

#define WHITE_STAR_THRESHOLD 0.972
#define WHITE_STAR_GRID_SCALE 190.0
#define WHITE_STAR_SIZE_MIN 0.13
#define WHITE_STAR_SIZE_MAX 0.22
#define WHITE_STAR_GLOW 0.55

// ============================================================================
// CELESTIAL UNIVERSE
// ============================================================================

#define WHITE_BG_BRIGHTNESS 0.90
#define WHITE_NEBULA_INTENSITY 0.82
#define WHITE_STAR_HALO 0.28
#define WHITE_STAR_CORE 1.0

// ============================================================================
// HASH & NOISE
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
    float bl = hash(floor(p * f + vec2(0.0, 0.0)));
    float br = hash(floor(p * f + vec2(1.0, 0.0)));
    float tl = hash(floor(p * f + vec2(0.0, 1.0)));
    float tr = hash(floor(p * f + vec2(1.0, 1.0)));

    vec2 fr = fract(p * f);
    fr = (3.0 - 2.0 * fr) * fr * fr;

    float b = mix(bl, br, fr.x);
    float t = mix(tl, tr, fr.x);

    return mix(b, t, fr.y);
}

// ============================================================================
// FRACTAL BROWNIAN MOTION
// ============================================================================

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

    vec2 warped = p + vec2(
        warp1 - 0.5,
        warp2 - 0.5
    ) * 0.65;

    float cloud1 = fbm(warped * 2.0 + vec2(1.3, 4.7));
    float cloud2 = fbm(warped * 3.2 + vec2(8.2, 2.1));
    float cloud3 = fbm(warped * 5.0 + vec2(3.4, 9.1));

    float clouds = cloud1 * 0.55
                 + cloud2 * 0.30
                 + cloud3 * 0.15;

    float density = smoothstep(0.43, 0.76, clouds);
    density *= smoothstep(0.32, 0.52, cloud1);
    density = pow(density, 1.5);

    float detail = fbm(warped * 9.0 + vec2(5.2, 1.8));
    density *= 0.75 + detail * 0.5;

    vec3 purple = vec3(0.22, 0.055, 0.38);
    vec3 blue   = vec3(0.035, 0.12, 0.42);
    vec3 cyan   = vec3(0.025, 0.24, 0.34);
    vec3 pink   = vec3(0.42, 0.075, 0.20);

    vec3 color = mix(purple, blue, cloud2);

    color = mix(
        color,
        cyan,
        smoothstep(0.58, 0.85, cloud3)
    );

    color = mix(
        color,
        pink,
        smoothstep(0.65, 0.88, cloud1)
    );

    return color * density * NEBULA_INTENSITY;
}

// ============================================================================
// PROCEDURAL STAR FIELD — CONFIGURABLE JITTERED GRID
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

            float presence = step(
                threshold,
                hash(id)
            );

            vec2 randomPos = vec2(
                hash(id + vec2(17.1, 3.7)),
                hash(id + vec2(7.2, 19.3))
            );

            vec2 starPos = neighbor + mix(
                vec2(0.2),
                vec2(0.8),
                randomPos
            );

            vec2 delta = local - starPos;

            float distanceToStar = length(delta);

            float randomSize = hash(
                id + vec2(5.3, 11.7)
            );

            float radius = mix(
                sizeMin,
                sizeMax,
                randomSize
            );

            float core = 1.0 - smoothstep(
                radius * 0.12,
                radius * 0.75,
                distanceToStar
            );

            float halo = exp(
                -distanceToStar * distanceToStar /
                (radius * radius * 9.0)
            );

            float brightness = mix(
                0.55,
                1.0,
                hash(id + vec2(31.7, 9.2))
            );

            float colorVariation = hash(
                id + vec2(13.4, 27.1)
            );

            vec3 starColor = mix(
                vec3(1.0, 0.82, 0.68),
                vec3(0.62, 0.79, 1.0),
                colorVariation
            );

            float intensity = (
                core + halo * glowStrength
            ) * presence * brightness;

            stars += starColor * intensity;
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

    weights /= max(
        weights.x + weights.y + weights.z,
        0.0001
    );

    vec2 uvX = ray.zy;
    vec2 uvY = ray.xz;
    vec2 uvZ = ray.xy;

    vec3 nebulaX = proceduralNebula(uvX * 1.5);
    vec3 nebulaY = proceduralNebula(uvY * 1.5);
    vec3 nebulaZ = proceduralNebula(uvZ * 1.5);

    nebulae =
          nebulaX * weights.x
        + nebulaY * weights.y
        + nebulaZ * weights.z;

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
// UNIVERSE 0 — ORIGINAL UNIVERSE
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

    return nebulae + stars;
}

// ============================================================================
// UNIVERSE 1 — CELESTIAL UNIVERSE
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

    float nebulaMaximum = max(
        max(nebulae.r, nebulae.g),
        nebulae.b
    );

    float nebulaLevel = clamp(
        nebulaMaximum / (NEBULA_INTENSITY * 0.30),
        0.0,
        1.0
    );

    float cloudDensity = smoothstep(
        0.08,
        0.72,
        nebulaLevel
    );

    cloudDensity *= WHITE_NEBULA_INTENSITY;

    vec3 nebulaTint = nebulae / max(
        nebulaMaximum,
        0.00001
    );

    vec3 pastelColor = vec3(
        0.72,
        0.70,
        0.88
    );

    pastelColor = mix(
        pastelColor,
        vec3(0.62, 0.76, 0.96),
        smoothstep(0.20, 0.70, nebulaTint.b)
    );

    pastelColor = mix(
        pastelColor,
        vec3(0.58, 0.88, 0.89),
        smoothstep(0.35, 0.85, nebulaTint.g)
    );

    pastelColor = mix(
        pastelColor,
        vec3(0.96, 0.68, 0.82),
        smoothstep(0.40, 0.85, nebulaTint.r)
    );

    vec3 celestialColor = vec3(
        WHITE_BG_BRIGHTNESS,
        WHITE_BG_BRIGHTNESS + 0.005,
        WHITE_BG_BRIGHTNESS + 0.025
    );

    celestialColor = mix(
        celestialColor,
        pastelColor,
        cloudDensity * 0.68
    );

    float cloudCore = smoothstep(
        0.48,
        0.95,
        nebulaLevel
    );

    celestialColor += pastelColor
        * cloudCore
        * 0.075;

    celestialColor += vec3(
        0.012,
        0.009,
        0.025
    ) * cloudDensity;

    float starIntensity = max(
        max(stars.r, stars.g),
        stars.b
    );

    float starHaloMask = smoothstep(
        0.008,
        0.20,
        starIntensity
    );

    vec3 starHaloColor = vec3(
        0.67,
        0.76,
        0.96
    );

    celestialColor = mix(
        celestialColor,
        starHaloColor,
        starHaloMask * WHITE_STAR_HALO
    );

    float starCoreMask = smoothstep(
        0.35,
        0.85,
        starIntensity
    );

    vec3 darkStarColor = vec3(
        0.018,
        0.035,
        0.095
    );

    celestialColor = mix(
        celestialColor,
        darkStarColor,
        starCoreMask * WHITE_STAR_CORE
    );

    celestialColor = clamp(
        celestialColor,
        0.0,
        1.0
    );

    return pow(
        max(vec3(1.0) - celestialColor, vec3(0.0)),
        vec3(1.6666667)
    );
}

// ============================================================================
// UNIVERSE SELECTOR
// ============================================================================

vec3 calculateUniverse(
    vec3 ray,
    float realityInversion
)
{
    vec3 original = universe0(ray);
    vec3 celestial = universe1(ray);

    return mix(
        original,
        celestial,
        clamp(realityInversion, 0.0, 1.0)
    );
}

// ============================================================================
// SPACE BACKGROUND
// ============================================================================

vec4 background(vec3 ray, float realityInversion)
{
    return vec4(
        calculateUniverse(ray, realityInversion),
        1.0
    );
}

// ============================================================================
// GRAVITATIONAL OSCILLOSCOPE
// ============================================================================

float circularWaveform(vec3 position)
{
    float angle = atan(position.z, position.x);

    float angle01 = fract(
        angle / 6.28318530718 + 1.0
    );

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

    float targetRadius =
        _Size * OSCILLOSCOPE_RADIUS
        + wave * _Size * OSCILLOSCOPE_AMPLITUDE;

    float distanceToWave = abs(radius - targetRadius);

    float lineWidth = _Size * OSCILLOSCOPE_WIDTH;

    float core = 1.0 - smoothstep(
        lineWidth * 0.30,
        lineWidth,
        distanceToWave
    );

    float halo = exp(
        -distanceToWave / (lineWidth * 3.0)
    );

    float signalEnergy = 0.55 + abs(wave) * 0.45;

    vec3 oscColor = mix(
        vec3(0.08, 0.65, 1.0),
        plasmaColor,
        OSCILLOSCOPE_COLOR_MIX
    );

    vec3 coreColor = mix(
        oscColor,
        vec3(0.85, 0.96, 1.0),
        0.72
    );

    vec3 emission =
        coreColor * core * OSCILLOSCOPE_BRIGHTNESS;

    emission += oscColor
        * halo
        * OSCILLOSCOPE_GLOW
        * 0.65;

    return emission * signalEnergy;
}

// ============================================================================
// ACCRETION DISK
// ============================================================================

vec4 raymarchDisk(vec3 ray, vec3 zeroPos, float speed)
{
    vec3 position = zeroPos;

    float lengthPos = length(position.xz);

    float dist = min(
        1.0,
        lengthPos * (1.0 / _Size) * 0.5
    ) * _Size * 0.4 * (1.0 / _Steps) / abs(ray.y);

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

    vec3 insideCol = mix(
        vec3(1.0, 0.8, 0.0),
        vec3(0.5, 0.13, 0.02) * 0.2,
        disMix
    );

    insideCol *= mix(
        vec3(0.4, 0.2, 0.1),
        vec3(1.6, 2.4, 4.0),
        redShift
    );

    insideCol *= 1.25;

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

        float lengthPos = length(position.xz);

        float distMult = 1.0;

        distMult *= clamp(
            (lengthPos - _Size * 0.75) * (1.0 / _Size) * 1.5,
            0.0,
            1.0
        );

        distMult *= clamp(
            (_Size * 10.0 - lengthPos) * (1.0 / _Size) * 0.20,
            0.0,
            1.0
        );

        distMult *= distMult;

        float u = lengthPos
                + uTime * speed * 0.3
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

        noise = noise * 0.66
              + 0.33 * value(
                    vec2(angle, u * (1.0 / _Size) * 0.05),
                    f * 2.0
                );

        noise = clamp(noise, 0.0, 1.0);

        float extraWidth = noise *
            (1.0 - clamp(i * (1.0 / _Steps) * 2.0 - 1.0, 0.0, 1.0));

        float alpha = clamp(
            noise * (intensity + extraWidth) *
            ((1.0 / _Size) * 10.0 + 0.01) *
            dist * distMult,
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

        // Gravitational oscilloscope.

        float oscRadius = length(position.xz);

        float oscMask = smoothstep(
            _Size * 2.5,
            _Size * 3.5,
            oscRadius
        );

        oscMask *= 1.0 - smoothstep(
            _Size * 6.5,
            _Size * 8.5,
            oscRadius
        );

        vec3 oscEmission = gravitationalOscilloscope(
            position,
            oscRadius,
            insideCol
        );

        o.rgb += oscEmission
            * oscMask
            * 0.20
            * (0.65 + intensity * 0.35);

        o.rgb = clamp(o.rgb, 0.0, 1.0);

        lengthPos *= (1.0 / _Size);

        o.rgb += redShift * (intensity + 0.5)
            * (1.0 / _Steps) * 100.0
            * distMult / (lengthPos * lengthPos);
    }

    o.rgb = clamp(o.rgb - 0.005, 0.0, 1.0);

    return o;
}

// ============================================================================
// MAIN
// ============================================================================

void main()
{
    float speed = BASE_SPEED;

    // ------------------------------------------------------------------------
    // AUDIO DEFORMATION
    // ------------------------------------------------------------------------

    float kickExpansion = clamp(
        uKickPeak,
        0.0,
        1.0
    ) * KICK_HOLE_WIDTH;

    float snareExpansion = clamp(
        uSnarePeak,
        0.0,
        1.0
    ) * SNARE_HOLE_HEIGHT;

    // The kick expands X.
    // The snare expands Y and Z.
    //
    // Z also expands the accretion disk vertically in its XZ plane.

    vec3 holeScale = vec3(
        1.0 + kickExpansion,
        1.0 + snareExpansion,
        1.0 + snareExpansion
    );

    // ------------------------------------------------------------------------
    // FIGURE-EIGHT CAMERA PATH
    // ------------------------------------------------------------------------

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
        orbitX,
        CAMERA_HEIGHT + orbitY,
        cameraDistance
    );

    vec3 blackHolePosition = vec3(0.2, 0.2, 0.0);

    vec3 cameraForward = normalize(
        blackHolePosition - cameraPos
    );

    vec3 worldUp = vec3(0.0, 1.0, 0.0);

    vec3 cameraRight = normalize(
        cross(cameraForward, worldUp)
    );

    vec3 cameraUp = normalize(
        cross(cameraRight, cameraForward)
    );

    // ------------------------------------------------------------------------
    // CONTINUOUS CAMERA ROLL
    // ------------------------------------------------------------------------

    float sceneTiltZ = uTime * CAMERA_ROLL_SPEED;

    float tiltCos = cos(sceneTiltZ);
    float tiltSin = sin(sceneTiltZ);

    vec3 tiltedRight =
        cameraRight * tiltCos
        - cameraUp * tiltSin;

    vec3 tiltedUp =
        cameraRight * tiltSin
        + cameraUp * tiltCos;

    vec3 tiltedForward = cameraForward;

    // ------------------------------------------------------------------------
    // REALITY INVERSION
    // ------------------------------------------------------------------------

    float realityInversion = smoothstep(
        -REALITY_TRANSITION_WIDTH,
        REALITY_TRANSITION_WIDTH,
        -cosPhase
    );

    vec2 fragCoord = vUv * uResolution;

    vec4 colOut = vec4(0.0);

    for(int j = 0; j < AA; j++)
    for(int i = 0; i < AA; i++)
    {
        vec2 screenCoord = (
            fragCoord - uResolution.xy * 0.5
            + vec2(float(i), float(j)) / float(AA)
        ) / uResolution.x;

        // Original world-space viewing ray.

        vec3 worldRay = normalize(
            tiltedForward
            + screenCoord.x * tiltedRight
            + screenCoord.y * tiltedUp
        );

        // --------------------------------------------------------------------
        // TRANSFORM INTO DEFORMED BLACK HOLE SPACE
        // --------------------------------------------------------------------
        //
        // Dividing the camera position and ray by the same scale makes the
        // black hole and accretion disk appear stretched in world space.
        //
        // The gravitational calculations continue using their original
        // spherical geometry in local coordinates.
        //
        // This preserves the original gravitational equations and disk
        // construction while deforming the complete central object.

        vec3 pos = cameraPos / holeScale;

        vec3 ray = normalize(
            worldRay / holeScale
        );

        vec4 col = vec4(0.0);
        vec4 glow = vec4(0.0);
        vec4 outCol = vec4(100.0);

        // --------------------------------------------------------------------
        // GRAVITATIONAL RAYMARCHING
        // --------------------------------------------------------------------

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

                stepDist = min(
                    stepDist,
                    min(farLimit, closeLimit)
                );

                float invDistSqr = invDist * invDist;

                float bendForce = stepDist
                    * invDistSqr
                    * _Size
                    * 0.625;

                ray = normalize(
                    ray - (bendForce * invDist) * pos
                );

                pos += stepDist * ray;

                glow += vec4(1.2, 1.1, 1.0, 1.0)
                    * (0.01 * stepDist
                    * invDistSqr * invDistSqr
                    * clamp(centDist * 2.0 - 1.2, 0.0, 1.0));
            }

            float dist2 = length(pos);

            // ----------------------------------------------------------------
            // EVENT HORIZON
            // ----------------------------------------------------------------

            if(dist2 < _Size * 0.1)
            {
                outCol = vec4(
                    col.rgb * col.a
                    + glow.rgb * (1.0 - col.a),
                    1.0
                );

                break;
            }

            // ----------------------------------------------------------------
            // BACKGROUND
            // ----------------------------------------------------------------

            else if(dist2 > _Size * 1000.0)
            {
                // Convert the bent local ray back to world space before
                // rendering the universe.

                vec3 backgroundRay = normalize(
                    ray * holeScale
                );

                vec4 bg = background(
                    backgroundRay,
                    realityInversion
                );

                outCol = vec4(
                    col.rgb * col.a
                    + bg.rgb * (1.0 - col.a)
                    + glow.rgb * (1.0 - col.a),
                    1.0
                );

                break;
            }

            // ----------------------------------------------------------------
            // ACCRETION DISK
            // ----------------------------------------------------------------

            else if(abs(pos.y) <= _Size * 0.002)
            {
                // The disk is raymarched in the same deformed local space
                // as the black hole.

                vec4 diskCol = raymarchDisk(
                    ray,
                    pos,
                    speed
                );

                pos.y = 0.0;

                pos += abs(_Size * 0.001 / ray.y) * ray;

                col = vec4(
                    diskCol.rgb * (1.0 - col.a) + col.rgb,
                    col.a + diskCol.a * (1.0 - col.a)
                );
            }
        }

        // --------------------------------------------------------------------
        // FINAL RAYMARCH COLOR
        // --------------------------------------------------------------------

        if(outCol.r == 100.0)
        {
            outCol = vec4(
                col.rgb + glow.rgb * (col.a + glow.a),
                1.0
            );
        }

        col = outCol;

        col.rgb = pow(
            max(col.rgb, 0.0),
            vec3(0.6)
        );

        // --------------------------------------------------------------------
        // FINAL REALITY INVERSION
        // --------------------------------------------------------------------

        vec3 invertedColor = vec3(1.0) - clamp(
            col.rgb,
            vec3(0.0),
            vec3(1.0)
        );

        col.rgb = mix(
            col.rgb,
            invertedColor,
            realityInversion
        );

        colOut += col / float(AA * AA);
    }

    gl_FragColor = vec4(colOut.rgb, 1.0);
}
