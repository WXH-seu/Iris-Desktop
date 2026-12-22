"""Local Iris speech service. Only desktop requests opt into extra engines."""

import io
import asyncio
import base64
import gc
from contextlib import asynccontextmanager
import uuid
import json
import logging
import os
from pathlib import Path
import re
import subprocess
import sys
import threading
import time

BASE = Path(__file__).resolve().parent
local_path = BASE / "iris.local.json"
local = json.loads(local_path.read_text(encoding="utf-8-sig")) if local_path.exists() else {}
roots = (BASE.parent.parent, BASE.parent, BASE.parent / "GPT-SoVITS")
fallback = next((p for p in roots if (p / "GPT_SoVITS/TTS_infer_pack/TTS.py").exists()), BASE.parent.parent)
ROOT = Path(local.get("gpt") or local.get("paths", {}).get("gpt") or os.environ.get("IRIS_GPT_SOVITS_ROOT") or fallback).resolve()
os.chdir(ROOT)
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "GPT_SoVITS"))
os.environ["PATH"] = str(Path(sys.executable).parent / "Library" / "bin") + os.pathsep + os.environ.get("PATH", "")
os.environ.setdefault("HF_HUB_OFFLINE", "1")
os.environ.setdefault("TRANSFORMERS_OFFLINE", "1")
LOG_DIR = BASE / "logs"
LOG_DIR.mkdir(exist_ok=True)
if sys.stdout is None or "--background" in sys.argv:
    sys.stdout = open(LOG_DIR / "service.log", "a", encoding="utf-8", buffering=1)
    sys.stderr = sys.stdout
logging.basicConfig(level=logging.INFO, stream=sys.stdout, format="%(asctime)s %(levelname)s:%(name)s:%(message)s")
LOG = logging.getLogger("iris-voice")

import numpy as np
import soundfile as sf
from fastapi import FastAPI, Header, HTTPException
from fastapi.responses import Response, StreamingResponse
from pydantic import BaseModel, Field
import uvicorn

SETTINGS = json.loads((BASE / "voice.json").read_text(encoding="utf-8-sig"))
if not SETTINGS.get('api_key') and SETTINGS.get('credential_id'):
    from services.credential import fetch
    SETTINGS['api_key'] = fetch(SETTINGS['credential_id'])
if not SETTINGS.get('api_key') or SETTINGS.get('host') != '127.0.0.1':
    raise ValueError('Configure a non-empty local api_key and bind to 127.0.0.1')
SETTINGS['port'] = int(os.environ.get('IRIS_VOICE_PORT', SETTINGS['port']))
from resource_monitor import snapshot, append_event
from voice_lifecycle import VoiceLifecycle
from services.speech_engines import ADAPTED, EngineSettings, Worker

engines = EngineSettings(BASE)
lifecycle = VoiceLifecycle(BASE / "voice-policy.json")
metrics = {}
monitor_stop = threading.Event()
RESOURCE_LOG = LOG_DIR / ("voice-resources.jsonl" if SETTINGS['port'] == 9881 else f"voice-resources-{SETTINGS['port']}.jsonl")

@asynccontextmanager
async def lifespan(app):
    monitor_stop.clear()
    record_resources("service_started")
    worker = threading.Thread(target=monitor_loop, daemon=True)
    worker.start()
    try:
        yield
    finally:
        monitor_stop.set()
        if isinstance(pipeline, Worker):
            pipeline.close()

app = FastAPI(title="Iris local voice", docs_url=None, redoc_url=None, lifespan=lifespan)
lock = threading.Lock()
pipeline = None


class SpeechRequest(BaseModel):
    channel: str = "default"
    stream: bool = False
    input: str = Field(min_length=1, max_length=4096)
    model: str = SETTINGS["model"]
    voice: str = SETTINGS["voice"]
    response_format: str = "mp3"
    request_id: str | None = None
    speed: float = Field(default=1.0, ge=0.5, le=2.0)
    sample_rate: int = Field(default=24000, ge=8000, le=48000)


def loaded_engine():
    if pipeline is None:
        return None
    return pipeline.engine if isinstance(pipeline, Worker) else 'gpt'


def release():
    global pipeline
    if isinstance(pipeline, Worker):
        pipeline.close()
    pipeline = None
    gc.collect()
    torch = sys.modules.get("torch")
    if torch and torch.cuda.is_initialized():
        torch.cuda.empty_cache()


