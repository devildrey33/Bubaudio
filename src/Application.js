import shaderData from "./shaders";

import { getCurrentWindow, LogicalPosition, LogicalSize } from "@tauri-apps/api/window";

import AudioAnalyzer            from "./audio/AudioAnalyzer.js";
import Visualizer               from "./rendering/Visualizer.js";

import ControlsPanel            from "./ui/ControlsPanel.js";
import ShaderSelectorPanel      from "./ui/ShaderSelectorPanel.js";
import CompileShaderPanel       from "./ui/CompileShaderPanel.js";
import QueuePanel               from "./ui/QueuePanel2.js";
import LibraryPanel             from "./ui/LibraryPanel.js";
import AudioDebugPanel          from "./ui/AudioDebugPanel.js";
import NowPlayingTooltip        from "./ui/NowPlayingTooltip.js";
import RandomListTooltip        from "./ui/RandomListTooltip.js";
import VolumePanel              from "./ui/VolumePanel.js";
import LibraryScanProgressPanel from "./ui/LibraryScanProgressPanel.js";
import OptionsPanel             from "./ui/OptionsPanel.js";
import EqualizerPanel           from "./ui/EqualizerPanel.js";
import PanelResizeController    from "./ui/PanelResizeController.js";
import PanelPinController       from "./ui/PanelPinController.js";
import WindowActivityIndicators from "./ui/WindowActivityIndicators.js";

import PlayerSettings           from "./settings/PlayerSettings.js";
import UpdateManager            from "./updates/UpdateManager.js";

import LibraryIndexer           from "./libraryindexer/LibraryIndexer.js";

import Player                   from "./playlist/Player.js";
import PlaylistStore            from "./playlist/PlaylistStore.js";
import ExternalDropHandler      from "./filetransfer/ExternalDropHandler.js";


/**
 * Compara dos listas de raíces de música sin distinguir mayúsculas ni tipos
 * de separador. Mantiene significativo el orden de las rutas y elimina
 * separadores finales para que variaciones de formato no fuercen otro escaneo.
 *
 * @param {string[]} first Primera lista de rutas.
 * @param {string[]} second Segunda lista de rutas.
 * @returns {boolean} true si ambas listas normalizadas coinciden en orden.
 */
function sameMusicPaths(first, second) {
    const normalize = path => String(path)
        .replace(/[\\/]/g, "\\")
        .replace(/\\+$/, "")
        .toLowerCase();
    const normalizedFirst = first.map(normalize);
    const normalizedSecond = second.map(normalize);

    return normalizedFirst.length === normalizedSecond.length &&
        normalizedFirst.every((path, index) =>
            path === normalizedSecond[index]
        );
}

/**
 * Normaliza una ruta de pista para poder relacionarla con la biblioteca aunque
 * difieran las mayúsculas o el tipo de separador. No comprueba la existencia
 * del archivo ni modifica la ruta original.
 *
 * @param {string} path Ruta de una pista.
 * @returns {string} Ruta normalizada para usar como clave.
 */
function normalizeTrackPath(path) {
    const rawPath = String(path)
        .replace(/[\\/]/g, "\\")
    const uncPrefix = rawPath.startsWith("\\\\");
    const normalized = rawPath.replace(/\\+/g, "\\");
    return `${uncPrefix ? "\\" : ""}${normalized}`
        .replace(/\\+$/, "")
        .toLowerCase();
}


/**
 * Punto de composición de la aplicación. Carga preferencias e índice musical,
 * crea los servicios de audio y reproducción, conecta sus eventos con la
 * interfaz y aplica la acción configurada para el inicio.
 */
export default class Application {

    // Encadena las solicitudes de pantalla completa para que lecturas y cambios
    // rápidos no se ejecuten concurrentemente.
    #fullscreenToggleQueue = Promise.resolve();

    // Temporizador del guardado diferido del estado de la ventana.
    #windowStateSaveTimer = null;

    // Permite activar o desactivar el panel de diagnóstico de audio.
    #debugMode = true;
    #updateManager = new UpdateManager();

