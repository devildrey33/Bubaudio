// ============================================================================
// Black Hole with Accretion Disk (Bubaudio adaptation)
// ----------------------------------------------------------------------------
// Original shader: "Black hole with accretion disk" by set111
// Original source: https://www.shadertoy.com/view/tsBXW3
// Original license: CC BY-NC-SA 4.0 (Shadertoy default - verify on the original source page before any commercial use)
// Adapted by: Bubaudio
// ============================================================================


precision highp float;

varying vec2 vUv;

uniform float uTime;
uniform vec2 uResolution;

uniform float uKickPeak;
uniform float uSnarePeak;

uniform float uBass;
uniform float uMid;
uniform float uTreble;

uniform sampler2D uFFTHistory;
uniform float uFFTHistoryOffset;

// ============================================================================
// QUALITY
// ============================================================================

#define AA 1
#define BASE_SPEED 3.0
#define _Steps 12.
#define _Size 0.3

// ============================================================================
// CAMERA
// ============================================================================

#define CAMERA_ORBIT_SPEED 0.10
#define CAMERA_ORBIT_OFFSET 0.0

#define CAMERA_ORBIT_MIN 0.25
#define CAMERA_ORBIT_MAX 0.70

#define CAMERA_ORBIT_RADIUS 15.0
#define CAMERA_DISTANCE_BREATH 1.08

// Rotación vertical (eje X).
#define CAMERA_ELEVATION_MIN -1.13
#define CAMERA_ELEVATION_MAX .86
#define CAMERA_ELEVATION_SPEED .03

#define CAMERA_BOB_SPEED 0.23
#define CAMERA_BOB_HEIGHT 0.035

// Camera roll (Z axis).
#define CAMERA_ROLL_SPEED 0.17
#define CAMERA_ROLL_AMPLITUDE 0.055
#define CAMERA_ROLL_SECONDARY 0.018
#define CAMERA_ROLL_SECONDARY_SPEED 0.31
// ============================================================================
// KICK - GRAVITATIONAL WAVES
// ============================================================================

#define KICK_LENS_STRENGTH 0.75
#define KICK_LENS_FALLOFF 0.35

#define KICK_WAVE_FREQUENCY 9.0
#define KICK_WAVE_SPEED 3.5
#define KICK_WAVE_AMPLITUDE 0.45
#define KICK_WAVE_WIDTH 0.65

// ============================================================================
// AUDIO REACTIVITY
// ============================================================================

// BASS - Accretion disk

#define BASS_DISK_SPEED 0.22
#define BASS_DISK_GLOW 0.45
#define BASS_DISK_HEAT 0.30

// MID - Plasma turbulence

#define MID_TURBULENCE 0.35
#define MID_DISK_VARIATION 0.18

// TREBLE - Fine plasma details

#define TREBLE_TURBULENCE 0.20

// SNARE - Gravitational shockwaves

#define SNARE_SHOCK_STRENGTH 0.65
#define SNARE_SHOCK_FREQUENCY 12.0
#define SNARE_SHOCK_SPEED 5.0
#define SNARE_SHOCK_WIDTH 0.45
#define SNARE_LENS_STRENGTH 0.30

// DYNAMIC DISK COLORS

#define DISK_COLOR_SPEED 0.12
#define DISK_COLOR_BASS_SPEED 0.08
#define DISK_COLOR_SATURATION 1.0
#define DISK_COLOR_VARIATION 0.22

// ============================================================================
// UTILS
// ============================================================================

float hash(float x)
{
    return fract(sin(x)*152754.742);
}

float hash(vec2 x)
{
    return hash(x.x + hash(x.y));
}

float value(vec2 p, float f)
{
    float bl = hash(floor(p*f + vec2(0.,0.)));
    float br = hash(floor(p*f + vec2(1.,0.)));
    float tl = hash(floor(p*f + vec2(0.,1.)));
    float tr = hash(floor(p*f + vec2(1.,1.)));

    vec2 fr = fract(p*f);
    fr = (3. - 2.*fr)*fr*fr;

    float b = mix(bl,br,fr.x);
    float t = mix(tl,tr,fr.x);

    return mix(b,t,fr.y);
}

