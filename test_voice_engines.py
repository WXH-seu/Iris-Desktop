import tempfile
import threading
import unittest
from pathlib import Path
from unittest.mock import patch
import numpy as np
from fastapi import HTTPException
from fastapi.testclient import TestClient
import json
import os

# Tests require neither a local credential nor an installed model.
_config = Path(__file__).resolve().with_name('voice.json')
_original = Path.read_text


def _read(path, *args, **kwargs):
    if path == _config:
        return json.dumps(dict(host='127.0.0.1', port=9881, api_key='test-only',
                               voice='test', model='test', tts={'custom': {
                                   'version': 'test', 't2s_weights_path': '', 'vits_weights_path': ''}}))
    return _original(path, *args, **kwargs)


_cwd = Path.cwd()
try:
    with patch.object(Path, 'read_text', _read):
        import voice_service as service
finally:
    os.chdir(_cwd)

from services.speech_engines import EngineSettings, OPTIONAL
from services.speech_worker import chunks
from voice_lifecycle import VoiceLifecycle


class ProviderTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        base = Path(tmp.name)
        self.options = EngineSettings(base)
        for f in OPTIONAL['cosy']:
            p = self.options.folder / 'cosy' / f
            p.parent.mkdir(exist_ok=True, parents=True)
            p.touch()
        self.options.select('cosy')
        self.life = VoiceLifecycle(base / 'policy.json')
        state = patch.multiple(service, engines=self.options, pipeline=None, lifecycle=self.life,
                               record_resources=lambda *args, **kwargs: None)
        state.start()
        self.addCleanup(state.stop)
        self.req = service.SpeechRequest(input='你好', channel='desktop')
        self.token = threading.Event()
        self.headers = {'Authorization': 'Bearer ' + service.SETTINGS['api_key']}

    def test_adapter_requires_base_and_persists_independently(self):
        self.assertNotIn('cosy14', self.options.available())
        (self.options.folder / 'cosy' / 'selena14.safetensors').touch()
        self.options.select('cosy14')
        self.assertEqual(EngineSettings(self.options.path.parent).selected, 'cosy14')
        (self.options.folder / 'cosy' / 'model/llm.pt').unlink()
        self.assertNotIn('cosy14', self.options.available())

    def test_acoustic_requires_prompt_and_both_adapters(self):
        folder = self.options.folder / 'cosy'
        fit = folder / 'voice-fit'
        fit.mkdir()
        for f in ('acoustic.safetensors', 'prompt.wav', 'prompt.txt'):
            self.assertNotIn('cosyFit', self.options.available())
            (fit / f).touch()
        self.assertNotIn('cosyFit', self.options.available())
        (folder / 'selena14.safetensors').touch()
        self.options.select('cosyFit')
        self.assertEqual(EngineSettings(self.options.path.parent).selected, 'cosyFit')
        self.assertNotIn('qwenFit', self.options.available())

    def test_selection_survives_restart_and_rejects_missing(self):
        self.assertEqual(EngineSettings(self.options.path.parent).selected, 'cosy')
        for invalid in ['qwen', '../outside', None]:
            with self.assertRaises(ValueError):
                self.options.select(invalid)
        self.assertEqual(self.options.selected, 'cosy')

    def test_control_must_authenticate_and_respect_active_jobs(self):
        client = TestClient(service.app)
        data = dict(action='engine', engine='gpt')
        self.assertEqual(client.post('/control', json=data).status_code, 401)
        self.life.register('qq-test')
        self.assertEqual(client.post('/control', json=data, headers=self.headers).status_code, 409)
        self.assertEqual(self.options.selected, 'cosy')
        self.life.finish('qq-test', False)
        response = client.post('/control', json=data, headers=self.headers)
        self.assertEqual(response.json()['desktop_engine'], 'gpt')

    def test_qq_and_non_default_speed_stay_on_original(self):
        for req in (service.SpeechRequest(input='你好'),service.SpeechRequest(input='你好',channel='desktop',speed=1.2)):
            with patch.object(service, 'render') as call:
                service.synthesize('你好', req, self.token, 1)
                self.assertEqual(call.call_args.args[0], 'gpt')
                self.assertEqual(self.options.selected, 'cosy')

    def test_fail_before_audio_once(self):
        with patch.object(service, 'render', side_effect=[TimeoutError(), 'ok']) as call:
            self.assertEqual(service.synthesize('你好', self.req, self.token, 1), 'ok')
            self.assertEqual([x.args[0] for x in call.call_args_list], ['cosy','gpt'])
            self.assertEqual(self.options.fallback,'timeout')

    def test_never_repeat_partial_stream(self):
        def partial(*args):
            args[-1](24000,np.ones(4))
            raise RuntimeError('lost')
        with patch.object(service,'render',side_effect=partial) as call:
            with self.assertRaises(RuntimeError):
                service.synthesize('你好',self.req,self.token,1,lambda *args:None)
            self.assertEqual(call.call_count,1)

    def test_cancel_does_not_fall_back(self):
        def interrupt(*args):
            self.token.set()
            raise RuntimeError('interrupted')
        with patch.object(service,'render',side_effect=interrupt) as call:
            with self.assertRaises(HTTPException) as caught:
                service.synthesize('你好', self.req, self.token, 1)
            self.assertEqual(caught.exception.status_code,409)
            self.assertEqual(call.call_count,1)

    def test_break_long_inputs_without_dropping_words(self):
        text = '第一句。接下来，我们继续尝试长句。' * 36
        parts = list(chunks(text,56))
        self.assertEqual(''.join(parts),text)
        self.assertTrue(all(0<len(p)<=56 for p in parts))
