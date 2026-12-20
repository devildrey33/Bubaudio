precision highp float;

varying vec2 vUv;

uniform float uTime;
uniform vec2 uResolution;

// Uniforms disponibles segun readme.shaders.md. El Visualizer solo provee
// estos; los antiguos (uBass, uBeat, uSpectrum, uWaveform, uFFTHistory...)
// fueron retirados.

// Nivel general y bandas musicales.
uniform float uVolume;
uniform float uKick;
uniform float uSnare;
uniform float uVoice;
uniform float uHiHat;

// Picos / transitorios.
uniform float uKickPeak;
uniform float uSnarePeak;
uniform float uVoicePeak;
uniform float uHiHatPeak;

// Textura 1D de audio (fftSize/2 x 1): canal R = forma de onda temporal,
// canal G = espectro de frecuencias.
uniform sampler2D uAudio;

#define PI 3.14159265359
#define TAU 6.28318530718

// ================================================================
// CONTROLES
// ================================================================

#define CAMERA_SPEED       2.8
#define VIEW_ROTATION      -0.18
#define ROTATION_SPEED     0.025

#define TUNNEL_RADIUS      1.48
#define RAY_SCALE          1.12
#define RAY_DEPTH          1.65

#define FRAME_SPACING      3.2

#define FRAME_CORE         100.0
#define FRAME_GLOW         19.0

#define PANEL_DEPTH        0.035
#define PANEL_BORDER       0.018

// ================================================================

float hash(float n) {
    return fract(sin(n * 127.1 + 311.7) * 43758.5453);
}

vec3 palette(float t) {
    return 0.5 + 0.5 * cos(
        TAU * (t + vec3(0.0, 0.333, 0.667))
    );
}

float lineMask(float value, float width, float softness) {
    return 1.0 - smoothstep(
        width,
        width + softness,
        abs(value)
    );
}

float rectFrame(vec2 p, vec2 halfSize, float thickness, float softness) {
    vec2 d = abs(p) - halfSize;
    float outer = max(d.x, d.y);
    float inner = max(d.x + thickness, d.y + thickness);

    float outerInside = 1.0 - smoothstep(-softness, softness, outer);
    float innerOutside = smoothstep(-softness, softness, inner);
    return outerInside * innerOutside;
}

float roundedPanel(vec2 p, vec2 halfSize, float radius) {
    vec2 q = abs(p) - halfSize + radius;
    return length(max(q, 0.0)) - radius;
}

// Mascara rectangular suave para seleccionar subpaneles independientes.
float softRectMask(vec2 p, vec2 center, vec2 halfSize, float softness) {
    vec2 d = abs(p - center) - halfSize;
    float distanceToRect = max(d.x, d.y);
    return 1.0 - smoothstep(-softness, softness, distanceToRect);
}

// Cuatro distribuciones posibles para que los paneles activados por voz
// no repitan siempre la misma forma en cada octagono.
float voicePanelPattern(vec2 p, float variant) {
    float central = softRectMask(p, vec2(0.0, 0.02), vec2(0.48, 0.29), 0.035);
    float vertical = softRectMask(p, vec2(0.0, 0.0), vec2(0.19, 0.68), 0.035);

    float sideLeft = softRectMask(p, vec2(-0.53, 0.0), vec2(0.16, 0.43), 0.03);
    float sideRight = softRectMask(p, vec2(0.53, 0.0), vec2(0.16, 0.43), 0.03);
    float sideWindows = max(sideLeft, sideRight);

    float upper = softRectMask(p, vec2(0.0, 0.49), vec2(0.66, 0.13), 0.025);
    float lower = softRectMask(p, vec2(0.0, -0.49), vec2(0.66, 0.13), 0.025);
    float horizontalBands = max(upper, lower);

    float w0 = 1.0 - step(0.5, variant);
    float w1 = step(0.5, variant) * (1.0 - step(1.5, variant));
    float w2 = step(1.5, variant) * (1.0 - step(2.5, variant));
    float w3 = step(2.5, variant);

    return central * w0 + vertical * w1 + sideWindows * w2 + horizontalBands * w3;
}

