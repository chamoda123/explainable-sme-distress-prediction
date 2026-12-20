
let shapChartInstance = null;
let lastBatchResults = [];

// Change between the two tabs
function openTab(tabName, btn) {
    document.querySelectorAll(".tab-content").forEach(el => el.classList.remove("active"));
    document.querySelectorAll(".tab-btn").forEach(el => el.classList.remove("active"));
    document.getElementById(tabName).classList.add("active");
    btn.classList.add("active");
}

// Get prediction results for a single SME
async function predictSingle() {
    const wc = parseFloat(document.getElementById("working_capital").value);
    const cf = parseFloat(document.getElementById("cash_flow_ratio").value);
    const errBox = document.getElementById("single-error");
    const resBox = document.getElementById("single-result");

    errBox.classList.add("hidden");
    resBox.classList.add("hidden");

    try {
        const response = await fetch("/predict", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ working_capital: wc, cash_flow_ratio: cf })
        });

        const data = await response.json();
        if (!response.ok) {
            throw new Error(data.detail || "Prediction failed.");
        }

        // Show the risk level with the matching color
        const card = document.getElementById("risk-card");
        card.className = "risk-card";
        const tierLower = data.tier.toLowerCase();
        if (tierLower.includes("low")) card.classList.add("low");
        else if (tierLower.includes("watch")) card.classList.add("watchlist");
        else card.classList.add("elevated");

        document.getElementById("risk-tier").textContent = `Risk Tier: ${data.tier}`;
        document.getElementById("risk-prob").textContent = `1-Year Distress Probability: ${data.probability_pct.toFixed(2)}%`;
        document.getElementById("risk-flag").textContent = `Flagged for review: ${data.flagged ? "Yes" : "No"}`;

        // Display the feature contributions in a table
        const tbody = document.getElementById("shap-table-body");
        tbody.innerHTML = "";
        data.contributions.forEach(c => {
            tbody.innerHTML += `
                <tr>
                    <td>${c.label}</td>
                    <td>${c.input_value}</td>
                    <td>${c.shap_value}</td>
                    <td>${c.direction}</td>
                </tr>
            `;
        });

        // Create the TreeSHAP bar chart
        const labels = data.contributions.map(c => c.label);
        const values = data.contributions.map(c => c.shap_value);
        const colors = values.map(v => (v > 0 ? "#d92d20" : "#12b76a"));

        const ctx = document.getElementById("shapChart").getContext("2d");
        if (shapChartInstance) shapChartInstance.destroy();
        shapChartInstance = new Chart(ctx, {
            type: "bar",
            data: {
                labels: labels,
                datasets: [{ label: "SHAP Value", data: values, backgroundColor: colors }]
            },
            options: {
                indexAxis: "y",
                responsive: true,
                plugins: {
                    title: { display: true, text: `Base Value: ${data.base_value}` },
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

// Upload a CSV file and get predictions for all rows
async function predictBatch() {
    const fileInput = document.getElementById("csv-file");
    const errBox = document.getElementById("batch-error");
    const resBox = document.getElementById("batch-result");

    errBox.classList.add("hidden");
    resBox.classList.add("hidden");

    if (!fileInput.files.length) {
        errBox.textContent = "Please select a CSV file first.";
        errBox.classList.remove("hidden");
        return;
    }

    const formData = new FormData();
    formData.append("file", fileInput.files[0]);

    try {
        const response = await fetch("/predict-batch", {
            method: "POST",
            body: formData
        });

        const data = await response.json();
        if (!response.ok) {
            throw new Error(data.detail || "Batch scoring failed.");
        }

        lastBatchResults = data.results;
        document.getElementById("m-total").textContent = data.total_rows;
        document.getElementById("m-flagged").textContent = data.flagged_count;
        document.getElementById("m-unscorable").textContent = data.unscorable_count;

        // Display the batch results in a table
        const thead = document.getElementById("batch-thead");
        const tbody = document.getElementById("batch-tbody");
        thead.innerHTML = "";
        tbody.innerHTML = "";

        if (lastBatchResults.length > 0) {
            const cols = Object.keys(lastBatchResults[0]);
            thead.innerHTML = "<tr>" + cols.map(c => `<th>${c}</th>`).join("") + "</tr>";
            lastBatchResults.forEach(row => {
                tbody.innerHTML += "<tr>" + cols.map(c => `<td>${row[c] ?? ""}</td>`).join("") + "</tr>";
            });
        }

        resBox.classList.remove("hidden");
    } catch (err) {
        errBox.textContent = err.message;
        errBox.classList.remove("hidden");
    }
}

// Download the prediction results as a CSV file
function downloadCSV() {
    if (!lastBatchResults.length) return;
    const cols = Object.keys(lastBatchResults[0]);
    const csvRows = [cols.join(",")];

    lastBatchResults.forEach(row => {
        csvRows.push(cols.map(c => JSON.stringify(row[c] ?? "")).join(","));
    });

    const blob = new Blob([csvRows.join("\n")], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "sme_distress_results.csv";
    a.click();
}
