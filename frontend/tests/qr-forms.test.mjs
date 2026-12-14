import test from 'node:test';
import assert from 'node:assert/strict';
import { QR_FORM_FIELDS, QRGenerator, collectQrData } from '../js/qr.js';
import { toLegacyValidationRequest, validateStructuredInput } from '../js/api.js';

function makeForm(values) {
  const fields = Object.fromEntries(Object.entries(values).map(([name, value]) => [name, {
    name,
    type: typeof value === 'boolean' ? 'checkbox' : 'text',
    value: typeof value === 'boolean' ? '' : value,
    checked: value === true,
  }]));
  return { elements: { ...fields, namedItem: (name) => fields[name] || null } };
}

test('all ten QR types have form definitions with stable unique field names', () => {
  assert.deepEqual(Object.keys(QR_FORM_FIELDS), [
    'url', 'text', 'email', 'phone', 'sms', 'wifi', 'whatsapp', 'maps', 'contact', 'social',
  ]);
  for (const fields of Object.values(QR_FORM_FIELDS)) {
    assert.equal(new Set(fields.map(({ name }) => name)).size, fields.length);
    for (const field of fields) assert.ok(field.name && field.label && field.type);
  }
  assert.equal(QR_FORM_FIELDS.contact.find(({ name }) => name === 'full_name').required, true);
  assert.equal(QR_FORM_FIELDS.wifi.find(({ name }) => name === 'hidden').type, 'checkbox');
});

test('dynamic field renderer shows only the selected type and restores its saved values', () => {
  const generator = new QRGenerator();
  generator.dynamicFieldsEl = { innerHTML: '' };
  generator._formDataByType = new Map([['sms', { number: '+14155550123', message: 'hello' }]]);

  for (const [type, fields] of Object.entries(QR_FORM_FIELDS)) {
    generator._renderTypeFields(type);
    for (const field of fields) {
      assert.match(generator.dynamicFieldsEl.innerHTML, new RegExp(`id="qr-${type}-${field.name.replaceAll('_', '-')}"`));
    }
    for (const otherType of Object.keys(QR_FORM_FIELDS).filter((candidate) => candidate !== type)) {
      assert.doesNotMatch(generator.dynamicFieldsEl.innerHTML, new RegExp(`id="qr-${otherType}-`));
    }
  }

  generator._renderTypeFields('sms');
  assert.match(generator.dynamicFieldsEl.innerHTML, /value="\+14155550123"/);
});

test('structured collector trims fields and represents optional empty values consistently', () => {
  assert.deepEqual(collectQrData('email', makeForm({ address: ' a@example.com ', subject: '  ', body: ' hello ' })), {
    address: 'a@example.com', subject: null, body: 'hello',
  });
  assert.deepEqual(collectQrData('text', makeForm({ text: '  keep these spaces  ' })), { text: '  keep these spaces  ' });
  assert.deepEqual(collectQrData('wifi', makeForm({ ssid: ' Guest ', password: '', encryption: 'WPA', hidden: true })), {
    ssid: 'Guest', password: null, encryption: 'WPA', hidden: true,
  });
  assert.deepEqual(collectQrData('url', makeForm({ url: ' https://example.com ' })), { url: 'https://example.com' });
  assert.deepEqual(collectQrData('phone', makeForm({ number: ' +14155550123 ' })), { number: '+14155550123' });
  assert.deepEqual(collectQrData('sms', makeForm({ number: ' +14155550123 ', message: ' hello ' })), {
    number: '+14155550123', message: 'hello',
  });
  assert.deepEqual(collectQrData('whatsapp', makeForm({ number: '14155550123', message: '' })), {
    number: '14155550123', message: null,
  });
  assert.deepEqual(collectQrData('maps', makeForm({ query: ' New Delhi ' })), { query: 'New Delhi' });
  assert.deepEqual(collectQrData('contact', makeForm({ full_name: ' Asha ', phone: '', email: '', organization: '', website: '', address: '' })), {
    full_name: 'Asha', phone: null, email: null, organization: null, website: null, address: null,
  });
  assert.deepEqual(collectQrData('social', makeForm({ platform: ' Instagram ', handle: ' MyHandle ' })), {
    platform: 'instagram', handle: 'MyHandle',
  });
});

test('all QR types adapt structured data to the existing backend request contract', () => {
  const examples = [
    ['url', { url: 'https://example.com' }, 'https://example.com', 'url'],
    ['text', { text: 'hello' }, 'hello', 'text'],
    ['email', { address: 'a@example.com', subject: 'Hi', body: null }, 'a@example.com', 'email'],
    ['phone', { number: '+14155550123' }, '+14155550123', 'phone'],
    ['sms', { number: '+14155550123', message: null }, '+14155550123', 'sms'],
    ['sms', { number: '+14155550123', message: 'Hi' }, '+14155550123|Hi', 'sms'],
    ['wifi', { ssid: 'Guest', password: 'password1', encryption: 'WPA', hidden: false }, 'Guest|password1|WPA', 'wifi'],
    ['wifi', { ssid: 'Guest', password: null, encryption: 'NOPASS', hidden: false }, 'Guest', 'wifi'],
    ['whatsapp', { number: '14155550123', message: null }, '14155550123', 'whatsapp'],
    ['maps', { query: 'New Delhi' }, 'https://www.google.com/maps/search/?api=1&query=New%20Delhi', 'url'],
    ['contact', { full_name: 'Asha' }, 'BEGIN:VCARD\nVERSION:3.0\nFN:Asha\nEND:VCARD', 'vcard'],
    ['social', { platform: 'instagram', handle: 'myhandle' }, 'instagram:myhandle', 'social'],
  ];
  for (const [type, data, payload, expectedType] of examples) {
    assert.deepEqual(toLegacyValidationRequest(type, data, payload), { type: expectedType, value: payload });
  }
});

