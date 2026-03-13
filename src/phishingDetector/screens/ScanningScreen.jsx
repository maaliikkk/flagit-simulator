import React, { useEffect } from 'react';
import './ScanningScreen.css';

export default function ScanningScreen({ setScreen, emailId }) {
  
  // CRITICAL: We removed the window.close() timer.
  // The screen transition is now handled by DetectorContainer.jsx
  // when it receives a completion message from the content script.

  const handlePause = () => {
    console.log("⏸️ Pause clicked for email:", emailId);
    
    if (typeof chrome !== 'undefined' && chrome.storage) {
      if (emailId) {
        chrome.storage.local.set({ 
          [`paused_${emailId}`]: true,
          lastPausedEmail: emailId,
          scanningState: 'paused'
        }, () => {
          console.log("✅ Paused state saved for email:", emailId);
          setScreen("paused");
        });
      } else {
        setScreen("paused");
      }
    } else {
      setScreen("paused");
    }
  };

  return (
    <div className="scanning-screen-compact">
      <div className="scanning-content-compact">
        <div className="radar-compact">
          <div className="radar-circle-compact"></div>
          <div className="radar-circle-compact inner"></div>
          <div className="radar-line-compact"></div>
        </div>
        <div className="text-compact">
          <h2>FISHING FOR PHISHES...</h2>
        </div>
        {/* Optional: You can keep or remove the pause button depending 
            on if you want users to be able to stop a 3-5 second scan. */}
        <button 
          className="pause-button-compact"
          onClick={handlePause}
        >
          ⏸️ Pause
        </button>
      </div>
    </div>
  );
}