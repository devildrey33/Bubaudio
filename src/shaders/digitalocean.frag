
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

#define MAX_STEPS 85
#define MAX_DIST 12.0
#define SURF_DIST 0.0015

const float PI = 3.14159265359;

mat2 rot(float a) {
    float c = cos(a);
    float s = sin(a);
    return mat2(c,-s,s,c);
}

// --------------------------------------------------
// SMOOTH MIN
// --------------------------------------------------

float smin(float a, float b, float k) {
    float h = max(k-abs(a-b),0.0)/k;
    return min(a,b)-h*h*k*0.25;
}

// --------------------------------------------------
// FRACTAL DISTANCE ESTIMATOR
// Mandelbox-inspired folding
// --------------------------------------------------

float fractalDE(vec3 p) {
    vec3 z = p;
    float dr = 1.0;
    float scale = -1.65;

    for(int i=0;i<5;i++) {

        // Box fold
        z = clamp(z,-1.0,1.0)*2.0-z;

        // Sphere fold
        float r2 = dot(z,z);

        if(r2 < 0.25) {
            z *= 4.0;
            dr *= 4.0;
        }
        else if(r2 < 1.0) {
            z /= r2;
            dr /= r2;
        }

        // Iterative transformation
        z = z*scale+p;
        dr = dr*abs(scale)+1.0;
    }

    return length(z)/max(abs(dr),0.0001);
}

// --------------------------------------------------
// FRACTAL BRANCH
// --------------------------------------------------

float branchDE(
    vec3 p,
    vec3 offset,
    float ay,
    float ax
) {
    vec3 q = p-offset;

    q.xz *= rot(ay);
    q.yz *= rot(ax);

    // Elongated fractal growth
    q.y *= 0.62;

    return fractalDE(q)*0.62;
}

// --------------------------------------------------
// ORGANIC FRACTAL STRUCTURE
// --------------------------------------------------

float mapStructure(vec3 p) {

    // Organic bending
    float bend = 0.035+uVoice*0.045;

    p.x += sin(p.y*2.0+uTime*0.5)*bend;
    p.z += cos(p.y*1.7-uTime*0.4)*bend;

    // High frequency micro deformation
    float detail = uHiHat*0.012+uHiHatPeak*0.018;

    p += vec3(
        sin(p.y*13.0+uTime*3.0),
        sin(p.z*15.0-uTime*2.0),
        cos(p.x*12.0+uTime*2.5)
    )*detail;

    // Snare modifies the folding orientation
    float twist = uSnare*0.12+uSnarePeak*0.08;

    p.xz *= rot(twist*sin(p.y*1.5));

    // Central fractal body
    float d = fractalDE(p*1.05)*0.95;

    // Four interconnected growth branches
    float b1 = branchDE(
        p,
        vec3(0.0,0.62,0.0),
        0.25+uMid*0.12,
        0.18
    );

    float b2 = branchDE(
        p,
        vec3(0.62,-0.22,0.25),
        1.05,
        -0.48
    );

    float b3 = branchDE(
        p,
        vec3(-0.55,-0.42,-0.30),
        -0.85,
        0.62
    );

    float b4 = branchDE(
        p,
        vec3(0.10,0.05,-0.72),
        2.0,
        0.32
    );

    d = smin(d,b1,0.20);
    d = smin(d,b2,0.19);
    d = smin(d,b3,0.19);
    d = smin(d,b4,0.18);

    return d;
}

// --------------------------------------------------
// AUDIO REACTIVE SCENE
// --------------------------------------------------

float mapScene(vec3 p) {

    float expansion =
        1.0+
        uKick*0.09+
        uKickPeak*0.055+
        uBass*0.035;

    vec3 q = p/expansion;

    // Slow continuous rotation
    q.xz *= rot(uTime*0.055);
    q.xy *= rot(sin(uTime*0.16)*0.035);

    float d = mapStructure(q);

    return d*expansion;
}

// --------------------------------------------------
// NORMAL + EDGE DETECTION
// --------------------------------------------------