// Altura del relieve arquitectónico en coordenadas locales de cada placa.
// Valores negativos = superficies hundidas; positivos = piezas elevadas.
float architecturalHeight(vec2 p, float segmentId, float faceId) {
    float panelDistance = roundedPanel(p, vec2(0.86, 0.78), 0.055);
    float panelInside = 1.0 - smoothstep(-0.012, 0.018, panelDistance);

    float h = -PANEL_DEPTH * panelInside;

    // Bisel perimetral: labio exterior y transición interior.
    h += exp(-pow((panelDistance - 0.012) / 0.018, 2.0)) * 0.026;
    h += exp(-pow((panelDistance + 0.034) / 0.022, 2.0)) * 0.012;

    // Marco rectangular elevado.
    float frameDistance = max(abs(p.x) - 0.76, abs(p.y) - 0.67);
    h += exp(-abs(frameDistance) / 0.012) * 0.018;

    // Nervaduras longitudinales de distinto grosor.
    h += exp(-abs(abs(p.x) - 0.84) / 0.012) * 0.030;
    h += exp(-abs(abs(p.x) - 0.48) / 0.010) * 0.016;

    // Cerchas diagonales alternadas.
    float diagonalA = p.x * 0.78 - p.y * 0.525;
    float diagonalB = p.x * 0.78 + p.y * 0.525;
    float trussHeight = mod(segmentId + faceId, 2.0);
    h += exp(-abs(diagonalA) / 0.016) * 0.020 * trussHeight;
    h += exp(-abs(diagonalB) / 0.016) * 0.020 * trussHeight;

    // Refuerzo horizontal central y borde del bastidor transversal.
    h += exp(-abs(p.y) / 0.014) * 0.014;
    h += exp(-abs(abs(p.y) - 0.96) / 0.020) * 0.028;

    // Doble ala del bastidor: dos perfiles estrechos junto al travesaño.
    h += exp(-abs(abs(p.y) - 0.925) / 0.009) * 0.020;

    // Cartelas de unión en las cuatro esquinas de cada placa.
    // Pequeños refuerzos trapezoidales simulados con campos suaves.
    vec2 bracketA = abs(p - vec2(0.70, 0.57));
    vec2 bracketB = abs(p - vec2(-0.70, 0.57));
    vec2 bracketC = abs(p - vec2(0.70, -0.57));
    vec2 bracketD = abs(p - vec2(-0.70, -0.57));
    float brackets = max(
        max(exp(-length(bracketA * vec2(1.0, 1.35)) / 0.055),
            exp(-length(bracketB * vec2(1.0, 1.35)) / 0.055)),
        max(exp(-length(bracketC * vec2(1.0, 1.35)) / 0.055),
            exp(-length(bracketD * vec2(1.0, 1.35)) / 0.055))
    );
    h += brackets * 0.022;

    return h;
}

