"""Backend services delegating directly to the existing AI Form Corrector modules."""
from __future__ import annotations

import csv
import datetime as dt
import json
import os
import sys
import threading
import time
import urllib.error
import urllib.request
import uuid
from pathlib import Path
from typing import Any

ROOT_DIR = Path(__file__).resolve().parents[2]
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

import coach_auth  # noqa: E402
import coach_calendar  # noqa: E402
import coach_chat  # noqa: E402
import coach_dashboard  # noqa: E402
import coach_devices  # noqa: E402
import coach_eval  # noqa: E402
import coach_hud  # noqa: E402
import coach_knowledge  # noqa: E402
import coach_mcp  # noqa: E402
import coach_ops  # noqa: E402
import coach_profile  # noqa: E402
import pose_coach  # noqa: E402

LOG_PATH = Path(os.environ.get("COACH_LOG", str(ROOT_DIR / "workout_log.json")))
PROFILE_DB = Path(os.environ.get("COACH_PROFILE_DB", str(ROOT_DIR / "coach_profile.db")))
REFS_PATH = Path(os.environ.get("COACH_REFERENCES", str(ROOT_DIR / "references.json")))
SETTINGS_PATH = Path(__file__).resolve().parent / "settings.json"
LIVE_FILE = Path(os.environ.get("COACH_LIVE_FILE", str(ROOT_DIR / "data" / "live_state.json")))

_LOG_LOCK = threading.Lock()
_SETTINGS_LOCK = threading.Lock()
_PROFILE_STORE: coach_profile.ProfileStore | None = None
_PROFILE_LOCK = threading.Lock()


def get_profile_store() -> coach_profile.ProfileStore:
    global _PROFILE_STORE
    with _PROFILE_LOCK:
        if _PROFILE_STORE is None or str(_PROFILE_STORE.path) != str(PROFILE_DB):
            _PROFILE_STORE = coach_profile.ProfileStore(str(PROFILE_DB))
        return _PROFILE_STORE


def exercise_display_name(key: str) -> str:
    if key == "auto":
        return "Auto-detected"
    return coach_dashboard.exercise_name(key)


def fault_display_name(key: str) -> str:
    return coach_dashboard.fault_name(key)


def exercise_specs_payload() -> dict[str, dict[str, Any]]:
    kb = coach_knowledge.default_kb()
    out: dict[str, dict[str, Any]] = {}
    for key in coach_hud.EXERCISE_KEYS:
        sp = pose_coach.SPECS[key]
        fault_keys = [f for f, _ in pose_coach.LIVE_RULES.get(key, [])]
        if sp.mode == "reps":
            fault_keys.extend(["shallow", "too_fast"])
        fault_keys = list(dict.fromkeys(fault_keys))
        out[key] = {
            "name": key,
            "label": exercise_display_name(key),
            "signal": sp.signal,
            "mode": sp.mode,
            "concentric": sp.concentric,
            "start_below": sp.start_below,
            "bottom_below": sp.bottom_below,
            "lockout_above": sp.lockout_above,
            "min_rep_s": sp.min_rep_s,
            "min_concentric_s": sp.min_concentric_s,
            "camera_hint": sp.camera_hint,
            "muscles": kb.muscles_for(key)[:5],
            "faults": [
                {
                    "key": fk,
                    "label": fault_display_name(fk),
                    "priority": pose_coach.FAULT_MSGS[fk][0],
                    "cue": pose_coach.FAULT_MSGS[fk][1],
                    "penalty": pose_coach.FAULT_MSGS[fk][2],
                }
                for fk in fault_keys
                if fk in pose_coach.FAULT_MSGS
            ],
        }
    return out


def fault_catalogue_payload() -> dict[str, dict[str, Any]]:
    return {
        key: {
            "key": key,
            "label": fault_display_name(key),
            "priority": prio,
            "cue": cue,
            "penalty": pen,
            "regions": list(coach_hud.FAULT_REGIONS.get(key, ())),
        }
        for key, (prio, cue, pen) in pose_coach.FAULT_MSGS.items()
    }


def _session_dt(s: dict) -> dt.date | None:
    return coach_dashboard._session_date(s)


def _filter_history(
    history: list[dict],
    days: int | None = None,
    exercise: str | None = None,
    day: str | None = None,
    today: dt.date | None = None,
) -> tuple[list[dict], list[dict]]:
    """Return (current_slice, previous_period_slice) preserving log order."""
    today = today or dt.date.today()
    cur: list[dict] = []
    prev: list[dict] = []
    cutoff = (today - dt.timedelta(days=days - 1)) if days and days > 0 else None
    prev_start = (cutoff - dt.timedelta(days=days)) if cutoff and days else None

    for idx, s in enumerate(history):
        ex = s.get("exercise") or "?"
        if exercise and exercise != "all" and ex != exercise:
            continue
        d = _session_dt(s)
        if day:
            if not d or d.isoformat() != day:
                continue
        item = dict(s)
        item["_idx"] = idx
        if cutoff is None:
            cur.append(item)
        elif d is not None:
            if d >= cutoff:
                cur.append(item)
            elif prev_start is not None and prev_start <= d < cutoff:
                prev.append(item)
    return cur, prev


