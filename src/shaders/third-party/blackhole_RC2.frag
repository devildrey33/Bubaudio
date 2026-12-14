
/*
 * Black Hole with Accretion Disk — Bubaudio Edition
 * Original shader: set111
 * Original source: https://www.shadertoy.com/view/tsBXW3
 *
 * Adaptation:
 * - Shadertoy -> Bubaudio / Three.js ShaderMaterial
 * - GLSL ES 1.00
 * - Procedural nebulae
 * - Procedural individual stars (jittered grid)
 * - Kick peak: horizontal deformation
 * - Snare peak: vertical deformation
 * - Hi-hat peak: nebula brightness and color
 * - Voice peak: star flashes and halos
 * - Subtle camera orbit on XZ
 * - Animated black hole inclination
 * - Dimensional travel system
 * - Continuous event-driven camera travel
 * - Camera always looks at the black hole
 * - Four alternating universes:
 *   1 = Original universe
 *   2 = Original inverted
 *   3 = Emerald universe
 *   4 = Emerald inverted
 *
 * Original license: CC BY-NC-SA 4.0
 */

precision highp float;

varying vec2 vUv;

uniform float uTime;
uniform vec2 uResolution;
uniform float uEvent;

uniform float uKickPeak;
uniform float uSnarePeak;
uniform float uHiHatPeak;
uniform float uVoicePeak;

// ============================================================================
// GENERAL SETTINGS
// ============================================================================

#define AA 1

#define _Speed 3.0
#define _Steps 24.0
#define _Size 0.3

// ============================================================================
// CAMERA ORBIT
// ============================================================================

#define CAMERA_ORBIT_RADIUS .365
#define CAMERA_ORBIT_SPEED  1.12

// ============================================================================
// CONTINUOUS CAMERA TRAVEL
// ============================================================================

#define CAMERA_TRAVEL_START_Z  20.0
#define CAMERA_TRAVEL_END_Z   -20.0
#define CAMERA_CROSSING_OFFSET_Y 0.12

// ============================================================================
// BLACK HOLE AUDIO REACTIVITY
// ============================================================================

#define KICK_WIDTH_STRENGTH   0.30
#define SNARE_HEIGHT_STRENGTH 0.30

// ============================================================================
// NEBULA AUDIO REACTIVITY — HI-HAT
// ============================================================================

#define NEBULA_HIHAT_STRENGTH  1.65
#define NEBULA_HIHAT_GLOW      0.45

// ============================================================================
// STAR SETTINGS
// ============================================================================

#define STAR_THRESHOLD 0.988
#define STAR_GRID_SCALE 240.0

#define STAR_SIZE_MIN 0.055
#define STAR_SIZE_MAX 0.110

#define STAR_GLOW 0.25

// ============================================================================
// STAR AUDIO REACTIVITY — VOICE
// ============================================================================

#define STAR_VOICE_STRENGTH 1.20
#define STAR_VOICE_GLOW     1.50

// ============================================================================
// ACCRETION DISK AUDIO REACTIVITY — VOICE
// ============================================================================

#define DISK_VOICE_BRIGHTNESS 0.85

// ============================================================================
// BLACK HOLE ANGLE ANIMATION
// ============================================================================

#define BLACK_HOLE_ANGLE_Y_RANGE 0.32
#define BLACK_HOLE_ANGLE_Y_SPEED 0.10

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
// PROCEDURAL NEBULAE — ORIGINAL / EMERALD PALETTES
// ============================================================================

vec3 proceduralNebula(vec2 uv, float emeraldBlend)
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

    // ORIGINAL UNIVERSE — PURPLE / BLUE

    vec3 purple = vec3(0.22, 0.055, 0.38);
    vec3 blue   = vec3(0.035, 0.12, 0.42);
    vec3 cyan   = vec3(0.025, 0.24, 0.34);
    vec3 pink   = vec3(0.42, 0.075, 0.20);

    vec3 originalColor = mix(purple, blue, cloud2);

    originalColor = mix(
        originalColor,
        cyan,
        smoothstep(0.58, 0.85, cloud3)
    );

    originalColor = mix(
        originalColor,
        pink,
        smoothstep(0.65, 0.88, cloud1)
    );

    // EMERALD UNIVERSE — JADE / EMERALD / TURQUOISE

    vec3 emerald = vec3(0.015, 0.24, 0.105);
    vec3 jade    = vec3(0.025, 0.42, 0.22);
    vec3 mint    = vec3(0.055, 0.48, 0.39);
    vec3 teal    = vec3(0.015, 0.20, 0.24);

    vec3 emeraldColor = mix(emerald, jade, cloud2);

    emeraldColor = mix(
        emeraldColor,
        mint,
        smoothstep(0.58, 0.85, cloud3)
    );

    emeraldColor = mix(
        emeraldColor,
        teal,
        smoothstep(0.65, 0.88, cloud1)
    );

    // UNIVERSE PALETTE TRANSITION

    vec3 color = mix(
        originalColor,
        emeraldColor,
        emeraldBlend
    );

    // HI-HAT REACTIVITY

    float hiHat = clamp(uHiHatPeak, 0.0, 1.0);

    float nebulaBoost = 1.0
                      + hiHat * NEBULA_HIHAT_STRENGTH;

    color *= nebulaBoost;

    color += color * hiHat * NEBULA_HIHAT_GLOW;

    return color * density * 0.07;
}

