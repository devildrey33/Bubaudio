
precision highp float;

varying vec2 vUv;

uniform float uTime;
uniform vec2 uResolution;

uniform float uBass;
uniform float uMid;
uniform float uTreble;

uniform float uKick;
uniform float uSnare;
uniform float uVoice;
uniform float uHiHat;

uniform float uKickPeak;
uniform float uSnarePeak;
uniform float uVoicePeak;
uniform float uHiHatPeak;

#define MAX_STEPS 120
#define MAX_DIST 30.0
#define SURF_DIST 0.0015

const float PI = 3.14159265359;
const float PERIOD = 2.8;

// --------------------------------------------------
// AUDIO RESPONSE
// --------------------------------------------------

float kickDrive() {
    return clamp(uKick * 1.45 + uKickPeak * 0.85, 0.0, 1.0);
}

float snareDrive() {
    return clamp(uSnare * 1.4 + uSnarePeak * 0.9, 0.0, 1.0);
}

float voiceDrive() {
    return clamp(uVoice * 1.5 + uVoicePeak * 0.8, 0.0, 1.0);
}

float hatDrive() {
    return clamp(uHiHat * 1.5 + uHiHatPeak * 0.9, 0.0, 1.0);
}

// --------------------------------------------------
// ROTATION
// --------------------------------------------------

mat2 rot(float a) {
    float c = cos(a);
    float s = sin(a);
    return mat2(c, -s, s, c);
}

// --------------------------------------------------
// BOX SDF
// --------------------------------------------------

float sdBox(vec3 p, vec3 b) {
    vec3 q = abs(p) - b;
    return length(max(q, 0.0)) +
           min(max(q.x, max(q.y, q.z)), 0.0);
}

// --------------------------------------------------
// OCTAHEDRON SDF
// --------------------------------------------------

float sdOctahedron(vec3 p, float s) {
    return (abs(p.x) + abs(p.y) + abs(p.z) - s) * 0.57735;
}

// --------------------------------------------------
// OCTAGON SDF
// --------------------------------------------------

float sdOctagon(vec2 p, float radius) {
    float d = -1000.0;

    for(int i = 0; i < 8; i++) {
        float a = float(i) * PI / 4.0;
        vec2 n = vec2(cos(a), sin(a));
        d = max(d, dot(p, n) - radius);
    }

    return d;
}

// --------------------------------------------------
// FRACTAL FOLDING
// --------------------------------------------------

float fractalDetail(vec3 p) {
    vec3 z = p;
    float dr = 1.0;
    float scale = -1.65;

    for(int i = 0; i < 4; i++) {
        z = clamp(z, -1.0, 1.0) * 2.0 - z;

        float r2 = dot(z, z);

        if(r2 < 0.25) {
            z *= 4.0;
            dr *= 4.0;
        }
        else if(r2 < 1.0) {
            z /= r2;
            dr /= r2;
        }

        z = z * scale + p;
        dr = dr * abs(scale) + 1.0;
    }

    return length(z) / max(dr, 0.0001);
}

// --------------------------------------------------
// FRACTAL WALL DETAILS
// --------------------------------------------------

float wallFractal(vec3 p) {
    vec3 q = p;

    q.xy *= rot(0.12 * sin(p.z * 2.0 + uTime * 0.2));

    float d = fractalDetail(q * 1.2);

    return d * 0.75;
}

// --------------------------------------------------
// KINETIC IRIS
// KICK: APERTURE OPENING
// --------------------------------------------------

float irisPanels(vec2 p, float z) {
    float d = 100.0;

    float kick = kickDrive();

    float breathing = sin(uTime * 1.1) * 0.025;

    float opening =
        0.68 +
        kick * 0.48 +
        uBass * 0.07 +
        breathing;

    float outerRadius = 1.95;

    float spin =
        uTime * (0.13 + uMid * 0.12) +
        sin(uTime * 0.35) * 0.035;

    for(int i = 0; i < 8; i++) {
        float index = float(i);

        float a = index * PI / 4.0 + spin;

        vec2 n = vec2(cos(a), sin(a));
        vec2 tangent = vec2(-n.y, n.x);

        float bladeMotion =
            sin(uTime * 0.65 + index * 0.8) * 0.025;

        float radialCenter =
            (opening + outerRadius) * 0.5 + bladeMotion;

        float radialLength =
            max((outerRadius - opening) * 0.5, 0.12);

        vec3 q = vec3(
            dot(p, n) - radialCenter,
            dot(p, tangent),
            z
        );

        float blade = sdBox(
            q,
            vec3(
                radialLength,
                0.19,
                0.065
            )
        );

        d = min(d, blade);
    }

    return d;
}

