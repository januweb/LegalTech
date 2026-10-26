# Local Whisper model credits

This project keeps the voice pipeline fully local and uses faster-whisper with local Hugging Face checkpoints for the weaker Indic languages.

## Fine-tuned models used

- Tamil: `vasista22/whisper-tamil-medium`
- Telugu: `vasista22/whisper-telugu-large-v2`
- Kannada: `vasista22/whisper-kannada-medium`

These models are downloaded into `backend/models/hf/<lang>/` and are not sent to any external API during recognition or translation.

## Source and licensing note

The model repositories are original Hugging Face model cards contributed by the respective authors. Their exact licenses should be checked in each repository before production use or redistribution.

This project does not vendor or repackage these weights into a git-tracked artifact; the local cache directory is intentionally ignored in git to keep the workspace lean and avoid committing large model files.
