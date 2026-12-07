# Guía de importación de shaders de terceros (ShaderToy)

1. Verificar la licencia original en ShaderToy (la página de licencias muestra la licencia por shader).
2. Si la licencia es **CC BY-NC-SA 4.0**, solo se permite uso no comercial.
3. Añadir el archivo `.frag` a `src/shaders/third-party/<slug>.frag`.
4. Añadir una cabecera estandarizada con: autor original, URL original, licencia, modificaciones y adaptador.
5. Crear `src/shaders/metadata/third-party/<slug>.json` con:
   - `id`, `name`, `category: "third-party"`, `file`, `language`, `status` (GLSL / WebGPU / TSL)
   - `source`: `platform: "ShaderToy"`, `url`, `originalAuthor`, `importedAt`
   - `license`: `spdx`, `url`
   - `modifications`: lista de cambios realizados
   - `adaptedBy`: autor de la adaptación
6. Importar el shader en `src/shaders/index.js` con su metadata:

```js
import thirdPartyShader from "./third-party/<slug>.frag?raw";
import thirdPartyMeta from "./metadata/third-party/<slug>.json";

shaders.push({ id: "<slug>", name: "<Nombre>", fragment: thirdPartyShader, category: "third-party", metadata: thirdPartyMeta });
```

7. Regenerar la documentación: `npm run generate:licenses`
8. Confirmar que la atribución aparece en la UI (línea de créditos del panel de shaders).
