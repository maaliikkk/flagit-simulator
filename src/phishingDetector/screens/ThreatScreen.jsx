// src/screens/ThreatScreen.jsx
import React from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { 
  faTriangleExclamation, 
  faArrowLeft, 
  faMagnifyingGlassChart, 
  faShieldHalved, 
  faCircleExclamation,
  faMessage,
  faRobot 
} from '@fortawesome/free-solid-svg-icons';
import './ThreatScreen.css';

export default function ThreatScreen({ setScreen, scanResult }) {
  console.log("UI received scanResult:", scanResult);

  // 1. Detect Chat Batch (Teams/Telegram) vs Single Result (Email)
  const isChatBatch = !!scanResult?.detectedPhishing;
  
  // 2. Prepare threat list
  const threats = isChatBatch ? scanResult.detectedPhishing : [scanResult];

  // 3. Risk Calculation - Get the highest score in the set
  const rawScore = isChatBatch 
    ? Math.max(...threats.map(t => t.score || 0)) 
    : (scanResult?.score || 0);
  
  const riskScore = rawScore !== undefined ? Math.round(rawScore * 100) : "N/A";

  // 4. UI Metadata & Confidence
  const confidenceLabel = isChatBatch ? "High" : (scanResult?.confidence || "Medium");
  const confidenceClass = confidenceLabel.toLowerCase().includes('high') ? 'high' : 'medium';
  const auth = scanResult?.auth_check || { spf_status: 'Unknown', dmarc_policy: 'Unknown' };

  return (
    <div className="threat-screen">
      <div className="header">
        <div className="logo-container">
          <div className="logo-box warning-box">
            <img src="/icons/flagit-logo.png" alt="FlagIt" />
          </div>
          <div className="logo-text">
            <h1>FlagIt</h1>
            <div className="status-badge-container">
               <p className="text-red">Security Alert: {riskScore}% Risk</p>
               <span className={`confidence-badge ${confidenceClass}`}>
                 {confidenceLabel}
               </span>
            </div>
          </div>
        </div>
      </div>

      <div className="main-content">
        <div className="danger-container">
          <div className="danger-icon animate-pulse">
            <FontAwesomeIcon icon={faTriangleExclamation} />
          </div>
          <h2>{isChatBatch ? "CHAT THREATS" : "THREAT DETECTED"}</h2>
          <p className="status-text">
            {isChatBatch 
              ? `FlagIt detected ${threats.length} suspicious messages. AI models identified significant social engineering signatures.`
              : "Our AI ensemble (BERT + XGBoost) has flagged this content based on malicious behavioral signatures."}
          </p>
        </div>

        {/* Scrollable List for AI Reasons & Threats */}
        <div className="threat-scroll-list" style={{ 
          maxHeight: isChatBatch ? '250px' : 'auto', 
          overflowY: isChatBatch ? 'auto' : 'visible',
          paddingRight: isChatBatch ? '5px' : '0'
        }}>
          {threats.map((item, index) => (
            <div key={index} className="threat-group-container" style={{ 
              marginBottom: '12px',
              padding: '12px',
              background: 'rgba(239, 68, 68, 0.08)',
              borderRadius: '10px',
              borderLeft: '4px solid #ef4444'
            }}>
              
              {/* Message Context/Sender */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#fca5a5', fontSize: '11px', fontWeight: '800', marginBottom: '8px', textTransform: 'uppercase' }}>
                <FontAwesomeIcon icon={item.sender ? faMessage : faRobot} size="xs" />
                <span>{item.sender || "Behavioral Signature"}</span>
              </div>

              {/* Ensemble Interpretability Reasons (LIME/SHAP/Regex) */}
              <div className="threat-details">
                {(item?.reasons && item.reasons.length > 0 ? item.reasons : ["AI Analysis: Structural phishing signatures detected."]).map((reason, rIndex) => (
                  <div className="threat-item" key={rIndex}>
                    <span className="dot"></span>
                    <p style={{ fontSize: '12px', color: '#ffe4e6' }}>{reason}</p>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        {/* Technical Infrastructure Box (Email Only) */}
        {!isChatBatch && auth.spf_status !== 'Unknown' && (
          <div className="auth-status-box">
            <div className="auth-item">
              <FontAwesomeIcon 
                icon={auth.spf_status === 'Pass' ? faShieldHalved : faCircleExclamation} 
                className={auth.spf_status === 'Pass' ? 'icon-green' : 'icon-yellow'} 
              />
              <span>SPF: {auth.spf_status}</span>
            </div>
            <div className="auth-item">
              <FontAwesomeIcon 
                icon={auth.dmarc_policy !== 'Unknown' && auth.dmarc_policy !== 'None' ? faShieldHalved : faCircleExclamation} 
                className={auth.dmarc_policy !== 'Unknown' && auth.dmarc_policy !== 'None' ? 'icon-green' : 'icon-yellow'} 
              />
              <span>DMARC: {auth.dmarc_policy}</span>
            </div>
          </div>
        )}
      </div>
      
      <div className="actions">
        <button className="btn-primary-danger" onClick={() => window.open('http://localhost:5173/report', '_blank')}>
          <FontAwesomeIcon icon={faMagnifyingGlassChart} style={{ marginRight: '8px' }}/>
          Deep AI Analysis
        </button>
        <button className="btn-secondary-danger" onClick={() => {
          if (typeof chrome !== "undefined" && chrome.storage) {
            chrome.storage.local.remove(["popupReason", "chatReport", "scanResult"], () => {
              setScreen('platformList');
            });
          } else {
            setScreen('platformList');
          }
        }}>
          <FontAwesomeIcon icon={faArrowLeft} style={{ marginRight: '8px' }}/>
          Back to Dashboard
        </button>
      </div>
    </div>
  );
}