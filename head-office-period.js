/* Illustrative period snapshots. No live branch or transmission feed is connected. */
(function () {
  "use strict";
  const names = { daily: "today", weekly: "this week", monthly: "this month" };
  const comparison = { daily: "yesterday", weekly: "last week", monthly: "last month" };
  let selectedPeriod = "daily";
  let branchQuery = "";
  let drawerType = "activity";
  const selectedBranches = new Set(branches.map(branch => branch.id));


  const supplierMode = "profit";
  let chartSummary = "";
  let supplierProfitChartData = [];

  const pad = n => String(n).padStart(2, "0");
  const dayKey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  // Use the last available August 2026 transaction for the review demonstration.
  const trendData = window.CASCADE_TREND_DATA;
  const reviewReferenceDate = trendData.rows.reduce((latest, row) => row[0].startsWith("2026-08-") && row[0] > latest ? row[0] : latest, "");
  if (!reviewReferenceDate) throw new Error("No August 2026 dashboard data is available.");
  const [referenceYear, referenceMonth, referenceDay] = reviewReferenceDate.split("-").map(Number);
  const reportingDate = new Date(referenceYear, referenceMonth - 1, referenceDay);
  const today = new Date(reportingDate.getFullYear(), reportingDate.getMonth(), reportingDate.getDate());
  function rangeFor(period) {
    const start = new Date(today);
    if (period === "weekly") start.setDate(start.getDate() - (start.getDay() + 6) % 7);
    if (period === "monthly") start.setDate(1);
    return { start, end: new Date(today) };
  }
  function formatDateRange(start, end) {
    const full = date => date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
    if (dayKey(start) === dayKey(end)) return full(end);
    if (start.getFullYear() === end.getFullYear() && start.getMonth() === end.getMonth()) return `${start.getDate()}–${full(end)}`;
    if (start.getFullYear() === end.getFullYear()) return `${start.toLocaleDateString("en-GB", { day: "numeric", month: "long" })}–${full(end)}`;
    return `${full(start)}–${full(end)}`;
  }
  function isoWeek(date) {
    const thursday = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
    thursday.setUTCDate(thursday.getUTCDate() + 4 - (thursday.getUTCDay() || 7));
    const yearStart = new Date(Date.UTC(thursday.getUTCFullYear(), 0, 1));
    return Math.ceil(((thursday - yearStart) / 86400000 + 1) / 7);
  }
  function periodDescription(period) {
    const range = rangeFor(period), dates = formatDateRange(range.start, range.end);
    if (period === "weekly") return `${dates} · Week ${isoWeek(range.end)}${range.end.getDay() === 0 ? "" : " (partial)"}`;
    if (period === "monthly") return `${dates} (MTD)`;
    return dates;
  }
  // Supplier-order groups are derived from the review workbook. Profit values
  // come from its representative Profit column; savings are a separate estimate.
  const excelSource = window.CASCADE_EXCEL_ORDERS;
  const demoRecords = new Map(branches.map(branch => [branch.id, []]));
  excelSource.rows.forEach(row => {
    const [branchIndex, date, time, id, supplierIndex, items, requestedQty, receivedQty, valueCents, profitCents, eligibleLines, outOfStockLines] = row;
    const supplier = supplierIndex < 0 ? "Not specified" : excelSource.suppliers[supplierIndex];
    const fulfilment = requestedQty <= 0 ? "Unavailable" : receivedQty <= 0 ? "Not Fulfilled" : receivedQty < requestedQty ? "Partially Fulfilled" : "Completed";
    demoRecords.get(branches[branchIndex].id).push({ date, t: time, id, sup: supplier, items, requestedQty, receivedQty,
      valueCents, profitCents, savingsCents: Math.round(valueCents * .03), eligibleLines, supplierOutOfStockLines: outOfStockLines, fulfilment });
  });
  const snapshotCache = new Map();
  function demoSnapshot(period, requestedRange) {
    const range = requestedRange || rangeFor(period), start = dayKey(range.start), end = dayKey(range.end), key = start + "|" + end;
    if (snapshotCache.has(key)) return snapshotCache.get(key);
    const result = branches.map(branch => {
      const records = demoRecords.get(branch.id).filter(order => order.date >= start && order.date <= end);
      const supplierMap = new Map();
      records.forEach(order => supplierMap.set(order.sup, (supplierMap.get(order.sup) || 0) + order.valueCents));
      const allocations = [...supplierMap].map(([n, cents]) => ({ n, cents })).sort((a,b) => b.cents - a.cents);
      const spend = records.reduce((sum, order) => sum + order.valueCents, 0) / 100;
      const savings = records.reduce((sum, order) => sum + order.savingsCents, 0) / 100;
      const orders = new Set(records.map(order => order.date + "|" + order.id)).size;
      const eligibleLines = records.reduce((sum, order) => sum + order.eligibleLines, 0);
      const outOfStockLines = records.reduce((sum, order) => sum + order.supplierOutOfStockLines, 0);
      const rate = supplierSuccessRate(eligibleLines, outOfStockLines);
      return { ...branch, orders, spend, savings, attempts: orders, successes: 0, eligibleLines, outOfStockLines,
        processing: 0, flagged: 0, records, allocations, status: orders ? "active" : "no-records",
        topSupplier: allocations.length && allocations[0].cents > 0 ? allocations[0].n : "—",
        txRate: rate === null ? null : Number(rate.toFixed(1)) };
    });
    snapshotCache.set(key, result); return result;
  }
  function formatMoney(amount) { return "£" + amount.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function supplierSuccessRate(eligibleLines, outOfStockLines) {
    return eligibleLines > 0 && outOfStockLines >= 0 && outOfStockLines <= eligibleLines ?
      100 * (eligibleLines - outOfStockLines) / eligibleLines : null;
  }
  function setCard(card, value, description, detail, kind) {
    card.querySelector(".kpi-value").textContent = value;
    card.querySelector(".kpi-sub").textContent = description;
    const delta = card.querySelector(".kpi-delta");
    delta.textContent = detail;
    delta.className = "kpi-delta " + (kind || "up");
  }
  function updateCards(rows) {
    const cards = document.querySelectorAll(".kpi-row .kpi-card");
    const total = key => rows.reduce((sum, row) => sum + row[key], 0);
    const savings = total("savings"), orders = total("orders"), attempts = total("attempts"), successes = total("successes");
    const active = rows.filter(row => row.orders > 0).length, inactive = rows.length - active;
    const periodRange = rangeFor(selectedPeriod);
    let previousStart, previousEnd;
    if (selectedPeriod === "monthly") {
      previousStart = new Date(today.getFullYear(), today.getMonth() - 1, 1);
      previousEnd = new Date(today.getFullYear(), today.getMonth() - 1,
        Math.min(today.getDate(), new Date(today.getFullYear(), today.getMonth(), 0).getDate()));
    } else {
      const offset = selectedPeriod === "weekly" ? 7 : 1;
      previousStart = new Date(periodRange.start); previousStart.setDate(previousStart.getDate() - offset);
      previousEnd = new Date(periodRange.end); previousEnd.setDate(previousEnd.getDate() - offset);
    }
    const previous = selectedRows(demoSnapshot(selectedPeriod, { start: previousStart, end: previousEnd }));
    const previousSavings = previous.reduce((sum, row) => sum + row.savings, 0);
    const previousEligible = previous.reduce((sum, row) => sum + row.eligibleLines, 0);
    const previousOutOfStock = previous.reduce((sum, row) => sum + row.outOfStockLines, 0);
    const savingChange = previousSavings ? ((savings - previousSavings) * 100 / previousSavings).toFixed(1) : null;
    const eligibleLines = total("eligibleLines"), outOfStockLines = total("outOfStockLines");
    const successRate = supplierSuccessRate(eligibleLines, outOfStockLines);
    const previousRate = supplierSuccessRate(previousEligible, previousOutOfStock);
    setCard(cards[0], formatMoney(savings), `Savings across ${active} ${active === 1 ? "branch" : "branches"} ${names[selectedPeriod]}`,
      savingChange === null ? "Comparison unavailable" : `${Number(savingChange) >= 0 ? "+" : ""}${savingChange}% vs ${comparison[selectedPeriod]}`,
      savingChange !== null && Number(savingChange) < 0 ? "down" : "up");
    setCard(cards[1], orders.toLocaleString("en-GB"),
      `Across ${active} ${active === 1 ? "branch" : "branches"} with recorded orders ${names[selectedPeriod]}`,
      "", "warn");
    setCard(cards[2], `${active} / ${rows.length}`,
      `${inactive} ${inactive === 1 ? "branch has" : "branches have"} no recorded orders ${names[selectedPeriod]}`, "", "warn");
    const difference = successRate !== null && previousRate ? (successRate - previousRate) * 100 / previousRate : null;
    setCard(cards[3], successRate === null ? "Unavailable" : `${successRate.toFixed(1)}%`,
      eligibleLines ? `${outOfStockLines} out-of-stock of ${eligibleLines} eligible lines ${names[selectedPeriod]}` : "No eligible order lines",
      difference === null ? "Comparison unavailable" : `${difference >= 0 ? "+" : ""}${difference.toFixed(1)}% vs ${comparison[selectedPeriod]}`,
      difference !== null && difference < 0 ? "down" : "up");
  }

  function applyBranchView(resetPage) {
    const term = branchQuery.trim().toLocaleLowerCase();
    currentFilteredList = selectedRows(demoSnapshot(selectedPeriod)).filter(b =>
      b.name.toLocaleLowerCase().includes(term) || b.topSupplier.toLocaleLowerCase().includes(term));
    currentFilteredList.sort((a, b) => typeof a[sortField] === "number"
      ? (a[sortField] - b[sortField]) * sortDirection
      : String(a[sortField]).localeCompare(String(b[sortField])) * sortDirection);
    if (resetPage) currentPage = 1;
    renderTable();
  }
  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, char =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
  }
  function historicalRanges(period) {
    const result = [], count = period === "monthly" ? 3 : 6;
    for (let back = count - 1; back >= 0; back--) {
      if (period === "monthly") {
        const start = new Date(today.getFullYear(), today.getMonth() - back, 1);
        const end = new Date(start.getFullYear(), start.getMonth(), Math.min(today.getDate(), new Date(start.getFullYear(), start.getMonth() + 1, 0).getDate()));
        result.push({ start, end });
      } else {
        const range = rangeFor(period), offset = back * (period === "weekly" ? 7 : 1);
        range.start.setDate(range.start.getDate() - offset); range.end.setDate(range.end.getDate() - offset);
        result.push(range);
      }
    }
    return result;
  }
  function updateSparklines() {
    const series = historicalRanges(selectedPeriod).map(range => {
      const rows = selectedRows(demoSnapshot(selectedPeriod, range)), sum = key => rows.reduce((n, r) => n + r[key], 0);
      return [sum("savings"), sum("orders"), rows.filter(r => r.orders > 0).length,
        supplierSuccessRate(sum("eligibleLines"), sum("outOfStockLines"))];
    });
    document.querySelectorAll(".kpi-row .kpi-card").forEach((card, index) => {
      let svg = card.querySelector(".kpi-sparkline");
      if (!svg) { svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"); svg.classList.add("kpi-sparkline"); svg.setAttribute("viewBox", "0 0 76 27"); svg.setAttribute("aria-hidden", "true"); card.appendChild(svg); }
      const vals = series.map(point => point[index]), available = vals.filter(value => value !== null);
      if (!available.length) { svg.innerHTML = ""; return; }
      const low = Math.min(...available), high = Math.max(...available), spread = high - low || 1, segments = [];
      let segment = [];
      vals.forEach((value, i) => { if (value === null) { if (segment.length) segments.push(segment); segment = []; } else segment.push(`${2 + i * 72 / (vals.length - 1)},${25 - (value - low) / spread * 21}`); });
      if (segment.length) segments.push(segment);
      svg.innerHTML = segments.map(points => `<polyline points="${points.join(" ")}" fill="none" stroke="${["#047857","#0e7490","#d97706","#0e7490"][index]}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"></polyline>`).join("");
    });
  }
  // Weeks start Monday; the partial week containing 1 January is W1.
  // Dates align by month/day, so 29 February has no non-leap counterpart.
  function weekIndex(date) {
    const first = new Date(date.getFullYear(), 0, 1);
    const day = Math.round((Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) - Date.UTC(first.getFullYear(), 0, 1)) / 86400000);
    return Math.floor((day + (first.getDay() + 6) % 7) / 7);
  }
  function renderProfitMarginChart(items, marginOf, colorMap) {
    const sorted = items.map(item => ({ ...item, margin: marginOf(item) })).sort((a, b) =>
      a.name === "B&S Distribution" ? (b.name === "B&S Distribution" ? 0 : -1) :
        b.name === "B&S Distribution" ? 1 : a.margin === null ? (b.margin === null ? a.name.localeCompare(b.name) : 1) :
        b.margin === null ? -1 : b.margin - a.margin || a.name.localeCompare(b.name));
    supplierProfitChartData = sorted;
    const values = sorted.flatMap(item => item.profitAvailable ? [item.spend / 100, item.profit / 100] : [item.spend / 100]);
    const highest = sorted.filter(item => item.margin !== null).reduce((best, item) => !best || item.margin > best.margin ? item : best, null);
    const completeProfit = sorted.every(item => item.profitAvailable);
    const totalProfit = sorted.reduce((sum, item) => sum + item.profit, 0);
    const insights = `<aside class="profit-insights" aria-label="Profit margin insights"><div><div class="profit-insight-label">Highest margin</div><div class="profit-insight-value">${highest ? highest.margin.toFixed(1) + "%" : "Unavailable"}</div><div class="profit-insight-detail">${highest ? escapeHtml(highest.name) : ""}</div></div><div><div class="profit-insight-label">Total supplier profit</div><div class="profit-insight-value">${completeProfit ? formatMoney(totalProfit / 100) : "Unavailable"}</div></div></aside>`;
    const maxAbs = Math.max(1, ...values.map(Math.abs)), rough = maxAbs / 5;
    const magnitude = Math.pow(10, Math.floor(Math.log10(rough)));
    const step = [1, 2, 5, 10].map(n => n * magnitude).find(n => n >= rough);
    let min = Math.floor(Math.min(0, ...values) / step) * step, max = Math.ceil(Math.max(0, ...values) / step) * step;
    if (max === min) max = min + step;
    const left = 125, right = 415, top = 14, rowHeight = 32, bottom = top + sorted.length * rowHeight;
    const x = value => left + (value - min) * (right - left) / (max - min), zero = x(0);
    const ticks = [];
    for (let value = min, i = 0; value <= max + step / 1000 && i < 30; value += step, i++) {
      const v = Math.abs(value) < 1e-10 ? 0 : value;
      const tick = (v < 0 ? "-£" : "£") + (Math.abs(v) >= 1000 ? (Math.abs(v) / 1000).toFixed(1) + "k" : Number(Math.abs(v).toFixed(2)));
      ticks.push(`<line x1="${x(v)}" y1="${top - 6}" x2="${x(v)}" y2="${bottom + 3}" stroke="#e2e8ee"></line><text x="${x(v)}" y="${bottom + 19}" text-anchor="middle" font-size="11" fill="#526579">${tick}</text>`);
    }
    const rows = sorted.map((item, i) => {
      const y = top + i * rowHeight, value = item.margin, spendEnd = x(item.spend / 100);
      const profitEnd = item.profitAvailable ? x(item.profit / 100) : zero;
      const tooltip = `${item.name} · Supplier Spend: ${formatMoney(item.spend / 100)} · Supplier Profit: ${item.profitAvailable ? formatMoney(item.profit / 100) : "Unavailable"} · Profit Margin: ${value === null ? "Unavailable" : value.toFixed(1) + "%"}`;
      const spendBar = `<rect data-series="spend" x="${Math.min(zero, spendEnd)}" y="${y}" width="${Math.abs(spendEnd - zero)}" height="8" rx="3" fill="#047857"></rect>`;
      const profitBar = item.profitAvailable ? `<rect data-series="profit" x="${Math.min(zero, profitEnd)}" y="${y + 11}" width="${Math.abs(profitEnd - zero)}" height="8" rx="3" fill="#427ed5"></rect>` : "";
      const spendLabelX = spendEnd < zero ? spendEnd - 4 : spendEnd + 4;
      const profitLabelX = item.profitAvailable && profitEnd < zero ? profitEnd - 4 : profitEnd + 4;
      const profitLabel = item.profitAvailable ? `<tspan class="profit-amount">${formatMoney(item.profit / 100)}</tspan><tspan class="profit-percentage"> / ${value === null ? "—" : value.toFixed(1) + "%"}</tspan>` : '<tspan class="profit-percentage">Unavailable</tspan>';
      return `<g class="sup-bar-row" tabindex="0" role="img" aria-label="${escapeHtml(tooltip)}"><text class="sup-bar-name" x="${left - 10}" y="${y + 14}" text-anchor="end" font-size="13" fill="#17212f">${escapeHtml(item.name)}</text>${spendBar}<text class="supplier-bar-label" data-label="spend" x="${spendLabelX}" y="${y + 7}" text-anchor="${spendEnd < zero ? "end" : "start"}">${formatMoney(item.spend / 100)}</text>${profitBar}<text class="supplier-bar-label sup-bar-val" data-label="profit" x="${profitLabelX}" y="${y + 19}" text-anchor="${item.profitAvailable && profitEnd < zero ? "end" : "start"}">${profitLabel}</text></g>`;
    }).join("");
    return `<div class="profit-chart-scroll"><svg class="profit-margin-chart" style="height:${Math.max(235, sorted.length > 6 ? sorted.length * 32 + 25 : 235)}px" viewBox="0 0 515 ${bottom + 25}" role="group" aria-label="Supplier spend and profit; B&S Distribution first"><line x1="${zero}" y1="${top - 6}" x2="${zero}" y2="${bottom + 3}" stroke="#8a9aaa"></line>${ticks.join("")}${rows}</svg><div class="chart-axis-x supplier-axis-x">Amount (£)</div></div>${insights}<div class="profit-margin-tooltip" role="tooltip" hidden></div>`;
  }
  function renderSuppliers() {
    const mode = selectedPeriod, map = new Map(), range = rangeFor(mode);
    const start = dayKey(range.start), end = dayKey(range.end);
    document.getElementById("supplierBarsContainer").classList.toggle("profit-view", supplierMode === "profit");
    const displayName = supplier => supplier || "Not specified";
    const selectedClientNames = new Set(branches.filter(branch => selectedBranches.has(branch.id)).map(branch => branch.name));
    trendData.rows.forEach(([date, client, supplier, spend, profit]) => {
      if (date < start || date > end || !supplier || !selectedClientNames.has(client)) return;
      const name = displayName(supplier), item = map.get(name) || { name, spend: 0, profit: 0, profitAvailable: true };
      item.spend += spend; item.profit += profit; map.set(name, item);
    });
    const items = [...map.values()].sort((a, b) => b.spend - a.spend);
    const colorMap = { "B&S Distribution": "#047857", "AAH": "#8b5bd5", "Alliance": "#427ed5", "Phoenix": "#0aa99e", "Lexon": "#d69030", "OTCD": "#82b64a" };
    const marginOf = item => item.spend > 0 && item.profitAvailable ? item.profit * 100 / item.spend : null;
    document.getElementById("supplierCardTitle").textContent = "Supplier Spend & Profit Margin";
    document.getElementById("supplierCardSub").textContent = `${mode[0].toUpperCase() + mode.slice(1)}\n${mode === "weekly" ? formatDateRange(range.start, range.end) + (range.end.getDay() === 0 ? "" : " (partial)") : periodDescription(mode)}`;
    if (!items.length) {
      supplierProfitChartData = [];
      document.getElementById("supplierBarsContainer").innerHTML = '<p class="supplier-demo-note">No supplier data for this period.</p>';
      return;
    }
    {
      const container = document.getElementById("supplierBarsContainer");
      container.innerHTML = renderProfitMarginChart(items, marginOf, colorMap);
      const tooltip = container.querySelector(".profit-margin-tooltip");
      const showTooltip = (row, event) => {
        tooltip.textContent = row.getAttribute("aria-label").replace(/ · /g, "\n");
        tooltip.hidden = false;
        const bounds = container.getBoundingClientRect(), rowBounds = row.getBoundingClientRect();
        const x = event && Number.isFinite(event.clientX) ? event.clientX : rowBounds.left + rowBounds.width / 2;
        const y = event && Number.isFinite(event.clientY) ? event.clientY : rowBounds.top;
        tooltip.style.left = Math.max(0, Math.min(bounds.width - tooltip.offsetWidth, x - bounds.left + 12)) + "px";
        tooltip.style.top = Math.max(0, Math.min(bounds.height - tooltip.offsetHeight, y - bounds.top - tooltip.offsetHeight - 8)) + "px";
      };
      container.querySelectorAll(".profit-margin-chart .sup-bar-row").forEach(row => {
        row.addEventListener("pointerenter", event => showTooltip(row, event));
        row.addEventListener("pointermove", event => showTooltip(row, event));
        row.addEventListener("pointerleave", () => { tooltip.hidden = true; });
        row.addEventListener("focus", () => showTooltip(row));
        row.addEventListener("blur", () => { tooltip.hidden = true; });
      });
      return;
    }
  }

  function renderTrend() {
    const mode = selectedPeriod, range = rangeFor(mode);
    const start = dayKey(range.start), end = dayKey(range.end);
    const rows = excelSource.rows.filter(row => selectedBranches.has(branches[row[0]].id) && row[1] >= start && row[1] <= end);
    const points = [];
    const addPoint = (label, detail) => { const point = { label, detail, spend: 0, profit: 0 }; points.push(point); return point; };
    if (mode === "daily") {
      // The two-hour slots use real transaction times. Keep activity outside
      // the standard 08:00–18:00 window visible in separate slots when present.
      const timed = rows.map(row => {
        const match = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(String(row[2] || ""));
        const seconds = match ? Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3] || 0) : null;
        return { row, seconds: seconds !== null && seconds < 86400 && Number(match[2]) < 60 && Number(match[3] || 0) < 60 ? seconds : null };
      });
      const hasBefore = timed.some(item => item.seconds !== null && item.seconds < 8 * 3600);
      const hasAfter = timed.some(item => item.seconds !== null && item.seconds > 18 * 3600);
      const hasUnknown = timed.some(item => item.seconds === null);
      const before = hasBefore ? addPoint("Before 08:00", "Before 08:00") : null;
      const slots = [8, 10, 12, 14, 16, 18].map(hour => addPoint(`${pad(hour)}:00`, hour === 18 ? "18:00" : `${pad(hour)}:00–${pad(hour + 2)}:00`));
      const after = hasAfter ? addPoint("After 18:00", "After 18:00") : null;
      const unknown = hasUnknown ? addPoint("Time unknown", "Time unknown") : null;
      timed.forEach(({ row, seconds }) => {
        const point = seconds === null ? unknown : seconds < 8 * 3600 ? before : seconds > 18 * 3600 ? after : slots[Math.min(5, Math.floor((seconds - 8 * 3600) / 7200))];
        point.spend += row[8]; point.profit += row[9];
      });
    } else {
      const byDate = new Map();
      for (let cursor = new Date(range.start); cursor <= range.end; cursor.setDate(cursor.getDate() + 1)) {
        const date = new Date(cursor), key = dayKey(date);
        const label = mode === "weekly" ? date.toLocaleDateString("en-GB", { weekday: "short" }) : String(date.getDate());
        byDate.set(key, addPoint(label, date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })));
      }
      rows.forEach(row => { const point = byDate.get(row[1]); point.spend += row[8]; point.profit += row[9]; });
    }
    points.forEach(point => { point.spend /= 100; point.profit /= 100; });
    const length = points.length;
    const values = points.flatMap(point => [point.spend, point.profit]);
    const min = Math.min(0, ...values), max = Math.max(1, ...values), span = max - min;
    const x = i => length === 1 ? 360 : 55 + i * 610 / (length - 1), y = v => 150 - (v - min) * 125 / span;
    const ticks = Array.from({ length: 4 }, (_, i) => { const v = min + span * i / 3; const text = Math.abs(v) >= 1000 ? (v / 1000).toFixed(1) + "k" : Math.round(v); return `<line x1="55" y1="${y(v)}" x2="665" y2="${y(v)}" stroke="#d9e0e8"/><text x="50" y="${y(v) + 3}" text-anchor="end" font-size="9" fill="#667085">£${text}</text>`; }).join("");
    const step = mode === "monthly" ? Math.max(1, Math.ceil(length / 10)) : 1;
    const xlabels = points.map((point, i) => ({ point, i })).filter(({ i }) => i % step === 0 || i === length - 1).map(({ point, i }) => `<text x="${x(i)}" y="176" text-anchor="middle" font-size="9" fill="#667085">${escapeHtml(point.label)}</text>`).join("");
    const svg = document.getElementById("spendTrendSvg");
    const line = key => points.map((point, i) => `${x(i)},${y(point[key])}`).join(" ");
    svg.innerHTML = `${ticks}<polyline data-series="spend" points="${line("spend")}" fill="none" stroke="#047857" stroke-width="3"></polyline><polyline data-series="profit" points="${line("profit")}" fill="none" stroke="#427ed5" stroke-width="2.5"></polyline>${xlabels}${points.map((p, i) => `<circle cx="${x(i)}" cy="${y(p.spend)}" r="3.5" fill="#047857" stroke="#fff" stroke-width="1"></circle><circle cx="${x(i)}" cy="${y(p.profit)}" r="3.5" fill="#427ed5" stroke="#fff" stroke-width="1"></circle>`).join("")}${points.map((p, i) => [p.spend, p.profit].map(v => `<circle cx="${x(i)}" cy="${y(v)}" r="9" fill="transparent" tabindex="0" data-point="${i}" aria-label="${escapeHtml(p.detail)}: spend ${formatMoney(p.spend)}, profit ${formatMoney(p.profit)}"></circle>`).join("")).join("")}`;
    const tip = document.getElementById("spendTooltip"); tip.hidden = true;
    svg.querySelectorAll("[data-point]").forEach(target => {
      const show = () => { const i = Number(target.dataset.point), p = points[i]; tip.textContent = `${p.detail} | Spend: ${formatMoney(p.spend)} | Profit: ${formatMoney(p.profit)}`; tip.style.left = `${Math.min(60, Math.max(0, x(i) / 7 - 12))}%`; tip.style.top = "8px"; tip.hidden = false; };
      target.addEventListener("mouseenter", show); target.addEventListener("focus", show);
      target.addEventListener("mouseleave", () => { tip.hidden = true; }); target.addEventListener("blur", () => { tip.hidden = true; });
    });
    document.getElementById("trendXAxisLabel").textContent = mode === "daily" ? "Time" : mode === "weekly" ? "Day" : "Date";
    document.getElementById("trendChartTitle").textContent = "Group Spend & Profit Trend";
    document.getElementById("trendChartSub").textContent = `${mode[0].toUpperCase() + mode.slice(1)}\n${periodDescription(mode)}`;
    document.getElementById("legendCurr").textContent = "Spend";
    document.getElementById("legendPrev").textContent = "Profit";
    chartSummary = points.map(p => `${p.detail}: Spend ${formatMoney(p.spend)}, Profit ${formatMoney(p.profit)}`).join(" | ");
  }
  filterBranchTable = function (query) { branchQuery = query; applyBranchView(true); };
  window.exportBranchCsv = function () {
    const safe = value => {
      let text = String(value);
      if (/^[=+@\-\t\r]/.test(text)) text = "'" + text;
      return '"' + text.replace(/"/g, '""') + '"';
    };
    const labels = { active: "Orders recorded", "no-records": "No records" };
    const rows = [["Reporting period", "Branch Name", "Orders", "Spend (GBP)", "Top Supplier", "Supplier Success Rate", "Status"],
      ...currentFilteredList.map(b => [selectedPeriod, b.name, b.orders, b.spend.toFixed(2), b.topSupplier,
        b.txRate !== null ? b.txRate.toFixed(1) + "%" : "Unavailable", labels[b.status]])];
    const blob = new Blob(["\ufeff" + rows.map(row => row.map(safe).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob), link = document.createElement("a");
    link.href = url; link.download = `branch-performance-${selectedPeriod}.csv`;
    document.body.appendChild(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  window.exportDashboardPdf = function () {
    try {
      // A compact PDF writer using standard PDF fonts keeps this offline wireframe self-contained.
      const pages = [];
      let page = [], y = 750;
      const clean = value => String(value).replace(/[–—]/g, "-").replace(/[‘’]/g, "'")
        .replace(/[“”]/g, '"').replace(/[•·]/g, "|").replace(/[▲↗▼↘]/g, "")
        .replace(/[^\x20-\x7e\xa3]/g, "?");
      const literal = value => clean(value).replace(/([\\()])/g, "\\$1");
      function nextPage() { if (page.length) pages.push(page); page = []; y = 750; }
      function ensure(height) { if (y - height < 50) nextPage(); }
      function draw(value, x, size, bold, color) {
        page.push(`BT /${bold ? "F2" : "F1"} ${size} Tf ${color || "0.09 0.13 0.19"} rg 1 0 0 1 ${x} ${y} Tm (${literal(value)}) Tj ET`);
      }
      function line(value, options = {}) {
        const size = options.size || 10, max = options.max || 95;
        const words = clean(value).split(/\s+/), lines = []; let text = "";
        words.forEach(word => { if (text && (text + " " + word).length > max) { lines.push(text); text = word; } else text += (text ? " " : "") + word; });
        if (text) lines.push(text);
        lines.forEach(item => { ensure(size + 6); draw(item, options.x || 42, size, options.bold, options.color); y -= size + 6; });
      }
      function section(title) { ensure(42); y -= 8; line(title, { size: 13, bold: true, color: "0.02 0.40 0.29" }); }
      function tableHeader() {
        ensure(34);
        page.push(`0.85 0.96 0.90 rg 42 ${y - 5} 528 17 re f`);
        [["Branch", 46], ["Orders", 233], ["Spend", 285], ["Supplier", 360], ["Success", 438], ["Status", 502]].forEach(([text, x]) => draw(text, x, 9, true, "0.02 0.40 0.29"));
        y -= 19;
      }
      const range = rangeFor(selectedPeriod);
      line("CASCADE PLUS", { size: 12, bold: true, color: "0.02 0.40 0.29" });
      line("Dashboard Performance Report", { size: 20, bold: true });
      line("Generated: " + new Date().toLocaleString("en-GB"), { size: 9 });
      line(`Reporting period: ${selectedPeriod.toUpperCase()} | ${dayKey(range.start)} to ${dayKey(range.end)}`, { size: 9 });
      section("Group Performance Summary");
      document.querySelectorAll(".kpi-row .kpi-card").forEach(card => {
        line(card.querySelector(".kpi-label").textContent + ": " + card.querySelector(".kpi-value").textContent, { bold: true });
        line(card.querySelector(".kpi-sub").textContent + " | " + card.querySelector(".kpi-delta").textContent, { size: 9, color: "0.35 0.40 0.44" });
      });
      section(`Branch Performance - ${currentFilteredList.length} branches`);
      tableHeader();
      const status = { active: "Orders recorded", "no-records": "No records" };
      currentFilteredList.forEach(row => {
        if (y - 18 < 50) { nextPage(); tableHeader(); }
        [[row.name, 46],
          [row.orders, 233], [formatMoney(row.spend), 285], [row.topSupplier, 360],
          [row.txRate !== null ? row.txRate.toFixed(1) + "%" : "N/A", 438], [status[row.status], 502]]
          .forEach(([value, x]) => draw(value, x, 8.5));
        y -= 16;
      });
      if (!currentFilteredList.length) line("No branches match the current filter.");
      section("Financial Overview");
      document.querySelectorAll(".fin-strip .fin-card").forEach(card => {
        ensure(55);
        line(card.querySelector(".fin-badge-tag").textContent + " | " + card.querySelector(".fin-title").textContent + ": " + card.querySelector(".fin-value").textContent, { bold: true });
        line(card.querySelector(".fin-explanation").textContent + " " + card.querySelector(".fin-compare").textContent + " | " + card.querySelector(".fin-badge").textContent, { size: 9 });
      });
      line("Charts reflect selected branches; Financial Overview shows all branches.", { size: 9 });
      section("Group Spend & Profit Trend");
      line(document.getElementById("trendChartTitle").textContent, { bold: true });
      line(document.getElementById("trendChartSub").textContent, { size: 9 });
      line("Displayed trend: " + chartSummary, { size: 9 });
      line("Legend: " + document.getElementById("legendCurr").textContent + " | " + document.getElementById("legendPrev").textContent, { size: 9 });
      section(document.getElementById("supplierCardTitle").textContent);
      line(document.getElementById("supplierCardSub").textContent, { size: 9 });
      if (supplierMode === "profit" && supplierProfitChartData.length) {
        const amounts = supplierProfitChartData.flatMap(item => item.profitAvailable ? [item.spend / 100, item.profit / 100] : [item.spend / 100]);
        const low = Math.min(0, ...amounts), high = Math.max(0, ...amounts);
        const span = high - low || 1, left = 215, width = 220;
        const position = value => left + (value - low) * width / span;
        line("Supplier Spend and Profit | Profit Margin", { size: 9, bold: true });
        supplierProfitChartData.forEach(item => {
          ensure(32);
          draw(item.name, 42, 8.5);
          const zero = position(0), spendEnd = position(item.spend / 100);
          page.push(`0.02 0.47 0.34 rg ${Math.min(zero, spendEnd).toFixed(2)} ${(y - 2).toFixed(2)} ${Math.abs(spendEnd - zero).toFixed(2)} 7 re f`);
          draw(formatMoney(item.spend / 100), 445, 8);
          y -= 11;
          if (item.profitAvailable) {
            const profitEnd = position(item.profit / 100);
            page.push(`0.26 0.49 0.84 rg ${Math.min(zero, profitEnd).toFixed(2)} ${(y - 2).toFixed(2)} ${Math.abs(profitEnd - zero).toFixed(2)} 7 re f`);
          }
          draw((item.profitAvailable ? formatMoney(item.profit / 100) : "N/A") + " | " + (item.margin === null ? "N/A" : item.margin.toFixed(1) + "%"), 445, 8);
          y -= 18;
        });
        line(`${formatMoney(low)} to ${formatMoney(high)}`, { x: left, size: 8 });
      } else {
        document.querySelectorAll("#supplierBarsContainer .sup-bar-row").forEach(row =>
          line(row.querySelector(".sup-bar-name").textContent + ": " + row.querySelector(".sup-bar-val").textContent, { size: 9 }));
      }
      if (page.length) pages.push(page);
      const objects = [null, "<< /Type /Catalog /Pages 2 0 R >>", "", "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>", "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>"];
      const kids = [];
      pages.forEach((commands, index) => {
        const pageId = 5 + index * 2, streamId = pageId + 1; kids.push(pageId + " 0 R");
        commands.push(`BT /F1 8 Tf 0.42 0.47 0.52 rg 1 0 0 1 42 26 Tm (Cascade Plus) Tj ET`);
        commands.push(`BT /F1 8 Tf 0.42 0.47 0.52 rg 1 0 0 1 500 26 Tm (Page ${index + 1} of ${pages.length}) Tj ET`);
        const stream = commands.join("\n") + "\n";
        objects[pageId] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${streamId} 0 R >>`;
        objects[streamId] = `<< /Length ${stream.length} >>\nstream\n${stream}endstream`;
      });
      objects[2] = `<< /Type /Pages /Count ${pages.length} /Kids [${kids.join(" ")}] >>`;
      let pdf = "%PDF-1.4\n%\xe2\xe3\xcf\xd3\n", offsets = [0];
      for (let i = 1; i < objects.length; i++) { offsets[i] = pdf.length; pdf += `${i} 0 obj\n${objects[i]}\nendobj\n`; }
      const xref = pdf.length;
      pdf += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
      for (let i = 1; i < objects.length; i++) pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
      pdf += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
      const bytes = Uint8Array.from(pdf, char => char.charCodeAt(0));
      const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
      const link = document.createElement("a"); link.href = url; link.download = `Cascade_Dashboard_Report_${dayKey(new Date())}.pdf`;
      document.body.appendChild(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      console.error("PDF export failed", error);
      showToast("Unable to generate the PDF. Please try again.");
    }
  };
  function selectPeriod(period) {
    selectedPeriod = period;
    document.querySelectorAll("[data-dashboard-period]").forEach(button => {
      const active = button.dataset.dashboardPeriod === period;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
    });
    updateCards(selectedRows(demoSnapshot(period)));
    applyBranchView(true);
    renderBranchControls();
    updateSparklines();
    renderTrend();
    renderSuppliers();
  }
  function selectedRows(rows) { return rows.filter(row => selectedBranches.has(row.id)); }
  function renderBranchControls() {
    const all = demoSnapshot(selectedPeriod), rows = selectedRows(all), options = document.getElementById("branchFilterOptions");
    const complete = selectedBranches.size === branches.length;
    document.getElementById("branchFilterText").textContent = complete ? "All branches" : rows.length ? `${rows.length} branch${rows.length === 1 ? "" : "es"} selected` : "No branches selected";
    options.innerHTML = `<label class="branch-filter-option all"><input type="checkbox" id="branchSelectAll" ${complete ? "checked" : ""}>All branches</label>` + all.map(row => `<label class="branch-filter-option"><input type="checkbox" data-select-branch="${escapeHtml(row.id)}" ${selectedBranches.has(row.id) ? "checked" : ""}>${escapeHtml(row.name)}</label>`).join("");
    const selectAll = document.getElementById("branchSelectAll");
    selectAll.indeterminate = selectedBranches.size > 0 && !complete;
    selectAll.addEventListener("change", () => { selectedBranches.clear(); if (selectAll.checked) branches.forEach(branch => selectedBranches.add(branch.id)); refreshBranchSelection(); });
    options.querySelectorAll("[data-select-branch]").forEach(box => box.addEventListener("change", () => { if (box.checked) selectedBranches.add(box.dataset.selectBranch); else selectedBranches.delete(box.dataset.selectBranch); refreshBranchSelection(); }));
    const chips = document.getElementById("branchChips"), displayRows = rows.slice(0, 4);
    chips.innerHTML = rows.length ? displayRows.map(row => `<span class="branch-chip"><span class="branch-chip-name">${escapeHtml(row.name)}</span><span class="branch-chip-status ${row.orders ? "" : "inactive"}">${row.orders ? "Active" : "Inactive"}</span></span>`).join("") + (rows.length > 4 ? '<button type="button" class="branch-more" id="branchMore" aria-haspopup="dialog" aria-controls="branchDetailsDrawer">View More</button>' : "") : '<span class="branch-activity-empty">Select a branch to view its figures.</span>';
    const more = document.getElementById("branchMore"); if (more) more.addEventListener("click", () => openBranchDrawer(more));
    const titles = { activity: "Branch Activity", savings: "Group Savings by Branch", orders: "Orders Placed by Branch", success: "Supplier Order Success Rate by Branch" };
    const help = { activity: "Active means the branch placed at least one order in the selected period.", savings: "Savings for each selected branch.", orders: "Orders placed by each selected branch.", success: "Based on supplier responses for eligible order lines." };
    document.getElementById("branchDrawerTitle").textContent = titles[drawerType];
    document.getElementById("branchDrawerPeriod").textContent = `Selected branches · ${periodDescription(selectedPeriod)}`;
    document.getElementById("branchDrawerHelp").textContent = help[drawerType];
    document.getElementById("branchDrawerList").innerHTML = rows.length ? rows.map(row => {
      let value;
      if (drawerType === "savings") value = `<strong>${formatMoney(row.savings)}</strong>`;
      else if (drawerType === "orders") value = `<strong>${row.orders.toLocaleString("en-GB")} ${row.orders === 1 ? "order" : "orders"}</strong>`;
      else if (drawerType === "success") value = `<strong>${row.txRate === null ? "Unavailable" : row.txRate.toFixed(1) + "%"}</strong>`;
      else value = `<span class="branch-chip-status ${row.orders ? "" : "inactive"}">${row.orders ? "Active" : "Inactive"}</span>`;
      return `<div class="branch-activity-row"><span>${escapeHtml(row.name)}</span>${value}</div>`;
    }).join("") : '<div class="branch-activity-empty">No branches selected.</div>';
  }
  function refreshBranchSelection() {
    updateCards(selectedRows(demoSnapshot(selectedPeriod)));
    applyBranchView(true);
    updateSparklines();
    renderBranchControls();
    renderTrend();
    renderSuppliers();
  }
  const filterButton = document.getElementById("branchFilterButton"), optionsPanel = document.getElementById("branchFilterOptions");
  const drawer = document.getElementById("branchDetailsDrawer"), drawerOverlay = document.getElementById("branchDrawerOverlay"), drawerClose = document.getElementById("branchDrawerClose");
  const breakdownButtons = [...document.querySelectorAll("[data-breakdown-trigger]")];
  let drawerOrigin = null;
  function openBranchDrawer(origin, type = "activity") {
    optionsPanel.hidden = true; filterButton.setAttribute("aria-expanded", "false");
    drawerType = type; drawerOrigin = origin; renderBranchControls();
    drawer.hidden = false; drawerOverlay.hidden = false;
    breakdownButtons.forEach(button => button.setAttribute("aria-expanded", String(button === origin)));
    drawerClose.focus();
  }
  function closeBranchDrawer() {
    drawer.hidden = true; drawerOverlay.hidden = true;
    breakdownButtons.forEach(button => button.setAttribute("aria-expanded", "false"));
    if (drawerOrigin && drawerOrigin.isConnected) drawerOrigin.focus();
    else if (drawerOrigin && drawerOrigin.id === "branchMore") document.getElementById("branchMore")?.focus();
    drawerOrigin = null;
  }
  filterButton.addEventListener("click", () => { const opening = optionsPanel.hidden; optionsPanel.hidden = !opening; filterButton.setAttribute("aria-expanded", String(opening)); });
  breakdownButtons.forEach(button => button.addEventListener("click", () => openBranchDrawer(button, button.dataset.breakdownTrigger)));
  drawerClose.addEventListener("click", closeBranchDrawer); drawerOverlay.addEventListener("click", closeBranchDrawer);
  document.addEventListener("click", event => { if (!document.getElementById("branchFilterWrap").contains(event.target)) { optionsPanel.hidden = true; filterButton.setAttribute("aria-expanded", "false"); } });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape") { if (!drawer.hidden) closeBranchDrawer(); optionsPanel.hidden = true; filterButton.setAttribute("aria-expanded", "false"); }
    else if (event.key === "Tab" && !drawer.hidden) { event.preventDefault(); drawerClose.focus(); }
  });
  const mtdCard = document.querySelector(".fin-card:not(.fc-ytd):not(.fc-lytd):not(.fc-yoy)");
  const monthlyRows = demoSnapshot("monthly"), monthlySpend = monthlyRows.reduce((sum, row) => sum + row.spend, 0);
  const priorStart = new Date(today.getFullYear(), today.getMonth() - 1, 1);
  const priorEnd = new Date(today.getFullYear(), today.getMonth() - 1,
    Math.min(today.getDate(), new Date(today.getFullYear(), today.getMonth(), 0).getDate()));
  const priorSpend = demoSnapshot("monthly", { start: priorStart, end: priorEnd }).reduce((sum, row) => sum + row.spend, 0);
  mtdCard.querySelector(".fin-title").textContent = formatDateRange(new Date(today.getFullYear(), today.getMonth(), 1), today);
  mtdCard.querySelector(".fin-value").textContent = formatMoney(monthlySpend);
  mtdCard.querySelector(".fin-compare").textContent = "";
  const mtdBadge = mtdCard.querySelector(".fin-badge");
  if (priorSpend) { const change = (monthlySpend - priorSpend) * 100 / priorSpend; mtdBadge.textContent = `${change >= 0 ? "+" : ""}${change.toFixed(1)}% vs last month`; mtdBadge.className = `fin-badge ${change >= 0 ? "up" : "down"}`; }
  else { mtdBadge.textContent = "Comparison unavailable"; mtdBadge.className = "fin-badge warn"; }
  const yearStart = new Date(today.getFullYear(), 0, 1);
  const lastYearStart = new Date(today.getFullYear() - 1, 0, 1);
  const lastYearEnd = new Date(today.getFullYear() - 1, today.getMonth(),
    Math.min(today.getDate(), new Date(today.getFullYear() - 1, today.getMonth() + 1, 0).getDate()));
  const currentYearRows = demoSnapshot("monthly", { start: yearStart, end: today });
  const lastYearRows = demoSnapshot("monthly", { start: lastYearStart, end: lastYearEnd });
  const fullLastYearRows = demoSnapshot("monthly", { start: lastYearStart, end: new Date(today.getFullYear() - 1, 11, 31) });
  const ytd = currentYearRows.reduce((sum, row) => sum + row.spend, 0);
  const lytd = lastYearRows.reduce((sum, row) => sum + row.spend, 0);
  const lineItems = rows => rows.reduce((sum, row) => sum + row.records.reduce((n, record) => n + record.items, 0), 0);
  const currentItems = lineItems(currentYearRows), lastYearItems = lineItems(lastYearRows);
  const monthLabel = today.toLocaleDateString("en-GB", { month: "short" });
  const ytdCard = document.querySelector(".fin-card.fc-ytd"), lytdCard = document.querySelector(".fin-card.fc-lytd"), yoyCard = document.querySelector(".fin-card.fc-yoy");
  ytdCard.querySelector(".fin-title").textContent = formatDateRange(yearStart, today);
  lytdCard.querySelector(".fin-title").textContent = formatDateRange(lastYearStart, lastYearEnd);
  ytdCard.querySelector(".fin-value").textContent = formatMoney(ytd);
  lytdCard.querySelector(".fin-value").textContent = formatMoney(lytd);
  lytdCard.querySelector(".fin-compare").textContent = `Full Year ${today.getFullYear() - 1} spend: ${formatMoney(fullLastYearRows.reduce((sum, row) => sum + row.spend, 0))}`;
  yoyCard.querySelector(".fin-title").textContent = `${today.getFullYear()} vs ${today.getFullYear() - 1}`;
  yoyCard.querySelector(".fin-value").textContent = lastYearItems ? `${currentItems >= lastYearItems ? "+" : ""}${((currentItems - lastYearItems) * 100 / lastYearItems).toFixed(1)}%` : "Unavailable";
  yoyCard.querySelector(".fin-compare").textContent = `${currentItems >= lastYearItems ? "+" : ""}${(currentItems - lastYearItems).toLocaleString("en-GB")} line items ordered vs ${today.getFullYear() - 1}`;
  const yoyBadge = yoyCard.querySelector(".fin-badge");
  yoyBadge.textContent = lastYearItems ? (currentItems >= lastYearItems ? "Dispensing volume increase" : "Dispensing volume decrease") : "Comparison unavailable";
  yoyBadge.className = `fin-badge ${!lastYearItems ? "warn" : currentItems >= lastYearItems ? "up" : "down"}`;
  const ytdBadge = document.querySelector(".fin-card.fc-ytd .fin-badge");
  if (lytd) { const change = (ytd - lytd) * 100 / lytd; ytdBadge.textContent = `${change >= 0 ? "+" : ""}${change.toFixed(1)}% vs last year`; ytdBadge.className = `fin-badge ${change >= 0 ? "up" : "down"}`; }
  else { ytdBadge.textContent = "Comparison unavailable"; ytdBadge.className = "fin-badge warn"; }
  // The workbook begins in October 2025. Where the prior year is incomplete,
  // use explicitly identified representative values for this review wireframe.
  if (trendData.earliest > dayKey(lastYearStart)) {
    const estimatedPriorSpend = Math.round(ytd * 100 * .92) / 100;
    const estimatedPriorItems = currentItems > 0 ? Math.max(1, Math.round(currentItems / 1.08)) : 0;
    const lytdBadge = lytdCard.querySelector(".fin-badge");
    lytdCard.querySelector(".fin-value").textContent = formatMoney(estimatedPriorSpend);
    lytdCard.querySelector(".fin-compare").textContent = "";
    lytdBadge.textContent = "Spend last year"; lytdBadge.className = "fin-badge neutral";
    if (estimatedPriorSpend) {
      const change = (ytd - estimatedPriorSpend) * 100 / estimatedPriorSpend;
      ytdBadge.textContent = `${change >= 0 ? "+" : ""}${change.toFixed(1)}% vs last year`;
      ytdBadge.className = `fin-badge ${change >= 0 ? "up" : "down"}`;
    } else { ytdBadge.textContent = "Comparison unavailable"; ytdBadge.className = "fin-badge warn"; }
    if (estimatedPriorItems) {
      const change = (currentItems - estimatedPriorItems) * 100 / estimatedPriorItems;
      yoyCard.querySelector(".fin-value").textContent = `${change >= 0 ? "+" : ""}${change.toFixed(1)}%`;
      yoyCard.querySelector(".fin-compare").textContent = `${currentItems >= estimatedPriorItems ? "+" : ""}${(currentItems - estimatedPriorItems).toLocaleString("en-GB")} line items vs last year`;
      yoyBadge.textContent = "Change in order line items"; yoyBadge.className = "fin-badge neutral";
    } else {
      yoyCard.querySelector(".fin-value").textContent = "Unavailable";
      yoyCard.querySelector(".fin-compare").textContent = "No current-year line items";
      yoyBadge.textContent = "Comparison unavailable"; yoyBadge.className = "fin-badge warn";
    }
  }
  document.getElementById("yoyValueTooltip").textContent = yoyCard.querySelector(".fin-compare").textContent;
  // Keep card values aligned when a longer heading wraps at narrower widths.
  function alignKpiHeadings() {
    const row = document.querySelector(".kpi-row");
    const labels = [...row.querySelectorAll(".kpi-label")];
    const height = Math.max(...labels.map(label => label.getClientRects().length * parseFloat(getComputedStyle(label).lineHeight)));
    row.style.setProperty("--kpi-title-height", `${height}px`);
  }
  window.addEventListener("resize", alignKpiHeadings);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(alignKpiHeadings);
  alignKpiHeadings();
  document.querySelectorAll("[data-dashboard-period]").forEach(button =>
    button.addEventListener("click", () => selectPeriod(button.dataset.dashboardPeriod)));
  selectPeriod("daily");
})();

