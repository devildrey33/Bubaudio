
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
uniform float uVoicePeak;
uniform float uHiHatPeak;

uniform float uBass;
uniform float uMid;
uniform float uTreble;

uniform sampler2D uWaveform;

// ============================================================================
// QUALITY
// ============================================================================

#define AA 1
#define BASE_SPEED 3.0
#define _Steps 8.
#define _Size 0.3

// ============================================================================
// HI-HAT STAR GLOW - INTENSITY CONTROLS
// ============================================================================

#define HIHAT_GLOW_THRESHOLD_BASE  0.925
#define HIHAT_GLOW_THRESHOLD_PEAK  0.840
#define HIHAT_GLOW_BASE            0.05
#define HIHAT_GLOW_AUDIO           2.00
#define HIHAT_GLOW_BROAD           0.25
#define HIHAT_GLOW_TIGHT           0.50
#define HIHAT_STAR_FLASH           1.00

// ============================================================================
// CAMERA - FIGURE EIGHT THROUGH BLACK HOLE
// ============================================================================

#define CAMERA_EIGHT_SPEED 0.18
#define CAMERA_EIGHT_RADIUS 12.0
#define CAMERA_EIGHT_VERTICAL_SCALE 0.50

#define CAMERA_DISTANCE 25.0
#define CAMERA_HEIGHT 0.0

// ============================================================================
// CAMERA ROLL - CONTINUOUS Z AXIS ROTATION
// ============================================================================

#define CAMERA_ROLL_SPEED 0.135

// ============================================================================
// REALITY INVERSION
// ============================================================================

#define REALITY_TRANSITION_WIDTH 0.08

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

#define BASS_DISK_GLOW 0.45
#define BASS_DISK_HEAT 0.30

#define MID_TURBULENCE 0.35

#define TREBLE_TURBULENCE 0.20

#define SNARE_SHOCK_STRENGTH 0.65
#define SNARE_SHOCK_FREQUENCY 12.0
#define SNARE_SHOCK_SPEED 5.0
#define SNARE_SHOCK_WIDTH 0.45
#define SNARE_LENS_STRENGTH 0.30

// ============================================================================
// VOICE - BLACK HOLE INTERNAL FLASHES
// ============================================================================

#define VOICE_FLASH_STRENGTH 0.35
#define VOICE_FLASH_RADIUS 0.025
#define VOICE_FLASH_COUNT 5.0
#define VOICE_FLASH_SPEED 3.5
#define VOICE_FLASH_GLOW 0.30
#define VOICE_FLASH_CORE 0.40
#define VOICE_RAYMARCH_CONTRIBUTION 0.005


#define NEBULA_INTENSITY 0.097
#define NEBULA_VOICE_BOOST 0.020


#define STAR_FIELD_SCALE 1.8
#define STAR_SHARPNESS 320.0

#define INVERTED_STAR_INTENSITY 1.15
#define INVERTED_STAR_GLOW 1.0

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
// VOICE FLASHES - INTERNAL ENERGY BURSTS
// ============================================================================

float voiceFlashHash(float n)
{
    return fract(sin(n * 127.1 + 311.7) * 43758.5453);
}

vec3 blackHoleVoiceFlashes(vec3 position, float voice)
{
    vec3 emission = vec3(0.0);

    if(voice < 0.001)
        return emission;

    float cycle = uTime * VOICE_FLASH_SPEED;

    for(float i = 0.0; i < VOICE_FLASH_COUNT; i++)
    {
        float seed = i * 17.31;

        float phase = fract(
            cycle + voiceFlashHash(seed)
        );

        float envelope = smoothstep(0.0, 0.08, phase)
            * (1.0 - smoothstep(0.20, 0.65, phase));

        float theta = voiceFlashHash(seed + 1.0) * 6.2831853;
        float phi = voiceFlashHash(seed + 2.0) * 2.0 - 1.0;

        vec3 direction = vec3(
            cos(theta) * sqrt(1.0 - phi * phi),
            phi,
            sin(theta) * sqrt(1.0 - phi * phi)
        );

        float radialVariation = voiceFlashHash(seed + 3.0);

        vec3 flashPosition = direction * mix(
            _Size * 0.12,
            _Size * 0.85,
            radialVariation
        );

        float distanceToFlash = length(position - flashPosition);

        float flashSize = _Size * VOICE_FLASH_RADIUS;

        float core = exp(
            -distanceToFlash * distanceToFlash /
            (flashSize * flashSize * 0.12)
        );

        float halo = exp(
            -distanceToFlash / (flashSize * 2.5)
        );

        float expansion = 1.0 + phase * 1.8;

        float radialPulse = exp(
            -distanceToFlash * distanceToFlash /
            (flashSize * flashSize * expansion)
        );

        float intensity = envelope * voice * (
            core * VOICE_FLASH_CORE
            + halo * VOICE_FLASH_GLOW
            + radialPulse * 0.45
        );

        vec3 flashColor = mix(
            vec3(0.12, 0.45, 1.0),
            vec3(0.85, 0.35, 1.0),
            voiceFlashHash(seed + 4.0)
        );

        flashColor = mix(
            flashColor,
            vec3(0.85, 0.95, 1.0),
            core * 0.8
        );

        emission += flashColor * intensity;
    }

    return emission * VOICE_FLASH_STRENGTH;
}

