import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outputDir = path.join(__dirname, "..", "public", "samples");

const documents = [
  {
    fileName: "apex-freight-invoice.pdf",
    supplier: "Apex Freight Forwarding Ltd.",
    type: "FREIGHT INVOICE",
    invoiceNo: "AF-INV-2026-0418",
    poNo: "PO-784512",
    tracking: "AFX88492017",
    date: "18 Mar 2026",
    dueDate: "24 Mar 2026",
    origin: "Shenzhen, China",
    destination: "Chicago, IL, USA",
    packages: "18 cartons",
    weight: "426.5 kg",
    volume: "3.8 CBM",
    service: "Air freight economy",
    shipper: ["Apex Freight Forwarding Ltd.", "8F Futian Logistics Center", "Shenzhen, Guangdong 518000", "China"],
    consignee: ["Lenovo Fulfillment Center", "1025 West Thorndale Avenue", "Chicago, IL 60143", "United States"],
    rows: [
      ["1", "Notebook thermal module kits", "8 CTN", "188.4 kg", "1.4 CBM"],
      ["2", "Display cable assemblies", "5 CTN", "102.9 kg", "0.9 CBM"],
      ["3", "Server spare part consolidation", "5 CTN", "135.2 kg", "1.5 CBM"]
    ],
    charges: [
      ["Air freight", "USD", "1,824.60"],
      ["Fuel surcharge", "USD", "214.30"],
      ["Origin handling", "USD", "92.00"]
    ],
    notes: "Consolidated electronics shipment, non-hazardous. Temperature controlled storage is not required."
  },
  {
    fileName: "blueharbor-commercial-invoice.pdf",
    supplier: "BlueHarbor Global Logistics",
    type: "COMMERCIAL INVOICE",
    invoiceNo: "BHCI-76219",
    poNo: "4500912736",
    tracking: "BHG-7720-4491",
    date: "02-Apr-2026",
    dueDate: "Not stated",
    origin: "Penang, Malaysia",
    destination: "Monterrey, Mexico",
    packages: "42 pallets",
    weight: "7,840 kg",
    volume: "26.4 m3",
    service: "Ocean freight LCL",
    shipper: ["BlueHarbor Global Logistics", "Plot 71, Bayan Lepas Industrial Park", "Penang 11900", "Malaysia"],
    consignee: ["Lenovo Mexico Manufacturing", "Av. Industrias 2100", "Monterrey, Nuevo Leon 64000", "Mexico"],
    rows: [
      ["1", "Server chassis kit, HS 8473.30", "18 PLT", "3,180 kg", "10.7 m3"],
      ["2", "Power supply spare assemblies", "14 PLT", "2,250 kg", "7.4 m3"],
      ["3", "Packaging and warranty parts", "10 PLT", "2,410 kg", "8.3 m3"]
    ],
    charges: [
      ["Ocean freight", "USD", "3,610.00"],
      ["Port documentation", "USD", "185.00"],
      ["Destination THC estimate", "USD", "460.00"]
    ],
    notes: "Delivery date is not stated on this commercial invoice. Final appointment to be confirmed by consignee.",
    secondPage: true
  },
  {
    fileName: "northline-packing-list.pdf",
    supplier: "Northline Supply Chain Services",
    type: "EXPORT PACKING LIST",
    invoiceNo: "N/A",
    poNo: "NPO-390182",
    tracking: "NL-SHA-990231",
    date: "11 Feb 2026",
    dueDate: "28 Feb 2026",
    origin: "Shanghai, China",
    destination: "Rotterdam, Netherlands",
    packages: "66 boxes",
    weight: "1,126 kg",
    volume: "To be confirmed",
    service: "Ocean freight FCL",
    shipper: ["Northline Supply Chain Services", "No. 588 Jinqiao Export Warehouse", "Shanghai 200120", "China"],
    consignee: ["Lenovo EMEA Distribution B.V.", "Dock 12, Maasvlakte Logistics Park", "Rotterdam 3198 LK", "Netherlands"],
    rows: [
      ["1", "Keyboard accessory boxes", "24 BOX", "318 kg", "TBC"],
      ["2", "Adapter cartons", "22 BOX", "412 kg", "TBC"],
      ["3", "Service replacement units", "20 BOX", "396 kg", "TBC"]
    ],
    charges: [
      ["Packing service", "USD", "124.00"],
      ["Warehouse handling", "USD", "215.00"],
      ["Export declaration", "USD", "75.00"]
    ],
    notes: "No invoice number shown on packing list. Shipment volume to be confirmed by forwarder before cost reconciliation."
  },
  {
    fileName: "vertex-delivery-receipt.pdf",
    supplier: "Vertex Express",
    type: "PROOF OF DELIVERY",
    invoiceNo: "VX-88412",
    poNo: "PO-US-120044",
    tracking: "1ZVX331052099",
    date: "Jan 15 2026",
    dueDate: "Jan 17 2026",
    origin: "Austin, TX, USA",
    destination: "Toronto, ON, Canada",
    packages: "9 parcels",
    weight: "214 lb",
    volume: "Not stated",
    service: "Cross-border parcel",
    shipper: ["Vertex Express", "3301 Metric Boulevard", "Austin, TX 78758", "United States"],
    consignee: ["Lenovo Canada Receiving", "85 Enterprise Road", "Toronto, ON M9W 1C4", "Canada"],
    rows: [
      ["1", "Depot repair return parcels", "4 PCS", "88 lb", "N/S"],
      ["2", "Field service components", "3 PCS", "74 lb", "N/S"],
      ["3", "Escalation spare kits", "2 PCS", "52 lb", "N/S"]
    ],
    charges: [
      ["Parcel transportation", "USD", "318.40"],
      ["Brokerage", "USD", "42.00"],
      ["Residential surcharge", "USD", "0.00"]
    ],
    notes: "Signed by Receiving Dock 4. Cubic volume is not stated on this parcel receipt."
  }
];

