(function (global) {
  'use strict';

  const LedgerApp = (global.LedgerApp = global.LedgerApp || {});

  function renderDonutChart(breakdown, currency) {
    const utils = LedgerApp.utils;
    const items = breakdown.items || [];
    const total = breakdown.total || 0;

    if (!items.length || total <= 0) {
      return `
        <div class="empty-state" style="padding:24px 12px;">
          <div class="empty-state-icon">🍩</div>
          <div class="empty-state-title">本月尚無支出資料</div>
          <div class="empty-state-desc">新增一筆${currency === 'VND' ? '越盾' : '台幣'}消費即可產生分類佔比圖</div>
        </div>
      `;
    }

    const size = 210;
    const cx = size / 2;
    const cy = size / 2;
    const r = 74;
    const strokeWidth = 28;
    const circumference = 2 * Math.PI * r;

    let offset = 0;
    const segments = items.map((item) => {
      const fraction = item.amount / total;
      const segLen = Math.max(2, fraction * circumference);
      const gap = items.length > 1 ? 2.2 : 0;
      const dashLen = Math.max(1, segLen - gap);
      const dashArray = `${dashLen.toFixed(2)} ${(circumference - dashLen).toFixed(2)}`;
      const dashOffset = (-offset).toFixed(2);
      offset += segLen;

      return `
        <circle
          cx="${cx}"
          cy="${cy}"
          r="${r}"
          fill="none"
          stroke="${utils.escapeHtml(item.color)}"
          stroke-width="${strokeWidth}"
          stroke-dasharray="${dashArray}"
          stroke-dashoffset="${dashOffset}"
          transform="rotate(-90 ${cx} ${cy})"
          style="transition: stroke-dasharray 0.35s ease;">
          <title>${utils.escapeHtml(item.name)}：${utils.escapeHtml(utils.formatCurrency(item.amount, currency))} (${item.pct.toFixed(1)}%)</title>
        </circle>
      `;
    }).join('');

    const totalText = utils.formatCompact(total, currency);
    const fullTotal = utils.formatCurrency(total, currency);

    return `
      <div class="donut-wrap">
        <svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" role="img" aria-label="分類支出圓餅圖">
          <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="var(--surface-2)" stroke-width="${strokeWidth}"/>
          ${segments}
          <text x="${cx}" y="${cy - 8}" text-anchor="middle" font-size="12" font-weight="600" fill="var(--text-muted)">本月支出</text>
          <text x="${cx}" y="${cy + 16}" text-anchor="middle" font-size="19" font-weight="800" fill="var(--text)" class="num">
            ${utils.escapeHtml(currency === 'VND' ? `${totalText} ₫` : `NT$ ${totalText}`)}
            <title>${utils.escapeHtml(fullTotal)}</title>
          </text>
        </svg>
      </div>
    `;
  }

  function renderTrendBarChart(trendData, currency) {
    const utils = LedgerApp.utils;
    const data = trendData || [];
    const maxVal = data.reduce((m, d) => Math.max(m, d.income, d.expense), 0);

    if (maxVal <= 0) {
      return `
        <div class="empty-state" style="padding:28px 12px;">
          <div class="empty-state-icon">📊</div>
          <div class="empty-state-title">近 6 個月尚無${currency === 'VND' ? '越盾' : '台幣'}收支紀錄</div>
          <div class="empty-state-desc">開始記帳後將自動繪製每月收支趨勢</div>
        </div>
      `;
    }

    const W = 580;
    const H = 230;
    const padLeft = 56;
    const padRight = 16;
    const padTop = 22;
    const padBottom = 34;
    const plotW = W - padLeft - padRight;
    const plotH = H - padTop - padBottom;

    // Nice rounded ceiling
    const niceMax = maxVal * 1.15;
    const ticks = [0, 0.5, 1];

    const gridLines = ticks.map((t) => {
      const y = padTop + plotH * (1 - t);
      const val = niceMax * t;
      return `
        <line x1="${padLeft}" y1="${y.toFixed(1)}" x2="${W - padRight}" y2="${y.toFixed(1)}" stroke="var(--border)" stroke-dasharray="${t === 0 ? '' : '4 4'}" stroke-width="1"/>
        <text x="${padLeft - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="11" fill="var(--text-subtle)" class="num">${utils.escapeHtml(utils.formatCompact(val, currency))}</text>
      `;
    }).join('');

    const groupW = plotW / Math.max(1, data.length);
    const barW = Math.min(22, Math.max(10, groupW * 0.28));
    const barGap = 4;

    const bars = data.map((d, idx) => {
      const centerX = padLeft + groupW * idx + groupW / 2;
      const incH = d.income > 0 ? Math.max(3, (d.income / niceMax) * plotH) : 0;
      const expH = d.expense > 0 ? Math.max(3, (d.expense / niceMax) * plotH) : 0;

      const incX = centerX - barW - barGap / 2;
      const expX = centerX + barGap / 2;
      const incY = padTop + plotH - incH;
      const expY = padTop + plotH - expH;

      return `
        <g>
          ${incH > 0 ? `
            <rect x="${incX.toFixed(1)}" y="${incY.toFixed(1)}" width="${barW.toFixed(1)}" height="${incH.toFixed(1)}" rx="5" fill="var(--income)">
              <title>${utils.escapeHtml(utils.formatMonthLabel(d.monthKey))} 收入：${utils.escapeHtml(utils.formatCurrency(d.income, currency))}</title>
            </rect>
          ` : ''}
          ${expH > 0 ? `
            <rect x="${expX.toFixed(1)}" y="${expY.toFixed(1)}" width="${barW.toFixed(1)}" height="${expH.toFixed(1)}" rx="5" fill="var(--expense)">
              <title>${utils.escapeHtml(utils.formatMonthLabel(d.monthKey))} 支出：${utils.escapeHtml(utils.formatCurrency(d.expense, currency))}</title>
            </rect>
          ` : ''}
          ${d.expense > 0 ? `
            <text x="${(expX + barW / 2).toFixed(1)}" y="${Math.max(12, expY - 5).toFixed(1)}" text-anchor="middle" font-size="10" font-weight="700" fill="var(--expense)" class="num">${utils.escapeHtml(utils.formatCompact(d.expense, currency))}</text>
          ` : ''}
          <text x="${centerX.toFixed(1)}" y="${H - 12}" text-anchor="middle" font-size="12" font-weight="700" fill="var(--text-muted)">${utils.escapeHtml(d.label)}</text>
        </g>
      `;
    }).join('');

    return `
      <svg class="svg-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="近6個月收支趨勢圖">
        ${gridLines}
        ${bars}
      </svg>
    `;
  }

  function renderAccountBarChart(accountSpending, currency) {
    const utils = LedgerApp.utils;
    const items = accountSpending.items || [];
    const total = accountSpending.total || 0;

    if (!items.length) {
      return '<div class="empty-state">尚無此幣別帳戶</div>';
    }

    if (total <= 0) {
      return `
        <div class="empty-state" style="padding:24px 12px;">
          <div class="empty-state-icon">🏦</div>
          <div class="empty-state-title">本月各帳戶尚無消費</div>
          <div class="empty-state-desc">記下日常花費後即可比較各帳戶的消費佔比</div>
        </div>
      `;
    }

    return `
      <div class="rank-list">
        ${items.map((item) => `
          <div class="rank-item">
            <div class="rank-top">
              <div class="rank-name">
                <span class="account-dot" style="background:${utils.escapeHtml(item.color)}"></span>
                <span>${utils.escapeHtml(item.name)}</span>
                <span style="font-size:11.5px; color:var(--text-subtle); font-weight:600;">(${item.count}筆)</span>
              </div>
              <div class="rank-val num">
                ${utils.escapeHtml(utils.formatCurrency(item.amount, currency))}
                <span class="rank-pct">${item.pct.toFixed(1)}%</span>
              </div>
            </div>
            <div class="bar-track">
              <div class="bar-fill" style="width:${Math.min(100, item.pct).toFixed(1)}%; background:${utils.escapeHtml(item.color)};"></div>
            </div>
          </div>
        `).join('')}
      </div>
    `;
  }

  LedgerApp.charts = {
    renderDonutChart,
    renderTrendBarChart,
    renderAccountBarChart
  };
})(window);
