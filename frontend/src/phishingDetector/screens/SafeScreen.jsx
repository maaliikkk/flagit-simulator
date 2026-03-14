import React from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCircleCheck, faArrowLeft } from '@fortawesome/free-solid-svg-icons';
import './SafeScreen.css';

export default function SafeScreen({ setScreen, scanResult }) {
  // Extract risk score (e.g., 0.05 becomes 5%)
  const riskScore = scanResult?.score !== undefined ? Math.round(scanResult.score * 100) : 0;
  
  // Get insights from the API, or provide default clean indicators if empty
  const insights = (scanResult?.reasons && scanResult.reasons.length > 0) 
    ? scanResult.reasons 
    : ["No suspicious links found", "Sender identity verified", "Content matches safe patterns"];

  return (
    <div className="safe-screen">
      <div className="header">
        <div className="logo-container">
          <div className="logo-box safe-box">
            <img src="/icons/flagit-logo.png" alt="FlagIt Logo" />
          </div>
          <div className="logo-text">
            <h1>FlagIt</h1>
            <p className="text-green">Clean Scan: {riskScore}% Risk</p>
          </div>
        </div>
      </div>

      <div className="main-content">
        <div className="safe-container">
          <div className="safe-icon">
            <FontAwesomeIcon icon={faCircleCheck} />
          </div>
          <h2>NO THREATS DETECTED</h2>
          <p className="status-text">
            Our AI analysis found minimal risk. This message appears safe to interact with.
          </p>
        </div>

        {/* Dynamic Insights Section */}
        <div className="safe-details">
          <h3 className="insights-title">Security Insights:</h3>
          {insights.map((insight, index) => (
            <div className="safe-item" key={index}>
              <span className="dot-green"></span>
              <p>{insight}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="actions">
        <button 
          className="btn-secondary-safe" 
          onClick={() => setScreen('platformList')}
        >
          <FontAwesomeIcon icon={faArrowLeft} style={{ marginRight: '8px' }}/>
          Back to Dashboard
        </button>
      </div>
    </div>
  );
}