def load_pipeline(name='gpt', deadline=None):
    global pipeline
    if isinstance(pipeline, Worker) and pipeline.child.poll() is not None:
        release()
    if pipeline is not None and loaded_engine() != name:
        release()
    if pipeline is None and name != 'gpt':
        lifecycle.state = "loading"
        if name not in engines.available():
            raise FileNotFoundError(name)
        pipeline = Worker(name, engines.folder / ADAPTED.get(name, name))
        try:
            pipeline.warm(ROOT / SETTINGS["reference_audio"], SETTINGS["reference_text"],
                          deadline or time.monotonic() + 85)
        except Exception:
            release()
            raise
        lifecycle.state = "ready"
        record_resources("model_loaded", engine=name)
    if pipeline is None:
        lifecycle.state = "loading"
        record_resources("model_load_started")
        from GPT_SoVITS.TTS_infer_pack.TTS import TTS, TTS_Config

        for name in ("t2s_weights_path", "vits_weights_path", "bert_base_path", "cnhuhbert_base_path"):
            if not (ROOT / SETTINGS["tts"]["custom"][name]).exists():
                raise FileNotFoundError(SETTINGS["tts"]["custom"][name])
        config = TTS_Config(SETTINGS["tts"])
        config.configs_path = str(BASE / "tts-runtime.yaml")
        candidate = TTS(config)
        candidate.set_ref_audio(str(ROOT / SETTINGS["reference_audio"]))
        pipeline = candidate
        LOG.info("Loaded voice %s", SETTINGS["voice"])
        lifecycle.state = "ready"
        record_resources("model_loaded")
    return pipeline


@app.get("/health")
def health():
    custom = SETTINGS["tts"]["custom"]
    return {
        "service": "iris-voice", "api_version": "0.4.0", "voice": SETTINGS["voice"], "model": SETTINGS["model"],
        **engines.status(loaded_engine()),
        "version": custom["version"], "loaded": pipeline is not None,
        "resources": metrics.copy(), "lifecycle": lifecycle.status(),
        "text_lang": SETTINGS.get("text_lang", "zh"),
        "gpt_weights": custom["t2s_weights_path"], "sovits_weights": custom["vits_weights_path"],
    }


def encode_audio(audio, sample_rate, output_format, pcm_rate):
    wav = io.BytesIO()
    sf.write(wav, audio, sample_rate, format="WAV", subtype="PCM_16")
    if output_format == "wav":
        return wav.getvalue(), "audio/wav"
    encodings = {
        "pcm": (["-ar", str(pcm_rate), "-f", "s16le", "-acodec", "pcm_s16le"], "application/octet-stream"),
        "mp3": (["-f", "mp3", "-acodec", "libmp3lame", "-b:a", "128k"], "audio/mpeg"),
        "opus": (["-ar", "48000", "-f", "ogg", "-acodec", "libopus", "-b:a", "64k"], "audio/ogg"),
    }
    args, media_type = encodings[output_format]
    result = subprocess.run(
        ["ffmpeg", "-hide_banner", "-loglevel", "error", "-i", "pipe:0", "-ac", "1", *args, "pipe:1"],
        input=wav.getvalue(), capture_output=True, timeout=30,
        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
    )
    if result.returncode:
        raise RuntimeError(result.stderr.decode("utf-8", errors="replace"))
    return result.stdout, media_type


def record_resources(event, **extra):
    global metrics
    metrics = snapshot()
    append_event(RESOURCE_LOG, event, metrics, **extra)
    return metrics


def unload_pipeline(reason="manual"):
    global pipeline
    with lifecycle.guard:
        if lifecycle.requests:
            raise HTTPException(409, "语音正在使用中，请完成或取消后再释放")
        release()
        lifecycle.state = "unloaded"
    record_resources("model_unloaded", reason=reason)
    return health()


def monitor_loop():
    elapsed = 0
    while not monitor_stop.wait(1):
        with lifecycle.guard:
            active_token = lifecycle.requests.get(lifecycle.active)
            if active_token is not None and active_token.is_set() and pipeline is not None:
                pipeline.stop()
        if lifecycle.should_unload(pipeline is not None) and lock.acquire(blocking=False):
            try:
                if lifecycle.should_unload(pipeline is not None):
                    unload_pipeline("idle_timeout")
            except Exception:
                LOG.exception("Idle resource release failed")
            finally:
                lock.release()
        elapsed += 1
        if lifecycle.active or elapsed >= 10:
            record_resources("sample", state=lifecycle.state)
            elapsed = 0


class VoiceControl(BaseModel):
    engine: str | None = None
    action: str
    mode: str | None = None
    request_id: str | None = None


