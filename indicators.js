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
     * Advanced Multi-Factor Signal Generation Engine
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
        const prev2 = (arr) => arr.length > 2 ? arr[arr.length - 3] : null;

        const currentPrice = last(closes)?.close || 0;

        const rsi = last(rsiArr);
        const prevRsi = prev(rsiArr);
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

        // 1. RSI (14) Continuous Threshold & Momentum
        if (rsi) {
            const val = rsi.value;
            const isRising = prevRsi ? val > prevRsi.value : false;
            if (val <= 30) {
                signals.rsi = { signal: 'BUY', value: val, text: 'Oversold (<30)' };
                rsiScore = 1.0;
            } else if (val >= 70) {
                signals.rsi = { signal: 'SELL', value: val, text: 'Overbought (>70)' };
                rsiScore = -1.0;
            } else if (val > 55 && isRising) {
                signals.rsi = { signal: 'BUY', value: val, text: 'Bullish Momentum' };
                rsiScore = 0.4;
            } else if (val < 45 && !isRising) {
                signals.rsi = { signal: 'SELL', value: val, text: 'Bearish Momentum' };
                rsiScore = -0.4;
            } else {
                signals.rsi = { signal: 'HOLD', value: val, text: 'Neutral Zone' };
                rsiScore = 0.0;
            }
        }

        // 2. MACD (12, 26, 9) Histogram & Crossover Momentum
        if (macd) {
            const hist = macd.histogram;
            const prevHist = prevMacd ? prevMacd.histogram : 0;
            const crossedAbove = prevMacd && prevMacd.macd <= prevMacd.signal && macd.macd > macd.signal;
            const crossedBelow = prevMacd && prevMacd.macd >= prevMacd.signal && macd.macd < macd.signal;

            if (crossedAbove) {
                signals.macd = { signal: 'BUY', value: hist, text: 'Bullish Crossover' };
                macdScore = 1.0;
            } else if (crossedBelow) {
                signals.macd = { signal: 'SELL', value: hist, text: 'Bearish Crossover' };
                macdScore = -1.0;
            } else if (macd.macd > macd.signal && hist > 0) {
                signals.macd = { signal: hist > prevHist ? 'BUY' : 'HOLD', value: hist, text: hist > prevHist ? 'Expanding Hist (Up)' : 'Positive Hist' };
                macdScore = hist > prevHist ? 0.6 : 0.3;
            } else if (macd.macd < macd.signal && hist < 0) {
                signals.macd = { signal: hist < prevHist ? 'SELL' : 'HOLD', value: hist, text: hist < prevHist ? 'Expanding Hist (Down)' : 'Negative Hist' };
                macdScore = hist < prevHist ? -0.6 : -0.3;
            } else {
                signals.macd = { signal: 'HOLD', value: hist, text: 'Neutral MACD' };
                macdScore = 0.0;
            }
        }

        // 3. Bollinger Bands (20, 2) Price Position
        if (bb) {
            const upper = bb.upper;
            const lower = bb.lower;
            const middle = bb.middle;
            if (currentPrice <= lower) {
                signals.bollinger = { signal: 'BUY', value: currentPrice, text: 'Lower Band Touch (Oversold)' };
                bbScore = 1.0;
            } else if (currentPrice >= upper) {
                signals.bollinger = { signal: 'SELL', value: currentPrice, text: 'Upper Band Touch (Overbought)' };
                bbScore = -1.0;
            } else if (currentPrice > middle) {
                signals.bollinger = { signal: 'BUY', value: currentPrice, text: 'Above Middle Band' };
                bbScore = 0.3;
            } else if (currentPrice < middle) {
                signals.bollinger = { signal: 'SELL', value: currentPrice, text: 'Below Middle Band' };
                bbScore = -0.3;
            } else {
                signals.bollinger = { signal: 'HOLD', value: currentPrice, text: 'Middle Band' };
                bbScore = 0.0;
            }
        }

        // 4. EMA Cross (9 / 21) Trend & Crossover
        if (ema9 && ema21) {
            const goldenCross = prevEma9 && prevEma21 && prevEma9.value <= prevEma21.value && ema9.value > ema21.value;
            const deathCross = prevEma9 && prevEma21 && prevEma9.value >= prevEma21.value && ema9.value < ema21.value;

            if (goldenCross) {
                signals.emaCross = { signal: 'BUY', value: ema9.value - ema21.value, text: 'Golden Cross (9>21)' };
                emaScore = 1.0;
            } else if (deathCross) {
                signals.emaCross = { signal: 'SELL', value: ema9.value - ema21.value, text: 'Death Cross (9<21)' };
                emaScore = -1.0;
            } else if (ema9.value > ema21.value) {
                signals.emaCross = { signal: 'BUY', value: ema9.value - ema21.value, text: 'Bullish EMA Alignment' };
                emaScore = 0.5;
            } else if (ema9.value < ema21.value) {
                signals.emaCross = { signal: 'SELL', value: ema9.value - ema21.value, text: 'Bearish EMA Alignment' };
                emaScore = -0.5;
            } else {
                signals.emaCross = { signal: 'HOLD', value: 0, text: 'EMA Neutral' };
                emaScore = 0.0;
            }
        }

        // 5. Stochastic (14, 3) Oscillator
        if (stoch) {
            const crossedAbove = prevStoch && prevStoch.k <= prevStoch.d && stoch.k > stoch.d;
            const crossedBelow = prevStoch && prevStoch.k >= prevStoch.d && stoch.k < stoch.d;

            if (stoch.k <= 20 && crossedAbove) {
                signals.stochastic = { signal: 'BUY', value: stoch.k, text: 'Stoch Bullish Cross (<20)' };
                stochScore = 1.0;
            } else if (stoch.k >= 80 && crossedBelow) {
                signals.stochastic = { signal: 'SELL', value: stoch.k, text: 'Stoch Bearish Cross (>80)' };
                stochScore = -1.0;
            } else if (stoch.k > 75) {
                signals.stochastic = { signal: 'SELL', value: stoch.k, text: 'High Stoch (>75)' };
                stochScore = -0.4;
            } else if (stoch.k < 25) {
                signals.stochastic = { signal: 'BUY', value: stoch.k, text: 'Low Stoch (<25)' };
                stochScore = 0.4;
            } else {
                signals.stochastic = { signal: 'HOLD', value: stoch.k, text: 'Stoch Mid Zone' };
                stochScore = 0.0;
            }
        }

        // 6. Volume Profile & Spike Direction
        if (vol) {
            if (vol.isSpike) {
                const priceUp = candles.length > 1 && candles[candles.length - 1].close >= candles[candles.length - 2].close;
                if (priceUp) {
                    signals.volume = { signal: 'BUY', value: vol.ratio, text: 'High Volume Buying Spike' };
                    volScore = 0.8;
                } else {
                    signals.volume = { signal: 'SELL', value: vol.ratio, text: 'High Volume Selling Spike' };
                    volScore = -0.8;
                }
            } else {
                signals.volume = { signal: 'HOLD', value: vol.ratio, text: 'Normal Volume' };
                volScore = 0.0;
            }
        }

        // 7. Price vs SMA 50 Macro Baseline Trend
        if (sma50) {
            const diffPct = ((currentPrice - sma50.value) / sma50.value) * 100;
            if (diffPct > 0.5) {
                signals.sma50 = { signal: 'BUY', value: diffPct, text: `Above SMA50 (+${diffPct.toFixed(1)}%)` };
                sma50Score = 0.5;
            } else if (diffPct < -0.5) {
                signals.sma50 = { signal: 'SELL', value: diffPct, text: `Below SMA50 (${diffPct.toFixed(1)}%)` };
                sma50Score = -0.5;
            } else {
                signals.sma50 = { signal: 'HOLD', value: diffPct, text: 'At SMA50 Baseline' };
                sma50Score = 0.0;
            }
        }

        // Quantitative Weighted Composite Score Calculation
        const score = (rsiScore * 0.20) +
                      (macdScore * 0.20) +
                      (bbScore * 0.15) +
                      (emaScore * 0.15) +
                      (stochScore * 0.10) +
                      (volScore * 0.10) +
                      (sma50Score * 0.10);

        let finalSignal = 'HOLD';
        if (score >= 0.45) finalSignal = 'STRONG_BUY';
        else if (score >= 0.18) finalSignal = 'BUY';
        else if (score <= -0.45) finalSignal = 'STRONG_SELL';
        else if (score <= -0.18) finalSignal = 'SELL';

        // Calculate prediction trade targets (Take Profit, Stop Loss, Risk/Reward)
        const atrEst = currentPrice * 0.02; // estimated 2% volatility ATR
        let targets = {
            entry: currentPrice,
            tp1: currentPrice + (finalSignal.includes('BUY') ? atrEst * 1.5 : -atrEst * 1.5),
            tp2: currentPrice + (finalSignal.includes('BUY') ? atrEst * 3.0 : -atrEst * 3.0),
            sl: currentPrice + (finalSignal.includes('BUY') ? -atrEst * 1.2 : atrEst * 1.2),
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
