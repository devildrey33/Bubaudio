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

    // Textura 1D (representada como (fftSize / 2)x1) con datos del espectro.
    #fftTexture;

    // Textura 1D con muestras de la forma de onda temporal.
    #waveformTexture;

    // Textura 2D con el historial del fft
    #fftHistoryTexture;

    // Contador incremental enviado al shader; no es una medida de tiempo.
    #frame = 0;

    // Índice en shaders.shaders del fragment shader seleccionado.
    #shaderIndex = 0;

    // Elementos usados para informar al usuario durante la recompilación GLSL.
    #compileOverlay;
    #compileName;

    // Evita ocultar el aviso hasta que el cambio de material se haya solicitado
    // y se haya completado el primer render del nuevo programa.
    #shaderCompilePending = false;
    #shaderCompileReady = false;
    #shaderChangeGeneration = 0;
    #compileOverlayFrame = null;


    #mouse = new THREE.Vector2(0.5, 0.5);
    #mousePrevious = new THREE.Vector2(0.5, 0.5);
    #mouseDelta = new THREE.Vector2();

//    #wheel = 0;

//    #mouseLeft = 0;
    #mouseMiddle = 0;
    #mouseRight = 0;

    #mouseButton4 = 0;
    #mouseButton5 = 0;    

    /**
     * Construye la escena, texturas, uniforms y material, e instala el listener
     * de redimensionamiento. El render loop se inicia por separado con start().
     *
     * @param {AudioAnalyzer} audio Analizador que alimentará el visualizador.
     */
    constructor(audio) {
        this.#audio = audio;
        this.#compileOverlay = document.getElementById("shader-compile-overlay");
        this.#compileName = document.getElementById("shader-compile-name");
        this.#createScene();
        this.#createTextures();
        this.#createUniforms();
        this.#createMaterial();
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

        // El renderer crea y posee este canvas; la clase lo expone mediante
        // canvas para que otras partes de la aplicación puedan consultarlo.
        document.body.appendChild(
            this.#renderer.domElement
        );
    }


    /**
     * Crea texturas de una fila con un canal rojo de 8 bits. Se reservan (fftSize / 2) 
     * texeles; en cada frame #animate copia las muestras disponibles, hasta
     * un máximo de (fftSize / 2).
     *
     * @private
     */
    #createTextures() {
        const Tam = this.#audio.fftSize * 0.5;

        // DataTexture conserva un buffer CPU que puede actualizarse sin crear
        // una textura nueva en cada frame.
        this.#waveformTexture = new THREE.DataTexture(new Uint8Array(Tam), Tam, 1, THREE.RedFormat);

        this.#waveformTexture.needsUpdate = true;

        this.#fftTexture = new THREE.DataTexture(new Uint8Array(Tam), Tam, 1, THREE.RedFormat);
        this.#fftTexture.needsUpdate = true;

        this.#fftHistoryTexture = new THREE.DataTexture(this.#audio.fftHistory, this.#audio.fftHistoryWidth, this.#audio.fftHistoryHeight, THREE.RedFormat);
        this.#fftHistoryTexture.needsUpdate = true;
        this.#fftHistoryTexture.minFilter = THREE.LinearFilter;
        this.#fftHistoryTexture.magFilter = THREE.LinearFilter;
        this.#fftHistoryTexture.wrapS = THREE.ClampToEdgeWrapping;
        this.#fftHistoryTexture.wrapT = THREE.RepeatWrapping;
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
            uFrame  : { value : 0 },
            uVolume : { value : 0 },

            uBass   : { value : 0 },
            uMid    : { value : 0 },
            uTreble : { value : 0 },

            uBassPeak   : { value : 0 },
            uMidPeak    : { value : 0 },
            uTreblePeak : { value : 0 },

            uBeat       : { value : 0 },
            uMidBeat    : { value : 0 },
            uTrebleBeat : { value : 0 },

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

            uFlux     : { value: 0.0 },
            uCentroid : { value: 0.0 },

            uBPM       : { value : 0 },
            uBeatPhase : { value : 0 },
            uBeatNumber : { value : 0 },
            uEvent     : { value : 0 },
            uEventScore : { value : 0 },
            uEventDuration : { value : 0 },
            uEventTime : { value : 0 },

            uWaveform : { value : this.#waveformTexture },
            uSpectrum : { value : this.#fftTexture },
            
            uFFTHistory         : { value : this.#fftHistoryTexture },
            uFFTHistoryOffset   : { value : 0 },

            uResolution         : { value : new THREE.Vector2(window.innerWidth, window.innerHeight) },

            // Mouse
            uMouse          : { value : new THREE.Vector2(0.5, 0.5) },
            // Movimiento del ratón desde el frame anterior
            uMouseDelta     : { value : new THREE.Vector2() },
            // Rueda del ratón acumulada
            uWheel          : { value : 0 },
            // Botones principales
            uMouseMiddle    : { value : 0 },
            uMouseRight     : { value : 0 },
            // Botones laterales
            uMouseButton4   : { value : 0 },
            uMouseButton5   : { value : 0 }            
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
        this.#material = new THREE.ShaderMaterial({
            uniforms        : this.#uniforms,
            vertexShader    : shaders.fullscreen,
            fragmentShader  : shaders.shaders[this.#shaderIndex].fragment
        });

        this.#mesh = new THREE.Mesh(this.#geometry, this.#material);
        this.#scene.add(this.#mesh);
    }


    /**
     * Registra el listener global que actualiza renderer y uniform de
     * resolución al cambiar el tamaño de la ventana.
     *
     * @private
     */
    #registerEvents() {
        window.addEventListener("resize", () => this.#onResize());
        window.addEventListener("mousemove", this.#onMouseMove);
//        window.addEventListener("wheel", this.#onWheel, { passive: true });

        window.addEventListener("mousedown", this.#onMouseDown);
        window.addEventListener("mouseup", this.#onMouseUp);
    }


    /**
     * Sincroniza las dimensiones de salida de Three.js y el uniform uResolution
     * con el tamaño CSS actual de la ventana.
     *
     * @private
     */
    #onResize() {
        this.#renderer.setSize(window.innerWidth, window.innerHeight);
        this.#uniforms.uResolution.value.set(window.innerWidth, window.innerHeight);
    }

    #onMouseMove = (event) => {
        const x = event.clientX / window.innerWidth;
        const y = 1.0 - (event.clientY / window.innerHeight);
        this.#mouse.set(x, y);
    };

    #onMouseDown = (event) => {
        switch (event.button) {
//            case 0: this.#mouseLeft    = 1; break;
            case 1: this.#mouseMiddle  = 1; break;
            case 2: this.#mouseRight   = 1; break;
            case 3: this.#mouseButton4 = 1; break;
            case 4: this.#mouseButton5 = 1; break;
        }
//        console.log("md " + event.button);
    };    

    #onMouseUp = (event) => {
        switch (event.button) {
//            case 0: this.#mouseLeft    = 0; break;
            case 1: this.#mouseMiddle  = 0; break;
            case 2: this.#mouseRight   = 0; break;
            case 3: this.#mouseButton4 = 0; break;
            case 4: this.#mouseButton5 = 0; break;
        }
  //      console.log("mu " + event.button);

    };    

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
     * buffer al contenido de las texturas, actualiza tiempo/frame/niveles y
     * dibuja la escena. Al final solicita el siguiente frame, manteniendo el
     * bucle activo.
     *
     * El timestamp recibido por requestAnimationFrame se convierte de
     * milisegundos a segundos para uTime; #frame avanza una unidad por dibujo.
     *
     * @param {number} time Timestamp de requestAnimationFrame en milisegundos.
     * @private
     */
    #animate(time) {

        // Delta del ratón desde el frame anterior
        this.#mouseDelta.subVectors(this.#mouse, this.#mousePrevious);
        this.#mousePrevious.copy(this.#mouse);

        // AudioAnalyzer reutiliza sus TypedArrays; se copian sus primeras (fftSize / 2)
        // muestras a buffers persistentes de DataTexture antes de subirlos a GPU.
        this.#audio.update();

        const Tam = this.#audio.fftSize * 0.5;

        this.#waveformTexture.image.data.set(this.#audio.waveform.subarray(0, Tam));
        this.#waveformTexture.needsUpdate = true;
        this.#fftTexture.image.data.set(this.#audio.spectrum.subarray(0, Tam));
        this.#fftTexture.needsUpdate = true;
        this.#fftHistoryTexture.needsUpdate = true;
        this.#uniforms.uFFTHistoryOffset.value = this.#audio.fftHistoryWriteRow / this.#audio.fftHistoryHeight;

        // Los uniforms escalares se actualizan en el mismo frame que las
        // texturas para que el shader lea una instantánea coherente del audio.
        this.#uniforms.uTime.value          = time * 0.001;
        this.#uniforms.uFrame.value         = this.#frame++;
        this.#uniforms.uBass.value          = this.#audio.bass;
        this.#uniforms.uMid.value           = this.#audio.mid;
        this.#uniforms.uTreble.value        = this.#audio.treble;
        this.#uniforms.uVolume.value        = this.#audio.volume;
        this.#uniforms.uBeat.value          = this.#audio.beat;
        this.#uniforms.uBassPeak.value      = this.#audio.bassPeak;
        this.#uniforms.uMidPeak.value       = this.#audio.midPeak;
        this.#uniforms.uTreblePeak.value    = this.#audio.treblePeak;        
        this.#uniforms.uMidBeat.value       = this.#audio.midBeat;
        this.#uniforms.uTrebleBeat.value    = this.#audio.trebleBeat;
        this.#uniforms.uKick.value          = this.#audio.kick;
        this.#uniforms.uSnare.value         = this.#audio.snare;
        this.#uniforms.uVoice.value         = this.#audio.voice;
        this.#uniforms.uHiHat.value         = this.#audio.hihat;
        this.#uniforms.uKickPeak.value      = this.#audio.kickPeak;
        this.#uniforms.uSnarePeak.value     = this.#audio.snarePeak;
        this.#uniforms.uVoicePeak.value     = this.#audio.voicePeak;
        this.#uniforms.uHiHatPeak.value     = this.#audio.hihatPeak;        
        this.#uniforms.uFlux.value          = this.#audio.flux;
        this.#uniforms.uCentroid.value      = this.#audio.centroid;
        this.#uniforms.uBPM.value           = this.#audio.bpm;
        this.#uniforms.uBeatPhase.value     = this.#audio.beatPhase;
        this.#uniforms.uBeatNumber.value    = this.#audio.beatNumber;
        this.#uniforms.uEvent.value         = this.#audio.eventPhase;
        this.#uniforms.uEventScore.value    = this.#audio.eventScore;
        this.#uniforms.uEventDuration.value = this.#audio.eventDuration;
        this.#uniforms.uEventTime.value     = this.#audio.eventTime;

        // Mouse
        this.#uniforms.uMouse.value.copy(this.#mouse);
        this.#uniforms.uMouseDelta.value.copy(this.#mouseDelta);
