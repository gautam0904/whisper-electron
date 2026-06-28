import sys
import queue
import json
import sounddevice as sd
from vosk import Model, KaldiRecognizer

q = queue.Queue()

def callback(indata, frames, time, status):
    if status:
        print(status, file=sys.stderr)
    q.put(bytes(indata))

def main():
    try:
        # Load the Indian English model automatically for optimal speed and accuracy
        model = Model(model_name="vosk-model-small-en-in-0.4")
        
        # Determine device
        device_index = None
        if len(sys.argv) > 1:
            device_name = sys.argv[1]
            devices = sd.query_devices()
            for i, dev in enumerate(devices):
                if device_name.lower() in dev['name'].lower():
                    device_index = i
                    break

        device_info = sd.query_devices(device_index, 'input')
        samplerate = int(device_info['default_samplerate'])

        rec = KaldiRecognizer(model, samplerate)
        rec.SetWords(True)

        print("[STT STDERR] Started native Vosk engine.", file=sys.stderr)

        with sd.RawInputStream(samplerate=samplerate, blocksize=8000, device=device_index, dtype='int16', channels=1, callback=callback):
            while True:
                data = q.get()
                if rec.AcceptWaveform(data):
                    res = json.loads(rec.Result())
                    if res.get('text', ''):
                        print(f"FINAL: {res['text']}", flush=True)
                else:
                    res = json.loads(rec.PartialResult())
                    if res.get('partial', ''):
                        print(f"PARTIAL: {res['partial']}", flush=True)

    except Exception as e:
        print(f"Error: {e}", file=sys.stderr)

if __name__ == '__main__':
    main()
