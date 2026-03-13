import React from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCircleCheck, faArrowLeft } from '@fortawesome/free-solid-svg-icons';
import './SafeScreen.css';

export default function SafeScreen({ setScreen, scanResult }) {
  // Extract risk score and reasons
  const riskScore = scanResult?.score ? Math.round(scanResult.score * 100) : 0;
  const insights = scanResult?.reasons || ["No suspicious patterns identified."];

  return (
    <div className="safe-screen">
      <div className="header">
        <div className="logo-container">
          <div className="logo-box safe-box">
            <img src="/icons/flagit-logo.png" alt="FlagIt" />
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
            This message appears safe. Our AI analysis found minimal risk.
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