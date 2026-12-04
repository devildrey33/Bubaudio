precision highp float;

/*
================================================================
 BUBAUDIO — EVENT HORIZON: THE SINGULARITY ENGINE
================================================================

CONCEPTO:
Un agujero negro musical rodeado por un mecanismo orbital de
anillos espectrales, estructuras gravitacionales y fragmentos
de energía que representan los acontecimientos de la canción.

KICK   : Expande el horizonte y desplaza las estructuras orbitales.
SNARE  : Fragmenta los anillos y genera pulsos radiales secundarios.
VOICE  : Deforma orgánicamente las órbitas y modifica su cromatismo.
HIHAT  : Genera partículas, filamentos y microdestellos orbitales.

SPECTRUM   : Determina la geometría y distribución de los anillos.
WAVEFORM   : Introduce deformaciones reales en sus superficies.
FFTHISTORY : Construye una memoria espectral persistente alrededor
             del agujero negro, convirtiendo la evolución musical
             en estructuras orbitales de diferente antigüedad.

El resultado es un sistema gravitacional vivo que interpreta
la música mediante geometría, movimiento y comportamiento.
================================================================
*/

// ================================================================
// 1. CONFIGURACIÓN GENERAL
// ================================================================

#define PI 3.14159265359
#define TAU 6.28318530718
#define EPS 0.0001

// Resolución geométrica
#define RING_COUNT 5
#define HISTORY_LAYERS 7
#define PARTICLE_COUNT 42
#define DETAIL_STEPS 4

// Escalas
#define GLOBAL_SCALE 1.0
#define BLACK_HOLE_RADIUS 0.185
#define RING_SPACING 0.075
#define HISTORY_SCALE 1.0

// Intensidades generales
#define RING_INTENSITY 1.35
#define HISTORY_INTENSITY 0.85
#define PARTICLE_INTENSITY 1.25
#define DETAIL_INTENSITY 0.65
#define CORE_INTENSITY 1.4

// Velocidades
#define ORBIT_SPEED 0.12
#define INNER_SPEED 0.28
#define HISTORY_SPEED 0.025
#define PARTICLE_SPEED 0.22
#define ROTATION_SPEED 0.035

// Sensibilidad musical
#define KICK_SENSITIVITY 1.25
#define SNARE_SENSITIVITY 1.15
#define VOICE_SENSITIVITY 0.85
#define HIHAT_SENSITIVITY 1.3
#define FLUX_SENSITIVITY 1.1

// Brillos
#define GLOW_STRENGTH 1.2
#define PEAK_FLASH 0.75
#define MAX_BRIGHTNESS 2.8

// Paleta principal
#define COLOR_VOID vec3(0.002,0.003,0.009)
#define COLOR_CORE vec3(0.015,0.025,0.065)
#define COLOR_GOLD vec3(1.0,0.39,0.09)
#define COLOR_CYAN vec3(0.08,0.75,1.0)
#define COLOR_VIOLET vec3(0.58,0.19,1.0)
#define COLOR_PINK vec3(1.0,0.12,0.43)
#define COLOR_WHITE vec3(0.85,0.95,1.0)

// ================================================================
// 2. UNIFORMS
// ================================================================

varying vec2 vUv;

uniform float uTime;
uniform vec2 uResolution;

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

// ================================================================
// 3. FUNCIONES AUXILIARES
// ================================================================

float saturate(float x) {
    return clamp(x,0.0,1.0);
}

float hash21(vec2 p) {
    p = fract(p*vec2(123.34,456.21));
    p += dot(p,p+45.32);
    return fract(p.x*p.y);
}

float hash11(float p) {
    return fract(sin(p*127.1)*43758.5453);
}

mat2 rotate2D(float a) {
    float c = cos(a);
    float s = sin(a);
    return mat2(c,-s,s,c);
}

float lineGlow(float x,float width) {
    return exp(-abs(x)/max(width,EPS));
}

float ringMask(float r,float radius,float width) {
    return lineGlow(r-radius,width);
}

float band(float x) {
    return texture2D(uSpectrum,vec2(clamp(x,0.002,0.998),0.5)).r;
}

