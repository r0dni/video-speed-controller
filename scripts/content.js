(() => {
  if (globalThis.__vscContentLoaded) return;
  globalThis.__vscContentLoaded = true;

  const VSC = globalThis.VSC;

  let currentSpeed = 1.0;
  let currentHotkeys = VSC.normalizeHotkeys(null);
  let lockSpeed = true;
  let osdElement = null;
  let osdTimeout = null;

  const pendingRates = new WeakSet();
  const knownVideos = new WeakSet();
  const observedRoots = new WeakSet();

  // ---------- OSD ----------

  function getOsdHost() {
    const fs = document.fullscreenElement;
    return fs && fs.tagName !== 'VIDEO' ? fs : document.documentElement;
  }

  function ensureOsdElement() {
    if (!osdElement) {
      osdElement = document.createElement('div');
      osdElement.id = 'vsc-osd-badge';
      osdElement.setAttribute('aria-hidden', 'true');
      Object.assign(osdElement.style, {
        position: 'fixed',
        top: '24px',
        right: '24px',
        zIndex: '2147483647',
        pointerEvents: 'none',
        background: 'rgba(15, 23, 42, 0.78)',
        backdropFilter: 'blur(10px)',
        WebkitBackdropFilter: 'blur(10px)',
        border: '1px solid rgba(56, 189, 248, 0.4)',
        color: '#38bdf8',
        fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
        fontSize: '18px',
        fontWeight: 'bold',
        borderRadius: '10px',
        padding: '8px 16px',
        boxShadow: '0 4px 20px rgba(0, 0, 0, 0.4), inset 0 1px 0 rgba(255, 255, 255, 0.15)',
        opacity: '1',
        whiteSpace: 'nowrap',
        transition: 'opacity 0.3s ease'
      });
    }
    const host = getOsdHost();
    if (osdElement.parentNode !== host) {
      host.appendChild(osdElement);
    }
    return osdElement;
  }

  function showOSD(text) {
    const element = ensureOsdElement();
    element.textContent = text;
    element.style.opacity = '1';

    if (osdTimeout) {
      clearTimeout(osdTimeout);
    }

    osdTimeout = setTimeout(() => {
      if (osdElement) {
        osdElement.style.opacity = '0';
      }
    }, 1200);
  }

  function showSpeedOSD(speed) {
    showOSD(VSC.formatSpeed(speed));
  }

  function keepOsdInFullscreen() {
    if (osdElement) {
      const host = getOsdHost();
      if (osdElement.parentNode !== host) {
        host.appendChild(osdElement);
      }
    }
  }

  document.addEventListener('fullscreenchange', keepOsdInFullscreen, true);

  // ---------- Video discovery (light DOM + open shadow roots) ----------

  function observeRoot(root) {
    if (!root || observedRoots.has(root) || !videoObserver) return;
    observedRoots.add(root);
    try {
      videoObserver.observe(root, { childList: true, subtree: true });
    } catch (err) {
      console.debug('Failed to observe root:', err);
    }
  }

  function collectVideosFromNode(node, out) {
    if (!node) return;
    if (node.nodeType === 1) {
      if (node.tagName === 'VIDEO') {
        out.push(node);
      }
      if (node.shadowRoot) {
        observeRoot(node.shadowRoot);
        collectVideosFromNode(node.shadowRoot, out);
      }
    }
    const children = node.children;
    if (children) {
      for (let i = 0; i < children.length; i++) {
        collectVideosFromNode(children[i], out);
      }
    }
  }

  function getAllVideos() {
    const out = [];
    collectVideosFromNode(document.documentElement, out);
    return out;
  }

  function handleMutations(mutations) {
    const found = [];
    for (const mutation of mutations) {
      if (!mutation.addedNodes) continue;
      for (const node of mutation.addedNodes) {
        collectVideosFromNode(node, found);
      }
    }
    found.forEach(registerVideo);
  }

  const videoObserver = typeof MutationObserver !== 'undefined'
    ? new MutationObserver(handleMutations)
    : null;

  function setVideoRate(video, rate) {
    if (!video || Math.abs(video.playbackRate - rate) < 0.001) return;
    try {
      pendingRates.add(video);
      video.playbackRate = rate;
      setTimeout(() => pendingRates.delete(video), 60);
    } catch (err) {
      pendingRates.delete(video);
      console.debug('Failed to set playbackRate:', err);
    }
  }

  function onVideoPlaybackEvent(event) {
    const video = event.currentTarget;
    if (!video || !lockSpeed) return;
    if (Math.abs(video.playbackRate - currentSpeed) > 0.001) {
      setVideoRate(video, currentSpeed);
    }
  }

  function onVideoRateChange(event) {
    const video = event.currentTarget;
    if (!video || pendingRates.has(video)) return;
    if (lockSpeed) {
      if (Math.abs(video.playbackRate - currentSpeed) > 0.001) {
        setVideoRate(video, currentSpeed);
      }
    } else if (video.playbackRate > 0) {
      currentSpeed = VSC.roundSpeed(video.playbackRate);
    }
  }

  function registerVideo(video) {
    if (!video || video.tagName !== 'VIDEO') return;
    if (!knownVideos.has(video)) {
      knownVideos.add(video);
      video.addEventListener('play', onVideoPlaybackEvent);
      video.addEventListener('playing', onVideoPlaybackEvent);
      video.addEventListener('loadedmetadata', onVideoPlaybackEvent);
      video.addEventListener('ratechange', onVideoRateChange);
    }
    if (Math.abs(video.playbackRate - currentSpeed) > 0.001) {
      setVideoRate(video, currentSpeed);
    }
  }

  // Apply speed to all known and newly discovered videos
  function applySpeed(speed) {
    currentSpeed = VSC.clampSpeed(speed);
    getAllVideos().forEach(registerVideo);
  }

  if (videoObserver && document.documentElement) {
    try {
      videoObserver.observe(document.documentElement, { childList: true, subtree: true });
    } catch (err) {
      console.debug('Failed to observe document:', err);
    }
  }

  // ---------- Storage sync ----------

  chrome.storage.local.get(['playbackSpeed', 'hotkeys', 'lockSpeed'], (result) => {
    if (result.playbackSpeed !== undefined) {
      currentSpeed = VSC.clampSpeed(result.playbackSpeed);
    }
    if (result.hotkeys) {
      currentHotkeys = VSC.normalizeHotkeys(result.hotkeys);
    }
    lockSpeed = result.lockSpeed !== false;
    applySpeed(currentSpeed);
  });

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'local') return;
    if (changes.playbackSpeed) {
      applySpeed(changes.playbackSpeed.newValue);
    }
    if (changes.hotkeys) {
      currentHotkeys = VSC.normalizeHotkeys(changes.hotkeys.newValue);
    }
    if (changes.lockSpeed) {
      const nextLock = changes.lockSpeed.newValue !== false;
      const wasLocked = lockSpeed;
      lockSpeed = nextLock;
      if (!wasLocked && lockSpeed) {
        applySpeed(currentSpeed);
      }
    }
  });

  // ---------- Messages from popup ----------

  chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (sender && sender.id && chrome.runtime.id && sender.id !== chrome.runtime.id) return;
    if (!request || typeof request !== 'object') return;

    if (request.action === 'SET_SPEED') {
      applySpeed(request.speed);
      sendResponse({ status: 'success' });
    } else if (request.action === 'TOGGLE_PIP') {
      Promise.resolve(togglePiP()).then((res) => {
        sendResponse(res || { status: 'ok' });
      });
      return true; // Keep channel open for async response
    }
  });

  // ---------- Picture-in-Picture ----------

  function findBestVideo() {
    const videos = getAllVideos().filter(v => {
      if (v.disablePictureInPicture) return false;
      const rect = v.getBoundingClientRect();
      const style = window.getComputedStyle(v);
      const isVisible = style.display !== 'none' && style.visibility !== 'hidden' && parseFloat(style.opacity || '1') > 0;
      return isVisible && rect.width > 0 && rect.height > 0;
    });

    if (videos.length === 0) return null;

    const ranked = videos.map((v) => {
      const rect = v.getBoundingClientRect();
      const playing = !v.paused && !v.ended ? 1 : 0;
      const ready = v.readyState >= 2 ? 2 : (v.readyState >= 1 ? 1 : 0);
      const area = Math.min(rect.width * rect.height, 10000000);
      return { v, ready, score: playing * 1e12 + ready * 1e9 + area };
    }).sort((a, b) => b.score - a.score);

    const readyVideo = ranked.find((item) => item.ready > 0);
    return (readyVideo || ranked[0]).v;
  }

  function togglePiP() {
    try {
      if (!document.pictureInPictureEnabled) {
        showOSD('PiP не поддерживается');
        return Promise.resolve({ status: 'not_supported' });
      }

      if (document.pictureInPictureElement) {
        return document.exitPictureInPicture()
          .then(() => {
            showOSD('PiP выкл.');
            return { status: 'exited' };
          })
          .catch(err => {
            console.debug('Failed to exit PiP:', err);
            showOSD('Ошибка PiP');
            return { status: 'error', message: err.name || err.message };
          });
      }

      const targetVideo = findBestVideo();
      if (!targetVideo) {
        showOSD('Видео не найдено');
        return Promise.resolve({ status: 'no_video' });
      }

      if (targetVideo.readyState === 0) {
        showOSD('Видео загружается…');
        return Promise.resolve({ status: 'not_ready' });
      }

      return targetVideo.requestPictureInPicture()
        .then(() => {
          showOSD('PiP вкл.');
          return { status: 'entered' };
        })
        .catch(err => {
          console.debug('Failed to request PiP:', err);
          if (err.name === 'NotAllowedError') {
            showOSD('PiP: кликните по странице');
          } else if (err.name === 'InvalidStateError') {
            showOSD('Видео загружается…');
          } else {
            showOSD('PiP недоступен');
          }
          return { status: 'error', name: err.name, message: err.message };
        });
    } catch (err) {
      console.debug('togglePiP error:', err);
      showOSD('Ошибка PiP');
      return Promise.resolve({ status: 'error', message: err.message });
    }
  }

  // ---------- Hotkeys ----------

  document.addEventListener('keydown', (e) => {
    if (e.defaultPrevented) return;

    const activeEl = document.activeElement;
    if (activeEl) {
      const tagName = activeEl.tagName;
      if (tagName === 'INPUT' || tagName === 'TEXTAREA' || tagName === 'SELECT' || activeEl.isContentEditable) {
        return;
      }
    }

    if (VSC.matchHotkey(e, currentHotkeys.pip)) {
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat) togglePiP();
      return;
    }

    let newSpeed = null;
    if (VSC.matchHotkey(e, currentHotkeys.speedUp)) {
      newSpeed = currentSpeed + VSC.SPEED_STEP;
    } else if (VSC.matchHotkey(e, currentHotkeys.speedDown)) {
      newSpeed = currentSpeed - VSC.SPEED_STEP;
    } else if (VSC.matchHotkey(e, currentHotkeys.reset)) {
      newSpeed = 1.0;
    }

    if (newSpeed !== null) {
      e.preventDefault();
      e.stopPropagation();

      const clamped = VSC.clampSpeed(newSpeed);

      chrome.storage.local.set({ playbackSpeed: clamped }, () => {
        applySpeed(clamped);
        showSpeedOSD(clamped);
      });
    }
  }, true);

  const manifest = (chrome.runtime && typeof chrome.runtime.getManifest === 'function')
    ? chrome.runtime.getManifest()
    : null;
  const versionSuffix = manifest && manifest.version ? ` (v${manifest.version})` : '';
  console.log(`Video Speed Controller content script${versionSuffix} loaded and active`);
})();
