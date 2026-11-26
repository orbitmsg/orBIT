import { useState, useRef, useCallback, useEffect } from 'react';
import { useChatStore } from '../store/useChatStore';
import { useDevicePermissionStore } from '../store/useDevicePermissionStore';
import { convertWebMOpusToOgg } from '../utils/oggRemuxer';

export interface RecordedAudioData {
  blob: Blob;
  duration: number;
  waveform: number[];
}

export type RecorderStatus = 'idle' | 'recording' | 'paused';

export function useAudioRecorder() {
  const [status, setStatus] = useState<RecorderStatus>('idle');
  const [recordingTime, setRecordingTime] = useState<number>(0);
  const [amplitude, setAmplitude] = useState<number>(0);
  const [draftBlob, setDraftBlob] = useState<Blob | null>(null);
  const [draftUrl, setDraftUrl] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerIntervalRef = useRef<number | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const samplesRef = useRef<number[]>([]);

  // Cleanup draft URL when updated or unmounted
  useEffect(() => {
    return () => {
      if (draftUrl) {
        URL.revokeObjectURL(draftUrl);
      }
    };
  }, [draftUrl]);

  const cleanupAudioContext = useCallback(() => {
    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
      audioContextRef.current.close().catch(() => {});
      audioContextRef.current = null;
    }
    analyserRef.current = null;
  }, []);

  const cleanupStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  }, []);

  const clearTimer = useCallback(() => {
    if (timerIntervalRef.current) {
      clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }
  }, []);

  const computeNormalizedWaveform = useCallback((rawSamples: number[], targetBars = 49): number[] => {
    if (rawSamples.length === 0) {
      return new Array(targetBars).fill(8);
    }

    const result: number[] = [];
    const step = rawSamples.length / targetBars;

    for (let i = 0; i < targetBars; i++) {
      const start = Math.floor(i * step);
      const end = Math.max(start + 1, Math.min(rawSamples.length, Math.ceil((i + 1) * step)));
      let sum = 0;
      let peak = 0;
      let count = 0;
      for (let j = start; j < end; j++) {
        const val = rawSamples[j];
        if (val > peak) peak = val;
        sum += val;
        count++;
      }
      const avg = count > 0 ? sum / count : 0;
      result.push(peak * 0.65 + avg * 0.35);
    }

    const maxVal = Math.max(...result, 1);
    return result.map((v) => Math.max(8, Math.min(100, Math.round(Math.pow(v / maxVal, 0.75) * 100))));
  }, []);

  const startRecording = useCallback(async () => {
    try {
      const micGranted = await useDevicePermissionStore.getState().requestPermission('microphone');
      if (!micGranted) {
        setStatus('idle');
        return;
      }
      cleanupStream();
      cleanupAudioContext();
      clearTimer();

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          noiseSuppression: true,
          echoCancellation: true,
          autoGainControl: true,
          channelCount: 1,
          sampleRate: 48000,
        },
      });
      streamRef.current = stream;

      const recordStream = stream;

      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      const audioCtx = new AudioCtx();
      audioContextRef.current = audioCtx;
      const source = audioCtx.createMediaStreamSource(recordStream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 128;
      analyserRef.current = analyser;
      source.connect(analyser);

      let mimeType = '';
      if (MediaRecorder.isTypeSupported('audio/ogg;codecs=opus')) {
        mimeType = 'audio/ogg;codecs=opus';
      } else if (MediaRecorder.isTypeSupported('audio/ogg')) {
        mimeType = 'audio/ogg';
      } else if (MediaRecorder.isTypeSupported('audio/webm;codecs=opus')) {
        mimeType = 'audio/webm;codecs=opus';
      } else if (MediaRecorder.isTypeSupported('audio/webm')) {
        mimeType = 'audio/webm';
      } else if (MediaRecorder.isTypeSupported('audio/mp4')) {
        mimeType = 'audio/mp4';
      }

      const recorderOptions: MediaRecorderOptions = {
        audioBitsPerSecond: 32000,
      };
      if (mimeType) {
        recorderOptions.mimeType = mimeType;
      }

      const mediaRecorder = new MediaRecorder(recordStream, recorderOptions);
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];
      samplesRef.current = [];

      mediaRecorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      mediaRecorder.start(100);

      setStatus('recording');
      useChatStore.getState().setIsRecordingVoice(true);
      setRecordingTime(0);
      setDraftBlob(null);
      if (draftUrl) {
        URL.revokeObjectURL(draftUrl);
        setDraftUrl(null);
      }

      const startTime = Date.now();
      timerIntervalRef.current = window.setInterval(() => {
        setRecordingTime((Date.now() - startTime) / 1000);
      }, 50);

      // Amplitude analyzer loop with low-pass smoothing & throttled React updates
      const dataArray = new Uint8Array(analyser.frequencyBinCount);
      let lastUIUpdate = 0;
      let currentSmoothed = 0;

      const updateAmplitude = () => {
        if (analyserRef.current) {
          analyserRef.current.getByteFrequencyData(dataArray);
          let sum = 0;
          for (let i = 0; i < dataArray.length; i++) {
            sum += dataArray[i];
          }
          const avg = sum / dataArray.length;
          const rawNormalized = Math.min(100, Math.round((avg / 128) * 100));

          // Low-pass filter for smooth motion
          currentSmoothed = currentSmoothed * 0.7 + rawNormalized * 0.3;
          const smoothedValue = Math.round(currentSmoothed);

          samplesRef.current.push(smoothedValue);

          const now = Date.now();
          if (now - lastUIUpdate > 40) { // ~25 FPS UI state update rate for low CPU load
            setAmplitude(smoothedValue);
            lastUIUpdate = now;
          }
        }
        animFrameRef.current = requestAnimationFrame(updateAmplitude);
      };
      updateAmplitude();
    } catch (err) {
      console.error('Failed to start recording:', err);
      cancelRecording();
      throw err;
    }
  }, [cleanupAudioContext, cleanupStream, clearTimer, draftUrl]);

  const pauseRecording = useCallback(() => {
    if (mediaRecorderRef.current && status === 'recording') {
      mediaRecorderRef.current.pause();
      clearTimer();
      if (animFrameRef.current) {
        cancelAnimationFrame(animFrameRef.current);
        animFrameRef.current = null;
      }
      setStatus('paused');
      const mimeType = mediaRecorderRef.current.mimeType || 'audio/ogg;codecs=opus';
      const blob = new Blob(audioChunksRef.current, { type: mimeType });
      setDraftBlob(blob);
      const url = URL.createObjectURL(blob);
      setDraftUrl(url);
    }
  }, [clearTimer, status]);

  const resumeRecording = useCallback(() => {
    if (mediaRecorderRef.current && status === 'paused') {
      mediaRecorderRef.current.resume();
      setStatus('recording');

      const currentSecs = recordingTime;
      const startTime = Date.now() - currentSecs * 1000;
      timerIntervalRef.current = window.setInterval(() => {
        setRecordingTime((Date.now() - startTime) / 1000);
      }, 50);

      const dataArray = new Uint8Array(analyserRef.current?.frequencyBinCount || 64);
      const updateAmplitude = () => {
        if (analyserRef.current) {
          analyserRef.current.getByteFrequencyData(dataArray);
          let sum = 0;
          for (let i = 0; i < dataArray.length; i++) {
            sum += dataArray[i];
          }
          const avg = sum / dataArray.length;
          const normalized = Math.min(100, Math.round((avg / 128) * 100));
          setAmplitude(normalized);
          samplesRef.current.push(normalized);
        }
        animFrameRef.current = requestAnimationFrame(updateAmplitude);
      };
      updateAmplitude();
    }
  }, [recordingTime, status]);

  const stopRecording = useCallback(async (): Promise<RecordedAudioData | null> => {
    return new Promise((resolve) => {
      const recorder = mediaRecorderRef.current;
      if (!recorder || recorder.state === 'inactive') {
        if (draftBlob) {
          (async () => {
            let finalBlob = draftBlob;
            try {
              const ab = await draftBlob.arrayBuffer();
              const oggBytes = convertWebMOpusToOgg(new Uint8Array(ab));
              if (oggBytes && oggBytes.length > 0) {
                finalBlob = new Blob([oggBytes as unknown as BlobPart], { type: 'audio/ogg;codecs=opus' });
              }
            } catch {}
            const waveform = computeNormalizedWaveform(samplesRef.current);
            const finalDuration = Math.max(0.5, recordingTime);
            cleanupStream();
            cleanupAudioContext();
            clearTimer();
            setStatus('idle');
            resolve({ blob: finalBlob, duration: finalDuration, waveform });
          })();
          return;
        }
        resolve(null);
        return;
      }

      recorder.onstop = async () => {
        const rawBlob = new Blob(audioChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        let finalBlob = rawBlob;
        try {
          const ab = await rawBlob.arrayBuffer();
          const oggBytes = convertWebMOpusToOgg(new Uint8Array(ab));
          if (oggBytes && oggBytes.length > 0) {
            finalBlob = new Blob([oggBytes as unknown as BlobPart], { type: 'audio/ogg;codecs=opus' });
          }
        } catch {}

        const waveform = computeNormalizedWaveform(samplesRef.current);
        const finalDuration = Math.max(0.5, recordingTime);

        cleanupStream();
        cleanupAudioContext();
        clearTimer();
        setStatus('idle');
        useChatStore.getState().setIsRecordingVoice(false);
        setRecordingTime(0);
        setAmplitude(0);
        setDraftBlob(null);

        resolve({ blob: finalBlob, duration: finalDuration, waveform });
      };

      recorder.stop();
    });
  }, [cleanupAudioContext, cleanupStream, clearTimer, computeNormalizedWaveform, draftBlob, recordingTime]);

  const cancelRecording = useCallback(() => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    cleanupStream();
    cleanupAudioContext();
    clearTimer();
    setStatus('idle');
    useChatStore.getState().setIsRecordingVoice(false);
    setRecordingTime(0);
    setAmplitude(0);
    setDraftBlob(null);
    if (draftUrl) {
      URL.revokeObjectURL(draftUrl);
      setDraftUrl(null);
    }
    audioChunksRef.current = [];
    samplesRef.current = [];
  }, [cleanupAudioContext, cleanupStream, clearTimer, draftUrl]);

  useEffect(() => {
    const handleGlobalCancel = () => {
      cancelRecording();
    };
    window.addEventListener('orbita:cancel-voice-recording', handleGlobalCancel);
    return () => {
      window.removeEventListener('orbita:cancel-voice-recording', handleGlobalCancel);
    };
  }, [cancelRecording]);

  useEffect(() => {
    return () => {
      useChatStore.getState().setIsRecordingVoice(false);
    };
  }, []);

  return {
    status,
    isRecording: status === 'recording',
    isPaused: status === 'paused',
    recordingTime,
    amplitude,
    draftBlob,
    draftUrl,
    startRecording,
    pauseRecording,
    resumeRecording,
    stopRecording,
    cancelRecording,
  };
}
