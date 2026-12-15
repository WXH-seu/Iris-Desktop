"""Policy and request ownership without importing or allocating a speech model."""
import json
import os
from pathlib import Path
import re
import tempfile
import threading
import time

MODES = {'fast': 0, 'balanced': 180, 'eco': 60}

class VoiceLifecycle:
    def __init__(self, path, now=time.monotonic):
        self.path, self.now = Path(path), now
        self.guard = threading.RLock()
        self.requests = {}
        self.active = None
        self.last_used = now()
        self.state, self.last_error = 'unloaded', None
        self.mode = 'balanced'
        try:
            mode = json.loads(self.path.read_text(encoding='utf-8'))['mode']
            if mode in MODES:
                self.mode = mode
        except (OSError, ValueError, KeyError):
            pass

    def set_mode(self, mode):
        if mode not in MODES:
            raise ValueError('资源模式须为 fast、balanced 或 eco')
        self.path.parent.mkdir(parents=True, exist_ok=True)
        fd, name = tempfile.mkstemp(prefix='.voice-policy-', dir=self.path.parent)
        try:
            with os.fdopen(fd, 'w', encoding='utf-8') as stream:
                json.dump({'mode': mode}, stream)
            os.replace(name, self.path)
        finally:
            if os.path.exists(name):
                os.unlink(name)
        with self.guard:
            self.mode = mode
        return self.status()

    def register(self, request_id):
        if not re.fullmatch(r'[a-zA-Z0-9_-]{1,80}', request_id):
            raise ValueError('请求编号格式无效')
        with self.guard:
            if request_id in self.requests:
                raise ValueError('请求编号重复')
            if len(self.requests) >= 3:
                raise OverflowError('朗读请求较多，请稍后重试')
            token = threading.Event()
            self.requests[request_id] = token
            return token

    def cancel(self, request_id):
        with self.guard:
            token = self.requests.get(request_id)
            if token:
                token.set()
            return token is not None

    def finish(self, request_id, loaded):
        with self.guard:
            self.requests.pop(request_id, None)
            if self.active == request_id:
                self.active = None
                self.state = 'ready' if loaded else 'unloaded'
                self.last_used = self.now()

    def should_unload(self, loaded):
        with self.guard:
            seconds = MODES[self.mode]
            return bool(loaded and seconds and not self.requests and self.now() - self.last_used >= seconds)

    def status(self):
        with self.guard:
            return {'mode': self.mode, 'idle_seconds': MODES[self.mode], 'state': self.state, 'active': self.active,
                    'queued': max(0, len(self.requests) - bool(self.active)), 'idle_for_seconds': round(self.now() - self.last_used, 1), 'last_error': self.last_error}
