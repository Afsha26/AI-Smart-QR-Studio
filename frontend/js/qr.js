// QR generator module migrated to `qr-code-styling`
// Exports: QRGenerator class and a default `init` helper
import { analyzeQR, generateAITheme, validateInput, toLegacyValidationRequest, validateStructuredInput } from "./api.js";

export const QR_FORM_FIELDS = {
  url: [{ name: 'url', label: 'Website URL', type: 'url', required: true, placeholder: 'https://example.com' }],
  text: [{ name: 'text', label: 'Text content', type: 'textarea', required: true, placeholder: 'Enter the text to encode' }],
  email: [
    { name: 'address', label: 'Email address', type: 'email', required: true, placeholder: 'name@example.com' },
    { name: 'subject', label: 'Subject', type: 'text', placeholder: 'Optional email subject' },
    { name: 'body', label: 'Body', type: 'textarea', placeholder: 'Optional email message' },
  ],
  phone: [{ name: 'number', label: 'Phone number', type: 'tel', required: true, placeholder: '+14155550123' }],
  sms: [
    { name: 'number', label: 'Phone number', type: 'tel', required: true, placeholder: '+14155550123' },
    { name: 'message', label: 'Message', type: 'textarea', placeholder: 'Optional SMS message' },
  ],
  wifi: [
    { name: 'ssid', label: 'Network name (SSID)', type: 'text', required: true, placeholder: 'Your WiFi network name' },
    { name: 'encryption', label: 'Encryption type', type: 'select', required: true, options: ['WPA', 'WPA2', 'WPA3', 'WEP', 'NOPASS'] },
    { name: 'password', label: 'Password', type: 'password', placeholder: 'At least 8 characters for secured networks' },
    { name: 'hidden', label: 'Hidden network', type: 'checkbox' },
  ],
  whatsapp: [
    { name: 'number', label: 'WhatsApp phone number', type: 'tel', required: true, placeholder: '14155550123' },
    { name: 'message', label: 'Message', type: 'textarea', placeholder: 'Optional WhatsApp message' },
  ],
  maps: [{ name: 'query', label: 'Place or search query', type: 'text', required: true, placeholder: 'New Delhi' }],
  contact: [
    { name: 'full_name', label: 'Full name', type: 'text', required: true, placeholder: 'Asha Rao' },
    { name: 'phone', label: 'Phone', type: 'tel', placeholder: '+14155550123' },
    { name: 'email', label: 'Email', type: 'email', placeholder: 'asha@example.com' },
    { name: 'organization', label: 'Organization', type: 'text', placeholder: 'Company or organization' },
    { name: 'website', label: 'Website', type: 'url', placeholder: 'https://example.com' },
    { name: 'address', label: 'Address', type: 'textarea', placeholder: 'Street, city, region' },
  ],
  social: [
    { name: 'platform', label: 'Platform', type: 'select', required: true, options: ['instagram', 'facebook', 'x', 'twitter', 'linkedin', 'github', 'youtube'] },
    { name: 'handle', label: 'Username or handle', type: 'text', required: true, placeholder: 'myhandle' },
  ],
};

const trimValue = (value) => String(value ?? '').trim();
const escapeWifiField = (value) => String(value ?? '').replace(/[\\;,:]/g, (character) => `\\${character}`);
const escapeVCardField = (value) => String(value ?? '')
  .replace(/\\/g, '\\\\')
  .replace(/\r\n|\r|\n/g, '\\n')
  .replace(/([,;])/g, '\\$1');

export function collectQrData(type, form) {
  const read = (name) => {
    const field = form?.elements?.namedItem?.(name) || form?.elements?.[name];
    if (!field) return '';
    return field.type === 'checkbox' ? Boolean(field.checked) : field.value;
  };
  const optional = (name) => trimValue(read(name)) || null;

  switch (type) {
    case 'url': return { url: trimValue(read('url')) };
    case 'text': return { text: String(read('text') ?? '') };
    case 'email': return { address: trimValue(read('address')), subject: optional('subject'), body: optional('body') };
    case 'phone': return { number: trimValue(read('number')) };
    case 'sms': return { number: trimValue(read('number')), message: optional('message') };
    case 'wifi': return {
      ssid: trimValue(read('ssid')),
      password: optional('password'),
      encryption: trimValue(read('encryption')).toUpperCase(),
      hidden: Boolean(read('hidden')),
    };
    case 'whatsapp': return { number: trimValue(read('number')), message: optional('message') };
    case 'maps': return { query: trimValue(read('query')) };
    case 'contact': return {
      full_name: trimValue(read('full_name')),
      phone: optional('phone'),
      email: optional('email'),
      organization: optional('organization'),
      website: optional('website'),
      address: optional('address'),
    };
    case 'social': return { platform: trimValue(read('platform')).toLowerCase(), handle: trimValue(read('handle')) };
    default: return {};
  }
}

