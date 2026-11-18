import { useEffect, useRef, useState } from "react";
import { Camera, Square, RotateCcw, Upload } from "lucide-react";
import fixWebmDuration from "fix-webm-duration";
import { Button } from "@/components/ui/button";
import { fileSchema, VIDEO_SECONDS, VIDEO_QUESTIONS } from "@/lib/registration.shared";

export async function videoDuration(file: Blob): Promise<number> {
  const url = URL.createObjectURL(file);
  try { return await new Promise<number>((resolve, reject) => {
    const video = document.createElement("video");
    const timeout = setTimeout(() => { video.removeAttribute("src"); reject(new Error("Couldn't read this video. Try MP4 or record it here.")); }, 15000);
    video.preload = "metadata";
    video.onloadedmetadata = () => {
      clearTimeout(timeout);
      if (!Number.isFinite(video.duration) || video.duration <= 0) reject(new Error("Couldn't read the video length. Try MP4 or record it here."));
      else resolve(video.duration);
      video.removeAttribute("src");
    };
    video.onerror = () => { clearTimeout(timeout); reject(new Error("This video isn't supported on your device. Try MP4.")); };
    video.src = url;
  }); } finally { URL.revokeObjectURL(url); }
}
export function RegistrationVideo({ number, file, onSave, onBusy }: { number: number; file: File | undefined; onSave: (file: File, duration: number) => void; onBusy: (busy: boolean) => void }) {
  const [state, setState] = useState<"idle" | "countdown" | "recording" | "preview">("idle");
  const [seconds, setSeconds] = useState(0);
  const [countdown, setCountdown] = useState(3);
  const [preview, setPreview] = useState<File | undefined>(file);
  const [duration, setDuration] = useState(0);
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const startedRef = useRef(0);
  const chunksRef = useRef<Blob[]>([]);
  const mounted = useRef(true);

  function release() {
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    if (intervalRef.current) clearInterval(intervalRef.current);
    streamRef.current?.getTracks().forEach(track => track.stop());
    streamRef.current = null;
  }
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; if (recorderRef.current?.state === "recording") recorderRef.current.stop(); release(); }; }, []);
  useEffect(() => {
    if (!preview) { setUrl(""); return; }
    const objectUrl = URL.createObjectURL(preview); setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [preview]);

  async function accept(video: File) {
    try {
      setError("");
      const length = await videoDuration(video);
      const checked = fileSchema.safeParse({ slot: `video-${number}`, name: video.name, mime: video.type, size: video.size, duration: length, type: "video" });
      if (!checked.success) throw new Error(checked.error.issues[0]?.message ?? "Choose a valid video.");
      setPreview(video); setDuration(length); setState("preview");
    } catch (e) { setError(e instanceof Error ? e.message : "Couldn't open the video."); }
  }
  async function begin() {
    try {
      setError(""); onBusy(true);
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") throw new Error("Recording isn't available here. Please upload a video instead.");
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } }, audio: true });
      if (!mounted.current) { stream.getTracks().forEach(track => track.stop()); return; }
      streamRef.current = stream;
      setState("countdown"); setCountdown(3);
      requestAnimationFrame(() => { if (videoRef.current) { videoRef.current.srcObject = stream; void videoRef.current.play(); } });
      let count = 3;
      intervalRef.current = setInterval(() => { count -= 1; setCountdown(count); if (count === 0) {
        if (intervalRef.current) clearInterval(intervalRef.current);
        record(stream);
      } }, 1000);
    } catch (e) { release(); onBusy(false); setState("idle"); setError(e instanceof Error ? e.message : "Camera access wasn't available. Upload a video instead."); }
  }
  function record(stream: MediaStream) {
    try {
      const mimeType = ["video/webm;codecs=vp8,opus", "video/mp4", "video/webm"].find(type => MediaRecorder.isTypeSupported(type));
      const recorder = new MediaRecorder(stream, { ...(mimeType ? { mimeType } : {}), videoBitsPerSecond: 1200000 });
      recorderRef.current = recorder; chunksRef.current = [];
      recorder.ondataavailable = event => { if (event.data.size) chunksRef.current.push(event.data); };
      recorder.onstop = async () => {
        const length = Math.min(VIDEO_SECONDS, (performance.now() - startedRef.current) / 1000);
        release();
        if (!mounted.current) return;
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType });
        const fixed = recorder.mimeType.includes("webm") ? await fixWebmDuration(blob, length * 1000, { logger: false }) : blob;
        if (!mounted.current) return;
        const result = new File([fixed], `video-${number}.${recorder.mimeType.includes("mp4") ? "mp4" : "webm"}`, { type: recorder.mimeType });
        setPreview(result); setDuration(length); setState("preview"); onBusy(false);
      };
      recorder.onerror = () => { release(); onBusy(false); setState("idle"); setError("Recording failed. Please try again or upload a video."); };
      setSeconds(0); setState("recording"); startedRef.current = performance.now(); recorder.start(1000);
      intervalRef.current = setInterval(() => setSeconds(Math.min(VIDEO_SECONDS, Math.floor((performance.now() - startedRef.current) / 1000))), 250);
      // Leave a small encoding margin so the final packet does not exceed 120 seconds.
      timeoutRef.current = setTimeout(() => { if (recorder.state === "recording") recorder.stop(); }, (VIDEO_SECONDS - 0.25) * 1000);
    } catch { release(); onBusy(false); setState("idle"); setError("Recording isn't supported. Please upload a video instead."); }
  }
  const recording = state === "recording" || state === "countdown";
  return <section className="rounded-lg border bg-card p-4">
    <h3 className="text-lg font-bold">Question {number}</h3>
    <p className="mt-1 font-medium">{VIDEO_QUESTIONS[number - 1]}</p>
    {recording ? <div className="mt-3">
      <video ref={videoRef} autoPlay playsInline muted className="aspect-video w-full rounded-md bg-muted object-cover" />
      <p role="status" className="mt-2 text-center font-bold">{state === "countdown" ? `Recording starts in ${countdown}…` : `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")} / 2:00`}</p>
    </div> : url ? <video src={url} controls playsInline className="mt-3 aspect-video w-full rounded-md bg-muted" /> : <div className="mt-3 flex aspect-video items-center justify-center rounded-md bg-muted text-muted-foreground"><Camera aria-hidden className="size-12" /></div>}
    {error && <p role="alert" className="mt-2 text-sm text-destructive">{error}</p>}
    <div className="mt-3 flex flex-wrap gap-2">
      {state === "recording" ? <Button type="button" className="min-h-11" variant="destructive" onClick={() => recorderRef.current?.stop()}><Square />Stop recording</Button> : !recording && <Button type="button" className="min-h-11" variant="outline" onClick={() => void begin()}><Camera />{preview ? "Re-record" : "Record video"}</Button>}
      {state === "preview" && preview && <Button type="button" className="min-h-11" onClick={() => { const checked = fileSchema.safeParse({ slot: `video-${number}`, name: preview.name, mime: preview.type, size: preview.size, duration, type: "video" }); if (!checked.success) { setError(checked.error.issues[0]?.message ?? "Invalid video."); return; } onSave(preview, duration); setState("idle"); }}>Save video</Button>}
      {!recording && <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-md border px-3 text-sm"><Upload className="size-4" />Upload video<input aria-label={`Upload video ${number}`} type="file" accept="video/mp4,video/webm,video/quicktime,video/x-m4v,video/ogg" className="sr-only" onChange={e => { const selected = e.target.files?.[0]; if (selected) void accept(selected); e.target.value = ""; }} /></label>}
      {preview && !recording && <Button type="button" variant="ghost" className="min-h-11" aria-label={`Discard preview ${number}`} onClick={() => { setPreview(file); setState("idle"); }}><RotateCcw />Reset preview</Button>}
    </div>
    <p className="mt-2 text-sm text-muted-foreground">{file ? "Saved for this session." : "Required · up to 2 minutes · MP4, WebM or MOV · 100 MB maximum"}</p>
  </section>;
}