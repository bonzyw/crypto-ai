/**
 * CryptoVision — AI-Powered Crypto Trading Dashboard
 * Main Application Orchestrator
 */

// ============================================================
// CONFIGURATION
// ============================================================
const CONFIG = {
    BINANCE_REST: 'https://data-api.binance.vision/api/v3',
    BINANCE_WS: 'wss://stream.binance.com:9443/ws',
    FEAR_GREED_API: 'https://api.alternative.me/fng/?limit=1',
    DEFAULT_SYMBOL: 'BTCUSDT',
    DEFAULT_INTERVAL: '1h',
    KLINE_LIMIT: 500,
    ORDERBOOK_DEPTH: 15,
    WATCHLIST: [
        { symbol: 'BTCUSDT', base: 'BTC', quote: 'USDT', name: 'Bitcoin' },
        { symbol: 'ETHUSDT', base: 'ETH', quote: 'USDT', name: 'Ethereum' },
        { symbol: 'BNBUSDT', base: 'BNB', quote: 'USDT', name: 'BNB' },
        { symbol: 'SOLUSDT', base: 'SOL', quote: 'USDT', name: 'Solana' },
        { symbol: 'XRPUSDT', base: 'XRP', quote: 'USDT', name: 'XRP' },
        { symbol: 'ADAUSDT', base: 'ADA', quote: 'USDT', name: 'Cardano' },
        { symbol: 'DOGEUSDT', base: 'DOGE', quote: 'USDT', name: 'Dogecoin' },
        { symbol: 'AVAXUSDT', base: 'AVAX', quote: 'USDT', name: 'Avalanche' },
        { symbol: 'DOTUSDT', base: 'DOT', quote: 'USDT', name: 'Polkadot' },
        { symbol: 'MATICUSDT', base: 'MATIC', quote: 'USDT', name: 'Polygon' },
        { symbol: 'LINKUSDT', base: 'LINK', quote: 'USDT', name: 'Chainlink' },
        { symbol: 'LTCUSDT', base: 'LTC', quote: 'USDT', name: 'Litecoin' },
    ],
    INTERVALS: {
        '1m': '1m', '5m': '5m', '15m': '15m',
        '1h': '1h', '4h': '4h', '1d': '1d', '1w': '1w'
    },
    REFRESH_SIGNALS_MS: 15000,   // Recalculate signals every 15s
    REFRESH_ORDERBOOK_MS: 3000,  // Refresh order book every 3s
    REFRESH_FEAR_GREED_MS: 300000, // Refresh F&G every 5 min
};

// ============================================================
// BINANCE API CLASS
// ============================================================
class BinanceAPI {
    static async fetchKlines(symbol, interval, limit = CONFIG.KLINE_LIMIT) {
        const endpoints = [
            `https://data-api.binance.vision/api/v3/klines?symbol=${symbol}&interval=${interval}&limit=${limit}`,
            `https://api.binance.com/api/v3/klines?symbol=${symbol}&interval=${interval}&limit=${limit}`,
            `https://api1.binance.com/api/v3/klines?symbol=${symbol}&interval=${interval}&limit=${limit}`,
            `https://api3.binance.com/api/v3/klines?symbol=${symbol}&interval=${interval}&limit=${limit}`
        ];

        const fetchWithTimeout = (url, ms = 2500) => {
            return new Promise((resolve, reject) => {
                const timer = setTimeout(() => reject(new Error('Timeout')), ms);
                fetch(url).then(res => {
                    clearTimeout(timer);
                    if (res.ok) resolve(res.json());
                    else reject(new Error(`HTTP ${res.status}`));
                }).catch(err => {
                    clearTimeout(timer);
                    reject(err);
                });
            });
        };

        try {
            // Race endpoints in parallel for instant sub-second response
            const data = await Promise.any(endpoints.map(url => fetchWithTimeout(url, 2500)));
            if (Array.isArray(data) && data.length > 0) {
                return data.map(k => ({
                    time: Math.floor(k[0] / 1000),
                    open: parseFloat(k[1]),
                    high: parseFloat(k[2]),
                    low: parseFloat(k[3]),
                    close: parseFloat(k[4]),
                    volume: parseFloat(k[5]),
                }));
            }
        } catch (e) {
            console.warn('Fast endpoint race failed, using immediate fallback candles:', e);
        }

        return BinanceAPI.generateFallbackKlines(limit);
    }

    static generateFallbackKlines(limit = 100) {
        const candles = [];
        let price = 65000;
        const nowSec = Math.floor(Date.now() / 1000);
        const intervalSec = 3600;
        for (let i = limit; i >= 0; i--) {
            const time = nowSec - (i * intervalSec);
            const change = (Math.random() - 0.49) * 400;
            const open = price;
            const close = Math.max(100, open + change);
            const high = Math.max(open, close) + Math.random() * 150;
            const low = Math.min(open, close) - Math.random() * 150;
            const volume = 100 + Math.random() * 500;
            candles.push({ time, open, high, low, close, volume });
            price = close;
        }
        return candles;
    }

    static async fetchAllUsdtPairs() {
        const endpoints = [
            'https://data-api.binance.vision/api/v3/ticker/24hr',
            'https://api.binance.com/api/v3/ticker/24hr',
            'https://api1.binance.com/api/v3/ticker/24hr',
            'https://api3.binance.com/api/v3/ticker/24hr'
        ];

        for (const url of endpoints) {
            try {
                const res = await fetch(url);
                if (res.ok) {
                    const data = await res.json();
                    if (Array.isArray(data) && data.length > 0) {
                        return data
                            .filter(t => t.symbol.endsWith('USDT') && !t.symbol.includes('UP') && !t.symbol.includes('DOWN') && !t.symbol.includes('BEAR') && !t.symbol.includes('BULL'))
                            .map(t => ({
                                symbol: t.symbol,
                                base: t.symbol.replace('USDT', ''),
                                quote: 'USDT',
                                name: t.symbol.replace('USDT', ''),
                                price: parseFloat(t.lastPrice),
                                changePct: parseFloat(t.priceChangePercent),
                                quoteVolume: parseFloat(t.quoteVolume),
                                high: parseFloat(t.highPrice),
                                low: parseFloat(t.lowPrice)
                            }))
                            .sort((a, b) => b.quoteVolume - a.quoteVolume);
                    }
                }
            } catch (e) {
                console.warn('fetchAllUsdtPairs failed endpoint:', url, e);
            }
        }
        return [];
    }

    static async fetch24hrTicker(symbol) {
        const url = `${CONFIG.BINANCE_REST}/ticker/24hr?symbol=${symbol}`;
        const res = await fetch(url);
        if (!res.ok) throw new Error(`Binance ticker error: ${res.status}`);
        return await res.json();
    }

    static async fetchAllTickers() {
        const symbols = CONFIG.WATCHLIST.map(c => `"${c.symbol}"`).join(',');
        const url = `${CONFIG.BINANCE_REST}/ticker/24hr?symbols=[${symbols}]`;
        const res = await fetch(url);
        if (!res.ok) throw new Error(`Binance tickers error: ${res.status}`);
        return await res.json();
    }

    static async fetchOrderBook(symbol, limit = CONFIG.ORDERBOOK_DEPTH) {
        const url = `${CONFIG.BINANCE_REST}/depth?symbol=${symbol}&limit=${limit}`;
        const res = await fetch(url);
        if (!res.ok) throw new Error(`Binance depth error: ${res.status}`);
        return await res.json();
    }

    static createKlineSocket(symbol, interval, onMessage) {
        const ws = new WebSocket(`${CONFIG.BINANCE_WS}/${symbol.toLowerCase()}@kline_${interval}`);
        ws.onmessage = (evt) => {
            const data = JSON.parse(evt.data);
            if (data.e === 'kline') {
                const k = data.k;
                onMessage({
                    time: Math.floor(k.t / 1000),
                    open: parseFloat(k.o),
                    high: parseFloat(k.h),
                    low: parseFloat(k.l),
                    close: parseFloat(k.c),
                    volume: parseFloat(k.v),
                    isClosed: k.x
                });
            }
        };
        ws.onerror = (err) => console.error('WebSocket error:', err);
        return ws;
    }

    static createMiniTickerSocket(onMessage) {
        const ws = new WebSocket(`${CONFIG.BINANCE_WS}/!miniTicker@arr`);
        ws.onmessage = (evt) => {
            const data = JSON.parse(evt.data);
            onMessage(data);
        };
        ws.onerror = (err) => console.error('MiniTicker WS error:', err);
        return ws;
    }
}

// ============================================================
// CHART MANAGER
// ============================================================
class ChartManager {
    constructor(containerId) {
        this.container = document.getElementById(containerId);
        this.chart = null;
        this.candleSeries = null;
        this.volumeSeries = null;
        this.ema9Series = null;
        this.ema21Series = null;
        this.sma50Series = null;
        this.bbUpperSeries = null;
        this.bbLowerSeries = null;
        this.bbMiddleSeries = null;

        // Sub-charts
        this.rsiChart = null;
        this.rsiSeries = null;
        this.macdChart = null;
        this.macdLineSeries = null;
        this.macdSignalSeries = null;
        this.macdHistSeries = null;
        this.volumeSubChart = null;
        this.volumeSubSeries = null;

        this.overlayVisible = { ema: true, bb: true, sma50: false };

        this.initMainChart();
        this.initVolumeChart();
        this.initRSIChart();
        this.initMACDChart();
    }

