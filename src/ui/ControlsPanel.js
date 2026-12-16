import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import ContextMenu from "./ContextMenu.js";
import SongTimeControl from "./SongTimeControl.js";

export default class PlayerControls {

    //--------------------------------------------------------------------------
    // REFERENCIAS PRINCIPALES
    //--------------------------------------------------------------------------

    // Reproductor principal.
    #player;

    // Configuración persistente.
    #settings;


    //--------------------------------------------------------------------------
    // BOTONES DE REPRODUCCIÓN
    //--------------------------------------------------------------------------

    #btnPlay;
    #btnStop;
    #btnPrev;
    #btnNext;
    #btnOptions;
    #btnEqualizer;
    #btnShuffle;
    #btnRepeat;

    #library;
    #repeatMenu;
    #onOpenOptions;
    #onOpenEqualizer;

    //--------------------------------------------------------------------------
    // CONTROLES DE PROGRESO
    //--------------------------------------------------------------------------

    #volumeBar;
    #songTimeControl;
    #shutdownOverlay;
    #shutdownCountdown;
    #shutdownCancelButton;
    #shutdownInterval = null;
    #shutdownResolve = null;



    /**
     * Constructor.
     *
     * @param {Player} player
     * @param {PlayerSettings} settings
     * @param {LibraryIndexer} library
     * @param {Function} onOpenOptions
     * @param {Function} onOpenEqualizer
     */
    constructor(
        player,
        settings,
        library,
        onOpenOptions = null,
        onOpenEqualizer = null
    ) {

        this.#player = player;
        this.#settings = settings;
        this.#library = library;
        this.#onOpenOptions = onOpenOptions;
        this.#onOpenEqualizer = onOpenEqualizer;

        this.#cacheDom();
        this.#songTimeControl = new SongTimeControl(this.#player);
        this.#repeatMenu = new ContextMenu();
        this.#volumeBar.value = this.#settings.volume * 100;
        this.#player.setVolume(this.#settings.volume);
        this.#registerEvents();
        this.#restoreQueueEndMode();
        this.#updateShuffleButton();
        this.#updateRepeatButton();
        this.#updateEqualizerButton();
        this.#update();
    }


    /**
     * Obtiene todas las referencias del DOM.
     */
    #cacheDom() {

        this.#btnPlay = document.getElementById("btn-play");
        this.#btnStop = document.getElementById("btn-stop");
        this.#btnPrev = document.getElementById("btn-prev");
        this.#btnNext = document.getElementById("btn-next");
        this.#btnOptions = document.getElementById("btn-options");
        this.#btnEqualizer = document.getElementById("btn-equalizer");
        this.#btnShuffle = document.getElementById("btn-shuffle");
        this.#btnRepeat = document.getElementById("btn-repeat");

