import { useCallback, useEffect, useRef, useState } from "react";
import { apiGet, apiPost } from "./api.js";

function CallIcon({ name }) {
  const paths = {
    audio: <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7l.5 2.7a2 2 0 0 1-.6 1.8L7.7 9.5a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 1.8-.6l2.7.5a2 2 0 0 1 1.7 1.8Z" />,
    video: <><rect x="3" y="6" width="13" height="12" rx="2" /><path d="m16 10 5-3v10l-5-3" /></>,
    accept: <><path d="m5 12 4 4L19 6" /><circle cx="12" cy="12" r="10" /></>,
    reject: <><path d="m7 7 10 10M17 7 7 17" /><circle cx="12" cy="12" r="10" /></>,
    mute: <><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" /><path d="M19 10v2a7 7 0 0 1-12 5M5 10v2a7 7 0 0 0 7 7v3m-7-1 14-14" /></>,
    unmute: <><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" /><path d="M19 10v2a7 7 0 0 1-14 0v-2m7 9v3m-4 0h8" /></>,
    cameraOff: <><path d="m3 3 18 18M10.6 6H14a2 2 0 0 1 2 2v1l5-3v12l-3.3-2" /><path d="M6 6.3A2 2 0 0 0 3 8v8a2 2 0 0 0 2 2h9" /></>,
    cameraOn: <><rect x="3" y="6" width="13" height="12" rx="2" /><path d="m16 10 5-3v10l-5-3" /></>,
    end: <><path d="M3 16.2c5-4.8 13-4.8 18 0l-2.8 3.2a1 1 0 0 1-1.3.2L14 17.5a1 1 0 0 1-.5-1v-1a10 10 0 0 0-3 0v1a1 1 0 0 1-.5 1l-2.9 2.1a1 1 0 0 1-1.3-.2L3 16.2Z" /></>,
  };
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      {paths[name]}
    </svg>
  );
}

function callError(error) {
  if (error?.name === "NotAllowedError" || error?.name === "PermissionDeniedError") {
    return "Allow microphone and camera access in your browser to place or answer this call.";
  }
  if (error?.name === "NotFoundError" || error?.name === "DevicesNotFoundError") {
    return "No compatible microphone or camera was found for this call.";
  }
  if (error?.name === "NotReadableError") {
    return "The microphone or camera is already in use or unavailable.";
  }
  return error?.message || "The call could not be connected. Check your network and try again.";
}

