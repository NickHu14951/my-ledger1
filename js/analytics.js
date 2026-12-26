(function (global) {
  'use strict';

  const LedgerApp = (global.LedgerApp = global.LedgerApp || {});

  function getMonthKey(tx) {
    return (tx && tx.date ? String(tx.date) : '').slice(0, 7);
  }

  /**
   * Computes live balance (all-time) and selected month spending/income per account.
   */
  function computeAccountBalances(accounts, transactions, monthKey) {
    const map = new Map();
    (accounts || []).forEach((acc) => {
      map.set(acc.id, {
        account: acc,
        balance: Number(acc.initialBalance) || 0,
        monthExpense: 0,
        monthIncome: 0,
        txCount: 0
      });
    });

    (transactions || []).forEach((tx) => {
      const amount = Number(tx.amount) || 0;
      const inMonth = !monthKey || getMonthKey(tx) === monthKey;

      if (tx.type === 'expense') {
        const entry = map.get(tx.accountId);
        if (entry) {
          entry.balance -= amount;
          if (inMonth) {
            entry.monthExpense += amount;
            entry.txCount += 1;
          }
        }
      } else if (tx.type === 'income') {
        const entry = map.get(tx.accountId);
        if (entry) {
          entry.balance += amount;
          if (inMonth) {
            entry.monthIncome += amount;
            entry.txCount += 1;
          }
        }
      } else if (tx.type === 'transfer') {
        const from = map.get(tx.accountId);
        const to = map.get(tx.toAccountId);
        if (from && to && from.account.currency === to.account.currency) {
          from.balance -= amount;
          to.balance += amount;
          if (inMonth) {
            from.txCount += 1;
            to.txCount += 1;
          }
        }
      }
    });

    const round = LedgerApp.utils.roundCurrencyAmount;
    const result = [];
    map.forEach((entry) => {
      const c = entry.account.currency;
      entry.balance = round(entry.balance, c);
      entry.monthExpense = round(entry.monthExpense, c);
      entry.monthIncome = round(entry.monthIncome, c);
      result.push(entry);
    });

    return result;
  }

  /**
   * Strictly single-currency summary (never mixes VND & TWD).
   */
  function computeCurrencyMonthSummary(currency, accounts, transactions, monthKey) {
    const accountBalances = computeAccountBalances(accounts, transactions, monthKey)
      .filter((item) => item.account.currency === currency && !item.account.archived);

    const totalBalance = accountBalances.reduce((sum, item) => sum + item.balance, 0);

    let monthExpense = 0;
    let monthIncome = 0;
    let txCount = 0;

    (transactions || []).forEach((tx) => {
      if (tx.currency !== currency) return;
      if (monthKey && getMonthKey(tx) !== monthKey) return;
      const amount = Number(tx.amount) || 0;
      if (tx.type === 'expense') {
        monthExpense += amount;
        txCount += 1;
      } else if (tx.type === 'income') {
        monthIncome += amount;
        txCount += 1;
      }
    });

    const round = LedgerApp.utils.roundCurrencyAmount;
    monthExpense = round(monthExpense, currency);
    monthIncome = round(monthIncome, currency);

    return {
      currency,
      totalBalance: round(totalBalance, currency),
      monthExpense,
      monthIncome,
      monthNet: round(monthIncome - monthExpense, currency),
      txCount,
      accounts: accountBalances
    };
  }

  /**
   * Category breakdown for a single currency and month.
   */
  function computeCategoryBreakdown(currency, transactions, categories, monthKey, txType) {
    const targetType = txType || 'expense';
    const catMap = new Map();
    (categories || []).forEach((c) => catMap.set(c.id, c));

    const totals = new Map();
    let grandTotal = 0;

    (transactions || []).forEach((tx) => {
      if (tx.currency !== currency || tx.type !== targetType) return;
      if (monthKey && getMonthKey(tx) !== monthKey) return;
      const amount = Number(tx.amount) || 0;
      const catId = tx.categoryId || 'uncategorized';
      const prev = totals.get(catId) || { amount: 0, count: 0 };
      prev.amount += amount;
      prev.count += 1;
      totals.set(catId, prev);
      grandTotal += amount;
    });

    const round = LedgerApp.utils.roundCurrencyAmount;
    grandTotal = round(grandTotal, currency);

    const items = [];
    totals.forEach((stat, catId) => {
      const cat = catMap.get(catId) || {
        id: catId,
        name: '未分類',
        icon: '📌',
        color: '#64748B'
      };
      const amt = round(stat.amount, currency);
      items.push({
        categoryId: cat.id,
        name: cat.name,
        icon: cat.icon,
        color: cat.color,
        amount: amt,
        count: stat.count,
        pct: grandTotal > 0 ? (amt / grandTotal) * 100 : 0
      });
    });

    items.sort((a, b) => b.amount - a.amount);
    return { currency, total: grandTotal, items };
  }

  /**
   * 6-month (or N-month) income vs expense trend for a single currency.
   */
  function computeMonthlyTrend(currency, transactions, endMonthKey, monthsCount) {
    const count = monthsCount || 6;
    const keys = LedgerApp.utils.getRecentMonthKeys(endMonthKey, count);
    const bucket = new Map();

    keys.forEach((mk) => {
      bucket.set(mk, {
        monthKey: mk,
        label: LedgerApp.utils.formatShortMonthLabel(mk),
        income: 0,
        expense: 0,
        net: 0
      });
    });

    (transactions || []).forEach((tx) => {
      if (tx.currency !== currency) return;
      const mk = getMonthKey(tx);
      const entry = bucket.get(mk);
      if (!entry) return;
      const amount = Number(tx.amount) || 0;
      if (tx.type === 'expense') entry.expense += amount;
      else if (tx.type === 'income') entry.income += amount;
    });

    const round = LedgerApp.utils.roundCurrencyAmount;
    return keys.map((mk) => {
      const e = bucket.get(mk);
      e.income = round(e.income, currency);
      e.expense = round(e.expense, currency);
      e.net = round(e.income - e.expense, currency);
      return e;
    });
  }

  /**
   * Account spending share for a single currency and month.
   */
  function computeAccountSpending(currency, accounts, transactions, monthKey) {
    const accList = (accounts || []).filter((a) => a.currency === currency && !a.archived);
    const statMap = new Map();
    accList.forEach((a) => {
      statMap.set(a.id, {
        accountId: a.id,
        name: a.name,
        shortLabel: a.shortLabel || a.name,
        color: a.color || '#0F766E',
        amount: 0,
        count: 0
      });
    });

    let total = 0;
    (transactions || []).forEach((tx) => {
      if (tx.currency !== currency || tx.type !== 'expense') return;
      if (monthKey && getMonthKey(tx) !== monthKey) return;
      const amount = Number(tx.amount) || 0;
      const entry = statMap.get(tx.accountId);
      if (entry) {
        entry.amount += amount;
        entry.count += 1;
        total += amount;
      }
    });

    const round = LedgerApp.utils.roundCurrencyAmount;
    total = round(total, currency);

    const items = Array.from(statMap.values()).map((item) => {
      const amt = round(item.amount, currency);
      return Object.assign({}, item, {
        amount: amt,
        pct: total > 0 ? (amt / total) * 100 : 0
      });
    });

    items.sort((a, b) => b.amount - a.amount);
    return { currency, total, items };
  }

  /**
   * Budget utilization and alert states for a single currency and month.
   */
  function computeBudgetStatuses(currency, budgets, transactions, categories, monthKey) {
    const round = LedgerApp.utils.roundCurrencyAmount;
    const catMap = new Map();
    (categories || []).forEach((c) => catMap.set(c.id, c));

    const monthExpenses = (transactions || []).filter(
      (tx) => tx.currency === currency && tx.type === 'expense' && getMonthKey(tx) === monthKey
    );

    const totalSpent = round(
      monthExpenses.reduce((s, tx) => s + (Number(tx.amount) || 0), 0),
      currency
    );

    const spentByCategory = new Map();
    monthExpenses.forEach((tx) => {
      const cid = tx.categoryId || 'uncategorized';
      spentByCategory.set(cid, (spentByCategory.get(cid) || 0) + (Number(tx.amount) || 0));
    });

    const remainDays = LedgerApp.utils.remainingDaysInMonth(monthKey);
    const currencyBudgets = (budgets || []).filter((b) => b.currency === currency && Number(b.limit) > 0);

    const items = currencyBudgets.map((b) => {
      const isOverall = b.categoryId === '__ALL__';
      const cat = isOverall ? null : catMap.get(b.categoryId);
      const spent = round(isOverall ? totalSpent : (spentByCategory.get(b.categoryId) || 0), currency);
      const limit = round(Number(b.limit), currency);
      const threshold = Number(b.alertThreshold) || 0.8;
      const ratio = limit > 0 ? spent / limit : 0;
      const remaining = round(limit - spent, currency);
      let status = 'normal';
      if (ratio >= 1) status = 'exceeded';
      else if (ratio >= threshold) status = 'warning';

      return {
        id: b.id,
        currency,
        categoryId: b.categoryId,
        isOverall,
        label: isOverall ? (currency === 'VND' ? '越盾每月總預算' : '台幣每月總預算') : (cat ? cat.name : '已移除分類'),
        icon: isOverall ? (currency === 'VND' ? '🇻🇳' : '🇹🇼') : (cat ? cat.icon : '📌'),
        spent,
        limit,
        ratio,
        pct: Math.round(ratio * 1000) / 10,
        remaining,
        dailyAllowance: remaining > 0 && remainDays > 0 ? round(remaining / remainDays, currency) : 0,
        remainDays,
        threshold,
        status
      };
    });

    // Overall budget first, then highest utilization first
    items.sort((a, b) => {
      if (a.isOverall !== b.isOverall) return a.isOverall ? -1 : 1;
      return b.ratio - a.ratio;
    });

    return items;
  }

  function filterTransactions(transactions, filters, categories) {
    const f = filters || {};
    const catMap = new Map();
    (categories || []).forEach((c) => catMap.set(c.id, c));
    const searchLower = (f.search || '').trim().toLowerCase();

    return (transactions || [])
      .filter((tx) => {
        if (f.monthKey && getMonthKey(tx) !== f.monthKey) return false;
        if (f.currency && f.currency !== 'ALL' && tx.currency !== f.currency) return false;
        if (f.accountId && f.accountId !== 'ALL') {
          if (tx.accountId !== f.accountId && tx.toAccountId !== f.accountId) return false;
        }
        if (f.type && f.type !== 'ALL' && tx.type !== f.type) return false;
        if (f.categoryId && f.categoryId !== 'ALL' && tx.categoryId !== f.categoryId) return false;
        if (searchLower) {
          const cat = catMap.get(tx.categoryId);
          const hay = `${tx.note || ''} ${cat ? cat.name : ''}`.toLowerCase();
          if (!hay.includes(searchLower)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.date !== b.date) return a.date < b.date ? 1 : -1;
        return (b.createdAt || 0) - (a.createdAt || 0);
      });
  }

  function groupTransactionsByDate(transactions) {
    const map = new Map();
    (transactions || []).forEach((tx) => {
      const date = tx.date || '未知日期';
      if (!map.has(date)) {
        map.set(date, {
          date,
          items: [],
          vndExpense: 0,
          vndIncome: 0,
          twdExpense: 0,
          twdIncome: 0
        });
      }
      const g = map.get(date);
      g.items.push(tx);
      const amt = Number(tx.amount) || 0;
      if (tx.currency === 'VND') {
        if (tx.type === 'expense') g.vndExpense += amt;
        else if (tx.type === 'income') g.vndIncome += amt;
      } else if (tx.currency === 'TWD') {
        if (tx.type === 'expense') g.twdExpense += amt;
        else if (tx.type === 'income') g.twdIncome += amt;
      }
    });

    const round = LedgerApp.utils.roundCurrencyAmount;
    const groups = Array.from(map.values());
    groups.forEach((g) => {
      g.vndExpense = round(g.vndExpense, 'VND');
      g.vndIncome = round(g.vndIncome, 'VND');
      g.twdExpense = round(g.twdExpense, 'TWD');
      g.twdIncome = round(g.twdIncome, 'TWD');
    });
    return groups;
  }

  LedgerApp.analytics = {
    computeAccountBalances,
    computeCurrencyMonthSummary,
    computeCategoryBreakdown,
    computeMonthlyTrend,
    computeAccountSpending,
    computeBudgetStatuses,
    filterTransactions,
    groupTransactionsByDate
  };
})(window);