def _enrich_session_detail(raw: dict, idx: int) -> dict[str, Any]:
    detail = coach_dashboard.session_detail(raw)
    detail["id"] = idx
    ex = raw.get("exercise") or "?"
    detail["exercise_label"] = exercise_display_name(ex)
    sp = pose_coach.SPECS.get(ex)
    detail["spec"] = (
        {
            "signal": sp.signal,
            "mode": sp.mode,
            "concentric": sp.concentric,
            "start_below": sp.start_below,
            "bottom_below": sp.bottom_below,
            "lockout_above": sp.lockout_above,
            "min_concentric_s": sp.min_concentric_s,
        }
        if sp
        else None
    )
    raw_reps = raw.get("reps") or []
    enriched_reps = []
    for i, rep in enumerate(detail.get("reps", [])):
        rr = raw_reps[i] if i < len(raw_reps) else {}
        enriched_reps.append(
            {
                **rep,
                "min_angle": rr.get("min_angle"),
                "load_kg": rr.get("load_kg"),
                "fault_keys": rr.get("faults") or [],
            }
        )
    detail["reps"] = enriched_reps
    raw_fc = (raw.get("summary") or {}).get("fault_counts") or {}
    detail["fault_counts_raw"] = raw_fc
    detail["peak_hr"] = (raw.get("summary") or {}).get("peak_hr")
    return detail


def _compute_period_deltas(cur_agg: dict, prev_agg: dict, has_prev: bool) -> dict[str, Any]:
    if not has_prev or not prev_agg["totals"]["sessions"]:
        return {}
    c = cur_agg["totals"]
    p = prev_agg["totals"]
    deltas: dict[str, Any] = {
        "sessions": c["sessions"] - p["sessions"],
        "reps": c["reps"] - p["reps"],
        "active_days": c["active_days"] - p["active_days"],
        "duration_s": round(c["duration_s"] - p["duration_s"], 1),
        "volume_kg": round((c.get("volume_kg") or 0) - (p.get("volume_kg") or 0), 1),
        "prs": (c.get("prs") or 0) - (p.get("prs") or 0),
    }
    if c.get("recent_avg_score") is not None and p.get("recent_avg_score") is not None:
        deltas["recent_avg_score"] = round(c["recent_avg_score"] - p["recent_avg_score"], 1)
    if c.get("avg_similarity") is not None and p.get("avg_similarity") is not None:
        deltas["avg_similarity"] = round(c["avg_similarity"] - p["avg_similarity"], 1)
    if c.get("avg_hr") is not None and p.get("avg_hr") is not None:
        deltas["avg_hr"] = round(c["avg_hr"] - p["avg_hr"], 1)
    return deltas


def _compute_fault_analysis(filtered_history: list[dict]) -> dict[str, Any]:
    overall: dict[str, int] = {}
    by_exercise: dict[str, dict[str, int]] = {}
    by_day: dict[str, dict[str, int]] = {}
    now_cutoff = dt.date.today() - dt.timedelta(days=29)
    month_counts: dict[str, int] = {}

    for s in filtered_history:
        ex = s.get("exercise") or "?"
        d = _session_dt(s)
        d_iso = d.isoformat() if d else None
        fc = (s.get("summary") or {}).get("fault_counts") or {}
        for fk, cnt in fc.items():
            try:
                val = int(cnt)
            except (TypeError, ValueError):
                continue
            if val <= 0:
                continue
            overall[fk] = overall.get(fk, 0) + val
            ex_map = by_exercise.setdefault(ex, {})
            ex_map[fk] = ex_map.get(fk, 0) + val
            if d_iso:
                day_map = by_day.setdefault(d_iso, {})
                day_map[fk] = day_map.get(fk, 0) + val
            if d and d >= now_cutoff:
                month_counts[fk] = month_counts.get(fk, 0) + val

    top_overall = [
        {
            "key": k,
            "label": fault_display_name(k),
            "count": v,
        }
        for k, v in sorted(overall.items(), key=lambda kv: -kv[1])
    ]
    top_month = (
        max(month_counts.items(), key=lambda kv: kv[1]) if month_counts else None
    )
    trend = [
        {"date": d_iso, **{k: v for k, v in counts.items()}}
        for d_iso, counts in sorted(by_day.items())
    ]
    return {
        "overall": top_overall,
        "by_exercise": {
            ex: [
                {"key": k, "label": fault_display_name(k), "count": v}
                for k, v in sorted(m.items(), key=lambda kv: -kv[1])
            ]
            for ex, m in sorted(by_exercise.items())
        },
        "trend": trend[-30:],
        "top_this_month": (
            {
                "key": top_month[0],
                "label": fault_display_name(top_month[0]),
                "count": top_month[1],
            }
            if top_month
            else None
        ),
    }


