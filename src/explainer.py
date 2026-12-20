
"""

This file loads the trained Random Forest model,
makes predictions for SMEs and uses TreeSHAP
to explain the prediction results.
"""

import glob
import os
from typing import Dict, Any, Optional
import joblib
import numpy as np
import pandas as pd
import shap

from src.features import (
    FEATURE_COLUMNS,
    FEATURE_LABELS,
    CUTOFF_THRESHOLD,
    validate_single_inputs,
    classify_distress_tier,
    validate_batch_dataframe,
)


def resolve_model_path(models_dir: str = "models") -> str:
    """Find the trained Random Forest model in the models folder."""

    candidates = [
        os.path.join(models_dir, "2_RF_No_SMOTE.joblib"),
        os.path.join(models_dir, "2_RF_Plain.joblib"),
    ]

    for path in candidates:
        if os.path.exists(path):
            return path

    # Check for another Random Forest model file if the main files are not found
    wildcards = sorted(glob.glob(os.path.join(models_dir, "*RF*.joblib")))
    if wildcards:
        return wildcards[0]

    raise FileNotFoundError(
        f"No trained Random Forest .joblib file found in '{models_dir}'."
    )


class DistressScreener:
    """
    Handles SME predictions and TreeSHAP explanations.
    All prediction inputs are processed in memory.
    """

    def __init__(self, model=None, model_path: Optional[str] = None, cutoff: float = CUTOFF_THRESHOLD):
        # Load the saved model or use a model provided for testing
        if model is not None:
            self.model = model
            self.model_path = model_path or "in-memory-model"
        else:
            resolved = model_path or resolve_model_path()
            self.model = joblib.load(resolved)
            self.model_path = resolved

        self.cutoff = cutoff

        # Create the TreeSHAP explainer for the model
        self.tree_explainer = shap.TreeExplainer(self.model)

    def _extract_positive_shap(self, shap_values: Any) -> np.ndarray:
        """Get the SHAP values for Class 1 (Financial Distress)."""

        if isinstance(shap_values, list):
            return np.asarray(shap_values[1], dtype=float)
        arr = np.asarray(shap_values, dtype=float)
        if arr.ndim == 3:
            return arr[:, :, 1]
        return arr

    def _extract_base_value(self) -> float:
        """Get the starting value used in the SHAP explanation."""

        ev = self.tree_explainer.expected_value
        if isinstance(ev, (list, tuple, np.ndarray)):
            ev_arr = np.asarray(ev, dtype=float).ravel()
            return float(ev_arr[1] if len(ev_arr) > 1 else ev_arr[0])
        return float(ev)

    def predict_single(self, working_capital: float, cash_flow_ratio: float) -> Dict[str, Any]:
        """
        Predict the distress risk for one SME and explain the result.
        """

        # Check the input values
        wc, cf = validate_single_inputs(working_capital, cash_flow_ratio)

        # Create a DataFrame using the feature names from training
        X = pd.DataFrame([[wc, cf]], columns=FEATURE_COLUMNS)

        # Get the predicted probability of financial distress
        prob = float(self.model.predict_proba(X)[0, 1])
        tier_info = classify_distress_tier(prob, cutoff=self.cutoff)

        # Calculate SHAP values for this prediction
        raw_shap = self.tree_explainer.shap_values(X)
        pos_shap = self._extract_positive_shap(raw_shap)[0]
        base_val = self._extract_base_value()

        # Prepare the explanation for each feature
        contributions = []
        for idx, col in enumerate(FEATURE_COLUMNS):
            val = float(pos_shap[idx])
            contributions.append({
                "feature": col,
                "label": FEATURE_LABELS[col],
                "input_value": wc if idx == 0 else cf,
                "shap_value": round(val, 6),
                "direction": "Increases distress risk" if val > 0 else "Decreases distress risk",
            })

        return {
            **tier_info,
            "horizon": "1-year",
            "model_artifact": os.path.basename(self.model_path),
            "base_value": round(base_val, 6),
            "contributions": contributions,
        }

    def predict_batch(self, df: pd.DataFrame) -> pd.DataFrame:
        """
        Predict distress risk for multiple SMEs from a CSV file.
        Rows with invalid values are marked as 'Could not score'.
        """

        # Check the uploaded data
        validated = validate_batch_dataframe(df)
        out = df.copy()

        # Set default values for all rows
        out["distress_probability"] = np.nan
        out["distress_probability_pct"] = np.nan
        out["risk_tier"] = "Could not score"
        out["flagged_for_review"] = False

        # Select rows that have valid financial values
        scorable_mask = validated["_is_scorable"]
        if scorable_mask.any():
            X_valid = validated.loc[scorable_mask, FEATURE_COLUMNS]
            probs = self.model.predict_proba(X_valid)[:, 1]

            # Assign a risk level to each prediction
            tiers = []
            flags = []
            for p in probs:
                res = classify_distress_tier(float(p), cutoff=self.cutoff)
                tiers.append(res["tier"])
                flags.append(res["flagged"])

            # Add prediction results to the original data
            out.loc[scorable_mask, "distress_probability"] = np.round(probs, 6)
            out.loc[scorable_mask, "distress_probability_pct"] = np.round(probs * 100.0, 2)
            out.loc[scorable_mask, "risk_tier"] = tiers
            out.loc[scorable_mask, "flagged_for_review"] = flags

        return out