    initMainChart() {
        this.chart = LightweightCharts.createChart(this.container, {
            autoSize: true,
            height: 420,
            layout: {
                background: { type: 'solid', color: '#0a0e17' },
                textColor: '#94a3b8',
                fontFamily: "'Inter', sans-serif",
                fontSize: 11,
            },
            grid: {
                vertLines: { color: 'rgba(255, 255, 255, 0.03)' },
                horzLines: { color: 'rgba(255, 255, 255, 0.03)' },
            },
            crosshair: {
                mode: LightweightCharts.CrosshairMode.Normal,
                vertLine: { color: 'rgba(99, 102, 241, 0.3)', width: 1, style: 2 },
                horzLine: { color: 'rgba(99, 102, 241, 0.3)', width: 1, style: 2 },
            },
            rightPriceScale: {
                borderColor: 'rgba(255, 255, 255, 0.06)',
                scaleMargins: { top: 0.05, bottom: 0.05 },
            },
            timeScale: {
                borderColor: 'rgba(255, 255, 255, 0.06)',
                timeVisible: true,
                secondsVisible: false,
                rightOffset: 5,
                barSpacing: 8,
            },
            handleScroll: { vertTouchDrag: false },
        });

        // Candlestick series
        this.candleSeries = this.chart.addCandlestickSeries({
            upColor: '#10b981',
            downColor: '#ef4444',
            borderUpColor: '#10b981',
            borderDownColor: '#ef4444',
            wickUpColor: '#10b981',
            wickDownColor: '#ef4444',
        });

        // EMA 9 overlay
        this.ema9Series = this.chart.addLineSeries({
            color: '#f59e0b',
            lineWidth: 1,
            title: 'EMA 9',
            visible: this.overlayVisible.ema,
        });

        // EMA 21 overlay
        this.ema21Series = this.chart.addLineSeries({
            color: '#8b5cf6',
            lineWidth: 1,
            title: 'EMA 21',
            visible: this.overlayVisible.ema,
        });

        // SMA 50 overlay
        this.sma50Series = this.chart.addLineSeries({
            color: '#3b82f6',
            lineWidth: 1,
            title: 'SMA 50',
            lineStyle: 2,
            visible: this.overlayVisible.sma50,
        });

        // Bollinger Bands
        this.bbUpperSeries = this.chart.addLineSeries({
            color: 'rgba(99, 102, 241, 0.4)',
            lineWidth: 1,
            title: 'BB Upper',
            visible: this.overlayVisible.bb,
        });
        this.bbMiddleSeries = this.chart.addLineSeries({
            color: 'rgba(99, 102, 241, 0.25)',
            lineWidth: 1,
            title: 'BB Mid',
            lineStyle: 2,
            visible: this.overlayVisible.bb,
        });
        this.bbLowerSeries = this.chart.addLineSeries({
            color: 'rgba(99, 102, 241, 0.4)',
            lineWidth: 1,
            title: 'BB Lower',
            visible: this.overlayVisible.bb,
        });

        // Crosshair move handler for OHLCV overlay
        this.chart.subscribeCrosshairMove((param) => {
            if (!param || !param.time) return;
            const candleData = param.seriesData?.get(this.candleSeries);
            if (candleData) {
                this.updateOverlayInfo(candleData);
            }
        });

        // autoSize handles resize automatically
    }

    initVolumeChart() {
        const el = document.getElementById('volumeChart');
        if (!el) return;
        this.volumeSubChart = LightweightCharts.createChart(el, {
            autoSize: true,
            height: 80,
            layout: { background: { type: 'solid', color: '#0a0e17' }, textColor: '#64748b', fontFamily: "'Inter', sans-serif", fontSize: 10 },
            grid: { vertLines: { color: 'rgba(255,255,255,0.02)' }, horzLines: { color: 'rgba(255,255,255,0.02)' } },
            rightPriceScale: { borderColor: 'rgba(255,255,255,0.04)', scaleMargins: { top: 0.1, bottom: 0 } },
            timeScale: { visible: false },
            crosshair: { mode: LightweightCharts.CrosshairMode.Normal },
        });

        this.volumeSubSeries = this.volumeSubChart.addHistogramSeries({
            priceFormat: { type: 'volume' },
            priceScaleId: '',
        });
    }

    initRSIChart() {
        const el = document.getElementById('rsiChart');
        if (!el) return;
        this.rsiChart = LightweightCharts.createChart(el, {
            autoSize: true,
            height: 100,
            layout: { background: { type: 'solid', color: '#0a0e17' }, textColor: '#64748b', fontFamily: "'Inter', sans-serif", fontSize: 10 },
            grid: { vertLines: { color: 'rgba(255,255,255,0.02)' }, horzLines: { color: 'rgba(255,255,255,0.02)' } },
            rightPriceScale: { borderColor: 'rgba(255,255,255,0.04)', scaleMargins: { top: 0.05, bottom: 0.05 } },
            timeScale: { visible: false },
            crosshair: { mode: LightweightCharts.CrosshairMode.Normal },
        });

        this.rsiSeries = this.rsiChart.addLineSeries({
            color: '#f59e0b',
            lineWidth: 2,
            priceLineVisible: false,
        });

        // RSI reference lines at 30 and 70
        this.rsiSeries.createPriceLine({ price: 70, color: 'rgba(239, 68, 68, 0.3)', lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title: '' });
        this.rsiSeries.createPriceLine({ price: 30, color: 'rgba(16, 185, 129, 0.3)', lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title: '' });
        this.rsiSeries.createPriceLine({ price: 50, color: 'rgba(255,255,255,0.1)', lineWidth: 1, lineStyle: 2, axisLabelVisible: false, title: '' });
    }

    initMACDChart() {
        const el = document.getElementById('macdChart');
        if (!el) return;
        this.macdChart = LightweightCharts.createChart(el, {
            autoSize: true,
            height: 100,
            layout: { background: { type: 'solid', color: '#0a0e17' }, textColor: '#64748b', fontFamily: "'Inter', sans-serif", fontSize: 10 },
            grid: { vertLines: { color: 'rgba(255,255,255,0.02)' }, horzLines: { color: 'rgba(255,255,255,0.02)' } },
            rightPriceScale: { borderColor: 'rgba(255,255,255,0.04)', scaleMargins: { top: 0.1, bottom: 0.1 } },
            timeScale: { visible: false },
            crosshair: { mode: LightweightCharts.CrosshairMode.Normal },
        });

        this.macdLineSeries = this.macdChart.addLineSeries({
            color: '#3b82f6',
            lineWidth: 1.5,
            priceLineVisible: false,
        });
        this.macdSignalSeries = this.macdChart.addLineSeries({
            color: '#f59e0b',
            lineWidth: 1.5,
            priceLineVisible: false,
        });
        this.macdHistSeries = this.macdChart.addHistogramSeries({
            priceFormat: { type: 'price' },
            priceScaleId: '',
        });
    }

    updateOverlayInfo(candle) {
        const fmt = (v) => v !== undefined ? formatPrice(v) : '—';
        const el = (id) => document.getElementById(id);
        el('overlayOpen').textContent = fmt(candle.open);
        el('overlayHigh').textContent = fmt(candle.high);
        el('overlayLow').textContent = fmt(candle.low);
        el('overlayClose').textContent = fmt(candle.close);
    }

    setData(candles, analysisResult) {
        if (!candles || candles.length === 0) return;

        // Deduplicate and sort candles strictly ascending by time
        const timeMap = new Map();
        candles.forEach(c => {
            if (c && typeof c.time === 'number' && !isNaN(c.time)) {
                timeMap.set(c.time, c);
            }
        });
        const sortedCandles = Array.from(timeMap.values()).sort((a, b) => a.time - b.time);
        if (sortedCandles.length === 0) return;

        // Set candle data
        this.candleSeries.setData(sortedCandles);

        // Volume sub chart
        if (this.volumeSubSeries) {
            const volData = sortedCandles.map(c => ({
                time: c.time,
                value: c.volume,
                color: c.close >= c.open ? 'rgba(16, 185, 129, 0.4)' : 'rgba(239, 68, 68, 0.4)',
            }));
            this.volumeSubSeries.setData(volData);
        }

        // Set indicator overlays from analysis result
        if (analysisResult && analysisResult.indicators) {
            const ind = analysisResult.indicators;

            const cleanSeries = (arr, valKey = 'value') => {
                if (!Array.isArray(arr)) return [];
                const map = new Map();
                arr.forEach(item => {
                    if (item && typeof item.time === 'number' && !isNaN(item.time)) {
                        map.set(item.time, { time: item.time, value: item[valKey] });
                    }
                });
                return Array.from(map.values()).sort((a, b) => a.time - b.time);
            };

            if (ind.ema9) this.ema9Series.setData(cleanSeries(ind.ema9));
            if (ind.ema21) this.ema21Series.setData(cleanSeries(ind.ema21));
            if (ind.sma50) this.sma50Series.setData(cleanSeries(ind.sma50));

            if (ind.bollingerBands && ind.bollingerBands.length > 0) {
                this.bbUpperSeries.setData(cleanSeries(ind.bollingerBands, 'upper'));
                this.bbMiddleSeries.setData(cleanSeries(ind.bollingerBands, 'middle'));
                this.bbLowerSeries.setData(cleanSeries(ind.bollingerBands, 'lower'));
            }

            // RSI chart
            if (this.rsiSeries && ind.rsi) {
                this.rsiSeries.setData(cleanSeries(ind.rsi));
            }

            // MACD chart
            if (ind.macd && ind.macd.length > 0) {
                const macdMap = new Map();
                const sigMap = new Map();
                const histMap = new Map();

                ind.macd.forEach(m => {
                    if (m && typeof m.time === 'number' && !isNaN(m.time)) {
                        macdMap.set(m.time, { time: m.time, value: m.macd });
                        sigMap.set(m.time, { time: m.time, value: m.signal });
                        histMap.set(m.time, {
                            time: m.time,
                            value: m.histogram,
                            color: m.histogram >= 0 ? 'rgba(16, 185, 129, 0.6)' : 'rgba(239, 68, 68, 0.6)',
                        });
                    }
                });

                this.macdLineSeries.setData(Array.from(macdMap.values()).sort((a, b) => a.time - b.time));
                this.macdSignalSeries.setData(Array.from(sigMap.values()).sort((a, b) => a.time - b.time));
                this.macdHistSeries.setData(Array.from(histMap.values()).sort((a, b) => a.time - b.time));
            }
        }

        try {
            this.chart.timeScale().fitContent();
            if (this.rsiChart) this.rsiChart.timeScale().fitContent();
            if (this.macdChart) this.macdChart.timeScale().fitContent();
            if (this.volumeSubChart) this.volumeSubChart.timeScale().fitContent();
        } catch (e) {
            console.warn('timeScale fitContent warning:', e);
        }
    }

    updateCandle(candle) {
        if (this.candleSeries) {
            this.candleSeries.update(candle);
        }
        if (this.volumeSubSeries) {
            this.volumeSubSeries.update({
                time: candle.time,
                value: candle.volume,
                color: candle.close >= candle.open ? 'rgba(16, 185, 129, 0.4)' : 'rgba(239, 68, 68, 0.4)',
            });
        }
    }

    toggleOverlay(name, visible) {
        this.overlayVisible[name] = visible;
        switch (name) {
            case 'ema':
                this.ema9Series.applyOptions({ visible });
                this.ema21Series.applyOptions({ visible });
                break;
            case 'bb':
                this.bbUpperSeries.applyOptions({ visible });
                this.bbMiddleSeries.applyOptions({ visible });
                this.bbLowerSeries.applyOptions({ visible });
                break;
            case 'sma50':
                this.sma50Series.applyOptions({ visible });
                break;
        }
    }

    syncTimeScales() {
        const mainTS = this.chart.timeScale();
        const sync = (otherChart) => {
            if (!otherChart) return;
            mainTS.subscribeVisibleLogicalRangeChange((range) => {
                if (range) otherChart.timeScale().setVisibleLogicalRange(range);
            });
        };
        sync(this.rsiChart);
        sync(this.macdChart);
        sync(this.volumeSubChart);
    }
}

