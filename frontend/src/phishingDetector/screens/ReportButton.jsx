import React, { useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faBug, faCheck } from '@fortawesome/free-solid-svg-icons';

export default function ReportButton({ platform, text, sender, type }) {
  const [reported, setReported] = useState(false);

  const handleReport = () => {
    // 🕵️ DEBUG: Log data before sending
    console.log("%c[UI DEBUG] Data Extracted for Report:", "color: #3b82f6; font-weight: bold;");
    console.table({
      platform: platform,
      sender: sender,
      report_type: type,
      text_length: text?.length || 0,
      text_preview: text ? text.substring(0, 50) + "..." : "EMPTY"
    });

    if (typeof chrome !== "undefined" && chrome.runtime) {
      chrome.runtime.sendMessage({
        type: "SEND_REPORT",
        payload: { 
          platform, 
          text: text || "[No text extracted]", 
          sender: sender || "Unknown", 
          report_type: type 
        }
      }, (response) => {
        if (response?.success) {
          console.log("%c[UI DEBUG] Report successfully saved to DB", "color: #22c55e;");
          setReported(true);
        } else {
          console.error("%c[UI DEBUG] Report failed to save:", "color: #ef4444;", response?.error);
          alert(`Failed to send report: ${response?.error || "Unknown Error"}`);
        }
      });
    } else {
      console.error("[UI DEBUG] Chrome runtime not available.");
    }
  };

  // Logic to determine the button text based on the report type
  const getButtonText = () => {
    if (reported) return "Reported to FlagIT";
    if (type === 'false_positive') return "Report False Positive";
    if (type === 'missed_phishing') return "Report Phishing";
    return "Report Issue";
  };

  return (
    <button 
      className="btn-secondary-danger" 
      onClick={handleReport}
      disabled={reported}
      style={{
        borderColor: reported ? "#22c55e" : "rgba(239, 68, 68, 0.3)",
        color: reported ? "#22c55e" : "#fca5a5",
        cursor: reported ? "default" : "pointer",
        opacity: reported ? 0.8 : 1,
        flexShrink: 0,
        width: '100%', 
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '8px 12px',
        borderRadius: '6px',
        transition: 'all 0.2s ease'
      }}
    >
      <FontAwesomeIcon icon={reported ? faCheck : faBug} style={{ marginRight: '8px' }} />
      {getButtonText()}
    </button>
  );
}