def _compute_insights(filtered_history: list[dict], agg: dict) -> list[dict[str, Any]]:
    """Deterministic, strictly data-backed insights from the filtered sessions."""
    insights: list[dict[str, Any]] = []
    if not filtered_history:
        return insights

    by_ex: dict[str, list[dict]] = {}
    for s in filtered_history:
        by_ex.setdefault(s.get("exercise") or "?", []).append(s)

    # 1. Dominant fault across the last up to 5 scored sessions for each exercise
    for ex, sess_list in sorted(by_ex.items()):
        if ex == "auto":
            continue
        scored_sess = [s for s in sess_list if (s.get("summary") or {}).get("reps", 0) > 0]
        if len(scored_sess) >= 2:
            window = scored_sess[-5:]
            fault_sess_counts: dict[str, int] = {}
            for s in window:
                fc = (s.get("summary") or {}).get("fault_counts") or {}
                for fk, cnt in fc.items():
                    if cnt:
                        fault_sess_counts[fk] = fault_sess_counts.get(fk, 0) + 1
            if fault_sess_counts:
                top_f, n_sess = max(fault_sess_counts.items(), key=lambda kv: kv[1])
                if n_sess >= 2:
                    ex_lbl = exercise_display_name(ex).capitalize()
                    f_lbl = fault_display_name(top_f)
                    insights.append(
                        {
                            "id": f"fault_{ex}_{top_f}",
                            "kind": "fault",
                            "exercise": ex,
                            "fault": top_f,
                            "title": f"{ex_lbl} {f_lbl} in {n_sess} of last {len(window)} sets",
                            "detail": f"Appeared in {n_sess} of your last {len(window)} {exercise_display_name(ex)} sets.",
                            "prompt": f"My {exercise_display_name(ex)} sets had '{f_lbl}' in {n_sess} of my last {len(window)} sets. What cue and accessory work fixes that?",
                        }
                    )

        # 2. Form score trend across recent vs prior sessions (same exercise)
        scores = [
            (s.get("summary") or {}).get("avg_score")
            for s in sess_list
            if (s.get("summary") or {}).get("avg_score") is not None
        ]
        if len(scores) >= 6:
            recent_avg = sum(scores[-3:]) / 3
            prior_avg = sum(scores[-6:-3]) / 3
            diff = round(recent_avg - prior_avg, 1)
            if abs(diff) >= 2.0:
                direction = "up" if diff > 0 else "down"
                ex_lbl = exercise_display_name(ex).capitalize()
                insights.append(
                    {
                        "id": f"trend_{ex}",
                        "kind": "positive" if diff > 0 else "warning",
                        "exercise": ex,
                        "title": f"{ex_lbl} scores {direction} {abs(diff):g} pts",
                        "detail": f"Last 3 {exercise_display_name(ex)} sets averaged {recent_avg:.1f} vs {prior_avg:.1f} in the 3 before.",
                        "prompt": f"My {exercise_display_name(ex)} average score went from {prior_avg:.1f} to {recent_avg:.1f}. What should I adjust next session?",
                    }
                )

    # 3. High velocity loss (>20%) in recent sessions
    fatigue_hits = [
        s
        for s in filtered_history[-10:]
        if ((s.get("summary") or {}).get("velocity_loss_pct") or 0) > 20
    ]
    if fatigue_hits:
        last_f = fatigue_hits[-1]
        vl = last_f["summary"]["velocity_loss_pct"]
        ex = last_f.get("exercise") or "?"
        insights.append(
            {
                "id": "fatigue_recent",
                "kind": "warning",
                "exercise": ex,
                "title": f"Velocity dropped {vl:g}% on recent {exercise_display_name(ex)}",
                "detail": f"{len(fatigue_hits)} of your last {min(10, len(filtered_history))} sets crossed the 20% velocity-loss fatigue line.",
                "prompt": f"My concentric speed dropped {vl:g}% in a recent {exercise_display_name(ex)} set. Should I cap reps earlier or rest longer?",
            }
        )

    # 4. Recovery status highlight
    recovering = [r["muscle"] for r in agg.get("recovery", []) if r["status"] == "recovering"]
    ready = [r["muscle"] for r in agg.get("recovery", []) if r["status"] == "ready"]
    if recovering:
        insights.append(
            {
                "id": "recovery_status",
                "kind": "info",
                "title": f"{len(recovering)} muscle group(s) still recovering (<48 h)",
                "detail": f"Recovering: {', '.join(recovering[:4])}. Ready to train: {', '.join(ready[:4]) or 'none yet'}.",
                "prompt": f"These muscle groups are still recovering (<48 h): {', '.join(recovering)}. Ready: {', '.join(ready)}. What should I train today?",
            }
        )

    return insights[:6]


