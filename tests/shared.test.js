const test = require('node:test');
const assert = require('node:assert/strict');
const VSC = require('../shared/constants.js');

test('clampSpeed: ограничения, округление и некорректные значения', () => {
  assert.equal(VSC.clampSpeed(0.05), 0.2);
  assert.equal(VSC.clampSpeed(10), 4.0);
  assert.equal(VSC.clampSpeed(1.24), 1.2);
  assert.equal(VSC.clampSpeed(1.25), 1.3);
  assert.equal(VSC.clampSpeed('abc'), 1);
  assert.equal(VSC.clampSpeed(undefined), 1);
  assert.equal(VSC.clampSpeed(NaN), 1);
  assert.equal(VSC.clampSpeed(-3), 0.2);
});

test('formatSpeed: форматирует с одним знаком', () => {
  assert.equal(VSC.formatSpeed(1), '1.0x');
  assert.equal(VSC.formatSpeed(1.5), '1.5x');
  assert.equal(VSC.formatSpeed(9), '4.0x');
  assert.equal(VSC.formatSpeed(0.24), '0.2x');
});

test('DEFAULT_HOTKEYS: полный набор с metaKey', () => {
  assert.deepEqual(Object.keys(VSC.DEFAULT_HOTKEYS).sort(), ['pip', 'reset', 'speedDown', 'speedUp']);
  for (const hk of Object.values(VSC.DEFAULT_HOTKEYS)) {
    assert.equal(typeof hk.metaKey, 'boolean');
    assert.equal(hk.altKey, true);
    assert.ok(hk.code);
    assert.ok(hk.label);
  }
});

test('normalizeHotkeys: добивает отсутствующие действия и старые записи без metaKey', () => {
  const stored = {
    reset: { code: 'KeyR', altKey: true, ctrlKey: false, shiftKey: false, label: 'Alt + R' },
    speedUp: { code: '', altKey: false, ctrlKey: false, shiftKey: false, label: '—' }
  };
  const normalized = VSC.normalizeHotkeys(stored);
  assert.equal(normalized.reset.metaKey, false);
  assert.equal(normalized.speedUp.code, '');
  assert.equal(normalized.speedUp.label, '—');
  assert.equal(normalized.speedDown.code, 'ArrowDown');
  assert.equal(normalized.pip.code, 'KeyP');
  assert.equal(VSC.normalizeHotkeys(null).speedUp.code, 'ArrowUp');
});

test('isValidHotkey: требует Ctrl/Alt/Meta, Shift один не подходит', () => {
  assert.equal(VSC.isValidHotkey({ code: 'KeyR' }), false);
  assert.equal(VSC.isValidHotkey({ code: 'KeyR', shiftKey: true }), false);
  assert.equal(VSC.isValidHotkey({ code: 'KeyR', altKey: true }), true);
  assert.equal(VSC.isValidHotkey({ code: 'KeyR', ctrlKey: true }), true);
  assert.equal(VSC.isValidHotkey({ code: 'KeyR', metaKey: true }), true);
  assert.equal(VSC.isValidHotkey({ code: '', altKey: true }), false);
  assert.equal(VSC.isValidHotkey(null), false);
});

test('matchHotkey: сравнивает code и все четыре модификатора', () => {
  const hk = { code: 'KeyK', altKey: false, ctrlKey: true, shiftKey: false, metaKey: false };
  assert.equal(VSC.matchHotkey({ code: 'KeyK', altKey: false, ctrlKey: true, shiftKey: false, metaKey: false }, hk), true);
  assert.equal(VSC.matchHotkey({ code: 'KeyK', altKey: true, ctrlKey: true, shiftKey: false, metaKey: false }, hk), false);
  assert.equal(VSC.matchHotkey({ code: 'KeyK', altKey: false, ctrlKey: true, shiftKey: false, metaKey: true }, hk), false);
  assert.equal(VSC.matchHotkey({ code: 'KeyJ', altKey: false, ctrlKey: true, shiftKey: false, metaKey: false }, hk), false);
  assert.equal(VSC.matchHotkey({ code: 'KeyK', altKey: false, ctrlKey: true, shiftKey: false, metaKey: false }, { code: '' }), false);
});

test('describeKey и buildHotkeyLabel', () => {
  assert.equal(VSC.describeKey('KeyA', 'a'), 'A');
  assert.equal(VSC.describeKey('Digit5', '5'), '5');
  assert.equal(VSC.describeKey('ArrowUp', 'ArrowUp'), '↑');
  assert.equal(VSC.describeKey('Space', ' '), 'Space');
  assert.equal(VSC.describeKey('F5', 'F5'), 'F5');

  assert.equal(
    VSC.buildHotkeyLabel({ code: 'KeyK', key: 'k', ctrlKey: true, shiftKey: true, altKey: false, metaKey: false }, false),
    'Ctrl + Shift + K'
  );
  assert.equal(
    VSC.buildHotkeyLabel({ code: 'KeyR', key: 'r', altKey: true, ctrlKey: false, shiftKey: false, metaKey: false }, false),
    'Alt + R'
  );
  assert.equal(
    VSC.buildHotkeyLabel({ code: 'KeyR', key: 'r', altKey: false, ctrlKey: false, shiftKey: false, metaKey: true }, true),
    '⌘ + R'
  );
  assert.equal(
    VSC.buildHotkeyLabel({ code: 'KeyR', key: 'r', altKey: false, ctrlKey: false, shiftKey: false, metaKey: true }, false),
    'Win + R'
  );
});