@app.post("/control")
def control(req: VoiceControl, authorization: str = Header(default=""), origin: str | None = Header(default=None)):
    if origin or authorization != "Bearer " + SETTINGS["api_key"]:
        raise HTTPException(401, "Invalid local speech key")
    if req.action == "policy":
        try:
            lifecycle.set_mode(req.mode)
        except ValueError as error:
            raise HTTPException(400, str(error))
        record_resources("policy_changed", mode=req.mode)
        return health()
    if req.action == "cancel":
        if not req.request_id:
            raise HTTPException(400, "需要要取消的请求编号")
        found = lifecycle.cancel(req.request_id)
        # Only stop the matching request; a desktop cancel must never interrupt a QQ request.
        with lifecycle.guard:
            if found and lifecycle.active == req.request_id and pipeline is not None:
                pipeline.stop()
        return {"cancelled": found}
    if req.action in ("unload", "warmup", "engine"):
        if not lock.acquire(blocking=False):
            raise HTTPException(409, "语音正在使用中，请稍后重试")
        try:
            if req.action == "unload":
                return unload_pipeline()
            if req.action == "engine":
                with lifecycle.guard:
                    if lifecycle.requests:
                        raise HTTPException(409, "请在朗读结束后切换引擎")
                    try:
                        engines.select(req.engine)
                    except ValueError as error:
                        raise HTTPException(400, str(error))
                    if pipeline is not None and loaded_engine() != req.engine:
                        release()
                        lifecycle.state = "unloaded"
                    lifecycle.last_error = None
                return health()
            load_pipeline(engines.selected)
            engines.fallback = None
            lifecycle.state = "ready"
            lifecycle.last_used = time.monotonic()
            return health()
        except HTTPException:
            raise
        except Exception as error:
            lifecycle.state, lifecycle.last_error = "error", type(error).__name__
            record_resources("model_load_failed", error=type(error).__name__)
            LOG.exception("Voice warmup failed")
            raise HTTPException(500, "语音预热失败，请查看服务日志")
        finally:
            lock.release()
    raise HTTPException(400, "未知语音控制操作")


def render(name, text, req, cancelled, deadline, emit=None):
    engine = load_pipeline(name, deadline)
    if cancelled.is_set():
        raise HTTPException(409, "朗读已取消")
    lifecycle.state = "synthesizing"
    params = {
        "text": text, "text_lang": SETTINGS.get("text_lang", "zh"),
        "ref_audio_path": str(ROOT / SETTINGS["reference_audio"]), "prompt_text": SETTINGS["reference_text"],
        "prompt_lang": "zh", "text_split_method": "cut5", "batch_size": 1,
        "speed_factor": req.speed, "parallel_infer": True, "streaming_mode": False,
        "return_fragment": False, "seed": 42,
    }
    if name != 'gpt':
        params["deadline"] = deadline
    pieces = []
    generator = engine.run(params)
    try:
        for piece in generator:
            if cancelled.is_set():
                raise HTTPException(409, "朗读已取消")
            if emit and piece[1].size and np.any(piece[1]):
                emit(*piece)
            pieces.append(piece)
    finally:
        generator.close()
    if cancelled.is_set():
        raise HTTPException(409, "朗读已取消")
    if not pieces or any(rate != pieces[0][0] for rate, _ in pieces):
        raise RuntimeError("Speech synthesis returned no consistent audio")
    audio = np.concatenate([data for _, data in pieces])
    if not audio.size or not np.isfinite(audio).all() or not np.any(audio):
        raise RuntimeError("Speech synthesis returned empty or silent audio")
    return audio, pieces[0][0]


def synthesize(text, req, cancelled, started, emit=None):
    delivered = False

    def forward(rate, audio):
        nonlocal delivered
        emit(rate, audio)
        delivered = True

    desktop = req.channel == 'desktop'
    if cancelled.is_set():
        raise HTTPException(409, "朗读已取消")
    name = engines.selected if desktop else 'gpt'
    if desktop:
        engines.fallback = None
    if name != 'gpt' and req.speed != 1:
        engines.fallback = "speed"
        name = 'gpt'
    try:
        return render(name, text, req, cancelled, started + 85, forward if emit else None)
    except Exception as error:
        if name == 'gpt':
            raise
        if isinstance(pipeline, Worker):
            release()
        if cancelled.is_set():
            raise HTTPException(409, "朗读已取消") from None
        if delivered:
            # Replaying a partial sentence through another model would repeat words.
            raise
        engines.fallback = "timeout" if isinstance(error, TimeoutError) else "unavailable"
        LOG.warning("Engine %s failed (%s), using GPT-SoVITS", name, str(error) if isinstance(error, RuntimeError) else type(error).__name__)
    # Fall back only before returning any audio, and never after a cancellation.
    if cancelled.is_set():
        raise HTTPException(409, "朗读已取消")
    return render('gpt', text, req, cancelled, started + 115, emit)


