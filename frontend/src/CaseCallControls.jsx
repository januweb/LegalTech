import { useCallback, useEffect, useRef, useState } from "react";
import { apiGet, apiPost } from "./api.js";
import {
  playIncomingRingtone,
  playOutgoingRingback,
  playCallConnectedTone,
  playCallEndedTone,
  stopCallAudio,
} from "./callAudio.js";

function CallIcon({ name, className = "" }) {
  const paths = {
    audio: (
      <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7l.5 2.7a2 2 0 0 1-.6 1.8L7.7 9.5a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 1.8-.6l2.7.5a2 2 0 0 1 1.7 1.8Z" />
    ),
    video: (
      <>
        <rect x="3" y="6" width="13" height="12" rx="2" />
        <path d="m16 10 5-3v10l-5-3" />
      </>
    ),
    accept: (
      <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7l.5 2.7a2 2 0 0 1-.6 1.8L7.7 9.5a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 1.8-.6l2.7.5a2 2 0 0 1 1.7 1.8Z" />
    ),
    reject: (
      <path d="M3 16.2c5-4.8 13-4.8 18 0l-2.8 3.2a1 1 0 0 1-1.3.2L14 17.5a1 1 0 0 1-.5-1v-1a10 10 0 0 0-3 0v1a1 1 0 0 1-.5 1l-2.9 2.1a1 1 0 0 1-1.3-.2L3 16.2Z" />
    ),
    mute: (
      <>
        <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
        <path d="M19 10v2a7 7 0 0 1-12 5M5 10v2a7 7 0 0 0 7 7v3m-7-1 14-14" />
      </>
    ),
    unmute: (
      <>
        <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
        <path d="M19 10v2a7 7 0 0 1-14 0v-2m7 9v3m-4 0h8" />
      </>
    ),
    cameraOff: (
      <>
        <path d="m3 3 18 18M10.6 6H14a2 2 0 0 1 2 2v1l5-3v12l-3.3-2" />
        <path d="M6 6.3A2 2 0 0 0 3 8v8a2 2 0 0 0 2 2h9" />
      </>
    ),
    cameraOn: (
      <>
        <rect x="3" y="6" width="13" height="12" rx="2" />
        <path d="m16 10 5-3v10l-5-3" />
      </>
    ),
    flipCamera: (
      <>
        <path d="M20 10c0-4.4-3.6-8-8-8s-8 3.6-8 8v2" />
        <path d="m7 9-3 3-3-3" />
        <path d="M4 14c0 4.4 3.6 8 8 8s8-3.6 8-8v-2" />
        <path d="m17 15 3-3 3 3" />
      </>
    ),
    speaker: (
      <>
        <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
        <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
        <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
      </>
    ),
    speakerOff: (
      <>
        <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
        <line x1="23" y1="9" x2="17" y2="15" />
        <line x1="17" y1="9" x2="23" y2="15" />
      </>
    ),
    minimize: (
      <>
        <polyline points="4 14 10 14 10 20" />
        <polyline points="20 10 14 10 14 4" />
        <line x1="14" y1="10" x2="21" y2="3" />
        <line x1="3" y1="21" x2="10" y2="14" />
      </>
    ),
    expand: (
      <>
        <polyline points="15 3 21 3 21 9" />
        <polyline points="9 21 3 21 3 15" />
        <line x1="21" y1="3" x2="14" y2="10" />
        <line x1="3" y1="21" x2="10" y2="14" />
      </>
    ),
    end: (
      <path d="M3 16.2c5-4.8 13-4.8 18 0l-2.8 3.2a1 1 0 0 1-1.3.2L14 17.5a1 1 0 0 1-.5-1v-1a10 10 0 0 0-3 0v1a1 1 0 0 1-.5 1l-2.9 2.1a1 1 0 0 1-1.3-.2L3 16.2Z" />
    ),
  };

  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`call-svg-icon ${className}`}
    >
      {paths[name] || paths.audio}
    </svg>
  );
}