        this.#volumeBar = document.getElementById("volume-bar");
        this.#shutdownOverlay = document.getElementById("shutdown-overlay");
        this.#shutdownCountdown =
            document.getElementById("shutdown-countdown");
        this.#shutdownCancelButton =
            document.getElementById("shutdown-cancel");

    }


    /**
     * Registra todos los eventos de la interfaz.
     */
    #registerEvents() {

        this.#btnPlay.addEventListener("click", () => this.#onPlayPause());
        this.#btnStop.addEventListener("click", () => this.#onStop());

        this.#btnPrev.addEventListener("click", () => this.#onPrevious());
        this.#btnNext.addEventListener("click", () => this.#onNext());
        this.#btnShuffle.addEventListener("click", () => this.#onShuffle());
        this.#btnRepeat.addEventListener("click", () => this.#openRepeatMenu());
        this.#shutdownCancelButton.addEventListener(
            "click",
            () => this.#cancelWindowsShutdown()
        );

        this.#player.addEventListener("shufflechange", () => {
            this.#settings.shuffle = this.#player.queue.shuffle;
            this.#updateShuffleButton();
        });
        this.#player.addEventListener("repeatchange", () => {
            this.#settings.repeat =
                this.#player.queue.repeatMode !== "none";
            // Las acciones de fin de cola (apagar reproductor/Windows) no se
            // persisten; solo se guarda la generación de lista.
            const mode = this.#player.queueEndMode;
            this.#settings.queueEndMode =
                ["artist", "album", "tracks50"].includes(mode) ? mode : null;
            this.#updateRepeatButton();
        });
        this.#player.addEventListener("queuegenerationerror", (event) => {
            console.error(
                "No se pudo generar la lista al terminar la cola",
                event.detail.error
            );
            window.alert(
                `No se pudo generar la lista al terminar la cola: ${String(event.detail.error)}`
            );
        });

        this.#volumeBar.addEventListener("input", () => this.#onVolume());

        this.#btnOptions.addEventListener(
            "click",
            () => this.#onOpenOptions?.()
        );

        this.#btnEqualizer.addEventListener(
            "click",
            () => this.#onOpenEqualizer?.()
        );

        document.addEventListener("equalizerchange", () => {
            this.#updateEqualizerButton();
        });

    }


    /**
     * Alterna entre Play y Pause.
     */
    async #onPlayPause() {

        if (this.#player.paused) {
            await this.#player.play();
        }
        else {
            this.#player.pause();
        }

        this.#updatePlayButton();
    }

    /**
     * Detiene la reproducción.
     */
    #onStop() {

        this.#player.stop();
        this.#songTimeControl.cancelSeek();

        this.#updatePlayButton();
    }


    /**
     * Reproduce la canción anterior.
     */
    async #onPrevious() {
        await this.#player.restartOrPrevious();
    }


    /**
     * Reproduce la siguiente canción.
     */
    async #onNext() {
        await this.#player.next();
    }

    #onShuffle() {
        const enabled = !this.#player.queue.shuffle;

        this.#player.setShuffle(enabled);
    }


    #updateShuffleButton() {
        const enabled = this.#player.queue.shuffle;

        this.#btnShuffle.classList.toggle("active", enabled);
        this.#btnShuffle.setAttribute("aria-pressed", String(enabled));
    }

    #updateRepeatButton() {
        const enabled =
            this.#player.queue.repeatMode !== "none" ||
            this.#player.queueEndMode !== null;

        this.#btnRepeat.classList.toggle("active", enabled);
        this.#btnRepeat.setAttribute("aria-pressed", String(enabled));
    }

    #updateEqualizerButton() {
        const enabled = this.#settings.equalizerEnabled;

        this.#btnEqualizer.classList.toggle("active", enabled);
        this.#btnEqualizer.setAttribute("aria-pressed", String(enabled));
    }


    #openRepeatMenu() {
        const bounds = this.#btnRepeat.getBoundingClientRect();
        const repeatMode = this.#player.queue.repeatMode;
        const shuffle = this.#player.queue.shuffle;
        const queueEndMode = this.#player.queueEndMode;

        this.#repeatMenu.show({
            clientX: bounds.left,
            clientY: bounds.bottom
        }, [
            {
                label: "Sin repetición",
                icon: "⏹",
                selected: repeatMode === "none" && queueEndMode === null,
                action: () => this.#setPlaybackMode("none", false)
            },
            {
                label: "Repetir cola",
                icon: "🔁",
                selected: repeatMode === "queue" && !shuffle,
                action: () => this.#setPlaybackMode("queue", false)
            },
            {
                label: "Repetir + shuffle",
                icon: "🔀",
                selected: repeatMode === "queue" && shuffle,
                action: () => this.#setPlaybackMode("queue", true)
            },
            {
                label: "Generar lista al terminar",
                icon: "▤",
                selected: ["artist", "album", "tracks50"].includes(
                    queueEndMode
                ),
                children: [
                    {
                        label: "Grupo aleatorio",
                        icon: "👥",
                        selected: queueEndMode === "artist",
                        disabled: this.#library.artistCount === 0,
                        action: () => this.#generateAfterQueue(
                            "artist",
                            () => this.#getRandomArtistTracks(),
                            "grupo aleatorio"
                        )
                    },
                    {
                        label: "Disco aleatorio",
                        icon: "💿",
                        selected: queueEndMode === "album",
                        disabled: this.#library.albumCount === 0,
                        action: () => this.#generateAfterQueue(
                            "album",
                            () => this.#getRandomAlbumTracks(),
                            "disco aleatorio"
                        )
                    },
                    {
                        label: "50 canciones aleatorias",
                        icon: "🎵",
                        selected: queueEndMode === "tracks50",
                        disabled: this.#library.trackCount === 0,
                        action: () => this.#generateAfterQueue(
                            "tracks50",
                            () => this.#getRandomTracks(),
                            "50 canciones aleatorias"
                        )
                    }
                ]
            },
            {
                label: "Apagar reproductor",
                icon: "⏻",
                selected: queueEndMode === "closePlayer",
                action: () => this.#setQueueEndAction(
                    "closePlayer",
                    () => this.#closePlayer()
                )
            },
            {
                label: "Apagar Windows...",
                icon: "🖥",
                selected: queueEndMode === "shutdownWindows",
                action: () => this.#setQueueEndAction(
                    "shutdownWindows",
                    () => this.#scheduleWindowsShutdown()
                )
            }
        ], document.getElementById("controls-trigger"));
    }


    #setPlaybackMode(repeatMode, shuffle) {
        this.#player.setRepeatMode(repeatMode);
        this.#player.setShuffle(shuffle);
    }

    #restoreQueueEndMode() {
        const options = {
            artist: {
                description: "grupo aleatorio",
                factory: () => this.#getRandomArtistTracks()
            },
            album: {
                description: "disco aleatorio",
                factory: () => this.#getRandomAlbumTracks()
            },
            tracks50: {
                description: "50 canciones aleatorias",
                factory: () => this.#getRandomTracks()
            }
        };
        const mode = this.#settings.queueEndMode;
        const option = options[mode];

        if (option) {
            this.#generateAfterQueue(
                mode,
                option.factory,
                option.description,
                false
            );
        }
    }

    async #setQueueEndAction(mode, action, generateIfEmpty = true) {
        try {
            await this.#player.setQueueEndAction(mode, action, { generateIfEmpty });
        }
        catch (error) {
            console.error(
                `No se pudo programar la acción de fin de cola: ${mode}`,
                error
            );
            window.alert(
                `No se pudo programar la acción de fin de cola: ${String(error)}`
            );
        }
    }


    #getRandomArtistTracks() {
        const artist = this.#library.randomArtist();

        return artist
            ? this.#library.getArtistTracks(artist.id)
            : [];
    }


    #getRandomAlbumTracks() {
        const album = this.#library.randomAlbum();

        return album
            ? this.#library.getAlbumTracks(album.id)
            : [];
    }


    #getRandomTracks() {
        const tracks = [...this.#library.tracks];

        for (let index = tracks.length - 1; index > 0; index--) {
            const randomIndex = Math.floor(Math.random() * (index + 1));
            [tracks[index], tracks[randomIndex]] =
                [tracks[randomIndex], tracks[index]];
        }

        return tracks.slice(0, 50);
    }

    async startWithRandomList(mode) {
        const options = {
            artist: {
                label: "Grupo aleatorio",
                factory: () => this.#getRandomArtistTracks()
            },
            album: {
                label: "Disco aleatorio",
                factory: () => this.#getRandomAlbumTracks()
            },
            tracks50: {
                label: "50 canciones aleatorias",
                factory: () => this.#getRandomTracks()
            }
        };
        const option = options[mode];

        if (!option) {
            throw new RangeError(`Modo de inicio no válido: ${mode}`);
        }

        const tracks = await option.factory();
        if (tracks.length === 0) {
            throw new Error(
                `No hay canciones disponibles para: ${option.label}.`
            );
        }

        // Si la mezcla está activa, iniciar en una pista aleatoria de la
        // lista generada; las pistas conservan el orden original para poder
        // restaurarlo al desactivar la mezcla.
        const startIndex = this.#player.queue.shuffle
            ? Math.floor(Math.random() * tracks.length)
            : 0;

        await this.#player.playQueue(
            tracks,
            startIndex,
            { preserveQueueEndMode: true }
        );
        const listName = mode === "artist"
            ? tracks[0].artist
            : mode === "album"
                ? tracks[0].album
                : "";
        const label = listName
            ? `${mode === "artist" ? "Grupo" : "Disco"}: ${listName}`
            : option.label;
        this.#player.dispatchEvent(new CustomEvent(
            "randomlistgenerated",
            { detail: { mode, label, count: tracks.length } }
        ));
    }


    async #generateAfterQueue(
        mode,
        factory,
        description,
        generateIfEmpty = true
    ) {
        try {
            await this.#player.setQueueEndMode(mode, async () => {
                const tracks = await factory();

                if (tracks.length === 0) {
                    throw new Error(
                        `No hay canciones para generar: ${description}.`
                    );
                }

                return tracks;
            }, { generateIfEmpty });
        }
        catch (error) {
            console.error(
                `No se pudo generar la lista de ${description}`,
                error
            );
            window.alert(
                `No se pudo generar la lista de ${description}: ${String(error)}`
            );
        }
    }


    async #closePlayer() {
        try {
            this.#player.stop();
            await getCurrentWindow().close();
        }
        catch (error) {
            console.error("No se pudo cerrar Bubaudio", error);
            window.alert("No se pudo cerrar Bubaudio.");
        }
    }


    async #scheduleWindowsShutdown() {
        const deadline = Date.now() + 60_000;

        this.#shutdownOverlay.hidden = false;
        this.#shutdownCancelButton.disabled = false;
        this.#shutdownCancelButton.textContent = "Cancelar apagado";
        this.#shutdownCancelButton.focus();

        await new Promise(resolve => {
            let completed = false;
            const finish = () => {
                if (completed) {
                    return;
                }

                completed = true;
                if (this.#shutdownInterval !== null) {
                    clearInterval(this.#shutdownInterval);
                    this.#shutdownInterval = null;
                }
                this.#shutdownResolve = null;
                this.#shutdownOverlay.hidden = true;
                resolve();
            };
            const updateCountdown = () => {
                const remaining = Math.max(
                    0,
                    Math.ceil((deadline - Date.now()) / 1000)
                );
                this.#shutdownCountdown.textContent =
                    `Windows se apagará en ${remaining} segundo${remaining === 1 ? "" : "s"}.`;

                if (remaining === 0) {
                    if (this.#shutdownInterval !== null) {
                        clearInterval(this.#shutdownInterval);
                        this.#shutdownInterval = null;
                    }
                    this.#shutdownCancelButton.disabled = true;
                    this.#shutdownCountdown.textContent =
                        "Iniciando el apagado de Windows...";
                    void this.#startWindowsShutdown(finish);
                }
            };

            this.#shutdownResolve = finish;
            this.#shutdownInterval = window.setInterval(updateCountdown, 250);
            updateCountdown();
        });
    }


    #cancelWindowsShutdown() {
        this.#shutdownResolve?.();
    }


    async #startWindowsShutdown(finish) {
        try {
            await invoke("schedule_windows_shutdown");
            finish();
        }
        catch (error) {
            console.error("No se pudo programar el apagado de Windows", error);
            this.#shutdownCountdown.textContent =
                `No se pudo programar el apagado de Windows: ${String(error)}`;
            this.#shutdownCancelButton.disabled = false;
            this.#shutdownCancelButton.textContent = "Cerrar";
        }
    }


    /**
     * Modifica el volumen.
     */
    #onVolume() {

        const volume = this.#volumeBar.value / 100;

        this.#player.setVolume(volume);
        this.#settings.volume = volume;
    }


    /**
     * Actualiza el icono Play/Pause.
     */
    #updatePlayButton() {

        const icon = this.#btnPlay.querySelector(".icon-play");

        icon.textContent =
            this.#player.paused
                ? "▶"
                : "⏸";
    }


    /**
     * Actualiza el estado de los botones
     * anterior y siguiente.
     */
    #updateNavigationButtons() {

        this.#btnPrev.disabled = !this.#player.canGoPrevious;

        this.#btnNext.disabled =
            !this.#player.queue.hasNext();
    }


    /**
     * Actualiza continuamente la interfaz.
     */
    #update() {

        this.#songTimeControl.update();

        this.#updatePlayButton();
        this.#updateNavigationButtons();

        requestAnimationFrame(
            () => this.#update()
        );
    }
}
