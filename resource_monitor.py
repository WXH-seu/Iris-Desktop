"""Small resource snapshots. Device VRAM and PyTorch allocations have distinct scopes."""
from datetime import datetime, timezone, timedelta
import json
import os
from pathlib import Path
import subprocess
import sys
import threading

_write_lock = threading.Lock()

def snapshot():
    result = {'at': datetime.now(timezone(timedelta(hours=8))).isoformat(), 'pid': os.getpid()}
    try:
        done = subprocess.run(['nvidia-smi', '--query-gpu=index,memory.total,memory.used,memory.free,utilization.gpu', '--format=csv,noheader,nounits'],
                              capture_output=True, text=True, timeout=3, creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
        if done.returncode:
            raise RuntimeError('nvidia-smi unavailable')
        result['devices'] = [dict(zip(['index', 'total_mib', 'used_mib', 'free_mib', 'utilization_percent'], map(int, line.split(',')))) for line in done.stdout.strip().splitlines()]
        result['device_scope'] = 'whole-device-includes-other-apps'
    except (OSError, ValueError, RuntimeError, subprocess.TimeoutExpired):
        result['devices'] = None
    torch = sys.modules.get('torch')
    initialized = bool(torch and getattr(torch, 'cuda', None) and torch.cuda.is_initialized())
    result['torch_initialized'] = initialized
    if initialized:
        try:
            result['torch'] = {key: round(fn() / 2**20, 2) for key, fn in {
                'allocated_mib': torch.cuda.memory_allocated, 'reserved_mib': torch.cuda.memory_reserved,
                'peak_allocated_mib': torch.cuda.max_memory_allocated, 'peak_reserved_mib': torch.cuda.max_memory_reserved}.items()}
        except RuntimeError:
            result['torch'] = None
    else:
        result['torch'] = dict.fromkeys(['allocated_mib', 'reserved_mib', 'peak_allocated_mib', 'peak_reserved_mib'], 0)
    return result

def append_event(path, event, resources=None, **extra):
    path = Path(path)
    record = {'event': event, **(resources if resources is not None else snapshot()), **extra}
    with _write_lock:
        path.parent.mkdir(parents=True, exist_ok=True)
        if path.exists() and path.stat().st_size > 5 * 2**20:
            os.replace(path, path.with_suffix(path.suffix + '.1'))
        with path.open('a', encoding='utf-8') as stream:
            stream.write(json.dumps(record, ensure_ascii=False) + '\n')
    return record