await mkdir(outputDir, { recursive: true });

for (const document of documents) {
  const pdf = buildPdf(document);
  await writeFile(path.join(outputDir, document.fileName), pdf);
}

console.log(`Generated ${documents.length} sample PDFs in ${outputDir}`);

function buildPdf(document) {
  const objects = [];
  const pages = [];
  const catalogObjectNumber = 1;
  const pagesObjectNumber = 2;
  const fonts = {
    regular: 3,
    bold: 4,
    mono: 5
  };
  let nextObjectNumber = 6;

  const pageContents = [renderMainPage(document)];
  if (document.secondPage) {
    pageContents.push(renderContinuationPage(document));
  }

  for (const content of pageContents) {
    const pageObjectNumber = nextObjectNumber++;
    const contentObjectNumber = nextObjectNumber++;
    pages.push(pageObjectNumber);

    objects[contentObjectNumber] = `<< /Length ${Buffer.byteLength(content, "latin1")} >>\nstream\n${content}\nendstream`;
    objects[pageObjectNumber] = [
      "<<",
      "/Type /Page",
      `/Parent ${pagesObjectNumber} 0 R`,
      "/MediaBox [0 0 612 792]",
      `/Resources << /Font << /F1 ${fonts.regular} 0 R /F2 ${fonts.bold} 0 R /F3 ${fonts.mono} 0 R >> >>`,
      `/Contents ${contentObjectNumber} 0 R`,
      ">>"
    ].join("\n");
  }

  objects[catalogObjectNumber] = `<< /Type /Catalog /Pages ${pagesObjectNumber} 0 R >>`;
  objects[pagesObjectNumber] = `<< /Type /Pages /Kids [${pages.map((page) => `${page} 0 R`).join(" ")}] /Count ${pages.length} >>`;
  objects[fonts.regular] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>";
  objects[fonts.bold] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>";
  objects[fonts.mono] = "<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>";

  let pdf = "%PDF-1.4\n";
  const offsets = [0];

  for (let objectNumber = 1; objectNumber < objects.length; objectNumber++) {
    offsets[objectNumber] = Buffer.byteLength(pdf, "latin1");
    pdf += `${objectNumber} 0 obj\n${objects[objectNumber]}\nendobj\n`;
  }

  const xrefOffset = Buffer.byteLength(pdf, "latin1");
  pdf += `xref\n0 ${objects.length}\n`;
  pdf += "0000000000 65535 f \n";
  for (let objectNumber = 1; objectNumber < objects.length; objectNumber++) {
    pdf += `${String(offsets[objectNumber]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length} /Root ${catalogObjectNumber} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return Buffer.from(pdf, "latin1");
}

function renderMainPage(doc) {
  const c = [];
  pageBase(c);
  header(c, doc);
  addressBlocks(c, doc);
  shipmentGrid(c, doc);
  goodsTable(c, doc);
  chargesTable(c, doc);
  notesAndFooter(c, doc);
  barcode(c, 424, 93, doc.tracking);
  return c.join("\n");
}

function renderContinuationPage(doc) {
  const c = [];
  pageBase(c);
  header(c, { ...doc, type: "COMMERCIAL INVOICE - CONTINUATION" });
  text(c, 48, 650, "Additional customs and reconciliation notes", 12, "bold");
  box(c, 48, 475, 516, 150);
  const lines = [
    `Commercial Invoice No.: ${doc.invoiceNo}`,
    `Forwarder Ref / Tracking: ${doc.tracking}`,
    `Buyer Reference / PO: ${doc.poNo}`,
    "Product Group: Server chassis and spare parts",
    "Country of Origin: Malaysia",
    "Delivery date is not stated on this document.",
    "Prepared for customs review, landed cost accrual, and freight reconciliation."
  ];
  lines.forEach((line, index) => text(c, 64, 598 - index * 18, line, 10));
  footer(c, doc);
  return c.join("\n");
}

function pageBase(c) {
  fill(c, 0, 760, 612, 32, "1 1 1");
  strokeColor(c, "0.72 0.76 0.80");
  line(c, 42, 40, 570, 40);
}

function header(c, doc) {
  fill(c, 42, 704, 74, 46, "0.08 0.33 0.36");
  text(c, 54, 722, doc.supplier.split(" ").map((word) => word[0]).join("").slice(0, 3), 18, "bold", "1 1 1");
  text(c, 128, 735, doc.supplier, 15, "bold");
  text(c, 128, 716, doc.service, 9, "regular", "0.35 0.39 0.44");
  text(c, 362, 734, doc.type, 18, "bold");
  box(c, 360, 668, 204, 48);
  text(c, 374, 697, `Invoice No.: ${doc.invoiceNo}`, 9, "bold");
  text(c, 374, 681, `Document Date: ${doc.date}`, 9);
  text(c, 492, 681, `PO: ${doc.poNo}`, 9);
}

function addressBlocks(c, doc) {
  sectionTitle(c, 48, 650, "SHIPPER / EXPORTER");
  sectionTitle(c, 316, 650, "CONSIGNEE / SHIP TO");
  box(c, 48, 546, 248, 96);
  box(c, 316, 546, 248, 96);
  doc.shipper.forEach((lineValue, index) => text(c, 62, 616 - index * 17, lineValue, index ? 9 : 10, index ? "regular" : "bold"));
  doc.consignee.forEach((lineValue, index) => text(c, 330, 616 - index * 17, lineValue, index ? 9 : 10, index ? "regular" : "bold"));
}

function shipmentGrid(c, doc) {
  sectionTitle(c, 48, 520, "SHIPMENT SUMMARY");
  const cells = [
    ["Tracking Number", doc.tracking],
    ["Origin", doc.origin],
    ["Destination", doc.destination],
    ["Shipment Date", doc.date],
    ["Delivery Date", doc.dueDate],
    ["Packages", doc.packages],
    ["Gross Weight", doc.weight],
    ["Volume", doc.volume]
  ];
  const x = 48;
  const y = 498;
  const w = 129;
  const h = 38;
  cells.forEach(([label, value], index) => {
    const col = index % 4;
    const row = Math.floor(index / 4);
    const cellX = x + col * w;
    const cellY = y - row * h;
    box(c, cellX, cellY - h, w, h);
    fill(c, cellX, cellY - 14, w, 14, "0.94 0.96 0.97");
    text(c, cellX + 7, cellY - 10, label, 7, "bold", "0.33 0.37 0.42");
    text(c, cellX + 7, cellY - 29, value, 8.5);
  });
}

function goodsTable(c, doc) {
  sectionTitle(c, 48, 398, "GOODS / PACKAGE DETAIL");
  table(c, 48, 370, [34, 236, 72, 78, 78], ["Ln", "Description", "Packages", "Weight", "Volume"], doc.rows);
}

function chargesTable(c, doc) {
  sectionTitle(c, 48, 244, "FREIGHT AND HANDLING CHARGES");
  table(c, 48, 216, [250, 70, 120], ["Charge Description", "Currency", "Amount"], doc.charges);
  const total = doc.charges.reduce((sum, row) => sum + Number(row[2].replace(/,/g, "")), 0);
  text(c, 396, 110, `Total Estimate: USD ${total.toLocaleString("en-US", { minimumFractionDigits: 2 })}`, 11, "bold");
}

function notesAndFooter(c, doc) {
  sectionTitle(c, 48, 92, "NOTES");
  box(c, 48, 58, 342, 26);
  text(c, 58, 68, doc.notes.slice(0, 108), 7.5);
  footer(c, doc);
}

function footer(c, doc) {
  text(c, 48, 24, "Synthetic document for multimodal ETL demo. No confidential supplier or customer data is used.", 7, "regular", "0.42 0.46 0.50");
  text(c, 456, 24, `Ref: ${doc.tracking}`, 7, "mono", "0.42 0.46 0.50");
}

function table(c, x, y, widths, headers, rows) {
  const rowHeight = 28;
  const totalWidth = widths.reduce((sum, width) => sum + width, 0);
  fill(c, x, y, totalWidth, rowHeight, "0.08 0.33 0.36");
  let cursor = x;
  headers.forEach((header, index) => {
    text(c, cursor + 7, y + 10, header, 8, "bold", "1 1 1");
    cursor += widths[index];
  });
  rows.forEach((row, rowIndex) => {
    const rowY = y - (rowIndex + 1) * rowHeight;
    if (rowIndex % 2 === 0) fill(c, x, rowY, totalWidth, rowHeight, "0.97 0.98 0.985");
    cursor = x;
    row.forEach((value, index) => {
      box(c, cursor, rowY, widths[index], rowHeight);
      text(c, cursor + 7, rowY + 10, value, 8);
      cursor += widths[index];
    });
  });
  box(c, x, y - rows.length * rowHeight, totalWidth, rowHeight * (rows.length + 1));
}

function sectionTitle(c, x, y, value) {
  text(c, x, y, value, 9, "bold", "0.08 0.33 0.36");
  line(c, x, y - 5, x + 190, y - 5);
}

function barcode(c, x, y, label) {
  text(c, x, y + 46, "SCAN / TRACK", 7, "bold", "0.33 0.37 0.42");
  let cursor = x;
  [...label].forEach((char, index) => {
    const width = char.charCodeAt(0) % 3 === 0 ? 3 : 1.6;
    fill(c, cursor, y, width, 38, "0.05 0.06 0.07");
    cursor += width + (index % 2 ? 2.4 : 1.4);
  });
  text(c, x, y - 12, label, 7, "mono");
}

function box(c, x, y, w, h) {
  c.push(`0.72 0.76 0.80 RG 0.6 w ${num(x)} ${num(y)} ${num(w)} ${num(h)} re S`);
}

function fill(c, x, y, w, h, rgb) {
  c.push(`${rgb} rg ${num(x)} ${num(y)} ${num(w)} ${num(h)} re f`);
}

function line(c, x1, y1, x2, y2) {
  c.push(`0.72 0.76 0.80 RG 0.6 w ${num(x1)} ${num(y1)} m ${num(x2)} ${num(y2)} l S`);
}

function strokeColor(c, rgb) {
  c.push(`${rgb} RG`);
}

function text(c, x, y, value, size = 9, font = "regular", rgb = "0.10 0.13 0.18") {
  const fontName = font === "bold" ? "F2" : font === "mono" ? "F3" : "F1";
  c.push(`${rgb} rg BT /${fontName} ${num(size)} Tf 1 0 0 1 ${num(x)} ${num(y)} Tm (${escapePdfText(value)}) Tj ET`);
}

function num(value) {
  return Number(value).toFixed(2).replace(/\.00$/, "");
}

function escapePdfText(value) {
  return String(value)
    .replace(/[^\x20-\x7E]/g, "")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}
