use napi::bindgen_prelude::*;
use std::collections::HashMap;
use std::f32::consts::PI;
use std::sync::{Mutex, OnceLock};

const FFT_SIZE: usize = 512;
const HOP_SIZE: usize = 256;
const BINS: usize = FFT_SIZE / 2 + 1;

struct DenoiserSession {
    hp_prev_x: f32,
    hp_prev_y: f32,
    input_ring: Vec<f32>,
    overlap_out: Vec<f32>,
    noise_psd: [f32; BINS],
    prev_gain: [f32; BINS],
    hann: [f32; FFT_SIZE],
    frames_seen: u32,
}

impl DenoiserSession {
    fn new() -> Self {
        let mut hann = [0.0f32; FFT_SIZE];
        for (i, w) in hann.iter_mut().enumerate() {
            *w = 0.5 * (1.0 - (2.0 * PI * (i as f32) / (FFT_SIZE as f32)).cos());
        }
        Self {
            hp_prev_x: 0.0,
            hp_prev_y: 0.0,
            input_ring: vec![0.0; HOP_SIZE],
            overlap_out: vec![0.0; HOP_SIZE],
            noise_psd: [1e-4; BINS],
            prev_gain: [1.0; BINS],
            hann,
            frames_seen: 0,
        }
    }

    fn highpass_sample(&mut self, x: f32) -> f32 {
        let y = 0.985 * (self.hp_prev_y + x - self.hp_prev_x);
        self.hp_prev_x = x;
        self.hp_prev_y = y;
        y
    }

    fn process_hop(&mut self, hop: &[f32; HOP_SIZE], strength: f32) -> [f32; HOP_SIZE] {
        let mut re = [0.0f32; FFT_SIZE];
        let mut im = [0.0f32; FFT_SIZE];

        for i in 0..HOP_SIZE {
            re[i] = self.input_ring[i] * self.hann[i];
            re[HOP_SIZE + i] = hop[i] * self.hann[HOP_SIZE + i];
        }
        self.input_ring.copy_from_slice(hop);

        fft_radix2(&mut re, &mut im, false);

        self.frames_seen = self.frames_seen.saturating_add(1);
        let init_phase = self.frames_seen <= 8;
        let floor_gain = (1.0 - 0.85 * strength).clamp(0.08, 1.0);

        let mut frame_energy = 0.0f32;
        for k in 1..BINS {
            frame_energy += re[k] * re[k] + im[k] * im[k];
        }
        let avg_noise_energy: f32 = self.noise_psd[1..].iter().sum();
        let is_speech_frame = !init_phase && frame_energy > avg_noise_energy * 2.4;

        for k in 0..BINS {
            let pwr = re[k] * re[k] + im[k] * im[k];
            if init_phase {
                self.noise_psd[k] = if self.frames_seen == 1 {
                    pwr.max(1e-7)
                } else {
                    0.75 * self.noise_psd[k] + 0.25 * pwr.max(1e-7)
                };
            } else if pwr < self.noise_psd[k] {
                self.noise_psd[k] = 0.82 * self.noise_psd[k] + 0.18 * pwr.max(1e-7);
            } else if !is_speech_frame {
                self.noise_psd[k] = 0.96 * self.noise_psd[k] + 0.04 * pwr;
            } else {
                self.noise_psd[k] = 0.997 * self.noise_psd[k] + 0.003 * pwr;
            }

            let noise = self.noise_psd[k] * (1.0 + 1.6 * strength);
            let snr = (pwr - noise).max(0.0) / (pwr + 1e-9);
            let raw_gain = snr.sqrt().clamp(floor_gain, 1.0);
            let gain = 0.65 * self.prev_gain[k] + 0.35 * raw_gain;
            self.prev_gain[k] = gain;

            re[k] *= gain;
            im[k] *= gain;
            if k > 0 && k < FFT_SIZE / 2 {
                let mirror = FFT_SIZE - k;
                re[mirror] *= gain;
                im[mirror] *= gain;
            }
        }

        fft_radix2(&mut re, &mut im, true);

        let mut out = [0.0f32; HOP_SIZE];
        for i in 0..HOP_SIZE {
            let synth_first = re[i] * self.hann[i];
            out[i] = (self.overlap_out[i] + synth_first).clamp(-1.0, 1.0);
            self.overlap_out[i] = re[HOP_SIZE + i] * self.hann[HOP_SIZE + i];
        }
        out
    }

