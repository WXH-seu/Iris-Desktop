"""Isolated inference process. One private stdin/stdout pair, no HTTP or credentials."""
import base64
import json
import os
from pathlib import Path
import re
import sys


def chunks(text, limit):
    # Bound the context for both models. Keep punctuation in the spoken clause.
    while len(text) > limit:
        cuts = [m.end() for m in re.finditer(r'[。！？!?，,、；;\n]', text[:limit])]
        i = cuts[-1] if cuts and cuts[-1] >= limit // 3 else limit
        yield text[:i]
        text = text[i:]
    if text:
        yield text


def merge(targets, path, kind, epoch):
    """Validate and merge into this worker only, never rewrite the base model."""
    import torch
    from safetensors import safe_open

    with safe_open(str(path), framework='pt', device='cpu') as data:
        meta = data.metadata() or {}
        expected = {'engine': kind, 'rank': '8', 'alpha': '16', 'epoch': epoch}
        keys = {f'{k}.{suffix}' for k in targets for suffix in ('a', 'b')}
        if any(meta.get(k) != v for k, v in expected.items()) or set(data.keys()) != keys:
            raise ValueError('Adapter does not match engine')
        pairs = []
        for name, layer in targets.items():
            a, b = (data.get_tensor(name + suffix) for suffix in ('.a', '.b'))
            if (a.shape != (8, layer.in_features) or b.shape != (layer.out_features, 8)
                    or any(t.dtype != torch.float32 or not torch.isfinite(t).all() for t in (a, b))):
                raise ValueError('Invalid adapter tensor')
            pairs.append((layer.weight, a, b))
        with torch.no_grad():
            for weight, a, b in pairs:
                delta = 2 * (b @ a)
                weight.copy_((weight.float() + delta.to(weight.device)).to(weight.dtype))


def attach(net, root, kind):
    targets = {f'layers.{i}.self_attn.{proj}': getattr(net.layers[i].self_attn, proj)
               for i in range(len(net.layers) - 12, len(net.layers))
               for proj in ('q_proj', 'v_proj')}
    merge(targets, root / 'selena14.safetensors', kind, '2')


def acoustic(net, folder, kind):
    if kind == 'qwen':
        names = [f'layers.{i}.self_attn.{proj}' for i in range(len(net.layers))
                 for proj in ('q_proj', 'v_proj')]
    else:
        names = [f'transformer_blocks.{i}.attn.{proj}'
                 for i in range(len(net.transformer_blocks) - 6, len(net.transformer_blocks))
                 for proj in ('to_q', 'to_v')]
    targets = {key: net.get_submodule(key) for key in names}
    merge(targets, folder / 'acoustic.safetensors', kind, '5')


def prepare(kind, root, ref, transcript):
    fitted = kind in ('cosyFit', 'qwenFit')
    adapted = fitted or kind in ('cosy14', 'qwen14')
    kind = kind.removesuffix('14').removesuffix('Fit')
    if fitted:
        folder = root / 'voice-fit'
        prompt_path = str(folder / 'prompt.wav')
        prompt_line = (folder / 'prompt.txt').read_text('utf-8-sig').strip()
        if not prompt_line:
            raise ValueError('Missing prompt transcript')
        ref, transcript = prompt_path, prompt_line
    import torch
    torch.set_num_threads(4)
    if not torch.cuda.is_available():
        raise RuntimeError("CUDA required")
    torch.manual_seed(42)
    path = str(root / 'model')
    if kind == 'qwen':
        from qwen_tts import Qwen3TTSModel
        model = Qwen3TTSModel.from_pretrained(path, device_map='cuda:0', dtype=torch.bfloat16,
                                               attn_implementation='sdpa')
        if adapted:
            attach(model.model.talker.model, root, kind)
        if fitted:
            acoustic(model.model.talker.code_predictor.model, folder, kind)
        prompt = model.create_voice_clone_prompt(ref_audio=ref, ref_text=transcript)

        def render(text):
            waves, rate = model.generate_voice_clone(text=text, language='Chinese',
                voice_clone_prompt=prompt, max_new_tokens=min(512, 80 + len(text) * 8))
            yield rate, waves[0]
        return render

    from cosyvoice.cli.cosyvoice import AutoModel
    cv = AutoModel(model_dir=path, fp16=True)
    cv.model.llm.half()
    if adapted:
        attach(cv.model.llm.llm.model.model, root, kind)
    if fitted:
        acoustic(cv.model.flow.decoder.estimator, folder, kind)
    torch.cuda.empty_cache()
    initial_hop = cv.model.token_hop_len
    cv.add_zero_shot_spk('You are a helpful assistant.<|endofprompt|>' + transcript, ref, 'iris')


    def render(text):
        # The upstream generator increases this value during a stream.
        cv.model.token_hop_len = initial_hop
        for output in cv.inference_zero_shot(text, '', '', zero_shot_spk_id='iris',
                                             stream=True, text_frontend=False):
            yield cv.sample_rate, output['tts_speech'].float().cpu().numpy().reshape(-1)
    return render


def main():
    # Use the parent interpreter directly so terminating this PID also frees CUDA
    # on Windows. Overlay the isolated environment's packages ahead of shared torch.
    root = Path.cwd()
    lib = root / 'env' / 'Lib' / 'site-packages'
    sys.path[:0] = [str(lib), str(root / 'src'), str(root / 'matcha')]
    pipe = os.fdopen(os.dup(sys.stdout.fileno()), 'wb', buffering=0)
    os.dup2(sys.stderr.fileno(), sys.stdout.fileno())

    def emit(**data):
        pipe.write((json.dumps(data, separators=(',', ':')) + '\n').encode('ascii'))

    try:
        import numpy as np
        kind = sys.argv[1]
        config = json.loads(sys.stdin.buffer.readline())
        render = prepare(kind, root, config['ref'], config['transcript'])
        emit(ready=True)
        for line in sys.stdin.buffer:
            request = json.loads(line)
            text = re.sub(r'<\|.*?\|>', '', request['text'])
            for part in chunks(text, 56 if kind in ('qwen', 'qwen14', 'qwenFit') else 80):
                if not any(c.isalnum() for c in part):
                    continue
                for rate, audio in render(part):
                    audio = np.asarray(audio, dtype='<f4').reshape(-1)
                    if audio.size:
                        emit(rate=rate, pcm=base64.b64encode(audio.tobytes()).decode('ascii'))
            emit(done=True)
    except Exception as exc:
        emit(error=type(exc).__name__)
        raise SystemExit(1)


if __name__ == '__main__':
    main()
