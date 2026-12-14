"""Pre-record every bundled line with Piper (offline, open-source TTS) so the app
plays real audio files instead of relying on the phone having a voice installed.

  node scripts/collect-audio-texts.mjs > texts.json
  python scripts/make-audio.py texts.json <voices-dir>

Needs `pip install piper-tts` and ffmpeg. Voices (rhasspy/piper-voices):
  fr: fr_FR-siwis-medium  (SIWIS dataset, CC BY 4.0)
  es: es_MX-claude-high   (Apache-2.0)
Writes public/audio/<lang>/<id>.mp3 and data/audio-index.json. <id> is the
FNV-1a 32-bit hash of the NFC text, matching lib/speech/audio.ts.
"""
import json, os, subprocess, sys, tempfile, unicodedata, wave
from piper_tts import PiperVoice

VOICES = {"fr": "fr_FR-siwis-medium", "es": "es_MX-claude-high"}
ROOT = os.path.join(os.path.dirname(__file__), "..")

# Lines the voice mispronounces as written: what to feed it instead (the clip is
# still filed under the displayed text). Found by transcribing every clip back
# with Whisper and listening to the mismatches.
SAY = {
    "I'veut pas v'nir.": "Iveut pas vnir.",  # "I'" was read as a letter
    "J'peux pas, j'travaille.": "Jpeux pas, jtravaille.",  # "j'travaille" came out "j'ai travaille"
}


def audio_id(text: str) -> str:
    h = 0x811C9DC5
    for b in unicodedata.normalize("NFC", text.strip()).encode("utf-8"):
        h = ((h ^ b) * 0x01000193) & 0xFFFFFFFF
    return f"{h:08x}"


def main(texts_path: str, voices_dir: str) -> None:
    texts = json.load(open(texts_path, encoding="utf-8"))
    index_path = os.path.join(ROOT, "data", "audio-index.json")
    index = json.load(open(index_path, encoding="utf-8")) if os.path.exists(index_path) else {}
    for lang, lines in texts.items():
        voice = PiperVoice.load(os.path.join(voices_dir, VOICES[lang] + ".onnx"))
        out_dir = os.path.join(ROOT, "public", "audio", lang)
        os.makedirs(out_dir, exist_ok=True)
        ids = {}
        for text in lines:
            i = audio_id(text)
            if i in ids and ids[i] != text:
                sys.exit(f"hash collision: {text!r} vs {ids[i]!r}")
            ids[i] = text
            mp3 = os.path.join(out_dir, i + ".mp3")
            if os.path.exists(mp3):
                continue
            with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tmp:
                wav_path = tmp.name
            with wave.open(wav_path, "wb") as w:
                voice.synthesize_wav(SAY.get(text, text), w)
            subprocess.run(
                ["ffmpeg", "-loglevel", "error", "-y", "-i", wav_path, "-ac", "1", "-b:a", "40k", mp3],
                check=True,
            )
            os.remove(wav_path)
        index[lang] = sorted(ids)
        print(lang, len(ids), "clips")
    json.dump(index, open(index_path, "w", encoding="utf-8"), separators=(",", ":"))


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