    fn process_slice(&mut self, samples: &[f32], strength: f32) -> Vec<f32> {
        let len = samples.len();
        if len == 0 {
            return Vec::new();
        }
        let mut hp = Vec::with_capacity(len);
        for &s in samples {
            hp.push(self.highpass_sample(s));
        }

        let mut out = Vec::with_capacity(len);
        let mut pos = 0usize;
        while pos + HOP_SIZE <= len {
            let mut hop = [0.0f32; HOP_SIZE];
            hop.copy_from_slice(&hp[pos..pos + HOP_SIZE]);
            let processed = self.process_hop(&hop, strength);
            out.extend_from_slice(&processed);
            pos += HOP_SIZE;
        }
        if pos < len {
            out.extend_from_slice(&hp[pos..]);
        }
        out
    }
}

fn fft_radix2(re: &mut [f32; FFT_SIZE], im: &mut [f32; FFT_SIZE], inverse: bool) {
    let n = FFT_SIZE;
    let mut j = 0usize;
    for i in 1..n {
        let mut bit = n >> 1;
        while j & bit != 0 {
            j ^= bit;
            bit >>= 1;
        }
        j ^= bit;
        if i < j {
            re.swap(i, j);
            im.swap(i, j);
        }
    }

    let sign = if inverse { 1.0f32 } else { -1.0f32 };
    let mut len = 2usize;
    while len <= n {
        let half = len >> 1;
        let angle = sign * 2.0 * PI / (len as f32);
        let wlen_re = angle.cos();
        let wlen_im = angle.sin();
        let mut start = 0usize;
        while start < n {
            let mut w_re = 1.0f32;
            let mut w_im = 0.0f32;
            for k in 0..half {
                let u_idx = start + k;
                let v_idx = u_idx + half;
                let t_re = re[v_idx] * w_re - im[v_idx] * w_im;
                let t_im = re[v_idx] * w_im + im[v_idx] * w_re;
                re[v_idx] = re[u_idx] - t_re;
                im[v_idx] = im[u_idx] - t_im;
                re[u_idx] += t_re;
                im[u_idx] += t_im;
                let next_w_re = w_re * wlen_re - w_im * wlen_im;
                w_im = w_re * wlen_im + w_im * wlen_re;
                w_re = next_w_re;
            }
            start += len;
        }
        len <<= 1;
    }

    if inverse {
        let scale = 1.0f32 / (n as f32);
        for i in 0..n {
            re[i] *= scale;
            im[i] *= scale;
        }
    }
}

static DENOISER_SESSIONS: OnceLock<Mutex<HashMap<String, DenoiserSession>>> = OnceLock::new();

fn get_denoiser_map() -> &'static Mutex<HashMap<String, DenoiserSession>> {
    DENOISER_SESSIONS.get_or_init(|| Mutex::new(HashMap::new()))
}

