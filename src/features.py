from typing import Dict, Any, Tuple
import math
import numpy as np
import pandas as pd

# These are the two features needed by our model
FEATURE_COLUMNS = [
    "Working_capital",
    "Net_profit+depreciation/total_liabilities",
]

# These names are used to show feature names in the UI
FEATURE_LABELS = {
    "Working_capital": "Working Capital",
    "Net_profit+depreciation/total_liabilities": "Cash-Flow Coverage Ratio",
}

# If the probability is 3.19% or higher, mark it as Elevated
CUTOFF_THRESHOLD = 0.0319

# If the probability is 1.60% or higher, show it as Watchlist
WATCHLIST_LOWER = 0.0160

# Average distress rate in our dataset
BASELINE_RATE = 0.0035


def validate_single_inputs(working_capital: Any, cash_flow_ratio: Any) -> Tuple[float, float]:
    """
    Check whether the two financial inputs are valid numbers.
    """

    # Put both inputs into a list with their names
    inputs = [
        ("Working_capital", working_capital),
        ("Net_profit+depreciation/total_liabilities", cash_flow_ratio),
    ]

    # Check the inputs one by one
    for name, value in inputs:

        # Check whether the input is empty or a boolean value
        if isinstance(value, bool) or value is None:
            raise ValueError(f"Invalid input for '{name}': please enter a valid number.")

        # Try to convert the input into a number
        try:
            numeric_value = float(value)

        # Show an error if the input is not a valid number
        except (TypeError, ValueError) as exc:
            raise ValueError(f"Invalid input for '{name}': '{value}' is not a number.") from exc

        # Check whether the number is NaN or infinity
        if not math.isfinite(numeric_value):
            raise ValueError(f"Invalid input for '{name}': number cannot be NaN or infinite.")

    # Return both inputs as float values
    return float(working_capital), float(cash_flow_ratio)


def classify_distress_tier(probability: float, cutoff: float = CUTOFF_THRESHOLD) -> Dict[str, Any]:
    """
    Classify the predicted probability into three risk levels.
    """

    # Check whether the probability is between 0 and 1
    if not math.isfinite(probability) or probability < 0.0 or probability > 1.0:
        raise ValueError(f"Probability must be between 0.0 and 1.0, got {probability}.")

    # Check the probability and decide the risk level
    if probability >= cutoff:
        tier = "Elevated"
        flagged = True
    elif probability >= WATCHLIST_LOWER:
        tier = "Watchlist"
        flagged = False
    else:
        tier = "Low"
        flagged = False

    # Return the risk details as a dictionary
    return {
        "probability": round(float(probability), 6),
        "probability_pct": round(float(probability) * 100.0, 2),
        "cutoff": cutoff,
        "baseline_rate": BASELINE_RATE,

        # Compare the predicted probability with the average dataset rate
        "relative_risk_vs_baseline": round(float(probability) / BASELINE_RATE, 2),

        "tier": tier,
        "flagged": flagged,
    }


def validate_batch_dataframe(df: pd.DataFrame) -> pd.DataFrame:
    """
    Check the uploaded CSV data before processing multiple companies.
    """

    # Find the required columns that are missing from the CSV
    missing_cols = [col for col in FEATURE_COLUMNS if col not in df.columns]

    # Show an error if any required column is missing
    if missing_cols:
        raise ValueError(f"Missing required CSV columns: {missing_cols}")

    # Make a copy of the uploaded data
    validated = df.copy()

    # Convert the feature values into numbers
    # Invalid values will become NaN
    for col in FEATURE_COLUMNS:
        validated[col] = pd.to_numeric(validated[col], errors="coerce")

    # Check whether each row has both required finite numbers (blocks NaN, inf, and -inf)
    # True means the row can be scored
    # False means the row contains an invalid, missing, or infinite value
    validated["_is_scorable"] = np.isfinite(validated[FEATURE_COLUMNS]).all(axis=1)

    # Return the checked data
    return validated
