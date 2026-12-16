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

test("detects distinct peaks over a sustained loud section", () => {
    const peakIndices = [40, 90, 140, 190, 240, 290];
    const smallPeakIndices = [65, 115, 165, 215, 265];
    const intensityCurve = Array.from({ length: 360 }, (_, index) => ({
        time: index / 10,
        intensity: peakIndices.includes(index)
            ? 1
            : smallPeakIndices.includes(index)
                ? 0.78
                : 0.72
    }));

    const result = analyzeEventsFromFeatures(
        intensityCurve,
        new Float32Array(intensityCurve.length)
    );

    assert.equal(result.events.length, peakIndices.length);
    for (const index of peakIndices) {
        assert.ok(
            result.events.some(event => Math.abs(event.time - index / 10) <= 0.1),
            `missing event near ${index / 10}s`
        );
    }
    for (const index of smallPeakIndices) {
        assert.ok(
            result.events.every(event => Math.abs(event.time - index / 10) > 0.1),
            `unexpected event near ${index / 10}s`
        );
    }
});

test("applies configurable event spacing and maximum count", () => {
    const peakIndices = [30, 50, 70, 90, 110, 130];
    const intensityCurve = Array.from({ length: 180 }, (_, index) => ({
        time: index / 10,
        intensity: peakIndices.includes(index) ? 1 : 0.7
    }));
    const fluxByPoint = new Float32Array(intensityCurve.length);
    const analyze = options => analyzeEventsFromFeatures(
        intensityCurve,
        fluxByPoint,
        0,
        null,
        options
    );

    assert.equal(
        analyze({
            minimumSeparationSeconds: 1,
            maximumEvents: 10
        }).events.length,
        6
    );
    assert.equal(
        analyze({
            minimumSeparationSeconds: 3.5,
            maximumEvents: 10
        }).events.length,
        3
    );
    assert.equal(
        analyze({
            minimumSeparationSeconds: 1,
            maximumEvents: 2
        }).events.length,
        2
    );
});

test("increases detected events when sensitivity is raised", () => {
    const strongPeakIndices = [50, 250];
    const subtlePeakIndices = [150, 350];
    const intensityCurve = Array.from({ length: 450 }, (_, index) => ({
        time: index / 10,
        intensity: strongPeakIndices.includes(index)
            ? 0.95
            : subtlePeakIndices.includes(index)
                ? 0.85
                : 0.7
    }));
    const fluxByPoint = new Float32Array(intensityCurve.length);
    const detect = sensitivity => analyzeEventsFromFeatures(
        intensityCurve,
        fluxByPoint,
        0,
        null,
        {
            minimumSeparationSeconds: 1,
            maximumEvents: 10,
            sensitivity
        }
    );

    assert.equal(detect(0).events.length, 2);
    assert.equal(detect(100).events.length, 4);
});
