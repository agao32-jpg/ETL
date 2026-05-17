const sampleDocuments = [
  {
    id: "apex",
    name: "Apex Freight Invoice",
    description: "Complete freight invoice with weight and volume.",
    path: "/samples/apex-freight-invoice.pdf"
  },
  {
    id: "blueharbor",
    name: "BlueHarbor Commercial Invoice",
    description: "Two-page invoice with missing delivery date.",
    path: "/samples/blueharbor-commercial-invoice.pdf"
  },
  {
    id: "northline",
    name: "Northline Packing List",
    description: "Packing list with absent invoice and volume.",
    path: "/samples/northline-packing-list.pdf"
  },
  {
    id: "vertex",
    name: "Vertex Delivery Receipt",
    description: "Parcel delivery receipt with strong tracking evidence.",
    path: "/samples/vertex-delivery-receipt.pdf"
  }
];

const sampleAssetVersion = "20260516-realistic";

const fields = [
  ["supplier_name", "Supplier"],
  ["po_number", "PO"],
  ["invoice_number", "Invoice"],
  ["tracking_number", "Tracking"],
  ["origin", "Origin"],
  ["destination", "Destination"],
  ["shipment_date", "Ship Date"],
  ["delivery_date", "Delivery Date"],
  ["package_count", "Packages"],
  ["weight", "Weight"],
  ["volume", "Volume"]
];

const state = {
  uploadedFiles: [],
  documents: [],
  activeBlobUrl: "",
  activeExportUrl: "",
  liveExtractionAvailable: false,
  provider: "qwen",
  model: "qwen-doc-turbo"
};

const els = {
  apiStatus: document.querySelector("#apiStatus"),
  fileInput: document.querySelector("#fileInput"),
  fileList: document.querySelector("#fileList"),
  sidebarStatus: document.querySelector("#sidebarStatus"),
  demoMode: document.querySelector("#demoMode"),
  extractBtn: document.querySelector("#extractBtn"),
  sampleList: document.querySelector("#sampleList"),
  resultBody: document.querySelector("#resultBody"),
  resultMode: document.querySelector("#resultMode"),
  evidencePanel: document.querySelector("#evidencePanel"),
  pdfPreview: document.querySelector("#pdfPreview"),
  previewName: document.querySelector("#previewName"),
  validationList: document.querySelector("#validationList"),
  docCount: document.querySelector("#docCount"),
  fieldCount: document.querySelector("#fieldCount"),
  warningCount: document.querySelector("#warningCount"),
  avgConfidence: document.querySelector("#avgConfidence"),
  exportCsvBtn: document.querySelector("#exportCsvBtn"),
  exportJsonBtn: document.querySelector("#exportJsonBtn"),
  runStatus: document.querySelector("#runStatus"),
  exportStatus: document.querySelector("#exportStatus"),
  openPdfLink: document.querySelector("#openPdfLink"),
  previewEmpty: document.querySelector("#previewEmpty"),
  previewMessage: document.querySelector("#previewMessage"),
  pdfCanvasWrap: document.querySelector("#pdfCanvasWrap"),
  pdfCanvas: document.querySelector("#pdfCanvas")
};

let pdfjsPromise = null;

init();

async function init() {
  renderSampleButtons();
  bindEvents();
  setExportState();

  try {
    const config = await fetchJson("/api/config");
    state.liveExtractionAvailable = config.liveExtractionAvailable;
    state.provider = config.provider || "qwen";
    state.model = config.model || "";
    const providerLabel = config.provider === "qwen" ? "Qwen" : "OpenAI";
    els.apiStatus.textContent = config.liveExtractionAvailable ? `${providerLabel}: ${config.model}` : "Demo mode";
    els.demoMode.checked = !config.liveExtractionAvailable;
    loadInitialSampleFromUrl();
  } catch (error) {
    els.apiStatus.textContent = "Config unavailable";
    showToast(error.message);
  }
}

function loadInitialSampleFromUrl() {
  const sampleId = new URLSearchParams(window.location.search).get("sample");
  if (!sampleId) return;
  const sample = sampleDocuments.find((item) => item.id === sampleId);
  if (sample) {
    loadSyntheticSample(sample);
  }
}