void main() {

    float time = max(uTime, 0.0);

    // Las bandas retiradas uBass/uMid/uTreble se sustituyen por las bandas
    // musicales actuales: bombo, voz y hi-hat.
    float bass = clamp(uKick, 0.0, 1.0);
    float mid = clamp(uVoice, 0.0, 1.0);
    float treble = clamp(uHiHat, 0.0, 1.0);
    float volume = clamp(uVolume, 0.0, 1.0);

    float kick = clamp(uKick, 0.0, 1.0);
    float snare = clamp(uSnare, 0.0, 1.0);
    float voice = clamp(uVoice, 0.0, 1.0);
    float hiHat = clamp(uHiHat, 0.0, 1.0);

    float kickPeak = clamp(uKickPeak, 0.0, 1.0);
    float snarePeak = clamp(uSnarePeak, 0.0, 1.0);
    float voicePeak = clamp(uVoicePeak, 0.0, 1.0);
    float hiHatPeak = clamp(uHiHatPeak, 0.0, 1.0);

    float percussion = clamp(
        kickPeak + snarePeak,
        0.0,
        1.5
    );

    float audioEnergy = clamp(
        bass * 0.28 +
        mid * 0.24 +
        treble * 0.18 +
        volume * 0.30,
        0.0,
        1.0
    );

    float hue = fract(time * 0.035 + voice * 0.1);

    vec3 cyan = palette(hue + 0.50);
    vec3 violet = palette(hue + 0.83);
    vec3 warm = palette(hue + 0.16);

    // ------------------------------------------------------------
    // CAMARA Y PERSPECTIVA
    // ------------------------------------------------------------

    vec2 screen = vUv * 2.0 - 1.0;
    screen.x *= uResolution.x / uResolution.y;

    float rotation = VIEW_ROTATION - time * ROTATION_SPEED;

    float cr = cos(rotation);
    float sr = sin(rotation);

    screen = vec2(
        screen.x * cr - screen.y * sr,
        screen.x * sr + screen.y * cr
    );

    float screenRadius = length(screen);

    // Avance continuo de la cámara.
    float travel = time * CAMERA_SPEED;

    vec3 ray = normalize(
        vec3(screen * RAY_SCALE, RAY_DEPTH)
    );

    // ------------------------------------------------------------
    // INTERSECCION CON EL TUNEL OCTOGONAL
    // ------------------------------------------------------------

    float maxFaceDot = -1.0;
    float faceId = 0.0;
    vec2 faceNormal = vec2(0.0);

    for (int i = 0; i < 8; i++) {

        float angle = float(i) * PI * 0.25 + PI * 0.125;

        vec2 normal = vec2(
            cos(angle),
            sin(angle)
        );

        float faceDot = dot(ray.xy, normal);

        if (faceDot > maxFaceDot) {
            maxFaceDot = faceDot;
            faceId = float(i);
            faceNormal = normal;
        }
    }

    float hitDistance = TUNNEL_RADIUS /
                        max(maxFaceDot, 0.035);

    vec3 wallPosition = ray * hitDistance;

    float tunnelZ = wallPosition.z + travel;

    vec2 faceTangent = vec2(
        -faceNormal.y,
        faceNormal.x
    );

    // La mitad del ancho de una cara octogonal es R * tan(PI/8).
    float faceHalfWidth = TUNNEL_RADIUS * 0.41421356;

    float faceU = dot(
        wallPosition.xy,
        faceTangent
    ) / faceHalfWidth;

    faceU = clamp(faceU, -1.0, 1.0);

    float faceV = fract(tunnelZ / FRAME_SPACING);

    float faceDistance = min(
        faceV,
        1.0 - faceV
    );

    // Coordenadas locales centradas de la placa.
    vec2 panelUV = vec2(
        faceU,
        faceV * 2.0 - 1.0
    );

    // ------------------------------------------------------------
    // DESPLAZAMIENTO RADIAL DE PANELES SELECTIVOS DE VOZ
    // ------------------------------------------------------------

    // La seleccion se calcula antes del sombreado para poder desplazar
    // realmente el punto de interseccion del rayo con la pared.
    // Asi los paneles no solo cambian de color: se acercan o alejan
    // del centro del octagono a lo largo de la normal de su cara.
    float segmentId = floor(tunnelZ / FRAME_SPACING);

    float voiceOctagonSeed = hash(segmentId * 19.731 + 4.173);
    float voiceOctagonEnabled = step(0.46, voiceOctagonSeed);

    float voiceFaceA = floor(hash(segmentId * 7.913 + 11.37) * 8.0);
    float voiceFaceB = floor(hash(segmentId * 13.117 + 29.51) * 7.0);
    voiceFaceB += step(voiceFaceA, voiceFaceB);

    float selectedFaceA = 1.0 - smoothstep(
        0.08, 0.42, abs(faceId - voiceFaceA)
    );
    float selectedFaceB = 1.0 - smoothstep(
        0.08, 0.42, abs(faceId - voiceFaceB)
    );

    float voiceSelectedFace = max(selectedFaceA, selectedFaceB) *
                              voiceOctagonEnabled;

    float voicePatternSeed = hash(
        segmentId * 31.71 + faceId * 5.37 + 8.91
    );
    float voicePatternVariant = floor(voicePatternSeed * 4.0);
    float voicePatternBase = voicePanelPattern(panelUV, voicePatternVariant);

    float basePanelDistance = roundedPanel(
        panelUV, vec2(0.86, 0.78), 0.055
    );
    float basePanelInterior = 1.0 - smoothstep(
        -0.012, 0.018, basePanelDistance
    );

    float voicePanelBaseMask = voiceSelectedFace *
                               voicePatternBase *
                               basePanelInterior;

    // Las dos caras elegidas se mueven en sentidos opuestos: una
    // se hunde hacia el eje del tunel y la otra sobresale hacia fuera.
    // El desplazamiento sigue la envolvente de uVoicePeak y vuelve
    // suavemente a su posicion original cuando termina el pico.
    float voiceDepthDirection = mix(
        -1.0,
        1.0,
        selectedFaceA
    );

    float voiceDepthPulse = clamp(voicePeak * 1.35, 0.0, 1.0);
    float voiceRadialOffset = voicePanelBaseMask *
                              voiceDepthPulse *
                              voiceDepthDirection *
                              0.115;

    // El radio menor acerca el panel al centro del octagono; el mayor
    // lo separa. Ajustamos la distancia del rayo para producir paralaje
    // y una variacion real de su posicion proyectada.
    float displacedRadius = max(
        TUNNEL_RADIUS - voiceRadialOffset,
        TUNNEL_RADIUS * 0.82
    );

    hitDistance = displacedRadius / max(maxFaceDot, 0.035);
    wallPosition = ray * hitDistance;
    tunnelZ = wallPosition.z + travel;

    faceU = dot(wallPosition.xy, faceTangent) / faceHalfWidth;
    faceU = clamp(faceU, -1.0, 1.0);

    faceV = fract(tunnelZ / FRAME_SPACING);
    faceDistance = min(faceV, 1.0 - faceV);

    panelUV = vec2(faceU, faceV * 2.0 - 1.0);

    // La profundidad puede mover la coordenada longitudinal ligeramente
    // a traves del limite de un tramo; mantenemos la identidad visual
    // del modulo que inicio la animacion para evitar saltos de seleccion.

    // ------------------------------------------------------------
    // AUDIO Y TEXTURAS
    // ------------------------------------------------------------

    float angle01 = fract(
        atan(ray.y, ray.x) / TAU + 0.5
    );

    // La textura de audio tiene (fftSize / 2) = 2048 texeles con el ajuste
    // por defecto del analizador.
    const float WAVE_SIZE = 2048.0;

    float wavePosition = angle01 * WAVE_SIZE;
    float waveIndex = floor(wavePosition);
    float waveBlend = fract(wavePosition);

    // Canal R de uAudio = forma de onda temporal.
    float waveA = texture2D(
        uAudio,
        vec2((waveIndex + 0.5) / WAVE_SIZE, 0.5)
    ).r;

    float waveB = texture2D(
        uAudio,
        vec2(
            (mod(waveIndex + 1.0, WAVE_SIZE) + 0.5)
            / WAVE_SIZE,
            0.5
        )
    ).r;

    float waveform = mix(waveA, waveB, waveBlend) * 2.0 - 1.0;

    // El espectro es el canal G de uAudio.
    float spectrum = texture2D(
        uAudio,
        vec2(
            pow((faceU + 1.0) * 0.5, 1.35),
            0.5
        )
    ).g;

    spectrum = clamp(spectrum, 0.0, 1.0);

    // La memoria FFT (uFFTHistory/uFFTHistoryOffset) se retiro del
    // Visualizer; la posicion de la linea ahora sigue el espectro actual
    // de uAudio en la misma frecuencia.
    float history = texture2D(
        uAudio,
        vec2(
            clamp((faceU + 1.0) * 0.5, 0.001, 0.999),
            0.5
        )
    ).g;

    // ------------------------------------------------------------
    // MATERIAL BASE Y PLACAS
    // ------------------------------------------------------------

    float panelAlternate = mod(
        segmentId + faceId,
        2.0
    );

    vec3 materialDark = vec3(
        0.004,
        0.009,
        0.025
    );

    vec3 materialLight = vec3(
        0.014,
        0.036,
        0.075
    );

    vec3 wallColor = mix(
        materialDark,
        materialLight,
        panelAlternate * 0.7 + spectrum * 0.12
    );

    float faceLight = 0.68 +
        0.32 * cos(faceId * PI * 0.25 + 0.8);

    wallColor *= faceLight;

    // ------------------------------------------------------------
    // RELIEVE 3D: PANELES, MARCOS Y NERVADURAS
    // ------------------------------------------------------------

    // Derivadas del campo de alturas para reconstruir la normal local.
    // El muestreo se hace en el espacio de la placa, no en pantalla.
    const float reliefStep = 0.0035;

    float heightCenter = architecturalHeight(panelUV, segmentId, faceId);
    float heightRight = architecturalHeight(panelUV + vec2(reliefStep, 0.0), segmentId, faceId);
    float heightLeft  = architecturalHeight(panelUV - vec2(reliefStep, 0.0), segmentId, faceId);
    float heightUp    = architecturalHeight(panelUV + vec2(0.0, reliefStep), segmentId, faceId);
    float heightDown  = architecturalHeight(panelUV - vec2(0.0, reliefStep), segmentId, faceId);

    vec2 heightGradient = vec2(
        heightRight - heightLeft,
        heightUp - heightDown
    ) / (2.0 * reliefStep);

    vec3 reliefNormal = normalize(vec3(
        -heightGradient * 3.2,
        1.0
    ));

    vec3 reliefLight = normalize(vec3(-0.48, 0.62, 0.78));
    vec3 reliefView = vec3(0.0, 0.0, 1.0);

    float reliefDiffuse = max(dot(reliefNormal, reliefLight), 0.0);
    float reliefLighting = 0.54 + reliefDiffuse * 0.46;

    // Oclusión suave en las concavidades y junto a los cambios de altura.
    float heightLaplacian =
        heightRight + heightLeft + heightUp + heightDown -
        4.0 * heightCenter;

    float reliefAO = clamp(
        1.0 - max(heightLaplacian, 0.0) * 5.5,
        0.76,
        1.0
    );

    vec3 halfVector = normalize(reliefLight + reliefView);
    float reliefSpecular = pow(
        max(dot(reliefNormal, halfVector), 0.0),
        28.0
    );

    wallColor *= reliefLighting * reliefAO;
    wallColor += vec3(0.10, 0.24, 0.34) * reliefSpecular * 0.24;

    // ------------------------------------------------------------
    // GRANDES PLACAS HUNDIDAS
    // ------------------------------------------------------------

    float plateRadius = roundedPanel(
        panelUV,
        vec2(0.86, 0.78),
        0.055
    );

    float plateInterior = 1.0 - smoothstep(
        -0.012,
        0.018,
        plateRadius
    );

    float plateEdge = exp(
        -abs(plateRadius + 0.012) * 100.0
    );

    // Luz rasante sobre los biseles del panel hundido.
    float bevelHighlight = exp(
        -pow((plateRadius + 0.006) / 0.018, 2.0)
    );

    wallColor += cyan *
        bevelHighlight *
        (0.045 + voice * 0.055);

    // Sombra interior que aporta sensación de profundidad.
    float plateShadow = exp(
        -max(plateRadius, 0.0) * 20.0
    );

    wallColor *= 0.72 + plateInterior * 0.28;
    wallColor -= vec3(0.003, 0.006, 0.012) *
                 plateShadow *
                 (1.0 - plateInterior);

    wallColor += cyan *
        plateEdge *
        (0.08 + voice * 0.12);

    // Segundo marco interior de la placa.
    float innerFrame = rectFrame(
        panelUV,
        vec2(0.76, 0.67),
        0.018,
        0.008
    );

    wallColor += violet *
        innerFrame *
        (0.12 + mid * 0.16);

    // ------------------------------------------------------------
    // BASTIDORES TRANSVERSALES
    // ------------------------------------------------------------

    float frameCore = exp(
        -faceDistance * FRAME_CORE
    );

    float frameGlow = exp(
        -faceDistance * FRAME_GLOW
    );

    float framePulse =
        kick * 0.12 +
        kickPeak * 0.20;

    // Los transitorios retirados uBeat/uMidBeat se sustituyen por los picos
    // del bombo y la caja.
    float frameIntensity =
        0.42 +
        uKickPeak * 0.65 +
        uSnarePeak * 0.35;

    wallColor += cyan *
        frameGlow *
        (0.16 + framePulse + frameIntensity * 0.18);

    wallColor += vec3(1.0) *
        frameCore *
        (0.10 + percussion * 0.65);

    // Perfil secundario dentro de cada tramo.
    float secondaryFrame = exp(
        -abs(faceV - 0.5) * 85.0
    );

    float alternateFrame = 0.5 + 0.5 *
        cos((segmentId + faceId) * PI);

    wallColor += violet *
        secondaryFrame *
        alternateFrame *
        (0.10 + mid * 0.16);

    // Se eliminan las nervaduras longitudinales y el canal central:
    // ya no aparecen columnas de lineas recorriendo cada panel.

    // ------------------------------------------------------------
    // CERCHAS DIAGONALES
    // ------------------------------------------------------------

    float diagonalA = lineMask(
        faceU * 0.78 - (faceV - 0.5) * 1.05,
        0.012,
        0.008
    );

    float diagonalB = lineMask(
        faceU * 0.78 + (faceV - 0.5) * 1.05,
        0.012,
        0.008
    );

    float diagonalMask = max(
        diagonalA,
        diagonalB
    );

    // Alternar las cerchas entre tramos para evitar monotonía.
    float trussVisibility = mod(
        segmentId + faceId,
        2.0
    );

    diagonalMask *= trussVisibility;
    diagonalMask *= plateInterior;

    wallColor += mix(cyan, violet, 0.5) *
        diagonalMask *
        (0.16 + mid * 0.18 + kick * 0.12);

    // Refuerzos horizontales cortos.
    float crossBraceA = lineMask(
        faceV,
        0.012,
        0.008
    );

    float crossBraceB = lineMask(
        faceV - 0.5,
        0.008,
        0.006
    );

    wallColor += violet *
        crossBraceB *
        trussVisibility *
        0.12;

    // ------------------------------------------------------------
    // SUBPANELES MODULARES
    // ------------------------------------------------------------

    float subU = abs(fract((faceU + 1.0) * 4.0) - 0.5);
    float subV = abs(fract(faceV * 2.0) - 0.5);

    // Solo conservamos las divisiones transversales; sin columnas verticales.
    float subPanelBorder = lineMask(subV, 0.44, 0.025);

    subPanelBorder *= plateInterior;

    wallColor += cyan *
        subPanelBorder *
        (0.035 + mid * 0.08);

    // Pequeñas ranuras técnicas en los extremos de las placas.
    float slotU = abs(fract((faceU + 1.0) * 10.0) - 0.5);
    float slotV = abs(fract(faceV * 8.0) - 0.5);

    float technicalSlots = 0.0;

    technicalSlots *= plateInterior;

    wallColor += warm *
        technicalSlots *
        (0.04 + hiHat * 0.12 + hiHatPeak * 0.35);

    // ------------------------------------------------------------
    // FIJACIONES Y UNIONES
    // ------------------------------------------------------------

    float fastener = 0.0;

    fastener *= plateInterior;

    wallColor += vec3(0.35, 0.65, 0.9) *
        fastener *
        (0.12 + snare * 0.18 + hiHatPeak * 0.3);

    // ------------------------------------------------------------
    // GRAFICOS: 4 OSCILOSCOPIOS + 4 GRAFICOS DE BARRAS
    // ------------------------------------------------------------

    // Alternancia exacta en las ocho caras del octogono:
    // caras 0, 2, 4 y 6 = osciloscopio.
    // caras 1, 3, 5 y 7 = barras.
    float oscilloscopeFace = 1.0 - mod(faceId, 2.0);
    float barFace = mod(faceId, 2.0);

    // ------------------------------------------------------------
    // OSCILOSCOPIO HORIZONTAL — KICK PEAK
    // ------------------------------------------------------------

    // ORIENTACION RADIAL: faceV recorre la profundidad de la cara,
    // desde la zona exterior hacia el centro visual del tunel. La onda
    // avanza por ese eje y su amplitud se desplaza sobre faceU.
    // Asi la traza queda tendida horizontalmente hacia el centro, en vez
    // de dibujarse como una linea vertical sobre la cara.
    // No se envuelve el ultimo texel con el primero: cada cara es un panel
    // rectangular, no un anillo, por lo que evitamos una costura artificial.
    // WAVE_SIZE ya esta declarado en AUDIO Y TEXTURAS.
    float waveX = clamp(1.0 - faceV, 0.001, 0.999);
    float faceWaveTexel = waveX * (WAVE_SIZE - 1.0);
    float faceWaveIndexA = floor(faceWaveTexel);
    float faceWaveIndexB = min(faceWaveIndexA + 1.0, WAVE_SIZE - 1.0);
    float faceWaveBlend = fract(faceWaveTexel);

    float waveSampleA = texture2D(
        uAudio,
        vec2((faceWaveIndexA + 0.5) / WAVE_SIZE, 0.5)
    ).r;

    float waveSampleB = texture2D(
        uAudio,
        vec2((faceWaveIndexB + 0.5) / WAVE_SIZE, 0.5)
    ).r;

    float horizontalWave = mix(
        waveSampleA,
        waveSampleB,
        faceWaveBlend
    ) * 2.0 - 1.0;

    float waveformCenter = horizontalWave * 0.235;
    float waveformDistance = abs(faceU - waveformCenter);

    float waveformCore = exp(-waveformDistance * 190.0);
    float waveformGlow = exp(-waveformDistance * 48.0);
    float waveformHalo = exp(-waveformDistance * 15.0);

    float waveformMask = oscilloscopeFace * plateInterior;

    // Una linea central tenue ayuda a leer la amplitud cuando la señal
    // cruza por cero. El pico del bombo vuelve la traza mas brillante.
    float waveformBaseline = exp(-abs(faceU) * 150.0);
    vec3 waveformColor = mix(
        cyan,
        vec3(1.0, 0.88, 0.96),
        clamp(kickPeak * 0.92, 0.0, 1.0)
    );

    wallColor += cyan * waveformBaseline * waveformMask * 0.10;
    wallColor += waveformColor * waveformHalo * waveformMask *
        (0.045 + kick * 0.06 + kickPeak * 0.24);
    wallColor += waveformColor * waveformGlow * waveformMask *
        (0.18 + abs(horizontalWave) * 0.16 + kickPeak * 0.55);
    wallColor += mix(waveformColor, vec3(1.0), kickPeak * 0.38) *
        waveformCore * waveformMask *
        (0.48 + abs(horizontalWave) * 0.55 + kickPeak * 1.35);

    // ------------------------------------------------------------
    // BARRAS HORIZONTALES — SNARE PEAK
    // ------------------------------------------------------------

    // Las 16 bandas se distribuyen verticalmente por faceV. Cada barra
    // crece horizontalmente desde la izquierda usando faceU como longitud.
    const float BARS_PER_FACE = 16.0;
    float barPosition = faceV * BARS_PER_FACE;
    float barIndex = floor(barPosition);
    float barPhase = fract(barPosition);

    // Cada cara utiliza un bloque distinto del espectro para evitar que
    // las cuatro caras de barras repitan exactamente la misma secuencia.
    float spectrumBin = (
        floor(faceId * 0.5) * BARS_PER_FACE + barIndex + 0.5
    ) / 64.0;

    float barLevel = texture2D(
        uAudio,
        vec2(
            clamp(pow(spectrumBin, 1.35), 0.001, 0.999),
            0.5
        )
    ).g;
    barLevel = clamp(barLevel, 0.0, 1.0);

    float barGap = smoothstep(0.08, 0.18, barPhase) *
                   (1.0 - smoothstep(0.82, 0.92, barPhase));

    float barHorizontal = (faceU + 1.0) * 0.5;
    float barLength = 0.08 + barLevel * 0.82;
    float barEnd = 1.0 - smoothstep(
        barLength - 0.018,
        barLength + 0.018,
        barHorizontal
    );

    // Un pequeño margen a la izquierda crea el origen común de las barras.
    float barOrigin = smoothstep(0.035, 0.065, barHorizontal);
    float barShape = barEnd * barOrigin * barGap;
    float bars = barFace * barShape * barLevel * plateInterior;

    vec3 barColor = mix(
        mix(cyan, warm, treble * 0.72),
        vec3(1.0, 0.92, 0.82),
        clamp(snarePeak * 0.9, 0.0, 1.0)
    );

    float barGlow = barFace * barGap * barLevel *
        exp(-max(barHorizontal - barLength, 0.0) * 22.0) *
        step(barLength, barHorizontal) * plateInterior;

    wallColor += barColor * barGlow *
        (0.035 + snarePeak * 0.16);
    wallColor += barColor * bars *
        (0.42 + barLevel * 1.55 + snarePeak * 1.15);
    wallColor += vec3(1.0) * bars * snarePeak * 0.42;

    // Memoria FFT muy tenue en las caras de barras; no invade los
    // osciloscopios ni compite con las señales principales.
    float historyLine = exp(
        -abs(faceV - (0.10 + history * 0.72)) * 100.0
    );

    wallColor += violet *
        historyLine *
        barFace *
        plateInterior *
        (0.025 + history * 0.12);

    // ------------------------------------------------------------
    // REACTIVIDAD DE LOS INSTRUMENTOS
    // ------------------------------------------------------------

    // Bombo: hace respirar la estructura transversal.
    wallColor += cyan *
        frameGlow *
        (kick * 0.25 + kickPeak * 1.1);

    // Caja: ilumina las uniones y fijaciones.
    wallColor += vec3(1.0) *
        fastener *
        snarePeak *
        0.75;

    wallColor += vec3(0.85, 0.94, 1.0) *
        plateEdge *
        snarePeak *
        0.65;

    // Voz: una iluminacion ambiental muy discreta, sin activar todos los paneles.
    wallColor += violet *
        plateInterior *
        voice * 0.045;

    // ------------------------------------------------------------
    // PANELES SELECTIVOS REACTIVOS A VOICE PEAK
    // ------------------------------------------------------------

    // La pareja de caras y la variante de panel ya se han calculado
    // antes de la interseccion desplazada, para que el movimiento sea
    // geometrico y la seleccion permanezca estable durante el pico.
    float voicePattern = voicePanelPattern(panelUV, voicePatternVariant);

    float voicePanelMask = voiceSelectedFace *
                           voicePattern *
                           plateInterior;

    float voicePeakFlash = clamp(voicePeak * 1.45, 0.0, 1.5);
    float voicePanelInner = voiceSelectedFace *
        voicePanelPattern(panelUV / 0.94, voicePatternVariant) *
        plateInterior;
    float voicePanelEdge = max(voicePanelMask - voicePanelInner, 0.0);

    // El pico de voz enciende solo estas dos zonas, con un borde frio
    // y un relleno violeta mas intenso para que se lean como paneles activos.
    wallColor += violet * voicePanelMask *
        voicePeakFlash * 1.65;

    wallColor += vec3(0.48, 0.82, 1.0) * voicePanelMask *
        voicePeakFlash * 0.72;

    wallColor += vec3(0.72, 0.90, 1.0) * voicePanelEdge *
        voicePeakFlash * 0.9;

    // Hi-hat: activa ranuras y pequeños detalles.
    wallColor += warm *
        technicalSlots *
        (hiHat * 0.15 + hiHatPeak * 0.65);

    // ------------------------------------------------------------
    // ILUMINACION DE LAS ESQUINAS DEL OCTOGONO
    // ------------------------------------------------------------

    float cornerRail = exp(
        -min(
            abs(faceU - 0.96),
            abs(faceU + 0.96)
        ) * 95.0
    );

    wallColor += violet *
        cornerRail *
        (0.22 + bass * 0.18 + kickPeak * 0.55);

    // ------------------------------------------------------------
    // PROFUNDIDAD Y ATENUACION
    // ------------------------------------------------------------

    float distanceFade = exp(
        -hitDistance * 0.018
    );

    wallColor *= 0.30 + 0.70 * distanceFade;

    // ------------------------------------------------------------
    // FONDO Y PUNTO DE FUGA
    // ------------------------------------------------------------

    vec3 background = vec3(
        0.0015,
        0.004,
        0.015
    );

    float vanishingGlow = exp(
        -screenRadius * 13.0
    );

    background += cyan *
        vanishingGlow *
        (0.10 + audioEnergy * 0.20);

    float wallVisibility = smoothstep(
        0.018,
        0.15,
        screenRadius
    );

    vec3 color = mix(
        background,
        wallColor,
        wallVisibility
    );

    // ------------------------------------------------------------
    // ESFERA CENTRAL — NUCLEO VIVO Y DEFORMABLE
    // ------------------------------------------------------------

    // El impulso se calcula desde el centro de la esfera: no depende
    // de la posicion de reposo ni del desplazamiento de la camara.
    // El impulso retirado (uBeat/uMidBeat) se sustituye por los picos del
    // bombo y la caja.
    float beatPulse = clamp(max(uKickPeak, uSnarePeak), 0.0, 1.0);
    float sphereDrive = clamp(
        kick * 0.42 +
        kickPeak * 0.92 +
        bass * 0.20 +
        beatPulse * 0.22,
        0.0,
        1.6
    );

    float sphereBreath = 0.0014 * sin(time * 1.7);
    float sphereRadius = 0.047 +
        sphereDrive * 0.012 +
        snarePeak * 0.0035 +
        sphereBreath;

    vec2 sphereUV = screen / sphereRadius;
    float sphereAngle = atan(sphereUV.y, sphereUV.x);
    float sphereRawRadius = length(sphereUV);

    // Tres lóbulos suaves deforman el contorno. El bombo aumenta
    // la amplitud de la deformacion sin convertir la esfera en una estrella.
    float sphereLobes =
        sin(sphereAngle * 3.0 + time * 1.15) * 0.58 +
        sin(sphereAngle * 5.0 - time * 0.73 + bass * 1.4) * 0.27 +
        sin(sphereAngle * 2.0 + time * 0.46) * 0.15;

    float sphereDeform = 1.0 + sphereLobes * (
        0.012 + kick * 0.010 + kickPeak * 0.038 + beatPulse * 0.008
    );

    float sphereR2 = sphereRawRadius * sphereRawRadius /
                     (sphereDeform * sphereDeform);
    float sphereMask = 1.0 - smoothstep(0.94, 1.015, sqrt(sphereR2));
    float sphereZ = sqrt(max(1.0 - sphereR2, 0.0));

    vec2 sphereSurfaceUV = sphereUV / sphereDeform;
    vec3 sphereNormal = normalize(vec3(sphereSurfaceUV, sphereZ));
    vec3 sphereLightDir = normalize(vec3(-0.42, 0.58, 0.70));
    vec3 sphereViewDir = vec3(0.0, 0.0, 1.0);
    vec3 sphereHalfDir = normalize(sphereLightDir + sphereViewDir);

    float sphereDiffuse = max(dot(sphereNormal, sphereLightDir), 0.0);
    float sphereSpecular = pow(
        max(dot(sphereNormal, sphereHalfDir), 0.0),
        24.0
    );
    float sphereFresnel = pow(
        1.0 - max(dot(sphereNormal, sphereViewDir), 0.0),
        2.0
    );

    float voiceTint = clamp(voice * 0.55 + voicePeak * 0.45, 0.0, 1.0);
    vec3 sphereBase = mix(cyan, violet, voiceTint * 0.72);

    // Filamentos superficiales curvos, como corrientes de energia
    // que envuelven el volumen en vez de dibujar un patron plano.
    float sphereFlowA = sin(
        sphereAngle * 3.0 + sphereZ * 5.5 - time * 1.35 + kick * 0.8
    );
    float sphereFlowB = sin(
        sphereAngle * 5.0 - sphereZ * 4.0 + time * 0.92 + voice * 1.2
    );
    float sphereFilamentA = exp(-abs(sphereFlowA) * 15.0);
    float sphereFilamentB = exp(-abs(sphereFlowB) * 19.0);
    float sphereFilaments = max(sphereFilamentA, sphereFilamentB) *
        smoothstep(0.08, 0.38, sphereZ) * sphereMask;

    // Anillos internos muy suaves que aportan lectura de profundidad.
    float sphereCore = exp(-sphereR2 * 5.2);
    float sphereInnerShell = exp(-pow((sqrt(sphereR2) - 0.58) / 0.17, 2.0));
    float sphereSurfaceLight = 0.34 + sphereDiffuse * 0.76;

    float sphereEmission =
        0.92 +
        volume * 0.32 +
        bass * 0.34 +
        kick * 0.62 +
        kickPeak * 1.75 +
        beatPulse * 0.42;

    // La caja provoca un flash blanco; la voz colorea el plasma interno.
    float snareFlash = clamp(snare * 0.22 + snarePeak * 1.05, 0.0, 1.0);
    vec3 sphereCoreColor = mix(
        sphereBase * (1.0 + sphereEmission * 0.42),
        vec3(1.45, 1.68, 1.95),
        snareFlash * 0.76
    );

    vec3 sphereSurface = sphereBase * sphereSurfaceLight * sphereEmission;
    sphereSurface += sphereCoreColor * sphereCore * (0.72 + kickPeak * 1.25);
    sphereSurface += sphereBase * sphereInnerShell * (0.18 + bass * 0.22);
    sphereSurface += mix(cyan, vec3(1.0), 0.35) * sphereFilaments *
        (0.48 + kickPeak * 1.25 + hiHatPeak * 0.22);
    sphereSurface += vec3(1.0, 1.12, 1.28) * sphereSpecular *
        (0.72 + kickPeak * 0.75 + snarePeak * 0.35);
    sphereSurface += sphereBase * sphereFresnel * (0.28 + sphereDrive * 0.32);
    sphereSurface += warm * sphereFresnel * (0.07 + hiHatPeak * 0.30);

    // Pequeño destello central que se intensifica con los golpes.
    float sphereHotCore = exp(-sphereR2 * (13.0 + kickPeak * 4.0));
    sphereSurface += vec3(0.72, 0.91, 1.0) * sphereHotCore *
        (0.28 + sphereDrive * 0.78);

    color = mix(color, sphereSurface, sphereMask);

    // Halo multicapa: el resplandor responde al bombo y a la voz,
    // pero deja libre el anillo exterior para que siga bien definido.
    float sphereGlowNear = exp(-screenRadius * (27.0 - sphereDrive * 4.0));
    float sphereGlowMid = exp(-screenRadius * 14.5);
    float sphereGlowFar = exp(-screenRadius * 7.4);

    color += sphereBase * sphereGlowNear * (0.42 + sphereEmission * 0.38);
    color += cyan * sphereGlowMid *
        (0.15 + sphereDrive * 0.42 + voicePeak * 0.12);
    color += violet * sphereGlowFar * (0.035 + kickPeak * 0.13);

    // ------------------------------------------------------------
    // HALO CENTRAL — CONSERVA EL ANILLO ORIGINAL
    // ------------------------------------------------------------

    float portalRadius = 0.075 +
        kickPeak * 0.018 +
        kick * 0.008;

    float portalRing = exp(
        -pow((screenRadius - portalRadius) / 0.012, 2.0)
    );

    // El beat retirado (uBeat) era el pico del bombo, que ya se suma via
    // kickPeak: los dos terminos se fusionan en uno.
    color += cyan *
        portalRing *
        (0.25 + kickPeak * 2.6);

    // ------------------------------------------------------------
    // ACABADO
    // ------------------------------------------------------------

    color = 1.0 - exp(
        -color * (1.25 + audioEnergy * 0.35)
    );

    color = pow(
        max(color, 0.0),
        vec3(1.0 / 2.2)
    );

    gl_FragColor = vec4(color, 1.0);
}
