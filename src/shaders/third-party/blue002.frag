
/*
 * 002-Blue — Bubaudio Electric Geometry 3.1
 * Original shader: "002-Blue"
 * Original source: https://www.shadertoy.com/view/WldSRn
 * Original author: haquxx (2020-01-29)
 * Original license: CC BY-NC-SA 4.0
 * Adapted by: Bubaudio
 *
 * Audio mapping:
 * Bass       -> Cubic architecture
 * Kick       -> Structural pulses
 * Mid        -> Spherical geometry
 * Voice      -> Spherical deformation
 * Treble     -> Octahedral geometry
 * HiHat      -> Crystal rotation
 * Snare      -> Structural rotation
 * Peaks      -> Volumetric light bursts
 */

precision highp float;

varying vec2 vUv;

uniform float uTime;
uniform vec2 uResolution;

// Audio
uniform float uVolume;

uniform float uBass;
uniform float uMid;
uniform float uTreble;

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


// ============================================================================
// DISTANCE FUNCTIONS
// ============================================================================

float sdSphere(vec3 pos, float size)
{
    return length(pos) - size;
}

float sdBox(vec3 pos, vec3 size)
{
    pos = abs(pos) - size;
    return max(max(pos.x, pos.y), pos.z);
}

float sdOctahedron(vec3 p, float s)
{
    p = abs(p);

    float m = p.x + p.y + p.z - s;

    vec3 q;

    if(3.0 * p.x < m) q = p.xyz;
    else if(3.0 * p.y < m) q = p.yzx;
    else if(3.0 * p.z < m) q = p.zxy;
    else return m * 0.57735027;

    float k = clamp(
        0.5 * (q.z - q.y + s),
        0.0,
        s
    );

    return length(
        vec3(q.x, q.y - s + k, q.z - k)
    );
}


// ============================================================================
// TRANSFORMATIONS
// ============================================================================

mat2 rotate(float a)
{
    float s = sin(a);
    float c = cos(a);

    return mat2(c, s, -s, c);
}

vec3 repeat(vec3 pos, vec3 span)
{
    return abs(mod(pos, span)) - span * 0.5;
}


// ============================================================================
// AUDIO HELPERS
// ============================================================================

float getBass()
{
    return clamp(uBass, 0.0, 1.0);
}

float getMid()
{
    return clamp(uMid, 0.0, 1.0);
}

float getTreble()
{
    return clamp(uTreble, 0.0, 1.0);
}

float getKick()
{
    return clamp(uKick, 0.0, 1.0);
}

float getSnare()
{
    return clamp(uSnare, 0.0, 1.0);
}

float getVoice()
{
    return clamp(uVoice, 0.0, 1.0);
}

float getHiHat()
{
    return clamp(uHiHat, 0.0, 1.0);
}


// ============================================================================
// SCENE DISTANCE
// ============================================================================

float getDistance(vec3 pos, vec2 uv)
{
    vec3 originalPos = pos;

    float bass = getBass();
    float mid = getMid();
    float treble = getTreble();

    float kick = getKick();
    float snare = getSnare();
    float voice = getVoice();
    float hihat = getHiHat();

    float kickPeak = clamp(uKickPeak, 0.0, 1.0);
    float snarePeak = clamp(uSnarePeak, 0.0, 1.0);

    // ------------------------------------------------------------------------
    // Controlled structural displacement
    // ------------------------------------------------------------------------

    float kickDrive = kick * 0.65 + kickPeak * 0.35;

    pos.x += sin(uTime * 1.2 + originalPos.z * 0.18)
           * kickDrive * 0.075;

    pos.y += cos(uTime + originalPos.x * 0.16)
           * snare * 0.045;

    // ------------------------------------------------------------------------
    // Recursive geometric architecture
    // Reduced bass influence on the spatial folding.
    // ------------------------------------------------------------------------

    float fold = 4.5
               - bass * 0.035
               - kickDrive * 0.025;

    for(int i = 0; i < 3; i++)
    {
        pos = abs(pos) - fold;

        pos.xz *= rotate(1.0);
        pos.yz *= rotate(1.0);
    }

    // ------------------------------------------------------------------------
    // Spatial repetition
    // ------------------------------------------------------------------------

    float repeatSize = 4.0 - bass * 0.025;

    pos = repeat(pos, vec3(repeatSize));

    // ------------------------------------------------------------------------
    // CUBES
    // Bass and kick: restrained expansion.
    // ------------------------------------------------------------------------

    float cubeSize = 0.8;

    cubeSize += bass * 0.045;
    cubeSize += kick * 0.035;
    cubeSize += kickPeak * 0.025;

    float d1 = sdBox(
        pos,
        vec3(cubeSize)
    );

    // ------------------------------------------------------------------------
    // ROTATION
    // Treble, hi-hat and snare.
    // ------------------------------------------------------------------------

    float rotation = mix(
        1.0,
        2.0,
        abs(sin(uTime))
    );

    rotation += treble * 0.075;
    rotation += hihat * 0.055;
    rotation += snare * 0.045;
    rotation += snarePeak * 0.045;

    pos.xy *= rotate(rotation);

    // ------------------------------------------------------------------------
    // SPHERES
    // Mid and voice: moderate growth.
    // ------------------------------------------------------------------------

    float size = mix(
        1.1,
        1.3,
        abs(uv.y) * abs(uv.x)
    );

    size += mid * 0.065;
    size += voice * 0.035;

    float d2 = sdSphere(pos, size);

    // ------------------------------------------------------------------------
    // OCTAHEDRONS
    // Treble and hi-hat: controlled dimensional changes.
    // ------------------------------------------------------------------------

    float octaSize = 1.8;

    octaSize += treble * 0.09;
    octaSize += hihat * 0.045;
    octaSize += clamp(uHiHatPeak, 0.0, 1.0) * 0.025;

    float dd2 = sdOctahedron(pos, octaSize);

    // ------------------------------------------------------------------------
    // SPHERE / OCTAHEDRON MORPHING
    // ------------------------------------------------------------------------

    float morph = abs(sin(uTime));

    morph = clamp(
        morph * 0.78
        + treble * 0.17
        + hihat * 0.05,
        0.0,
        1.0
    );

    float ddd2 = mix(d2, dd2, morph);

    // ------------------------------------------------------------------------
    // ORIGINAL SCENE COMPOSITION
    // ------------------------------------------------------------------------

    float d0 = abs(originalPos.x) - 0.1;

    return max(
        max(d1, -ddd2),
        -d0
    );
}


