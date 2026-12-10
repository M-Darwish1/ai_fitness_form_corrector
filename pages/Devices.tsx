import { useCallback, useEffect, useRef, useState } from "react";
import {
  Bluetooth,
  Camera,
  HeartPulse,
  Mic,
  Play,
  RefreshCw,
  ShieldCheck,
  Square,
  Volume2,
} from "lucide-react";
import { PageHeader, SectionCard, Chip, ErrorPanel } from "../components/ui";
import { useBluetoothHr } from "../context/BluetoothHrContext";
import { useCopy } from "../lib/useCopy";
import { useDevices } from "../api/hooks";
import type { DeviceInfo } from "../lib/types";

const COPY = {
  en: {
    eyebrow: "Hardware checks before you train",
    title: "Devices",
    subtitle:
      "The server probes physical devices so you can confirm what the coach will see. Camera preview and microphone level are processed in this browser only.",
    serverProbes: "Server probes",
    cameras: "Cameras",
    microphones: "Microphones",
    speakers: "Speakers",
    index: "#",
    name: "Name",
    path: "Path",
    status: "Status",
    opened: "Opened",
    size: "Size",
    fps: "FPS",
    noDevice: "None detected",
    preview: "Camera preview",
    previewBody: "Pick a camera and check framing. Frames never leave this browser.",
    selectCamera: "Camera",
    allCameras: "Default camera",
    startPreview: "Start preview",
    stopPreview: "Stop",
    previewing: "Previewing",
    noMedia: "This browser does not expose media devices.",
    micLevel: "Microphone level",
    micBody: "Use a headset or stand close enough that the meter moves on each counted rep.",
    startMic: "Start meter",
    stopMic: "Stop",
    micOff: "Microphone off",
    tooQuiet: "Quiet — move closer or raise input gain.",
    goodLevel: "Good level for voice cues.",
    tooLoud: "Clipping — lower input gain.",
    speaker: "Speaker test",
    speakerBody: "Play a short tone to confirm cue audio routes to the right output.",
    playTone: "Play tone",
    toneOn: "Playing…",
    hr: "Heart-rate strap",
    hrBody:
      "Connects to Bluetooth LE heart-rate monitors over the standard Heart Rate service. Requires Chrome or Edge on localhost or HTTPS.",
    connect: "Connect strap",
    connecting: "Connecting…",
    disconnect: "Disconnect",
    connectedTo: "Connected to",
    notSupported: "Web Bluetooth is unavailable in this browser.",
    bpm: "bpm",
    waitSample: "Waiting for the first sample…",
    zones: "Zones",
    maxHr: "Max HR",
    restingHr: "Resting HR",
    recoveryRest: "Extend rest until HR recovers",
    zoneNames: ["Recovery", "Easy", "Aerobic", "Threshold", "Max"],
    recovery: "Recovery",
    privacy: "Privacy",
    privacyBody:
      "Camera and microphone streams stay on this device. Only finished set summaries are sent to the server when you save a session.",
    probeNote:
      "Server device names come from the host machine. If you run the app in a container, they may differ from what the browser sees.",
    refresh: "Refresh probes",
    backend: "Backend probe",
    browser: "Browser",
  },
  ar: {
    eyebrow: "فحص الأجهزة قبل التدريب",
    title: "الأجهزة",
    subtitle:
      "يفحص الخادم الأجهزة الفعلية لتتأكد مما يراه المدرب. معاينة الكاميرا ومستوى الميكروفون تُعالَج داخل هذا المتصفح فقط.",
    serverProbes: "فحص الخادم",
    cameras: "الكاميرات",
    microphones: "الميكروفونات",
    speakers: "مكبرات الصوت",
    index: "#",
    name: "الاسم",
    path: "المسار",
    status: "الحالة",
    opened: "مفتوح",
    size: "الحجم",
    fps: "إطار/ث",
    noDevice: "لا يوجد جهاز",
    preview: "معاينة الكاميرا",
    previewBody: "اختر كاميرا وتأكد من التأطير. الإطارات لا تغادر هذا المتصفح.",
    selectCamera: "الكاميرا",
    allCameras: "الكاميرا الافتراضية",
    startPreview: "بدء المعاينة",
    stopPreview: "إيقاف",
    previewing: "المعاينة شغالة",
    noMedia: "هذا المتصفح لا يتيح أجهزة الوسائط.",
    micLevel: "مستوى الميكروفون",
    micBody: "استخدم هيدست أو اقترب بما يكفي لتحريك المؤشر مع كل عدّة.",
    startMic: "بدء المؤشر",
    stopMic: "إيقاف",
    micOff: "الميكروفون متوقف",
    tooQuiet: "هادئ — اقترب أو ارفع حساسية الإدخال.",
    goodLevel: "مستوى مناسب للإرشادات الصوتية.",
    tooLoud: "تشبّع — اخفض حساسية الإدخال.",
    speaker: "اختبار السماعة",
    speakerBody: "شغّل نغمة قصيرة للتأكد من وصول الصوت للمخرج الصحيح.",
    playTone: "تشغيل النغمة",
    toneOn: "يشتغل…",
    hr: "حزام النبض",
    hrBody:
      "يتصل بأحزمة النبض Bluetooth LE عبر خدمة معدل النبض القياسية. يحتاج Chrome أو Edge على localhost أو HTTPS.",
    connect: "توصيل الحزام",
    connecting: "جارٍ التوصيل…",
    disconnect: "قطع الاتصال",
    connectedTo: "متصل بـ",
    notSupported: "Web Bluetooth غير متاح في هذا المتصفح.",
    bpm: "نبضة/د",
    waitSample: "بانتظار أول قراءة…",
    zones: "المناطق",
    maxHr: "أقصى نبض",
    restingHr: "نبض الراحة",
    recoveryRest: "إطالة الراحة حتى يعود النبض",
    zoneNames: ["استشفاء", "سهل", "هوائي", "عتبة", "أقصى"],
    recovery: "استشفاء",
    privacy: "الخصوصية",
    privacyBody:
      "تدفقات الكاميرا والميكروفون تبقى على هذا الجهاز. تُرسَل ملخصات المجموعات المنتهية فقط إلى الخادم عند حفظ الجلسة.",
    probeNote:
      "أسماء أجهزة الخادم تأتي من الجهاز المضيف. إن شغّلت التطبيق داخل حاوية فقد تختلف عما يراه المتصفح.",
    refresh: "تحديث الفحص",
    backend: "فحص الخادم",
    browser: "المتصفح",
  },
};

