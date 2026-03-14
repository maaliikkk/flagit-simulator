// src/background/background.js
console.log("%c🚀 FlagIt: Background Script Loaded & Active", "color: #f59e0b; font-weight: bold;");

const REMINDER_TIMER_MS = 3 * 60 * 60 * 1000; // 3 hours

// --- 1. INIT STORAGE ---
chrome.runtime.onInstalled.addListener(() => {
  console.log("[BG DEBUG] Extension Installed. Initializing storage...");
  chrome.storage.local.set({ 
    scannerStates: {}, 
    offTimestamps: {}, 
    lastPlatform: null 
  });
});

chrome.runtime.onStartup.addListener(() => {
  chrome.storage.local.set({ lastPlatform: null });
});

// --- 2. HELPER: PLATFORM DETECTION ---
function detectPlatformFromUrl(url) {
  if (!url) return null;
  if (url.includes("mail.google.com")) return "gmail";
  if (url.includes("telegram.org")) return "telegram";
  if (url.includes("teams.microsoft.com") || url.includes("teams.live.com")) return "teams";
  if (url.includes("outlook.live.com") || url.includes("outlook.office.com") || url.includes("outlook.com")) return "outlook";
  return null;
}

function updateLastActivePlatform(tabId, url) {
  const platform = detectPlatformFromUrl(url);
  if (platform) {
    chrome.storage.local.set({ lastPlatform: platform }, () => {
      chrome.runtime.sendMessage({ type: "PLATFORM_DETECTED", platform })
        .catch(() => { /* Popup closed, ignore */ });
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

// --- 3. MESSAGE HANDLER (Traffic Controller) ---
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {

  // A. Handle Scanner States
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

  if (request.type === "SET_SCANNER_STATE") {
    console.log(`[BG DEBUG] Setting ${request.platform} scanner to: ${request.state}`);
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

  // B. Handle UI Popups (Threats only)
  if (request.type === "REQUEST_OPEN_POPUP") {
    console.log("%c[BG DEBUG] 🚨 Threat detected signal received. Opening popup...", "color: #ef4444; font-weight: bold;");
    
    // Tiny delay to ensure window focus and handle the "Could not find active window" error
    setTimeout(() => {
      chrome.windows.getLastFocused({ windowTypes: ['normal'] }, (window) => {
        if (window) {
          chrome.action.openPopup().catch((err) => {
            console.warn("[BG DEBUG] Auto-popup note: Browser may require a user gesture or specific flags enabled. Error:", err.message);
          });
        } else {
          console.error("[BG DEBUG] Failed: No active browser window found to anchor popup.");
        }
      });
    }, 150);

    sendResponse({ success: true });
  }

  // C. Pass-through for UI Updates & Progress
  if (["SCANNING_STARTED", "SCAN_COMPLETED", "SHOW_THREAT_WARNING"].includes(request.type)) {
    
    if (request.type === "SCANNING_STARTED") {
        console.log("%c[BG DEBUG] ⏳ Progress: Scanning started...", "color: #38bdf8;");
    }
    
    if (request.type === "SCAN_COMPLETED") {
        console.log("%c[BG DEBUG] ✨ Progress: Scan finished (Safe). Storage updated.", "color: #22c55e;");
    }

    // Relay to Popup (if open)
    chrome.runtime.sendMessage(request).catch(() => {
        // Silent catch: popup is likely closed. 
    });
  }
});