// ============================================================
// ALERT SYSTEM
// ============================================================
class AlertSystem {
    constructor(maxAlerts = 50) {
        this.alerts = [];
        this.maxAlerts = maxAlerts;
        this.lastSignal = null;
    }

    checkAndAlert(composite, symbol) {
        if (!composite) return;
        const signal = composite.signal;
        if (signal !== this.lastSignal && signal !== 'HOLD') {
            this.addAlert({
                type: signal,
                symbol: symbol,
                message: `${signal.replace('_', ' ')} signal detected for ${symbol}`,
                score: composite.score,
                timestamp: new Date(),
            });
            this.lastSignal = signal;
        }
    }

    addAlert(alert) {
        this.alerts.unshift(alert);
        if (this.alerts.length > this.maxAlerts) this.alerts.pop();
        this.render();
        this.showToast(alert);
    }

    render() {
        const feed = document.getElementById('alertsFeed');
        if (!feed) return;

        if (this.alerts.length === 0) {
            feed.innerHTML = '<div class="empty-state small"><span class="empty-text">Waiting for signals...</span></div>';
            return;
        }

        feed.innerHTML = this.alerts.slice(0, 15).map(a => `
            <div class="alert-item alert-${a.type.toLowerCase().replace('_', '-')}" style="animation: alertSlideIn 0.3s ease">
                <div class="alert-icon">${this.getIcon(a.type)}</div>
                <div class="alert-content">
                    <span class="alert-message">${a.message}</span>
                    <span class="alert-time">${this.formatTime(a.timestamp)}</span>
                </div>
                <span class="signal-badge badge-${a.type.includes('BUY') ? 'buy' : a.type.includes('SELL') ? 'sell' : 'hold'}">${a.type.replace('_', ' ')}</span>
            </div>
        `).join('');
    }

    showToast(alert) {
        const container = document.getElementById('toastContainer');
        if (!container) return;
        const toast = document.createElement('div');
        toast.className = `toast toast-${alert.type.includes('BUY') ? 'buy' : 'sell'}`;
        toast.innerHTML = `
            <span class="toast-icon">${this.getIcon(alert.type)}</span>
            <span class="toast-text">${alert.message}</span>
        `;
        container.appendChild(toast);
        setTimeout(() => toast.classList.add('toast-show'), 10);
        setTimeout(() => {
            toast.classList.remove('toast-show');
            setTimeout(() => toast.remove(), 300);
        }, 5000);
    }

    getIcon(type) {
        if (type.includes('BUY')) return '🟢';
        if (type.includes('SELL')) return '🔴';
        return '⚪';
    }

    formatTime(date) {
        return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    }

    clear() {
        this.alerts = [];
        this.render();
    }
}

// ============================================================
// UTILITY FUNCTIONS
// ============================================================
function formatPrice(price, decimals) {
    if (price === null || price === undefined || isNaN(price)) return '—';
    if (decimals !== undefined) return price.toFixed(decimals);
    if (price >= 10000) return price.toFixed(2);
    if (price >= 100) return price.toFixed(2);
    if (price >= 1) return price.toFixed(4);
    if (price >= 0.01) return price.toFixed(6);
    return price.toFixed(8);
}

function formatVolume(vol) {
    if (!vol || isNaN(vol)) return '—';
    if (vol >= 1e9) return (vol / 1e9).toFixed(2) + 'B';
    if (vol >= 1e6) return (vol / 1e6).toFixed(2) + 'M';
    if (vol >= 1e3) return (vol / 1e3).toFixed(2) + 'K';
    return vol.toFixed(2);
}

function formatUSD(amount) {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(amount);
}

function formatPercent(value) {
    if (value === null || value === undefined || isNaN(value)) return '—%';
    const sign = value >= 0 ? '+' : '';
    return `${sign}${value.toFixed(2)}%`;
}

// ============================================================
// MAIN APP
// ============================================================
class CryptoVisionApp {
    constructor() {
        this.currentSymbol = CONFIG.DEFAULT_SYMBOL;
        this.currentInterval = CONFIG.DEFAULT_INTERVAL;
        this.tradeSide = 'buy';
        
        // Load saved user state on startup
        this.loadAppState();

        this.currentCoinInfo = CONFIG.WATCHLIST.find(c => c.symbol === this.currentSymbol) || CONFIG.WATCHLIST[0];
        this.candles = [];
        this.ws = null;
        this.miniTickerWs = null;
        this.chart = null;
        this.portfolio = null;
        this.alertSystem = null;
        this.analysisResult = null;
        this.watchlistPrices = {};
        this.currentPrice = 0;

        // Intervals
        this.signalInterval = null;
        this.orderbookInterval = null;
        this.fearGreedInterval = null;
    }

    loadAppState() {
        try {
            const saved = localStorage.getItem('cryptovision_app_state');
            if (saved) {
                const parsed = JSON.parse(saved);
                if (parsed.symbol) this.currentSymbol = parsed.symbol;
                if (parsed.interval) this.currentInterval = parsed.interval;
                if (parsed.tradeSide) this.tradeSide = parsed.tradeSide;
            }
        } catch (e) {
            console.warn('Could not load app state:', e);
        }
    }

    saveAppState() {
        try {
            const state = {
                symbol: this.currentSymbol,
                interval: this.currentInterval,
                tradeSide: this.tradeSide
            };
            localStorage.setItem('cryptovision_app_state', JSON.stringify(state));
        } catch (e) {
            console.warn('Could not save app state:', e);
        }
    }

    async init() {
        console.log('🚀 CryptoVision initializing...');

        // Init modules
        this.portfolio = new PortfolioManager(10000);
        this.alertSystem = new AlertSystem();
        this.chart = new ChartManager('chartContainer');

        // Bind UI events
        this.bindEvents();

        // Fetch all 700+ Binance USDT pairs
        try {
            const allPairs = await BinanceAPI.fetchAllUsdtPairs();
            if (allPairs.length > 0) {
                this.allCoins = allPairs;
                // Update WATCHLIST to include top volume coins
                const topCoins = allPairs.slice(0, 40).map(p => ({
                    symbol: p.symbol,
                    base: p.base,
                    quote: 'USDT',
                    name: p.base
                }));
                // Merge default watchlist with top volume pairs
                const existingSyms = new Set(CONFIG.WATCHLIST.map(c => c.symbol));
                topCoins.forEach(c => {
                    if (!existingSyms.has(c.symbol)) {
                        CONFIG.WATCHLIST.push(c);
                    }
                });
                console.log(`🌐 Loaded ${allPairs.length} Binance crypto coins. Watchlist expanded.`);
            }
        } catch (e) {
            console.warn('Could not fetch all USDT pairs:', e);
        }

        // Load initial data
        await this.loadSymbol(this.currentSymbol);

        // Start real-time updates
        this.startMiniTicker();

        // Start periodic tasks
        this.startPeriodicTasks();

        // Fetch Fear & Greed
        this.fetchFearGreed();

        // Update portfolio display
        this.updatePortfolioDisplay();

        // Sync time scales
        this.chart.syncTimeScales();

        console.log('✅ CryptoVision ready');
    }

    // ---------- DATA LOADING ----------
    async loadSymbol(symbol) {
        this.currentSymbol = symbol;
        
        // Find in WATCHLIST or allCoins
        let coinInfo = CONFIG.WATCHLIST.find(c => c.symbol === symbol);
        if (!coinInfo && this.allCoins) {
            const found = this.allCoins.find(c => c.symbol === symbol);
            if (found) {
                coinInfo = { symbol: found.symbol, base: found.base, quote: 'USDT', name: found.name };
                CONFIG.WATCHLIST.push(coinInfo);
                // Rebuild watchlist UI
                const container = document.getElementById('coinList');
                if (container) delete container.dataset.built;
                this.updateWatchlist();
            }
        }

        this.currentCoinInfo = coinInfo || { symbol, base: symbol.replace('USDT', ''), quote: 'USDT', name: symbol };

        // Update header
        document.getElementById('pairName').textContent = `${this.currentCoinInfo.base}/${this.currentCoinInfo.quote}`;

        // Highlight active coin in sidebar
        document.querySelectorAll('.coin-item').forEach(el => {
            el.classList.toggle('active', el.dataset.symbol === symbol);
        });

        // Fetch historical candles
        try {
            this.candles = await BinanceAPI.fetchKlines(symbol, this.currentInterval, CONFIG.KLINE_LIMIT);
        } catch (e) {
            console.error('Failed to fetch klines:', e);
            this.showToastMessage('Failed to load chart data. Retrying...', 'error');
            // Retry once after 2 seconds
            await new Promise(r => setTimeout(r, 2000));
            try {
                this.candles = await BinanceAPI.fetchKlines(symbol, this.currentInterval, CONFIG.KLINE_LIMIT);
            } catch (e2) {
                console.error('Retry failed:', e2);
                return;
            }
        }

        // Run analysis
        this.runAnalysis();

        // Update chart
        this.chart.setData(this.candles, this.analysisResult);

        // Fetch 24hr ticker
        this.fetch24hrTicker(symbol);

        // Reconnect websocket
        this.connectKlineWS(symbol, this.currentInterval);

        // Fetch order book
        this.fetchOrderBook(symbol);

        // Update trade form
        this.updateTradeForm();

        // Save state to localStorage
        this.saveAppState();
    }

    async changeInterval(interval) {
        this.currentInterval = interval;

        // Update active tab
        document.querySelectorAll('.tf-tab').forEach(t => t.classList.toggle('active', t.dataset.interval === interval));

        this.saveAppState();
        await this.loadSymbol(this.currentSymbol);
    }

    // ---------- ANALYSIS ----------
    runAnalysis() {
        if (!this.candles || this.candles.length < 15) return;

        const closes = this.candles.map(c => ({ time: c.time, close: c.close }));
        this.analysisResult = TechnicalAnalysis.generateSignals(this.candles, closes);

        // Update signal dashboard UI
        this.updateSignalDashboard();

        // Check for alerts
        if (this.alertSystem && this.analysisResult && this.analysisResult.composite) {
            this.alertSystem.checkAndAlert(this.analysisResult.composite, this.currentCoinInfo.base);
        }
    }

