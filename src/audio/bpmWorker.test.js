import assert from "node:assert/strict";
import test from "node:test";
import {
    analyzeEnvelope,
    analyzeEventsFromFeatures
} from "./bpmWorker.js";

test("estimates BPM from a bounded live envelope", () => {
    const sampleRate = 25;
    const samples = new Float32Array(sampleRate * 30);
    const beatPeriod = sampleRate * 60 / 120;
    for (let i = 0; i < samples.length; i++) {
        const phase = (i % beatPeriod) / beatPeriod;
        samples[i] = phase < 0.16 ? 1 : 0;
    }

    const result = analyzeEnvelope(samples, sampleRate);
    assert.ok(result.bpm >= 110 && result.bpm <= 130, `BPM was ${result.bpm}`);
    assert.ok(result.confidence > 0);
});

test("waits for enough live samples before estimating BPM", () => {
    const result = analyzeEnvelope(new Float32Array(100), 25);
    assert.equal(result.bpm, 0);
    assert.equal(result.confidence, 0);
});

test("detects events across the selected full-track segment", () => {
    const intensityCurve = Array.from({ length: 600 }, (_, index) => ({
        time: index / 10,
        intensity: index < 200 ? 0.1 : index < 300 ? 0.9 : 0.2
    }));
    const fluxByPoint = new Float32Array(intensityCurve.length);
    fluxByPoint[200] = 1;
    fluxByPoint[300] = 0.8;

    const result = analyzeEventsFromFeatures(
        intensityCurve,
        fluxByPoint,
        10,
        40
    );

    assert.equal(result.intensityCurve[0].time, 0);
    assert.ok(result.events.length > 0);
    assert.ok(result.events.every(event => event.time >= 0 && event.time < 30));
});
