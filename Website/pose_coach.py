"""
pose_coach.py — AI Gym Coach prototype v2 (desktop, Python).

Real-time pose estimation (MediaPipe Tasks Pose Landmarker) + One Euro
smoothing + joint angles + FSM rep counting/tempo + per-exercise form rules
+ voice coaching (pyttsx3) + JSON workout logging.

Usage:
    pip install mediapipe opencv-python numpy pyttsx3
    python pose_coach.py --exercise squat                 # webcam
    python pose_coach.py --exercise deadlift --video a.mp4
    python pose_coach.py --exercise plank --no-voice
    python pose_coach.py --train-classifier               # ML auto-detect
    python pose_coach.py --selftest                       # no camera needed

Exercises: squat, pushup, bench, deadlift, lunge, shoulder_press, curl,
           pullup, plank (timed hold)
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import os
import queue
import re
import subprocess
import sys
import threading
import time
import urllib.request
from collections import deque
from dataclasses import dataclass, field

import numpy as np

# MediaPipe's native layer logs startup warnings and telemetry errors
# (clearcut uploader) that look scary but are harmless — silence them.
os.environ.setdefault("GLOG_minloglevel", "3")
os.environ.setdefault("TF_CPP_MIN_LOG_LEVEL", "2")

HERE = os.path.dirname(os.path.abspath(__file__))
MODEL_URL = ("https://storage.googleapis.com/mediapipe-models/pose_landmarker/"
             "pose_landmarker_lite/float16/latest/pose_landmarker_lite.task")
MODEL_PATH = os.path.join(HERE, "pose_landmarker_lite.task")
DEFAULT_LOG = os.path.join(HERE, "workout_log.json")
# MCP bridge (coach_mcp.py): the running app publishes its live state here
# and applies commands an external agent queued — coach mode only
LIVE_FILE = os.environ.get("COACH_LIVE_FILE",
                           os.path.join(HERE, "data", "live_state.json"))
COMMANDS_FILE = os.environ.get("COACH_COMMANDS_FILE",
                               os.path.join(HERE, "data", "app_commands.jsonl"))

# BlazePose 33-landmark indices
NOSE, L_EAR, R_EAR = 0, 7, 8
L_SHO, R_SHO, L_ELB, R_ELB, L_WRI, R_WRI = 11, 12, 13, 14, 15, 16
L_HIP, R_HIP, L_KNE, R_KNE, L_ANK, R_ANK = 23, 24, 25, 26, 27, 28
L_HEE, R_HEE, L_TOE, R_TOE = 29, 30, 31, 32

VIS_MIN = 0.5  # ignore keypoints below this visibility


# ---------------------------------------------------------------- smoothing
class OneEuroFilter:
    """Adaptive low-pass filter: smooth when slow, responsive when fast."""

    def __init__(self, min_cutoff=1.0, beta=0.02, d_cutoff=1.0):
        self.min_cutoff, self.beta, self.d_cutoff = min_cutoff, beta, d_cutoff
        self.x_prev = self.dx_prev = self.t_prev = None

    @staticmethod
    def _alpha(cutoff, dt):
        tau = 1.0 / (2 * math.pi * cutoff)
        return 1.0 / (1.0 + tau / dt)

    def __call__(self, x, t):
        if self.t_prev is None:
            self.x_prev, self.dx_prev, self.t_prev = x, 0.0, t
            return x
        dt = max(t - self.t_prev, 1e-6)
        dx = (x - self.x_prev) / dt
        a_d = self._alpha(self.d_cutoff, dt)
        dx_hat = a_d * dx + (1 - a_d) * self.dx_prev
        cutoff = self.min_cutoff + self.beta * abs(dx_hat)
        a = self._alpha(cutoff, dt)
        x_hat = a * x + (1 - a) * self.x_prev
        self.x_prev, self.dx_prev, self.t_prev = x_hat, dx_hat, t
        return x_hat


class SkeletonSmoother:
    """One Euro per coordinate per landmark, with visibility gating."""

    def __init__(self, n_landmarks=33):
        self.filters = [[OneEuroFilter() for _ in range(3)] for _ in range(n_landmarks)]
        self.last = np.zeros((n_landmarks, 4), dtype=np.float32)  # x,y,z,vis

    def update(self, pts: np.ndarray, t: float) -> np.ndarray:
        out = pts.copy()
        for i in range(pts.shape[0]):
            if pts[i, 3] < VIS_MIN and self.last[i, 3] >= VIS_MIN:
                out[i] = self.last[i]          # hold last good value
                continue
            for c in range(3):
                out[i, c] = self.filters[i][c](float(pts[i, c]), t)
        self.last = out
        return out


# ------------------------------------------------------------------- angles
def joint_angle(a, b, c) -> float:
    """Angle ABC in degrees at vertex b (2D or 3D points)."""
    ba, bc = np.asarray(a) - np.asarray(b), np.asarray(c) - np.asarray(b)
    denom = np.linalg.norm(ba) * np.linalg.norm(bc)
    if denom < 1e-9:
        return 180.0
    cosang = np.clip(np.dot(ba, bc) / denom, -1.0, 1.0)
    return math.degrees(math.acos(cosang))


def segment_vs_vertical(p_top, p_bottom) -> float:
    """Angle of segment vs the vertical axis (image coords, degrees)."""
    v = np.asarray(p_top)[:2] - np.asarray(p_bottom)[:2]
    n = np.linalg.norm(v)
    if n < 1e-9:
        return 0.0
    return math.degrees(math.acos(np.clip(-v[1] / n, -1.0, 1.0)))  # -y is "up"


def pick_side(pts) -> str:
    left = pts[[L_SHO, L_ELB, L_HIP, L_KNE, L_ANK], 3].mean()
    right = pts[[R_SHO, R_ELB, R_HIP, R_KNE, R_ANK], 3].mean()
    return "L" if left >= right else "R"


def body_angles(pts) -> dict:
    """All per-frame features used by the FSM and the form rules."""
    s = pick_side(pts)
    ear = L_EAR if s == "L" else R_EAR
    sho, elb, wri = (L_SHO, L_ELB, L_WRI) if s == "L" else (R_SHO, R_ELB, R_WRI)
    hip, kne, ank = (L_HIP, L_KNE, L_ANK) if s == "L" else (R_HIP, R_KNE, R_ANK)
    p = pts[:, :3]
    ang = {
        "side": s,
        "knee": joint_angle(p[hip], p[kne], p[ank]),
        "hip": joint_angle(p[sho], p[hip], p[kne]),
        "elbow": joint_angle(p[sho], p[elb], p[wri]),
        "trunk_lean": segment_vs_vertical(p[sho], p[hip]),
        "upper_arm_swing": segment_vs_vertical(p[sho], p[elb]),
        "body_line": joint_angle(p[sho], p[hip], p[ank]),   # 180 = straight
        "elbow_flare": joint_angle(p[hip], p[sho], p[elb]),
        "neck": (joint_angle(p[ear], p[sho], p[hip])
                 if pts[ear, 3] > VIS_MIN else 180.0),
    }
    # bilateral features (only when both sides are visible)
    if min(pts[L_KNE, 3], pts[R_KNE, 3], pts[L_ANK, 3], pts[R_ANK, 3]) > VIS_MIN:
        knee_w = abs(p[L_KNE][0] - p[R_KNE][0])
        ankle_w = max(abs(p[L_ANK][0] - p[R_ANK][0]), 1e-4)
        ang["valgus_ratio"] = knee_w / ankle_w        # < 1 => knees caving in
    else:
        ang["valgus_ratio"] = 1.0
    if min(pts[L_WRI, 3], pts[R_WRI, 3]) > VIS_MIN:
        ang["wrist_y_diff"] = abs(p[L_WRI][1] - p[R_WRI][1])
        ang["nose_above_wrists"] = (p[L_WRI][1] + p[R_WRI][1]) / 2 - p[NOSE][1]
    else:
        ang["wrist_y_diff"], ang["nose_above_wrists"] = 0.0, 1.0
    return ang


# ------------------------------------------------------- exercise definitions
@dataclass
class ExerciseSpec:
    name: str
    signal: str             # angle key driving the FSM (goes down, then up)
    start_below: float = 0  # signal below this => rep started (leave lockout)
    bottom_below: float = 0 # deep enough to count as full ROM
    lockout_above: float = 0  # back above this => rep complete
    concentric: str = "ascent"  # FSM phase that is the lift ("ascent"|"descent")
    min_rep_s: float = 0.8
    min_concentric_s: float = 0.6   # faster => "slow down"
    mode: str = "reps"      # "reps" | "hold"
    camera_hint: str = "side view"


SPECS = {
    "squat": ExerciseSpec("squat", "knee", 150, 100, 165,
                          camera_hint="side or 45° front"),
    "pushup": ExerciseSpec("pushup", "elbow", 140, 95, 155,
                           min_concentric_s=0.4),
    "bench": ExerciseSpec("bench", "elbow", 140, 90, 160,
                          camera_hint="side, camera at head height"),
    "deadlift": ExerciseSpec("deadlift", "hip", 150, 100, 165),
    "lunge": ExerciseSpec("lunge", "knee", 150, 110, 165,
                          camera_hint="side (45° front for knee tracking)"),
    "shoulder_press": ExerciseSpec("shoulder_press", "elbow", 150, 100, 160,
                                   camera_hint="front view"),
    "curl": ExerciseSpec("curl", "elbow", 140, 70, 155,
                         concentric="descent", min_concentric_s=0.5),
    "pullup": ExerciseSpec("pullup", "elbow", 140, 80, 160,
                           concentric="descent", camera_hint="front view"),
    "plank": ExerciseSpec("plank", "body_line", mode="hold"),
}


# ----------------------------------------------------------- rep counter FSM
@dataclass
class RepEvent:
    count: int
    duration: float
    eccentric_s: float
    concentric_s: float
    min_angle: float
    full_depth: bool
    faults: list = field(default_factory=list)
    score: int = 100


class RepCounter:
    """IDLE -> DESCENT -> BOTTOM -> ASCENT -> (rep++) on the signal angle.

    "Descent/ascent" refer to the *angle*: for curls and pull-ups the angle
    descends during the lift, so spec.concentric maps phases to tempo names.
    A press started from the rack enters DESCENT immediately; its first
    "eccentric" time is just time at the rack and settles from rep 2 on.
    """

    def __init__(self, spec: ExerciseSpec):
        self.spec = spec
        self.state = "IDLE"
        self.count = 0
        self.t_start = self.t_bottom = 0.0
        self.min_angle = 180.0
        self.rep_faults: set[str] = set()

    def note_fault(self, fault: str):
        if self.state != "IDLE":
            self.rep_faults.add(fault)

    def update(self, angle: float, t: float) -> RepEvent | None:
        sp = self.spec
        if self.state == "IDLE":
            if angle < sp.start_below:
                self.state, self.t_start, self.min_angle = "DESCENT", t, angle
                self.rep_faults = set()
        elif self.state == "DESCENT":
            self.min_angle = min(self.min_angle, angle)
            if angle < sp.bottom_below:
                self.state, self.t_bottom = "BOTTOM", t
            elif angle > self.min_angle + 15:          # turned around early
                self.state, self.t_bottom = "ASCENT", t
        elif self.state == "BOTTOM":
            self.min_angle = min(self.min_angle, angle)
            if angle > self.min_angle + 10:
                self.state = "ASCENT"
        elif self.state == "ASCENT":
            if angle > sp.lockout_above:
                dur = t - self.t_start
                self.state = "IDLE"
                if dur < sp.min_rep_s:                 # noise blip, not a rep
                    return None
                self.count += 1
                down_s, up_s = self.t_bottom - self.t_start, t - self.t_bottom
                ecc, con = (down_s, up_s) if sp.concentric == "ascent" else (up_s, down_s)
                return RepEvent(
                    count=self.count, duration=dur,
                    eccentric_s=ecc, concentric_s=con,
                    min_angle=self.min_angle,
                    full_depth=self.min_angle < sp.bottom_below,
                    faults=sorted(self.rep_faults),
                )
        return None


class PlankTracker:
    """Timed hold: accumulate time while the body line stays straight."""

    def __init__(self, good_above=160.0, grace_s=1.0):
        self.good_above, self.grace_s = good_above, grace_s
        self.total = self.streak = self.best = 0.0
        self.bad_for = 0.0
        self.t_prev: float | None = None

    def update(self, body_line: float, t: float) -> bool:
        """Returns True when a 'fix your line' cue should fire."""
        dt = 0.0 if self.t_prev is None else max(t - self.t_prev, 0.0)
        self.t_prev = t
        if body_line >= self.good_above:
            self.total += dt
            self.streak += dt
            self.best = max(self.best, self.streak)
            self.bad_for = 0.0
            return False
        was_ok = self.bad_for <= self.grace_s
        self.bad_for += dt
        if self.bad_for > self.grace_s:
            self.streak = 0.0
            return was_ok            # fire cue once when grace expires
        return False


# ------------------------------------------------------ auto exercise detect
def frame_features(ang: dict, pts: np.ndarray) -> dict:
    """Per-frame features consumed by AutoDetector (kept minimal so tests
    can synthesize them without full skeletons)."""
    p = pts[:, :3]
    sho_y = (p[L_SHO][1] + p[R_SHO][1]) / 2
    hip_y = (p[L_HIP][1] + p[R_HIP][1]) / 2
    wri_y = (p[L_WRI][1] + p[R_WRI][1]) / 2
    torso = max(abs(hip_y - sho_y), 1e-3)
    return {
        "trunk": ang["trunk_lean"], "knee": ang["knee"],
        "elbow": ang["elbow"], "hip": ang["hip"],
        "sho_y": sho_y, "wri_y": wri_y, "torso": torso,
        "overhead": wri_y < sho_y - 0.03,          # image y grows downward
        "knee_split": abs(p[L_KNE][1] - p[R_KNE][1]) / torso,
    }


class AutoDetector:
    """Rule-based exercise classifier over a sliding window of skeleton
    features (design doc §4.3 stage-2 MVP). Locks after 3 agreeing votes.

    Not detectable from skeleton alone: bench press (indistinguishable
    from push-up without bench context) — select it manually.
    """

    WINDOW_S, VOTE_EVERY_S, NEED_AGREE = 2.0, 0.5, 3

    def __init__(self):
        self.buf: deque = deque()
        self.votes: deque = deque(maxlen=self.NEED_AGREE)
        self.next_vote_t = self.WINDOW_S

    def update(self, feat: dict, t: float) -> str | None:
        self.buf.append((t, feat))
        while self.buf and t - self.buf[0][0] > self.WINDOW_S:
            self.buf.popleft()
        if t < self.next_vote_t or len(self.buf) < 20:
            return None
        self.next_vote_t = t + self.VOTE_EVERY_S
        vote = self._classify()
        self.votes.append(vote)
        if (len(self.votes) == self.NEED_AGREE and vote
                and all(v == vote for v in self.votes)):
            return vote
        return None

    def _classify(self) -> str | None:
        f = [x for _, x in self.buf]
        get = lambda k: [x[k] for x in f]
        rom = lambda k: max(get(k)) - min(get(k))
        torso = sum(get("torso")) / len(f)
        trunk_mean, trunk_max = sum(get("trunk")) / len(f), max(get("trunk"))
        rom_knee, rom_elbow, rom_hip = rom("knee"), rom("elbow"), rom("hip")
        overhead = sum(x["overhead"] for x in f) / len(f)
        disp_sho, disp_wri = rom("sho_y") / torso, rom("wri_y") / torso
        knee_split = max(get("knee_split"))

        if trunk_mean > 55:                        # body horizontal
            return "pushup" if rom_elbow > 25 else "plank"
        if overhead > 0.7 and rom_elbow > 30:      # hands overhead
            return "pullup" if disp_sho > 1.3 * disp_wri else "shoulder_press"
        if rom_knee > 35:                          # legs driving
            if trunk_max > 55:
                return "deadlift"
            if knee_split > 0.35:
                return "lunge"
            return "squat"
        if trunk_max > 55 and rom_hip > 30:        # hip hinge, stiff knees
            return "deadlift"
        if rom_elbow > 40 and overhead < 0.3:      # arms only, below head
            return "curl"
        return None


# ------------------------------------------------- ML exercise classifier
ML_CLASSES = ("curl", "deadlift", "lunge", "plank", "pullup", "pushup",
              "shoulder_press", "squat")   # bench: manual-only (see AutoDetector)
FEAT_KEYS = ("trunk", "knee", "elbow", "hip", "sho_y", "wri_y",
             "torso", "overhead", "knee_split")
NDIM = 4 * len(FEAT_KEYS) + 2
MODEL_FILE = "classifier.npz"

# Committed real eval set (docs/DATA_COLLECTION.md). Rows have the same shape
# as --collect output but are versioned in git, so the harness — including the
# model-gate CI run, which has no local --collect file — judges on real
# movement, not just a different synthetic seed. Safe to publish: each row is
# 38 aggregate statistics (means/stds/mins/maxes of joint angles and
# torso-normalized travel) over a 2 s window — no images, no landmarks, no
# timestamps, no identity. Rows come from the RESERVED slice of --collect
# files via --export-eval and must never train (build_dataset refuses).
EVAL_FILE = os.path.join("data", "eval_windows.jsonl")

# Model lifecycle (docs/INFRA.md §4). The eval harness always generates from
# EVAL_SEED — never the training seed — so its windows are held out from every
# training run; every 5th collected real window is reserved for it too.
MANIFEST_SCHEMA = 1
EVAL_SEED = 20260814
GATE_ABS_OVERALL = 0.90   # absolute bar: harness accuracy a candidate must clear
GATE_ABS_CLASS = 0.70     # ... and per class (eval sets are small; keep it loose)
GATE_TOL_OVERALL = 0.02   # no-regression vs champion, overall
GATE_TOL_CLASS = 0.10     # ... and per class


def _git_short() -> str:
    """Short commit hash for the model version; 'nogit' outside a checkout."""
    try:
        out = subprocess.run(["git", "rev-parse", "--short", "HEAD"],
                             capture_output=True, text=True, timeout=5)
        return out.stdout.strip() or "nogit"
    except Exception:
        return "nogit"


def _read_collected(path: str | None) -> list[tuple[str, list[float]]]:
    """Labeled real windows from a --collect JSONL file (bad lines skipped)."""
    rows: list[tuple[str, list[float]]] = []
    if path and os.path.exists(path):
        with open(path, encoding="utf-8") as fh:
            for line in fh:
                try:
                    row = json.loads(line)
                except json.JSONDecodeError:
                    continue
                if not isinstance(row, dict):    # valid JSON, wrong shape
                    continue
                x = row.get("x", [])
                if (row.get("label") in ML_CLASSES
                        and isinstance(x, list) and len(x) == NDIM
                        and all(isinstance(v, (int, float))
                                and not isinstance(v, bool) for v in x)):
                    rows.append((row["label"], x))
    return rows


def _split_collected(rows: list) -> tuple[list, list]:
    """(train, eval) — every 5th row is reserved for the harness, by position,
    so the same file always splits the same way and eval rows never train.
    Corollary: only ever APPEND to a --collect file; deleting or reordering
    rows reshuffles the split and leaks former eval rows into training."""
    return ([r for i, r in enumerate(rows) if i % 5 != 0],
            [r for i, r in enumerate(rows) if i % 5 == 0])


def _row_key(x) -> str:
    """Stable identity of a feature vector, for deduping rows that appear in
    both a --collect file and the committed eval set (JSON float round-trips
    are exact, so equal vectors serialize equally)."""
    return hashlib.sha256(
        json.dumps([float(v) for v in x]).encode()).hexdigest()


def window_features(frames: list[dict]) -> np.ndarray:
    """Fixed-size vector from a window of frame_features dicts: per-channel
    mean/std/min/max plus torso-normalized shoulder & wrist travel (the same
    cues the rule-based detector keys on) -> NDIM dims."""
    a = np.array([[float(f[k]) for k in FEAT_KEYS] for f in frames])
    torso = max(float(a[:, FEAT_KEYS.index("torso")].mean()), 1e-3)
    rom = lambda k: float(np.ptp(a[:, FEAT_KEYS.index(k)]))
    return np.concatenate([a.mean(0), a.std(0), a.min(0), a.max(0),
                           [rom("sho_y") / torso, rom("wri_y") / torso]])


def synth_frames(exercise: str, rng: np.random.Generator,
                 seconds: float = 2.0, fps: int = 30) -> list[dict]:
    """Randomized synthetic feature stream for one exercise — amplitude,
    tempo, phase and sensor noise all jittered. Bootstraps classifier
    training without a labeled video dataset; blend in real recordings
    with --collect."""
    n = int(seconds * fps)
    period, phase = rng.uniform(1.5, 4.0), rng.uniform(0, 2 * math.pi)
    U = rng.uniform

    def wave(lo, hi):
        mid, amp = (lo + hi) / 2, (hi - lo) / 2
        return [mid + amp * math.cos(2 * math.pi * t / (period * fps) + phase)
                for t in range(n)]

    const = lambda v: [v] * n
    ch = dict(trunk=const(U(3, 15)), knee=const(U(165, 175)),
              elbow=const(U(160, 175)), hip=const(U(165, 175)),
              sho_y=const(U(0.25, 0.35)), wri_y=const(U(0.45, 0.6)),
              torso=const(U(0.2, 0.3)), overhead=const(0.0),
              knee_split=const(U(0.05, 0.15)))
    if exercise == "squat":
        ch.update(knee=wave(U(65, 95), U(160, 175)),
                  hip=wave(U(80, 100), U(160, 175)),
                  trunk=wave(U(3, 8), U(30, 50)))
    elif exercise == "pushup":
        ch.update(trunk=const(U(60, 85)),
                  elbow=wave(U(80, 100), U(150, 170)))
    elif exercise == "plank":
        ch.update(trunk=const(U(60, 85)),
                  elbow=const(U(70, 100) if rng.random() < 0.5
                              else U(150, 175)))       # forearm or straight-arm
    elif exercise == "pullup":
        lo = U(0.22, 0.32)
        ch.update(overhead=const(1.0), elbow=wave(U(50, 75), U(150, 170)),
                  sho_y=wave(lo, lo + U(0.18, 0.32)), wri_y=const(U(0.06, 0.14)))
    elif exercise == "shoulder_press":
        ch.update(overhead=const(1.0), elbow=wave(U(85, 105), U(155, 175)),
                  wri_y=wave(U(0.04, 0.1), U(0.24, 0.36)))
    elif exercise == "deadlift":
        ch.update(knee=wave(U(110, 130), U(160, 175)),
                  hip=wave(U(85, 105), U(160, 175)),
                  trunk=wave(U(8, 15), U(55, 75)))
    elif exercise == "lunge":
        ch.update(knee=wave(U(80, 105), U(160, 175)),
                  knee_split=wave(U(0.05, 0.1), U(0.4, 0.6)),
                  trunk=wave(U(3, 8), U(10, 25)))
    elif exercise == "curl":
        ch.update(elbow=wave(U(45, 70), U(145, 165)),
                  wri_y=wave(U(0.3, 0.38), U(0.5, 0.6)))
    else:
        raise ValueError(f"no synthetic model for {exercise}")
    frames = []
    for i in range(n):
        f = {k: v[i] for k, v in ch.items()}
        for k, sd in (("trunk", 2), ("knee", 2), ("elbow", 2), ("hip", 2),
                      ("sho_y", .008), ("wri_y", .008), ("torso", .004)):
            f[k] += rng.normal(0, sd)
        f["knee_split"] = abs(f["knee_split"] + rng.normal(0, .02))
        frames.append(f)
    return frames


class TinyMLP:
    """Two-layer numpy MLP (NDIM features -> ReLU hidden -> softmax classes).

    ~1.5k parameters: trains in <1 s on CPU and ships without any deep
    learning framework — same "small + local" philosophy as the rest of
    the prototype.
    """

    def __init__(self, n_in: int = NDIM, n_hidden: int = 32,
                 classes=ML_CLASSES, seed: int = 0):
        rng = np.random.default_rng(seed)
        self.classes = [str(c) for c in classes]
        self.W1 = rng.normal(0, math.sqrt(2 / n_in), (n_in, n_hidden))
        self.b1 = np.zeros(n_hidden)
        self.W2 = rng.normal(0, math.sqrt(2 / n_hidden),
                             (n_hidden, len(self.classes)))
        self.b2 = np.zeros(len(self.classes))
        self.mu, self.sd = np.zeros(n_in), np.ones(n_in)
        self.manifest: dict = {"model_version": "unknown"}

    def _forward(self, Xn):
        h = np.maximum(0.0, Xn @ self.W1 + self.b1)
        z = h @ self.W2 + self.b2
        z -= z.max(axis=1, keepdims=True)
        p = np.exp(z)
        return h, p / p.sum(axis=1, keepdims=True)

    def predict_proba(self, x) -> np.ndarray:
        Xn = (np.atleast_2d(np.asarray(x, dtype=float)) - self.mu) / self.sd
        return self._forward(Xn)[1]

    def fit(self, X, y, epochs: int = 300, lr: float = 0.05,
            momentum: float = 0.9):
        self.mu, self.sd = X.mean(0), X.std(0) + 1e-6
        Xn = (X - self.mu) / self.sd
        Y = np.eye(len(self.classes))[y]
        params = (self.W1, self.b1, self.W2, self.b2)
        vel = [np.zeros_like(p) for p in params]
        for _ in range(epochs):
            h, p = self._forward(Xn)
            g = (p - Y) / len(Xn)                      # softmax-CE gradient
            gh = g @ self.W2.T
            gh[h <= 0] = 0.0
            grads = (Xn.T @ gh, gh.sum(0), h.T @ g, g.sum(0))
            for v, prm, grd in zip(vel, params, grads):
                v *= momentum
                v -= lr * grd
                prm += v
        return self

    def save(self, path: str, manifest: dict | None = None):
        """Weights + (optionally) a manifest, embedded AND as a .json sidecar
        so `cat classifier.manifest.json` answers "what is this model" without
        numpy. Legacy bare .npz files (no manifest) keep loading."""
        arrays = dict(W1=self.W1, b1=self.b1, W2=self.W2, b2=self.b2,
                      mu=self.mu, sd=self.sd, classes=np.array(self.classes))
        if manifest is not None:
            arrays["manifest"] = np.array(json.dumps(manifest))
        np.savez(path, **arrays)
        if manifest is not None:
            side = manifest_path(path)
            tmp = side + ".tmp"
            with open(tmp, "w", encoding="utf-8") as fh:
                json.dump(manifest, fh, indent=2)
            os.replace(tmp, side)

    @classmethod
    def load(cls, path: str) -> "TinyMLP":
        d = np.load(path, allow_pickle=False)
        m = cls(d["W1"].shape[0], d["W1"].shape[1],
                [str(c) for c in d["classes"]])
        m.W1, m.b1, m.W2, m.b2 = d["W1"], d["b1"], d["W2"], d["b2"]
        m.mu, m.sd = d["mu"], d["sd"]
        m.manifest = (json.loads(str(d["manifest"])) if "manifest" in d
                      else {"model_version": "unknown"})
        return m


def export_model_json(model: "TinyMLP", path: str):
    """Portable weights for the mobile engines — the same gated, versioned
    classifier on every platform (roadmap item: unify detection). Plain
    JSON so Swift/Kotlin load it without numpy: python pose_coach.py
    --export-model classifier.json, then drop the file into the app
    (android/README.md, docs/IOS.md)."""
    data = {
        "schema": 1,
        "classes": list(model.classes),
        "feat_keys": list(FEAT_KEYS),
        "min_proba": MLDetector.MIN_PROBA,
        "W1": [[float(v) for v in row] for row in model.W1],
        "b1": [float(v) for v in model.b1],
        "W2": [[float(v) for v in row] for row in model.W2],
        "b2": [float(v) for v in model.b2],
        "mu": [float(v) for v in model.mu],
        "sd": [float(v) for v in model.sd],
        "manifest": model.manifest,
    }
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(data, fh)
    os.replace(tmp, path)
    print(f"Exported {model.manifest.get('model_version', 'unknown')} -> "
          f"{path} ({os.path.getsize(path)} bytes)")


def manifest_path(model_path: str) -> str:
    """classifier.npz -> classifier.manifest.json (next to the weights)."""
    return os.path.splitext(model_path)[0] + ".manifest.json"


def candidate_path(model_path: str) -> str:
    """classifier.npz -> classifier.candidate.npz (the un-promoted challenger)."""
    root, ext = os.path.splitext(model_path)
    return f"{root}.candidate{ext}"


def build_dataset(samples_per_class: int = 120, seed: int = 0,
                  collected: str | None = None):
    """Synthetic windows for every class + the TRAINING share of any real
    labeled windows recorded by --collect (JSONL rows {"label":..., "x":[...]}).
    Every 5th collected row is reserved for the eval harness and never trains
    (_split_collected), so harness numbers stay honest on real data too."""
    if collected and os.path.abspath(collected) == os.path.abspath(EVAL_FILE):
        raise ValueError(
            f"--collect must not point at the committed eval set ({EVAL_FILE})"
            " — those windows exist to judge models and must never train")
    rng = np.random.default_rng(seed)
    X, y = [], []
    for ci, ex in enumerate(ML_CLASSES):
        for _ in range(samples_per_class):
            X.append(window_features(synth_frames(ex, rng)))
            y.append(ci)
    train_rows, _ = _split_collected(_read_collected(collected))
    for label, x in train_rows:
        X.append(np.asarray(x, dtype=float))
        y.append(ML_CLASSES.index(label))
    return np.array(X), np.array(y), len(train_rows)


def evaluate_classifier(model: "TinyMLP", collected: str | None = None,
                        samples_per_class: int = 60,
                        eval_file: str | None = EVAL_FILE) -> dict:
    """Fixed held-out harness: synthetic windows from EVAL_SEED (never a
    training seed) + real windows — the reserved slice of any --collect file
    plus the committed eval set (deduped, since exported rows come from that
    reserved slice). The old printed "validation accuracy" was a random split
    of the same generation that trained the model — it could not catch
    regression; this can. real_overall is reported separately: with training
    still mostly synthetic it is the number that actually measures the gap
    the synthetic data papers over."""
    rng = np.random.default_rng(EVAL_SEED)
    X, y = [], []
    for ci, ex in enumerate(ML_CLASSES):
        for _ in range(samples_per_class):
            X.append(window_features(synth_frames(ex, rng)))
            y.append(ci)
    n_synth = len(X)

    _, reserved = _split_collected(_read_collected(collected))
    seen: set[str] = set()
    real_rows = []
    for label, x in reserved + _read_collected(eval_file):
        k = _row_key(x)
        if k not in seen:
            seen.add(k)
            real_rows.append((label, x))
    for label, x in real_rows:
        X.append(np.asarray(x, dtype=float))
        y.append(ML_CLASSES.index(label))
    X, y = np.array(X), np.array(y)

    pred = model.predict_proba(X).argmax(1)
    ok = pred == y
    per_class = {}
    for ci, ex in enumerate(ML_CLASSES):
        m = y == ci
        if m.any():
            per_class[ex] = float(ok[m].mean())
    return {"overall": float(ok.mean()), "per_class": per_class,
            "n_windows": int(len(X)), "n_real": len(real_rows),
            "synth_overall": float(ok[:n_synth].mean()),
            "real_overall": (float(ok[n_synth:].mean())
                             if real_rows else None)}


def train_classifier(model_path: str = MODEL_FILE,
                     collected: str | None = None,
                     samples_per_class: int = 120, epochs: int = 300,
                     seed: int = 0,
                     eval_file: str | None = EVAL_FILE) -> float:
    """Train the classifier, evaluate it on the fixed harness, and save the
    weights WITH a manifest recording exactly what produced them. Returns the
    harness accuracy. No gating here — promote_classifier is the gate."""
    X, y, n_real = build_dataset(samples_per_class, seed, collected)
    idx = np.random.default_rng(seed).permutation(len(X))
    model = TinyMLP(seed=seed).fit(X[idx], y[idx], epochs=epochs)

    report = evaluate_classifier(model, collected, eval_file=eval_file)
    train_hash = hashlib.sha256(
        np.ascontiguousarray(X).tobytes()).hexdigest()[:16]
    # Millisecond precision: this model trains in <1 s, so a whole-second
    # version (edgesense's format) collides when train runs back-to-back —
    # CI's fast runners promoted two identically-versioned models.
    now = time.time()
    manifest = {
        "schema_version": MANIFEST_SCHEMA,
        "model_version": (time.strftime("%Y%m%d.%H%M%S", time.gmtime(now))
                          + f".{int(now * 1000) % 1000:03d}+" + _git_short()),
        "created_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(now)),
        "seed": seed, "epochs": epochs,
        "samples_per_class": samples_per_class,
        "n_collected_train": n_real,
        "training_data_sha256": train_hash,
        "classes": list(ML_CLASSES),
        "eval": report,
    }
    model.manifest = manifest
    model.save(model_path, manifest)

    real = ("" if report["real_overall"] is None else
            f", REAL {report['real_overall']:.1%} on {report['n_real']} windows")
    print(f"Trained on {len(X)} windows ({samples_per_class}/class synthetic "
          f"+ {n_real} collected), harness accuracy {report['overall']:.1%} "
          f"({report['n_windows']} held-out windows, seed {EVAL_SEED}"
          f"; synthetic {report['synth_overall']:.1%}{real})")
    for ex, acc in report["per_class"].items():
        print(f"  {ex:15s} {acc:6.1%}")
    print(f"Model saved -> {model_path} (version {manifest['model_version']})")
    return report["overall"]


def promote_classifier(model_path: str = MODEL_FILE,
                       collected: str | None = None,
                       samples_per_class: int = 120, epochs: int = 300,
                       seed: int = 0,
                       eval_file: str | None = EVAL_FILE) -> int:
    """Champion/challenger gate (docs/INFRA.md §4, same contract as
    edgesense's ml/promote.py): train a challenger to the candidate path,
    evaluate champion and challenger on the same fixed harness, and replace
    the champion only if the challenger clears the absolute bar and does not
    regress. Exit codes: 0 promoted · 1 refused · 2 error."""
    cand = candidate_path(model_path)
    try:
        print(f"Training challenger -> {cand}")
        train_classifier(cand, collected, samples_per_class, epochs, seed,
                         eval_file=eval_file)
        challenger = TinyMLP.load(cand)
        ch_eval = challenger.manifest["eval"]

        champion = None
        if os.path.exists(model_path):
            champion = TinyMLP.load(model_path)
            champ_eval = evaluate_classifier(champion, collected,
                                             eval_file=eval_file)
            champ_real = ("" if champ_eval["real_overall"] is None else
                          f", real {champ_eval['real_overall']:.1%}")
            print(f"Champion: {champion.manifest.get('model_version')} "
                  f"(harness {champ_eval['overall']:.1%}{champ_real})")

        # real_overall is reported but NOT gated yet: while training is still
        # mostly synthetic, a small real set would make the gate noisy. Add
        # real bars once data/eval_windows.jsonl holds ~40+ windows per class.
        failures = []
        if ch_eval["overall"] < GATE_ABS_OVERALL:
            failures.append(f"overall {ch_eval['overall']:.1%} "
                            f"< bar {GATE_ABS_OVERALL:.0%}")
        for ex, acc in ch_eval["per_class"].items():
            if acc < GATE_ABS_CLASS:
                failures.append(f"{ex} {acc:.1%} < bar {GATE_ABS_CLASS:.0%}")
        if champion is not None:
            if ch_eval["overall"] < champ_eval["overall"] - GATE_TOL_OVERALL:
                failures.append(
                    f"overall regressed {champ_eval['overall']:.1%} -> "
                    f"{ch_eval['overall']:.1%} (tol {GATE_TOL_OVERALL:.0%})")
            for ex, acc in champ_eval["per_class"].items():
                got = ch_eval["per_class"].get(ex, 0.0)
                if got < acc - GATE_TOL_CLASS:
                    failures.append(f"{ex} regressed {acc:.1%} -> {got:.1%} "
                                    f"(tol {GATE_TOL_CLASS:.0%})")

        if failures:
            print("REFUSED — champion unchanged, candidate kept for inspection:")
            for f in failures:
                print(f"  - {f}")
            return 1

        os.replace(cand, model_path)
        cand_side = manifest_path(cand)
        if os.path.exists(cand_side):
            os.replace(cand_side, manifest_path(model_path))
        print(f"PROMOTED -> {model_path} "
              f"(version {challenger.manifest['model_version']})")
        return 0
    except Exception as exc:  # the gate must never half-replace a model
        print(f"gate error: {exc}", file=sys.stderr)
        return 2


def export_eval_windows(collected: str, out: str = EVAL_FILE,
                        per_class: int = 10) -> int:
    """Move a balanced sample of REAL windows into the committed eval set.

    Only the reserved slice of the --collect file is eligible — rows that
    already never train — so committing them cannot leak training data into
    the harness. Existing rows in `out` are deduped by vector identity;
    re-running is a no-op. Returns the number of rows appended."""
    rows = _read_collected(collected)
    if not rows:
        print(f"No usable rows in {collected}")
        return 0
    _, reserved = _split_collected(rows)
    have: set[str] = {_row_key(x) for _, x in _read_collected(out)}
    taken: dict[str, int] = {}
    fresh = []
    for label, x in reserved:
        k = _row_key(x)
        if k in have or taken.get(label, 0) >= per_class:
            continue
        have.add(k)
        taken[label] = taken.get(label, 0) + 1
        fresh.append({"label": label, "x": [float(v) for v in x]})
    if fresh:
        os.makedirs(os.path.dirname(out) or ".", exist_ok=True)
        with open(out, "a", encoding="utf-8") as fh:
            for row in fresh:
                fh.write(json.dumps(row) + "\n")
    total = len(_read_collected(out))
    print(f"Exported {len(fresh)} window(s) from the reserved slice of "
          f"{collected} -> {out} (now {total} total). Review the diff, then "
          "commit — these rows judge every future model.")
    for label in sorted(taken):
        print(f"  {label:15s} +{taken[label]}")
    return len(fresh)


def collect_report(collected: str | None, eval_file: str = EVAL_FILE):
    """Per-class volume check for the data-collection effort
    (docs/DATA_COLLECTION.md): how many real windows exist, how the
    positional split reserves them, and what the committed eval set holds."""
    rows = _read_collected(collected)
    train_rows, reserved = _split_collected(rows)
    committed = _read_collected(eval_file)

    def counts(rs):
        c: dict[str, int] = {}
        for label, _ in rs:
            c[label] = c.get(label, 0) + 1
        return c

    ct, cr, cc = counts(train_rows), counts(reserved), counts(committed)
    src = collected if rows or collected else "(no --collect file given)"
    print(f"Real windows — {src} + {eval_file}:")
    print(f"  {'class':15s} {'train':>6s} {'reserved':>9s} {'committed':>10s}")
    for ex in ML_CLASSES:
        print(f"  {ex:15s} {ct.get(ex, 0):6d} {cr.get(ex, 0):9d} "
              f"{cc.get(ex, 0):10d}")
    print(f"  {'total':15s} {len(train_rows):6d} {len(reserved):9d} "
          f"{len(committed):10d}")
    missing = [ex for ex in ML_CLASSES
               if ct.get(ex, 0) + cr.get(ex, 0) + cc.get(ex, 0) == 0]
    if missing:
        print(f"  no real data yet for: {', '.join(missing)}")


class MLDetector(AutoDetector):
    """AutoDetector with the rule-based vote swapped for the trained MLP —
    same sliding window, vote cadence, and 3-agreeing-votes lock-in."""

    MIN_PROBA = 0.75

    def __init__(self, model: TinyMLP):
        super().__init__()
        self.model = model

    def _classify(self) -> str | None:
        p = self.model.predict_proba(
            window_features([x for _, x in self.buf]))[0]
        ci = int(p.argmax())
        return self.model.classes[ci] if p[ci] >= self.MIN_PROBA else None


# ------------------------------------------------------------------ fatigue
FATIGUE_MSG = "You're slowing down — keep form tight or end the set."


class FatigueMonitor:
    """Velocity-based fatigue: warn when concentric speed drops >20%
    against the best of the first three reps."""

    def __init__(self, threshold=0.20):
        self.threshold = threshold
        self.vels: list[float] = []
        self.warned = False
        self.loss = 0.0

    def add(self, velocity: float) -> bool:
        """Feed one rep's concentric velocity; True => fire fatigue cue."""
        self.vels.append(velocity)
        if len(self.vels) < 4:
            return False
        base = max(self.vels[:3])
        cur = sum(self.vels[-2:]) / 2
        self.loss = max(0.0, 1 - cur / base) if base > 0 else 0.0
        if self.loss > self.threshold and not self.warned:
            self.warned = True
            return True
        return False


# -------------------------------------------------------------- form rules
FAULT_MSGS = {  # fault -> (priority: lower = more urgent, message, penalty)
    "back_lean": (0, "Straighten your back — chest up!", 25),
    "back_round": (0, "Keep your back flat.", 30),
    "body_sag": (0, "Keep your body in a straight line.", 25),
    "knees_cave": (0, "Push your knees out — don't let them cave in.", 25),
    "shallow": (1, "Go deeper — full range of motion.", 20),
    "elbow_swing": (1, "Keep your elbows pinned to your sides.", 20),
    "elbow_flare": (1, "Tuck your elbows closer to your body.", 15),
    "torso_lean": (1, "Keep your torso upright.", 15),
    "lean_back": (1, "Don't lean back — brace your core.", 15),
    "uneven": (1, "Even it out — both sides together.", 15),
    "chin": (1, "Pull higher — chin over the bar.", 15),
    "shrug_neck": (1, "Keep your neck neutral.", 10),
    "too_fast": (2, "Slow down — control the movement.", 10),
}

MOVING = ("DESCENT", "BOTTOM", "ASCENT")

# fault -> predicate(ang, state); evaluated every frame, phase-gated
LIVE_RULES: dict[str, list] = {
    "squat": [
        ("back_lean", lambda a, s: s in MOVING and a["trunk_lean"] > 50),
        ("knees_cave", lambda a, s: s in ("BOTTOM", "ASCENT") and a["valgus_ratio"] < 0.7),
    ],
    "pushup": [
        ("body_sag", lambda a, s: s in MOVING and a["body_line"] < 155),
        ("elbow_flare", lambda a, s: s == "BOTTOM" and a["elbow_flare"] > 100),
    ],
    "bench": [
        ("uneven", lambda a, s: s in MOVING and a["wrist_y_diff"] > 0.08),
    ],
    "deadlift": [
        ("back_round", lambda a, s: s in MOVING and a["neck"] < 150),
    ],
    "lunge": [
        ("torso_lean", lambda a, s: s in MOVING and a["trunk_lean"] > 30),
    ],
    "shoulder_press": [
        ("lean_back", lambda a, s: s in MOVING and a["trunk_lean"] > 20),
        ("uneven", lambda a, s: s in MOVING and a["wrist_y_diff"] > 0.08),
    ],
    "curl": [
        ("elbow_swing", lambda a, s: s in MOVING and a["upper_arm_swing"] > 25),
        ("torso_lean", lambda a, s: s in MOVING and a["trunk_lean"] > 20),
    ],
    "pullup": [
        ("chin", lambda a, s: s == "BOTTOM" and a["nose_above_wrists"] < 0),
        ("uneven", lambda a, s: s in MOVING and a["wrist_y_diff"] > 0.10),
    ],
    "plank": [
        ("shrug_neck", lambda a, s: a["neck"] < 140),
    ],
}


# ------------------------------------------------- reference rep comparison
REFERENCE_FILE = "references.json"
REF_SAMPLES = 50


def resample(values, n: int = REF_SAMPLES) -> np.ndarray:
    """Linearly resample a 1-D sequence to n points."""
    v = np.asarray(list(values), dtype=float)
    if v.size == 0:
        return np.zeros(n)
    if v.size == 1:
        return np.full(n, v[0])
    return np.interp(np.linspace(0.0, 1.0, n), np.linspace(0.0, 1.0, v.size), v)


def dtw_distance(a, b) -> float:
    """Dynamic-time-warping distance normalized by path-length bound (n+m).

    Classic O(n*m) DP with |a_i − b_j| local cost — tolerant to tempo
    differences between two reps of the same movement, sensitive to shape
    (depth, lockout, asymmetry of descent vs ascent).
    """
    a, b = np.asarray(a, dtype=float), np.asarray(b, dtype=float)
    n, m = a.size, b.size
    if n == 0 or m == 0:
        return float("inf")
    D = np.full((n + 1, m + 1), np.inf)
    D[0, 0] = 0.0
    for i in range(1, n + 1):
        cost = np.abs(a[i - 1] - b)
        for j in range(1, m + 1):
            D[i, j] = cost[j - 1] + min(D[i - 1, j], D[i, j - 1],
                                        D[i - 1, j - 1])
    return float(D[n, m]) / (n + m)


def similarity(user_traj, ref_traj, tol_deg: float = 25.0) -> int:
    """0-100: how closely a rep's angle trajectory matches the reference.

    100 = same shape (tempo-normalized); 0 = mean DTW deviation ≥ tol_deg°.
    """
    d = dtw_distance(resample(user_traj), resample(ref_traj))
    return int(round(max(0.0, 1.0 - d / tol_deg) * 100))


def load_references(path: str = REFERENCE_FILE) -> dict:
    if not os.path.exists(path):
        return {}
    try:
        with open(path, encoding="utf-8") as fh:
            refs = json.load(fh)
        return refs if isinstance(refs, dict) else {}
    except (json.JSONDecodeError, OSError):
        return {}


def save_reference(exercise: str, traj, score: int,
                   path: str = REFERENCE_FILE):
    refs = load_references(path)
    refs[exercise] = {
        "recorded": time.strftime("%Y-%m-%d %H:%M:%S"),
        "score": score,
        "trajectory": [round(float(x), 2) for x in resample(traj)],
    }
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(refs, fh, indent=1)


def live_faults(exercise: str, ang: dict, state: str) -> list[str]:
    return [f for f, pred in LIVE_RULES.get(exercise, []) if pred(ang, state)]


def rep_faults(spec: ExerciseSpec, ev: RepEvent) -> list[str]:
    """Faults judged once per completed rep."""
    f = []
    if not ev.full_depth:
        f.append("shallow")
    if ev.concentric_s < spec.min_concentric_s:
        f.append("too_fast")
    return f


def score_rep(ev: RepEvent) -> int:
    return max(0, 100 - sum(FAULT_MSGS[f][2] for f in ev.faults))


class FeedbackEngine:
    """Rate-limited, priority-ordered coaching cues."""

    def __init__(self, cooldown=3.0, hold_s=2.5):
        self.cooldown = cooldown
        self.hold_s = hold_s           # a cue stays readable on screen
        self.last_said: dict[str, float] = {}
        self.current = ""
        self._since = self._t = -1e9

    def push(self, faults: list[str], t: float) -> str | None:
        """Returns the message if a new cue fired (for the voice channel)."""
        self._t = t
        for fault in sorted(faults, key=lambda x: FAULT_MSGS[x][0]):
            if t - self.last_said.get(fault, -1e9) >= self.cooldown:
                self.last_said[fault] = t
                self.current = FAULT_MSGS[fault][1]
                self._since = t
                return self.current
        if not faults and t - self._since >= self.hold_s:
            self.current = ""      # per-rep cues don't vanish on the next frame
        return None

    def praise(self):
        self.current = "Great form!"
        self._since = self._t
        return self.current


# ------------------------------------------------------------------- voice
class Voice:
    """Background TTS thread (SAPI/NSSpeech/espeak via pyttsx3).

    A fresh engine is created for every utterance, inside the worker thread:
    reusing one engine across runAndWait() calls goes permanently silent on
    Windows SAPI after the first sentence.
    """

    def __init__(self, enabled=True):
        self.enabled = enabled
        self.muted = False              # 'v' in the window; keeps the engine
        self.q: queue.Queue[str | None] = queue.Queue()
        self._engine = None
        self._speaking = False
        self._interrupted = threading.Event()
        if not enabled:
            return
        try:
            import pyttsx3  # noqa: F401
            self._t = threading.Thread(target=self._worker, daemon=True)
            self._t.start()
        except Exception as e:
            self.enabled = False
            print(f"(voice disabled: {type(e).__name__}: {e})")

    def _worker(self):
        import pyttsx3
        try:                            # Windows: COM must be initialised
            import pythoncom            # in every thread that uses SAPI
            pythoncom.CoInitialize()
        except Exception:
            pass
        while True:
            msg = self.q.get()
            if msg is None:
                return
            self._speaking = True
            engine = None
            try:
                engine = pyttsx3.init()
                engine.setProperty("rate", 230)
                self._engine = engine
                engine.say(msg)
                engine.runAndWait()
            except Exception as e:
                print(f"[voice error] {type(e).__name__}: {e}")
            finally:
                try:
                    if engine is not None:
                        engine.stop()
                except Exception:
                    pass
                engine = None
                self._engine = None     # drop refs so init() builds a new one
                self._speaking = False
                self._interrupted.clear()

    def say(self, msg: str):
        if self.enabled and not self.muted and self.q.qsize() < 2:
            self.q.put(msg)                 # drop cues if backlogged

    def say_chat(self, msg: str):
        """Chat sentences are never dropped (unlike backlogged form cues)."""
        if self.enabled and not self.muted:
            self.q.put(msg)

    def is_speaking(self) -> bool:
        """True while talking or with queued speech (gates the open mic)."""
        return self.enabled and (self._speaking or not self.q.empty())

    def interrupt(self):
        """Barge-in: drop queued speech and cut the current utterance."""
        if not self.enabled:
            return
        try:
            while True:
                self.q.get_nowait()
        except queue.Empty:
            pass
        if self._speaking:
            self._interrupted.set()
            eng = self._engine
            if eng is not None:
                try:
                    eng.stop()
                except Exception:
                    pass

    def stop(self):
        if self.enabled:
            self.q.put(None)


# ------------------------------------------------------------- workout log
class WorkoutLog:
    """Appends one session record per run to a JSON file."""

    def __init__(self, path: str):
        self.path = path
        self.session = {
            "started": time.strftime("%Y-%m-%d %H:%M:%S"),
            "exercise": "",
            "reps": [],
            "plank": None,
        }

    def add_rep(self, ev: RepEvent, velocity: float | None = None,
                load_kg: float | None = None,
                similarity: int | None = None):
        self.session["reps"].append({
            "n": ev.count, "score": ev.score,
            "eccentric_s": round(ev.eccentric_s, 2),
            "concentric_s": round(ev.concentric_s, 2),
            "min_angle": round(ev.min_angle, 1),
            "velocity": round(velocity, 1) if velocity is not None else None,
            "similarity": similarity,
            "faults": ev.faults,
            "load_kg": load_kg,
        })

    def finish(self, exercise: str, duration_s: float,
               plank: PlankTracker | None = None,
               extra_summary: dict | None = None) -> dict:
        s = self.session
        s["exercise"], s["duration_s"] = exercise, round(duration_s, 1)
        if plank:
            s["plank"] = {"total_hold_s": round(plank.total, 1),
                          "best_streak_s": round(plank.best, 1)}
        reps = s["reps"]
        sims = [r["similarity"] for r in reps if r.get("similarity") is not None]
        s["summary"] = {
            "reps": len(reps),
            "avg_score": round(sum(r["score"] for r in reps) / len(reps), 1) if reps else None,
            "avg_concentric_s": round(sum(r["concentric_s"] for r in reps) / len(reps), 2) if reps else None,
            "avg_similarity": round(sum(sims) / len(sims), 1) if sims else None,
            "fault_counts": self._fault_counts(reps),
            "velocity_loss_pct": self._velocity_loss(reps),
        }
        loads = [r["load_kg"] for r in reps if r.get("load_kg")]
        if loads:                      # external load logged (--load / coach)
            s["summary"]["load_kg"] = max(loads)
            s["summary"]["volume_kg"] = round(sum(loads), 1)
            s["summary"]["e1rm_kg"] = estimated_1rm(reps)
        if extra_summary:              # e.g. prs
            s["summary"].update(extra_summary)
        history = []
        if os.path.exists(self.path):
            try:
                with open(self.path, encoding="utf-8") as fh:
                    history = json.load(fh)
            except (json.JSONDecodeError, OSError):
                history = []
        history.append(s)
        with open(self.path, "w", encoding="utf-8") as fh:
            json.dump(history, fh, indent=1)
        return s

    @staticmethod
    def _fault_counts(reps) -> dict:
        counts: dict[str, int] = {}
        for r in reps:
            for f in r["faults"]:
                counts[f] = counts.get(f, 0) + 1
        return counts

    @staticmethod
    def _velocity_loss(reps) -> float | None:
        vels = [r.get("velocity") for r in reps if r.get("velocity")]
        if len(vels) < 4:
            return None
        base = max(vels[:3])
        cur = sum(vels[-2:]) / 2
        return round(max(0.0, 1 - cur / base) * 100, 1) if base > 0 else None


def estimated_1rm(reps: list[dict]) -> float | None:
    """Epley estimate from the heaviest load and the reps done at it:
    load × (1 + reps/30). One number per set, like a training app's e1RM."""
    by_load: dict[float, int] = {}
    for r in reps:
        if r.get("load_kg"):
            by_load[r["load_kg"]] = by_load.get(r["load_kg"], 0) + 1
    if not by_load:
        return None
    return round(max(kg * (1 + min(n, 30) / 30) for kg, n in by_load.items()), 1)


def personal_bests(log_path: str, exercise: str) -> dict:
    """Best reps per session, e1RM and hold from the log (PR detection)."""
    best = {"reps": 0, "e1rm_kg": 0.0, "hold_s": 0.0, "sessions": 0}
    if not os.path.exists(log_path):
        return best
    try:
        with open(log_path, encoding="utf-8") as fh:
            history = json.load(fh)
    except (OSError, json.JSONDecodeError):
        return best
    for sess in history if isinstance(history, list) else []:
        if sess.get("exercise") != exercise:
            continue
        sm = sess.get("summary") or {}
        best["sessions"] += 1
        best["reps"] = max(best["reps"], sm.get("reps") or 0)
        best["e1rm_kg"] = max(best["e1rm_kg"], sm.get("e1rm_kg") or 0.0)
        pl = sess.get("plank") or {}
        best["hold_s"] = max(best["hold_s"], pl.get("total_hold_s") or 0.0)
    return best


def session_prs(summary: dict, bests: dict) -> list[str]:
    """Which personal records this session set (vs `bests` from before)."""
    prs = []
    if bests.get("sessions", 0) == 0:
        return prs                      # first session of an exercise: no PRs
    sm = summary.get("summary") or {}
    if (sm.get("reps") or 0) > bests.get("reps", 0):
        prs.append(f"most reps in a session: {sm['reps']}")
    if (sm.get("e1rm_kg") or 0) > bests.get("e1rm_kg", 0):
        prs.append(f"estimated 1RM: {sm['e1rm_kg']:g} kg")
    pl = summary.get("plank") or {}
    if (pl.get("total_hold_s") or 0) > bests.get("hold_s", 0):
        prs.append(f"longest hold: {pl['total_hold_s']:g} s")
    return prs


def print_summary(s: dict):
    print("\n=== Session summary ===")
    print(f"Exercise: {s['exercise']}   duration: {s['duration_s']}s")
    if s.get("plank"):
        print(f"Plank hold: {s['plank']['total_hold_s']}s "
              f"(best unbroken {s['plank']['best_streak_s']}s)")
    sm = s["summary"]
    if sm["reps"]:
        print(f"Reps: {sm['reps']}   avg score: {sm['avg_score']}/100   "
              f"avg concentric: {sm['avg_concentric_s']}s")
        if sm.get("avg_similarity") is not None:
            print(f"Reference similarity: {sm['avg_similarity']}/100 "
                  f"(vs your recorded golden rep)")
        if sm.get("velocity_loss_pct") is not None:
            print(f"Velocity loss across set: {sm['velocity_loss_pct']}%"
                  + ("  (fatigue!)" if sm["velocity_loss_pct"] > 20 else ""))
        if sm.get("volume_kg"):
            print(f"Load: {sm['load_kg']:g} kg   volume: {sm['volume_kg']:g} kg   "
                  f"estimated 1RM: {sm['e1rm_kg']:g} kg")
        if sm["fault_counts"]:
            print("Faults:", ", ".join(f"{k}×{v}" for k, v in
                                       sorted(sm["fault_counts"].items())))
        else:
            print("Faults: none — great set!")
    if sm.get("prs"):
        print("PERSONAL RECORD:", "; ".join(sm["prs"]))
    print(f"Logged to workout log.")
    print("Web dashboard with charts: python coach_dashboard.py")


# ---------------------------------------------------------- stats dashboard
def sparkline(values) -> str:
    bars = "▁▂▃▄▅▆▇█"
    lo, hi = min(values), max(values)
    if hi - lo < 1e-9:
        return bars[4] * len(values)
    return "".join(bars[int((v - lo) / (hi - lo) * (len(bars) - 1))] for v in values)


def print_stats(log_path: str):
    """Progress dashboard aggregated from the workout log."""
    if not os.path.exists(log_path):
        print(f"No workout log at {log_path} yet — go train!")
        return
    with open(log_path, encoding="utf-8") as fh:
        history = json.load(fh)
    by_ex: dict[str, list] = {}
    for s in history:
        by_ex.setdefault(s.get("exercise", "?"), []).append(s)

    print(f"=== Progress ({len(history)} sessions) ===")
    for ex, sessions in sorted(by_ex.items()):
        print(f"\n{ex.upper()}  —  {len(sessions)} session(s)")
        holds = [s["plank"]["total_hold_s"] for s in sessions if s.get("plank")]
        if holds:
            print(f"  hold time per session: {sparkline(holds)}  "
                  f"last {holds[-1]}s, best {max(holds)}s")
        scores = [s["summary"]["avg_score"] for s in sessions
                  if s.get("summary", {}).get("avg_score") is not None]
        total_reps = sum(s.get("summary", {}).get("reps", 0) for s in sessions)
        if scores:
            trend = ("↑" if len(scores) > 1 and scores[-1] > scores[0] else
                     "↓" if len(scores) > 1 and scores[-1] < scores[0] else "→")
            print(f"  total reps: {total_reps}   score trend {trend}: "
                  f"{sparkline(scores)}  last {scores[-1]}, best {max(scores)}")
        faults: dict[str, int] = {}
        for s in sessions:
            for k, v in s.get("summary", {}).get("fault_counts", {}).items():
                faults[k] = faults.get(k, 0) + v
        if faults:
            top = sorted(faults.items(), key=lambda kv: -kv[1])[:3]
            print("  top faults: " + ", ".join(f"{k}×{v}" for k, v in top))


# ------------------------------------------------------------ pose backend
def ensure_model() -> str:
    if not os.path.exists(MODEL_PATH):
        print(f"Downloading pose model to {MODEL_PATH} ...")
        urllib.request.urlretrieve(MODEL_URL, MODEL_PATH)
    return MODEL_PATH


def make_landmarker():
    import mediapipe as mp
    from mediapipe.tasks.python import BaseOptions, vision
    opts = vision.PoseLandmarkerOptions(
        base_options=BaseOptions(model_asset_path=ensure_model()),
        running_mode=vision.RunningMode.VIDEO,
        num_poses=1,
        min_pose_detection_confidence=0.5,
        min_tracking_confidence=0.5,
    )
    return mp, vision.PoseLandmarker.create_from_options(opts)


def landmarks_to_array(result) -> np.ndarray | None:
    if not result.pose_landmarks:
        return None
    lm = result.pose_landmarks[0]
    return np.array([[p.x, p.y, p.z, p.visibility] for p in lm], dtype=np.float32)


EDGES = [(L_SHO, R_SHO), (L_SHO, L_ELB), (L_ELB, L_WRI), (R_SHO, R_ELB),
         (R_ELB, R_WRI), (L_SHO, L_HIP), (R_SHO, R_HIP), (L_HIP, R_HIP),
         (L_HIP, L_KNE), (L_KNE, L_ANK), (R_HIP, R_KNE), (R_KNE, R_ANK),
         (L_ANK, L_HEE), (L_HEE, L_TOE), (R_ANK, R_HEE), (R_HEE, R_TOE)]


# --------------------------------------------------------------- main loop
_EX_ALIASES = {
    "push_up": "pushup", "bench_press": "bench", "bicep_curl": "curl",
    "biceps_curl": "curl", "pull_up": "pullup", "chin_up": "pullup",
    "overhead_press": "shoulder_press", "ohp": "shoulder_press",
    "military_press": "shoulder_press", "press": "shoulder_press",
}

_BLOCK_RE = re.compile(
    r"^\s*([A-Za-z][A-Za-z _-]*?)\s*(\d+)\s*[x×]\s*(\d+)\s*"
    r"(s|sec|secs|seconds)?\s*(?:rest\s*(\d+)\s*(?:s|sec|secs|seconds)?)?\s*$",
    re.I)


def _normalize_exercise(name: str) -> str | None:
    """'Push-ups' -> 'pushup'; returns None when nothing matches."""
    n = re.sub(r"[\s\-]+", "_", name.strip().lower()).strip("_")
    for cand in (n, n[:-1] if n.endswith("s") else n):
        if cand in SPECS:
            return cand
        if cand in _EX_ALIASES:
            return _EX_ALIASES[cand]
    return None


class WorkoutProgram:
    """A guided session: ordered blocks of sets the app runs for you.

    Text format (one block per comma): "squat 3x10 rest 90, pushup 2x15
    rest 45, plank 2x40s rest 30". "40s" (or any number on a hold-type
    exercise) means seconds held instead of reps. Rest defaults to 60 s.
    """

    def __init__(self, blocks: list[dict]):
        self.blocks = blocks
        self.bi = 0          # current block
        self.si = 1          # current set within the block, 1-based

    @staticmethod
    def parse(text: str) -> "WorkoutProgram":
        blocks = []
        for raw in re.split(r"[,;\n]|\bthen\b", str(text), flags=re.I):
            if not raw.strip():
                continue
            m = _BLOCK_RE.match(raw)
            if not m:
                raise ValueError(
                    f"can't read '{raw.strip()}' — use e.g. 'squat 3x10 "
                    "rest 60' or 'plank 2x40s'")
            name, sets, num, secs, rest = m.groups()
            ex = _normalize_exercise(name)
            if ex is None:
                raise ValueError(f"unknown exercise '{name.strip()}' — I know "
                                 + ", ".join(sorted(SPECS)))
            sets, num = int(sets), int(num)
            hold = bool(secs) or SPECS[ex].mode == "hold"
            if not 1 <= sets <= 10:
                raise ValueError(f"sets must be 1-10 (got {sets})")
            if hold and not 5 <= num <= 600:
                raise ValueError(f"hold must be 5-600 seconds (got {num})")
            if not hold and not 1 <= num <= 100:
                raise ValueError(f"reps must be 1-100 (got {num})")
            rest_s = min(int(rest), 900) if rest else 60
            b = {"exercise": ex, "sets": sets, "rest_s": rest_s}
            b["hold_s" if hold else "reps"] = num
            blocks.append(b)
        if not blocks:
            raise ValueError("empty plan")
        return WorkoutProgram(blocks)

    @property
    def current(self) -> dict | None:
        return self.blocks[self.bi] if self.bi < len(self.blocks) else None

    @staticmethod
    def _target(b: dict) -> str:
        return (f"{b['hold_s']} second hold" if "hold_s" in b
                else f"{b['reps']} reps")

    def overview(self) -> str:
        return ", ".join(
            f"{b['exercise'].replace('_', ' ')} {b['sets']}x"
            + (f"{b['hold_s']}s" if "hold_s" in b else str(b["reps"]))
            for b in self.blocks)

    def describe(self) -> str | None:
        b = self.current
        if b is None:
            return None
        return (f"block {self.bi + 1}/{len(self.blocks)} "
                f"{b['exercise']} set {self.si}/{b['sets']} "
                f"({self._target(b)})")

    def status(self) -> dict | None:
        b = self.current
        if b is None:
            return None
        return {"exercise": b["exercise"], "set": self.si,
                "sets": b["sets"], "block": self.bi + 1,
                "blocks": len(self.blocks), "target": self._target(b)}

    def on_set_done(self) -> tuple[str, int, str]:
        """Advance after a completed set.

        Returns (announcement, rest seconds, what) with what in
        'same' (next set, same exercise), 'next' (new block), 'done'.
        """
        b = self.blocks[self.bi]
        if self.si < b["sets"]:
            self.si += 1
            return (f"Set {self.si - 1} of {b['sets']} done — rest "
                    f"{b['rest_s']} seconds, then set {self.si}: "
                    f"{self._target(b)}.", b["rest_s"], "same")
        self.bi += 1
        self.si = 1
        if self.bi >= len(self.blocks):
            return ("Workout complete — that was the last set. "
                    "Amazing work today!", 0, "done")
        nb = self.blocks[self.bi]
        return (f"{b['exercise'].replace('_', ' ')} done! Rest "
                f"{b['rest_s']} seconds, then "
                f"{nb['exercise'].replace('_', ' ')}: {nb['sets']} sets "
                f"of {self._target(nb)}.", b["rest_s"], "next")


def apply_chat_action(action: dict, cfg: dict) -> str:
    """Apply an LLM-coach action to the live session config (thread-safe:
    only mutates dict values; the main loop consumes them).

    Returns a short spoken acknowledgement, or '' for unknown/invalid
    actions (the coach was told not to invent any, so stay silent).
    """
    do = str(action.get("do", ""))
    try:
        if do == "set_exercise":
            name = str(action.get("exercise", "")).lower().replace(" ", "_")
            if name == "auto" or name in SPECS:
                cfg["switch_to"] = name
                return ("Re-detecting your exercise." if name == "auto"
                        else f"Switching to {name.replace('_', ' ')}.")
            return f"I don't know the exercise {name}."
        if do == "set_rep_goal":
            n = int(action.get("reps", 0))
            if 1 <= n <= 100:
                cfg["rep_goal"] = n
                return f"Rep goal set: {n}."
        if do == "rest_timer":
            s = float(action.get("seconds", 0))
            if 5 <= s <= 900:
                cfg["rest_until"] = time.time() + s
                return f"Rest timer started: {int(s)} seconds."
        if do == "set_tempo":
            e = float(action.get("eccentric_s", 0))
            if 0.5 <= e <= 10:
                cfg["tempo_ecc_target"] = e
                return f"Tempo target: {e:g} seconds down."
        if do == "cues":
            on = bool(action.get("enabled", True))
            cfg["cues_on"] = on
            return "Form cues back on." if on else "Form cues muted."
        if do == "set_load":
            kg = float(action.get("kg", 0))
            if 0 <= kg <= 500:
                cfg["load_kg"] = kg or None
                return (f"Logging {kg:g} kilos per rep." if kg
                        else "Load cleared — bodyweight.")
        if do == "start_program":
            try:
                prog = WorkoutProgram.parse(action.get("plan", ""))
            except ValueError as e:
                return f"I couldn't read that plan: {e}."
            cfg["program_new"] = prog
            return f"Program loaded: {prog.overview()}. Let's go!"
        if do == "stop_program":
            cfg["program_stop"] = True
            return "Program stopped — back to free training."
    except (TypeError, ValueError):
        pass
    return ""


# --- test seams (E2E golden-session selftest; both None in production) ---
_TEST_CAP_FACTORY = None   # () -> VideoCapture-like (read/isOpened/get/release)
_TEST_POSE_STREAM = None   # (t: float) -> landmark array (33,4) or None


def run(exercise: str, video: str | None, use_voice: bool, log_path: str,
        headless: bool = False, output: str | None = None,
        coach: bool = False, record_reference: bool = False,
        reference_file: str = REFERENCE_FILE, detector_kind: str = "auto",
        model_file: str = MODEL_FILE, collect: str | None = None,
        program: str | None = None,
        camera: int | str = 0, mirror: bool = True,
        load_kg: float | None = None):
    try:
        import cv2
    except ImportError:
        if not (_TEST_CAP_FACTORY and _TEST_POSE_STREAM):
            raise
        cv2 = None       # full test-seam mode never touches cv2
    prog_start = WorkoutProgram.parse(program) if program else None
    if prog_start:                    # program decides the first exercise
        exercise = prog_start.blocks[0]["exercise"]
    auto = exercise == "auto"
    spec = None if auto else SPECS[exercise]

    def make_detector(verbose: bool = True):
        use_ml = detector_kind == "ml" or (detector_kind == "auto"
                                           and os.path.exists(model_file))
        if use_ml:
            if not os.path.exists(model_file):
                sys.exit(f"No trained model at {model_file} — run "
                         "'python pose_coach.py --train-classifier' first.")
            if verbose:
                print(f"Auto-detect backend: ML classifier ({model_file})")
            return MLDetector(TinyMLP.load(model_file))
        if verbose:
            print("Auto-detect backend: rules "
                  "(run --train-classifier once to upgrade to the ML model)")
        return AutoDetector()

    detector = make_detector() if auto else None

    import coach_devices
    cap = (_TEST_CAP_FACTORY() if _TEST_CAP_FACTORY
           else cv2.VideoCapture(video if video else camera))
    if not cap.isOpened():
        sys.exit(f"Could not open "
                 f"{'video: ' + video if video else coach_devices.describe_camera(camera)}"
                 + ("" if video else " (camera busy or access blocked? "
                    "python pose_coach.py --list-devices shows what is "
                    "available)"))
    if _TEST_POSE_STREAM is None:
        mp, landmarker = make_landmarker()
    else:
        mp = landmarker = None
    smoother, feedback = SkeletonSmoother(), FeedbackEngine()
    counter = RepCounter(spec) if spec else None
    plank = PlankTracker() if spec and spec.mode == "hold" else None
    fatigue = FatigueMonitor()
    voice, log = Voice(use_voice), WorkoutLog(log_path)

    references = load_references(reference_file)
    ref_traj = None
    if not record_reference and spec:
        ref_traj = (references.get(exercise) or {}).get("trajectory")
        if ref_traj:
            print(f"Scoring each rep against your reference rep "
                  f"(recorded {references[exercise]['recorded']}).")
    if record_reference:
        print("Recording mode: the best rep of this set becomes the "
              f"golden reference for future sessions ({reference_file}).")
    rep_traj: list[float] = []
    best_ref: tuple[int, list[float]] | None = None
    last_sim = None
    rep_scores: list[int] = []         # this set, for the HUD dots
    last_tempo: tuple[float, float] | None = None
    deepest: float | None = None       # lowest signal angle seen (0-rep tips)

    collect_rows: list[dict] | None = None
    if collect:
        if auto:
            print("--collect needs a fixed --exercise as the label; ignoring.")
        else:
            collect_rows = []
            print(f"Collecting labeled training windows -> {collect}")
    collect_buf: deque = deque()
    next_collect_t = 2.0

    chat = None
    session_cfg = {"switch_to": None, "rep_goal": None, "rest_until": 0.0,
                   "tempo_ecc_target": None, "cues_on": True,
                   "program": None, "program_new": prog_start,
                   "program_stop": False, "load_kg": load_kg}
    # personal records: what to beat today (per exercise, from the log)
    bests = personal_bests(log_path, exercise) if spec else {"sessions": 0}
    pr_said = False
    muscle_cache: dict[str, list] = {}

    def muscles_of(name: str | None) -> list:
        """Muscle groups from the exercise catalogue (cached, best effort)."""
        if not name:
            return []
        if name not in muscle_cache:
            try:
                import coach_knowledge
                muscle_cache[name] = coach_knowledge.default_kb().muscles_for(name)[:4]
            except Exception:
                muscle_cache[name] = []
        return muscle_cache[name]

    def say_cue(msg: str | None):
        """Form/rep cues respect the coach's mute switch and rest timer."""
        if msg and session_cfg["cues_on"] \
                and time.time() >= session_cfg["rest_until"]:
            voice.say(msg)

    set_mark = 0                       # first log index of the current set

    def debrief_set():
        """Proactive coaching: hand the finished set to the chat coach for
        a short spoken note (dropped silently if the coach is busy)."""
        nonlocal set_mark
        rows = log.session["reps"][set_mark:]
        set_mark = len(log.session["reps"])
        if chat and rows:
            import coach_chat
            payload = coach_chat.set_summary(rows)
            if payload:
                payload["exercise"] = exercise
                chat.notify_event("set_done", payload)

    def advance_program():
        """A set just finished — move the guided program forward."""
        nonlocal counter, plank, rep_traj
        debrief_set()
        prog = session_cfg["program"]
        msg, rest_s, what = prog.on_set_done()
        print(f"Program: {msg}")
        voice.say(msg)
        if rest_s > 0:
            session_cfg["rest_until"] = max(
                session_cfg["rest_until"], time.time() + rest_s)
        if what == "done":
            session_cfg["program"] = None
            session_cfg["rep_goal"] = None
            if chat:
                live_state["program"] = None
            return
        b = prog.current
        if what == "next":
            session_cfg["switch_to"] = b["exercise"]
        else:                          # same exercise — fresh set counters
            if plank is not None:
                plank = PlankTracker()
            elif counter is not None:
                counter = RepCounter(spec)
            rep_traj = []
            rep_scores.clear()
        session_cfg["rep_goal"] = b.get("reps")
        if chat:
            live_state["program"] = prog.status()

    if coach:
        import coach_chat
        live_state = {"exercise": None if auto else exercise, "phase": "IDLE",
                      "reps": 0, "last_rep": None, "fault_counts": {},
                      "velocity_loss_pct": None, "plank_hold_s": None}
        chat = coach_chat.start_background_chat(
            state_provider=lambda: dict(live_state),
            speak=voice.say_chat, stop_speaking=voice.interrupt,
            tts_active=voice.is_speaking, hands_free=not headless,
            log_path=log_path,
            on_action=lambda a: apply_chat_action(a, session_cfg))
        if not headless:
            print("Press 'c' in the video window to interrupt the coach "
                  "and ask right away.")
        # opening line: connect to last time ("last session your knees
        # caved — watch that today"). Skipped silently on first-ever run.
        brief = coach_chat.last_session_brief(
            log_path, exercise=None if auto else exercise)
        if brief:
            chat.notify_event("session_start", brief)

    # video files use frame timestamps so processing speed doesn't skew
    # tempo/rep timing (e.g. faster-than-realtime headless runs in Docker)
    fps = cap.get(cv2.CAP_PROP_FPS) if video else 0.0
    fps = fps if fps and fps > 1 else 30.0
    writer = None
    # nobody sees the frame in headless-no-output runs: skip cv2 overlay work
    draw_hud = (not headless) or bool(output)
    hud = None
    if draw_hud and cv2 is not None:
        import coach_hud
        hud = coach_hud.Hud()
    # webcams are mirrored like a gym mirror (what people expect when they
    # face a screen); files/streams keep their orientation. 'm' toggles.
    mirror_on = bool(mirror) and not video and cv2 is not None \
        and _TEST_CAP_FACTORY is None
    show_help = False
    tracking, missing, brightness = "none", [], 128.0
    faults_now: list[str] = []
    ang: dict | None = None
    display = None                     # last frame shown (summary card base)
    win = "AI Gym Coach"
    source_label = ("video" if video else
                    coach_devices.describe_camera(camera).replace("webcam ", "cam "))
    if not headless and cv2 is not None:
        cv2.namedWindow(win, cv2.WINDOW_NORMAL)
        print("Window keys: 1-9 exercise, a auto, r rest, v voice, m mirror, "
              "h help, q finish" + (", c talk to the coach" if coach else ""))

    def hud_state() -> "coach_hud.HudState":
        """Snapshot of everything the HUD shows this frame."""
        cue_kind = ""
        if feedback.current:
            cue_kind = ("fatigue" if feedback.current == FATIGUE_MSG else
                        "praise" if feedback.current == "Great form!"
                        or feedback.current.startswith("NEW PR") else "fault")
        prog = session_cfg["program"]
        pst = prog.status() if prog else None
        rest_next = None
        if pst and rest_left > 0:
            rest_next = (f"next: {pst['exercise'].replace('_', ' ')} · set "
                         f"{pst['set']}/{pst['sets']} · {pst['target']}")
        chat_info = None
        if chat:
            chat_info = {"status": chat.status, "level": chat.mic_level,
                         "user": getattr(chat, "hud_user", None),
                         "reply": getattr(chat, "hud_reply", "")}
        vel_ratio = (1.0 - fatigue.loss) if len(fatigue.vels) >= 4 else None
        sig = spec.signal if spec else None
        return coach_hud.HudState(
            exercise=None if spec is None else exercise,
            mode="auto" if spec is None else spec.mode,
            concentric=spec.concentric if spec else "ascent",
            phase=counter.state if counter else "IDLE",
            reps=counter.count if counter else 0,
            rep_goal=session_cfg["rep_goal"], rep_scores=list(rep_scores),
            last_score=last_score, similarity=last_sim,
            has_reference=bool(ref_traj), recording_reference=record_reference,
            tempo=last_tempo, tempo_target=session_cfg["tempo_ecc_target"],
            velocity_ratio=vel_ratio, fatigue_warned=fatigue.warned,
            signal=sig, signal_value=(ang[sig] if ang and sig else None),
            thresholds=((spec.start_below, spec.bottom_below, spec.lockout_above)
                        if spec and spec.mode == "reps" else None),
            side=ang["side"] if ang else "L",
            hold_total=plank.total if plank else 0.0,
            hold_streak=plank.streak if plank else 0.0,
            hold_best=plank.best if plank else 0.0,
            hold_good_above=plank.good_above if plank else 160.0,
            faults_now=list(faults_now), cue=feedback.current, cue_kind=cue_kind,
            rest_left=rest_left, rest_next=rest_next, program=pst,
            chat=chat_info, voice_on=voice.enabled and not voice.muted,
            mirrored=mirror_on, fps=fps_live, source=source_label,
            tracking=tracking, missing=list(missing), brightness=brightness,
            camera_hint=spec.camera_hint if spec else "side view",
            detector_label=("ML" if isinstance(detector, MLDetector) else "rules")
            if detector else "",
            show_help=show_help, elapsed_s=t if video else time.time() - t0,
            load_kg=session_cfg["load_kg"],
            best_reps=bests.get("reps", 0) if bests.get("sessions") else 0,
            muscles=muscles_of(exercise if spec else None),
            cues_on=session_cfg["cues_on"],
            angles={k: ang[k] for k in ("knee", "elbow", "trunk_lean")}
            if ang and spec is None else None)

    quit_hint = "Ctrl+C" if headless else "q"
    if spec:
        print(f"{exercise}: camera hint — {spec.camera_hint}. "
              f"Press {quit_hint} to finish.")
        voice.say(f"Ready for {exercise.replace('_', ' ')}. Let's go!")
    else:
        print(f"Auto-detect mode: start exercising. Press {quit_hint} to finish.")
        voice.say("Start exercising, I'll recognize the movement.")
    t0, ts_ms, frame_idx, last_score = time.time(), 0, 0, None
    next_bridge_t = 0.0
    fps_live, last_frame_t, was_resting = fps, time.time(), False

    try:
        while True:
            ok, frame = cap.read()
            if not ok:
                break
            if mirror_on:
                frame = cv2.flip(frame, 1)
            now_t = time.time()
            if 0 < now_t - last_frame_t < 1:
                fps_live = 0.9 * fps_live + 0.1 / (now_t - last_frame_t)
            last_frame_t = now_t

            newp = session_cfg["program_new"]        # guided program install
            if newp:
                session_cfg["program_new"] = None
                session_cfg["program"] = newp
                b = newp.current
                print(f"Program: {newp.overview()}")
                voice.say(f"Workout program: {newp.overview()}. First up, "
                          f"{b['exercise'].replace('_', ' ')} — "
                          f"{WorkoutProgram._target(b)}. Let's go!")
                session_cfg["switch_to"] = b["exercise"]   # fresh counters
                session_cfg["rep_goal"] = b.get("reps")
                if chat:
                    live_state["program"] = newp.status()
            if session_cfg["program_stop"]:
                session_cfg["program_stop"] = False
                if session_cfg["program"]:
                    session_cfg["program"] = None
                    session_cfg["rep_goal"] = None
                    if chat:
                        live_state["program"] = None

            want = session_cfg["switch_to"]          # coach- or key-driven switch
            if want:
                session_cfg["switch_to"] = None
                if counter is not None and counter.count:
                    debrief_set()            # the set that just ended
                rep_traj, last_sim, last_score = [], None, None
                rep_scores, last_tempo, deepest = [], None, None
                fatigue = FatigueMonitor()   # new movement, new baseline
                if want == "auto":
                    spec, counter, plank, ref_traj = None, None, None, None
                    detector = make_detector(verbose=False)
                    print("Re-detecting the exercise.")
                else:
                    exercise, spec = want, SPECS[want]
                    counter = RepCounter(spec)
                    plank = PlankTracker() if spec.mode == "hold" else None
                    bests, pr_said = personal_bests(log_path, want), False
                    ref_traj = ((references.get(want) or {}).get("trajectory")
                                if not record_reference else None)
                    print(f"Switched exercise -> {want} "
                          f"(camera hint — {spec.camera_hint})")
                if chat:
                    live_state.update(
                        exercise=None if want == "auto" else want,
                        phase="IDLE", reps=0, last_rep=None)

            if chat and time.time() >= next_bridge_t:      # MCP bridge (1 Hz)
                next_bridge_t = time.time() + 1.0
                try:
                    snap = dict(live_state)
                    snap["_written"] = time.time()
                    snap["coach_config"] = {
                        "rep_goal": session_cfg["rep_goal"],
                        "rest_left_s": int(max(0.0, session_cfg["rest_until"]
                                               - time.time())),
                        "load_kg": session_cfg["load_kg"],
                        "cues_on": session_cfg["cues_on"]}
                    tmp = LIVE_FILE + ".tmp"
                    with open(tmp, "w", encoding="utf-8") as fh:
                        json.dump(snap, fh, default=str)
                    os.replace(tmp, LIVE_FILE)
                except Exception:
                    pass
                if os.path.exists(COMMANDS_FILE):
                    try:
                        with open(COMMANDS_FILE, encoding="utf-8") as fh:
                            queued = [json.loads(x) for x in fh if x.strip()]
                        os.remove(COMMANDS_FILE)
                    except Exception:
                        queued = []
                    for cmd in queued:
                        ack = apply_chat_action(cmd, session_cfg)
                        if ack:
                            print(f"External coach ({cmd.get('_by', 'mcp')}): {ack}")
                            voice.say_chat(ack)

            rest_left = max(0.0, session_cfg["rest_until"] - time.time())
            if was_resting and rest_left <= 0:
                voice.say("Rest over — back to work!")
            was_resting = rest_left > 0

            t = frame_idx / fps if video else time.time() - t0
            frame_idx += 1
            ts_ms = max(ts_ms + 1, int(t * 1000))
            if _TEST_POSE_STREAM is not None:
                rgb = frame
                pts = _TEST_POSE_STREAM(t)
            else:
                rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
                result = landmarker.detect_for_video(
                    mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb),
                    ts_ms)
                pts = landmarks_to_array(result)
            if hud is not None and frame_idx % 10 == 1:
                brightness = float(frame[::8, ::8].mean())
            faults_now = []
            if pts is None:
                tracking, missing, ang = "none", [], None
            else:
                pts = smoother.update(pts, t)
                ang = body_angles(pts)
                if spec is not None and spec.signal == "elbow":
                    need = (("shoulders", (L_SHO, R_SHO)), ("elbows", (L_ELB, R_ELB)),
                            ("wrists", (L_WRI, R_WRI)), ("hips", (L_HIP, R_HIP)))
                else:
                    need = (("shoulders", (L_SHO, R_SHO)), ("hips", (L_HIP, R_HIP)),
                            ("knees", (L_KNE, R_KNE)), ("ankles", (L_ANK, R_ANK)))
                missing = [n for n, (a, b) in need
                           if max(pts[a, 3], pts[b, 3]) < VIS_MIN]
                tracking = "ok" if not missing else "partial"
                if spec is not None and spec.mode == "reps":
                    deepest = (ang[spec.signal] if deepest is None
                               else min(deepest, ang[spec.signal]))

                if chat:      # live physics + environment for the LLM coach
                    live_state["joint_angles_deg"] = {
                        k: round(float(ang[k]), 1)
                        for k in ("knee", "hip", "elbow", "trunk_lean",
                                  "body_line")}
                    if frame_idx % 15 == 1:
                        vis_mask = pts[:, 3] > VIS_MIN
                        ys = pts[vis_mask, 1]
                        live_state["environment"] = {
                            "brightness_0_255": round(float(rgb.mean()), 1),
                            "pose_visibility_pct": round(
                                float(vis_mask.mean()) * 100, 1),
                            "body_height_in_frame_pct": round(
                                float(ys.max() - ys.min()) * 100, 1)
                            if ys.size else 0.0,
                            "camera_hint": spec.camera_hint if spec
                            else "auto-detecting",
                            "processing_fps": round(fps_live, 1)}
                        live_state["coach_config"] = {
                            "rep_goal": session_cfg["rep_goal"],
                            "rest_left_s": int(rest_left),
                            "tempo_ecc_target_s":
                                session_cfg["tempo_ecc_target"],
                            "cues_on": session_cfg["cues_on"],
                            "program": session_cfg["program"].describe()
                            if session_cfg["program"] else None}

                if collect_rows is not None:
                    collect_buf.append((t, frame_features(ang, pts)))
                    while collect_buf and t - collect_buf[0][0] > 2.0:
                        collect_buf.popleft()
                    if len(collect_buf) >= 20 and t >= next_collect_t:
                        next_collect_t = t + 1.0
                        collect_rows.append({"label": exercise, "x": [
                            round(float(v), 5) for v in window_features(
                                [f for _, f in collect_buf])]})

                if spec is None:                            # ---- auto-detect
                    det = detector.update(frame_features(ang, pts), t)
                    if det:
                        exercise, spec = det, SPECS[det]
                        counter = RepCounter(spec)
                        plank = PlankTracker() if spec.mode == "hold" else None
                        if not record_reference:
                            ref_traj = (references.get(det) or {}).get("trajectory")
                            if ref_traj:
                                print("Reference rep found — scoring similarity.")
                        bests, pr_said = personal_bests(log_path, det), False
                        if chat:
                            live_state["exercise"] = det
                        print(f"Auto-detected exercise: {det} "
                              f"(camera hint — {spec.camera_hint})")
                        voice.say(f"{det.replace('_', ' ')} detected. Let's go!")
                elif plank:                                 # ---- timed hold
                    faults_now = live_faults(exercise, ang, counter.state)
                    if plank.update(ang["body_line"], t):
                        faults_now.append("body_sag")
                    say_cue(feedback.push(faults_now, t))
                    prog = session_cfg["program"]
                    pb = prog.current if prog else None
                    if (pb and "hold_s" in pb and pb["exercise"] == exercise
                            and plank.streak >= pb["hold_s"]):
                        advance_program()
                    if chat:
                        live_state["plank_hold_s"] = round(plank.total, 1)
                else:                                       # ---- rep exercise
                    faults_now = live_faults(exercise, ang, counter.state)
                    for fault in faults_now:
                        counter.note_fault(fault)
                    ev = counter.update(ang[spec.signal], t)
                    if counter.state != "IDLE" or ev:
                        rep_traj.append(ang[spec.signal])   # in-rep trajectory
                    say_cue(feedback.push(faults_now, t))
                    if ev:
                        ev.faults = sorted(set(ev.faults) | set(rep_faults(spec, ev)))
                        ev.score = score_rep(ev)
                        last_score = ev.score
                        # concentric velocity proxy: ROM (deg) / lift time (s)
                        vel = (max(spec.lockout_above - ev.min_angle, 1.0)
                               / max(ev.concentric_s, 0.05))
                        sim = None
                        if ref_traj:
                            sim = similarity(rep_traj, ref_traj)
                            last_sim = sim
                        if record_reference and (best_ref is None
                                                 or ev.score >= best_ref[0]):
                            best_ref = (ev.score, list(rep_traj))
                        rep_traj = []
                        rep_scores.append(ev.score)
                        last_tempo = (ev.eccentric_s, ev.concentric_s)
                        log.add_rep(ev, velocity=vel, similarity=sim,
                                    load_kg=session_cfg["load_kg"])
                        if (not pr_said and bests.get("sessions")
                                and ev.count > bests.get("reps", 0)):
                            pr_said = True          # most reps ever, live
                            feedback.current = (f"NEW PR — {ev.count} reps, "
                                                "your most ever!")
                            voice.say(f"New record! {ev.count} reps — your most ever.")
                            print(f"PR: {ev.count} reps beats {bests['reps']}")
                        if fatigue.add(vel):
                            feedback.current = FATIGUE_MSG
                            voice.say(FATIGUE_MSG)
                            print(f"Fatigue warning: velocity down "
                                  f"{fatigue.loss * 100:.0f}% from baseline")
                        elif ev.faults:
                            fcue = feedback.push(ev.faults, t)
                            say_cue(f"{ev.count}. {fcue or ''}")
                        else:
                            say_cue(f"{ev.count}. {feedback.praise()}")
                        goal = session_cfg["rep_goal"]
                        if (goal and ev.count == goal
                                and not session_cfg["program"]):
                            voice.say(f"That's {goal} — goal reached! "
                                      "Take your rest.")
                            debrief_set()
                        tempo_tgt = session_cfg["tempo_ecc_target"]
                        if tempo_tgt and ev.eccentric_s < tempo_tgt - 0.4:
                            say_cue(f"Slower on the way down — aim for "
                                    f"{tempo_tgt:g} seconds.")
                        print(f"Rep {ev.count}: score {ev.score}  "
                              + (f"ref-sim {sim}  " if sim is not None else "")
                              + f"ecc {ev.eccentric_s:.1f}s / con {ev.concentric_s:.1f}s  "
                              f"vel {vel:.0f} deg/s  "
                              f"min {spec.signal} {ev.min_angle:.0f}  "
                              f"faults {ev.faults or 'none'}")
                        if chat:
                            live_state.update(
                                reps=ev.count,
                                last_rep={
                                    "score": ev.score,
                                    "ecc_s": round(ev.eccentric_s, 2),
                                    "con_s": round(ev.concentric_s, 2),
                                    "rom_deg": round(max(
                                        spec.lockout_above - ev.min_angle,
                                        0.0), 1),
                                    "vel_deg_s": round(vel, 1),
                                    "faults": ev.faults,
                                    "similarity": sim},
                                fault_counts=WorkoutLog._fault_counts(
                                    log.session["reps"]),
                                velocity_loss_pct=round(fatigue.loss * 100, 1)
                                if fatigue.loss else None)
                        prog = session_cfg["program"]
                        pb = prog.current if prog else None
                        if (pb and "reps" in pb and pb["exercise"] == exercise
                                and ev.count >= pb["reps"]):
                            advance_program()
                    elif counter.state == "IDLE":
                        rep_traj = []           # discarded blip / idle frames
                    if chat:
                        live_state["phase"] = counter.state

            if hud is not None:
                frame = hud.render(frame, pts, hud_state(), now_t)

            if output:
                if writer is None:
                    writer = cv2.VideoWriter(
                        output, cv2.VideoWriter_fourcc(*"mp4v"), fps,
                        (frame.shape[1], frame.shape[0]))
                writer.write(frame)
            if not headless:
                if display is None:
                    cv2.resizeWindow(win, frame.shape[1], frame.shape[0])
                display = frame
                cv2.imshow(win, frame)
                key = cv2.waitKey(1) & 0xFF
                if key in (27, ord("q")):
                    break
                if key == ord("c") and chat:
                    chat.push_to_talk()
                elif key == ord("h"):
                    show_help = not show_help
                elif key == ord("v"):
                    voice.muted = not voice.muted
                    print("Voice muted." if voice.muted else "Voice on.")
                elif key == ord("m") and not video:
                    mirror_on = not mirror_on
                elif key == ord("r"):
                    if rest_left > 0:
                        session_cfg["rest_until"] = 0.0
                        print("Rest cancelled.")
                    else:
                        session_cfg["rest_until"] = time.time() + 60
                        print("Rest: 60 s (r again cancels).")
                elif key == ord("a"):
                    session_cfg["switch_to"] = "auto"
                elif ord("1") <= key <= ord("9"):
                    session_cfg["switch_to"] = \
                        coach_hud.EXERCISE_KEYS[key - ord("1")]
    except KeyboardInterrupt:
        print("\nInterrupted — finishing session...")

    cap.release()
    if landmarker is not None:
        landmarker.close()
    if writer is not None:
        writer.release()
        print(f"Annotated video written to {output}")
    if record_reference:
        if best_ref:
            save_reference(exercise, best_ref[1], best_ref[0], reference_file)
            print(f"Reference rep saved for {exercise} (score {best_ref[0]}) "
                  f"→ {reference_file}")
            voice.say("Reference rep saved.")
        else:
            print("No completed rep — reference not saved.")
    if collect_rows:
        with open(collect, "a", encoding="utf-8") as fh:
            for row in collect_rows:
                fh.write(json.dumps(row) + "\n")
        print(f"Collected {len(collect_rows)} labeled windows -> {collect}  "
              f"(retrain: python pose_coach.py --train-classifier "
              f"--collect {collect})")
    prs = session_prs({"summary": log.session["summary"], "plank": log.session["plank"]}
                      if log.session.get("summary") else
                      {"summary": {"reps": len(log.session["reps"]),
                                   "e1rm_kg": estimated_1rm(log.session["reps"])},
                       "plank": ({"total_hold_s": round(plank.total, 1)}
                                 if plank else None)}, bests)
    summary = log.finish(exercise, time.time() - t0, plank,
                         extra_summary={"prs": prs} if prs else None)
    print_summary(summary)
    if prs:
        voice.say("Personal record! " + "; ".join(prs) + ".")
    card_shown = False
    if hud is not None and not headless and display is not None:
        # what happened and what to fix, in the window — not just the terminal
        card = hud.render_summary(
            display, summary, deepest=deepest,
            thresholds=(spec.start_below, spec.bottom_below, spec.lockout_above)
            if spec and spec.mode == "reps" else None,
            signal=spec.signal if spec else None, log_path=log_path)
        cv2.imshow(win, card)
        card_shown = True

    def pump(ms: int) -> bool:
        """Keep the window alive while waiting; True when a key was hit."""
        if card_shown:
            return (cv2.waitKey(ms) & 0xFF) != 255
        time.sleep(ms / 1000)
        return False

    debriefed = False
    if chat and (summary["summary"]["reps"] or plank):
        # session wrap-up from the coach (one sentence, spoken); wait
        # briefly so the debrief isn't cut off by process exit
        payload = {"event_data": summary["summary"], "exercise": exercise,
                   "duration_s": summary.get("duration_s")}
        if chat.notify_event("session_done", payload):
            debriefed = True
            for _ in range(150):
                if not (chat._busy or voice.is_speaking()):
                    break
                pump(100)
    if not debriefed:
        if plank:
            voice.say(f"Done. You held {int(plank.total)} seconds.")
        elif summary["summary"]["reps"]:
            voice.say(f"Set done. {summary['summary']['reps']} reps, "
                      f"average score {int(summary['summary']['avg_score'])}.")
    if card_shown:                     # summary stays up to 8 s or a key
        for _ in range(80):
            if pump(100):
                break
        cv2.destroyAllWindows()
    else:
        time.sleep(1.5)   # let the last voice line play
    voice.stop()