function bindEvents() {
  els.fileInput.addEventListener("change", () => {
    state.uploadedFiles = Array.from(els.fileInput.files || []);
    renderFileList();
    if (state.uploadedFiles[0]) {
      previewFile(state.uploadedFiles[0]);
      setRunStatus(`${state.uploadedFiles.length} PDF${state.uploadedFiles.length === 1 ? "" : "s"} selected. Click Extract uploaded PDFs to run the ETL.`, "working");
    }
  });

  els.extractBtn.addEventListener("click", () => extractUploadedFiles());
  els.exportCsvBtn.addEventListener("click", exportCsv);
  els.exportJsonBtn.addEventListener("click", exportJson);
  els.openPdfLink.addEventListener("click", openPdf);
}

function renderSampleButtons() {
  els.sampleList.replaceChildren(
    ...sampleDocuments.map((sample) => {
      const button = sampleButton(sample.name, sample.description);
      button.addEventListener("click", () => loadSyntheticSample(sample));
      return button;
    })
  );
}

function sampleButton(name, description) {
  const template = document.querySelector("#sampleButtonTemplate");
  const button = template.content.firstElementChild.cloneNode(true);
  button.querySelector("span").textContent = name;
  button.querySelector("small").textContent = description;
  return button;
}

function renderFileList() {
  if (!state.uploadedFiles.length) {
    els.fileList.innerHTML = "";
    return;
  }

  els.fileList.replaceChildren(
    ...state.uploadedFiles.map((file) => {
      const chip = document.createElement("div");
      chip.className = "file-chip";
      chip.innerHTML = `<span>${escapeHtml(file.name)}</span><span>${formatBytes(file.size)}</span>`;
      return chip;
    })
  );
}

async function loadSyntheticSample(sample) {
  setBusy(true, `Loading ${sample.name}`);
  try {
    const sampleUrl = cacheBust(sample.path);
    revokeActiveBlobUrl();
    setPreviewUrl(sampleUrl, sample.name);
    const response = await fetch(sampleUrl, { cache: "no-store" });
    const blob = await response.blob();
    const file = new File([blob], sample.path.split("/").pop(), { type: "application/pdf" });
    state.uploadedFiles = [file];
    renderFileList();
    const base64 = await blobToBase64(blob);
    const result = await postJson("/api/extract", {
      demoMode: els.demoMode.checked,
      files: [{ name: file.name, mimeType: "application/pdf", base64 }]
    });
    applyResults(result);
  } catch (error) {
    setRunStatus(error.message, "error");
    showToast(error.message);
  } finally {
    setBusy(false);
  }
}

function cacheBust(url) {
  const separator = url.includes("?") ? "&" : "?";
  return `${url}${separator}v=${sampleAssetVersion}`;
}

async function extractUploadedFiles() {
  if (!state.uploadedFiles.length) {
    showToast("Upload at least one PDF first.");
    return;
  }

  setBusy(true, "Extracting PDFs");
  try {
    previewFile(state.uploadedFiles[0]);
    const files = [];
    for (const file of state.uploadedFiles) {
      files.push({
        name: file.name,
        mimeType: file.type || "application/pdf",
        base64: await blobToBase64(file)
      });
    }
    const result = await postJson("/api/extract", {
      demoMode: els.demoMode.checked,
      files
    });
    applyResults(result);
  } catch (error) {
    setRunStatus(error.message, "error");
    showToast(error.message);
  } finally {
    setBusy(false);
  }
}

function applyResults(result) {
  state.documents = (result.documents || []).map((document) => normalizeDocument(document));
  els.resultMode.textContent = result.mode === "live" ? `Live ${providerName()} extraction` : "Deterministic demo";
  renderTable();
  renderValidation();
  renderMetrics();
  setExportState();
  setRunStatus(`Extraction complete: ${state.documents.length} document${state.documents.length === 1 ? "" : "s"} normalized into the shipment table.`, "success");
  showToast(`Processed ${state.documents.length} document${state.documents.length === 1 ? "" : "s"}.`);
}

