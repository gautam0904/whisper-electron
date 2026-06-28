import { useEffect, useState, useRef } from "react";
import { useOverlayStore } from "../../overlay/store/overlayStore";
export type SttErrorState = "none" | "not-allowed" | "network" | "no-key";

export function useSpeechRecognition(
    onResult: (text: string, isFinal: boolean) => void
) {
    const [isListening, setIsListening] = useState(false);
    const [volume, setVolume] = useState(0);
    const [errorState, setErrorState] = useState<SttErrorState>("none");

    const streamRef = useRef<MediaStream | null>(null);
    const audioCtxRef = useRef<AudioContext | null>(null);
    const monitorAudioRef = useRef<HTMLAudioElement | null>(null);
    
    const onResultRef = useRef(onResult);
    const isListeningRef = useRef(false);

    useEffect(() => {
        onResultRef.current = onResult;
    }, [onResult]);

    useEffect(() => {
        isListeningRef.current = isListening;
    }, [isListening]);

    const stopCleanup = () => {
        if (monitorAudioRef.current) {
            monitorAudioRef.current.pause();
            monitorAudioRef.current.srcObject = null;
            monitorAudioRef.current = null;
        }

        if (streamRef.current) {
            streamRef.current.getTracks().forEach(t => t.stop());
            streamRef.current = null;
        }

        if (audioCtxRef.current) {
            audioCtxRef.current.close();
            audioCtxRef.current = null;
        }

        setVolume(0);
        // @ts-ignore
        if (window.electronAPI) {
            // @ts-ignore
            window.electronAPI.invoke('stop_speech');
            // @ts-ignore
            window.electronAPI.removeListener('speech-partial');
            // @ts-ignore
            window.electronAPI.removeListener('speech-final');
        }
    };

    const startSpeech = async () => {
        if (isListeningRef.current) return;
        setErrorState("none");

        const { audioSource } = useOverlayStore.getState();
        const isMeeting = audioSource === "meeting";

        let deviceId: string | undefined = undefined;
        let speakerId: string | undefined = undefined;

        if (isMeeting) {
            try {
                const devices = await navigator.mediaDevices.enumerateDevices();
                const blackholeInput = devices.find(d => d.kind === 'audioinput' && d.label.includes('BlackHole'));
                if (blackholeInput) {
                    deviceId = blackholeInput.deviceId;
                }
                const physicalSpeaker = devices.find(d => d.kind === 'audiooutput' && !d.label.includes('BlackHole'));
                if (physicalSpeaker) {
                    speakerId = physicalSpeaker.deviceId;
                }
            } catch (e) {
                console.error("[STT] Could not enumerate devices:", e);
            }
        }

        let stream: MediaStream;
        try {
            stream = await navigator.mediaDevices.getUserMedia({
                audio: {
                    echoCancellation: !isMeeting,
                    noiseSuppression: !isMeeting,
                    channelCount: 1,
                    sampleRate: 16000,
                    ...(deviceId ? { deviceId: { exact: deviceId } } : {})
                }
            });
            streamRef.current = stream;

            if (isMeeting && speakerId) {
                const monitorAudio = new Audio();
                monitorAudio.srcObject = stream;
                // @ts-ignore
                if (typeof monitorAudio.setSinkId === 'function') {
                    try {
                        // @ts-ignore
                        await monitorAudio.setSinkId(speakerId);
                        monitorAudio.play();
                        monitorAudioRef.current = monitorAudio;
                        console.log("[STT] Audio monitor routed to physical speakers.");
                    } catch (e) {
                        console.error("[STT] Failed to set sink ID for audio monitor:", e);
                    }
                }
            }
        } catch {
            setErrorState("not-allowed");
            return;
        }

        const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 16000 });
        audioCtxRef.current = audioCtx;

        const source = audioCtx.createMediaStreamSource(stream);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 256;
        
        source.connect(analyser);

        const dataArray = new Uint8Array(analyser.frequencyBinCount);

        const updateVolume = () => {
            if (!isListeningRef.current) return;
            analyser.getByteFrequencyData(dataArray);
            const avg = dataArray.reduce((a, v) => a + v, 0) / dataArray.length;
            setVolume(avg);
            requestAnimationFrame(updateVolume);
        };
        updateVolume();

        // Start Whisper Engine via IPC
        // @ts-ignore
        if (window.electronAPI) {
            // @ts-ignore
            window.electronAPI.invoke('start_speech', {});
            
            // @ts-ignore
            window.electronAPI.on('speech-partial', (text: string) => {
                if (onResultRef.current) onResultRef.current(text, false);
            });
            
            // @ts-ignore
            window.electronAPI.on('speech-final', (text: string) => {
                if (onResultRef.current) onResultRef.current(text, true);
            });
        }

        setIsListening(true);
    };

    const stopSpeech = () => {
        console.log("[STT] Stop requested");
        setIsListening(false);
        stopCleanup();
    };

    useEffect(() => {
        return () => {
            stopCleanup();
        };
    }, []);

    return { isListening, volume, errorState, startSpeech, stopSpeech };
}

export default useSpeechRecognition;