#[napi]
pub fn process_audio_waveform(data: Buffer, num_bars: u32) -> Result<Vec<f64>> {
    let bytes = data.as_ref();
    let bars = if num_bars == 0 { 64 } else { num_bars as usize };
    if bytes.is_empty() {
        return Ok(vec![0.1; bars]);
    }

    let sample_count = bytes.len() / 2;
    if sample_count == 0 {
        return Ok(vec![0.1; bars]);
    }

    let chunk_size = (sample_count / bars).max(1);
    let mut peaks: Vec<f64> = Vec::with_capacity(bars);

    for i in 0..bars {
        let start_sample = i * chunk_size;
        let end_sample = ((i + 1) * chunk_size).min(sample_count);
        let mut sum_squares: f64 = 0.0;
        let mut count: f64 = 0.0;

        for s in start_sample..end_sample {
            let byte_idx = s * 2;
            if byte_idx + 1 < bytes.len() {
                let sample = i16::from_le_bytes([bytes[byte_idx], bytes[byte_idx + 1]]) as f64;
                sum_squares += sample * sample;
                count += 1.0;
            }
        }

        let rms = if count > 0.0 {
            (sum_squares / count).sqrt() / 32768.0
        } else {
            0.05
        };

        peaks.push(rms);
    }

    let max_peak = peaks.iter().cloned().fold(0.0f64, f64::max);
    let normalized = if max_peak > 0.001 {
        peaks.into_iter().map(|p| (p / max_peak).clamp(0.08, 1.0)).collect()
    } else {
        vec![0.1; bars]
    };

    Ok(normalized)
}

#[napi]
pub fn rust_detect_voice_activity(samples: Float32Array, threshold: Option<f64>) -> bool {
    let thresh = threshold.unwrap_or(0.006) as f32;
    let s = samples.as_ref();
    if s.is_empty() {
        return false;
    }
    let mut max_abs: f32 = 0.0;
    let mut sum_sq: f32 = 0.0;
    for &val in s {
        let abs_val = val.abs();
        if abs_val > max_abs {
            max_abs = abs_val;
        }
        sum_sq += val * val;
    }
    let rms = sum_sq / (s.len() as f32);
    let thresh_sq = thresh * thresh;
    max_abs >= thresh || rms >= thresh_sq
}

#[napi]
pub fn rust_denoise_audio_frame(
    samples: Float32Array,
    session_id: Option<String>,
    strength: Option<f64>,
) -> Float32Array {
    let key = session_id.unwrap_or_else(|| "default".to_string());
    let str_val = (strength.unwrap_or(0.75) as f32).clamp(0.0, 1.0);
    let mut map = match get_denoiser_map().lock() {
        Ok(guard) => guard,
        Err(poisoned) => poisoned.into_inner(),
    };
    if map.len() > 32 && !map.contains_key(&key) {
        map.clear();
    }
    let session = map.entry(key).or_insert_with(DenoiserSession::new);
    let out = session.process_slice(samples.as_ref(), str_val);
    Float32Array::new(out)
}

#[napi]
pub fn rust_denoise_pcm16_buffer(
    pcm_data: Buffer,
    strength: Option<f64>,
) -> Buffer {
    let bytes = pcm_data.as_ref();
    if bytes.len() < 2 {
        return pcm_data;
    }
    let sample_count = bytes.len() / 2;
    let mut float_samples = Vec::with_capacity(sample_count);
    for i in 0..sample_count {
        let s = i16::from_le_bytes([bytes[i * 2], bytes[i * 2 + 1]]) as f32 / 32768.0;
        float_samples.push(s);
    }
    let str_val = (strength.unwrap_or(0.75) as f32).clamp(0.0, 1.0);
    let mut session = DenoiserSession::new();
    let cleaned = session.process_slice(&float_samples, str_val);
    let mut out_bytes = Vec::with_capacity(bytes.len());
    for s in cleaned {
        let clamped = (s * 32767.0).clamp(-32768.0, 32767.0) as i16;
        out_bytes.extend_from_slice(&clamped.to_le_bytes());
    }
    if bytes.len() % 2 == 1 {
        out_bytes.push(*bytes.last().unwrap());
    }
    out_bytes.into()
}

#[napi]
pub fn rust_reset_audio_denoiser(session_id: Option<String>) -> bool {
    let mut map = match get_denoiser_map().lock() {
        Ok(guard) => guard,
        Err(poisoned) => poisoned.into_inner(),
    };
    match session_id {
        Some(key) => {
            map.remove(&key);
        }
        None => {
            map.clear();
        }
    }
    true
}
