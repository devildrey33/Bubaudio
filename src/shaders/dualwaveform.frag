varying vec2 vUv;

uniform float uTime;
uniform vec2 uResolution;

uniform float uVolume;

uniform float uBass;
uniform float uMid;
uniform float uTreble;

uniform float uBeat;
uniform float uMidBeat;
uniform float uTrebleBeat;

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

uniform sampler2D uSpectrum;
uniform sampler2D uWaveform;
uniform sampler2D uFFTHistory;
uniform float uFFTHistoryOffset;

uniform float uFlux;
uniform float uCentroid;

uniform vec2 uMouse;
uniform vec2 uMouseDelta;
uniform float uMouseMiddle;
uniform float uMouseRight;
uniform float uMouseButton4;
uniform float uMouseButton5;


//====================================================================
// CONFIG
//====================================================================

#define PI 3.14159265359

#define SPEED_ORBIT      0.35
#define SPEED_DETAIL     1.25

#define SCALE_MAIN       1.00
#define SCALE_HISTORY    1.40

#define AUDIO_SENS       1.40
#define BRIGHTNESS       1.15

#define COL_CORE         vec3(0.20,0.65,1.00)
#define COL_RING         vec3(0.10,0.95,0.80)
#define COL_HOT          vec3(1.00,0.60,0.10)
#define COL_SPARK        vec3(1.00,0.95,0.80)


//====================================================================
// HELPERS
//====================================================================

float sat(float x) { return clamp(x,0.0,1.0); }

mat2 rot(float a) {
    float s = sin(a), c = cos(a);
    return mat2(c,-s,s,c);
}

float hash21(vec2 p) {
    p = fract(p * vec2(234.34,543.21));
    p += dot(p,p + 34.45);
    return fract(p.x * p.y);
}

float spectrum(float x) {
    return texture2D(uSpectrum, vec2(clamp(x,0.0,1.0),0.0)).r;
}

float waveform(float x) {
    return texture2D(uWaveform, vec2(fract(x),0.0)).r * 2.0 - 1.0;
}

float history(vec2 uv) {
    return texture2D(uFFTHistory, uv).r;
}

float ring(vec2 p,float r,float w) {
    return exp(-abs(length(p)-r)/w);
}

float orbitNode(vec2 p,float radius,float count,float t,float size) {
    float a = atan(p.y,p.x);
    float sector = sin(a*count+t);
    float d = abs(length(p)-radius);
    return exp(-d*30.0) * pow(max(sector,0.0), size);
}


//====================================================================
// MAIN
//====================================================================

void main() {

    vec2 uv = vUv;
    vec2 p = uv * 2.0 - 1.0;
    p.x *= uResolution.x / uResolution.y;

    float t = uTime;

    float kick   = uKickPeak;
    float snare  = uSnarePeak;
    float voice  = uVoice;
    float hihat  = uHiHatPeak;

    float flux   = uFlux;
    float cent   = clamp(uCentroid,0.0,1.0);

    vec3 col = vec3(0.0);

    //==============================================================
    // CAMERA / GLOBAL MOTION
    //==============================================================

    float globalPulse = 1.0 + kick * 0.12;
    p /= globalPulse;

    p *= rot(
        t * 0.04 +
        voice * 0.10 +
        (uMouse.x - 0.5) * 0.15 * uMouseRight
    );

    //==============================================================
    // AUDIO SHAPE EXTRACTION
    //==============================================================

    float radial = length(p);
    float ang = atan(p.y,p.x);

    float specLow  = spectrum(0.10);
    float specMid  = spectrum(0.40);
    float specHigh = spectrum(0.80);

    float wave =
        waveform(fract((ang / (2.0*PI)) + 0.5)) * 0.06;

    float orbitWarp =
        wave * (0.4 + voice) +
        sin(ang * 6.0 + t) * 0.02 * voice;

    //==============================================================
    // MAIN ORBITAL SYSTEM
    //==============================================================

    float orbitR =
        0.42 +
        specLow * 0.18 +
        kick * 0.12 +
        orbitWarp;

    float mainRing =
        ring(p, orbitR, 0.010 + specMid * 0.02);

    float secondRing =
        ring(
            p,
            orbitR * (1.28 + specMid * 0.15),
            0.012
        );

    float outerRing =
        ring(
            p,
            orbitR * (1.85 + specHigh * 0.10),
            0.018
        );

    //==============================================================
    // RESONANCE NODES
    //==============================================================

    float nodeCount =
        6.0 +
        floor(specMid * 10.0);

    float nodes =
        orbitNode(
            p,
            orbitR,
            nodeCount,
            t * SPEED_ORBIT * 3.0,
            10.0
        );

    //==============================================================
    // CORE REACTOR
    //==============================================================

    float core =
        exp(-length(p) * (7.0 - uBass * 2.0));

    core *=
        1.0 +
        uBassPeak * 1.5 +
        kick * 2.0;

    //==============================================================
    // HISTORICAL MEMORY RIBBONS
    //==============================================================

    float mem = 0.0;

    for(int i=0;i<10;i++) {

        float fi = float(i) / 9.0;

        float h =
            history(vec2(fi, 0.98 - fi * 0.85));

        float r =
            0.60 +
            fi * SCALE_HISTORY +
            h * 0.22;

        float w =
            0.006 +
            h * 0.020;

        mem += ring(p,r,w) * h;
    }

    //==============================================================
    // SNARE ARCS
    //==============================================================

    float arc =
        smoothstep(
            0.90,
            1.0,
            sin(ang * 12.0 - t * 7.0)
        );

    arc *=
        ring(
            p,
            orbitR * 1.32,
            0.012
        );

    arc *=
        snare *
        (0.4 + flux * 4.0);

    //==============================================================
    // HIHAT PARTICLES
    //==============================================================

    float particles = 0.0;

    for(int i=0;i<18;i++) {

        float fi = float(i);

        float a =
            fi * 0.349 +
            t * 0.8 +
            specHigh * 2.0;

        vec2 pos =
            vec2(cos(a),sin(a))
            * (0.55 + fract(fi*0.17));

        float d = length(p-pos);

        particles +=
            exp(-d * 50.0) *
            (0.3 + hash21(pos+fi));
    }

    particles *= hihat;

    //==============================================================
    // COLOR DESIGN
    //==============================================================

    vec3 centroidColor =
        mix(
            vec3(0.15,0.55,1.0),
            vec3(1.0,0.45,0.15),
            cent
        );

    col += COL_CORE * core;
    col += centroidColor * mainRing * 1.4;
    col += COL_RING * secondRing;
    col += COL_HOT * outerRing * (0.5 + uTreble);
    col += centroidColor * nodes * (1.0 + uMidPeak);
    col += vec3(0.5,0.8,1.0) * mem * 0.8;
    col += vec3(1.0,0.9,0.7) * arc;
    col += COL_SPARK * particles * 0.5;

    //==============================================================
    // MICRODETAIL
    //==============================================================

    float micro =
        history(
            vec2(
                fract(ang/(2.0*PI)+0.5),
                0.98
            )
        );

    col +=
        centroidColor *
        micro *
        hihat *
        0.25;

    //==============================================================
    // FLUX EMPHASIS
    //==============================================================

    col *=
        1.0 +
        min(flux * 1.5, 0.8);

    //==============================================================
    // VIGNETTE
    //==============================================================

    float vignette =
        smoothstep(
            1.8,
            0.15,
            length(p)
        );

    col *= vignette;

    //==============================================================
    // SAFE TONEMAP
    //==============================================================

    col *= BRIGHTNESS;
    col = col / (1.0 + col);

    gl_FragColor = vec4(col,1.0);
}