// ============================================================================
// PROCEDURAL NEBULAE
// ============================================================================

float nebulaFBM(vec2 p)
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

vec3 proceduralNebula2D(vec2 uv)
{
    vec2 p = uv * 1.8;

    float warp1 = nebulaFBM(p + vec2(2.4, 1.7));
    float warp2 = nebulaFBM(p + vec2(7.1, 3.2));

    vec2 warped = p + vec2(
        warp1 - 0.5,
        warp2 - 0.5
    ) * 0.65;

    float cloud1 = nebulaFBM(warped * 2.0 + vec2(1.3, 4.7));
    float cloud2 = nebulaFBM(warped * 3.2 + vec2(8.2, 2.1));
    float cloud3 = nebulaFBM(warped * 5.0 + vec2(3.4, 9.1));

    float clouds = cloud1 * 0.55
                 + cloud2 * 0.30
                 + cloud3 * 0.15;

    float density = smoothstep(0.43, 0.76, clouds);
    density *= smoothstep(0.32, 0.52, cloud1);
    density = pow(density, 1.5);

    float detail = nebulaFBM(warped * 9.0 + vec2(5.2, 1.8));
    density *= 0.75 + detail * 0.5;

    vec3 purple = vec3(0.22, 0.055, 0.38);
    vec3 blue   = vec3(0.035, 0.12, 0.42);
    vec3 cyan   = vec3(0.025, 0.24, 0.34);
    vec3 pink   = vec3(0.42, 0.075, 0.20);

    vec3 color = mix(purple, blue, cloud2);
    color = mix(color, cyan, smoothstep(0.58, 0.85, cloud3));
    color = mix(color, pink, smoothstep(0.65, 0.88, cloud1));

    float voiceLight = 1.0 + clamp(uVoicePeak, 0.0, 1.0) * NEBULA_VOICE_BOOST;
    return color * density * NEBULA_INTENSITY * voiceLight;
}

vec3 proceduralNebula(vec3 ray)
{
    vec3 dir = normalize(ray);

    vec3 weights = pow(abs(dir), vec3(4.0));
    weights /= max(weights.x + weights.y + weights.z, 0.0001);

    vec3 nebulaX = proceduralNebula2D(dir.zy * 1.5);
    vec3 nebulaY = proceduralNebula2D(dir.xz * 1.5);
    vec3 nebulaZ = proceduralNebula2D(dir.xy * 1.5);

    return nebulaX * weights.x
         + nebulaY * weights.y
         + nebulaZ * weights.z;
}

// ============================================================================
// INVERTED UNIVERSE - STELLAR PALETTE
// ============================================================================

