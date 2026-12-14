export default class SongTimeControl {

    #player;
    #canvas;
    #context;
    #currentTimeLabel;
    #totalTimeLabel;
    #isSeeking = false;
    #isHovered = false;
    #seekPointerId = null;
    #seekPreviewTime = null;

    constructor(player) {
        this.#player = player;
        this.#canvas = document.getElementById("intensity-curve");
        this.#context = this.#canvas.getContext("2d");
        this.#currentTimeLabel = document.getElementById("current-time");
        this.#totalTimeLabel = document.getElementById("total-time");
        this.#registerEvents();
    }

    #registerEvents() {
        this.#canvas.addEventListener(
            "pointerenter",
            () => { this.#isHovered = true; }
        );
        this.#canvas.addEventListener(
            "pointerleave",
            () => { this.#isHovered = false; }
        );
        this.#canvas.addEventListener(
            "pointerdown",
            (event) => this.#onPointerDown(event)
        );
        this.#canvas.addEventListener(
            "pointermove",
            (event) => this.#onPointerMove(event)
        );
        this.#canvas.addEventListener(
            "pointerup",
            (event) => this.#onPointerUp(event)
        );
        this.#canvas.addEventListener(
            "pointercancel",
            (event) => this.#onPointerCancel(event)
        );
        this.#canvas.addEventListener(
            "keydown",
            (event) => this.#onKeyDown(event)
        );
    }

    #onPointerDown(event) {
        if (!event.isPrimary || event.button !== 0 || this.#player.duration <= 0) {
            return;
        }

        event.preventDefault();
        this.#isSeeking = true;
        this.#seekPointerId = event.pointerId;
        this.#canvas.focus();
        this.#canvas.setPointerCapture(event.pointerId);
        this.#seekFromPointer(event);
    }

    #onPointerMove(event) {
        if (!this.#isSeeking || event.pointerId !== this.#seekPointerId) {
            return;
        }
        this.#seekFromPointer(event);
    }

    #onPointerUp(event) {
        if (!this.#isSeeking || event.pointerId !== this.#seekPointerId) {
            return;
        }
        this.#seekFromPointer(event);
        this.#isSeeking = false;
        this.#seekPointerId = null;
        this.#seekPreviewTime = null;
    }

    #onPointerCancel(event) {
        if (!this.#isSeeking || event.pointerId !== this.#seekPointerId) {
            return;
        }
        this.cancelSeek();
    }

    #seekFromPointer(event) {
        const duration = this.#player.duration;
        const bounds = this.#canvas.getBoundingClientRect();
        if (duration <= 0 || bounds.width <= 0) return;

        const progress = Math.max(
            0,
            Math.min(1, (event.clientX - bounds.left) / bounds.width)
        );
        this.#seekPreviewTime = duration * progress;
        this.#player.seek(this.#seekPreviewTime);
        this.#updateAccessibility(this.#seekPreviewTime, duration);
    }

    #onKeyDown(event) {
        const duration = this.#player.duration;
        if (duration <= 0) return;

        let position = this.#player.currentTime;
        const fineStep = event.shiftKey ? 5 : 1;
        switch (event.key) {
            case "ArrowLeft":
                position -= fineStep;
                break;
            case "ArrowRight":
                position += fineStep;
                break;
            case "PageDown":
                position -= duration * 0.1;
                break;
            case "PageUp":
                position += duration * 0.1;
                break;
            case "Home":
                position = 0;
                break;
            case "End":
                position = duration;
                break;
            default:
                return;
        }

        event.preventDefault();
        position = Math.max(0, Math.min(duration, position));
        this.#player.seek(position);
        this.#updateAccessibility(position, duration);
    }

    #updateAccessibility(current, duration) {
        const progress = duration > 0
            ? Math.max(0, Math.min(100, (current / duration) * 100))
            : 0;
        const analysisStatus = this.#player.analyzer.intensityAnalysisStatus;
        const statusText = analysisStatus === "analyzing"
            ? "Analizando intensidad. "
            : analysisStatus === "error"
                ? "Análisis de intensidad no disponible. "
                : "";
        this.#canvas.setAttribute("aria-valuenow", progress.toFixed(2));
        this.#canvas.setAttribute(
            "aria-valuetext",
            `${statusText}${this.#formatTime(current)} / ${this.#formatTime(duration)}`
        );
    }

    #formatTime(seconds) {
        if (Number.isNaN(seconds)) {
            return "00:00";
        }

        const minutes = Math.floor(seconds / 60);
        const secs = Math.floor(seconds % 60);
        return `${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
    }

    #draw(current, duration) {
        const pixelRatio = window.devicePixelRatio || 1;
        const width = Math.max(1, Math.round(this.#canvas.clientWidth * pixelRatio));
        const height = Math.max(1, Math.round(this.#canvas.clientHeight * pixelRatio));

        if (this.#canvas.width !== width || this.#canvas.height !== height) {
            this.#canvas.width = width;
            this.#canvas.height = height;
        }

        const context = this.#context;
        context.clearRect(0, 0, width, height);

        const curve = this.#player.analyzer.intensityCurve;
        const events = this.#player.analyzer.events;
        const analysisStatus = this.#player.analyzer.intensityAnalysisStatus;
        const trackDuration = duration > 0
            ? duration
            : curve.length > 0
                ? curve[curve.length - 1].time
                : 0;
        const trackThickness = Math.min(8 * pixelRatio, width);
        const trackRadius = trackThickness / 2;
        const trackY = height - 12 * pixelRatio;
        const thumbRadius = Math.min(8 * pixelRatio, width / 2);
        const eventLabelFontSize = 9 * pixelRatio;
        const eventLabelY =
            trackY - thumbRadius - eventLabelFontSize - pixelRatio;
        const eventLabelBottom = eventLabelY + eventLabelFontSize;
        const top = 2;
        const xForTime = (time) =>
            Math.max(0, Math.min(width, (time / trackDuration) * width));
        const curveBottom =
            trackY - thumbRadius - eventLabelFontSize - 3 * pixelRatio;

        if (trackDuration > 0) {
            if (curve.length > 1) {
                context.beginPath();
                context.moveTo(0, curveBottom);
                for (const point of curve) {
                    const x = xForTime(point.time);
                    const y = curveBottom - point.intensity * (curveBottom - top);
                    context.lineTo(x, y);
                }
                context.lineTo(width, curveBottom);
                context.closePath();
                context.fillStyle = "rgba(121, 184, 255, 0.24)";
                context.fill();

                context.beginPath();
                for (let i = 0; i < curve.length; i++) {
                    const point = curve[i];
                    const x = xForTime(point.time);
                    const y = curveBottom - point.intensity * (curveBottom - top);
                    if (i === 0) context.moveTo(x, y);
                    else context.lineTo(x, y);
                }
                context.strokeStyle = "rgba(151, 204, 255, 0.95)";
                context.lineWidth = Math.max(1, pixelRatio);
                context.stroke();
            }

            if (events.length > 0) {
                context.fillStyle = "rgba(121, 184, 255, 0.18)";
                const bandHeight = eventLabelBottom - curveBottom;
                const bandRadius = Math.min(
                    5 * pixelRatio,
                    bandHeight / 2,
                    width / 2
                );
                context.beginPath();
                context.moveTo(0, curveBottom);
                context.lineTo(width, curveBottom);
                context.lineTo(width, eventLabelBottom - bandRadius);
                context.quadraticCurveTo(
                    width,
                    eventLabelBottom,
                    width - bandRadius,
                    eventLabelBottom
                );
                context.lineTo(bandRadius, eventLabelBottom);
                context.quadraticCurveTo(
                    0,
                    eventLabelBottom,
                    0,
                    eventLabelBottom - bandRadius
                );
                context.closePath();
                context.fill();
            }

            for (let i = 0; i < events.length; i++) {
                const event = events[i];
                const x = xForTime(event.time);
                const markerWidth = Math.max(1, pixelRatio);
                const score = Math.max(0, Math.min(1, event.score));
                const hue = 210 * (1 - score);

                context.fillStyle =
                    `hsla(${hue}, 100%, 60%, ${0.45 + score * 0.5})`;
                context.fillRect(
                    x,
                    top + 10 * pixelRatio,
                    markerWidth,
                    curveBottom - top - 10 * pixelRatio
                );

                context.fillStyle = "rgba(255, 255, 255, 0.95)";
                context.font =
                    `${eventLabelFontSize}px "Segoe UI", sans-serif`;
                context.textAlign = "center";
                context.textBaseline = "top";
                context.fillText(String(i + 1), x, eventLabelY);
            }
        }

        if (analysisStatus === "analyzing" || analysisStatus === "error") {
            context.fillStyle = "rgba(229, 234, 241, 0.8)";
            context.font = `${11 * pixelRatio}px "Segoe UI", sans-serif`;
            context.textAlign = "center";
            context.textBaseline = "middle";
            context.fillText(
                analysisStatus === "analyzing"
                    ? "Analizando intensidad..."
                    : "Análisis de intensidad no disponible",
                width / 2,
                Math.max(8 * pixelRatio, curveBottom / 2)
            );
        }

        context.lineCap = "round";
        context.lineWidth = trackThickness;
        context.strokeStyle = "rgba(201, 216, 235, 0.3)";
        context.beginPath();
        context.moveTo(trackRadius, trackY);
        context.lineTo(width - trackRadius, trackY);
        context.stroke();

        const playheadX = Math.max(
            thumbRadius,
            Math.min(
                width - thumbRadius,
                trackDuration > 0 ? xForTime(current) : 0
            )
        );
        context.strokeStyle = this.#isHovered
            ? "rgba(166, 218, 255, 0.95)"
            : "rgba(121, 184, 255, 0.95)";
        context.beginPath();
        context.moveTo(trackRadius, trackY);
        context.lineTo(playheadX, trackY);
        context.stroke();

        context.beginPath();
        context.arc(playheadX, trackY, thumbRadius, 0, Math.PI * 2);
        context.fillStyle = "#79b8ff";
        context.fill();

        if (trackDuration > 0) {
            context.beginPath();
            context.moveTo(playheadX, top);
            context.lineTo(playheadX, curveBottom);
            context.strokeStyle = "rgba(255, 64, 64, 0.95)";
            context.lineWidth = Math.max(1, pixelRatio);
            context.stroke();
        }
    }

    update() {
        const current = this.#isSeeking && this.#seekPreviewTime !== null
            ? this.#seekPreviewTime
            : this.#player.currentTime;
        const duration = this.#player.duration;

        this.#updateAccessibility(current, duration);
        this.#currentTimeLabel.textContent = this.#formatTime(current);
        this.#totalTimeLabel.textContent = this.#formatTime(duration);
        this.#draw(current, duration);
    }

    cancelSeek() {
        this.#isSeeking = false;
        this.#seekPointerId = null;
        this.#seekPreviewTime = null;
    }
}
