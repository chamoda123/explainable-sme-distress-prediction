
"""
This file connects the backend with the frontend.
It provides API endpoints for single and batch predictions
and serves the frontend files.
"""

import io
import pandas as pd
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from src.explainer import DistressScreener

# Create the FastAPI application
app = FastAPI(title="Explainable SME Distress Screener API")

# Allow the frontend to access the backend
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# Load the model when the application starts
screener = DistressScreener()


# Input fields for a single SME prediction
class SMEInput(BaseModel):
    working_capital: float
    cash_flow_ratio: float


# Get a prediction for one SME
@app.post("/predict")
def predict_single_sme(data: SMEInput):
    try:
        result = screener.predict_single(
            working_capital=data.working_capital,
            cash_flow_ratio=data.cash_flow_ratio,
        )
        return result
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


# Get predictions for multiple SMEs using a CSV file
@app.post("/predict-batch")
async def predict_batch_smes(file: UploadFile = File(...)):
    if not file.filename.endswith(".csv"):
        raise HTTPException(status_code=400, detail="Please upload a valid CSV file.")

    try:
        # Read the uploaded file without saving it to disk
        contents = await file.read()
        df = pd.read_csv(io.BytesIO(contents))

        scored_df = screener.predict_batch(df)

        # Replace missing values before returning the results
        records = scored_df.where(pd.notnull(scored_df), None).to_dict(orient="records")

        return {
            "total_rows": len(scored_df),
            "flagged_count": int(scored_df["flagged_for_review"].sum()),
            "unscorable_count": int((scored_df["risk_tier"] == "Could not score").sum()),
            "results": records,
        }
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


# Make the frontend files available through the static folder
app.mount("/static", StaticFiles(directory="static"), name="static")


# Open the home page
@app.get("/")
def serve_home():
    return FileResponse("static/index.html")