void getNormalEdge(
    vec3 p,
    out vec3 n,
    out float edge
) {
    float e = 0.0025;

    float d = mapScene(p);

    vec3 ex = vec3(e,0.0,0.0);
    vec3 ey = vec3(0.0,e,0.0);
    vec3 ez = vec3(0.0,0.0,e);

    float x1 = mapScene(p-ex);
    float x2 = mapScene(p+ex);

    float y1 = mapScene(p-ey);
    float y2 = mapScene(p+ey);

    float z1 = mapScene(p-ez);
    float z2 = mapScene(p+ez);

    n = normalize(vec3(
        x1-x2,
        y1-y2,
        z1-z2
    ));

    edge =
        abs(d-0.5*(x1+x2))+
        abs(d-0.5*(y1+y2))+
        abs(d-0.5*(z1+z2));

    edge = clamp(pow(max(edge,0.0),0.55)*8.0,0.0,1.0);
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

    for(int i=0;i<MAX_STEPS;i++) {

        vec3 p = ro+rd*t;
        float d = mapScene(p);

        if(d < SURF_DIST) {
            hit = p;
            return t;
        }

        t += max(d*0.75,0.0005);

        if(t > MAX_DIST) break;
    }

    hit = vec3(0.0);
    return -1.0;
}

// --------------------------------------------------
// COLOR
// --------------------------------------------------

vec3 fractalColor(
    vec3 p,
    vec3 n,
    float edge,
    float depth
) {
    // Organic palette
    vec3 green = vec3(0.06,0.85,0.38);
    vec3 cyan  = vec3(0.03,0.55,0.95);
    vec3 violet = vec3(0.55,0.12,0.95);
    vec3 orange = vec3(1.0,0.24,0.07);

    float pattern = 0.5+0.5*sin(
        p.y*2.8+p.z*2.0+p.x*1.4
    );

    vec3 col = mix(green,cyan,pattern);

    col = mix(
        col,
        violet,
        clamp(uVoice*0.45,0.0,0.5)
    );

    col = mix(
        col,
        orange,
        clamp(uSnarePeak*0.45,0.0,0.45)
    );

    // Lighting
    vec3 lightDir = normalize(vec3(-0.5,0.8,1.0));

    float diffuse = max(dot(n,lightDir),0.0);

    float rim = pow(
        1.0-max(dot(n,vec3(0.0,0.0,1.0)),0.0),
        2.5
    );

    float lighting = 0.24+diffuse*0.65+rim*0.35;

    col *= lighting;

    // Dark fractal outlines
    col *= 1.0-edge*0.78;

    // Hi-hat highlights
    col += vec3(0.2,0.65,1.0)*uHiHatPeak*0.12;

    // Kick flash
    col += vec3(0.12,0.35,0.18)*uKickPeak*0.15;

    // Distance attenuation
    col *= exp(-depth*0.075);

    return col;
}

// --------------------------------------------------
// MAIN
// --------------------------------------------------

void main() {

    vec2 uv = vUv-0.5;

    uv.x *= uResolution.x/uResolution.y;

    // Camera
    vec3 ro = vec3(0.0,0.0,4.6);

    vec3 rd = normalize(vec3(
        uv,
        -1.85
    ));

    // Slight camera breathing
    ro.x += sin(uTime*0.18)*0.08;
    ro.y += cos(uTime*0.14)*0.06;

    vec3 hit;
    float t = raymarch(ro,rd,hit);

    // Background
    vec3 color = vec3(0.006,0.009,0.022);

    float bg = exp(-length(uv)*2.0);

    color += vec3(0.012,0.025,0.06)*bg;

    if(t > 0.0) {

        vec3 normal;
        float edge;

        getNormalEdge(hit,normal,edge);

        color = fractalColor(
            hit,
            normal,
            edge,
            t
        );
    }

    // Subtle vignette
    float vignette = 1.0-smoothstep(
        0.35,0.85,length(uv)
    );

    color *= vignette;

    color = pow(max(color,0.0),vec3(0.90));

    gl_FragColor = vec4(color,1.0);
}
