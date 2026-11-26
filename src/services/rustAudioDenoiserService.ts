export interface DenoisedTrackHandle {
  track: MediaStreamTrack;
  cleanup: () => void;
}

export function createRustDenoisedAudioTrack(
  sourceTrack: MediaStreamTrack,
  options?: { sessionId?: string; strength?: number }
): DenoisedTrackHandle | null {
  if (typeof window === 'undefined' || !window.orbita?.rustDenoiseAudioFrame) {
    return null;
  }
  const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
  if (!AudioCtx) return null;

  const sessionId = options?.sessionId || `call_${Date.now()}`;
  const strength = options?.strength ?? 0.78;
  let audioCtx: AudioContext | null = null;
  let sourceNode: MediaStreamAudioSourceNode | null = null;
  let processor: ScriptProcessorNode | null = null;
  let destNode: MediaStreamAudioDestinationNode | null = null;
  let outputTrack: MediaStreamTrack | null = null;
  let isDisposed = false;
  let inFlight = false;
  let latestDenoised: Float32Array | null = null;

  try {
    audioCtx = new AudioCtx({ sampleRate: 48000 });
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }

    const inputStream = new MediaStream([sourceTrack]);
    sourceNode = audioCtx.createMediaStreamSource(inputStream);
    processor = audioCtx.createScriptProcessor(512, 1, 1);
    destNode = audioCtx.createMediaStreamDestination();

    processor.onaudioprocess = (event) => {
      if (isDisposed) return;
      const input = event.inputBuffer.getChannelData(0);
      const output = event.outputBuffer.getChannelData(0);

      if (latestDenoised && latestDenoised.length === output.length) {
        output.set(latestDenoised);
      } else {
        output.set(input);
      }

      if (!inFlight && window.orbita?.rustDenoiseAudioFrame) {
        inFlight = true;
        const copy = new Float32Array(input);
        window.orbita
          .rustDenoiseAudioFrame(copy, sessionId, strength)
          .then((res) => {
            if (!isDisposed && res && res.length === output.length) {
              latestDenoised = res instanceof Float32Array ? res : new Float32Array(res);
            }
          })
          .catch(() => {})
          .finally(() => {
            inFlight = false;
          });
      }
    };

    sourceNode.connect(processor);
    processor.connect(destNode);
    outputTrack = destNode.stream.getAudioTracks()[0] || null;
    if (!outputTrack) {
      throw new Error('Failed to create denoised output track');
    }

    const cleanup = () => {
      if (isDisposed) return;
      isDisposed = true;
      latestDenoised = null;
      try {
        if (processor) {
          processor.onaudioprocess = null;
          processor.disconnect();
        }
      } catch {}
      try {
        sourceNode?.disconnect();
      } catch {}
      try {
        destNode?.disconnect();
      } catch {}
      if (outputTrack) {
        try {
          outputTrack.stop();
        } catch {}
      }
      if (audioCtx && audioCtx.state !== 'closed') {
        audioCtx.close().catch(() => {});
      }
      audioCtx = null;
      sourceNode = null;
      processor = null;
      destNode = null;
      outputTrack = null;
      window.orbita?.rustResetAudioDenoiser?.(sessionId).catch(() => {});
    };

    return { track: outputTrack, cleanup };
  } catch {
    if (audioCtx && audioCtx.state !== 'closed') {
      audioCtx.close().catch(() => {});
    }
    window.orbita?.rustResetAudioDenoiser?.(sessionId).catch(() => {});
    return null;
  }
}

export async function denoisePcm16Buffer(
  pcmData: Uint8Array | ArrayBuffer,
  strength = 0.78
): Promise<Uint8Array> {
  if (typeof window !== 'undefined' && window.orbita?.rustDenoisePcm16) {
    try {
      const cleaned = await window.orbita.rustDenoisePcm16(pcmData, strength);
      if (cleaned) return cleaned;
    } catch {}
  }
  return pcmData instanceof Uint8Array ? pcmData : new Uint8Array(pcmData);
}
