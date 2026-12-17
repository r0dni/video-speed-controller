document.addEventListener('DOMContentLoaded', () => {
  const speedButtons = document.querySelectorAll('.speed-btn');
  const speedBadge = document.getElementById('speed-badge');
  const extVersion = document.getElementById('ext-version');
  const stepDownBtn = document.getElementById('step-down');
  const stepUpBtn = document.getElementById('step-up');
  const resetSpeedBtn = document.getElementById('reset-speed');

  const toggleSettingsBtn = document.getElementById('toggle-settings');
  const togglePipBtn = document.getElementById('toggle-pip');
  const settingsPanel = document.getElementById('settings-panel');
  const resetHotkeysBtn = document.getElementById('reset-hotkeys');
  const hotkeyButtons = document.querySelectorAll('.hotkey-btn');
  const statusMsg = document.getElementById('status-msg');
  const lockSpeedToggle = document.getElementById('lock-speed-toggle');

  const DEFAULT_HOTKEYS = VSC.DEFAULT_HOTKEYS;
  const IS_MAC = VSC.isMacPlatform();

  let pageState = {
    restricted: false,
    failed: false,
    hasVideo: false,
    pipSupported: false,
    inPip: false,
    frames: [],
    tabId: null
  };
  let statusTimer = null;
  let storedHotkeys = VSC.normalizeHotkeys(null);

  // Display extension version
  if (extVersion && chrome.runtime && chrome.runtime.getManifest) {
    const manifest = chrome.runtime.getManifest();
    extVersion.textContent = `v${manifest.version}`;
  }

  function setStatus(text, type, autoHideMs) {
    if (!statusMsg) return;
    if (statusTimer) {
      clearTimeout(statusTimer);
      statusTimer = null;
    }
    if (!text) {
      statusMsg.textContent = '';
      statusMsg.className = 'status-msg hidden';
      return;
    }
    statusMsg.textContent = text;
    statusMsg.className = 'status-msg' + (type ? ' ' + type : '');
    if (autoHideMs) {
      statusTimer = setTimeout(() => {
        statusMsg.className = 'status-msg hidden';
        statusTimer = null;
      }, autoHideMs);
    }
  }

  function updateUI(activeSpeed) {
    const rounded = VSC.roundSpeed(Number(activeSpeed) || 1);
    speedBadge.textContent = rounded.toFixed(1) + 'x';

    speedButtons.forEach(btn => {
      const btnSpeed = parseFloat(btn.getAttribute('data-speed'));
      if (Math.abs(btnSpeed - rounded) < 0.001) {
        btn.classList.add('active');
      } else {
        btn.classList.remove('active');
      }
    });
  }

  function updateHotkeysUI(hotkeys) {
    hotkeyButtons.forEach(btn => {
      const action = btn.getAttribute('data-action');
      if (hotkeys[action] && hotkeys[action].label) {
        btn.textContent = hotkeys[action].label;
      }
    });
  }

  function applyHotkeys(hotkeys) {
    storedHotkeys = VSC.normalizeHotkeys(hotkeys);
    updateHotkeysUI(storedHotkeys);
  }

  // Helper to check if tab is restricted
  function isRestrictedTab(tab) {
    return !tab?.url ||
      tab.url.startsWith('chrome://') ||
      tab.url.startsWith('chrome-extension://') ||
      tab.url.startsWith('chrome-search://') ||
      tab.url.startsWith('chrome-untrusted://') ||
      tab.url.startsWith('devtools://') ||
      tab.url.startsWith('edge://') ||
      tab.url.startsWith('opera://') ||
      tab.url.startsWith('brave://') ||
      tab.url.startsWith('about:') ||
      tab.url.startsWith('view-source:');
  }

  function getActiveTab() {
    return new Promise((resolve) => {
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        resolve(tabs && tabs[0] ? tabs[0] : null);
      });
    });
  }

  function applySpeed(newSpeed) {
    const clamped = VSC.clampSpeed(newSpeed);

    chrome.storage.local.set({ playbackSpeed: clamped }, () => {
      updateUI(clamped);

      if (pageState.restricted) {
        setStatus('На этой странице управление недоступно');
        return;
      }

      getActiveTab().then((tab) => {
        if (!tab || !tab.id || isRestrictedTab(tab)) return;
        chrome.tabs.sendMessage(tab.id, { action: 'SET_SPEED', speed: clamped }, () => {
          if (!chrome.runtime.lastError) return;
          chrome.scripting.executeScript({
            target: { tabId: tab.id, allFrames: true },
            files: ['shared/constants.js', 'scripts/content.js']
          }).catch((err) => {
            console.debug('Content script injection failed:', err);
            setStatus('Не удалось применить скорость на этой странице', 'error', 3000);
          });
        });
      });
    });
  }

  // Runs in every frame; must stay self-contained
  function probeFrameForPip() {
    const videos = [];
    const collect = (node) => {
      if (!node) return;
      if (node.nodeType === 1) {
        if (node.tagName === 'VIDEO') videos.push(node);
        if (node.shadowRoot) collect(node.shadowRoot);
      }
      const children = node.children;
      if (children) {
        for (let i = 0; i < children.length; i++) collect(children[i]);
      }
    };
    collect(document.documentElement);

    let score = 0;
    let hasVideo = false;
    for (const v of videos) {
      if (v.disablePictureInPicture) continue;
      const rect = v.getBoundingClientRect();
      const style = window.getComputedStyle(v);
      if (style.display === 'none' || style.visibility === 'hidden' || parseFloat(style.opacity || '1') <= 0) continue;
      if (rect.width <= 0 || rect.height <= 0) continue;
      hasVideo = true;
      const playing = !v.paused && !v.ended ? 1 : 0;
      const ready2 = v.readyState >= 2 ? 1 : 0;
      const ready1 = v.readyState >= 1 ? 1 : 0;
      const area = Math.min(rect.width * rect.height, 10000000);
      const value = playing * 1e12 + ready2 * 1e9 + ready1 * 1e8 + area;
      if (value > score) score = value;
    }

    return {
      inPip: Boolean(document.pictureInPictureElement),
      hasVideo,
      score,
      pipEnabled: Boolean(document.pictureInPictureEnabled)
    };
  }

  async function probeTabFrames(tab) {
    if (!tab || !tab.id || isRestrictedTab(tab)) return { restricted: true, failed: false, frames: [] };
    try {
      const results = await chrome.scripting.executeScript({
        target: { tabId: tab.id, allFrames: true },
        func: probeFrameForPip
      });
      const frames = (results || [])
        .filter((item) => item && item.result)
        .map((item) => Object.assign({ frameId: item.frameId }, item.result));
      return { restricted: false, failed: false, frames };
    } catch (err) {
      console.debug('Failed to probe frames:', err);
      return { restricted: false, failed: true, frames: [] };
    }
  }

  function pickTargetFrame(frames) {
    if (!frames || frames.length === 0) return null;
    const inPip = frames.find((frame) => frame.inPip);
    if (inPip) return { frame: inPip, mode: 'exit' };
    const candidates = frames
      .filter((frame) => frame.hasVideo && frame.pipEnabled && frame.score > 0)
      .sort((a, b) => b.score - a.score);
    if (candidates.length > 0) return { frame: candidates[0], mode: 'enter' };
    const unsupported = frames.find((frame) => frame.hasVideo && !frame.pipEnabled);
    if (unsupported) return { frame: unsupported, mode: 'unsupported' };
    return null;
  }

  function sendMessageToFrame(tabId, frameId, message) {
    return new Promise((resolve, reject) => {
      chrome.tabs.sendMessage(tabId, message, { frameId }, (response) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
        } else {
          resolve(response);
        }
      });
    });
  }

  async function injectContentScript(tabId, frameId) {
    const target = { tabId };
    if (frameId !== undefined) target.frameIds = [frameId];
    await chrome.scripting.executeScript({
      target,
      files: ['shared/constants.js', 'scripts/content.js']
    });
  }

  async function syncPipButton(tabArg) {
    if (!togglePipBtn) return;
    const tab = tabArg || await getActiveTab();
    if (!tab || !tab.id || isRestrictedTab(tab)) {
      togglePipBtn.classList.remove('active');
      return;
    }
    const probe = await probeTabFrames(tab);
    if (probe.failed) {
      togglePipBtn.classList.remove('active');
      return;
    }
    togglePipBtn.classList.toggle('active', probe.frames.some((frame) => frame.inPip));
  }

  async function refreshPageState() {
    const tab = await getActiveTab();
    if (!tab || !tab.id || isRestrictedTab(tab)) {
      pageState = { restricted: true, failed: false, hasVideo: false, pipSupported: false, inPip: false, frames: [], tabId: null };
      if (togglePipBtn) {
        togglePipBtn.disabled = true;
        togglePipBtn.classList.remove('active');
      }
      setStatus('На этой странице управление недоступно');
      return pageState;
    }

    const probe = await probeTabFrames(tab);
    if (probe.failed) {
      pageState = { restricted: true, failed: true, hasVideo: false, pipSupported: false, inPip: false, frames: [], tabId: tab.id };
      if (togglePipBtn) {
        togglePipBtn.disabled = true;
        togglePipBtn.classList.remove('active');
      }
      setStatus('На этой странице управление недоступно');
      return pageState;
    }

    const frames = probe.frames;
    const hasVideo = frames.some((frame) => frame.hasVideo);
    const inPip = frames.some((frame) => frame.inPip);
    const pipSupported = frames.some((frame) => frame.hasVideo && frame.pipEnabled);
    pageState = { restricted: false, failed: false, hasVideo, pipSupported, inPip, frames, tabId: tab.id };

    if (togglePipBtn) {
      togglePipBtn.disabled = !hasVideo || (!pipSupported && !inPip);
      togglePipBtn.classList.toggle('active', inPip);
    }

    if (!hasVideo) {
      setStatus('Видео на странице не найдено — скорость применится позже', 'info');
    } else if (!pipSupported && !inPip) {
      setStatus('PiP не поддерживается на этой странице', 'info');
    } else {
      setStatus('');
    }
    return pageState;
  }

  // Check page state on popup open
  refreshPageState();

  // Load initial speed, hotkeys and settings from storage
  chrome.storage.local.get(['playbackSpeed', 'hotkeys', 'lockSpeed'], (result) => {
    const currentSpeed = result.playbackSpeed !== undefined ? result.playbackSpeed : 1;
    updateUI(currentSpeed);

    applyHotkeys(result.hotkeys);

    if (lockSpeedToggle) {
      lockSpeedToggle.checked = result.lockSpeed !== false;
    }
  });

  if (lockSpeedToggle) {
    lockSpeedToggle.addEventListener('change', () => {
      chrome.storage.local.set({ lockSpeed: lockSpeedToggle.checked });
    });
  }

  // Toggle settings panel
  if (toggleSettingsBtn && settingsPanel) {
    toggleSettingsBtn.addEventListener('click', () => {
      const willOpen = settingsPanel.classList.contains('hidden');
      settingsPanel.classList.toggle('hidden', !willOpen);
      toggleSettingsBtn.setAttribute('aria-expanded', String(willOpen));
    });
  }

  // Handle PiP button click
  if (togglePipBtn) {
    togglePipBtn.addEventListener('click', async () => {
      const tab = await getActiveTab();
      if (!tab || !tab.id || isRestrictedTab(tab)) {
        togglePipBtn.classList.remove('active');
        setStatus('На этой странице управление недоступно');
        return;
      }

      try {
        const probe = await probeTabFrames(tab);
        if (probe.failed) {
          setStatus('На этой странице управление недоступно');
          return;
        }

        const target = pickTargetFrame(probe.frames);
        if (!target) {
          togglePipBtn.classList.remove('active');
          setStatus('Видео на странице не найдено', 'info', 2500);
          return;
        }
        if (target.mode === 'unsupported') {
          setStatus('PiP не поддерживается на этой странице', 'info', 3000);
          return;
        }

        let response;
        try {
          response = await sendMessageToFrame(tab.id, target.frame.frameId, { action: 'TOGGLE_PIP' });
        } catch (sendErr) {
          // Content script is not injected yet (tab loaded before install/update)
          await injectContentScript(tab.id, target.frame.frameId);
          response = await sendMessageToFrame(tab.id, target.frame.frameId, { action: 'TOGGLE_PIP' });
        }

        const status = response && response.status;
        if (status === 'entered') {
          togglePipBtn.classList.add('active');
          setStatus('PiP включён', 'success', 1800);
        } else if (status === 'exited') {
          togglePipBtn.classList.remove('active');
          setStatus('PiP выключен', 'info', 1500);
        } else if (status === 'no_video') {
          togglePipBtn.classList.remove('active');
          setStatus('Видео на странице не найдено', 'info', 2500);
        } else if (status === 'not_ready') {
          setStatus('Видео ещё загружается', 'info', 2500);
        } else if (status === 'not_supported') {
          togglePipBtn.disabled = true;
          setStatus('PiP не поддерживается на этой странице', 'info', 3000);
        } else if (status === 'error') {
          if (response && response.name === 'NotAllowedError') {
            setStatus('Нажмите на страницу и повторите', 'error', 3500);
          } else {
            setStatus('Не удалось переключить PiP', 'error', 3000);
          }
          await syncPipButton(tab);
        } else {
          await syncPipButton(tab);
        }
      } catch (err) {
        console.debug('PiP toggle failed:', err);
        setStatus('Не удалось переключить PiP', 'error', 3000);
        await syncPipButton(tab);
      }
    });
  }

  // Handle speed button clicks
  speedButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      const newSpeed = parseFloat(btn.getAttribute('data-speed'));
      applySpeed(newSpeed);
    });
  });

  if (stepDownBtn) {
    stepDownBtn.addEventListener('click', () => {
      chrome.storage.local.get(['playbackSpeed'], (result) => {
        const currentSpeed = result.playbackSpeed !== undefined ? result.playbackSpeed : 1;
        applySpeed(currentSpeed - VSC.SPEED_STEP);
      });
    });
  }

  if (stepUpBtn) {
    stepUpBtn.addEventListener('click', () => {
      chrome.storage.local.get(['playbackSpeed'], (result) => {
        const currentSpeed = result.playbackSpeed !== undefined ? result.playbackSpeed : 1;
        applySpeed(currentSpeed + VSC.SPEED_STEP);
      });
    });
  }

  if (resetSpeedBtn) {
    resetSpeedBtn.addEventListener('click', () => {
      applySpeed(1.0);
    });
  }

  // Hotkey recording logic
  let activeKeydownListener = null;

  function restoreHotkeyLabels() {
    updateHotkeysUI(storedHotkeys);
  }

  function refreshHotkeyLabels() {
    chrome.storage.local.get(['hotkeys'], (result) => {
      applyHotkeys(result.hotkeys);
    });
  }

  function stopRecording() {
    if (activeKeydownListener) {
      window.removeEventListener('keydown', activeKeydownListener, true);
      activeKeydownListener = null;
    }
    hotkeyButtons.forEach(b => b.classList.remove('recording'));
  }

  // Cancel recording on click outside buttons
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.hotkey-btn')) {
      stopRecording();
      refreshHotkeyLabels();
    }
  });

  hotkeyButtons.forEach(btn => {
    btn.addEventListener('click', (event) => {
      event.stopPropagation();
      if (btn.classList.contains('recording')) return;

      stopRecording();
      restoreHotkeyLabels();

      btn.classList.add('recording');
      btn.textContent = 'Нажмите клавиши';

      const action = btn.getAttribute('data-action');

      const handleKeydown = (e) => {
        // Allow Escape to cancel recording
        if (e.key === 'Escape' || e.code === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          stopRecording();
          restoreHotkeyLabels();
          return;
        }

        if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key) ||
            ['ControlLeft', 'ControlRight', 'ShiftLeft', 'ShiftRight', 'AltLeft', 'AltRight', 'MetaLeft', 'MetaRight'].includes(e.code)) {
          return;
        }

        e.preventDefault();
        e.stopPropagation();

        const newHotkey = {
          code: e.code,
          altKey: e.altKey,
          ctrlKey: e.ctrlKey,
          shiftKey: e.shiftKey,
          metaKey: e.metaKey,
          label: VSC.buildHotkeyLabel(e, IS_MAC)
        };

        // Single keys (or Shift-only) would intercept page shortcuts/typing
        if (!VSC.isValidHotkey(newHotkey)) {
          btn.textContent = 'Нужен Ctrl/Alt/Win';
          return;
        }

        stopRecording();

        chrome.storage.local.get(['hotkeys'], (result) => {
          const hotkeys = VSC.normalizeHotkeys(result.hotkeys);

          // Prevent conflict / duplicates: clear conflicting actions
          for (const [existingAction, existingHk] of Object.entries(hotkeys)) {
            if (existingAction !== action && existingHk.code) {
              if (VSC.matchHotkey(newHotkey, existingHk)) {
                hotkeys[existingAction] = { code: '', altKey: false, ctrlKey: false, shiftKey: false, metaKey: false, label: '—' };
              }
            }
          }

          hotkeys[action] = newHotkey;
          chrome.storage.local.set({ hotkeys }, () => {
            applyHotkeys(hotkeys);
          });
        });
      };

      activeKeydownListener = handleKeydown;
      window.addEventListener('keydown', handleKeydown, true);
    });
  });

  if (resetHotkeysBtn) {
    resetHotkeysBtn.addEventListener('click', () => {
      stopRecording();
      const defaults = VSC.normalizeHotkeys(VSC.DEFAULT_HOTKEYS);
      chrome.storage.local.set({ hotkeys: defaults }, () => {
        applyHotkeys(defaults);
      });
    });
  }
});