// Espectro con muestreo local suavizado.
float spectrumSmooth(float x) {
    float a = band(x-0.012);
    float b = band(x);
    float c = band(x+0.012);
    return a*0.25+b*0.5+c*0.25;
}

// Forma de onda centrada en cero.
float waveform(float x) {
    return texture2D(
        uWaveform,
        vec2(fract(x),0.5)
    ).r*2.0-1.0;
}

// Memoria espectral.
// La zona superior contiene los datos más recientes.
float historySample(float frequency,float age) {
    float y = clamp(
        1.0-age+uFFTHistoryOffset,
        0.002,
        0.998
    );

    return texture2D(
        uFFTHistory,
        vec2(clamp(frequency,0.002,0.998),y)
    ).r;
}

// Mezcla cromática musical.
vec3 spectralColor(float f,float energy) {
    vec3 c1 = mix(COLOR_GOLD,COLOR_PINK,smoothstep(0.0,0.45,f));
    vec3 c2 = mix(COLOR_PINK,COLOR_VIOLET,smoothstep(0.35,0.72,f));
    vec3 c3 = mix(COLOR_VIOLET,COLOR_CYAN,smoothstep(0.65,1.0,f));

    vec3 c = mix(c1,c2,smoothstep(0.2,0.7,f));
    c = mix(c,c3,smoothstep(0.65,0.95,f));

    return c*(0.45+energy*0.9);
}

// ================================================================
// 4. SISTEMA DE COORDENADAS
// ================================================================

vec2 getPosition(vec2 uv) {
    vec2 p = uv-0.5;
    p.x *= uResolution.x/max(uResolution.y,1.0);
    return p*GLOBAL_SCALE;
}

// Conversión angular a frecuencia.
float angularFrequency(float angle) {
    return fract(angle/TAU+0.5);
}

// ================================================================
// 5. HORIZONTE DE SUCESOS
// ================================================================

vec3 blackHole(vec2 p,float radius,float kick) {

    float r = length(p);
    float angle = atan(p.y,p.x);

    // Horizonte ligeramente deformado por la voz.
    float voiceWarp =
        sin(angle*3.0+uTime*0.7)*uVoice*0.012+
        sin(angle*7.0-uTime*0.4)*uVoice*0.005;

    float horizon = radius+kick*0.025+voiceWarp;

    float edge = smoothstep(
        horizon+0.008,
        horizon-0.009,
        r
    );

    float inner = smoothstep(
        horizon+0.035,
        horizon-0.015,
        r
    );

    vec3 col = COLOR_VOID*edge;

    // Borde gravitacional.
    float rim = ringMask(r,horizon+0.005,0.007);

    col += COLOR_CYAN*rim*0.4;
    col += COLOR_VIOLET*rim*0.35;

    // Lente gravitacional interior.
    float innerGlow = exp(-abs(r-horizon*0.78)*22.0);

    col += COLOR_CORE*innerGlow*0.6;

    // Disco de acreción interior.
    float accretion = ringMask(r,horizon*1.12,0.022);

    float turbulence =
        0.5+
        0.5*sin(angle*11.0+uTime*1.5+uMid*3.0);

    col += COLOR_GOLD*accretion*turbulence*0.25;

    // El núcleo absorbe prácticamente toda la luz.
    col *= 1.0-edge*0.94;

    return col;
}

// ================================================================
// 6. ANILLOS ORBITALES PRINCIPALES
// ================================================================

