/* Pure calculations shared by the browser UI and the verification checks. */
(function(root) {
  'use strict';
  function finite(value, label) {
    if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(label + ' must be a finite number.');
    return value;
  }
  function percentage(mode, x, y) {
    finite(x, 'X'); finite(y, 'Y');
    let value;
    if (mode === 'of') value = (x / 100) * y;
    else if (mode === 'share') {
      if (y === 0) throw new Error('Y must not be zero when calculating a percentage share.');
      value = (x / y) * 100;
    } else if (mode === 'change') {
      if (x === 0) throw new Error('Percentage change is undefined when the starting value is zero.');
      value = ((y - x) / Math.abs(x)) * 100;
    } else throw new Error('Choose a supported calculation.');
    if (!Number.isFinite(value)) throw new Error('These values exceed the supported numeric range. Use smaller values.');
    return Object.is(value, -0) ? 0 : value;
  }
  function countText(text) {
    if (text.length > 500000) throw new Error('Use text up to 500,000 UTF-16 code units long.');
    const words = text.match(/[\p{L}\p{N}][\p{L}\p{M}\p{N}]*(?:['’\-][\p{L}\p{N}][\p{L}\p{M}\p{N}]*)*/gu) || [];
    return { words: words.length, characters: Array.from(text).length,
      compact: Array.from(text.replace(/\s/gu, '')).length,
      lines: text.split(/\r\n|\r|\n/).filter(line => line.trim()).length };
  }
  function parseNumbers(text) {
    if (text.length > 1000000) throw new Error('The input is too large. Use up to 20,000 numbers.');
    if (!text.trim()) throw new Error('Enter at least one number.');
    const tokens = text.trim().split(/[\s,]+/u).filter(Boolean);
    if (!tokens.length) throw new Error('Enter at least one number.');
    if (tokens.length > 20000) throw new Error('Use up to 20,000 numbers at a time.');
    return tokens.map((token, i) => {
      if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(token) || !Number.isFinite(Number(token)))
        throw new Error('Value ' + (i + 1) + ' is not a supported number. Remove headers, units, or other text.');
      return Number(token);
    });
  }
  function summarize(values) {
    if (!Array.isArray(values) || values.length === 0 || values.length > 20000) throw new Error('Provide between 1 and 20,000 numbers.');
    let mean = 0, m2 = 0, sum = 0, compensation = 0;
    values.forEach((x, i) => {
      finite(x, 'Each value');
      const adjusted = x - compensation, next = sum + adjusted;
      compensation = (next - sum) - adjusted; sum = next;
      const delta = x - mean; mean += delta / (i + 1); m2 += delta * (x - mean);
    });
    const sorted = values.slice().sort((a,b) => a-b), n = sorted.length;
    const median = n % 2 ? sorted[(n-1)/2] : sorted[n/2-1]/2 + sorted[n/2]/2;
    const result = {Count:n, Sum:sum, Mean:mean, Median:median, Minimum:sorted[0], Maximum:sorted[n-1],
      Range:sorted[n-1]-sorted[0], 'Population SD':Math.sqrt(Math.max(0,m2/n)), 'Sample SD':n>1?Math.sqrt(Math.max(0,m2/(n-1))):null};
    if (Object.values(result).some(x => x !== null && !Number.isFinite(x)))
      throw new Error('These values exceed the supported numeric range. Rescale the data and try again.');
    return result;
  }
  root.YoungSkylark = {percentage, countText, parseNumbers, summarize};
})(globalThis);
