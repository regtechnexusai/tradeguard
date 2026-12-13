import { calculateRisk, getExpectedUnitsForHsCode } from "./rules.js?v=45";
import { collectInput, renderReport, setSampleValues, validateInput } from "./report.js?v=45";

/* Main-site responsive navigation shell; no TradeGuard assessment logic is changed. */
const mainSiteNav = document.querySelector(".tradeguard-main-nav");
const mainSiteMenu = mainSiteNav?.querySelector(".menu");
if (mainSiteNav && mainSiteMenu) {
  mainSiteMenu.addEventListener("click", () => {
    const isOpen = mainSiteNav.classList.toggle("open");
    mainSiteMenu.setAttribute("aria-expanded", String(isOpen));
    mainSiteMenu.setAttribute("aria-label", isOpen ? "Close menu" : "Open menu");
  });
  mainSiteNav.querySelectorAll("nav a").forEach((link) => {
    link.addEventListener("click", () => {
      mainSiteNav.classList.remove("open");
      mainSiteMenu.setAttribute("aria-expanded", "false");
      mainSiteMenu.setAttribute("aria-label", "Open menu");
    });
  });
}

const riskForm = document.querySelector("#riskForm");
const sampleButton = document.querySelector("#sampleButton");
const resetButton = document.querySelector("#resetButton");
const formMessage = document.querySelector("#formMessage");
const copyReportButton = document.querySelector("#copyReportButton");
const printReportButton = document.querySelector("#printReportButton");
const downloadReportButton = document.querySelector("#downloadReportButton");
const emailReportButton = document.querySelector("#emailReportButton");
const pilotForm = document.querySelector("#pilotForm");
const pilotMessage = document.querySelector("#pilotMessage");
const lookupHsCode = document.querySelector("#lookupHsCode");
const hsCodeInput = document.querySelector("#hsCode");
const hsCodeDescription = document.querySelector("#hsCodeDescription");
const commodityField = document.querySelector("#commodityField");
const commodityInput = document.querySelector("#productCommodity");
const unitInput = document.querySelector("#unitOfMeasure");
const unitProfileNote = document.querySelector("#unitProfileNote");

let latestReport = "";
const UTF8_BOM = "\uFEFF";
let hsCodeIndex = new Map();
let hsCodesLoaded = false;
const allUnitOptions = ["Piece", "Kilogram", "Tonne", "Metre", "Yard", "Litre", "Carton", "Set", "Other"];

function preparePrintSnapshot(sourceContent, parent) {
  if (!sourceContent || !parent) return null;

  document.querySelector(".tradeguard-print-snapshot")?.remove();
  const snapshot = document.createElement("section");
  snapshot.className = `${sourceContent.closest(".report-panel")?.className || "panel report-panel"} tradeguard-print-snapshot`;
  snapshot.classList.remove("is-empty");
  snapshot.setAttribute("aria-label", "TradeGuard report print snapshot");

  const clone = sourceContent.cloneNode(true);
  clone.removeAttribute("hidden");
  snapshot.appendChild(clone);
  parent.appendChild(snapshot);
  return snapshot;
}