vec3 orbitalRings(vec2 p,float kick,float snare,float voice) {

    float r = length(p);
    float angle = atan(p.y,p.x);

    vec3 col = vec3(0.0);

    float rotation = uTime*ROTATION_SPEED;

    for(int i=0;i<RING_COUNT;i++) {

        float fi = float(i);

        float frequency = 0.08+fi*0.19;

        float spectrum = spectrumSmooth(frequency);

        float baseRadius =
            BLACK_HOLE_RADIUS+
            0.055+
            fi*RING_SPACING;

        // Cada órbita representa una zona espectral.
        float spectralDisplacement =
            spectrum*(0.012+fi*0.003);

        // Kick expande el sistema orbital.
        float kickExpansion =
            kick*(0.016+fi*0.008);

        // Voice introduce una deformación orgánica.
        float organic =
            sin(angle*(3.0+fi*1.7)+uTime*(0.6+fi*0.1))
            *voice*0.012;

        float orbitalWave =
            sin(angle*5.0+uTime*(0.5+fi*0.13)+fi*2.0)
            *uMid*0.004;

        float radius =
            baseRadius+
            spectralDisplacement+
            kickExpansion+
            organic+
            orbitalWave;

        // El waveform modifica la geometría del anillo.
        float wave = waveform(
            angularFrequency(angle)+fi*0.13
        );

        radius += wave*(0.0025+fi*0.001)*uBass;

        // Fragmentación por snare.
        float fragmentation =
            sin(angle*(17.0+fi*5.0)+uTime*2.0);

        float fragmentMask = smoothstep(
            -0.25,
            0.45,
            fragmentation-snare*0.8
        );

        // Rotación independiente de cada órbita.
        float orbitalAngle =
            angle+rotation*(fi+1.0);

        float angularMod =
            0.75+
            0.25*sin(orbitalAngle*(9.0+fi*3.0)+uTime);

        float ring =
            ringMask(r,radius,0.0025+fi*0.0007);

        float fragments =
            ring*fragmentMask*angularMod;

        vec3 ringColor = spectralColor(
            frequency,
            spectrum
        );

        float brightness =
            RING_INTENSITY*
            (0.25+spectrum*1.2+uBass*0.3);

        brightness += snare*fragmentation*0.3;

        col += ringColor*fragments*brightness;

        // Halo orbital.
        col += ringColor*
            ringMask(r,radius,0.013)*
            0.07;
    }

    return col;
}

// ================================================================
// 7. MEMORIA ESPECTRAL ORBITAL
// ================================================================

vec3 historyOrbit(vec2 p,float kick,float voice) {

    float r = length(p);
    float angle = atan(p.y,p.x);

    float f = angularFrequency(angle);

    vec3 col = vec3(0.0);

    for(int i=0;i<HISTORY_LAYERS;i++) {

        float fi = float(i);

        float age = fi/float(HISTORY_LAYERS);

        float historical = historySample(f,age);

        // El historial construye capas espaciales.
        float radius =
            0.285+
            age*0.23+
            historical*0.035+
            kick*(0.012+age*0.025);

        // El contenido histórico de cada frecuencia
        // altera la posición de la estructura.
        float frequencyDetail = historySample(
            fract(f+age*0.17),
            age
        );

        float angularDeformation =
            sin(angle*13.0+uTime*0.15-fi)
            *historical*0.006;

        float localRadius =
            radius+
            angularDeformation+
            frequencyDetail*0.012*voice;

        float width = mix(0.003,0.008,historical);

        float ring = ringMask(
            r,
            localRadius,
            width
        );

        // La antigüedad modifica la orientación.
        float rotation =
            angle+age*TAU*0.35+uTime*HISTORY_SPEED;

        float pattern =
            0.55+
            0.45*sin(rotation*23.0+fi*2.0);

        // Las frecuencias graves y agudas conservan
        // identidades cromáticas diferentes.
        vec3 c = spectralColor(f,historical);

        float temporalFade = 1.0-age*0.7;

        col += c*
            ring*
            pattern*
            historical*
            temporalFade*
            HISTORY_INTENSITY;
    }

    return col;
}

// ================================================================
// 8. DISCO DE ACRECIÓN Y FILAMENTOS
// ================================================================

