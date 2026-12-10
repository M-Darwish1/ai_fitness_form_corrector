"""FastAPI server for the AI Form Corrector web app."""
from __future__ import annotations

import json
import os
import re
import tempfile
import uuid
from pathlib import Path
from typing import Any
from urllib.parse import urlencode

from fastapi import FastAPI, File, HTTPException, Query, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, RedirectResponse, Response, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from . import services

ROOT_DIR = services.ROOT_DIR
FRONTEND_DIST = ROOT_DIR / "web" / "frontend" / "dist"


def _build_web_auth():
    require = os.environ.get("COACH_DASHBOARD_AUTH", "") not in ("", "0", "false")
    provs = services.coach_auth.providers()
    if require and provs:
        return services.coach_auth.WebAuth(
            provs, allowed=services.coach_auth.WebAuth.allowed_from_env()
        ), True
    if provs:
        return services.coach_auth.WebAuth(
            provs, allowed=services.coach_auth.WebAuth.allowed_from_env()
        ), False
    return None, False


WEB_AUTH, AUTH_REQUIRED = _build_web_auth()


app = FastAPI(title="AI Form Corrector", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:8000",
        "http://127.0.0.1:8000",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _current_user(request: Request) -> dict | None:
    if WEB_AUTH is not None:
        sess = WEB_AUTH.session(request.headers.get("cookie"))
        if sess:
            return sess
    ident = services.coach_auth.load_identity()
    if ident:
        return {
            "name": ident.get("name"),
            "email": ident.get("email"),
            "provider": ident.get("provider"),
        }
    return None


@app.middleware("http")
async def _auth_gate(request: Request, call_next):
    path = request.url.path
    if AUTH_REQUIRED and WEB_AUTH is not None:
        public_prefixes = ("/login", "/auth/", "/api/auth/", "/api/health", "/assets/")
        if not path.startswith(public_prefixes):
            sess = WEB_AUTH.session(request.headers.get("cookie"))
            if sess is None:
                if path.startswith("/api/"):
                    return JSONResponse({"error": "Sign in required"}, status_code=401)
                return RedirectResponse("/login", status_code=302)
    return await call_next(request)


# ---------------------------------------------------------------- Auth routes
def _base_url(request: Request) -> str:
    proto = request.headers.get("x-forwarded-proto") or request.url.scheme or "http"
    host = request.headers.get("x-forwarded-host") or request.headers.get("host") or "localhost:8000"
    return f"{proto}://{host}"


@app.get("/api/auth/status")
def api_auth_status(request: Request):
    provs = services.coach_auth.providers()
    user = _current_user(request)
    return {
        "auth_required": AUTH_REQUIRED,
        "configured": bool(provs),
        "mode": "authenticated" if user else "local",
        "providers": [{"name": k, "label": p.label} for k, p in provs.items()],
        "user": user,
    }


@app.get("/login")
def login_page(error: str = ""):
    if WEB_AUTH is None:
        return HTMLResponse(
            "<html><body><p>Running in local mode (no OAuth providers configured).</p>"
            '<p><a href="/">Back to app</a></p></body></html>'
        )
    return HTMLResponse(WEB_AUTH.login_page(error))


@app.get("/login/{provider_name}")
def login_start(provider_name: str, request: Request):
    if WEB_AUTH is None:
        return RedirectResponse("/settings", status_code=302)
    try:
        url = WEB_AUTH.start(provider_name, _base_url(request))
        return RedirectResponse(url, status_code=302)
    except services.coach_auth.AuthError as exc:
        return RedirectResponse("/login?" + urlencode({"error": str(exc)}), status_code=302)


@app.get("/auth/callback")
def auth_callback(request: Request):
    if WEB_AUTH is None:
        return RedirectResponse("/", status_code=302)
    query = dict(request.query_params)
    try:
        ident, cookie = WEB_AUTH.finish(query)
        services.coach_auth.save_identity(ident)
    except services.coach_auth.AuthError as exc:
        return RedirectResponse("/login?" + urlencode({"error": str(exc)}), status_code=302)
    resp = RedirectResponse("/", status_code=302)
    secure = (request.headers.get("x-forwarded-proto") or request.url.scheme) == "https"
    resp.headers["Set-Cookie"] = WEB_AUTH.cookie_headers(cookie, secure)
    return resp


@app.get("/logout")
def logout_route(request: Request):
    services.coach_auth.logout()
    resp = RedirectResponse("/login" if AUTH_REQUIRED else "/settings", status_code=302)
    if WEB_AUTH is not None:
        secure = (request.headers.get("x-forwarded-proto") or request.url.scheme) == "https"
        resp.headers["Set-Cookie"] = WEB_AUTH.cookie_headers(None, secure)
    return resp


# ---------------------------------------------------------------- Models
class SessionCreatePayload(BaseModel):
    started: str | None = None
    exercise: str
    reps: list[dict[str, Any]] = Field(default_factory=list)
    plank: dict[str, Any] | None = None
    duration_s: float = 0.0
    avg_hr: float | None = None
    peak_hr: float | None = None


class ReferencePayload(BaseModel):
    exercise: str
    score: int
    trajectory: list[float]


class ProgramParsePayload(BaseModel):
    plan: str


class ProfileRememberPayload(BaseModel):
    category: str = "preferences"
    key: str
    value: str


class ChatRequestPayload(BaseModel):
    conversation_id: str | None = None
    message: str
    live_state: dict[str, Any] | None = None


class ChatConfirmPayload(BaseModel):
    conversation_id: str
    approved: bool


class CalendarBookPayload(BaseModel):
    title: str = "Training with Coach"
    start: str
    minutes: int = 60
    description: str = ""


class LLMSettingsPayload(BaseModel):
    base_url: str | None = None
    model: str | None = None
    api_key: str | None = None


# ---------------------------------------------------------------- Core API
@app.get("/api/health")
def api_health():
    return {"status": "ok", "prompt_version": services.coach_ops.PROMPT_VERSION}


@app.get("/api/overview")
def api_overview(
    days: int | None = Query(default=None, ge=1, le=3650),
    exercise: str | None = Query(default=None),
    day: str | None = Query(default=None),
    demo: bool = Query(default=False),
):
    return services.get_overview_payload(days=days, exercise=exercise, day=day, demo=demo)


@app.get("/api/sessions")
def api_sessions(
    days: int | None = Query(default=None, ge=1, le=3650),
    exercise: str | None = Query(default=None),
    day: str | None = Query(default=None),
    sort: str = Query(default="date"),
    order: str = Query(default="desc"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=200),
    demo: bool = Query(default=False),
):
    return services.list_sessions_payload(
        days=days,
        exercise=exercise,
        day=day,
        sort=sort,
        order=order,
        page=page,
        page_size=page_size,
        demo=demo,
    )


@app.get("/api/sessions/{session_id}")
def api_session_detail(session_id: int, demo: bool = Query(default=False)):
    sess = services.get_session_by_id(session_id, demo=demo)
    if sess is None:
        raise HTTPException(status_code=404, detail="Session not found")
    return sess


@app.post("/api/sessions")
def api_create_session(payload: SessionCreatePayload):
    return services.append_session(payload.model_dump())


@app.get("/api/references")
def api_get_references():
    return services.pose_coach.load_references(str(services.REFS_PATH))


@app.post("/api/references")
def api_save_reference(payload: ReferencePayload):
    if payload.exercise not in services.pose_coach.SPECS:
        raise HTTPException(status_code=400, detail=f"Unknown exercise: {payload.exercise}")
    services.pose_coach.save_reference(
        payload.exercise, payload.trajectory, payload.score, str(services.REFS_PATH)
    )
    return services.pose_coach.load_references(str(services.REFS_PATH))


@app.post("/api/programs/parse")
def api_parse_program(payload: ProgramParsePayload):
    try:
        prog = services.pose_coach.WorkoutProgram.parse(payload.plan)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {
        "ok": True,
        "blocks": prog.blocks,
        "overview": prog.overview(),
    }


# ---------------------------------------------------------------- Profile
@app.get("/api/profile")
def api_get_profile(request: Request):
    session = services.CHAT_MANAGER.get(request.headers.get("x-chat-session"), create=False)
    return _chat_profile(session)


def _chat_profile(session: services.WebChatSession | None):
    rows = session.coach.profile.facts() if session else []
    return {
        "conversation_id": session.id if session else None,
        "categories": list(services.coach_profile.CATEGORIES),
        "facts": [
            {"category": c, "key": k, "value": v, "updated_at": u}
            for c, k, v, u in rows
        ],
    }


@app.post("/api/profile")
def api_remember_fact(payload: ProfileRememberPayload, request: Request):
    session = services.CHAT_MANAGER.get(request.headers.get("x-chat-session"))
    session.coach.profile.remember(payload.category, payload.key, payload.value)
    return _chat_profile(session)


@app.delete("/api/profile/{key}")
def api_forget_fact(key: str, request: Request):
    session = services.CHAT_MANAGER.get(request.headers.get("x-chat-session"), create=False)
    removed = session.coach.profile.forget(key) if session else 0
    return {"removed": removed, **_chat_profile(session)}


# ---------------------------------------------------------------- Chat (SSE)
def _sse(event: str, data: Any) -> str:
    return f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False, default=str)}\n\n"