// --------------------------------------------------
// MECHANICAL WALL PANELS
// SNARE: PIVOTING
// VOICE: RADIAL SLIDING
// --------------------------------------------------

float wallPanels(vec2 p, float z) {
    float d = 100.0;

    float snare = snareDrive();
    float voice = voiceDrive();

    for(int i = 0; i < 8; i++) {
        float index = float(i);

        float baseAngle = index * PI / 4.0;

        float direction = mod(index, 2.0) < 1.0 ? 1.0 : -1.0;

        float pivot =
            direction *
            snare *
            (0.10 + uSnarePeak * 0.12);

        float idlePivot =
            sin(uTime * 0.75 + index * 1.4) * 0.025;

        float a = baseAngle + pivot + idlePivot;

        vec2 n = vec2(cos(a), sin(a));
        vec2 tangent = vec2(-n.y, n.x);

        float voiceMotion =
            sin(uTime * 1.1 + index * 0.65 + z * 1.6) *
            (0.025 + voice * 0.105);

        float snareSlide =
            direction * snare * 0.055;

        vec3 q = vec3(
            dot(p, tangent) - snareSlide,
            dot(p, n) - 1.84 - voiceMotion,
            z
        );

        float panel = sdBox(
            q,
            vec3(0.48, 0.105, 0.48)
        );

        d = min(d, panel);
    }

    return d;
}

// --------------------------------------------------
// ROTATING OCTAGONAL RINGS
// MID: ROTATION
// BASS: SUBTLE RADIAL PULSE
// --------------------------------------------------

float structuralRing(vec2 p, float z) {
    float mid = clamp(uMid * 1.4, 0.0, 1.0);

    float rotation =
        uTime * (0.10 + mid * 0.28) +
        sin(uTime * 0.4) * 0.025;

    vec2 q = p * rot(rotation);

    float radius =
        1.84 +
        sin(uTime * 0.8 + z * 0.4) * 0.012 +
        uBass * 0.025;

    float ringShape =
        abs(sdOctagon(q, radius)) - 0.055;

    float ringThickness =
        abs(z) - 0.075;

    return max(ringShape, ringThickness);
}

// --------------------------------------------------
// LONGITUDINAL RIBS
// HI-HAT: VIBRATION
// TREBLE: MICRO-MOVEMENT
// --------------------------------------------------

float longitudinalRibs(vec2 p, float z) {
    float d = 100.0;

    float hat = hatDrive();
    float treble = clamp(uTreble * 1.5, 0.0, 1.0);

    for(int i = 0; i < 8; i++) {
        float index = float(i);

        float a =
            PI / 8.0 +
            index * PI / 4.0;

        float angularVibration =
            sin(uTime * (5.0 + treble * 3.0) + index * 1.7) *
            (0.006 + hat * 0.035);

        a += angularVibration;

        vec2 n = vec2(cos(a), sin(a));
        vec2 t = vec2(-n.y, n.x);

        float radialMotion =
            sin(uTime * 3.0 + index * 1.3) *
            (0.008 + hat * 0.018);

        vec3 q = vec3(
            dot(p, n) - 1.94 - radialMotion,
            dot(p, t),
            z
        );

        float vibration =
            sin(uTime * (8.0 + treble * 5.0) + index * 2.0) *
            (0.006 + hat * 0.035);

        float rib = sdBox(
            q,
            vec3(
                0.075,
                0.075 + vibration,
                1.35
            )
        );

        d = min(d, rib);
    }

    return d;
}

