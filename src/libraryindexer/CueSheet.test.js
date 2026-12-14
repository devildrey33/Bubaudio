import assert from "node:assert/strict";
import test from "node:test";
import { decodeCueText, parseCueSheet } from "./CueSheet.js";

const cuePath = "C:\\Music\\Artist\\Album\\album.cue";

test("parses tracks from a single-file CUE image", () => {
    const cue = parseCueSheet(
        [
            'PERFORMER "Album Artist"',
            'TITLE "A Long Album"',
            'FILE "album.flac" WAVE',
            '  TRACK 01 AUDIO',
            '    TITLE "First Song"',
            '    INDEX 01 00:00:00',
            '  TRACK 02 AUDIO',
            '    TITLE "Second Song"',
            '    PERFORMER "Guest Artist"',
            '    INDEX 01 04:12:37'
        ].join("\n"),
        cuePath
    );

    assert.equal(cue.title, "A Long Album");
    assert.equal(cue.tracks.length, 2);
    assert.equal(cue.tracks[0].filePath, "C:\\Music\\Artist\\Album\\album.flac");
    assert.equal(cue.tracks[0].endSeconds, 252 + 37 / 75);
    assert.equal(cue.tracks[1].startSeconds, 252 + 37 / 75);
    assert.equal(cue.tracks[1].endSeconds, null);
    assert.equal(cue.tracks[1].performer, "Guest Artist");
    assert.notEqual(cue.tracks[0].stableKey, cue.tracks[1].stableKey);
});

test("keeps per-file indexes independent and skips data tracks", () => {
    const cue = parseCueSheet(
        [
            'FILE "part 1.flac" WAVE',
            "TRACK 01 AUDIO",
            "INDEX 01 00:00:00",
            "TRACK 02 MODE1/2352",
            "INDEX 01 03:00:00",
            'FILE "part 2.flac" WAVE',
            "TRACK 03 AUDIO",
            "INDEX 01 00:00:00"
        ].join("\r\n"),
        cuePath
    );

    assert.equal(cue.tracks.length, 2);
    assert.equal(cue.tracks[0].startSeconds, 0);
    assert.equal(cue.tracks[0].endSeconds, null);
    assert.equal(cue.tracks[1].filePath, "C:\\Music\\Artist\\Album\\part 2.flac");
});

test("resolves dot segments in CUE media paths", () => {
    const cue = parseCueSheet(
        'FILE "..\\Disc\\album.flac" WAVE\nTRACK 01 AUDIO\nINDEX 01 00:00:00',
        cuePath
    );
    assert.equal(cue.tracks[0].filePath, "C:\\Music\\Artist\\Disc\\album.flac");
});

test("parses unquoted FILE values without the format suffix", () => {
    const cue = parseCueSheet(
        "FILE album.flac WAVE\nTRACK 01 AUDIO\nINDEX 01 00:00:00",
        cuePath
    );
    assert.equal(cue.tracks[0].filePath, "C:\\Music\\Artist\\Album\\album.flac");
});

test("decodes legacy Windows CUE text", () => {
    const bytes = new Uint8Array([
        0x54, 0x49, 0x54, 0x4c, 0x45, 0x20, 0x22, 0x43, 0x61, 0x66, 0xe9, 0x22
    ]);
    assert.equal(decodeCueText(bytes), 'TITLE "Café"');
});

test("rejects malformed or empty audio sheets", () => {
    assert.throws(
        () => parseCueSheet('FILE "album.flac" WAVE\nTRACK 01 AUDIO', cuePath),
        /INDEX 01/
    );
    assert.throws(
        () => parseCueSheet(
            'FILE "album.flac" WAVE\nTRACK 01 AUDIO\nINDEX 01 00:00:75',
            cuePath
        ),
        /Fotograma CUE/
    );
});
