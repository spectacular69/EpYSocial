import { useEffect, useRef, useState } from "react";
import { Mic, MicOff, Phone, PhoneOff, Video, VideoOff } from "lucide-react";
import { toast } from "sonner";
import { messageOf } from "@/components/brand";
import { answerCall, endCall, pollCall, signalCall, startCall } from "@/lib/social/server";

type RequestKind = "audio" | "video" | null;

export function CallSession({
  conversationId,
  peerName,
  request,
  onRequestHandled,
}: {
  conversationId: string;
  peerName: string;
  request: RequestKind;
  onRequestHandled: () => void;
}) {
  const [phase, setPhase] = useState<"idle" | "calling" | "incoming" | "live" | "ended">("idle");
  const [kind, setKind] = useState<"audio" | "video">("audio");
  const [error, setError] = useState("");
  const [muted, setMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);
  const [facing, setFacing] = useState<"user" | "environment">("user");
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const callId = useRef("");
  const pc = useRef<RTCPeerConnection | null>(null);
  const localStream = useRef<MediaStream | null>(null);
  const remoteRef = useRef<HTMLVideoElement>(null);
  const localRef = useRef<HTMLVideoElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const seen = useRef(new Set<string>());
  const queued = useRef<RTCIceCandidateInit[]>([]);
  const starting = useRef(false);
  const appliedAnswer = useRef(false);

  useEffect(() => {
    if (phase !== "live" && phase !== "calling") return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [phase]);

  useEffect(() => {
    if (!request || starting.current || pc.current) return;
    onRequestHandled();
    void begin(request);
  }, [request]);

  useEffect(() => {
    let stop = false;
    const watch = async () => {
      try {
        const result = await pollCall({ data: { conversationId } });
        if (stop || !result.call) return;
        const call = result.call;
        if (!callId.current && call.status === "ringing") {
          setKind(call.kind === "video" ? "video" : "audio");
          setPhase(call.mine ? "calling" : "incoming");
          callId.current = call.id;
        }
        if (call.id !== callId.current) return;
        if (call.status === "ended") {
          finish("The call ended.");
          return;
        }
        if (call.mine && call.answer && pc.current && !appliedAnswer.current) {
          appliedAnswer.current = true;
          await pc.current.setRemoteDescription({ type: "answer", sdp: call.answer });
          setPhase("live");
          if (call.startedAt) setStartedAt(Date.parse(call.startedAt));
        }
        for (const item of call.candidates) {
          const own = call.mine ? item.senderId === call.callerId : item.senderId !== call.callerId;
          if (own || !pc.current?.remoteDescription || seen.current.has(item.id)) continue;
          seen.current.add(item.id);
          try {
            await pc.current.addIceCandidate(JSON.parse(item.candidate));
          } catch {
            // One bad candidate must not end the call.
          }
        }
      } catch {
        // The next poll tries again. A failed poll is not a connected call.
      }
    };
    const timer = window.setInterval(() => void watch(), 1500);
    void watch();
    return () => {
      stop = true;
      window.clearInterval(timer);
    };
  }, [conversationId, phase]);

  useEffect(() => {
    const leave = () => hangup(true);
    window.addEventListener("pagehide", leave);
    return () => window.removeEventListener("pagehide", leave);
  }, []);

  async function begin(nextKind: "audio" | "video") {
    if (starting.current || pc.current) return;
    starting.current = true;
    setError("");
    setKind(nextKind);
    setPhase("calling");
    try {
      const stream = await openMedia(nextKind, facing);
      const connection = connect(stream);
      const offer = await connection.createOffer();
      await connection.setLocalDescription(offer);
      const created = await startCall({ data: { conversationId, kind: nextKind, offer: offer.sdp || "" } });
      callId.current = created.id;
      await flushCandidates(created.id);
    } catch (err) {
      setError(messageOf(err) || "The call could not start.");
      setPhase("ended");
      hangup(false);
    } finally {
      starting.current = false;
    }
  }

  async function accept() {
    setError("");
    try {
      const result = await pollCall({ data: { conversationId } });
      const call = result.call;
      if (!call || call.mine || !call.offer) {
        setError("That call is no longer ringing.");
        setPhase("idle");
        callId.current = "";
        return;
      }
      const stream = await openMedia(call.kind === "video" ? "video" : "audio", facing);
      const connection = connect(stream);
      await connection.setRemoteDescription({ type: "offer", sdp: call.offer });
      const answer = await connection.createAnswer();
      await connection.setLocalDescription(answer);
      await answerCall({ data: { id: call.id, answer: answer.sdp || "" } });
      callId.current = call.id;
      await flushCandidates(call.id);
      setPhase("live");
      setStartedAt(Date.now());
    } catch (err) {
      setError(messageOf(err) || "The call could not be answered.");
      setPhase("ended");
      hangup(false);
    }
  }

  function connect(stream: MediaStream) {
    const connection = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.l.google.com:19302" }] });
    pc.current = connection;
    for (const track of stream.getTracks()) connection.addTrack(track, stream);
    connection.onicecandidate = (event) => {
      if (!event.candidate) return;
      const payload = JSON.stringify(event.candidate.toJSON());
      if (!callId.current) queued.current.push(event.candidate.toJSON());
      else void signalCall({ data: { id: callId.current, candidate: payload } }).catch(() => undefined);
    };
    connection.ontrack = (event) => {
      const remote = event.streams[0];
      const hasVideo = remote.getVideoTracks().length > 0;
      if (remoteRef.current) remoteRef.current.srcObject = hasVideo ? remote : null;
      if (audioRef.current) audioRef.current.srcObject = hasVideo ? null : remote;
      setPhase("live");
      setStartedAt((value) => value ?? Date.now());
    };
    return connection;
  }

  async function openMedia(nextKind: "audio" | "video", face: "user" | "environment") {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("This browser cannot place a call.");
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: true,
      video: nextKind === "video" ? { facingMode: face } : false,
    });
    localStream.current = stream;
    if (localRef.current) localRef.current.srcObject = stream;
    return stream;
  }

  async function flushCandidates(id: string) {
    const pending = queued.current.splice(0);
    for (const candidate of pending) {
      await signalCall({ data: { id, candidate: JSON.stringify(candidate) } }).catch(() => undefined);
    }
  }

  function hangup(tellServer: boolean) {
    if (tellServer && callId.current) void endCall({ data: { id: callId.current } }).catch(() => undefined);
    pc.current?.close();
    pc.current = null;
    localStream.current?.getTracks().forEach((track) => track.stop());
    localStream.current = null;
    queued.current = [];
    appliedAnswer.current = false;
    seen.current.clear();
    callId.current = "";
  }

  function finish(message: string) {
    hangup(false);
    setError(message);
    setPhase("ended");
    setStartedAt(null);
  }

  async function decline() {
    const id = callId.current;
    hangup(false);
    if (id) await endCall({ data: { id } }).catch((err: unknown) => toast.error(messageOf(err)));
    setPhase("idle");
  }

  async function flipCamera() {
    const next = facing === "user" ? "environment" : "user";
    setFacing(next);
    const videoTrack = localStream.current?.getVideoTracks()[0];
    if (!videoTrack) return;
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: next }, audio: false });
    const replacement = stream.getVideoTracks()[0];
    const sender = pc.current?.getSenders().find((item) => item.track?.kind === "video");
    if (sender && replacement) await sender.replaceTrack(replacement);
    videoTrack.stop();
    localStream.current?.removeTrack(videoTrack);
    if (replacement) localStream.current?.addTrack(replacement);
    if (localRef.current && localStream.current) localRef.current.srcObject = localStream.current;
  }

  if (phase === "idle") return null;
  const elapsed = startedAt ? Math.max(0, Math.floor((now - startedAt) / 1000)) : 0;
  const clock = `${Math.floor(elapsed / 60)}:${String(elapsed % 60).padStart(2, "0")}`;
  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-ink text-paper">
      <div className="px-5 pt-8">
        <p className="text-sm text-paper/70">{kind === "video" ? "Video call" : "Audio call"}</p>
        <h2 className="font-display text-4xl">{peerName}</h2>
        <p className="mt-1 text-sm text-paper/70">
          {error
            ? error
            : phase === "incoming"
              ? "Incoming call"
              : phase === "calling"
                ? "Calling…"
                : phase === "live"
                  ? clock
                  : "Call ended"}
        </p>
        <p className="mt-2 max-w-sm text-xs text-paper/60">A direct call. There is no relay, so it can fail between different networks.</p>
      </div>
      <div className="relative mx-5 mt-6 min-h-0 flex-1 overflow-hidden rounded-3xl bg-black">
        <video ref={remoteRef} autoPlay playsInline className={`h-full w-full object-cover ${kind === "video" ? "" : "hidden"}`} />
        <video ref={localRef} autoPlay muted playsInline className={`absolute right-3 bottom-3 h-28 w-20 rounded-2xl object-cover ${kind === "video" && !cameraOff ? "" : "hidden"}`} />
        <audio ref={audioRef} autoPlay />
        {kind === "audio" ? <div className="grid h-full place-items-center text-6xl font-display">{peerName.slice(0, 1)}</div> : null}
      </div>
      <div className="flex items-center justify-center gap-3 px-5 py-6">
        {phase === "incoming" ? (
          <>
            <button type="button" className="btn bg-moss text-on-moss" onClick={() => void accept()}>Answer</button>
            <button type="button" className="btn bg-danger text-white" onClick={() => void decline()}>Decline</button>
          </>
        ) : null}
        {phase === "calling" || phase === "live" ? (
          <>
            <button type="button" className="btn bg-card text-ink" onClick={() => {
              const track = localStream.current?.getAudioTracks()[0];
              if (!track) return;
              track.enabled = muted;
              setMuted(!muted);
            }} aria-label={muted ? "Unmute" : "Mute"}>
              {muted ? <MicOff className="size-5" /> : <Mic className="size-5" />}
            </button>
            {kind === "video" ? (
              <>
                <button type="button" className="btn bg-card text-ink" onClick={() => {
                  const track = localStream.current?.getVideoTracks()[0];
                  if (!track) return;
                  track.enabled = cameraOff;
                  setCameraOff(!cameraOff);
                }} aria-label={cameraOff ? "Camera on" : "Camera off"}>
                  {cameraOff ? <VideoOff className="size-5" /> : <Video className="size-5" />}
                </button>
                <button type="button" className="btn bg-card text-ink" onClick={() => void flipCamera()}>Flip</button>
              </>
            ) : (
              <SpeakerButton audioRef={audioRef} />
            )}
            <button type="button" className="btn bg-danger text-white" onClick={() => { hangup(true); setPhase("ended"); }} aria-label="End call">
              <PhoneOff className="size-5" />
            </button>
          </>
        ) : null}
        {phase === "ended" ? <button type="button" className="btn bg-card text-ink" onClick={() => { setPhase("idle"); setError(""); }}>Close</button> : null}
      </div>
    </div>
  );
}

function SpeakerButton({ audioRef }: { audioRef: React.RefObject<HTMLAudioElement | null> }) {
  return (
    <button
      type="button"
      className="btn bg-card text-ink"
      onClick={() => {
        const audio = audioRef.current as (HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> }) | null;
        if (!audio?.setSinkId) {
          toast.message("This device has one speaker.");
          return;
        }
        void navigator.mediaDevices.enumerateDevices().then(async (devices) => {
          const outputs = devices.filter((device) => device.kind === "audiooutput");
          if (outputs.length < 2 || !audio.setSinkId) {
            toast.message("This device has one speaker.");
            return;
          }
          const current = outputs.find((device) => device.deviceId !== "default") ?? outputs[1];
          await audio.setSinkId(current.deviceId);
        }).catch(() => toast.message("The speaker could not be switched."));
      }}
    >
      <Phone className="size-5" />
    </button>
  );
}
