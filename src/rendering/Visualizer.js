/*
 * BubAudio
 * Copyright (c) 2026 devildrey33
 *
 * This Source Code Form is subject to the terms of the
 * Mozilla Public License, v. 2.0.
 *
 * If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/
 */

import * as THREE from "three";
import shaders from "../shaders";

/**
 * Renderiza un shader GLSL a pantalla completa y le proporciona muestras y
 * niveles del AudioAnalyzer. Three.js administra la escena WebGL; el bucle de
 * animación actualiza las texturas/uniforms y vuelve a dibujar cada frame.
 */
export default class Visualizer {

    // AudioAnalyzer asociado: proporciona los datos de audio en cada frame.
    #audio;
    #compileShaderPanel;

    // Escena con el quad de pantalla completa.
    #scene;

    // Cámara ortográfica que encuadra el quad de -1 a 1.
    #camera;

    // Renderer cuyo canvas se inserta en document.body.
    #renderer;

    // Valores compartidos con el shader actualmente seleccionado.
    #uniforms;

    // Plano de 2x2 unidades que cubre todo el encuadre ortográfico.
    #geometry;

    // Material que combina los uniforms con los shaders de vértices y fragmentos.
    #material;

    // Malla de pantalla completa añadida a la escena.
    #mesh;

    // Textura 1D (representada como (fftSize / 2)x1) con dos canales de 8 bits:
    // R con muestras de la forma de onda temporal y G con datos del espectro.
    #audioTexture;

    // Índice en shaders.shaders del fragment shader seleccionado.
    #shaderIndex = 0;
    #activeShaderIndex = 0;
    #shaderChangeGeneration = 0;
    #shaderCompilePending = false;
    #shaderReady = false;

    // Fracción de la resolución nativa aplicada al renderer (0.1–1). Se
    // inicializa desde la preferencia guardada y se reaplica en cada resize.
    #quality = Visualizer.QUALITY;

    // Factor de resolución interna por defecto. 1 = nativo; 0.75 = 56% de los píxeles.
    static QUALITY = 0.75;

    // Acumuladores de medición de rendimiento por fase del frame. Se volcan
    // como medias una vez por segundo desde #animate.
    #perfAudio   = 0;
    #perfData    = 0;
    #perfRender  = 0;
    #perfFrames  = 0;
    #perfLastLog = 0;

    /**
     * Construye la escena, texturas, uniforms y material, e instala el listener
     * de redimensionamiento. El render loop se inicia por separado con start().
     *
     * @param {AudioAnalyzer} audio Analizador que alimentará el visualizador.
     * @param {CompileShaderPanel} compileShaderPanel Aviso de compilación.
     * @param {number} initialShaderIndex Índice del shader inicial.
     * @param {number} [initialQuality] Fracción de la resolución nativa (0.1–1);
     *        un valor no numérico se sustituye por Visualizer.QUALITY.
     */
    constructor(audio, compileShaderPanel, initialShaderIndex = 0, initialQuality = Visualizer.QUALITY) {
        this.#audio = audio;
        this.#compileShaderPanel = compileShaderPanel;
        const shaderIndex = Number(initialShaderIndex);
        this.#shaderIndex =
            Number.isInteger(shaderIndex) &&
            shaderIndex >= 0 &&
            shaderIndex < shaders.shaders.length
                ? shaderIndex
                : 0;
        this.#activeShaderIndex = this.#shaderIndex;
        const quality = Number(initialQuality);
        this.#quality =
            Number.isFinite(quality)
                ? Math.max(0.1, Math.min(1, quality))
                : Visualizer.QUALITY;
        this.#createScene();
        this.#createTextures();
        this.#createUniforms();
        this.#createMaterial();
        this.#shaderReady = true;
        this.#registerEvents();
    }


    /**
     * Crea la escena, la cámara ortográfica y el renderer WebGL, y agrega el
     * canvas al documento. Las coordenadas de la cámara y el tamaño del plano
     * permiten dibujar un único quad sobre toda la ventana.
     *
     * @private
     */
    #createScene() {