vec3 accretionDisk(vec2 p,float kick,float voice,float flux) {

    float r = length(p);
    float angle = atan(p.y,p.x);

    vec2 q = p;

    // Rotación diferencial.
    q = rotate2D(-uTime*0.09/max(r,0.1))*q;

    float a = atan(q.y,q.x);

    float f = angularFrequency(a);

    float spectrum = spectrumSmooth(f);

    float waveformValue = waveform(
        fract(f+uTime*0.012)
    );

    // Disco deformado por la música.
    float deformation =
        spectrum*0.025+
        waveformValue*uBass*0.009+
        voice*sin(a*4.0+uTime)*0.012;

    float diskRadius =
        0.265+
        deformation+
        kick*0.025;

    float disk = ringMask(r,diskRadius,0.024);

    // Espirales de materia orbital.
    float spiral =
        sin(a*8.0-log(r+0.1)*12.0+uTime*0.8);

    float spiralMask = smoothstep(-0.2,0.8,spiral);

    vec3 col = vec3(0.0);

    vec3 materialColor = mix(
        COLOR_GOLD,
        COLOR_VIOLET,
        smoothstep(0.25,0.8,f)
    );

    float brightness =
        disk*(0.25+spectrum*0.7+flux*0.3);

    col += materialColor*
        brightness*
        (0.35+spiralMask*0.85);

    // Filamentos internos.
    float filaments = 0.0;

    for(int i=0;i<DETAIL_STEPS;i++) {

        float fi = float(i);

        float filamentAngle =
            a*(12.0+fi*5.0)+
            log(r+0.12)*(18.0+fi*4.0)-
            uTime*(0.5+fi*0.15);

        float filament = lineGlow(
            sin(filamentAngle),
            0.09
        );

        filaments += filament*(0.3+fi*0.1);
    }

    col += materialColor*
        disk*
        filaments*
        DETAIL_INTENSITY*
        0.12;

    return col;
}

// ================================================================
// 9. FRAGMENTOS Y DESTELLOS DEL SNARE
// ================================================================

vec3 snareFragments(vec2 p,float snare,float snarePeak) {

    float r = length(p);
    float angle = atan(p.y,p.x);

    vec3 col = vec3(0.0);

    float energy = snare*SNARE_SENSITIVITY+
                   snarePeak*PEAK_FLASH;

    for(int i=0;i<18;i++) {

        float fi = float(i);

        float seed = hash11(fi+3.1);

        float direction =
            fi/18.0*TAU+
            seed*0.12;

        float delta = abs(
            mod(angle-direction+PI,TAU)-PI
        );

        float angularWidth =
            0.012+
            energy*0.016;

        float angularMask = lineGlow(
            delta,
            angularWidth
        );

        float innerRadius =
            0.24+seed*0.19;

        float outerRadius =
            innerRadius+
            0.025+
            energy*(0.035+seed*0.02);

        float radialMask =
            smoothstep(innerRadius,innerRadius+0.008,r)*
            smoothstep(outerRadius,outerRadius-0.008,r);

        float shard =
            angularMask*radialMask*energy;

        vec3 shardColor = mix(
            COLOR_PINK,
            COLOR_WHITE,
            seed*0.45
        );

        col += shardColor*shard*0.8;
    }

    // Pulso radial secundario.
    float pulseRadius =
        0.31+
        fract(uTime*0.75)*0.25;

    float pulse =
        ringMask(r,pulseRadius,0.003)*
        energy;

    col += COLOR_PINK*pulse*0.55;

    return col;
}

// ================================================================
// 10. SISTEMA DE PARTÍCULAS HIHAT
// ================================================================

