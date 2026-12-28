        const CONFIG = {
            // TAT Targets (business days)
            TARGET_RECEIPT: 1,      // Accession to Receipt
            TARGET_FLOW: 2,         // Accession to Flow Result
            TARGET_SIGNOUT: 3,      // Accession to Sign-out
            OUTLIER_THRESHOLD: 7,   // TAT Outlier threshold

            // Performance thresholds
            TARGET_MET_PCT: 90,
            NEAR_TARGET_PCT: 75,

            // Refresh interval (1 hour in ms)
            REFRESH_INTERVAL: 60 * 60 * 1000,

            // Holidays (no work days)
            HOLIDAYS: [
                // 2026
                '2026-01-01', '2026-05-25', '2026-07-03', '2026-09-07', '2026-11-26', '2026-12-25',
                // 2027
                '2027-01-01', '2027-05-31', '2027-07-05', '2027-09-06', '2027-11-25', '2027-12-24',
                // 2028
                '2028-01-01', '2028-05-29', '2028-07-04', '2028-09-04', '2028-11-23', '2028-12-25',
            ]
        };

        // ============ STATE ============
        let refreshTimer = null;

        // ============ DOM ELEMENTS ============
        const elements = {

            controls: document.getElementById('controls'),
            dashboardGrid: document.getElementById('dashboard-grid'),


            entryBtn: document.getElementById('entry-btn'),
            refreshBtn: document.getElementById('refresh-btn'),
            printBtn: document.getElementById('print-btn'),
            dateRange: document.getElementById('date-range'),
            customStartGroup: document.getElementById('custom-start-group'),
            customEndGroup: document.getElementById('custom-end-group'),
            customStart: document.getElementById('custom-start'),
            customEnd: document.getElementById('custom-end'),
            pathologistFilter: document.getElementById('pathologist-filter'),
            statusDot: document.getElementById('status-dot'),
            statusText: document.getElementById('status-text'),
            lastUpdated: document.getElementById('last-updated'),
            errorBanner: document.getElementById('error-banner'),
            loadingOverlay: document.getElementById('loading-overlay'),
            metricsRow: document.getElementById('metrics-row'),
            pathologistGrid: document.getElementById('pathologist-grid'),
            pendingTbody: document.getElementById('pending-tbody'),
            pendingCount: document.getElementById('pending-count'),
            noPending: document.getElementById('no-pending')
        };

        // ============ INITIALIZATION ============
        function init() {
            elements.entryBtn.onclick = () => location.assign('/entry#cases');
            elements.refreshBtn.addEventListener('click', () => fetchData());
            elements.printBtn.addEventListener('click', () => window.print());
            elements.dateRange.addEventListener('change', handleDateRangeChange);
            elements.pathologistFilter.addEventListener('change', () => renderDashboard());
            elements.customStart.addEventListener('change', () => renderDashboard());
            elements.customEnd.addEventListener('change', () => renderDashboard());

            const today = new Date();
            const thirtyDaysAgo = new Date(today);
            thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
            elements.customEnd.value = formatDateForInput(today);
            elements.customStart.value = formatDateForInput(thirtyDaysAgo);

            showDashboard();
            fetchData();
            startAutoRefresh();
        }
        function showDashboard() {

            elements.controls.style.display = 'block';
            elements.dashboardGrid.classList.add('visible');
        }

        function showLoading(show) {
            elements.loadingOverlay.classList.toggle('visible', show);
        }

        function showError(message) {
            elements.errorBanner.textContent = message;
            elements.errorBanner.classList.add('visible');
            setStatus('error', 'Error');
        }

        function hideError() {
            elements.errorBanner.classList.remove('visible');
        }

        function setStatus(status, text) {
            elements.statusDot.className = 'status-dot ' + status;
            elements.statusText.textContent = text;
        }

        function handleDateRangeChange() {
            const isCustom = elements.dateRange.value === 'custom';
            elements.customStartGroup.style.display = isCustom ? 'flex' : 'none';
            elements.customEndGroup.style.display = isCustom ? 'flex' : 'none';
            renderDashboard();
        }

        const escapeText = s => String(s).replaceAll('&','&amp;').replaceAll('<','&lt;');
        function renderDashboard() { fetchData(); }
        async function fetchData() {
            showLoading(true);
            hideError();
            setStatus('loading', 'Updating...');


            try {
                const range = elements.dateRange.value;
                const date = new Date();
                let from, to = formatDateForInput(date);
                if (range === 'custom') {
                    from = elements.customStart.value;
                    to = elements.customEnd.value;
                } else {
                    if (range === 'last_month') {
                        date.setDate(0);
                        to = formatDateForInput(date);
                        date.setDate(1);
                    } else if (range === 'this_month') date.setDate(1);
                    else date.setDate(date.getDate() - Number(range) + 1);
                    from = formatDateForInput(date);
                }
                const select = elements.pathologistFilter;
                const staff = select.value === 'all' ? '' : select.value;
                const response = await fetch('/api/dashboard?' + new URLSearchParams({from,to,staff}));
                const data = await response.json();
                if (!response.ok) throw Error(data.error);
                select.replaceChildren(new Option('All Pathologists','all'),...data.staff.map(p=>new Option(p.name,p.id)));
                select.value = staff || 'all';
                const t=data.targets;
                Object.assign(CONFIG,{TARGET_RECEIPT:t.receipt,TARGET_FLOW:t.flow,TARGET_SIGNOUT:t.signout,OUTLIER_THRESHOLD:t.outlier});
                setStatus('connected',data.preview?'Preview · Simulated data':'Connected');
                elements.lastUpdated.textContent = 'Updated: ' + new Date().toLocaleTimeString();
                const metrics=g=>({
                    volume:g.done,receiptMedian:g.receipt.median??0,receiptPct:g.receipt.pct??0,
                    flowMedian:g.flow.median??0,flowPct:g.flow.pct??0,signoutMedian:g.signout.median??0,
                    signoutPct:g.signout.pct??0,signoutP90:g.signout.p90??0,outlierCount:g.outliers,
                    outlierCases:(g.numbers||[]).map(escapeText)
                });
                renderMetricCards(...data.groups.map(metrics));
                renderPathologistSection(data.people.map(p=>({name:escapeText(p.name),completed:p.done,
                    pending:p.pending,medianTAT:p.signout.median,outlierCount:p.outliers})));
                renderPendingCases((data.pending||[]).map(r=>({
                    caseNumber:escapeText(r.number),category:r.age,pathologist:escapeText(data.staff.find(p=>p.id===r.staff).name),
                    accessionDate:new Date(r.accession+'T00:00:00'),daysPending:r.elapsed,
                    receiptDate:r.receipt,daysToReceipt:r.receiptDays,receiptLate:r.receiptDays>t.receipt,
                    flowResultDate:r.flow,daysToFlow:r.flowDays,flowLate:r.flowDays>t.flow
                })));
                if (!data.pending && data.all.pending) {
                    elements.pendingCount.textContent=data.all.pending;
                    elements.pendingCount.classList.remove('zero');
                    elements.noPending.textContent=data.all.overdue+' overdue · Open Case Management to view case details.';
                } else elements.noPending.textContent='No pending cases - all caught up!';
            } catch (err) {
                showError(err.message);
            } finally { showLoading(false); }
        }
        window.addEventListener('pageshow',e=>{ if(e.persisted) location.reload(); });
        function startAutoRefresh() {
            stopAutoRefresh();
            refreshTimer = setInterval(fetchData, CONFIG.REFRESH_INTERVAL);
        }

        function stopAutoRefresh() {
            if (refreshTimer) {
                clearInterval(refreshTimer);
                refreshTimer = null;
            }
        }
        function formatDateForInput(date) {
            return new Intl.DateTimeFormat('sv-SE').format(date);
        }
        function round(num, decimals) {
            return Math.round(num * Math.pow(10, decimals)) / Math.pow(10, decimals);
        }

        function getStatus(pct) {
            if (pct >= CONFIG.TARGET_MET_PCT) return 'good';
            if (pct >= CONFIG.NEAR_TARGET_PCT) return 'warning';
            return 'alert';
        }

        function formatDate(date) {
            if (!date) return '-';
            return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
        }

        // ============ RENDERING ============
        function renderMetricCards(adult, peds) {
            elements.metricsRow.innerHTML = `
                ${renderMetricCard('Adult Bone Marrow', 'adult', adult)}
                ${renderMetricCard('Pediatric Bone Marrow', 'pediatric', peds)}
            `;
        }

        function renderMetricCard(title, className, m) {
            return `
                <div class="metric-card ${className}">
                    <div class="metric-card-header">${title}</div>
                    <div class="metric-card-body">
                        <div class="volume-display">
                            <div class="volume-number">${m.volume}</div>
                            <div class="volume-label">Completed Cases</div>
                        </div>

                        <div class="metric-section">
                            <div class="metric-section-title">Time to Receipt</div>
                            <div class="metric-item">
                                <span class="metric-item-label">Median</span>
                                <span class="metric-item-value">${m.receiptMedian} days</span>
                            </div>
                            <div class="metric-item highlight">
                                <span class="metric-item-label">Within ${CONFIG.TARGET_RECEIPT} day target</span>
                                <span class="metric-item-value ${getStatus(m.receiptPct)}">${m.receiptPct}%</span>
                            </div>
                        </div>

                        <div class="metric-section">
                            <div class="metric-section-title">Time to Flow Result</div>
                            <div class="metric-item">
                                <span class="metric-item-label">Median</span>
                                <span class="metric-item-value">${m.flowMedian} days</span>
                            </div>
                            <div class="metric-item highlight">
                                <span class="metric-item-label">Within ${CONFIG.TARGET_FLOW} day target</span>
                                <span class="metric-item-value ${getStatus(m.flowPct)}">${m.flowPct}%</span>
                            </div>
                        </div>

                        <div class="metric-section">
                            <div class="metric-section-title">Time to Sign-out</div>
                            <div class="metric-item">
                                <span class="metric-item-label">Median</span>
                                <span class="metric-item-value">${m.signoutMedian} days</span>
                            </div>
                            <div class="metric-item">
                                <span class="metric-item-label">90th Percentile</span>
                                <span class="metric-item-value">${m.signoutP90} days</span>
                            </div>
                            <div class="metric-item highlight">
                                <span class="metric-item-label">Within ${CONFIG.TARGET_SIGNOUT} day target</span>
                                <span class="metric-item-value ${getStatus(m.signoutPct)}">${m.signoutPct}%</span>
                            </div>
                            <div class="progress-bar">
                                <div class="progress-fill ${getStatus(m.signoutPct)}" style="width: ${Math.min(m.signoutPct, 100)}%"></div>
                            </div>
                        </div>

                        <div class="metric-section" style="border-bottom: none;">
                            <div class="outlier-display ${m.outlierCount > 0 ? 'has-outliers' : ''}">
                                <div class="outlier-count ${m.outlierCount > 0 ? 'alert' : 'good'}">${m.outlierCount}</div>
                                <div class="outlier-label">TAT Outliers (>${CONFIG.OUTLIER_THRESHOLD} days)</div>
                                ${m.outlierCases.length > 0 ? `
                                    <div class="outlier-cases">${m.outlierCases.join(', ')}</div>
                                ` : ''}
                            </div>
                        </div>
                    </div>
                </div>
            `;
        }

        function renderPathologistSection(pathMetrics) {
            elements.pathologistGrid.innerHTML = pathMetrics.map(p => `
                <div class="pathologist-card">
                    <div class="pathologist-name">${p.name}</div>
                    <div class="pathologist-stat">
                        <span>Completed</span>
                        <span>${p.completed}</span>
                    </div>
                    <div class="pathologist-stat">
                        <span>Pending</span>
                        <span style="color: ${p.pending > 0 ? '#e53e3e' : '#38a169'}">${p.pending}</span>
                    </div>
                    <div class="pathologist-stat">
                        <span>Median TAT</span>
                        <span>${p.medianTAT ? round(p.medianTAT, 1) + ' days' : '-'}</span>
                    </div>
                    <div class="pathologist-stat">
                        <span>Outliers (>${CONFIG.OUTLIER_THRESHOLD}d)</span>
                        <span style="color: ${p.outlierCount > 0 ? '#e53e3e' : '#38a169'}">${p.outlierCount}</span>
                    </div>
                </div>
            `).join('');
        }

        function renderPendingCases(pendingCases) {
            elements.pendingCount.textContent = pendingCases.length;
            elements.pendingCount.classList.toggle('zero', pendingCases.length === 0);

            if (pendingCases.length === 0) {
                elements.pendingTbody.innerHTML = '';
                elements.noPending.style.display = 'block';
                return;
            }

            elements.noPending.style.display = 'none';
            elements.pendingTbody.innerHTML = pendingCases.map(c => {
                const isLate = c.daysPending > CONFIG.TARGET_SIGNOUT;

                // Receipt: show days with color based on target
                let receiptDisplay;
                if (c.receiptDate) {
                    const receiptColor = c.receiptLate ? '#e53e3e' : '#38a169';
                    receiptDisplay = `<span style="color: ${receiptColor}; font-weight: 600;">${c.daysToReceipt} day${c.daysToReceipt !== 1 ? 's' : ''}</span>`;
                } else {
                    receiptDisplay = '<span style="color:#718096">Pending</span>';
                }

                // Flow: show days with color based on target
                let flowDisplay;
                if (c.flowResultDate) {
                    const flowColor = c.flowLate ? '#e53e3e' : '#38a169';
                    flowDisplay = `<span style="color: ${flowColor}; font-weight: 600;">${c.daysToFlow} day${c.daysToFlow !== 1 ? 's' : ''}</span>`;
                } else {
                    flowDisplay = '<span style="color:#718096">Pending</span>';
                }

                return `
                    <tr>
                        <td><strong>${c.caseNumber}</strong></td>
                        <td>${c.category}</td>
                        <td>${c.pathologist}</td>
                        <td>${formatDate(c.accessionDate)}</td>
                        <td>${receiptDisplay}</td>
                        <td>${flowDisplay}</td>
                        <td style="color: ${isLate ? '#e53e3e' : '#2d3748'}; font-weight: 600;">
                            ${c.daysPending} day${c.daysPending !== 1 ? 's' : ''} ${isLate ? '<span class="late-flag">LATE</span>' : ''}
                        </td>
                        <td>${isLate ? '<span class="late-flag">Overdue</span>' : '<span class="on-time-flag">On Track</span>'}</td>
                    </tr>
                `;
            }).join('');
        }

        // ============ START ============
        init();