def get_overview_payload(
    days: int | None = None,
    exercise: str | None = None,
    day: str | None = None,
    demo: bool = False,
) -> dict[str, Any]:
    raw_history = coach_dashboard.demo_history() if demo else coach_dashboard.load_history(str(LOG_PATH))
    filtered, prev_slice = _filter_history(raw_history, days=days, exercise=exercise, day=day)
    agg = coach_dashboard.aggregate(filtered)
    prev_agg = coach_dashboard.aggregate(prev_slice) if prev_slice else {"totals": {"sessions": 0}}
    deltas = _compute_period_deltas(agg, prev_agg, has_prev=bool(days and not day))

    # Sparklines per KPI (last up to 14 sessions in slice)
    scored_tail = [
        (s.get("summary") or {}).get("avg_score")
        for s in filtered[-16:]
        if (s.get("summary") or {}).get("avg_score") is not None
    ]
    reps_tail = [(s.get("summary") or {}).get("reps") or 0 for s in filtered[-16:]]
    vol_tail = [(s.get("summary") or {}).get("volume_kg") or 0 for s in filtered[-16:] if (s.get("summary") or {}).get("volume_kg")]
    sim_tail = [(s.get("summary") or {}).get("avg_similarity") for s in filtered[-16:] if (s.get("summary") or {}).get("avg_similarity") is not None]
    hr_tail = [(s.get("summary") or {}).get("avg_hr") for s in filtered[-16:] if (s.get("summary") or {}).get("avg_hr")]

    # Map recent sessions with real log indices
    recent_rows = []
    for s in reversed(filtered):
        summ = s.get("summary") or {}
        plank = s.get("plank") or None
        hold = plank.get("total_hold_s", 0.0) if plank else 0.0
        top_fault = max((summ.get("fault_counts") or {}).items(), key=lambda kv: kv[1], default=(None, 0))[0]
        recent_rows.append(
            {
                "id": s["_idx"],
                "date": s.get("started", "?"),
                "exercise": s.get("exercise") or "?",
                "exercise_label": exercise_display_name(s.get("exercise") or "?"),
                "reps": summ.get("reps") or 0,
                "score": summ.get("avg_score"),
                "hold_s": round(hold, 1) if hold else None,
                "top_fault": top_fault,
                "top_fault_label": fault_display_name(top_fault) if top_fault else None,
                "tempo_s": summ.get("avg_concentric_s"),
                "similarity": summ.get("avg_similarity"),
                "velocity_loss_pct": summ.get("velocity_loss_pct"),
                "avg_hr": summ.get("avg_hr"),
                "volume_kg": summ.get("volume_kg"),
                "e1rm_kg": summ.get("e1rm_kg"),
                "prs": summ.get("prs") or [],
            }
        )

    last_detail = _enrich_session_detail(filtered[-1], filtered[-1]["_idx"]) if filtered else None

    # Enrich exercises dict with human labels
    for ex_key, ex_data in agg["exercises"].items():
        ex_data["label"] = exercise_display_name(ex_key)
        ex_data["faults_human"] = [
            {"key": k, "label": fault_display_name(k), "count": v}
            for k, v in sorted(ex_data["faults"].items(), key=lambda kv: -kv[1])
        ]

    available_exercises = sorted({s.get("exercise") or "?" for s in raw_history})
    return {
        "demo": demo,
        "filters": {"days": days, "exercise": exercise, "day": day},
        "available_exercises": [
            {"key": k, "label": exercise_display_name(k)} for k in available_exercises
        ],
        "totals": agg["totals"],
        "deltas": deltas,
        "sparklines": {
            "score": scored_tail,
            "reps": reps_tail,
            "volume": vol_tail,
            "similarity": sim_tail,
            "hr": hr_tail,
        },
        "weekly": agg["weekly"],
        "exercises": agg["exercises"],
        "recent": recent_rows[:12],
        "day_reps": agg["day_reps"],
        "last_session": last_detail,
        "recovery": agg["recovery"],
        "fault_analysis": _compute_fault_analysis(filtered),
        "insights": _compute_insights(filtered, agg),
        "specs": exercise_specs_payload(),
        "fault_catalogue": fault_catalogue_payload(),
    }


def list_sessions_payload(
    days: int | None = None,
    exercise: str | None = None,
    day: str | None = None,
    sort: str = "date",
    order: str = "desc",
    page: int = 1,
    page_size: int = 20,
    demo: bool = False,
) -> dict[str, Any]:
    raw_history = coach_dashboard.demo_history() if demo else coach_dashboard.load_history(str(LOG_PATH))
    filtered, _ = _filter_history(raw_history, days=days, exercise=exercise, day=day)
    rows = []
    for s in filtered:
        summ = s.get("summary") or {}
        plank = s.get("plank") or None
        hold = plank.get("total_hold_s", 0.0) if plank else 0.0
        top_fault = max((summ.get("fault_counts") or {}).items(), key=lambda kv: kv[1], default=(None, 0))[0]
        rows.append(
            {
                "id": s["_idx"],
                "date": s.get("started", "?"),
                "exercise": s.get("exercise") or "?",
                "exercise_label": exercise_display_name(s.get("exercise") or "?"),
                "reps": summ.get("reps") or 0,
                "score": summ.get("avg_score"),
                "hold_s": round(hold, 1) if hold else None,
                "duration_s": s.get("duration_s") or 0.0,
                "top_fault": top_fault,
                "top_fault_label": fault_display_name(top_fault) if top_fault else None,
                "tempo_s": summ.get("avg_concentric_s"),
                "similarity": summ.get("avg_similarity"),
                "velocity_loss_pct": summ.get("velocity_loss_pct"),
                "avg_hr": summ.get("avg_hr"),
                "peak_hr": summ.get("peak_hr"),
                "volume_kg": summ.get("volume_kg"),
                "e1rm_kg": summ.get("e1rm_kg"),
                "prs": summ.get("prs") or [],
            }
        )

    reverse = order.lower() != "asc"

    def _sort_key(row: dict):
        val = row.get(sort)
        if val is None:
            return (1 if reverse else 0, "")
        return (0, val)

    # Secondary sort by id so ties keep deterministic chronological order
    rows.sort(key=lambda r: (r["date"], r["id"]), reverse=reverse)
    if sort != "date":
        if sort in ("reps", "score", "hold_s", "tempo_s", "similarity", "velocity_loss_pct", "avg_hr", "volume_kg", "e1rm_kg", "duration_s"):
            rows.sort(key=lambda r: (r.get(sort) is None, -(r.get(sort) or 0) if reverse else (r.get(sort) or 0)))
        else:
            rows.sort(key=lambda r: str(r.get(sort) or ""), reverse=reverse)

    total = len(rows)
    start = max(0, (page - 1) * page_size)
    end = start + page_size
    return {
        "total": total,
        "page": page,
        "page_size": page_size,
        "items": rows[start:end],
    }


def get_session_by_id(session_id: int, demo: bool = False) -> dict[str, Any] | None:
    raw_history = coach_dashboard.demo_history() if demo else coach_dashboard.load_history(str(LOG_PATH))
    if 0 <= session_id < len(raw_history):
        return _enrich_session_detail(raw_history[session_id], session_id)
    return None


