(function (global) {
  'use strict';

  const LedgerApp = (global.LedgerApp = global.LedgerApp || {});

  function buildJsonBackup(state) {
    return JSON.stringify(
      {
        app: 'MyLedger',
        schemaVersion: 1,
        exportedAt: new Date().toISOString(),
        data: {
          accounts: state.accounts || [],
          categories: state.categories || [],
          transactions: state.transactions || [],
          budgets: state.budgets || [],
          settings: state.settings || {}
        }
      },
      null,
      2
    );
  }

  function parseJsonBackup(jsonText) {
    let parsed;
    try {
      parsed = JSON.parse(jsonText);
    } catch (_) {
      throw new Error('JSON 格式無效，請確認檔案是否完整。');
    }

    const data = parsed && parsed.data ? parsed.data : parsed;
    if (!data || !Array.isArray(data.accounts) || !Array.isArray(data.transactions)) {
      throw new Error('此 JSON 檔案不是有效的記帳備份格式（缺少帳戶或交易紀錄）。');
    }

    const accounts = data.accounts.map((a, idx) => ({
      id: String(a.id || LedgerApp.utils.generateId('acc')),
      name: String(a.name || '未命名帳戶'),
      shortLabel: String(a.shortLabel || a.name || '帳戶'),
      currency: a.currency === 'TWD' ? 'TWD' : 'VND',
      type: a.type === 'cash' ? 'cash' : 'bank',
      initialBalance: Number(a.initialBalance) || 0,
      color: String(a.color || '#0F766E'),
      order: Number(a.order) || idx + 1,
      archived: Boolean(a.archived)
    }));

    const categories = Array.isArray(data.categories) && data.categories.length
      ? data.categories.map((c, idx) => ({
          id: String(c.id || LedgerApp.utils.generateId('cat')),
          name: String(c.name || '未命名分類'),
          type: c.type === 'income' ? 'income' : 'expense',
          icon: String(c.icon || '🧾'),
          color: String(c.color || '#64748B'),
          order: Number(c.order) || idx + 1
        }))
      : LedgerApp.defaults.DEFAULT_CATEGORIES;

    const transactions = data.transactions
      .filter((t) => t && Number(t.amount) > 0 && t.accountId)
      .map((t) => ({
        id: String(t.id || LedgerApp.utils.generateId('tx')),
        type: t.type === 'income' || t.type === 'transfer' ? t.type : 'expense',
        currency: t.currency === 'TWD' ? 'TWD' : 'VND',
        amount: LedgerApp.utils.roundCurrencyAmount(Number(t.amount), t.currency === 'TWD' ? 'TWD' : 'VND'),
        accountId: String(t.accountId),
        toAccountId: t.toAccountId ? String(t.toAccountId) : null,
        categoryId: t.categoryId ? String(t.categoryId) : null,
        date: /^\d{4}-\d{2}-\d{2}$/.test(String(t.date || '')) ? String(t.date) : LedgerApp.utils.todayISO(),
        note: String(t.note || ''),
        createdAt: Number(t.createdAt) || Date.now(),
        updatedAt: Number(t.updatedAt) || Date.now()
      }));

    const budgets = Array.isArray(data.budgets)
      ? data.budgets
          .filter((b) => b && Number(b.limit) > 0)
          .map((b) => ({
            id: String(b.id || LedgerApp.utils.generateId('bdg')),
            currency: b.currency === 'TWD' ? 'TWD' : 'VND',
            categoryId: String(b.categoryId || '__ALL__'),
            limit: Number(b.limit),
            alertThreshold: Number(b.alertThreshold) || 0.8
          }))
      : [];

    return {
      accounts,
      categories,
      transactions,
      budgets,
      settings: data.settings && typeof data.settings === 'object' ? data.settings : {}
    };
  }

  function csvEscape(value) {
    const str = String(value == null ? '' : value);
    if (/[",\r\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  }

  function buildCsvExport(transactions, accounts, categories) {
    const accMap = new Map();
    (accounts || []).forEach((a) => accMap.set(a.id, a.name));
    const catMap = new Map();
    (categories || []).forEach((c) => catMap.set(c.id, c.name));

    const typeLabels = {
      expense: '支出',
      income: '收入',
      transfer: '同幣別轉帳'
    };

    const header = ['日期', '類型', '幣別', '金額', '帳戶', '轉入帳戶', '分類', '備註'];
    const sorted = (transactions || []).slice().sort((a, b) => (a.date < b.date ? 1 : -1));

    const lines = [header.map(csvEscape).join(',')];
    sorted.forEach((tx) => {
      const row = [
        tx.date,
        typeLabels[tx.type] || tx.type,
        tx.currency,
        tx.amount,
        accMap.get(tx.accountId) || tx.accountId,
        tx.toAccountId ? (accMap.get(tx.toAccountId) || tx.toAccountId) : '',
        tx.type === 'transfer' ? '帳戶轉帳' : (catMap.get(tx.categoryId) || ''),
        tx.note || ''
      ];
      lines.push(row.map(csvEscape).join(','));
    });

    // UTF-8 BOM for Microsoft Excel compatibility with Traditional Chinese
    return '\uFEFF' + lines.join('\r\n');
  }

  function parseCsvRows(text) {
    const cleaned = String(text || '').replace(/^\uFEFF/, '');
    const rows = [];
    let row = [];
    let field = '';
    let inQuotes = false;

    for (let i = 0; i < cleaned.length; i += 1) {
      const ch = cleaned[i];
      if (inQuotes) {
        if (ch === '"') {
          if (cleaned[i + 1] === '"') {
            field += '"';
            i += 1;
          } else {
            inQuotes = false;
          }
        } else {
          field += ch;
        }
      } else if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(field);
        field = '';
      } else if (ch === '\r') {
        if (cleaned[i + 1] === '\n') i += 1;
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
      } else if (ch === '\n') {
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
      } else {
        field += ch;
      }
    }

    if (field.length > 0 || row.length > 0) {
      row.push(field);
      rows.push(row);
    }
    return rows.filter((r) => r.some((cell) => cell.trim() !== ''));
  }

  function parseCsvImport(csvText, accounts, categories) {
    const rows = parseCsvRows(csvText);
    if (rows.length < 2) {
      throw new Error('CSV 內容為空或缺少資料列。');
    }

    const accByName = new Map();
    (accounts || []).forEach((a) => {
      accByName.set(a.name.trim().toLowerCase(), a);
      if (a.shortLabel) accByName.set(a.shortLabel.trim().toLowerCase(), a);
      accByName.set(a.id.toLowerCase(), a);
    });

    const catByKey = new Map();
    (categories || []).forEach((c) => {
      catByKey.set(`${c.type}:${c.name.trim().toLowerCase()}`, c);
    });

    const transactions = [];
    const errors = [];

    for (let i = 1; i < rows.length; i += 1) {
      const r = rows[i];
      const dateRaw = (r[0] || '').trim().replace(/\//g, '-');
      const typeRaw = (r[1] || '').trim();
      const currencyRaw = (r[2] || '').trim().toUpperCase();
      const amountRaw = parseFloat(String(r[3] || '').replace(/,/g, ''));
      const accName = (r[4] || '').trim().toLowerCase();
      const toAccName = (r[5] || '').trim().toLowerCase();
      const catName = (r[6] || '').trim().toLowerCase();
      const note = (r[7] || '').trim();

      const acc = accByName.get(accName);
      if (!acc) {
        errors.push(`第 ${i + 1} 列：找不到帳戶「${r[4] || ''}」`);
        continue;
      }

      if (!Number.isFinite(amountRaw) || amountRaw <= 0) {
        errors.push(`第 ${i + 1} 列：金額無效`);
        continue;
      }

      let type = 'expense';
      if (typeRaw === '收入' || typeRaw === 'income') type = 'income';
      else if (typeRaw === '同幣別轉帳' || typeRaw === '轉帳' || typeRaw === 'transfer') type = 'transfer';

      const currency = currencyRaw === 'TWD' || currencyRaw === 'VND' ? currencyRaw : acc.currency;
      if (currency !== acc.currency) {
        errors.push(`第 ${i + 1} 列：幣別與帳戶幣別不符`);
        continue;
      }

      let toAccountId = null;
      if (type === 'transfer') {
        const toAcc = accByName.get(toAccName);
        if (!toAcc || toAcc.currency !== acc.currency || toAcc.id === acc.id) {
          errors.push(`第 ${i + 1} 列：轉入帳戶無效或非同幣別`);
          continue;
        }
        toAccountId = toAcc.id;
      }

      let categoryId = null;
      if (type !== 'transfer') {
        const matchedCat = catByKey.get(`${type}:${catName}`);
        categoryId = matchedCat
          ? matchedCat.id
          : (type === 'income' ? 'cat-inc-other' : 'cat-exp-other');
      }

      const date = /^\d{4}-\d{1,2}-\d{1,2}$/.test(dateRaw)
        ? dateRaw.split('-').map((p, idx) => (idx === 0 ? p : p.padStart(2, '0'))).join('-')
        : LedgerApp.utils.todayISO();

      transactions.push({
        id: LedgerApp.utils.generateId('tx'),
        type,
        currency,
        amount: LedgerApp.utils.roundCurrencyAmount(amountRaw, currency),
        accountId: acc.id,
        toAccountId,
        categoryId,
        date,
        note,
        createdAt: Date.now() + i,
        updatedAt: Date.now() + i
      });
    }

    return {
      transactions,
      skippedCount: errors.length,
      errors
    };
  }

  function downloadFile(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType || 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  LedgerApp.backup = {
    buildJsonBackup,
    parseJsonBackup,
    buildCsvExport,
    parseCsvImport,
    downloadFile
  };
})(window);
