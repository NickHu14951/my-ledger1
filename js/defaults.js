(function (global) {
  'use strict';

  const LedgerApp = (global.LedgerApp = global.LedgerApp || {});

  const DEFAULT_ACCOUNTS = [
    {
      id: 'acc-vnd-cash',
      name: '越盾現金帳戶',
      shortLabel: '越盾現金',
      currency: 'VND',
      type: 'cash',
      initialBalance: 0,
      color: '#D97706',
      order: 1,
      archived: false
    },
    {
      id: 'acc-vnd-mb',
      name: '越盾MB消費帳戶',
      shortLabel: 'MB消費',
      currency: 'VND',
      type: 'bank',
      initialBalance: 0,
      color: '#2563EB',
      order: 2,
      archived: false
    },
    {
      id: 'acc-vnd-vcb',
      name: '越盾VIETCOMBANK帳戶',
      shortLabel: 'VCB',
      currency: 'VND',
      type: 'bank',
      initialBalance: 0,
      color: '#15803D',
      order: 3,
      archived: false
    },
    {
      id: 'acc-vnd-sc',
      name: '越盾渣打帳戶',
      shortLabel: '渣打',
      currency: 'VND',
      type: 'bank',
      initialBalance: 0,
      color: '#0284C7',
      order: 4,
      archived: false
    },
    {
      id: 'acc-vnd-tcb',
      name: '越盾TECHCOMBANK帳戶',
      shortLabel: 'TCB',
      currency: 'VND',
      type: 'bank',
      initialBalance: 0,
      color: '#DC2626',
      order: 5,
      archived: false
    },
    {
      id: 'acc-twd-nick',
      name: 'NICK台幣帳戶',
      shortLabel: 'NICK台幣',
      currency: 'TWD',
      type: 'bank',
      initialBalance: 0,
      color: '#4F46E5',
      order: 6,
      archived: false
    },
    {
      id: 'acc-twd-anna',
      name: 'ANNA台幣帳戶',
      shortLabel: 'ANNA台幣',
      currency: 'TWD',
      type: 'bank',
      initialBalance: 0,
      color: '#E11D48',
      order: 7,
      archived: false
    }
  ];

  const DEFAULT_CATEGORIES = [
    // Expense
    { id: 'cat-exp-food', name: '餐飲美食', type: 'expense', icon: '🍜', color: '#EA580C', order: 1 },
    { id: 'cat-exp-drink', name: '飲品咖啡', type: 'expense', icon: '☕', color: '#92400E', order: 2 },
    { id: 'cat-exp-transport', name: '交通出行', type: 'expense', icon: '🛵', color: '#0284C7', order: 3 },
    { id: 'cat-exp-daily', name: '日常用品', type: 'expense', icon: '🧴', color: '#0F766E', order: 4 },
    { id: 'cat-exp-shopping', name: '購物服飾', type: 'expense', icon: '🛍️', color: '#DB2777', order: 5 },
    { id: 'cat-exp-housing', name: '居住水電', type: 'expense', icon: '🏠', color: '#4F46E5', order: 6 },
    { id: 'cat-exp-fun', name: '娛樂休閒', type: 'expense', icon: '🎬', color: '#7C3AED', order: 7 },
    { id: 'cat-exp-health', name: '醫療保健', type: 'expense', icon: '💊', color: '#16A34A', order: 8 },
    { id: 'cat-exp-travel', name: '旅遊住宿', type: 'expense', icon: '✈️', color: '#0891B2', order: 9 },
    { id: 'cat-exp-gift', name: '人情送禮', type: 'expense', icon: '🎁', color: '#E11D48', order: 10 },
    { id: 'cat-exp-other', name: '其他支出', type: 'expense', icon: '🧾', color: '#64748B', order: 11 },
    // Income
    { id: 'cat-inc-salary', name: '薪資收入', type: 'income', icon: '💼', color: '#15803D', order: 1 },
    { id: 'cat-inc-bonus', name: '獎金紅利', type: 'income', icon: '🎉', color: '#D97706', order: 2 },
    { id: 'cat-inc-invest', name: '投資理財', type: 'income', icon: '📈', color: '#2563EB', order: 3 },
    { id: 'cat-inc-refund', name: '退款返現', type: 'income', icon: '↩️', color: '#0F766E', order: 4 },
    { id: 'cat-inc-other', name: '其他收入', type: 'income', icon: '💰', color: '#64748B', order: 5 }
  ];

  const DEFAULT_SETTINGS = {
    theme: 'light',
    lastAccountId: 'acc-vnd-cash',
    lastCategoryByType: {
      expense: 'cat-exp-food',
      income: 'cat-inc-salary'
    }
  };

  function generateId(prefix) {
    const rand = Math.random().toString(36).slice(2, 8);
    return `${prefix || 'id'}-${Date.now().toString(36)}-${rand}`;
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function toISODate(date) {
    const d = date instanceof Date ? date : new Date();
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  }

  function todayISO() {
    return toISODate(new Date());
  }

  function yesterdayISO() {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    return toISODate(d);
  }

  function monthKeyFromDate(isoDate) {
    if (!isoDate || typeof isoDate !== 'string') return todayISO().slice(0, 7);
    return isoDate.slice(0, 7);
  }

  function shiftMonthKey(monthKey, delta) {
    const parts = String(monthKey).split('-').map(Number);
    const d = new Date(parts[0], (parts[1] || 1) - 1 + delta, 1);
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
  }

  function formatMonthLabel(monthKey) {
    const parts = String(monthKey).split('-');
    return `${parts[0]}年${Number(parts[1])}月`;
  }

  function formatShortMonthLabel(monthKey) {
    const parts = String(monthKey).split('-');
    return `${Number(parts[1])}月`;
  }

  function formatDayHeader(isoDate) {
    const parts = String(isoDate).split('-').map(Number);
    const d = new Date(parts[0], (parts[1] || 1) - 1, parts[2] || 1);
    const weekdays = ['日', '一', '二', '三', '四', '五', '六'];
    const today = todayISO();
    const yesterday = yesterdayISO();
    let suffix = '';
    if (isoDate === today) suffix = ' · 今天';
    else if (isoDate === yesterday) suffix = ' · 昨天';
    return `${parts[1]}月${parts[2]}日 (${weekdays[d.getDay()]})${suffix}`;
  }

  function daysInMonth(monthKey) {
    const parts = String(monthKey).split('-').map(Number);
    return new Date(parts[0], parts[1], 0).getDate();
  }

  function remainingDaysInMonth(monthKey) {
    const now = new Date();
    const currentKey = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}`;
    const totalDays = daysInMonth(monthKey);
    if (monthKey === currentKey) {
      return Math.max(1, totalDays - now.getDate() + 1);
    }
    if (monthKey > currentKey) {
      return totalDays;
    }
    return 0;
  }

  function getRecentMonthKeys(endMonthKey, count) {
    const result = [];
    for (let i = count - 1; i >= 0; i -= 1) {
      result.push(shiftMonthKey(endMonthKey, -i));
    }
    return result;
  }

  function roundCurrencyAmount(amount, currency) {
    const num = Number(amount) || 0;
    if (currency === 'VND') return Math.round(num);
    return Math.round(num * 100) / 100;
  }

  function formatCurrency(amount, currency, options) {
    const opts = options || {};
    const num = Number(amount) || 0;
    const isNeg = num < 0;
    const abs = Math.abs(num);
    const sign = isNeg ? '-' : (opts.showPlus && num > 0 ? '+' : '');

    if (currency === 'VND') {
      const formatted = Math.round(abs).toLocaleString('en-US');
      return `${sign}${formatted} ₫`;
    }

    const hasFraction = Math.abs(abs - Math.round(abs)) > 0.001;
    const formatted = abs.toLocaleString('en-US', {
      minimumFractionDigits: hasFraction ? 2 : 0,
      maximumFractionDigits: 2
    });
    return `${sign}NT$ ${formatted}`;
  }

  function formatCompact(amount, currency) {
    const abs = Math.abs(Number(amount) || 0);
    const sign = amount < 0 ? '-' : '';
    if (abs >= 1e9) return `${sign}${(abs / 1e9).toFixed(1).replace(/\.0$/, '')}B`;
    if (abs >= 1e6) return `${sign}${(abs / 1e6).toFixed(1).replace(/\.0$/, '')}M`;
    if (abs >= 1e3) return `${sign}${(abs / 1e3).toFixed(abs >= 1e4 ? 0 : 1).replace(/\.0$/, '')}k`;
    return `${sign}${currency === 'VND' ? Math.round(abs) : Math.round(abs * 100) / 100}`;
  }

  /**
   * Safely parses simple numeric expressions without eval.
   * Supports commas, +, -, *, /, and k/m shorthand (e.g. "50k+15k" => 65000, "1.5m" => 1500000).
   */
  function evaluateAmountExpression(raw) {
    if (typeof raw === 'number') return Number.isFinite(raw) ? raw : NaN;
    const cleaned = String(raw || '').replace(/,/g, '').replace(/\s+/g, '').toLowerCase();
    if (!cleaned) return NaN;

    const tokens = [];
    let i = 0;
    while (i < cleaned.length) {
      const ch = cleaned[i];
      if ((ch >= '0' && ch <= '9') || ch === '.') {
        let numStr = '';
        let dots = 0;
        while (i < cleaned.length && ((cleaned[i] >= '0' && cleaned[i] <= '9') || cleaned[i] === '.')) {
          if (cleaned[i] === '.') dots += 1;
          if (dots > 1) return NaN;
          numStr += cleaned[i];
          i += 1;
        }
        let val = parseFloat(numStr);
        if (!Number.isFinite(val)) return NaN;
        if (i < cleaned.length && (cleaned[i] === 'k' || cleaned[i] === 'm')) {
          val *= cleaned[i] === 'k' ? 1000 : 1000000;
          i += 1;
        }
        tokens.push({ type: 'num', value: val });
      } else if (ch === '+' || ch === '-' || ch === '*' || ch === '/') {
        tokens.push({ type: 'op', value: ch });
        i += 1;
      } else {
        return NaN;
      }
    }

    if (tokens.length === 0) return NaN;

    // Handle unary + / - at start
    let pos = 0;
    function parseFactor() {
      if (pos >= tokens.length) return NaN;
      let sign = 1;
      while (pos < tokens.length && tokens[pos].type === 'op' && (tokens[pos].value === '+' || tokens[pos].value === '-')) {
        if (tokens[pos].value === '-') sign *= -1;
        pos += 1;
      }
      if (pos >= tokens.length || tokens[pos].type !== 'num') return NaN;
      const v = tokens[pos].value * sign;
      pos += 1;
      return v;
    }

    function parseTerm() {
      let left = parseFactor();
      if (!Number.isFinite(left)) return NaN;
      while (pos < tokens.length && tokens[pos].type === 'op' && (tokens[pos].value === '*' || tokens[pos].value === '/')) {
        const op = tokens[pos].value;
        pos += 1;
        const right = parseFactor();
        if (!Number.isFinite(right)) return NaN;
        if (op === '*') left *= right;
        else {
          if (right === 0) return NaN;
          left /= right;
        }
      }
      return left;
    }

    let result = parseTerm();
    if (!Number.isFinite(result)) return NaN;
    while (pos < tokens.length && tokens[pos].type === 'op' && (tokens[pos].value === '+' || tokens[pos].value === '-')) {
      const op = tokens[pos].value;
      pos += 1;
      const right = parseTerm();
      if (!Number.isFinite(right)) return NaN;
      result = op === '+' ? result + right : result - right;
    }

    if (pos !== tokens.length) return NaN;
    return result;
  }

  LedgerApp.defaults = {
    DEFAULT_ACCOUNTS,
    DEFAULT_CATEGORIES,
    DEFAULT_SETTINGS
  };

  LedgerApp.utils = {
    generateId,
    escapeHtml,
    toISODate,
    todayISO,
    yesterdayISO,
    monthKeyFromDate,
    shiftMonthKey,
    formatMonthLabel,
    formatShortMonthLabel,
    formatDayHeader,
    daysInMonth,
    remainingDaysInMonth,
    getRecentMonthKeys,
    roundCurrencyAmount,
    formatCurrency,
    formatCompact,
    evaluateAmountExpression
  };
})(window);
