import { AppError } from '../middleware/appError.js';

const EMAIL_PATTERN = /^[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i;

function fail(details) {
  throw new AppError(422, 'VALIDATION_ERROR', 'Please check the highlighted fields.', details);
}

function clean(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function bodyObject(body) {
  return body && typeof body === 'object' && !Array.isArray(body) ? body : {};
}

function validateEmail(value, details) {
  const email = clean(value).toLowerCase();
  if (!email || email.length > 254 || !EMAIL_PATTERN.test(email)) {
    details.push({ field: 'email', message: 'Enter a valid email address.' });
  }
  return email;
}

export function validateRegistration(request, response, next) {
  try {
    const body = bodyObject(request.body);
    const details = [];
    const name = clean(body.name);
    const email = validateEmail(body.email, details);
    const password = typeof body.password === 'string' ? body.password : '';
    const phone = clean(body.phone) || null;

    if (!name || name.length > 120) details.push({ field: 'name', message: 'Enter your name (up to 120 characters).' });
    if (password.length < 12 || password.length > 128) {
      details.push({ field: 'password', message: 'Password must be between 12 and 128 characters.' });
    }
    if (phone && phone.length > 20) details.push({ field: 'phone', message: 'Phone must be 20 characters or fewer.' });
    if (details.length) fail(details);

    request.validatedAuth = { name, email, password, phone };
    next();
  } catch (error) {
    next(error);
  }
}

export function validateLogin(request, response, next) {
  try {
    const body = bodyObject(request.body);
    const details = [];
    const email = validateEmail(body.email, details);
    const password = typeof body.password === 'string' ? body.password : '';
    if (!password || password.length > 128) details.push({ field: 'password', message: 'Enter your password.' });
    if (details.length) fail(details);

    request.validatedAuth = { email, password };
    next();
  } catch (error) {
    next(error);
  }
}
