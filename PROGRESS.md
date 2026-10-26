Phase 1: diagnosed the voice path as local faster-whisper with CUDA and confirmed no Groq/OpenAI-cloud/LLM in the transcription route.
Phase 2: reproduced the translation regression in backend tests; non-English voice translation was still invoking the LLM helper instead of using the Whisper translate pass.
Phase 3: fixed the voice stack to use the loaded Whisper model for both transcription and English translation only, with the default model set to local large-v3 on CUDA and the backend STT suite passing.
Phase 4: verified the backend voice fix with the STT regression suite; the full real-mic end-to-end audio benchmark remains unverified because the HF model download and laptop mic validation were not completed in this session.