vec3 orbitalParticles(vec2 p,float hihat,float hihatPeak,float flux) {

    float r = length(p);
    float angle = atan(p.y,p.x);

    vec3 col = vec3(0.0);

    float activity =
        hihat*HIHAT_SENSITIVITY+
        hihatPeak*0.8+
        flux*0.35;

    for(int i=0;i<PARTICLE_COUNT;i++) {

        float fi = float(i);

        float seed = hash11(fi*17.31);
        float seed2 = hash11(fi*31.73+5.0);

        float speed =
            PARTICLE_SPEED*(0.4+seed);

        float orbitRadius =
            0.29+seed2*0.34;

        float phase =
            seed*TAU+
            uTime*speed*(seed2>0.5?1.0:-1.0);

        float angularSpread =
            phase+
            sin(uTime*0.2+seed*10.0)*0.08;

        vec2 particlePosition =
            vec2(cos(angularSpread),sin(angularSpread))*
            orbitRadius;

        // El hi-hat genera pequeñas excursiones.
        particlePosition *=
            1.0+activity*(0.012+seed*0.035);

        vec2 delta = p-particlePosition;

        float distanceToParticle = length(delta);

        float particleSize =
            0.0012+
            seed*0.0018+
            activity*0.001;

        float particle =
            lineGlow(distanceToParticle,particleSize);

        // Algunos fragmentos se convierten en pequeñas líneas.
        float streak =
            lineGlow(
                delta.x*sin(phase)-delta.y*cos(phase),
                particleSize*0.5
            )*
            exp(-abs(dot(delta,vec2(cos(phase),sin(phase))))*35.0);

        float visibility =
            smoothstep(0.08,0.35,activity);

        vec3 particleColor = mix(
            COLOR_CYAN,
            COLOR_WHITE,
            seed2*0.7
        );

        col += particleColor*
            (particle+streak*0.12)*
            (0.25+activity*0.8)*
            (0.4+visibility);
    }

    return col*PARTICLE_INTENSITY;
}

// ================================================================
// 11. ESTRUCTURAS RADIALES ESPECTRALES
// ================================================================

vec3 spectralStructures(vec2 p,float kick,float voice) {

    float r = length(p);
    float angle = atan(p.y,p.x);

    float f = angularFrequency(angle);

    vec3 col = vec3(0.0);

    float spectrum = spectrumSmooth(f);

    // El espectro define la longitud de cada estructura.
    float radialLength =
        0.34+
        spectrum*0.095+
        uBass*0.025+
        kick*0.035;

    float angularSector = fract(f*96.0);

    float sectorEdge = min(
        angularSector,
        1.0-angularSector
    );

    float sector = smoothstep(
        0.035,
        0.13,
        sectorEdge
    );

    float innerRadius = 0.30;

    float radialMask =
        smoothstep(innerRadius,innerRadius+0.008,r)*
        smoothstep(radialLength,radialLength-0.015,r);

    float organic =
        sin(angle*6.0+uTime*0.45)*
        voice*0.012;

    radialMask *= smoothstep(
        0.0,
        0.12,
        sector+organic
    );

    vec3 structureColor = spectralColor(f,spectrum);

    col += structureColor*
        radialMask*
        sector*
        (0.2+spectrum*0.8);

    // Marcas de calibración orbital.
    float ticks =
        lineGlow(sin(angle*48.0),0.045);

    float tickRadius =
        ringMask(r,0.40,0.003);

    col += COLOR_WHITE*
        ticks*
        tickRadius*
        0.15;

    return col;
}

// ================================================================
// 12. NÚCLEO LUMINOSO Y LENTE
// ================================================================

vec3 gravitationalLens(vec2 p,float kick,float flux) {

    float r = length(p);
    float angle = atan(p.y,p.x);

    vec3 col = vec3(0.0);

    // Arco luminoso superior e inferior.
    float asymmetry =
        sin(angle)*0.35+
        cos(angle*2.0)*0.12;

    float lensRadius =
        0.215+
        asymmetry*0.012+
        kick*0.018;

    float arc = ringMask(r,lensRadius,0.006);

    float arcMask =
        smoothstep(-0.55,-0.25,sin(angle+0.6));

    vec3 lensColor = mix(
        COLOR_GOLD,
        COLOR_CYAN,
        smoothstep(-0.3,0.8,sin(angle))
    );

    col += lensColor*
        arc*
        arcMask*
        (0.25+flux*0.4);

    // Anillo interior de luz.
    float innerRing = ringMask(
        r,
        BLACK_HOLE_RADIUS+0.035+kick*0.012,
        0.0025
    );

    float angularLight =
        0.5+0.5*sin(angle*16.0-uTime*1.4);

    col += COLOR_WHITE*
        innerRing*
        angularLight*
        0.45;

    return col;
}

// ================================================================
// 13. DETALLE FINO Y POLVO CÓSMICO
// ================================================================