function printSnapshot(sourceContent, parent, modeClass) {
  const clone = sourceContent?.cloneNode(true);
  if (!clone) return;

  clone.removeAttribute("hidden");
  clone.querySelectorAll("img").forEach((image) => {
    const source = image.getAttribute("src");
    if (source) image.src = new URL(source, window.location.href).href;
  });

  const popup = window.open("", "_blank");
  if (!popup) {
    const snapshot = preparePrintSnapshot(sourceContent, parent);
    if (!snapshot) return;
    document.body.classList.add(modeClass);
    window.setTimeout(() => window.print(), 350);
    return;
  }

  const stylesheet = new URL("./style.css?v=46", window.location.href).href;
  const title = "TradeGuard TBML Review Report";
  popup.document.open();
  popup.document.write(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title}</title>
  <link rel="stylesheet" href="${stylesheet}">
  <style>
    @page { size: Letter; margin: .35in; }
    html, body { margin: 0; padding: 0; background: #fff; }
    body { color: #17233a; font-family: Inter, Arial, sans-serif; }
    .print-window-main { width: min(100%, 1040px); margin: 0 auto; }
    .print-window-report { display: block !important; width: auto !important; max-width: none !important; min-height: 0 !important; margin: 0 !important; padding: 0 !important; border: 0 !important; border-radius: 0 !important; box-shadow: none !important; background: #fff !important; }
    .print-window-report .report-content { display: block !important; visibility: visible !important; padding: 0 !important; border: 0 !important; box-shadow: none !important; background: #fff !important; }
    .print-window-report .report-brand-header { padding-bottom: 10px !important; margin-bottom: 10px !important; }
    .print-window-report .report-overview { padding: 15px !important; }
    .print-window-report .decision-readiness { margin: 10px 0 !important; padding: 10px !important; }
    .print-window-report .data-completeness-card, .print-window-report .data-integrity-card { margin: 10px 0 !important; padding: 10px !important; }
    .print-window-report .report-subheading { margin: 12px 0 6px !important; }
    .print-window-report .flag-list { display: block !important; }
    .print-window-report .flag-item { break-inside: avoid-page; page-break-inside: avoid; margin-bottom: 8px; }
    .print-window-report .recommendation-box { margin-top: 10px !important; padding: 10px !important; break-inside: auto; page-break-inside: auto; }
    .print-window-report .report-footer-note { margin-top: 10px !important; padding: 8px 10px !important; font-size: 8px !important; line-height: 1.35 !important; break-inside: auto; page-break-inside: auto; }
  </style>
</head>
<body>
  <main class="print-window-main">
    <section class="panel report-panel print-window-report">${clone.outerHTML}</section>
  </main>
</body>
</html>`);
  popup.document.close();

  const startPrint = () => {
    popup.focus();
    window.setTimeout(() => popup.print(), 450);
  };
  if (popup.document.readyState === "complete") startPrint();
  else popup.addEventListener("load", startPrint, { once: true });
}

function clearFieldError(id) {
  const control = document.querySelector(`#${id}`);
  const field = control?.closest(".field");
  if (!control || !field) return;

  field.classList.remove("has-error");
  control.classList.remove("input-invalid");
  control.removeAttribute("aria-invalid");
  field.querySelector(".field-error")?.remove();
}

function clearValidationErrors() {
  document.querySelectorAll("#riskForm .field.has-error").forEach((field) => {
    field.classList.remove("has-error");
    field.querySelector(".input-invalid")?.classList.remove("input-invalid");
    field.querySelector("[aria-invalid='true']")?.removeAttribute("aria-invalid");
    field.querySelector(".field-error")?.remove();
  });
}

function setFieldError(id, message) {
  const control = document.querySelector(`#${id}`);
  const field = control?.closest(".field");
  if (!control || !field) return;

  field.classList.add("has-error");
  control.classList.add("input-invalid");
  control.setAttribute("aria-invalid", "true");

  let error = field.querySelector(".field-error");
  if (!error) {
    error = document.createElement("small");
    error.className = "field-error";
    field.appendChild(error);
  }
  error.textContent = message;
}

function showValidationErrors(errors) {
  clearValidationErrors();
  Object.entries(errors).forEach(([id, message]) => {
    const control = document.querySelector(`#${id}`);
    control?.closest("details")?.setAttribute("open", "");
    setFieldError(id, message);
  });

  const firstInvalid = document.querySelector("#riskForm .input-invalid");
  firstInvalid?.focus({ preventScroll: true });
}

function clearCommoditySensitiveFields() {
  ["productDescription", "qualityGrade", "material", "modelBrand", "specification", "unitOfMeasure", "invoicePrice", "totalValue", "marketLow", "marketHigh", "marketSource", "marketSourceDate", "currency", "valuationBasis"].forEach((id) => {
    const element = document.querySelector(`#${id}`);
    if (element) element.value = "";
  });
  ["tbmlPriceValue", "tbmlGoodsHsMismatch"].forEach((id) => {
    const element = document.querySelector(`#${id}`);
    if (element) element.checked = false;
  });
}

function setUnitOptions(expectedUnits = []) {
  if (!unitInput) return;

  const currentValue = unitInput.value;
  const options = expectedUnits.length ? expectedUnits : allUnitOptions;
  unitInput.innerHTML = [
    '<option value="">Select unit</option>',
    ...options.map((unit) => `<option>${unit}</option>`)
  ].join("");
  unitInput.value = options.includes(currentValue) ? currentValue : "";
}

const countries = [
  "Afghanistan", "Albania", "Algeria", "Andorra", "Angola",
  "Antigua and Barbuda", "Argentina", "Armenia", "Australia", "Austria",
  "Azerbaijan", "Bahamas", "Bahrain", "Bangladesh", "Barbados",
  "Belarus", "Belgium", "Belize", "Benin", "Bhutan", "Bolivia",
  "Bosnia and Herzegovina", "Botswana", "Brazil", "Brunei", "Bulgaria",
  "Burkina Faso", "Burundi", "Cabo Verde", "Cambodia", "Cameroon",
  "Canada", "Central African Republic", "Chad", "Chile", "China",
  "Colombia", "Comoros", "Costa Rica", "Côte d'Ivoire", "Croatia",
  "Cuba", "Cyprus", "Czechia", "Democratic Republic of the Congo",
  "Denmark", "Djibouti", "Dominica", "Dominican Republic", "Ecuador",
  "Egypt", "El Salvador", "Equatorial Guinea", "Eritrea", "Estonia",
  "Eswatini", "Ethiopia", "Fiji", "Finland", "France", "Gabon",
  "Gambia", "Georgia", "Germany", "Ghana", "Greece", "Grenada",
  "Guatemala", "Guinea", "Guinea-Bissau", "Guyana", "Haiti", "Honduras",
  "Hungary", "Iceland", "India", "Indonesia", "Iran", "Iraq", "Ireland",
  "Israel", "Italy", "Jamaica", "Japan", "Jordan", "Kazakhstan", "Kenya",
  "Kiribati", "Kuwait", "Kyrgyzstan", "Laos", "Latvia", "Lebanon",
  "Lesotho", "Liberia", "Libya", "Liechtenstein", "Lithuania",
  "Luxembourg", "Madagascar", "Malawi", "Malaysia", "Maldives", "Mali",
  "Malta", "Marshall Islands", "Mauritania", "Mauritius", "Mexico",
  "Micronesia", "Moldova", "Monaco", "Mongolia", "Montenegro", "Morocco",
  "Mozambique", "Myanmar", "Namibia", "Nauru", "Nepal", "Netherlands",
  "New Zealand", "Nicaragua", "Niger", "Nigeria", "North Korea",
  "North Macedonia", "Norway", "Oman", "Pakistan", "Palau", "Panama",
  "Papua New Guinea", "Paraguay", "Peru", "Philippines", "Poland",
  "Portugal", "Qatar", "Republic of the Congo", "Romania", "Russia",
  "Rwanda", "Saint Kitts and Nevis", "Saint Lucia",
  "Saint Vincent and the Grenadines", "Samoa", "San Marino",
  "Sao Tome and Principe", "Saudi Arabia", "Senegal", "Serbia",
  "Seychelles", "Sierra Leone", "Singapore", "Slovakia", "Slovenia",
  "Solomon Islands", "Somalia", "South Africa", "South Korea", "South Sudan",
  "Spain", "Sri Lanka", "Sudan", "Suriname", "Sweden", "Switzerland",
  "Syria", "Tajikistan", "Tanzania", "Thailand", "Timor-Leste", "Togo",
  "Tonga", "Trinidad and Tobago", "Tunisia", "Türkiye", "Turkmenistan",
  "Tuvalu", "Uganda", "Ukraine", "United Arab Emirates", "United Kingdom",
  "United States", "Uruguay", "Uzbekistan", "Vanuatu", "Venezuela",
  "Vietnam", "Yemen", "Zambia", "Zimbabwe", "Holy See (Vatican City)",
  "State of Palestine"
];

function cleanCode(value) {
  return String(value || "").replace(/\s/g, "");
}

function populateCountries() {
  ["originCountry", "destinationCountry"].forEach((id) => {
    const select = document.querySelector(`#${id}`);
    if (!select) return;

    const defaultCountry = select.dataset.defaultCountry;
    select.innerHTML = '<option value="">Select country</option>';

    countries.forEach((country) => {
      const option = document.createElement("option");
      option.value = country;
      option.textContent = country;
      select.appendChild(option);
    });

    select.value = defaultCountry || "";
  });
}

async function loadHsCodes() {
  try {
    let response = await fetch("./hs-codes.json");

    if (!response.ok) {
      response = await fetch("./data/hs-codes.json");
    }

    if (!response.ok) {
      throw new Error("HS code file could not be loaded");
    }

    const data = await response.json();
    const items = Array.isArray(data.items) ? data.items : [];

    hsCodeIndex = new Map(
      items.map((item) => [cleanCode(item.hsCode), item])
    );

    hsCodesLoaded = true;
    if (hsCodeInput?.value) verifyHsCode();
  } catch (error) {
    hsCodesLoaded = false;
    console.warn("HS code dataset error:", error);
  }
}

function verifyHsCode() {
  if (!hsCodeInput || !hsCodeDescription) return false;

  const code = cleanCode(hsCodeInput.value);
  const previousVerifiedCode = hsCodeInput.dataset.verifiedCode || "";
  hsCodeInput.dataset.verified = "false";
  hsCodeInput.dataset.expectedUnits = "[]";
  commodityInput.value = "";
  commodityField.hidden = true;
  if (unitProfileNote) unitProfileNote.textContent = "Verify the HS Code to display the expected unit profile.";

  if (!code) {
    hsCodeDescription.textContent = "Required: enter a 6–10 digit HS Code. Exact tariff verification depends on the configured country reference.";
    hsCodeDescription.style.color = "";
    return false;
  }

  if (!/^\d{6,10}$/.test(code)) {
    hsCodeDescription.textContent = "HS Code must contain 6 to 10 digits.";
    hsCodeDescription.style.color = "#b42318";
    return false;
  }

  if (!hsCodesLoaded) {
    hsCodeDescription.textContent =
      "HS Code reference is still loading. Please try again.";
    hsCodeDescription.style.color = "#b42318";
    return false;
  }

  const item = hsCodeIndex.get(code);

  if (!item) {
    hsCodeDescription.textContent =
      "Code format accepted, but this code is not in the current public tariff reference. You may continue with an indicative review; exact tariff mapping is required for a decision-ready result.";
    hsCodeDescription.style.color = "#b42318";
    return false;
  }

  const tariffDescription = String(item.tariffDescription || `HS Code ${code}`).trim();
  const unitProfile = getExpectedUnitsForHsCode(code);
  if (previousVerifiedCode && previousVerifiedCode !== code) clearCommoditySensitiveFields();
  setUnitOptions(unitProfile.units);
  commodityInput.value = tariffDescription;
  commodityField.hidden = false;
  hsCodeInput.dataset.verified = "true";
  hsCodeInput.dataset.verifiedCode = code;
  hsCodeInput.dataset.expectedUnits = JSON.stringify(unitProfile.units);
  hsCodeDescription.textContent =
    `Verified — Chapter ${item.chapter}. Product / commodity populated from the tariff description.`;
  hsCodeDescription.style.color = "#167c62";
  if (unitProfileNote) {
    unitProfileNote.textContent = unitProfile.units.length
      ? `Expected unit profile: ${unitProfile.units.join(" or ")}. ${unitProfile.basis}`
      : unitProfile.basis;
    unitProfileNote.style.color = unitProfile.configured ? "#167c62" : "#b56a0c";
  }
  clearFieldError("unitOfMeasure");
  clearFieldError("hsCode");
  return true;
}

riskForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const input = collectInput();
  const validation = validateInput(input);

  if (validation.message) {
    showValidationErrors(validation.errors);
    formMessage.textContent = validation.message;
    return;
  }

  clearValidationErrors();
  formMessage.textContent = "";
  const result = calculateRisk(input);
  latestReport = renderReport(result, input);
  copyReportButton.disabled = false;
  if (printReportButton) printReportButton.disabled = false;
  downloadReportButton.disabled = false;
  if (emailReportButton) emailReportButton.disabled = false;
  document.querySelector("#reportPanel").scrollIntoView({ behavior: "smooth", block: "start" });
});

sampleButton.addEventListener("click", () => {
  hsCodeInput.dataset.verifiedCode = "";
  setSampleValues();
  verifyHsCode();
  clearValidationErrors();
  formMessage.textContent = "Sample case loaded. Press Run Risk Check.";
});

function resetReport() {
  const reportPanel = document.querySelector("#reportPanel");
  const emptyReport = document.querySelector("#emptyReport");
  const reportContent = document.querySelector("#reportContent");
  reportPanel.classList.add("is-empty");
  emptyReport.hidden = false;
  reportContent.hidden = true;
  copyReportButton.disabled = true;
  if (printReportButton) printReportButton.disabled = true;
  downloadReportButton.disabled = true;
  if (emailReportButton) emailReportButton.disabled = true;
  latestReport = "";
}

resetButton?.addEventListener("click", () => {
  riskForm.reset();
  hsCodeInput.dataset.verified = "false";
  hsCodeInput.dataset.verifiedCode = "";
  hsCodeInput.dataset.expectedUnits = "[]";
  commodityInput.value = "";
  commodityField.hidden = true;
  setUnitOptions();
  unitProfileNote.textContent = "Verify the HS Code to display the expected unit profile.";
  unitProfileNote.style.color = "";
  document.querySelectorAll("#riskForm input[type='checkbox']").forEach((checkbox) => {
    checkbox.checked = false;
  });
  document.querySelectorAll("#riskForm select").forEach((select) => {
    if (["originCountry", "destinationCountry"].includes(select.id)) select.value = "";
  });
  clearValidationErrors();
  formMessage.textContent = "New case started. Previous transaction inputs were cleared.";
  resetReport();
  hsCodeInput.focus();
});

copyReportButton.addEventListener("click", async () => {
  if (!latestReport) return;

  try {
    await navigator.clipboard.writeText(latestReport);
    copyReportButton.textContent = "Copied ✓";
    window.setTimeout(() => {
      copyReportButton.textContent = "Copy summary";
    }, 1800);
  } catch {
    copyReportButton.textContent = "Select report manually";
  }
});

downloadReportButton.addEventListener("click", () => {
  if (!latestReport) return;
  const blob = new Blob([UTF8_BOM, latestReport], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  const caseId = document.querySelector("#reportContent")?.dataset.caseId || "tradeguard-review";
  anchor.download = `${caseId}-report.txt`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
});

emailReportButton?.addEventListener("click", () => {
  if (!latestReport) return;
  const caseId = document.querySelector("#reportContent")?.dataset.caseId || "tradeguard-review";
  const subject = `TradeGuard TBML Review Report — ${caseId}`;
  const body = "The TradeGuard report is ready. Please attach the PDF created with Print / Save PDF before sending.\n\n" + latestReport;
  if (window.RegTechEmail?.open) {
    window.RegTechEmail.open(subject, body);
  } else {
    window.location.href = "mailto:?from=regtechnexusai%40gmail.com&subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(body);
  }
});

printReportButton?.addEventListener("click", () => {
  if (!latestReport) return;
  const reportPanel = document.querySelector("#reportPanel");
  const reportContent = document.querySelector("#reportContent");
  printSnapshot(reportContent, reportPanel?.parentElement, "print-report-mode");
});

window.addEventListener("afterprint", () => {
  document.body.classList.remove("print-report-mode");
});

pilotForm.addEventListener("submit", (event) => {
  event.preventDefault();

  const name = document.querySelector("#pilotName").value.trim();
  const organisation = document.querySelector("#pilotOrganisation").value.trim();
  const type = document.querySelector("#pilotType").value;

  const message = [
    "TradeGuard preliminary walkthrough request",
    `Name: ${name}`,
    `Organisation: ${organisation}`,
    `Organisation type: ${type}`,
    "I would like to request a preliminary TradeGuard walkthrough using an appropriate sample scenario."
  ].join("\n");

  const subject = `TradeGuard preliminary walkthrough request — ${organisation}`;
  pilotMessage.textContent = "A draft email is opening with To left blank. Enter the recipient, review it and press Send.";
  if (window.RegTechEmail?.open) {
    window.RegTechEmail.open(subject, message);
  } else {
    window.location.href = "mailto:?from=regtechnexusai%40gmail.com&subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(message);
  }
});

populateCountries();
loadHsCodes();
lookupHsCode?.addEventListener("click", verifyHsCode);
hsCodeInput?.addEventListener("input", () => {
  clearFieldError("hsCode");
  hsCodeInput.dataset.verified = "false";
  hsCodeInput.dataset.expectedUnits = "[]";
  commodityInput.value = "";
  commodityField.hidden = true;
  setUnitOptions();
  unitProfileNote.textContent = "Verify the HS Code to display the expected unit profile.";
  unitProfileNote.style.color = "";
  if (cleanCode(hsCodeInput.value).length >= 6) verifyHsCode();
});
hsCodeInput?.addEventListener("change", verifyHsCode);

riskForm.addEventListener("input", (event) => {
  if (event.target.id !== "hsCode") clearFieldError(event.target.id);
});

riskForm.addEventListener("change", (event) => {
  clearFieldError(event.target.id);
});

const yearElement = document.querySelector("#year");
if (yearElement) yearElement.textContent = new Date().getFullYear();
