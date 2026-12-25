"""One session per child process. PCM and speaker embeddings remain in memory."""
import base64
import json
import re
import sys
import os
import platform
import numpy as np
from faster_whisper import WhisperModel
from opencc import OpenCC

# Node reads the JSON lines as UTF-8; force UTF-8 even when launched from
# Windows Explorer with a GBK system code page and no PYTHONUTF8 in env.
if hasattr(sys.stdout, 'reconfigure'):
    sys.stdout.reconfigure(encoding='utf-8')

class Speakers:
    def __init__(self, path):
        import sherpa_onnx as so
        self.encoder = so.SpeakerEmbeddingExtractor(so.SpeakerEmbeddingExtractorConfig(
            model=path, num_threads=2, debug=False, provider='cpu'))
        self.centers = []

    def embedding(self, audio):
        if len(audio) < 16000:
            return None
        stream = self.encoder.create_stream()
        stream.accept_waveform(sample_rate=16000, waveform=audio)
        stream.input_finished()
        if not self.encoder.is_ready(stream):
            return None
        vector = np.array(self.encoder.compute(stream))
        norm = np.linalg.norm(vector)
        return vector / norm if np.isfinite(norm) and norm > 1e-9 else None

    def different_ends(self, audio):
        # Compare two disjoint 2.4s windows only on longer turns, and require
        # at least 1.2s above the segmenter's energy floor in each. This is a
        # review hint, not a boundary estimate or separation of overlapping voices.
        if len(audio) < 5 * 16000:
            return False
        windows = (audio[:38400], audio[-38400:])
        for part in windows:
            power = np.mean(part.reshape(-1, 1600) ** 2, axis=1)
            if np.count_nonzero(power > (280 / 32768) ** 2) < 12:
                return False
        first, last = (self.embedding(part) for part in windows)
        return first is not None and last is not None and np.dot(first, last) < .25

    def match(self, audio):
        # VAD adds up to 300 ms of pre-roll and 400 ms of trailing
        # silence. A brief "对" can otherwise look long enough to enroll.
        frames = len(audio) // 1600
        if frames < 10:
            return None, 'short'
        power = np.mean(audio[:frames * 1600].reshape(-1, 1600) ** 2, axis=1)
        if np.count_nonzero(power > (280 / 32768) ** 2) < 6:
            return None, 'short'
        # Optional speaker analysis must not discard a successful transcript
        # if a short-window embedding cannot be computed.
        try:
            vector = self.embedding(audio)
            changed = vector is not None and self.different_ends(audio)
        except (RuntimeError, ValueError):
            return None, 'uncertain'
        if vector is None:
            return None, 'short' if len(audio) < 16000 else 'uncertain'
        # Keep the existing enrollment and identity thresholds. A suspected
        # switch deserves a manual check before either voice is enrolled.
        if changed:
            return None, 'change'
        if not self.centers:
            self.centers.append(vector)
            return 1, None
        scores = np.dot(self.centers, vector)
        k = int(scores.argmax())
        if scores[k] < .38:
            if len(self.centers) >= 6 or len(audio) < 24000:
                return None, 'short' if len(audio) < 24000 else 'uncertain'
            self.centers.append(vector)
            return len(self.centers), None
        if scores[k] >= .52:
            mean = .8 * self.centers[k] + .2 * vector
            self.centers[k] = mean / max(1e-9, np.linalg.norm(mean))
        return k + 1, 'uncertain' if scores[k] < .52 else None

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

# hints can be a plain term list (legacy) or a full decoding prompt carrying
# public finalized context. Do not duplicate the fixed prefix on a full prompt.
def initial_prompt(hints):
    text = (hints or '').strip()
    if not text:
        return '以下是普通话访谈，使用简体中文。'
    return text if text.startswith('以下是普通话访谈') else '以下是普通话访谈，使用简体中文。涉及：' + text

# Some interludes decode to stock subtitle credits. Check a whole-line
# signature only. Preserve the original as a draft if the retry disagrees.
def suspect_caption(text):
    letters = re.sub(r'[\W_]+', '', text)
    return bool(re.fullmatch(
        r'(?:请不吝点赞订阅(?:转发)?(?:(?:打赏支持)?明镜与点点?栏目)?|'
        r'(?:中文|文)?字幕志愿者(?:[一-龥]{2,5})?|字幕由Amaraorg社区提供|优优独播剧场YoYoTelevisionSeriesExclusive)+',
        letters, flags=re.I))

# Silence and non-speech audio can decode to punctuation or symbol runs such as
# "!!!" or "???". Require Han text or an alphanumeric word, not stray symbols
# and isolated digits left over from mojibake.
def meaningful(text):
    return bool(re.search(r'[一-龥]|[0-9A-Za-z]{2}', text))

def recheck(engine, audio, simplify, original):
    if not suspect_caption(original):
        return original, None
    try:
        region, _ = engine.transcribe(audio, language='zh', beam_size=1, temperature=0,
            condition_on_previous_text=False, without_timestamps=False, no_speech_threshold=.45,
            repetition_penalty=1.12)
        recovered = simplify.convert(''.join(s.text for s in region if s.avg_logprob > -1)).strip()
        if meaningful(recovered) and not suspect_caption(recovered):
            return '', recovered
    except (RuntimeError, ValueError):
        pass
    return '', original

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
        mode = request.get('mode', 'final')
        region, _ = engine.transcribe(audio, language='zh', beam_size=1 if mode=='draft' else 3, temperature=0,
            initial_prompt=initial_prompt('' if mode=='draft' else request.get('hints')),
            condition_on_previous_text=False, without_timestamps=True, no_speech_threshold=.55,
            repetition_penalty=1.05)
        text = simplify.convert(''.join(s.text for s in region if s.avg_logprob > -1.25)).strip()
        if not meaningful(text):
            text = ''
        tentative = None
        if mode == 'final':
            text, tentative = recheck(engine, audio, simplify, text)
        elif suspect_caption(text):
            text = ''
        message = {'text': text, 'speaker': None}
        if tentative:
            message['uncertainText'] = tentative
        if mode == 'final' and text and speakers:
            message['speaker'], reason = speakers.match(audio)
            if reason:
                message['speakerReview'] = reason
        send(message)
