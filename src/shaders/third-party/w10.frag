
/*
 * Windows 10 Wallpaper (w10) — Bubaudio Audio Reactive Edition
 * Original shader: "Windows10 wallpapar wip"
 * Original source: https://www.shadertoy.com/view/lllSR2
 * Original author: gyabo (2015-07-29)
 * Original license: CC BY-NC-SA 4.0
 * Adapted by: Bubaudio
 *
 * AUDIO VISUALIZATION
 * - Upper-left: horizontal oscilloscope, reversed.
 * - Upper-right: horizontal spectrum bars, reversed.
 * - Lower-left: horizontal spectrum bars.
 * - Lower-right: horizontal oscilloscope, reversed.
 *
 * AUDIO REACTIVITY
 * - Kick peak: horizontal panel expansion.
 * - Snare peak: vertical panel expansion.
 * - Bass, mid, treble and peaks: panel illumination.
 * - All visualizers remain perfectly aligned with their panels.
 *
 * DISPLAY
 * - Dark navy screens.
 * - High-contrast cyan waveforms and spectrum bars.
 * - Fixed graph proportions relative to each panel.
 */

#define PI     3.1415926535897921284
#define REP    25
#define d2r(x) ((x) * PI / 180.0)

#define WBCOL  vec3(0.5, 0.7, 1.7)
#define WBCOL2 vec3(0.15, 0.8, 1.7)

precision highp float;

varying vec2 vUv;

uniform float uTime;
uniform vec2 uResolution;

uniform sampler2D uWaveform;
uniform sampler2D uSpectrum;

uniform float uKickPeak;
uniform float uSnarePeak;

uniform float uBass;
uniform float uMid;
uniform float uTreble;

uniform float uBassPeak;
uniform float uMidPeak;
uniform float uTreblePeak;

// ============================================================================
// NOISE
// ============================================================================

float hash(vec2 p) {
    float h = dot(p, vec2(127.1, 311.7));
    return fract(sin(h) * 458.325421) * 2.0 - 1.0;
}

float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);

    f = f * f * (3.0 - 2.0 * f);

    return mix(
        mix(
            hash(i + vec2(0.0, 0.0)),
            hash(i + vec2(1.0, 0.0)),
            f.x
        ),
        mix(
            hash(i + vec2(0.0, 1.0)),
            hash(i + vec2(1.0, 1.0)),
            f.x
        ),
        f.y
    );
}

// ============================================================================
// TRANSFORMS
// ============================================================================

vec2 rot(vec2 p, float a) {
    float c = cos(a);
    float s = sin(a);

    return vec2(
        p.x * c - p.y * s,
        p.x * s + p.y * c
    );
}

// ============================================================================
// DISTANCE FUNCTIONS
// ============================================================================

float nac(vec3 p, vec2 F, vec3 o) {
    const float R = 0.0001;
    p += o;

    return length(max(abs(p.xy) - F, 0.0)) - R;
}

float by(vec3 p, float F, vec3 o) {
    const float R = 0.0001;
    p += o;

    return length(max(abs(mod(p.xy, 3.0)) - F, 0.0)) - R;
}

float recta(vec3 p, vec3 F, vec3 o) {
    const float R = 0.0001;
    p += o;

    return length(max(abs(p) - F, 0.0)) - R;
}

// ============================================================================
// PANEL GEOMETRY — AUDIO REACTIVE
// ============================================================================

float map1(vec3 p, float scale) {

    float G = 0.50;
    float F = 0.50 * scale;

    float kick = clamp(uKickPeak, 0.0, 1.0);
    float snare = clamp(uSnarePeak, 0.0, 1.0);

    // Reactive dimensions.
    float halfWidth = F * (1.0 + kick * 0.65);
    float halfHeight = F * (1.0 + snare * 0.65);

    vec2 dimensions = vec2(halfWidth, halfHeight);

    // Expansion offsets.
    vec2 delta = dimensions - vec2(F);

    // Move panels outwards, preserving their inner corners.
    vec2 topLeft = vec2(-G, G) +
                   vec2(-delta.x, delta.y);

    vec2 topRight = vec2(G, G) +
                    vec2(delta.x, delta.y);

    vec2 bottomLeft = vec2(-G, -G) +
                      vec2(-delta.x, -delta.y);

    vec2 bottomRight = vec2(G, -G) +
                       vec2(delta.x, -delta.y);

    float d = nac(p, dimensions, vec3(-topLeft, 0.0));

    d = min(d, nac(p, dimensions, vec3(-topRight, 0.0)));
    d = min(d, nac(p, dimensions, vec3(-bottomLeft, 0.0)));
    d = min(d, nac(p, dimensions, vec3(-bottomRight, 0.0)));

    return d;
}

