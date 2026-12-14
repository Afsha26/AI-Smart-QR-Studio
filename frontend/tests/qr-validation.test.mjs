import test from 'node:test';
import assert from 'node:assert/strict';
import { QRGenerator } from '../js/qr.js';

function fakeElement() {
  return {
    innerHTML: '',
    textContent: '',
    children: [],
    appendChild(child) { this.children.push(child); },
    replaceChildren(...children) { this.children = children; },
  };
}

function makeHarness({ validationResult, validationError } = {}) {
  const calls = { validation: 0, analysis: 0, created: 0, appended: 0, updated: 0, downloaded: [], qrPayloads: [] };
  const elements = new Map();
  for (const id of [
    'validation-status', 'validation-list', 'quality-contrast', 'quality-size',
    'quality-logo', 'quality-score', 'quality-recommendations',
  ]) elements.set(id, fakeElement());

  globalThis.document = {
    getElementById(id) { return elements.get(id) || null; },
    createElement() { return fakeElement(); },
  };
  globalThis.window = {
    QRCodeStyling: class {
      constructor(options) { this.options = options; calls.created += 1; calls.qrPayloads.push(options.data); }
      append() { calls.appended += 1; }
      update(options) { this.options = options; calls.updated += 1; }
      download(options) { calls.downloaded.push(options); }
    },
  };

  const generator = new QRGenerator({
    validateInput: async () => {
      calls.validation += 1;
      if (validationError) throw validationError;
      return validationResult || { valid: true, normalized: 'hello', issues: [] };
    },
    analyzeQR: async () => {
      calls.analysis += 1;
      return {
        score: 90,
        contrast: { status: 'Excellent' },
        module: { status: 'Good' },
        logo: { status: 'None' },
        recommendations: [],
      };
    },
  });
  generator.form = { elements: {} };
  generator.typeEl = { value: 'text' };
  generator.contentEl = { value: 'hello' };
  generator.previewContainer = { replaceChildren() { calls.previewCleared = true; } };
  generator.buildPayload = () => 'hello';
  generator._getValidationType = () => 'text';
  generator._getValidationValue = () => 'hello';
  return { generator, calls, elements };
}

test('valid input generates a QR and reuses its validation result', async (t) => {
  const { generator, calls, elements } = makeHarness();
  t.after(() => { delete globalThis.document; delete globalThis.window; });

  assert.equal(await generator.generate(), true);
  assert.equal(calls.created, 1);
  assert.equal(calls.validation, 1);
  assert.equal(elements.get('validation-status').innerHTML.includes('Validation successful'), true);

  assert.equal(await generator.downloadPNG(), true);
  assert.equal(calls.validation, 1, 'download should reuse the already checked input');
  assert.deepEqual(calls.downloaded.at(-1), { name: 'aiqr', extension: 'png' });
});

test('explicitly invalid input clears and does not generate a QR', async (t) => {
  const { generator, calls, elements } = makeHarness({
    validationResult: { valid: false, normalized: null, issues: ['empty_text'] },
  });
  t.after(() => { delete globalThis.document; delete globalThis.window; });

  assert.equal(await generator.generate(), false);
  assert.equal(calls.created, 0);
  assert.equal(calls.analysis, 0);
  assert.equal(calls.previewCleared, true);
  assert.match(elements.get('validation-status').innerHTML, /Validation failed/);
  assert.equal(elements.get('validation-list').children[0].textContent, 'Please enter some text.');
});

test('generated QR uses the backend normalized payload', async (t) => {
  const { generator, calls } = makeHarness({
    validationResult: { valid: true, normalized: 'normalized text', issues: [] },
  });
  t.after(() => { delete globalThis.document; delete globalThis.window; });

  assert.equal(await generator.generate(), true);
  assert.deepEqual(calls.qrPayloads, ['normalized text']);
});

test('validation API failure blocks QR generation and shows a useful message', async (t) => {
  const { generator, calls, elements } = makeHarness({ validationError: new Error('network unavailable') });
  t.after(() => { delete globalThis.document; delete globalThis.window; });

  assert.equal(await generator.generate(), false);
  assert.equal(calls.created, 0);
  assert.equal(calls.previewCleared, true);
  assert.equal(
    elements.get('validation-list').children[0].textContent,
    'Could not check this input right now. Please try again.',
  );
});

test('malformed validation response blocks QR generation', async (t) => {
  const { generator, calls, elements } = makeHarness({ validationResult: { valid: true } });
  t.after(() => { delete globalThis.document; delete globalThis.window; });

  assert.equal(await generator.generate(), false);
  assert.equal(calls.created, 0);
  assert.equal(
    elements.get('validation-list').children[0].textContent,
    'The validation service returned an unexpected response. Please try again.',
  );
});

test('PNG and SVG downloads do not use a previous QR after current validation fails', async (t) => {
  const { generator, calls } = makeHarness({
    validationResult: { valid: false, normalized: null, issues: ['empty_text'] },
  });
  t.after(() => { delete globalThis.document; delete globalThis.window; });

  const previousQr = { download() { calls.downloaded.push('stale'); } };
  generator.qrCode = previousQr;
  assert.equal(await generator.downloadPNG(), false);
  assert.equal(await generator.downloadSVG(), false);
  assert.deepEqual(calls.downloaded, []);
});