// ============================================================================
// PROCEDURAL STAR FIELD
// ============================================================================

vec3 starField(vec2 uv, float emeraldBlend)
{
    vec2 p = uv * STAR_GRID_SCALE;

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
                STAR_THRESHOLD,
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

            float randomSize = hash(id + vec2(5.3, 11.7));

            float radius = mix(
                STAR_SIZE_MIN,
                STAR_SIZE_MAX,
                randomSize
            );

            float core = 1.0 - smoothstep(
                radius * 0.15,
                radius,
                distanceToStar
            );

            float halo = exp(
                -distanceToStar * distanceToStar /
                (radius * radius * 12.0)
            );

            float brightness = mix(
                0.45,
                1.0,
                hash(id + vec2(31.7, 9.2))
            );

            float colorVariation = hash(id + vec2(13.4, 27.1));

            vec3 originalStarColor = mix(
                vec3(1.0, 0.72, 0.48),
                vec3(0.55, 0.78, 1.0),
                colorVariation
            );

            vec3 emeraldStarColor = mix(
                vec3(0.62, 1.0, 0.76),
                vec3(0.35, 0.92, 0.82),
                colorVariation
            );

            vec3 starColor = mix(
                originalStarColor,
                emeraldStarColor,
                emeraldBlend
            );

            float voice = clamp(uVoicePeak, 0.0, 1.0);

            float voiceBoost = 1.0
                             + voice * STAR_VOICE_STRENGTH;

            float voiceHalo = halo
                            * voice
                            * STAR_VOICE_GLOW;

            float intensity = (
                core * voiceBoost
                + halo * STAR_GLOW
                + voiceHalo
            ) * presence * brightness;

            stars += starColor * intensity;
        }
    }

    return stars;
}

// ============================================================================
// SPACE BACKGROUND
// ============================================================================

vec4 background(vec3 ray, float emeraldBlend)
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

    vec3 nebulaX = proceduralNebula(uvX * 1.5, emeraldBlend);
    vec3 nebulaY = proceduralNebula(uvY * 1.5, emeraldBlend);
    vec3 nebulaZ = proceduralNebula(uvZ * 1.5, emeraldBlend);

    vec3 nebulae =
          nebulaX * weights.x
        + nebulaY * weights.y
        + nebulaZ * weights.z;

    vec2 starUV = ray.xy;

    if(abs(ray.x) > 0.5)
        starUV.x = ray.z;
    else if(abs(ray.y) > 0.5)
        starUV.y = ray.z;

    vec3 stars = starField(starUV, emeraldBlend);

    return vec4(nebulae + stars, 1.0);
}

// ============================================================================
// ACCRETION DISK — ORIGINAL / EMERALD PALETTES
// ============================================================================

vec4 raymarchDisk(
    vec3 ray,
    vec3 zeroPos,
    float emeraldBlend
)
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

    // ORIGINAL HOT ACCRETION DISK

    vec3 originalInsideCol = mix(
        vec3(1.0, 0.8, 0.0),
        vec3(0.5, 0.13, 0.02) * 0.2,
        disMix
    );

    originalInsideCol *= mix(
        vec3(0.4, 0.2, 0.1),
        vec3(1.6, 2.4, 4.0),
        redShift
    );

    originalInsideCol *= 1.25;

    // EMERALD ACCRETION DISK

    vec3 emeraldInsideCol = mix(
        vec3(0.12, 1.0, 0.32),
        vec3(0.005, 0.10, 0.035),
        disMix
    );

    emeraldInsideCol *= mix(
        vec3(0.12, 0.45, 0.18),
        vec3(0.65, 2.0, 1.45),
        redShift
    );

    emeraldInsideCol *= 1.35;

    // TRANSITION BETWEEN DISK PALETTES

    vec3 insideCol = mix(
        originalInsideCol,
        emeraldInsideCol,
        emeraldBlend
    );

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
                + uTime * _Size * 0.3
                + intensity * _Size * 0.2;

        vec2 xy;

        float rot = mod(uTime * _Speed, 8192.0);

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

        float extraWidth = noise * 1.0 *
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

        lengthPos *= (1.0 / _Size);

        o.rgb += redShift * (intensity * 1.0 + 0.5)
               * (1.0 / _Steps) * 100.0
               * distMult / (lengthPos * lengthPos);
    }

    o.rgb = clamp(o.rgb - 0.005, 0.0, 1.0);

    // VOICE REACTIVITY

    float voice = clamp(uVoicePeak, 0.0, 1.0);

    float voiceBrightness = 1.0
                          + voice * DISK_VOICE_BRIGHTNESS;

    o.rgb *= voiceBrightness;

    return o;
}

