/**
 * A loop is a repeated transition to a tool already present in the ordered
 * sequence (e.g. A -> B -> A). This is an observed revisit, NOT proof of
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
  const seen = new Map();
  const loops = [];
  ordered.forEach((call, index) => {
    // A revisit is counted once per transition, rather than once per
    // repeated tool name; consecutive A->A is a self-loop.
    const firstIndex = seen.get(call.tool);
    if (firstIndex !== undefined) {
      loops.push({
        index,
        previousIndex: firstIndex,
        tool: call.tool,
        count: loops.length + 1,
      });
    }
    seen.set(call.tool, index);
  });
  // Number of actual tool-call nodes, including revisits (not unique tools).
  const toolCount = ordered.length;
  const uniqueToolCount = seen.size;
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