        this.#scene = new THREE.Scene();
        this.#camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
        this.#renderer = new THREE.WebGLRenderer({ antialias : true });
        this.#renderer.setSize(window.innerWidth, window.innerHeight);
        this.#applyPixelRatio();

        // El renderer crea y posee este canvas; la clase lo expone mediante
        // canvas para que otras partes de la aplicación puedan consultarlo.
        document.body.appendChild(this.#renderer.domElement);
    }


    /**
     * Crea una textura de una fila con dos canales de 8 bits: R para la forma
     * de onda temporal y G para el espectro. Se reservan (fftSize / 2) texeles;
     * en cada frame #animate copia las muestras disponibles, hasta un máximo
     * de (fftSize / 2), intercaladas por par.
     *
     * @private
     */
    #createTextures() {
        const Tam = this.#audio.fftSize * 0.5;

        // DataTexture conserva un buffer CPU que puede actualizarse sin crear
        // una textura nueva en cada frame. El formato RG intercala los canales:
        // data[2i] = waveform[i] y data[2i+1] = spectrum[i].
        this.#audioTexture = new THREE.DataTexture(new Uint8Array(Tam * 2), Tam, 1, THREE.RGFormat);

        this.#audioTexture.needsUpdate = true;
    }


    /**
     * Inicializa los uniforms consumidos por los shaders del proyecto. Los
     * valores escalares parten de cero; las texturas y la resolución se
     * comparten como objetos de Three.js y se actualizan durante el render.
     *
     * @private
     */
    #createUniforms() {

        this.#uniforms = {
            uTime   : { value : 0 },
            uVolume : { value : 0 },

            // Bandas musicales específicas
            uKick  : { value : 0 },
            uSnare : { value : 0 },
            uVoice : { value : 0 },
            uHiHat : { value : 0 },

            // Transitorios / picos
            uKickPeak  : { value : 0 },
            uSnarePeak : { value : 0 },
            uVoicePeak : { value : 0 },
            uHiHatPeak : { value : 0 },

            uEvent     : { value : 0 },
            uEventScore : { value : 0 },
            uEventDuration : { value : 0 },
            uEventTime : { value : 0 },

            // Canal R = forma de onda, canal G = espectro
            uAudio : { value : this.#audioTexture },

            uResolution         : { value : new THREE.Vector2(window.innerWidth, window.innerHeight) }
        };
    }


    /**
     * Crea el plano de pantalla completa, el ShaderMaterial y la malla que se
     * renderizará. El vertex shader es común a los shaders del catálogo; el
     * fragment shader inicial corresponde al índice 0.
     *
     * @private
     */
    #createMaterial() {
        this.#geometry = new THREE.PlaneGeometry(2, 2);
        this.#material = this.#createShaderMaterial(
            shaders.shaders[this.#shaderIndex].fragment
        );

        this.#mesh = new THREE.Mesh(this.#geometry, this.#material);
        this.#scene.add(this.#mesh);
    }

    #createShaderMaterial(fragmentShader) {
        return new THREE.ShaderMaterial({
            uniforms        : this.#uniforms,
            vertexShader    : shaders.fullscreen,
            fragmentShader
        });
    }


    /**
     * Registra el listener global que actualiza renderer y uniform de
     * resolución al cambiar el tamaño de la ventana.
     *
     * @private
     */
    #registerEvents() {
        window.addEventListener("resize", () => this.#onResize());
    }


    /**
     * Sincroniza las dimensiones de salida de Three.js y el uniform uResolution
     * con el tamaño CSS actual de la ventana.
     *
     * @private
     */
    #onResize() {
        this.#renderer.setSize(window.innerWidth, window.innerHeight);
        this.#applyPixelRatio();

        this.#uniforms.uResolution.value.set(window.innerWidth, window.innerHeight);
    }


    /**
     * Aplica el pixel ratio interno del renderer: devicePixelRatio limitado
     * a 1 multiplicado por la calidad actual de la instancia. Se llama al
     * crear la escena, en cada redimensionado y al cambiar quality.
     *
     * @private
     */
    #applyPixelRatio() {
        this.#renderer.setPixelRatio(
            Math.min(window.devicePixelRatio, 1) * this.#quality
        );
    }