async def stream_audio(req, text, request_id, cancelled):
    # Keep CUDA work off the ASGI event loop. Only the inference thread owns the lock.
    loop = asyncio.get_running_loop()
    messages = asyncio.Queue()

    def send(payload):
        loop.call_soon_threadsafe(messages.put_nowait, payload)

    def emit(rate, audio):
        wav, _ = encode_audio(audio, rate, 'wav', rate)
        send({'wav': base64.b64encode(wav).decode('ascii'), 'engine': loaded_engine()})

    def run():
        try:
            complete(req, text, request_id, cancelled, emit)
            send({'done': True})
        except Exception:
            send({'error': 'cancelled' if cancelled.is_set() else 'failed'})

    thread = threading.Thread(target=run, daemon=True)
    thread.start()
    try:
        while True:
            msg = await messages.get()
            yield (json.dumps(msg) + '\n').encode('ascii')
            if 'wav' not in msg:
                return
    finally:
        cancelled.set()


@app.post("/v1/audio/speech")
def speech(req: SpeechRequest, authorization: str = Header(default="")):
    if authorization != "Bearer " + SETTINGS["api_key"]:
        raise HTTPException(401, "Invalid local speech key")
    if req.voice != SETTINGS["voice"] or req.model != SETTINGS["model"]:
        raise HTTPException(400, f"Use model={SETTINGS['model']} and voice={SETTINGS['voice']}")
    if req.response_format not in {"wav", "pcm", "mp3", "opus"}:
        raise HTTPException(400, "Supported formats: wav, pcm, mp3, opus")
    text = re.sub(r"[\U00010000-\U0010ffff]", "", req.input).strip()
    if not text or not any(c.isalnum() for c in text):
        raise HTTPException(400, "No speakable text")
    request_id = req.request_id or uuid.uuid4().hex
    try:
        cancelled = lifecycle.register(request_id)
    except ValueError as error:
        raise HTTPException(400, str(error))
    except OverflowError as error:
        raise HTTPException(429, str(error))
    if req.stream and req.channel == 'desktop' and req.response_format == 'wav' and engines.selected in ('cosy', 'cosy14', 'cosyFit'):
        return StreamingResponse(stream_audio(req, text, request_id, cancelled), media_type='application/x-ndjson')
    return complete(req, text, request_id, cancelled)


def complete(req, text, request_id, cancelled, emit=None):
    started = time.monotonic()
    try:
        with lock:
            if cancelled.is_set():
                raise HTTPException(409, "朗读已取消")
            with lifecycle.guard:
                lifecycle.active, lifecycle.last_error = request_id, None
            torch = sys.modules.get("torch")
            if torch and torch.cuda.is_initialized():
                torch.cuda.reset_peak_memory_stats()
            record_resources("synthesis_started", request_id=request_id, chars=len(text))
            audio, sample_rate = synthesize(text, req, cancelled, started, emit)
            if emit is None:
                data, media_type = encode_audio(audio, sample_rate, req.response_format, req.sample_rate)
            if cancelled.is_set():
                raise HTTPException(409, "朗读已取消")
            provider = loaded_engine()
            record_resources("synthesis_completed", engine=provider, request_id=request_id, seconds=round(time.monotonic() - started, 2))
        elapsed = time.monotonic() - started
        LOG.info("Synthesized %d chars: %.2fs audio in %.2fs (%s)", len(text), len(audio) / sample_rate, elapsed, req.response_format)
        if emit:
            return
        return Response(data, media_type=media_type, headers={"X-Iris-Engine": provider, "X-Iris-Voice": SETTINGS["voice"], "X-Synthesis-Seconds": f"{elapsed:.2f}"})
    except HTTPException as error:
        if error.status_code == 409:
            append_event(RESOURCE_LOG, "synthesis_cancelled", metrics, request_id=request_id)
        raise
    except Exception as error:
        lifecycle.last_error = type(error).__name__
        record_resources("synthesis_failed", error=type(error).__name__)
        LOG.exception("Speech synthesis failed")
        raise HTTPException(500, "Local speech synthesis failed; see integrations/iris/logs/service.log")
    finally:
        lifecycle.finish(request_id, pipeline is not None)


if __name__ == "__main__":
    uvicorn.run(app, host=SETTINGS["host"], port=SETTINGS["port"])
