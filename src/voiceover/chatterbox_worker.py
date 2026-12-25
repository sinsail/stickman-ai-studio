"""Keeps Chatterbox loaded and speaks one line per request.

Requests and replies are single lines of JSON on stdin and stdout. Started by chatterbox.ts.
"""
import json
import os
import sys

# Libraries print to stdout. Keep the real one for replies and send everything else to stderr.
reply_to = os.fdopen(os.dup(1), "w", encoding="utf-8")
os.dup2(2, 1)
os.environ.setdefault("HF_HUB_OFFLINE", "1")


def reply(**message):
    reply_to.write(json.dumps(message) + "\n")
    reply_to.flush()


def main():
    folder, kind, want, threads = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4])
    import soundfile
    import torch
    from chatterbox.tts_turbo import ChatterboxTurboTTS

    torch.set_num_threads(threads)
    device = want
    if want == "auto":
        device = "cuda" if torch.cuda.is_available() else "mps" if torch.backends.mps.is_available() else "cpu"
    model = ChatterboxTurboTTS.from_local(folder, device, nano=kind == "nano")
    voices = {"": model.conds}
    reply(ready=True, device=device)

    for line in sys.stdin:
        if not line.strip():
            continue
        q = json.loads(line)
        try:
            ref = q.get("ref") or ""
            if ref not in voices:
                model.prepare_conditionals(ref)
                voices[ref] = model.conds
            model.conds = voices[ref]
            torch.manual_seed(q.get("seed", 1))
            with torch.inference_mode():
                wav = model.generate(q["text"], temperature=q.get("temperature", 0.8))
            soundfile.write(q["out"], wav.squeeze(0).numpy(), model.sr, subtype="PCM_16")
            reply(id=q["id"], ok=True)
        except Exception as e:  # one bad line must not end the worker
            reply(id=q["id"], error=f"{type(e).__name__}: {e}")


try:
    main()
except Exception as e:
    reply(fatal=f"{type(e).__name__}: {e}")
    raise