# ----------------------------------------------------------------- selftest
def selftest():
    print("1) joint_angle sanity:", end=" ")
    assert abs(joint_angle((0, 1), (0, 0), (1, 0)) - 90) < 1e-6
    assert abs(joint_angle((0, 1, 0), (0, 0, 0), (0, 2, 0)) - 0) < 1e-6
    print("OK")

    print("2) One Euro filter reduces jitter:", end=" ")
    rng = np.random.default_rng(0)
    ts = np.arange(0, 5, 1 / 30)
    noisy_static = 0.7 + rng.normal(0, 0.05, ts.size)
    f = OneEuroFilter(min_cutoff=1.0, beta=0.02)
    sm_static = np.array([f(x, t) for x, t in zip(noisy_static, ts)])
    err_n = np.abs(noisy_static - 0.7)[10:].mean()
    err_s = np.abs(sm_static - 0.7)[10:].mean()
    assert err_s < err_n, (err_s, err_n)
    noisy_move = np.sin(ts) + rng.normal(0, 0.05, ts.size)
    f2 = OneEuroFilter(min_cutoff=1.0, beta=0.02)
    sm_move = np.array([f2(x, t) for x, t in zip(noisy_move, ts)])
    jit_n, jit_s = np.abs(np.diff(noisy_move)).mean(), np.abs(np.diff(sm_move)).mean()
    assert jit_s < jit_n, (jit_s, jit_n)
    print(f"OK (static err {err_n:.3f}->{err_s:.3f}, jitter {jit_n:.3f}->{jit_s:.3f})")

    print("3) FSM counts 5 synthetic squat reps:", end=" ")
    counter, n = RepCounter(SPECS["squat"]), 0
    for t in np.arange(0, 15, 1 / 30):
        if counter.update(130 + 45 * math.cos(2 * math.pi * t / 3), float(t)):
            n += 1
    assert n == 5, n
    print("OK")

    print("4) shallow rep flagged:", end=" ")
    counter, ev = RepCounter(SPECS["squat"]), None
    for t in np.arange(0, 3, 1 / 30):
        ev = counter.update(140 + 32 * math.cos(2 * math.pi * t / 3), float(t)) or ev
    assert ev and not ev.full_depth and "shallow" in rep_faults(SPECS["squat"], ev)
    print("OK")

    print("5) concentric-first FSM (curl) maps tempo correctly:", end=" ")
    counter, ev = RepCounter(SPECS["curl"]), None
    for t in np.arange(0, 4, 1 / 30):
        # elbow 170 -> 50 in 1s (curl up), hold, back up 50 -> 170 in 2s
        if t < 1:
            a = 170 - 120 * t
        elif t < 1.5:
            a = 50
        else:
            a = min(170, 50 + 120 * (t - 1.5) / 2 * 2)
        ev = counter.update(a, float(t)) or ev
    assert ev is not None and ev.count == 1
    assert ev.concentric_s < ev.eccentric_s, (ev.concentric_s, ev.eccentric_s)
    print(f"OK (con {ev.concentric_s:.1f}s < ecc {ev.eccentric_s:.1f}s)")

    print("6) plank tracker accumulates hold + fires cue:", end=" ")
    pl, cued = PlankTracker(), 0
    for t in np.arange(0, 12, 1 / 30):
        line = 175.0 if (t < 5 or t > 8) else 145.0    # 3 s sag in the middle
        if pl.update(line, float(t)):
            cued += 1
    assert 8.5 < pl.total < 9.5, pl.total
    assert cued == 1, cued
    assert 4.5 < pl.best < 5.5, pl.best
    print(f"OK (hold {pl.total:.1f}s, best {pl.best:.1f}s, cues {cued})")

    print("7) all rep specs have ordered thresholds:", end=" ")
    for sp in SPECS.values():
        if sp.mode == "reps":
            assert sp.bottom_below < sp.start_below < sp.lockout_above + 1, sp.name
            assert sp.concentric in ("ascent", "descent")
    print("OK")

    print("8) workout log roundtrip:", end=" ")
    import tempfile
    with tempfile.TemporaryDirectory() as td:
        path = os.path.join(td, "log.json")
        for _ in range(2):                    # two sessions append
            wl = WorkoutLog(path)
            wl.add_rep(RepEvent(1, 3.0, 2.0, 1.0, 85.0, True,
                                faults=["too_fast"], score=90))
            s = wl.finish("squat", 30.0)
        with open(path, encoding="utf-8") as fh:
            hist = json.load(fh)
        assert len(hist) == 2
        sm = hist[-1]["summary"]
        assert sm["reps"] == 1 and sm["avg_score"] == 90.0
        assert sm["avg_concentric_s"] == 1.0
        assert sm["fault_counts"] == {"too_fast": 1}
        assert sm["velocity_loss_pct"] is None     # needs >=4 tracked reps
        assert s["exercise"] == "squat"
        wl = WorkoutLog(path)                      # velocity-loss summary
        for i, v in enumerate([100, 100, 100, 70, 60]):
            wl.add_rep(RepEvent(i + 1, 3.0, 2.0, 1.0, 85.0, True, [], 90),
                       velocity=v)
        s = wl.finish("squat", 60.0)
        assert s["summary"]["velocity_loss_pct"] == 35.0
    print("OK")

    print("9) voice engine:", end=" ")
    v = Voice(enabled=False)
    v.say("silent")                            # must be a no-op
    try:
        import pyttsx3
        eng = pyttsx3.init()                   # driver init only, no audio
        assert eng is not None
        print("OK (pyttsx3 driver initialized)")
    except Exception as e:
        print(f"SKIPPED ({type(e).__name__})")

    print("10) MediaPipe landmarker init + blank frame:", end=" ")
    try:
        mp, lm = make_landmarker()
        blank = np.zeros((480, 640, 3), dtype=np.uint8)
        res = lm.detect_for_video(mp.Image(image_format=mp.ImageFormat.SRGB, data=blank), 1)
        assert res.pose_landmarks is not None
        lm.close()   # avoid noisy teardown at interpreter shutdown
        print("OK (no pose in blank frame, as expected)")
    except ImportError:
        print("SKIPPED (mediapipe not installed)")

    print("11) auto exercise detection:", end=" ")

    def synth_stream(expected, **kw):
        ad = AutoDetector()
        osc = lambda lo, hi, t: (lo + hi) / 2 + (hi - lo) / 2 * math.cos(
            2 * math.pi * t / 2.0)
        for i in range(150):
            t = i / 30.0
            feat = {"trunk": 10.0, "knee": 170.0, "elbow": 170.0, "hip": 170.0,
                    "sho_y": 0.3, "wri_y": 0.5, "torso": 0.25,
                    "overhead": False, "knee_split": 0.1}
            for k, v in kw.items():
                feat[k] = osc(*v, t) if isinstance(v, tuple) else v
            det = ad.update(feat, t)
            if det:
                assert det == expected, f"{expected} misread as {det}"
                return
        raise AssertionError(f"{expected} never detected")

    synth_stream("squat", knee=(80, 170), hip=(90, 170), trunk=(5, 35))
    synth_stream("pushup", trunk=75.0, elbow=(90, 160))
    synth_stream("plank", trunk=75.0)
    synth_stream("pullup", overhead=True, elbow=(60, 160),
                 sho_y=(0.3, 0.6), wri_y=0.1)
    synth_stream("shoulder_press", overhead=True, elbow=(90, 170),
                 wri_y=(0.05, 0.25))
    synth_stream("deadlift", knee=(120, 170), hip=(90, 170), trunk=(10, 70))
    synth_stream("lunge", knee=(90, 170), knee_split=(0.1, 0.5))
    synth_stream("curl", elbow=(60, 160))
    print("OK (8 movements classified)")

    print("12) fatigue monitor:", end=" ")
    fm = FatigueMonitor()
    fired = [fm.add(v) for v in [10, 10, 10, 9, 8, 7, 5]]
    assert fired == [False, False, False, False, False, True, False], fired
    assert fm.loss > 0.2
    print("OK (warns once at >20% velocity loss)")

    print("13) stats dashboard:", end=" ")
    assert len(sparkline([1, 2, 3])) == 3 and len(set(sparkline([5, 5]))) == 1
    import io
    from contextlib import redirect_stdout
    with tempfile.TemporaryDirectory() as td:
        path = os.path.join(td, "log.json")
        for score in (70, 85):
            wl = WorkoutLog(path)
            wl.add_rep(RepEvent(1, 3.0, 2.0, 1.0, 85.0, True,
                                ["knee_valgus"], score))
            wl.finish("squat", 30.0)
        wl = WorkoutLog(path)
        wl.finish("plank", 40.0, plank=PlankTracker())
        buf = io.StringIO()
        with redirect_stdout(buf):
            print_stats(path)
        out = buf.getvalue()
        assert "SQUAT" in out and "PLANK" in out
        assert "total reps: 2" in out and "knee_valgus" in out
    print("OK")

    print("14) DTW similarity:", end=" ")
    t50 = [130 + 45 * math.cos(2 * math.pi * i / 50) for i in range(50)]
    assert similarity(t50, t50) == 100                       # identical
    t30 = [130 + 45 * math.cos(2 * math.pi * i / 30) for i in range(30)]
    assert similarity(t30, t50) >= 95                        # tempo-invariant
    shallow = [130 + 20 * math.cos(2 * math.pi * i / 50) for i in range(50)]
    s_shallow = similarity(shallow, t50)
    assert s_shallow < 80, s_shallow                         # half-depth penalized
    flat = [170.0] * 50
    assert similarity(flat, t50) < s_shallow                 # no movement worst
    assert dtw_distance([], [1.0]) == float("inf")
    assert len(resample([1, 2, 3], 50)) == 50 and resample([], 50).sum() == 0
    print("OK (identity=100, tempo-proof, depth-sensitive)")

    print("15) reference store:", end=" ")
    with tempfile.TemporaryDirectory() as td:
        rp = os.path.join(td, "refs.json")
        assert load_references(rp) == {}
        save_reference("squat", t50, 92, rp)
        save_reference("curl", t30, 88, rp)
        refs = load_references(rp)
        assert set(refs) == {"squat", "curl"}
        assert len(refs["squat"]["trajectory"]) == REF_SAMPLES
        assert refs["squat"]["score"] == 92
        noisy = [v + 3 * math.sin(7.3 * i) for i, v in enumerate(t50)]
        assert similarity(noisy, refs["squat"]["trajectory"]) > 80
    print("OK (save/load roundtrip, noisy rep still >80)")

    print("16) similarity in workout log:", end=" ")
    with tempfile.TemporaryDirectory() as td:
        path = os.path.join(td, "log.json")
        wl = WorkoutLog(path)
        wl.add_rep(RepEvent(1, 3.0, 2.0, 1.0, 85.0, True, [], 90),
                   velocity=40.0, similarity=93)
        wl.add_rep(RepEvent(2, 3.0, 2.0, 1.0, 88.0, True, [], 85),
                   velocity=38.0, similarity=81)
        s = wl.finish("squat", 20.0)
        assert s["summary"]["avg_similarity"] == 87.0
        assert s["reps"][0]["similarity"] == 93
        wl2 = WorkoutLog(path)
        wl2.add_rep(RepEvent(1, 3.0, 2.0, 1.0, 85.0, True, [], 90))
        s2 = wl2.finish("squat", 20.0)
        assert s2["summary"]["avg_similarity"] is None       # no reference used
    print("OK (avg_similarity aggregated; None without reference)")

    print("17) ML feature windows:", end=" ")
    rng = np.random.default_rng(1)
    fr = synth_frames("squat", rng)
    assert len(fr) == 60 and set(fr[0]) == set(FEAT_KEYS)
    x = window_features(fr)
    assert x.shape == (NDIM,) and np.isfinite(x).all()
    sq = window_features(synth_frames("squat", np.random.default_rng(2)))
    pu = window_features(synth_frames("pushup", np.random.default_rng(2)))
    assert abs(sq[FEAT_KEYS.index("knee")] - pu[FEAT_KEYS.index("knee")]) > 20
    print(f"OK ({NDIM}-dim, classes separable)")

    print("18) classifier training:", end=" ")
    with tempfile.TemporaryDirectory() as td:
        mp_ = os.path.join(td, "clf.npz")
        buf = io.StringIO()
        with redirect_stdout(buf):
            acc = train_classifier(mp_, samples_per_class=40, epochs=200,
                                   eval_file=None)
        assert acc >= 0.9, f"val accuracy only {acc:.1%}"
        m = TinyMLP.load(mp_)
        X, y, _ = build_dataset(samples_per_class=10, seed=7)
        assert (m.predict_proba(X).argmax(1) == y).mean() >= 0.9
    print(f"OK (val accuracy {acc:.1%}, save/load roundtrip)")

    print("19) ML auto-detection:", end=" ")
    with tempfile.TemporaryDirectory() as td:
        mp_ = os.path.join(td, "clf.npz")
        with redirect_stdout(io.StringIO()):
            train_classifier(mp_, samples_per_class=40, epochs=200,
                             eval_file=None)
        model = TinyMLP.load(mp_)
        rng = np.random.default_rng(3)
        for expected in ("squat", "pushup", "curl", "shoulder_press"):
            det = MLDetector(model)
            frames = synth_frames(expected, rng, seconds=6.0)
            got = None
            for i, f in enumerate(frames):
                got = det.update(f, i / 30.0) or got
            assert got == expected, f"{expected} misread as {got}"
    print("OK (4 movements classified by the MLP)")

    print("20) LLM app-control actions:", end=" ")
    cfg = {"switch_to": None, "rep_goal": None, "rest_until": 0.0,
           "tempo_ecc_target": None, "cues_on": True}
    ack = apply_chat_action({"do": "set_exercise", "exercise": "Squat"}, cfg)
    assert "squat" in ack and cfg["switch_to"] == "squat"
    assert apply_chat_action({"do": "set_exercise", "exercise": "auto"}, cfg)
    assert cfg["switch_to"] == "auto"
    assert "don't know" in apply_chat_action(
        {"do": "set_exercise", "exercise": "yoga"}, cfg)
    assert cfg["switch_to"] == "auto"           # invalid name doesn't switch
    assert apply_chat_action({"do": "set_rep_goal", "reps": 12}, cfg)
    assert cfg["rep_goal"] == 12
    assert apply_chat_action({"do": "set_rep_goal", "reps": 0}, cfg) == ""
    assert cfg["rep_goal"] == 12                # out-of-range rejected
    t_now = time.time()
    assert apply_chat_action({"do": "rest_timer", "seconds": 60}, cfg)
    assert 55 <= cfg["rest_until"] - t_now <= 61
    assert apply_chat_action({"do": "set_tempo", "eccentric_s": 3}, cfg)
    assert cfg["tempo_ecc_target"] == 3
    assert "muted" in apply_chat_action({"do": "cues", "enabled": False}, cfg)
    assert cfg["cues_on"] is False
    assert apply_chat_action({"do": "run_shell", "cmd": "rm -rf"}, cfg) == ""
    assert apply_chat_action({"do": "set_rep_goal", "reps": "ten"}, cfg) == ""
    print("ok")

    print("21) guided workout programs:", end=" ")
    p = WorkoutProgram.parse(
        "Squats 2x5 rest 90, push-ups 2 x 15 rest 45, plank 1x40s rest 30")
    assert [b["exercise"] for b in p.blocks] == ["squat", "pushup", "plank"]
    assert p.blocks[0] == {"exercise": "squat", "sets": 2, "rest_s": 90,
                           "reps": 5}
    assert p.blocks[2]["hold_s"] == 40          # 's' suffix = timed hold
    assert WorkoutProgram.parse("plank 2x40").blocks[0]["hold_s"] == 40
    assert WorkoutProgram.parse("curl 2x12").blocks[0]["rest_s"] == 60
    assert WorkoutProgram.parse(
        "bench press 3x8 then pull-ups 2x6").blocks[1]["exercise"] == "pullup"
    for bad, why in (("", "empty"), ("yoga 3x10", "unknown exercise"),
                     ("squat 0x10", "sets"), ("squat 3x200", "reps"),
                     ("squat ten by ten", "can't read")):
        try:
            WorkoutProgram.parse(bad)
            raise AssertionError(f"accepted bad plan: {bad!r}")
        except ValueError as e:
            assert why in str(e), (bad, str(e))
    # advance: squat set 1 -> set 2 -> pushup block -> ... -> done
    msg, rest, what = p.on_set_done()
    assert what == "same" and rest == 90 and "set 2" in msg.lower()
    assert p.describe() == "block 1/3 squat set 2/2 (5 reps)"
    msg, rest, what = p.on_set_done()
    assert what == "next" and rest == 90 and "pushup" in msg.replace(" ", "")
    assert p.current["exercise"] == "pushup" and p.si == 1
    p.on_set_done(); p.on_set_done()             # pushup sets 1+2
    assert p.current["exercise"] == "plank"
    assert p.status()["target"] == "40 second hold"
    msg, rest, what = p.on_set_done()
    assert what == "done" and rest == 0 and "complete" in msg
    assert p.current is None and p.describe() is None
    ack = apply_chat_action(
        {"do": "start_program", "plan": "squat 2x5 rest 30"}, cfg)
    assert "squat 2x5" in ack and isinstance(cfg["program_new"],
                                             WorkoutProgram)
    assert "couldn't read" in apply_chat_action(
        {"do": "start_program", "plan": "dance 9x9"}, cfg)
    assert "stopped" in apply_chat_action({"do": "stop_program"}, cfg)
    assert cfg["program_stop"] is True
    print("ok")

    print("22) classifier manifest:", end=" ")
    with tempfile.TemporaryDirectory() as td:
        mp_ = os.path.join(td, "clf.npz")
        with redirect_stdout(io.StringIO()):
            train_classifier(mp_, samples_per_class=40, epochs=200,
                             eval_file=None)
        m = TinyMLP.load(mp_)
        man = m.manifest
        assert man["schema_version"] == MANIFEST_SCHEMA
        assert re.fullmatch(r"\d{8}\.\d{6}\.\d{3}\+\S+", man["model_version"])
        assert man["classes"] == list(ML_CLASSES)
        assert 0.0 <= man["eval"]["overall"] <= 1.0 and man["eval"]["per_class"]
        assert os.path.exists(manifest_path(mp_))     # readable sidecar
        with open(manifest_path(mp_), encoding="utf-8") as fh:
            assert json.load(fh)["model_version"] == man["model_version"]
        # legacy bare .npz (pre-manifest) still loads
        legacy = os.path.join(td, "legacy.npz")
        np.savez(legacy, W1=m.W1, b1=m.b1, W2=m.W2, b2=m.b2,
                 mu=m.mu, sd=m.sd, classes=np.array(m.classes))
        assert TinyMLP.load(legacy).manifest["model_version"] == "unknown"
    print("OK (embedded + sidecar, legacy load)")

    print("23) promotion gate:", end=" ")
    with tempfile.TemporaryDirectory() as td:
        mp_ = os.path.join(td, "clf.npz")
        # no champion yet: first train promotes (absolute bar only)
        with redirect_stdout(io.StringIO()):
            rc = promote_classifier(mp_, samples_per_class=40, epochs=200,
                                    eval_file=None)
        assert rc == 0 and os.path.exists(mp_)
        champ_version = TinyMLP.load(mp_).manifest["model_version"]
        # sabotage the champion so any honest challenger beats it, then check
        # a good challenger passes the no-regression comparison and promotes
        with redirect_stdout(io.StringIO()):
            rc = promote_classifier(mp_, samples_per_class=40, epochs=200,
                                    seed=1, eval_file=None)
        assert rc == 0
        assert TinyMLP.load(mp_).manifest["model_version"] != champ_version
        # an untrained challenger must be REFUSED and the champion kept:
        # simulate by gating with a broken training config (0 epochs)
        before = TinyMLP.load(mp_).manifest["model_version"]
        with redirect_stdout(io.StringIO()):
            rc = promote_classifier(mp_, samples_per_class=40, epochs=0,
                                    seed=2, eval_file=None)
        assert rc == 1, "gate accepted an untrained challenger"
        assert TinyMLP.load(mp_).manifest["model_version"] == before
        assert os.path.exists(candidate_path(mp_))    # kept for inspection
    print("OK (bootstrap, promote, refusal keeps champion)")

    print("24) real eval set:", end=" ")
    with tempfile.TemporaryDirectory() as td:
        # fabricate a --collect file: 10 labeled windows for two classes
        rng = np.random.default_rng(11)
        col = os.path.join(td, "session.windows.jsonl")
        with open(col, "w", encoding="utf-8") as fh:
            for i in range(10):
                ex = ("squat", "pushup")[i % 2]
                x = [float(v) for v in window_features(synth_frames(ex, rng))]
                fh.write(json.dumps({"label": ex, "x": x}) + "\n")
        ev = os.path.join(td, "eval_windows.jsonl")

        # export: only reserved rows (positions 0,5) leave; rerun is a no-op
        with redirect_stdout(io.StringIO()):
            n = export_eval_windows(col, ev)
            assert n == 2 and export_eval_windows(col, ev) == 0
        reserved_keys = {_row_key(x)
                         for _, x in _split_collected(_read_collected(col))[1]}
        assert {_row_key(x) for _, x in _read_collected(ev)} <= reserved_keys

        # harness counts committed rows once even when the same rows also
        # arrive via the --collect reserved slice, and reports real_overall
        with redirect_stdout(io.StringIO()):
            mp_ = os.path.join(td, "clf.npz")
            train_classifier(mp_, samples_per_class=40, epochs=200,
                             eval_file=None)
        m = TinyMLP.load(mp_)
        r = evaluate_classifier(m, collected=col, samples_per_class=5,
                                eval_file=ev)
        assert r["n_real"] == 2 and r["real_overall"] is not None
        assert r["n_windows"] == 5 * len(ML_CLASSES) + 2
        r2 = evaluate_classifier(m, samples_per_class=5, eval_file=ev)
        assert r2["n_real"] == 2                     # committed set alone
        assert evaluate_classifier(m, samples_per_class=5,
                                   eval_file=None)["real_overall"] is None

        # the committed eval set must never train
        try:
            build_dataset(collected=EVAL_FILE)
            raise AssertionError("build_dataset accepted the eval set")
        except ValueError:
            pass
    print("OK (export from reserved slice, dedup, never trains)")

    print("25) E2E golden session (full run() via test seams):", end=" ")
    global _TEST_CAP_FACTORY, _TEST_POSE_STREAM
    try:
        import cv2  # noqa: F401 — only to decide skippability honestly
        have_cv2 = True
    except ImportError:
        have_cv2 = False

    N_FRAMES, FPS = 300, 30              # 10 s of video time, 3 s cadence

    class FakeCap:
        """VideoCapture-like: N black frames, then end-of-stream."""
        def __init__(self):
            self.i = 0
        def isOpened(self):
            return True
        def read(self):
            if self.i >= N_FRAMES:
                return False, None
            self.i += 1
            return True, np.zeros((240, 320, 3), dtype=np.uint8)
        def get(self, _prop):
            return float(FPS)
        def release(self):
            pass

    def squat_skeleton(t: float) -> np.ndarray:
        """33-landmark frame of a squatting figure; knee x-offset bends
        the knees 180° -> ~80° on a 3 s cosine cadence."""
        phase = (1 - math.cos(2 * math.pi * t / 3.0)) / 2
        off = 0.24 * phase
        pts = np.zeros((33, 4), dtype=np.float32)
        def put(i, x, y):
            pts[i] = (x, y, 0.0, 1.0)
        put(NOSE, 0.50, 0.10)
        put(L_EAR, 0.48, 0.10); put(R_EAR, 0.52, 0.10)
        put(L_SHO, 0.45, 0.25); put(R_SHO, 0.55, 0.25)
        put(L_ELB, 0.42, 0.37); put(R_ELB, 0.58, 0.37)
        put(L_WRI, 0.41, 0.48); put(R_WRI, 0.59, 0.48)
        put(L_HIP, 0.46, 0.50); put(R_HIP, 0.54, 0.50)
        put(L_KNE, 0.46 - off, 0.70); put(R_KNE, 0.54 + off, 0.70)
        put(L_ANK, 0.46, 0.90); put(R_ANK, 0.54, 0.90)
        return pts

    if not have_cv2:
        # the seams bypass cv2 entirely, so this still runs — cv2 presence
        # only changes which import path run() takes
        pass
    with tempfile.TemporaryDirectory() as td:
        e2e_log = os.path.join(td, "e2e_log.json")
        _TEST_CAP_FACTORY = FakeCap
        _TEST_POSE_STREAM = squat_skeleton
        try:
            with redirect_stdout(io.StringIO()) as buf:
                run("squat", video="e2e-synthetic", use_voice=False,
                    log_path=e2e_log, headless=True, detector_kind="rules")
        finally:
            _TEST_CAP_FACTORY = _TEST_POSE_STREAM = None
        with open(e2e_log, encoding="utf-8") as fh:
            sessions = json.load(fh)
        assert len(sessions) == 1
        summ = sessions[0]["summary"]
        assert summ["reps"] == 3, (summ, buf.getvalue()[-500:])
        assert summ["avg_score"] is not None
        assert sessions[0]["exercise"] == "squat"
        for r in sessions[0]["reps"]:        # deep + sane tempo split
            assert r["min_angle"] < 100 and r["eccentric_s"] > 0
    print(f"OK (3 reps end-to-end{'' if have_cv2 else ', cv2-free seams'})")

    print("26) portable model export (JSON roundtrip, pure forward):", end=" ")
    with tempfile.TemporaryDirectory() as td:
        mp_ = os.path.join(td, "clf.npz")
        with redirect_stdout(io.StringIO()):
            train_classifier(mp_, samples_per_class=40, epochs=200,
                             eval_file=None)
        m = TinyMLP.load(mp_)
        jp = os.path.join(td, "clf.json")
        with redirect_stdout(io.StringIO()):
            export_model_json(m, jp)
        with open(jp, encoding="utf-8") as fh:
            d = json.load(fh)
        assert d["schema"] == 1 and d["classes"] == list(ML_CLASSES)
        assert d["feat_keys"] == list(FEAT_KEYS)
        assert d["manifest"]["model_version"] == m.manifest["model_version"]
        assert len(d["W1"]) == NDIM and len(d["W1"][0]) == len(d["b1"])

        def pure_forward(model: dict, x: list[float]) -> list[float]:
            """Reference implementation for the Swift/Kotlin ports — no
            numpy, exactly the math the mobile engines must reproduce."""
            xn = [(xi - mu) / sd for xi, mu, sd in
                  zip(x, model["mu"], model["sd"])]
            h = [max(0.0, sum(xi * wij for xi, wij in zip(xn, col)) + b)
                 for col, b in zip(zip(*model["W1"]), model["b1"])]
            z = [sum(hi * wij for hi, wij in zip(h, col)) + b
                 for col, b in zip(zip(*model["W2"]), model["b2"])]
            zmax = max(z)
            e = [math.exp(v - zmax) for v in z]
            tot = sum(e)
            return [v / tot for v in e]

        rng = np.random.default_rng(6)
        for ex in ("squat", "pushup", "curl", "plank"):
            x = window_features(synth_frames(ex, rng))
            p_np = m.predict_proba(x)[0]
            p_py = pure_forward(d, [float(v) for v in x])
            assert max(abs(a - b) for a, b in zip(p_np, p_py)) < 1e-9, ex
            assert abs(sum(p_py) - 1.0) < 1e-9
    print("OK (numpy and pure-python forward agree to 1e-9)")

    print("27) --camera selects the capture device run() opens:", end=" ")
    import coach_devices
    assert coach_devices.parse_camera("1") == 1
    assert coach_devices.parse_camera("/dev/video3") == "/dev/video3"
    if have_cv2:
        import unittest.mock as mock

        import cv2
        opened_with = []

        class _Closed:
            def isOpened(self): return False
        with mock.patch.object(cv2, "VideoCapture",
                               side_effect=lambda src: (opened_with.append(src),
                                                        _Closed())[1]):
            with tempfile.TemporaryDirectory() as td:
                with redirect_stdout(io.StringIO()):
                    for cam in (2, "/dev/video3", "rtsp://cam/live"):
                        try:
                            run("squat", None, False,
                                os.path.join(td, "log.json"), headless=True,
                                camera=cam)
                            raise AssertionError("run() opened a closed cap")
                        except SystemExit as e:
                            msg = str(e)
                            assert coach_devices.describe_camera(cam) in msg, msg
                            assert "--list-devices" in msg, msg
        assert opened_with == [2, "/dev/video3", "rtsp://cam/live"], opened_with
        # --video still wins over --camera
        opened_with.clear()
        with mock.patch.object(cv2, "VideoCapture",
                               side_effect=lambda src: (opened_with.append(src),
                                                        _Closed())[1]):
            with redirect_stdout(io.StringIO()):
                try:
                    run("squat", "clip.mp4", False, "unused.json",
                        headless=True, camera=5)
                except SystemExit:
                    pass
        assert opened_with == ["clip.mp4"], opened_with
    print(f"OK ({'cv2 capture patched' if have_cv2 else 'parse only'})")

    print("28) load -> volume/e1RM, and PRs against the log:", end=" ")
    reps = [{"load_kg": 60.0}] * 5 + [{"load_kg": 65.0}] * 2
    assert estimated_1rm(reps) == 70.0, estimated_1rm(reps)      # 60×(1+5/30)
    assert estimated_1rm([{"load_kg": None}]) is None
    with tempfile.TemporaryDirectory() as td:
        lp = os.path.join(td, "log.json")
        assert personal_bests(lp, "squat")["sessions"] == 0
        first = {"summary": {"reps": 8, "e1rm_kg": 70.0}, "plank": None}
        assert session_prs(first, personal_bests(lp, "squat")) == []   # no history
        with open(lp, "w", encoding="utf-8") as fh:
            json.dump([{"exercise": "squat", "summary": {"reps": 8, "e1rm_kg": 70.0}},
                       {"exercise": "plank", "plank": {"total_hold_s": 40.0},
                        "summary": {"reps": 0}}], fh)
        b = personal_bests(lp, "squat")
        assert b["reps"] == 8 and b["e1rm_kg"] == 70.0 and b["sessions"] == 1
        assert session_prs({"summary": {"reps": 9, "e1rm_kg": 66.0}, "plank": None}, b) \
            == ["most reps in a session: 9"]
        assert session_prs({"summary": {"reps": 8, "e1rm_kg": 72.5}, "plank": None}, b) \
            == ["estimated 1RM: 72.5 kg"]
        assert session_prs({"summary": {"reps": 0}, "plank": {"total_hold_s": 41.0}},
                           personal_bests(lp, "plank")) == ["longest hold: 41 s"]
        cfg = {"load_kg": None}
        assert apply_chat_action({"do": "set_load", "kg": 60}, cfg).startswith("Logging 60")
        assert cfg["load_kg"] == 60.0
        assert "bodyweight" in apply_chat_action({"do": "set_load", "kg": 0}, cfg)
        assert cfg["load_kg"] is None
        assert apply_chat_action({"do": "set_load", "kg": 9999}, cfg) == ""
        # end to end: the synthetic squatter with 60 kg logs volume + e1RM
        _TEST_CAP_FACTORY, _TEST_POSE_STREAM = FakeCap, squat_skeleton
        try:
            with redirect_stdout(io.StringIO()):
                run("squat", video="e2e", use_voice=False, log_path=lp,
                    headless=True, detector_kind="rules", load_kg=60.0)
        finally:
            _TEST_CAP_FACTORY = _TEST_POSE_STREAM = None
        with open(lp, encoding="utf-8") as fh:
            sm = json.load(fh)[-1]["summary"]
        assert sm["reps"] == 3 and sm["volume_kg"] == 180.0 and sm["e1rm_kg"] == 66.0, sm
        assert "prs" not in sm                                   # 3 < 8 reps, 66 < 70
    print("OK")

    print("\nAll selftests passed.")


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description="AI Gym Coach prototype v3")
    ap.add_argument("--exercise", choices=sorted(SPECS) + ["auto"], default="squat",
                    help="exercise to coach, or 'auto' to detect from movement")
    ap.add_argument("--video", help="video file instead of webcam")
    ap.add_argument("--camera", metavar="INDEX|PATH|URL",
                    default=os.environ.get("COACH_CAMERA", "0"),
                    help="which camera: index (0, 1, …), device path "
                         "(/dev/video2) or stream URL (rtsp://…); "
                         "see --list-devices (default 0, env COACH_CAMERA)")
    ap.add_argument("--mic", metavar="INDEX|NAME",
                    default=os.environ.get("COACH_MIC", ""),
                    help="microphone for --coach voice input: sounddevice "
                         "index or a part of its name (default: OS default, "
                         "env COACH_MIC)")
    ap.add_argument("--list-devices", action="store_true",
                    help="show cameras, microphones and speakers this "
                         "machine has, then exit")
    ap.add_argument("--no-voice", action="store_true", help="disable TTS voice")
    ap.add_argument("--load", type=float, metavar="KG",
                    help="external load per rep (bar + plates, dumbbells…) "
                         "for volume and estimated-1RM tracking; the coach "
                         "can also set it (\"I'm using 60 kilos\")")
    ap.add_argument("--no-mirror", action="store_true",
                    help="don't mirror the webcam image (default: mirrored "
                         "like a gym mirror; 'm' in the window toggles)")
    ap.add_argument("--headless", action="store_true",
                    help="no GUI window (Docker/servers); requires --video "
                         "or Ctrl+C to stop a webcam session")
    ap.add_argument("--output", help="write annotated video to this file (mp4)")
    ap.add_argument("--log-file", default=DEFAULT_LOG,
                    help=f"workout log path (default {DEFAULT_LOG})")
    ap.add_argument("--stats", action="store_true",
                    help="print progress dashboard from the workout log and exit")
    ap.add_argument("--selftest", action="store_true", help="run without camera")
    ap.add_argument("--coach", action="store_true",
                    help="conversational LLM coach: hands-free mic (just "
                         "speak), typed questions, or 'c' to interrupt "
                         "(see docs/COACH.md)")
    ap.add_argument("--record-reference", action="store_true",
                    help="save this set's best rep as the golden reference; "
                         "future sessions score every rep against it (DTW)")
    ap.add_argument("--reference-file", default=REFERENCE_FILE,
                    help=f"reference reps file (default {REFERENCE_FILE})")
    ap.add_argument("--train-classifier", action="store_true",
                    help="train a challenger classifier on synthetic motion "
                         "data (+ any --collect recordings) and promote it "
                         "through the champion/challenger gate — an existing "
                         "model is only replaced if the challenger clears the "
                         "quality bar and does not regress (exit 0 promoted, "
                         "1 refused, 2 error)")
    ap.add_argument("--no-gate", action="store_true",
                    help="with --train-classifier: skip the promotion gate "
                         "and overwrite the model unconditionally (old "
                         "behaviour; the manifest is still written)")
    ap.add_argument("--detector", choices=("auto", "rules", "ml"),
                    default="auto",
                    help="auto-detect backend: ml = trained classifier, "
                         "rules = heuristics, auto = ml when weights exist")
    ap.add_argument("--model-file", default=MODEL_FILE,
                    help=f"classifier weights file (default {MODEL_FILE})")
    ap.add_argument("--export-model", metavar="FILE.json",
                    help="write the trained classifier (--model-file) as "
                         "portable JSON for the iOS/Android engines and exit")
    ap.add_argument("--collect", metavar="JSONL",
                    help="with --exercise: append labeled feature windows "
                         "from this session; with --train-classifier: also "
                         "train on that file (recording protocol: "
                         "docs/DATA_COLLECTION.md)")
    ap.add_argument("--collect-report", action="store_true",
                    help="print per-class real-window counts for the "
                         "--collect file and the committed eval set, and exit")
    ap.add_argument("--export-eval", action="store_true",
                    help="append a balanced, deduped sample of the RESERVED "
                         "slice of --collect to the committed eval set "
                         f"({EVAL_FILE}) and exit; the harness then judges "
                         "on real movement everywhere, including CI")
    ap.add_argument("--eval-per-class", type=int, default=10, metavar="N",
                    help="with --export-eval: max new windows per class "
                         "(default 10)")
    ap.add_argument("--program", metavar="PLAN",
                    help="run a guided workout, e.g. \"squat 3x10 rest 90, "
                         "pushup 2x15 rest 45, plank 2x40s\" — the app "
                         "counts sets, rests and switches exercises for you "
                         "(the LLM coach can also start one: 'make me a "
                         "leg workout')")
    args = ap.parse_args()
    if args.collect and not args.collect_report and \
            os.path.abspath(args.collect) == os.path.abspath(EVAL_FILE):
        sys.exit(f"--collect must not point at {EVAL_FILE} — the committed "
                 "eval set judges models; it never trains and never takes "
                 "raw session windows (use --export-eval to feed it)")
    if args.selftest:
        selftest()
    elif args.list_devices:
        import coach_devices
        coach_devices.print_report()
    elif args.stats:
        print_stats(args.log_file)
    elif args.collect_report:
        collect_report(args.collect)
    elif args.export_model:
        if not os.path.exists(args.model_file):
            sys.exit(f"no trained model at {args.model_file} — run "
                     "--train-classifier first")
        export_model_json(TinyMLP.load(args.model_file), args.export_model)
    elif args.export_eval:
        if not args.collect:
            sys.exit("--export-eval needs --collect <file> as the source")
        export_eval_windows(args.collect, per_class=args.eval_per_class)
    elif args.train_classifier:
        if args.no_gate:
            train_classifier(args.model_file, collected=args.collect)
        else:
            sys.exit(promote_classifier(args.model_file,
                                        collected=args.collect))
    else:
        if args.program:
            try:
                WorkoutProgram.parse(args.program)
            except ValueError as e:
                sys.exit(f"--program: {e}")
        import coach_devices
        try:
            camera = coach_devices.parse_camera(args.camera)
        except ValueError as e:
            sys.exit(f"--camera: {e}")
        if args.mic:
            if not args.coach:
                print("(--mic only matters with --coach — ignored)")
            else:
                import coach_chat
                try:
                    coach_chat.set_mic(args.mic)
                except ValueError as e:
                    sys.exit(f"--mic: {e}")
        run(args.exercise, args.video, not args.no_voice, args.log_file,
            headless=args.headless, output=args.output, coach=args.coach,
            record_reference=args.record_reference,
            reference_file=args.reference_file, detector_kind=args.detector,
            model_file=args.model_file, collect=args.collect,
            program=args.program, camera=camera,
            mirror=not args.no_mirror, load_kg=args.load)