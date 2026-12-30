import { createContext, useContext, useEffect, useState } from 'react';

const AuthContext = createContext(null);
const API_ROOT = '/api/auth';
let bootstrapPromise;

async function readResponse(response) {
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(payload?.error?.message || 'The request could not be completed. Please try again.');
    error.status = response.status;
    error.code = payload?.error?.code;
    error.fieldErrors = Object.fromEntries((payload?.error?.details || []).map((item) => [item.field, item.message]));
    throw error;
  }
  return payload.data;
}

async function requestCsrf() {
  const response = await fetch(`${API_ROOT}/csrf`, { credentials: 'include', cache: 'no-store' });
  return readResponse(response);
}

async function bootstrapAuth() {
  const csrf = await requestCsrf();
  const response = await fetch(`${API_ROOT}/me`, { credentials: 'include', cache: 'no-store' });
  if (response.status === 401) return { csrfToken: csrf.csrfToken, user: null };
  const current = await readResponse(response);
  return { csrfToken: csrf.csrfToken, user: current.user };
}

async function authRequest(path, body, csrfToken) {
  const response = await fetch(`${API_ROOT}/${path}`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
    body: JSON.stringify(body),
  });
  return readResponse(response);
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [csrfToken, setCsrfToken] = useState(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState('');

  useEffect(() => {
    let active = true;
    if (!bootstrapPromise) {
      bootstrapPromise = bootstrapAuth().catch((error) => {
        bootstrapPromise = null;
        throw error;
      });
    }
    bootstrapPromise.then((state) => {
      if (!active) return;
      setUser(state.user);
      setCsrfToken(state.csrfToken);
      setAuthError('');
      setLoading(false);
    }).catch((error) => {
      if (!active) return;
      setAuthError(error.message);
      setLoading(false);
    });
    return () => { active = false; };
  }, []);

  async function getCsrfToken() {
    if (csrfToken) return csrfToken;
    const result = await requestCsrf();
    setCsrfToken(result.csrfToken);
    return result.csrfToken;
  }

  async function login(credentials) {
    const result = await authRequest('login', credentials, await getCsrfToken());
    setUser(result.user);
    setCsrfToken(result.csrfToken);
    setAuthError('');
    return result.user;
  }

  async function register(details) {
    const result = await authRequest('register', details, await getCsrfToken());
    setUser(result.user);
    setCsrfToken(result.csrfToken);
    setAuthError('');
    return result.user;
  }

  async function logout() {
    await authRequest('logout', {}, await getCsrfToken());
    setUser(null);
    setCsrfToken(null);
    bootstrapPromise = null;
  }

  return (
    <AuthContext.Provider value={{ user, loading, authError, csrfToken, getCsrfToken, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}