def append_session(payload: dict[str, Any]) -> dict[str, Any]:
    """Append a finished browser session to workout_log.json in exact pose_coach schema."""
    exercise = str(payload.get("exercise") or "squat")
    started = str(payload.get("started") or time.strftime("%Y-%m-%d %H:%M:%S"))
    duration_s = round(float(payload.get("duration_s") or 0.0), 1)
    raw_reps = payload.get("reps") or []
    reps: list[dict[str, Any]] = []
    for idx, r in enumerate(raw_reps):
        reps.append(
            {
                "n": int(r.get("n", idx + 1)),
                "score": int(r["score"]) if r.get("score") is not None else None,
                "eccentric_s": round(float(r["eccentric_s"]), 2) if r.get("eccentric_s") is not None else None,
                "concentric_s": round(float(r["concentric_s"]), 2) if r.get("concentric_s") is not None else None,
                "min_angle": round(float(r["min_angle"]), 1) if r.get("min_angle") is not None else None,
                "velocity": round(float(r["velocity"]), 1) if r.get("velocity") is not None else None,
                "similarity": int(r["similarity"]) if r.get("similarity") is not None else None,
                "faults": [str(f) for f in (r.get("faults") or [])],
                "load_kg": float(r["load_kg"]) if r.get("load_kg") is not None else None,
            }
        )

    plank_in = payload.get("plank")
    plank = None
    if isinstance(plank_in, dict):
        plank = {
            "total_hold_s": round(float(plank_in.get("total_hold_s", 0.0)), 1),
            "best_streak_s": round(float(plank_in.get("best_streak_s", 0.0)), 1),
        }

    scored = [r["score"] for r in reps if r.get("score") is not None]
    cons = [r["concentric_s"] for r in reps if r.get("concentric_s") is not None]
    sims = [r["similarity"] for r in reps if r.get("similarity") is not None]
    summary: dict[str, Any] = {
        "reps": len(reps),
        "avg_score": round(sum(scored) / len(scored), 1) if scored else None,
        "avg_concentric_s": round(sum(cons) / len(cons), 2) if cons else None,
        "avg_similarity": round(sum(sims) / len(sims), 1) if sims else None,
        "fault_counts": pose_coach.WorkoutLog._fault_counts(reps),
        "velocity_loss_pct": pose_coach.WorkoutLog._velocity_loss(reps),
    }

    loads = [r["load_kg"] for r in reps if r.get("load_kg")]
    if loads:
        summary["load_kg"] = max(loads)
        summary["volume_kg"] = round(sum(loads), 1)
        summary["e1rm_kg"] = pose_coach.estimated_1rm(reps)

    if payload.get("avg_hr") is not None:
        summary["avg_hr"] = int(round(float(payload["avg_hr"])))
    if payload.get("peak_hr") is not None:
        summary["peak_hr"] = int(round(float(payload["peak_hr"])))

    with _LOG_LOCK:
        bests = pose_coach.personal_bests(str(LOG_PATH), exercise)
        session_obj = {
            "started": started,
            "exercise": exercise,
            "reps": reps,
            "plank": plank,
            "duration_s": duration_s,
            "summary": summary,
        }
        prs = pose_coach.session_prs(session_obj, bests)
        if prs:
            summary["prs"] = prs

        history = coach_dashboard.load_history(str(LOG_PATH))
        history.append(session_obj)
        tmp = str(LOG_PATH) + ".tmp"
        with open(tmp, "w", encoding="utf-8") as fh:
            json.dump(history, fh, indent=1)
        os.replace(tmp, LOG_PATH)
        new_id = len(history) - 1

    return _enrich_session_detail(session_obj, new_id)


# ---------------------------------------------------------------- Settings & Doctor
def load_llm_settings(include_key_masked: bool = True) -> dict[str, Any]:
    with _SETTINGS_LOCK:
        saved: dict[str, Any] = {}
        if SETTINGS_PATH.exists():
            try:
                saved = json.loads(SETTINGS_PATH.read_text(encoding="utf-8"))
            except Exception:
                saved = {}
    base_url = saved.get("base_url") or os.environ.get("COACH_LLM_BASE_URL", coach_chat.DEFAULT_BASE)
    model = saved.get("model") or os.environ.get("COACH_LLM_MODEL", coach_chat.DEFAULT_MODEL)
    api_key = saved.get("api_key") or os.environ.get("COACH_LLM_API_KEY", coach_chat.DEFAULT_KEY)
    remote_host = coach_ops.remote_backend(base_url)
    return {
        "base_url": base_url,
        "model": model,
        "api_key": api_key if not include_key_masked else "",
        "has_custom_api_key": bool(api_key and api_key != "ollama"),
        "remote_host": remote_host,
        "prompt_version": coach_ops.PROMPT_VERSION,
        "prompt_fingerprint": coach_eval.full_prompt_fingerprint(),
    }


def save_llm_settings(base_url: str | None, model: str | None, api_key: str | None) -> dict[str, Any]:
    with _SETTINGS_LOCK:
        cur: dict[str, Any] = {}
        if SETTINGS_PATH.exists():
            try:
                cur = json.loads(SETTINGS_PATH.read_text(encoding="utf-8"))
            except Exception:
                cur = {}
        if base_url is not None and base_url.strip():
            cur["base_url"] = base_url.strip().rstrip("/")
        if model is not None and model.strip():
            cur["model"] = model.strip()
        if api_key is not None and api_key != "":
            cur["api_key"] = api_key.strip()
        tmp = str(SETTINGS_PATH) + ".tmp"
        with open(tmp, "w", encoding="utf-8") as fh:
            json.dump(cur, fh, indent=2)
        os.replace(tmp, SETTINGS_PATH)
    return load_llm_settings(include_key_masked=True)