function renderField(field, value, type) {
  const id = `qr-${type}-${field.name.replaceAll('_', '-')}`;
  const required = field.required ? ' required' : '';
  const optional = field.required ? '' : ' <span class="field-optional">(optional)</span>';
  if (field.type === 'checkbox') {
    return `<div class="dynamic-field dynamic-field-checkbox"><input id="${id}" name="${field.name}" type="checkbox"${value ? ' checked' : ''}><label for="${id}">${field.label}</label></div>`;
  }
  if (field.type === 'select') {
    const options = field.options.map((option) => `<option value="${option}"${value === option ? ' selected' : ''}>${option}</option>`).join('');
    return `<div class="dynamic-field"><label for="${id}">${field.label}${optional}</label><select id="${id}" name="${field.name}"${required}>${options}</select></div>`;
  }
  const placeholder = field.placeholder ? ` placeholder="${field.placeholder}"` : '';
  const safeValue = String(value ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const input = field.type === 'textarea'
    ? `<textarea id="${id}" name="${field.name}" rows="3"${placeholder}${required}>${safeValue}</textarea>`
    : `<input id="${id}" name="${field.name}" type="${field.type}" value="${safeValue}"${placeholder}${required}>`;
  return `<div class="dynamic-field"><label for="${id}">${field.label}${optional}</label>${input}</div>`;
}

const validationMessages = {
  invalid_url: 'Please enter a valid website URL.',
  unsupported_scheme: 'Only HTTP and HTTPS links are supported.',
  local_host: 'Localhost URLs cannot be used in QR codes.',
  invalid_email: 'Please enter a valid email address.',
  invalid_phone: 'Please enter a valid phone number.',
  empty_text: 'Please enter some text.',
  text_too_long: 'The text is too long for a QR code.',
  invalid_message: 'Please enter a valid message.',
  message_too_long: 'The message is too long.',
  invalid_sms: 'Please enter a valid SMS format.',
  invalid_whatsapp: 'Please enter a valid WhatsApp number.',
  invalid_wifi: 'Please check the WiFi configuration.',
  invalid_wifi_encryption: 'Please choose a supported WiFi encryption type.',
  invalid_wifi_password: 'Please enter a valid WiFi password.',
  empty_ssid: 'Please enter a WiFi network name.',
  invalid_vcard: 'Please enter a valid contact card.',
  invalid_coordinates: 'Please enter valid latitude and longitude values.',
  unsupported_platform: 'Please select a supported social media platform.',
  unsupported_type: 'This QR code type is not supported.',
  empty_username: 'Please enter a social media username.',
  invalid_social_username: 'Please enter a valid social media username.',
  invalid_hostname: 'Please enter a valid website hostname.',
  invalid_message: 'Please enter a valid message.',
  validation_unavailable: 'Could not check this input right now. Please try again.',
  invalid_validation_response: 'The validation service returned an unexpected response. Please try again.',
};

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getValidationMessage(issue) {
  return validationMessages[issue] || 'An unknown validation error occurred.';
}

function isValidationResponse(result) {
  return Boolean(
    result &&
    typeof result === 'object' &&
    !Array.isArray(result) &&
    typeof result.valid === 'boolean' &&
    Object.prototype.hasOwnProperty.call(result, 'normalized') &&
    (result.normalized === null || typeof result.normalized === 'string') &&
    Array.isArray(result.issues) &&
    result.issues.every((issue) => typeof issue === 'string')
  );
}

function updateValidationUI(result) {
  const statusEl = document.getElementById('validation-status');
  const listEl = document.getElementById('validation-list');

  if (!statusEl || !listEl) return;

  const valid = Boolean(result?.valid);
  const issues = Array.isArray(result?.issues) ? result.issues.filter(Boolean) : [];
  const normalized = result?.normalized ?? null;

  statusEl.innerHTML = valid
    ? '✔ Validation successful.'
    : '❌ Validation failed.';

  if (normalized != null && normalized !== '') {
    statusEl.innerHTML += `<br><br>Normalized value:<br>${escapeHtml(normalized)}`;
  }

  listEl.innerHTML = '';
  if (!valid) {
    issues.forEach((issue) => {
      const li = document.createElement('li');
      li.textContent = getValidationMessage(issue);
      listEl.appendChild(li);
    });
  }
}

function updateQualityUI(result) {
  const contrastEl = document.getElementById('quality-contrast');
  const sizeEl = document.getElementById('quality-size');
  const logoEl = document.getElementById('quality-logo');
  const scoreEl = document.getElementById('quality-score');
  const recommendationsEl = document.getElementById('quality-recommendations');

  if (!contrastEl || !sizeEl || !logoEl) return;

  if (result?.error) {
    contrastEl.innerHTML = 'Color contrast: <span class="muted">—</span>';
    sizeEl.innerHTML = 'QR pattern size: <span class="muted">—</span>';
    logoEl.innerHTML = 'Logo size: <span class="muted">—</span>';
    if (scoreEl) {
      scoreEl.innerHTML = 'Score: <span class="muted">—</span>';
    }
    if (recommendationsEl) {
      recommendationsEl.innerHTML = '';
      const li = document.createElement('li');
      li.textContent = 'Analysis unavailable.';
      recommendationsEl.appendChild(li);
    }
    return;
  }

  const contrast = result?.contrast || {};
  const module = result?.module || {};
  const logo = result?.logo || {};
  const recommendations = Array.isArray(result?.recommendations) ? result.recommendations.filter(Boolean) : [];

  const contrastText = contrast?.status ? `${contrast.status}${contrast.ratio ? ` (${contrast.ratio})` : ''}` : '—';
  const moduleText = module?.status || '—';
  const logoText = logo?.status || '—';
  const scoreText = result?.score != null ? `${result.score} / 100` : '—';

  contrastEl.innerHTML = `Color contrast: <span class="muted">${escapeHtml(contrastText)}</span>`;
  sizeEl.innerHTML = `QR pattern size: <span class="muted">${escapeHtml(moduleText)}</span>`;
  logoEl.innerHTML = `Logo size: <span class="muted">${escapeHtml(logoText)}</span>`;

  if (scoreEl) {
    scoreEl.innerHTML = `Score: <span class="muted">${escapeHtml(scoreText)}</span>`;
  }

  if (recommendationsEl) {
    recommendationsEl.innerHTML = '';
    if (recommendations.length) {
      recommendations.forEach((item) => {
        const li = document.createElement('li');
        li.textContent = item === 'Reduce logo size below 18%.'
          ? 'Try reducing the logo to 18% or smaller.'
          : item;
        recommendationsEl.appendChild(li);
      });
    } else {
      const li = document.createElement('li');
      li.textContent = 'This QR code should scan reliably.';
      recommendationsEl.appendChild(li);
    }
  }
}

class QRGenerator {
  constructor(options = {}) {
    this.formSelector = options.formSelector || '#qr-form';
    this.previewSelector = options.previewSelector || '#qr-preview';
    this.previewPlaceholder = options.previewPlaceholder || '.qr-canvas-placeholder';
    this.debounceMs = options.debounceMs || 250;
    this.size = Number(options.size) || 512;
    // instance of QRCodeStyling
    this.qrCode = null;
    this.logoDataUrl = null;
    this._logoUploadToken = 0;
    this._pendingLogoRemovalRender = null;
    this._lastEffectiveEcc = null;
    this._debounceTimer = null;
    this._generationToken = 0;
    this._validationCache = new Map();
    this._pendingValidations = new Map();
    this.explicitEcc = false;
    this._validateInput = options.validateInput || validateInput;
    this._validateStructuredInput = options.validateStructuredInput || (options.validateInput
      ? (type, data, payload) => {
        const request = toLegacyValidationRequest(type, data, payload);
        return this._validateInput(request.type, request.value);
      }
      : validateStructuredInput);
    this._analyzeQR = options.analyzeQR || analyzeQR;

    this._onGenerated = options.onGenerated || (() => {});
  }

  init() {
    this.form = document.querySelector(this.formSelector);
    this.previewEl = document.querySelector(this.previewSelector);
    if (!this.form || !this.previewEl) return;

    this._bindElements();
    this._attachEvents();
    this._renderTypeFields(this._renderedType);

    // create a container for the QR canvas/SVG and append QRCodeStyling once
    this._createPreviewContainer();

    // initial render
    this.generate();
  }

  _bindElements() {
    const f = this.form;
    this.typeEl = f.querySelector('#qr-type');
    this.dynamicFieldsEl = f.querySelector('#dynamic-fields');
    this._formDataByType = new Map();
    this._renderedType = this.typeEl?.value || 'text';
    this.sizeEl = f.querySelector('#size');
    this.fgColorEl = f.querySelector('#fg-color');
    this.bgColorEl = f.querySelector('#bg-color');
    this.gradientEl = f.querySelector('#gradient');
    this.dotStyleEl = f.querySelector('#dot-style');
    this.eyeStyleEl = f.querySelector('#eye-style');
    this.marginEl = f.querySelector('#margin');
    this.eccEl = f.querySelector('#ecc');
    this.logoInput = f.querySelector('#logo-upload');
    this.logoPreviewEl = f.querySelector('#logo-preview');
    this.removeLogoBtn = f.querySelector('#remove-logo');

    console.log('Logo input detected:', Boolean(this.logoInput));

    this.previewBtn = document.querySelector('#preview-btn');
    this.downloadPngBtn = document.querySelector('#download-png');
    this.downloadSvgBtn = document.querySelector('#download-svg');
    this.aiPromptEl = f.querySelector('#ai-prompt');
    this.suggestThemeBtn = f.querySelector('#ai-theme');
    this.applyThemeBtn = document.querySelector('#apply-theme');
    this.aiSuggestionEl = document.querySelector('#ai-suggestion-list');
    this.suggestedTheme = null;
  }

  _attachEvents() {
    // Live preview on input changes
    this.form.addEventListener('input', () => this._debounceGenerate());
    this.form.addEventListener('change', (event) => {
      if (event.target && event.target.id === 'logo-upload') {
        return;
      }
      if (event.target && event.target.id === 'qr-type') {
        this._rememberCurrentTypeData();
        this._renderTypeFields(event.target.value);
      }
      this._debounceGenerate();
    });

    // Buttons
    if (this.previewBtn) this.previewBtn.addEventListener('click', () => this.generate());
    if (this.downloadPngBtn) this.downloadPngBtn.addEventListener('click', () => this.downloadPNG());
    if (this.downloadSvgBtn) this.downloadSvgBtn.addEventListener('click', () => this.downloadSVG());
    if (this.suggestThemeBtn) {
      this.suggestThemeBtn.addEventListener('click', () => this.suggestTheme());
    }
    if (this.applyThemeBtn) {
      this.applyThemeBtn.addEventListener('click', () => this.applySuggestedTheme());
    }
    if (this.eccEl) {
      this.eccEl.addEventListener('change', () => {
        this.explicitEcc = true;
      });
    }

    // Logo upload
    if (this.logoInput) {
      this.logoInput.addEventListener('change', (e) => {
        console.log('Logo change event fired');
        this._handleLogoUpload(e);
      });
    }
    if (this.removeLogoBtn) {
      this.removeLogoBtn.addEventListener('click', () => this.removeUploadedLogo());
    }
  }

  _debounceGenerate() {
    clearTimeout(this._debounceTimer);
    this._debounceTimer = setTimeout(() => this.generate(), this.debounceMs);
  }

  _rememberCurrentTypeData() {
    if (!this._renderedType || !this.form) return;
    this._formDataByType.set(this._renderedType, collectQrData(this._renderedType, this.form));
  }

  _renderTypeFields(type) {
    if (!this.dynamicFieldsEl) return;
    const fields = QR_FORM_FIELDS[type] || QR_FORM_FIELDS.text;
    const previous = this._formDataByType.get(type) || {};
    this.dynamicFieldsEl.innerHTML = fields.map((field) => renderField(field, previous[field.name], type)).join('');
    this._renderedType = type;
  }

  _getApplicableThemeStyles(theme) {
    if (!theme || typeof theme !== 'object' || Array.isArray(theme)) return {};

    const styles = {};
    const normalizeColor = (value) => {
      if (typeof value !== 'string' || !/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(value)) return null;
      const hex = value.slice(1);
      return `#${hex.length === 3 ? [...hex].map((char) => char + char).join('') : hex}`.toLowerCase();
    };
    const foreground = normalizeColor(theme.foreground);
    const background = normalizeColor(theme.background);
    if (foreground) styles.foreground = foreground;
    if (background) styles.background = background;

    const gradient = typeof theme.gradient === 'string' ? theme.gradient.toLowerCase() : '';
    if (['none', 'linear', 'radial'].includes(gradient)) styles.gradient = gradient;

    const dotStyle = typeof theme.dotStyle === 'string' ? theme.dotStyle.toLowerCase() : '';
    if (this.dotStyleEl && Array.from(this.dotStyleEl.options).some((option) => option.value === dotStyle)) {
      styles.dotStyle = dotStyle;
    }

    const eyeStyle = typeof theme.eyeStyle === 'string' ? theme.eyeStyle.toLowerCase() : '';
    const normalizedEyeStyle = eyeStyle === 'square' ? 'frame' : eyeStyle;
    if (this.eyeStyleEl && Array.from(this.eyeStyleEl.options).some((option) => option.value === normalizedEyeStyle)) {
      styles.eyeStyle = normalizedEyeStyle;
    }

    const marginValue = theme.margin;
    const margin = typeof marginValue === 'number'
      ? marginValue
      : typeof marginValue === 'string' && /^\d+$/.test(marginValue)
        ? Number(marginValue)
        : NaN;
    if (Number.isInteger(margin) && margin >= 0 && margin <= 40) {
      styles.margin = String(margin);
    }

    const ecc = typeof theme.ecc === 'string' ? theme.ecc.toUpperCase() : '';
    if (['L', 'M', 'Q', 'H'].includes(ecc)) styles.ecc = ecc;

    return styles;
  }

  _renderThemeSuggestion(theme, status = '') {
    if (!this.aiSuggestionEl) return;

    this.aiSuggestionEl.replaceChildren();
    const title = document.createElement('p');
    title.textContent = typeof theme?.theme === 'string' && theme.theme.trim()
      ? `Suggested theme: ${theme.theme.trim()}`
      : 'Suggested theme';
    this.aiSuggestionEl.appendChild(title);

    const fields = [
      ['foreground', 'Foreground'],
      ['background', 'Background'],
      ['gradient', 'Gradient'],
      ['dotStyle', 'Dot style'],
      ['eyeStyle', 'Eye style'],
      ['margin', 'Margin'],
      ['ecc', 'Error correction'],
    ];
    const list = document.createElement('ul');
    fields.forEach(([key, label]) => {
      const value = theme?.[key];
      if (typeof value !== 'string' && typeof value !== 'number') return;
      const item = document.createElement('li');
      item.textContent = `${label}: ${value}`;
      list.appendChild(item);
    });
    if (list.childElementCount) this.aiSuggestionEl.appendChild(list);

    const message = document.createElement('p');
    message.setAttribute('role', 'status');
    message.textContent = status || (Object.keys(this._getApplicableThemeStyles(theme)).length
      ? ''
      : 'No supported styling options were returned.');
    if (message.textContent) this.aiSuggestionEl.appendChild(message);

    if (this.applyThemeBtn) {
      this.applyThemeBtn.disabled = Object.keys(this._getApplicableThemeStyles(theme)).length === 0;
    }
  }

  async suggestTheme() {
    if (!this.suggestThemeBtn) return;

    const prompt = this.aiPromptEl?.value.trim();
    if (!prompt) {
      this.suggestedTheme = null;
      this._renderThemeSuggestion({}, 'Enter a prompt before requesting a theme.');
      return;
    }

    this.suggestedTheme = null;
    this.suggestThemeBtn.disabled = true;
    const originalText = this.suggestThemeBtn.textContent;
    this.suggestThemeBtn.textContent = 'Suggesting...';
    if (this.applyThemeBtn) this.applyThemeBtn.disabled = true;
    if (this.aiSuggestionEl) {
      this.aiSuggestionEl.textContent = 'Loading theme suggestion...';
    }

    try {
      const theme = await generateAITheme(prompt);
      if (!theme || typeof theme !== 'object' || Array.isArray(theme)) {
        throw new Error('The theme response was invalid.');
      }
      this.suggestedTheme = theme;
      this._renderThemeSuggestion(theme);
    } catch (error) {
      this.suggestedTheme = null;
      this._renderThemeSuggestion({}, error?.message || 'Unable to load a theme suggestion.');
    } finally {
      this.suggestThemeBtn.disabled = false;
      this.suggestThemeBtn.textContent = originalText;
    }
  }

  async applySuggestedTheme() {
    if (!this.suggestedTheme) return;

    const styles = this._getApplicableThemeStyles(this.suggestedTheme);
    if (!Object.keys(styles).length) {
      this._renderThemeSuggestion(this.suggestedTheme, 'No supported styling options are available to apply.');
      return;
    }

    const controls = {
      foreground: this.fgColorEl,
      background: this.bgColorEl,
      gradient: this.gradientEl,
      dotStyle: this.dotStyleEl,
      eyeStyle: this.eyeStyleEl,
      margin: this.marginEl,
      ecc: this.eccEl,
    };
    Object.entries(styles).forEach(([key, value]) => {
      if (controls[key]) controls[key].value = value;
    });
    if (styles.ecc) this.explicitEcc = true;

    try {
      const generated = await this.generate();
      this._renderThemeSuggestion(
        this.suggestedTheme,
        generated
          ? 'Theme applied to the QR preview.'
          : 'Theme settings were applied, but the QR preview was blocked by input validation.'
      );
    } catch (error) {
      this._renderThemeSuggestion(this.suggestedTheme, error?.message || 'Unable to apply this theme.');
    }
  }

  async _handleLogoUpload(e) {
    const uploadToken = ++this._logoUploadToken;
    const file = e.target.files && e.target.files[0];
    console.log('Logo file selected:', file);
    if (!file) {
      this.logoDataUrl = null;
      if (this.logoPreviewEl) this.logoPreviewEl.textContent = 'No logo uploaded';
      if (this.removeLogoBtn) this.removeLogoBtn.hidden = true;
      this._debounceGenerate();
      return;
    }

    if (file.type && !file.type.startsWith('image/')) {
      console.warn('Uploaded file is not an image; logo will be skipped.');
      this.logoDataUrl = null;
      if (this.logoPreviewEl) this.logoPreviewEl.textContent = 'No logo uploaded';
      if (this.removeLogoBtn) this.removeLogoBtn.hidden = true;
      this._debounceGenerate();
      return;
    }

    const reader = new FileReader();
    reader.onload = async () => {
      if (uploadToken !== this._logoUploadToken) return;
      const nextDataUrl = reader.result;
      console.log('FileReader finished');
      console.log('reader.result:', nextDataUrl ? nextDataUrl.slice(0, 80) : nextDataUrl);

      if (typeof nextDataUrl === 'string' && nextDataUrl.startsWith('data:image/')) {
        try {
          const preparedLogoDataUrl = await this._prepareLogoDataUrl(nextDataUrl, Number((this.sizeEl && this.sizeEl.value) || this.size) || this.size);
          if (uploadToken !== this._logoUploadToken) return;
          this.logoDataUrl = preparedLogoDataUrl;
          if (this.logoPreviewEl) this.logoPreviewEl.textContent = file.name;
          if (this.removeLogoBtn) this.removeLogoBtn.hidden = false;
          console.log('logoDataUrl assigned');
          this._debounceGenerate();
        } catch (error) {
          if (uploadToken !== this._logoUploadToken) return;
          console.warn('Could not process uploaded logo:', error);
          this.logoDataUrl = null;
          if (this.logoPreviewEl) this.logoPreviewEl.textContent = 'No logo uploaded';
          if (this.removeLogoBtn) this.removeLogoBtn.hidden = true;
          this._debounceGenerate();
        }
      } else {
        console.warn('Uploaded logo did not produce a usable data URL; image will be skipped.');
        this.logoDataUrl = null;
        if (this.logoPreviewEl) this.logoPreviewEl.textContent = 'No logo uploaded';
        if (this.removeLogoBtn) this.removeLogoBtn.hidden = true;
        this._debounceGenerate();
      }
    };

    reader.onerror = () => {
      if (uploadToken !== this._logoUploadToken) return;
      this.logoDataUrl = null;
      if (this.logoPreviewEl) this.logoPreviewEl.textContent = 'No logo uploaded';
      if (this.removeLogoBtn) this.removeLogoBtn.hidden = true;
      this._debounceGenerate();
    };

    console.log('FileReader started');
    reader.readAsDataURL(file);
  }

  removeUploadedLogo() {
    const hadLogo = Boolean(this.logoDataUrl || (this.logoInput && this.logoInput.value));
    this._logoUploadToken += 1;
    clearTimeout(this._debounceTimer);
    if (this.logoInput) this.logoInput.value = '';
    this.logoDataUrl = null;
    if (this.logoPreviewEl) this.logoPreviewEl.textContent = 'No logo uploaded';
    if (this.removeLogoBtn) this.removeLogoBtn.hidden = true;

    if (hadLogo) {
      // Re-render after removal; the validation cache avoids repeating a check
      // when the payload itself has not changed.
      this._pendingLogoRemovalRender = this.generate({
        errorCorrectionLevel: this._lastEffectiveEcc
      });
    }
  }

  async _waitForPendingLogoRemoval() {
    const pendingRender = this._pendingLogoRemovalRender;
    if (!pendingRender) return;
    await pendingRender;
    if (this._pendingLogoRemovalRender === pendingRender) {
      this._pendingLogoRemovalRender = null;
    }
  }

  async _validateForGeneration(type, value, validate = () => this._validateInput(type, value)) {
    const key = JSON.stringify([type, value]);
    if (this._validationCache.has(key)) return this._validationCache.get(key);
    if (this._pendingValidations.has(key)) return this._pendingValidations.get(key);

    const validationPromise = (async () => {
      let result;
      try {
        result = await validate();
      } catch (error) {
        const validationError = new Error('validation_unavailable');
        validationError.cause = error;
        throw validationError;
      }

      if (!isValidationResponse(result)) {
        throw new Error('invalid_validation_response');
      }

      // Reuse both successful and explicitly invalid results until the input changes.
      this._validationCache.set(key, result);
      // Keep this cache bounded during long editing sessions.
      if (this._validationCache.size > 50) {
        this._validationCache.delete(this._validationCache.keys().next().value);
      }
      return result;
    })();

    this._pendingValidations.set(key, validationPromise);
    try {
      return await validationPromise;
    } finally {
      if (this._pendingValidations.get(key) === validationPromise) {
        this._pendingValidations.delete(key);
      }
    }
  }

  _clearQrPreview() {
    this.qrCode = null;
    if (this.previewContainer) this.previewContainer.replaceChildren();
  }

  async _prepareLogoDataUrl(dataUrl, qrSize) {
    if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
      return dataUrl;
    }

    const img = await new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Unable to load image'));
      image.src = dataUrl;
    });

    const width = img.naturalWidth || img.width || 0;
    const height = img.naturalHeight || img.height || 0;
    if (!width || !height) return dataUrl;

    const sourceCanvas = document.createElement('canvas');
    sourceCanvas.width = width;
    sourceCanvas.height = height;
    const sourceCtx = sourceCanvas.getContext('2d', { willReadFrequently: true });
    if (!sourceCtx) return dataUrl;
    sourceCtx.drawImage(img, 0, 0, width, height);

    const imageData = sourceCtx.getImageData(0, 0, width, height);
    const pixels = imageData.data;
    let minX = width;
    let minY = height;
    let maxX = -1;
    let maxY = -1;

    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const idx = (y * width + x) * 4;
        const alpha = pixels[idx + 3];
        if (alpha > 16) {
          minX = Math.min(minX, x);
          minY = Math.min(minY, y);
          maxX = Math.max(maxX, x);
          maxY = Math.max(maxY, y);
        }
      }
    }

    let cropX = 0;
    let cropY = 0;
    let cropWidth = width;
    let cropHeight = height;

    if (maxX >= 0 && maxY >= 0) {
      cropX = minX;
      cropY = minY;
      cropWidth = maxX - minX + 1;
      cropHeight = maxY - minY + 1;
    }

    const safeSize = Math.max(72, Math.min(220, Math.floor((qrSize || this.size || 512) * 0.32)));
    const aspectRatio = cropWidth / cropHeight;
    let targetWidth = cropWidth;
    let targetHeight = cropHeight;

    if (cropWidth > cropHeight) {
      targetWidth = safeSize;
      targetHeight = Math.max(24, Math.round(safeSize / aspectRatio));
    } else {
      targetHeight = safeSize;
      targetWidth = Math.max(24, Math.round(safeSize * aspectRatio));
    }

    const outputCanvas = document.createElement('canvas');
    outputCanvas.width = safeSize;
    outputCanvas.height = safeSize;
    const outputCtx = outputCanvas.getContext('2d');
    if (!outputCtx) return dataUrl;

    outputCtx.clearRect(0, 0, safeSize, safeSize);
    outputCtx.drawImage(
      sourceCanvas,
      cropX,
      cropY,
      cropWidth,
      cropHeight,
      Math.round((safeSize - targetWidth) / 2),
      Math.round((safeSize - targetHeight) / 2),
      targetWidth,
      targetHeight
    );

    return outputCanvas.toDataURL('image/png');
  }

  _getValidationType(type) {
    switch ((type || '').toLowerCase()) {
      case 'url':
      case 'maps':
        return 'url';
      case 'text':
        return 'text';
      case 'email':
        return 'email';
      case 'phone':
        return 'phone';
      case 'sms':
        return 'sms';
      case 'wifi':
        return 'wifi';
      case 'whatsapp':
        return 'whatsapp';
      case 'contact':
        return 'vcard';
      case 'social':
        return 'social';
      default:
        return null;
    }
  }

  // Serialize collected type-specific data using the current QR payload formats.
  buildPayload(data = collectQrData(this.typeEl?.value || 'text', this.form), type = this.typeEl?.value || 'text') {
    switch (type) {
      case 'url':
        return data.url;
      case 'text':
        return data.text;
      case 'email': {
        let mailto = `mailto:${encodeURIComponent(data.address)}`;
        const params = new URLSearchParams();
        if (data.subject) params.set('subject', data.subject);
        if (data.body) params.set('body', data.body);
        const qs = params.toString();
        if (qs) mailto += `?${qs}`;
        return mailto;
      }
      case 'phone': {
        return `tel:${data.number}`;
      }
      case 'sms': {
        let sms = `sms:${data.number}`;
        if (data.message) sms += `?body=${encodeURIComponent(data.message)}`;
        return sms;
      }
      case 'wifi': {
        // Format: WIFI:T:WPA;S:mynetwork;P:mypass;H:true;;
        return `WIFI:T:${data.encryption};S:${escapeWifiField(data.ssid)};P:${escapeWifiField(data.password || '')};H:${data.hidden ? 'true' : 'false'};;`;
      }
      case 'whatsapp': {
        let url = `https://wa.me/${data.number}`;
        if (data.message) url += `?text=${encodeURIComponent(data.message)}`;
        return url;
      }
      case 'maps': {
        // Use Google Maps search query param
        const encoded = encodeURIComponent(data.query);
        return `https://www.google.com/maps/search/?api=1&query=${encoded}`;
      }
      case 'contact': {
        // vCard generation
        const lines = [];
        lines.push('BEGIN:VCARD');
        lines.push('VERSION:3.0');
        if (data.full_name) lines.push(`FN:${escapeVCardField(data.full_name)}`);
        if (data.organization) lines.push(`ORG:${escapeVCardField(data.organization)}`);
        if (data.phone) lines.push(`TEL;TYPE=VOICE,WORK,MSG:${escapeVCardField(data.phone)}`);
        if (data.email) lines.push(`EMAIL:${escapeVCardField(data.email)}`);
        if (data.address) lines.push(`ADR:${escapeVCardField(data.address)}`);
        if (data.website) lines.push(`URL:${escapeVCardField(data.website)}`);
        lines.push('END:VCARD');
        return lines.join('\n');
      }
      case 'social':
        return `${data.platform}:${data.handle}`;
      default:
        return '';
    }
  }
  _applyBackendNormalization(type, data, normalized) {
    if (typeof normalized !== 'string') return this.buildPayload(data, type);
    switch (type) {
      case 'url':
      case 'text':
      case 'maps':
      case 'contact':
        return normalized;
      case 'email':
        return this.buildPayload({ ...data, address: normalized }, type);
      case 'phone':
        return this.buildPayload({ ...data, number: normalized }, type);
      case 'sms':
      case 'whatsapp': {
        const [number, ...messageParts] = normalized.split('|');
        return this.buildPayload({ ...data, number, message: messageParts.join('|') || null }, type);
      }
      case 'wifi': {
        const [ssid, password, encryption] = normalized.split('|');
        return this.buildPayload({ ...data, ssid, password: password || null, encryption: encryption || data.encryption }, type);
      }
      case 'social': {
        const [platform, ...handleParts] = normalized.split(':');
        return this.buildPayload({ ...data, platform, handle: handleParts.join(':') }, type);
      }
      default:
        return this.buildPayload(data, type);
    }
  }

  // Map ECC letter to string acceptable by qr-code-styling
  _getCorrectLevel(eccValue) {
    const m = (eccValue || 'M').toUpperCase();
    if (['L','M','Q','H'].includes(m)) return m;
    return 'M';
  }

  // Create a container inside previewEl and append QRCodeStyling instance once
  _createPreviewContainer(){
    // keep existing previewEl but create an inner wrapper to attach QR output
    this.previewContainer = document.createElement('div');
    this.previewContainer.className = 'qr-canvas-container';
    this.previewContainer.style.display = 'flex';
    this.previewContainer.style.justifyContent = 'center';
    this.previewContainer.style.alignItems = 'center';
    this.previewEl.innerHTML = '';
    this.previewEl.appendChild(this.previewContainer);

    // if QRCodeStyling already created earlier, append it; otherwise it will be appended on first generate
    if (this.qrCode && typeof this.qrCode.append === 'function'){
      this.qrCode.append(this.previewContainer);
    }
  }

  // Map UI-selected dot style to QRCodeStyling `dotsOptions.type`
  _mapDotType(val){
    switch((val||'square').toLowerCase()){
      case 'square': return 'square';
      case 'round': return 'rounded';
      case 'rounded': return 'rounded';
      case 'dots': return 'dots';
      case 'diamond': return 'diamond';
      case 'classy': return 'classy';
      case 'classy-rounded': return 'classy-rounded';
      default: return 'square';
    }
  }

  // Map UI-selected eye style to cornersSquareOptions.type
  _mapEyeType(val){
    switch((val||'frame').toLowerCase()){
      case 'frame': return 'square';
      case 'rounded': return 'rounded';
      case 'diamond': return 'extra-rounded';
      case 'classy': return 'classy';
      case 'classy-rounded': return 'classy-rounded';
      default: return 'square';
    }
  }

  // Helper: create a simple linear gradient between fg and a darker shade
  _buildGradient(type, fg){
    if(!type || type === 'none') return fg;
    // compute a slightly darker color for stop2
    const darker = this._darkenHex(fg, 0.18);
    const stops = [{offset:0, color: fg},{offset:1, color: darker}];
    return {type: type === 'radial' ? 'radial' : 'linear', rotation: 0, colorStops: stops};
  }

  _darkenHex(hex, amount){
    try{
      const c = hex.replace('#','');
      const num = parseInt(c,16);
      let r = (num >> 16) & 0xFF;
      let g = (num >> 8) & 0xFF;
      let b = num & 0xFF;
      r = Math.max(0, Math.floor(r * (1 - amount)));
      g = Math.max(0, Math.floor(g * (1 - amount)));
      b = Math.max(0, Math.floor(b * (1 - amount)));
      return '#'+((1<<24) + (r<<16) + (g<<8) + b).toString(16).slice(1);
    }catch(e){ return hex; }
  }

  // Generate or update the QR using QRCodeStyling
  async generate({ errorCorrectionLevel = null } = {}) {
    if (!window.QRCodeStyling) {
      console.warn('qr-code-styling not found. Include QRCodeStyling before using qr.js');
      return false;
    }

    console.log('generate() called');
    const generationToken = ++this._generationToken;

    const type = this.typeEl?.value || "text";
    const data = collectQrData(type, this.form);
    let payload = this.buildPayload(data, type);
    const validationType = this._getValidationType(type);

    if (!validationType) {
      updateValidationUI({ valid: false, normalized: null, issues: ['unsupported_type'] });
      this._clearQrPreview();
      return false;
    }

    let validationResult;
    try {
      validationResult = await this._validateStructuredForGeneration(type, data, payload);
    } catch (error) {
      if (generationToken !== this._generationToken) return false;
      const issue = error?.message === 'invalid_validation_response'
        ? 'invalid_validation_response'
        : 'validation_unavailable';
      updateValidationUI({ valid: false, normalized: null, issues: [issue] });
      this._clearQrPreview();
      return false;
    }

    if (generationToken !== this._generationToken) return false;
    updateValidationUI(validationResult);
    if (!validationResult.valid) {
      this._clearQrPreview();
      return false;
    }
    payload = this._applyBackendNormalization(type, data, validationResult.normalized);

    const size = Number((this.sizeEl && this.sizeEl.value) || this.size) || this.size;
    const fg = (this.fgColorEl && this.fgColorEl.value) || '#000000';
    const bg = (this.bgColorEl && this.bgColorEl.value) || '#ffffff';
    const margin = Number((this.marginEl && this.marginEl.value) || 8);
    const ecc = (this.eccEl && this.eccEl.value) || 'M';
    const gradient = (this.gradientEl && this.gradientEl.value) || 'none';
    const dotStyle = (this.dotStyleEl && this.dotStyleEl.value) || 'square';
    const eyeStyle = (this.eyeStyleEl && this.eyeStyleEl.value) || 'frame';

    const image = typeof this.logoDataUrl === 'string' && this.logoDataUrl.startsWith('data:image/')
      ? this.logoDataUrl
      : undefined;
    const logoSize = 0.32;
    const effectiveEcc = errorCorrectionLevel || (image && !this.explicitEcc ? 'H' : this._getCorrectLevel(ecc));
    this._lastEffectiveEcc = effectiveEcc;

    console.log('Image included in QR options:', Boolean(image));

    // build options object for QRCodeStyling
    const opts = {
      width: size,
      height: size,
      data: payload,
      image,
      margin: margin,
      qrOptions: { errorCorrectionLevel: effectiveEcc },
      backgroundOptions: { color: bg },
      dotsOptions: {
        color: this._buildGradient(gradient, fg),
        type: this._mapDotType(dotStyle)
      },
      cornersSquareOptions: {
        type: this._mapEyeType(eyeStyle),
        color: fg
      },
      cornersDotOptions: {
        type: 'dot',
        color: fg
      },
      imageOptions: {
        crossOrigin: 'anonymous',
        imageSize: logoSize,
        margin: 1
      }
    };

    console.log('QRCodeStyling update payload image present:', Boolean(image));

    // If instance exists, update it, otherwise create and append once
    if (this.qrCode) {
      try{
        console.log('QRCodeStyling.update() called with image');
        this.qrCode.update(opts);
      }catch(e){
        // fallback: recreate
        this.qrCode = null;
      }
    }

    if (!this.qrCode) {
      // Use global QRCodeStyling exposed by loader
      console.log('QRCodeStyling.create() called with image');
      this.qrCode = new window.QRCodeStyling(opts);
      if (!this.previewContainer) this._createPreviewContainer();
      this.qrCode.append(this.previewContainer);
    }
    try {
      const quality = await this._analyzeQR(payload, {
        fg,
        bg,
        size,
        logo: this.logoDataUrl || null,
        logo_pct: image ? logoSize * 100 : 0,
        margin,
        ecc: effectiveEcc
      });
      updateQualityUI(quality);
    } catch (error) {
      console.error('Quality analysis failed:', error);
      updateQualityUI({ error: true });
    }

    // notify caller
    this._onGenerated();
    return true;
  }

  async _validateStructuredForGeneration(type, data, payload) {
    const request = toLegacyValidationRequest(type, data, payload);
    return this._validateForGeneration(request.type, request.value, () =>
      this._validateStructuredInput(type, data, payload));
  }

  // Download helpers using QRCodeStyling's download API
  async downloadPNG(filename = 'aiqr.png') {
    await this._waitForPendingLogoRemoval();
    if (!await this.generate() || !this.qrCode) return false;
    const name = (filename || 'aiqr.png').replace(/\.png$/i,'');
    try{
      this.qrCode.download({ name, extension: 'png' });
      return true;
    }catch(e){
      // older API signature fallback
      if(typeof this.qrCode.download === 'function') {
        this.qrCode.download('png');
        return true;
      }
      return false;
    }
  }

  async downloadSVG(filename = 'aiqr.svg') {
    await this._waitForPendingLogoRemoval();
    if (!await this.generate() || !this.qrCode) return false;
    const name = (filename || 'aiqr.svg').replace(/\.svg$/i,'');
    try{
      this.qrCode.download({ name, extension: 'svg' });
      return true;
    }catch(e){
      if(typeof this.qrCode.download === 'function') {
        this.qrCode.download('svg');
        return true;
      }
      return false;
    }
  }

  _triggerDownload(dataUrlOrUrl, filename = 'download.png', isObjectUrl = false) {
    const a = document.createElement('a');
    a.style.display = 'none';
    a.href = dataUrlOrUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }
}

// Convenience initializer
function initQR(options = {}) {
  const gen = new QRGenerator(options);
  // auto-init when DOM is ready if not explicitly called
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => gen.init());
  } else {
    gen.init();
  }
  return gen;
}

export { QRGenerator, initQR };
export default initQR;
