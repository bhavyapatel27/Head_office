(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const el = Object.fromEntries(["customStartDate", "customEndDate", "productFilter", "productOptions", "searchButton", "resetButton", "rangeError", "dataNotice", "dataUpdated", "pageSize", "concessionTable", "concessionColumns", "concessionHead", "concessionRows", "entrySummary", "pagination", "downloadCsv"].map((id) => [id, $(id)]));
  const pad = (n) => String(n).padStart(2, "0");
  const isoDay = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  const formatMonth = (month) => new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1, 1).toLocaleDateString("en-GB", { month: "long", year: "numeric" });
  const escapeHtml = (text) => String(text).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const datasets = window.CascadeConcessionSnapshot || {};
  const updateDates = window.CascadeConcessionSnapshotUpdatedAt || {};
  const products = [...new Set(Object.values(datasets).flatMap((list) => list.map(([product]) => product)))].sort((a, b) => a.localeCompare(b));
  let filtered = [], months = [], page = 1, pageSize = 10;
  let suggestionIndex = -1;

  function closeSuggestions() {
    el.productOptions.hidden = true;
    el.productFilter.setAttribute("aria-expanded", "false");
    el.productFilter.removeAttribute("aria-activedescendant");
    suggestionIndex = -1;
  }
  function showSuggestions() {
    const query = el.productFilter.value.trim().toLocaleLowerCase();
    const matches = query ? products.filter((product) => product.toLocaleLowerCase().includes(query)).slice(0, 30) : [];
    el.productOptions.innerHTML = matches.map((product, index) => `<button type="button" class="product-suggestion" role="option" id="product-suggestion-${index}" aria-selected="false">${escapeHtml(product)}</button>`).join("");
    suggestionIndex = -1;
    el.productOptions.hidden = !matches.length;
    el.productFilter.setAttribute("aria-expanded", String(!!matches.length));
    el.productFilter.removeAttribute("aria-activedescendant");
  }
  function selectSuggestion(option) {
    el.productFilter.value = option.textContent;
    closeSuggestions();
    el.productFilter.focus();
  }

  function defaultDates() {
    const now = new Date();
    return { start: isoDay(new Date(now.getFullYear(), now.getMonth() - 2, 1)), end: isoDay(new Date(now.getFullYear(), now.getMonth() + 1, 0)) };
  }
  function availableDateBounds() {
    const now = new Date();
    return { start: isoDay(new Date(now.getFullYear(), now.getMonth() - 5, 1)), end: isoDay(new Date(now.getFullYear(), now.getMonth() + 1, 0)) };
  }
  function monthsInRange(start, end) {
    const [sy, sm] = start.slice(0, 7).split("-").map(Number);
    const [ey, em] = end.slice(0, 7).split("-").map(Number);
    const result = [];
    for (let n = ey * 12 + em - 1, first = sy * 12 + sm - 1; n >= first; n--) result.push(`${Math.floor(n / 12)}-${pad(n % 12 + 1)}`);
    return result;
  }
  function renderUpdateDate() {
    const currentMonth = isoDay(new Date()).slice(0, 7), updatedAt = updateDates[currentMonth];
    if (updatedAt && Array.isArray(datasets[currentMonth]) && datasets[currentMonth].length) {
      const [year, month, day] = updatedAt.split("-").map(Number);
      const date = new Date(year, month - 1, day).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
      el.dataUpdated.textContent = `Last concession price update: ${date}`;
    } else {
      el.dataUpdated.textContent = "Last concession price update: unavailable.";
    }
  }
  function render() {
    const count = Math.max(1, Math.ceil(filtered.length / pageSize));
    page = Math.min(page, count);
    const start = (page - 1) * pageSize;
    const visible = filtered.slice(start, start + pageSize);
    const visibleMonths = months;
    const minWidth = 380 + visibleMonths.length * 150;
    el.concessionTable.style.minWidth = `${Math.max(800, minWidth)}px`;
    el.concessionColumns.innerHTML = `<col style="width:380px">${visibleMonths.map(() => '<col style="width:150px">').join("")}`;
    el.concessionHead.innerHTML = `<tr><th scope="col" rowspan="2" class="product-heading">Product Description</th><th scope="colgroup" colspan="${visibleMonths.length}" class="price-heading">Concession Price<span class="concession-indicator" title="Concession price" aria-label="Concession price" tabindex="0">C</span></th></tr><tr>${visibleMonths.map((month) => `<th scope="col" class="month-heading">${escapeHtml(formatMonth(month))}</th>`).join("")}</tr>`;
    el.concessionRows.innerHTML = visible.length ? visible.map((row) => `<tr><td class="product-cell">${escapeHtml(row.product)}</td>${visibleMonths.map((month) => {
      const price = row.prices[month];
      const conflict = price === null;
      return `<td class="price-cell"${conflict ? ' title="Published prices conflict; confirmation required" aria-label="Price unconfirmed"' : ""}>${typeof price === "number" ? `£${price.toFixed(2)}` : ""}</td>`;
    }).join("")}</tr>`).join("") : `<tr><td colspan="${visibleMonths.length + 1}" class="empty-result">No concession prices found for the selected filters.</td></tr>`;
    el.entrySummary.textContent = `Showing ${filtered.length ? start + 1 : 0} to ${Math.min(start + pageSize, filtered.length)} of ${filtered.length} entries`;
    const pageNumbers = new Set([1, count]);
    if (count <= 7) for (let n = 1; n <= count; n++) pageNumbers.add(n);
    else if (page <= 4) for (let n = 1; n <= 5; n++) pageNumbers.add(n);
    else if (page >= count - 3) for (let n = count - 4; n <= count; n++) pageNumbers.add(n);
    else for (let n = page - 1; n <= page + 1; n++) pageNumbers.add(n);
    const numbers = [...pageNumbers].sort((a, b) => a - b);
    const buttons = numbers.map((n, index) => `${index && n - numbers[index - 1] > 1 ? '<span class="pagination-ellipsis" aria-hidden="true">…</span>' : ""}<button type="button" data-page="${n}" ${n === page ? 'class="active" aria-current="page"' : ""} aria-label="Page ${n}">${n}</button>`).join("");
    el.pagination.innerHTML = `<button type="button" data-page="${page - 1}" ${page === 1 ? "disabled" : ""} aria-label="Previous page">‹</button>${buttons}<button type="button" data-page="${page + 1}" ${page === count ? "disabled" : ""} aria-label="Next page">›</button>`;
  }
  function applyFilters(showErrors = true) {
    const start = el.customStartDate.value, end = el.customEndDate.value;
    let error = "";
    if (!start || !end) error = "Please select both a start date and an end date.";
    else if (start > end) error = "The start date must be before or the same as the end date.";
    else if (start < availableDateBounds().start) error = "Data is available for the last six months only. Please select a more recent start date.";
    else if (end > availableDateBounds().end) error = "Please select a date within the current month or earlier.";
    else if (monthsInRange(start, end).length !== 3) error = "Please select a date range covering exactly three consecutive months.";
    if (error) { if (showErrors) { el.rangeError.textContent = error; el.rangeError.hidden = false; } return false; }
    el.rangeError.hidden = true;
    months = monthsInRange(start, end);
    renderUpdateDate();
    const selected = el.productFilter.value.trim().toLocaleLowerCase(), byProduct = new Map();
    for (const month of months) {
      for (const [product, price] of datasets[month] || []) {
        if (selected && !product.toLocaleLowerCase().includes(selected)) continue;
        if (!byProduct.has(product)) byProduct.set(product, { product, prices: {} });
        byProduct.get(product).prices[month] = price;
      }
    }
    const newestMonthIndex = (row) => months.findIndex((month) => Object.prototype.hasOwnProperty.call(row.prices, month));
    filtered = [...byProduct.values()].sort((a, b) => newestMonthIndex(a) - newestMonthIndex(b) || a.product.localeCompare(b.product));
    const missing = months.filter((month) => !Array.isArray(datasets[month]) || datasets[month].length === 0);
    const currentMonth = isoDay(new Date()).slice(0, 7);
    const notices = [];
    if (missing.includes(currentMonth)) notices.push(`Concession prices for ${formatMonth(currentMonth)} are not available yet. Please choose a different date range or check again later.`);
    const otherMissing = missing.filter((month) => month !== currentMonth);
    if (otherMissing.length) notices.push(`No concession data is available for ${otherMissing.map(formatMonth).join(", ")}.`);
    el.dataNotice.textContent = notices.join(" "); el.dataNotice.hidden = !notices.length;
    el.dataNotice.classList.toggle("current-month-unavailable", missing.includes(currentMonth));
    page = 1; render(); return true;
  }
  function resetFilters() {
    const dates = defaultDates(), bounds = availableDateBounds();
    [el.customStartDate, el.customEndDate].forEach((input) => { input.min = bounds.start; input.max = bounds.end; });
    el.customStartDate.value = dates.start; el.customEndDate.value = dates.end; el.productFilter.value = ""; closeSuggestions(); applyFilters();
  }
  el.searchButton.addEventListener("click", () => { closeSuggestions(); applyFilters(); });
  el.productFilter.addEventListener("input", showSuggestions);
  el.productFilter.addEventListener("focus", () => { if (el.productFilter.value.trim()) showSuggestions(); });
  el.productOptions.addEventListener("mousedown", (event) => event.preventDefault());
  el.productOptions.addEventListener("click", (event) => { const option = event.target.closest(".product-suggestion"); if (option) selectSuggestion(option); });
  document.addEventListener("click", (event) => { if (!event.target.closest(".product-field")) closeSuggestions(); });
  el.productFilter.addEventListener("blur", () => setTimeout(() => { if (!document.activeElement.closest(".product-field")) closeSuggestions(); }, 0));
  el.productFilter.addEventListener("keydown", (event) => {
    const options = [...el.productOptions.querySelectorAll(".product-suggestion")];
    if ((event.key === "ArrowDown" || event.key === "ArrowUp") && options.length && !el.productOptions.hidden) {
      event.preventDefault();
      suggestionIndex = event.key === "ArrowDown" ? Math.min(suggestionIndex + 1, options.length - 1) : Math.max(suggestionIndex - 1, 0);
      options.forEach((option, index) => option.setAttribute("aria-selected", String(index === suggestionIndex)));
      el.productFilter.setAttribute("aria-activedescendant", options[suggestionIndex].id);
      options[suggestionIndex].scrollIntoView({ block: "nearest" });
    } else if (event.key === "Escape") {
      closeSuggestions();
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (!el.productOptions.hidden && suggestionIndex >= 0) selectSuggestion(options[suggestionIndex]);
      else { closeSuggestions(); applyFilters(); }
    }
  });
  [el.customStartDate, el.customEndDate].forEach((input) => input.addEventListener("change", () => applyFilters(false)));
  el.resetButton.addEventListener("click", resetFilters);
  el.pageSize.addEventListener("change", () => { pageSize = Number(el.pageSize.value); page = 1; render(); });
  el.pagination.addEventListener("click", (event) => { const button = event.target.closest("[data-page]"); if (!button || button.disabled) return; page = Number(button.dataset.page); render(); });
  el.downloadCsv.addEventListener("click", () => {
    const csvCell = (value) => { let text = String(value); if (/^[=+@\-\t\r]/.test(text)) text = "'" + text; return `"${text.replace(/"/g, '""')}"`; };
    const lines = [["Product Description", ...months.map((month) => `Concession Price - ${formatMonth(month)} (GBP)`)], ...filtered.map((row) => [row.product, ...months.map((month) => typeof row.prices[month] === "number" ? row.prices[month].toFixed(2) : "")])];
    const blob = new Blob(["\ufeff" + lines.map((line) => line.map(csvCell).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob), link = document.createElement("a"); link.href = url; link.download = "price-concession-report.csv"; document.body.appendChild(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  resetFilters();
})();