// ============================================================================
// NEBULA
// ============================================================================

vec4 nebulae(vec2 uv)
{
    float n = texture2D(
        uFFTHistory,
        vec2(
            fract(uv.x*1.5),
            clamp(uFFTHistoryOffset,0.,1.)
        )
    ).r;

    vec3 col = mix(
        vec3(0.02,0.05,0.14),
        vec3(0.45,0.20,0.55),
        n
    );

    col += vec3(0.12,0.32,0.45)*n*n;

    return vec4(clamp(col,0.,1.),1.);
}

// ============================================================================
// BACKGROUND
// ============================================================================

vec4 background(vec3 ray)
{
    vec2 uv = ray.xy;

    if(abs(ray.x)>0.5)
        uv.x = ray.z;
    else if(abs(ray.y)>0.5)
        uv.y = ray.z;

    float brightness = value(uv*3.,100.);
    float color = value(uv*2.,20.);

    brightness = pow(brightness,256.);
    brightness = clamp(brightness*100.,0.,1.);

    vec3 stars = brightness*mix(
        vec3(1.,.6,.2),
        vec3(.2,.6,1.),
        color
    );

    vec4 neb = nebulae(uv*1.5);

    neb.xyz += neb.xxx + neb.yyy + neb.zzz;
    neb.xyz *= 0.25;

    neb *= neb;
    neb *= neb;
    neb *= neb;
    neb *= neb;

    neb.xyz += stars;

    return neb;
}


// ============================================================================
// DYNAMIC ACCRETION DISK PALETTE
// ============================================================================

vec3 diskPalette(float t)
{
    vec3 c0 = vec3(1.0, 0.20, 0.025); // Deep orange
    vec3 c1 = vec3(1.0, 0.75, 0.12); // Golden
    vec3 c2 = vec3(0.85, 0.95, 1.0); // White blue
    vec3 c3 = vec3(0.05, 0.75, 1.0); // Electric cyan
    vec3 c4 = vec3(0.55, 0.12, 1.0); // Violet
    vec3 c5 = vec3(1.0, 0.08, 0.28); // Crimson

    t = fract(t) * 6.0;

    float segment = floor(t);
    float f = fract(t);

    f = f * f * (3.0 - 2.0 * f);

    if(segment < 1.0) return mix(c0, c1, f);
    if(segment < 2.0) return mix(c1, c2, f);
    if(segment < 3.0) return mix(c2, c3, f);
    if(segment < 4.0) return mix(c3, c4, f);
    if(segment < 5.0) return mix(c4, c5, f);

    return mix(c5, c0, f);
}

// ============================================================================
// ACCRETION DISK
// ============================================================================

