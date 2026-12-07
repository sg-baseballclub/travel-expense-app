/**
 * ブラウザPDF生成ライブラリ（GAS廃止版）
 * =====================================
 * サーバー通信なしで、画面に表示中のD1データから印刷レイアウトを組み立て、
 * ブラウザの印刷ダイアログ（保存先: PDF）に渡す。
 *
 * 公開API:
 *   PdfPrint.budget(fiscalYear, meta)     予算書
 *   PdfPrint.settlement(fiscalYear, rows, meta)  決算書
 *   PdfPrint.receipt(records)             旅費受領証
 *
 * 必要データはコールバック fetchers 経由で取得（accounting.js の apiGet を利用）。
 */
(function (global) {
  'use strict';

  // ---- 和暦・日付ユーティリティ ----
  function toEra(year) {
    const eras = [
      { name: '令和', start: 2019, offset: 2018 },
      { name: '平成', start: 1989, offset: 1988 },
    ];
    for (const e of eras) {
      if (year >= e.start) return e.name + (year - e.offset);
    }
    return String(year);
  }
  function eraLabel(fiscalYear) { return toEra(Number(fiscalYear)); }
  function todayJa() {
    const d = new Date(Date.now() + 9 * 3600 * 1000);
    return `${d.getUTCFullYear()}年${d.getUTCMonth() + 1}月${d.getUTCDate()}日`;
  }
  function yen(n) { return (Number(n) || 0).toLocaleString('ja-JP'); }

  // ---- 印刷用HTMLの組立 ----
  const CSS = `
    /* 用紙は帳票ごとに上書き */
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: "Hiragino Kaku Gothic ProN", "Yu Gothic", "Meiryo", "Noto Sans CJK JP", sans-serif;
           color: #111; font-size: 12px; line-height: 1.5; }
    .doc-title { text-align: center; font-size: 20px; font-weight: 700; margin: 2mm 0 1mm; }
    .doc-sub { text-align: center; font-size: 12px; margin-bottom: 4mm; }
    .doc-meta { display: flex; justify-content: space-between; font-size: 11px; margin-bottom: 3mm; }
    .section-title { font-size: 13px; font-weight: 700; margin: 5mm 0 2mm; border-left: 4px solid #333; padding-left: 2mm; }
    table { width: 100%; border-collapse: collapse; }
    th, td { border: 1px solid #666; padding: 1.6mm 2mm; font-size: 11.5px; }
    th { background: #f0f0f0; }
    td.num, th.num { text-align: right; font-variant-numeric: tabular-nums; }
    tr.total td { background: #fafafa; font-weight: 700; }
    .balance-row td { border-top: 2px solid #111; font-weight: 700; }
    .sign-cell { min-width: 22mm; }
    .doc-sub { font-size: 12px; margin-bottom: 2mm; }
    table { page-break-inside: auto; }
    tr { page-break-inside: avoid; }
    .print-note { margin-top: 6mm; font-size: 10px; color: #555; }
    .no-print { position: fixed; top: 10px; right: 10px; z-index: 99; }
    .no-print button { font-size: 14px; padding: 8px 16px; margin-left: 6px; cursor: pointer; }
    @media print { .no-print { display: none; } }
  `;

  function openPrintWindow(title, bodyHtml, opts) {
    const w = window.open('', '_blank');
    if (!w) { alert('印刷用ウィンドウを開けませんでした。ポップアップブロックを解除してください。'); return; }
    const pageCss = (opts && opts.page) ? `@page { size: ${opts.page}; margin: ${(opts.margin) || '18mm 15mm'}; }` : '@page { size: A4; margin: 18mm 15mm; }';
    w.document.write(`<!DOCTYPE html><html lang="ja"><head><meta charset="UTF-8"><title>${title}</title><style>${CSS}${pageCss}</style></head><body>
      <div class="no-print">
        <button onclick="window.print()">🖨 印刷 / PDF保存</button>
        <button onclick="window.close()">閉じる</button>
      </div>
      ${bodyHtml}
      <script>window.addEventListener('load', function(){ setTimeout(function(){ window.print(); }, 300); });<\/script>
      </body></html>`);
    w.document.close();
  }

  function metaHtml(meta) {
    const parts = [];
    if (meta && meta.reportDate) parts.push(`提出日: ${escape_(meta.reportDate)}`);
    if (meta && meta.treasurer) parts.push(`会計担当: ${escape_(meta.treasurer)}`);
    return `<div class="doc-meta"><span>${parts.join('　')}</span><span>作成日: ${todayJa()}</span></div>`;
  }
  function escape_(s) {
    return String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  }

  // ---- 予算書 ----
  function budgetTable(title, rows, totalKey) {
    const body = rows.map((r) => `
      <tr>
        <td>${escape_(r.subjectName || r.subjectCode)}</td>
        <td class="num">${yen(r.budgetAmount ?? r.totalAmount ?? 0)}</td>
        <td>${escape_(r.note || '')}</td>
      </tr>`).join('');
    const total = rows.reduce((s, r) => s + (Number(r.budgetAmount ?? r.totalAmount) || 0), 0);
    return `
      <div class="section-title">${title}</div>
      <table>
        <thead><tr><th style="width:35%">科目</th><th class="num" style="width:25%">金額（円）</th><th>備考</th></tr></thead>
        <tbody>${body}
        <tr class="total"><td>${title}合計</td><td class="num">${yen(total)}</td><td></td></tr></tbody>
      </table>`;
  }

  async function budget(fiscalYear, fetchers, meta) {
    const data = await fetchers.budgetRows(fiscalYear);
    const rows = data.rows || [];
    const income = rows.filter((r) => r.kind === '収入' || r['収支区分'] === '収入' || r.type === '収入');
    const expense = rows.filter((r) => r.kind === '支出' || r['収支区分'] === '支出' || r.type === '支出');
    const sum = (a) => a.reduce((s, r) => s + (Number(r.totalAmount ?? r.budgetAmount) || 0), 0);
    const incomeTotal = sum(income), expenseTotal = sum(expense);
    const body = `
      <div class="doc-title">${eraLabel(fiscalYear)}年度 宍粟市野球部　一般会計予算書</div>
      ${metaHtml(meta)}
      ${budgetTable('収入', income)}
      ${budgetTable('支出', expense)}
      <table style="margin-top:4mm">
        <tbody><tr class="balance-row"><td>差引額（収入 − 支出）</td><td class="num">${yen(incomeTotal - expenseTotal)} 円</td><td></td></tr></tbody>
      </table>`;
    openPrintWindow(`予算書_${fiscalYear}年度`, body, { page: 'A4 portrait' });
  }

  // ---- 決算書 ----
  async function settlement(fiscalYear, fetchers, meta) {
    const data = await fetchers.budgetRows(fiscalYear);
    const rows = data.rows || [];
    const income = rows.filter((r) => r.kind === '収入' || r['収支区分'] === '収入' || r.type === '収入');
    const expense = rows.filter((r) => r.kind === '支出' || r['収支区分'] === '支出' || r.type === '支出');
    const table = (title, list) => {
      const body = list.map((r) => {
        const total = Number(r.totalAmount ?? r.budgetAmount) || 0;
        const actual = Number(r.actualAmount ?? r['実績額']) || 0;
        return `<tr>
          <td>${escape_(r.subjectName || r.subjectCode)}</td>
          <td class="num">${yen(total)}</td><td class="num">${yen(actual)}</td>
          <td class="num">${yen(total - actual)}</td><td>${escape_(r.note || '')}</td></tr>`;
      }).join('');
      const t = (key) => list.reduce((s, r) => s + (Number(r[key]) || 0), 0);
      const total = t('totalAmount') || t('budgetAmount');
      const actual = t('actualAmount') || t('実績額');
      return `
        <div class="section-title">${title}</div>
        <table>
          <thead><tr><th style="width:28%">科目</th><th class="num">予算額</th><th class="num">決算額</th><th class="num">差額</th><th>備考</th></tr></thead>
          <tbody>${body}
          <tr class="total"><td>${title}合計</td><td class="num">${yen(total)}</td><td class="num">${yen(actual)}</td><td class="num">${yen(total - actual)}</td><td></td></tr></tbody>
        </table>`;
    };
    const sumA = (a) => a.reduce((s, r) => s + (Number(r.actualAmount ?? r['実績額']) || 0), 0);
    const body = `
      <div class="doc-title">${eraLabel(fiscalYear)}年度 宍粟市野球部　一般会計決算書</div>
      ${metaHtml(meta)}
      ${table('収入', income)}
      ${table('支出', expense)}
      <table style="margin-top:4mm">
        <tbody><tr class="balance-row"><td>差引額（収入 − 支出・決算ベース）</td>
        <td class="num">${yen(sumA(income) - sumA(expense))} 円</td><td></td></tr></tbody>
      </table>`;
    openPrintWindow(`決算書_${fiscalYear}年度`, body, { page: 'A4 portrait' });
  }

  // ---- 受領証（元の受領証出力シートと同じレイアウト） ----
  async function receipt(records) {
    const fmtDate = (s) => String(s || '').replace(/-/g, '/');
    const km = (v) => (v === null || v === undefined || v === '' ? '' : Number(v).toFixed(1) + ' km');
    const yenCell = (v) => (Number(v) || 0).toLocaleString('ja-JP') + ' 円';

    // 運転者ごとの支給額合計
    const byDriver = {};
    for (const r of records) {
      const name = r.driverName || '';
      byDriver[name] = (byDriver[name] || 0) + (Number(r.paymentAmount) || 0);
    }
    const driverRows = Object.keys(byDriver).sort((a, b) => String(a).localeCompare(String(b), 'ja'));
    const grandTotal = records.reduce((s, r) => s + (Number(r.paymentAmount) || 0), 0);

    const bodyRows = records.map((r) => `
      <tr>
        <td>${escape_(fmtDate(r.travelDate))}</td>
        <td>${escape_(r.controlNo || '')}</td>
        <td>${escape_(r.tripName || '')}</td>
        <td>${escape_(r.arrivalTo || '')}</td>
        <td class="num">${escape_(km(r.roundTripDistance))}</td>
        <td class="num">${yenCell(r.driverAllowance)}</td>
        <td class="num">${yenCell(r.gasolineFee)}</td>
        <td class="num">${yenCell(r.parkingFee)}</td>
        <td class="num">${yenCell(r.tollFee)}</td>
        <td class="num">${yenCell(r.otherFee)}</td>
        <td class="num">${yenCell(r.paymentAmount)}</td>
        <td>${escape_(r.driverName || '')}</td>
        <td class="sign-cell"></td>
      </tr>`).join('');

    const driverTable = driverRows.map((name) => `
      <tr><td>${escape_(name)}</td><td class="num">${yenCell(byDriver[name])}</td></tr>`).join('');

    const out = new Date(Date.now() + 9 * 3600 * 1000);
    const outTs = `${out.getUTCFullYear()}/${out.getUTCMonth() + 1}/${out.getUTCDate()} ` +
      `${String(out.getUTCHours()).padStart(2,'0')}:${String(out.getUTCMinutes()).padStart(2,'0')}`;

    const body = `
      <div class="doc-title">宍粟市野球部旅費受領証</div>
      <div class="doc-sub">宍粟市野球部旅費として、下記のとおり</div>
      <div class="doc-meta"><span>出力日時: ${outTs}</span><span>件数: ${records.length}件</span></div>
      <table>
        <thead><tr>
          <th>旅行発生日</th><th>管理番号</th><th>旅行名</th><th>会場名</th><th class="num">往復距離</th>
          <th class="num">運転手当</th><th class="num">ガソリン代</th><th class="num">駐車場利用料</th>
          <th class="num">高速道路利用料</th><th class="num">その他</th><th class="num">支給額</th>
          <th>運転者</th><th style="width:22mm">受領印又は署名</th>
        </tr></thead>
        <tbody>${bodyRows}</tbody>
      </table>
      <div class="section-title" style="margin-top:8mm">運転者ごとの支給額合計</div>
      <table style="width:70mm">
        <thead><tr><th>運転者</th><th class="num">支給額合計</th></tr></thead>
        <tbody>${driverRows.length ? driverTable : '<tr><td>該当なし</td><td class="num">0 円</td></tr>'}
        <tr class="total"><td>合計</td><td class="num">${yenCell(grandTotal)}</td></tr></tbody>
      </table>`;
    openPrintWindow('旅費受領証', body);
  }

    global.PdfPrint = { budget, settlement, receipt, eraLabel };
})(window);