vec4 background(vec3 ray, float realityInversion)
{
    vec3 dir = normalize(ray);

    vec3 weights = pow(abs(dir), vec3(4.0));
    weights /= max(weights.x + weights.y + weights.z, 0.0001);

    float brightnessX = value(dir.zy * 3.0 * STAR_FIELD_SCALE, 100.0);
    float brightnessY = value(dir.xz * 3.0 * STAR_FIELD_SCALE, 100.0);
    float brightnessZ = value(dir.xy * 3.0 * STAR_FIELD_SCALE, 100.0);

    float colorX = value(dir.zy * 2.0, 20.0);
    float colorY = value(dir.xz * 2.0, 20.0);
    float colorZ = value(dir.xy * 2.0, 20.0);

    float brightness = brightnessX * weights.x
                     + brightnessY * weights.y
                     + brightnessZ * weights.z;

    float starColor = colorX * weights.x
                    + colorY * weights.y
                    + colorZ * weights.z;

    float hiHat = clamp(uHiHatPeak, 0.0, 1.0);

    float starIntensity = pow(brightness, STAR_SHARPNESS);
    starIntensity = clamp(starIntensity * 100.0, 0.0, 1.0);

    // ORIGINAL STAR PALETTE

    vec3 starTint = mix(
        vec3(1.0, 0.6, 0.2),
        vec3(0.2, 0.6, 1.0),
        starColor
    );

    float glowThreshold = mix(
        HIHAT_GLOW_THRESHOLD_BASE,
        HIHAT_GLOW_THRESHOLD_PEAK,
        hiHat
    );

    float glowX = smoothstep(glowThreshold, 0.999, brightnessX);
    float glowY = smoothstep(glowThreshold, 0.999, brightnessY);
    float glowZ = smoothstep(glowThreshold, 0.999, brightnessZ);

    float starGlow = glowX * weights.x
                   + glowY * weights.y
                   + glowZ * weights.z;

    float broadGlow = pow(clamp(starGlow, 0.0, 1.0), 1.35);
    float tightGlow = pow(clamp(starGlow, 0.0, 1.0), 3.0);

    float glowEnergy = HIHAT_GLOW_BASE + hiHat * HIHAT_GLOW_AUDIO;

    vec3 glowTint = mix(
        starTint,
        vec3(0.72, 0.86, 1.0),
        0.38
    );

    vec3 stellarGlow = glowTint * (
        broadGlow * glowEnergy * HIHAT_GLOW_BROAD
        + tightGlow * glowEnergy * HIHAT_GLOW_TIGHT
    );

    float starFlash = 1.0 + hiHat * HIHAT_STAR_FLASH;

    vec3 stars = starTint * starIntensity * starFlash;

    // PROCEDURAL NEBULA

    vec3 nebula = proceduralNebula(dir);

    // NORMAL UNIVERSE

    vec3 normalBackground = nebula + stellarGlow + stars;

    // ========================================================================
    // INVERTED UNIVERSE - CYAN / TURQUOISE / VIOLET
    // ========================================================================

    // Base appearance after the original color inversion.

    vec3 invertedBase = vec3(1.0) - pow(
        clamp(nebula + stellarGlow, 0.0, 1.0),
        vec3(0.6)
    );

    // Complementary stellar palette.

    vec3 invertedStarTint = mix(
        vec3(0.05, 0.85, 1.0),  // Electric cyan
        vec3(0.55, 0.30, 1.0),  // Violet
        smoothstep(0.35, 0.85, starColor)
    );

    // Subtle turquoise / violet halos.

    vec3 invertedGlowTint = mix(
        vec3(0.10, 0.75, 0.95),
        vec3(0.42, 0.30, 0.90),
        starColor
    );

    vec3 invertedHalo = invertedGlowTint * (
        broadGlow * glowEnergy * HIHAT_GLOW_BROAD
        + tightGlow * glowEnergy * HIHAT_GLOW_TIGHT
    ) * INVERTED_STAR_GLOW;

    // Hi-Hat keeps its original flash response.

    vec3 invertedStars = invertedStarTint
        * starIntensity
        * starFlash
        * INVERTED_STAR_INTENSITY;

    // Desired appearance AFTER the global inversion.

    vec3 invertedOutput = clamp(
        invertedBase + invertedHalo + invertedStars,
        0.0,
        1.0
    );

    // Convert back to the color expected BEFORE the final pow + inversion.

    vec3 preInversionColor = pow(
        max(vec3(1.0) - invertedOutput, vec3(0.0)),
        vec3(1.6666667)
    );

    // Smooth transition between both universes.

    vec3 backgroundColor = mix(
        normalBackground,
        preInversionColor,
        clamp(realityInversion, 0.0, 1.0)
    );

    return vec4(backgroundColor, 1.0);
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
    {
        waveX = angle01 * 2.0;
    }
    else
    {
        waveX = 2.0 - angle01 * 2.0;
    }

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

    float distanceToWave = abs(
        radius - targetRadius
    );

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

        o.rgb = clamp(o.rgb,0.,1.);

        lengthPos *= (1./_Size);

        o.rgb += redShift*(intensity+0.5)*
            (1./_Steps)*100.*distMult/
            (lengthPos*lengthPos);
    }

    o.rgb = clamp(o.rgb-0.005,0.,1.);

    return o;
}

