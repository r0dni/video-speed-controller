(function (root) {
  const MIN_SPEED = 0.2;
  const MAX_SPEED = 4.0;
  const SPEED_STEP = 0.1;

  function roundSpeed(speed) {
    return Math.round(speed * 10) / 10;
  }

  function clampSpeed(speed) {
    const num = Number(speed);
    if (!Number.isFinite(num)) return 1;
    return Math.max(MIN_SPEED, Math.min(MAX_SPEED, roundSpeed(num)));
  }

  function formatSpeed(speed) {
    return clampSpeed(speed).toFixed(1) + 'x';
  }

  const DEFAULT_HOTKEYS = {
    speedUp: { code: 'ArrowUp', altKey: true, ctrlKey: false, shiftKey: false, metaKey: false, label: 'Alt + ↑' },
    speedDown: { code: 'ArrowDown', altKey: true, ctrlKey: false, shiftKey: false, metaKey: false, label: 'Alt + ↓' },
    reset: { code: 'KeyR', altKey: true, ctrlKey: false, shiftKey: false, metaKey: false, label: 'Alt + R' },
    pip: { code: 'KeyP', altKey: true, ctrlKey: false, shiftKey: false, metaKey: false, label: 'Alt + P' }
  };

  function normalizeHotkey(hk) {
    if (!hk || typeof hk !== 'object') return null;
    return {
      code: typeof hk.code === 'string' ? hk.code : '',
      altKey: Boolean(hk.altKey),
      ctrlKey: Boolean(hk.ctrlKey),
      shiftKey: Boolean(hk.shiftKey),
      metaKey: Boolean(hk.metaKey),
      label: typeof hk.label === 'string' ? hk.label : '—'
    };
  }

  function normalizeHotkeys(stored) {
    const result = {};
    Object.keys(DEFAULT_HOTKEYS).forEach((action) => {
      const candidate = stored && stored[action] ? normalizeHotkey(stored[action]) : null;
      result[action] = candidate || Object.assign({}, DEFAULT_HOTKEYS[action]);
    });
    return result;
  }

  function isValidHotkey(hk) {
    if (!hk || !hk.code) return false;
    return Boolean(hk.ctrlKey || hk.altKey || hk.metaKey);
  }

  function matchHotkey(event, hk) {
    if (!hk || !hk.code || !event) return false;
    return event.code === hk.code &&
      Boolean(event.altKey) === Boolean(hk.altKey) &&
      Boolean(event.ctrlKey) === Boolean(hk.ctrlKey) &&
      Boolean(event.shiftKey) === Boolean(hk.shiftKey) &&
      Boolean(event.metaKey) === Boolean(hk.metaKey);
  }

  const KEY_NAMES = {
    ArrowUp: '↑',
    ArrowDown: '↓',
    ArrowLeft: '←',
    ArrowRight: '→',
    Space: 'Space',
    Enter: 'Enter',
    Tab: 'Tab',
    Backspace: 'Backspace',
    Delete: 'Delete',
    Insert: 'Insert',
    Home: 'Home',
    End: 'End',
    PageUp: 'PageUp',
    PageDown: 'PageDown'
  };

  function describeKey(code, key) {
    if (!code) return '';
    if (code.startsWith('Key')) return code.slice(3).toUpperCase();
    if (code.startsWith('Digit')) return code.slice(5);
    if (code.startsWith('Numpad') && code.length === 7) return code.slice(6);
    if (KEY_NAMES[code]) return KEY_NAMES[code];
    if (typeof key === 'string' && key.length === 1) return key.toUpperCase();
    return code;
  }

  function buildHotkeyLabel(event, isMac) {
    const parts = [];
    const isMacPlatform = Boolean(isMac);
    if (event.ctrlKey) parts.push('Ctrl');
    if (event.altKey) parts.push('Alt');
    if (event.shiftKey) parts.push('Shift');
    if (event.metaKey) parts.push(isMacPlatform ? '⌘' : 'Win');
    parts.push(describeKey(event.code, event.key));
    return parts.join(' + ');
  }

  function isMacPlatform() {
    const nav = typeof navigator !== 'undefined' ? navigator : null;
    if (!nav) return false;
    return /Mac|iPhone|iPad|iPod/i.test(nav.platform || nav.userAgent || '');
  }

  const VSC = Object.freeze({
    MIN_SPEED,
    MAX_SPEED,
    SPEED_STEP,
    DEFAULT_HOTKEYS,
    roundSpeed,
    clampSpeed,
    formatSpeed,
    normalizeHotkey,
    normalizeHotkeys,
    isValidHotkey,
    matchHotkey,
    describeKey,
    buildHotkeyLabel,
    isMacPlatform
  });

  root.VSC = VSC;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = VSC;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
