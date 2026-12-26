(function (global) {
  'use strict';

  const LedgerApp = (global.LedgerApp = global.LedgerApp || {});

  const VIEW_TITLES = {
    dashboard: '總覽',
    ledger: '帳目明細',
    reports: '統計報表',
    budgets: '每月預算',
    settings: '帳戶與設定'
  };

  let appState = null;
  const uiState = {
    view: 'dashboard',
    monthKey: LedgerApp.utils.todayISO().slice(0, 7),
    reportCurrency: 'VND',
    budgetCurrency: 'VND',
    filters: {
      currency: 'ALL',
      accountId: 'ALL',
      type: 'ALL',
      categoryId: 'ALL',
      search: ''
    }
  };

  // Active modal working draft
  let txDraft = null;

  function showToast(message, variant) {
    const container = document.getElementById('toast-container');
    if (!container) return;
    const el = document.createElement('div');
    el.className = `toast ${variant || ''}`;
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transform = 'translateY(-6px)';
      el.style.transition = 'all 0.2s ease';
      setTimeout(() => el.remove(), 220);
    }, 3400);
  }

  function applyTheme(theme) {
    const isDark = theme === 'dark';
    document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
    const icon = isDark ? '☀️' : '🌙';
    const label = isDark ? '淺色模式' : '深色模式';
    const sIcon = document.getElementById('sidebar-theme-icon');
    const sLabel = document.getElementById('sidebar-theme-label');
    const mIcon = document.getElementById('mobile-theme-icon');
    if (sIcon) sIcon.textContent = icon;
    if (sLabel) sLabel.textContent = label;
    if (mIcon) mIcon.textContent = icon;
  }

  function renderApp() {
    if (!appState) return;
    const u = LedgerApp.utils;

    // Header & nav active states
    const titleEl = document.getElementById('page-title');
    if (titleEl) titleEl.textContent = VIEW_TITLES[uiState.view] || '總覽';

    const monthLabel = document.getElementById('current-month-label');
    if (monthLabel) monthLabel.textContent = u.formatMonthLabel(uiState.monthKey);

    const monthSwitcher = document.getElementById('global-month-switcher');
    if (monthSwitcher) {
      monthSwitcher.classList.toggle('hidden', uiState.view === 'settings');
    }

    document.querySelectorAll('[data-view]').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-view') === uiState.view);
    });

    updateStorageBadge();

    const main = document.getElementById('main-content');
    if (!main) return;

    if (uiState.view === 'dashboard') {
      main.innerHTML = LedgerApp.views.renderDashboard(appState, uiState);
    } else if (uiState.view === 'ledger') {
      main.innerHTML = LedgerApp.views.renderLedger(appState, uiState);
    } else if (uiState.view === 'reports') {
      main.innerHTML = LedgerApp.views.renderReports(appState, uiState);
    } else if (uiState.view === 'budgets') {
      main.innerHTML = LedgerApp.views.renderBudgets(appState, uiState);
    } else if (uiState.view === 'settings') {
      main.innerHTML = LedgerApp.views.renderSettings(appState, uiState);
    }
  }

  function updateStorageBadge(info) {
    const badge = document.getElementById('storage-badge');
    const sidebarSyncBtn = document.getElementById('sidebar-sync-btn');
    const topbarSyncBtn = document.getElementById('topbar-sync-btn');
    const st = info || (LedgerApp.db.getStorageInfo ? LedgerApp.db.getStorageInfo() : { mode: LedgerApp.db.getStorageMode() });

    const showSyncBtn = st.mode === 'cloud-kv' && !st.authRequired;
    if (sidebarSyncBtn) sidebarSyncBtn.classList.toggle('hidden', !showSyncBtn);
    if (topbarSyncBtn) topbarSyncBtn.classList.toggle('hidden', !showSyncBtn);

    if (!badge) return;
    badge.style.color = '';

    if (st.kvNotBound) {
      badge.textContent = '⚠️ 尚未綁定 Cloudflare KV';
      badge.style.color = 'var(--warning)';
      return;
    }
    if (st.authRequired) {
      badge.textContent = '🔒 雲端同步待解鎖';
      badge.style.color = 'var(--warning)';
      return;
    }
    if (st.pendingSync) {
      badge.textContent = '☁️ 離線暫存（待同步）';
      badge.style.color = 'var(--warning)';
      return;
    }
    if (st.lastSaveError && st.mode === 'disk-file') {
      badge.textContent = '⚠️ 硬碟存檔連線中斷';
      badge.style.color = 'var(--danger)';
      return;
    }

    const timeStr = st.lastSavedAt
      ? new Date(st.lastSavedAt).toLocaleTimeString('zh-TW', { hour12: false })
      : '';

    if (st.mode === 'cloud-kv') {
      badge.textContent = timeStr ? `☁️ 雲端已同步 (${timeStr})` : '☁️ Cloudflare 雲端同步中';
      badge.style.color = 'var(--income)';
    } else if (st.mode === 'disk-file') {
      badge.textContent = timeStr ? `💾 已存檔至硬碟 (${timeStr})` : '💾 硬碟自動存檔已啟用';
      badge.style.color = 'var(--income)';
    } else if (st.mode === 'file-local') {
      badge.textContent = '⚠️ 檔案模式（建議改用雲端或 bat）';
      badge.style.color = 'var(--warning)';
    } else {
      badge.textContent = st.mode === 'indexeddb'
        ? 'IndexedDB 雙重離線儲存中'
        : 'LocalStorage 本機儲存';
    }
  }

  function openCloudUnlockModal(errorMessage) {
    const u = LedgerApp.utils;
    openModal(`
      <div class="modal-panel">
        <div class="modal-header">
          <h3 class="modal-title">🔒 雲端同步解鎖</h3>
          <button type="button" class="icon-btn" data-action="close-modal" aria-label="關閉">✕</button>
        </div>
        <form id="cloud-unlock-form" class="modal-body">
          <div style="font-size:13.5px; color:var(--text-muted); line-height:1.6;">
            請輸入您在 Cloudflare 設定的專屬同步密碼（<code>LEDGER_PASSCODE</code>），驗證後即自動同步手機與電腦的記帳資料。
          </div>
          ${errorMessage ? `<div class="alert-banner exceeded" style="padding:10px 12px; font-size:13px;">❌ ${u.escapeHtml(errorMessage)}</div>` : ''}
          <div class="form-field">
            <label class="form-label" for="cloud-pass-input">專屬同步密碼</label>
            <input type="password" id="cloud-pass-input" class="text-input" placeholder="輸入您的同步密碼..." autocomplete="current-password" required>
          </div>
          <label style="display:flex; align-items:center; gap:8px; font-size:13px; color:var(--text-muted); cursor:pointer;">
            <input type="checkbox" id="cloud-remember-checkbox" checked>
            <span>在此裝置記住密碼（下次打開免重輸）</span>
          </label>
        </form>
        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" data-action="close-modal">稍後再說</button>
          <button type="button" class="btn btn-primary" data-action="submit-cloud-unlock">解鎖並同步</button>
        </div>
      </div>
    `);
    setTimeout(() => {
      const inp = document.getElementById('cloud-pass-input');
      if (inp) inp.focus();
    }, 30);
  }

  async function handleCloudUnlockSubmit() {
    const inp = document.getElementById('cloud-pass-input');
    const rem = document.getElementById('cloud-remember-checkbox');
    if (!inp) return;
    const pass = inp.value.trim();
    if (!pass) {
      openCloudUnlockModal('請輸入同步密碼');
      return;
    }

    const res = await LedgerApp.db.unlockWithPasscode(pass, rem ? rem.checked : true);
    if (res.ok) {
      appState = res.data;
      applyTheme((appState.settings && appState.settings.theme) || 'light');
      closeModal();
      renderApp();
      showToast('☁️ 雲端同步解鎖成功，已載入最新帳本！', 'success');
    } else {
      openCloudUnlockModal('密碼不正確，請再試一次。');
    }
  }

  async function handleSyncNow(silent) {
    const res = await LedgerApp.db.syncNow();
    if (res.info && res.info.authRequired) {
      if (!silent) openCloudUnlockModal();
      return;
    }
    if (res.ok && res.data) {
      appState = res.data;
      renderApp();
      if (!silent) showToast('☁️ 已與雲端完成同步！', 'success');
    } else if (!silent) {
      showToast('目前無法連線至雲端，請確認網路狀態。', 'warning');
    }
  }

  function openModal(html) {
    const root = document.getElementById('modal-root');
    if (!root) return;
    root.innerHTML = html;
    root.classList.remove('hidden');
    root.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
  }

  function closeModal() {
    const root = document.getElementById('modal-root');
    if (!root) return;
    root.classList.add('hidden');
    root.setAttribute('aria-hidden', 'true');
    root.innerHTML = '';
    txDraft = null;
    document.body.style.overflow = '';
  }

  function getActiveAccounts() {
    return (appState.accounts || []).filter((a) => !a.archived);
  }

  function getAccountById(id) {
    return (appState.accounts || []).find((a) => a.id === id) || getActiveAccounts()[0];
  }

  function openTxModal(options) {
    const opts = options || {};
    const u = LedgerApp.utils;
    const editingTx = opts.tx || null;
    const activeAccounts = getActiveAccounts();

    if (editingTx) {
      txDraft = {
        id: editingTx.id,
        isEdit: true,
        type: editingTx.type,
        accountId: editingTx.accountId,
        toAccountId: editingTx.toAccountId || null,
        categoryId: editingTx.categoryId || null,
        amountRaw: String(editingTx.amount),
        date: editingTx.date,
        note: editingTx.note || '',
        createdAt: editingTx.createdAt
      };
    } else {
      const defaultAccId = opts.accountId || (appState.settings && appState.settings.lastAccountId) || (activeAccounts[0] && activeAccounts[0].id);
      const validAcc = activeAccounts.find((a) => a.id === defaultAccId) || activeAccounts[0];
      const lastCat = (appState.settings && appState.settings.lastCategoryByType && appState.settings.lastCategoryByType.expense) || 'cat-exp-food';
      txDraft = {
        id: null,
        isEdit: false,
        type: 'expense',
        accountId: validAcc ? validAcc.id : '',
        toAccountId: null,
        categoryId: lastCat,
        amountRaw: '',
        date: u.todayISO(),
        note: '',
        createdAt: null
      };
    }

    renderTxModal();
    setTimeout(() => {
      const inp = document.getElementById('tx-amount-input');
      if (inp) inp.focus();
    }, 30);
  }

  function ensureValidTransferTarget() {
    if (!txDraft || txDraft.type !== 'transfer') return;
    const fromAcc = getAccountById(txDraft.accountId);
    if (!fromAcc) return;
    const peers = getActiveAccounts().filter((a) => a.currency === fromAcc.currency && a.id !== fromAcc.id);
    if (!peers.some((p) => p.id === txDraft.toAccountId)) {
      txDraft.toAccountId = peers[0] ? peers[0].id : null;
    }
  }

  function renderTxModal() {
    if (!txDraft) return;
    const u = LedgerApp.utils;
    const activeAccounts = getActiveAccounts();
    const selectedAcc = getAccountById(txDraft.accountId);
    const cur = selectedAcc ? selectedAcc.currency : 'VND';
    ensureValidTransferTarget();

    const vndAccounts = activeAccounts.filter((a) => a.currency === 'VND');
    const twdAccounts = activeAccounts.filter((a) => a.currency === 'TWD');
    const sameCurrencyTargets = activeAccounts.filter((a) => a.currency === cur && a.id !== txDraft.accountId);

    const cats = appState.categories.filter((c) => c.type === txDraft.type);
    if (txDraft.type !== 'transfer' && !cats.some((c) => c.id === txDraft.categoryId)) {
      txDraft.categoryId = cats[0] ? cats[0].id : null;
    }

    const evalVal = u.evaluateAmountExpression(txDraft.amountRaw);
    const previewHtml = txDraft.amountRaw && Number.isFinite(evalVal) && evalVal > 0
      ? `= ${u.formatCurrency(u.roundCurrencyAmount(evalVal, cur), cur)}`
      : (cur === 'VND' ? '支援快捷輸入如 55k、1.5m 或算式 45000+15000' : '支援算式輸入如 120+85');

    const quickChips = cur === 'VND'
      ? `
        <button type="button" class="quick-chip" data-tx-quick="mul1000">+000 (千)</button>
        <button type="button" class="quick-chip" data-tx-quick="add:10000">+10k</button>
        <button type="button" class="quick-chip" data-tx-quick="add:50000">+50k</button>
        <button type="button" class="quick-chip" data-tx-quick="add:100000">+100k</button>
        <button type="button" class="quick-chip" data-tx-quick="add:500000">+500k</button>
        <button type="button" class="quick-chip" data-tx-quick="clear">清除</button>
      `
      : `
        <button type="button" class="quick-chip" data-tx-quick="add:50">+50</button>
        <button type="button" class="quick-chip" data-tx-quick="add:100">+100</button>
        <button type="button" class="quick-chip" data-tx-quick="add:500">+500</button>
        <button type="button" class="quick-chip" data-tx-quick="add:1000">+1,000</button>
        <button type="button" class="quick-chip" data-tx-quick="clear">清除</button>
      `;

    const html = `
      <div class="modal-panel">
        <div class="modal-header">
          <h3 class="modal-title">${txDraft.isEdit ? '編輯帳目' : '快速記一筆'}</h3>
          <button type="button" class="icon-btn" data-action="close-modal" aria-label="關閉">✕</button>
        </div>

        <form id="tx-form" class="modal-body">
          <!-- Type Tabs -->
          <div class="segmented" style="width:100%; display:grid; grid-template-columns:repeat(3,1fr);">
            <button type="button" class="segmented-btn expense ${txDraft.type === 'expense' ? 'active' : ''}" data-tx-type="expense">支出</button>
            <button type="button" class="segmented-btn income ${txDraft.type === 'income' ? 'active' : ''}" data-tx-type="income">收入</button>
            <button type="button" class="segmented-btn transfer ${txDraft.type === 'transfer' ? 'active' : ''}" data-tx-type="transfer">同幣別轉帳</button>
          </div>

          <!-- Amount -->
          <div class="form-field">
            <div class="amount-box">
              <span class="amount-currency-tag ${cur.toLowerCase()}">${cur === 'VND' ? '₫ VND' : 'NT$ TWD'}</span>
              <input
                type="text"
                inputmode="decimal"
                id="tx-amount-input"
                class="amount-input num"
                placeholder="0"
                autocomplete="off"
                value="${u.escapeHtml(txDraft.amountRaw)}"
                required
              >
            </div>
            <div id="tx-amount-preview" style="font-size:12px; color:var(--text-muted); text-align:right; min-height:18px;" class="num">${u.escapeHtml(previewHtml)}</div>
            <div class="quick-amount-row">${quickChips}</div>
          </div>

          <!-- Account Picker -->
          <div class="form-field">
            <label class="form-label">${txDraft.type === 'transfer' ? '轉出帳戶' : '消費 / 入帳帳戶'}</label>
            <div class="account-picker-group">
              <div class="account-group-label">越盾帳戶 (VND)</div>
              <div class="pill-grid">
                ${vndAccounts.map((a) => `
                  <button type="button" class="account-pill ${txDraft.accountId === a.id ? 'selected' : ''}" data-tx-account="${u.escapeHtml(a.id)}">
                    <span class="account-dot" style="background:${u.escapeHtml(a.color)}"></span>
                    <span>${u.escapeHtml(a.name)}</span>
                  </button>
                `).join('')}
              </div>
              <div class="account-group-label">台幣帳戶 (TWD)</div>
              <div class="pill-grid">
                ${twdAccounts.map((a) => `
                  <button type="button" class="account-pill ${txDraft.accountId === a.id ? 'selected' : ''}" data-tx-account="${u.escapeHtml(a.id)}">
                    <span class="account-dot" style="background:${u.escapeHtml(a.color)}"></span>
                    <span>${u.escapeHtml(a.name)}</span>
                  </button>
                `).join('')}
              </div>
            </div>
          </div>

          ${txDraft.type === 'transfer' ? `
            <div class="form-field">
              <label class="form-label">轉入帳戶（僅限同為 ${cur} 帳戶）</label>
              <div class="pill-grid">
                ${sameCurrencyTargets.length ? sameCurrencyTargets.map((a) => `
                  <button type="button" class="account-pill ${txDraft.toAccountId === a.id ? 'selected' : ''}" data-tx-to-account="${u.escapeHtml(a.id)}">
                    <span class="account-dot" style="background:${u.escapeHtml(a.color)}"></span>
                    <span>${u.escapeHtml(a.name)}</span>
                  </button>
                `).join('') : '<div style="font-size:13px; color:var(--danger);">此幣別至少需要 2 個帳戶才能互轉</div>'}
              </div>
            </div>
          ` : `
            <div class="form-field">
              <label class="form-label">分類</label>
              <div class="category-grid">
                ${cats.map((c) => `
                  <button type="button" class="category-btn ${txDraft.categoryId === c.id ? 'selected' : ''}" data-tx-category="${u.escapeHtml(c.id)}">
                    <span class="category-emoji">${u.escapeHtml(c.icon)}</span>
                    <span>${u.escapeHtml(c.name)}</span>
                  </button>
                `).join('')}
              </div>
            </div>
          `}

          <!-- Date & Note -->
          <div class="form-field">
            <label class="form-label" for="tx-date-input">日期</label>
            <div class="date-row">
              <input type="date" id="tx-date-input" class="text-input" style="flex:1;" value="${u.escapeHtml(txDraft.date)}" required>
              <button type="button" class="btn btn-secondary btn-sm" data-tx-date="today">今天</button>
              <button type="button" class="btn btn-secondary btn-sm" data-tx-date="yesterday">昨天</button>
            </div>
          </div>

          <div class="form-field">
            <label class="form-label" for="tx-note-input">備註（選填）</label>
            <input type="text" id="tx-note-input" class="text-input" placeholder="例如：午餐河粉、Grab 車資、全聯採買..." value="${u.escapeHtml(txDraft.note)}">
          </div>
        </form>

        <div class="modal-footer">
          ${txDraft.isEdit ? `
            <button type="button" class="btn btn-danger-outline" style="margin-right:auto;" data-action="delete-current-tx">刪除</button>
            <button type="button" class="btn btn-secondary" data-action="close-modal">取消</button>
            <button type="button" class="btn btn-primary" data-action="save-tx" data-continue="false">儲存變更</button>
          ` : `
            <button type="button" class="btn btn-secondary" data-action="save-tx" data-continue="true">儲存並再記一筆</button>
            <button type="button" class="btn btn-primary" data-action="save-tx" data-continue="false">儲存紀錄</button>
          `}
        </div>
      </div>
    `;

    openModal(html);
  }

  async function handleSaveTransaction(continueAdding) {
    if (!txDraft) return;
    const u = LedgerApp.utils;
    const acc = getAccountById(txDraft.accountId);
    if (!acc) {
      showToast('請選擇一個帳戶', 'danger');
      return;
    }

    const parsed = u.evaluateAmountExpression(txDraft.amountRaw);
    const amount = u.roundCurrencyAmount(parsed, acc.currency);
    if (!Number.isFinite(amount) || amount <= 0) {
      showToast('請輸入大於 0 的有效金額', 'danger');
      const inp = document.getElementById('tx-amount-input');
      if (inp) inp.focus();
      return;
    }

    if (txDraft.type === 'transfer') {
      const toAcc = getAccountById(txDraft.toAccountId);
      if (!toAcc || toAcc.id === acc.id || toAcc.currency !== acc.currency) {
        showToast('請選擇同幣別的轉入帳戶', 'danger');
        return;
      }
    }

    const now = Date.now();
    const record = {
      id: txDraft.id || u.generateId('tx'),
      type: txDraft.type,
      currency: acc.currency,
      amount,
      accountId: acc.id,
      toAccountId: txDraft.type === 'transfer' ? txDraft.toAccountId : null,
      categoryId: txDraft.type === 'transfer' ? null : txDraft.categoryId,
      date: txDraft.date || u.todayISO(),
      note: (txDraft.note || '').trim(),
      createdAt: txDraft.createdAt || now,
      updatedAt: now
    };

    await LedgerApp.db.putTransaction(record);
    await LedgerApp.db.setSetting('lastAccountId', acc.id);
    if (record.type !== 'transfer' && record.categoryId) {
      const nextMap = Object.assign({}, (appState.settings && appState.settings.lastCategoryByType) || {});
      nextMap[record.type] = record.categoryId;
      await LedgerApp.db.setSetting('lastCategoryByType', nextMap);
    }

    appState = await LedgerApp.db.getAll();
    const txMonth = u.monthKeyFromDate(record.date);

    // Real-time budget alert check for expenses
    let triggeredAlert = null;
    if (record.type === 'expense') {
      const statuses = LedgerApp.analytics.computeBudgetStatuses(
        record.currency,
        appState.budgets,
        appState.transactions,
        appState.categories,
        txMonth
      );
      const relevant = statuses.filter(
        (b) => (b.isOverall || b.categoryId === record.categoryId) && (b.status === 'exceeded' || b.status === 'warning')
      );
      if (relevant.length) {
        relevant.sort((a, b) => (a.status === 'exceeded' ? -1 : 1) - (b.status === 'exceeded' ? -1 : 1));
        triggeredAlert = relevant[0];
      }
    }

    renderApp();

    if (triggeredAlert) {
      if (triggeredAlert.status === 'exceeded') {
        showToast(`🚨 提醒：${triggeredAlert.label}已超支（${triggeredAlert.pct.toFixed(0)}%）！`, 'danger');
      } else {
        showToast(`⚠️ 提醒：${triggeredAlert.label}已達預算 ${triggeredAlert.pct.toFixed(0)}%！`, 'warning');
      }
    } else {
      showToast(txDraft.isEdit ? '已更新帳目紀錄' : `已記帳 ${u.formatCurrency(record.amount, record.currency)}`, 'success');
    }

    if (continueAdding && !txDraft.isEdit) {
      txDraft.amountRaw = '';
      txDraft.note = '';
      renderTxModal();
      setTimeout(() => {
        const inp = document.getElementById('tx-amount-input');
        if (inp) inp.focus();
      }, 30);
    } else {
      closeModal();
    }
  }

  async function handleDeleteCurrentTx() {
    if (!txDraft || !txDraft.id) return;
    if (!global.confirm('確定要刪除這筆帳目紀錄嗎？')) return;
    await LedgerApp.db.deleteTransaction(txDraft.id);
    appState = await LedgerApp.db.getAll();
    closeModal();
    renderApp();
    showToast('已刪除該筆紀錄', 'success');
  }

  function openBudgetModal(currency, existingBudget) {
    const u = LedgerApp.utils;
    const cur = existingBudget ? existingBudget.currency : (currency || 'VND');
    const expCats = appState.categories.filter((c) => c.type === 'expense');
    const selectedCat = existingBudget ? existingBudget.categoryId : '__ALL__';
    const limitVal = existingBudget ? existingBudget.limit : '';
    const thresholdPct = existingBudget ? Math.round((existingBudget.alertThreshold || 0.8) * 100) : 80;

    openModal(`
      <div class="modal-panel">
        <div class="modal-header">
          <h3 class="modal-title">${existingBudget ? '編輯' : '新增'}${cur === 'VND' ? '越盾 (VND)' : '台幣 (TWD)'}每月預算</h3>
          <button type="button" class="icon-btn" data-action="close-modal" aria-label="關閉">✕</button>
        </div>
        <form id="budget-form" class="modal-body" data-id="${u.escapeHtml(existingBudget ? existingBudget.id : '')}" data-currency="${cur}">
          <div class="form-field">
            <label class="form-label" for="budget-cat-select">預算範圍</label>
            <select id="budget-cat-select" class="text-input">
              <option value="__ALL__" ${selectedCat === '__ALL__' ? 'selected' : ''}>${cur === 'VND' ? '🇻🇳 越盾每月總預算' : '🇹🇼 台幣每月總預算'}</option>
              ${expCats.map((c) => `<option value="${u.escapeHtml(c.id)}" ${selectedCat === c.id ? 'selected' : ''}>${u.escapeHtml(c.icon)} ${u.escapeHtml(c.name)}</option>`).join('')}
            </select>
          </div>
          <div class="form-field">
            <label class="form-label" for="budget-limit-input">每月預算上限 (${cur === 'VND' ? '₫' : 'NT$'})</label>
            <input type="text" inputmode="decimal" id="budget-limit-input" class="text-input num" placeholder="${cur === 'VND' ? '例如：15000000 或 15m' : '例如：20000'}" value="${u.escapeHtml(limitVal)}" required>
          </div>
          <div class="form-field">
            <label class="form-label" for="budget-threshold-select">預警提醒門檻</label>
            <select id="budget-threshold-select" class="text-input">
              <option value="70" ${thresholdPct === 70 ? 'selected' : ''}>使用達 70% 時黃色預警</option>
              <option value="80" ${thresholdPct === 80 ? 'selected' : ''}>使用達 80% 時黃色預警（建議）</option>
              <option value="90" ${thresholdPct === 90 ? 'selected' : ''}>使用達 90% 時黃色預警</option>
            </select>
          </div>
        </form>
        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" data-action="close-modal">取消</button>
          <button type="button" class="btn btn-primary" data-action="save-budget">儲存預算</button>
        </div>
      </div>
    `);
  }

  async function handleSaveBudget() {
    const u = LedgerApp.utils;
    const form = document.getElementById('budget-form');
    if (!form) return;
    const currency = form.getAttribute('data-currency') || 'VND';
    const existingId = form.getAttribute('data-id');
    const categoryId = document.getElementById('budget-cat-select').value;
    const rawLimit = document.getElementById('budget-limit-input').value;
    const threshold = Number(document.getElementById('budget-threshold-select').value) / 100;

    const parsed = u.evaluateAmountExpression(rawLimit);
    const limit = u.roundCurrencyAmount(parsed, currency);
    if (!Number.isFinite(limit) || limit <= 0) {
      showToast('請輸入大於 0 的預算上限金額', 'danger');
      return;
    }

    // Prevent duplicate budget for same currency + category
    const duplicate = appState.budgets.find(
      (b) => b.currency === currency && b.categoryId === categoryId && b.id !== existingId
    );
    const id = existingId || (duplicate ? duplicate.id : u.generateId('bdg'));

    await LedgerApp.db.putBudget({
      id,
      currency,
      categoryId,
      limit,
      alertThreshold: threshold || 0.8
    });

    appState = await LedgerApp.db.getAll();
    closeModal();
    renderApp();
    showToast('已儲存每月預算設定', 'success');
  }

  function openAccountModal(existingAccount) {
    const u = LedgerApp.utils;
    const acc = existingAccount || null;
    const colors = ['#D97706', '#2563EB', '#15803D', '#0284C7', '#DC2626', '#4F46E5', '#E11D48', '#0F766E', '#7C3AED'];
    const selectedColor = acc ? acc.color : '#0F766E';

    openModal(`
      <div class="modal-panel">
        <div class="modal-header">
          <h3 class="modal-title">${acc ? '編輯帳戶設定' : '新增消費帳戶'}</h3>
          <button type="button" class="icon-btn" data-action="close-modal" aria-label="關閉">✕</button>
        </div>
        <form id="account-form" class="modal-body" data-id="${u.escapeHtml(acc ? acc.id : '')}">
          <div class="form-field">
            <label class="form-label" for="acc-name-input">帳戶名稱</label>
            <input type="text" id="acc-name-input" class="text-input" placeholder="例如：越盾儲蓄帳戶" value="${u.escapeHtml(acc ? acc.name : '')}" required>
          </div>
          <div class="form-field">
            <label class="form-label" for="acc-currency-select">幣別</label>
            <select id="acc-currency-select" class="text-input" ${acc ? 'disabled' : ''}>
              <option value="VND" ${!acc || acc.currency === 'VND' ? 'selected' : ''}>越盾 (VND ₫)</option>
              <option value="TWD" ${acc && acc.currency === 'TWD' ? 'selected' : ''}>台幣 (TWD NT$)</option>
            </select>
          </div>
          <div class="form-field">
            <label class="form-label" for="acc-balance-input">期初餘額（開始記帳前的帳戶餘額）</label>
            <input type="text" inputmode="decimal" id="acc-balance-input" class="text-input num" placeholder="0" value="${u.escapeHtml(acc ? acc.initialBalance : 0)}">
          </div>
          <div class="form-field">
            <label class="form-label">識別色彩</label>
            <div class="pill-grid">
              ${colors.map((c) => `
                <label style="cursor:pointer;">
                  <input type="radio" name="acc-color" value="${c}" ${selectedColor === c ? 'checked' : ''} style="display:none;">
                  <span class="account-pill" style="padding:8px; ${selectedColor === c ? 'border-color:var(--text);' : ''}">
                    <span class="account-dot" style="width:18px; height:18px; background:${c};"></span>
                  </span>
                </label>
              `).join('')}
            </div>
          </div>
        </form>
        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" data-action="close-modal">取消</button>
          <button type="button" class="btn btn-primary" data-action="save-account">儲存帳戶</button>
        </div>
      </div>
    `);
  }

  async function handleSaveAccount() {
    const u = LedgerApp.utils;
    const form = document.getElementById('account-form');
    if (!form) return;
    const existingId = form.getAttribute('data-id');
    const existing = existingId ? appState.accounts.find((a) => a.id === existingId) : null;

    const name = document.getElementById('acc-name-input').value.trim();
    if (!name) {
      showToast('請輸入帳戶名稱', 'danger');
      return;
    }

    const currency = existing ? existing.currency : document.getElementById('acc-currency-select').value;
    const rawBal = document.getElementById('acc-balance-input').value.trim();
    const parsedBal = rawBal === '' ? 0 : u.evaluateAmountExpression(rawBal);
    if (!Number.isFinite(parsedBal)) {
      showToast('期初餘額格式無效', 'danger');
      return;
    }

    const checkedColor = form.querySelector('input[name="acc-color"]:checked');
    const color = checkedColor ? checkedColor.value : (existing ? existing.color : '#0F766E');

    const record = {
      id: existing ? existing.id : u.generateId('acc'),
      name,
      shortLabel: name.slice(0, 8),
      currency,
      type: existing ? existing.type : 'bank',
      initialBalance: u.roundCurrencyAmount(parsedBal, currency),
      color,
      order: existing ? existing.order : appState.accounts.length + 1,
      archived: false
    };

    await LedgerApp.db.putAccount(record);
    appState = await LedgerApp.db.getAll();
    closeModal();
    renderApp();
    showToast(`已儲存帳戶「${record.name}」`, 'success');
  }

  function openCategoryModal() {
    openModal(`
      <div class="modal-panel">
        <div class="modal-header">
          <h3 class="modal-title">新增自訂分類</h3>
          <button type="button" class="icon-btn" data-action="close-modal" aria-label="關閉">✕</button>
        </div>
        <form id="category-form" class="modal-body">
          <div class="form-field">
            <label class="form-label" for="cat-type-select">類型</label>
            <select id="cat-type-select" class="text-input">
              <option value="expense">支出分類</option>
              <option value="income">收入分類</option>
            </select>
          </div>
          <div class="form-field">
            <label class="form-label" for="cat-name-input">分類名稱</label>
            <input type="text" id="cat-name-input" class="text-input" placeholder="例如：寵物用品、健身房..." required>
          </div>
          <div class="form-field">
            <label class="form-label" for="cat-icon-input">圖示 (Emoji)</label>
            <input type="text" id="cat-icon-input" class="text-input" value="🏷️" maxlength="4">
          </div>
        </form>
        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" data-action="close-modal">取消</button>
          <button type="button" class="btn btn-primary" data-action="save-category">新增分類</button>
        </div>
      </div>
    `);
  }

  async function handleSaveCategory() {
    const u = LedgerApp.utils;
    const type = document.getElementById('cat-type-select').value;
    const name = document.getElementById('cat-name-input').value.trim();
    const icon = document.getElementById('cat-icon-input').value.trim() || '🏷️';
    if (!name) {
      showToast('請輸入分類名稱', 'danger');
      return;
    }

    const palette = ['#0F766E', '#2563EB', '#EA580C', '#7C3AED', '#DB2777', '#16A34A', '#D97706'];
    const color = palette[appState.categories.length % palette.length];

    await LedgerApp.db.putCategory({
      id: u.generateId('cat-custom'),
      name,
      type,
      icon,
      color,
      order: appState.categories.length + 1
    });

    appState = await LedgerApp.db.getAll();
    closeModal();
    renderApp();
    showToast(`已新增分類「${name}」`, 'success');
  }

  function openJsonImportPreview(parsed) {
    openModal(`
      <div class="modal-panel">
        <div class="modal-header">
          <h3 class="modal-title">確認還原 JSON 備份</h3>
          <button type="button" class="icon-btn" data-action="close-modal" aria-label="關閉">✕</button>
        </div>
        <div class="modal-body">
          <div style="font-size:14px; line-height:1.7;">
            已讀取備份檔案內容：<br>
            • 帳戶：<strong>${parsed.accounts.length}</strong> 個<br>
            • 交易紀錄：<strong>${parsed.transactions.length}</strong> 筆<br>
            • 預算設定：<strong>${parsed.budgets.length}</strong> 項
          </div>
          <div style="font-size:12.5px; color:var(--text-muted);">
            「合併匯入」會保留現有資料並補上備份檔中的紀錄；「完全覆蓋」則會以備份檔內容取代目前所有資料。
          </div>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" data-action="close-modal">取消</button>
          <button type="button" class="btn btn-secondary" id="btn-json-merge">合併匯入</button>
          <button type="button" class="btn btn-primary" id="btn-json-replace">完全覆蓋還原</button>
        </div>
      </div>
    `);

    document.getElementById('btn-json-merge').addEventListener('click', async () => {
      appState = await LedgerApp.db.mergeData(parsed);
      closeModal();
      renderApp();
      showToast(`已合併匯入 ${parsed.transactions.length} 筆交易紀錄`, 'success');
    });

    document.getElementById('btn-json-replace').addEventListener('click', async () => {
      appState = await LedgerApp.db.replaceAllData(parsed);
      applyTheme((appState.settings && appState.settings.theme) || 'light');
      closeModal();
      renderApp();
      showToast('已完整還原備份資料', 'success');
    });
  }

  function bindGlobalEvents() {
    const u = LedgerApp.utils;

    // Click delegation
    document.addEventListener('click', async (event) => {
      const target = event.target.closest('button, [data-action], [data-view]');
      if (!target) {
        if (event.target.id === 'modal-root') closeModal();
        return;
      }

      // Navigation views
      const viewName = target.getAttribute('data-view');
      if (viewName && VIEW_TITLES[viewName]) {
        uiState.view = viewName;
        renderApp();
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      // Transaction Modal internal selectors
      const txType = target.getAttribute('data-tx-type');
      if (txType && txDraft) {
        txDraft.type = txType;
        renderTxModal();
        return;
      }

      const txAcc = target.getAttribute('data-tx-account');
      if (txAcc && txDraft) {
        txDraft.accountId = txAcc;
        renderTxModal();
        return;
      }

      const txToAcc = target.getAttribute('data-tx-to-account');
      if (txToAcc && txDraft) {
        txDraft.toAccountId = txToAcc;
        renderTxModal();
        return;
      }

      const txCat = target.getAttribute('data-tx-category');
      if (txCat && txDraft) {
        txDraft.categoryId = txCat;
        renderTxModal();
        return;
      }

      const txDate = target.getAttribute('data-tx-date');
      if (txDate && txDraft) {
        txDraft.date = txDate === 'today' ? u.todayISO() : u.yesterdayISO();
        const inp = document.getElementById('tx-date-input');
        if (inp) inp.value = txDraft.date;
        return;
      }

      const quickOp = target.getAttribute('data-tx-quick');
      if (quickOp && txDraft) {
        const acc = getAccountById(txDraft.accountId);
        const cur = acc ? acc.currency : 'VND';
        const currentVal = u.evaluateAmountExpression(txDraft.amountRaw);
        const safeCurrent = Number.isFinite(currentVal) && currentVal > 0 ? currentVal : 0;

        if (quickOp === 'clear') {
          txDraft.amountRaw = '';
        } else if (quickOp === 'mul1000') {
          txDraft.amountRaw = safeCurrent > 0 ? String(Math.round(safeCurrent * 1000)) : '1000';
        } else if (quickOp.startsWith('add:')) {
          const delta = Number(quickOp.split(':')[1]) || 0;
          txDraft.amountRaw = String(u.roundCurrencyAmount(safeCurrent + delta, cur));
        }

        const inp = document.getElementById('tx-amount-input');
        const preview = document.getElementById('tx-amount-preview');
        if (inp) {
          inp.value = txDraft.amountRaw;
          inp.focus();
        }
        if (preview) {
          const val = u.evaluateAmountExpression(txDraft.amountRaw);
          preview.textContent = txDraft.amountRaw && Number.isFinite(val) && val > 0
            ? `= ${u.formatCurrency(u.roundCurrencyAmount(val, cur), cur)}`
            : '';
        }
        return;
      }

      // General Actions
      const action = target.getAttribute('data-action');
      if (!action) return;

      if (action === 'open-quick-add') {
        openTxModal();
      } else if (action === 'quick-add-account') {
        openTxModal({ accountId: target.getAttribute('data-id') });
      } else if (action === 'edit-tx') {
        const tx = appState.transactions.find((t) => t.id === target.getAttribute('data-id'));
        if (tx) openTxModal({ tx });
      } else if (action === 'close-modal') {
        closeModal();
      } else if (action === 'save-tx') {
        await handleSaveTransaction(target.getAttribute('data-continue') === 'true');
      } else if (action === 'delete-current-tx') {
        await handleDeleteCurrentTx();
      } else if (action === 'prev-month') {
        uiState.monthKey = u.shiftMonthKey(uiState.monthKey, -1);
        renderApp();
      } else if (action === 'next-month') {
        uiState.monthKey = u.shiftMonthKey(uiState.monthKey, 1);
        renderApp();
      } else if (action === 'reset-month') {
        uiState.monthKey = u.todayISO().slice(0, 7);
        renderApp();
      } else if (action === 'toggle-theme') {
        const next = (appState.settings && appState.settings.theme) === 'dark' ? 'light' : 'dark';
        await LedgerApp.db.setSetting('theme', next);
        appState.settings.theme = next;
        applyTheme(next);
      } else if (action === 'filter-account') {
        uiState.filters = {
          currency: 'ALL',
          accountId: target.getAttribute('data-id'),
          type: 'ALL',
          categoryId: 'ALL',
          search: ''
        };
        uiState.view = 'ledger';
        renderApp();
      } else if (action === 'filter-category') {
        uiState.filters = {
          currency: target.getAttribute('data-currency') || 'ALL',
          accountId: 'ALL',
          type: 'expense',
          categoryId: target.getAttribute('data-id'),
          search: ''
        };
        uiState.view = 'ledger';
        renderApp();
      } else if (action === 'reset-filters') {
        uiState.filters = { currency: 'ALL', accountId: 'ALL', type: 'ALL', categoryId: 'ALL', search: '' };
        renderApp();
      } else if (action === 'set-report-currency') {
        uiState.reportCurrency = target.getAttribute('data-currency');
        renderApp();
      } else if (action === 'set-budget-currency') {
        uiState.budgetCurrency = target.getAttribute('data-currency');
        renderApp();
      } else if (action === 'open-budget-modal') {
        openBudgetModal(target.getAttribute('data-currency'));
      } else if (action === 'edit-budget') {
        const b = appState.budgets.find((x) => x.id === target.getAttribute('data-id'));
        if (b) openBudgetModal(b.currency, b);
      } else if (action === 'save-budget') {
        await handleSaveBudget();
      } else if (action === 'delete-budget') {
        const id = target.getAttribute('data-id');
        if (global.confirm('確定要刪除此預算設定嗎？')) {
          await LedgerApp.db.deleteBudget(id);
          appState = await LedgerApp.db.getAll();
          renderApp();
          showToast('已刪除預算設定', 'success');
        }
      } else if (action === 'open-account-modal') {
        openAccountModal(null);
      } else if (action === 'edit-account') {
        const acc = appState.accounts.find((a) => a.id === target.getAttribute('data-id'));
        if (acc) openAccountModal(acc);
      } else if (action === 'save-account') {
        await handleSaveAccount();
      } else if (action === 'open-category-modal') {
        openCategoryModal();
      } else if (action === 'save-category') {
        await handleSaveCategory();
      } else if (action === 'delete-category') {
        const id = target.getAttribute('data-id');
        if (global.confirm('確定要刪除此自訂分類嗎？')) {
          await LedgerApp.db.deleteCategory(id);
          appState = await LedgerApp.db.getAll();
          renderApp();
          showToast('已刪除自訂分類', 'success');
        }
      } else if (action === 'export-json') {
        const stamp = u.todayISO().replace(/-/g, '');
        const json = LedgerApp.backup.buildJsonBackup(appState);
        LedgerApp.backup.downloadFile(`my-ledger-backup-${stamp}.json`, json, 'application/json;charset=utf-8');
        showToast('已匯出 JSON 完整備份檔', 'success');
      } else if (action === 'trigger-import-json') {
        document.getElementById('import-json-input').click();
      } else if (action === 'export-csv') {
        const stamp = u.todayISO().replace(/-/g, '');
        const csv = LedgerApp.backup.buildCsvExport(appState.transactions, appState.accounts, appState.categories);
        LedgerApp.backup.downloadFile(`my-ledger-transactions-${stamp}.csv`, csv, 'text/csv;charset=utf-8');
        showToast('已匯出 Excel 相容 CSV 報表', 'success');
      } else if (action === 'trigger-import-csv') {
        document.getElementById('import-csv-input').click();
      } else if (action === 'sync-now') {
        await handleSyncNow(false);
      } else if (action === 'open-cloud-unlock') {
        openCloudUnlockModal();
      } else if (action === 'submit-cloud-unlock') {
        await handleCloudUnlockSubmit();
      } else if (action === 'copy-bookmark-url') {
        const url = LedgerApp.db.buildBookmarkUrl();
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(url);
            showToast('已複製專屬免重輸密碼網址！加入書籤或手機主畫面即可自動登入同步。', 'success');
          } else {
            global.prompt('請複製以下專屬網址加入書籤或手機主畫面：', url);
          }
        } catch (_) {
          global.prompt('請複製以下專屬網址加入書籤或手機主畫面：', url);
        }
      } else if (action === 'logout-cloud') {
        if (global.confirm('確定要清除此裝置記住的雲端密碼嗎？（雲端帳本資料不會被刪除）')) {
          LedgerApp.db.clearPasscode();
          if (global.location && global.location.hash && global.location.hash.includes('pass=')) {
            history.replaceState(null, '', global.location.pathname + global.location.search);
          }
          await LedgerApp.db.syncNow();
          renderApp();
          showToast('已登出此裝置的雲端同步', 'success');
        }
      } else if (action === 'reset-all-data') {
        if (global.confirm('確定要清空所有交易與預算，並重設為 7 個初始帳戶嗎？建議先匯出 JSON 備份！')) {
          appState = await LedgerApp.db.resetToDefaults();
          renderApp();
          showToast('已重設為初始帳本', 'success');
        }
      }
    });

    // Input & change listeners (filters & modal live bindings)
    document.addEventListener('input', (event) => {
      const el = event.target;
      if (el.id === 'tx-amount-input' && txDraft) {
        txDraft.amountRaw = el.value;
        const acc = getAccountById(txDraft.accountId);
        const cur = acc ? acc.currency : 'VND';
        const val = u.evaluateAmountExpression(txDraft.amountRaw);
        const preview = document.getElementById('tx-amount-preview');
        if (preview) {
          preview.textContent = txDraft.amountRaw && Number.isFinite(val) && val > 0
            ? `= ${u.formatCurrency(u.roundCurrencyAmount(val, cur), cur)}`
            : (txDraft.amountRaw ? '格式不完整...' : '');
        }
      } else if (el.id === 'tx-note-input' && txDraft) {
        txDraft.note = el.value;
      } else if (el.id === 'tx-date-input' && txDraft) {
        txDraft.date = el.value;
      } else if (el.hasAttribute('data-filter')) {
        const key = el.getAttribute('data-filter');
        uiState.filters[key] = el.value;
        if (key === 'search') {
          const caret = el.selectionStart;
          renderApp();
          const newInput = document.querySelector('[data-filter="search"]');
          if (newInput) {
            newInput.focus();
            try { newInput.setSelectionRange(caret, caret); } catch (_) {}
          }
        } else {
          renderApp();
        }
      }
    });

    document.addEventListener('change', (event) => {
      const el = event.target;
      if (el.name === 'acc-color') {
        document.querySelectorAll('#account-form input[name="acc-color"]').forEach((radio) => {
          const pill = radio.nextElementSibling;
          if (pill) pill.style.borderColor = radio.checked ? 'var(--text)' : 'var(--border)';
        });
      }
    });

    // Keyboard shortcuts
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        const root = document.getElementById('modal-root');
        if (root && !root.classList.contains('hidden')) {
          closeModal();
        }
      } else if (event.key === 'Enter' && txDraft && event.target && event.target.id === 'tx-amount-input') {
        event.preventDefault();
        handleSaveTransaction(false);
      } else if (event.key === 'Enter' && event.target && event.target.id === 'cloud-pass-input') {
        event.preventDefault();
        handleCloudUnlockSubmit();
      }
    });

    // File Import handlers
    const jsonInput = document.getElementById('import-json-input');
    if (jsonInput) {
      jsonInput.addEventListener('change', async (event) => {
        const file = event.target.files && event.target.files[0];
        event.target.value = '';
        if (!file) return;
        try {
          const text = await file.text();
          const parsed = LedgerApp.backup.parseJsonBackup(text);
          openJsonImportPreview(parsed);
        } catch (err) {
          showToast(err.message || '讀取 JSON 備份失敗', 'danger');
        }
      });
    }

    const csvInput = document.getElementById('import-csv-input');
    if (csvInput) {
      csvInput.addEventListener('change', async (event) => {
        const file = event.target.files && event.target.files[0];
        event.target.value = '';
        if (!file) return;
        try {
          const text = await file.text();
          const res = LedgerApp.backup.parseCsvImport(text, appState.accounts, appState.categories);
          if (!res.transactions.length) {
            showToast(res.errors[0] || 'CSV 中沒有可匯入的有效交易', 'danger');
            return;
          }
          appState = await LedgerApp.db.mergeData({ transactions: res.transactions });
          renderApp();
          const skipNote = res.skippedCount ? `（略過 ${res.skippedCount} 列）` : '';
          showToast(`已成功匯入 ${res.transactions.length} 筆 CSV 紀錄${skipNote}`, 'success');
        } catch (err) {
          showToast(err.message || '匯入 CSV 失敗', 'danger');
        }
      });
    }
  }

  function registerServiceWorker() {
    if ('serviceWorker' in navigator && (location.protocol === 'http:' || location.protocol === 'https:')) {
      navigator.serviceWorker.register('./sw.js').catch((err) => {
        console.warn('Service Worker registration skipped:', err);
      });
    }
  }

  async function bootstrap() {
    if (LedgerApp.db.onStatusChange) {
      LedgerApp.db.onStatusChange((info) => {
        updateStorageBadge(info);
        if (info && info.lastSaveError && info.mode === 'disk-file') {
          showToast('⚠️ 無法寫入硬碟（本機伺服器已關閉），請重新開啟「啟動記帳軟體.bat」或先匯出 JSON 備份！', 'danger');
        }
      });
    }
    appState = await LedgerApp.db.init();
    applyTheme((appState.settings && appState.settings.theme) || 'light');
    bindGlobalEvents();
    renderApp();
    registerServiceWorker();

    const info = LedgerApp.db.getStorageInfo();
    if (info.authRequired) {
      openCloudUnlockModal();
    }

    // Auto-sync silently when switching back to the tab or regaining internet
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        const st = LedgerApp.db.getStorageInfo();
        if (st.mode === 'cloud-kv' && !st.authRequired) {
          handleSyncNow(true);
        }
      }
    });

    global.addEventListener('online', () => {
      const st = LedgerApp.db.getStorageInfo();
      if (st.mode === 'cloud-kv' && !st.authRequired) {
        handleSyncNow(true);
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootstrap);
  } else {
    bootstrap();
  }
})(window);