//        this.#uniforms.uWheel.value = this.#wheel;

//        this.#uniforms.uMouseLeft.value   = this.#mouseLeft;
        this.#uniforms.uMouseMiddle.value = this.#mouseMiddle;
        this.#uniforms.uMouseRight.value  = this.#mouseRight;

        this.#uniforms.uMouseButton4.value = this.#mouseButton4;
        this.#uniforms.uMouseButton5.value = this.#mouseButton5;

        // Renderizado
        this.#renderer.render(this.#scene, this.#camera);
        if (this.#shaderCompileReady) {
            this.#shaderCompileReady = false;
            this.#shaderCompilePending = false;
            this.#hideCompileOverlay();
        }
        requestAnimationFrame(this.#animate.bind(this));
    }


    /**
     * Selecciona un fragment shader del catálogo por índice. Los índices fuera
     * por debajo de cero o iguales/mayores al tamaño del catálogo se ignoran;
     * al cambiarlo se marca el material para que Three.js vuelva a compilar el
     * programa GLSL en el siguiente render.
     *
     * @param {number} index Índice del shader que se activará.
     */
    setShader(index = 0) {
        const shaderIndex = Number(index);

        if (
            !Number.isInteger(shaderIndex) ||
            shaderIndex < 0 ||
            shaderIndex >= shaders.shaders.length
        ) {
            return;
        }

        const shader = shaders.shaders[shaderIndex];
        const generation = ++this.#shaderChangeGeneration;

        this.#shaderIndex = shaderIndex;
        this.#shaderCompilePending = true;
        this.#shaderCompileReady = false;
        this.#showCompileOverlay(shader.name);

        // Dos frames dan al navegador tiempo de pintar el aviso antes de que
        // Three.js/WebGL entre en la compilación síncrona del shader.
        requestAnimationFrame(() => {
            requestAnimationFrame(() => {
                if (generation !== this.#shaderChangeGeneration) {
                    return;
                }

                this.#material.fragmentShader = shader.fragment;
                this.#material.needsUpdate = true;
                this.#shaderCompileReady = true;
                console.log("Shader:", shader.name);
            });
        });
    }


    /**
     * Muestra el aviso mientras Three.js prepara el nuevo programa GLSL.
     *
     * @private
     */
    #showCompileOverlay(name) {
        if (!this.#compileOverlay) {
            return;
        }

        if (this.#compileName) {
            this.#compileName.textContent = name;
        }
        this.#compileOverlay.hidden = false;
        this.#compileOverlay.classList.remove("shader-compile-visible");
        if (this.#compileOverlayFrame !== null) {
            cancelAnimationFrame(this.#compileOverlayFrame);
        }
        this.#compileOverlayFrame = requestAnimationFrame(() => {
            this.#compileOverlayFrame = null;
            if (this.#shaderCompilePending) {
                this.#compileOverlay.classList.add("shader-compile-visible");
            }
        });
    }


    /**
     * Oculta el aviso después del primer render del nuevo programa.
     *
     * @private
     */
    #hideCompileOverlay() {
        if (this.#compileOverlay) {
            if (this.#compileOverlayFrame !== null) {
                cancelAnimationFrame(this.#compileOverlayFrame);
                this.#compileOverlayFrame = null;
            }
            this.#compileOverlay.classList.remove("shader-compile-visible");
            this.#compileOverlay.hidden = true;
        }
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