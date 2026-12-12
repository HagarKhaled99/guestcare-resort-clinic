// =============================================================
//  One place for every call to the Spring Boot backend (owner: Hagar).
//
//  The backend is used only when REACT_APP_API_URL is set, e.g. in ".env.local":
//      REACT_APP_API_URL=http://localhost:8080
//  Without it the app runs in demo mode (data in the browser), so the
//  frontend still works when the backend is not running.
// =============================================================

const TOKEN_KEY = 'resortClinicToken';

export const getApiUrl = () => (process.env.REACT_APP_API_URL || '').replace(/\/+$/, '');
export const isBackendEnabled = () => Boolean(getApiUrl());

// The JWT token lives in sessionStorage, like the user: closing the browser logs out.
export const getToken = () => sessionStorage.getItem(TOKEN_KEY);
export const setToken = (token) => sessionStorage.setItem(TOKEN_KEY, token);
export const clearToken = () => sessionStorage.removeItem(TOKEN_KEY);

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

const parseJson = (text) => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};

/**
 * apiFetch('/api/patients')                                  -> GET with the token
 * apiFetch('/api/patients', { method: 'POST', body: {...} }) -> JSON body
 * apiFetch('/api/auth/login', { ..., auth: false })          -> no token
 * apiFetch('/api/intake-scans', { method: 'POST', body: formData }) -> file upload (multipart)
 * Throws ApiError with the backend's message (e.g. "Wrong username or password.").
 */
export async function apiFetch(path, { method = 'GET', body, auth = true } = {}) {
  const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
  const headers = isForm ? {} : { 'Content-Type': 'application/json' }; // the browser sets the multipart boundary
  const token = getToken();
  if (auth && token) headers.Authorization = `Bearer ${token}`;

  let response;
  try {
    response = await fetch(`${getApiUrl()}${path}`, {
      method,
      headers,
      body: body === undefined || isForm ? body : JSON.stringify(body),
    });
  } catch {
    throw new ApiError('Cannot reach the server. Is the backend running?', 0);
  }

  const text = response.status === 204 ? '' : await response.text();
  const data = text ? parseJson(text) : null;

  if (!response.ok) {
    throw new ApiError((data && data.message) || `Request failed (${response.status}).`, response.status);
  }
  return data;
}

// ---------- Shared by the stores that load their data from the database ----------
export const DATA_CHANGED = 'clinic-data-changed';
export const SYNC_ERROR = 'clinic-sync-error';

/** A store got new data from the database: pages that use useClinicData() draw again. */
export const notifyDataChanged = () => window.dispatchEvent(new Event(DATA_CHANGED));

/** Loading or saving failed: the Layout shows the message (e.g. "Cannot reach the server."). */
export const notifySyncError = (error) =>
  window.dispatchEvent(new CustomEvent(SYNC_ERROR, { detail: error?.message || String(error) }));

/** "2026-12-04T10:15:00" -> { date: "2026-12-04", time: "10:15" } */
export const splitDateTime = (value) => {
  const text = String(value || '');
  return { date: text.slice(0, 10), time: text.slice(11, 16) };
};
