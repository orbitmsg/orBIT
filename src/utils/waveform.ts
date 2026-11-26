const decodedWaveformCache = new Map<string, number[]>();
const MAX_WAVEFORM_CACHE = 200;

export function interpolateWaveform(samples: number[], targetCount: number): number[] {
  if (targetCount <= 0) return [];
  if (!samples || samples.length === 0) {
    return new Array(targetCount).fill(8);
  }
  const sourceCount = samples.length;
  if (sourceCount === targetCount) {
    return samples.map((v) => Math.max(8, Math.min(100, Math.round(v))));
  }

  const maxRaw = Math.max(...samples, 1);
  const scale = maxRaw <= 31 ? 100 / 31 : 1;
  const normalized = samples.map((v) => Math.max(0, Math.min(100, v * scale)));
  const result = new Array<number>(targetCount);

  if (sourceCount > targetCount) {
    const step = sourceCount / targetCount;
    for (let i = 0; i < targetCount; i++) {
      const start = Math.floor(i * step);
      const end = Math.max(start + 1, Math.min(sourceCount, Math.ceil((i + 1) * step)));
      let peak = 0;
      let sum = 0;
      for (let j = start; j < end; j++) {
        const val = normalized[j];
        if (val > peak) peak = val;
        sum += val;
      }
      const avg = sum / (end - start);
      const blended = peak * 0.65 + avg * 0.35;
      result[i] = Math.max(8, Math.min(100, Math.round(blended)));
    }
    return result;
  }

  const ratio = (sourceCount - 1) / Math.max(1, targetCount - 1);
  for (let i = 0; i < targetCount; i++) {
    const pos = i * ratio;
    const low = Math.floor(pos);
    const high = Math.min(sourceCount - 1, Math.ceil(pos));
    const frac = pos - low;
    const val = normalized[low] * (1 - frac) + normalized[high] * frac;
    result[i] = Math.max(8, Math.min(100, Math.round(val)));
  }
  return result;
}

export function sampleWaveformAmplitude(bars: number[], ratio: number): number {
  if (!bars || bars.length === 0) return 0.2;
  const clamped = Math.max(0, Math.min(1, ratio));
  const pos = clamped * (bars.length - 1);
  const idx = Math.floor(pos);
  const nextIdx = Math.min(bars.length - 1, idx + 1);
  const frac = pos - idx;
  const smoothFrac = frac * frac * (3 - 2 * frac);
  const val = bars[idx] * (1 - smoothFrac) + bars[nextIdx] * smoothFrac;
  return Math.max(0.05, Math.min(1, val / 100));
}

export async function decodeAudioWaveform(
  blobUrl: string,
  cacheKey: string,
  targetCount = 49
): Promise<number[] | null> {
  if (!blobUrl) return null;
  const fullKey = `${cacheKey}:${targetCount}`;
  const cached = decodedWaveformCache.get(fullKey);
  if (cached) return cached;

  let audioCtx: AudioContext | null = null;
  try {
    const response = await fetch(blobUrl);
    const buffer = await response.arrayBuffer();
    if (!buffer || buffer.byteLength === 0) return null;

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    audioCtx = new AudioCtx();
    const audioBuffer = await audioCtx.decodeAudioData(buffer.slice(0));
    const channelData = audioBuffer.getChannelData(0);
    if (!channelData || channelData.length === 0) return null;

    const totalSamples = channelData.length;
    const blockSize = Math.max(1, Math.floor(totalSamples / targetCount));
    const rawPeaks = new Array<number>(targetCount);

    for (let i = 0; i < targetCount; i++) {
      const start = i * blockSize;
      const end = Math.min(totalSamples, start + blockSize);
      const stride = Math.max(1, Math.floor((end - start) / 64));
      let sumSq = 0;
      let peak = 0;
      let count = 0;
      for (let j = start; j < end; j += stride) {
        const abs = Math.abs(channelData[j]);
        if (abs > peak) peak = abs;
        sumSq += abs * abs;
        count++;
      }
      const rms = count > 0 ? Math.sqrt(sumSq / count) : 0;
      rawPeaks[i] = peak * 0.5 + rms * 0.5;
    }

    const maxPeak = Math.max(...rawPeaks, 0.001);
    const waveform = rawPeaks.map((v) => {
      const scaled = Math.pow(v / maxPeak, 0.72) * 100;
      return Math.max(8, Math.min(100, Math.round(scaled)));
    });

    if (decodedWaveformCache.size >= MAX_WAVEFORM_CACHE) {
      const firstKey = decodedWaveformCache.keys().next().value;
      if (firstKey !== undefined) {
        decodedWaveformCache.delete(firstKey);
      }
    }
    decodedWaveformCache.set(fullKey, waveform);
    return waveform;
  } catch {
    return null;
  } finally {
    if (audioCtx && audioCtx.state !== 'closed') {
      audioCtx.close().catch(() => {});
    }
  }
}