/*    #onWheel = (event) => {
      this.#wheel += Math.sign(-event.deltaY) * 0.1;
    };*/
    

    /**
     * Solicita el primer frame del bucle de renderizado. Cada llamada adicional
     * a start() inicia otro bucle independiente; este método no comprueba si ya
     * hay uno activo ni ofrece una operación de parada.
     */
    start() {
        requestAnimationFrame(
            this.#animate.bind(this)
        );
    }


    /**
     * Actualiza una muestra del AudioAnalyzer, copia hasta (fftSize / 2) bytes de cada
     * buffer al contenido de las texturas, actualiza tiempo/niveles y
     * dibuja la escena. Al final solicita el siguiente frame, manteniendo el
     * bucle activo.
     *
     * El timestamp recibido por requestAnimationFrame se convierte de
     * milisegundos a segundos para uTime.
     *
     * @param {number} time Timestamp de requestAnimationFrame en milisegundos.
     * @private
     */
    #animate(time) {

        // ---- Medición de tiempos por fase (se volca como medias cada segundo) ----
        const t0 = performance.now();

        // AudioAnalyzer reutiliza sus TypedArrays; se copian sus primeras (fftSize / 2)
        // muestras al buffer persistente de la textura antes de subirlo a GPU.
        this.#audio.update();

        const t1 = performance.now();

        const Tam       = this.#audio.fftSize * 0.5;
        const data      = this.#audioTexture.image.data;
        const wave      = this.#audio.waveform;
        const spectrum  = this.#audio.spectrum;

        // Intercalado por par: R = waveform[i], G = spectrum[i].
        for (let i = 0; i < Tam; i++) {
            data[2 * i]     = wave[i];
            data[2 * i + 1] = spectrum[i];
        }

        this.#audioTexture.needsUpdate = true;

        // Los uniforms escalares se actualizan en el mismo frame que las
        // texturas para que el shader lea una instantánea coherente del audio.
        this.#uniforms.uTime.value          = time * 0.001;
        this.#uniforms.uVolume.value        = this.#audio.volume;
        this.#uniforms.uKick.value          = this.#audio.kick;
        this.#uniforms.uSnare.value         = this.#audio.snare;
        this.#uniforms.uVoice.value         = this.#audio.voice;
        this.#uniforms.uHiHat.value         = this.#audio.hihat;
        this.#uniforms.uKickPeak.value      = this.#audio.kickPeak;
        this.#uniforms.uSnarePeak.value     = this.#audio.snarePeak;
        this.#uniforms.uVoicePeak.value     = this.#audio.voicePeak;
        this.#uniforms.uHiHatPeak.value     = this.#audio.hihatPeak;        
        this.#uniforms.uEvent.value         = this.#audio.eventPhase;
        this.#uniforms.uEventScore.value    = this.#audio.eventScore;
        this.#uniforms.uEventDuration.value = this.#audio.eventDuration;
        this.#uniforms.uEventTime.value     = this.#audio.eventTime;

        const t2 = performance.now();

        // Renderizado
        if (this.#shaderReady) {
            this.#renderer.render(this.#scene, this.#camera);
        }

        const t3 = performance.now();

        // Acumulamos y volcamos medias una vez por segundo para no inundar
        // la consola. Nota: render() mide la llamada CPU; el trabajo real de
        // la GPU se refleja indirectamente en el fps.
        this.#perfAudio  += t1 - t0;
        this.#perfData   += t2 - t1;
        this.#perfRender += t3 - t2;
        this.#perfFrames++;

        if (t3 - this.#perfLastLog >= 1000) {
            const fps = this.#perfFrames / ((t3 - this.#perfLastLog) * 0.001);
            console.log(
                `[perf] fps=${fps.toFixed(1)} ` +
                `audio=${(this.#perfAudio / this.#perfFrames).toFixed(3)}ms ` +
                `datos=${(this.#perfData / this.#perfFrames).toFixed(3)}ms ` +
                `render=${(this.#perfRender / this.#perfFrames).toFixed(3)}ms ` +
                `totalCPU=${((this.#perfAudio + this.#perfData + this.#perfRender) / this.#perfFrames).toFixed(3)}ms`
            );
            this.#perfLastLog = t3;
            this.#perfAudio  = 0;
            this.#perfData   = 0;
            this.#perfRender = 0;
            this.#perfFrames = 0;
        }

        requestAnimationFrame(this.#animate.bind(this));
    }


    /**
     * Selecciona un fragment shader del catálogo por índice y precompila un
     * material nuevo sin interrumpir el shader que se está mostrando.
     *
     * @param {number} index Índice del shader que se activará.
     */
    setShader(index = 0) {
        const shaderIndex = Number(index);

        if (!Number.isInteger(shaderIndex) || shaderIndex < 0 || shaderIndex >= shaders.shaders.length) {
            return;
        }

        this.#shaderIndex = shaderIndex;
        this.#shaderCompilePending = true;

        const generation = ++this.#shaderChangeGeneration;
        const shader = shaders.shaders[shaderIndex];
        const material = this.#createShaderMaterial(shader.fragment);
        const compileScene = new THREE.Scene();
        compileScene.add(new THREE.Mesh(this.#geometry, material));

        this.#compileShaderPanel.show(shader.name);
        this.#compileShader(material, compileScene, shaderIndex, generation);
    }


    async #compileShader(material, scene, shaderIndex, generation) {
        try {
            await this.#renderer.compileAsync(scene, this.#camera);
        } 
        catch (error) {
            material.dispose();
            if (generation === this.#shaderChangeGeneration) {
                this.#shaderCompilePending = false;
                this.#shaderIndex = this.#activeShaderIndex;
                this.#compileShaderPanel.hide();
                console.error(`No se pudo compilar el shader "${shaders.shaders[shaderIndex].name}".`, error);
            }
            return;
        }

        if (generation !== this.#shaderChangeGeneration) {
            material.dispose();
            return;
        }

        const previousMaterial = this.#material;
        this.#material = material;
        this.#mesh.material = material;
        this.#activeShaderIndex = shaderIndex;
        this.#shaderIndex = shaderIndex;
        this.#shaderCompilePending = false;
        this.#shaderReady = true;
        previousMaterial.dispose();
        this.#compileShaderPanel.hide();
        console.log("Shader:", shaders.shaders[shaderIndex].name);
    }


    /**
     * Activa el shader que sigue en el catálogo, volviendo al primero después
     * del último.
     */
    nextShader() {
        let index = this.#shaderIndex + 1;
        if (index >= shaders.shaders.length) {
            index = 0;
        }
        this.setShader(index);
    }


    /**
     * Activa el shader anterior en el catálogo, pasando al último desde el
     * primero.
     */
    previousShader() {
        let index = this.#shaderIndex - 1;
        if (index < 0) {
            index = shaders.shaders.length - 1;
        }
        this.setShader(index);
    }


    /**
     * Nombre descriptivo asociado al shader seleccionado.
     */
    get shaderName() {
        return shaders.shaders[this.#shaderIndex].name;
    }


    /**
     * Posición del shader seleccionado dentro de shaders.shaders.
     */
    get shaderIndex() {
        return this.#shaderIndex;
    }

    /** Fracción de la resolución nativa aplicada al renderer (0.1–1). */
    get quality() {
        return this.#quality;
    }

    /**
     * Cambia la resolución interna del renderer y la reaplica de inmediato.
     * Los valores fuera del rango se limitan a él; los no numéricos se ignoran.
     */
    set quality(value) {
        const q = Number(value);
        if (!Number.isFinite(q)) {
            return;
        }
        this.#quality = Math.max(0.1, Math.min(1, q));
        this.#applyPixelRatio();
    }


    /**
     * Devuelve el objeto mutable de uniforms de Three.js. Puede utilizarse
     * para inspeccionar o ajustar valores, pero los valores ligados al audio y
     * la resolución se sobrescriben durante #animate o #onResize.
     */
    get uniforms() {
        return this.#uniforms;
    }


    /**
     * Canvas HTML creado por WebGLRenderer e insertado en document.body.
     */
    get canvas() {
        return this.#renderer.domElement;
    }
}