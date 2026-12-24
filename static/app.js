// Stores the current SHAP bar chart so it can be replaced when a new prediction runs
let shapChartInstance = null;
let lastBatchResults = [];   // Stores the latest batch prediction results for downloading as a CSV file

// Preset example businesses for quick testing & viva demo
const PRESETS = {
    healthy: { wc: 5000000, cf: 0.45 },
    borderline: { wc: -5000, cf: 0.02 },
    struggling: { wc: -18000, cf: -0.15 }
};

// 1. Change between tabs (Home, Single, Batch, Audit)
function openTab(tabName, btn) {
    let allTabs = document.querySelectorAll(".tab-content");
    for (let i = 0; i < allTabs.length; i++) {
        allTabs[i].classList.remove("active");
    }

    let allButtons = document.querySelectorAll(".tab-btn");
    for (let i = 0; i < allButtons.length; i++) {
        allButtons[i].classList.remove("active");
    }

    document.getElementById(tabName).classList.add("active");
    if (btn) {
        btn.classList.add("active");
    }
}

// Switch tabs when clicking buttons on the Home screen
function goToTab(tabName) {
    let buttons = document.querySelectorAll(".tab-btn");
    let targetBtn = null;

    for (let i = 0; i < buttons.length; i++) {
        let onclickText = buttons[i].getAttribute("onclick");
        if (onclickText && onclickText.includes("'" + tabName + "'")) {
            targetBtn = buttons[i];
        }
    }

    openTab(tabName, targetBtn);
}

// 2. Load example business numbers into the input boxes
function loadPreset(presetKey) {
    if (!PRESETS[presetKey]) {
        return;
    }

    document.getElementById("working_capital").value = PRESETS[presetKey].wc;
    document.getElementById("cash_flow_ratio").value = PRESETS[presetKey].cf;
    document.getElementById("single-error").classList.add("hidden");
}

// 3. Calculate Working Capital and Cash-Flow Ratio from raw figures
function applyCalculator() {
    let ca = parseFloat(document.getElementById("calc_ca").value);
    let cl = parseFloat(document.getElementById("calc_cl").value);
    let np = parseFloat(document.getElementById("calc_np").value);
    let dep = parseFloat(document.getElementById("calc_dep").value);
    let tl = parseFloat(document.getElementById("calc_tl").value);
    let errBox = document.getElementById("single-error");

    errBox.classList.add("hidden");

    if (isNaN(ca) || isNaN(cl) || isNaN(np) || isNaN(dep) || isNaN(tl)) {
        errBox.textContent = "Please fill all five calculator fields with valid numbers.";
        errBox.classList.remove("hidden");
        return;
    }

    if (tl === 0) {
        errBox.textContent = "Total Liabilities cannot be 0 (cannot divide by zero).";
        errBox.classList.remove("hidden");
        return;
    }

    let wc = ca - cl;
    let cfRatio = (np + dep) / tl;

    document.getElementById("working_capital").value = wc.toFixed(2);
    document.getElementById("cash_flow_ratio").value = cfRatio.toFixed(4);
    document.getElementById("preset-select").value = "custom";
}

