"""Application configuration settings."""

from __future__ import annotations

import os
from functools import lru_cache


class Settings:
    """Runtime configuration settings."""

    def __init__(self) -> None:
        self._whisper_model: str | None = None
        self._whisper_device: str | None = None
        self._whisper_compute_type: str | None = None

    @property
    def whisper_model(self) -> str:
        if self._whisper_model is not None:
            return self._whisper_model
        return os.getenv("WHISPER_MODEL", "large-v3").strip() or "large-v3"

    @whisper_model.setter
    def whisper_model(self, value: str) -> None:
        self._whisper_model = value

    @property
    def whisper_device(self) -> str:
        if self._whisper_device is not None:
            return self._whisper_device
        return os.getenv("WHISPER_DEVICE", "cuda").strip() or "cuda"

    @whisper_device.setter
    def whisper_device(self, value: str) -> None:
        self._whisper_device = value

    @property
    def whisper_compute_type(self) -> str:
        if self._whisper_compute_type is not None:
            return self._whisper_compute_type
        return os.getenv("WHISPER_COMPUTE_TYPE", "int8_float16").strip() or "int8_float16"

    @whisper_compute_type.setter
    def whisper_compute_type(self, value: str) -> None:
        self._whisper_compute_type = value

    @property
    def whisper_max_upload_bytes(self) -> int:
        val = os.getenv("WHISPER_MAX_UPLOAD_BYTES", str(25 * 1024 * 1024)).strip()
        try:
            return int(val)
        except ValueError:
            return 25 * 1024 * 1024


@lru_cache
def get_settings() -> Settings:
    return Settings()