vec3 microDetail(vec2 p,float hihat,float treble,float flux) {

    float r = length(p);
    float angle = atan(p.y,p.x);

    vec3 col = vec3(0.0);

    // Textura de pequeñas marcas orbitales.
    float f = angularFrequency(angle);

    float highSpectrum = band(
        0.55+f*0.4
    );

    float detailAngle =
        angle*120.0+
        uTime*0.35;

    float detailPattern =
        smoothstep(
            0.88,
            0.99,
            sin(detailAngle)*cos(angle*31.0-uTime)
        );

    float radialZone =
        smoothstep(0.34,0.38,r)*
        smoothstep(0.58,0.54,r);

    float detailIntensity =
        hihat*0.4+
        treble*0.35+
        flux*0.3;

    col += COLOR_CYAN*
        detailPattern*
        radialZone*
        highSpectrum*
        detailIntensity*
        DETAIL_INTENSITY;

    // Pequeños puntos distribuidos en órbitas.
    float pointAngle =
        fract(angle/TAU*32.0)*32.0;

    float pointId = floor(pointAngle);

    float pointRadius =
        0.35+
        hash11(pointId+8.0)*0.19;

    float pointPhase =
        hash11(pointId+17.0)*TAU;

    float pointActivity =
        0.5+0.5*sin(uTime*2.0+pointPhase);

    float points =
        lineGlow(
            r-pointRadius,
            0.0015+detailIntensity*0.001
        );

    col += COLOR_WHITE*
        points*
        pointActivity*
        detailIntensity*
        0.35;

    return col;
}

// ================================================================
// 14. FONDO ESTRUCTURADO
// ================================================================

vec3 backgroundField(vec2 p,float kick,float flux) {

    float r = length(p);
    float angle = atan(p.y,p.x);

    vec3 col = vec3(0.0);

    // Anillos de referencia lejanos.
    for(int i=0;i<3;i++) {

        float fi = float(i);

        float radius =
            0.64+fi*0.11+
            kick*0.018;

        float ring =
            ringMask(r,radius,0.0015);

        float modulation =
            0.5+0.5*sin(angle*(12.0+fi*8.0)+uTime*0.1);

        col += COLOR_VIOLET*
            ring*
            modulation*
            0.11;
    }

    // Retícula polar muy discreta.
    float gridAngle =
        abs(sin(angle*32.0));

    float polarGrid =
        smoothstep(0.96,0.995,gridAngle);

    float gridRadius =
        abs(sin(r*145.0));

    float radialGrid =
        smoothstep(0.97,0.995,gridRadius);

    float grid =
        max(polarGrid*0.45,radialGrid*0.3);

    col += COLOR_CYAN*
        grid*
        smoothstep(0.4,0.9,r)*
        0.055;

    // Halo gravitacional exterior.
    float halo =
        exp(-abs(r-0.54)*9.0);

    col += COLOR_VIOLET*
        halo*
        (0.025+flux*0.035);

    return col;
}

// ================================================================
// 15. FUNCIÓN PRINCIPAL
// ================================================================