_MAYBE_ACTION_TAIL = re.compile(r"(?:^|\n)\s*(?:[-*•]\s*)?A(?:C(?:T(?:I(?:O(?:N(?:\s*:.*)?)?)?)?)?)?$", re.I | re.S)


def _friendly_offline_payload(err: Exception) -> dict[str, Any]:
    cfg = services.load_llm_settings(include_key_masked=True)
    model = cfg["model"]
    return {
        "message": f"Coach LLM backend is unreachable at {cfg['base_url']}.",
        "detail": str(err),
        "model": model,
        "base_url": cfg["base_url"],
        "steps": [
            "Start Ollama locally: ollama serve",
            f"Pull the default model if needed: ollama pull {model}",
            "Or configure another OpenAI-compatible endpoint in Settings.",
        ],
    }


def _handle_slash_command(sess: services.WebChatSession, text: str, request: Request) -> str | None:
    stripped = text.strip()
    if stripped.lower() == "/calendar":
        if sess.coach.calendar is None:
            return "Google Calendar is not connected yet. Visit /calendar for setup steps."
        try:
            return sess.coach.calendar.agenda(7)
        except Exception as exc:
            return f"Calendar error: {exc}"
    out = services.coach_profile.handle_command(sess.coach.profile, stripped)
    if out is None:
        out = services.coach_knowledge.handle_command(sess.coach.kb, stripped)
    if out is None and stripped.lower() == "/whoami":
        user = WEB_AUTH.session(request.headers.get("cookie")) if WEB_AUTH is not None else None
        out = f"Signed in as {user.get('name') or user.get('email')}." if user else "Not signed in."
    if out is None and stripped.split(maxsplit=1)[0].lower() in {"/login", "/logout"}:
        out = "Use the account controls in Settings to sign in or sign out."
    return out