// --------------------------------------------------
// CENTRAL PRISMATIC REACTOR
// COMPACT OPEN STRUCTURE
// --------------------------------------------------

float centralReactor(vec2 p, float z) {
    float kick = kickDrive();
    float snare = snareDrive();
    float hat = hatDrive();

    vec3 q = vec3(p, z);

    // Independent 3D rotation.
    q.xy *= rot(uTime * 0.24);
    q.xz *= rot(uTime * 0.16);

    // Small faceted crystal.
    float pulse = 1.0 + kick * 0.10;

    float crystal = sdOctahedron(
        q,
        0.125 * pulse
    );

    // Three thin, open mechanical struts.
    float frameRotation =
        uTime * 0.22 +
        snare * 0.12;

    vec3 a = q;
    a.xy *= rot(frameRotation);

    vec3 b = q;
    b.xz *= rot(frameRotation + 1.047);

    vec3 c = q;
    c.yz *= rot(frameRotation - 1.047);

    float strutA = sdBox(
        a,
        vec3(0.25, 0.009, 0.009)
    );

    float strutB = sdBox(
        b,
        vec3(0.25, 0.009, 0.009)
    );

    float strutC = sdBox(
        c,
        vec3(0.25, 0.009, 0.009)
    );

    float frame = min(
        strutA,
        min(strutB, strutC)
    );

    return min(crystal, frame);
}

// --------------------------------------------------
// COMPLETE SCENE
// --------------------------------------------------

float mapScene(vec3 p) {
    // Repeated tunnel sections.
    float cellZ =
        mod(p.z + PERIOD * 0.5, PERIOD) - PERIOD * 0.5;

    // Slow spatial breathing.
    float breathing =
        1.0 +
        sin(uTime * 0.55 + p.z * 0.45) * 0.012 +
        uBass * 0.025 +
        kickDrive() * 0.025;

    vec2 xy = p.xy / breathing;

    // Octagonal tunnel wall.
    float wall =
        abs(sdOctagon(xy, 2.0)) - 0.095;

    // Independent mechanical structures.
    float panels = wallPanels(xy, cellZ);
    float ring = structuralRing(xy, cellZ);
    float ribs = longitudinalRibs(xy, cellZ);

    // Kinetic iris.
    float irisZ =
        cellZ - 0.65 +
        sin(uTime * 0.45 + p.z * 0.2) * 0.035;

    float iris = irisPanels(xy, irisZ);

    // Compact central reactor.
    float reactor = centralReactor(xy, cellZ);

    float d = min(wall, panels);
    d = min(d, ring);
    d = min(d, ribs);
    d = min(d, iris);
    d = min(d, reactor);

    // Fractal surface relief.
    float surfaceDetail = wallFractal(
        vec3(xy, cellZ)
    );

    float detailMask =
        1.0 - smoothstep(0.0, 0.12, abs(wall));

    float relief =
        (0.5 - clamp(surfaceDetail, 0.0, 1.0)) * 0.025;

    float detailedWall =
        wall + relief * detailMask;

    d = min(d, detailedWall);

    return d * breathing;
}

// --------------------------------------------------
// NORMAL AND EDGE DETECTION
// --------------------------------------------------

void getNormalEdge(
    vec3 p,
    out vec3 n,
    out float edge
) {
    float e = 0.0025;

    float d = mapScene(p);

    vec3 ex = vec3(e, 0.0, 0.0);
    vec3 ey = vec3(0.0, e, 0.0);
    vec3 ez = vec3(0.0, 0.0, e);

    float x1 = mapScene(p - ex);
    float x2 = mapScene(p + ex);
    float y1 = mapScene(p - ey);
    float y2 = mapScene(p + ey);
    float z1 = mapScene(p - ez);
    float z2 = mapScene(p + ez);

    n = normalize(vec3(
        x1 - x2,
        y1 - y2,
        z1 - z2
    ));

    edge =
        abs(d - 0.5 * (x1 + x2)) +
        abs(d - 0.5 * (y1 + y2)) +
        abs(d - 0.5 * (z1 + z2));

    edge = clamp(edge * 35.0, 0.0, 1.0);
}

// --------------------------------------------------
// RAYMARCH
// --------------------------------------------------

