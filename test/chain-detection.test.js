const assert = require("assert");
const { analyzeChain, normalizeThresholds } = require("../monitor/chain-detection");
const Database = require("../monitor/database");
const Analyzer = require("../monitor/analyzer");
const sequence = (names, sessionId = "test") => names.map((tool, i) => ({
  id: String(i), tool, server: "test", timestamp: new Date(2026, 0, 1, 0, 0, i).toISOString(),
  duration: 1, context: { sessionId },
}));
const threshold = { toolCount: 3, loopCount: 1 };
let info = analyzeChain(sequence(["A", "B", "A", "B", "C"]), threshold);
assert.equal(info.toolCount, 5);
assert.equal(info.uniqueToolCount, 3);
assert.equal(info.loopCount, 2);
assert.deepEqual(info.loops.map(v => v.index), [2, 3]);
assert.equal(info.isAnomalous, true);
assert.equal(analyzeChain(sequence(["A", "B", "C", "D"]), threshold).isAnomalous, false);
assert.equal(analyzeChain(sequence(["A", "A", "B"]), threshold).isAnomalous, false);
assert.equal(analyzeChain(sequence(["A", "B", "A", "C"]), threshold).isAnomalous, false);
assert.equal(analyzeChain(sequence(["A", "A", "A", "A"]), threshold).isAnomalous, true);
assert.equal(analyzeChain(sequence(["A", "B", "A", "B"]), { toolCount: 4, loopCount: 1 }).isAnomalous, false);
assert.throws(() => normalizeThresholds({ toolCount: "abc" }), RangeError);
assert.throws(() => normalizeThresholds({ loopCount: 0 }), RangeError);
const calls = sequence(["A", "B", "A", "B", "C"], "s1");
const db = new Database();
db.getAllCalls = () => calls;
const graph = db.getGraphData("s1", threshold);
assert.equal(graph.analysis.loopCount, 2);
assert.equal(graph.links.filter(v => v.isLoop).length, 2);
assert.equal(graph.nodes.filter(v => v.loop).length, 2);
assert.equal(db.getGraphData(null).analysis, null);
const analyzer = new Analyzer();
analyzer.db.getAllCalls = () => calls;
assert.equal(analyzer.getAnomalousChains(threshold).length, 1);
console.log("Chain detection tests passed");
