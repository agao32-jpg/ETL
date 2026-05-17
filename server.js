import http from "node:http";
import { readFile, stat } from "node:fs/promises";
import { createReadStream, existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
loadDotEnv(path.join(__dirname, ".env"));

const publicDir = path.join(__dirname, "public");
const port = Number(process.env.PORT || 3000);
const aiProvider = normalizeProvider(process.env.AI_PROVIDER || "qwen");
const openaiKey = process.env.OPENAI_API_KEY || "";
const openaiModel = process.env.OPENAI_MODEL || "gpt-4o-mini";
const qwenKey = process.env.DASHSCOPE_API_KEY || process.env.QWEN_API_KEY || "";
const qwenModel = process.env.QWEN_MODEL || "qwen-doc-turbo";
const qwenBaseUrl = (process.env.QWEN_BASE_URL || "https://dashscope.aliyuncs.com/compatible-mode/v1").replace(/\/$/, "");
const maxBodyBytes = 55 * 1024 * 1024;

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".pdf": "application/pdf",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon"
};

const publicSources = {
  "ups-packing-list": {
    name: "UPS Packing List template",
    url: "https://www.ups.com/media/en/packinglist.pdf"
  },
  "ups-commercial-invoice": {
    name: "UPS Commercial Invoice template",
    url: "https://www.ups.com/media/en/invoice_4.pdf"
  },
  "ge-commercial-invoice-guide": {
    name: "GE Aerospace Commercial Invoice / Packing List guide",
    url: "https://www.geaerospace.com/sites/default/files/commercial_invoice_packing_list_guidelines.pdf"
  }
};

const extractionSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    documents: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          file_name: { type: "string" },
          supplier_name: fieldSchema(),
          po_number: fieldSchema(),
          invoice_number: fieldSchema(),
          tracking_number: fieldSchema(),
          origin: fieldSchema(),
          destination: fieldSchema(),
          shipment_date: fieldSchema(),
          delivery_date: fieldSchema(),
          package_count: fieldSchema(),
          weight: fieldSchema(),
          volume: fieldSchema(),
          document_type: {
            type: "string",
            enum: ["commercial_invoice", "packing_list", "bill_of_lading", "delivery_receipt", "freight_invoice", "unknown"]
          },
          validation_findings: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              properties: {
                severity: { type: "string", enum: ["info", "warning", "critical"] },
                field: { type: "string" },
                message: { type: "string" }
              },
              required: ["severity", "field", "message"]
            }
          },
          summary: { type: "string" }
        },
        required: [
          "file_name",
          "supplier_name",
          "po_number",
          "invoice_number",
          "tracking_number",
          "origin",
          "destination",
          "shipment_date",
          "delivery_date",
          "package_count",
          "weight",
          "volume",
          "document_type",
          "validation_findings",
          "summary"
        ]
      }
    }
  },
  required: ["documents"]
};

function fieldSchema() {
  return {
    type: "object",
    additionalProperties: false,
    properties: {
      value: {
        anyOf: [{ type: "string" }, { type: "null" }]
      },
      normalized_value: {
        anyOf: [{ type: "string" }, { type: "null" }]
      },
      confidence: { type: "number" },
      evidence: { type: "string" }
    },
    required: ["value", "normalized_value", "confidence", "evidence"]
  };
}