def _stream_turn(sess: services.WebChatSession, initial_prompt: str, user_query_for_rag: str):
    """Generator yielding SSE events for one user turn (including up to 2 tool-loop rounds)."""
    coach = sess.coach
    sources = services.retrieve_sources(
        coach.kb,
        user_query_for_rag,
        live_exercise=(sess.live_state or {}).get("exercise"),
    )
    if sources:
        yield _sse("sources", {"sources": sources})

    pending_input: str | None = initial_prompt
    emitted_actions: list[dict[str, Any]] = []
    final_clean_parts: list[str] = []

    for round_idx in range(3):
        if pending_input is None:
            break
        raw_round = ""
        sent_clean_len = 0
        try:
            for delta in coach.ask_stream(pending_input):
                raw_round += delta
                # Strip complete actions and avoid leaking partial ACTION: lines at tail
                cleaned, _ = services.coach_chat.parse_actions(raw_round)
                # Also hold back tail if an unfinished ACTION: or { is forming on the last line
                safe = raw_round
                m = _MAYBE_ACTION_TAIL.search(safe)
                if m:
                    safe = safe[: m.start()]
                safe_clean, _ = services.coach_chat.parse_actions(safe)
                if len(safe_clean) > sent_clean_len:
                    chunk = safe_clean[sent_clean_len:]
                    sent_clean_len = len(safe_clean)
                    yield _sse("token", {"delta": chunk, "round": round_idx})
        except services.coach_chat.CoachOffline as exc:
            yield _sse("offline", _friendly_offline_payload(exc))
            return

        clean_text, acts = services.coach_chat.parse_actions(raw_round)
        if len(clean_text) > sent_clean_len:
            tail = clean_text[sent_clean_len:]
            if tail:
                yield _sse("token", {"delta": tail, "round": round_idx})
        if clean_text:
            final_clean_parts.append(clean_text)

        feedback_blocks: list[str] = []
        for a in acts:
            do = str(a.get("do", ""))
            if sess.gate.needs_confirmation(a) and (
                (do.startswith("calendar_") and coach.calendar is not None)
                or not do.startswith("calendar_")
            ):
                prompt = sess.gate.arm(a)
                yield _sse(
                    "confirmation_required",
                    {
                        "action": a,
                        "description": services.coach_chat.describe_action(a),
                        "prompt": prompt,
                    },
                )
                continue

            ack, fb, applied = services.execute_non_gated_action(coach, a)
            if fb:
                feedback_blocks.append(fb)
                yield _sse("tool_data", {"do": do, "data": fb})
            if ack:
                emitted_actions.append({"action": a, "ack": ack, "applied": applied})
                yield _sse("action", {"action": a, "ack": ack, "applied": applied})

        if not feedback_blocks:
            break

        if round_idx < 2:
            # Separate follow-up visual space if the first round had prose
            if clean_text:
                yield _sse("token", {"delta": "\n\n", "round": round_idx})
            pending_input = coach.app_message(
                "APP DATA",
                "automatic message from the app, not the athlete:\n"
                + "\n".join(feedback_blocks)
                + "\nNow answer the athlete's request using this data.",
            )
        else:
            pending_input = None

    if not coach.is_app_message(initial_prompt):
        coach.learn_async()

    facts = [
        {"category": c, "key": k, "value": v, "updated_at": u}
        for c, k, v, u in (coach.profile.facts() if coach.profile else [])
    ]
    yield _sse(
        "done",
        {
            "conversation_id": sess.id,
            "clean_text": "\n\n".join(final_clean_parts).strip(),
            "actions": emitted_actions,
            "sources": sources,
            "check": coach.last_check,
            "profile_facts": facts,
        },
    )


