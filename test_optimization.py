import tempfile
from pathlib import Path
import unittest
from unittest.mock import patch, Mock
from voice_lifecycle import VoiceLifecycle

class LifecycleTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.clock = [0]
        self.policy = VoiceLifecycle(Path(self.temp.name) / 'policy.json', now=lambda: self.clock[0])

    def test_modes_idle_and_persistence(self):
        self.clock[0] = 181
        self.assertTrue(self.policy.should_unload(True))
        self.policy.set_mode('fast')
        self.assertFalse(self.policy.should_unload(True))
        self.policy.set_mode('eco')
        self.assertTrue(self.policy.should_unload(True))
        self.assertEqual(VoiceLifecycle(self.policy.path).mode, 'eco')
        with self.assertRaises(ValueError):
            self.policy.set_mode('unknown')

    def test_cancellation_is_scoped_and_waiting_requests_block_unload(self):
        a, b = self.policy.register('desktop-a'), self.policy.register('qq-b')
        self.assertTrue(self.policy.cancel('desktop-a'))
        self.assertTrue(a.is_set())
        self.assertFalse(b.is_set())
        self.clock[0] = 1000
        self.assertFalse(self.policy.should_unload(True))
        self.policy.active = 'qq-b'
        self.policy.finish('desktop-a', True)
        self.assertEqual(self.policy.active, 'qq-b')
        self.policy.finish('qq-b', True)
        self.assertEqual(self.policy.status()['state'], 'ready')
        self.assertFalse(self.policy.should_unload(True))

    def test_bounded_queue_and_duplicate_ids(self):
        self.policy.register('a')
        with self.assertRaises(ValueError):
            self.policy.register('a')
        self.policy.register('b')
        self.policy.register('c')
        with self.assertRaises(OverflowError):
            self.policy.register('d')

class ServiceGuardsTest(unittest.TestCase):
    def test_control_auth_busy_and_no_cross_channel_stop(self):
        import json
        import os
        original = Path.read_text
        config = Path(__file__).resolve().with_name("voice.json")
        def read_fixture(path, *args, **kwargs):
            if path == config:
                settings = json.loads(original(config.with_name("voice.example.json"), encoding="utf-8"))
                settings["api_key"] = "test-only"
                return json.dumps(settings)
            return original(path, *args, **kwargs)
        self.addCleanup(os.chdir, os.getcwd())
        with patch.object(Path, "read_text", read_fixture):
            import voice_service as service
        from fastapi import HTTPException
        with tempfile.TemporaryDirectory() as folder:
            lifecycle = VoiceLifecycle(Path(folder) / 'policy.json')
            lifecycle.register('desktop-a')
            lifecycle.register('qq-b')
            lifecycle.active = 'qq-b'
            fake = Mock()
            with patch.object(service, 'lifecycle', lifecycle), patch.object(service, 'pipeline', fake):
                with self.assertRaises(HTTPException) as error:
                    service.unload_pipeline()
                self.assertEqual(error.exception.status_code, 409)
                service.control(service.VoiceControl(action='cancel', request_id='desktop-a'), 'Bearer ' + service.SETTINGS['api_key'], None)
                fake.stop.assert_not_called()
                service.control(service.VoiceControl(action='cancel', request_id='qq-b'), 'Bearer ' + service.SETTINGS['api_key'], None)
                fake.stop.assert_called_once()
                with self.assertRaises(HTTPException):
                    service.control(service.VoiceControl(action='unload'), 'bad key', None)
                with self.assertRaises(HTTPException) as error:
                    service.speech(service.SpeechRequest(input='……！'), 'Bearer ' + service.SETTINGS['api_key'])
                self.assertEqual(error.exception.status_code, 400)

if __name__ == '__main__':
    unittest.main()
