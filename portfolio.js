window.PortfolioManager = class {
  /**
   * Initialize a new Portfolio Manager or load existing state
   * @param {number} initialBalance Default starting balance if no state is saved
   */
  constructor(initialBalance = 10000) {
    this.storageKey = 'cryptovision_portfolio';
    this.initialBalance = initialBalance;
    
    if (!this.load()) {
      this.reset(initialBalance, false);
    }
  }

  /**
   * Helper to round monetary amounts to 2 decimal places
   */
  _roundMoney(value) {
    return Math.round(value * 100) / 100;
  }

  /**
   * Helper to round crypto quantities to 8 decimal places
   */
  _roundCrypto(value) {
    return Math.round(value * 100000000) / 100000000;
  }

  /**
   * Buy a cryptocurrency
   * @param {string} symbol e.g., 'BTC'
   * @param {number} price Current price in USD
   * @param {number} amountUSD Amount of USD to spend
   */
  buy(symbol, price, amountUSD) {
    if (this.balance < amountUSD) {
      return { success: false, error: 'Insufficient balance' };
    }
    if (amountUSD <= 0 || price <= 0) {
      return { success: false, error: 'Invalid amount or price' };
    }

    const quantity = this._roundCrypto(amountUSD / price);
    const amountSpent = this._roundMoney(amountUSD);
    
    // Deduct balance
    this.balance = this._roundMoney(this.balance - amountSpent);

    // Initialize position if needed
    if (!this.positions[symbol]) {
      this.positions[symbol] = { quantity: 0, avgEntryPrice: 0, totalInvested: 0 };
    }

    const pos = this.positions[symbol];
    pos.totalInvested = this._roundMoney(pos.totalInvested + amountSpent);
    pos.quantity = this._roundCrypto(pos.quantity + quantity);
    pos.avgEntryPrice = this._roundMoney(pos.totalInvested / pos.quantity);

    const trade = {
      id: Date.now(),
      type: 'BUY',
      symbol,
      price: this._roundMoney(price),
      quantity,
      amountUSD: amountSpent,
      timestamp: new Date().toISOString()
    };
    
    this.trades.push(trade);
    this.save();
    
    return { success: true, trade };
  }

  /**
   * Sell a cryptocurrency
   * @param {string} symbol e.g., 'BTC'
   * @param {number} price Current price in USD
   * @param {number} quantity Amount of crypto to sell
   */
  sell(symbol, price, quantity) {
    const pos = this.positions[symbol];
    if (!pos || pos.quantity < quantity) {
      return { success: false, error: 'Insufficient position quantity' };
    }
    if (quantity <= 0 || price <= 0) {
      return { success: false, error: 'Invalid quantity or price' };
    }

    const amountUSD = this._roundMoney(quantity * price);
    const costBasis = this._roundMoney(quantity * pos.avgEntryPrice);
    const pnl = this._roundMoney(amountUSD - costBasis);
    const pnlPercent = costBasis > 0 ? this._roundMoney((pnl / costBasis) * 100) : 0;

    // Add to balance
    this.balance = this._roundMoney(this.balance + amountUSD);

    // Update position
    pos.quantity = this._roundCrypto(pos.quantity - quantity);
    pos.totalInvested = this._roundMoney(pos.quantity * pos.avgEntryPrice);

    // Clean up empty positions (handling potential floating point imprecision)
    if (pos.quantity <= 0.00000001) {
      delete this.positions[symbol];
    }

    const trade = {
      id: Date.now(),
      type: 'SELL',
      symbol,
      price: this._roundMoney(price),
      quantity,
      amountUSD,
      pnl,
      pnlPercent,
      timestamp: new Date().toISOString()
    };
    
    this.trades.push(trade);
    this.save();
    
    return { success: true, trade };
  }

  /**
   * Sell the entire position for a symbol
   */
  sellAll(symbol, price) {
    const pos = this.positions[symbol];
    if (!pos) {
      return { success: false, error: 'No position found for symbol' };
    }
    return this.sell(symbol, price, pos.quantity);
  }

  /**
   * Get current position for a symbol
   */
  getPosition(symbol) {
    return this.positions[symbol] || null;
  }

  /**
   * Get all open positions
   */
  getAllPositions() {
    return Object.keys(this.positions).map(symbol => ({
      symbol,
      ...this.positions[symbol]
    }));
  }

  /**
   * Calculate total portfolio value based on current prices
   * @param {Object|Map} currentPrices Map or Object of symbol -> currentPrice
   */
  getPortfolioValue(currentPrices) {
    let positionsValue = 0;
    const positionsDetail = [];

    for (const [symbol, pos] of Object.entries(this.positions)) {
      // Handle both Map and Object structures for currentPrices
      let currentPrice = pos.avgEntryPrice; // Fallback
      if (currentPrices instanceof Map && currentPrices.has(symbol)) {
        currentPrice = currentPrices.get(symbol);
      } else if (currentPrices && typeof currentPrices === 'object' && currentPrices[symbol]) {
        currentPrice = currentPrices[symbol];
      }

      const value = this._roundMoney(pos.quantity * currentPrice);
      const pnl = this._roundMoney(value - pos.totalInvested);
      const pnlPercent = pos.totalInvested > 0 ? this._roundMoney((pnl / pos.totalInvested) * 100) : 0;

      positionsValue += value;

      positionsDetail.push({
        symbol,
        quantity: pos.quantity,
        avgEntryPrice: pos.avgEntryPrice,
        currentPrice: this._roundMoney(currentPrice),
        value,
        pnl,
        pnlPercent
      });
    }

    positionsValue = this._roundMoney(positionsValue);
    const totalValue = this._roundMoney(this.balance + positionsValue);
    const totalPnl = this._roundMoney(totalValue - this.totalDeposited);
    const totalPnlPercent = this.totalDeposited > 0 ? this._roundMoney((totalPnl / this.totalDeposited) * 100) : 0;

    return {
      balance: this.balance,
      positionsValue,
      totalValue,
      totalPnl,
      totalPnlPercent,
      positions: positionsDetail
    };
  }

  /**
   * Get recent trades, newest first
   */
  getTradeHistory(limit = 50) {
    return this.trades.slice().reverse().slice(0, limit);
  }

  /**
   * Calculate trading statistics
   */
  getStats() {
    const sellTrades = this.trades.filter(t => t.type === 'SELL');
    const totalCompletedTrades = sellTrades.length;
    
    const winningTrades = sellTrades.filter(t => t.pnl > 0).length;
    const losingTrades = sellTrades.filter(t => t.pnl < 0).length;
    const winRate = totalCompletedTrades > 0 ? this._roundMoney((winningTrades / totalCompletedTrades) * 100) : 0;

    let biggestWin = 0;
    let biggestLoss = 0;
    let totalRealizedPnl = 0;

    for (const trade of sellTrades) {
      totalRealizedPnl += trade.pnl;
      if (trade.pnl > biggestWin) biggestWin = trade.pnl;
      if (trade.pnl < biggestLoss) biggestLoss = trade.pnl;
    }

    const averageTradePnl = totalCompletedTrades > 0 ? this._roundMoney(totalRealizedPnl / totalCompletedTrades) : 0;

    return {
      totalTrades: this.trades.length,
      completedTrades: totalCompletedTrades,
      winningTrades,
      losingTrades,
      winRate,
      biggestWin: this._roundMoney(biggestWin),
      biggestLoss: this._roundMoney(biggestLoss),
      totalRealizedPnl: this._roundMoney(totalRealizedPnl),
      averageTradePnl
    };
  }

  /**
   * Reset portfolio to initial state
   */
  reset(initialBalance = 10000, saveState = true) {
    this.balance = initialBalance;
    this.positions = {};
    this.trades = [];
    this.totalDeposited = initialBalance;
    
    if (saveState) {
      this.save();
    }
  }

  /**
   * Save state to localStorage
   */
  save() {
    try {
      const state = {
        balance: this.balance,
        positions: this.positions,
        trades: this.trades,
        totalDeposited: this.totalDeposited
      };
      localStorage.setItem(this.storageKey, JSON.stringify(state));
      return true;
    } catch (error) {
      console.error('Failed to save portfolio state:', error);
      return false;
    }
  }

  /**
   * Load state from localStorage
   */
  load() {
    try {
      const data = localStorage.getItem(this.storageKey);
      if (data) {
        const state = JSON.parse(data);
        this.balance = state.balance ?? this.initialBalance;
        this.positions = state.positions || {};
        this.trades = state.trades || [];
        this.totalDeposited = state.totalDeposited ?? this.balance;
        return true;
      }
    } catch (error) {
      console.error('Failed to load portfolio state:', error);
    }
    return false;
  }

  /**
   * Export portfolio as JSON string
   */
  exportData() {
    return JSON.stringify({
      balance: this.balance,
      positions: this.positions,
      trades: this.trades,
      totalDeposited: this.totalDeposited
    });
  }

  /**
   * Import portfolio from JSON string
   */
  importData(jsonString) {
    try {
      const state = JSON.parse(jsonString);
      if (state && typeof state.balance === 'number') {
        this.balance = state.balance;
        this.positions = state.positions || {};
        this.trades = state.trades || [];
        this.totalDeposited = state.totalDeposited || state.balance;
        this.save();
        return true;
      }
    } catch (error) {
      console.error('Failed to import portfolio data:', error);
    }
    return false;
  }
};