def run_doctor_check() -> dict[str, Any]:
    cfg = load_llm_settings(include_key_masked=False)
    base = cfg["base_url"].rstrip("/")
    model = cfg["model"]
    api_key = cfg["api_key"] or "ollama"
    coach_ops.local_no_proxy()

    result: dict[str, Any] = {
        "prompt_version": coach_ops.PROMPT_VERSION,
        "prompt_fingerprint": cfg["prompt_fingerprint"],
        "base_url": base,
        "model": model,
        "remote_host": cfg["remote_host"],
        "backend_up": False,
        "models": [],
        "model_present": False,
        "ping_s": None,
        "cold_load": False,
        "ok": False,
        "error": None,
    }
    req = urllib.request.Request(base + "/models", headers={"Authorization": f"Bearer {api_key}"})
    try:
        with urllib.request.urlopen(req, timeout=8) as resp:
            data = json.loads(resp.read().decode())
    except (urllib.error.URLError, OSError, ValueError) as e:
        result["error"] = f"Backend unreachable at {base}: {e}"
        return result

    result["backend_up"] = True
    names = [m.get("id") for m in data.get("data", []) if isinstance(m, dict) and m.get("id")]
    result["models"] = names
    result["model_present"] = (
        model in names or model.split(":")[0] in {n.split(":")[0] for n in names}
    )

    payload = {
        "model": model,
        "messages": [{"role": "user", "content": "hi"}],
        "max_tokens": 1,
        "stream": False,
    }
    req2 = urllib.request.Request(
        base + "/chat/completions",
        data=json.dumps(payload).encode(),
        headers={"Content-Type": "application/json", "Authorization": f"Bearer {api_key}"},
    )
    t0 = time.monotonic()
    try:
        with urllib.request.urlopen(req2, timeout=45) as resp:
            resp.read()
        elapsed = round(time.monotonic() - t0, 2)
        result["ping_s"] = elapsed
        result["cold_load"] = elapsed > 5.0
        result["ok"] = True
    except urllib.error.HTTPError as e:
        body = e.read().decode("utf-8", "replace")[:200]
        result["error"] = f"Model call failed (HTTP {e.code}): {body}"
    except (urllib.error.URLError, OSError, TimeoutError) as e:
        result["error"] = f"Model call failed: {e}"
    return result


# ---------------------------------------------------------------- Model / Eval / MCP
def get_model_payload() -> dict[str, Any]:
    manifest = {}
    man_path = ROOT_DIR / "classifier.manifest.json"
    if man_path.exists():
        manifest = json.loads(man_path.read_text(encoding="utf-8"))

    report_rows: list[dict[str, Any]] = []
    rep_path = ROOT_DIR / "classification_report.csv"
    if rep_path.exists():
        with open(rep_path, encoding="utf-8-sig", newline="") as fh:
            for row in csv.DictReader(fh):
                report_rows.append(
                    {
                        "exercise": row["exercise"],
                        "label": exercise_display_name(row["exercise"]),
                        "support": int(row["support"]),
                        "accuracy": float(row["accuracy"]),
                        "precision": float(row["precision"]),
                        "recall": float(row["recall"]),
                        "f1_score": float(row["f1-score"]),
                        "specificity": float(row["specificity"]),
                        "TP": int(row["TP"]),
                        "FP": int(row["FP"]),
                        "FN": int(row["FN"]),
                        "TN": int(row["TN"]),
                    }
                )

    cm_labels: list[str] = []
    cm_matrix: list[list[int]] = []
    cm_path = ROOT_DIR / "confusion_matrix.csv"
    if cm_path.exists():
        with open(cm_path, encoding="utf-8-sig", newline="") as fh:
            reader = list(csv.reader(fh))
            if reader:
                cm_labels = reader[0][1:]
                for row in reader[1:]:
                    cm_matrix.append([int(x) for x in row[1:]])

    real_eval_txt = ""
    real_path = ROOT_DIR / "real_evaluation_report.txt"
    if real_path.exists():
        real_eval_txt = real_path.read_text(encoding="utf-8")

    return {
        "manifest": manifest,
        "classification_report": report_rows,
        "confusion_matrix": {"labels": cm_labels, "matrix": cm_matrix},
        "real_evaluation_report": real_eval_txt,
        "gate": {
            "eval_seed": pose_coach.EVAL_SEED,
            "abs_overall": pose_coach.GATE_ABS_OVERALL,
            "abs_class": pose_coach.GATE_ABS_CLASS,
            "tol_overall": pose_coach.GATE_TOL_OVERALL,
            "tol_class": pose_coach.GATE_TOL_CLASS,
            "ndim": pose_coach.NDIM,
            "hidden_units": 32,
            "ml_classes": list(pose_coach.ML_CLASSES),
            "bench_note": "Bench press is tracked via live rules only; skeleton alone cannot distinguish it reliably from push-ups.",
        },
    }


def get_coach_eval_payload() -> dict[str, Any]:
    baseline_path = ROOT_DIR / "data" / "coach_eval_baseline.json"
    baseline = {}
    if baseline_path.exists():
        baseline = json.loads(baseline_path.read_text(encoding="utf-8"))
    return {
        "baseline": baseline,
        "current_prompt_version": coach_ops.PROMPT_VERSION,
        "current_prompt_fingerprint": coach_eval.full_prompt_fingerprint(),
    }


