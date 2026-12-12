"""One session per child process. PCM and speaker embeddings remain in memory."""
import base64
import json
import sys
import os
import platform
import numpy as np
from faster_whisper import WhisperModel
from opencc import OpenCC

class Speakers:
    def __init__(self, path):
        import sherpa_onnx as so
        self.encoder = so.SpeakerEmbeddingExtractor(so.SpeakerEmbeddingExtractorConfig(
            model=path, num_threads=2, debug=False, provider='cpu'))
        self.centers = []

    def match(self, audio):
        if len(audio) < 16000:
            return None
        stream = self.encoder.create_stream()
        stream.accept_waveform(sample_rate=16000, waveform=audio)
        stream.input_finished()
        if not self.encoder.is_ready(stream):
            return None
        vector = np.array(self.encoder.compute(stream))
        vector /= max(1e-9, np.linalg.norm(vector))
        if not self.centers:
            self.centers.append(vector)
            return 1
        scores = np.dot(self.centers, vector)
        k = int(scores.argmax())
        if scores[k] < .38:
            if len(self.centers) >= 6 or len(audio) < 24000:
                return None
            self.centers.append(vector)
            return len(self.centers)
        if scores[k] >= .52:
            mean = .8 * self.centers[k] + .2 * vector
            self.centers[k] = mean / max(1e-9, np.linalg.norm(mean))
        return k + 1

# 24 kHz -> 16 kHz, low pass before decimation.
taps = np.arange(-48, 49)
filt = np.sinc(taps * .31) * np.hamming(97)
filt = (filt * (2 / filt.sum())).astype(np.float32)

def convert(raw):
    pcm = np.frombuffer(raw, dtype='<i2')
    up = np.zeros(len(pcm)*2, dtype=np.float32)
    up[::2] = pcm.astype(np.float32) / 32768
    return np.convolve(up, filt, 'same')[::3].copy()

def send(data):
    print(json.dumps(data, ensure_ascii=False), flush=True)

if __name__ == '__main__':
    is_mps = os.environ.get('FORMA_ASR_DEVICE','mps' if platform.system()=='Darwin' and platform.machine()=='arm64' else 'cpu') == 'mps'
    engine = WhisperModel(sys.argv[1], device='mps' if is_mps else 'cpu', cpu_threads=6,
                          compute_type='float16' if is_mps else 'int8', local_files_only=True)
    speakers = Speakers(sys.argv[2]) if len(sys.argv) > 2 else None
    simplify = OpenCC('t2s')
    send({'ready':True})
    for line in sys.stdin:
        request = json.loads(line)
        audio = convert(base64.b64decode(request['audio']))
        if len(audio) < 6400:
            send({'text':''})
            continue
        region, _ = engine.transcribe(audio, language='zh', beam_size=3, temperature=0,
            initial_prompt='以下是普通话访谈，使用简体中文。'+request['hints'],
            condition_on_previous_text=False, without_timestamps=True, no_speech_threshold=.55,
            repetition_penalty=1.05)
        text = simplify.convert(''.join(s.text for s in region if s.avg_logprob > -1.25)).strip()
        person = speakers.match(audio) if text and speakers else None
        send({'text':text,'speaker':person})
