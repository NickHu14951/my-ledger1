(function (global) {
  'use strict';

  const LedgerApp = (global.LedgerApp = global.LedgerApp || {});

  function renderBudgetProgressCard(item, showActions) {
    const u = LedgerApp.utils;
    const statusLabel = item.status === 'exceeded'
      ? '已超支'
      : (item.status === 'warning' ? '即將達標' : '控制良好');

    const remainText = item.remaining >= 0
      ? `剩餘 ${u.formatCurrency(item.remaining, item.currency)}${item.remainDays > 0 ? `（剩餘 ${item.remainDays} 天，日均 ${u.formatCurrency(item.dailyAllowance, item.currency)}）` : ''}`
      : `已超出 ${u.formatCurrency(Math.abs(item.remaining), item.currency)}`;

    return `
      <div class="budget-card ${item.status}">
        <div class="budget-head">
          <div class="budget-title">
            <span>${u.escapeHtml(item.icon)}</span>
            <span>${u.escapeHtml(item.label)}</span>
          </div>
          <div style="display:flex; align-items:center; gap:8px;">
            <span class="status-chip ${item.status}">${statusLabel} · ${item.pct.toFixed(0)}%</span>
            ${showActions ? `
              <button type="button" class="btn btn-secondary btn-sm" data-action="edit-budget" data-id="${u.escapeHtml(item.id)}">編輯</button>
              <button type="button" class="btn btn-danger-outline btn-sm" data-action="delete-budget" data-id="${u.escapeHtml(item.id)}">刪除</button>
            ` : ''}
          </div>
        </div>
        <div class="progress-track">
          <div class="progress-fill ${item.status}" style="width:${Math.min(100, item.pct).toFixed(1)}%"></div>
        </div>
        <div class="budget-stats">
          <span class="num">已使用 <strong>${u.escapeHtml(u.formatCurrency(item.spent, item.currency))}</strong> / ${u.escapeHtml(u.formatCurrency(item.limit, item.currency))}</span>
          <span class="num" style="color:${item.remaining < 0 ? 'var(--danger)' : 'var(--text-muted)'}; font-weight:${item.remaining < 0 ? '700' : '600'};">${u.escapeHtml(remainText)}</span>
        </div>
      </div>
    `;
  }

  function renderTransactionRow(tx, accMap, catMap) {
    const u = LedgerApp.utils;
    const acc = accMap.get(tx.accountId);
    const toAcc = tx.toAccountId ? accMap.get(tx.toAccountId) : null;
    const cat = catMap.get(tx.categoryId);

    const icon = tx.type === 'transfer' ? '🔁' : (cat ? cat.icon : '🧾');
    const title = tx.type === 'transfer'
      ? `同幣別轉帳`
      : (cat ? cat.name : '未分類');

    const accInfo = tx.type === 'transfer'
      ? `${acc ? acc.name : '未知帳戶'} → ${toAcc ? toAcc.name : '未知帳戶'}`
      : (acc ? acc.name : '未知帳戶');

    const meta = tx.note ? `${accInfo} · ${tx.note}` : accInfo;
    const prefix = tx.type === 'expense' ? '-' : (tx.type === 'income' ? '+' : '');

    return `
      <button type="button" class="tx-row" data-action="edit-tx" data-id="${u.escapeHtml(tx.id)}">
        <div class="tx-icon" aria-hidden="true">${u.escapeHtml(icon)}</div>
        <div class="tx-info">
          <div class="tx-title">
            <span>${u.escapeHtml(title)}</span>
            <span class="currency-pill ${tx.currency.toLowerCase()}" style="font-size:10.5px; padding:1px 6px;">${tx.currency}</span>
          </div>
          <div class="tx-meta">${u.escapeHtml(meta)}</div>
        </div>
        <div class="tx-amount ${tx.type} num">
          ${prefix}${u.escapeHtml(u.formatCurrency(tx.amount, tx.currency))}
        </div>
      </button>
    `;
  }

  function renderDashboard(state, ui) {
    const u = LedgerApp.utils;
    const an = LedgerApp.analytics;
    const mk = ui.monthKey;

    const vndSum = an.computeCurrencyMonthSummary('VND', state.accounts, state.transactions, mk);
    const twdSum = an.computeCurrencyMonthSummary('TWD', state.accounts, state.transactions, mk);

    const vndBudgets = an.computeBudgetStatuses('VND', state.budgets, state.transactions, state.categories, mk);
    const twdBudgets = an.computeBudgetStatuses('TWD', state.budgets, state.transactions, state.categories, mk);
    const allAlerts = [...vndBudgets, ...twdBudgets].filter((b) => b.status === 'warning' || b.status === 'exceeded');

    const accMap = new Map(state.accounts.map((a) => [a.id, a]));
    const catMap = new Map(state.categories.map((c) => [c.id, c]));
    const recentTxs = an.filterTransactions(state.transactions, { monthKey: mk }, state.categories).slice(0, 6);
    const storageInfo = LedgerApp.db.getStorageInfo ? LedgerApp.db.getStorageInfo() : { mode: LedgerApp.db.getStorageMode() };

    let storageBannerHtml = '';
    if (storageInfo.kvNotBound) {
      storageBannerHtml = `
        <div class="alert-banner warning">
          <div>
            ⚠️ <strong>Cloudflare 尚未綁定免費雲端資料庫</strong>：請到 Cloudflare Pages → Settings → Bindings 新增一個 KV Namespace（變數名稱填 <code>LEDGER_KV</code>）並重新部署即可啟用同步。
          </div>
          <button type="button" class="btn btn-secondary btn-sm" data-action="sync-now">重新檢查</button>
        </div>
      `;
    } else if (storageInfo.authRequired) {
      storageBannerHtml = `
        <div class="alert-banner warning">
          <div>
            🔒 <strong>需要輸入專屬同步密碼</strong>：解鎖後即可自動同步您手機與電腦上的所有雲端帳本資料。
          </div>
          <button type="button" class="btn btn-primary btn-sm" data-action="open-cloud-unlock">立即解鎖同步</button>
        </div>
      `;
    } else if (storageInfo.pendingSync) {
      storageBannerHtml = `
        <div class="alert-banner warning">
          <div>
            ☁️ <strong>有離線暫存紀錄等待同步</strong>：目前變更已安全存於本機，恢復連線後按一下即可上傳雲端。
          </div>
          <button type="button" class="btn btn-secondary btn-sm" data-action="sync-now">立即同步</button>
        </div>
      `;
    } else if (storageInfo.lastSaveError && storageInfo.mode === 'disk-file') {
      storageBannerHtml = `
        <div class="alert-banner exceeded">
          <div>
            🚨 <strong>本機存檔伺服器連線中斷</strong>：目前資料僅暫存於瀏覽器，請勿關閉分頁並重新開啟「啟動記帳軟體.bat」，或先匯出 JSON 備份。
          </div>
          <button type="button" class="btn btn-secondary btn-sm" data-action="export-json">立即備份 JSON</button>
        </div>
      `;
    } else if (storageInfo.mode === 'file-local') {
      storageBannerHtml = `
        <div class="alert-banner warning">
          <div>
            ⚠️ <strong>目前以本機檔案 (file://) 開啟</strong>：部分瀏覽器關閉視窗後會清除暫存資料！建議改為雙擊資料夾內的 <strong>「啟動記帳軟體.bat」</strong> 開啟，或使用 Cloudflare 雲端網址。
          </div>
          <button type="button" class="btn btn-secondary btn-sm" data-action="export-json">匯出備份</button>
        </div>
      `;
    }

    const renderSummaryCard = (sum, title, badgeText) => `
      <div class="summary-card ${sum.currency.toLowerCase()}">
        <div class="summary-top">
          <div>
            <div class="summary-label">${u.escapeHtml(title)} · ${u.escapeHtml(u.formatMonthLabel(mk))}</div>
          </div>
          <span class="currency-pill ${sum.currency.toLowerCase()}">${u.escapeHtml(badgeText)}</span>
        </div>
        <div class="summary-label">本月總支出</div>
        <div class="summary-main-amount num">${u.escapeHtml(u.formatCurrency(sum.monthExpense, sum.currency))}</div>
        <div class="summary-metrics">
          <div class="metric-item">
            <div class="metric-label">本月收入</div>
            <div class="metric-value income num">${u.escapeHtml(u.formatCurrency(sum.monthIncome, sum.currency))}</div>
          </div>
          <div class="metric-item">
            <div class="metric-label">本月結餘</div>
            <div class="metric-value num">${u.escapeHtml(u.formatCurrency(sum.monthNet, sum.currency, { showPlus: true }))}</div>
          </div>
          <div class="metric-item">
            <div class="metric-label">帳戶總餘額</div>
            <div class="metric-value num">${u.escapeHtml(u.formatCurrency(sum.totalBalance, sum.currency))}</div>
          </div>
        </div>
      </div>
    `;

    const renderAccountCard = (entry) => {
      const acc = entry.account;
      return `
        <div class="account-card" data-account-id="${u.escapeHtml(acc.id)}">
          <div class="account-card-head">
            <div class="account-badge" title="${u.escapeHtml(acc.name)}">
              <span class="account-dot" style="background:${u.escapeHtml(acc.color)}"></span>
              <span class="account-name-text">${u.escapeHtml(acc.name)}</span>
            </div>
          </div>
          <div class="account-balance num ${entry.balance < 0 ? 'negative' : ''}">
            ${u.escapeHtml(u.formatCurrency(entry.balance, acc.currency))}
          </div>
          <div class="account-sub-row">
            <span class="num">本月花費 ${u.escapeHtml(u.formatCurrency(entry.monthExpense, acc.currency))}</span>
            <div style="display:flex; gap:4px;">
              <button type="button" class="account-quick-btn" data-action="filter-account" data-id="${u.escapeHtml(acc.id)}" title="查看此帳戶明細">明細</button>
              <button type="button" class="account-quick-btn" data-action="quick-add-account" data-id="${u.escapeHtml(acc.id)}" title="從此帳戶快速記帳">+ 記帳</button>
            </div>
          </div>
        </div>
      `;
    };

    return `
      <div class="section-stack">
        ${storageBannerHtml}
        ${allAlerts.length ? `
          <div class="alert-banner-list">
            ${allAlerts.map((b) => `
              <div class="alert-banner ${b.status}">
                <div>
                  ${b.status === 'exceeded' ? '🚨' : '⚠️'}
                  <strong>${u.escapeHtml(b.label)}</strong>（${b.currency}）已使用 <strong>${b.pct.toFixed(0)}%</strong>：
                  ${u.escapeHtml(u.formatCurrency(b.spent, b.currency))} / ${u.escapeHtml(u.formatCurrency(b.limit, b.currency))}
                </div>
                <button type="button" class="btn btn-secondary btn-sm" data-view="budgets">查看預算</button>
              </div>
            `).join('')}
          </div>
        ` : ''}

        <!-- Dual Currency Summary -->
        <section class="dual-currency-grid" aria-label="雙幣別本月摘要">
          ${renderSummaryCard(vndSum, '越盾帳戶合計', 'VND ₫')}
          ${renderSummaryCard(twdSum, '台幣帳戶合計', 'TWD NT$')}
        </section>

        <!-- Accounts Section -->
        <section class="card">
          <div class="section-header">
            <h2 class="section-title">我的消費帳戶 <span style="font-size:12.5px; color:var(--text-muted); font-weight:600;">（越盾與台幣獨立計算）</span></h2>
            <button type="button" class="btn btn-secondary btn-sm" data-view="settings">管理期初餘額</button>
          </div>

          <div class="accounts-group-block">
            <div>
              <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom:10px;">
                <span class="currency-pill vnd">越盾帳戶 · ${vndSum.accounts.length} 個</span>
                <span class="num" style="font-size:13px; color:var(--text-muted); font-weight:700;">合計 ${u.escapeHtml(u.formatCurrency(vndSum.totalBalance, 'VND'))}</span>
              </div>
              <div class="accounts-grid">
                ${vndSum.accounts.map(renderAccountCard).join('')}
              </div>
            </div>

            <div>
              <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom:10px;">
                <span class="currency-pill twd">台幣帳戶 · ${twdSum.accounts.length} 個</span>
                <span class="num" style="font-size:13px; color:var(--text-muted); font-weight:700;">合計 ${u.escapeHtml(u.formatCurrency(twdSum.totalBalance, 'TWD'))}</span>
              </div>
              <div class="accounts-grid">
                ${twdSum.accounts.map(renderAccountCard).join('')}
              </div>
            </div>
          </div>
        </section>

        <!-- Monthly Budget Preview -->
        <section class="card">
          <div class="section-header">
            <h2 class="section-title">本月預算進度</h2>
            <button type="button" class="btn btn-secondary btn-sm" data-view="budgets">設定預算</button>
          </div>
          ${(vndBudgets.length || twdBudgets.length) ? `
            <div style="display:flex; flex-direction:column; gap:12px;">
              ${[...vndBudgets, ...twdBudgets].slice(0, 4).map((b) => renderBudgetProgressCard(b, false)).join('')}
            </div>
          ` : `
            <div class="empty-state" style="padding:22px 12px;">
              <div class="empty-state-title">尚未設定越盾或台幣的每月預算</div>
              <div class="empty-state-desc">設定月總預算或餐飲、購物等分類預算，接近上限時系統將自動提醒您。</div>
              <button type="button" class="btn btn-primary btn-sm" data-view="budgets">立即設定預算</button>
            </div>
          `}
        </section>

        <!-- Recent Transactions -->
        <section class="card" style="padding:0; overflow:hidden;">
          <div class="section-header" style="padding:18px 20px 12px; margin:0;">
            <h2 class="section-title">本月近期紀錄</h2>
            <button type="button" class="btn btn-secondary btn-sm" data-view="ledger">查看全部明細</button>
          </div>
          ${recentTxs.length ? `
            <div>
              ${recentTxs.map((tx) => renderTransactionRow(tx, accMap, catMap)).join('')}
            </div>
          ` : `
            <div class="empty-state">
              <div class="empty-state-icon">📝</div>
              <div class="empty-state-title">${u.escapeHtml(u.formatMonthLabel(mk))}還沒有記帳紀錄</div>
              <div class="empty-state-desc">點擊「快速記一筆」開始記錄今天的日常消費吧！</div>
              <button type="button" class="btn btn-primary" data-action="open-quick-add">+ 記下第一筆</button>
            </div>
          `}
        </section>
      </div>
    `;
  }

  function renderLedger(state, ui) {
    const u = LedgerApp.utils;
    const an = LedgerApp.analytics;
    const f = ui.filters;

    const filtered = an.filterTransactions(
      state.transactions,
      Object.assign({}, f, { monthKey: ui.monthKey }),
      state.categories
    );
    const groups = an.groupTransactionsByDate(filtered);

    const accMap = new Map(state.accounts.map((a) => [a.id, a]));
    const catMap = new Map(state.categories.map((c) => [c.id, c]));

    let vndExp = 0, vndInc = 0, twdExp = 0, twdInc = 0;
    filtered.forEach((tx) => {
      if (tx.currency === 'VND') {
        if (tx.type === 'expense') vndExp += tx.amount;
        else if (tx.type === 'income') vndInc += tx.amount;
      } else {
        if (tx.type === 'expense') twdExp += tx.amount;
        else if (tx.type === 'income') twdInc += tx.amount;
      }
    });

    const hasActiveFilter = f.currency !== 'ALL' || f.accountId !== 'ALL' || f.type !== 'ALL' || f.categoryId !== 'ALL' || (f.search && f.search.trim());
    const vndAccounts = state.accounts.filter((a) => a.currency === 'VND' && !a.archived);
    const twdAccounts = state.accounts.filter((a) => a.currency === 'TWD' && !a.archived);

    return `
      <div class="section-stack">
        <div class="filter-bar">
          <select class="filter-select" data-filter="currency" aria-label="篩選幣別">
            <option value="ALL" ${f.currency === 'ALL' ? 'selected' : ''}>全部幣別</option>
            <option value="VND" ${f.currency === 'VND' ? 'selected' : ''}>越盾 (VND)</option>
            <option value="TWD" ${f.currency === 'TWD' ? 'selected' : ''}>台幣 (TWD)</option>
          </select>

          <select class="filter-select" data-filter="accountId" aria-label="篩選帳戶">
            <option value="ALL" ${f.accountId === 'ALL' ? 'selected' : ''}>全部帳戶</option>
            <optgroup label="越盾帳戶 (VND)">
              ${vndAccounts.map((a) => `<option value="${u.escapeHtml(a.id)}" ${f.accountId === a.id ? 'selected' : ''}>${u.escapeHtml(a.name)}</option>`).join('')}
            </optgroup>
            <optgroup label="台幣帳戶 (TWD)">
              ${twdAccounts.map((a) => `<option value="${u.escapeHtml(a.id)}" ${f.accountId === a.id ? 'selected' : ''}>${u.escapeHtml(a.name)}</option>`).join('')}
            </optgroup>
          </select>

          <select class="filter-select" data-filter="type" aria-label="篩選類型">
            <option value="ALL" ${f.type === 'ALL' ? 'selected' : ''}>全部類型</option>
            <option value="expense" ${f.type === 'expense' ? 'selected' : ''}>支出</option>
            <option value="income" ${f.type === 'income' ? 'selected' : ''}>收入</option>
            <option value="transfer" ${f.type === 'transfer' ? 'selected' : ''}>同幣別轉帳</option>
          </select>

          <select class="filter-select" data-filter="categoryId" aria-label="篩選分類">
            <option value="ALL" ${f.categoryId === 'ALL' ? 'selected' : ''}>全部分類</option>
            ${state.categories.map((c) => `<option value="${u.escapeHtml(c.id)}" ${f.categoryId === c.id ? 'selected' : ''}>${u.escapeHtml(c.icon)} ${u.escapeHtml(c.name)}</option>`).join('')}
          </select>

          <input type="search" class="filter-input" data-filter="search" placeholder="搜尋備註或分類..." value="${u.escapeHtml(f.search || '')}">

          ${hasActiveFilter ? `<button type="button" class="btn btn-secondary btn-sm" data-action="reset-filters">重設篩選</button>` : ''}
        </div>

        <!-- Filtered Totals Strip (strictly separated VND & TWD) -->
        <div class="card" style="padding:14px 18px; display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:12px;">
          <div style="font-size:13.5px; color:var(--text-muted); font-weight:700;">共 ${filtered.length} 筆紀錄</div>
          <div style="display:flex; flex-wrap:wrap; gap:14px; font-size:13.5px;">
            ${(vndExp > 0 || vndInc > 0 || f.currency === 'VND') ? `
              <span class="num"><span class="currency-pill vnd" style="margin-right:6px;">VND</span> 支 <strong style="color:var(--expense)">${u.escapeHtml(u.formatCurrency(vndExp, 'VND'))}</strong> · 收 <strong style="color:var(--income)">${u.escapeHtml(u.formatCurrency(vndInc, 'VND'))}</strong></span>
            ` : ''}
            ${(twdExp > 0 || twdInc > 0 || f.currency === 'TWD') ? `
              <span class="num"><span class="currency-pill twd" style="margin-right:6px;">TWD</span> 支 <strong style="color:var(--expense)">${u.escapeHtml(u.formatCurrency(twdExp, 'TWD'))}</strong> · 收 <strong style="color:var(--income)">${u.escapeHtml(u.formatCurrency(twdInc, 'TWD'))}</strong></span>
            ` : ''}
          </div>
        </div>

        ${groups.length ? groups.map((g) => `
          <div class="tx-day-group">
            <div class="tx-day-header">
              <span>${u.escapeHtml(u.formatDayHeader(g.date))}</span>
              <div class="tx-day-subtotals num">
                ${g.vndExpense > 0 ? `<span style="color:var(--expense)">越盾 -${u.escapeHtml(u.formatCurrency(g.vndExpense, 'VND'))}</span>` : ''}
                ${g.vndIncome > 0 ? `<span style="color:var(--income)">越盾 +${u.escapeHtml(u.formatCurrency(g.vndIncome, 'VND'))}</span>` : ''}
                ${g.twdExpense > 0 ? `<span style="color:var(--expense)">台幣 -${u.escapeHtml(u.formatCurrency(g.twdExpense, 'TWD'))}</span>` : ''}
                ${g.twdIncome > 0 ? `<span style="color:var(--income)">台幣 +${u.escapeHtml(u.formatCurrency(g.twdIncome, 'TWD'))}</span>` : ''}
              </div>
            </div>
            <div>
              ${g.items.map((tx) => renderTransactionRow(tx, accMap, catMap)).join('')}
            </div>
          </div>
        `).join('') : `
          <div class="card">
            <div class="empty-state">
              <div class="empty-state-icon">🔍</div>
              <div class="empty-state-title">找不到符合條件的帳目</div>
              <div class="empty-state-desc">試著切換月份、清除篩選條件，或新增一筆日常記帳。</div>
              <button type="button" class="btn btn-primary btn-sm" data-action="open-quick-add">+ 新增記帳</button>
            </div>
          </div>
        `}
      </div>
    `;
  }

  function renderReports(state, ui) {
    const u = LedgerApp.utils;
    const an = LedgerApp.analytics;
    const charts = LedgerApp.charts;
    const cur = ui.reportCurrency || 'VND';
    const mk = ui.monthKey;

    const summary = an.computeCurrencyMonthSummary(cur, state.accounts, state.transactions, mk);
    const catBreakdown = an.computeCategoryBreakdown(cur, state.transactions, state.categories, mk, 'expense');
    const trend = an.computeMonthlyTrend(cur, state.transactions, mk, 6);
    const accSpending = an.computeAccountSpending(cur, state.accounts, state.transactions, mk);

    return `
      <div class="section-stack">
        <!-- Currency Switcher & KPI Strip -->
        <div class="card" style="display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:14px;">
          <div>
            <div style="font-size:12.5px; color:var(--text-muted); font-weight:700; margin-bottom:6px;">選擇統計幣別（越盾與台幣獨立分析）</div>
            <div class="segmented" role="tablist">
              <button type="button" class="segmented-btn vnd ${cur === 'VND' ? 'active' : ''}" data-action="set-report-currency" data-currency="VND">🇻🇳 越盾 (VND)</button>
              <button type="button" class="segmented-btn twd ${cur === 'TWD' ? 'active' : ''}" data-action="set-report-currency" data-currency="TWD">🇹🇼 台幣 (TWD)</button>
            </div>
          </div>

          <div style="display:flex; flex-wrap:wrap; gap:20px;">
            <div>
              <div class="metric-label">本月總支出</div>
              <div class="metric-value expense num" style="font-size:18px;">${u.escapeHtml(u.formatCurrency(summary.monthExpense, cur))}</div>
            </div>
            <div>
              <div class="metric-label">本月總收入</div>
              <div class="metric-value income num" style="font-size:18px;">${u.escapeHtml(u.formatCurrency(summary.monthIncome, cur))}</div>
            </div>
            <div>
              <div class="metric-label">本月淨結餘</div>
              <div class="metric-value num" style="font-size:18px;">${u.escapeHtml(u.formatCurrency(summary.monthNet, cur, { showPlus: true }))}</div>
            </div>
          </div>
        </div>

        <div class="reports-grid">
          <!-- Category Donut Breakdown -->
          <section class="card report-card-full">
            <div class="section-header">
              <h2 class="section-title">分類支出佔比 · ${u.escapeHtml(u.formatMonthLabel(mk))}</h2>
              <span class="currency-pill ${cur.toLowerCase()}">${cur}</span>
            </div>
            ${catBreakdown.items.length ? `
              <div class="donut-layout">
                ${charts.renderDonutChart(catBreakdown, cur)}
                <div class="rank-list">
                  ${catBreakdown.items.map((item) => `
                    <div class="rank-item" style="cursor:pointer;" data-action="filter-category" data-currency="${cur}" data-id="${u.escapeHtml(item.categoryId)}" title="點擊查看此分類明細">
                      <div class="rank-top">
                        <div class="rank-name">
                          <span>${u.escapeHtml(item.icon)}</span>
                          <span>${u.escapeHtml(item.name)}</span>
                          <span style="font-size:11.5px; color:var(--text-subtle); font-weight:600;">(${item.count}筆)</span>
                        </div>
                        <div class="rank-val num">
                          ${u.escapeHtml(u.formatCurrency(item.amount, cur))}
                          <span class="rank-pct">${item.pct.toFixed(1)}%</span>
                        </div>
                      </div>
                      <div class="bar-track">
                        <div class="bar-fill" style="width:${Math.min(100, item.pct).toFixed(1)}%; background:${u.escapeHtml(item.color)};"></div>
                      </div>
                    </div>
                  `).join('')}
                </div>
              </div>
            ` : charts.renderDonutChart(catBreakdown, cur)}
          </section>

          <!-- 6-Month Trend -->
          <section class="card">
            <div class="section-header">
              <h2 class="section-title">近 6 個月收支趨勢</h2>
              <div class="chart-legend">
                <span><span class="legend-dot" style="background:var(--income)"></span>收入</span>
                <span><span class="legend-dot" style="background:var(--expense)"></span>支出</span>
              </div>
            </div>
            ${charts.renderTrendBarChart(trend, cur)}
          </section>

          <!-- Account Spending Share -->
          <section class="card">
            <div class="section-header">
              <h2 class="section-title">各帳戶消費佔比</h2>
              <span class="currency-pill ${cur.toLowerCase()}">${cur === 'VND' ? '5 個越盾帳戶' : 'NICK / ANNA 台幣'}</span>
            </div>
            ${charts.renderAccountBarChart(accSpending, cur)}
          </section>
        </div>
      </div>
    `;
  }

  function renderBudgets(state, ui) {
    const u = LedgerApp.utils;
    const an = LedgerApp.analytics;
    const cur = ui.budgetCurrency || 'VND';
    const mk = ui.monthKey;

    const items = an.computeBudgetStatuses(cur, state.budgets, state.transactions, state.categories, mk);

    return `
      <div class="section-stack">
        <div class="card" style="display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:14px;">
          <div>
            <div style="font-size:12.5px; color:var(--text-muted); font-weight:700; margin-bottom:6px;">管理每月預算與超支提醒（${u.escapeHtml(u.formatMonthLabel(mk))}）</div>
            <div class="segmented" role="tablist">
              <button type="button" class="segmented-btn vnd ${cur === 'VND' ? 'active' : ''}" data-action="set-budget-currency" data-currency="VND">🇻🇳 越盾 (VND)</button>
              <button type="button" class="segmented-btn twd ${cur === 'TWD' ? 'active' : ''}" data-action="set-budget-currency" data-currency="TWD">🇹🇼 台幣 (TWD)</button>
            </div>
          </div>

          <button type="button" class="btn btn-primary" data-action="open-budget-modal" data-currency="${cur}">
            + 新增 / 設定${cur === 'VND' ? '越盾' : '台幣'}預算
          </button>
        </div>

        <section class="card">
          <div class="section-header">
            <h2 class="section-title">${cur === 'VND' ? '越盾 (VND)' : '台幣 (TWD)'} 預算執行進度</h2>
            <span style="font-size:12.5px; color:var(--text-muted);">達警戒值變琥珀色，超支即時紅色警示</span>
          </div>

          ${items.length ? `
            <div style="display:flex; flex-direction:column; gap:12px;">
              ${items.map((item) => renderBudgetProgressCard(item, true)).join('')}
            </div>
          ` : `
            <div class="empty-state">
              <div class="empty-state-icon">🎯</div>
              <div class="empty-state-title">尚未設定任何${cur === 'VND' ? '越盾' : '台幣'}預算</div>
              <div class="empty-state-desc">建議先設定一個「每月總預算」，再針對餐飲、購物等高頻花費加上分類預算。</div>
              <button type="button" class="btn btn-primary btn-sm" data-action="open-budget-modal" data-currency="${cur}">立即建立第一個預算</button>
            </div>
          `}
        </section>
      </div>
    `;
  }

  function renderSettings(state) {
    const u = LedgerApp.utils;
    const balances = LedgerApp.analytics.computeAccountBalances(state.accounts, state.transactions);
    const balMap = new Map(balances.map((b) => [b.account.id, b.balance]));

    const vndAccounts = state.accounts.filter((a) => a.currency === 'VND' && !a.archived);
    const twdAccounts = state.accounts.filter((a) => a.currency === 'TWD' && !a.archived);
    const expCats = state.categories.filter((c) => c.type === 'expense');
    const incCats = state.categories.filter((c) => c.type === 'income');

    const renderAccountRow = (acc) => `
      <div class="settings-row">
        <div style="min-width:0;">
          <div style="display:flex; align-items:center; gap:8px; font-weight:700; font-size:14px;">
            <span class="account-dot" style="background:${u.escapeHtml(acc.color)}"></span>
            <span>${u.escapeHtml(acc.name)}</span>
          </div>
          <div class="num" style="font-size:12px; color:var(--text-muted); margin-top:2px;">
            期初餘額：${u.escapeHtml(u.formatCurrency(acc.initialBalance, acc.currency))} · 目前餘額：<strong>${u.escapeHtml(u.formatCurrency(balMap.get(acc.id) || 0, acc.currency))}</strong>
          </div>
        </div>
        <button type="button" class="btn btn-secondary btn-sm" data-action="edit-account" data-id="${u.escapeHtml(acc.id)}">編輯</button>
      </div>
    `;

    const storageInfo = LedgerApp.db.getStorageInfo ? LedgerApp.db.getStorageInfo() : { mode: LedgerApp.db.getStorageMode() };
    const storageModeText = storageInfo.mode === 'cloud-kv'
      ? `☁️ Cloudflare KV 免費雲端即時同步（${storageInfo.serverProtected ? '已啟用密碼鎖保護' : '未設密碼鎖'}）`
      : (storageInfo.mode === 'cloud-kv-unconfigured'
        ? '⚠️ Cloudflare 尚未綁定 LEDGER_KV 資料庫'
        : (storageInfo.mode === 'disk-file'
          ? `硬碟實體檔案自動永久存檔（${storageInfo.serverFilePath || 'data\\ledger-data.json'}）`
          : (storageInfo.mode === 'file-local'
            ? '本機檔案暫存（建議改用 Cloudflare 雲端網址或「啟動記帳軟體.bat」）'
            : (storageInfo.mode === 'indexeddb' ? 'IndexedDB + LocalStorage 雙重離線儲存' : 'LocalStorage 本機儲存'))));

    return `
      <div class="settings-grid">
        <!-- Account Management -->
        <section class="card">
          <div class="section-header">
            <h2 class="section-title">帳戶與期初餘額設定</h2>
            <button type="button" class="btn btn-primary btn-sm" data-action="open-account-modal">+ 新增帳戶</button>
          </div>
          <div style="font-size:12.5px; color:var(--text-muted); margin-bottom:12px;">
            您可以隨時編輯各帳戶的「期初餘額」，讓系統即時追蹤您每個帳戶目前的真實餘額。
          </div>
          <div class="settings-list">
            <div class="account-group-label">越盾帳戶 (VND · ${vndAccounts.length}個)</div>
            ${vndAccounts.map(renderAccountRow).join('')}
            <div class="account-group-label" style="margin-top:8px;">台幣帳戶 (TWD · ${twdAccounts.length}個)</div>
            ${twdAccounts.map(renderAccountRow).join('')}
          </div>
        </section>

        <!-- Backup & Export -->
        <div class="section-stack">
          <section class="card">
            <div class="section-header">
              <h2 class="section-title">資料備份與匯出還原</h2>
            </div>
            <div style="font-size:13px; color:var(--text-muted); margin-bottom:14px;">
              目前儲存模式：<strong>${u.escapeHtml(storageModeText)}</strong><br>
              ${storageInfo.lastSavedAt ? `最近同步／存檔時間：<strong class="num">${u.escapeHtml(new Date(storageInfo.lastSavedAt).toLocaleString('zh-TW'))}</strong><br>` : ''}
              建議偶爾也可匯出 JSON 檔案作為額外個人備份。
            </div>
            <div class="settings-list">
              ${(storageInfo.mode === 'cloud-kv' || storageInfo.mode === 'cloud-kv-unconfigured') ? `
                <div class="settings-row" style="flex-wrap:wrap;">
                  <div>
                    <div style="font-weight:700; font-size:14px;">☁️ Cloudflare 雲端同步控制</div>
                    <div style="font-size:12px; color:var(--text-muted);">
                      ${storageInfo.authRequired ? '目前鎖定中，請輸入專屬同步密碼解鎖' : '手機與電腦自動即時同步，切換分頁時也會自動拉取最新資料'}
                    </div>
                  </div>
                  <div style="display:flex; flex-wrap:wrap; gap:6px;">
                    ${storageInfo.authRequired ? `
                      <button type="button" class="btn btn-primary btn-sm" data-action="open-cloud-unlock">輸入密碼解鎖</button>
                    ` : `
                      <button type="button" class="btn btn-primary btn-sm" data-action="sync-now">🔄 立即同步</button>
                      ${storageInfo.serverProtected && storageInfo.hasPasscode ? `
                        <button type="button" class="btn btn-secondary btn-sm" data-action="copy-bookmark-url">複製免重輸密碼網址</button>
                        <button type="button" class="btn btn-danger-outline btn-sm" data-action="logout-cloud">登出此裝置</button>
                      ` : ''}
                    `}
                  </div>
                </div>
              ` : ''}
              <div class="settings-row">
                <div>
                  <div style="font-weight:700; font-size:14px;">JSON 完整備份</div>
                  <div style="font-size:12px; color:var(--text-muted);">包含全部帳戶、交易、分類與預算</div>
                </div>
                <div style="display:flex; gap:6px;">
                  <button type="button" class="btn btn-primary btn-sm" data-action="export-json">匯出 JSON</button>
                  <button type="button" class="btn btn-secondary btn-sm" data-action="trigger-import-json">還原 / 合併</button>
                </div>
              </div>

              <div class="settings-row">
                <div>
                  <div style="font-weight:700; font-size:14px;">Excel 相容 CSV 報表</div>
                  <div style="font-size:12px; color:var(--text-muted);">UTF-8 BOM 編碼，Windows Excel 直接開啟不亂碼</div>
                </div>
                <div style="display:flex; gap:6px;">
                  <button type="button" class="btn btn-secondary btn-sm" data-action="export-csv">匯出 CSV</button>
                  <button type="button" class="btn btn-secondary btn-sm" data-action="trigger-import-csv">匯入 CSV</button>
                </div>
              </div>
            </div>
          </section>

          <!-- Categories -->
          <section class="card">
            <div class="section-header">
              <h2 class="section-title">收支分類管理</h2>
              <button type="button" class="btn btn-secondary btn-sm" data-action="open-category-modal">+ 新增分類</button>
            </div>
            <div style="font-size:12px; font-weight:700; color:var(--text-subtle); margin-bottom:6px;">支出分類 (${expCats.length})</div>
            <div class="pill-grid" style="margin-bottom:14px;">
              ${expCats.map((c) => `
                <span class="account-pill" style="cursor:default;">
                  <span>${u.escapeHtml(c.icon)}</span>
                  <span>${u.escapeHtml(c.name)}</span>
                  ${c.id.startsWith('cat-custom-') ? `<button type="button" data-action="delete-category" data-id="${u.escapeHtml(c.id)}" style="color:var(--danger); font-weight:800; margin-left:2px;" title="刪除自訂分類">×</button>` : ''}
                </span>
              `).join('')}
            </div>
            <div style="font-size:12px; font-weight:700; color:var(--text-subtle); margin-bottom:6px;">收入分類 (${incCats.length})</div>
            <div class="pill-grid">
              ${incCats.map((c) => `
                <span class="account-pill" style="cursor:default;">
                  <span>${u.escapeHtml(c.icon)}</span>
                  <span>${u.escapeHtml(c.name)}</span>
                  ${c.id.startsWith('cat-custom-') ? `<button type="button" data-action="delete-category" data-id="${u.escapeHtml(c.id)}" style="color:var(--danger); font-weight:800; margin-left:2px;" title="刪除自訂分類">×</button>` : ''}
                </span>
              `).join('')}
            </div>
          </section>

          <!-- PWA Info & Danger Zone -->
          <section class="card">
            <div class="section-header">
              <h2 class="section-title">手機主畫面安裝與重設</h2>
            </div>
            <div style="font-size:13px; color:var(--text-muted); line-height:1.65; margin-bottom:14px;">
              • <strong>iPhone (Safari)</strong>：開啟部署後的網址 → 點底部「分享」→「加入主畫面」。<br>
              • <strong>Android (Chrome)</strong>：點右上角選單 →「安裝應用程式」或「加到主畫面」，即可離線全螢幕記帳。
            </div>
            <div style="display:flex; justify-content:space-between; align-items:center; padding-top:12px; border-top:1px solid var(--border);">
              <span style="font-size:12.5px; color:var(--text-muted);">目前交易總筆數：<strong>${state.transactions.length}</strong> 筆</span>
              <button type="button" class="btn btn-danger-outline btn-sm" data-action="reset-all-data">清空並重設帳本</button>
            </div>
          </section>
        </div>
      </div>
    `;
  }

  LedgerApp.views = {
    renderDashboard,
    renderLedger,
    renderReports,
    renderBudgets,
    renderSettings
  };
})(window);