// 4. Send a single SME's numbers to the FastAPI backend
async function predictSingle() {
    let wcRaw = document.getElementById("working_capital").value.trim();
    let cfRaw = document.getElementById("cash_flow_ratio").value.trim();
    let errBox = document.getElementById("single-error");
    let resBox = document.getElementById("single-result");

    errBox.classList.add("hidden");
    resBox.classList.add("hidden");

    // Check if inputs are empty
    if (wcRaw === "" || cfRaw === "") {
        errBox.textContent = "Please enter both Working Capital and Cash-Flow Coverage Ratio.";
        errBox.classList.remove("hidden");
        return;
    }

    let wc = parseFloat(wcRaw);
    let cf = parseFloat(cfRaw);

    if (isNaN(wc) || isNaN(cf)) {
        errBox.textContent = "Inputs must be valid numbers.";
        errBox.classList.remove("hidden");
        return;
    }

    try {
        let response = await fetch("/predict", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                working_capital: wc,
                cash_flow_ratio: cf
            })
        });

        let data = await response.json();
        if (!response.ok) {
            throw new Error(data.detail || "Prediction failed.");
        }

        // Set the risk card color (colour-blind-safe classes)
        let card = document.getElementById("risk-card");
        card.className = "risk-card";
        let tierLower = data.tier.toLowerCase();

        if (tierLower.includes("low")) {
            card.classList.add("low");
        } else if (tierLower.includes("watch")) {
            card.classList.add("watchlist");
        } else {
            card.classList.add("elevated");
        }

        // Show the main risk result
        let flagText = "No";
        if (data.flagged) {
            flagText = "Yes";
        }

        document.getElementById("risk-tier").textContent = "Risk Tier: " + data.tier;
        document.getElementById("risk-prob").textContent = "1-Year Distress Probability: " + data.probability_pct.toFixed(2) + "%";
        document.getElementById("risk-flag").textContent = "Flagged for review: " + flagText;

        // Build the TreeSHAP contributions table
        let tbody = document.getElementById("shap-table-body");
        tbody.innerHTML = "";

        let wcShap = 0;
        let cfShap = 0;
        let shapSum = 0;
        let chartLabels = [];
        let chartValues = [];
        let chartColors = [];

        for (let i = 0; i < data.contributions.length; i++) {
            let c = data.contributions[i];

            let sign = "";
            if (c.shap_value >= 0) {
                sign = "+";
            }

            let rowHtml = "<tr>";
            rowHtml = rowHtml + "<td>" + c.label + "</td>";
            rowHtml = rowHtml + "<td>" + c.input_value + "</td>";
            rowHtml = rowHtml + "<td>" + sign + c.shap_value + "</td>";
            rowHtml = rowHtml + "<td>" + c.direction + "</td>";
            rowHtml = rowHtml + "</tr>";
            tbody.innerHTML += rowHtml;

            // Save values for the plain-English summary and total check
            let labelLower = c.label.toLowerCase();
            if (labelLower.includes("working")) {
                wcShap = c.shap_value;
            }
            if (labelLower.includes("cash")) {
                cfShap = c.shap_value;
            }
            shapSum = shapSum + Number(c.shap_value);

            // Save values for the bar chart
            // Orange (#D95F02) = pushes risk up | Blue (#1D6FA5) = pulls risk down
            chartLabels.push(c.label);
            chartValues.push(c.shap_value);
            if (c.shap_value > 0) {
                chartColors.push("#D95F02");
            } else {
                chartColors.push("#1D6FA5");
            }
        }

        // Show Baseline + SHAP Sum = Model Probability (Additivity Check)
        let baseVal = Number(data.base_value);
        let total = baseVal + shapSum;
        let sumSign = "";
        if (shapSum >= 0) {
            sumSign = "+";
        }
        let modelProb = data.probability_pct / 100;

        document.getElementById("additivity-total").textContent =
            "Base Value (" + baseVal.toFixed(6) + ") + SHAP Sum (" + sumSign + shapSum.toFixed(6) + ") = " + total.toFixed(6) + " | Model Prob: " + modelProb.toFixed(6);

        // Show a plain-English summary
        let reasons = [];
        if (wcShap > 0) {
            reasons.push("Working Capital (" + wc + ") pushed distress risk UP by +" + (wcShap * 100).toFixed(2) + " pp");
        } else if (wcShap < 0) {
            reasons.push("Working Capital (" + wc + ") pulled distress risk DOWN by " + (wcShap * 100).toFixed(2) + " pp");
        }

        if (cfShap > 0) {
            reasons.push("Cash-Flow Coverage (" + cf + ") pushed distress risk UP by +" + (cfShap * 100).toFixed(2) + " pp");
        } else if (cfShap < 0) {
            reasons.push("Cash-Flow Coverage (" + cf + ") pulled distress risk DOWN by " + (cfShap * 100).toFixed(2) + " pp");
        }

        if (reasons.length > 0) {
            document.getElementById("plain-english-reason").textContent = reasons.join("; ") + ".";
        } else {
            document.getElementById("plain-english-reason").textContent = "Both indicators are near the model baseline for this SME.";
        }

        // Show simple action tips
        let tipsList = document.getElementById("action-tips");
        tipsList.innerHTML = "";
        let tips = [];

        if (wc < 0) {
            tips.push("Improve short-term liquidity by reducing current liabilities or increasing current assets (cash/receivables).");
        }
        if (cf < 0) {
            tips.push("Strengthen cash-flow coverage by improving profitability or reducing total debt burden.");
        }
        if (tips.length === 0) {
            tips.push("Both financial indicators look healthy. Continue monitoring liquidity and debt coverage regularly.");
        }

        for (let i = 0; i < tips.length; i++) {
            let li = document.createElement("li");
            li.textContent = tips[i];
            tipsList.appendChild(li);
        }

        // Draw the TreeSHAP bar chart
        let ctx = document.getElementById("shapChart").getContext("2d");
        if (shapChartInstance) {
            shapChartInstance.destroy();
        }

        shapChartInstance = new Chart(ctx, {
            type: "bar",
            data: {
                labels: chartLabels,
                datasets: [{
                    label: "SHAP Value",
                    data: chartValues,
                    backgroundColor: chartColors
                }]
            },
            options: {
                indexAxis: "y",
                responsive: true,
                plugins: {
                    title: { display: true, text: "Base Value: " + data.base_value },
                    legend: { display: false }
                }
            }
        });

        resBox.classList.remove("hidden");
    } catch (err) {
        errBox.textContent = err.message;
        errBox.classList.remove("hidden");
    }
}