// ============================================================================
// MAIN
// ============================================================================

void main()
{
    vec2 fragCoord = vUv * uResolution;

    vec2 p = (
        fragCoord.xy * 2.0 - uResolution.xy
    ) / min(uResolution.x, uResolution.y);

    // ------------------------------------------------------------------------
    // AUDIO
    // ------------------------------------------------------------------------

    float bass = getBass();
    float mid = getMid();
    float treble = getTreble();

    float kick = getKick();
    float snare = getSnare();
    float voice = getVoice();
    float hihat = getHiHat();

    float volume = clamp(uVolume, 0.0, 1.0);

    float bassPeak = clamp(uBassPeak, 0.0, 1.0);
    float midPeak = clamp(uMidPeak, 0.0, 1.0);
    float treblePeak = clamp(uTreblePeak, 0.0, 1.0);

    float kickPeak = clamp(uKickPeak, 0.0, 1.0);
    float snarePeak = clamp(uSnarePeak, 0.0, 1.0);
    float voicePeak = clamp(uVoicePeak, 0.0, 1.0);
    float hiHatPeak = clamp(uHiHatPeak, 0.0, 1.0);

    // ------------------------------------------------------------------------
    // ORIGINAL CAMERA
    // ------------------------------------------------------------------------

    vec3 cameraOrigin = vec3(
        0.0,
        0.0,
        -10.0 + uTime * 4.0
    );

    vec3 cameraTarget = vec3(
        cos(uTime) + sin(uTime / 2.0) * 10.0,
        exp(sin(uTime)) * 2.0,
        3.0 + uTime * 4.0
    );

    vec3 upDirection = vec3(
        0.0,
        1.0,
        0.0
    );

    vec3 cameraDir = normalize(
        cameraTarget - cameraOrigin
    );

    vec3 cameraRight = normalize(
        cross(upDirection, cameraOrigin)
    );

    vec3 cameraUp = cross(
        cameraDir,
        cameraRight
    );

    vec3 rayDirection = normalize(
        cameraRight * p.x +
        cameraUp * p.y +
        cameraDir
    );

    // ------------------------------------------------------------------------
    // RAYMARCHING
    // ------------------------------------------------------------------------

    float depth = 0.0;
    float ac = 0.0;

    vec3 rayPos = vec3(0.0);

    float d = 0.0;

    for(int i = 0; i < 80; i++)
    {
        rayPos = cameraOrigin + rayDirection * depth;

        d = getDistance(rayPos, p);

        if(d < 0.0001)
        {
            break;
        }

        // --------------------------------------------------------------------
        // HIGH-ENERGY VOLUMETRIC LIGHT
        // --------------------------------------------------------------------

        float density = mix(
            5.0,
            10.0,
            abs(sin(uTime))
        );

        density += bass * 0.55;
        density += treble * 0.45;

        ac += exp(-d * density);

        depth += max(d, 0.0005);
    }

    // ------------------------------------------------------------------------
    // INSTRUMENT IMPACTS
    // ------------------------------------------------------------------------

    float impact = 0.0;

    impact += kickPeak * 0.65;
    impact += snarePeak * 0.45;
    impact += voicePeak * 0.22;
    impact += hiHatPeak * 0.40;

    impact += bassPeak * 0.35;
    impact += midPeak * 0.25;
    impact += treblePeak * 0.35;

    // ------------------------------------------------------------------------
    // VOLUMETRIC ILLUMINATION
    // ------------------------------------------------------------------------

    float screenFalloff = max(
        0.0,
        uResolution.x / uResolution.y - abs(p.x)
    );

    ac *= 1.2 * screenFalloff;

    ac *= 1.0 + volume * 0.22;

    ac *= 1.0
        + bass * 0.12
        + mid * 0.07
        + treble * 0.06;

    ac += impact * 0.85;

    // ------------------------------------------------------------------------
    // ELECTRIC BLUE PALETTE
    // ------------------------------------------------------------------------

    vec3 deepBlue = vec3(
        0.0,
        0.30,
        0.70
    );

    vec3 electricBlue = vec3(
        0.015,
        0.46,
        0.95
    );

    vec3 cyanBlue = vec3(
        0.025,
        0.67,
        1.0
    );

    vec3 col = deepBlue;

    col = mix(
        col,
        electricBlue,
        clamp(
            bass * 0.32 + mid * 0.20,
            0.0,
            0.65
        )
    );

    col = mix(
        col,
        cyanBlue,
        clamp(
            treble * 0.28 + hihat * 0.12,
            0.0,
            0.45
        )
    );

    col = mix(
        col,
        cyanBlue,
        clamp(
            impact * 0.20,
            0.0,
            0.35
        )
    );

    // ------------------------------------------------------------------------
    // FINAL LIGHT
    // ------------------------------------------------------------------------

    vec3 finalCol = col * ac * 0.06;

    gl_FragColor = vec4(finalCol, 1.0);
}