    /**
     * Inicializa las referencias. Los servicios y paneles se crean más tarde
     * en initialize(), siguiendo el orden requerido por sus dependencias.
     */
    constructor() {
        this.settings                   = null;
        this.library                    = null;
        this.playlistStore              = null;

        this.audio                      = null;
        this.player                     = null;
        this.panelQueue                 = null;
        this.panelLibrary               = null;
        this.panelControls              = null;
        this.shaderSelectorPanel        = null;
        this.compileShaderPanel         = null;
        this.debugPanel                 = null;
        this.renderer                   = null;
        this.nowPlayingTooltip          = null;
        this.randomListTooltip          = null;
        this.volumePanel                = null;
        this.libraryScanProgressPanel   = null;
        this.optionsPanel               = null;
        this.equalizerPanel             = null;
        this.libraryPanelResizer        = null;
        this.queuePanelResizer          = null;
        this.libraryPinController       = null;
        this.queuePinController         = null;
        this.windowActivityIndicators   = null;
        this.dropHandler                = null;
    }


    /**
     * Arranca la aplicación en fases:
     * 1. Carga ajustes y restaura la posición y el tamaño de la ventana
     *    principal (la primera operación, antes de pintar nada).
     * 2. Crea los controladores de tamaño y prepara la biblioteca.
     * 3. Carga o escanea la biblioteca, solicitando raíces si aún no existen.
     * 4. Crea audio, reproductor y visualizador.
     * 5. Construye los paneles y enlaza eventos de UI/reproducción.
     * 6. Restaura la cola o ejecuta el modo de inicio elegido.
     *
     * Los errores de carga de listas guardadas se notifican sin impedir el
     * resto de la inicialización; los demás errores no capturados se propagan.
     *
     * @returns {Promise<void>}
     */
    async initialize() {

        //======================================================================
        // Configuración
        //======================================================================

        this.settings = new PlayerSettings();

        // load() aplica valores por defecto/migraciones; es síncrono y rápido.
        this.settings.load();

        // El tamaño/posición de la ventana principal es la primera operación
        // de la inicialización: se hace antes de pintar nada ni de cargar la
        // biblioteca, para que la ventana ya tenga su tamaño real cuando el
        // árbol de la biblioteca se renderiza.
        await this.#restoreWindowState();

        this.#setupWindowPersistence();

        // El tema se refleja en el documento después de restaurar la ventana.
        document.documentElement.dataset.theme = this.settings.theme;
        this.windowActivityIndicators = new WindowActivityIndicators();
        //        this.settings.reset();

        this.libraryPanelResizer = new PanelResizeController({
            panelId: "library-panel",
            handleId: "library-resize-handle",
            settings: this.settings,
            settingName: "libraryPanelWidth",
            cssVariable: "--library-panel-width",
            anchor: "right",
            minWidth: 250,
            maxWidth: 600
        });
        this.queuePanelResizer = new PanelResizeController({
            panelId: "queue-panel",
            handleId: "queue-resize-handle",
            settings: this.settings,
            settingName: "queuePanelWidth",
            cssVariable: "--queue-panel-width",
            anchor: "left",
            minWidth: 280,
            maxWidth: 650
        });

        // El botón de fijar del encabezado mantiene el panel visible sin
        // necesidad de mantener el ratón sobre su área de activación. El
        // estado se restaura desde los ajustes y se persiste en cada cambio.
        this.libraryPinController = new PanelPinController({
            panelId: "library-panel",
            buttonId: "library-pin-button",
            label: "biblioteca",
            pinned: this.settings.libraryPanelPinned,
            onChange: pinned => { this.settings.libraryPanelPinned = pinned; }
        });
        this.queuePinController = new PanelPinController({
            panelId: "queue-panel",
            buttonId: "queue-pin-button",
            label: "cola",
            pinned: this.settings.queuePanelPinned,
            onChange: pinned => { this.settings.queuePanelPinned = pinned; }
        });

        this.library = new LibraryIndexer();
        this.playlistStore = new PlaylistStore();
        // Un archivo de listas dañado no bloquea la biblioteca ni el reproductor.
        try {
            await this.playlistStore.load();
        }
        catch (error) {
            console.error("No se pudieron cargar las listas guardadas", error);
            window.alert(`No se pudieron cargar las listas guardadas: ${String(error)}`);
        }

        this.libraryScanProgressPanel = new LibraryScanProgressPanel(this.library);
        this.optionsPanel = new OptionsPanel(
            this.settings,
            async () => {
                // El callback usado al cambiar las raíces vuelve a indexar y
                // refresca la vista cuando termina el escaneo.
                await this.library.scan(this.settings.musicPaths);
                this.panelLibrary?.render();
            },
            async (path) => {
                // Re-escanea solo la raíz indicada para detectar canciones nuevas.
                const result = await this.library.rescanRoot(path);
                this.panelLibrary?.render();
                return result;
            },
            () => this.#updateManager.checkForUpdates(),
            () => this.audio?.setEventDetectionOptions(
                this.settings.eventDetectionOptions
            ),
            () => {
                // El visualizador se crea después del panel al iniciar; el
                // guard evita aplicar la calidad antes de que exista.
                if (this.renderer) {
                    this.renderer.quality = this.settings.visualizerQuality;
                }
            }
        );

        if (this.settings.musicPaths.length === 0) {
            // Sin una raíz configurada, la selección inicial es necesaria para
            // tener una biblioteca que el reproductor pueda consultar.
            await this.optionsPanel.open({ required: true });
        }
        else {
            await this.#loadOrScanLibrary();
        }


        //======================================================================
        // Audio
        //======================================================================

        this.audio = new AudioAnalyzer();
        this.audio.setEventDetectionOptions(
            this.settings.eventDetectionOptions
        );

        // Equalizador persistente: aplica las bandas y la activación guardadas.
        this.audio.setEqualizerBands(this.settings.equalizerBands);
        this.audio.setEqualizerEnabled(this.settings.equalizerEnabled);
        this.equalizerPanel = new EqualizerPanel(this.audio, this.settings);

        if (this.#debugMode) {
            this.debugPanel = new AudioDebugPanel(this.audio);
        }

        this.player = new Player(this.audio, this.panelQueue);
        this.player.setShuffle(this.settings.shuffle);
        this.player.setRepeatMode(
            this.settings.repeat ? "queue" : "none"
        );

        this.compileShaderPanel = new CompileShaderPanel();
        this.renderer = new Visualizer(
            this.audio,
            this.compileShaderPanel,
            this.settings.shaderIndex,
            this.settings.visualizerQuality
        );
        // El doble clic alterna pantalla completa solo si no ocurrió sobre un
        // control o elemento interactivo de la interfaz.
        document.addEventListener("dblclick", (event) => {
            const target = event.target;

            if (
                target instanceof Element &&
                target.closest(
                    "button, input, select, textarea, a, summary, " +
                    ".queue-item, .library-row, [role='button'], [role='menuitem']"
                )
            ) {
                return;
            }

            this.#toggleFullscreen();
        });
        this.renderer.start();

        //======================================================================
        // UI
        //======================================================================

        this.panelControls = new ControlsPanel(
            this.player,
//            this.player.queue,
            this.settings,
            this.library,
            () => this.optionsPanel.open(),
            () => this.equalizerPanel.open()
        );

        this.shaderSelectorPanel = new ShaderSelectorPanel(
            this.renderer,
            this.settings
        );

        this.panelQueue = new QueuePanel(this.player, this.library, {
            onSavePlaylist: name => this.#saveCurrentPlaylist(name),
            onShowInLibrary: track => this.panelLibrary?.revealTrack(track)
        });
        // Los cambios de cola/mezcla refrescan el panel y guardan una
        // instantánea para poder recuperar la sesión en el próximo inicio.
        this.player.addEventListener("queuechanged", () => {
            this.panelQueue.setQueue(this.player.queue);

            if (this.player.queue.currentQueueId !== null) {
                this.panelQueue.setCurrentTrack(
                    this.player.queue.currentQueueId
                );
            }

            this.#persistLastQueue();
        });

        this.player.addEventListener("shufflechange", () => {
            this.panelQueue.setQueue(this.player.queue);

            if (this.player.queue.currentQueueId !== null) {
                this.panelQueue.setCurrentTrack(
                    this.player.queue.currentQueueId
                );
            }

            this.#persistLastQueue();
        });

        this.panelLibrary = new LibraryPanel(
            this.library,
            this.player,
            this.panelQueue,
            this.playlistStore
        );

        // Arrastrar y soltar de archivos/directorios externos: verifica las
        // raíces de la biblioteca, las añade cuando faltan y reproduce los
        // elementos soltados en una nueva lista.
        this.dropHandler = new ExternalDropHandler({
            settings: this.settings,
            library: this.library,
            player: this.player,
            onLibraryChanged: () => this.panelLibrary?.render()
        });
        await this.dropHandler.init();

        this.nowPlayingTooltip = new NowPlayingTooltip();
        this.randomListTooltip = new RandomListTooltip();
        this.volumePanel = new VolumePanel({
            player: this.player,
            settings: this.settings
        });


        //======================================================================
        // Eventos de depuración
        //======================================================================

        this.#setupDebugEvents();

        this.player.addEventListener("trackchanged", (event) => {
            this.nowPlayingTooltip.show(
                event.detail.track
            );

            this.panelQueue.setCurrentTrack(
                event.detail.item.queueId
            );

            this.#persistLastQueue();
        });        

        this.player.addEventListener("randomlistgenerated", (event) => {
            this.randomListTooltip.show(
                event.detail.label,
                event.detail.count
            );
        });

        this.#setupKeyboardShortcuts();

        await this.#startConfiguredPlayback();

        console.log("Application inicializada");
        this.#updateManager.checkForUpdates().catch(error => {
            console.error("No se pudieron comprobar las actualizaciones", error);
        });
    }

    /**
     * Registra atajos de teclado globales que actúan sobre el reproductor:
     * espacio alterna play/pausa, "+" sube el volumen y "-" lo baja;
     * F1 muestra el panel "Ahora reproduciendo"; F5–F8 generan listas
     * (grupo aleatorio, disco aleatorio, 50 pistas aleatorias y favoritos).
     * Se ignoran cuando el foco está en un campo de texto o editable.
     *
     * @private
     */
    #setupKeyboardShortcuts() {
        document.addEventListener("keydown", event => {
            const target = event.target;
            // Si es un textbox o parecido con su propio foco del teclado salgo de la función.
            if (target instanceof Element && (target.closest("input, textarea, select, [contenteditable='true']") || target.isContentEditable)){
                return;
            }

            if (event.code === "F1") {
                event.preventDefault();
                // Muestra el tooltip como hace al empezar cada canción (con auto-ocultado).
                this.nowPlayingTooltip?.show(this.player?.currentTrack);
                return;
            }

            const generateByCode = {
                F5: "artist",
                F6: "album",
                F7: "tracks50",
                F8: "favorites"
            };
            const generateKind = generateByCode[event.code];
            if (generateKind) {
                event.preventDefault();
                // La generación reemplaza la cola actual con la nueva lista.
                this.panelQueue?.generateRandomList(generateKind);
                return;
            }

            if (event.code === "Space") {
                event.preventDefault();
                this.player?.togglePlayPause();
                return;
            }

            if (event.key === "+" || event.key === "=") {
                this.#adjustVolume(0.05);
                return;
            }

            if (event.key === "-" || event.key === "_") {
                this.#adjustVolume(-0.05);
            }
        });
    }

    /**
     * Ajusta el volumen en pasos, lo aplica al reproductor, persiste la
     * preferencia y muestra el panel de volumen con el valor final.
     *
     * @param {number} delta Cambio de volumen (positivo sube, negativo baja).
     * @private
     */
    #adjustVolume(delta) {
        if (!this.player) {
            return;
        }

        const current = this.player.volume;
        const next = Math.max(0, Math.min(1, current + delta));
        if (next === current) {
            return;
        }

        this.player.setVolume(next);
        this.settings.volume = next;

        const volumeBar = document.getElementById("volume-bar");
        if (volumeBar) {
            volumeBar.value = Math.round(next * 100);
        }

        this.volumePanel?.show(next);
    }

    /**
     * Intenta cargar el índice persistido y compara sus raíces con las
     * configuradas. Si falta, está dañado o corresponde a otras rutas, escanea
     * la biblioteca actual y registra el resultado. Un error de carga se
     * informa en consola y se trata como índice que debe reconstruirse; los
     * errores del nuevo escaneo se propagan.
     *
     * @returns {Promise<void>}
     * @private
     */
    async #loadOrScanLibrary() {
        let libraryIsCurrent = false;
        try {
            await this.library.load();

            libraryIsCurrent = sameMusicPaths(
                this.library.musicPaths,
                this.settings.musicPaths
            );
        }
        catch (error) {
            console.warn("No se pudo cargar el índice de música", error);
        }

        if (!libraryIsCurrent) {
            console.log("Escaneando biblioteca...");
            await this.library.scan(this.settings.musicPaths);

            console.log(
                `Biblioteca escaneada (${this.library.artistCount} artistas, ${this.library.albumCount} álbumes, ${this.library.trackCount} canciones)`
            );
        }
        else {
            console.log(
                `Biblioteca cargada (${this.library.artistCount} artistas, ${this.library.albumCount} álbumes, ${this.library.trackCount} canciones)`
            );
        }
    }

    /**
     * Guarda rutas e identidades estables de pista. currentIndex y shuffleOrder
     * se expresan como índices de queue.items para regenerar los queueId.
     *
     * Si la cola está vacía, elimina la instantánea persistida.
     *
     * @private
     */
    #persistLastQueue() {
        const queue = this.player.queue;
        if (queue.items.length === 0) {
            this.settings.lastQueue = null;
            return;
        }

        const itemIndex = new Map(
            queue.items.map((item, index) => [item.queueId, index])
        );
        const currentIndex = itemIndex.get(queue.currentQueueId);
        const shuffleOrder = queue.shuffle
            ? queue.shuffleOrder
                .map(queueId => itemIndex.get(queueId))
                .filter(index => Number.isInteger(index))
            : [];

        // El setter valida la estructura y guarda una copia profunda en
        // PlayerSettings.
        this.settings.lastQueue = {
            trackPaths: queue.items.map(item => item.track.path),
            trackKeys: queue.items.map(item =>
                item.track.stableKey ??
                    `file:${normalizeTrackPath(item.track.path)}`
            ),
            currentIndex: Number.isInteger(currentIndex) ? currentIndex : 0,
            shuffleOrder
        };
    }

    /**
     * Guarda como lista persistente las pistas en el orden visible de la cola,
     * refresca la biblioteca para mostrarla y devuelve el registro creado.
     *
     * @param {string} name Nombre de la lista nueva.
     * @returns {Promise<object>} Lista creada por PlaylistStore.
     * @private
     */
    async #saveCurrentPlaylist(name) {
        const tracks = this.player.queue.orderedItems.map(
            item => item.track
        );
        const playlist = await this.playlistStore.create(name, tracks);
        this.panelLibrary?.refresh();
        return playlist;
    }

    /**
     * Ejecuta la acción elegida para el inicio: restaura la última cola o pide
     * a los controles que generen una lista aleatoria del modo configurado.
     * Los errores se registran y se presentan al usuario en una alerta.
     *
     * @returns {Promise<void>}
     * @private
     */
    async #startConfiguredPlayback() {
        try {
            if (this.settings.startupMode === "lastQueue") {
                await this.#restoreLastQueue();
                return;
            }

            await this.panelControls.startWithRandomList(
                this.settings.startupMode
            );
        }
        catch (error) {
            console.error("No se pudo ejecutar la acción de inicio", error);
            window.alert(
                `No se pudo ejecutar la acción de inicio: ${String(error)}`
            );
        }
    }

    /**
     * Reconstruye la última cola guardada por identidad estable, o por ruta
     * para instantáneas antiguas. Omite las pistas que ya no existen y ajusta la
     * selección a la siguiente pista disponible desde el índice guardado (o a
     * la primera disponible). Si la cola guardada incluía mezcla, remapea sus
     * índices al conjunto filtrado y completa cualquier pista nueva/restante.
     *
     * Si no hay instantánea o ninguna ruta coincide con la biblioteca, no hace
     * nada.
     *
     * @returns {Promise<void>}
     * @private
     */
    async #restoreLastQueue() {
        const snapshot = this.settings.lastQueue;
        if (!snapshot) {
            return;
        }

        const tracksByKey = new Map(
            this.library.tracks
                .filter(track => typeof track.stableKey === "string")
                .map(track => [track.stableKey, track])
        );
        const tracksByPath = new Map();
        for (const track of this.library.tracks) {
            const key = normalizeTrackPath(track.path);
            if (!tracksByPath.has(key)) {
                tracksByPath.set(key, track);
            }
        }
        const savedTracks = snapshot.trackPaths.map((path, index) => {
            const key = snapshot.trackKeys?.[index];
            if (key) {
                return tracksByKey.get(key) ?? null;
            }
            return tracksByPath.get(normalizeTrackPath(path)) ?? null;
        });
        const validSavedIndexes = savedTracks
            .map((track, index) => track ? index : -1)
            .filter(index => index >= 0);

        if (validSavedIndexes.length === 0) {
            return;
        }

        const selectedSavedIndex =
            validSavedIndexes.find(index => index >= snapshot.currentIndex) ??
            validSavedIndexes[0];
        const savedIndexToCurrentIndex = new Map();
        const tracks = [];

        // Compacta la cola eliminando pistas ausentes y conserva una relación
        // entre los índices guardados y los nuevos índices compactos.
        for (const savedIndex of validSavedIndexes) {
            savedIndexToCurrentIndex.set(savedIndex, tracks.length);
            tracks.push(savedTracks[savedIndex]);
        }

        const shuffleOrder = snapshot.shuffleOrder
            .map(index => savedIndexToCurrentIndex.get(index))
            .filter(index => Number.isInteger(index));
        const orderedIndexes = [...new Set(shuffleOrder)];
        if (snapshot.shuffleOrder.length > 0) {
            // La cola filtrada puede contener menos elementos que la original;
            // agrega los índices no presentes para producir una permutación.
            const orderedIndexSet = new Set(orderedIndexes);
            for (let index = 0; index < tracks.length; index++) {
                if (!orderedIndexSet.has(index)) {
                    orderedIndexes.push(index);
                }
            }
        }

        await this.player.restoreQueue(
            tracks,
            savedIndexToCurrentIndex.get(selectedSavedIndex),
            orderedIndexes
        );
    }


    /**
     * Registra trazas de diagnóstico para los eventos del reproductor. No
     * altera la cola ni el estado de reproducción.
     *
     * @private
     */
    #setupDebugEvents() {

        this.player.addEventListener("trackchanged", e => {
            console.log(
                "TRACK:",
                e.detail.track.artist,
                "-",
                e.detail.track.title
            );
        });


        this.player.addEventListener("play", () => {
            console.log("PLAY");
        });


        this.player.addEventListener("pause", () => {
            console.log("PAUSE");
        });
    }


    /**
     * Restaura la posición y el tamaño de la ventana guardados en los ajustes.
     * No hace nada si no hay estado guardado; los errores se registran y se
     * absorben para no impedir la inicialización.
     *
     * @returns {Promise<void>}
     * @private
     */
    async #restoreWindowState() {
        const state = this.settings.windowState;
        if (!state) {
            return;
        }

        try {
            const appWindow = getCurrentWindow();
            await appWindow.setPosition(new LogicalPosition(state.x, state.y));
            await appWindow.setSize(new LogicalSize(state.width, state.height));
        }
        catch (error) {
            console.error("No se pudo restaurar el estado de la ventana", error);
        }
    }

    /**
     * Guarda la posición y el tamaño actuales de la ventana en los ajustes.
     * Los valores se almacenan en píxeles lógicos para restablecerlos de forma
     * consistente en pantallas con distintos escalados. No guarda nada si la
     * ventana está en pantalla completa.
     *
     * @returns {Promise<void>}
     * @private
     */
    async #persistWindowState() {
        try {
            const appWindow = getCurrentWindow();
            // No guardar tamaños de pantalla completa ni de ventanas
            // minimizadas, que no representan el estado normal del usuario.
            if (await appWindow.isFullscreen() || await appWindow.isMinimized()) {
                return;
            }

            const scaleFactor = await appWindow.scaleFactor();
            const [position, size] = await Promise.all([
                appWindow.outerPosition(),
                appWindow.innerSize()
            ]);

            this.settings.windowState = {
                x: Math.round(position.x / scaleFactor),
                y: Math.round(position.y / scaleFactor),
                width: Math.round(size.width / scaleFactor),
                height: Math.round(size.height / scaleFactor)
            };
        }
        catch (error) {
            console.error("No se pudo guardar el estado de la ventana", error);
        }
    }

    /**
     * Programa el guardado diferido del estado de la ventana para evitar
     * escribir en localStorage en cada evento de arrastre o redimensionado.
     *
     * @private
     */
    #scheduleWindowStateSave() {
        if (this.#windowStateSaveTimer) {
            clearTimeout(this.#windowStateSaveTimer);
        }

        this.#windowStateSaveTimer = setTimeout(() => {
            this.#windowStateSaveTimer = null;
            this.#persistWindowState();
        }, 250);
    }

    /**
     * Registra los oyentes que persisten el estado de la ventana al moverla,
     * redimensionarla o cerrarla. Los eventos de restauración inicial
     * reescriben el mismo estado guardado, lo cual es inofensivo.
     *
     * @private
     */
    #setupWindowPersistence() {
        // getCurrentWindow() solo existe dentro de Tauri; en un navegador
        // común (p. ej. npm run dev) lanza un error que abortaría initialize().
        // El error se registra y se absorbe para no impedir la inicialización.
        let appWindow;
        try {
            appWindow = getCurrentWindow();
        }
        catch (error) {
            console.error(
                "No se pudo registrar la persistencia del estado de la ventana",
                error
            );
            return;
        }

        appWindow.onMoved(() => this.#scheduleWindowStateSave());
        appWindow.onResized(() => this.#scheduleWindowStateSave());
        appWindow.onCloseRequested(async () => {
            // Cancela el guardado diferido y escribe el estado final antes de
            // que la ventana se destruya (el handler se espera antes de cerrar).
            if (this.#windowStateSaveTimer) {
                clearTimeout(this.#windowStateSaveTimer);
                this.#windowStateSaveTimer = null;
            }

            await this.#persistWindowState();
        });
    }

    /**
     * Alterna el estado de pantalla completa de la ventana Tauri. Las llamadas
     * se encadenan para que cada una consulte el estado resultante de la
     * anterior; un fallo se registra y se absorbe para no romper la cadena de
     * solicitudes posteriores.
     *
     * @private
     */
    #toggleFullscreen() {

        this.#fullscreenToggleQueue = this.#fullscreenToggleQueue
            .then(async () => {
                const appWindow = getCurrentWindow();
                const isFullscreen = await appWindow.isFullscreen();
                await appWindow.setFullscreen(!isFullscreen);
            })
            .catch(error => {
                console.error(
                    "No se pudo alternar el modo de pantalla completa",
                    error
                );
            });
    }

}