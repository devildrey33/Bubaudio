import assert from "node:assert/strict";
import test from "node:test";
import PlayerSettings from "./PlayerSettings.js";

test("persists event detection options and replaces invalid stored values", () => {
    const previousStorage = globalThis.localStorage;
    const values = new Map();
    globalThis.localStorage = {
        getItem: key => values.get(key) ?? null,
        setItem: (key, value) => values.set(key, value)
    };

    try {
        const settings = new PlayerSettings();
        settings.load();
        assert.deepEqual(settings.eventDetectionOptions, {
            minimumSeparationSeconds: 3.5,
            maximumEvents: 32,
            sensitivity: 50
        });

        settings.eventDetectionOptions = {
            minimumSeparationSeconds: 5,
            maximumEvents: 24,
            sensitivity: 75
        };
        const reloaded = new PlayerSettings();
        reloaded.load();
        assert.deepEqual(reloaded.eventDetectionOptions, {
            minimumSeparationSeconds: 5,
            maximumEvents: 24,
            sensitivity: 75
        });

        values.set(PlayerSettings.STORAGE_KEY, JSON.stringify({
            eventDetectionOptions: {
                minimumSeparationSeconds: 0,
                maximumEvents: 101,
                sensitivity: 101
            }
        }));
        const sanitized = new PlayerSettings();
        sanitized.load();
        assert.deepEqual(sanitized.eventDetectionOptions, {
            minimumSeparationSeconds: 3.5,
            maximumEvents: 32,
            sensitivity: 50
        });
    } finally {
        if (previousStorage === undefined) {
            delete globalThis.localStorage;
        } else {
            globalThis.localStorage = previousStorage;
        }
    }
});

test("migrates the previous default sensitivity from 5 to 50", () => {
    const previousStorage = globalThis.localStorage;
    const values = new Map([
        [PlayerSettings.STORAGE_KEY, JSON.stringify({
            eventDetectionOptions: {
                minimumSeparationSeconds: 3.5,
                maximumEvents: 32,
                sensitivity: 5
            }
        })]
    ]);
    globalThis.localStorage = {
        getItem: key => values.get(key) ?? null,
        setItem: (key, value) => values.set(key, value)
    };

    try {
        const settings = new PlayerSettings();
        settings.load();
        assert.equal(settings.eventDetectionOptions.sensitivity, 50);
        assert.equal(
            JSON.parse(values.get(PlayerSettings.STORAGE_KEY))
                .eventDetectionSensitivityVersion,
            PlayerSettings.EVENT_SENSITIVITY_VERSION
        );
    } finally {
        if (previousStorage === undefined) {
            delete globalThis.localStorage;
        } else {
            globalThis.localStorage = previousStorage;
        }
    }
});

test("persists visualizer quality and replaces invalid stored values", () => {
    const previousStorage = globalThis.localStorage;
    const values = new Map();
    globalThis.localStorage = {
        getItem: key => values.get(key) ?? null,
        setItem: (key, value) => values.set(key, value)
    };

    try {
        const settings = new PlayerSettings();
        settings.load();
        assert.equal(settings.visualizerQuality, 0.75);

        settings.visualizerQuality = 0.5;
        const reloaded = new PlayerSettings();
        reloaded.load();
        assert.equal(reloaded.visualizerQuality, 0.5);

        // Un valor guardado fuera del rango (0.1–1) se sustituye por el default.
        values.set(PlayerSettings.STORAGE_KEY, JSON.stringify({
            visualizerQuality: 5
        }));
        const sanitized = new PlayerSettings();
        sanitized.load();
        assert.equal(sanitized.visualizerQuality, 0.75);

        assert.throws(() => {
            settings.visualizerQuality = 1.5;
        }, RangeError);
    } finally {
        if (previousStorage === undefined) {
            delete globalThis.localStorage;
        } else {
            globalThis.localStorage = previousStorage;
        }
    }
});