def get_mcp_payload() -> dict[str, Any]:
    root_posix = str(ROOT_DIR).replace("\\", "/")
    return {
        "server_info": coach_mcp.SERVER_INFO,
        "protocol_versions": list(coach_mcp.PROTOCOL_VERSIONS),
        "tools": coach_mcp.tool_list(),
        "resources": coach_mcp.RESOURCES,
        "configs": {
            "claude_desktop": json.dumps(
                {
                    "mcpServers": {
                        "gym-coach": {
                            "command": "python",
                            "args": [str(ROOT_DIR / "coach_mcp.py")],
                        }
                    }
                },
                indent=2,
            ),
            "claude_code": f'claude mcp add gym-coach -- python "{root_posix}/coach_mcp.py"',
        },
    }


# ---------------------------------------------------------------- Knowledge & Exercises
def load_knowledge_articles() -> list[dict[str, Any]]:
    kdir = Path(coach_knowledge.KNOWLEDGE_DIR)
    articles: list[dict[str, Any]] = []
    if not kdir.is_dir():
        return articles
    for path in sorted(kdir.glob("*.md")):
        raw = path.read_text(encoding="utf-8")
        lines = raw.splitlines()
        title = path.stem.replace("_", " ").capitalize()
        if lines and lines[0].startswith("# "):
            title = lines[0][2:].strip()
        sections = []
        chunks = raw.split("\n## ")
        for chunk in chunks[1:]:
            sec_title, _, body = chunk.partition("\n")
            sections.append(
                {
                    "id": f"{path.name}:{sec_title.strip()}",
                    "title": sec_title.strip(),
                    "body": body.strip(),
                }
            )
        articles.append(
            {
                "slug": path.stem,
                "filename": path.name,
                "title": title,
                "sections": sections,
                "markdown": raw,
            }
        )
    return articles


def catalogue_metadata() -> dict[str, Any]:
    kb = coach_knowledge.default_kb()
    muscles = sorted({m for e in kb.exercises for m in (e.get("primaryMuscles") or [])})
    equipments = sorted({(e.get("equipment") or "body only") for e in kb.exercises})
    levels = sorted({e.get("level") for e in kb.exercises if e.get("level")})
    mechanics = sorted({e.get("mechanic") for e in kb.exercises if e.get("mechanic")})

    # Reverse lookup: catalogue exercise lower name -> app trackable key
    cat_to_app: dict[str, str] = {}
    for app_key, names in coach_knowledge.APP_TO_CATALOGUE.items():
        for nm in names:
            cat_to_app[nm.lower()] = app_key

    return {
        "total": len(kb.exercises),
        "muscles": muscles,
        "equipments": equipments,
        "levels": levels,
        "mechanics": mechanics,
        "cat_to_app": cat_to_app,
    }


def query_exercises(
    q: str = "",
    muscle: str = "",
    equipment: str = "",
    level: str = "",
    mechanic: str = "",
    trackable_only: bool = False,
    page: int = 1,
    page_size: int = 24,
) -> dict[str, Any]:
    kb = coach_knowledge.default_kb()
    meta = catalogue_metadata()
    cat_to_app = meta["cat_to_app"]

    rows = kb.exercises
    if q.strip():
        ranked_ids = [
            h["entry"]["id"]
            for h in kb.search(q.strip(), k=max(len(rows), 50), kinds=("exercise",))
        ]
        by_id = {e["id"]: e for e in rows}
        rows = [by_id[eid] for eid in ranked_ids if eid in by_id]

    if muscle:
        ml = muscle.lower()
        rows = [
            e
            for e in rows
            if any(ml == m.lower() for m in (e.get("primaryMuscles") or []) + (e.get("secondaryMuscles") or []))
        ]
    if equipment:
        el = equipment.lower()
        rows = [e for e in rows if (e.get("equipment") or "body only").lower() == el]
    if level:
        ll = level.lower()
        rows = [e for e in rows if (e.get("level") or "").lower() == ll]
    if mechanic:
        mcl = mechanic.lower()
        rows = [e for e in rows if (e.get("mechanic") or "").lower() == mcl]

    enriched = []
    for e in rows:
        app_key = cat_to_app.get(e["name"].lower())
        if trackable_only and not app_key:
            continue
        enriched.append(
            {
                "id": e["id"],
                "name": e["name"],
                "level": e.get("level"),
                "force": e.get("force"),
                "mechanic": e.get("mechanic"),
                "equipment": e.get("equipment") or "body only",
                "category": e.get("category"),
                "primaryMuscles": e.get("primaryMuscles") or [],
                "secondaryMuscles": e.get("secondaryMuscles") or [],
                "instructions": e.get("instructions") or [],
                "trackable_exercise": app_key,
            }
        )

    total = len(enriched)
    start = max(0, (page - 1) * page_size)
    return {
        "total": total,
        "page": page,
        "page_size": page_size,
        "items": enriched[start : start + page_size],
    }


def get_exercise_detail(exercise_id: str) -> dict[str, Any] | None:
    kb = coach_knowledge.default_kb()
    meta = catalogue_metadata()
    cat_to_app = meta["cat_to_app"]
    specs = exercise_specs_payload()
    for e in kb.exercises:
        if e["id"] == exercise_id or e["name"].lower() == exercise_id.lower():
            app_key = cat_to_app.get(e["name"].lower())
            return {
                **e,
                "equipment": e.get("equipment") or "body only",
                "trackable_exercise": app_key,
                "trackable_spec": specs.get(app_key) if app_key else None,
            }
    return None


