# Multimodal Logistics ETL

An English web demo for extracting structured logistics data from inconsistent, text-based PDF documents. It is designed as a portfolio/interview project that upgrades a traditional supplier-specific Python/regex ETL workflow into a multimodal, schema-driven document understanding tool.

## What it does

- Upload one or more logistics PDFs.
- Analyze public PDF templates or bundled synthetic shipment PDFs.
- Extract a normalized schema:
  - Supplier Name
  - PO Number
  - Invoice Number
  - Tracking Number
  - Origin
  - Destination
  - Shipment Date
  - Delivery Date
  - Package Count
  - Weight
  - Volume
- Show field confidence, evidence text, and validation findings.
- Allow human correction of extracted values.
- Export cleaned results as CSV or JSON.

## Run locally

```bash
node scripts/generate-samples.js
node server.js
```

Open `http://localhost:3000`.

For live Qwen/DashScope extraction, create `.env` or set environment variables before running:

```bash
export AI_PROVIDER="qwen"
export DASHSCOPE_API_KEY="sk-..."
export QWEN_MODEL="qwen-doc-turbo"
node server.js
```

Qwen mode uploads the PDF to DashScope's OpenAI-compatible `/files` endpoint with `purpose=file-extract`, then calls `qwen-doc-turbo` to return structured logistics JSON.

OpenAI is still available as an optional fallback:

```bash
export AI_PROVIDER="openai"
export OPENAI_API_KEY="sk-..."
export OPENAI_MODEL="gpt-4o-mini"
node server.js
```

Without the selected provider's API key, live extraction is disabled and the app can only run in deterministic demo mode.

## Deploy

The app has no runtime npm dependencies. Deploy it as a Node web service on Render, Railway, Fly.io, or a similar platform.

For a step-by-step Render setup, see [DEPLOYMENT.md](./DEPLOYMENT.md).

Recommended Render settings:

- Build command: `node scripts/generate-samples.js`
- Start command: `node server.js`
- Health check path: `/api/health`
- Environment variables:
  - `AI_PROVIDER=qwen`
  - `DASHSCOPE_API_KEY`
  - `QWEN_MODEL=qwen-doc-turbo`

A `render.yaml` blueprint is included, so Render can also import the repo directly and ask for the API key during setup.

## Data policy

The bundled PDFs are synthetic demo documents generated for this project. Public source links are included only as templates/reference materials. Do not upload confidential Lenovo, supplier, customer, or shipment data to a deployed demo unless the deployment and API usage are approved for that data.

## Public references

- UPS Packing List: https://www.ups.com/media/en/packinglist.pdf
- UPS Commercial Invoice: https://www.ups.com/media/en/invoice_4.pdf
- GE Aerospace Commercial Invoice / Packing List Guidelines: https://www.geaerospace.com/sites/default/files/commercial_invoice_packing_list_guidelines.pdf

## API references

- PDF inputs: https://platform.openai.com/docs/guides/pdf-files
- Structured Outputs: https://platform.openai.com/docs/guides/structured-outputs
- Qwen-Doc-Turbo: https://help.aliyun.com/zh/model-studio/data-mining-qwen-doc
