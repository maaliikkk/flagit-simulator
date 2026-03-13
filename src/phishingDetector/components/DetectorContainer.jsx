// src/components/DetectorContainer.jsx
import { useState, useEffect } from "react";
import StartScreen from "../screens/StartScreen";
import PlatformListViewScreen from "../screens/PlatformListViewScreen";
import ScanningScreen from "../screens/ScanningScreen";
import ThreatScreen from "../screens/ThreatScreen";
import SafeScreen from "../screens/SafeScreen";

export default function DetectorContainer({ onScreenChange }) {
  const [screen, setScreen] = useState("start");
  const [currentEmailId, setCurrentEmailId] = useState(null);
  const [platform, setPlatform] = useState(null);
  const [scanResult, setScanResult] = useState(null);
  const [isInitializing, setIsInitializing] = useState(true);

  useEffect(() => {
    if (onScreenChange) onScreenChange(screen);
  }, [screen, onScreenChange]);

  // --- 1. INITIALIZATION (RESTORE STATE ON POPUP OPEN) ---
  useEffect(() => {
    const initializePopup = async () => {
      if (typeof chrome === "undefined" || !chrome.tabs) return;

      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      let detected = null;
      if (tab?.url) {
        if (tab.url.includes("mail.google.com")) detected = "gmail";
        else if (tab.url.includes("outlook")) detected = "outlook";
        else if (tab.url.includes("telegram.org")) detected = "telegram";
        else if (tab.url.includes("teams.microsoft") || tab.url.includes("teams.live.com")) detected = "teams";
      }

      chrome.storage.local.get(["popupReason", "currentEmailId", "scanResult", "chatReport", "scanningState"], (data) => {
        setPlatform(detected);

        // Priority 1: Ongoing Scan (Radar)
        if (data.scanningState === 'scanning') {
          setScreen("scanning");
        }
        // Priority 2: Batched Chat Threats
        else if (data.popupReason === 'chat_threat_detected' && data.chatReport) {
          setScanResult(data.chatReport);
          setScreen("threat");
        } 
        // Priority 3: Batched Chat Clean (Safe Screen Memory)
        else if (data.popupReason === 'scan_clean' && data.chatReport) {
          setScanResult(data.chatReport);
          setScreen("safe");
        }
        // Priority 4: Email Results
        else if (data.popupReason === "email_open" && data.scanResult) {
          setScanResult(data.scanResult);
          setCurrentEmailId(data.currentEmailId);
          setScreen(data.scanResult.is_phishing ? "threat" : "safe");
        }
        // Priority 5: Platform View
        else if (detected) {
          setScreen("platformList");
        } 
        else {
          setScreen("start");
        }

        // REMOVED: chrome.storage.local.remove("popupReason");
        // We keep the reason in storage so accidental click-offs don't reset the UI.
        setIsInitializing(false);
      });
    };

    initializePopup();

    const platformListener = (msg) => {
      if (msg.type === "PLATFORM_DETECTED") setPlatform(msg.platform);
    };
    chrome.runtime.onMessage.addListener(platformListener);
    return () => chrome.runtime.onMessage.removeListener(platformListener);
  }, []);

  // --- 2. REAL-TIME UPDATES ---
  useEffect(() => {
    const listener = (message) => {
      if (message.type === "SCANNING_STARTED") {
        setScreen("scanning");
      }
      
      if (message.type === "SCAN_COMPLETED") {
        setScanResult(message.scanResult);
        setCurrentEmailId(message.emailId);
        setScreen(message.scanResult.is_phishing ? "threat" : "safe");
      }

      if (message.type === "SCANNING_FINISHED") {
        chrome.storage.local.get(["chatReport"], (data) => {
          if (data.chatReport?.detectedPhishing?.length > 0) {
            setScanResult(data.chatReport);
            setScreen("threat");
          } else {
            setScanResult(data.chatReport); // Pass data even if empty for SafeScreen
            setScreen("safe");
          }
        });
      }
    };

    chrome.runtime.onMessage.addListener(listener);
    return () => chrome.runtime.onMessage.removeListener(listener);
  }, []);

  if (isInitializing) return <div style={{ height: "400px", background: "#0a1a2f" }}></div>;

  const screens = {
    scanning: <ScanningScreen setScreen={setScreen} />,
    threat: <ThreatScreen setScreen={setScreen} scanResult={scanResult} />,
    safe: <SafeScreen setScreen={setScreen} scanResult={scanResult} />,
    platformList: <PlatformListViewScreen setScreen={setScreen} platform={platform} />,
    start: <StartScreen setScreen={setScreen} />
  };

  return <div className="detector-container">{screens[screen] || screens.start}</div>;
}