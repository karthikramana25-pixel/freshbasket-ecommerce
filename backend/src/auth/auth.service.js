import argon2 from 'argon2';
import { AppError } from '../middleware/appError.js';

const PASSWORD_OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
};

function publicUser(row) {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    phone: row.phone,
    role: row.role,
  };
}

export function createAuthService(pool) {
  return {
    async register({ name, email, phone, password }) {
      const passwordHash = await argon2.hash(password, PASSWORD_OPTIONS);
      try {
        const result = await pool.query(
          `INSERT INTO users (name, email, phone, password_hash)
           VALUES ($1, $2, $3, $4)
           RETURNING id, name, email, phone, role`,
          [name, email, phone, passwordHash],
        );
        return publicUser(result.rows[0]);
      } catch (error) {
        if (error.code === '23505' && error.constraint === 'users_email_key') {
          throw new AppError(409, 'EMAIL_ALREADY_REGISTERED', 'An account with this email already exists.');
        }
        throw error;
      }
    },

    async login({ email, password }) {
      const result = await pool.query(
        `SELECT id, name, email, phone, role, password_hash, is_active
         FROM users WHERE email = $1`,
        [email],
      );
      const row = result.rows[0];
      if (!row || !row.is_active) return null;

      let matches = false;
      try {
        matches = await argon2.verify(row.password_hash, password);
      } catch {
        // Treat malformed stored hashes as invalid credentials without exposing storage details.
      }
      return matches ? publicUser(row) : null;
    },

    async getUser(userId) {
      const result = await pool.query(
        `SELECT id, name, email, phone, role
         FROM users WHERE id = $1 AND is_active = true`,
        [userId],
      );
      return result.rows[0] ? publicUser(result.rows[0]) : null;
    },
  };
}