float map2(vec3 p) {

    float t = map1(p, 0.9);

    t = max(
        t,
        recta(
            p,
            vec3(1.0, 1.0, 0.02),
            vec3(0.0)
        )
    );

    return t;
}

// ============================================================================
// PANEL UV
// ============================================================================

vec2 panelUV(vec2 p, vec2 center, vec2 halfSize) {
    return (p - center) / halfSize;
}

// ============================================================================
// HORIZONTAL OSCILLOSCOPE
// ============================================================================

vec3 drawOscilloscope(vec2 uv, float direction) {

    // Horizontal time axis.
    float sampleX = uv.y * 0.5 + 0.5;

    if (direction < 0.0) {
        sampleX = 1.0 - sampleX;
    }

    sampleX = clamp(sampleX, 0.001, 0.999);

    float signal = texture2D(
        uWaveform,
        vec2(sampleX, 0.5)
    ).r * 2.0 - 1.0;

    // Fixed amplitude in panel-local coordinates.
    float waveX = signal * 0.72;

    float d = abs(uv.x - waveX);

    float core = 1.0 - smoothstep(0.004, 0.012, d);
    float glow = 1.0 - smoothstep(0.008, 0.065, d);

    float centerLine = 1.0 - smoothstep(
        0.003,
        0.009,
        abs(uv.x)
    );

    vec3 color = vec3(0.10, 0.85, 1.0) * core;
    color += vec3(0.025, 0.22, 0.45) * glow * 0.55;
    color += vec3(0.025, 0.10, 0.18) * centerLine * 0.4;

    return color;
}

// ============================================================================
// HORIZONTAL FREQUENCY BARS
// ============================================================================

vec3 drawSpectrum(vec2 uv, float direction) {

    const float BAR_COUNT = 24.0;

    // Fixed margins from panel edges.
    const float EDGE_MARGIN = 0.08;

    // Available vertical space.
    float usableY = 1.0 - EDGE_MARGIN * 2.0;

    float row = clamp(
        (uv.y + 1.0 - EDGE_MARGIN) / (usableY * 2.0),
        0.001,
        0.999
    );

    float bin = floor(row * BAR_COUNT);
    float binX = (bin + 0.5) / BAR_COUNT;

    if (direction < 0.0) {
        binX = 1.0 - binX;
    }

    float amplitude = texture2D(
        uSpectrum,
        vec2(binX, 0.5)
    ).r;

    amplitude = clamp(amplitude, 0.0, 1.0);

    float rowPosition = fract(row * BAR_COUNT);

    float barMask = 1.0 - smoothstep(
        0.36,
        0.44,
        abs(rowPosition - 0.5)
    );

    // Bars start near the corresponding horizontal edge.
    float baseX = direction > 0.0 ? -0.78 : 0.78;

    float endX = baseX + direction * amplitude * 1.56;

    float horizontalMask;

    if (direction > 0.0) {

        horizontalMask =
            smoothstep(baseX - 0.012, baseX + 0.012, uv.x) *
            (1.0 - smoothstep(endX - 0.012, endX + 0.012, uv.x));

    } else {

        horizontalMask =
            (1.0 - smoothstep(baseX - 0.012, baseX + 0.012, uv.x)) *
            smoothstep(endX - 0.012, endX + 0.012, uv.x);
    }

    float bars = barMask * horizontalMask;

    float baseline = 1.0 - smoothstep(
        0.004,
        0.012,
        abs(uv.x - baseX)
    );

    vec3 color = mix(
        vec3(0.025, 0.30, 0.65),
        vec3(0.10, 0.85, 1.0),
        amplitude
    );

    color *= bars * (0.85 + amplitude * 0.65);
    color += vec3(0.025, 0.15, 0.28) * baseline * 0.65;

    return color;
}

