# Uniforms disponibles en los shaders

Los shaders fragment reciben las siguientes variables desde el Visualizer (`src/rendering/Visualizer.js`). Los valores se actualizan en cada frame del bucle de renderizado, junto con la textura de audio, para que el shader lea una instantánea coherente.

```glsl
varying vec2 vUv;

// GENERAL
uniform float uTime;
uniform vec2  uResolution;

// NIVEL GENERAL
uniform float uVolume;

// BANDAS MUSICALES
uniform float uKick;
uniform float uSnare;
uniform float uVoice;
uniform float uHiHat;

// PICOS / TRANSITORIOS
uniform float uKickPeak;
uniform float uSnarePeak;
uniform float uVoicePeak;
uniform float uHiHatPeak;

// EVENTOS ESTRUCTURALES
uniform float uEvent;
uniform float uEventScore;
uniform float uEventDuration;
uniform float uEventTime;

// TEXTURA DE AUDIO (R = forma de onda, G = espectro)
uniform sampler2D uAudio;
```

## Coordenadas y tiempo

| Variable | Descripción |
|----------|-------------|
| `vUv` | Coordenadas UV interpoladas desde el vertex shader. En el quad a pantalla completa, `x` e `y` recorren normalmente el intervalo `[0, 1]`. Se usa para situar y calcular los efectos en pantalla. |
| `uTime` | Tiempo en segundos desde `requestAnimationFrame`. Avanza mientras se renderiza; no se reinicia al cambiar de canción o de shader. Úsalo para animaciones como `sin(uTime)`. |
| `uResolution` | Resolución del renderer en píxeles: `x` es el ancho e `y` el alto. Se actualiza en cada redimensionado de la ventana. Útil para corregir la relación de aspecto o calcular tamaños de píxel. |

## Nivel general

| Variable | Descripción |
|----------|-------------|
| `uVolume` | Nivel medio de todos los bins del espectro, normalizado a `[0, 1]`. Representa la energía general observada por el analizador; no es el volumen de salida configurado en el reproductor. |

## Bandas musicales

Detectores orientados a elementos musicales concretos. Todos los valores están normalizados aproximadamente al intervalo `[0, 1]`.

| Variable | Descripción |
|----------|-------------|
| `uKick` | Energía asociada al bombo. Aproximadamente entre **40 y 100 Hz**. |
| `uSnare` | Energía asociada a la caja. Aproximadamente entre **150 y 300 Hz**. |
| `uVoice` | Energía asociada a voces e instrumentos predominantes de la zona media. Aproximadamente entre **500 y 3000 Hz**. |
| `uHiHat` | Energía asociada a platos, hi-hats y contenido brillante. Aproximadamente entre **6 y 12 kHz**. |

Estos valores son ideales para animaciones continuas como:

- Escalado de objetos.
- Desplazamientos.
- Intensidad de partículas.
- Brillo de materiales.
- Distorsiones suaves.

### Picos musicales

Detectores de transitorios para cada banda. Los valores están normalizados en `[0, 1]` y reaccionan principalmente a aumentos rápidos de energía.

| Variable | Descripción |
|----------|-------------|
| `uKickPeak` | Pico de energía del bombo. Muy útil para pulsos globales, zooms y flashes. |
| `uSnarePeak` | Pico de energía de la caja. Ideal para destellos, explosiones y cambios bruscos. |
| `uVoicePeak` | Pico asociado a voces prominentes. Útil para generar actividad localizada o efectos orgánicos. |
| `uHiHatPeak` | Pico asociado a platos y hi-hats. Ideal para chispas, partículas y detalles finos. |

Ejemplos:

```glsl
glow += uKickPeak;
flash += uSnarePeak;
synapse += uVoicePeak;
sparks += uHiHatPeak;
```

## Eventos estructurales

La pista puede llevar eventos estructurales detectados por el worker de análisis. El Visualizer los expone como cuatro escalares; los shaders no necesitan recibir arrays ni recorrer una lista.

| Variable | Descripción |
|----------|-------------|
| `uEvent` | Fase continua de la secuencia de eventos. Entre el evento `i` y el siguiente recorre `[i, i + 1]`; antes del primero vale `0`. |
| `uEventScore` | Puntuación normalizada `[0, 1]` del evento actual. Vale `0.0` antes del primer evento. |
| `uEventDuration` | Duración total del evento actual en segundos, hasta el siguiente evento o el final de la pista. Vale `0.0` antes del primero. |
| `uEventTime` | Tiempo transcurrido del evento actual en segundos, limitado a su duración. Vale `0.0` antes del primero. |