function providerName() {
  return state.provider === "qwen" ? "Qwen" : "OpenAI";
}

function normalizeDocument(document) {
  const normalized = { ...document };
  for (const [key] of fields) {
    normalized[key] = normalized[key] || {
      value: null,
      normalized_value: null,
      confidence: 0,
      evidence: ""
    };
  }
  normalized.validation_findings = normalized.validation_findings || [];
  return normalized;
}

function renderTable() {
  if (!state.documents.length) {
    els.resultBody.innerHTML = '<tr><td colspan="12" class="empty-state">Upload PDFs or load a sample document to start.</td></tr>';
    return;
  }

  els.resultBody.replaceChildren(
    ...state.documents.map((shipmentDocument, rowIndex) => {
      const row = window.document.createElement("tr");
      row.appendChild(textCell(shipmentDocument.file_name || "Document"));
      for (const [key, label] of fields) {
        row.appendChild(fieldCell(shipmentDocument, rowIndex, key, label));
      }
      return row;
    })
  );
}

function fieldCell(document, rowIndex, key, label) {
  const value = document[key]?.normalized_value ?? document[key]?.value ?? "";
  const confidence = Number(document[key]?.confidence || 0);
  const td = window.document.createElement("td");
  td.className = "field-cell";

  const input = window.document.createElement("input");
  input.className = "field-input";
  input.value = value;
  input.placeholder = "Not found";
  input.addEventListener("focus", () => showEvidence(document, key, label));
  input.addEventListener("input", () => {
    document[key].normalized_value = input.value || null;
    document[key].value = input.value || null;
    renderMetrics();
  });

  const badge = window.document.createElement("span");
  badge.className = `confidence ${confidenceClass(confidence)}`;
  badge.textContent = confidence ? `${Math.round(confidence * 100)}%` : "missing";

  td.append(input, badge);
  td.addEventListener("click", () => showEvidence(document, key, label));
  return td;
}

function textCell(text) {
  const td = window.document.createElement("td");
  td.textContent = text;
  return td;
}

function showEvidence(document, key, label) {
  const field = document[key];
  const findings = document.validation_findings.filter((finding) => finding.field === key);
  els.evidencePanel.innerHTML = `
    <div class="evidence-card">
      <h3>${escapeHtml(label)}</h3>
      <dl>
        <div>
          <dt>Normalized value</dt>
          <dd>${escapeHtml(field.normalized_value ?? field.value ?? "Not found")}</dd>
        </div>
        <div>
          <dt>Confidence</dt>
          <dd>${field.confidence ? `${Math.round(field.confidence * 100)}%` : "Missing"}</dd>
        </div>
        <div>
          <dt>Document</dt>
          <dd>${escapeHtml(document.file_name)}</dd>
        </div>
      </dl>
      <div class="evidence-quote">${escapeHtml(field.evidence || "No direct evidence was returned for this field.")}</div>
      ${findings.length ? `<div>${findings.map(renderFindingHtml).join("")}</div>` : ""}
    </div>
  `;
}

function renderValidation() {
  const allFindings = state.documents.flatMap((document) =>
    document.validation_findings.map((finding) => ({
      ...finding,
      file_name: document.file_name
    }))
  );

  if (!allFindings.length) {
    els.validationList.innerHTML = '<p class="empty-state">No validation findings yet.</p>';
    return;
  }

  els.validationList.innerHTML = allFindings.map(renderFindingHtml).join("");
}

function renderFindingHtml(finding) {
  return `
    <div class="finding ${escapeHtml(finding.severity)}">
      <strong>${escapeHtml(finding.severity.toUpperCase())} · ${escapeHtml(finding.field)}</strong>
      <div>${escapeHtml(finding.message)}</div>
      ${finding.file_name ? `<small>${escapeHtml(finding.file_name)}</small>` : ""}
    </div>
  `;
}

