function updateBadge(speed) {
  const valid = typeof speed === 'number' && Number.isFinite(speed);
  const numSpeed = valid ? speed : 1;
  if (Math.abs(numSpeed - 1) < 0.001) {
    chrome.action.setBadgeText({ text: '' });
  } else {
    const text = Math.round(numSpeed * 10) / 10 + 'x';
    chrome.action.setBadgeText({ text });
    chrome.action.setBadgeBackgroundColor({ color: '#0284c7' });
    if (chrome.action.setBadgeTextColor) {
      chrome.action.setBadgeTextColor({ color: '#ffffff' });
    }
  }
}

chrome.runtime.onStartup.addListener(() => {
  chrome.storage.local.get(['playbackSpeed'], (result) => {
    updateBadge(result.playbackSpeed);
  });
});

chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.get(['playbackSpeed'], (result) => {
    const speed = typeof result.playbackSpeed === 'number' ? result.playbackSpeed : 1;
    if (result.playbackSpeed === undefined) {
      chrome.storage.local.set({ playbackSpeed: 1 });
    }
    updateBadge(speed);
  });
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === 'local' && changes.playbackSpeed) {
    updateBadge(changes.playbackSpeed.newValue);
  }
});