// ============================================================================
// DARK DISPLAY
// ============================================================================

vec3 panelDisplay(vec2 uv, float mode, float direction) {

    float panelMask =
        (1.0 - smoothstep(0.91, 0.98, abs(uv.x))) *
        (1.0 - smoothstep(0.91, 0.98, abs(uv.y)));

    // Dark navy display.
    vec3 background = vec3(0.003, 0.009, 0.020);

    // Subtle edge illumination.
    float edge = max(
        smoothstep(0.72, 0.98, abs(uv.x)),
        smoothstep(0.72, 0.98, abs(uv.y))
    );

    background += vec3(0.008, 0.025, 0.045) * edge;

    vec3 displayColor;

    if (mode < 0.5) {
        displayColor = drawOscilloscope(uv, direction);
    } else {
        displayColor = drawSpectrum(uv, direction);
    }

    return (background + displayColor) * panelMask;
}

// ============================================================================
// FOUR AUDIO PANELS — EXACT GEOMETRY MATCH
// ============================================================================

vec3 audioDisplays(vec3 p) {

    float G = 0.50;
    float F = 0.50 * 0.9;

    // IMPORTANT:
    // These dimensions and offsets MUST be identical to map1(p, 0.9).
    // This ensures that visualizers always follow their actual panels.

    float kick = clamp(uKickPeak, 0.0, 1.0);
    float snare = clamp(uSnarePeak, 0.0, 1.0);

    float halfWidth = F * (1.0 + kick * 0.65);
    float halfHeight = F * (1.0 + snare * 0.65);

    vec2 halfSize = vec2(halfWidth, halfHeight);

    vec2 delta = halfSize - vec2(F);

    // Same four centers as the raymarched panel geometry.
    vec2 topLeft = vec2(-G, G) +
                   vec2(-delta.x, delta.y);

    vec2 topRight = vec2(G, G) +
                    vec2(delta.x, delta.y);

    vec2 bottomLeft = vec2(-G, -G) +
                      vec2(-delta.x, -delta.y);

    vec2 bottomRight = vec2(G, -G) +
                       vec2(delta.x, -delta.y);

    // UVs use the same reactive dimensions as the panels.
    vec2 uvTL = panelUV(p.xy, topLeft, halfSize);
    vec2 uvTR = panelUV(p.xy, topRight, halfSize);
    vec2 uvBL = panelUV(p.xy, bottomLeft, halfSize);
    vec2 uvBR = panelUV(p.xy, bottomRight, halfSize);

    // Upper-left: oscilloscope.
    vec3 result = panelDisplay(uvTL, 0.0, -1.0);

    // Upper-right: spectrum bars, anchored to upper edge.
    result += panelDisplay(uvTR, 1.0, -1.0);

    // Lower-left: spectrum bars, anchored to lower edge.
    result += panelDisplay(uvBL, 1.0, 1.0);

    // Lower-right: oscilloscope.
    result += panelDisplay(uvBR, 0.0, -1.0);

    return result;
}

// ============================================================================
// ATMOSPHERIC NOISE
// ============================================================================

float gennoise(vec2 p) {

    float d = 0.5;

    mat2 h = mat2(
        1.6, 1.2,
       -1.2, 1.6
    );

    float color = 0.0;

    for (int i = 0; i < 2; i++) {

        color += d * noise(p * 5.0 + uTime);

        p *= h;
        d *= 0.5;
    }

    return color;
}

// ============================================================================
// MAIN
// ============================================================================