function renderMetrics() {
  const documents = state.documents;
  const fieldValues = documents.flatMap((document) => fields.map(([key]) => document[key]));
  const extracted = fieldValues.filter((field) => field?.normalized_value || field?.value);
  const confidences = fieldValues.map((field) => Number(field?.confidence || 0)).filter(Boolean);
  const findings = documents.flatMap((document) => document.validation_findings || []);

  els.docCount.textContent = documents.length;
  els.fieldCount.textContent = extracted.length;
  els.warningCount.textContent = findings.length;
  els.avgConfidence.textContent = confidences.length
    ? `${Math.round((confidences.reduce((sum, value) => sum + value, 0) / confidences.length) * 100)}%`
    : "--";
}

function setExportState() {
  const disabled = !state.documents.length;
  for (const button of [els.exportCsvBtn, els.exportJsonBtn]) {
    button.classList.toggle("soft-disabled", disabled);
    button.setAttribute("aria-disabled", String(disabled));
  }
}

function exportCsv() {
  if (!state.documents.length) {
    showToast("Run extraction before exporting CSV.");
    setRunStatus("No extracted data yet. Choose a sample or upload PDFs first.", "working");
    return;
  }
  const headers = ["file_name", ...fields.map(([key]) => key)];
  const rows = state.documents.map((document) =>
    headers.map((header) => {
      if (header === "file_name") return csvEscape(document.file_name || "");
      const field = document[header];
      return csvEscape(field?.normalized_value ?? field?.value ?? "");
    }).join(",")
  );
  downloadText("logistics-extraction.csv", [headers.join(","), ...rows].join("\n"), "text/csv");
  showToast("CSV export started.");
}

function exportJson() {
  if (!state.documents.length) {
    showToast("Run extraction before exporting JSON.");
    setRunStatus("No extracted data yet. Choose a sample or upload PDFs first.", "working");
    return;
  }
  downloadText("logistics-extraction.json", JSON.stringify(state.documents, null, 2), "application/json");
  showToast("JSON export started.");
}

