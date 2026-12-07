
/*
 * Space Tunnels — Bubaudio Audio Reactive Edition 4.2
 * Original shader: https://www.shadertoy.com/view/wsGSRz
 * Original author: Jan Mróz (jaszunio15)
 * Original license: CC BY 3.0
 * Adapted by: Bubaudio
 *
 * FEATURES
 * - Original procedural space tunnel.
 * - Stable original camera trajectory.
 * - Camera isolated from audio deformation.
 * - BassPeak-reactive tunnel breathing and spatial deformation.
 * - KickPeak-propagating spatial shockwaves.
 * - MidPeak-reactive geometric modulation and color.
 * - TreblePeak structural vibration and micro flashes.
 * - SnarePeak geometric flashes.
 * - VoicePeak ambient illumination.
 * - Peak-only audio reactivity.
 * - No oscilloscopes or waveform textures.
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

// ============================================================================
// QUALITY
// ============================================================================

#define RAYMARCH_ITERATIONS 60.0
#define TIME (uTime * 0.4)

#define LINE_LENGTH 1.0
#define LINE_SPACE 1.0
#define LINE_WIDTH 0.007

#define BOUNDING_CYLINDER 1.8
#define INSIDE_CYLINDER 0.32

#define EPS 0.0001
#define FOG_DISTANCE 30.0

#define FIRST_COLOR (vec3(1.2, 0.5, 0.2) * 1.2)
#define SECOND_COLOR vec3(0.2, 0.8, 1.1)

// ============================================================================
// AUDIO REACTIVITY
// ============================================================================

// BassPeak
#define BASS_TUNNEL_EXPANSION 0.20
#define BASS_WALL_DISTORTION 0.060

// MidPeak
#define MID_GEOMETRY_PULSE 0.055
#define MID_LONGITUDINAL 0.035

// TreblePeak
#define TREBLE_DETAIL_PULSE 0.025
#define TREBLE_VIBRATION 0.012

// KickPeak
#define KICK_GEOMETRY_STRENGTH 0.24
#define KICK_WAVE_STRENGTH 0.22
#define KICK_WAVE_WIDTH 2.8
#define KICK_WAVE_SPEED 12.0

// SnarePeak
#define SNARE_FLASH_STRENGTH 0.75

// VoicePeak
#define VOICE_AMBIENT_STRENGTH 0.24

// ============================================================================
// HASH FUNCTIONS
// ============================================================================

float hash12(vec2 x)
{
    return fract(
        sin(dot(x, vec2(42.2347, 43.4271))) *
        342.324234
    );
}

vec2 hash22(vec2 x)
{
    return fract(
        sin(x * mat2x2(
            23.421, 24.4217,
            25.3271, 27.2412
        )) * 342.324234
    );
}

vec3 hash33(vec3 x)
{
    return fract(
        sin(x * mat3x3(
            23.421, 24.4217, 25.3271,
            27.2412, 32.21731, 21.27641,
            20.421, 27.4217, 22.3271
        )) * 342.324234
    );
}

// ============================================================================
// ROTATION
// ============================================================================

mat3x3 rotationMatrix(vec3 angle)
{
    return
    mat3x3(
        cos(angle.z), sin(angle.z), 0.0,
        -sin(angle.z), cos(angle.z), 0.0,
        0.0, 0.0, 1.0
    )
    *
    mat3x3(
        1.0, 0.0, 0.0,
        0.0, cos(angle.x), sin(angle.x),
        0.0, -sin(angle.x), cos(angle.x)
    )
    *
    mat3x3(
        cos(angle.y), 0.0, sin(angle.y),
        0.0, 1.0, 0.0,
        -sin(angle.y), 0.0, cos(angle.y)
    );
}

// ============================================================================
// CAMERA
// ============================================================================

vec3 castPlanePoint(vec2 fragCoord)
{
    vec2 uv = (2.0 * fragCoord - uResolution.xy) / uResolution.x;

    return vec3(uv.x, uv.y, -1.0);
}

// ============================================================================
// DISTANCE FUNCTIONS
// ============================================================================

float planeSDF(vec3 point)
{
    return point.y;
}

float boxSDF(vec3 point, vec3 bounds)
{
    vec3 q = abs(point) - bounds;

    return length(max(q, 0.0)) +
           min(max(q.x, max(q.y, q.z)), 0.0);
}

float cylinderSDF(vec3 point, float radius)
{
    return length(point.xy) - radius;
}

float multiplyObjects(float o1, float o2)
{
    return max(o1, o2);
}

// ============================================================================
// AUDIO MODULATION — PEAKS ONLY
// ============================================================================

float audioBassPeak()
{
    return clamp(uBassPeak, 0.0, 1.0);
}

float audioMidPeak()
{
    return clamp(uMidPeak, 0.0, 1.0);
}

float audioTreblePeak()
{
    return clamp(uTreblePeak, 0.0, 1.0);
}

float audioKickPeak()
{
    return clamp(uKickPeak, 0.0, 1.0);
}

float audioSnarePeak()
{
    return clamp(uSnarePeak, 0.0, 1.0);
}

float audioVoicePeak()
{
    return clamp(uVoicePeak, 0.0, 1.0);
}

// ============================================================================
// KICK PROPAGATING SHOCKWAVE
// ============================================================================

float kickShockwave(float z)
{
    float kick = audioKickPeak();

    float wavePosition = mod(
        TIME * KICK_WAVE_SPEED,
        18.0
    );

    float localZ = mod(
        z + wavePosition + 18.0,
        18.0
    );

    float wave = exp(
        -pow(
            (localZ - 9.0) * KICK_WAVE_WIDTH * 0.12,
            2.0
        )
    );

    float waveEnvelope = exp(
        -localZ * 0.055
    );

    return wave * waveEnvelope * kick;
}

// ============================================================================
// STABLE CAMERA CURVATURE
// ============================================================================

// The camera follows the original procedural path.
// Audio deformation is deliberately excluded.

vec3 cameraSpaceBounding(vec3 point)
{
    return vec3(
        sin(point.z * 0.15) * 5.0,
        cos(point.z * 0.131) * 5.0,
        0.0
    );
}

// ============================================================================
// AUDIO-REACTIVE SPACE CURVATURE
// ============================================================================

vec3 spaceBounding(vec3 point)
{
    float bassPeak = audioBassPeak();
    float midPeak = audioMidPeak();
    float treblePeak = audioTreblePeak();

    float bassWave =
        bassPeak * BASS_WALL_DISTORTION;

    float midWave =
        midPeak * MID_GEOMETRY_PULSE;

    float trebleWave =
        treblePeak * TREBLE_DETAIL_PULSE;

    float kickWave =
        kickShockwave(point.z) *
        KICK_WAVE_STRENGTH;

    float deformation =
        sin(point.z * 0.15 + TIME) * bassWave +
        sin(point.z * 0.42 - TIME * 1.7) * midWave +
        sin(point.z * 1.8 + TIME * 2.0) * trebleWave;

    deformation += kickWave *
        sin(point.z * 2.0 - TIME * 5.0);

    deformation +=
        sin(point.z * 0.3 - TIME * 2.0) *
        bassPeak * 0.025;

    return vec3(
        sin(point.z * 0.15) * 5.0 + deformation,
        cos(point.z * 0.131) * 5.0 + deformation * 0.7,
        0.0
    );
}

// ============================================================================
// ORIGINAL TUNNEL GEOMETRY
// ============================================================================

vec4 repeatBoxSDF(vec3 point)
{
    vec3 rootPoint = floor(vec3(
        point.x / LINE_SPACE,
        point.y / LINE_SPACE,
        point.z / LINE_LENGTH
    ));

    rootPoint.z *= LINE_LENGTH;
    rootPoint.xy *= LINE_SPACE;

    float minSDF = 10000.0;
    vec3 mainColor = vec3(0.0);

    for (float x = -1.0; x <= 1.1; x++)
    {
        for (float y = -1.0; y <= 1.1; y++)
        {
            for (float z = -1.0; z <= 1.1; z++)
            {
                vec3 tempRootPoint = rootPoint +
                    vec3(
                        x * LINE_SPACE,
                        y * LINE_SPACE,
                        z * LINE_LENGTH
                    );

                vec3 lineHash = hash33(tempRootPoint);

                lineHash.z = pow(lineHash.z, 10.0);

                float hash = hash12(tempRootPoint.xy) - 0.5;

                tempRootPoint.z += hash * LINE_LENGTH;

                vec3 boxCenter = tempRootPoint +
                    vec3(
                        0.5 * LINE_SPACE,
                        0.5 * LINE_SPACE,
                        0.5 * LINE_LENGTH
                    );

                boxCenter.xy += (lineHash.xy - 0.5) * LINE_SPACE;

                // Peak-reactive line thickness

                float localBassPeak = audioBassPeak();
                float localMidPeak = audioMidPeak();

                float localKick = kickShockwave(
                    tempRootPoint.z
                );

                float thickness =
                    LINE_WIDTH *
                    (
                        1.0 +
                        localBassPeak * 0.7 +
                        localMidPeak * 0.4 +
                        localKick * 1.5
                    );

                vec3 boxSize = vec3(
                    thickness,
                    thickness,
                    LINE_LENGTH * (1.0 - lineHash.z)
                );

                // Original color palette

                vec3 color = FIRST_COLOR;

                if (lineHash.x < 0.5)
                {
                    color = SECOND_COLOR;
                }

                // MidPeak chromatic modulation

                float colorBlend = clamp(
                    audioMidPeak() * 0.55 +
                    audioTreblePeak() * 0.15,
                    0.0,
                    0.7
                );

                color = mix(
                    color,
                    mix(FIRST_COLOR, SECOND_COLOR, colorBlend),
                    colorBlend
                );

                // VoicePeak tint

                color = mix(
                    color,
                    vec3(0.55, 0.9, 1.3),
                    audioVoicePeak() * 0.12
                );

                float sdf = boxSDF(
                    point - boxCenter,
                    boxSize
                );

                if (sdf < minSDF)
                {
                    mainColor = color;
                    minSDF = sdf;
                }
            }
        }
    }

    return vec4(mainColor, minSDF);
}

// ============================================================================
// COMPLETE SCENE SDF
// ============================================================================

vec4 objectSDF(vec3 point)
{
    point += spaceBounding(point);

    vec4 lines = repeatBoxSDF(point);

    // BassPeak-reactive cylinder

    float bassPeak = audioBassPeak();

    float breathing =
        bassPeak * BASS_TUNNEL_EXPANSION +
        bassPeak * 0.045;

    // KickPeak local expansion

    breathing += kickShockwave(point.z) * 0.07;

    float outerRadius =
        BOUNDING_CYLINDER + breathing;

    float innerRadius = max(
        INSIDE_CYLINDER - breathing * 0.35,
        0.1
    );

    float cylinder = cylinderSDF(
        point,
        outerRadius
    );

    float insideCylinder = -cylinderSDF(
        point,
        innerRadius
    );

    float object = multiplyObjects(
        lines.a,
        cylinder
    );

    object = multiplyObjects(
        object,
        insideCylinder
    );

    return vec4(
        lines.rgb,
        object
    );
}

// ============================================================================
// RAYMARCH
// ============================================================================

vec3 rayMarch(
    vec3 rayOrigin,
    vec3 rayDirection,
    out vec3 color
)
{
    color = vec3(0.0);

    float dist = 0.0;

    for (float i = 0.0; i < RAYMARCH_ITERATIONS; i++)
    {
        vec4 sdfData = objectSDF(rayOrigin);

        // Audio peak energy

        float bassPeakEnergy = audioBassPeak();
        float midPeakEnergy = audioMidPeak();
        float treblePeakEnergy = audioTreblePeak();

        float kickEnergy = audioKickPeak();
        float snareEnergy = audioSnarePeak();

        float voiceEnergy = audioVoicePeak();

        float localKickWave = kickShockwave(rayOrigin.z);

        // Original tunnel lighting

        float emission = sqrt(
            1.0 - smoothstep(
                0.0,
                0.8,
                max(sdfData.a, 0.0)
            )
        );

        float fogAttenuation = pow(
            smoothstep(
                FOG_DISTANCE * 0.6,
                0.0,
                dist
            ),
            3.0
        );

        // Peak-reactive geometry illumination

        float geometryEnergy =
            bassPeakEnergy * 0.35 +
            midPeakEnergy * 0.55 +
            treblePeakEnergy * 0.65;

        float audioEmission =
            1.0 +
            geometryEnergy * 0.3 +
            kickEnergy * KICK_GEOMETRY_STRENGTH +
            snareEnergy * 0.25;

        color += sdfData.rgb *
            emission *
            fogAttenuation *
            0.2 *
            audioEmission;

        // KickPeak propagating light

        float kickGlow = exp(
            -max(sdfData.a, 0.0) * 32.0
        );

        color += sdfData.rgb *
            kickGlow *
            localKickWave *
            0.45 *
            fogAttenuation;

        // SnarePeak geometric flash

        float geometryGlow = exp(
            -max(sdfData.a, 0.0) * 45.0
        );

        float snareFlash =
            snareEnergy *
            SNARE_FLASH_STRENGTH;

        color += sdfData.rgb *
            geometryGlow *
            snareFlash *
            0.20 *
            fogAttenuation;

        color += vec3(0.65, 0.8, 1.0) *
            geometryGlow *
            snareEnergy *
            0.12 *
            fogAttenuation;

        // KickPeak geometry illumination

        color += sdfData.rgb *
            kickGlow *
            kickEnergy *
            0.12 *
            fogAttenuation;

        // TreblePeak micro flashes

        float trebleGlow = exp(
            -max(sdfData.a, 0.0) * 65.0
        );

        float trebleFlash =
            treblePeakEnergy * 0.45;

        color += vec3(0.55, 0.85, 1.2) *
            trebleGlow *
            trebleFlash *
            0.13 *
            fogAttenuation;

        // VoicePeak ambient illumination

        color += vec3(0.25, 0.65, 1.0) *
            emission *
            voiceEnergy *
            VOICE_AMBIENT_STRENGTH *
            0.15 *
            fogAttenuation;

        // Advance ray

        float stepSize = max(sdfData.a * 0.7, 0.001);

        rayOrigin += rayDirection * stepSize;

        dist += stepSize;

        // Termination

        if (dist > FOG_DISTANCE)
        {
            break;
        }

        if (length(rayOrigin.xy) > BOUNDING_CYLINDER + 10.0)
        {
            break;
        }
    }

    return rayOrigin;
}

// ============================================================================
// MAIN
// ============================================================================

void main()
{
    vec2 fragCoord = vUv * uResolution;

    // --------------------------------------------------------
    // CAMERA POSITION
    // --------------------------------------------------------

    vec3 cameraCenter = vec3(
        0.0,
        0.0,
        -TIME * 10.0
    );

    cameraCenter -= cameraSpaceBounding(cameraCenter);

    vec3 prevCameraCenter = vec3(
        0.0,
        0.0,
        -(TIME - 0.01) * 10.0
    );

    prevCameraCenter -= cameraSpaceBounding(prevCameraCenter);

    vec3 nextCameraCenter = vec3(
        0.0,
        0.0,
        -(TIME + 0.4) * 10.0
    );

    nextCameraCenter -= cameraSpaceBounding(nextCameraCenter);

    // --------------------------------------------------------
    // CAMERA ORIENTATION
    // --------------------------------------------------------

    vec3 velocityVector = -normalize(
        nextCameraCenter - prevCameraCenter
    );

    vec3 cameraUp = -normalize(
        cross(
            velocityVector,
            vec3(1.0, 0.0, 0.0)
        )
    );

    vec3 cameraRight = -cross(
        velocityVector,
        cameraUp
    );

    mat3x3 cameraRotation = mat3x3(
        cameraRight,
        cameraUp,
        velocityVector
    );

    // --------------------------------------------------------
    // RAY DIRECTION
    // --------------------------------------------------------

    vec3 rayOrigin = cameraCenter;

    vec3 rayDirection = cameraRotation *
        normalize(castPlanePoint(fragCoord));

    // --------------------------------------------------------
    // RAYMARCH
    // --------------------------------------------------------

    vec3 color = vec3(0.0);

    vec3 hitPoint = rayMarch(
        rayOrigin,
        rayDirection,
        color
    );

    vec4 sdf = objectSDF(hitPoint);

    float vision = smoothstep(
        0.01,
        0.0,
        sdf.a
    );

    float fog = sqrt(
        smoothstep(
            FOG_DISTANCE,
            0.0,
            distance(cameraCenter, hitPoint)
        )
    );

    // --------------------------------------------------------
    // ORIGINAL AMBIENT LIGHTING
    // --------------------------------------------------------

    vec3 ambient = mix(
        SECOND_COLOR,
        FIRST_COLOR,
        pow(sin(TIME) * 0.5 + 0.5, 2.0) * 0.6
    );

    ambient *= sqrt(
        (sin(TIME) + sin(TIME * 3.0)) * 0.25 + 1.0
    );

    // --------------------------------------------------------
    // PEAK-ONLY AMBIENT MODULATION
    // --------------------------------------------------------

    float ambientBassPeak = audioBassPeak();
    float ambientMidPeak = audioMidPeak();
    float ambientTreblePeak = audioTreblePeak();

    float ambientVoice = audioVoicePeak();

    float ambientKick = audioKickPeak();
    float ambientSnare = audioSnarePeak();

    ambient *=
        1.0 +
        ambientBassPeak * 0.15 +
        ambientMidPeak * 0.10 +
        ambientTreblePeak * 0.10 +
        ambientVoice * 0.12;

    ambient *=
        1.0 +
        ambientKick * 0.10 +
        ambientSnare * 0.08;

    ambient = mix(
        ambient,
        mix(FIRST_COLOR, SECOND_COLOR, 0.5),
        ambientMidPeak * 0.12
    );

    ambient += vec3(0.2, 0.35, 0.6) *
        ambientTreblePeak *
        0.06;

    // --------------------------------------------------------
    // CONTROLLED BLOOM
    // --------------------------------------------------------

    vec3 bloom = smoothstep(
        0.0,
        15.0,
        color
    );

    // --------------------------------------------------------
    // FINAL COMPOSITION
    // --------------------------------------------------------

    color = color * vision * 0.055 * fog +
            bloom * 0.65 +
            ambient * 0.24;

    color += vec3(0.08, 0.22, 0.35) *
        ambientVoice *
        0.10;

    color = smoothstep(
        -0.01,
        1.5,
        color * 1.1
    );

    gl_FragColor = vec4(color, 1.0);
}
