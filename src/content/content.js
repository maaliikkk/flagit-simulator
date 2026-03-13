// src/content/content.js
console.log("🚀 FlagIt content script loaded on:", window.location.hostname);

const SERVER_BASE = "http://127.0.0.1:8000"; 
const ENDPOINTS = {
  email: "/predict/email",
  chat: "/predict/chat",
  universal: "/predict/universal"
};

const scannedTextCache = new Set();
let chatReportBuffer = { platform: null, detectedPhishing: [] };
let popupDebounceTimer = null;
let pendingScanCount = 0;
let currentChatId = null; 

// --- CSS FOR UI HIGHLIGHTING ---
const style = document.createElement('style');
style.textContent = `
  .flagit-phishing-bubble {
    border: 2px solid #ef4444 !important;
    background-color: rgba(239, 68, 68, 0.12) !important;
    border-radius: 12px !important;
    padding: 8px !important;
    position: relative !important;
    transition: all 0.3s ease;
  }
  .flagit-warning-label {
    color: #ef4444 !important;
    font-size: 10px !important;
    font-weight: bold !important;
    display: block !important;
    margin-bottom: 4px !important;
    text-transform: uppercase;
    letter-spacing: 0.5px;
  }
`;
document.head.appendChild(style);

// --- UTILITY FUNCTIONS ---
function safeSendMessage(message, callback) {
  try {
    if (chrome.runtime?.id) {
      chrome.runtime.sendMessage(message, (response) => {
        if (chrome.runtime?.lastError) { /* Silent */ }
        if (callback) callback(response);
      });
    }
  } catch (error) { console.log("🔄 FlagIt Note: Extension context invalidated.", error); }
}

