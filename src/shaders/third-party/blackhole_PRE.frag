
/*
 * Black Hole with Accretion Disk — Bubaudio Edition
 * Original shader: set111
 * Original source: https://www.shadertoy.com/view/tsBXW3
 *
 * Adaptation:
 * - Shadertoy -> Bubaudio / Three.js ShaderMaterial
 * - GLSL ES 1.00
 * - Procedural replacement for iChannel0 (nebulae)
 * - Fixed camera (no mouse dependency)
 * - No audio reactivity
 *
 * Original license: CC BY-NC-SA 4.0
 */

precision highp float;

varying vec2 vUv;

uniform float uTime;
uniform vec2 uResolution;

#define AA 1

#define _Speed 3.0
#define _Steps 12.0
#define _Size 0.3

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
    // Multiple small-scale cloud formations.

    vec2 p = uv * 1.8;

    // Domain warping: organic cloud deformation.
    float warp1 = fbm(p + vec2(2.4, 1.7));
    float warp2 = fbm(p + vec2(7.1, 3.2));

    vec2 warped = p + vec2(
        warp1 - 0.5,
        warp2 - 0.5
    ) * 0.65;

    // Main nebula structure.
    float cloud1 = fbm(warped * 2.0 + vec2(1.3, 4.7));
    float cloud2 = fbm(warped * 3.2 + vec2(8.2, 2.1));
    float cloud3 = fbm(warped * 5.0 + vec2(3.4, 9.1));

    // Several independent cloud layers.
    float clouds = cloud1 * 0.55
                 + cloud2 * 0.30
                 + cloud3 * 0.15;

    // Remove background noise and isolate small formations.
    float density = smoothstep(0.43, 0.76, clouds);

    density *= smoothstep(0.32, 0.52, cloud1);

    // Soft cloud edges.
    density = pow(density, 1.5);

    // Subtle internal structures.
    float detail = fbm(warped * 9.0 + vec2(5.2, 1.8));

    density *= 0.75 + detail * 0.5;

    // Nebula color variations.
    vec3 purple = vec3(0.22, 0.055, 0.38);
    vec3 blue   = vec3(0.035, 0.12, 0.42);
    vec3 cyan   = vec3(0.025, 0.24, 0.34);
    vec3 pink   = vec3(0.42, 0.075, 0.20);

    vec3 color = mix(purple, blue, cloud2);
    color = mix(color, cyan, smoothstep(0.58, 0.85, cloud3));
    color = mix(color, pink, smoothstep(0.65, 0.88, cloud1));

    // Keep nebulae secondary to the black hole and accretion disk.
    return color * density * 0.07;
}

// ============================================================================
// SPACE BACKGROUND
// ============================================================================

vec4 background(vec3 ray)
{
    vec2 uv = ray.xy;

    if(abs(ray.x) > 0.5)
        uv.x = ray.z;
    else if(abs(ray.y) > 0.5)
        uv.y = ray.z;

    // Original procedural stars.
    float brightness = value(uv * 3.0, 100.0);
    float color = value(uv * 2.0, 20.0);

    brightness = pow(brightness, 256.0);
    brightness *= 100.0;
    brightness = clamp(brightness, 0.0, 1.0);

    vec3 stars = brightness *
        mix(
            vec3(1.0, 0.6, 0.2),
            vec3(0.2, 0.6, 1.0),
            color
        );

    // Procedural replacement for iChannel0.
    vec3 nebulae = proceduralNebula(uv * 1.5);

    vec3 result = nebulae + stars;

    return vec4(result, 1.0);
}

// ============================================================================
// ACCRETION DISK
// ============================================================================

vec4 raymarchDisk(vec3 ray, vec3 zeroPos)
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

    return o;
}

// ============================================================================
// CAMERA ROTATION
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

    vec2 fragCoordRot;

    fragCoordRot.x = fragCoord.x * 0.985 + fragCoord.y * 0.174;
    fragCoordRot.y = fragCoord.y * 0.985 - fragCoord.x * 0.174;

    fragCoordRot += vec2(-0.06, 0.12) * uResolution.xy;

    for(int j = 0; j < AA; j++)
    for(int i = 0; i < AA; i++)
    {
        // Camera setup.
        vec3 ray = normalize(
            vec3(
                (
                    fragCoordRot - uResolution.xy * 0.5
                    + vec2(float(i), float(j)) / float(AA)
                ) / uResolution.x,
                1.0
            )
        );

        // Fixed camera position replacing iMouse.
        vec3 pos = vec3(0.0, 0.05, -15.0);

        vec2 angle = vec2(uTime * 0.1, 0.1);

        float dist = length(pos);

        Rotate(pos, angle);

        angle.xy -= min(0.3 / dist, 3.14) * vec2(1.0, 0.5);

        Rotate(ray, angle);

        vec4 col = vec4(0.0);
        vec4 glow = vec4(0.0);
        vec4 outCol = vec4(100.0);

        // Gravitational raymarching.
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

                // Gravitational glow.
                glow += vec4(1.2, 1.1, 1.0, 1.0) *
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
                vec4 bg = background(ray);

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
                vec4 diskCol = raymarchDisk(ray, pos);

                pos.y = 0.0;

                pos += abs(_Size * 0.001 / ray.y) * ray;

                col = vec4(
                    diskCol.rgb * (1.0 - col.a) + col.rgb,
                    col.a + diskCol.a * (1.0 - col.a)
                );
            }
        }

        // Ray did not escape or get absorbed.
        if(outCol.r == 100.0)
        {
            outCol = vec4(
                col.rgb + glow.rgb * (col.a + glow.a),
                1.0
            );
        }

        col = outCol;

        col.rgb = pow(col.rgb, vec3(0.6));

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