void main() {

    vec2 fragCoord = vUv * uResolution;

    vec4 fragColor = vec4(0.0);

    // ------------------------------------------------------------------------
    // AUDIO REACTIVITY
    // ------------------------------------------------------------------------

    float kickLight = clamp(uKickPeak, 0.0, 1.0);
    float snareLight = clamp(uSnarePeak, 0.0, 1.0);

    float bassLight = clamp(uBass, 0.0, 1.0);
    float midLight = clamp(uMid, 0.0, 1.0);
    float trebleLight = clamp(uTreble, 0.0, 1.0);

    float bassPeakLight = clamp(uBassPeak, 0.0, 1.0);
    float midPeakLight = clamp(uMidPeak, 0.0, 1.0);
    float treblePeakLight = clamp(uTreblePeak, 0.0, 1.0);

    // Original audio-reactive intensity calculation.
    float audioLight =
        kickLight * 0.65 +
        snareLight * 0.55 +
        bassLight * 0.30 +
        midLight * 0.20 +
        trebleLight * 0.15 +
        bassPeakLight * 0.25 +
        midPeakLight * 0.20 +
        treblePeakLight * 0.15;

    // ------------------------------------------------------------------------
    // ORIGINAL RAYMARCHING
    // ------------------------------------------------------------------------

    for (int count = 0; count < 2; count++) {

        vec2 uv = -1.0 + 2.0 * (fragCoord / uResolution);

        uv *= 1.4;

        float fc = float(count);

        uv.x += hash(uv.xy + uTime + fc) / 512.0;
        uv.y += hash(uv.yx + uTime + fc) / 512.0;

        vec3 dir = normalize(
            vec3(
                uv * vec2(uResolution.x / uResolution.y, 1.0),
                1.0 + sin(uTime) * 0.01
            )
        );

        dir.xz = rot(dir.xz, d2r(70.0));
        dir.xy = rot(dir.xy, d2r(90.0));

        vec3 pos = vec3(
            -0.1 + sin(uTime * 0.3) * 0.1,
             2.0 + cos(uTime * 0.4) * 0.1,
            -3.5
        );

        vec3 col = vec3(0.0);

        float t = 0.0;
        float M = 1.002;
        float bsh = 0.01;
        float dens = 0.0;

        // --------------------------------------------------------------------
        // VOLUMETRIC STRUCTURAL ACCUMULATION
        // --------------------------------------------------------------------

        for (int i = 0; i < REP * 24; i++) {

            float temp = map1(pos + dir * t, 0.6);

            if (temp < 0.2) {
                col += WBCOL * 0.005 * dens;
            }

            t += bsh * M;
            bsh *= M;
            dens += 0.025;
        }

        // --------------------------------------------------------------------
        // ARCHITECTURAL WINDOWS + AUDIO DISPLAYS
        // --------------------------------------------------------------------

        t = 0.0;

        float y = 0.0;

        for (int i = 0; i < REP; i++) {

            vec3 samplePos = pos + dir * t;

            float temp = map2(samplePos);

            if (temp < 0.025) {

                // ------------------------------------------------------------
                // AUDIO-REACTIVE PANEL ILLUMINATION
                // ------------------------------------------------------------

                // Darker base illumination, preserving audio response.
                float panelIntensity = 0.25 + audioLight * 0.50;

                col += WBCOL2 * panelIntensity;

                // Additional colored frequency response.
                vec3 frequencyLight = vec3(
                    bassLight * 0.10 + bassPeakLight * 0.12,
                    midLight * 0.10 + midPeakLight * 0.12,
                    trebleLight * 0.10 + treblePeakLight * 0.12
                );

                col += frequencyLight * 0.45;

                // ------------------------------------------------------------
                // VISUALIZERS
                // ------------------------------------------------------------

                // Geometry and UV dimensions match the expanded panels.
                col += audioDisplays(samplePos) * 0.85;
            }

            t += temp;
            y += 1.0;
        }

        // --------------------------------------------------------------------
        // ATMOSPHERIC ILLUMINATION
        // --------------------------------------------------------------------

        // Restore audio-reactive environmental illumination.
        col += ((2.0 + uv.x) * WBCOL2) *
               (0.12 + audioLight * 0.22);

        col += y / (25.0 * 50.0);

        col += gennoise(dir.xz) * 0.5;

        col *= 1.0 - uv.y * 0.5;

        col *= 0.05;

        col = pow(
            max(col, vec3(0.0)),
            vec3(0.717)
        );

        fragColor += vec4(
            col,
            1.0 / max(t, 0.001)
        );
    }

    fragColor /= 2.0;

    gl_FragColor = vec4(fragColor.rgb, 1.0);
}
