"""Local desktop provider selection and bounded, interruptible inference workers."""
import base64
import json
import os
from pathlib import Path
from queue import Queue, Empty
import subprocess
import sys
import threading
import time

import numpy as np

FITTED = {'cosyFit': 'cosy', 'qwenFit': 'qwen'}
ADAPTED = {'cosy14': 'cosy', 'qwen14': 'qwen', **FITTED}
OPTIONAL = {
    'cosy': ('src/cosyvoice/cli/cosyvoice.py', 'matcha/matcha/__init__.py',
             'model/cosyvoice3.yaml', 'model/llm.pt', 'model/flow.pt', 'model/hift.pt',
             'model/campplus.onnx', 'model/speech_tokenizer_v3.onnx',
             'model/CosyVoice-BlankEN/model.safetensors', 'env/Lib/site-packages/hyperpyyaml/__init__.py'),
    'qwen': ('model/config.json', 'model/model.safetensors', 'model/speech_tokenizer/model.safetensors',
             'env/Lib/site-packages/qwen_tts/__init__.py'),
}


class EngineSettings:
    def __init__(self, base):
        self.folder = Path(base) / 'voice-engines'
        self.path = Path(base) / 'voice-engine.json'
        self.selected = 'gpt'
        self.fallback = None
        try:
            value = json.loads(self.path.read_text('utf-8'))['desktop']
            if value in OPTIONAL or value in ADAPTED:
                self.selected = value
        except (OSError, KeyError, TypeError, ValueError):
            pass

    def available(self):
        installed = [key for key, files in OPTIONAL.items()
                     if all((self.folder / key / f).is_file() for f in files)]
        return ['gpt', *installed] + [
            key for key, base in ADAPTED.items()
            if base in installed and (self.folder / base / 'selena14.safetensors').is_file()
            and (key not in FITTED or all((self.folder / base / 'voice-fit' / f).is_file()
                                         for f in ('acoustic.safetensors', 'prompt.wav', 'prompt.txt')))
        ]

    def select(self, value):
        if value not in self.available():
            raise ValueError('引擎未安装或文件不完整')
        tmp = self.path.with_suffix('.tmp')
        tmp.write_text(json.dumps({'desktop': value}), 'utf-8')
        os.replace(tmp, self.path)
        self.selected = value
        self.fallback = None

    def status(self, loaded):
        return {'desktop_engine': self.selected, 'engines': self.available(),
                'loaded_engine': loaded, 'fallback': self.fallback}


class Worker:
    def __init__(self, engine, root):
        self.engine = engine
        root = Path(root)
        env = dict(os.environ, HF_HUB_OFFLINE='1', TRANSFORMERS_OFFLINE='1',
                   NUMBA_CACHE_DIR=str(root / 'cache'), PYTHONIOENCODING='utf-8',
                   TOKENIZERS_PARALLELISM='false')
        self.child = subprocess.Popen(
            [sys.executable, '-I', '-u', str(Path(__file__).with_name('speech_worker.py')), engine],
            cwd=root, env=env, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
            creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
        self.replies = Queue()
        self.reader = threading.Thread(target=self._read, daemon=True)
        self.reader.start()

    def _read(self):
        try:
            for line in self.child.stdout:
                self.replies.put(json.loads(line))
        finally:
            self.replies.put(None)

    def _send(self, **payload):
        self.child.stdin.write((json.dumps(payload) + '\n').encode('ascii'))
        self.child.stdin.flush()

    def _receive(self, deadline):
        try:
            result = self.replies.get(timeout=max(0, deadline - time.monotonic()))
        except Empty:
            raise TimeoutError('speech worker timed out') from None
        if result is None or 'error' in result:
            raise RuntimeError((result or {}).get('error', 'speech worker exited'))
        return result

    def warm(self, ref, transcript, deadline):
        self._send(ref=str(ref), transcript=transcript)
        if not self._receive(deadline).get('ready'):
            raise RuntimeError('worker failed to load')

    def run(self, params):
        self._send(text=params['text'])
        while True:
            msg = self._receive(params['deadline'])
            if msg.get('done'):
                return
            audio = np.frombuffer(base64.b64decode(msg['pcm'], validate=True), dtype='<f4')
            if msg['rate'] != 24000 or not np.isfinite(audio).all():
                raise RuntimeError('invalid model output')
            yield msg['rate'], audio

    def stop(self):
        if self.child.poll() is None:
            self.child.kill()

    def close(self):
        self.stop()
        self.child.wait(timeout=5)
        self.reader.join(timeout=2)
        self.child.stdin.close()
        self.child.stdout.close()