def compute_plates_payload(kg: float, bar_kg: float = 20.0) -> dict[str, Any]:
    text = coach_knowledge.plate_calculator(kg, bar_kg)
    plates = (20.0, 15.0, 10.0, 5.0, 2.5, 1.25)
    per_side: list[dict[str, Any]] = []
    loaded = bar_kg
    if kg >= bar_kg and kg > 0 and bar_kg >= 0:
        side = (kg - bar_kg) / 2
        rest = side
        for p in plates:
            n = int(rest // p + 1e-9)
            if n:
                per_side.append({"kg": p, "count": n})
                rest = round(rest - n * p, 3)
        loaded = bar_kg + 2 * sum(item["kg"] * item["count"] for item in per_side)
    return {
        "target_kg": kg,
        "bar_kg": bar_kg,
        "loaded_kg": loaded,
        "per_side": per_side,
        "text": text,
    }


# ---------------------------------------------------------------- Chat Manager
class WebChatSession:
    def __init__(self, session_id: str):
        self.id = session_id
        self.last_active = time.monotonic()
        self.lock = threading.Lock()
        self.live_state: dict[str, Any] | None = None
        self.gate = coach_chat.ActionGate()
        self.coach = self._build_coach()

    def _build_coach(self) -> coach_chat.ChatCoach:
        cfg = load_llm_settings(include_key_masked=False)
        client = coach_chat.LLMClient(
            base_url=cfg["base_url"],
            model=cfg["model"],
            api_key=cfg["api_key"] or "ollama",
        )
        return coach_chat.ChatCoach(
            client=client,
            log_path=str(LOG_PATH),
            state_provider=lambda: dict(self.live_state) if self.live_state else None,
            profile=coach_profile.ProfileStore(":memory:"),
            actions=True,
            calendar=coach_calendar.connect_if_configured(),
        )

    def sync_client_settings(self):
        cfg = load_llm_settings(include_key_masked=False)
        self.coach.client.base_url = cfg["base_url"].rstrip("/")
        self.coach.client.model = cfg["model"]
        self.coach.client.api_key = cfg["api_key"] or "ollama"
        self.coach.calendar = coach_calendar.connect_if_configured()


class ChatManager:
    IDLE_SECONDS = 30 * 60

    def __init__(self):
        self._sessions: dict[str, WebChatSession] = {}
        self._lock = threading.Lock()

    def get(self, session_id: str | None, *, create: bool = True) -> WebChatSession | None:
        now = time.monotonic()
        with self._lock:
            for sid, session in list(self._sessions.items()):
                if now - session.last_active >= self.IDLE_SECONDS:
                    del self._sessions[sid]
            session = self._sessions.get(session_id)
            if session is None:
                if not create:
                    return None
                session = WebChatSession(uuid.uuid4().hex)
                self._sessions[session.id] = session
            session.last_active = now
            session.sync_client_settings()
            return session

    def discard(self, session_id: str) -> None:
        with self._lock:
            self._sessions.pop(session_id, None)


CHAT_MANAGER = ChatManager()


def retrieve_sources(kb: coach_knowledge.KnowledgeBase, query: str, live_exercise: str | None = None) -> list[dict[str, Any]]:
    if not query.strip():
        return []
    boost = {}
    if live_exercise:
        boost[live_exercise.replace("_", " ")] = 0.01
        boost[live_exercise] = 0.01
    hits = kb.search(query, k=4, kinds=("note",), boost=boost)
    ex_hits = kb.search(query, k=1, kinds=("exercise",))
    toks = set(coach_knowledge.tokenize(query))
    if ex_hits and any(t in coach_knowledge.tokenize(ex_hits[0]["title"]) for t in toks):
        hits.append(ex_hits[0])
    out = []
    for h in hits:
        out.append(
            {
                "kind": h["kind"],
                "id": h["id"],
                "title": h["title"],
                "topic": h["topic"],
                "snippet": h["text"][:180],
            }
        )
    return out


def execute_non_gated_action(coach: coach_chat.ChatCoach, action: dict[str, Any]) -> tuple[str, str | None, bool]:
    """Run immediate actions (app control, history_query, exercise_lookup, plate_calc, calendar_check).
    Returns (ack_text, app_feedback_for_tool_loop, applied_to_app)."""
    do = str(action.get("do", ""))
    if do == "history_query":
        ack, fb = coach_chat.execute_history_action(coach.log_path, action)
        return ack, fb, False
    if do in ("exercise_lookup", "plate_calc"):
        ack, fb = coach_chat.execute_knowledge_action(coach, action)
        return ack, fb, False
    if do == "calendar_check" and coach.calendar is not None:
        ack, fb = coach_chat.execute_calendar_action(coach.calendar, action)
        return ack, fb, False
    if do.startswith("calendar_") and coach.calendar is None:
        return "", "CALENDAR ERROR: Google Calendar is not connected.", False

    dummy_cfg: dict[str, Any] = {
        "switch_to": None,
        "rep_goal": None,
        "rest_until": 0.0,
        "tempo_ecc_target": None,
        "cues_on": True,
        "program_new": None,
        "program_stop": False,
        "load_kg": None,
    }
    ack = pose_coach.apply_chat_action(action, dummy_cfg)
    if ack and ack.startswith(("I couldn't", "I don't know")):
        return ack, f"APP ERROR: {ack} Fix the problem and send a corrected ACTION line.", False
    return ack, None, bool(ack)