// ============================================================================
// CAMERA ROTATION — ORIGINAL
// ============================================================================

void Rotate(inout vec3 vector, vec2 angle)
{
    vector.yz = cos(angle.y) * vector.yz
              + sin(angle.y) * vec2(-1.0, 1.0) * vector.zy;

    vector.xz = cos(angle.x) * vector.xz
              + sin(angle.x) * vec2(-1.0, 1.0) * vector.zx;
}

// ============================================================================
// MAIN RENDER
// ============================================================================

void mainImage(out vec4 colOut, in vec2 fragCoord)
{
    colOut = vec4(0.0);

    // ========================================================================
    // EVENT PROGRESSION
    // ========================================================================

    float eventValue = max(uEvent, 0.0);

    float eventNumber = floor(eventValue);
    float eventProgress = fract(eventValue);

    // ========================================================================
    // CONTINUOUS CAMERA TRAVEL
    // ========================================================================

    float travelCycle = mod(eventValue, 2.0);

    float travelPhase = 1.0 - abs(travelCycle - 1.0);

    float cameraZ = mix(
        CAMERA_TRAVEL_START_Z,
        CAMERA_TRAVEL_END_Z,
        travelPhase
    );

    // ========================================================================
    // UNIVERSE SELECTION — FOUR ALTERNATING UNIVERSES
    // ========================================================================

    // 0 = Original
    // 1 = Original inverted
    // 2 = Emerald
    // 3 = Emerald inverted

    float sourceIndex = mod(eventNumber, 4.0);
    float targetIndex = mod(eventNumber + 1.0, 4.0);

    float transition = smoothstep(
        0.40,
        0.60,
        eventProgress
    );

    // Determine whether each universe uses the emerald palette.

    float sourceEmerald = step(1.5, sourceIndex);
    float targetEmerald = step(1.5, targetIndex);

    float emeraldBlend = mix(
        sourceEmerald,
        targetEmerald,
        transition
    );

    // Determine whether each universe is inverted.

    float sourceInverted = mod(sourceIndex, 2.0);
    float targetInverted = mod(targetIndex, 2.0);

    float invertedBlend = mix(
        sourceInverted,
        targetInverted,
        transition
    );

    // ========================================================================
    // AUDIO REACTIVITY
    // ========================================================================

    float kickAmount = clamp(uKickPeak, 0.0, 1.0);
    float snareAmount = clamp(uSnarePeak, 0.0, 1.0);

    float scaleX = 1.0 + kickAmount * KICK_WIDTH_STRENGTH;
    float scaleY = 1.0 + snareAmount * SNARE_HEIGHT_STRENGTH;

    vec2 blackHoleScale = vec2(scaleX, scaleY);

    // ========================================================================
    // FRAGMENT COORDINATES
    // ========================================================================

    vec2 fragCoordRot;

    fragCoordRot.x = fragCoord.x * 0.985 + fragCoord.y * 0.174;
    fragCoordRot.y = fragCoord.y * 0.985 - fragCoord.x * 0.174;

    fragCoordRot += vec2(-0.06, 0.12) * uResolution.xy;

    for(int j = 0; j < AA; j++)
    for(int i = 0; i < AA; i++)
    {
        // ====================================================================
        // SCREEN COORDINATES
        // ====================================================================

        vec2 screenCoord = (
            fragCoordRot - uResolution.xy * 0.5
            + vec2(float(i), float(j)) / float(AA)
        ) / uResolution.x;

        // ====================================================================
        // CAMERA POSITION
        // ====================================================================

        vec3 pos = vec3(
            0.0,
            0.05 + CAMERA_CROSSING_OFFSET_Y,
            cameraZ
        );

/*        float angleY = BLACK_HOLE_ANGLE_Y_RANGE *
                    cos(uTime * BLACK_HOLE_ANGLE_Y_SPEED);

        angleY *= (mod(floor(uEvent + 0.5), 2.0) > 0.5) ? -1.0 : 1.0;*/

        vec2 angle = vec2(uTime * 0.1, BLACK_HOLE_ANGLE_Y_RANGE);

        Rotate(pos, angle);

        // --------------------------------------------------------------------
        // SUBTLE CAMERA ORBIT — XZ
        // --------------------------------------------------------------------

        float orbitAngle = uTime * CAMERA_ORBIT_SPEED;

        pos.x += sin(orbitAngle) * CAMERA_ORBIT_RADIUS;
        pos.z += (cos(orbitAngle) - 1.0) * CAMERA_ORBIT_RADIUS;

        // ====================================================================
        // CAMERA LOOK AT — ALWAYS AIM AT THE BLACK HOLE
        // ====================================================================

        vec3 forward = normalize(-pos);

        vec3 cameraUp = vec3(0.0, 1.0, 0.0);

        Rotate(cameraUp, angle);

        vec3 right = normalize(cross(forward, cameraUp));

        vec3 up = normalize(cross(right, forward));

        // ====================================================================
        // CAMERA RAY — SAME ORIENTATION ON BOTH SIDES
        // ====================================================================

        vec3 ray = normalize(
            forward
            + right * screenCoord.x
            + up * screenCoord.y
        );

        // ====================================================================
        // AUDIO DEFORMATION
        // ====================================================================

        pos.xy /= blackHoleScale;
        ray.xy /= blackHoleScale;
        ray = normalize(ray);

        // ====================================================================
        // RENDER BUFFERS
        // ====================================================================

        vec4 col = vec4(0.0);
        vec4 glow = vec4(0.0);
        vec4 outCol = vec4(100.0);

        // ====================================================================
        // GRAVITATIONAL GLOW — ORIGINAL / EMERALD
        // ====================================================================

        vec3 originalGlowColor = vec3(1.2, 1.1, 1.0);
        vec3 emeraldGlowColor  = vec3(0.65, 1.2, 0.85);

        vec3 universeGlowColor = mix(
            originalGlowColor,
            emeraldGlowColor,
            emeraldBlend
        );

        // ====================================================================
        // GRAVITATIONAL RAYMARCHING
        // ====================================================================

        for(int disks = 0; disks < 20; disks++)
        {
            for(int h = 0; h < 6; h++)
            {
                float dotpos = dot(pos, pos);

                float invDist = inversesqrt(dotpos);

                float centDist = dotpos * invDist;

                float stepDist = 0.92 * abs(pos.y / ray.y);

                float farLimit = centDist * 0.5;

                float closeLimit =
                    centDist * 0.1
                    + 0.05 * centDist * centDist * (1.0 / _Size);

                stepDist = min(
                    stepDist,
                    min(farLimit, closeLimit)
                );

                float invDistSqr = invDist * invDist;

                float bendForce =
                    stepDist * invDistSqr * _Size * 0.625;

                ray = normalize(
                    ray - (bendForce * invDist) * pos
                );

                pos += stepDist * ray;

                glow += vec4(universeGlowColor, 1.0) *
                    (
                        0.01 * stepDist
                        * invDistSqr
                        * invDistSqr
                        * clamp(centDist * 2.0 - 1.2, 0.0, 1.0)
                    );
            }

            float dist2 = length(pos);

            // Ray absorbed by the black hole.

            if(dist2 < _Size * 0.1)
            {
                outCol = vec4(
                    col.rgb * col.a
                    + glow.rgb * (1.0 - col.a),
                    1.0
                );

                break;
            }

            // Ray escaped the black hole.

            else if(dist2 > _Size * 1000.0)
            {
                vec3 backgroundRay = normalize(
                    vec3(
                        ray.x * scaleX,
                        ray.y * scaleY,
                        ray.z
                    )
                );

                vec4 bg = background(
                    backgroundRay,
                    emeraldBlend
                );

                outCol = vec4(
                    col.rgb * col.a
                    + bg.rgb * (1.0 - col.a)
                    + glow.rgb * (1.0 - col.a),
                    1.0
                );

                break;
            }

            // Ray intersects the accretion disk.

            else if(abs(pos.y) <= _Size * 0.002)
            {
                vec4 diskCol = raymarchDisk(
                    ray,
                    pos,
                    emeraldBlend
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

        // ====================================================================
        // GAMMA CORRECTION
        // ====================================================================

        col.rgb = pow(
            max(col.rgb, 0.0),
            vec3(0.6)
        );

        // ====================================================================
        // UNIVERSE 2 / 4 — FULL COLOR INVERSION
        // ====================================================================

        // Inversion happens AFTER the complete render.
        // This preserves disk composition, gravitational glow,
        // black hole silhouette and background rendering.

        vec3 invertedColor = vec3(1.0) - clamp(
            col.rgb,
            0.0,
            1.0
        );

        col.rgb = mix(
            col.rgb,
            invertedColor,
            invertedBlend
        );

        colOut += col / float(AA * AA);
    }
}

// ============================================================================
// BUBAudio ENTRY POINT
// ============================================================================

void main()
{
    mainImage(gl_FragColor, gl_FragCoord.xy);
}
