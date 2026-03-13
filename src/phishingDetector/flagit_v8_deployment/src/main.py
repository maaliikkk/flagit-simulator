"""
FlagIT FastAPI Server — Phase 8 Master Edition
==============================================
Merged logic: High-Alert Overrides + Robust Extension Support.
"""

import re
import sys
import os
from contextlib import asynccontextmanager
from typing import Literal, Optional

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

# ── Path setup ────────────────────────────────────────────────────────────────
# Prioritizes your local development path
ROOT = os.path.join(os.path.expanduser("~"), "flagit-simulator")
if ROOT not in sys.path:
    sys.path.append(ROOT)

from training.ensemble_fusion import FlagItEnsemble

# ─────────────────────────────────────────────────────────────────────────────
#  MODEL LIFESPAN
# ─────────────────────────────────────────────────────────────────────────────
ml_engine: dict = {}

@asynccontextmanager
async def lifespan(app: FastAPI):
    print("=" * 60)
    print("  🛡️  FlagIT API — Loading Phase 8 Ensemble...")
    ml_engine["ensemble"] = FlagItEnsemble()
    print("✅ All models loaded and ready.\n")
    yield
    ml_engine.clear()
    print("🔴 Server shut down.")

# ─────────────────────────────────────────────────────────────────────────────
#  APP INIT
# ─────────────────────────────────────────────────────────────────────────────
app = FastAPI(title="FlagIT AI Threat Detection API", version="8.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ─────────────────────────────────────────────────────────────────────────────
#  HELPERS
# ─────────────────────────────────────────────────────────────────────────────

def _get_ensemble() -> FlagItEnsemble:
    ensemble = ml_engine.get("ensemble")
    if not ensemble:
        raise HTTPException(status_code=503, detail="Models initialising.")
    return ensemble

def apply_hard_overrides(result, raw_text):
    """Restores your Phase 7 high-alert logic for MFA and Lookalike domains."""
    reasons_list = result.get("reasons", [])
    body_lower = raw_text.lower()
    
    # 1. Hyphenated / Lookalike Hard Override
    target_phrase = "Suspicious hyphenated or lookalike domain"
    if any(target_phrase in str(r) for r in reasons_list):
        result["score"] = max(result["score"], 0.85)
        result["is_phishing"] = True
        result["confidence"] = "High (Hard Override)"

    # 2. MFA Social Engineering High-Alert
    mfa_triggers = [
        ('verification code', 'reply'),
        ('6-digit', 'text me'),
        ('mfa', 'send')
    ]
    
    for term1, term2 in mfa_triggers:
        if term1 in body_lower and term2 in body_lower:
            result["score"] = 0.95
            result["is_phishing"] = True
            result["confidence"] = "Critical"
            if "reasons" not in result: result["reasons"] = []
            result["reasons"].append("Critical Alert: Unauthorized request for MFA tokens detected.")
            break
            
    return result

# ─────────────────────────────────────────────────────────────────────────────
#  ENDPOINTS
# ─────────────────────────────────────────────────────────────────────────────

@app.get("/health")
async def health_check():
    return {"status": "online", "models_loaded": "ensemble" in ml_engine}

@app.post("/predict/email")
async def predict_email(request: Request):
    ensemble = _get_ensemble()
    try:
        data = await request.json()
        content = data.get("raw_content") or data.get("text") or ""
        
        result = ensemble.predict_flagit(
            url=data.get("url", "TEXT_ONLY"), 
            body=content, 
            sender=data.get("sender", ""),
            platform="email",
            subject=data.get("subject", "[Email Scan]")
        )
        
        result = apply_hard_overrides(result, content)
        result["platform"] = "email"
        return result
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))

@app.post("/predict/chat")
async def predict_chat(request: Request):
    ensemble = _get_ensemble()
    try:
        data = await request.json()
        platform = data.get("platform", "telegram")
        text = data.get("text", "")
        
        result = ensemble.predict_flagit(
            url=data.get("url", "TEXT_ONLY"),
            body=text,
            sender=data.get("sender", ""),
            platform=platform,
            subject=f"[{platform.upper()} MESSAGE]"
        )
        
        result = apply_hard_overrides(result, text)
        result["platform"] = platform
        return result
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))

@app.post("/predict/universal")
async def predict_universal(request: Request):
    """Auto-detects format and applies specialized overrides."""
    ensemble = _get_ensemble()
    try:
        raw_bytes = await request.body()
        raw_text = raw_bytes.decode("utf-8", errors="replace").strip()
        
        # Detection logic from your original Phase 7
        is_email = bool(re.search(r'^(Subject:|From:|To:|Date:)', raw_text, re.I | re.M)) or len(raw_text) > 300
        
        # Extract sender/url if possible
        found_urls = re.findall(r"https?://[^\s<>\"']+", raw_text)
        url = found_urls[0] if found_urls else "TEXT_ONLY"
        
        result = ensemble.predict_flagit(
            url=url,
            body=raw_text,
            platform="email" if is_email else "sms",
            subject="[Universal Scan]"
        )
        
        result = apply_hard_overrides(result, raw_text)
        result["platform"] = "email" if is_email else "sms"
        return result
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("src.main:app", host="0.0.0.0", port=8000, reload=True)