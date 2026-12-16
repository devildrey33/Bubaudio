use rustfft::{FftPlanner, num_complex::Complex};
use serde::Serialize;
use std::{
    fs::File,
    io::{self, Read, Seek, SeekFrom},
    path::{Path, PathBuf},
};
use symphonia::{
    core::{
        codecs::audio::AudioDecoderOptions,
        errors::Error,
        formats::{FormatOptions, TrackType, probe::Hint},
        io::{MediaSource, MediaSourceStream},
        meta::MetadataOptions,
    },
    default::{get_codecs, get_probe},
};

const FFT_SIZE: usize = 1024;
const HOP_SIZE: usize = FFT_SIZE;
const CURVE_RATE: usize = 10;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IntensityPoint {
    time: f64,
    intensity: f32,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioFeatures {
    intensity_curve: Vec<IntensityPoint>,
    flux_by_point: Vec<f32>,
}

struct FeatureBuilder {
    sample_rate: usize,
    samples_per_point: usize,
    sample_count: usize,
    sum_squares: f64,
    intensity_curve: Vec<IntensityPoint>,
    flux_by_point: Vec<f32>,
    fft: std::sync::Arc<dyn rustfft::Fft<f32>>,
    fft_input: Vec<Complex<f32>>,
    window: Vec<f32>,
    previous_magnitudes: Vec<f32>,
    ring: Vec<f32>,
    ring_position: usize,
    samples_seen: usize,
    next_spectrum_at: usize,
    spectra_seen: usize,
}

impl FeatureBuilder {
    fn new(sample_rate: usize) -> Self {
        let mut planner = FftPlanner::new();
        let fft = planner.plan_fft_forward(FFT_SIZE);

        Self {
            sample_rate,
            samples_per_point: (sample_rate / CURVE_RATE).max(1),
            sample_count: 0,
            sum_squares: 0.0,
            intensity_curve: Vec::new(),
            flux_by_point: Vec::new(),
            fft,
            fft_input: vec![Complex::new(0.0, 0.0); FFT_SIZE],
            window: (0..FFT_SIZE)
                .map(|index| {
                    0.5 * (1.0
                        - (2.0 * std::f32::consts::PI * index as f32 / (FFT_SIZE - 1) as f32).cos())
                })
                .collect(),
            previous_magnitudes: vec![0.0; FFT_SIZE / 2],
            ring: vec![0.0; FFT_SIZE],
            ring_position: 0,
            samples_seen: 0,
            next_spectrum_at: FFT_SIZE,
            spectra_seen: 0,
        }
    }

    fn push_frame(&mut self, channels: &[f32]) {
        let channel_count = channels.len() as f32;
        let mut mono = 0.0;
        let mut square_sum = 0.0;
        for sample in channels {
            mono += sample / channel_count;
            square_sum += sample * sample / channel_count;
        }

        self.sum_squares += square_sum as f64;
        self.sample_count += 1;
        self.ring[self.ring_position] = mono;
        self.ring_position += 1;
        if self.ring_position == FFT_SIZE {
            self.ring_position = 0;
        }
        self.samples_seen += 1;

        if self.sample_count >= self.samples_per_point {
            self.finish_intensity_point();
        }
        if self.samples_seen >= self.next_spectrum_at {
            self.analyze_spectrum();
            self.next_spectrum_at += HOP_SIZE;
        }
    }

    fn finish_intensity_point(&mut self) {
        if self.sample_count == 0 {
            return;
        }
        let time = self.intensity_curve.len() as f64 / CURVE_RATE as f64;
        let intensity = (self.sum_squares / self.sample_count as f64).sqrt() as f32;
        self.intensity_curve
            .push(IntensityPoint { time, intensity });
        self.sample_count = 0;
        self.sum_squares = 0.0;
    }

    fn analyze_spectrum(&mut self) {
        for index in 0..FFT_SIZE {
            let mut sample_index = self.ring_position + index;
            if sample_index >= FFT_SIZE {
                sample_index -= FFT_SIZE;
            }
            self.fft_input[index] = Complex::new(self.ring[sample_index] * self.window[index], 0.0);
        }
        self.fft.process(&mut self.fft_input);

        let mut flux = 0.0;
        for bin in 0..FFT_SIZE / 2 {
            let magnitude = self.fft_input[bin].norm();
            if self.spectra_seen > 0 {
                let increase = magnitude - self.previous_magnitudes[bin];
                if increase > 0.0 {
                    flux += increase;
                }
            }
            self.previous_magnitudes[bin] = magnitude;
        }
        self.spectra_seen += 1;

        let frame_start = self.samples_seen - FFT_SIZE;
        let point = frame_start * CURVE_RATE / self.sample_rate;
        if self.flux_by_point.len() <= point {
            self.flux_by_point.resize(point + 1, 0.0);
        }
        let spectral_flux = flux / (FFT_SIZE / 2) as f32;
        if spectral_flux > self.flux_by_point[point] {
            self.flux_by_point[point] = spectral_flux;
        }
    }

    fn finish(mut self) -> AudioFeatures {
        self.finish_intensity_point();
        let max_intensity = self
            .intensity_curve
            .iter()
            .map(|point| point.intensity)
            .fold(0.0_f32, f32::max);
        if max_intensity > 0.0 {
            for point in &mut self.intensity_curve {
                point.intensity = (point.intensity / max_intensity).min(1.0);
            }
        }

        self.flux_by_point.resize(self.intensity_curve.len(), 0.0);
        let max_flux = self.flux_by_point.iter().copied().fold(0.0_f32, f32::max);
        if max_flux > 0.0 {
            for flux in &mut self.flux_by_point {
                *flux /= max_flux;
            }
        }

        AudioFeatures {
            intensity_curve: self.intensity_curve,
            flux_by_point: self.flux_by_point,
        }
    }
}

pub fn analyze_audio_file(path: String) -> Result<AudioFeatures, String> {
    let path = PathBuf::from(path)
        .canonicalize()
        .map_err(|error| format!("No se pudo resolver el audio para analizar: {error}"))?;
    let extension = path
        .extension()
        .and_then(|value| value.to_str())
        .unwrap_or_default()
        .to_ascii_lowercase();

    if !matches!(
        extension.as_str(),
        "mp3" | "flac" | "ogg" | "wav" | "m4a" | "aac"
    ) {
        return Err(format!(
            "El formato '.{extension}' no está soportado por el análisis completo"
        ));
    }

    decode_audio_file(&path)
}

fn decode_audio_file(path: &Path) -> Result<AudioFeatures, String> {
    let mut file =
        File::open(path).map_err(|error| format!("No se pudo abrir el audio: {error}"))?;
    let extension = path
        .extension()
        .and_then(|value| value.to_str())
        .unwrap_or_default();

    if let Some(chunks) = find_mpeg_wave_data(&mut file)? {
        return decode_audio_source(Box::new(MpegWaveSource::new(file, chunks)), "mp3");
    }

    decode_audio_source(Box::new(file), extension)
}

fn decode_audio_source(
    source: Box<dyn MediaSource>,
    extension: &str,
) -> Result<AudioFeatures, String> {
    let source = MediaSourceStream::new(source, Default::default());
    let mut hint = Hint::new();
    if !extension.is_empty() {
        hint.with_extension(extension);
    }

    let mut format = get_probe()
        .probe(
            &hint,
            source,
            FormatOptions::default(),
            MetadataOptions::default(),
        )
        .map_err(|error| format!("No se pudo reconocer el audio: {error}"))?;
    let track = format
        .default_track(TrackType::Audio)
        .ok_or_else(|| "El archivo no contiene una pista de audio".to_owned())?;
    let track_id = track.id;
    let codec_params = track
        .codec_params
        .as_ref()
        .and_then(|params| params.audio())
        .ok_or_else(|| "No se pudieron leer los parámetros del audio".to_owned())?;
    let mut decoder = get_codecs()
        .make_audio_decoder(codec_params, &AudioDecoderOptions::default())
        .map_err(|error| format!("No se pudo crear el decodificador: {error}"))?;

    let mut builder = None;
    let mut samples = Vec::<f32>::new();
    loop {
        let packet = match format.next_packet() {
            Ok(Some(packet)) => packet,
            Ok(None) => break,
            Err(error) => return Err(format!("Error leyendo el audio: {error}")),
        };
        if packet.track_id != track_id {
            continue;
        }

        let decoded = match decoder.decode(&packet) {
            Ok(decoded) => decoded,
            Err(Error::DecodeError(_)) => continue,
            Err(error) => return Err(format!("Error decodificando el audio: {error}")),
        };
        let sample_rate = decoded.spec().rate() as usize;
        let channels = decoded.spec().channels().count();
        if channels == 0 {
            continue;
        }
        if builder.is_none() {
            builder = Some(FeatureBuilder::new(sample_rate));
        }
        let builder = builder.as_mut().expect("builder was initialized");
        if builder.sample_rate != sample_rate {
            return Err("La frecuencia de muestreo cambia dentro del archivo".to_owned());
        }

        samples.resize(decoded.samples_interleaved(), 0.0);
        decoded.copy_to_slice_interleaved(&mut samples);
        for frame in samples.chunks_exact(channels) {
            builder.push_frame(frame);
        }
    }

    builder
        .map(FeatureBuilder::finish)
        .ok_or_else(|| "El archivo no contiene muestras de audio".to_owned())
}

#[derive(Debug)]
struct WaveDataChunk {
    file_offset: u64,
    length: u64,
    stream_offset: u64,
}

#[derive(Debug)]
struct MpegWaveSource {
    file: File,
    chunks: Vec<WaveDataChunk>,
    length: u64,
    position: u64,
}

impl MpegWaveSource {
    fn new(file: File, chunks: Vec<(u64, u64)>) -> Self {
        let mut length = 0;
        let chunks = chunks
            .into_iter()
            .map(|(file_offset, chunk_length)| {
                let chunk = WaveDataChunk {
                    file_offset,
                    length: chunk_length,
                    stream_offset: length,
                };
                length += chunk_length;
                chunk
            })
            .collect();
        Self {
            file,
            chunks,
            length,
            position: 0,
        }
    }
}

impl Read for MpegWaveSource {
    fn read(&mut self, buffer: &mut [u8]) -> io::Result<usize> {
        let mut total_read = 0;
        while total_read < buffer.len() && self.position < self.length {
            let Some(chunk) = self.chunks.iter().find(|chunk| {
                self.position >= chunk.stream_offset
                    && self.position < chunk.stream_offset + chunk.length
            }) else {
                break;
            };
            let chunk_offset = self.position - chunk.stream_offset;
            let available = (chunk.length - chunk_offset) as usize;
            let read_length = available.min(buffer.len() - total_read);
            self.file
                .seek(SeekFrom::Start(chunk.file_offset + chunk_offset))?;
            let bytes_read = self
                .file
                .read(&mut buffer[total_read..total_read + read_length])?;
            if bytes_read == 0 {
                break;
            }
            total_read += bytes_read;
            self.position += bytes_read as u64;
        }
        Ok(total_read)
    }
}

impl Seek for MpegWaveSource {
    fn seek(&mut self, position: SeekFrom) -> io::Result<u64> {
        let position = match position {
            SeekFrom::Start(position) => position as i128,
            SeekFrom::Current(offset) => self.position as i128 + offset as i128,
            SeekFrom::End(offset) => self.length as i128 + offset as i128,
        };
        if position < 0 || position > u64::MAX as i128 {
            return Err(io::Error::new(
                io::ErrorKind::InvalidInput,
                "seek position is outside the stream",
            ));
        }
        self.position = position as u64;
        Ok(self.position)
    }
}

impl MediaSource for MpegWaveSource {
    fn is_seekable(&self) -> bool {
        true
    }

    fn byte_len(&self) -> Option<u64> {
        Some(self.length)
    }
}

fn find_mpeg_wave_data(file: &mut File) -> Result<Option<Vec<(u64, u64)>>, String> {
    let result = (|| {
        let mut header = [0; 12];
        let bytes_read = file
            .read(&mut header)
            .map_err(|error| format!("No se pudo leer el encabezado WAV: {error}"))?;
        if bytes_read != header.len() || &header[..4] != b"RIFF" || &header[8..] != b"WAVE" {
            return Ok(None);
        }

        let declared_riff_end = 8 + u32::from_le_bytes(header[4..8].try_into().unwrap()) as u64;
        let file_length = file
            .metadata()
            .map_err(|error| format!("No se pudo consultar el archivo WAV: {error}"))?
            .len();
        if declared_riff_end < 12 || declared_riff_end.saturating_sub(file_length) > 8 {
            return Ok(None);
        }
        let riff_end = declared_riff_end.min(file_length);

        let mut position = 12_u64;
        let mut format = None;
        let mut data_chunks = Vec::new();
        while position + 8 <= riff_end {
            file.seek(SeekFrom::Start(position))
                .map_err(|error| format!("No se pudo recorrer el archivo WAV: {error}"))?;
            let mut chunk_header = [0; 8];
            file.read_exact(&mut chunk_header)
                .map_err(|error| format!("No se pudo leer un bloque WAV: {error}"))?;
            let chunk_length = u32::from_le_bytes(chunk_header[4..8].try_into().unwrap()) as u64;
            let data_offset = position + 8;
            let data_end = data_offset
                .checked_add(chunk_length)
                .ok_or_else(|| "El tamaño de un bloque WAV no es válido".to_owned())?;
            if data_end > riff_end {
                return Ok(None);
            }

            match &chunk_header[..4] {
                b"fmt " if chunk_length >= 2 => {
                    let mut format_tag = [0; 2];
                    file.read_exact(&mut format_tag)
                        .map_err(|error| format!("No se pudo leer el formato WAV: {error}"))?;
                    format = Some(u16::from_le_bytes(format_tag));
                }
                b"data" => data_chunks.push((data_offset, chunk_length)),
                _ => {}
            }

            position = data_end + (chunk_length & 1);
        }

        let is_mpeg_wave = matches!(format, Some(0x0050 | 0x0055));
        let has_mpeg_audio_data = format.is_some_and(|tag| {
            !matches!(tag, 0x0001 | 0x0002 | 0x0003 | 0x0006 | 0x0007 | 0x0011)
                && data_chunks
                    .iter()
                    .find(|(_, length)| *length >= 4)
                    .is_some_and(|(offset, _)| has_mpeg_audio_header(file, *offset))
        });
        if (is_mpeg_wave || has_mpeg_audio_data) && !data_chunks.is_empty() {
            Ok(Some(data_chunks))
        } else {
            Ok(None)
        }
    })();

    file.seek(SeekFrom::Start(0))
        .map_err(|error| format!("No se pudo volver al inicio del archivo WAV: {error}"))?;
    result
}

fn has_mpeg_audio_header(file: &mut File, offset: u64) -> bool {
    let mut bytes = [0; 4];
    if file.seek(SeekFrom::Start(offset)).is_err() || file.read_exact(&mut bytes).is_err() {
        return false;
    }

    let header = u32::from_be_bytes(bytes);
    let sync = header >> 21;
    let version = (header >> 19) & 0b11;
    let layer = (header >> 17) & 0b11;
    let bitrate_index = (header >> 12) & 0b1111;
    let sample_rate_index = (header >> 10) & 0b11;

    sync == 0b11111111111
        && version != 0b01
        && layer != 0
        && bitrate_index != 0
        && bitrate_index != 0b1111
        && sample_rate_index != 0b11
}

#[cfg(test)]
mod tests {
    use super::{FeatureBuilder, MpegWaveSource, decode_audio_file, find_mpeg_wave_data};
    use std::{
        fs::File,
        io::{Read, Seek, SeekFrom, Write},
    };

    #[test]
    fn builds_bounded_features_from_streamed_samples() {
        let sample_rate = 2_000;
        let mut builder = FeatureBuilder::new(sample_rate);
        for index in 0..sample_rate * 2 {
            let sample = if index < sample_rate { 0.1 } else { 0.8 };
            builder.push_frame(&[sample]);
        }

        let features = builder.finish();
        assert_eq!(features.intensity_curve.len(), 20);
        assert_eq!(features.flux_by_point.len(), 20);
        assert!(features.intensity_curve.iter().all(|point| {
            point.intensity.is_finite() && (0.0..=1.0).contains(&point.intensity)
        }));
        assert!(features.flux_by_point.iter().any(|flux| *flux > 0.0));
    }

    #[test]
    fn decodes_a_wave_file_without_retaining_pcm() {
        let sample_rate = 2_000_u32;
        let samples = (0..sample_rate * 2)
            .map(|index| {
                let amplitude = if index < sample_rate { 0.1 } else { 0.8 };
                (amplitude * i16::MAX as f32) as i16
            })
            .collect::<Vec<_>>();
        let data_len = (samples.len() * std::mem::size_of::<i16>()) as u32;
        let path =
            std::env::temp_dir().join(format!("bubaudio-analysis-{}.wav", std::process::id()));

        {
            let mut file = File::create(&path).unwrap();
            file.write_all(b"RIFF").unwrap();
            file.write_all(&(36 + data_len).to_le_bytes()).unwrap();
            file.write_all(b"WAVEfmt ").unwrap();
            file.write_all(&16_u32.to_le_bytes()).unwrap();
            file.write_all(&1_u16.to_le_bytes()).unwrap();
            file.write_all(&1_u16.to_le_bytes()).unwrap();
            file.write_all(&sample_rate.to_le_bytes()).unwrap();
            file.write_all(&(sample_rate * 2).to_le_bytes()).unwrap();
            file.write_all(&2_u16.to_le_bytes()).unwrap();
            file.write_all(&16_u16.to_le_bytes()).unwrap();
            file.write_all(b"data").unwrap();
            file.write_all(&data_len.to_le_bytes()).unwrap();
            for sample in samples {
                file.write_all(&sample.to_le_bytes()).unwrap();
            }
        }

        let features = decode_audio_file(&path).unwrap();
        std::fs::remove_file(path).unwrap();
        assert_eq!(features.intensity_curve.len(), 20);
        assert!(features.flux_by_point.iter().any(|flux| *flux > 0.0));
    }

    #[test]
    fn reads_mpeg_audio_data_from_wave_chunks_as_a_stream() {
        let path =
            std::env::temp_dir().join(format!("bubaudio-mpeg-wave-{}.wav", std::process::id()));
        let first_chunk = [0xff, 0xfb, 0x90];
        let second_chunk = [0x64, 0x12, 0x34];

        {
            let mut file = File::create(&path).unwrap();
            let mut chunks = Vec::new();
            for (name, data) in [
                (b"fmt ".as_slice(), [0x55, 0x00].as_slice()),
                (b"data".as_slice(), first_chunk.as_slice()),
                (b"data".as_slice(), second_chunk.as_slice()),
            ] {
                chunks.extend_from_slice(name);
                chunks.extend_from_slice(&(data.len() as u32).to_le_bytes());
                chunks.extend_from_slice(data);
                if data.len() % 2 != 0 {
                    chunks.push(0);
                }
            }

            file.write_all(b"RIFF").unwrap();
            file.write_all(&((12 + chunks.len()) as u32).to_le_bytes())
                .unwrap();
            file.write_all(b"WAVE").unwrap();
            file.write_all(&chunks).unwrap();
        }

        let mut file = File::open(&path).unwrap();
        let chunks = find_mpeg_wave_data(&mut file).unwrap().unwrap();
        let mut source = MpegWaveSource::new(file, chunks);
        let mut data = Vec::new();
        source.read_to_end(&mut data).unwrap();
        assert_eq!(data, [first_chunk, second_chunk].concat());
        source.seek(SeekFrom::Start(3)).unwrap();
        let mut remainder = Vec::new();
        source.read_to_end(&mut remainder).unwrap();
        assert_eq!(remainder, second_chunk);

        std::fs::remove_file(path).unwrap();
    }

    #[test]
    fn recognizes_mpeg_frames_in_waves_with_nonstandard_format_tags() {
        let path =
            std::env::temp_dir().join(format!("bubaudio-mpeg-wave-tag-{}.wav", std::process::id()));
        let mpeg_header = [0xff, 0xfb, 0x90, 0x64];
        let mut file = File::create(&path).unwrap();
        let mut chunks = Vec::new();
        for (name, data) in [
            (b"fmt ".as_slice(), [0x34, 0x12].as_slice()),
            (b"data".as_slice(), mpeg_header.as_slice()),
        ] {
            chunks.extend_from_slice(name);
            chunks.extend_from_slice(&(data.len() as u32).to_le_bytes());
            chunks.extend_from_slice(data);
        }
        file.write_all(b"RIFF").unwrap();
        file.write_all(&((4 + chunks.len()) as u32).to_le_bytes())
            .unwrap();
        file.write_all(b"WAVE").unwrap();
        file.write_all(&chunks).unwrap();
        drop(file);

        let mut file = File::open(&path).unwrap();
        assert!(find_mpeg_wave_data(&mut file).unwrap().is_some());
        std::fs::remove_file(path).unwrap();
    }
}