function callError(error) {
  if (error?.name === "NotAllowedError" || error?.name === "PermissionDeniedError") {
    return "Microphone or camera permission was not granted in your browser.";
  }
  if (error?.name === "NotFoundError" || error?.name === "DevicesNotFoundError") {
    return "No compatible microphone or camera device was found.";
  }
  if (error?.name === "NotReadableError") {
    return "The camera or microphone is currently in use by another application.";
  }
  return error?.message || "Call connection interrupted. Please try again.";
}

function formatDuration(seconds) {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export default function CaseCallControls({ caseId, currentUserId, counterpartyName, caseTitle = "" }) {
  const [calls, setCalls] = useState([]);
  const [currentCall, setCurrentCall] = useState(null);
  const [iceServers, setIceServers] = useState([]);
  const [localStream, setLocalStream] = useState(null);
  const [remoteStream, setRemoteStream] = useState(null);

  // In-call toggles
  const [muted, setMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);
  const [speakerMuted, setSpeakerMuted] = useState(false);
  const [facingMode, setFacingMode] = useState("user");
  const [isMinimized, setIsMinimized] = useState(false);
  const [callDuration, setCallDuration] = useState(0);

  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [connectionState, setConnectionState] = useState("");

  const peerRef = useRef(null);
  const localStreamRef = useRef(null);
  const remoteStreamRef = useRef(null);
  const remoteVideoRef = useRef(null);
  const remoteAudioRef = useRef(null);
  const localVideoRef = useRef(null);
  const miniVideoRef = useRef(null);
  const pendingCandidatesRef = useRef([]);
  const startedCallsRef = useRef(new Set());
  const lastSignalRef = useRef(new Map());
  const currentCallRef = useRef(null);
  const durationTimerRef = useRef(null);

  useEffect(() => {
    currentCallRef.current = currentCall;
  }, [currentCall]);

  // Duration timer
  useEffect(() => {
    if (currentCall?.status === "accepted") {
      setCallDuration(0);
      durationTimerRef.current = window.setInterval(() => {
        setCallDuration((prev) => prev + 1);
      }, 1000);
    } else {
      if (durationTimerRef.current) {
        window.clearInterval(durationTimerRef.current);
        durationTimerRef.current = null;
      }
      setCallDuration(0);
    }
    return () => {
      if (durationTimerRef.current) {
        window.clearInterval(durationTimerRef.current);
      }
    };
  }, [currentCall?.status]);

  // Audio tone management based on call state
  useEffect(() => {
    if (!currentCall) {
      stopCallAudio();
      return;
    }
    const isCaller = currentCall.caller_id === currentUserId;
    if (currentCall.status === "ringing") {
      if (isCaller) {
        playOutgoingRingback();
      } else {
        playIncomingRingtone();
      }
    } else if (currentCall.status === "accepted") {
      stopCallAudio();
      playCallConnectedTone();
    } else if (["ended", "rejected", "missed"].includes(currentCall.status)) {
      stopCallAudio();
      playCallEndedTone();
    } else {
      stopCallAudio();
    }
    return () => {
      stopCallAudio();
    };
  }, [currentCall?.status, currentCall?.caller_id, currentUserId]);

  const releaseMedia = useCallback(() => {
    stopCallAudio();
    peerRef.current?.close();
    peerRef.current = null;
    localStreamRef.current?.getTracks().forEach((track) => track.stop());
    localStreamRef.current = null;
    remoteStreamRef.current?.getTracks().forEach((track) => track.stop());
    remoteStreamRef.current = null;
    pendingCandidatesRef.current = [];
    setLocalStream(null);
    setRemoteStream(null);
    setConnectionState("");
    setIsMinimized(false);
  }, []);

  const signal = useCallback(async (callId, type, payload) => {
    await apiPost(`/api/complaints/${caseId}/calls/${callId}/signals`, {
      type,
      payload,
    });
  }, [caseId]);

  const createPeer = useCallback((callId) => {
    const PeerConnection = window.RTCPeerConnection;
    if (!PeerConnection) {
      throw new Error("WebRTC calling is not supported in this browser.");
    }
    const peer = new PeerConnection({ iceServers });
    peerRef.current = peer;
    localStreamRef.current?.getTracks().forEach((track) => {
      peer.addTrack(track, localStreamRef.current);
    });
    peer.ontrack = (event) => {
      const stream = event.streams[0] || (event.track ? new MediaStream([event.track]) : null);
      if (stream) {
        remoteStreamRef.current = stream;
        setRemoteStream(stream);
      }
    };
    peer.onicecandidate = (event) => {
      if (!event.candidate) return;
      void signal(callId, "candidate", event.candidate.toJSON()).catch((requestError) => {
        setError(callError(requestError));
      });
    };
    peer.onconnectionstatechange = () => {
      const state = peer.connectionState;
      setConnectionState(state === "connected" ? "Connected" : state);
      if (state === "failed") {
        setError("Call connection lost. Please check network connectivity.");
      } else if (state === "disconnected") {
        setNotice("Reconnecting privileged line…");
      } else if (state === "connected") {
        setNotice("");
        setError("");
      }
    };
    return peer;
  }, [iceServers, signal]);

  const setMedia = useCallback(async (mediaType, facing = "user") => {
    if (!window.isSecureContext) {
      throw new Error("Calls require a secure HTTPS context or localhost.");
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error("Browser does not support media device capture.");
    }
    const constraints = {
      audio: true,
      video: mediaType === "video" ? { facingMode: facing } : false,
    };
    const stream = await navigator.mediaDevices.getUserMedia(constraints);
    localStreamRef.current = stream;
    setLocalStream(stream);
    setMuted(false);
    setCameraOff(false);
    return stream;
  }, []);

  const switchCamera = async () => {
    if (currentCall?.media_type !== "video" || !localStream) return;
    const nextFacing = facingMode === "user" ? "environment" : "user";
    try {
      const newStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: nextFacing },
        audio: true,
      });
      const oldVideoTrack = localStream.getVideoTracks()[0];
      const newVideoTrack = newStream.getVideoTracks()[0];
      if (peerRef.current && oldVideoTrack && newVideoTrack) {
        const senders = peerRef.current.getSenders();
        const videoSender = senders.find((s) => s.track && s.track.kind === "video");
        if (videoSender) {
          videoSender.replaceTrack(newVideoTrack);
        }
      }
      oldVideoTrack?.stop();
      localStreamRef.current = newStream;
      setLocalStream(newStream);
      setFacingMode(nextFacing);
    } catch {
      // Ignore if single camera available
    }
  };

  const startOutgoingPeer = useCallback(async (call) => {
    if (startedCallsRef.current.has(call.id)) return;
    startedCallsRef.current.add(call.id);
    try {
      const peer = createPeer(call.id);
      const offer = await peer.createOffer();
      await peer.setLocalDescription(offer);
      await signal(call.id, "offer", peer.localDescription.toJSON());
      setNotice(`Calling ${counterpartyName}…`);
    } catch (requestError) {
      setError(callError(requestError));
      try {
        await apiPost(`/api/complaints/${caseId}/calls/${call.id}/action`, { action: "end" });
      } catch {}
      releaseMedia();
    }
  }, [caseId, counterpartyName, createPeer, releaseMedia, signal]);

  useEffect(() => {
    if (currentCall?.caller_id === currentUserId && currentCall.status === "accepted") {
      void startOutgoingPeer(currentCall);
    }
  }, [currentCall, currentUserId, startOutgoingPeer]);

  // Polling calls list
  useEffect(() => {
    let active = true;
    const refreshCalls = async () => {
      try {
        const result = await apiGet(`/api/complaints/${caseId}/calls`);
        if (!active) return;
        setCalls(result.calls || []);
        setIceServers(result.ice_servers || []);
        setCurrentCall((previous) => {
          if (previous) {
            const refreshed = (result.calls || []).find((call) => call.id === previous.id);
            if (!refreshed && ["ringing", "accepted"].includes(previous.status)) {
              return { ...previous, status: "ended" };
            }
            return refreshed || previous;
          }
          return (result.calls || []).find(
            (call) => call.recipient_id === currentUserId && call.status === "ringing",
          ) || null;
        });
      } catch (requestError) {
        if (active && requestError.status !== 401 && requestError.status !== 403) {
          setError(requestError.message || "Call status refresh failed.");
        }
      }
    };
    void refreshCalls();
    const timer = window.setInterval(() => void refreshCalls(), 1500);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [caseId, currentUserId]);

  // Signaling loop
  useEffect(() => {
    const call = currentCall;
    if (!call || call.status !== "accepted" || !peerRef.current) return undefined;
    let active = true;
    const pollSignals = async () => {
      const cursor = lastSignalRef.current.get(call.id);
      const suffix = cursor ? `?after=${encodeURIComponent(cursor)}` : "";
      try {
        const result = await apiGet(
          `/api/complaints/${caseId}/calls/${call.id}/signals${suffix}`,
        );
        if (!active) return;
        for (const incoming of result.signals || []) {
          lastSignalRef.current.set(call.id, incoming.id);
          const peer = peerRef.current;
          if (!peer) break;
          if (incoming.type === "offer" && call.recipient_id === currentUserId) {
            await peer.setRemoteDescription(incoming.payload);
            for (const candidate of pendingCandidatesRef.current) {
              await peer.addIceCandidate(candidate);
            }
            pendingCandidatesRef.current = [];
            const answer = await peer.createAnswer();
            await peer.setLocalDescription(answer);
            await signal(call.id, "answer", peer.localDescription.toJSON());
          } else if (incoming.type === "answer" && call.caller_id === currentUserId) {
            await peer.setRemoteDescription(incoming.payload);
            for (const candidate of pendingCandidatesRef.current) {
              await peer.addIceCandidate(candidate);
            }
            pendingCandidatesRef.current = [];
          } else if (incoming.type === "candidate") {
            if (peer.remoteDescription) {
              await peer.addIceCandidate(incoming.payload);
            } else {
              pendingCandidatesRef.current.push(incoming.payload);
            }
          }
        }
      } catch (requestError) {
        if (active) setError(callError(requestError));
      }
    };
    void pollSignals();
    const timer = window.setInterval(() => void pollSignals(), 700);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [callIdKey(currentCall), currentUserId, caseId, signal]);

  // Video and audio stream bindings
  useEffect(() => {
    if (localVideoRef.current && localStream) localVideoRef.current.srcObject = localStream;
    if (miniVideoRef.current && (remoteStream || localStream)) {
      miniVideoRef.current.srcObject = remoteStream || localStream;
    }
  }, [localStream, remoteStream]);

  useEffect(() => {
    if (remoteVideoRef.current && remoteStream) remoteVideoRef.current.srcObject = remoteStream;
    if (remoteAudioRef.current && remoteStream) {
      remoteAudioRef.current.srcObject = remoteStream;
      remoteAudioRef.current.muted = speakerMuted;
    }
  }, [remoteStream, speakerMuted]);

  // Cleanup on unmount
  useEffect(() => () => {
    stopCallAudio();
    const call = currentCallRef.current;
    if (call && ["ringing", "accepted"].includes(call.status)) {
      void apiPost(`/api/complaints/${caseId}/calls/${call.id}/action`, { action: "end" }).catch(() => {});
    }
    peerRef.current?.close();
    localStreamRef.current?.getTracks().forEach((track) => track.stop());
    remoteStreamRef.current?.getTracks().forEach((track) => track.stop());
  }, [caseId]);

  // Auto clear terminated call notice
  useEffect(() => {
    if (currentCall && ["ended", "rejected", "missed"].includes(currentCall.status)) {
      releaseMedia();
      setNotice(
        currentCall.status === "rejected"
          ? "Call declined."
          : currentCall.status === "missed"
          ? "Call was not answered."
          : "Call ended.",
      );
      const timer = window.setTimeout(() => {
        setCurrentCall((previous) => (previous?.id === currentCall.id ? null : previous));
        setNotice("");
      }, 4000);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [currentCall, releaseMedia]);

  const startCall = async (mediaType) => {
    setError("");
    setNotice("");
    if (calls.some((call) => ["ringing", "accepted"].includes(call.status))) {
      setError("A call is already active or ringing for this case.");
      return;
    }
    try {
      await setMedia(mediaType);
      const result = await apiPost(`/api/complaints/${caseId}/calls`, {
        media_type: mediaType,
      });
      setIceServers(result.ice_servers || []);
      setCurrentCall(result.call);
      setNotice(`Calling ${counterpartyName}…`);
    } catch (requestError) {
      releaseMedia();
      setError(callError(requestError));
    }
  };

  const respondToCall = async (action) => {
    if (!currentCall) return;
    setError("");
    stopCallAudio();
    try {
      if (action === "accept") {
        await setMedia(currentCall.media_type);
      }
      const result = await apiPost(
        `/api/complaints/${caseId}/calls/${currentCall.id}/action`,
        { action },
      );
      setCurrentCall(result.call);
      if (action === "accept") {
        createPeer(currentCall.id);
        setNotice("Privileged line connected.");
      } else {
        releaseMedia();
      }
    } catch (requestError) {
      releaseMedia();
      setError(callError(requestError));
    }
  };

  const toggleMute = () => {
    const tracks = localStreamRef.current?.getAudioTracks() || [];
    const nextMuted = !muted;
    tracks.forEach((track) => {
      track.enabled = !nextMuted;
    });
    setMuted(nextMuted);
  };

  const toggleCamera = () => {
    const tracks = localStreamRef.current?.getVideoTracks() || [];
    const nextOff = !cameraOff;
    tracks.forEach((track) => {
      track.enabled = !nextOff;
    });
    setCameraOff(nextOff);
  };

  const toggleSpeaker = () => {
    const nextMuted = !speakerMuted;
    setSpeakerMuted(nextMuted);
    if (remoteAudioRef.current) {
      remoteAudioRef.current.muted = nextMuted;
    }
  };

  const incomingCall = currentCall?.recipient_id === currentUserId && currentCall.status === "ringing";
  const outgoingCall = currentCall?.caller_id === currentUserId && currentCall.status === "ringing";
  const callActive = currentCall?.status === "accepted";
  const isVideo = currentCall?.media_type === "video";

  return (
    <section className="case-call-panel" aria-label="Audio and video calls">
      {/* Header quick-action triggers */}
      <div className="case-call-actions">
        <button
          type="button"
          className="call-icon-button"
          onClick={() => void startCall("audio")}
          disabled={Boolean(currentCall && ["ringing", "accepted"].includes(currentCall.status))}
          title="Start audio call"
          aria-label="Start audio call"
        >
          <CallIcon name="audio" />
        </button>
        <button
          type="button"
          className="call-icon-button"
          onClick={() => void startCall("video")}
          disabled={Boolean(currentCall && ["ringing", "accepted"].includes(currentCall.status))}
          title="Start video call"
          aria-label="Start video call"
        >
          <CallIcon name="video" />
        </button>
      </div>

      {/* Network / TURN advisory */}
      {!iceServers.some((server) => server.urls?.some((url) => url.startsWith("turn:") || url.startsWith("turns:"))) && (
        <p className="call-network-note">
          TURN is not configured. Direct peer-to-peer audio/video calling is active.
        </p>
      )}

      {/* INCOMING CALL OVERLAY (Instagram style) */}
      {incomingCall && (
        <div className="call-overlay incoming-call-overlay incoming-call-banner" role="dialog" aria-modal="true" aria-label="Incoming consultation call">
          <div className="call-overlay-backdrop" />
          <div className="incoming-call-card">
            <div className="call-avatar-wrap">
              <div className="call-pulse-ring pulse-1" />
              <div className="call-pulse-ring pulse-2" />
              <div className="call-pulse-ring pulse-3" />
              <div className="call-avatar-disc">
                <span className="avatar-letter">{counterpartyName.charAt(0).toUpperCase()}</span>
              </div>
            </div>
            <div className="call-caller-details">
              <span className="call-type-label">
                {isVideo ? "📹 Incoming Video Consultation" : "📞 Incoming Audio Consultation"}
              </span>
              <h2 className="call-caller-name">{counterpartyName}</h2>
              <span className="call-matter-tag">{caseTitle ? `Matter: ${caseTitle}` : `Case #${caseId}`}</span>
            </div>
            <div className="incoming-call-actions-row">
              <button
                type="button"
                className="call-action-circle call-decline-circle call-end-button"
                onClick={() => void respondToCall("reject")}
                title="Decline"
                aria-label="Decline call"
              >
                <CallIcon name="reject" />
                <span className="circle-label">Decline</span>
              </button>
              <button
                type="button"
                className="call-action-circle call-accept-circle accept-call-button"
                onClick={() => void respondToCall("accept")}
                title="Accept"
                aria-label="Accept call"
              >
                <CallIcon name="accept" />
                <span className="circle-label">Accept</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* OUTGOING CALL OVERLAY (Instagram style) */}
      {outgoingCall && (
        <div className="call-overlay outgoing-call-overlay" role="dialog" aria-modal="true" aria-label="Outgoing call">
          <div className="call-overlay-backdrop" />
          <div className="outgoing-call-card">
            <div className="call-avatar-wrap">
              <div className="call-pulse-ring pulse-1" />
              <div className="call-pulse-ring pulse-2" />
              <div className="call-avatar-disc">
                <span className="avatar-letter">{counterpartyName.charAt(0).toUpperCase()}</span>
              </div>
            </div>
            <div className="call-caller-details">
              <span className="call-type-label">Connecting privileged line…</span>
              <h2 className="call-caller-name">{counterpartyName}</h2>
              <p className="call-ringing-notice">Ringing counterparty device…</p>
            </div>
            <div className="outgoing-call-actions-row">
              <button
                type="button"
                className="call-action-circle call-decline-circle"
                onClick={() => void respondToCall("end")}
                title="Cancel Call"
                aria-label="Cancel call"
              >
                <CallIcon name="end" />
                <span className="circle-label">Cancel</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* FULL-SCREEN ACTIVE CALL (Instagram style) */}
      {callActive && !isMinimized && (
        <div className="call-overlay active-call-overlay" role="dialog" aria-modal="true" aria-label="Active consultation call">
          <div className="active-call-viewport">
            {/* Top header info */}
            <div className="active-call-topbar">
              <div className="call-client-badge">
                <strong>{counterpartyName}</strong>
                <span className="call-timer-badge">
                  <span className="live-dot" /> {formatDuration(callDuration)}
                </span>
              </div>
              <button
                type="button"
                className="call-header-btn"
                onClick={() => setIsMinimized(true)}
                title="Minimize call to picture-in-picture"
                aria-label="Minimize call"
              >
                <CallIcon name="minimize" />
              </button>
            </div>

            {/* Video or Audio view */}
            <div className="active-call-media-stage">
              {isVideo ? (
                <>
                  <div className="remote-video-frame">
                    {remoteStream ? (
                      <video ref={remoteVideoRef} autoPlay playsInline aria-label={`${counterpartyName} video stream`} />
                    ) : (
                      <div className="connecting-stream-placeholder">
                        <div className="call-avatar-disc large">
                          <span className="avatar-letter">{counterpartyName.charAt(0).toUpperCase()}</span>
                        </div>
                        <p>Waiting for video stream…</p>
                      </div>
                    )}
                  </div>
                  {localStream && !cameraOff && (
                    <div className="local-pip-frame">
                      <video ref={localVideoRef} autoPlay playsInline muted aria-label="Your camera preview" />
                    </div>
                  )}
                </>
              ) : (
                <div className="audio-call-stage">
                  <div className="audio-caller-avatar">
                    <span className="avatar-letter">{counterpartyName.charAt(0).toUpperCase()}</span>
                  </div>
                  <h3 className="audio-caller-name">{counterpartyName}</h3>
                  <div className="audio-wave-visualizer">
                    <span className="bar bar-1" />
                    <span className="bar bar-2" />
                    <span className="bar bar-3" />
                    <span className="bar bar-4" />
                    <span className="bar bar-5" />
                  </div>
                  <p className="privileged-encrypted-note">🔒 Sec. 126 Evidence Act Privileged WebRTC Stream</p>
                </div>
              )}
            </div>

            {/* Bottom floating Instagram-style pill control bar */}
            <div className="active-call-controls-pill">
              <button
                type="button"
                className={`pill-btn ${muted ? "is-off" : ""}`}
                onClick={toggleMute}
                title={muted ? "Unmute microphone" : "Mute microphone"}
                aria-label={muted ? "Unmute microphone" : "Mute microphone"}
              >
                <CallIcon name={muted ? "mute" : "unmute"} />
              </button>

              <button
                type="button"
                className={`pill-btn ${speakerMuted ? "is-off" : ""}`}
                onClick={toggleSpeaker}
                title={speakerMuted ? "Unmute speaker" : "Mute speaker"}
                aria-label={speakerMuted ? "Unmute speaker" : "Mute speaker"}
              >
                <CallIcon name={speakerMuted ? "speakerOff" : "speaker"} />
              </button>

              {isVideo && (
                <>
                  <button
                    type="button"
                    className={`pill-btn ${cameraOff ? "is-off" : ""}`}
                    onClick={toggleCamera}
                    title={cameraOff ? "Turn camera on" : "Turn camera off"}
                    aria-label={cameraOff ? "Turn camera on" : "Turn camera off"}
                  >
                    <CallIcon name={cameraOff ? "cameraOff" : "cameraOn"} />
                  </button>

                  <button
                    type="button"
                    className="pill-btn"
                    onClick={switchCamera}
                    title="Switch camera"
                    aria-label="Switch camera"
                  >
                    <CallIcon name="flipCamera" />
                  </button>
                </>
              )}

              <button
                type="button"
                className="pill-btn call-end-pill-btn call-end-button"
                onClick={() => void respondToCall("end")}
                title="End call"
                aria-label="End call"
              >
                <CallIcon name="end" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MINIMIZED PICTURE-IN-PICTURE (PIP) CALL WIDGET */}
      {callActive && isMinimized && (
        <aside className="pip-call-widget" aria-label="Minimized active call">
          <div className="pip-media-area" onClick={() => setIsMinimized(false)}>
            {isVideo && remoteStream ? (
              <video ref={miniVideoRef} autoPlay playsInline muted aria-label="Mini remote stream" />
            ) : (
              <div className="pip-avatar-badge">
                <span>{counterpartyName.charAt(0).toUpperCase()}</span>
              </div>
            )}
            <div className="pip-overlay-info">
              <span className="pip-name">{counterpartyName}</span>
              <span className="pip-timer">{formatDuration(callDuration)}</span>
            </div>
          </div>
          <div className="pip-controls-row">
            <button
              type="button"
              className={`pip-icon-btn ${muted ? "is-off" : ""}`}
              onClick={toggleMute}
              title={muted ? "Unmute" : "Mute"}
              aria-label={muted ? "Unmute microphone" : "Mute microphone"}
            >
              <CallIcon name={muted ? "mute" : "unmute"} />
            </button>
            <button
              type="button"
              className="pip-icon-btn pip-expand-btn"
              onClick={() => setIsMinimized(false)}
              title="Expand to full call"
              aria-label="Expand call"
            >
              <CallIcon name="expand" />
            </button>
            <button
              type="button"
              className="pip-icon-btn pip-end-btn"
              onClick={() => void respondToCall("end")}
              title="End Call"
              aria-label="End call"
            >
              <CallIcon name="end" />
            </button>
          </div>
        </aside>
      )}

      {/* Hidden audio element for remote stream */}
      <audio ref={remoteAudioRef} autoPlay playsInline aria-hidden="true" />

      {/* Non-intrusive status notice */}
      {notice && !incomingCall && !outgoingCall && (
        <p className="call-status" role="status">
          {notice}
        </p>
      )}
      {error && <p className="call-error" role="alert">{error}</p>}
    </section>
  );
}

function callIdKey(call) {
  return call ? `${call.id}:${call.status}` : "";
}