float raymarch(
    vec3 ro,
    vec3 rd,
    out vec3 hit
) {
    float t = 0.0;

    for(int i = 0; i < MAX_STEPS; i++) {
        vec3 p = ro + rd * t;
        float d = mapScene(p);

        if(d < SURF_DIST) {
            hit = p;
            return t;
        }

        t += max(d * 0.65, 0.0005);

        if(t > MAX_DIST) break;
    }

    hit = vec3(0.0);
    return -1.0;
}

// --------------------------------------------------
// MATERIAL
// VIBRANT INSTRUMENT PALETTE
// --------------------------------------------------

vec3 materialColor(
    vec3 p,
    vec3 n,
    float edge,
    float depth
) {
    vec3 cyan = vec3(0.0, 0.95, 0.90);
    vec3 blue = vec3(0.08, 0.22, 1.0);
    vec3 orange = vec3(1.0, 0.19, 0.025);
    vec3 magenta = vec3(1.0, 0.015, 0.55);
    vec3 violet = vec3(0.48, 0.06, 1.0);

    float kick = kickDrive();
    float snare = snareDrive();
    float voice = voiceDrive();
    float hat = hatDrive();

    // Rich spatial color variation.
    float pattern =
        0.5 + 0.5 * sin(
            p.z * 2.7 +
            p.x * 2.2 +
            sin(p.y * 2.0)
        );

    vec3 col = mix(
        blue,
        cyan,
        smoothstep(0.15, 0.85, pattern)
    );

    col = mix(
        col,
        violet,
        0.5 + 0.5 * sin(p.z * 1.7 + p.y * 2.0)
        * 0.28
    );

    // Instrument-specific color accents.
    col = mix(col, orange, kick * 0.42);
    col = mix(col, magenta, snare * 0.38);
    col = mix(col, violet, voice * 0.32);
    col = mix(col, cyan, hat * 0.30);

    // Directional lighting.
    vec3 lightDir = normalize(
        vec3(-0.5, 0.7, 1.0)
    );

    float diffuse = max(dot(n, lightDir), 0.0);

    float rim = pow(
        1.0 - max(
            dot(n, vec3(0.0, 0.0, 1.0)),
            0.0
        ),
        2.0
    );

    col *= 0.38 + diffuse * 0.75 + rim * 0.55;

    // Dark illustrated outlines.
    col *= 1.0 - edge * 0.72;

    // Bright instrument peaks.
    col += orange * uKickPeak * 0.30;
    col += magenta * uSnarePeak * 0.30;
    col += violet * uVoicePeak * 0.24;
    col += cyan * uHiHatPeak * 0.24;

    // Depth fog.
    col *= exp(-depth * 0.045);

    return col;
}

// --------------------------------------------------
// MAIN
// --------------------------------------------------

void main() {
    vec2 uv = vUv - 0.5;

    uv.x *= uResolution.x / uResolution.y;

    // Camera looking into the tunnel.
    vec3 ro = vec3(0.0, 0.0, 4.0);

    // Continuous forward travel.
    ro.z -= uTime * 0.65;

    // Slight camera movement.
    ro.x += sin(uTime * 0.2) * 0.035;
    ro.y += cos(uTime * 0.17) * 0.035;

    vec3 rd = normalize(vec3(
        uv,
        -1.65
    ));

    vec3 hit;

    float t = raymarch(ro, rd, hit);

    vec3 color = vec3(0.004, 0.007, 0.018);

    if(t > 0.0) {
        vec3 n;
        float edge;

        getNormalEdge(hit, n, edge);

        color = materialColor(
            hit,
            n,
            edge,
            t
        );
    }

    // Subtle atmospheric illumination.
    float glow =
        exp(-length(uv) * 2.0);

    color += vec3(0.012, 0.025, 0.055) * glow;

    // Vignette.
    float vignette =
        1.0 - smoothstep(
            0.35,
            0.9,
            length(uv)
        );

    color *= vignette;

    color = pow(
        max(color, 0.0),
        vec3(0.90)
    );

    gl_FragColor = vec4(color, 1.0);
}
