"""Optional Windows Credential Manager store for the local speech key."""
import ctypes as c
from ctypes import wintypes as w
import json
from pathlib import Path
import re
import sys
import uuid

class Credential(c.Structure):
    _fields_ = [
        ('flags', w.DWORD), ('kind', w.DWORD), ('target', w.LPWSTR),
        ('comment', w.LPWSTR), ('written', w.FILETIME), ('size', w.DWORD),
        ('blob', c.c_void_p), ('persist', w.DWORD), ('count', w.DWORD),
        ('attrs', c.c_void_p), ('alias', w.LPWSTR), ('user', w.LPWSTR)
    ]

def fetch(name):
    if not re.fullmatch(r'Iris-Voice-[0-9a-f]{32}', name):
        raise ValueError('Invalid Iris credential name')
    api = c.windll.advapi32
    ptr = c.POINTER(Credential)()
    if not api.CredReadW(c.c_wchar_p(name), 1, 0, c.byref(ptr)):
        raise c.WinError()
    try:
        return c.string_at(ptr.contents.blob, ptr.contents.size).decode('utf-8')
    finally:
        api.CredFree(ptr)

def protect(cfg):
    raw = cfg['api_key'].encode('utf-8')
    if not raw or len(raw)>2560:
        raise ValueError('Invalid key length')
    name = 'Iris-Voice-' + uuid.uuid4().hex
    blob = c.create_string_buffer(raw)
    record = Credential(kind=1, target=name, size=len(raw), blob=c.addressof(blob), persist=2, user='Iris')
    if not c.windll.advapi32.CredWriteW(c.byref(record), 0):
        raise c.WinError()
    if fetch(name) != cfg['api_key']:
        raise RuntimeError('Credential verification failed')
    return dict(cfg, credential_id=name, api_key='')

if __name__ == '__main__':
    file = Path(__file__).resolve().parents[1] / 'voice.json'
    config = json.loads(file.read_text(encoding='utf-8-sig'))
    if sys.argv[1:] == ['read']:
        sys.stdout.buffer.write(fetch(config['credential_id']).encode('utf-8'))
    elif sys.argv[1:] == ['protect']:
        new = protect(config)
        tmp = file.with_suffix('.' + uuid.uuid4().hex + '.tmp')
        tmp.write_text(json.dumps(new,ensure_ascii=False,indent=2),encoding='utf-8')
        tmp.replace(file)
        print('Iris voice key stored in Windows Credential Manager.')
    else:
        raise SystemExit('Usage: python services/credential.py protect')