// 5. Download a sample CSV template for Batch Upload
function downloadTemplateCSV() {
    let lines = [
        "working_capital,cash_flow_ratio",
        "5000000,0.45",
        "-5000,0.02",
        "-18000,-0.15"
    ];
    let csvContent = lines.join("\n");

    let blob = new Blob([csvContent], { type: "text/csv" });
    let url = URL.createObjectURL(blob);
    let a = document.createElement("a");
    a.href = url;
    a.download = "sample_sme_template.csv";
    a.click();
    URL.revokeObjectURL(url);
}

// 6. Upload a CSV file and get predictions for all rows
async function predictBatch() {
    let fileInput = document.getElementById("csv-file");
    let errBox = document.getElementById("batch-error");
    let resBox = document.getElementById("batch-result");

    errBox.classList.add("hidden");
    resBox.classList.add("hidden");

    if (fileInput.files.length === 0) {
        errBox.textContent = "Please select a CSV file first.";
        errBox.classList.remove("hidden");
        return;
    }

    let formData = new FormData();
    formData.append("file", fileInput.files[0]);

    try {
        let response = await fetch("/predict-batch", {
            method: "POST",
            body: formData
        });

        let data = await response.json();
        if (!response.ok) {
            throw new Error(data.detail || "Batch scoring failed.");
        }

        lastBatchResults = data.results;
        document.getElementById("m-total").textContent = data.total_rows;
        document.getElementById("m-flagged").textContent = data.flagged_count;
        document.getElementById("m-unscorable").textContent = data.unscorable_count;

        // Build the batch results table
        let thead = document.getElementById("batch-thead");
        let tbody = document.getElementById("batch-tbody");
        thead.innerHTML = "";
        tbody.innerHTML = "";

        if (lastBatchResults.length > 0) {
            let cols = Object.keys(lastBatchResults[0]);

            // Create table header row
            let headerHtml = "<tr>";
            for (let i = 0; i < cols.length; i++) {
                headerHtml = headerHtml + "<th>" + cols[i] + "</th>";
            }
            headerHtml = headerHtml + "</tr>";
            thead.innerHTML = headerHtml;

            // Create table body rows
            for (let r = 0; r < lastBatchResults.length; r++) {
                let row = lastBatchResults[r];
                let rowHtml = "<tr>";

                for (let c = 0; c < cols.length; c++) {
                    let colName = cols[c];
                    let value = row[colName];
                    if (value === null || value === undefined) {
                        value = "";
                    }
                    rowHtml = rowHtml + "<td>" + value + "</td>";
                }

                rowHtml = rowHtml + "</tr>";
                tbody.innerHTML += rowHtml;
            }
        }

        resBox.classList.remove("hidden");
    } catch (err) {
        errBox.textContent = err.message;
        errBox.classList.remove("hidden");
    }
}

// 7. Download the batch prediction results as a CSV file
function downloadCSV() {
    if (lastBatchResults.length === 0) {
        return;
    }

    let cols = Object.keys(lastBatchResults[0]);
    let csvRows = [];
    csvRows.push(cols.join(","));

    for (let r = 0; r < lastBatchResults.length; r++) {
        let row = lastBatchResults[r];
        let rowValues = [];

        for (let c = 0; c < cols.length; c++) {
            let colName = cols[c];
            let value = row[colName];
            if (value === null || value === undefined) {
                value = "";
            }
            rowValues.push(JSON.stringify(value));
        }

        csvRows.push(rowValues.join(","));
    }

    let blob = new Blob([csvRows.join("\n")], { type: "text/csv" });
    let url = URL.createObjectURL(blob);
    let a = document.createElement("a");
    a.href = url;
    a.download = "sme_distress_results.csv";
    a.click();
    URL.revokeObjectURL(url);
}