vec4 raymarchDisk(vec3 ray,vec3 zeroPos,float speed)
{
    vec3 position = zeroPos;

    float lengthPos = length(position.xz);

    float dist = min(
        1.,
        lengthPos*(1./_Size)*0.5
    )*_Size*0.4*(1./_Steps)/abs(ray.y);

    position += dist*_Steps*ray*0.5;

    vec2 deltaPos;

    deltaPos.x = -zeroPos.z*0.01+zeroPos.x;
    deltaPos.y = zeroPos.x*0.01+zeroPos.z;

    deltaPos = normalize(deltaPos-zeroPos.xz);

    float parallel = dot(ray.xz,deltaPos);
    parallel /= sqrt(lengthPos);
    parallel *= 0.5;

    float redShift = parallel+0.3;
    redShift *= redShift;
    redShift = clamp(redShift,0.,1.);

    float disMix = clamp(
        (lengthPos-_Size*2.)*(1./_Size)*0.24,
        0.,1.
    );

        // ------------------------------------------------------------------------
    // DYNAMIC CHROMATIC EVOLUTION
    // ------------------------------------------------------------------------

    float colorTime = uTime * (
        DISK_COLOR_SPEED
        + clamp(uBass, 0.0, 1.0) * DISK_COLOR_BASS_SPEED
    );

    float radialPosition = clamp(
        (lengthPos - _Size * 0.75) / (_Size * 9.0),
        0.0,
        1.0
    );

    float colorPhase = colorTime
        + radialPosition * DISK_COLOR_VARIATION;

    vec3 dynamicColor = diskPalette(colorPhase);

    // Original radial temperature distribution.
    vec3 insideCol = mix(
        vec3(1.0, 0.8, 0.0),
        vec3(0.5, 0.13, 0.02) * 0.2,
        disMix
    );

    // Blend the original temperature with the animated palette.
    insideCol = mix(
        insideCol,
        dynamicColor,
        DISK_COLOR_SATURATION
    );

    // Preserve relativistic Doppler coloration.
    insideCol *= mix(
        vec3(0.4, 0.2, 0.1),
        vec3(1.6, 2.4, 4.0),
        redShift
    );

    // BASS: plasma temperature and luminosity.
    float bassHeat = 1.0
        + clamp(uBass, 0.0, 1.0) * BASS_DISK_HEAT;

    insideCol *= 1.25 * bassHeat;

    redShift += 0.12;
    redShift *= redShift;

    vec4 o = vec4(0.);

    for(float i=0.;i<_Steps;i++)
    {
        position -= dist*ray;

        float intensity = clamp(
            1.-abs((i-0.8)*(1./_Steps)*2.),
            0.,1.
        );

        float lengthPos = length(position.xz);
        float distMult = 1.;

        distMult *= clamp(
            (lengthPos-_Size*0.75)*(1./_Size)*1.5,
            0.,1.
        );

        distMult *= clamp(
            (_Size*10.-lengthPos)*(1./_Size)*0.20,
            0.,1.
        );

        distMult *= distMult;

        float u = lengthPos
                + uTime*speed*0.3
                + intensity*_Size*0.2;

        vec2 xy;

        float rot = mod(uTime*speed,8192.);

        xy.x = -position.z*sin(rot)+position.x*cos(rot);
        xy.y = position.x*sin(rot)+position.z*cos(rot);

        float x = abs(xy.x/xy.y);
        float angle = 0.02*atan(x);

        const float f = 70.;

        float noise = value(
            vec2(angle,u*(1./_Size)*0.05),
            f
        );

        noise = noise*0.66+0.33*value(
            vec2(angle,u*(1./_Size)*0.05),
            f*2.
        );

        // MID: organic plasma turbulence.

        float midNoise = value(
            vec2(
                angle*1.7 + uTime*0.025,
                u*(1./_Size)*0.09
            ),
            f*1.5
        );

        noise += (midNoise-0.5)
            * clamp(uMid,0.0,1.0)
            * MID_TURBULENCE;

        // TREBLE: finer plasma structures.

        float fineNoise = value(
            vec2(
                angle*3.0 - uTime*0.06,
                u*(1./_Size)*0.16
            ),
            f*3.0
        );

        noise += (fineNoise-0.5)
            * clamp(uTreble,0.0,1.0)
            * TREBLE_TURBULENCE;

        noise = clamp(noise,0.0,1.0);

        float extraWidth = noise*
            (1.-clamp(i*(1./_Steps)*2.-1.,0.,1.));

        float alpha = clamp(
            noise*(intensity+extraWidth)*
            ((1./_Size)*10.+0.01)*
            dist*distMult,
            0.,1.
        );

        vec3 col = 2.*mix(
            vec3(0.3,0.2,0.15)*insideCol,
            insideCol,
            min(1.,intensity*2.)
        );

        o = clamp(
            vec4(
                col*alpha+o.rgb*(1.-alpha),
                o.a*(1.-alpha)+alpha
            ),
            vec4(0.),
            vec4(1.)
        );

        lengthPos *= (1./_Size);

        o.rgb += redShift*(intensity+0.5)*
            (1./_Steps)*100.*distMult/
            (lengthPos*lengthPos);
    }

    o.rgb = clamp(o.rgb-0.005,0.,1.);

    return o;
}

// ============================================================================
// ROTATION
// ============================================================================

void Rotate(inout vec3 vector,vec2 angle)
{
    vector.yz = cos(angle.y)*vector.yz
              + sin(angle.y)*vec2(-1,1)*vector.zy;

    vector.xz = cos(angle.x)*vector.xz
              + sin(angle.x)*vec2(-1,1)*vector.zx;
}