@app.get("/api/chat/status")
def api_chat_status():
    cfg = services.load_llm_settings(include_key_masked=True)
    return {
        "llm": cfg,
        "calendar_connected": services.coach_calendar.connect_if_configured() is not None,
        "voice_transcribe_available": services.coach_chat.voice_input_available(),
    }


@app.post("/api/chat")
def api_chat_stream(payload: ChatRequestPayload, request: Request):
    msg = payload.message.strip()
    if not msg:
        raise HTTPException(status_code=400, detail="Empty message")
    sess = services.CHAT_MANAGER.get(payload.conversation_id)
    headers = {"X-Chat-Session": sess.id, "Cache-Control": "no-store"}
    with sess.lock:
        if payload.live_state is not None:
            sess.live_state = payload.live_state

        # 1. Slash commands (/profile, /remember, /forget, /exercise, /plates, /calendar, /whoami)
        cmd_out = _handle_slash_command(sess, msg, request)
        if cmd_out is not None:
            facts = [
                {"category": c, "key": k, "value": v, "updated_at": u}
                for c, k, v, u in (sess.coach.profile.facts() if sess.coach.profile else [])
            ]

            def _cmd_gen():
                yield _sse("token", {"delta": cmd_out, "round": 0})
                yield _sse(
                    "done",
                    {
                        "conversation_id": sess.id,
                        "clean_text": cmd_out,
                        "actions": [],
                        "sources": [],
                        "check": None,
                        "profile_facts": facts,
                    },
                )

            return StreamingResponse(_cmd_gen(), media_type="text/event-stream", headers=headers)

        # 2. If user typed "yes" / "no" to an armed ActionGate confirmation
        if sess.gate.pending is not None:
            confirmed = sess.gate.resolve(msg)
            if confirmed is not None:
                return StreamingResponse(
                    _confirm_stream(sess, confirmed), media_type="text/event-stream", headers=headers
                )
            # If not yes, pending is cancelled (matches ActionGate.resolve contract)

        def _gen():
            yield from _stream_turn(sess, msg, msg)

        return StreamingResponse(_gen(), media_type="text/event-stream", headers=headers)