function extractUrls(text) {
  const urlPattern = /((?:https?:\/\/|www\.|t\.me\/)[^\s\^!<>"]+)/gi;
  const matches = text.match(urlPattern) || [];
  return matches.map(url => {
    let cleanUrl = url.replace(/[.,!?;:]+$/, '');
    if (cleanUrl.toLowerCase().startsWith('www.')) {
      cleanUrl = 'http://' + cleanUrl;
    }
    return cleanUrl;
  });
}

function triggerCombinedChatPopup() {
  if (pendingScanCount > 0) return;

  const threatCount = chatReportBuffer.detectedPhishing.length;
  console.log(`🚨 [FlagIt] Batching complete. Found ${threatCount} threats.`);
  
  chrome.storage.local.set({
    scanningState: 'idle', 
    popupReason: threatCount > 0 ? 'chat_threat_detected' : 'scan_clean',
    chatReport: { 
      platform: chatReportBuffer.platform,
      detectedPhishing: [...chatReportBuffer.detectedPhishing],
      isClean: threatCount === 0
    }
  }, () => {
    safeSendMessage({ type: "SCANNING_FINISHED", hasThreats: threatCount > 0 });
    if (threatCount > 0) {
      safeSendMessage({ type: "REQUEST_OPEN_POPUP" });
    }
  });
}

// --- SERVER COMMUNICATION ---
async function sendToServerForDetection(platform, subject, body, traceId, foundUrls = [], targetNode = null, associatedChatId = null) {
  const textKey = body.trim();
  
  console.log(`[FlagIt Scan Initiation] Text: "${body.substring(0, 150)}..." | URLs:`, foundUrls);

  if (scannedTextCache.has(textKey)) {
    console.log("[FlagIt] Duplicate text detected in cache. Skipping server call.");
    if (platform === 'teams' || platform === 'telegram') {
      pendingScanCount = Math.max(0, pendingScanCount - 1);
      if (pendingScanCount === 0) triggerCombinedChatPopup();
    }
    return; 
  }
  scannedTextCache.add(textKey);

  try {
    let endpoint = (platform === "gmail" || platform === "outlook") ? ENDPOINTS.email : ENDPOINTS.chat;
    const urlToSend = foundUrls.length > 0 ? foundUrls[0] : null;

    let payload = (platform === "gmail" || platform === "outlook") 
      ? { raw_content: `${subject}\n\n${body}` }
      : { platform, text: body, sender: subject || "", url: urlToSend };

    const response = await fetch(`${SERVER_BASE}${endpoint}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    if (!response.ok) throw new Error("Server error");
    const result = await response.json();

    console.log(`[FlagIt Server Response] Score: ${result.score} | Phishing: ${result.is_phishing} | Reasons:`, result.reasons);

    if (associatedChatId && associatedChatId !== currentChatId) {
        console.log("[FlagIt] Dropping obsolete result from previous chat session.");
        return;
    }

    if (result.is_phishing || result.score > 0.4) {
      let filteredReasons = (result.reasons || []).filter(r => {
        if (!urlToSend && r.toLowerCase().includes('url')) return false;
        return true;
      });

      if (filteredReasons.length === 0) {
        filteredReasons = result.score > 0.7 
          ? ["Critical: Aggressive social engineering signatures detected."]
          : ["Behavioral: Unusual request patterns detected for this platform."];
      }

      if (targetNode && !targetNode.hasAttribute('data-flagit-verified')) {
        targetNode.setAttribute('data-flagit-verified', 'true');
        targetNode.classList.add('flagit-phishing-bubble');
        if (!targetNode.querySelector('.flagit-warning-label')) {
          const label = document.createElement('span');
          label.className = 'flagit-warning-label';
          label.innerText = '⚠️ FLAGIT: SUSPECTED PHISHING';
          targetNode.prepend(label);
        }
      }

      if (platform === 'teams' || platform === 'telegram') {
        chatReportBuffer.platform = platform;
        chatReportBuffer.detectedPhishing.push({
          text: body, reasons: filteredReasons, score: result.score, sender: subject || "" 
        });
      } else {
        chrome.storage.local.set({
          popupReason: 'email_open',
          currentEmailId: traceId,
          scanResult: { ...result, reasons: filteredReasons, platform }
        }, () => {
          safeSendMessage({ type: "REQUEST_OPEN_POPUP" });
        });
      }
    } 

    if (platform === 'teams' || platform === 'telegram') {
      pendingScanCount = Math.max(0, pendingScanCount - 1);
      if (pendingScanCount === 0) {
        clearTimeout(popupDebounceTimer);
        popupDebounceTimer = setTimeout(triggerCombinedChatPopup, 500);
      }
    } else {
      chrome.storage.local.set({ scanningState: 'idle' });
      safeSendMessage({ type: "SCAN_COMPLETED", emailId: traceId, scanResult: result });
    }
    
  } catch (err) {
    console.error("❌ [FlagIt] Communication Error:", err);
    if (platform === 'teams' || platform === 'telegram') {
      pendingScanCount = Math.max(0, pendingScanCount - 1);
      if (pendingScanCount === 0) triggerCombinedChatPopup();
    }
    scannedTextCache.delete(textKey);
  }
}

// --- TELEGRAM DETECTOR ---
function detectTelegramChatOpen() {
  const clearContext = () => {
    currentChatId = Date.now().toString(); 
    chatReportBuffer = { platform: 'telegram', detectedPhishing: [] };
    scannedTextCache.clear();
    pendingScanCount = 0;
    document.querySelectorAll('.message, .Message, .bubble').forEach(el => {
        el.setAttribute('data-flagit-old-context', 'true');
    });
    chrome.storage.local.remove(['chatReport', 'popupReason', 'scanResult'], () => {
      chrome.storage.local.set({ scanningState: 'scanning' });
      safeSendMessage({ type: "SCANNING_STARTED" });
    });
  };

  document.addEventListener('mousedown', (event) => {
    if (event.target.closest('.ListItem, .chatlist-chat, .row-chat, .rb, [data-peer-id]')) {
        clearContext();
    }
  }, true);

  document.addEventListener('click', (event) => {
    if (!event.target.closest('.ListItem, .chatlist-chat, .row-chat, .rb, [data-peer-id]')) return;
    setTimeout(() => {
      const newNodes = Array.from(document.querySelectorAll('.message:not([data-flagit-old-context]), .Message:not([data-flagit-old-context])')).slice(-5);
      if (newNodes.length === 0) {
        chrome.storage.local.set({ scanningState: 'idle', popupReason: 'scan_clean' });
        safeSendMessage({ type: "SCANNING_FINISHED", hasThreats: false });
        return;
      }
      pendingScanCount = newNodes.length;
      newNodes.forEach((node, i) => {
        const textHolder = node.querySelector('.text-content, .message-text-content, .text') || node;
        let text = textHolder.innerText.trim();
        if (text.length < 5 || node.hasAttribute('data-flagit-scanned')) {
            pendingScanCount = Math.max(0, pendingScanCount - 1);
            if (pendingScanCount === 0) triggerCombinedChatPopup();
            return;
        }
        node.setAttribute('data-flagit-scanned', 'true');
        const isOut = node.classList.contains('message-out') || node.closest('.own');
        sendToServerForDetection("telegram", isOut ? "Me" : "Contact", text, `tg_${Date.now()}_${i}`, extractUrls(text), node, currentChatId);
      });
    }, 1500); 
  }, true);
}

// --- TEAMS DETECTOR ---
function detectTeamsChatOpen() {
  let scanTimeout = null;
  const clearTeamsContext = () => {
    currentChatId = Date.now().toString();
    chatReportBuffer = { platform: 'teams', detectedPhishing: [] };
    scannedTextCache.clear();
    pendingScanCount = 0;
    document.querySelectorAll('[data-tid="chat-pane-message"] [id^="content-"], .fui-ChatMessage__body').forEach(el => {
        el.setAttribute('data-flagit-old-context', 'true');
        el.removeAttribute('data-flagit-scanned');
    });
    chrome.storage.local.remove(['chatReport', 'popupReason', 'scanResult'], () => {
      chrome.storage.local.set({ scanningState: 'scanning' });
      safeSendMessage({ type: "SCANNING_STARTED" });
    });
  };

  const performTeamsScan = () => {
    const messageNodes = Array.from(document.querySelectorAll('[data-tid="chat-pane-message"] [id^="content-"]:not([data-flagit-old-context]), .fui-ChatMessage__body:not([data-flagit-old-context])'));
    if (messageNodes.length === 0) return; 
    const targets = messageNodes.slice(-5);
    pendingScanCount = targets.length;
    targets.forEach((node, index) => {
      const text = node.innerText.trim();
      if (text.length < 4 || node.hasAttribute('data-flagit-scanned')) {
        pendingScanCount = Math.max(0, pendingScanCount - 1);
        if (pendingScanCount === 0) triggerCombinedChatPopup();
        return;
      }
      node.setAttribute('data-flagit-scanned', 'true');
      const isOut = node.closest('.fui-ChatEntity__isSelf, [data-tid="chat-pane-message-out"]');
      sendToServerForDetection("teams", isOut ? "Me" : "Contact", text, `teams_${Date.now()}_${index}`, extractUrls(text), node, currentChatId);
    });
  };

  document.addEventListener('mousedown', (e) => {
    if (e.target.closest('[data-tid="chat-list-item"], .fui-ChatListItem')) {
        clearTeamsContext();
    }
  }, true);

  const observer = new MutationObserver(() => { 
    clearTimeout(scanTimeout); 
    scanTimeout = setTimeout(performTeamsScan, 1500); 
  });
  observer.observe(document.body, { childList: true, subtree: true });
}

// --- GMAIL DETECTOR ---
function detectGmailEmailOpen() {
  document.addEventListener('click', (event) => {
    const emailRow = event.target.closest('.zA');
    if (!emailRow) return;
    chrome.storage.local.remove(['chatReport', 'popupReason', 'scanResult']);
    chrome.storage.local.set({ scanningState: 'scanning' });
    safeSendMessage({ type: "SCANNING_STARTED" });
    const subject = emailRow.querySelector('.y6')?.textContent || 'Unknown';
    setTimeout(() => { 
      const body = document.querySelector('.a3s')?.innerText || ""; 
      sendToServerForDetection("gmail", subject, body, `gmail_${Date.now()}`, extractUrls(body)); 
    }, 1000);
  }, true);
}

// --- UPDATED OUTLOOK DETECTOR (NUCLEAR FIX) ---
function detectOutlookEmailOpen() {
  console.log("🛠️ [FlagIt] Outlook Observer Active");
  let lastScannedId = null;

  const observer = new MutationObserver(() => {
    // 1. Look for the Subject
    const subjectNode = document.querySelector('[data-testid="onboarding-test-id"] [title], .j_P6_ [title], #ItemHeaderTitle');
    const subject = subjectNode?.innerText || subjectNode?.title || "Outlook Email";

    // 2. Look for the unique ID of the message to prevent infinite loops
    const messageContainer = document.querySelector('.ReadingPaneContainer, #ReadingPaneContainerId, [role="main"]');
    if (!messageContainer) return;

    // 3. Look for the Body
    const bodyNode = document.querySelector('[aria-label="Message body"], .x_S158_, .wide-content-host, #Item.MessagePartBody');
    const bodyText = bodyNode?.innerText.trim() || "";

    // 4. Validate and scan
    if (bodyText.length > 20 && bodyText !== lastScannedId) {
      console.log("📨 [FlagIt] Outlook Message Detected, scanning...");
      lastScannedId = bodyText; // Use text content as pseudo-ID for uniqueness

      chrome.storage.local.remove(['chatReport', 'popupReason', 'scanResult']);
      chrome.storage.local.set({ scanningState: 'scanning' });
      safeSendMessage({ type: "SCANNING_STARTED" });

      sendToServerForDetection("outlook", subject, bodyText, `outlook_${Date.now()}`, extractUrls(bodyText));
    }
  });

  observer.observe(document.body, { childList: true, subtree: true });
}

// --- INITIALIZATION ---
const hostname = window.location.hostname;
let currentPlatform = null;
if (hostname.includes('mail.google.com')) currentPlatform = 'gmail';
else if (hostname.includes('telegram.org')) currentPlatform = 'telegram';
else if (hostname.includes('teams.microsoft.com') || hostname.includes('teams.live.com')) currentPlatform = 'teams';
else if (hostname.includes('outlook')) currentPlatform = 'outlook';

if (currentPlatform) {
  chrome.storage.local.set({ lastPlatform: currentPlatform }, () => { 
    safeSendMessage({ type: "SET_ACTIVE_PLATFORM", platform: currentPlatform }); 
  });
  if (currentPlatform === 'gmail') detectGmailEmailOpen();
  if (currentPlatform === 'telegram') detectTelegramChatOpen();
  if (currentPlatform === 'outlook') detectOutlookEmailOpen();
  if (currentPlatform === 'teams') detectTeamsChatOpen();
}