// ============================================================================
// MAIN
// ============================================================================

void main()
{
    // ------------------------------------------------------------------------
    // AUDIO
    // ------------------------------------------------------------------------

    float bass = clamp(uBass,0.,1.);
    float mid = clamp(uMid,0.,1.);
    float treble = clamp(uTreble,0.,1.);

    float kick = clamp(uKickPeak,0.,1.);
    float snare = clamp(uSnarePeak,0.,1.);

    // ------------------------------------------------------------------------
    // ACCRETION DISK ENERGY
    // ------------------------------------------------------------------------

    float speed = BASE_SPEED * (
        1.0 + bass * BASS_DISK_SPEED
    );

    float glowBoost = 1.0
        + bass * BASS_DISK_GLOW
        + kick * 0.15
        + snare * 0.12;

    // ------------------------------------------------------------------------
    // CAMERA ANIMATION
    // ------------------------------------------------------------------------

    // Horizontal orbit: restricted to 25%-75% of a full revolution.
    float orbitPhase = 0.5 + 0.5 * sin(
        uTime * CAMERA_ORBIT_SPEED + CAMERA_ORBIT_OFFSET
    );

    float orbit = mix(
        CAMERA_ORBIT_MIN,
        CAMERA_ORBIT_MAX,
        orbitPhase
    ) * 6.28318530718;

    // Camera distance breathing.
    float cameraDistance = CAMERA_ORBIT_RADIUS
        + sin(uTime * 0.11) * CAMERA_DISTANCE_BREATH;

    // Vertical rotation: independent, limited movement.
    float elevationPhase = 0.5 + 0.5 * sin(
        uTime * CAMERA_ELEVATION_SPEED
    );

    float verticalAngle = mix(
        CAMERA_ELEVATION_MIN,
        CAMERA_ELEVATION_MAX,
        elevationPhase
    );

    float verticalBob = sin(
        uTime * CAMERA_BOB_SPEED
    ) * CAMERA_BOB_HEIGHT;

    // Camera roll: smooth independent Z-axis rotation.
    float cameraRoll =
        sin(uTime * CAMERA_ROLL_SPEED)
        * CAMERA_ROLL_AMPLITUDE;

    cameraRoll +=
        sin(uTime * CAMERA_ROLL_SECONDARY_SPEED)
        * CAMERA_ROLL_SECONDARY;

    vec2 angle = vec2(
        orbit,
        verticalAngle
    );

    vec2 fragCoord = vUv*uResolution;

    vec2 fragCoordRot;

    fragCoordRot.x = fragCoord.x*0.985+fragCoord.y*0.174;
    fragCoordRot.y = fragCoord.y*0.985-fragCoord.x*0.174;

    fragCoordRot += vec2(-0.06,0.12)*uResolution.xy;

    vec4 colOut = vec4(0.);

    for(int j=0;j<AA;j++)
    for(int i=0;i<AA;i++)
    {
        vec2 screenCoord =
            (fragCoordRot-uResolution.xy*0.5
            +vec2(i,j)/float(AA))/uResolution.x;

        // Apply camera roll around Z axis.
        float rollCos = cos(cameraRoll);
        float rollSin = sin(cameraRoll);

        screenCoord = vec2(
            rollCos*screenCoord.x - rollSin*screenCoord.y,
            rollSin*screenCoord.x + rollCos*screenCoord.y
        );

        vec3 ray = normalize(
            vec3(screenCoord, 1.0)
        );

        vec3 pos = vec3(
            0.,
            0.05+verticalBob,
            -cameraDistance
        );

        float dist = length(pos);

        Rotate(pos,angle);

        vec2 rayAngle = angle;

        rayAngle.xy -= min(
            0.3/dist,
            3.14
        )*vec2(1.,0.5);

        Rotate(ray,rayAngle);

        vec4 col = vec4(0.);
        vec4 glow = vec4(0.);
        vec4 outCol = vec4(100.);

        // --------------------------------------------------------------------
        // GRAVITATIONAL RAYMARCHING
        // --------------------------------------------------------------------

        for(int disks=0;disks<20;disks++)
        {
            for(int h=0;h<6;h++)
            {
                float dotpos = dot(pos,pos);
                float invDist = inversesqrt(dotpos);
                float centDist = dotpos*invDist;

                float stepDist = 0.92*abs(pos.y/ray.y);

                float farLimit = centDist*0.5;

                float closeLimit = centDist*0.1
                    +0.05*centDist*centDist*(1./_Size);

                stepDist = min(
                    stepDist,
                    min(farLimit,closeLimit)
                );

                float invDistSqr = invDist*invDist;

                // ------------------------------------------------------------
                // KICK: GRAVITATIONAL LENSING + PROPAGATING WAVES
                // ------------------------------------------------------------

                float lensFalloff = exp(
                    -centDist*KICK_LENS_FALLOFF
                );

                float wavePhase =
                    centDist*KICK_WAVE_FREQUENCY
                    -uTime*KICK_WAVE_SPEED;

                float wavePattern = sin(wavePhase);

                float waveEnvelope = exp(
                    -abs(wavePattern)*KICK_WAVE_WIDTH
                );

                float gravitationalWave =
                    wavePattern*
                    waveEnvelope*
                    KICK_WAVE_AMPLITUDE;

                float kickLens = 1.0+
                    kick*
                    KICK_LENS_STRENGTH*
                    lensFalloff*
                    (1.0+gravitationalWave);

                // ------------------------------------------------------------
                // SNARE: INDEPENDENT GRAVITATIONAL SHOCKWAVE
                // ------------------------------------------------------------

                float snarePhase =
                    centDist*SNARE_SHOCK_FREQUENCY
                    -uTime*SNARE_SHOCK_SPEED;

                float snarePattern = sin(snarePhase);

                float snareEnvelope = exp(
                    -abs(snarePattern)*SNARE_SHOCK_WIDTH
                );

                float snareShock =
                    snare*
                    snareEnvelope*
                    SNARE_SHOCK_STRENGTH;

                float snareLens = 1.0
                    + snareShock*SNARE_LENS_STRENGTH;

                // ------------------------------------------------------------
                // GRAVITATIONAL BENDING
                // ------------------------------------------------------------

                float bendForce = stepDist*
                    invDistSqr*_Size*0.625;

                bendForce *= kickLens*snareLens;

                ray = normalize(
                    ray-(bendForce*invDist)*pos
                );

                pos += stepDist*ray;

                // ------------------------------------------------------------
                // GRAVITATIONAL GLOW
                // ------------------------------------------------------------

                glow += vec4(1.2,1.1,1.,1.)*
                    (0.01*glowBoost*stepDist*
                    invDistSqr*invDistSqr*
                    clamp(centDist*2.-1.2,0.,1.));
            }

            float dist2 = length(pos);

            if(dist2<_Size*0.1)
            {
                outCol = vec4(
                    col.rgb*col.a+glow.rgb*(1.-col.a),
                    1.
                );

                break;
            }
            else if(dist2>_Size*1000.)
            {
                vec4 bg = background(ray);

                outCol = vec4(
                    col.rgb*col.a+
                    bg.rgb*(1.-col.a)+
                    glow.rgb*(1.-col.a),
                    1.
                );

                break;
            }
            else if(abs(pos.y)<=_Size*0.002)
            {
                vec4 diskCol = raymarchDisk(
                    ray,
                    pos,
                    speed
                );

                pos.y = 0.;

                pos += abs(_Size*0.001/ray.y)*ray;

                col = vec4(
                    diskCol.rgb*(1.-col.a)+col.rgb,
                    col.a+diskCol.a*(1.-col.a)
                );
            }
        }

        // --------------------------------------------------------------------
        // FINAL COLOR
        // --------------------------------------------------------------------

        if(outCol.r==100.)
        {
            outCol = vec4(
                col.rgb+glow.rgb*(col.a+glow.a),
                1.
            );
        }

        col = outCol;

        col.rgb = pow(col.rgb,vec3(0.6));

        colOut += col/float(AA*AA);
    }

    gl_FragColor = vec4(colOut.rgb,1.0);
}