const server = http.createServer(async (req, res) => {
  try {
    if (req.method === "GET" && req.url === "/api/config") {
      return sendJson(res, 200, {
        liveExtractionAvailable: Boolean(activeProviderKey()),
        provider: aiProvider,
        model: activeProviderModel(),
        publicSources: Object.entries(publicSources).map(([id, source]) => ({ id, ...source }))
      });
    }

    if (req.method === "GET" && req.url === "/api/health") {
      return sendJson(res, 200, {
        ok: true,
        provider: aiProvider,
        model: activeProviderModel(),
        liveExtractionAvailable: Boolean(activeProviderKey())
      });
    }

    if (req.method === "POST" && req.url === "/api/extract") {
      const body = await readJsonBody(req);
      const files = normalizeUploadedFiles(body.files || []);
      if (!files.length) {
        return sendJson(res, 400, { error: "Upload at least one PDF file." });
      }

      if (body.demoMode) {
        return sendJson(res, 200, {
          mode: "demo",
          documents: files.map((file) => buildMockExtraction(file.name))
        });
      }

      if (!activeProviderKey()) {
        return sendJson(res, 503, {
          error: `Live extraction is unavailable because ${activeProviderKeyName()} is not loaded on the server. Enable Force demo mode or restart the server with a valid .env file.`
        });
      }

      const documents = [];
      for (const file of files) {
        documents.push(await extractWithProvider(file));
      }

      return sendJson(res, 200, { mode: "live", documents });
    }

    if (req.method === "POST" && req.url === "/api/extract-public") {
      const body = await readJsonBody(req);
      const source = publicSources[body.sourceId];
      if (!source) {
        return sendJson(res, 404, { error: "Unknown public source." });
      }

      if (body.demoMode) {
        return sendJson(res, 200, {
          mode: "demo",
          documents: [buildMockExtraction(source.name)]
        });
      }

      if (!activeProviderKey()) {
        return sendJson(res, 503, {
          error: `Live extraction is unavailable because ${activeProviderKeyName()} is not loaded on the server. Enable Force demo mode or restart the server with a valid .env file.`
        });
      }

      const publicDocument = await extractPublicPdf(source);
      return sendJson(res, 200, { mode: "live", documents: [publicDocument] });
    }

    if (req.method === "GET") {
      return serveStatic(req, res);
    }

    sendJson(res, 405, { error: "Method not allowed." });
  } catch (error) {
    console.error(error);
    sendJson(res, 500, {
      error: error.message || "Unexpected server error."
    });
  }
});

server.listen(port, () => {
  console.log(`Multimodal Logistics ETL running at http://localhost:${port}`);
});

function normalizeProvider(value) {
  const provider = String(value || "").toLowerCase();
  return provider === "openai" ? "openai" : "qwen";
}

function activeProviderKey() {
  return aiProvider === "qwen" ? qwenKey : openaiKey;
}

function activeProviderKeyName() {
  return aiProvider === "qwen" ? "DASHSCOPE_API_KEY or QWEN_API_KEY" : "OPENAI_API_KEY";
}

function activeProviderModel() {
  return aiProvider === "qwen" ? qwenModel : openaiModel;
}