export default function CaseCallControls({ caseId, currentUserId, counterpartyName }) {
  const [calls, setCalls] = useState([]);
  const [currentCall, setCurrentCall] = useState(null);
  const [iceServers, setIceServers] = useState([]);
  const [localStream, setLocalStream] = useState(null);
  const [remoteStream, setRemoteStream] = useState(null);
  const [muted, setMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [connectionState, setConnectionState] = useState("");
  const peerRef = useRef(null);
  const localStreamRef = useRef(null);
  const remoteStreamRef = useRef(null);
  const remoteVideoRef = useRef(null);
  const localVideoRef = useRef(null);
  const pendingCandidatesRef = useRef([]);
  const startedCallsRef = useRef(new Set());
  const lastSignalRef = useRef(new Map());
  const currentCallRef = useRef(null);

  useEffect(() => {
    currentCallRef.current = currentCall;
  }, [currentCall]);

  const releaseMedia = useCallback(() => {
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
      throw new Error("WebRTC calling is not supported by this browser.");
    }
    const peer = new PeerConnection({ iceServers });
    peerRef.current = peer;
    localStreamRef.current?.getTracks().forEach((track) => {
      peer.addTrack(track, localStreamRef.current);
    });
    peer.ontrack = (event) => {
      const stream = event.streams[0];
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
        setError("The call connection failed. Check your network or TURN server configuration.");
      } else if (state === "disconnected") {
        setNotice("Call connection interrupted. Attempting to reconnect…");
      } else if (state === "connected") {
        setNotice("");
        setError("");
      }
    };
    return peer;
  }, [iceServers, signal]);

  const setMedia = useCallback(async (mediaType) => {
    if (!window.isSecureContext) {
      throw new Error("Calls require a secure HTTPS connection (localhost is allowed for development).");
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error("This browser does not support microphone and camera access for calls.");
    }
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: true,
      video: mediaType === "video",
    });
    localStreamRef.current = stream;
    setLocalStream(stream);
    setMuted(false);
    setCameraOff(false);
    return stream;
  }, []);

  const startOutgoingPeer = useCallback(async (call) => {
    if (startedCallsRef.current.has(call.id)) return;
    startedCallsRef.current.add(call.id);
    try {
      const peer = createPeer(call.id);
      const offer = await peer.createOffer();
      await peer.setLocalDescription(offer);
      await signal(call.id, "offer", peer.localDescription.toJSON());
      setNotice("Calling. Waiting for the other participant to connect…");
    } catch (requestError) {
      setError(callError(requestError));
      try {
        await apiPost(`/api/complaints/${caseId}/calls/${call.id}/action`, { action: "end" });
      } catch {
        setNotice("The call could not be ended on the server. It will expire when the other participant checks status.");
      }
      releaseMedia();
    }
  }, [caseId, createPeer, releaseMedia, signal]);

  useEffect(() => {
    if (currentCall?.caller_id === currentUserId && currentCall.status === "accepted") {
      void startOutgoingPeer(currentCall);
    }
  }, [currentCall, currentUserId, startOutgoingPeer]);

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
            return refreshed || previous;
          }
          return (result.calls || []).find(
            (call) => call.recipient_id === currentUserId && call.status === "ringing",
          ) || null;
        });
      } catch (requestError) {
        if (active && requestError.status !== 401 && requestError.status !== 403) {
          setError(requestError.message || "Call status could not be refreshed.");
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

  useEffect(() => {
    if (localVideoRef.current && localStream) localVideoRef.current.srcObject = localStream;
  }, [localStream]);
  useEffect(() => {
    if (remoteVideoRef.current && remoteStream) remoteVideoRef.current.srcObject = remoteStream;
  }, [remoteStream]);

  useEffect(() => () => {
    const call = currentCallRef.current;
    if (call && ["ringing", "accepted"].includes(call.status)) {
      void apiPost(
        `/api/complaints/${caseId}/calls/${call.id}/action`,
        { action: "end" },
      ).catch(() => {});
    }
    peerRef.current?.close();
    localStreamRef.current?.getTracks().forEach((track) => track.stop());
    remoteStreamRef.current?.getTracks().forEach((track) => track.stop());
  }, [caseId]);

  useEffect(() => {
    if (currentCall && ["ended", "rejected", "missed"].includes(currentCall.status)) {
      releaseMedia();
      setNotice(
        currentCall.status === "rejected" ? "The call was declined."
          : currentCall.status === "missed" ? "The call was not answered."
            : "The call has ended.",
      );
      const timer = window.setTimeout(() => {
        setCurrentCall((previous) => previous?.id === currentCall.id ? null : previous);
        setNotice("");
      }, 5000);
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
        setNotice("Connecting call…");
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
    tracks.forEach((track) => { track.enabled = !nextMuted; });
    setMuted(nextMuted);
  };

  const toggleCamera = () => {
    const tracks = localStreamRef.current?.getVideoTracks() || [];
    const nextOff = !cameraOff;
    tracks.forEach((track) => { track.enabled = !nextOff; });
    setCameraOff(nextOff);
  };

  const incomingCall = currentCall?.recipient_id === currentUserId
    && currentCall.status === "ringing";
  const callActive = currentCall?.status === "accepted";

  return (
    <section className="case-call-panel" aria-label="Audio and video calls">
      <div className="case-call-actions">
        <button type="button" className="call-icon-button" onClick={() => void startCall("audio")}
          disabled={Boolean(currentCall && ["ringing", "accepted"].includes(currentCall.status))}
          title="Start audio call" aria-label="Start audio call">
          <CallIcon name="audio" />
        </button>
        <button type="button" className="call-icon-button" onClick={() => void startCall("video")}
          disabled={Boolean(currentCall && ["ringing", "accepted"].includes(currentCall.status))}
          title="Start video call" aria-label="Start video call">
          <CallIcon name="video" />
        </button>
        {callActive && (
          <>
            <button type="button" className={`call-icon-button ${muted ? "is-muted" : ""}`}
              onClick={toggleMute} title={muted ? "Unmute microphone" : "Mute microphone"}
              aria-label={muted ? "Unmute microphone" : "Mute microphone"}>
              <CallIcon name={muted ? "mute" : "unmute"} />
            </button>
            {currentCall.media_type === "video" && (
              <button type="button" className={`call-icon-button ${cameraOff ? "is-muted" : ""}`}
                onClick={toggleCamera} title={cameraOff ? "Turn camera on" : "Turn camera off"}
                aria-label={cameraOff ? "Turn camera on" : "Turn camera off"}>
                <CallIcon name={cameraOff ? "cameraOff" : "cameraOn"} />
              </button>
            )}
            <button type="button" className="call-icon-button call-end-button"
              onClick={() => void respondToCall("end")} title="End call" aria-label="End call">
              <CallIcon name="end" />
            </button>
          </>
        )}
      </div>

      {incomingCall && (
        <div className="incoming-call-banner" role="alert">
          <span>{counterpartyName} is requesting an {currentCall.media_type} call.</span>
          <div className="incoming-call-actions">
            <button type="button" className="call-icon-button accept-call-button"
              onClick={() => void respondToCall("accept")} title="Accept call" aria-label="Accept call">
              <CallIcon name="accept" />
            </button>
            <button type="button" className="call-icon-button call-end-button"
              onClick={() => void respondToCall("reject")} title="Reject call" aria-label="Reject call">
              <CallIcon name="reject" />
            </button>
          </div>
        </div>
      )}
      {(connectionState || notice) && (
        <p className="call-status" role="status">{connectionState || notice}</p>
      )}
      {!iceServers.some((server) => server.urls?.some((url) => url.startsWith("turn:") || url.startsWith("turns:")))
        && <p className="call-network-note">TURN is not configured. Calls may fail across restrictive networks.</p>}
      {error && <p className="call-error" role="alert">{error}</p>}
      {(localStream || remoteStream) && (
        <div className="call-media-grid">
          {currentCall?.media_type === "video" && localStream && (
            <video ref={localVideoRef} autoPlay playsInline muted aria-label="Your camera preview" />
          )}
          {currentCall?.media_type === "video" && remoteStream && (
            <video ref={remoteVideoRef} autoPlay playsInline aria-label={`${counterpartyName} video`} />
          )}
          {currentCall?.media_type === "audio" && remoteStream && (
            <audio ref={remoteVideoRef} autoPlay aria-label={`${counterpartyName} audio`} />
          )}
        </div>
      )}
    </section>
  );
}

function callIdKey(call) {
  return call ? `${call.id}:${call.status}` : "";
}
