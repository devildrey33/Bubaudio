use rustfft::{FftPlanner, num_complex::Complex};
use serde::Serialize;
use std::{
    fs::File,
    path::{Path, PathBuf},
};
use symphonia::{
    core::{
        codecs::audio::AudioDecoderOptions,
        errors::Error,
        formats::{FormatOptions, TrackType, probe::Hint},
        io::MediaSourceStream,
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
    let file = File::open(path).map_err(|error| format!("No se pudo abrir el audio: {error}"))?;
    let source = MediaSourceStream::new(Box::new(file), Default::default());
    let mut hint = Hint::new();
    if let Some(extension) = path.extension().and_then(|value| value.to_str()) {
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

#[cfg(test)]
mod tests {
    use super::{FeatureBuilder, decode_audio_file};
    use std::{fs::File, io::Write};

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
}
