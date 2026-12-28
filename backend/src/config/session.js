import connectPgSimple from 'connect-pg-simple';
import session from 'express-session';
import { env } from './env.js';

const PgSession = connectPgSimple(session);
const COOKIE_NAME = 'freshbasket.sid';
const COOKIE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export function createSessionStore(pool) {
  return new PgSession({
    pool,
    tableName: 'user_sessions',
    createTableIfMissing: false,
    pruneSessionInterval: 15 * 60,
  });
}

export function createSessionMiddleware({ store, secret = env.sessionSecret } = {}) {
  if (typeof secret !== 'string' || secret.length < 32) {
    throw new Error('SESSION_SECRET must contain at least 32 characters.');
  }
  return session({
    name: COOKIE_NAME,
    secret,
    store,
    resave: false,
    saveUninitialized: false,
    rolling: true,
    cookie: {
      httpOnly: true,
      secure: env.cookieSecure ? true : 'auto',
      sameSite: 'lax',
      maxAge: COOKIE_MAX_AGE_MS,
      path: '/',
    },
  });
}

export const sessionCookieName = COOKIE_NAME;
