# /// script
# requires-python = ">=3.10,<3.14"
# dependencies = ["kokoro-onnx==0.7.0", "soundfile==0.13.1"]
# ///
"""Sentences to speech with Kokoro-82M (Apache-2.0) on the CPU: `uv run speak.py <model dir>` reads
[{"text", "out", "voice", "speed"}] on stdin and writes one WAV each."""
import json
import sys
from pathlib import Path

import soundfile
from kokoro_onnx import Kokoro

models = Path(sys.argv[1])
kokoro = Kokoro(str(models / "kokoro-v1.0.onnx"), str(models / "voices-v1.0.bin"))
for job in json.load(sys.stdin):
    audio, rate = kokoro.create(job["text"], voice=job["voice"], speed=job["speed"], lang="en-us")
    soundfile.write(job["out"], audio, rate)
