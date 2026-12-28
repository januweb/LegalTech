// Keep the default empty so Vercel can apply its /api rewrite.
const API_BASE = import.meta.env?.VITE_API_BASE_URL || "";
const SESSION_KEY = "legaltech.session";

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

const CONNECTION_ERROR_MESSAGE =
  "Could not connect to the backend. Check that Legal Tech is running and its API proxy is reachable.";

async function fetchApi(url, options) {
  try {
    return await fetch(url, options);
  } catch (error) {
    if (error?.name === "AbortError") throw error;
    if (error instanceof TypeError) {
      throw new ApiError(CONNECTION_ERROR_MESSAGE);
    }
    throw error;
  }
}

export function readSession() {
  const raw = window.sessionStorage.getItem(SESSION_KEY);
  if (!raw) return null;
  try {
    const session = JSON.parse(raw);
    return session?.token && session?.user ? session : null;
  } catch {
    window.sessionStorage.removeItem(SESSION_KEY);
    return null;
  }
}

export function saveSession(session) {
  window.sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

export function clearSession() {
  window.sessionStorage.removeItem(SESSION_KEY);
}

function authorizationHeaders(session, initial = {}) {
  const headers = new Headers(initial);
  if (session?.token) headers.set("Authorization", "Bearer " + session.token);
  return headers;
}

function handleUnauthorized(response, session, path) {
  if (
    response.status === 401
    && session?.token
    && !path.startsWith("/api/auth/")
  ) {
    window.dispatchEvent(new CustomEvent("legaltech:unauthorized"));
  }
}

function sanitizeAdvocateTerms(str) {
  if (typeof str !== "string") return str;
  return str
    .replace(/\bLawyers\b/g, "Advocates")
    .replace(/\blawyers\b/g, "advocates")
    .replace(/\bLawyer\b/g, "Advocate")
    .replace(/\blawyer\b/g, "advocate");
}

async function responseError(response) {
  const payload = await response.json().catch(() => null);
  const rawMsg = payload?.message || payload?.error || `Request failed (${response.status}).`;
  return new ApiError(
    sanitizeAdvocateTerms(rawMsg),
    response.status,
  );
}

export async function apiRequest(path, options = {}) {
  const { body, responseType, ...init } = options;
  const session = readSession();
  const headers = authorizationHeaders(session, init.headers || {});
  if (body !== undefined && !(body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetchApi(API_BASE + path, {
    ...init,
    headers,
    body: body === undefined || body instanceof FormData
      ? body
      : JSON.stringify(body),
  });

  handleUnauthorized(response, session, path);
  if (!response.ok) throw await responseError(response);
  if (responseType === "blob") return response.blob();
  if (response.status === 204) return null;
  const contentType = response.headers.get("content-type") || "";
  return contentType.includes("application/json") ? response.json() : response;
}

export function apiGet(path) {
  return apiRequest(path);
}

export function apiGetBlob(path) {
  return apiRequest(path, { responseType: "blob" });
}

export function apiPost(path, body, options = {}) {
  return apiRequest(path, { ...options, method: "POST", body });
}

export function apiPut(path, body) {
  return apiRequest(path, { method: "PUT", body });
}

export async function apiPostStream(path, body, onEvent, signal) {
  const session = readSession();
  const headers = authorizationHeaders(
    session,
    { "Content-Type": "application/json" },
  );
  const response = await fetchApi(API_BASE + path, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
    signal,
  });
  handleUnauthorized(response, session, path);
  if (!response.ok) throw await responseError(response);
  if (!response.body) throw new ApiError("Streaming is unavailable in this browser.");

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  const consumeFrame = (frame) => {
    let eventName = "message";
    const dataLines = [];
    for (const line of frame.split(/\r\n|\r|\n/)) {
      if (!line || line.startsWith(":")) continue;
      const separator = line.indexOf(":");
      const field = separator < 0 ? line : line.slice(0, separator);
      const value = separator < 0 ? "" : line.slice(separator + 1).replace(/^ /, "");
      if (field === "event") eventName = value;
      if (field === "data") dataLines.push(value);
    }
    if (!dataLines.length) return;
    let data;
    try {
      data = JSON.parse(dataLines.join("\n"));
    } catch {
      throw new ApiError("The AI stream returned invalid data.");
    }
    if (eventName === "error") {
      throw new ApiError(data.message || "The AI request failed.");
    }
    onEvent(eventName, data);
  };
  while (true) {
    const { done, value } = await reader.read();
    buffer += decoder.decode(value || new Uint8Array(), { stream: !done });
    let separator;
    while ((separator = /\r\n\r\n|\n\n|\r\r/.exec(buffer)) !== null) {
      const frame = buffer.slice(0, separator.index);
      buffer = buffer.slice(separator.index + separator[0].length);
      consumeFrame(frame);
    }
    if (done) {
      if (buffer.trim()) consumeFrame(buffer.trim());
      break;
    }
  }
}

export function apiDelete(path) {
  return apiRequest(path, { method: "DELETE" });
}

export function apiUpload(path, formData) {
  return apiRequest(path, { method: "POST", body: formData });
}

export async function downloadFile(path, fallbackName) {
  const blob = await apiRequest(path, { responseType: "blob" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fallbackName;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