def _confirm_stream(sess: services.WebChatSession, action: dict[str, Any]):
    coach = sess.coach
    do = str(action.get("do", ""))
    ack = ""
    fb = None
    if do.startswith("calendar_"):
        if coach.calendar is None:
            fb = "CALENDAR ERROR: Google Calendar is not connected."
        else:
            ack, fb = services.coach_chat.execute_calendar_action(coach.calendar, action)
    else:
        ack, fb, _ = services.execute_non_gated_action(coach, action)

    if ack:
        yield _sse("action", {"action": action, "ack": ack, "applied": True})
    if fb:
        yield _sse("tool_data", {"do": do, "data": fb})
    followup = coach.app_message(
        "APP DATA",
        "The athlete confirmed and the app executed: "
        + (ack or fb or services.coach_chat.describe_action(action))
        + " Acknowledge in one short sentence, no ACTION lines.",
    )
    yield from _stream_turn(sess, followup, "")


@app.post("/api/chat/confirm")
def api_chat_confirm(payload: ChatConfirmPayload):
    sess = services.CHAT_MANAGER.get(payload.conversation_id, create=False)
    if sess is None:
        raise HTTPException(status_code=404, detail="Chat session ended")
    with sess.lock:
        act = sess.gate.pending
        sess.gate.pending = None
        if act is None:
            raise HTTPException(status_code=404, detail="No pending action to confirm")
        if not payload.approved:
            def _cancel_gen():
                msg = "Cancelled — nothing changed."
                yield _sse("token", {"delta": msg, "round": 0})
                yield _sse(
                    "done",
                    {
                        "conversation_id": sess.id,
                        "clean_text": msg,
                        "actions": [],
                        "sources": [],
                        "check": None,
                    },
                )

            return StreamingResponse(_cancel_gen(), media_type="text/event-stream")

        return StreamingResponse(
            _confirm_stream(sess, act), media_type="text/event-stream"
        )


@app.post("/api/chat/session/{session_id}/end", status_code=204)
def api_end_chat_session(session_id: str, request: Request):
    if request.headers.get("sec-fetch-site") == "cross-site":
        raise HTTPException(status_code=403)
    services.CHAT_MANAGER.discard(session_id)
    return Response(status_code=204, headers={"Cache-Control": "no-store"})


@app.post("/api/chat/transcribe")
async def api_chat_transcribe(file: UploadFile = File(...)):
    """Transcribe uploaded mono audio if faster-whisper + numpy/av/wave are available."""
    if not services.coach_chat.voice_input_available():
        raise HTTPException(
            status_code=501,
            detail="Server-side Whisper transcription is not available; use browser SpeechRecognition.",
        )
    data = await file.read()
    with tempfile.NamedTemporaryFile(suffix=Path(file.filename or "audio.webm").suffix or ".webm", delete=False) as tmp:
        tmp.write(data)
        tmp_path = tmp.name
    try:
        import numpy as np
        # Decode audio via PyAV (installed with faster-whisper) to 16kHz mono float32
        try:
            import av
            container = av.open(tmp_path)
            resampler = av.audio.resampler.AudioResampler(format="flt", layout="mono", rate=16000)
            chunks = []
            for frame in container.decode(audio=0):
                for out_frame in resampler.resample(frame):
                    chunks.append(out_frame.to_ndarray().reshape(-1))
            audio = np.concatenate(chunks) if chunks else np.zeros(1, dtype="float32")
            container.close()
        except Exception as exc:
            raise HTTPException(status_code=400, detail=f"Could not decode audio: {exc}") from exc

        text = services.coach_chat._transcribe_audio(audio.astype("float32"))
        return {"text": text}
    finally:
        try:
            os.remove(tmp_path)
        except OSError:
            pass