function loadDotEnv(filePath) {
  if (!existsSync(filePath)) return;
  const lines = readFileSync(filePath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const equalIndex = trimmed.indexOf("=");
    if (equalIndex === -1) continue;
    const key = trimmed.slice(0, equalIndex).trim();
    const rawValue = trimmed.slice(equalIndex + 1).trim();
    if (!key || process.env[key]) continue;
    process.env[key] = rawValue.replace(/^["']|["']$/g, "");
  }
}

function normalizeUploadedFiles(files) {
  return files
    .filter((file) => file && typeof file.base64 === "string")
    .map((file) => ({
      name: sanitizeFileName(file.name || "document.pdf"),
      base64: stripDataUrl(file.base64),
      mimeType: file.mimeType || "application/pdf"
    }));
}

function sanitizeFileName(name) {
  return String(name).replace(/[^\w.\- ()]/g, "_").slice(0, 120) || "document.pdf";
}

function stripDataUrl(value) {
  const marker = ";base64,";
  const index = value.indexOf(marker);
  return index >= 0 ? value.slice(index + marker.length) : value;
}

async function extractPublicPdf(source) {
  const response = await fetch(source.url);
  if (!response.ok) {
    throw new Error(`Could not download public PDF: ${response.status}`);
  }
  const buffer = Buffer.from(await response.arrayBuffer());
  return extractWithProvider({
    name: `${source.name}.pdf`,
    base64: buffer.toString("base64"),
    mimeType: "application/pdf"
  });
}

async function extractWithProvider(file) {
  return aiProvider === "qwen" ? extractWithQwen(file) : extractWithOpenAI(file);
}

async function extractWithOpenAI(file) {
  let response;
  try {
    response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${openaiKey}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model: openaiModel,
      input: [
        {
          role: "user",
          content: [
            {
              type: "input_file",
              filename: file.name,
              file_data: `data:${file.mimeType || "application/pdf"};base64,${file.base64}`
            },
            {
              type: "input_text",
              text: extractionPrompt(file.name)
            }
          ]
        }
      ],
      text: {
        format: {
          type: "json_schema",
          name: "logistics_document_extraction",
          schema: extractionSchema,
          strict: true
        }
      }
    })
    });
  } catch (error) {
    const cause = error.cause?.code || error.cause?.message || error.message;
    throw new Error(`Could not reach OpenAI API from the server (${cause}). Check network/proxy access to https://api.openai.com, then retry.`);
  }

  const payload = await response.json();
  if (!response.ok) {
    const message = payload?.error?.message || `OpenAI request failed with status ${response.status}`;
    throw new Error(message);
  }

  const output = extractOutputText(payload);
  const parsed = JSON.parse(output);
  const document = parsed.documents?.[0] || buildMockExtraction(file.name);
  return addLocalValidation({ ...document, file_name: file.name });
}

async function extractWithQwen(file) {
  const fileId = await uploadQwenFile(file);
  let response;
  try {
    response = await fetch(`${qwenBaseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${qwenKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: qwenModel,
        messages: [
          {
            role: "system",
            content: `fileid://${fileId}`
          },
          {
            role: "user",
            content: qwenExtractionPrompt(file.name)
          }
        ],
        temperature: 0
      })
    });
  } catch (error) {
    const cause = error.cause?.code || error.cause?.message || error.message;
    throw new Error(`Could not reach Qwen/DashScope API from the server (${cause}). Check network access to ${qwenBaseUrl}, then retry.`);
  }

  const payload = await response.json();
  if (!response.ok) {
    const message = payload?.error?.message || `Qwen request failed with status ${response.status}`;
    throw new Error(message);
  }

  const content = payload?.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error("Qwen response did not contain message content.");
  }

  const parsed = parseModelJson(content);
  const document = parsed.documents?.[0] || parsed.document || parsed;
  return addLocalValidation(normalizeExtractedDocument({ ...document, file_name: file.name }));
}