void main() {

    vec2 uv = vUv;

    vec2 p = getPosition(uv);

    float time = uTime;

    // ------------------------------------------------------------
    // A. SEÑALES MUSICALES
    // ------------------------------------------------------------

    float kick = saturate(
        uKick*0.7+
        uKickPeak*KICK_SENSITIVITY+
        uBassPeak*0.25
    );

    float snare = saturate(
        uSnare*0.7+
        uSnarePeak*SNARE_SENSITIVITY+
        uMidPeak*0.2
    );

    float voice = saturate(
        uVoice*VOICE_SENSITIVITY+
        uVoicePeak*0.3
    );

    float hihat = saturate(
        uHiHat*HIHAT_SENSITIVITY+
        uHiHatPeak*0.6+
        uTreblePeak*0.2
    );

    float flux = saturate(
        uFlux*FLUX_SENSITIVITY
    );

    float energy = saturate(uVolume);

    // ------------------------------------------------------------
    // B. INTERACCIÓN
    // ------------------------------------------------------------

    vec2 mousePosition = getPosition(uMouse);

    float mouseInfluence = smoothstep(
        0.0,
        0.35,
        length(mousePosition-p)
    );

    float mouseWarp =
        uMouseRight*0.025+
        uMouseMiddle*0.012;

    float interaction =
        uMouseButton4*0.5+
        uMouseButton5*0.35;

    p *= 1.0+mouseWarp;

    p -= mousePosition*
        mouseInfluence*
        interaction*
        0.025;

    // ------------------------------------------------------------
    // C. DINÁMICA GLOBAL
    // ------------------------------------------------------------

    float globalPulse =
        1.0+
        kick*0.055+
        uBassPeak *0.012;

    float slowBreathing =
        sin(time*0.35)*0.004;

    p /= globalPulse+slowBreathing;

    // La voz introduce una deriva suave del conjunto.
    float organicMotion =
        voice*0.006;

    p += vec2(
        sin(time*0.31),
        cos(time*0.27)
    )*organicMotion;

    // ------------------------------------------------------------
    // D. CONSTRUCCIÓN VISUAL
    // ------------------------------------------------------------

    vec3 color = COLOR_VOID;

    // Fondo y referencias gravitacionales.
    color += backgroundField(
        p,
        kick,
        flux
    );

    // Memoria espectral histórica.
    color += historyOrbit(
        p,
        kick,
        voice
    );

    // Estructuras radiales determinadas por FFT.
    color += spectralStructures(
        p,
        kick,
        voice
    );

    // Disco de acreción.
    color += accretionDisk(
        p,
        kick,
        voice,
        flux
    );

    // Anillos orbitales principales.
    color += orbitalRings(
        p,
        kick,
        snare,
        voice
    );

    // Fragmentos generados por snare.
    color += snareFragments(
        p,
        snare,
        uSnarePeak
    );

    // Partículas de alta frecuencia.
    color += orbitalParticles(
        p,
        hihat,
        uHiHatPeak,
        flux
    );

    // Detalles espectrales finos.
    color += microDetail(
        p,
        hihat,
        uTreble,
        flux
    );

    // Lente gravitacional.
    color += gravitationalLens(
        p,
        kick,
        flux
    );

    // Horizonte de sucesos, siempre en primer plano.
    color += blackHole(
        p,
        BLACK_HOLE_RADIUS,
        kick
    );

    // ------------------------------------------------------------
    // E. DESTELLOS MUSICALES CONTROLADOS
    // ------------------------------------------------------------

    float peakEnergy = saturate(
        uKickPeak*0.7+
        uSnarePeak*0.45+
        uHiHatPeak*0.2
    );

    float centralFlash =
        exp(-abs(length(p)-0.215)*18.0);

    color += COLOR_WHITE*
        centralFlash*
        peakEnergy*
        0.12;

    // La voz modifica gradualmente la temperatura cromática.
    vec3 voiceTint = mix(
        COLOR_VIOLET,
        COLOR_CYAN,
        saturate(uMid*0.5+uCentroid*0.5)
    );

    float voiceInfluence =
        voice*
        smoothstep(0.22,0.65,length(p))*
        0.12;

    color = mix(
        color,
        color*voiceTint*1.3,
        voiceInfluence
    );

    // ------------------------------------------------------------
    // F. CONTROL DE CONTRASTE Y EXPOSICIÓN
    // ------------------------------------------------------------

    // Compresión suave para evitar saturación durante peaks.
    color *= 1.0+energy*0.12;

    color = max(color,vec3(0.0));

    color = color/(1.0+color*0.48);

    // Viñeta ligera.
    float vignette = smoothstep(
        1.15,
        0.25,
        length(getPosition(uv))
    );

    color *= 0.72+vignette*0.28;

    // Microcontraste final.
    color = pow(
        max(color,vec3(0.0)),
        vec3(0.88)
    );

    // Evita que el centro pierda su identidad oscura.
    float coreMask = smoothstep(
        BLACK_HOLE_RADIUS-0.025,
        BLACK_HOLE_RADIUS+0.005,
        length(p)
    );

    color *= mix(
        0.12,
        1.0,
        coreMask
    );

    gl_FragColor = vec4(color,1.0);
}