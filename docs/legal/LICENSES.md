# Licencias de Bubaudio

Bubaudio combina código propio y, opcionalmente, contenido de terceros (shaders de ShaderToy).

## 1. Núcleo de la aplicación

Todo el núcleo (player, biblioteca, análisis de audio, UI, WebGPU/Three.js, etc.) está escrito por el equipo de Bubaudio y se distribuye bajo la **Mozilla Public License 2.0** (`LICENSE`).

El núcleo **no contiene** código de terceros ni shaders de terceros.

## 2. Shaders propios

Los shaders en `src/shaders/core/` son obra propia de Bubaudio y se distribuyen bajo MPL-2.0. Cada archivo tiene un JSON de metadatos en `src/shaders/metadata/core/`.

## 3. Shaders de terceros

Los shaders en `src/shaders/third-party/` son trabajo de autores externos. Cada shader conserva **su licencia original** y su atribución. Queda expresamente prohibido relicenciar un shader de terceros como MPL-2.0.

- Licencias conocidas de ShaderToy:
  - **CC BY-NC-SA 4.0**: uso no comercial, con atribución y compartir igual. Requiere atribución y que el uso siga siendo no comercial.
  - Otra licencia explícita: conservar y enlazar el texto legal original.
- Cada shader de terceros debe documentarse con un JSON en `src/shaders/metadata/third-party/` y una cabecera estandarizada (ver §4).
- El archivo `THIRD_PARTY_LICENSES.md` es **generado automáticamente** y no debe editarse a mano.

## 4. Cabecera estandarizada de shaders de terceros

```glsl
/**
 * Original Shader:
 * Author:
 * Source:
 * License:
 *
 * Modifications:
 * Adapted by:
 */
```

## 5. Combinación y distribución

- El núcleo MPL-2.0 y los shaders CC BY-NC-SA no se mezclan en un mismo archivo: el núcleo y los shaders de terceros se distribuyen como partes separadas, con su propia atribución.
- Bubaudio **no es comercial**. Cualquier shader de terceros CC BY-NC-SA debe respetar su restricción de uso no comercial; si Bubaudio se comercializara, los shaders CC BY-NC-SA deberán retirarse o sustituirse.

## 6. Regeneración de la documentación

```bash
npm run generate:licenses
```

Regenera `THIRD_PARTY_LICENSES.md` y `docs/legal/SHADER_ATTRIBUTION.md`.