async function uploadQwenFile(file) {
  const formData = new FormData();
  const buffer = Buffer.from(file.base64, "base64");
  formData.append("purpose", "file-extract");
  formData.append("file", new Blob([buffer], { type: file.mimeType || "application/pdf" }), file.name);

  let response;
  try {
    response = await fetch(`${qwenBaseUrl}/files`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${qwenKey}`
      },
      body: formData
    });
  } catch (error) {
    const cause = error.cause?.code || error.cause?.message || error.message;
    throw new Error(`Could not upload file to Qwen/DashScope (${cause}).`);
  }

  const payload = await response.json();
  if (!response.ok) {
    const message = payload?.error?.message || `Qwen file upload failed with status ${response.status}`;
    throw new Error(message);
  }

  if (!payload.id) {
    throw new Error("Qwen file upload response did not include a file id.");
  }

  return payload.id;
}

function extractionPrompt(fileName) {
  return [
    `Extract logistics ETL fields from ${fileName}.`,
    "Return only data supported by the PDF. Do not guess missing values.",
    "For each field, include the exact short evidence text that supports it.",
    "Use null for missing values, confidence 0.0 for missing values, and ISO dates when normalization is possible.",
    "Normalize weights with units, volumes with units, and counts as plain numbers.",
    "The target fields are supplier_name, po_number, invoice_number, tracking_number, origin, destination, shipment_date, delivery_date, package_count, weight, and volume.",
    "Add validation findings for missing critical fields, date conflicts, unclear units, or conflicting values."
  ].join(" ");
}

function qwenExtractionPrompt(fileName) {
  return [
    `You are extracting logistics ETL fields from the attached PDF file named ${fileName}.`,
    "Return one valid JSON object only. Do not wrap it in markdown.",
    "Use this exact top-level shape: {\"documents\":[{...}]}",
    "The logistics fields must not be plain strings. Every logistics field must be an object with exactly these keys: value, normalized_value, confidence, evidence.",
    "Example field object: \"tracking_number\":{\"value\":\"1Z999\",\"normalized_value\":\"1Z999\",\"confidence\":0.92,\"evidence\":\"Tracking Number: 1Z999\"}.",
    "Use null for unsupported missing values. Do not guess missing values.",
    "Confidence must be a number from 0 to 1.",
    "Evidence must be a short exact phrase copied from the source PDF when possible. Evidence cannot be empty when value is not null.",
    "Normalize dates to ISO YYYY-MM-DD when possible.",
    "Normalize weights and volumes with units.",
    "Required document fields: file_name, supplier_name, po_number, invoice_number, tracking_number, origin, destination, shipment_date, delivery_date, package_count, weight, volume, document_type, validation_findings, summary.",
    "document_type must be one of commercial_invoice, packing_list, bill_of_lading, delivery_receipt, freight_invoice, unknown.",
    "validation_findings must be an array of objects with severity, field, and message.",
    "Target logistics fields are supplier_name, po_number, invoice_number, tracking_number, origin, destination, shipment_date, delivery_date, package_count, weight, and volume."
  ].join(" ");
}

function parseModelJson(content) {
  const trimmed = String(content).trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenced) {
      return JSON.parse(fenced[1].trim());
    }
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start >= 0 && end > start) {
      return JSON.parse(trimmed.slice(start, end + 1));
    }
    throw new Error("Model response was not valid JSON.");
  }
}

function normalizeExtractedDocument(document) {
  const normalized = {
    file_name: document.file_name || "document.pdf",
    document_type: normalizeDocumentType(document.document_type),
    validation_findings: Array.isArray(document.validation_findings) ? document.validation_findings : [],
    summary: typeof document.summary === "string" ? document.summary : ""
  };
  const fieldKeys = [
    "supplier_name",
    "po_number",
    "invoice_number",
    "tracking_number",
    "origin",
    "destination",
    "shipment_date",
    "delivery_date",
    "package_count",
    "weight",
    "volume"
  ];
  for (const key of fieldKeys) {
    normalized[key] = normalizeField(document[key]);
  }
  return normalized;
}

function normalizeField(value) {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const rawValue = value.value ?? null;
    const normalizedValue = value.normalized_value ?? rawValue;
    const confidence = Number(value.confidence ?? (rawValue ? 0.6 : 0));
    return {
      value: rawValue,
      normalized_value: normalizedValue,
      confidence: Number.isFinite(confidence) ? Math.max(0, Math.min(1, confidence)) : 0,
      evidence: String(value.evidence || "")
    };
  }
  return {
    value: value ?? null,
    normalized_value: value ?? null,
    confidence: value ? 0.6 : 0,
    evidence: ""
  };
}

function normalizeDocumentType(value) {
  const allowed = new Set(["commercial_invoice", "packing_list", "bill_of_lading", "delivery_receipt", "freight_invoice", "unknown"]);
  return allowed.has(value) ? value : "unknown";
}

function extractOutputText(payload) {
  if (payload.output_text) {
    return payload.output_text;
  }
  for (const item of payload.output || []) {
    for (const content of item.content || []) {
      if (content.type === "output_text" && content.text) {
        return content.text;
      }
    }
  }
  throw new Error("OpenAI response did not contain structured output text.");
}

async function readJsonBody(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBodyBytes) {
      throw new Error("Request body is too large. Keep uploads under 50 MB total.");
    }
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString("utf8");
  return text ? JSON.parse(text) : {};
}

async function serveStatic(req, res) {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const requestedPath = url.pathname === "/" ? "/index.html" : decodeURIComponent(url.pathname);
  const safePath = path.normalize(requestedPath).replace(/^(\.\.[/\\])+/, "");
  const filePath = path.join(publicDir, safePath);

  if (!filePath.startsWith(publicDir)) {
    return sendText(res, 403, "Forbidden");
  }

  try {
    const fileStat = await stat(filePath);
    if (!fileStat.isFile()) {
      return sendText(res, 404, "Not found");
    }
    const ext = path.extname(filePath);
    res.writeHead(200, {
      "Content-Type": mimeTypes[ext] || "application/octet-stream",
      "Cache-Control": "no-store"
    });
    createReadStream(filePath).pipe(res);
  } catch {
    const fallback = await readFile(path.join(publicDir, "index.html"));
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(fallback);
  }
}

function sendJson(res, status, payload) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(payload));
}

function sendText(res, status, text) {
  res.writeHead(status, { "Content-Type": "text/plain; charset=utf-8" });
  res.end(text);
}

function buildMockExtraction(name) {
  const key = name.toLowerCase();
  const data = key.includes("blueharbor")
    ? mockBlueHarbor(name)
    : key.includes("northline")
      ? mockNorthline(name)
      : key.includes("vertex")
        ? mockVertex(name)
        : key.includes("apex")
          ? mockApex(name)
        : key.includes("ups")
          ? mockUps(name)
          : mockUnknown(name);
  return addLocalValidation(data);
}

function field(value, normalizedValue, confidence, evidence) {
  return {
    value,
    normalized_value: normalizedValue,
    confidence,
    evidence
  };
}

function mockApex(fileName) {
  return {
    file_name: fileName,
    document_type: "freight_invoice",
    supplier_name: field("Apex Freight Forwarding Ltd.", "Apex Freight Forwarding Ltd.", 0.96, "Carrier / Supplier: Apex Freight Forwarding Ltd."),
    po_number: field("PO-784512", "PO-784512", 0.93, "Customer PO: PO-784512"),
    invoice_number: field("AF-INV-2026-0418", "AF-INV-2026-0418", 0.95, "Invoice No. AF-INV-2026-0418"),
    tracking_number: field("AFX88492017", "AFX88492017", 0.91, "Master Tracking ID: AFX88492017"),
    origin: field("Shenzhen, China", "Shenzhen, China", 0.9, "Pickup: Shenzhen, China"),
    destination: field("Chicago, IL, USA", "Chicago, IL, USA", 0.9, "Final Destination: Chicago, IL, USA"),
    shipment_date: field("2026-03-18", "2026-03-18", 0.94, "Ship Date: 18 Mar 2026"),
    delivery_date: field("2026-03-24", "2026-03-24", 0.86, "Estimated Delivery: 24 Mar 2026"),
    package_count: field("18 cartons", "18", 0.91, "Packages: 18 cartons"),
    weight: field("426.5 kg", "426.5 kg", 0.92, "Chargeable Weight: 426.5 kg"),
    volume: field("3.8 CBM", "3.8 CBM", 0.84, "Volume: 3.8 CBM"),
    validation_findings: [],
    summary: "Synthetic freight invoice with complete shipment identifiers and logistics dimensions."
  };
}

function mockBlueHarbor(fileName) {
  return {
    file_name: fileName,
    document_type: "commercial_invoice",
    supplier_name: field("BlueHarbor Global Logistics", "BlueHarbor Global Logistics", 0.97, "BlueHarbor Global Logistics"),
    po_number: field("4500912736", "4500912736", 0.9, "Buyer Reference / PO: 4500912736"),
    invoice_number: field("BHCI-76219", "BHCI-76219", 0.96, "Commercial Invoice No.: BHCI-76219"),
    tracking_number: field("BHG-7720-4491", "BHG-7720-4491", 0.88, "Forwarder Ref / Tracking: BHG-7720-4491"),
    origin: field("Penang, Malaysia", "Penang, Malaysia", 0.89, "Port of Loading: Penang, Malaysia"),
    destination: field("Monterrey, Mexico", "Monterrey, Mexico", 0.89, "Consignee Delivery City: Monterrey, Mexico"),
    shipment_date: field("2026-04-02", "2026-04-02", 0.93, "Date of Export: 02-Apr-2026"),
    delivery_date: field(null, null, 0, ""),
    package_count: field("42 pallets", "42", 0.9, "Total Packages: 42 pallets"),
    weight: field("7,840 kg gross", "7840 kg", 0.92, "Gross Weight: 7,840 kg"),
    volume: field("26.4 m3", "26.4 m3", 0.86, "Total Volume: 26.4 m3"),
    validation_findings: [
      {
        severity: "warning",
        field: "delivery_date",
        message: "Delivery date is not present in the source document."
      }
    ],
    summary: "Synthetic commercial invoice with missing delivery date, which requires downstream follow-up."
  };
}

function mockNorthline(fileName) {
  return {
    file_name: fileName,
    document_type: "packing_list",
    supplier_name: field("Northline Supply Chain Services", "Northline Supply Chain Services", 0.95, "Prepared by: Northline Supply Chain Services"),
    po_number: field("NPO-390182", "NPO-390182", 0.91, "Purchase Order: NPO-390182"),
    invoice_number: field("N/A", null, 0.28, "No invoice number shown on packing list"),
    tracking_number: field("NL-SHA-990231", "NL-SHA-990231", 0.94, "Tracking / Seal Ref: NL-SHA-990231"),
    origin: field("Shanghai, China", "Shanghai, China", 0.93, "Warehouse Origin: Shanghai, China"),
    destination: field("Rotterdam, Netherlands", "Rotterdam, Netherlands", 0.93, "Ship To: Rotterdam, Netherlands"),
    shipment_date: field("2026-02-11", "2026-02-11", 0.91, "Dispatch Date: 11 Feb 2026"),
    delivery_date: field("2026-02-28", "2026-02-28", 0.82, "Required Arrival: 28 Feb 2026"),
    package_count: field("66 boxes", "66", 0.9, "Box Count: 66"),
    weight: field("1,126 kg", "1126 kg", 0.91, "Net Weight: 1,126 kg"),
    volume: field(null, null, 0, ""),
    validation_findings: [
      {
        severity: "warning",
        field: "volume",
        message: "Shipment volume is missing and should be requested before freight cost reconciliation."
      }
    ],
    summary: "Synthetic packing list where invoice number and volume are unavailable."
  };
}

function mockVertex(fileName) {
  return {
    file_name: fileName,
    document_type: "delivery_receipt",
    supplier_name: field("Vertex Express", "Vertex Express", 0.96, "Vendor: Vertex Express"),
    po_number: field("PO-US-120044", "PO-US-120044", 0.9, "PO Ref: PO-US-120044"),
    invoice_number: field("VX-88412", "VX-88412", 0.89, "Billing Ref: VX-88412"),
    tracking_number: field("1ZVX331052099", "1ZVX331052099", 0.96, "Tracking Number: 1ZVX331052099"),
    origin: field("Austin, TX, USA", "Austin, TX, USA", 0.92, "Origin Hub: Austin, TX"),
    destination: field("Toronto, ON, Canada", "Toronto, ON, Canada", 0.93, "Delivered To: Toronto, ON, Canada"),
    shipment_date: field("2026-01-15", "2026-01-15", 0.92, "Tendered: Jan 15 2026"),
    delivery_date: field("2026-01-17", "2026-01-17", 0.94, "Delivered: Jan 17 2026"),
    package_count: field("9 parcels", "9", 0.92, "Pieces: 9"),
    weight: field("214 lb", "214 lb", 0.88, "Actual Weight: 214 lb"),
    volume: field("not stated", null, 0.18, "No cubic volume field found"),
    validation_findings: [
      {
        severity: "info",
        field: "volume",
        message: "Volume is not stated, which may be acceptable for parcel receipts."
      }
    ],
    summary: "Synthetic delivery receipt with strong tracking and date evidence."
  };
}

function mockUps(fileName) {
  return {
    file_name: fileName,
    document_type: "packing_list",
    supplier_name: field("UPS", "UPS", 0.76, "UPS packing list / commercial invoice template"),
    po_number: field(null, null, 0, ""),
    invoice_number: field(null, null, 0, ""),
    tracking_number: field(null, null, 0, ""),
    origin: field(null, null, 0, ""),
    destination: field(null, null, 0, ""),
    shipment_date: field(null, null, 0, ""),
    delivery_date: field(null, null, 0, ""),
    package_count: field(null, null, 0, ""),
    weight: field(null, null, 0, ""),
    volume: field(null, null, 0, ""),
    validation_findings: [
      {
        severity: "warning",
        field: "document",
        message: "Public UPS files are templates and may not contain filled shipment values."
      }
    ],
    summary: "Public template source; live extraction is useful for inspecting layout, but populated synthetic PDFs are better for a complete demo."
  };
}

function mockUnknown(fileName) {
  return {
    file_name: fileName,
    document_type: "unknown",
    supplier_name: field(null, null, 0, ""),
    po_number: field(null, null, 0, ""),
    invoice_number: field(null, null, 0, ""),
    tracking_number: field(null, null, 0, ""),
    origin: field(null, null, 0, ""),
    destination: field(null, null, 0, ""),
    shipment_date: field(null, null, 0, ""),
    delivery_date: field(null, null, 0, ""),
    package_count: field(null, null, 0, ""),
    weight: field(null, null, 0, ""),
    volume: field(null, null, 0, ""),
    validation_findings: [
      {
        severity: "warning",
        field: "document",
        message: "This uploaded file is not one of the bundled deterministic samples. Turn off Force demo mode and use live OpenAI extraction for this document."
      }
    ],
    summary: "Unknown uploaded document in deterministic demo mode. No sample data was fabricated."
  };
}

function addLocalValidation(document) {
  const findings = [...(document.validation_findings || [])];
  const criticalFields = ["supplier_name", "po_number", "tracking_number", "origin", "destination", "shipment_date"];
  for (const key of criticalFields) {
    if (!document[key]?.normalized_value && !document[key]?.value) {
      findings.push({
        severity: "warning",
        field: key,
        message: `${labelFor(key)} is missing or unsupported by the document evidence.`
      });
    }
  }

  const shipDate = parseDate(document.shipment_date?.normalized_value);
  const deliveryDate = parseDate(document.delivery_date?.normalized_value);
  if (shipDate && deliveryDate && deliveryDate < shipDate) {
    findings.push({
      severity: "critical",
      field: "delivery_date",
      message: "Delivery date is earlier than shipment date."
    });
  }

  if (document.weight?.value && !/\b(kg|lb|lbs|pound|kilogram)\b/i.test(document.weight.value)) {
    findings.push({
      severity: "warning",
      field: "weight",
      message: "Weight value is present but the unit is unclear."
    });
  }

  return {
    ...document,
    validation_findings: dedupeFindings(findings)
  };
}

function parseDate(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function dedupeFindings(findings) {
  const seen = new Set();
  return findings.filter((finding) => {
    const key = `${finding.severity}:${finding.field}:${finding.message}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function labelFor(key) {
  return key.replace(/_/g, " ").replace(/\b\w/g, (char) => char.toUpperCase());
}
