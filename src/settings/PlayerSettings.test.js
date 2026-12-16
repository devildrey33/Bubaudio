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
            sensitivity: 5
        });

        settings.eventDetectionOptions = {
            minimumSeparationSeconds: 5,
            maximumEvents: 24,
            sensitivity: 4
        };
        const reloaded = new PlayerSettings();
        reloaded.load();
        assert.deepEqual(reloaded.eventDetectionOptions, {
            minimumSeparationSeconds: 5,
            maximumEvents: 24,
            sensitivity: 4
        });

        values.set(PlayerSettings.STORAGE_KEY, JSON.stringify({
            eventDetectionOptions: {
                minimumSeparationSeconds: 0,
                maximumEvents: 101,
                sensitivity: 11
            }
        }));
        const sanitized = new PlayerSettings();
        sanitized.load();
        assert.deepEqual(sanitized.eventDetectionOptions, {
            minimumSeparationSeconds: 3.5,
            maximumEvents: 32,
            sensitivity: 5
        });
    } finally {
        if (previousStorage === undefined) {
            delete globalThis.localStorage;
        } else {
            globalThis.localStorage = previousStorage;
        }
    }
});
