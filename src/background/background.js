// src/background/background.js
console.log("🚀 FlagIt: Background script loaded");

const REMINDER_TIMER_MS = 3 * 60 * 60 * 1000; // 3 hours

// --- INIT STORAGE ---
chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.set({ 
    scannerStates: {}, 
    offTimestamps: {}, 
    lastPlatform: null 
  });
});

// --- HELPER: Detect platform from URL ---
function detectPlatformFromUrl(url) {
  if (!url) return null;
  if (url.includes("mail.google.com")) return "gmail";
  if (url.includes("telegram.org")) return "telegram";
  if (url.includes("teams.microsoft.com") || url.includes("teams.live.com")) return "teams";
  if (url.includes("outlook.live.com") || url.includes("outlook.office.com") || url.includes("outlook.com")) return "outlook";
  return null;
}

// --- TRACK LAST ACTIVE SUPPORTED PLATFORM ---
function updateLastActivePlatform(tabId, url) {
  const platform = detectPlatformFromUrl(url);
  if (platform) {
    chrome.storage.local.set({ lastPlatform: platform }, () => {
      chrome.runtime.sendMessage({ type: "PLATFORM_DETECTED", platform })
        .catch(() => { /* Popup closed */ });
    });
  }
}

chrome.tabs.onActivated.addListener(({ tabId }) => {
  chrome.tabs.get(tabId, (tab) => {
    if (tab?.url) updateLastActivePlatform(tabId, tab.url);
  });
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status === "complete" && tab?.url) updateLastActivePlatform(tabId, tab.url);
});

// --- MESSAGE HANDLER ---
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {

  // 1. SCANNING STARTED
  if (request.type === "SCANNING_STARTED") {
    chrome.storage.local.remove(["scanResult", "chatReport", "popupReason"], () => {
      chrome.runtime.sendMessage({ type: "SCANNING_STARTED" }).catch(() => {});
    });
    return false;
  }

  // 2. SCANNING FINISHED
  if (request.type === "SCANNING_FINISHED") {
    chrome.runtime.sendMessage({ type: "SCANNING_FINISHED", hasThreats: request.hasThreats }).catch(() => {});
    return false;
  }

  // 3. NEW: REQUEST AUTO-OPEN POPUP (Used by both Chat and Email)
  if (request.type === "REQUEST_OPEN_POPUP") {
    chrome.action.openPopup().catch((err) => {
      console.log("⚠️ Auto-popup note: Browser may require a user gesture or specific flags enabled.", err);
    });
    return false;
  }

  // 4. SET ACTIVE PLATFORM
  if (request.type === "SET_ACTIVE_PLATFORM") {
    chrome.storage.local.set({ lastPlatform: request.platform }, () => {
      chrome.runtime.sendMessage({ type: "PLATFORM_DETECTED", platform: request.platform }).catch(() => {});
    });
    return false;
  }

  // 5. CHECK SCANNER STATE (Gatekeeper)
  if (request.type === "CHECK_SCANNER_STATE") {
    chrome.storage.local.get(['scannerStates', 'offTimestamps'], (data) => {
      const platform = request.platform;
      const state = data.scannerStates?.[platform] || 'UNINITIALIZED';
      const lastOff = data.offTimestamps?.[platform];
      let shouldPrompt = state === 'UNINITIALIZED' || 
                         (state === 'OFF' && lastOff && (Date.now() - lastOff > REMINDER_TIMER_MS));
      sendResponse({ state, shouldPrompt });
    });
    return true; 
  }

  // 6. SET SCANNER STATE
  if (request.type === "SET_SCANNER_STATE") {
    chrome.storage.local.get(['scannerStates', 'offTimestamps'], (data) => {
      const states = data.scannerStates || {};
      const timestamps = data.offTimestamps || {};
      states[request.platform] = request.state;
      timestamps[request.platform] = request.state === 'OFF' ? Date.now() : null;
      chrome.storage.local.set({ scannerStates: states, offTimestamps: timestamps }, () => {
        sendResponse({ success: true });
      });
    });
    return true;
  }

  // 7. SCAN COMPLETED (Primarily for Emails)
  if (request.type === "SCAN_COMPLETED") {
    // Relay to React UI
    chrome.runtime.sendMessage(request).catch(() => {});
    return false;
  }

  // 8. OPEN EXTENSION POPUP (Triggered by manual button)
  if (request.type === "OPEN_EXTENSION_POPUP") {
    chrome.action.openPopup().catch(err => console.log("Popup block:", err));
    return false;
  }
});