"""Portable entry point for the website and optional Ollama fallback."""

import os
from pathlib import Path

from fastapi.responses import FileResponse
from starlette.routing import Route

import coach_chat

PrimaryClient = coach_chat.LLMClient


class FallbackClient(PrimaryClient):
    def _fallback(self):
        return PrimaryClient(
            base_url=os.environ["COACH_LLM_FALLBACK_URL"],
            model=os.environ.get("COACH_LLM_FALLBACK_MODEL", "llama3.2:1b"),
            api_key="ollama",
        )

    def chat(self, messages):
        try:
            return super().chat(messages)
        except coach_chat.CoachOffline:
            return self._fallback().chat(messages)

    def chat_stream(self, messages):
        started = False
        try:
            for chunk in super().chat_stream(messages):
                started = True
                yield chunk
        except coach_chat.CoachOffline:
            if started:
                raise
            yield from self._fallback().chat_stream(messages)


if os.environ.get("COACH_LLM_FALLBACK_URL"):
    coach_chat.LLMClient = FallbackClient

from web.backend.app import app

asset_links = Path(__file__).with_name("android-assetlinks.json")

if asset_links.is_file():
    def android_asset_links(request):
        return FileResponse(asset_links, media_type="application/json")

    app.router.routes.insert(0, Route("/.well-known/assetlinks.json", android_asset_links))