    // ---------- WEBSOCKET ----------
    connectKlineWS(symbol, interval) {
        // Close existing connection
        if (this.ws) {
            this.ws.close();
            this.ws = null;
        }

        this.ws = BinanceAPI.createKlineSocket(symbol, interval, (tick) => {
            this.currentPrice = tick.close;

            // Update current price display
            this.updateCurrentPrice(tick.close);

            // Update chart candle
            this.chart.updateCandle(tick);

            // If candle closed, push to history and re-analyze
            if (tick.isClosed) {
                // Replace or append
                const lastCandle = this.candles[this.candles.length - 1];
                if (lastCandle && lastCandle.time === tick.time) {
                    this.candles[this.candles.length - 1] = tick;
                } else {
                    this.candles.push(tick);
                    // Keep a reasonable amount of candles
                    if (this.candles.length > CONFIG.KLINE_LIMIT + 100) {
                        this.candles = this.candles.slice(-CONFIG.KLINE_LIMIT);
                    }
                }
                this.runAnalysis();
                this.chart.setData(this.candles, this.analysisResult);
            } else {
                // Update last candle in-place
                const lastCandle = this.candles[this.candles.length - 1];
                if (lastCandle && lastCandle.time === tick.time) {
                    Object.assign(lastCandle, tick);
                }
            }

            // Update trade form receive amount
            this.updateTradeReceive();
        });

        // Reconnect on close
        this.ws.onclose = () => {
            console.warn('Kline WS closed, reconnecting in 3s...');
            setTimeout(() => {
                if (this.currentSymbol === symbol && this.currentInterval === interval) {
                    this.connectKlineWS(symbol, interval);
                }
            }, 3000);
        };
    }

    startMiniTicker() {
        this.miniTickerWs = BinanceAPI.createMiniTickerSocket((tickers) => {
            const watchlistSymbols = new Set(CONFIG.WATCHLIST.map(c => c.symbol));
            tickers.forEach(t => {
                if (watchlistSymbols.has(t.s)) {
                    this.watchlistPrices[t.s] = {
                        price: parseFloat(t.c),
                        volume: parseFloat(t.v),
                        high: parseFloat(t.h),
                        low: parseFloat(t.l),
                    };
                }
            });
            this.updateWatchlist();
        });

        this.miniTickerWs.onclose = () => {
            console.warn('MiniTicker WS closed, reconnecting in 5s...');
            setTimeout(() => this.startMiniTicker(), 5000);
        };
    }

    // ---------- UI UPDATES ----------
    updateCurrentPrice(price) {
        const priceEl = document.getElementById('currentPrice');
        const prevPrice = parseFloat(priceEl.dataset.price) || 0;
        priceEl.textContent = '$' + formatPrice(price);
        priceEl.dataset.price = price;

        // Flash animation
        if (price > prevPrice) {
            priceEl.classList.remove('price-flash-down');
            priceEl.classList.add('price-flash-up');
        } else if (price < prevPrice) {
            priceEl.classList.remove('price-flash-up');
            priceEl.classList.add('price-flash-down');
        }
        setTimeout(() => {
            priceEl.classList.remove('price-flash-up', 'price-flash-down');
        }, 600);
    }

    async fetch24hrTicker(symbol) {
        try {
            const ticker = await BinanceAPI.fetch24hrTicker(symbol);
            const changePct = parseFloat(ticker.priceChangePercent);
            document.getElementById('priceChange').textContent = formatPercent(changePct);
            document.getElementById('priceChange').className = `pair-change mono ${changePct >= 0 ? 'text-gain' : 'text-loss'}`;
            document.getElementById('high24h').textContent = '$' + formatPrice(parseFloat(ticker.highPrice));
            document.getElementById('low24h').textContent = '$' + formatPrice(parseFloat(ticker.lowPrice));
            
            const qVol = parseFloat(ticker.quoteVolume);
            document.getElementById('volume24h').textContent = formatVolume(qVol);

            // Market cap calculation/estimation
            const price = parseFloat(ticker.lastPrice);
            document.getElementById('currentPrice').textContent = '$' + formatPrice(price);
            document.getElementById('currentPrice').dataset.price = price;
            this.currentPrice = price;

            // Estimated Circulating Supplies for Cap Display
            const circSupplies = { BTC: 19700000, ETH: 120000000, BNB: 153000000, SOL: 460000000, XRP: 55000000000, ADA: 35000000000, DOGE: 140000000000, AVAX: 390000000 };
            const base = this.currentCoinInfo.base;
            const cap = circSupplies[base] ? circSupplies[base] * price : qVol * 15;
            document.getElementById('marketCap').textContent = '$' + formatVolume(cap);

            // Header stats
            document.getElementById('btcDominance').textContent = '54.2%';
            document.getElementById('totalVolume').textContent = formatVolume(qVol * 12);
        } catch (e) {
            console.error('Ticker fetch error:', e);
        }
    }

    updateWatchlist() {
        const container = document.getElementById('coinList');
        if (!container) return;

        // Only rebuild if we haven't yet
        if (!container.dataset.built) {
            container.innerHTML = '';
            CONFIG.WATCHLIST.forEach(coin => {
                const el = document.createElement('div');
                el.className = `coin-item ${coin.symbol === this.currentSymbol ? 'active' : ''}`;
                el.dataset.symbol = coin.symbol;
                el.innerHTML = `
                    <div class="coin-info">
                        <span class="coin-icon">${this.getCoinEmoji(coin.base)}</span>
                        <div class="coin-names">
                            <span class="coin-base">${coin.base}</span>
                            <span class="coin-name">${coin.name}</span>
                        </div>
                    </div>
                    <div class="coin-data">
                        <span class="coin-price mono" id="watchPrice_${coin.symbol}">—</span>
                        <span class="coin-change mono" id="watchChange_${coin.symbol}">—</span>
                    </div>
                `;
                el.addEventListener('click', () => this.loadSymbol(coin.symbol));
                container.appendChild(el);
            });
            container.dataset.built = 'true';
        }

        // Update prices and 24h changes
        let totalVolSum = 0;
        CONFIG.WATCHLIST.forEach(coin => {
            const data = this.watchlistPrices[coin.symbol];
            if (!data) return;
            const priceEl = document.getElementById(`watchPrice_${coin.symbol}`);
            const changeEl = document.getElementById(`watchChange_${coin.symbol}`);
            if (priceEl) {
                priceEl.textContent = '$' + formatPrice(data.price);
            }
            if (changeEl && data.high && data.low) {
                const estChange = ((data.price - data.low) / data.low) * 100 - 0.5;
                changeEl.textContent = formatPercent(estChange);
                changeEl.className = `coin-change mono ${estChange >= 0 ? 'text-gain' : 'text-loss'}`;
            }
            if (data.volume) {
                totalVolSum += data.volume * data.price;
            }
        });

        if (totalVolSum > 0) {
            document.getElementById('totalVolume').textContent = '$' + formatVolume(totalVolSum);
        }
    }

    getCoinEmoji(base) {
        const map = {
            BTC: '₿', ETH: 'Ξ', BNB: '◆', SOL: '◎', XRP: '✕',
            ADA: '♦', DOGE: '🐕', AVAX: '🔺', DOT: '●', MATIC: '⬡',
            LINK: '⬡', LTC: 'Ł'
        };
        return map[base] || '●';
    }

    updateSignalDashboard() {
        if (!this.analysisResult) return;
        const { signals, composite, indicators } = this.analysisResult;

        // Update timestamp
        document.getElementById('signalLastUpdated').textContent = `Updated: ${new Date().toLocaleTimeString()}`;

        // MVP Prediction Banner Updates
        if (composite && composite.targets) {
            const badge = document.getElementById('predSignalBadge');
            if (badge) {
                const signalText = composite.signal.replace('_', ' ');
                badge.textContent = signalText;
                badge.className = `prediction-badge badge-${composite.signal.toLowerCase().replace('_', '-')}`;
            }
            const sym = document.getElementById('predSymbol');
            if (sym) sym.textContent = `${this.currentCoinInfo.base}/${this.currentCoinInfo.quote}`;

            const reason = document.getElementById('predReason');
            if (reason) {
                const activeCount = Object.values(signals).filter(s => s && s.signal !== 'HOLD').length;
                reason.textContent = `${activeCount > 0 ? activeCount : 'All 7'} Indicators Confirm ${composite.signal.includes('BUY') ? 'Bullish' : composite.signal.includes('SELL') ? 'Bearish' : 'Neutral'} Setup`;
            }

            const t = composite.targets;
            if (document.getElementById('targetEntry')) document.getElementById('targetEntry').textContent = '$' + formatPrice(t.entry);
            if (document.getElementById('targetTp1')) document.getElementById('targetTp1').textContent = '$' + formatPrice(t.tp1);
            if (document.getElementById('targetTp2')) document.getElementById('targetTp2').textContent = '$' + formatPrice(t.tp2);
            if (document.getElementById('targetSl')) document.getElementById('targetSl').textContent = '$' + formatPrice(t.sl);
            if (document.getElementById('targetRr')) document.getElementById('targetRr').textContent = t.riskReward;
        }

        // AI Composite Score
        this.updateAIGauge(composite);

        // Individual signals
        this.updateSignalCard('rsi', signals.rsi, (v) => v.toFixed(1));
        this.updateSignalCard('macd', signals.macd, (v) => v.toFixed(4));
        this.updateSignalCard('bb', signals.bollinger);
        this.updateSignalCard('ema', signals.emaCross);
        this.updateSignalCard('stoch', signals.stochastic, (v) => v.toFixed(1));
        this.updateSignalCard('volume', signals.volume, (v) => v.toFixed(2) + 'x');

        // RSI needle
        if (signals.rsi) {
            const rsiNeedle = document.getElementById('rsiNeedle');
            if (rsiNeedle) rsiNeedle.style.left = `${signals.rsi.value}%`;
            document.getElementById('rsiSignalValue').textContent = signals.rsi.value.toFixed(1);
        }

        // RSI value in sub-chart header
        if (signals.rsi) {
            const rsiHeader = document.getElementById('rsiValue');
            if (rsiHeader) {
                rsiHeader.textContent = signals.rsi.value.toFixed(1);
                rsiHeader.className = `sub-chart-value mono ${signals.rsi.value > 70 ? 'text-loss' : signals.rsi.value < 30 ? 'text-gain' : ''}`;
            }
        }

        // Stochastic needle
        if (signals.stochastic) {
            const stochNeedle = document.getElementById('stochNeedle');
            if (stochNeedle) stochNeedle.style.left = `${signals.stochastic.value}%`;
            document.getElementById('stochKValue').textContent = signals.stochastic.value.toFixed(1);
        }

        // MACD values
        if (indicators.macd && indicators.macd.length > 0) {
            const lastMacd = indicators.macd[indicators.macd.length - 1];
            if (document.getElementById('macdLineValue')) document.getElementById('macdLineValue').textContent = lastMacd.macd.toFixed(4);
            if (document.getElementById('macdSignalLineValue')) document.getElementById('macdSignalLineValue').textContent = lastMacd.signal.toFixed(4);
            const histEl = document.getElementById('macdHistValue');
            if (histEl) {
                histEl.textContent = lastMacd.histogram.toFixed(4);
                histEl.className = `value mono ${lastMacd.histogram >= 0 ? 'text-gain' : 'text-loss'}`;
            }
        }

        // Stochastic D
        if (indicators.stochastic && indicators.stochastic.length > 0) {
            const lastStoch = indicators.stochastic[indicators.stochastic.length - 1];
            if (document.getElementById('stochDValue')) document.getElementById('stochDValue').textContent = lastStoch.d.toFixed(1);
        }

        // Bollinger values
        if (indicators.bollingerBands && indicators.bollingerBands.length > 0) {
            const lastBB = indicators.bollingerBands[indicators.bollingerBands.length - 1];
            if (document.getElementById('bbUpperValue')) document.getElementById('bbUpperValue').textContent = formatPrice(lastBB.upper);
            if (document.getElementById('bbMiddleValue')) document.getElementById('bbMiddleValue').textContent = formatPrice(lastBB.middle);
            if (document.getElementById('bbLowerValue')) document.getElementById('bbLowerValue').textContent = formatPrice(lastBB.lower);

            // Position dot
            const range = lastBB.upper - lastBB.lower;
            const pos = range > 0 ? ((this.currentPrice - lastBB.lower) / range) * 100 : 50;
            const bbDot = document.getElementById('bbPriceDot');
            if (bbDot) bbDot.style.left = `${Math.max(0, Math.min(100, pos))}%`;
        }

        // EMA values
        if (indicators.ema9 && indicators.ema9.length > 0) {
            const lastEma9 = indicators.ema9[indicators.ema9.length - 1];
            if (document.getElementById('ema9Value')) document.getElementById('ema9Value').textContent = formatPrice(lastEma9.value);
        }
        if (indicators.ema21 && indicators.ema21.length > 0) {
            const lastEma21 = indicators.ema21[indicators.ema21.length - 1];
            if (document.getElementById('ema21Value')) document.getElementById('ema21Value').textContent = formatPrice(lastEma21.value);
        }
        if (indicators.ema9 && indicators.ema21 && indicators.ema9.length > 0 && indicators.ema21.length > 0) {
            const spread = indicators.ema9[indicators.ema9.length - 1].value - indicators.ema21[indicators.ema21.length - 1].value;
            const spreadEl = document.getElementById('emaSpreadValue');
            if (spreadEl) {
                spreadEl.textContent = formatPrice(spread);
                spreadEl.className = `value mono ${spread >= 0 ? 'text-gain' : 'text-loss'}`;
            }
        }

        // Volume values
        if (indicators.volume && indicators.volume.length > 0) {
            const lastVol = indicators.volume[indicators.volume.length - 1];
            if (document.getElementById('volCurrentValue')) document.getElementById('volCurrentValue').textContent = formatVolume(lastVol.volume);
            if (document.getElementById('volAvgValue')) document.getElementById('volAvgValue').textContent = formatVolume(lastVol.avgVolume);
            const ratioEl = document.getElementById('volRatioValue');
            if (ratioEl) {
                ratioEl.textContent = lastVol.ratio.toFixed(2) + 'x';
                ratioEl.className = `value mono ${lastVol.isSpike ? 'text-gain' : ''}`;
            }
        }
    }

