(() => {
  type Status = 'healthy' | 'degraded' | 'alert';

  interface ServerStats {
    id: string;
    host?: string;
    publicHost?: string;
    cpuUsage?: number;
    ramUsage?: number;
    latency?: number | null;
    activeConnections: number;
    maxConnections: number;
  }

  interface StatsResponse {
    servers: ServerStats[];
    totalServers: number;
  }

  type ServerWithStatus = ServerStats & {
    calculatedStatus: Status;
    cpuPercentage: number;
    ramUsageMB: number;
    connectionsPercentage: number;
  };

  interface RecordedServer {
    id: string;
    cpu: number;
    ram: number;
    latency: number;
    connections: number;
    status: Status;
  }

  interface RecordedFrame {
    timestamp: string;
    elapsed: number;
    servers: RecordedServer[];
  }

  type History = Map<string, number[]>;

  const SVG_NS = 'http://www.w3.org/2000/svg';

  function byId<T extends HTMLElement = HTMLElement>(id: string): T {
    return document.getElementById(id) as T;
  }

  // Server colors for graphs
  const serverColors = [
    '#22c55e', '#10b981', '#f59e0b', '#ec4899', '#06b6d4',
    '#16a34a', '#f97316', '#14b8a6', '#4ade80', '#3b82f6'
  ];
  const colorMap = new Map<string, string>();
  let colorIndex = 0;

  // Historical data storage (last 60 data points)
  const historySize = 60;
  const cpuHistory: History = new Map();
  const ramHistory: History = new Map();
  const latencyHistory: History = new Map();

  function getServerColor(serverId: string): string {
    if (!colorMap.has(serverId)) {
      colorMap.set(serverId, serverColors[colorIndex % serverColors.length]);
      colorIndex++;
    }
    return colorMap.get(serverId) as string;
  }

  function addDataPoint(map: History, serverId: string, value: number): void {
    if (!map.has(serverId)) {
      map.set(serverId, []);
    }
    const history = map.get(serverId) as number[];
    history.push(value);
    if (map !== replayCpuHistory && map !== replayRamHistory && map !== replayLatHistory) {
      if (history.length > historySize) history.shift();
    }
  }

  function getMaxValue(dataMap: History, buffer = 1.1): number {
    let max = 0;
    for (const [, data] of dataMap) {
      for (const v of data) {
        if (v > max) max = v;
      }
    }
    return Math.max(max * buffer, 1);
  }

  function drawGraph(svgId: string, dataMap: History, maxValue: number, unit = '', fixedMax = false): void {
    const svg = byId(svgId);
    svg.innerHTML = '';

    const hasData = Array.from(dataMap.values()).some(d => d.length > 0);
    if (!hasData) {
      const text = document.createElementNS(SVG_NS, 'text');
      text.setAttribute('x', '200');
      text.setAttribute('y', '75');
      text.setAttribute('text-anchor', 'middle');
      text.setAttribute('fill', '#475569');
      text.setAttribute('font-size', '16');
      text.setAttribute('font-family', 'Inter, sans-serif');
      text.textContent = 'Waiting for data...';
      svg.appendChild(text);
      return;
    }

    const width = 400;
    const height = 300;
    const padLeft = 45;
    const padRight = 15;
    const padTop = 15;
    const padBottom = 30;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;

    const autoMax = getMaxValue(dataMap);
    const effectiveMax = fixedMax ? maxValue : Math.max(maxValue, autoMax);
    const gridLines = 4;

    // Grid lines and Y-axis labels
    for (let i = 0; i <= gridLines; i++) {
      const y = padTop + plotH * (i / gridLines);
      const value = effectiveMax - effectiveMax * (i / gridLines);

      const line = document.createElementNS(SVG_NS, 'line');
      line.setAttribute('x1', String(padLeft));
      line.setAttribute('y1', String(y));
      line.setAttribute('x2', String(width - padRight));
      line.setAttribute('y2', String(y));
      line.setAttribute('stroke', 'rgba(255,255,255,0.06)');
      line.setAttribute('stroke-width', '1');
      svg.appendChild(line);

      const label = document.createElementNS(SVG_NS, 'text');
      label.setAttribute('x', String(padLeft - 6));
      label.setAttribute('y', String(y + 3));
      label.setAttribute('text-anchor', 'end');
      label.setAttribute('fill', '#64748b');
      label.setAttribute('font-size', '12');
      label.setAttribute('font-family', 'Inter, sans-serif');
      label.textContent = value >= 1000 ? (value / 1000).toFixed(1) + 'k' : String(Math.round(value));
      svg.appendChild(label);
    }

    // X-axis time labels
    for (let i = 0; i <= 4; i++) {
      const x = padLeft + plotW * (i / 4);
      const secs = Math.round((historySize - 1) * (1 - i / 4));
      const label = document.createElementNS(SVG_NS, 'text');
      label.setAttribute('x', String(x));
      label.setAttribute('y', String(height - 2));
      label.setAttribute('text-anchor', 'middle');
      label.setAttribute('fill', '#64748b');
      label.setAttribute('font-size', '11');
      label.setAttribute('font-family', 'Inter, sans-serif');
      label.textContent = secs > 0 ? '-' + secs + 's' : 'now';
      svg.appendChild(label);
    }

    for (const [serverId, data] of dataMap) {
      if (data.length < 2) continue;

      const color = getServerColor(serverId);

      let pathD = '';
      let areaD = '';
      const stepX = plotW / (historySize - 1);

      for (let i = 0; i < data.length; i++) {
        const x = padLeft + i * stepX;
        const y = padTop + plotH * (1 - data[i] / effectiveMax);
        if (i === 0) {
          pathD = `M${x},${y}`;
          areaD = `M${x},${padTop + plotH} L${x},${y}`;
        } else {
          pathD += ` L${x},${y}`;
          areaD += ` L${x},${y}`;
        }
      }
      const lastX = padLeft + (data.length - 1) * stepX;
      areaD += ` L${lastX},${padTop + plotH} Z`;

      // Fill area
      const area = document.createElementNS(SVG_NS, 'path');
      area.setAttribute('d', areaD);
      area.setAttribute('fill', color);
      area.setAttribute('opacity', '0.08');
      svg.appendChild(area);

      // Line
      const path = document.createElementNS(SVG_NS, 'path');
      path.setAttribute('d', pathD);
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', color);
      path.setAttribute('stroke-width', '1.5');
      path.setAttribute('stroke-linecap', 'round');
      path.setAttribute('stroke-linejoin', 'round');
      svg.appendChild(path);

      // Current value dot
      if (data.length > 0) {
        const lastVal = data[data.length - 1];
        const dotX = padLeft + (data.length - 1) * stepX;
        const dotY = padTop + plotH * (1 - lastVal / effectiveMax);
        const dot = document.createElementNS(SVG_NS, 'circle');
        dot.setAttribute('cx', String(dotX));
        dot.setAttribute('cy', String(dotY));
        dot.setAttribute('r', '3');
        dot.setAttribute('fill', color);
        svg.appendChild(dot);
      }
    }
  }

  function updateLegend(legendId: string, dataMap: History): void {
    const legend = byId(legendId);
    legend.innerHTML = '';

    for (const [serverId] of dataMap) {
      const color = getServerColor(serverId);
      const item = document.createElement('div');
      item.className = 'legend-item';
      item.innerHTML = `
                    <span class="legend-dot" style="background: ${color}; color: ${color};"></span>
                    <span>${serverId}</span>
                `;
      legend.appendChild(item);
    }
  }

  async function fetchStats(): Promise<void> {
    try {
      const response = await fetch('/api/stats');

      if (response.status === 401) {
        window.location.href = '/';
        return;
      }

      if (!response.ok) {
        throw new Error('Failed to fetch stats');
      }

      const data: StatsResponse = await response.json();
      updateDashboard(data);
      clearError();
    } catch (error) {
      showError('Failed to fetch server data: ' + (error as Error).message);
    }
  }

  function getServerStatus(cpuPercentage: number, connectionsPercentage: number): Status {
    // Alert: Any metric over 80%
    if (cpuPercentage > 80 || connectionsPercentage > 80) {
      return 'alert';
    }
    // Degraded: Any metric between 60-80%
    if (cpuPercentage > 60 || connectionsPercentage > 60) {
      return 'degraded';
    }
    // Healthy: All metrics under 60%
    return 'healthy';
  }

  function updateDashboard(data: StatsResponse): void {
    const serversContainer = byId('servers-container');

    if (data.servers.length === 0) {
      serversContainer.innerHTML = '<div class="no-servers">No servers registered yet</div>';
      byId('total-servers').textContent = '0';
      byId('healthy-servers').textContent = '0';
      byId('degraded-servers').textContent = '0';
      byId('alert-servers').textContent = '0';
      byId('total-connections').textContent = '0';
      return;
    }

    // Calculate server statuses
    let healthyCount = 0;
    let degradedCount = 0;
    let alertCount = 0;

    const serversWithStatus: ServerWithStatus[] = data.servers.map(server => {
      const cpuPercentage = server.cpuUsage || 0;
      const ramUsageMB = server.ramUsage || 0;
      const connectionsPercentage = ((server.activeConnections / server.maxConnections) * 100);

      const status = getServerStatus(cpuPercentage, connectionsPercentage);

      if (status === 'healthy') healthyCount++;
      else if (status === 'degraded') degradedCount++;
      else if (status === 'alert') alertCount++;

      if (cpuPercentage > 0) addDataPoint(cpuHistory, server.id, cpuPercentage);
      if (ramUsageMB > 0) addDataPoint(ramHistory, server.id, ramUsageMB);
      if (server.latency != null) addDataPoint(latencyHistory, server.id, server.latency);

      return { ...server, calculatedStatus: status, cpuPercentage, ramUsageMB, connectionsPercentage };
    });

    // Update graphs
    drawGraph('cpu-graph', getFilteredData(cpuHistory), 100, '%', true);
    drawGraph('ram-graph', getFilteredData(ramHistory), 512, 'MB');
    drawGraph('latency-graph', getFilteredData(latencyHistory), 100, 'ms');

    // Update current value labels
    const latestCpu = Array.from(cpuHistory.values()).map(a => a[a.length - 1]).filter(v => v !== undefined);
    const latestRam = Array.from(ramHistory.values()).map(a => a[a.length - 1]).filter(v => v !== undefined);
    const latestLat = Array.from(latencyHistory.values()).map(a => a[a.length - 1]).filter(v => v != null);
    if (latestCpu.length) byId('cpu-current').textContent = Math.round(latestCpu[latestCpu.length - 1]) + '%';
    if (latestRam.length) byId('ram-current').textContent = Math.round(latestRam[latestRam.length - 1]) + 'MB';
    if (latestLat.length) byId('latency-current').textContent = Math.round(latestLat[latestLat.length - 1]) + 'ms';

    // Update legends
    updateLegend('cpu-legend', getFilteredData(cpuHistory));
    updateLegend('ram-legend', getFilteredData(ramHistory));
    updateLegend('latency-legend', getFilteredData(latencyHistory));

    updateFilterDropdown(data.servers.map(s => s.id));

    recordSnapshot(serversWithStatus);

    // Calculate total connections across all servers
    const totalConnections = data.servers.reduce((sum, server) => sum + (server.activeConnections || 0), 0);

    // Update summary stats
    byId('total-servers').textContent = String(data.totalServers);
    byId('healthy-servers').textContent = String(healthyCount);
    byId('degraded-servers').textContent = String(degradedCount);
    byId('alert-servers').textContent = String(alertCount);
    byId('total-connections').textContent = String(totalConnections);

    // Render server cards
    serversContainer.innerHTML = serversWithStatus.map(server => {
      const cpuClass = server.cpuPercentage > 80 ? 'danger' : server.cpuPercentage > 60 ? 'warning' : '';
      const connClass = server.connectionsPercentage > 80 ? 'danger' : server.connectionsPercentage > 60 ? 'warning' : '';

      const cpuDisplay = server.cpuPercentage > 0 ? server.cpuPercentage.toFixed(1) + '%' : '-';
      const ramDisplay = server.ramUsageMB > 0 ? server.ramUsageMB.toFixed(0) + ' MB' : '-';
      const latencyDisplay = server.latency != null ? server.latency + 'ms' : '-';
      const cpuBarWidth = server.cpuPercentage > 0 ? server.cpuPercentage : 0;

      return `
                    <div class="server-card ${server.calculatedStatus}">
                        <div class="server-info">
                            <div class="server-header">
                                <div class="server-title-wrap">
                                    <div class="server-name">${server.id}</div>
                                    <div class="server-host">${server.publicHost || server.host}</div>
                                </div>
                                <span class="status-badge ${server.calculatedStatus}">${server.calculatedStatus.toUpperCase()}</span>
                            </div>
                        </div>
                        <div class="server-metrics">
                            <div class="metric">
                                <span class="metric-label">CPU Usage</span>
                                <span class="metric-value">${cpuDisplay}</span>
                                <div class="metric-bar"><div class="metric-bar-fill ${cpuClass}" style="width: ${cpuBarWidth}%"></div></div>
                            </div>
                            <div class="metric">
                                <span class="metric-label">Memory</span>
                                <span class="metric-value">${ramDisplay}</span>
                                <div class="metric-bar"><div class="metric-bar-fill" style="width: ${Math.min((server.ramUsageMB / 8192) * 100, 100)}%"></div></div>
                            </div>
                            <div class="metric">
                                <span class="metric-label">Connections</span>
                                <span class="metric-value">${server.activeConnections}/${server.maxConnections}</span>
                                <div class="metric-bar"><div class="metric-bar-fill ${connClass}" style="width: ${server.connectionsPercentage}%"></div></div>
                            </div>
                            <div class="metric">
                                <span class="metric-label">Latency</span>
                                <span class="metric-value">${latencyDisplay}</span>
                            </div>
                        </div>
                    </div>
                `;
    }).join('');
  }

  function showError(message: string): void {
    const errorContainer = byId('error-container');
    errorContainer.innerHTML = `<div class="error">${message}</div>`;
  }

  function clearError(): void {
    byId('error-container').innerHTML = '';
  }

  async function logout(): Promise<void> {
    try {
      await fetch('/api/logout', { method: 'POST' });
    } catch (error) {
      console.error('Logout error:', error);
    }
    // "signedout" stops the login page from opening the dashboard again.
    window.location.href = '/?signedout';
  }

  let recording = false;
  const recordedData: RecordedFrame[] = [];
  let recordingStartTime = 0;

  function toggleRecording(): void {
    recording = !recording;
    const btn = byId('record-button');
    const indicator = byId('recording-indicator');
    if (recording) {
      recordedData.length = 0;
      recordingStartTime = Date.now();
      btn.textContent = 'Stop';
      btn.classList.add('recording');
      indicator.style.display = 'flex';
      document.body.classList.add('recording-active');
      updateRecordingTimer();
    } else {
      btn.textContent = 'Record';
      btn.classList.remove('recording');
      indicator.style.display = 'none';
      document.body.classList.remove('recording-active');
      if (recordedData.length > 0) exportData();
    }
  }

  function updateRecordingTimer(): void {
    if (!recording) return;
    const elapsed = Math.round((Date.now() - recordingStartTime) / 1000);
    byId('recording-count').textContent = elapsed + 's';
    setTimeout(updateRecordingTimer, 1000);
  }

  function recordSnapshot(servers: ServerWithStatus[]): void {
    if (!recording) return;
    const hasCpu = servers.some(s => (s.cpuUsage || 0) > 0);
    if (!hasCpu && recordedData.length === 0) return;
    recordedData.push({
      timestamp: new Date().toISOString(),
      elapsed: Math.round((Date.now() - recordingStartTime) / 1000),
      servers: servers.map(s => ({
        id: s.id,
        cpu: s.cpuUsage || 0,
        ram: s.ramUsage || 0,
        latency: s.latency || 0,
        connections: s.activeConnections || 0,
        status: s.calculatedStatus
      }))
    });
  }

  function exportData(): void {
    const blob = new Blob([JSON.stringify(recordedData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'gateway-stats-' + new Date().toISOString().replace(/[:.]/g, '-') + '.json';
    a.click();
    URL.revokeObjectURL(url);
  }

  let replayData: RecordedFrame[] | null = null;
  let replayIndex = 0;
  let replayTimer: ReturnType<typeof setInterval> | null = null;
  const replayCpuHistory: History = new Map();
  const replayRamHistory: History = new Map();
  const replayLatHistory: History = new Map();
  const replayColorMap = new Map<string, string>();
  let replayColorIndex = 0;

  function getReplayColor(id: string): string {
    if (!replayColorMap.has(id)) {
      replayColorMap.set(id, serverColors[replayColorIndex % serverColors.length]);
      replayColorIndex++;
    }
    return replayColorMap.get(id) as string;
  }

  function handleImport(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        replayData = JSON.parse(reader.result as string);
        if (!Array.isArray(replayData)) throw new Error('Invalid');
        openReplayOverlay();
      } catch {
        showError('Invalid JSON file');
      }
    };
    reader.readAsText(file);
    input.value = '';
  }

  function openReplayOverlay(): void {
    if (!replayData || replayData.length === 0) return;
    const existing = document.getElementById('replay-overlay');
    if (existing) existing.remove();

    const overlay = document.createElement('div');
    overlay.id = 'replay-overlay';
    overlay.className = 'overlay';
    overlay.innerHTML = `
                <div class="overlay-header">
                    <h2>Replay — ${replayData.length} frames (${replayData.length}s)</h2>
                    <button class="overlay-close-btn">Close</button>
                </div>
                <div class="replay-timeline">
                    <div class="replay-timeline-header">
                        <span id="replay-time-label">00:00 / ${formatReplayTime(replayData.length)}</span>
                        <div class="replay-timeline-controls">
                            <button class="replay-timeline-btn" id="replay-back-btn">&lt;&lt;</button>
                            <button class="replay-timeline-btn" id="replay-play-btn">Pause</button>
                            <button class="replay-timeline-btn" id="replay-forward-btn">&gt;&gt;</button>
                            <select id="replay-speed">
                                <option value="100">10x</option>
                                <option value="250">4x</option>
                                <option value="500">2x</option>
                                <option value="1000" selected>1x</option>
                            </select>
                        </div>
                    </div>
                    <div class="replay-timeline-bar" id="replay-timeline-bar">
                        <div class="replay-timeline-track"></div>
                        <div class="replay-timeline-fill" id="replay-timeline-fill"></div>
                        <div class="replay-timeline-thumb" id="replay-timeline-thumb"></div>
                    </div>
                    <div class="replay-timeline-ticks" id="replay-ticks"></div>
                </div>
                <div class="overlay-graphs">
                    <div class="overlay-graph-card">
                        <h3>CPU Usage</h3>
                        <svg id="replay-cpu-graph" viewBox="0 0 400 250" preserveAspectRatio="xMidYMid meet"></svg>
                    </div>
                    <div class="overlay-graph-card">
                        <h3>RAM Usage</h3>
                        <svg id="replay-ram-graph" viewBox="0 0 400 250" preserveAspectRatio="xMidYMid meet"></svg>
                    </div>
                    <div class="overlay-graph-card">
                        <h3>Latency</h3>
                        <svg id="replay-latency-graph" viewBox="0 0 400 250" preserveAspectRatio="xMidYMid meet"></svg>
                    </div>
                </div>
                <div id="replay-analysis"></div>
            `;
    document.body.appendChild(overlay);

    overlay.querySelector('.overlay-close-btn')?.addEventListener('click', closeReplayOverlay);
    byId('replay-back-btn').addEventListener('click', () => replaySkip(-10));
    byId('replay-play-btn').addEventListener('click', toggleReplayPlay);
    byId('replay-forward-btn').addEventListener('click', () => replaySkip(10));
    byId('replay-speed').addEventListener('change', changeReplaySpeed);
    byId('replay-timeline-bar').addEventListener('mousedown', timelineMouseDown);

    replayIndex = 0;
    applyReplayFrame();
    updateTimeline();
    renderReplayAnalysis();
    startReplayTimer();
  }

  function changeReplaySpeed(): void {
    startReplayTimer();
  }

  let replayPaused = false;

  function formatReplayTime(seconds: number): string {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
  }

  function updateTimeline(): void {
    if (!replayData) return;
    const pct = (replayIndex / (replayData.length - 1)) * 100;
    byId('replay-timeline-fill').style.width = pct + '%';
    byId('replay-timeline-thumb').style.left = pct + '%';
    byId('replay-time-label').textContent = formatReplayTime(replayIndex) + ' / ' + formatReplayTime(replayData.length);

    const ticks = byId('replay-ticks');
    const count = Math.min(10, replayData.length);
    let html = '';
    for (let i = 0; i <= count; i++) {
      const idx = Math.round((replayData.length - 1) * (i / count));
      html += '<span>' + formatReplayTime(idx) + '</span>';
    }
    ticks.innerHTML = html;
  }

  function timelineMouseDown(e: MouseEvent): void {
    seekTimeline(e);
    document.addEventListener('mousemove', timelineMouseMove);
    document.addEventListener('mouseup', timelineMouseUp);
  }

  function timelineMouseMove(e: MouseEvent): void { seekTimeline(e); }

  function timelineMouseUp(): void {
    document.removeEventListener('mousemove', timelineMouseMove);
    document.removeEventListener('mouseup', timelineMouseUp);
  }

  function seekTimeline(e: MouseEvent): void {
    if (!replayData) return;
    const bar = byId('replay-timeline-bar');
    const rect = bar.getBoundingClientRect();
    const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    replayIndex = Math.round(pct * (replayData.length - 1));
    applyReplayFrame();
    updateTimeline();
  }

  function replaySkip(offset: number): void {
    if (!replayData) return;
    replayIndex = Math.max(0, Math.min(replayData.length - 1, replayIndex + offset));
    applyReplayFrame();
    updateTimeline();
  }

  function toggleReplayPlay(): void {
    replayPaused = !replayPaused;
    const btn = byId('replay-play-btn');
    if (replayPaused) {
      btn.textContent = 'Play';
      if (replayTimer) clearInterval(replayTimer);
    } else {
      btn.textContent = 'Pause';
      if (!replayData || replayIndex >= replayData.length - 1) return;
      startReplayTimer();
    }
  }

  function startReplayTimer(): void {
    if (replayTimer) clearInterval(replayTimer);
    replayPaused = false;
    const btn = document.getElementById('replay-play-btn');
    if (btn) btn.textContent = 'Pause';
    const speed = parseInt((document.getElementById('replay-speed') as HTMLSelectElement | null)?.value || '1000');
    replayTimer = setInterval(() => {
      if (!replayData || replayIndex >= replayData.length - 1) {
        if (replayTimer) clearInterval(replayTimer);
        if (btn) btn.textContent = 'Play';
        return;
      }
      replayIndex++;
      applyReplayFrame();
      updateTimeline();
    }, speed);
  }

  function closeReplayOverlay(): void {
    if (replayTimer) clearInterval(replayTimer);
    const overlay = document.getElementById('replay-overlay');
    if (overlay) overlay.remove();
  }

  function applyReplayFrame(): void {
    if (!replayData) return;
    const label = document.getElementById('replay-frame-label');
    if (label) label.textContent = (replayIndex + 1) + ' / ' + replayData.length;

    replayCpuHistory.clear(); replayRamHistory.clear(); replayLatHistory.clear();
    for (let i = 0; i <= replayIndex; i++) {
      const frame = replayData[i];
      for (const s of frame.servers) {
        addDataPoint(replayCpuHistory, s.id, s.cpu);
        addDataPoint(replayRamHistory, s.id, s.ram);
        addDataPoint(replayLatHistory, s.id, s.latency);
      }
    }
    drawReplayGraph('replay-cpu-graph', replayCpuHistory, 100, true);
    drawReplayGraph('replay-ram-graph', replayRamHistory, 512, false);
    drawReplayGraph('replay-latency-graph', replayLatHistory, 100, false);
    updateTimeline();
  }

  function drawReplayGraph(svgId: string, dataMap: History, maxValue: number, fixedMax: boolean): void {
    const svg = document.getElementById(svgId);
    if (!svg) return;
    svg.innerHTML = '';

    const hasData = Array.from(dataMap.values()).some(d => d.length > 0);
    if (!hasData) return;

    const W = 400, H = 250, PL = 45, PR = 15, PT = 15, PB = 30;
    const PW = W - PL - PR, PH = H - PT - PB;

    const autoMax = replayGetMax(dataMap);
    const effectiveMax = fixedMax ? maxValue : Math.max(maxValue, autoMax);

    for (let i = 0; i <= 4; i++) {
      const y = PT + PH * (i / 4);
      const val = effectiveMax - effectiveMax * (i / 4);
      const line = document.createElementNS(SVG_NS, 'line');
      line.setAttribute('x1', String(PL)); line.setAttribute('y1', String(y));
      line.setAttribute('x2', String(W - PR)); line.setAttribute('y2', String(y));
      line.setAttribute('stroke', 'rgba(255,255,255,0.06)'); line.setAttribute('stroke-width', '1');
      svg.appendChild(line);
      const lbl = document.createElementNS(SVG_NS, 'text');
      lbl.setAttribute('x', String(PL - 6)); lbl.setAttribute('y', String(y + 3));
      lbl.setAttribute('text-anchor', 'end'); lbl.setAttribute('fill', '#64748b');
      lbl.setAttribute('font-size', '11');
      lbl.textContent = val >= 1000 ? (val / 1000).toFixed(1) + 'k' : String(Math.round(val));
      svg.appendChild(lbl);
    }

    for (const [id, data] of dataMap) {
      if (data.length < 2) continue;
      const color = getReplayColor(id);
      let pathD = '', areaD = '';
      const stepX = data.length > 1 ? PW / (data.length - 1) : PW;
      for (let i = 0; i < data.length; i++) {
        const x = PL + i * stepX;
        const y = PT + PH * (1 - data[i] / effectiveMax);
        if (i === 0) { pathD = `M${x},${y}`; areaD = `M${x},${PT + PH} L${x},${y}`; }
        else { pathD += ` L${x},${y}`; areaD += ` L${x},${y}`; }
      }
      areaD += ` L${PL + (data.length - 1) * stepX},${PT + PH} Z`;
      const area = document.createElementNS(SVG_NS, 'path');
      area.setAttribute('d', areaD); area.setAttribute('fill', color);
      area.setAttribute('opacity', '0.08'); svg.appendChild(area);
      const path = document.createElementNS(SVG_NS, 'path');
      path.setAttribute('d', pathD); path.setAttribute('fill', 'none');
      path.setAttribute('stroke', color); path.setAttribute('stroke-width', '1.5');
      path.setAttribute('stroke-linecap', 'round'); path.setAttribute('stroke-linejoin', 'round');
      svg.appendChild(path);
      if (data.length > 0) {
        const lv = data[data.length - 1];
        const dot = document.createElementNS(SVG_NS, 'circle');
        dot.setAttribute('cx', String(PL + (data.length - 1) * stepX));
        dot.setAttribute('cy', String(PT + PH * (1 - lv / effectiveMax)));
        dot.setAttribute('r', '3'); dot.setAttribute('fill', color);
        svg.appendChild(dot);
      }
    }
  }

  function replayGetMax(dataMap: History): number {
    let max = 0;
    for (const [, data] of dataMap) for (const v of data) if (v > max) max = v;
    return Math.max(max * 1.1, 1);
  }

  function renderReplayAnalysis(): void {
    if (!replayData) return;
    const allServers = new Map<string, { cpu: number[]; ram: number[]; lat: number[] }>();
    for (const frame of replayData) {
      for (const s of frame.servers) {
        let e = allServers.get(s.id);
        if (!e) {
          e = { cpu: [], ram: [], lat: [] };
          allServers.set(s.id, e);
        }
        e.cpu.push(s.cpu); e.ram.push(s.ram); e.lat.push(s.latency);
      }
    }
    const a = (arr: number[]) => arr.length ? (arr.reduce((x, y) => x + y, 0) / arr.length).toFixed(1) : '-';
    const lo = (arr: number[]) => arr.length ? Math.min(...arr).toFixed(1) : '-';
    const hi = (arr: number[]) => arr.length ? Math.max(...arr).toFixed(1) : '-';

    let html = '<div class="servers-section replay-analysis"><h2>Analysis</h2>';
    html += '<table class="replay-analysis-table">';
    html += '<thead><tr>';
    html += '<th>Server</th><th>CPU (min/avg/max)</th><th>RAM MB (min/avg/max)</th><th>Latency ms (min/avg/max)</th>';
    html += '</tr></thead><tbody>';
    for (const [id, data] of allServers) {
      html += `<tr>
                    <td class="replay-cell-name">${id}</td>
                    <td class="replay-cell-val">${lo(data.cpu)} / ${a(data.cpu)} / ${hi(data.cpu)}</td>
                    <td class="replay-cell-val">${lo(data.ram)} / ${a(data.ram)} / ${hi(data.ram)}</td>
                    <td class="replay-cell-val">${lo(data.lat)} / ${a(data.lat)} / ${hi(data.lat)}</td>
                </tr>`;
    }
    html += '</tbody></table></div>';
    const section = document.getElementById('replay-analysis');
    if (section) section.innerHTML = html;
  }

  function updateFilterDropdown(serverIds: string[]): void {
    const select = byId<HTMLSelectElement>('server-filter');
    const currentValue = select.value;
    select.innerHTML = '<option value="all">All Servers</option>';
    serverIds.forEach(id => {
      const opt = document.createElement('option');
      opt.value = id;
      opt.textContent = id;
      select.appendChild(opt);
    });
    if ([...select.options].some(o => o.value === currentValue)) {
      select.value = currentValue;
    }
  }

  function getFilteredData(dataMap: History): History {
    const filter = byId<HTMLSelectElement>('server-filter').value;
    if (filter === 'all') return dataMap;
    const filtered: History = new Map();
    const data = dataMap.get(filter);
    if (data) filtered.set(filter, data);
    return filtered;
  }

  document.querySelector('.logout-button')?.addEventListener('click', logout);
  byId('record-button').addEventListener('click', toggleRecording);
  byId('import-button').addEventListener('click', () => byId('import-file').click());
  byId('import-file').addEventListener('change', handleImport);

  fetchStats();
  setInterval(fetchStats, 1000);
})();