function DeviceTable({ rows, c }: { rows: DeviceInfo[]; c: (typeof COPY)[keyof typeof COPY] }) {
  if (!rows.length) {
    return <p className="text-xs text-[var(--text-muted)]">{c.noDevice}</p>;
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs">
        <thead>
          <tr className="text-[var(--text-dim)]">
            <th className="text-start font-medium py-1.5 pe-3">{c.index}</th>
            <th className="text-start font-medium py-1.5 pe-3">{c.name}</th>
            <th className="text-start font-medium py-1.5 pe-3">{c.path}</th>
            <th className="text-start font-medium py-1.5 pe-3">{c.size}</th>
            <th className="text-end font-medium py-1.5 pe-3">{c.fps}</th>
            <th className="text-end font-medium py-1.5">{c.status}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((d) => (
            <tr key={`${d.index}-${d.path}`} className="border-t border-[var(--glass-border)]">
              <td className="py-1.5 pe-3 font-mono-num">{d.index}</td>
              <td className="py-1.5 pe-3">{d.name || "—"}</td>
              <td className="py-1.5 pe-3 font-mono text-[10px] break-all max-w-[220px]">{d.path || "—"}</td>
              <td className="py-1.5 pe-3 font-mono-num">{d.width && d.height ? `${d.width}×${d.height}` : "—"}</td>
              <td className="py-1.5 pe-3 text-end font-mono-num">{d.fps || "—"}</td>
              <td className="py-1.5 text-end">
                {d.opened === null || d.opened === undefined ? (
                  <span className="text-[var(--text-dim)]">—</span>
                ) : (
                  <Chip tone={d.opened ? "good" : "bad"}>{d.opened ? c.opened : "×"}</Chip>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function Devices() {
  const c = useCopy(COPY.en, COPY.ar);
  const devices = useDevices();
  const hr = useBluetoothHr();

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const camStreamRef = useRef<MediaStream | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);

  const [browserCams, setBrowserCams] = useState<MediaDeviceInfo[]>([]);
  const [camId, setCamId] = useState("");
  const [previewing, setPreviewing] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const [micOn, setMicOn] = useState(false);
  const [level, setLevel] = useState(0);
  const [micError, setMicError] = useState<string | null>(null);

  const [toneOn, setToneOn] = useState(false);

  const stopPreview = useCallback(() => {
    camStreamRef.current?.getTracks().forEach((t) => t.stop());
    camStreamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setPreviewing(false);
  }, []);

  const stopMic = useCallback(() => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    micStreamRef.current?.getTracks().forEach((t) => t.stop());
    micStreamRef.current = null;
    void audioCtxRef.current?.close().catch(() => undefined);
    audioCtxRef.current = null;
    setMicOn(false);
    setLevel(0);
  }, []);

  useEffect(() => {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.enumerateDevices) return;
    let alive = true;
    void navigator.mediaDevices
      .enumerateDevices()
      .then((list) => {
        if (alive) setBrowserCams(list.filter((d) => d.kind === "videoinput"));
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    return () => {
      camStreamRef.current?.getTracks().forEach((t) => t.stop());
      micStreamRef.current?.getTracks().forEach((t) => t.stop());
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      void audioCtxRef.current?.close().catch(() => undefined);
    };
  }, []);

  const startPreview = async () => {
    setPreviewError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setPreviewError(c.noMedia);
      return;
    }
    try {
      stopPreview();
      const stream = await navigator.mediaDevices.getUserMedia({
        video: camId ? { deviceId: { exact: camId } } : true,
        audio: false,
      });
      camStreamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => undefined);
      }
      setPreviewing(true);
      try {
        const list = await navigator.mediaDevices.enumerateDevices();
        setBrowserCams(list.filter((d) => d.kind === "videoinput"));
      } catch {
        // labels may stay missing
      }
    } catch (err) {
      setPreviewError(err instanceof Error ? err.message : String(err));
    }
  };

  const startMic = async () => {
    setMicError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setMicError(c.noMedia);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      micStreamRef.current = stream;
      const Ctor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) throw new Error("Web Audio is unavailable in this browser.");
      const ctx = new Ctor();
      await ctx.resume().catch(() => undefined);
      audioCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      source.connect(analyser);
      const buf = new Uint8Array(analyser.fftSize);
      const tick = () => {
        analyser.getByteTimeDomainData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i++) {
          const v = (buf[i] - 128) / 128;
          sum += v * v;
        }
        setLevel(Math.min(1, Math.sqrt(sum / buf.length) * 3.2));
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
      setMicOn(true);
    } catch (err) {
      setMicError(err instanceof Error ? err.message : String(err));
    }
  };

  const playTone = async () => {
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    const ctx = new Ctor();
    await ctx.resume().catch(() => undefined);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = 660;
    gain.gain.value = 0.07;
    osc.connect(gain).connect(ctx.destination);
    setToneOn(true);
    osc.onended = () => {
      setToneOn(false);
      void ctx.close().catch(() => undefined);
    };
    osc.start();
    osc.stop(ctx.currentTime + 0.45);
  };

  const levelTone = level < 0.06 ? "warn" : level > 0.9 ? "bad" : "good";
  const levelText = level < 0.06 ? c.tooQuiet : level > 0.9 ? c.tooLoud : c.goodLevel;

  return (
    <div className="max-w-[1200px] mx-auto px-4 md:px-6 py-6">
      <PageHeader eyebrow={c.eyebrow} title={c.title} subtitle={c.subtitle} />

      <div className="grid lg:grid-cols-[minmax(0,1fr)_360px] gap-4 items-start">
        <div className="space-y-4">
          <SectionCard
            title={c.serverProbes}
            subtitle={c.probeNote}
            actions={
              <button type="button" className="glass-btn px-3 py-1.5 text-xs inline-flex items-center gap-1.5" onClick={() => void devices.refetch()}>
                <RefreshCw className={`w-3.5 h-3.5 ${devices.isFetching ? "animate-spin" : ""}`} strokeWidth={1.75} />
                {c.refresh}
              </button>
            }
          >
            {devices.isError ? (
              <ErrorPanel message={String(devices.error)} onRetry={() => void devices.refetch()} />
            ) : devices.isLoading ? (
              <div className="space-y-2" aria-busy="true">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="h-9 rounded-lg bg-[var(--surface-control)] animate-pulse" />
                ))}
              </div>
            ) : (
              <div className="space-y-4">
                <div>
                  <h3 className="text-xs font-semibold text-[var(--text-muted)] mb-1.5 inline-flex items-center gap-1.5">
                    <Camera className="w-3.5 h-3.5" strokeWidth={1.75} /> {c.cameras}
                  </h3>
                  <DeviceTable rows={devices.data?.cameras ?? []} c={c} />
                </div>
                <div>
                  <h3 className="text-xs font-semibold text-[var(--text-muted)] mb-1.5 inline-flex items-center gap-1.5">
                    <Mic className="w-3.5 h-3.5" strokeWidth={1.75} /> {c.microphones}
                  </h3>
                  <DeviceTable rows={devices.data?.microphones ?? []} c={c} />
                </div>
                <div>
                  <h3 className="text-xs font-semibold text-[var(--text-muted)] mb-1.5 inline-flex items-center gap-1.5">
                    <Volume2 className="w-3.5 h-3.5" strokeWidth={1.75} /> {c.speakers}
                  </h3>
                  <DeviceTable rows={devices.data?.speakers ?? []} c={c} />
                </div>
              </div>
            )}
          </SectionCard>

          <SectionCard title={c.preview} subtitle={c.previewBody}>
            <div className="flex flex-wrap items-end gap-2 mb-3">
              <label className="text-xs text-[var(--text-muted)] flex-1 min-w-[180px]">
                <span className="block mb-1">{c.selectCamera}</span>
                <select className="glass-input w-full px-2.5 py-1.5 text-xs" value={camId} onChange={(e) => setCamId(e.target.value)}>
                  <option value="">{c.allCameras}</option>
                  {browserCams.map((d, i) => (
                    <option key={d.deviceId || i} value={d.deviceId}>
                      {d.label || `${c.cameras} ${i + 1}`}
                    </option>
                  ))}
                </select>
              </label>
              {previewing ? (
                <button type="button" className="glass-btn px-3 py-1.5 text-xs inline-flex items-center gap-1.5" onClick={stopPreview}>
                  <Square className="w-3.5 h-3.5" strokeWidth={1.75} /> {c.stopPreview}
                </button>
              ) : (
                <button type="button" className="glass-btn px-3 py-1.5 text-xs inline-flex items-center gap-1.5" onClick={() => void startPreview()}>
                  <Play className="w-3.5 h-3.5" strokeWidth={1.75} /> {c.startPreview}
                </button>
              )}
            </div>
            <div className="relative rounded-xl overflow-hidden border border-[var(--glass-border)] bg-[var(--surface-control)] aspect-video">
              <video ref={videoRef} muted playsInline className="w-full h-full object-cover" />
              {!previewing && (
                <div className="absolute inset-0 flex items-center justify-center text-xs text-[var(--text-muted)] p-4 text-center">
                  {previewError ?? c.previewBody}
                </div>
              )}
              {previewing && (
                <span className="absolute top-2 start-2 text-[10px] px-2 py-0.5 rounded-full bg-black/60 text-white">
                  {c.previewing}
                </span>
              )}
            </div>
          </SectionCard>
        </div>

        <div className="space-y-4">
          <SectionCard title={c.micLevel} subtitle={c.micBody}>
            <div className="h-3 rounded-full bg-[var(--surface-control)] border border-[var(--glass-border)] overflow-hidden">
              <div
                className="h-full transition-[width] duration-75"
                style={{
                  width: `${Math.round(level * 100)}%`,
                  background:
                    level < 0.06 ? "var(--accent-amber)" : level > 0.9 ? "var(--accent-red)" : "var(--accent-green)",
                }}
              />
            </div>
            <div className="flex items-center justify-between mt-2 gap-2">
              <Chip tone={micOn ? levelTone : "default"}>{micOn ? levelText : c.micOff}</Chip>
              {micOn ? (
                <button type="button" className="glass-btn px-2.5 py-1 text-xs" onClick={stopMic}>
                  {c.stopMic}
                </button>
              ) : (
                <button type="button" className="glass-btn px-2.5 py-1 text-xs" onClick={() => void startMic()}>
                  {c.startMic}
                </button>
              )}
            </div>
            {micError && <p className="text-[11px] text-[var(--accent-red)] mt-2 break-words">{micError}</p>}
          </SectionCard>

          <SectionCard title={c.speaker} subtitle={c.speakerBody}>
            <button type="button" className="glass-btn px-3 py-1.5 text-xs inline-flex items-center gap-1.5" onClick={() => void playTone()} disabled={toneOn}>
              <Volume2 className="w-3.5 h-3.5" strokeWidth={1.75} /> {toneOn ? c.toneOn : c.playTone}
            </button>
          </SectionCard>

          <SectionCard title={c.hr} subtitle={c.hrBody}>
            {!hr.supported ? (
              <p className="text-xs text-[var(--text-muted)]">{c.notSupported}</p>
            ) : (
              <div className="space-y-3">
                <div className="flex items-baseline gap-2">
                  <span className="text-3xl font-mono-num font-semibold">{hr.bpm ?? "—"}</span>
                  <span className="text-xs text-[var(--text-muted)]">{c.bpm}</span>
                  {hr.zone && <Chip tone="info">Z{hr.zone}</Chip>}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {c.zoneNames.map((name, i) => (
                    <Chip key={name} tone={hr.zone === i + 1 ? "info" : "default"}>
                      Z{i + 1} · {name}
                    </Chip>
                  ))}
                </div>
                {hr.connected ? (
                  <div className="text-[11px] text-[var(--text-muted)] flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5">
                      <HeartPulse className="w-3.5 h-3.5 text-[var(--accent-red)]" strokeWidth={1.75} />
                      {c.connectedTo} {hr.deviceName ?? "—"}
                    </span>
                    <button type="button" className="glass-btn px-2.5 py-1 text-xs" onClick={hr.disconnect}>
                      {c.disconnect}
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="glass-btn px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
                    onClick={() => void hr.connect()}
                    disabled={hr.connecting}
                  >
                    <Bluetooth className="w-3.5 h-3.5" strokeWidth={1.75} />
                    {hr.connecting ? c.connecting : c.connect}
                  </button>
                )}
                {hr.connected && !hr.bpm && <p className="text-[11px] text-[var(--text-muted)]">{c.waitSample}</p>}
                {hr.error && <p className="text-[11px] text-[var(--accent-red)] break-words">{hr.error}</p>}
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <label className="text-[11px] text-[var(--text-muted)]">
                    {c.maxHr}
                    <input
                      type="number"
                      min={120}
                      max={230}
                      className="glass-input w-full mt-1 px-2 py-1 text-xs font-mono-num"
                      value={hr.maxHr}
                      onChange={(e) => hr.setMaxHr(Number(e.target.value) || 190)}
                    />
                  </label>
                  <label className="text-[11px] text-[var(--text-muted)]">
                    {c.restingHr}
                    <input
                      type="number"
                      min={30}
                      max={120}
                      className="glass-input w-full mt-1 px-2 py-1 text-xs font-mono-num"
                      value={hr.restingHr}
                      onChange={(e) => hr.setRestingHr(Number(e.target.value) || 60)}
                    />
                  </label>
                </div>
                <label className="flex items-center gap-2 text-[11px] text-[var(--text-muted)]">
                  <input type="checkbox" checked={hr.recoveryRestEnabled} onChange={(e) => hr.setRecoveryRestEnabled(e.target.checked)} />
                  {c.recoveryRest}
                </label>
                <p className="text-[10px] text-[var(--text-dim)] font-mono-num">
                  {hr.maxHr} max · {hr.restingHr} resting · {c.recovery} zone &lt; 60%
                </p>
              </div>
            )}
          </SectionCard>

          <SectionCard title={c.privacy}>
            <div className="flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 text-[var(--accent-green)] mt-0.5 shrink-0" strokeWidth={1.75} />
              <p className="text-xs text-[var(--text-muted)] leading-relaxed">{c.privacyBody}</p>
            </div>
          </SectionCard>
        </div>
      </div>
    </div>
  );
}