```glsl
float eventIndex     = floor(uEvent);
float eventProgress  = fract(uEvent);
```

`floor(uEvent)` identifica el tramo/evento y `fract(uEvent)` el progreso hasta el siguiente. El progreso del último evento se interpola hasta el final de la pista.

## Textura de audio (uAudio)

El Visualizer fusiona la forma de onda y el espectro en una única textura `sampler2D` de una fila con dos canales de 8 bits, en formato `RG`.

```txt
Dimensiones: (fftSize / 2) × 1
```

Con el valor por defecto de `fftSize = 4096`, la textura es de **2048 × 1**. En cada frame se copian las muestras disponibles del analizador, intercaladas por par:

```txt
Canal R (.r) → Forma de onda temporal
Canal G (.g) → Espectro FFT actual
```

El dato de cada muestra se almacena como un byte de magnitud en el rango `0–255`, pero **el GPU ya lo normaliza a `[0, 1]` al muestrear**: no vuelvas a dividir entre 255 en el shader. En el canal R, el silencio está en `0.5`. En el canal G, el espectro va de la frecuencia más baja a la más alta a lo largo de `x`.

Lectura de la forma de onda (devuelve `[-1, 1]`):

```glsl
float wave = texture2D(uAudio, vec2(x, 0.5)).r * 2.0 - 1.0;
```

Lectura del espectro (devuelve `[0, 1]`):

```glsl
float fft = texture2D(uAudio, vec2(x, 0.5)).g;
```

En ambos casos:

```glsl
x = 0.0;  // Primera muestra
x = 0.5;  // Zona central
x = 1.0;  // Última muestra
```

> Nota: el canal que se lee no cambia con la coordenada `y`; la textura tiene una sola fila y ambos canales comparten las mismas coordenadas UV. El selector es el canal (`.r` o `.g`), no la posición de lectura.

## Uniforms retirados

Los siguientes uniforms ya **no** se proporcionan desde el Visualizer. Los shaders que aún los declaren recibirán `0` en todos sus usos, así que conviene sustituirlos o retirarlos:

| Uniform retirado | Alternativa actual |
|------------------|--------------------|
| `uBPM`, `uBeatPhase`, `uBeatNumber` | `uEvent`, `uEventScore`, `uEventDuration`, `uEventTime` |
| `uBass`, `uMid`, `uTreble` | `uKick`, `uSnare`, `uVoice`, `uHiHat` |
| `uBassPeak`, `uMidPeak`, `uTreblePeak` | `uKickPeak`, `uSnarePeak`, `uVoicePeak`, `uHiHatPeak` |
| `uFlux`, `uCentroid` | `uVolume` y las bandas musicales |
| `uSpectrum`, `uWaveform` (separadas) | `uAudio` (fusionada: `.g` espectro, `.r` forma de onda) |
| `uFFTHistory`, `uFFTHistoryOffset` | Ya no existe el historial temporal |
| `uMouse`, `uMouseDelta`, `uMouseMiddle`, `uMouseRight`, `uMouseButton4`, `uMouseButton5` | Ya no se expone el estado del ratón |

## Recomendaciones rápidas

| Necesidad | Uniform recomendado |
|------------|---------------------|
| Movimiento continuo | `uKick`, `uSnare`, `uVoice`, `uHiHat` |
| Latidos globales | `uKickPeak` |
| Destellos | `uSnarePeak` |
| Actividad neuronal | `uVoice`, `uVoicePeak` |
| Chispas y detalles finos | `uHiHat`, `uHiHatPeak` |
| Osciloscopios | `uAudio` (canal `.r`) |
| FFT actual | `uAudio` (canal `.g`) |
| Transiciones de la pista | `uEvent`, `uEventScore`, `uEventDuration`, `uEventTime` |

## Ejemplos de uso

Pulso con el bombo:

```glsl
scale += uKickPeak * 0.2;
```

Actividad neuronal ligada a la voz:

```glsl
energy += uVoicePeak;
```

Generación de chispas:

```glsl
sparks += uHiHatPeak;
```

Brillo continuo con la caja:

```glsl
glow += uSnare * 0.5;
```

Espectro actual como fuente de color:

```glsl
float fft = texture2D(uAudio, vec2(vUv.x, 0.5)).g;
gl_FragColor = vec4(vec3(fft), 1.0);
```

Uso combinado de forma de onda y bombo:

```glsl
float wave = texture2D(uAudio, vec2(vUv.x, 0.5)).r;
float energy = wave * (1.0 + uKickPeak);
glow += energy;
```