# ---------------------------------------------------------------- Knowledge & Library
@app.get("/api/knowledge/notes")
def api_knowledge_notes():
    return {
        "articles": services.load_knowledge_articles(),
        "faults": services.fault_catalogue_payload(),
        "specs": services.exercise_specs_payload(),
    }


@app.get("/api/knowledge/search")
def api_knowledge_search(
    q: str = Query(default=""),
    k: int = Query(default=8, ge=1, le=30),
    kind: str = Query(default="all"),
):
    kb = services.coach_knowledge.default_kb()
    kinds = ("note", "exercise") if kind == "all" else (kind,)
    hits = kb.search(q, k=k, kinds=kinds)
    return {
        "query": q,
        "hits": [
            {
                "kind": h["kind"],
                "id": h["id"],
                "title": h["title"],
                "topic": h["topic"],
                "text": h["text"],
                "score": h["score"],
                "entry": h.get("entry"),
            }
            for h in hits
        ],
    }


@app.get("/api/exercises/meta")
def api_exercises_meta():
    return services.catalogue_metadata()


@app.get("/api/exercises")
def api_exercises(
    q: str = Query(default=""),
    muscle: str = Query(default=""),
    equipment: str = Query(default=""),
    level: str = Query(default=""),
    mechanic: str = Query(default=""),
    trackable_only: bool = Query(default=False),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=24, ge=1, le=100),
):
    return services.query_exercises(
        q=q,
        muscle=muscle,
        equipment=equipment,
        level=level,
        mechanic=mechanic,
        trackable_only=trackable_only,
        page=page,
        page_size=page_size,
    )


@app.get("/api/exercises/{exercise_id}")
def api_exercise_detail(exercise_id: str):
    detail = services.get_exercise_detail(exercise_id)
    if detail is None:
        raise HTTPException(status_code=404, detail="Exercise not found")
    return detail


@app.get("/api/plates")
def api_plates(
    kg: float = Query(..., gt=0),
    bar_kg: float = Query(default=20.0, ge=0),
):
    return services.compute_plates_payload(kg=kg, bar_kg=bar_kg)


# ---------------------------------------------------------------- Calendar
@app.get("/api/calendar/week")
def api_calendar_week(days: int = Query(default=7, ge=1, le=31)):
    creds_present = os.path.exists(services.coach_calendar.CREDS_FILE)
    cal = services.coach_calendar.connect_if_configured()
    if cal is None:
        return {
            "configured": False,
            "credentials_present": creds_present,
            "events": [],
            "agenda": "",
            "setup_help": services.coach_calendar.SETUP_HELP,
        }
    try:
        events = cal.events(days)
        agenda = cal.agenda(days)
        return {
            "configured": True,
            "credentials_present": creds_present,
            "events": events,
            "agenda": agenda,
            "setup_help": services.coach_calendar.SETUP_HELP,
        }
    except services.coach_calendar.CalendarError as exc:
        return {
            "configured": True,
            "credentials_present": creds_present,
            "events": [],
            "agenda": "",
            "error": str(exc),
            "setup_help": services.coach_calendar.SETUP_HELP,
        }


@app.post("/api/calendar/book")
def api_calendar_book(payload: CalendarBookPayload):
    cal = services.coach_calendar.connect_if_configured()
    if cal is None:
        raise HTTPException(status_code=400, detail="Google Calendar is not connected yet.")
    try:
        when = cal.book(payload.title, payload.start, payload.minutes, payload.description)
        return {"ok": True, "booked": when, "title": payload.title}
    except services.coach_calendar.CalendarError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


# ---------------------------------------------------------------- Model / Eval / MCP / Devices
@app.get("/api/model")
def api_model():
    return services.get_model_payload()


@app.get("/api/coach-eval")
def api_coach_eval():
    return services.get_coach_eval_payload()


@app.get("/api/mcp/tools")
def api_mcp_tools():
    return services.get_mcp_payload()


@app.get("/api/devices")
def api_devices(probe: bool = Query(default=False)):
    rep = services.coach_devices.gather(ble=False, probe=probe)
    return json.loads(rep.to_json())


