window.TechnicalAnalysis = class TechnicalAnalysis {
    /**
     * Calculate Simple Moving Average (SMA)
     * @param {Array} closes - Array of {time, close} objects
     * @param {number} period - SMA period
     * @returns {Array} Array of {time, value}
     */
    static calculateSMA(closes, period) {
        const result = [];
        if (closes.length < period) return result;

        for (let i = period - 1; i < closes.length; i++) {
            let sum = 0;
            for (let j = 0; j < period; j++) {
                sum += closes[i - j].close;
            }
            result.push({
                time: closes[i].time,
                value: sum / period
            });
        }
        return result;
    }

    /**
     * Calculate Exponential Moving Average (EMA)
     * @param {Array} closes - Array of {time, close} objects
     * @param {number} period - EMA period
     * @returns {Array} Array of {time, value}
     */
    static calculateEMA(closes, period) {
        const result = [];
        if (closes.length < period) return result;

        const k = 2 / (period + 1);
        
        // Initial EMA is SMA of the first 'period' elements
        let sum = 0;
        for (let i = 0; i < period; i++) {
            sum += closes[i].close;
        }
        let prevEma = sum / period;
        
        result.push({ time: closes[period - 1].time, value: prevEma });

        for (let i = period; i < closes.length; i++) {
            const ema = (closes[i].close - prevEma) * k + prevEma;
            result.push({ time: closes[i].time, value: ema });
            prevEma = ema;
        }
        return result;
    }

    /**
     * Calculate Relative Strength Index (RSI) using Wilder's Smoothing
     * @param {Array} closes - Array of {time, close} objects
     * @param {number} period - RSI period, default 14
     * @returns {Array} Array of {time, value}
     */
    static calculateRSI(closes, period = 14) {
        const result = [];
        if (closes.length <= period) return result;

        let gains = 0;
        let losses = 0;

        // Calculate initial average gain/loss over the first period
        for (let i = 1; i <= period; i++) {
            const change = closes[i].close - closes[i - 1].close;
            if (change > 0) {
                gains += change;
            } else {
                losses -= change;
            }
        }

        let avgGain = gains / period;
        let avgLoss = losses / period;

        let rs = avgLoss === 0 ? 0 : avgGain / avgLoss;
        let rsi = avgLoss === 0 ? 100 : 100 - (100 / (1 + rs));

        result.push({ time: closes[period].time, value: rsi });

        // Wilder's smoothing for subsequent values
        for (let i = period + 1; i < closes.length; i++) {
            const change = closes[i].close - closes[i - 1].close;
            const currentGain = change > 0 ? change : 0;
            const currentLoss = change < 0 ? -change : 0;

            avgGain = (avgGain * (period - 1) + currentGain) / period;
            avgLoss = (avgLoss * (period - 1) + currentLoss) / period;

            rs = avgLoss === 0 ? 0 : avgGain / avgLoss;
            rsi = avgLoss === 0 ? 100 : 100 - (100 / (1 + rs));

            result.push({ time: closes[i].time, value: rsi });
        }
        return result;
    }

    /**
     * Calculate Moving Average Convergence Divergence (MACD)
     * @param {Array} closes - Array of {time, close} objects
     * @param {number} fastPeriod - Fast EMA period, default 12
     * @param {number} slowPeriod - Slow EMA period, default 26
     * @param {number} signalPeriod - Signal EMA period, default 9
     * @returns {Array} Array of {time, macd, signal, histogram}
     */
    static calculateMACD(closes, fastPeriod = 12, slowPeriod = 26, signalPeriod = 9) {
        const result = [];
        if (closes.length < slowPeriod) return result;

        const fastEMA = this.calculateEMA(closes, fastPeriod);
        const slowEMA = this.calculateEMA(closes, slowPeriod);

        const macdLineArr = [];
        // Map slow EMA for easy lookup
        const slowMap = new Map();
        for (const item of slowEMA) {
            slowMap.set(item.time, item.value);
        }
        
        // MACD Line = Fast EMA - Slow EMA
        for (const fItem of fastEMA) {
            if (slowMap.has(fItem.time)) {
                macdLineArr.push({ time: fItem.time, close: fItem.value - slowMap.get(fItem.time) });
            }
        }

        // Signal Line = EMA of MACD Line
        const signalEMA = this.calculateEMA(macdLineArr, signalPeriod);
        const signalMap = new Map();
        for (const item of signalEMA) {
            signalMap.set(item.time, item.value);
        }

        for (const mItem of macdLineArr) {
            if (signalMap.has(mItem.time)) {
                const signalVal = signalMap.get(mItem.time);
                result.push({
                    time: mItem.time,
                    macd: mItem.close,
                    signal: signalVal,
                    histogram: mItem.close - signalVal
                });
            }
        }
        return result;
    }

    /**
     * Calculate Bollinger Bands
     * @param {Array} closes - Array of {time, close} objects
     * @param {number} period - SMA period, default 20
     * @param {number} stdDev - Multiplier for standard deviation, default 2
     * @returns {Array} Array of {time, upper, middle, lower}
     */
    static calculateBollingerBands(closes, period = 20, stdDev = 2) {
        const result = [];
        if (closes.length < period) return result;

        for (let i = period - 1; i < closes.length; i++) {
            let sum = 0;
            for (let j = 0; j < period; j++) {
                sum += closes[i - j].close;
            }
            const middle = sum / period;

            let varianceSum = 0;
            for (let j = 0; j < period; j++) {
                varianceSum += Math.pow(closes[i - j].close - middle, 2);
            }
            const variance = varianceSum / period;
            const standardDeviation = Math.sqrt(variance);

            result.push({
                time: closes[i].time,
                middle: middle,
                upper: middle + stdDev * standardDeviation,
                lower: middle - stdDev * standardDeviation
            });
        }
        return result;
    }

    /**
     * Calculate Stochastic Oscillator
     * @param {Array} candles - Array of {time, high, low, close} objects
     * @param {number} kPeriod - Lookback period for %K, default 14
     * @param {number} dPeriod - SMA period for %D, default 3
     * @returns {Array} Array of {time, k, d}
     */
    static calculateStochastic(candles, kPeriod = 14, dPeriod = 3) {
        const result = [];
        if (candles.length < kPeriod) return result;

        const kArr = [];
        for (let i = kPeriod - 1; i < candles.length; i++) {
            let highestHigh = candles[i].high;
            let lowestLow = candles[i].low;

            for (let j = 0; j < kPeriod; j++) {
                if (candles[i - j].high > highestHigh) highestHigh = candles[i - j].high;
                if (candles[i - j].low < lowestLow) lowestLow = candles[i - j].low;
            }

            const currentClose = candles[i].close;
            let k = 0;
            if (highestHigh !== lowestLow) {
                k = ((currentClose - lowestLow) / (highestHigh - lowestLow)) * 100;
            }
            // Temporarily mapping 'k' to 'close' to reuse calculateSMA for %D
            kArr.push({ time: candles[i].time, close: k, original_k: k });
        }

        const dArr = this.calculateSMA(kArr, dPeriod);
        const dMap = new Map();
        for (const item of dArr) {
            dMap.set(item.time, item.value);
        }

        for (const kItem of kArr) {
            if (dMap.has(kItem.time)) {
                result.push({
                    time: kItem.time,
                    k: kItem.original_k,
                    d: dMap.get(kItem.time)
                });
            }
        }
        return result;
    }

    /**
     * Calculate Volume Profile Spikes
     * @param {Array} candles - Array of {time, close, volume} objects
     * @param {number} period - SMA period for volume, default 20
     * @returns {Array} Array of {time, volume, avgVolume, isSpike, ratio}
     */
    static calculateVolumeProfile(candles, period = 20) {
        const result = [];
        if (candles.length < period) return result;

        for (let i = period - 1; i < candles.length; i++) {
            let sumVol = 0;
            for (let j = 0; j < period; j++) {
                sumVol += candles[i - j].volume;
            }
            const avgVolume = sumVol / period;
            const currentVol = candles[i].volume;
            const isSpike = currentVol > 1.5 * avgVolume;

            result.push({
                time: candles[i].time,
                volume: currentVol,
                avgVolume: avgVolume,
                isSpike: isSpike,
                ratio: avgVolume === 0 ? 0 : currentVol / avgVolume
            });
        }
        return result;
    }

    /**
     * Calculate On-Balance Volume (OBV)
     * @param {Array} candles - Array of {time, close, volume} objects
     * @returns {Array} Array of {time, value}
     */
    static calculateOBV(candles) {
        const result = [];
        if (candles.length === 0) return result;

        let obv = 0;
        result.push({ time: candles[0].time, value: obv });

        for (let i = 1; i < candles.length; i++) {
            if (candles[i].close > candles[i - 1].close) {
                obv += candles[i].volume;
            } else if (candles[i].close < candles[i - 1].close) {
                obv -= candles[i].volume;
            }
            // If close == prevClose, obv is unchanged
            result.push({ time: candles[i].time, value: obv });
        }
        return result;
    }

    /**
     * Main Signal Generation Engine
     * @param {Array} candles - Array of {time, open, high, low, close, volume}
     * @param {Array} closes - Array of {time, close}
     * @returns {Object} { indicators, signals, composite }
     */
    static generateSignals(candles, closes) {
        const rsiArr = this.calculateRSI(closes, 14);
        const macdArr = this.calculateMACD(closes, 12, 26, 9);
        const bbArr = this.calculateBollingerBands(closes, 20, 2);
        const ema9Arr = this.calculateEMA(closes, 9);
        const ema21Arr = this.calculateEMA(closes, 21);
        const sma50Arr = this.calculateSMA(closes, 50);
        const stochArr = this.calculateStochastic(candles, 14, 3);
        const volProfileArr = this.calculateVolumeProfile(candles, 20);
        const obvArr = this.calculateOBV(candles);

        const last = (arr) => arr.length > 0 ? arr[arr.length - 1] : null;
        const prev = (arr) => arr.length > 1 ? arr[arr.length - 2] : null;

        const currentPrice = last(closes)?.close || 0;

        const rsi = last(rsiArr);
        const macd = last(macdArr);
        const prevMacd = prev(macdArr);
        const bb = last(bbArr);
        const ema9 = last(ema9Arr);
        const prevEma9 = prev(ema9Arr);
        const ema21 = last(ema21Arr);
        const prevEma21 = prev(ema21Arr);
        const sma50 = last(sma50Arr);
        const stoch = last(stochArr);
        const prevStoch = prev(stochArr);
        const vol = last(volProfileArr);
        
        const signals = {};
        let rsiScore = 0;
        let macdScore = 0;
        let bbScore = 0;
        let emaScore = 0;
        let stochScore = 0;
        let volScore = 0;
        let sma50Score = 0;

        // 1. RSI
        if (rsi) {
            if (rsi.value < 30) { signals.rsi = { signal: 'BUY', value: rsi.value }; rsiScore = 1; }
            else if (rsi.value > 70) { signals.rsi = { signal: 'SELL', value: rsi.value }; rsiScore = -1; }
            else { signals.rsi = { signal: 'HOLD', value: rsi.value }; }
        }

        // 2. MACD
        if (macd && prevMacd) {
            const crossedAbove = prevMacd.macd <= prevMacd.signal && macd.macd > macd.signal;
            const crossedBelow = prevMacd.macd >= prevMacd.signal && macd.macd < macd.signal;
            if (crossedAbove) { signals.macd = { signal: 'BUY', value: macd.histogram }; macdScore = 1; }
            else if (crossedBelow) { signals.macd = { signal: 'SELL', value: macd.histogram }; macdScore = -1; }
            else { signals.macd = { signal: 'HOLD', value: macd.histogram }; }
        }

        // 3. Bollinger Bands
        if (bb) {
            if (currentPrice < bb.lower) { signals.bollinger = { signal: 'BUY', value: currentPrice }; bbScore = 1; }
            else if (currentPrice > bb.upper) { signals.bollinger = { signal: 'SELL', value: currentPrice }; bbScore = -1; }
            else { signals.bollinger = { signal: 'HOLD', value: currentPrice }; }
        }

        // 4. EMA Cross (9 / 21)
        if (ema9 && ema21 && prevEma9 && prevEma21) {
            const goldenCross = prevEma9.value <= prevEma21.value && ema9.value > ema21.value;
            const deathCross = prevEma9.value >= prevEma21.value && ema9.value < ema21.value;
            if (goldenCross) { signals.emaCross = { signal: 'BUY', value: ema9.value - ema21.value }; emaScore = 1; }
            else if (deathCross) { signals.emaCross = { signal: 'SELL', value: ema9.value - ema21.value }; emaScore = -1; }
            else { signals.emaCross = { signal: 'HOLD', value: ema9.value - ema21.value }; }
        }

        // 5. Stochastic
        if (stoch && prevStoch) {
            const crossedAbove = prevStoch.k <= prevStoch.d && stoch.k > stoch.d;
            const crossedBelow = prevStoch.k >= prevStoch.d && stoch.k < stoch.d;
            if (stoch.k < 20 && crossedAbove) { signals.stochastic = { signal: 'BUY', value: stoch.k }; stochScore = 1; }
            else if (stoch.k > 80 && crossedBelow) { signals.stochastic = { signal: 'SELL', value: stoch.k }; stochScore = -1; }
            else { signals.stochastic = { signal: 'HOLD', value: stoch.k }; }
        }

        // 6. Volume Profile Spikes
        if (vol) {
            if (vol.isSpike) {
                // Determine direction based on latest candle price change
                const priceUp = candles.length > 1 && candles[candles.length - 1].close >= candles[candles.length - 2].close;
                if (priceUp) { signals.volume = { signal: 'BUY', value: vol.ratio }; volScore = 1; }
                else { signals.volume = { signal: 'SELL', value: vol.ratio }; volScore = -1; }
            } else {
                signals.volume = { signal: 'HOLD', value: vol.ratio };
            }
        }

        // 7. Price vs SMA(50)
        if (sma50) {
            if (currentPrice > sma50.value) { signals.sma50 = { signal: 'BUY', value: currentPrice - sma50.value }; sma50Score = 1; }
            else if (currentPrice < sma50.value) { signals.sma50 = { signal: 'SELL', value: currentPrice - sma50.value }; sma50Score = -1; }
            else { signals.sma50 = { signal: 'HOLD', value: 0 }; }
        }

        // Composite Weighted Score Calculation
        const score = (rsiScore * 0.20) + 
                      (macdScore * 0.20) + 
                      (bbScore * 0.15) + 
                      (emaScore * 0.15) + 
                      (stochScore * 0.10) + 
                      (volScore * 0.10) + 
                      (sma50Score * 0.10);
        
        let finalSignal = 'HOLD';
        if (score > 0.5) finalSignal = 'STRONG_BUY';
        else if (score > 0.2) finalSignal = 'BUY';
        else if (score < -0.5) finalSignal = 'STRONG_SELL';
        else if (score < -0.2) finalSignal = 'SELL';

        // Calculate prediction trade targets (Take Profit, Stop Loss, Risk/Reward)
        let targets = {
            entry: currentPrice,
            tp1: currentPrice * (finalSignal.includes('BUY') ? 1.025 : 0.975),
            tp2: currentPrice * (finalSignal.includes('BUY') ? 1.05 : 0.95),
            sl: currentPrice * (finalSignal.includes('BUY') ? 0.985 : 1.015),
            riskReward: '1 : 2.5'
        };

        return {
            indicators: {
                rsi: rsiArr,
                macd: macdArr,
                bollingerBands: bbArr,
                ema9: ema9Arr,
                ema21: ema21Arr,
                sma50: sma50Arr,
                stochastic: stochArr,
                volume: volProfileArr,
                obv: obvArr
            },
            signals,
            composite: {
                score,
                signal: finalSignal,
                targets,
                breakdown: {
                    rsi: rsiScore * 0.20,
                    macd: macdScore * 0.20,
                    bollinger: bbScore * 0.15,
                    emaCross: emaScore * 0.15,
                    stochastic: stochScore * 0.10,
                    volume: volScore * 0.10,
                    sma50: sma50Score * 0.10
                }
            }
        };
    }
};
