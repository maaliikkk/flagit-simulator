// src/content/content.js
console.log("%c🚀 FlagIt: Unified Content Script Active", "color: #22d3ee; font-weight: bold; font-size: 12px;");

const SERVER_BASE = "http://127.0.0.1:8000"; 
const ENDPOINTS = {
  email: "/predict/email",
  chat: "/predict/chat",
  universal: "/predict/universal"
};

const hostname = window.location.hostname;
const STATE_KEY = `scanningState_${hostname}`;
const scannedTextCache = new Set();
let currentChatId = null; 
let currentPlatform = null;

// --- 1. CSS HIGHLIGHTING ---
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

// --- 2. UTILITY & MESSAGE PASSING ---
function safeSendMessage(message, callback) {
  try {
    if (chrome.runtime?.id) {
      chrome.runtime.sendMessage(message, (response) => {
        if (chrome.runtime?.lastError) { /* Silent */ }
        if (callback) callback(response);
      });
    }
  } catch (error) { console.log("🔄 FlagIt: Context invalidated.", error); }
}

function extractUrls(text) {
  const urlPattern = /((?:https?:\/\/|www\.|t\.me\/)[^\s\^!<>"]+)/gi;
  const matches = text.match(urlPattern) || [];
  return matches.map(url => {
    let cleanUrl = url.replace(/[.,!?;:]+$/, '');
    if (cleanUrl.toLowerCase().startsWith('www.')) cleanUrl = 'http://' + cleanUrl;
    return cleanUrl;
  });
}

// --- 3. CORE AI DETECTION WORKFLOW ---
async function sendToServerForDetection(platform, subject, body, traceId, foundUrls = [], targetNode = null, associatedChatId = null) {
  const textKey = body.trim();
  const cacheKey = textKey.substring(0, 500);
  if (!textKey || scannedTextCache.has(cacheKey)) return;
  scannedTextCache.add(cacheKey);

  console.log(`%c[DEBUG 1/4] 🛰️ SCAN STARTING | ID: ${traceId} | Platform: ${platform}`, "color: #38bdf8; font-weight: bold;");

  try {
    await new Promise(resolve => setTimeout(resolve, 1000));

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

    if (associatedChatId && associatedChatId !== currentChatId) return;

    if (result.is_phishing || result.score > 0.4) {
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

      chrome.storage.local.set({
        [STATE_KEY]: 'threat_found',
        scanningState: 'idle',
        popupReason: 'email_open',
        currentEmailId: traceId,
        scanResult: { ...result, platform }
      }, () => {
        safeSendMessage({ type: "SHOW_THREAT_WARNING", subject: subject });
        safeSendMessage({ type: "REQUEST_OPEN_POPUP" });
      });

    } else {
      chrome.storage.local.set({ 
        [STATE_KEY]: 'safe', 
        scanningState: 'idle',
        scanResult: { ...result, platform, is_phishing: false },
        currentEmailId: traceId 
      }, () => {
        safeSendMessage({ type: "SCAN_COMPLETED", emailId: traceId, scanResult: result });
      });
    }
  } catch (err) {
    chrome.storage.local.set({ [STATE_KEY]: 'error', scanningState: 'idle' });
    scannedTextCache.delete(cacheKey);
  }
}

// --- 4. PLATFORM DETECTORS ---

function detectGmailEmailOpen() {
  document.addEventListener('click', (event) => {
    const emailRow = event.target.closest('.zA');
    if (!emailRow || event.target.closest('[role="checkbox"], [data-tooltip]')) return;

    chrome.storage.local.set({ [STATE_KEY]: 'scanning', scanningState: 'scanning', scanResult: null });
    safeSendMessage({ type: "REQUEST_OPEN_POPUP" });

    const subject = emailRow.querySelector('.y6')?.textContent || 'Unknown';
    setTimeout(() => { 
      const bodyNode = document.querySelector('.a3s');
      const body = bodyNode?.innerText || ""; 
      if(body.length > 5) sendToServerForDetection("gmail", subject, body, `gmail_${Date.now()}`, extractUrls(body), bodyNode); 
    }, 1200);
  }, true);
}

function detectOutlookEmailOpen() {
  document.addEventListener('click', (event) => {
    const emailRow = event.target.closest('[role="row"], [role="option"]');
    if (!emailRow || event.target.closest('button, [role="checkbox"]')) return;

    chrome.storage.local.set({ 
      [STATE_KEY]: 'scanning', 
      scanningState: 'scanning', 
      scanResult: null 
    });
    safeSendMessage({ type: "REQUEST_OPEN_POPUP" });

    setTimeout(() => {
      // Improved Subject Selector: Looking specifically for the title in the reading pane
      const subjectNode = document.querySelector('div[role="main"] [title], #ItemHeaderTitle, [data-testid="onboarding-test-id"] [title], .j_P6_ [title]');
      const bodyNode = document.querySelector('[aria-label="Message body"], .x_S158_, .wide-content-host, .rps_ce92, [data-testid="readingPaneBody"]');
      
      // Filter out the "Navigation pane" error
      let subject = subjectNode?.innerText || subjectNode?.title || "";
      if (subject === "Navigation pane") subject = "Outlook Email"; 

      const body = bodyNode?.innerText.trim() || "";

      console.log(`%c[Outlook] Subject Found: ${subject}`, "color: #0078d4; font-weight: bold;");
      console.log(`%c[Outlook] Body Length: ${body.length} characters`, "color: #0078d4;");

      if (body.length > 10) {
        // We pass currentChatId as null for email since it's not a thread-based chat
        sendToServerForDetection("outlook", subject, body, `outlook_${Date.now()}`, extractUrls(body), bodyNode, null);
      } else {
        chrome.storage.local.set({ [STATE_KEY]: 'idle', scanningState: 'idle' });
      }
    }, 2000);
  }, true);
}

function detectTelegramChatOpen() {
  document.addEventListener('click', (event) => {
    const chatRow = event.target.closest('.ListItem, .chatlist-chat, [data-peer-id]');
    if (!chatRow) return;

    chrome.storage.local.set({ [STATE_KEY]: 'scanning', scanningState: 'scanning', scanResult: null });
    safeSendMessage({ type: "REQUEST_OPEN_POPUP" });

    currentChatId = Date.now().toString();
    scannedTextCache.clear();
    setTimeout(() => {
      const messages = Array.from(document.querySelectorAll('.message, .Message')).slice(-3);
      messages.forEach((node, i) => {
        const text = node.innerText.trim();
        if (text.length < 5 || node.hasAttribute('data-flagit-verified')) return;
        const isOut = node.classList.contains('message-out') || node.closest('.own');
        sendToServerForDetection("telegram", isOut ? "Me" : "Contact", text, `tg_${Date.now()}_${i}`, extractUrls(text), node, currentChatId);
      });
    }, 1500);
  }, true);
}

function detectTeamsChatOpen() {
  // Using 'mousedown' with the capture flag (true) to bypass Teams event blocking
  document.addEventListener('mousedown', (e) => {
    const chatItem = e.target.closest('[data-tid="chat-list-item"], .fui-ChatListItem, [role="treeitem"]');
    
    if (chatItem) {
      console.log("%c[Teams] Chat Clicked - Initializing Scan...", "color: #6264a7; font-weight: bold;");

      chrome.storage.local.set({ 
        [STATE_KEY]: 'scanning', 
        scanningState: 'scanning',
        scanResult: null 
      });
      safeSendMessage({ type: "REQUEST_OPEN_POPUP" });

      currentChatId = Date.now().toString();
      scannedTextCache.clear();

      // Wait 2.5 seconds for Teams to finish rendering the chat messages
      setTimeout(() => {
        const messageNodes = document.querySelectorAll('[data-tid="chat-pane-message-text"], .fui-ChatMessage__body, [id^="content-"]');
        const lastMessages = Array.from(messageNodes).slice(-3);

        console.log(`%c[Teams] Found ${lastMessages.length} message nodes.`, "color: #6264a7;");

        lastMessages.forEach((node, i) => {
          const text = node.innerText.trim();
          
          // --- CONSOLE LOGGING PART ---
          console.log(`%c[Teams] Extracted Text [${i}]:`, "color: #f59e0b; font-weight: bold;", `"${text}"`);
          
          if (text.length < 5 || node.hasAttribute('data-flagit-verified')) {
            console.log(`%c[Teams] Skipping message ${i}: Too short or already verified.`, "color: #94a3b8;");
            return;
          }
          
          const isOut = node.closest('.fui-ChatEntity__isSelf, [data-tid="chat-pane-message-out"]');
          
          sendToServerForDetection(
            "teams", 
            isOut ? "Me" : "Contact", 
            text, 
            `teams_${Date.now()}_${i}`, 
            extractUrls(text), 
            node, 
            currentChatId
          );
        });
      }, 2500); 
    }
  }, true);
}

// --- 5. INITIALIZATION & NAVIGATION ---
if (hostname.includes('mail.google.com')) currentPlatform = 'gmail';
else if (hostname.includes('telegram.org')) currentPlatform = 'telegram';
else if (hostname.includes('teams.microsoft.com') || hostname.includes('teams.live.com')) currentPlatform = 'teams';
else if (hostname.includes('outlook')) currentPlatform = 'outlook';

if (currentPlatform) {
  chrome.runtime.sendMessage({ type: "CHECK_SCANNER_STATE", platform: currentPlatform }, (response) => {
    if (response?.state === 'ON') {
      if (currentPlatform === 'gmail') detectGmailEmailOpen();
      if (currentPlatform === 'telegram') detectTelegramChatOpen();
      if (currentPlatform === 'outlook') detectOutlookEmailOpen();
      if (currentPlatform === 'teams') detectTeamsChatOpen();
    } else if (response?.shouldPrompt) {
      showGatekeeperPrompt(currentPlatform);
    }
  });
}

let lastUrl = location.href;
const navObserver = new MutationObserver(() => {
  if (location.href !== lastUrl) {
    lastUrl = location.href;
    const isInDeepContent = lastUrl.includes('thread-f') || lastUrl.includes('/id/') || lastUrl.includes('message') || lastUrl.includes('chat');
    if (!isInDeepContent && chrome.runtime?.id) {
      chrome.storage.local.remove([STATE_KEY, 'scanResult', 'popupReason', 'scanningState']);
    }
  }
});
navObserver.observe(document, { subtree: true, childList: true });

function showGatekeeperPrompt(platform) {
  if (document.getElementById('flagit-gatekeeper')) return;
  const overlay = document.createElement('div');
  overlay.id = 'flagit-gatekeeper';
  overlay.style.cssText = `position: fixed; top: 20px; right: 20px; z-index: 999999; background: #0a1a2f; color: white; padding: 20px; border-radius: 12px; border: 1px solid rgba(34, 211, 238, 0.4); width: 300px; text-align: center; font-family: sans-serif; box-shadow: 0 4px 15px rgba(0,0,0,0.5);`;
  overlay.innerHTML = `
    <h2 style="color: #22D3EE; margin-top: 0;">FlagIt Security</h2>
    <p style="font-size: 14px;">Enable background phishing scanning for ${platform}?</p>
    <div style="display: flex; gap: 10px;">
      <button id="flagit-btn-on" style="background: #F97316; color: white; border: none; flex: 1; padding: 10px; border-radius: 8px; cursor: pointer; font-weight: bold;">Turn ON</button>
      <button id="flagit-btn-off" style="background: transparent; color: white; border: 1px solid #444; flex: 1; padding: 10px; border-radius: 8px; cursor: pointer;">Leave OFF</button>
    </div>
  `;
  document.body.appendChild(overlay);
  document.getElementById('flagit-btn-on').onclick = () => {
    chrome.runtime.sendMessage({ type: "SET_SCANNER_STATE", platform, state: "ON" });
    overlay.remove();
    location.reload();
  };
  document.getElementById('flagit-btn-off').onclick = () => {
    chrome.runtime.sendMessage({ type: "SET_SCANNER_STATE", platform, state: "OFF" });
    overlay.remove();
  };
}