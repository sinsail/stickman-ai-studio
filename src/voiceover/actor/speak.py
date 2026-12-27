"""Speaks lines with Qwen3-TTS (Alibaba Qwen, Apache 2.0). The studio starts it and talks to it in JSON, one message per line."""
import json
import os
import sys

# Libraries print to standard output too. Replies go to a private copy of it, everything else to the error stream.
replies = os.fdopen(os.dup(1), "w", encoding="utf-8")
os.dup2(2, 1)
os.environ["HF_HUB_OFFLINE"] = "1"

import numpy as np  # noqa: E402
import torch  # noqa: E402
from qwen_tts import Qwen3TTSModel  # noqa: E402


def quick_half_precision():
    """Half precision is twice as fast and half the size, but only some processors have it built in."""
    for name in ("_is_amx_tile_supported", "_is_avx512_bf16_supported"):
        check = getattr(torch.cpu, name, None)
        if check and check():
            return True
    return False


def reply(message):
    replies.write(json.dumps(message) + "\n")
    replies.flush()


half = quick_half_precision() or sys.argv[2] == "small"
model = Qwen3TTSModel.from_pretrained(
    sys.argv[1], device_map="cpu", dtype=torch.bfloat16 if half else torch.float32
)
reply({"id": 0})

for line in sys.stdin:
    q = json.loads(line)
    try:
        torch.manual_seed(q["seed"])
        items = q["items"]
        waves, rate = model.generate_custom_voice(
            text=[i["text"] for i in items],
            language=["English"] * len(items),
            speaker=[i["voice"] for i in items],
            instruct=[i["how"] for i in items],
            max_new_tokens=q["most"],
        )
        for item, wave in zip(items, waves):
            np.asarray(wave, dtype="<f4").tofile(item["file"])
        reply({"id": q["id"], "rate": rate})
    except Exception as e:  # The studio shows the reason and decides what to do.
        reply({"id": q["id"], "error": str(e) or type(e).__name__})