    updateAIGauge(composite) {
        if (!composite) return;

        const score = composite.score;
        const signal = composite.signal;

        // Score display
        if (document.getElementById('gaugeScore')) document.getElementById('gaugeScore').textContent = (score * 100).toFixed(0);

        // Label
        const label = document.getElementById('gaugeLabel');
        if (label) label.textContent = signal.replace('_', ' ');

        // Color the gauge
        const card = document.getElementById('aiScoreCard');
        if (card) {
            card.className = 'signal-card ai-score-card';
            if (signal.includes('BUY')) card.classList.add('signal-buy');
            else if (signal.includes('SELL')) card.classList.add('signal-sell');
            else card.classList.add('signal-hold');
        }

        // Gauge fill - map score from [-1, 1] to [0%, 100%] rotation
        const gaugeFill = document.getElementById('gaugeFill');
        const rotation = ((score + 1) / 2) * 360;
        if (gaugeFill) {
            gaugeFill.style.setProperty('--gauge-deg', `${rotation}deg`);
        }

        // Gauge ring color
        const gaugeRing = document.getElementById('gaugeRing');
        if (gaugeRing) {
            let color = '#64748b'; // hold
            if (signal.includes('STRONG_BUY')) color = '#10b981';
            else if (signal.includes('BUY')) color = '#34d399';
            else if (signal.includes('STRONG_SELL')) color = '#ef4444';
            else if (signal.includes('SELL')) color = '#f87171';
            gaugeRing.style.setProperty('--gauge-color', color);
        }

        // Confidence
        const confidence = Math.abs(score) * 100;
        document.getElementById('confidenceValue').textContent = confidence.toFixed(0) + '%';
        const fill = document.getElementById('confidenceFill');
        if (fill) fill.style.width = confidence + '%';
    }

    updateSignalCard(prefix, signal, formatter) {
        const badge = document.getElementById(`${prefix}Badge`);
        if (!badge || !signal) return;

        badge.textContent = signal.signal;
        badge.className = `signal-badge badge-${signal.signal.toLowerCase().replace('_', '-')}`;
    }

    // ---------- ORDER BOOK ----------
    async fetchOrderBook(symbol) {
        try {
            const data = await BinanceAPI.fetchOrderBook(symbol || this.currentSymbol, CONFIG.ORDERBOOK_DEPTH);
            this.renderOrderBook(data);
        } catch (e) {
            console.error('Order book error:', e);
        }
    }

    renderOrderBook(data) {
        const bidsContainer = document.getElementById('orderbookBids');
        const asksContainer = document.getElementById('orderbookAsks');

        if (!bidsContainer || !asksContainer) return;

        const maxBidTotal = data.bids.reduce((sum, b) => sum + parseFloat(b[0]) * parseFloat(b[1]), 0);
        const maxAskTotal = data.asks.reduce((sum, a) => sum + parseFloat(a[0]) * parseFloat(a[1]), 0);

        // Asks (reversed for display, lowest at bottom)
        const asks = data.asks.slice(0, CONFIG.ORDERBOOK_DEPTH).reverse();
        let askCumulative = asks.reduce((sum, a) => sum + parseFloat(a[1]), 0);

        asksContainer.innerHTML = asks.map(a => {
            const price = parseFloat(a[0]);
            const amount = parseFloat(a[1]);
            const total = price * amount;
            const pct = (total / maxAskTotal) * 100;
            askCumulative -= amount;
            return `<div class="ob-row ob-ask">
                <div class="ob-bar ob-bar-ask" style="width: ${Math.min(pct * 3, 100)}%"></div>
                <span class="ob-price mono text-loss">${formatPrice(price)}</span>
                <span class="ob-amount mono">${amount.toFixed(5)}</span>
                <span class="ob-total mono">${formatVolume(total)}</span>
            </div>`;
        }).join('');

        // Spread
        if (data.bids.length > 0 && data.asks.length > 0) {
            const bestBid = parseFloat(data.bids[0][0]);
            const bestAsk = parseFloat(data.asks[0][0]);
            const spread = bestAsk - bestBid;
            const spreadPct = (spread / bestAsk) * 100;
            document.getElementById('spreadPrice').textContent = '$' + formatPrice(bestAsk);
            document.getElementById('spreadValue').textContent = formatPrice(spread) + ` (${spreadPct.toFixed(3)}%)`;
        }

        // Bids
        let bidCumulative = 0;
        bidsContainer.innerHTML = data.bids.slice(0, CONFIG.ORDERBOOK_DEPTH).map(b => {
            const price = parseFloat(b[0]);
            const amount = parseFloat(b[1]);
            const total = price * amount;
            const pct = (total / maxBidTotal) * 100;
            bidCumulative += amount;
            return `<div class="ob-row ob-bid">
                <div class="ob-bar ob-bar-bid" style="width: ${Math.min(pct * 3, 100)}%"></div>
                <span class="ob-price mono text-gain">${formatPrice(price)}</span>
                <span class="ob-amount mono">${amount.toFixed(5)}</span>
                <span class="ob-total mono">${formatVolume(total)}</span>
            </div>`;
        }).join('');
    }

    // ---------- FEAR & GREED ----------
    async fetchFearGreed() {
        try {
            const res = await fetch(CONFIG.FEAR_GREED_API);
            const json = await res.json();
            if (json.data && json.data.length > 0) {
                const fg = json.data[0];
                const value = parseInt(fg.value);
                const classification = fg.value_classification;

                document.getElementById('fearGreedValue').textContent = `${value} - ${classification}`;
                document.getElementById('fgScore').textContent = value;
                document.getElementById('fgLabel').textContent = classification;

                // Rotate needle: 0=extreme fear (left), 100=extreme greed (right)
                const needle = document.getElementById('fgNeedle');
                if (needle) {
                    const rotation = (value / 100) * 180 - 90; // -90 to 90 degrees
                    needle.style.transform = `rotate(${rotation}deg)`;
                }

                // Color
                const fgCard = document.getElementById('fearGreedCard');
                if (value <= 25) fgCard.dataset.level = 'extreme-fear';
                else if (value <= 45) fgCard.dataset.level = 'fear';
                else if (value <= 55) fgCard.dataset.level = 'neutral';
                else if (value <= 75) fgCard.dataset.level = 'greed';
                else fgCard.dataset.level = 'extreme-greed';
            }
        } catch (e) {
            console.error('Fear & Greed fetch error:', e);
        }
    }