function downloadText(fileName, text, mimeType) {
  clearExportUrl();
  const blob = new Blob([text], { type: `${mimeType};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  state.activeExportUrl = url;
  showExportLink(fileName, url);
  const link = window.document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.style.display = "none";
  window.document.body.appendChild(link);
  link.click();
  link.remove();
}

function showExportLink(fileName, url) {
  const label = fileName.endsWith(".csv") ? "CSV" : "JSON";
  els.exportStatus.innerHTML = `
    <span>${escapeHtml(label)} export is ready. If the browser blocks automatic download, use the link.</span>
    <a href="${url}" download="${escapeHtml(fileName)}" target="_blank" rel="noopener noreferrer">Download ${escapeHtml(label)}</a>
  `;
  els.exportStatus.classList.remove("hidden");
}

function clearExportUrl() {
  if (state.activeExportUrl) {
    URL.revokeObjectURL(state.activeExportUrl);
    state.activeExportUrl = "";
  }
}

function previewFile(file) {
  if (!file) return;
  previewBlob(file, file.name);
}

function previewBlob(blob, name) {
  revokeActiveBlobUrl();
  state.activeBlobUrl = URL.createObjectURL(blob);
  setPreviewUrl(state.activeBlobUrl, name);
}

function clearPreview() {
  revokeActiveBlobUrl();
  els.pdfPreview.removeAttribute("src");
  els.pdfPreview.classList.add("hidden");
  els.pdfCanvasWrap.classList.add("hidden");
  els.previewMessage.classList.add("hidden");
  els.previewMessage.textContent = "";
  els.previewEmpty.classList.remove("hidden");
  els.openPdfLink.removeAttribute("href");
  els.openPdfLink.classList.add("disabled");
  els.openPdfLink.setAttribute("aria-disabled", "true");
  els.previewName.textContent = "Public URL";
}

function revokeActiveBlobUrl() {
  if (state.activeBlobUrl) {
    URL.revokeObjectURL(state.activeBlobUrl);
    state.activeBlobUrl = "";
  }
}

function setPreviewUrl(url, name) {
  els.pdfPreview.src = url;
  els.pdfPreview.classList.add("hidden");
  els.pdfCanvasWrap.classList.add("hidden");
  els.previewMessage.textContent = "Rendering PDF preview...";
  els.previewMessage.classList.remove("hidden");
  els.previewEmpty.classList.add("hidden");
  els.previewName.textContent = name;
  els.openPdfLink.href = url;
  els.openPdfLink.target = "_blank";
  els.openPdfLink.rel = "noopener noreferrer";
  els.openPdfLink.classList.remove("disabled");
  els.openPdfLink.removeAttribute("aria-disabled");
  renderPdfFirstPage(url);
}

function openPdf(event) {
  event.preventDefault();
  const url = els.openPdfLink.getAttribute("href");
  if (!url) {
    showToast("Choose a sample or upload a PDF first.");
    setRunStatus("No PDF is loaded yet. Choose a sample or upload a PDF first.", "working");
    return;
  }

  const opened = window.open(url, "_blank", "noopener,noreferrer");
  if (!opened) {
    window.location.href = url;
  }
}

async function renderPdfFirstPage(url) {
  try {
    const pdfjs = await loadPdfJs();
    const pdf = await pdfjs.getDocument(url).promise;
    const page = await pdf.getPage(1);
    const containerWidth = Math.min(760, Math.max(320, els.pdfCanvasWrap.clientWidth - 32 || 720));
    const initialViewport = page.getViewport({ scale: 1 });
    const scale = containerWidth / initialViewport.width;
    const viewport = page.getViewport({ scale });
    const canvas = els.pdfCanvas;
    const context = canvas.getContext("2d");
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    await page.render({ canvasContext: context, viewport }).promise;
    els.pdfCanvasWrap.classList.remove("hidden");
    els.pdfPreview.classList.add("hidden");
    els.previewMessage.classList.add("hidden");
    els.previewMessage.textContent = "";
  } catch (error) {
    els.pdfCanvasWrap.classList.add("hidden");
    els.pdfPreview.classList.remove("hidden");
    els.previewMessage.textContent = "Canvas preview is unavailable in this browser session. Use Open PDF to view the source document directly.";
    els.previewMessage.classList.remove("hidden");
  }
}

async function loadPdfJs() {
  if (!pdfjsPromise) {
    pdfjsPromise = import("https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.mjs").then((pdfjs) => {
      pdfjs.GlobalWorkerOptions.workerSrc = "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.mjs";
      return pdfjs;
    });
  }
  return pdfjsPromise;
}

function confidenceClass(confidence) {
  if (confidence >= 0.85) return "high";
  if (confidence >= 0.55) return "medium";
  return "low";
}

function setBusy(isBusy, label = "Working") {
  els.extractBtn.disabled = isBusy;
  els.extractBtn.textContent = isBusy ? `${label}...` : "Extract uploaded PDFs";
  if (isBusy) {
    setRunStatus(`${label}... PDF preview and extraction results will update automatically.`, "working");
  }
}

function setRunStatus(message, tone = "") {
  for (const element of [els.runStatus, els.sidebarStatus]) {
    element.textContent = message;
    element.classList.remove("working", "success", "error");
    if (tone) {
      element.classList.add(tone);
    }
  }
}

async function fetchJson(url) {
  const response = await fetch(url);
  const payload = await response.json();
  if (!response.ok) {
    throw new Error(payload.error || `Request failed: ${response.status}`);
  }
  return payload;
}

async function postJson(url, body) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
  const payload = await response.json();
  if (!response.ok) {
    throw new Error(payload.error || `Request failed: ${response.status}`);
  }
  return payload;
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

function formatBytes(bytes) {
  if (!bytes) return "0 B";
  const units = ["B", "KB", "MB"];
  let value = bytes;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  return `${value.toFixed(unitIndex ? 1 : 0)} ${units[unitIndex]}`;
}

function csvEscape(value) {
  const stringValue = String(value ?? "");
  if (/[",\n]/.test(stringValue)) {
    return `"${stringValue.replace(/"/g, '""')}"`;
  }
  return stringValue;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function showToast(message) {
  const toast = window.document.createElement("div");
  toast.className = "toast";
  toast.textContent = message;
  window.document.body.appendChild(toast);
  setTimeout(() => toast.remove(), 3600);
}
