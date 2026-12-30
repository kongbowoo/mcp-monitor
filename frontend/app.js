class MCPMonitor {
  constructor() {
    this.baseUrl = "/api";
    this.chartColors = [
      "#667eea",
      "#f093fb",
      "#4facfe",
      "#00f2fe",
      "#43e97b",
      "#fa709a",
      "#fee140",
      "#30cfd0",
      "#330867",
      "#a8edea",
      "#fed6e3",
    ];
    this.currentSessionId = null; // 当前选中的 session ID
    this.thresholds = { toolCount: 10, loopCount: 3 };
    this.init();
  }

  init() {
    this.setupEventListeners();
    this.loadAllData();
    this.startAutoRefresh();
  }

  setupEventListeners() {
    document.getElementById("applyThresholds").addEventListener("click", () => {
      const toolCount = Number(document.getElementById("toolThreshold").value);
      const loopCount = Number(document.getElementById("loopThreshold").value);
      if (![toolCount, loopCount].every(n => Number.isSafeInteger(n) && n >= 1 && n <= 100000)) {
        this.showMessage("阈值必须是 1 到 100000 之间的整数", "error");
        return;
      }
      this.thresholds = { toolCount, loopCount };
      this.loadAllData();
    });

    // 刷新按钮
    document.getElementById("refreshBtn").addEventListener("click", () => {
      this.loadAllData();
    });

    // 清除数据按钮
    document.getElementById("clearBtn").addEventListener("click", () => {
      this.clearData();
    });

    // 状态过滤器
    document.getElementById("filterStatus").addEventListener("change", (e) => {
      this.loadCalls();
    });
  }

  startAutoRefresh() {
    // 每30秒自动刷新一次
    this.refreshInterval = setInterval(() => {
      this.loadAllData();
    }, 30000);
  }

  thresholdQuery() {
    return `toolCount=${this.thresholds.toolCount}&loopCount=${this.thresholds.loopCount}`;
  }

  async loadSessionGraph(sessionId) {
    this.currentSessionId = sessionId;
    try {
      const response = await fetch(
        `${this.baseUrl}/graph?sessionId=${encodeURIComponent(sessionId)}&${this.thresholdQuery()}`,
      );
      const data = await response.json();

      if (data.success) {
        document.getElementById("graphHint").textContent =
          `（当前: Session ${sessionId}）`;
        this.renderCallGraph(data.data);
      }
    } catch (error) {
      console.error("Error loading session graph:", error);
    }
  }

  // 刷新当前选中 session 的调用关系图
  async refreshCurrentGraph() {
    if (!this.currentSessionId) return;
    try {
      const response = await fetch(
        `${this.baseUrl}/graph?sessionId=${encodeURIComponent(this.currentSessionId)}&${this.thresholdQuery()}`,
      );
      const data = await response.json();

      if (data.success) {
        this.renderCallGraph(data.data);
      }
    } catch (error) {
      console.error("Error refreshing session graph:", error);
    }
  }

  async loadAllData() {
    try {
      await Promise.all([
        this.loadStats(),
        this.loadCalls(),
        this.loadPerformance(),
        this.loadUsagePatterns(),
        this.loadAnomalousChains(),
      ]);

      // 如果没有选中会话，则默认加载第一个会话的调用关系图
      if (!this.currentSessionId) {
        const sessionRows = document.querySelectorAll(".session-group-row");
        if (sessionRows.length > 0) {
          const firstSessionId = sessionRows[0].dataset.sessionId;
          this.loadSessionGraph(firstSessionId);
        } else {
          // 如果没有会话数据，清空图表
          const svg = d3.select("#callGraph");
          svg.selectAll("*").remove();
          document.getElementById("graphHint").textContent = "（当前: 无会话数据）";
        }
      } else {
        // 如果有选中会话，刷新该会话的图表
        this.refreshCurrentGraph();
      }
    } catch (error) {
      console.error("Error loading data:", error);
      this.showMessage("加载数据失败", "error");
    }
  }

  async loadAnomalousChains() {
    try {
      const response = await fetch(`${this.baseUrl}/anomalous-chains?${this.thresholdQuery()}`);
      const data = await response.json();
      if (!data.success) throw new Error(data.error);
      const container = document.getElementById("anomalousChains");
      container.replaceChildren();
      if (!data.data.length) {
        container.textContent = "当前阈值下没有异常调用链";
        return;
      }
      data.data.forEach(chain => {
        const item = document.createElement("button");
        item.type = "button";
        item.className = "anomaly-entry";
        item.textContent = `Session ${chain.sessionId}：工具调用 ${chain.toolCount} 次，环路 ${chain.loopCount} 次（点击查看链路）`;
        item.addEventListener("click", () => this.loadSessionGraph(chain.sessionId));
        container.appendChild(item);
      });
    } catch (error) {
      console.error("Error loading anomalous chains:", error);
    }
  }

  // 渲染工具使用统计图表
  renderToolChart(toolsData) {
    const ctx = document.getElementById("toolChart");
    if (!ctx) return;

    const labels = Object.keys(toolsData);
    const data = Object.values(toolsData).map((tool) => tool.count);

    // 销毁现有图表
    if (this.toolChart) {
      this.toolChart.destroy();
    }

    // 根据工具数量动态调整容器高度，每个工具至少 36px
    const containerDiv = ctx.parentElement;
    const minHeight = 200;
    const itemHeight = 36;
    containerDiv.style.height = Math.max(minHeight, labels.length * itemHeight + 60) + "px";

    this.toolChart = new Chart(ctx, {
      type: "bar",
      data: {
        labels: labels,
        datasets: [
          {
            label: "调用次数",
            data: data,
            backgroundColor: "rgba(90, 103, 216, 0.8)",
            borderColor: "rgba(90, 103, 216, 1)",
            borderWidth: 1,
          },
        ],
      },
      options: {
        indexAxis: "y",
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            position: "top",
          },
          title: {
            display: true,
            text: "工具使用统计",
          },
        },
        scales: {
          x: {
            beginAtZero: true,
            title: {
              display: true,
              text: "调用次数",
            },
          },
          y: {
            title: {
              display: true,
              text: "工具名称",
            },
            ticks: {
              autoSkip: false,
            },
          },
        },
      },
    });
  }

  // 渲染服务器使用统计图表
  renderServerChart(serversData) {
    const ctx = document.getElementById("serverChart");
    if (!ctx) return;

    const labels = Object.keys(serversData);
    const data = Object.values(serversData).map((server) => server.count);

    // 销毁现有图表
    if (this.serverChart) {
      this.serverChart.destroy();
    }

    this.serverChart = new Chart(ctx, {
      type: "doughnut",
      data: {
        labels: labels,
        datasets: [
          {
            label: "调用次数",
            data: data,
            backgroundColor: [
              "rgba(90, 103, 216, 0.8)",
              "rgba(107, 70, 193, 0.8)",
              "rgba(66, 153, 225, 0.8)",
              "rgba(79, 172, 254, 0.8)",
              "rgba(129, 140, 248, 0.8)",
            ],
            borderColor: [
              "rgba(90, 103, 216, 1)",
              "rgba(107, 70, 193, 1)",
              "rgba(66, 153, 225, 1)",
              "rgba(79, 172, 254, 1)",
              "rgba(129, 140, 248, 1)",
            ],
            borderWidth: 1,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            position: "right",
          },
          title: {
            display: true,
            text: "服务器使用统计",
          },
        },
      },
    });
  }

  async loadStats() {
    try {
      const response = await fetch(`${this.baseUrl}/stats`);
      const data = await response.json();

      if (data.success) {
        document.getElementById("totalCalls").textContent =
          data.data.totalCalls;
        document.getElementById("successfulCalls").textContent =
          data.data.successfulCalls;
        document.getElementById("failedCalls").textContent =
          data.data.failedCalls;
        document.getElementById("avgDuration").textContent =
          data.data.avgDuration;
        document.getElementById("toolCount").textContent = Object.keys(
          data.data.tools,
        ).length;
        document.getElementById("serverCount").textContent = Object.keys(
          data.data.servers,
        ).length;

        // 渲染图表
        this.renderToolChart(data.data.tools);
        this.renderServerChart(data.data.servers);
      }
    } catch (error) {
      console.error("Error loading stats:", error);
    }
  }

  async loadCalls() {
    try {
      const status = document.getElementById("filterStatus").value;
      const url = status
        ? `${this.baseUrl}/calls?status=${status}`
        : `${this.baseUrl}/calls`;
      const response = await fetch(url);
      const data = await response.json();

      if (data.success) {
        this.renderCallsTable(data.data);
      }
    } catch (error) {
      console.error("Error loading calls:", error);
    }
  }

  renderCallsTable(calls) {
    const tbody = document.getElementById("callsBody");
    tbody.innerHTML = "";

    // 按 session_id 分组
    const sessionGroups = new Map();
    calls.forEach((call) => {
      const sessionId = call.context?.sessionId || "—";
      if (!sessionGroups.has(sessionId)) {
        sessionGroups.set(sessionId, []);
      }
      sessionGroups.get(sessionId).push(call);
    });

    // 渲染分组后的表格
    sessionGroups.forEach((groupCalls, sessionId) => {
      // 渲染 session 分组行
      const sessionRow = tbody.insertRow();
      sessionRow.className = "session-group-row";
      sessionRow.dataset.sessionId = sessionId;

      // 合并单元格
      const expandCell = sessionRow.insertCell();
      expandCell.innerHTML = '<span class="expand-icon">+</span>';
      expandCell.className = "expand-cell";
      expandCell.addEventListener("click", () =>
        this.toggleSessionGroup(sessionId),
      );

      const sessionCell = sessionRow.insertCell();
      sessionCell.textContent = sessionId;
      sessionCell.className = "session-cell";
      sessionCell.colSpan = 6; // 合并剩余列

      // 统计信息
      const callCount = groupCalls.length;
      const durationSum = groupCalls.reduce(
        (sum, call) => sum + (call.duration || 0),
        0,
      );
      const avgDuration = Math.round(durationSum / callCount);
      const successCount = groupCalls.filter(
        (call) => call.status === "success",
      ).length;
      const errorCount = groupCalls.filter(
        (call) => call.status === "error",
      ).length;
      const pendingCount = groupCalls.filter(
        (call) => call.status === "pending",
      ).length;

      sessionCell.textContent = `Session: ${sessionId} (${callCount} calls, ${successCount} success, ${errorCount} error, ${pendingCount} pending, avg ${avgDuration}ms)`;
      sessionCell.style.cursor = "pointer";
      sessionCell.addEventListener("click", () =>
        this.loadSessionGraph(sessionId),
      );

      // 如果是当前选中的 session，高亮显示
      if (sessionId === this.currentSessionId) {
        sessionRow.style.backgroundColor = "#ebf4ff";
        sessionRow.style.borderLeft = "3px solid #5a67d8";
      }

      // 渲染详细行
      groupCalls.forEach((call) => {
        const detailRow = tbody.insertRow();
        detailRow.className = "session-detail-row";
        detailRow.dataset.sessionId = sessionId;
        detailRow.style.display = "none"; // 默认隐藏

        detailRow.insertCell(); // 空白列，与分组行的 expand 列对齐
        detailRow.insertCell().textContent = call.tool;
        detailRow.insertCell().textContent = call.server;
        detailRow.insertCell().textContent = call.timestamp;
        detailRow.insertCell().textContent = call.duration
          ? `${call.duration}ms`
          : "—";

        const statusCell = detailRow.insertCell();
        const statusText = call.status;
        statusCell.textContent = statusText;
        statusCell.className = `status-${statusText}`;

        // 渲染参数信息
        const paramsCell = detailRow.insertCell();
        if (call.input) {
          const paramsStr = this.formatParams(call.input);
          paramsCell.textContent = paramsStr;
          paramsCell.title = JSON.stringify(call.input, null, 2);
          paramsCell.classList.add("params-cell");
        } else {
          paramsCell.textContent = "—";
        }
      });
    });
  }

  // 切换 session 分组的显示/隐藏
  toggleSessionGroup(sessionId) {
    const detailRows = document.querySelectorAll(
      `.session-detail-row[data-session-id="${sessionId}"]`,
    );
    const expandIcon = document.querySelector(
      `.session-group-row[data-session-id="${sessionId}"] .expand-icon`,
    );

    const isHidden = detailRows[0].style.display === "none";

    detailRows.forEach((row) => {
      row.style.display = isHidden ? "table-row" : "none";
    });

    expandIcon.textContent = isHidden ? "−" : "+";
  }

  // 格式化参数信息，以便在表格中显示
  formatParams(input) {
    if (!input) return "—";

    // 如果是对象，尝试提取关键信息
    if (typeof input === "object") {
      // 处理常见的参数格式
      if (input.libraryId) {
        return input.libraryId;
      }
      if (input.keywords) {
        return input.keywords;
      }
      if (input.location) {
        return input.location;
      }
      if (input.city) {
        return input.city;
      }
      if (input.id) {
        return input.id;
      }

      // 如果没有特定格式，返回简短的 JSON 字符串
      const str = JSON.stringify(input);
      return str.length > 30 ? str.substring(0, 27) + "..." : str;
    }

    return String(input);
  }

  async loadGraphData() {
    try {
      const response = await fetch(`${this.baseUrl}/graph`);
      const data = await response.json();

      if (data.success) {
        this.renderCallGraph(data.data);
      }
    } catch (error) {
      console.error("Error loading graph data:", error);
    }
  }

  renderCallGraph(graphData) {
    this.graphSimulation?.stop();
    const svg = d3.select("#callGraph");
    svg.selectAll("*").remove();

    const width = svg.node().clientWidth;
    const height = 400;
    const padding = 50; // 边界 padding

    const analysis = graphData.analysis;
    const summary = document.getElementById("chainSummary");
    if (analysis) {
      summary.textContent = `调用 ${analysis.toolCount} 次 · 不同工具 ${analysis.uniqueToolCount} 个 · 环路 ${analysis.loopCount} 次 · ${analysis.isAnomalous ? "异常调用" : "正常"}`;
      summary.className = analysis.isAnomalous ? "chain-anomaly" : "";
    } else {
      summary.textContent = "请选择会话";
      summary.className = "";
    }

    const g = svg.append("g");

    // 为工具节点分配不同的颜色
    const toolColors = new Map();
    const colors = [
      "#667eea",
      "#f093fb",
      "#4facfe",
      "#00f2fe",
      "#43e97b",
      "#fa709a",
      "#fee140",
      "#30cfd0",
      "#330867",
      "#a8edea",
      "#fed6e3",
    ];
    let colorIndex = 0;

    graphData.nodes.forEach((node) => {
      if (node.type === "tool") {
        if (!toolColors.has(node.label)) {
          toolColors.set(node.label, colors[colorIndex % colors.length]);
          colorIndex++;
        }
      }
    });

    // 为节点设置固定位置，会话节点在最左侧
    graphData.nodes.forEach((node) => {
      if (node.type === "session") {
        node.fx = padding;
        node.fy = height / 2;
      } else {
        node.fx = null;
        node.fy = null;
      }
    });

    // Resolve IDs once; opposite directions are separate edges.
    const byId = new Map(graphData.nodes.map(node => [node.id, node]));
    const edgeKeys = new Set(graphData.links.map(d => JSON.stringify([d.source, d.target])));
    graphData.links.forEach(d => {
      d.reciprocal = d.source !== d.target &&
        edgeKeys.has(JSON.stringify([d.target, d.source]));
      d.source = byId.get(d.source);
      d.target = byId.get(d.target);
    });

    const simulation = d3.forceSimulation(graphData.nodes)
      .force("link", d3.forceLink(graphData.links.filter(d => d.source !== d.target))
        .id(d => d.id).distance(150))
      .force("charge", d3.forceManyBody().strength(-500))
      .force("center", d3.forceCenter(width / 2, height / 2))
      .force("collision", d3.forceCollide().radius(40));
    this.graphSimulation = simulation;

    const color = d => d.isLoop ? "#dc2626" : d.type === "starts" ? "#667eea" : "#64748b";
    const markerId = d => d.isLoop ? "loop-arrow" : d.type === "starts" ? "start-arrow" : "call-arrow";
    const defs = svg.append("defs");
    [["loop-arrow", "#dc2626"], ["start-arrow", "#667eea"], ["call-arrow", "#64748b"]]
      .forEach(([id, fill]) => {
        defs.append("marker")
          .attr("id", id).attr("viewBox", "0 0 10 10")
          .attr("refX", 10).attr("refY", 5)
          .attr("markerWidth", 10).attr("markerHeight", 10)
          .attr("markerUnits", "userSpaceOnUse").attr("orient", "auto")
          .append("path").attr("d", "M0,0 L10,5 L0,10 Z").attr("fill", fill);
      });

    // Curved reciprocal edges keep both arrowheads and labels distinct.
    // A self-call is drawn as a loop above the same node.
    const geometry = d => {
      const {x: sx, y: sy} = d.source;
      const {x: tx, y: ty} = d.target;
      if (d.source === d.target) {
        return {
          path: `M${sx+11},${sy-13} C${sx+48},${sy-66} ${sx-48},${sy-66} ${sx-11},${sy-13}`,
          x: sx, y: sy-56,
        };
      }
      const dx = tx-sx, dy = ty-sy, length = Math.hypot(dx, dy) || 1;
      const bend = d.reciprocal ? Math.min(48, length * 0.27) : 0;
      const cx = (sx+tx)/2 - dy/length*bend;
      const cy = (sy+ty)/2 + dx/length*bend;
      const startLength = Math.hypot(cx-sx, cy-sy) || 1;
      const endLength = Math.hypot(tx-cx, ty-cy) || 1;
      const x1 = sx + (cx-sx)/startLength*17, y1 = sy + (cy-sy)/startLength*17;
      const x2 = tx - (tx-cx)/endLength*17, y2 = ty - (ty-cy)/endLength*17;
      return {
        path: `M${x1},${y1} Q${cx},${cy} ${x2},${y2}`,
        x: (x1+2*cx+x2)/4, y: (y1+2*cy+y2)/4-5,
      };
    };

    const links = g.append("g").selectAll("path")
      .data(graphData.links).join("path")
      .attr("fill", "none")
      .attr("stroke", color)
      .attr("stroke-dasharray", d => d.isLoop ? "6,4" : null)
      .attr("stroke-width", d => d.isLoop ? 3 : Math.min(4, 1.5 + Math.log2(d.count)))
      .attr("marker-end", d => `url(#${markerId(d)})`);
    links.append("title").text(d =>
      `${d.source.label} → ${d.target.label}：调用 ${d.count} 次，环路闭合 ${d.loopCount} 次`);

    // 绘制节点
    const node = g
      .append("g")
      .selectAll("circle")
      .data(graphData.nodes)
      .enter()
      .append("circle")
      .attr("r", 15) // 所有节点大小一致
      .attr("fill", (d) => {
        if (d.type === "server") return "#667eea";
        if (d.type === "session") return "#f093fb";
        return toolColors.get(d.label) || "#4facfe";
      })
      .call(
        d3
          .drag()
          .on("start", (event, d) => this.dragstarted(event, d, simulation))
          .on("drag", (event, d) => this.dragged(event, d))
          .on("end", (event, d) => this.dragended(event, d, simulation)),
      );

    // 添加标签
    const labels = g
      .append("g")
      .selectAll("text")
      .data(graphData.nodes)
      .enter()
      .append("text")
      .attr("text-anchor", "middle")
      .attr("dy", (d) => (d.type === "server" ? 40 : 25))
      .text((d) => {
        // 工具节点显示工具名 + 调用次数
        if (d.type === "tool") {
          return `${d.label} (${d.count})`;
        }
        return d.label;
      })
      .style("font-size", "12px")
      .style("pointer-events", "none");

    // 连接线标签
    const linkLabels = g
      .append("g")
      .selectAll("text")
      .data(graphData.links)
      .enter()
      .append("text")
      .attr("text-anchor", "middle")
      .style("font-size", "12px")
      .style("fill", color)
      .style("font-weight", "bold")
      .style("paint-order", "stroke")
      .style("stroke", "#f7fafc")
      .style("stroke-width", "4px")
      .text(d => d.isLoop && d.loopCount !== d.count
        ? `${d.count} (环路 ${d.loopCount})` : d.count);

    simulation.on("tick", () => {
      graphData.nodes.forEach(node => {
        node.x = Math.max(padding, Math.min(width - padding, node.x));
        node.y = Math.max(padding + 16, Math.min(height - padding, node.y));
      });

      links.attr("d", d => geometry(d).path);
      node.attr("cx", d => d.x).attr("cy", d => d.y);
      labels.attr("x", d => d.x).attr("y", d => d.y);
      linkLabels.attr("x", d => geometry(d).x).attr("y", d => geometry(d).y);
    });
  }

  dragstarted(event, d, simulation) {
    if (!event.active) simulation.alphaTarget(0.3).restart();
    d.fx = d.x;
    d.fy = d.y;
  }

  dragged(event, d) {
    d.fx = event.x;
    d.fy = event.y;
  }

  dragended(event, d, simulation) {
    if (!event.active) simulation.alphaTarget(0);
    // 保持节点在拖动后的位置
    d.fx = event.x;
    d.fy = event.y;
  }

  async loadPerformance() {
    try {
      const response = await fetch(`${this.baseUrl}/performance`);
      const data = await response.json();

      if (data.success) {
        this.renderPerformance(data.data);
      }
    } catch (error) {
      console.error("Error loading performance data:", error);
    }
  }

  renderPerformance(data) {
    const container = document.getElementById("performance");
    container.innerHTML = "";

    const hasData = (data.slowest.length > 0) || (data.fastest.length > 0);
    if (!hasData) {
      const p = this.createElementWithClass("p");
      p.textContent = "暂无性能数据";
      p.style.color = "#718096";
      container.appendChild(p);
      return;
    }

    const wrapper = this.createElementWithClass("div", "performance-wrapper");

    if (data.slowest.length > 0) {
      wrapper.appendChild(this._renderPerformanceList("最慢的工具", data.slowest, "slow"));
    }

    if (data.fastest.length > 0) {
      wrapper.appendChild(this._renderPerformanceList("最快的工具", data.fastest, "fast"));
    }

    container.appendChild(wrapper);
  }

  _renderPerformanceList(title, items, type) {
    const section = this.createElementWithClass("div", "performance-section");

    const h3 = this.createElementWithClass("h3", "performance-section-title");
    const icon = type === "slow" ? "🔴" : "🟢";
    h3.textContent = `${icon} ${title}`;
    section.appendChild(h3);

    // 计算最大耗时用于进度条比例
    const maxAvg = Math.max(...items.map((item) => item.avg), 1);

    items.forEach((item) => {
      const row = this.createElementWithClass("div", "perf-row");

      // 工具名（独立一行，完整显示）
      const nameEl = this.createElementWithClass("div", "perf-name");
      nameEl.textContent = item.tool;
      row.appendChild(nameEl);

      // 进度条 + 数值（第二行）
      const barRow = this.createElementWithClass("div", "perf-bar-row");

      const barWrap = this.createElementWithClass("div", "perf-bar-wrap");
      const barFill = this.createElementWithClass("div", `perf-bar-fill perf-bar-${type}`);
      const pct = Math.max(Math.round((item.avg / maxAvg) * 100), 3);
      barFill.style.width = pct + "%";
      barWrap.appendChild(barFill);
      barRow.appendChild(barWrap);

      const avgEl = this.createElementWithClass("span", "perf-avg");
      avgEl.textContent = `${item.avg}ms`;
      barRow.appendChild(avgEl);

      const countEl = this.createElementWithClass("span", "perf-count");
      countEl.textContent = `${item.count}次`;
      barRow.appendChild(countEl);

      row.appendChild(barRow);

      section.appendChild(row);
    });

    return section;
  }

  async loadUsagePatterns() {
    try {
      const response = await fetch(`${this.baseUrl}/patterns`);
      const data = await response.json();

      if (data.success) {
        this.renderUsagePatterns(data.data);
      }
    } catch (error) {
      console.error("Error loading usage patterns:", error);
    }
  }

  renderUsagePatterns(patterns) {
    const container = document.getElementById("usagePatterns");
    container.innerHTML = "";

    if (patterns.length === 0) {
      const p = this.createElementWithClass("p");
      p.textContent = "暂无使用模式数据";
      container.appendChild(p);
      return;
    }

    patterns.forEach((pattern) => {
      const itemDiv = this.createElementWithClass("div", "pattern-item");
      const countDiv = this.createElementWithClass("div");
      countDiv.textContent = `共同使用次数: ${pattern.count}`;
      itemDiv.appendChild(countDiv);

      const toolsDiv = this.createElementWithClass("div", "pattern-tools");
      pattern.tools.forEach((tool) => {
        const toolTag = this.createElementWithClass("span", "pattern-tool");
        toolTag.textContent = tool;
        toolsDiv.appendChild(toolTag);
      });
      itemDiv.appendChild(toolsDiv);

      container.appendChild(itemDiv);
    });
  }

  async clearData() {
    if (confirm("确定要清除所有数据吗？")) {
      try {
        const response = await fetch(`${this.baseUrl}/calls`, {
          method: "DELETE",
        });
        const data = await response.json();

        if (data.success) {
          this.loadAllData();
          this.showMessage("数据清除成功", "success");
        } else {
          throw new Error(data.error);
        }
      } catch (error) {
        console.error("Error clearing data:", error);
        this.showMessage("清除数据失败", "error");
      }
    }
  }

  showMessage(text, type) {
    const messageDiv = this.createElementWithClass("div", `${type}-message`);
    messageDiv.textContent = text;

    const container = document.querySelector(".container");
    container.insertBefore(messageDiv, container.firstChild);

    // 3秒后自动移除
    setTimeout(() => {
      if (messageDiv.parentNode) {
        messageDiv.parentNode.removeChild(messageDiv);
      }
    }, 3000);
  }

  createElementWithClass(tag, className) {
    const element = document.createElement(tag);
    if (className) {
      element.className = className;
    }
    return element;
  }
}

// 初始化应用
document.addEventListener("DOMContentLoaded", () => {
  new MCPMonitor();
});