test('payload builder consumes collected data for the ten types', () => {
  const generator = new QRGenerator();
  const cases = [
    ['url', { url: 'https://example.com' }, 'https://example.com'],
    ['text', { text: 'hello' }, 'hello'],
    ['email', { address: 'a@example.com', subject: 'Hi', body: 'Body' }, 'mailto:a%40example.com?subject=Hi&body=Body'],
    ['phone', { number: '+14155550123' }, 'tel:+14155550123'],
    ['sms', { number: '+14155550123', message: 'Hi there' }, 'sms:+14155550123?body=Hi%20there'],
    ['wifi', { ssid: 'Guest', password: null, encryption: 'NOPASS', hidden: true }, 'WIFI:T:NOPASS;S:Guest;P:;H:true;;'],
    ['whatsapp', { number: '14155550123', message: 'Hi there' }, 'https://wa.me/14155550123?text=Hi%20there'],
    ['maps', { query: 'New Delhi' }, 'https://www.google.com/maps/search/?api=1&query=New%20Delhi'],
    ['contact', { full_name: 'Asha Rao', phone: null, email: null, organization: null, website: null, address: null }, 'BEGIN:VCARD\nVERSION:3.0\nFN:Asha Rao\nEND:VCARD'],
    ['social', { platform: 'instagram', handle: 'myhandle' }, 'instagram:myhandle'],
  ];
  for (const [type, data, expected] of cases) assert.equal(generator.buildPayload(data, type), expected, type);
});

test('backend normalized values are used to create the final payload', () => {
  const generator = new QRGenerator();
  const cases = [
    ['url', { url: 'example.com' }, 'http://example.com', 'http://example.com'],
    ['text', { text: ' hello ' }, 'hello', 'hello'],
    ['email', { address: 'User@Example.com', subject: 'Hi', body: null }, 'user@example.com', 'mailto:user%40example.com?subject=Hi'],
    ['phone', { number: '+1 (415) 555-0123' }, '+14155550123', 'tel:+14155550123'],
    ['sms', { number: '+1 (415) 555-0123', message: 'Hello' }, '+14155550123|Hello', 'sms:+14155550123?body=Hello'],
    ['wifi', { ssid: ' Guest ', password: ' password1 ', encryption: 'WPA', hidden: false }, 'Guest|password1|WPA', 'WIFI:T:WPA;S:Guest;P:password1;H:false;;'],
    ['whatsapp', { number: '14155550123', message: 'Hi' }, '14155550123|Hi', 'https://wa.me/14155550123?text=Hi'],
    ['maps', { query: 'New Delhi' }, 'https://www.google.com/maps/search/?api=1&query=New%20Delhi', 'https://www.google.com/maps/search/?api=1&query=New%20Delhi'],
    ['contact', { full_name: 'Asha Rao' }, 'BEGIN:VCARD\nVERSION:3.0\nFN:Asha Rao\nEND:VCARD', 'BEGIN:VCARD\nVERSION:3.0\nFN:Asha Rao\nEND:VCARD'],
    ['social', { platform: 'Instagram', handle: 'MyHandle' }, 'instagram:myhandle', 'instagram:myhandle'],
  ];
  for (const [type, data, normalized, expectedPayload] of cases) {
    assert.equal(generator._applyBackendNormalization(type, data, normalized), expectedPayload, type);
  }
});

test('WiFi and vCard payload values escape format delimiters and line breaks', () => {
  const generator = new QRGenerator();
  assert.equal(
    generator.buildPayload({ ssid: 'Lab;East,2:4\\"', password: 'p;ass', encryption: 'WPA', hidden: false }, 'wifi'),
    'WIFI:T:WPA;S:Lab\\;East\\,2\\:4\\\\";P:p\\;ass;H:false;;',
  );
  assert.equal(
    generator.buildPayload({ full_name: 'Asha; Rao, Jr.\\\nTeam', organization: null }, 'contact'),
    'BEGIN:VCARD\nVERSION:3.0\nFN:Asha\\; Rao\\, Jr.\\\\\\nTeam\nEND:VCARD',
  );
});

test('legacy adapter blocks delimiter values that the backend would parse as truncated fields', async () => {
  assert.deepEqual(await validateStructuredInput('sms', { number: '+14155550123', message: 'first|second' }), {
    valid: false, normalized: null, issues: ['invalid_message'],
  });
  assert.deepEqual(await validateStructuredInput('whatsapp', { number: '14155550123', message: 'first|second' }), {
    valid: false, normalized: null, issues: ['invalid_message'],
  });
  assert.deepEqual(await validateStructuredInput('wifi', { ssid: 'Guest|hidden', password: 'password1', encryption: 'WPA' }), {
    valid: false, normalized: null, issues: ['invalid_wifi'],
  });
});
