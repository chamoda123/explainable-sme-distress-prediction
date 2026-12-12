# Explainable 1-Year SME Financial Distress Screening

Final Year Research Project investigating leak-free evaluation, class-imbalance calibration, and TreeSHAP explanation stability for SME 1-year financial distress screening on the V4FinBench dataset.

## Scope & Data
- **Dataset:** V4FinBench 1-year horizon (`company_years_h1.parquet`, ~880k SME firm-year records across ~145k unique firms with <250 employees, base distress rate ~0.35%).
- **Predictors:** `Working_capital` and `Net_profit+depreciation/total_liabilities` (cash-flow coverage ratio).
- **Validation Protocol:** Company-grouped 5-fold cross-validation (`StratifiedGroupKFold`) preventing longitudinal panel leakage across firm-years.

## Research Questions
- **RQ1 (Discrimination & Non-Linearity):** How do Random Forests compare against Logistic Regression under company-grouped validation?
- **RQ2 (Class Imbalance & Calibration):** How do plain Random Forest (`RF No SMOTE`), Train-Only SMOTE, and Class Weighting compare under matched recall threshold tuning (`0.0319` cut-off)?
- **RQ3 (Explanation Stability):** How consistent are TreeSHAP feature rankings and attributions across 10 random initialization seeds?

*Advisory screening prototype only; stateless execution processes inputs in memory without persistent storage.*
