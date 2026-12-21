# Explainable SME Bankruptcy Prediction

A FastAPI and Random Forest web app to predict SME financial distress risk with SHAP explanations.

## Features
- **Single SME Check:** Predict distress risk for one company and view SHAP explanations.
- **Batch CSV Upload:** Upload a CSV file to check multiple SMEs at once.
- **Swagger API Docs:** Available at `/docs`.

## How to Run Locally
1. Install packages:
   ```bash
   pip install -r requirements.txt

2. Start the server (PowerShell):
   ```powershell
   $env:OPENBLAS_NUM_THREADS=1; py -m uvicorn api:app --reload