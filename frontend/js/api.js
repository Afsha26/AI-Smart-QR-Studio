// api.js — reusable functions for communicating with the FastAPI backend
// Provides: generateAITheme, generateAIContent, validateURL, analyzeQR, downloadQR
// Uses async/await and central request helper with timeout and error handling

const DEFAULT_TIMEOUT = 15000; // ms
// Local backend — uncomment while developing against your local API.
// const API_BASE = 'http://127.0.0.1:8000';

// Deployed Render backend.
const API_BASE = 'https://ai-smart-qr-studio.onrender.com';

// Helper: central fetch wrapper with JSON handling, timeout, and errors
async function request(path, { method = 'GET', body = null, headers = {}, timeout = DEFAULT_TIMEOUT, expectBlob = false } = {}) {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeout);

  const opts = { method, headers: { ...headers }, signal: controller.signal };
  if (body != null) {
    if (body instanceof FormData) {
      opts.body = body; // browser sets correct headers
    } else if (typeof body === 'string' || body instanceof Blob) {
      opts.body = body;
    } else {
      opts.headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(body);
    }
  }

  try {
    const res = await fetch(path, opts);
    clearTimeout(id);
    if (!res.ok) {
      // Try to parse JSON error message when available
      let errText = `${res.status} ${res.statusText}`;
      try { const json = await res.json(); if (json && json.error) errText = json.error; } catch (_) {}
      const err = new Error(`Request failed: ${errText}`);
      err.status = res.status;
      throw err;
    }

    if (expectBlob) return await res.blob();

    // default: parse JSON, but fall back to text
    const ctype = res.headers.get('content-type') || '';
    if (ctype.includes('application/json')) return await res.json();
    return await res.text();
  } catch (err) {
    // Normalize AbortError to a clearer message
    if (err.name === 'AbortError') throw new Error('Request timed out');
    throw err;
  }
}

// generateAITheme: ask backend for a theme suggestion based on a prompt
// POST /ai/theme { prompt }
export async function generateAITheme(prompt) {
  if (!prompt) throw new Error('generateAITheme requires a prompt');
  try {
    const res = await request(`${API_BASE}/ai/theme`, { method: 'POST', body: { prompt } });
    if (!res?.success || !res.data) throw new Error(res?.error || 'AI theme generation failed');
    return res.data;
  } catch (err) {
    console.error('generateAITheme error', err);
    throw err;
  }
}

// generateAIContent: ask backend to create content (title/tagline/CTA) for a QR
// POST /ai/content { prompt, type }
export async function generateAIContent(prompt, type = 'default') {
  if (!prompt) throw new Error('generateAIContent requires a prompt');
  try {
    const res = await request(`${API_BASE}/ai/content`, { method: 'POST', body: { prompt, type } });
    return res; // expected: { title, tagline, cta, content }
  } catch (err) {
    console.error('generateAIContent error', err);
    throw err;
  }
}

// validateInput: validate a QR payload using the backend dispatcher
// POST /validator { type, value }
export async function validateInput(type, value) {
  if (!type) throw new Error('validateInput requires a qr type');
  if (value == null) throw new Error('validateInput requires a value');
  try {
    const res = await request(`${API_BASE}/validator/`, { method: 'POST', body: { type, value } });
    return res; // expected: { valid, normalized, issues }
  } catch (err) {
    console.error('Unable to validate input.', err);
    throw err;
  }
}

// Phase 1 compatibility adapter: the current backend accepts only { type, value }.
// Keep structured form data at the frontend boundary and convert it here until
// Phase 2 updates the backend contract to accept structured data.
export function toLegacyValidationRequest(type, data, payload = '') {
  const optional = (value) => value == null ? '' : String(value);
  switch (type) {
    case 'url': return { type: 'url', value: optional(data.url) };
    case 'text': return { type: 'text', value: optional(data.text) };
    case 'email': return { type: 'email', value: optional(data.address) };
    case 'phone': return { type: 'phone', value: optional(data.number) };
    case 'sms':
      return { type: 'sms', value: data.message ? `${data.number}|${data.message}` : optional(data.number) };
    case 'wifi':
      return {
        type: 'wifi',
        // The legacy backend's NOPASS branch accepts the SSID as a scalar.
        value: data.encryption === 'NOPASS'
          ? optional(data.ssid)
          : `${optional(data.ssid)}|${optional(data.password)}|${optional(data.encryption)}`,
      };
    case 'whatsapp':
      return { type: 'whatsapp', value: data.message ? `${data.number}|${data.message}` : optional(data.number) };
    case 'maps': return { type: 'url', value: payload };
    case 'contact': return { type: 'vcard', value: payload };
    case 'social': return { type: 'social', value: `${optional(data.platform)}:${optional(data.handle)}` };
    default: return { type, value: payload };
  }
}

export async function validateStructuredInput(type, data, payload = '') {
  // The legacy scalar contract uses delimiters for multi-field values. Refuse
  // values it cannot represent faithfully instead of validating truncated data.
  if (['sms', 'whatsapp'].includes(type) && data.message?.includes('|')) {
    return { valid: false, normalized: null, issues: ['invalid_message'] };
  }
  if (type === 'wifi' && (data.ssid?.includes('|') || data.password?.includes('|'))) {
    return { valid: false, normalized: null, issues: ['invalid_wifi'] };
  }
  const request = toLegacyValidationRequest(type, data, payload);
  return validateInput(request.type, request.value);
}

// validateURL: validate and sanitize a URL using backend rules
export async function validateURL(url) {
  return validateInput('url', url);
}

// analyzeQR: send QR payload and design options to backend to evaluate scan quality
// POST /analysis/quality { payload, options }
export async function analyzeQR(payload, options = {}) {
  if (payload == null) throw new Error('analyzeQR requires a payload');
  try {
    const res = await request(`${API_BASE}/analysis/quality`, { method: 'POST', body: { payload, options } });
    return res; // expected: { contrast, moduleSize, logoImpact, score }
  } catch (err) {
    console.error('analyzeQR error', err);
    throw err;
  }
}

// downloadQR: request the backend to render and return a downloadable QR (svg/png)
// POST /download with { payload, format, options } and returns a Blob
export async function downloadQR(payload, format = 'png', options = {}) {
  if (payload == null) throw new Error('downloadQR requires a payload');
  const supported = ['png', 'svg'];
  if (!supported.includes(format)) throw new Error(`Unsupported format ${format}`);
  try {
    // expect a binary response
    const blob = await request(`${API_BASE}/download/`, { method: 'POST', body: { payload, format, options }, expectBlob: true, headers: { Accept: '*/*' } });
    return blob; // caller can save via URL.createObjectURL or other means
  } catch (err) {
    console.error('downloadQR error', err);
    throw err;
  }
}

// Convenience: save a blob to disk by triggering a download
export function saveBlob(blob, filename = 'aiqr.png') {
  if (!(blob instanceof Blob)) throw new Error('saveBlob requires a Blob');
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.style.display = 'none';
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

// Default export with all helpers
export default {
  generateAITheme,
  generateAIContent,
  validateURL,
  analyzeQR,
  downloadQR,
  saveBlob,
};