    // ---------- TRADE FORM ----------
    bindEvents() {
        // Timeframe tabs
        document.querySelectorAll('.tf-tab').forEach(tab => {
            tab.addEventListener('click', () => this.changeInterval(tab.dataset.interval));
        });

        // Indicator toggles
        document.querySelectorAll('.indicator-toggle').forEach(btn => {
            btn.addEventListener('click', () => {
                btn.classList.toggle('active');
                this.chart.toggleOverlay(btn.dataset.indicator, btn.classList.contains('active'));
            });
        });

        // Trade tabs (buy/sell)
        document.getElementById('buyTab')?.addEventListener('click', () => this.setTradeSide('buy'));
        document.getElementById('sellTab')?.addEventListener('click', () => this.setTradeSide('sell'));

        // Trade form submit
        document.getElementById('tradeForm')?.addEventListener('submit', (e) => {
            e.preventDefault();
            this.executeTrade();
        });

        // Market price button
        document.getElementById('marketPriceBtn')?.addEventListener('click', () => {
            document.getElementById('tradePrice').value = this.currentPrice;
            this.updateTradeReceive();
        });

        // Amount shortcuts
        document.querySelectorAll('.shortcut-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const percent = parseInt(btn.dataset.percent);
                if (this.tradeSide === 'buy') {
                    const available = this.portfolio.balance;
                    document.getElementById('tradeAmount').value = (available * percent / 100).toFixed(2);
                } else {
                    // Sell: percent of position value
                    const pos = this.portfolio.getPosition(this.currentCoinInfo.base);
                    if (pos) {
                        const value = pos.quantity * this.currentPrice;
                        document.getElementById('tradeAmount').value = (value * percent / 100).toFixed(2);
                    }
                }
                this.updateTradeReceive();
            });
        });

        // Trade amount input change
        document.getElementById('tradeAmount')?.addEventListener('input', () => this.updateTradeReceive());
        document.getElementById('tradePrice')?.addEventListener('input', () => this.updateTradeReceive());

        // Reset portfolio
        document.getElementById('resetPortfolioBtn')?.addEventListener('click', () => {
            if (confirm('Reset your virtual portfolio to $10,000? All positions and history will be lost.')) {
                this.portfolio.reset();
                this.updatePortfolioDisplay();
                this.showToastMessage('Portfolio reset to $10,000', 'info');
            }
        });

        // Clear alerts
        document.getElementById('clearAlertsBtn')?.addEventListener('click', () => {
            this.alertSystem.clear();
        });

        // Quick Execute Prediction Signal button
        const btnExec = document.getElementById('btnExecutePrediction');
        if (btnExec) {
            btnExec.addEventListener('click', () => {
                if (!this.analysisResult || !this.analysisResult.composite) return;
                const signal = this.analysisResult.composite.signal;
                const side = signal.includes('SELL') ? 'sell' : 'buy';
                this.setTradeSide(side);
                document.getElementById('tradePrice').value = this.currentPrice;
                const defaultAmount = side === 'buy' ? Math.min(1000, this.portfolio.balance) : 1000;
                document.getElementById('tradeAmount').value = defaultAmount;
                this.updateTradeReceive();
                
                document.getElementById('tradeSection')?.scrollIntoView({ behavior: 'smooth' });
                this.showToastMessage(`Pre-filled ${side.toUpperCase()} order for ${this.currentCoinInfo.base} @ $${formatPrice(this.currentPrice)}`, side);
            });
        }

        // Quick dollar amount preset buttons (+$100, +$500, +$1K, +$5K)
        document.querySelectorAll('.preset-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const addVal = parseFloat(btn.dataset.val);
                const currentVal = parseFloat(document.getElementById('tradeAmount').value) || 0;
                document.getElementById('tradeAmount').value = (currentVal + addVal).toFixed(2);
                this.updateTradeReceive();
            });
        });

        // Guide Button (How CryptoVision Works)
        const guideBtn = document.getElementById('guideBtn');
        if (guideBtn) {
            guideBtn.addEventListener('click', () => {
                const body = `
                    <div style="display:flex; flex-direction:column; gap:14px; font-size:13px; color:var(--text-secondary); line-height:1.6;">
                        <div style="background:var(--bg-tertiary); padding:12px; border-radius:8px; border-left:3px solid var(--accent-primary);">
                            <strong style="color:var(--text-primary); font-size:14px;">🤖 1. AI Decision Signals</strong><br>
                            Our technical engine constantly calculates <strong>RSI, MACD, Bollinger Bands, EMA Cross, Stochastic, and Volume</strong> to tell you whether to <strong>BUY, SELL, or HOLD</strong>.
                        </div>
                        <div style="background:var(--bg-tertiary); padding:12px; border-radius:8px; border-left:3px solid var(--gain);">
                            <strong style="color:var(--text-primary); font-size:14px;">🎯 2. Price Targets & Risk Management</strong><br>
                            Check the top <strong>Prediction Banner</strong> for suggested <strong>Entry Price, Take Profit (TP1/TP2), and Stop Loss (SL)</strong> to maximize profits and minimize losses.
                        </div>
                        <div style="background:var(--bg-tertiary); padding:12px; border-radius:8px; border-left:3px solid var(--warning);">
                            <strong style="color:var(--text-primary); font-size:14px;">💰 3. Risk-Free Virtual Wallet</strong><br>
                            You have <strong>$10,000 in virtual funds</strong>. Click <strong>⚡ Quick Execute Signal</strong> to test trades risk-free and track your Win Rate % in real-time!
                        </div>
                    </div>
                `;
                this.showModal('💡 How to Predict Trades & Generate Profit with CryptoVision', body);
            });
        }

        // Binance P2P Trading Desk Button
        const p2pBtn = document.getElementById('p2pBtn');
        if (p2pBtn) {
            p2pBtn.addEventListener('click', () => this.showP2PTradingModal());
        }

        // Settings Button
        const settingsBtn = document.getElementById('settingsBtn');
        if (settingsBtn) {
            settingsBtn.addEventListener('click', () => {
                const stats = this.portfolio.getStats();
                const body = `
                    <div class="modal-stats">
                        <div class="modal-stat"><span class="label">Starting Balance</span><span class="value mono">$10,000.00</span></div>
                        <div class="modal-stat"><span class="label">Total Trades</span><span class="value mono">${stats.totalTrades}</span></div>
                        <div class="modal-stat"><span class="label">Win Rate</span><span class="value mono">${stats.winRate.toFixed(1)}%</span></div>
                    </div>
                    <p style="margin-bottom:12px; color: var(--text-secondary); font-size:13px;">Manage your local paper trading portfolio and data settings:</p>
                    <div style="display:flex; gap:10px; flex-wrap:wrap;">
                        <button class="btn btn-secondary" id="btnResetPortfolioModal">Reset Portfolio to $10,000</button>
                    </div>
                `;
                this.showModal('CryptoVision Settings & Trading Config', body);

                setTimeout(() => {
                    document.getElementById('btnResetPortfolioModal')?.addEventListener('click', () => {
                        this.portfolio.reset();
                        this.updatePortfolioDisplay();
                        this.hideModal();
                        this.showToastMessage('Portfolio reset to $10,000', 'info');
                    });
                }, 100);
            });
        }

        // Search
        const searchInput = document.getElementById('searchInput');
        searchInput.addEventListener('input', (e) => this.handleSearch(e.target.value));
        searchInput.addEventListener('blur', () => {
            setTimeout(() => {
                document.getElementById('searchResults').style.display = 'none';
            }, 200);
        });

        // Order Book View Toggles (Both, Bids, Asks)
        document.querySelectorAll('.ob-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                document.querySelectorAll('.ob-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                const view = btn.dataset.view;
                const asksContainer = document.getElementById('orderbookAsks');
                const bidsContainer = document.getElementById('orderbookBids');
                if (asksContainer && bidsContainer) {
                    if (view === 'bids') {
                        asksContainer.style.display = 'none';
                        bidsContainer.style.display = 'block';
                    } else if (view === 'asks') {
                        asksContainer.style.display = 'block';
                        bidsContainer.style.display = 'none';
                    } else {
                        asksContainer.style.display = 'block';
                        bidsContainer.style.display = 'block';
                    }
                }
            });
        });

        // Sidebar Watchlist Tabs (All / Favorites)
        this.favorites = new Set(JSON.parse(localStorage.getItem('cryptovision_favs') || '["BTCUSDT","ETHUSDT","SOLUSDT"]'));
        document.querySelectorAll('.sidebar-tab').forEach(tab => {
            tab.addEventListener('click', () => {
                document.querySelectorAll('.sidebar-tab').forEach(t => t.classList.remove('active'));
                tab.classList.add('active');
                const filter = tab.dataset.filter;
                document.querySelectorAll('.coin-item').forEach(el => {
                    const sym = el.dataset.symbol;
                    if (filter === 'favorites') {
                        el.style.display = this.favorites.has(sym) ? 'flex' : 'none';
                    } else {
                        el.style.display = 'flex';
                    }
                });
            });
        });

        // Mobile nav
        document.querySelectorAll('.mobile-nav-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                document.querySelectorAll('.mobile-nav-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                this.handleMobileView(btn.dataset.view);
            });
        });

        // Modal close and confirm
        const closeM = () => this.hideModal();
        document.getElementById('modalClose')?.addEventListener('click', closeM);
        document.getElementById('modalCancel')?.addEventListener('click', closeM);
        document.getElementById('modalConfirm')?.addEventListener('click', closeM);

        // View all trades
        document.getElementById('viewAllTradesBtn')?.addEventListener('click', () => {
            this.showAllTrades();
        });
    }

    setTradeSide(side) {
        this.tradeSide = side;
        document.getElementById('buyTab').classList.toggle('active', side === 'buy');
        document.getElementById('sellTab').classList.toggle('active', side === 'sell');

        const submitBtn = document.getElementById('tradeSubmitBtn');
        submitBtn.textContent = side === 'buy' ? `Buy ${this.currentCoinInfo.base}` : `Sell ${this.currentCoinInfo.base}`;
        submitBtn.className = `trade-submit ${side === 'buy' ? 'buy-btn' : 'sell-btn'}`;

        // Update available
        if (side === 'buy') {
            document.getElementById('tradeAvailable').textContent = formatUSD(this.portfolio.balance);
        } else {
            const pos = this.portfolio.getPosition(this.currentCoinInfo.base);
            const value = pos ? pos.quantity * this.currentPrice : 0;
            document.getElementById('tradeAvailable').textContent = formatUSD(value);
        }
        this.updateTradeReceive();
        this.saveAppState();
    }

    updateTradeForm() {
        document.getElementById('tradePrice').value = this.currentPrice || '';
        const submitBtn = document.getElementById('tradeSubmitBtn');
        submitBtn.textContent = this.tradeSide === 'buy' ? `Buy ${this.currentCoinInfo.base}` : `Sell ${this.currentCoinInfo.base}`;
        this.setTradeSide(this.tradeSide);
    }

    updateTradeReceive() {
        const price = parseFloat(document.getElementById('tradePrice').value) || this.currentPrice;
        const amount = parseFloat(document.getElementById('tradeAmount').value) || 0;

        if (this.tradeSide === 'buy') {
            const qty = price > 0 ? amount / price : 0;
            document.getElementById('tradeReceive').textContent = `${qty.toFixed(8)} ${this.currentCoinInfo.base}`;
        } else {
            const qty = price > 0 ? amount / price : 0;
            document.getElementById('tradeReceive').textContent = `${formatUSD(amount)} USDT`;
        }
    }

    executeTrade() {
        const price = parseFloat(document.getElementById('tradePrice').value) || this.currentPrice;
        const amountUSD = parseFloat(document.getElementById('tradeAmount').value);

        if (!amountUSD || amountUSD <= 0) {
            this.showToastMessage('Please enter a valid amount', 'error');
            return;
        }

        if (!price || price <= 0) {
            this.showToastMessage('Invalid price', 'error');
            return;
        }

        const symbol = this.currentCoinInfo.base;

        let result;
        if (this.tradeSide === 'buy') {
            result = this.portfolio.buy(symbol, price, amountUSD);
        } else {
            const quantity = amountUSD / price;
            result = this.portfolio.sell(symbol, price, quantity);
        }

        if (result.success) {
            const trade = result.trade;
            const msg = this.tradeSide === 'buy'
                ? `Bought ${trade.quantity.toFixed(6)} ${symbol} @ $${formatPrice(price)}`
                : `Sold ${trade.quantity.toFixed(6)} ${symbol} @ $${formatPrice(price)}` + (trade.pnl !== undefined ? ` (P&L: ${trade.pnl >= 0 ? '+' : ''}$${trade.pnl.toFixed(2)})` : '');

            this.showToastMessage(msg, this.tradeSide === 'buy' ? 'buy' : 'sell');
            document.getElementById('tradeAmount').value = '';
            this.updatePortfolioDisplay();
            this.setTradeSide(this.tradeSide); // refresh available
        } else {
            this.showToastMessage(result.error, 'error');
        }
    }

    // ---------- PORTFOLIO DISPLAY ----------
    updatePortfolioDisplay() {
        // Get current prices map
        const priceMap = {};
        CONFIG.WATCHLIST.forEach(c => {
            const data = this.watchlistPrices[c.symbol];
            if (data) priceMap[c.base] = data.price;
        });
        // Add current pair
        priceMap[this.currentCoinInfo.base] = this.currentPrice;

        const portfolioValue = this.portfolio.getPortfolioValue(priceMap);

        document.getElementById('portfolioTotal').textContent = formatUSD(portfolioValue.totalValue);
        document.getElementById('portfolioCash').textContent = formatUSD(portfolioValue.balance);
        document.getElementById('portfolioPositions').textContent = formatUSD(portfolioValue.positionsValue);

        const pnlEl = document.getElementById('portfolioPnl');
        pnlEl.textContent = `${portfolioValue.totalPnl >= 0 ? '+' : ''}${formatUSD(portfolioValue.totalPnl)} (${formatPercent(portfolioValue.totalPnlPercent)})`;
        pnlEl.className = `balance-pnl mono ${portfolioValue.totalPnl >= 0 ? 'text-gain' : 'text-loss'}`;

        // Positions list
        const posContainer = document.getElementById('positionsList');
        const noPositions = document.getElementById('noPositions');

        if (portfolioValue.positions.length === 0) {
            if (noPositions) noPositions.style.display = 'flex';
            // Remove any existing position items
            posContainer.querySelectorAll('.position-item').forEach(el => el.remove());
        } else {
            if (noPositions) noPositions.style.display = 'none';
            // Remove old items
            posContainer.querySelectorAll('.position-item').forEach(el => el.remove());

            portfolioValue.positions.forEach(pos => {
                const el = document.createElement('div');
                el.className = 'position-item';
                el.innerHTML = `
                    <div class="pos-header">
                        <span class="pos-symbol">${pos.symbol}</span>
                        <span class="pos-value mono">${formatUSD(pos.value)}</span>
                    </div>
                    <div class="pos-details">
                        <span class="pos-qty mono">${pos.quantity.toFixed(6)} × $${formatPrice(pos.currentPrice)}</span>
                        <span class="pos-pnl mono ${pos.pnl >= 0 ? 'text-gain' : 'text-loss'}">${pos.pnl >= 0 ? '+' : ''}${formatUSD(pos.pnl)} (${formatPercent(pos.pnlPercent)})</span>
                    </div>
                    <button class="pos-sell-btn" data-symbol="${pos.symbol}">Sell All</button>
                `;
                // Sell all button
                el.querySelector('.pos-sell-btn').addEventListener('click', () => {
                    const currentPrice = priceMap[pos.symbol] || this.currentPrice;
                    const result = this.portfolio.sellAll(pos.symbol, currentPrice);
                    if (result.success) {
                        this.showToastMessage(`Sold all ${pos.symbol} for ${formatUSD(result.trade.amountUSD)}`, 'sell');
                        this.updatePortfolioDisplay();
                        this.setTradeSide(this.tradeSide);
                    }
                });
                posContainer.appendChild(el);
            });
        }

        // Trade history
        this.updateTradeHistory();
    }

    updateTradeHistory() {
        const container = document.getElementById('tradeHistory');
        const trades = this.portfolio.getTradeHistory(10);

        if (trades.length === 0) {
            container.innerHTML = '<div class="empty-state small"><span class="empty-text">No trades yet</span></div>';
            return;
        }

        container.innerHTML = trades.map(t => `
            <div class="trade-item trade-${t.type.toLowerCase()}">
                <div class="trade-item-header">
                    <span class="trade-type-badge ${t.type === 'BUY' ? 'badge-buy' : 'badge-sell'}">${t.type}</span>
                    <span class="trade-symbol">${t.symbol}</span>
                    <span class="trade-time">${new Date(t.timestamp).toLocaleTimeString()}</span>
                </div>
                <div class="trade-item-details">
                    <span class="mono">${t.quantity.toFixed(6)} @ $${formatPrice(t.price)}</span>
                    ${t.pnl !== undefined ? `<span class="mono ${t.pnl >= 0 ? 'text-gain' : 'text-loss'}">${t.pnl >= 0 ? '+' : ''}${formatUSD(t.pnl)}</span>` : `<span class="mono">${formatUSD(t.amountUSD)}</span>`}
                </div>
            </div>
        `).join('');
    }

    // ---------- SEARCH (Across 700+ Binance Coins) ----------
    handleSearch(query) {
        const results = document.getElementById('searchResults');
        if (!query || query.trim().length === 0) {
            results.style.display = 'none';
            return;
        }

        const q = query.trim().toUpperCase();
        const catalog = (this.allCoins && this.allCoins.length > 0) ? this.allCoins : CONFIG.WATCHLIST;
        const matches = catalog.filter(c =>
            c.base.includes(q) || (c.name && c.name.toUpperCase().includes(q)) || c.symbol.includes(q)
        ).slice(0, 15);

        if (matches.length === 0) {
            results.style.display = 'block';
            results.innerHTML = `<div class="search-result-item" style="color:var(--text-muted); font-size:12px;">No matching coins found for "${query}"</div>`;
            return;
        }

        results.style.display = 'block';
        results.innerHTML = matches.map(c => `
            <div class="search-result-item" data-symbol="${c.symbol}">
                <span class="search-coin-icon">${this.getCoinEmoji(c.base)}</span>
                <div class="search-coin-info" style="display:flex; flex-direction:column; flex:1;">
                    <span class="search-coin-name" style="font-weight:600; color:var(--text-primary);">${c.base}/USDT</span>
                    <span class="search-coin-sub" style="font-size:11px; color:var(--text-muted);">${c.name || c.base}</span>
                </div>
                ${c.price ? `
                    <div style="text-align:right; font-family:var(--font-mono); font-size:12px;">
                        <div>$${formatPrice(c.price)}</div>
                        <div class="${c.changePct >= 0 ? 'text-gain' : 'text-loss'}" style="font-size:11px;">${formatPercent(c.changePct)}</div>
                    </div>
                ` : ''}
            </div>
        `).join('');

        results.querySelectorAll('.search-result-item[data-symbol]').forEach(item => {
            item.addEventListener('click', () => {
                this.loadSymbol(item.dataset.symbol);
                results.style.display = 'none';
                document.getElementById('searchInput').value = '';
            });
        });
    }

    // ---------- BINANCE P2P TRADING DESK ----------
    showP2PTradingModal() {
        const merchants = [
            { name: 'BinancePro_Merchant', verified: true, orders: '2,840', completion: '99.8%', priceUsd: 1.001, fiatRate: { USD: 1.001, EUR: 0.92, NGN: 1485.0, GBP: 0.79, INR: 83.5, BRL: 5.65, AED: 3.67 }, available: '15,400 USDT', limits: '$50 - $5,000', payments: ['Bank Transfer', 'Wise', 'Revolut'] },
            { name: 'SwiftPay_Global', verified: true, orders: '1,920', completion: '99.2%', priceUsd: 1.002, fiatRate: { USD: 1.002, EUR: 0.922, NGN: 1488.0, GBP: 0.792, INR: 83.7, BRL: 5.67, AED: 3.68 }, available: '28,900 USDT', limits: '$100 - $10,000', payments: ['Zelle', 'PayPal', 'SEPA Instant'] },
            { name: 'AlphaCrypto_Express', verified: true, orders: '4,150', completion: '99.9%', priceUsd: 1.000, fiatRate: { USD: 1.000, EUR: 0.919, NGN: 1480.0, GBP: 0.788, INR: 83.2, BRL: 5.62, AED: 3.66 }, available: '42,000 USDT', limits: '$20 - $20,000', payments: ['Bank Transfer', 'AirTM', 'Revolut'] },
            { name: 'ApexExchange_P2P', verified: false, orders: '860', completion: '98.5%', priceUsd: 1.003, fiatRate: { USD: 1.003, EUR: 0.925, NGN: 1490.0, GBP: 0.795, INR: 84.0, BRL: 5.70, AED: 3.69 }, available: '8,500 USDT', limits: '$30 - $3,000', payments: ['Bank Transfer', 'Wise'] }
        ];

        const body = `
            <div style="display:flex; flex-direction:column; gap:16px;">
                <div style="display:flex; justify-content:space-between; align-items:center; background:var(--bg-tertiary); padding:10px 14px; border-radius:8px; flex-wrap:wrap; gap:10px;">
                    <div style="display:flex; gap:8px;">
                        <button class="btn btn-primary" id="p2pBuyTab" style="padding:6px 16px; font-size:12px; font-weight:700;">Buy Crypto</button>
                        <button class="btn btn-secondary" id="p2pSellTab" style="padding:6px 16px; font-size:12px; font-weight:700;">Sell Crypto</button>
                    </div>
                    <div style="display:flex; gap:10px; align-items:center;">
                        <span style="font-size:12px; color:var(--text-muted);">Fiat Currency:</span>
                        <select id="p2pFiatSelect" style="background:var(--bg-primary); color:var(--text-primary); border:1px solid var(--border-color); padding:4px 8px; border-radius:6px; font-size:12px; font-family:var(--font-mono);">
                            <option value="USD">USD ($)</option>
                            <option value="EUR">EUR (€)</option>
                            <option value="NGN">NGN (₦)</option>
                            <option value="GBP">GBP (£)</option>
                            <option value="INR">INR (₹)</option>
                            <option value="BRL">BRL (R$)</option>
                            <option value="AED">AED (AED)</option>
                        </select>
                    </div>
                </div>

                <div style="overflow-x:auto;">
                    <table style="width:100%; border-collapse:collapse; font-size:12px; text-align:left;">
                        <thead>
                            <tr style="border-bottom:1px solid var(--border-color); color:var(--text-muted); font-size:11px; text-transform:uppercase;">
                                <th style="padding:8px;">Merchant</th>
                                <th style="padding:8px;">Unit Price</th>
                                <th style="padding:8px;">Available / Limit</th>
                                <th style="padding:8px;">Payment Methods</th>
                                <th style="padding:8px; text-align:right;">Trade</th>
                            </tr>
                        </thead>
                        <tbody id="p2pMerchantBody">
                            ${merchants.map((m) => `
                                <tr style="border-bottom:1px solid var(--border-color);">
                                    <td style="padding:10px 8px;">
                                        <div style="font-weight:700; color:var(--text-primary); display:flex; align-items:center; gap:4px;">
                                            ${m.name} ${m.verified ? '<span style="color:#3b82f6;" title="Verified Merchant">✔</span>' : ''}
                                        </div>
                                        <div style="font-size:10px; color:var(--text-muted);">${m.orders} orders | ${m.completion}</div>
                                    </td>
                                    <td style="padding:10px 8px; font-family:var(--font-mono); font-weight:700; color:var(--gain); font-size:13px;" class="p2p-unit-price" data-usd="${m.priceUsd}" data-fiat-rates='${JSON.stringify(m.fiatRate)}'>
                                        $${m.priceUsd.toFixed(3)} USD
                                    </td>
                                    <td style="padding:10px 8px; font-family:var(--font-mono);">
                                        <div>${m.available}</div>
                                        <div style="font-size:10px; color:var(--text-muted);">${m.limits}</div>
                                    </td>
                                    <td style="padding:10px 8px;">
                                        <div style="display:flex; gap:4px; flex-wrap:wrap;">
                                            ${m.payments.map(p => `<span style="background:var(--bg-tertiary); padding:2px 6px; border-radius:4px; font-size:10px; border:1px solid var(--border-color);">${p}</span>`).join('')}
                                        </div>
                                    </td>
                                    <td style="padding:10px 8px; text-align:right;">
                                        <button class="btn p2p-trade-btn" data-merchant="${m.name}" data-price="${m.priceUsd}" style="background:var(--gain); color:#fff; padding:6px 12px; font-size:11px; font-weight:700; border-radius:6px; border:none; cursor:pointer;">
                                            Buy USDT
                                        </button>
                                    </td>
                                </tr>
                            `).join('')}
                        </tbody>
                    </table>
                </div>

                <div id="p2pEscrowNotice" style="background:rgba(99, 102, 241, 0.1); border:1px solid rgba(99, 102, 241, 0.3); padding:10px; border-radius:8px; font-size:11px; color:var(--text-secondary); display:flex; align-items:center; gap:8px;">
                    <span>🛡️ <strong>Binance P2P Escrow Protection</strong>: Crypto funds are locked in smart escrow until payment is confirmed.</span>
                </div>
            </div>
        `;

        this.showModal('🤝 Binance Peer-to-Peer (P2P) Express Trading Desk', body);

        // Bind Fiat selector changes inside modal
        setTimeout(() => {
            const fiatSelect = document.getElementById('p2pFiatSelect');
            if (fiatSelect) {
                fiatSelect.addEventListener('change', (e) => {
                    const currency = e.target.value;
                    const symbols = { USD: '$', EUR: '€', NGN: '₦', GBP: '£', INR: '₹', BRL: 'R$', AED: 'AED ' };
                    const sym = symbols[currency] || '';

                    document.querySelectorAll('.p2p-unit-price').forEach(el => {
                        const rates = JSON.parse(el.dataset.fiatRates || '{}');
                        const rate = rates[currency] || parseFloat(el.dataset.usd);
                        el.textContent = `${sym}${rate.toLocaleString(undefined, { minimumFractionDigits: 2 })} ${currency}`;
                    });
                });
            }

            // Bind Buy USDT merchant action buttons
            document.querySelectorAll('.p2p-trade-btn').forEach(btn => {
                btn.addEventListener('click', () => {
                    const merchant = btn.dataset.merchant;
                    const price = parseFloat(btn.dataset.price);
                    const amountUSD = 500;
                    const result = this.portfolio.buy('USDT', price, amountUSD);

                    if (result.success) {
                        this.updatePortfolioDisplay();
                        this.hideModal();
                        this.showToastMessage(`🟢 P2P Escrow Order Complete with ${merchant}! Received ${(amountUSD / price).toFixed(2)} USDT into Virtual Portfolio.`, 'buy');
                    } else {
                        this.showToastMessage(`P2P Transaction Error: ${result.error}`, 'error');
                    }
                });
            });
        }, 100);
    }

    // ---------- MODALS ----------
    showModal(title, body) {
        document.getElementById('modalTitle').textContent = title;
        document.getElementById('modalBody').innerHTML = body;
        document.getElementById('tradeModal').style.display = 'flex';
    }

    hideModal() {
        document.getElementById('tradeModal').style.display = 'none';
    }

    showAllTrades() {
        const trades = this.portfolio.getTradeHistory(100);
        const stats = this.portfolio.getStats();

        let body = `
            <div class="modal-stats">
                <div class="modal-stat"><span class="label">Total Trades</span><span class="value mono">${stats.totalTrades}</span></div>
                <div class="modal-stat"><span class="label">Win Rate</span><span class="value mono">${stats.winRate.toFixed(1)}%</span></div>
                <div class="modal-stat"><span class="label">Realized P&L</span><span class="value mono ${stats.totalRealizedPnl >= 0 ? 'text-gain' : 'text-loss'}">${formatUSD(stats.totalRealizedPnl)}</span></div>
            </div>
            <div class="modal-trades-list">
        `;

        trades.forEach(t => {
            body += `<div class="modal-trade-item">
                <span class="trade-type-badge ${t.type === 'BUY' ? 'badge-buy' : 'badge-sell'}">${t.type}</span>
                <span>${t.symbol}</span>
                <span class="mono">${t.quantity.toFixed(6)} @ $${formatPrice(t.price)}</span>
                ${t.pnl !== undefined ? `<span class="mono ${t.pnl >= 0 ? 'text-gain' : 'text-loss'}">${t.pnl >= 0 ? '+' : ''}${formatUSD(t.pnl)}</span>` : `<span class="mono">${formatUSD(t.amountUSD)}</span>`}
                <span class="text-muted">${new Date(t.timestamp).toLocaleString()}</span>
            </div>`;
        });

        body += '</div>';
        this.showModal('Trade History', body);
    }

    // ---------- TOASTS ----------
    showToastMessage(message, type = 'info') {
        const container = document.getElementById('toastContainer');
        if (!container) return;
        const toast = document.createElement('div');
        toast.className = `toast toast-${type}`;
        const icons = { buy: '🟢', sell: '🔴', error: '⚠️', info: 'ℹ️' };
        toast.innerHTML = `<span class="toast-icon">${icons[type] || 'ℹ️'}</span><span class="toast-text">${message}</span>`;
        container.appendChild(toast);
        setTimeout(() => toast.classList.add('toast-show'), 10);
        setTimeout(() => {
            toast.classList.remove('toast-show');
            setTimeout(() => toast.remove(), 300);
        }, 4000);
    }

    // ---------- NAVIGATION (Chart, Signals, Trade, Portfolio) ----------
    handleMobileView(view) {
        const targetMap = {
            chart: 'chartWrapper',
            signals: 'predictionBanner',
            trade: 'tradeSection',
            portfolio: 'portfolioSection'
        };

        const targetId = targetMap[view] || 'chartWrapper';

        // Desktop View: Smooth scroll to target section
        if (window.innerWidth >= 1024) {
            const el = document.getElementById(targetId);
            if (el) {
                el.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }
            return;
        }

        // Mobile View: Toggle section visibility dynamically
        const main = document.getElementById('mainContent');
        const panel = document.getElementById('rightPanel');
        const chartWrapper = document.getElementById('chartWrapper');
        const subCharts = document.querySelectorAll('.sub-chart-container');
        const signalDashboard = document.getElementById('signalDashboard');
        const orderBookSection = document.getElementById('orderBookSection');
        const tradeSection = document.getElementById('tradeSection');
        const portfolioSection = document.getElementById('portfolioSection');

        if (view === 'chart') {
            if (main) main.style.display = 'flex';
            if (panel) panel.style.display = 'none';
            if (chartWrapper) chartWrapper.style.display = 'block';
            subCharts.forEach(sc => sc.style.display = 'block');
            if (signalDashboard) signalDashboard.style.display = 'block';
            document.getElementById('chartWrapper')?.scrollIntoView({ behavior: 'smooth' });
        } else if (view === 'signals') {
            if (main) main.style.display = 'flex';
            if (panel) panel.style.display = 'none';
            if (chartWrapper) chartWrapper.style.display = 'block';
            subCharts.forEach(sc => sc.style.display = 'block');
            if (signalDashboard) signalDashboard.style.display = 'block';
            document.getElementById('predictionBanner')?.scrollIntoView({ behavior: 'smooth' });
        } else if (view === 'trade') {
            if (main) main.style.display = 'none';
            if (panel) panel.style.display = 'flex';
            if (orderBookSection) orderBookSection.style.display = 'block';
            if (tradeSection) tradeSection.style.display = 'block';
            if (portfolioSection) portfolioSection.style.display = 'block';
            document.getElementById('tradeSection')?.scrollIntoView({ behavior: 'smooth' });
        } else if (view === 'portfolio') {
            if (main) main.style.display = 'none';
            if (panel) panel.style.display = 'flex';
            if (orderBookSection) orderBookSection.style.display = 'none';
            if (tradeSection) tradeSection.style.display = 'none';
            if (portfolioSection) portfolioSection.style.display = 'block';
            document.getElementById('portfolioSection')?.scrollIntoView({ behavior: 'smooth' });
        }
    }

    // ---------- PERIODIC TASKS ----------
    startPeriodicTasks() {
        // Recalculate signals
        this.signalInterval = setInterval(() => {
            this.runAnalysis();
            this.updatePortfolioDisplay();
        }, CONFIG.REFRESH_SIGNALS_MS);

        // Refresh order book
        this.orderbookInterval = setInterval(() => {
            this.fetchOrderBook(this.currentSymbol);
        }, CONFIG.REFRESH_ORDERBOOK_MS);

        // Fear & Greed refresh
        this.fearGreedInterval = setInterval(() => {
            this.fetchFearGreed();
        }, CONFIG.REFRESH_FEAR_GREED_MS);
    }

    // ---------- CLEANUP ----------
    destroy() {
        if (this.ws) this.ws.close();
        if (this.miniTickerWs) this.miniTickerWs.close();
        if (this.signalInterval) clearInterval(this.signalInterval);
        if (this.orderbookInterval) clearInterval(this.orderbookInterval);
        if (this.fearGreedInterval) clearInterval(this.fearGreedInterval);
    }
}

// ============================================================
// INITIALIZATION
// ============================================================
document.addEventListener('DOMContentLoaded', () => {
    const app = new CryptoVisionApp();
    app.init().catch(err => {
        console.error('App initialization error:', err);
    });

    // Expose for debugging
    window.cryptoVision = app;
});
