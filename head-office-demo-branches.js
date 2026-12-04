/* Four labelled demo branches, using copied sample transactions from earlier/later months.
   This overlay does not modify the source workbook or its original records. */
(function () {
  "use strict";
  const orders = window.CASCADE_EXCEL_ORDERS, trend = window.CASCADE_TREND_DATA;
  if (!orders || !trend) throw new Error("Dashboard data must load before demo branches.");
  const sourceRows = orders.rows.slice();
  const demos = [
    { name: "Pyramid Pharmacy Morden Hall (Demo)", account: "DEMO-01", source: 0, month: "2026-09" },
    { name: "Pyramid Pharmacy Lavender Hill (Demo)", account: "DEMO-02", source: 1, month: "2026-05" },
    { name: "Pyramid Pharmacy Westmoreland (Demo)", account: "DEMO-03", source: 2, month: "2026-06" },
    { name: "Pyramid Pharmacy Iver (Demo)", account: "DEMO-04", source: 3, month: "2026-07" }
  ];
  const group = new Map();
  demos.forEach((demo, i) => {
    const clientIndex = orders.clients.length;
    orders.clients.push([demo.name, demo.account]);
    sourceRows.forEach(row => {
      if (row[0] !== demo.source || !row[1].startsWith(demo.month + "-") || Number(row[1].slice(8, 10)) > 30) return;
      const copy = row.slice();
      copy[0] = clientIndex;
      copy[1] = "2026-08-" + row[1].slice(8, 10);
      copy[3] = `DEMO${i + 1}-${row[3]}`;
      orders.rows.push(copy);
      const supplier = copy[4] < 0 ? "" : orders.suppliers[copy[4]];
      const key = JSON.stringify([copy[1], demo.name, supplier]);
      const entry = group.get(key) || [copy[1], demo.name, supplier, 0, 0];
      entry[3] += copy[8]; entry[4] += copy[9]; group.set(key, entry);
    });
  });
  trend.rows.push(...group.values());
})();