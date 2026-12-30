/**
 * A loop closes when the next tool is already on the active path.
 * Erase the closed suffix so a completed cycle is counted once, not again
 * on every subsequent revisit. This is an observed revisit, NOT proof of
 * nested tool invocation or a runtime dependency cycle.
 */
const DEFAULT_THRESHOLDS = Object.freeze({ toolCount: 10, loopCount: 3 });

function normalizeThresholds(options = {}) {
  const read = (value, fallback) => {
    if (value === undefined || value === null || value === "") return fallback;
    const number = Number(value);
    if (!Number.isSafeInteger(number) || number < 1 || number > 100000) {
      throw new RangeError("阈值必须是 1 到 100000 之间的整数");
    }
    return number;
  };
  return {
    toolCount: read(options.toolCount, DEFAULT_THRESHOLDS.toolCount),
    loopCount: read(options.loopCount, DEFAULT_THRESHOLDS.loopCount),
  };
}

function analyzeChain(calls, options = {}) {
  const thresholds = normalizeThresholds(options);
  const ordered = [...calls].sort((a, b) =>
    new Date(a.timestamp) - new Date(b.timestamp)
  );
  const path = [];
  const active = new Map();
  const unique = new Set();
  const loops = [];
  ordered.forEach((call, index) => {
    unique.add(call.tool);
    const position = active.get(call.tool);
    if (position !== undefined) {
      loops.push({
        index,
        previousIndex: path[position].index,
        tool: call.tool,
        sourceTool: ordered[index - 1].tool,
        count: loops.length + 1,
      });
      // Retain the anchor, erase the closed suffix, and start again there.
      while (path.length > position + 1) {
        active.delete(path.pop().tool);
      }
      path[position].index = index;
    } else {
      active.set(call.tool, path.length);
      path.push({ tool: call.tool, index });
    }
  });
  // Actual invocation count (not the number of distinct topology nodes).
  const toolCount = ordered.length;
  const uniqueToolCount = unique.size;
  const loopCount = loops.length;
  return {
    toolCount,
    uniqueToolCount,
    loopCount,
    loops,
    thresholds,
    // "超过" means strictly greater, with AND rather than OR.
    isAnomalous:
      toolCount > thresholds.toolCount &&
      loopCount > thresholds.loopCount,
  };
}

module.exports = {
  DEFAULT_THRESHOLDS,
  normalizeThresholds,
  analyzeChain,
};
