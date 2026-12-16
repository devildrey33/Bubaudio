# Bubaudio

Bubaudio es un reproductor de música de escritorio creado con **Tauri**, **Vite**, **JavaScript** y **Three.js**.

El objetivo del proyecto es ofrecer una experiencia centrada en la colección musical local, con soporte para bibliotecas almacenadas en discos locales o unidades de red, junto con un visualizador de audio basado en shaders GLSL en tiempo real.

Actualmente el proyecto se encuentra en desarrollo activo.

Estoy utilizando herramientas de inteligencia artificial (IA) como apoyo para desarrollar este reproductor.

---

## Descarga

Puedes descargar el instalador de Bubaudio en formato zip, el cual incluye un modulo de instalación <b>M</b>icro<b>S</b>oft <b>I</b>nstaller
- [Bubaudio 0.8.3 para Windows (x64)](https://github.com/devildrey33/Bubaudio/releases/download/v0.8.3/Bubaudio_0.8.3_x64_en-US.msi)

![Bubaudio1](docs/Bubaudio.png)

---

## Características

### Biblioteca musical

- Configuración de una o varias carpetas raíz, con selección de directorios al iniciar cuando aún no hay ninguna configurada.
- Panel de opciones para administrar las carpetas musicales y elegir la acción al iniciar.
- Temas oscuro y luminoso, seleccionables desde las opciones.
- Paneles de biblioteca y cola redimensionables arrastrando sus bordes; el ancho se guarda automáticamente.
- Consolidación automática de rutas anidadas: si una raíz contiene a otra, se conserva solo la raíz antecesora para evitar escaneos duplicados.
- Escaneo recursivo con panel central de progreso y recuento de artistas, álbumes y canciones encontrados.
- Indexación de artistas, álbumes y canciones, conservando la jerarquía de carpetas de la colección.
- Persistencia de la biblioteca en AppData.
- Soporte para bibliotecas almacenadas en NAS y recursos compartidos de red.

### Reproducción

- Cola de reproducción dinámica.
- Reordenación de canciones arrastrando una o varias canciones seleccionadas, también con shuffle activado.
- Guardado de listas personales desde la cola; aparecen en la carpeta «Listas guardadas» al principio de la biblioteca, se reproducen con doble clic y pueden añadirse a la cola o eliminarse desde el menú contextual.
- Historial de reproducción.
- Shuffle con orden mezclado persistente en la cola.
- Modos de repetición de canción, de cola y de repetición con shuffle.
- Generación de listas aleatorias de artistas, álbumes o 50 canciones, tanto desde el menú de la cola como al terminar la cola actual.
- Sugerencias de artistas y álbumes aleatorios; elegir una sugerencia reemplaza la cola y comienza la reproducción.
- Persistencia de shuffle y repetición en los ajustes.
- Restauración de la última cola, incluyendo su canción actual y el orden shuffle, con reproducción automática.
- Inicio opcional con un grupo aleatorio, un disco aleatorio o 50 canciones aleatorias.
- Navegación Next / Previous.
- El botón de canción anterior reinicia la canción actual si ya han pasado más de tres segundos.
- Control de volumen.
- Seek dentro de la canción.
- Opciones para cerrar Bubaudio y, con confirmación, programar el apagado de Windows.

### Interfaz

- Paneles de biblioteca, cola, controles y shaders con estilo oscuro coordinado.
- Árbol de biblioteca con iconos, carpetas plegadas por defecto y menús contextuales para añadir canciones a la cola.
- Menú de generación aleatoria en la cabecera de la cola.
- Selección múltiple de canciones con Ctrl y Shift; doble clic para reproducir y Suprimir para quitarlas de la cola.
- Indicadores visuales diferenciados para la selección y la canción que está sonando.
- Tooltip de canción a la izquierda y aviso independiente de listas aleatorias a la derecha.
- Doble clic en el fondo de la ventana para alternar pantalla completa.

### Visualizador

- Visualizador en tiempo real basado en Three.js.
- Datos FFT y Waveform procedentes de WebAudio.
- Cambio dinámico de shaders.
- Persistencia del shader seleccionado.
- Sistema extensible para nuevos visualizadores GLSL.

### Tecnologías

- Tauri
- Vite
- JavaScript ES2022+
- Three.js
- GLSL
- Web Audio API

---

## Estado actual

Implementado:

- [x] Ajustes persistentes
- [x] Configuración de varias carpetas raíz de música
- [x] Panel de opciones con configuración de inicio
- [x] Escaneo, progreso e indexación recursiva de la biblioteca
- [x] Guardado y carga de la biblioteca
- [x] PlaybackQueue
- [x] Sistema de historial
- [x] Shuffle y modos de repetición persistentes
- [x] Restauración y reproducción automática de la última cola
- [x] Generación inmediata y diferida de listas aleatorias
- [x] Reproducción local
- [x] Reproducción desde NAS
- [x] Paneles de biblioteca y cola
- [x] Visualizador GLSL
  - [x] Detectar agudos medios y graves
  - [x] Detectar bombo, caja, voz y charles
  - [x] Espectrograma
  - [x] Flux y centroid
  - [x] Detector de Bpm funcional en segundo plano
  - [x] Detector de eventos importantes en segundo plano
- [x] Selector de shaders
- [x] Modo carrusel para saltar al siguiente shader en 20 segundos, y checkbox en el panel de shaders para activar / desactivar el carrusel.
- [x] Busqueda en la librería
  - [x] Teclado en la librería : cursores y letras
- [x] Fijar paneles de la librería y lista de canciones
- [x] El volumen ahora se sube y baja con la rueda mientras estes en la visualizacion y en los controles.
- [x]  - controlar volumen con la rueda del raton, tambien con + y -, y mostrar el nivel de volumen discretamente en la visualización
- [x] Teclado general para todos los paneles y la ventana principal :
  - [x] F5, F6, F7, F8 generar listas, espacio play / pausa, F1 mostrar datos de la cancion actual
- [x] Ecualizador general
- [x] Drag & Drop desde el explorador al reproductor a una nueva cola 
- [x] Archivos Flac (con disco completo) + Cue con descripciones de pista funcionales, se crea una cancion virtual
- [x] Adaptar licencia para usar shaders de shadertoy y hacerlos reactivos
  - [x] Añadir campos al panel de los shaders : autor, url, licencia
- [x] Actualizaciones automáticas



En desarrollo (TODO) : 
###BUG
- [ ] Al hacer la lectura por partes los bpm tambien son variables en ciertos tramos de la cancion :/
- [ ] TOCAT ELS COLLONS PUTO BARBA, el AC-DC que em va pasar el barba esta en wav pero son MP3 i la deteccio d'events en segon pla flipa.

###PRIORIDAD ALTA pero necesito entrenamiento
- [ ] Visualizador de escenas complejas Threejs (Hasta que no termine el cursillo de TLS de Bruno simon mejor ni pensar en esto)
- [ ]  - Utilizar nueva API de THREE.js
- [ ]  - TSL (SUPER IMPORTANTE PARA ESCENAS MAS DETALLADAS)
- [ ]  - Opciones de depuración para cada shader (he pensado en un lector de fragments que sustituya las macros por uniforms si está en modo debug)
- [ ]  - Decidir fftSize, o añadir una opcion para modificar el fftSize 

###PRIORIDAD BAJA
- [ ] Metadatos ID3
- [ ] Carátulas
  - [ ] buscar caratulas en internet, hace tiempo habia algun servicio online gratis pero ni me acuerdo.
- [ ] Volver a revisar el tema visual claro
- [ ] Traduccion al catalan y al ingles
- [ ] Shader de hipnosapo con publicidad subliminal 3d que me ayudara a dominar el mundo. JAQUE MATE CABRONES


---

## Arquitectura

```text
Application
│
├── PlayerSettings
│
├── LibraryIndexer
│
├── Player
│   │
│   ├── PlaybackQueue
│   │
│   └── AudioAnalyzer
│
├── PlayerControls
│
└── Visualizer
```

---

## Formatos soportados

Actualmente Bubaudio detecta:

- MP3
- FLAC
- OGG
- OPUS
- WAV
- M4A
- AAC

---

## Capturas

![Bubaudio1](docs/Bubaudio1.png)
![lista](docs/Bubaudio2.png)
![controles](docs/Bubaudio3.png)
![base de datos](docs/Bubaudio4.png)

---

## Objetivo del proyecto

Bubaudio nace como un reproductor orientado a usuarios que mantienen grandes colecciones de música local y desean una experiencia rápida, ligera y altamente visual, sin depender de servicios de streaming.

---

## NOTAS para el desarrollador
### Para actualizar la versión del reproductor

Usa el script para sincronizar la versión de npm, Tauri y Cargo en un solo paso:

```powershell
npm.cmd run set-version -- 0.5.1
```

Sustituye `0.5.1` por la nueva versión semántica. El comando actualiza los manifiestos y los archivos de bloqueo.

### Publicar una versión y configurar actualizaciones

Las versiones se compilan y publican en GitHub Releases al subir una etiqueta `vX.Y.Z` que coincida con la versión del proyecto:

```powershell
git tag vX.Y.Z
git push origin vX.Y.Z
```

El workflow de GitHub Actions genera los instaladores y los artefactos firmados que consume el actualizador. La primera versión que incluya el actualizador debe instalarse manualmente; las siguientes podrán actualizarse desde la aplicación.

Antes de publicar, configura el secreto `TAURI_SIGNING_PRIVATE_KEY` en **Settings → Secrets and variables → Actions** del repositorio. Su valor debe ser el contenido del archivo privado `%USERPROFILE%\.tauri\bubaudio-updater.key`. La clave se generó sin contraseña, por lo que no hace falta configurar otro secreto. No añadas la clave privada al repositorio y conserva una copia de respaldo segura: sin ella no se podrán firmar futuras actualizaciones. La clave pública ya está incluida en la configuración de Tauri.

El actualizador comprueba versiones al iniciar y también desde **Opciones → Actualizaciones**. Antes de descargar, pide confirmación; al aceptar, verifica la firma, instala y reinicia la aplicación.

---

## Licencia

Este proyecto está distribuido bajo los términos de la Mozilla Public License 2.0 (MPL-2.0).

Consulta el archivo LICENSE para más información.

### Shaders

- Shaders propios: `src/shaders/core/`, MPL-2.0.
- Shaders de terceros (p. ej. ShaderToy): `src/shaders/third-party/`, con su licencia original (p. ej. CC BY-NC-SA 4.0), atribución y registro en `src/shaders/metadata/third-party/`.
- `THIRD_PARTY_LICENSES.md` y `docs/legal/SHADER_ATTRIBUTION.md` se generan automáticamente con `npm run generate:licenses`; no deben editarse a mano.
- Bubaudio no es comercial. Los shaders CC BY-NC-SA solo pueden reutilizarse en uso no comercial.