// ============================================================================
// MAIN
// ============================================================================

void main()
{
    float bass = clamp(uBass,0.,1.);
    float mid = clamp(uMid,0.,1.);
    float treble = clamp(uTreble,0.,1.);

    float kick = clamp(uKickPeak,0.,1.);
    float snare = clamp(uSnarePeak,0.,1.);
    float voice = clamp(uVoicePeak,0.,1.);

    float speed = BASE_SPEED;

    float glowBoost = 1.0
        + bass * BASS_DISK_GLOW
        + kick * 0.15
        + snare * 0.12;

    // FIGURE EIGHT CAMERA

    float cameraPhase = uTime * CAMERA_EIGHT_SPEED;

    float sinPhase = sin(cameraPhase);
    float cosPhase = cos(cameraPhase);

    float cameraDistance = CAMERA_DISTANCE * cosPhase;

    float orbitX = CAMERA_EIGHT_RADIUS
        * sinPhase
        * cosPhase;

    float orbitY = CAMERA_EIGHT_RADIUS
        * CAMERA_EIGHT_VERTICAL_SCALE
        * sin(2.0 * cameraPhase)
        * cosPhase;

    vec3 cameraPos = vec3(
        orbitX,
        CAMERA_HEIGHT + orbitY,
        cameraDistance
    );

    // CAMERA ALWAYS LOOKS AT THE BLACK HOLE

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

    // ========================================================================
    // CONTINUOUS CAMERA ROLL
    // ========================================================================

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

    // ========================================================================
    // REALITY CROSSING DETECTION
    // ========================================================================

    float realityInversion = smoothstep(
        -REALITY_TRANSITION_WIDTH,
         REALITY_TRANSITION_WIDTH,
        -cosPhase
    );

    // SCREEN COORDINATES

    vec2 fragCoord = vUv*uResolution;

    vec4 colOut = vec4(0.);

    for(int j=0;j<AA;j++)
    for(int i=0;i<AA;i++)
    {
        vec2 screenCoord =
            (fragCoord-uResolution.xy*0.5
            +vec2(i,j)/float(AA))/uResolution.x;

        vec3 ray = normalize(
            tiltedForward
            + screenCoord.x * tiltedRight
            + screenCoord.y * tiltedUp
        );

        vec3 pos = cameraPos;

        vec4 col = vec4(0.);
        vec4 glow = vec4(0.);
        vec4 outCol = vec4(100.);

        // GRAVITATIONAL RAYMARCHING

        for(int disks=0;disks<20;disks++)
        {
            for(int h=0;h<6;h++)
            {
                float dotpos = max(dot(pos,pos),0.000001);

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

                // KICK GRAVITATIONAL LENSING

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

                // SNARE GRAVITATIONAL SHOCKWAVES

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

                // GRAVITATIONAL BENDING

                float bendForce = stepDist*
                    invDistSqr*_Size*0.625;

                bendForce *= kickLens*snareLens;

                ray = normalize(
                    ray-(bendForce*invDist)*pos
                );

                pos += stepDist*ray;

                // GRAVITATIONAL GLOW

                glow += vec4(1.2,1.1,1.,1.)*
                    (0.01*glowBoost*stepDist*
                    invDistSqr*invDistSqr*
                    clamp(centDist*2.-1.2,0.,1.));

                // VOICE - INTERNAL BLACK HOLE FLASHES

                vec3 voiceEmission = blackHoleVoiceFlashes(
                    pos,
                    voice
                );


                glow.rgb += voiceEmission
                    * stepDist
                    * VOICE_RAYMARCH_CONTRIBUTION;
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
                vec4 bg = background(ray, realityInversion);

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

        // FINAL COLOR

        if(outCol.r==100.)
        {
            outCol = vec4(
                col.rgb+glow.rgb*(col.a+glow.a),
                1.
            );
        }

        col = outCol;

        // ORIGINAL COLOR PROCESSING

        col.rgb = pow(col.rgb,vec3(0.6));

        // ====================================================================
        // REALITY INVERSION - COMPLETE IMAGE
        // ====================================================================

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

        colOut += col/float(AA*AA);
    }

    gl_FragColor = vec4(colOut.rgb,1.0);
}
