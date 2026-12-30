const assert = require("assert/strict");
const { analyzeChain, normalizeThresholds } = require("../monitor/chain-detection");
const Database = require("../monitor/database");
const Analyzer = require("../monitor/analyzer");
const sequence = (names, sessionId = "test") => names.map((tool, i) => ({
  id: String(i), tool, server: "test", timestamp: new Date(2026, 0, 1, 0, 0, i).toISOString(),
  duration: 1, context: { sessionId },
}));
const threshold = { toolCount: 3, loopCount: 1 };
const calls = sequence(["A", "B", "A", "B", "A", "C"], "s1");
const info = analyzeChain(calls, threshold);
assert.equal(info.toolCount, 6);
assert.equal(info.uniqueToolCount, 3);
assert.equal(info.loopCount, 2);
assert.deepEqual(info.loops.map(v => v.index), [2, 4]);
assert.deepEqual(info.loops.map(v => v.previousIndex), [0, 2]);
assert.equal(info.isAnomalous, true);
assert.equal(analyzeChain(sequence(["A", "B", "A", "B", "C"]), threshold).loopCount, 1);
assert.equal(analyzeChain(sequence(["A", "B", "C", "B", "A"])).loopCount, 2);
assert.equal(analyzeChain(sequence(["A", "B", "C", "D"]), threshold).isAnomalous, false);
assert.equal(analyzeChain(sequence(["A", "A", "A"]), threshold).isAnomalous, false);
assert.equal(analyzeChain(sequence(["A", "B", "A", "C"]), threshold).isAnomalous, false);
assert.equal(analyzeChain(sequence(["A", "A", "A", "A"]), threshold).isAnomalous, true);
assert.equal(analyzeChain(calls, { toolCount: 6, loopCount: 1 }).isAnomalous, false);
assert.equal(analyzeChain(calls, { toolCount: 3, loopCount: 2 }).isAnomalous, false);
assert.equal(analyzeChain([...calls].reverse(), threshold).loopCount, 2);
assert.throws(() => normalizeThresholds({ toolCount: "abc" }), RangeError);
assert.throws(() => normalizeThresholds({ loopCount: 0 }), RangeError);

const db = Object.create(Database.prototype);
db.getAllCalls = () => [...calls].reverse().concat(sequence(["B", "A", "B"], "s2"));
const graph = db.getGraphData("s1", threshold);
assert.equal(graph.analysis.loopCount, 2);
assert.equal(graph.nodes.length, 4); // Session + exactly A, B, C
assert.equal(graph.links.length, 4);
const byLabel = new Map(graph.nodes.map(node => [node.label, node]));
const edge = (g, a, b) => {
  const names = new Map(g.nodes.map(v => [v.id, v.label]));
  return g.links.find(v => names.get(v.source) === a && names.get(v.target) === b);
};
assert.equal(byLabel.get("A").count, 3);
assert.equal(byLabel.get("B").count, 2);
assert.equal(edge(graph, "A", "B").count, 2);
assert.equal(edge(graph, "A", "B").isLoop, false);
assert.equal(edge(graph, "B", "A").count, 2);
assert.equal(edge(graph, "B", "A").loopCount, 2);
assert.equal(edge(graph, "B", "A").isLoop, true);
assert.equal(edge(graph, "A", "C").count, 1);
assert.equal(graph.links.reduce((sum, v) => sum + v.loopCount, 0), graph.analysis.loopCount);
assert.equal(graph.links.reduce((sum, v) => sum + v.count, 0), graph.analysis.toolCount);
assert.equal(db.getGraphData(null).analysis, null);
assert.equal(db.getGraphData("missing").nodes.length, 0);

const analyzer = Object.create(Analyzer.prototype);
analyzer.db = db;
assert.equal(analyzer.getAnomalousChains(threshold).length, 1);
assert.equal(analyzer.getAnomalousChains(threshold)[0].sessionId, "s1");

db.getAllCalls = () => sequence(["A", "A", "A"]);
const self = db.getGraphData("test");
assert.equal(self.nodes.length, 2);
assert.equal(edge(self, "A", "A").count, 2);
assert.equal(edge(self, "A", "A").loopCount, 2);

db.getAllCalls = () => sequence(["A", "B", "A", "C", "B", "A", "B", "C", "B"]);
const mixed = db.getGraphData("test");
assert.equal(edge(mixed, "C", "B").count, 2);
assert.equal(edge(mixed, "C", "B").loopCount, 1);
assert.equal(mixed.analysis.loopCount, 3);
console.log("Chain detection and aggregated topology tests passed");