# ---------------------------------------------------------------- Settings & Data export/import
@app.get("/api/settings")
def api_get_settings():
    return {
        "llm": services.load_llm_settings(include_key_masked=True),
        "storage": {
            "workout_log": str(services.LOG_PATH),
            "profile_db": str(services.PROFILE_DB),
            "references": str(services.REFS_PATH),
            "llm_settings": str(services.SETTINGS_PATH),
        },
        "exercises": services.exercise_specs_payload(),
    }


@app.post("/api/settings/llm")
def api_save_llm(payload: LLMSettingsPayload):
    updated = services.save_llm_settings(payload.base_url, payload.model, payload.api_key)
    return {"llm": updated}


@app.post("/api/doctor")
def api_doctor():
    return services.run_doctor_check()


@app.get("/api/export.csv")
def api_export_csv():
    history = services.coach_dashboard.load_history(str(services.LOG_PATH))
    with tempfile.NamedTemporaryFile(suffix=".csv", delete=False) as tmp:
        tmp_path = tmp.name
    try:
        services.coach_dashboard.export_csv(history, tmp_path)
        content = Path(tmp_path).read_bytes()
    finally:
        try:
            os.remove(tmp_path)
        except OSError:
            pass
    return Response(
        content=content,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="workout_log.csv"'},
    )


@app.get("/api/export.json")
def api_export_json():
    history = services.coach_dashboard.load_history(str(services.LOG_PATH))
    content = json.dumps(history, indent=1, ensure_ascii=False).encode("utf-8")
    return Response(
        content=content,
        media_type="application/json; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="workout_log.json"'},
    )


@app.post("/api/import-csv")
async def api_import_csv(file: UploadFile = File(...)):
    raw = await file.read()
    suffix = Path(file.filename or "import.csv").suffix or ".csv"
    with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as tmp:
        tmp.write(raw)
        tmp_path = tmp.name
    try:
        with services._LOG_LOCK:
            added, skipped = services.coach_dashboard.import_csv(tmp_path, str(services.LOG_PATH))
        return {"added": added, "skipped": skipped}
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"CSV import failed: {exc}") from exc
    finally:
        try:
            os.remove(tmp_path)
        except OSError:
            pass


@app.delete("/api/data")
def api_delete_data(include_profile: bool = Query(default=False)):
    with services._LOG_LOCK:
        tmp = str(services.LOG_PATH) + ".tmp"
        with open(tmp, "w", encoding="utf-8") as fh:
            fh.write("[]\n")
        os.replace(tmp, services.LOG_PATH)
    if include_profile:
        services.get_profile_store().forget("all")
    if services.REFS_PATH.exists():
        try:
            services.REFS_PATH.write_text("{}\n", encoding="utf-8")
        except OSError:
            pass
    return {"ok": True}


# ---------------------------------------------------------------- Production SPA
if FRONTEND_DIST.is_dir():
    class ImmutableStaticFiles(StaticFiles):
        """Hashed build assets never change under the same name."""

        async def get_response(self, path: str, scope):
            response = await super().get_response(path, scope)
            if response.status_code == 200:
                response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
            return response

    assets_dir = FRONTEND_DIST / "assets"
    if assets_dir.is_dir():
        app.mount("/assets", ImmutableStaticFiles(directory=str(assets_dir)), name="assets")

    # The shell must never be cached, otherwise a browser keeps loading an old
    # index.html that points at deleted bundles after a rebuild.
    NO_STORE = {"Cache-Control": "no-store, must-revalidate"}

    @app.get("/{full_path:path}")
    def spa_fallback(full_path: str):
        if full_path.startswith("api/"):
            raise HTTPException(status_code=404, detail="API endpoint not found")
        candidate = (FRONTEND_DIST / full_path).resolve()
        if full_path and candidate.is_file() and str(candidate).startswith(str(FRONTEND_DIST.resolve())):
            # Only the unhashed shell must stay fresh; the model/wasm blobs are
            # large and change rarely.
            age = 3600 if candidate.suffix == ".json" else 604800
            return FileResponse(
                str(candidate),
                headers={"Cache-Control": f"public, max-age={age}"},
            )
        return FileResponse(str(FRONTEND_DIST / "index.html"), headers=NO_STORE)
