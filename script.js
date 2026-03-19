if (window.log) window.log("SCRIPT.JS: Pipeline Initialized.", "info");

const initApp = () => {
    if (window.log) window.log("SCRIPT.JS: Starting initApp()...", "info");

    const toNumber = (value) => {
        const n = Number(value);
        return Number.isFinite(n) ? n : 0;
    };

    const normalizeTruckClass = (truckType) => {
        const txt = String(truckType || '').toUpperCase();
        if (txt.includes('16T') || txt.includes('16')) return '16T';
        if (txt.includes('8T') || txt.includes('8')) return '8T';
        return '4T';
    };

    const formatVehicleDisplayId = (rawVehicleId, routeUid, truckTypeHint) => {
        const raw = String(rawVehicleId || '').trim();
        if (raw && raw.toUpperCase() !== 'N/A') {
            const m = raw.match(/(?:PHASE\d+_)?(16T|8T|4T)_TRK_(\d+)(?:_(\d+))?/i);
            if (m) {
                const truckClass = m[1].toUpperCase();
                const truckIndex = Number(m[2]);
                const displayNo = Number.isFinite(truckIndex) ? truckIndex + 1 : 1;
                return `${truckClass} Truck ${String(displayNo).padStart(2, '0')}`;
            }
            return raw;
        }

        const uid = routeUid || 'route_0';
        const idx = parseInt(String(uid).split('_')[1], 10) + 1;
        const truckClass = normalizeTruckClass(truckTypeHint);
        return `${truckClass} Truck ${String(Number.isFinite(idx) ? idx : 1).padStart(2, '0')}`;
    };

    const fleetPolicy = {
        '16T': { available: 14, maxTripsPerTruck: 2 },
        '8T': { available: 28, maxTripsPerTruck: 2 },
        '4T': { available: 66, maxTripsPerTruck: 3 }
    };

    const buildRouteAnalytics = () => {
        const features = (typeof routesData !== 'undefined' && Array.isArray(routesData?.features))
            ? routesData.features
            : [];

        const byType = {
            '16T': { trips: 0, dist: 0, loadKg: 0, co2: 0, utilSum: 0, utilCount: 0, vehicles: new Set() },
            '8T': { trips: 0, dist: 0, loadKg: 0, co2: 0, utilSum: 0, utilCount: 0, vehicles: new Set() },
            '4T': { trips: 0, dist: 0, loadKg: 0, co2: 0, utilSum: 0, utilCount: 0, vehicles: new Set() }
        };

        const byZone = new Map();
        let totalDuration = 0;

        features.forEach((f) => {
            const p = f?.properties || {};
            const cls = normalizeTruckClass(p.type);
            const bucket = byType[cls];

            const distanceKm = toNumber(p.distance_km);
            const durationMin = toNumber(p.duration_min);
            const loadKg = toNumber(p.load);
            const co2Kg = toNumber(p.co2);
            const utilization = toNumber(p.utilization);
            const vehicleId = String(p.vehicle_id || '').trim();

            bucket.trips += 1;
            bucket.dist += distanceKm;
            bucket.loadKg += loadKg;
            bucket.co2 += co2Kg;
            if (utilization > 0) {
                bucket.utilSum += utilization;
                bucket.utilCount += 1;
            }
            if (vehicleId && vehicleId.toUpperCase() !== 'N/A') {
                bucket.vehicles.add(vehicleId);
            }

            totalDuration += durationMin;

            const zoneName = String(p.zone || 'Unknown Zone');
            if (!byZone.has(zoneName)) {
                byZone.set(zoneName, { name: zoneName, wasteKg: 0, co2: 0, vehicles: new Set(), trips: 0 });
            }
            const zone = byZone.get(zoneName);
            zone.wasteKg += loadKg;
            zone.co2 += co2Kg;
            zone.dist += distanceKm;
            zone.trips += 1;
            if (vehicleId && vehicleId.toUpperCase() !== 'N/A') {
                zone.vehicles.add(vehicleId);
            }
        });

        const activeByType = {
            '16T': Math.min(fleetPolicy['16T'].available, Math.ceil(byType['16T'].trips / fleetPolicy['16T'].maxTripsPerTruck) || 0),
            '8T': Math.min(fleetPolicy['8T'].available, Math.ceil(byType['8T'].trips / fleetPolicy['8T'].maxTripsPerTruck) || 0),
            '4T': Math.min(fleetPolicy['4T'].available, Math.ceil(byType['4T'].trips / fleetPolicy['4T'].maxTripsPerTruck) || 0)
        };

        const totals = {
            trips: features.length,
            dist: byType['16T'].dist + byType['8T'].dist + byType['4T'].dist,
            loadKg: byType['16T'].loadKg + byType['8T'].loadKg + byType['4T'].loadKg,
            co2: byType['16T'].co2 + byType['8T'].co2 + byType['4T'].co2,
            duration: totalDuration,
            vehicles: activeByType['16T'] + activeByType['8T'] + activeByType['4T'],
            availableFleet: fleetPolicy['16T'].available + fleetPolicy['8T'].available + fleetPolicy['4T'].available
        };

        const zoneData = Array.from(byZone.values()).map((z) => ({
            name: z.name,
            waste: z.wasteKg / 1000,
            dist: z.dist,
            wastePerKm: z.dist > 0 ? (z.wasteKg / 1000) / z.dist : 0,
            fleet: z.vehicles.size || z.trips,
            co2: z.co2
        }));

        return { features, byType, totals, zoneData, fleetPolicy };
    };

    const routeAnalytics = buildRouteAnalytics();

    const updateHeroMetricsFromRoutes = () => {
        const totalTrips = routeAnalytics.totals.trips;
        if (!totalTrips) return;

        const totalDistance = routeAnalytics.totals.dist;
        const totalDuration = routeAnalytics.totals.duration;
        const totalLoadKg = routeAnalytics.totals.loadKg;
        const totalCo2Kg = routeAnalytics.totals.co2;
        const vehicleCount = routeAnalytics.totals.vehicles || routeAnalytics.totals.availableFleet;

        const totalWasteT = totalLoadKg / 1000;
        const avgTurnaround = totalTrips ? (totalDuration / totalTrips) : 0;
        const tripsPerShift = totalTrips / vehicleCount;
        const co2Intensity = totalWasteT > 0 ? (totalCo2Kg / totalWasteT) : 0;

        const findingCards = Array.from(document.querySelectorAll('.key-findings .finding-card'));
        findingCards.forEach(card => {
            const label = card.querySelector('.finding-label')?.textContent?.trim() || '';
            const valueEl = card.querySelector('.finding-value');
            const detailEl = card.querySelector('.finding-detail');
            if (!valueEl) return;

            if (label === 'Total Distance') {
                valueEl.textContent = `${Math.round(totalDistance).toLocaleString()} km`;
                if (detailEl) detailEl.textContent = `~${(totalDistance / vehicleCount).toFixed(1)} km/vehicle avg`;
            } else if (label === 'Avg Turnaround') {
                valueEl.textContent = `${Math.round(avgTurnaround)} min`;
            } else if (label === 'Total Trips') {
                valueEl.textContent = totalTrips.toLocaleString();
            } else if (label === 'Trips/Shift') {
                valueEl.textContent = tripsPerShift.toFixed(1);
                if (detailEl) detailEl.textContent = 'Per Active Vehicle Avg';
            }
        });

        const metaSpans = Array.from(document.querySelectorAll('.meta-info span'));
        metaSpans.forEach(span => {
            const strong = span.querySelector('strong');
            const key = strong?.textContent?.trim();
            if (!key) return;

            if (key === 'Scope:') {
                const gvpCount = (typeof gvpData !== 'undefined' && Array.isArray(gvpData?.features)) ? gvpData.features.length : null;
                if (gvpCount) span.innerHTML = `<strong>Scope:</strong> ${gvpCount.toLocaleString()} GVPs`;
            } else if (key === 'Waste:') {
                span.innerHTML = `<strong>Waste:</strong> ${Math.round(totalWasteT).toLocaleString()} T/Day`;
            } else if (key === 'Fleet:') {
                span.innerHTML = `<strong>Fleet:</strong> ${vehicleCount.toLocaleString()} Active Vehicles`;
            } else if (key === 'CO₂ Intensity:') {
                span.innerHTML = `<strong>CO₂ Intensity:</strong> ${co2Intensity.toFixed(2)} kg/T`;
            }
        });

        const routeCountDisplay = document.getElementById('route-count-display');
        if (routeCountDisplay) routeCountDisplay.textContent = totalTrips.toLocaleString();
    };

    const updateOperationalVerificationFromRoutes = () => {
        const card = Array.from(document.querySelectorAll('.card')).find((el) => {
            const h3 = el.querySelector('h3');
            return h3 && h3.textContent.includes('4.1 Operational Verification');
        });
        if (!card) return;

        const tbody = card.querySelector('table.modal-table tbody');
        if (!tbody) return;

        const t16 = routeAnalytics.byType['16T'];
        const t8 = routeAnalytics.byType['8T'];
        const t4 = routeAnalytics.byType['4T'];
        const total = routeAnalytics.totals;
        const vehiclesTotal = routeAnalytics.totals.availableFleet;

        const updateRow = (metricLabel, values) => {
            const row = Array.from(tbody.querySelectorAll('tr')).find((tr) => {
                const firstCell = tr.querySelector('td');
                return firstCell && firstCell.textContent.trim().includes(metricLabel);
            });
            if (!row) return;
            const cells = row.querySelectorAll('td');
            if (cells.length < 5) return;
            cells[1].textContent = values[0];
            cells[2].textContent = values[1];
            cells[3].textContent = values[2];
            cells[4].textContent = values[3];
        };

        updateRow('Physical Trucks', [
            String(routeAnalytics.fleetPolicy['16T'].available),
            String(routeAnalytics.fleetPolicy['8T'].available),
            String(routeAnalytics.fleetPolicy['4T'].available),
            String(vehiclesTotal)
        ]);

        updateRow('Trips Generated', [
            String(t16.trips),
            String(t8.trips),
            String(t4.trips),
            String(total.trips)
        ]);

        updateRow('Avg Trips/Truck', [
            (t16.trips / Math.max(1, routeAnalytics.fleetPolicy['16T'].available)).toFixed(1),
            (t8.trips / Math.max(1, routeAnalytics.fleetPolicy['8T'].available)).toFixed(1),
            (t4.trips / Math.max(1, routeAnalytics.fleetPolicy['4T'].available)).toFixed(1),
            (total.trips / Math.max(1, vehiclesTotal)).toFixed(1)
        ]);

        updateRow('Waste Cleared (T)', [
            Math.round(t16.loadKg / 1000).toLocaleString(),
            Math.round(t8.loadKg / 1000).toLocaleString(),
            Math.round(t4.loadKg / 1000).toLocaleString(),
            Math.round(total.loadKg / 1000).toLocaleString()
        ]);

        updateRow('Distance (km)', [
            Math.round(t16.dist).toLocaleString(),
            Math.round(t8.dist).toLocaleString(),
            Math.round(t4.dist).toLocaleString(),
            Math.round(total.dist).toLocaleString()
        ]);

        updateRow('CO2 (kg)', [
            Math.round(t16.co2).toLocaleString(),
            Math.round(t8.co2).toLocaleString(),
            Math.round(t4.co2).toLocaleString(),
            Math.round(total.co2).toLocaleString()
        ]);

        const keyFinding = card.querySelector('.note');
        if (keyFinding) {
            const avg4t = (t4.trips / Math.max(1, routeAnalytics.fleetPolicy['4T'].available)).toFixed(1);
            keyFinding.innerHTML = `<strong>Key Finding:</strong> The 4T fleet now runs at <strong>${avg4t} trips/day</strong> on average under the latest optimization snapshot, maintaining full daily clearance.`;
        }
    };

    const updateNarrativeFromRoutes = () => {
        const totalTrips = routeAnalytics.totals.trips;
        if (!totalTrips) return;

        const totalDistanceKm = Math.round(routeAnalytics.totals.dist);
        const totalWasteT = Math.round(routeAnalytics.totals.loadKg / 1000);
        const gvpCount = (typeof gvpData !== 'undefined' && Array.isArray(gvpData?.features))
            ? gvpData.features.length
            : null;

        const setText = (id, value) => {
            const el = document.getElementById(id);
            if (el) el.textContent = String(value);
        };

        setText('auth-problem-waste', totalWasteT.toLocaleString());
        if (gvpCount) {
            setText('auth-problem-gvps', gvpCount.toLocaleString());
            setText('auth-compliance-gvps', gvpCount.toLocaleString());
        }
        setText('auth-compliance-distance', totalDistanceKm.toLocaleString());

        const totalCo2 = Math.max(1, routeAnalytics.totals.co2);
        const share16 = Math.round((routeAnalytics.byType['16T'].co2 / totalCo2) * 100);
        const share8 = Math.round((routeAnalytics.byType['8T'].co2 / totalCo2) * 100);
        const share4 = Math.round((routeAnalytics.byType['4T'].co2 / totalCo2) * 100);
        setText('auth-co2-16t-share', `${share16}%`);
        setText('auth-co2-8t-share', `${share8}%`);
        setText('auth-co2-4t-share', `${share4}%`);

        const zoneCount = (typeof sctpData !== 'undefined' && Array.isArray(sctpData?.features))
            ? sctpData.features.length
            : zoneData.length;
        const avgTrips4t = (routeAnalytics.byType['4T'].trips / Math.max(1, routeAnalytics.fleetPolicy['4T'].available)).toFixed(1);
        setText('auth-gantt-routes', totalTrips.toLocaleString());
        setText('auth-gantt-zones', zoneCount.toLocaleString());
        setText('auth-gantt-trucks', routeAnalytics.totals.availableFleet.toLocaleString());
        setText('auth-gantt-active-trucks', routeAnalytics.totals.vehicles.toLocaleString());
        setText('auth-conclusion-trips-per-4t', avgTrips4t);
        setText('auth-reco-trips-per-4t', avgTrips4t);
        setText('auth-reco-4t-fleet', routeAnalytics.fleetPolicy['4T'].available.toLocaleString());
        if (gvpCount) setText('auth-scalability-gvps', gvpCount.toLocaleString());
        setText('auth-scalability-zones', zoneCount.toLocaleString());

        const fleetTemplate = document.getElementById('tmpl-fleet-table');
        if (fleetTemplate) {
            const tbody = fleetTemplate.content.querySelector('tbody');
            const util16 = Math.round((routeAnalytics.byType['16T'].trips / Math.max(1, routeAnalytics.fleetPolicy['16T'].available)) * 100);
            const util8 = Math.round((routeAnalytics.byType['8T'].trips / Math.max(1, routeAnalytics.fleetPolicy['8T'].available)) * 100);
            const util4 = Math.round((routeAnalytics.byType['4T'].trips / Math.max(1, routeAnalytics.fleetPolicy['4T'].available)) * 100);

            if (tbody) {
                const updateTemplateRow = (label, trips, utilizationText) => {
                    const row = Array.from(tbody.querySelectorAll('tr')).find((tr) => {
                        const c = tr.querySelector('td');
                        return c && c.textContent.includes(label);
                    });
                    if (!row) return;
                    const cells = row.querySelectorAll('td');
                    if (cells.length < 5) return;
                    cells[3].textContent = String(trips);
                    cells[4].innerHTML = `<strong>${utilizationText}</strong>`;
                };

                updateTemplateRow('16T (Heavy)', routeAnalytics.byType['16T'].trips, `${util16}%`);
                updateTemplateRow('8T (Medium)', routeAnalytics.byType['8T'].trips, `${util8}%`);
                updateTemplateRow('4T (Small)', routeAnalytics.byType['4T'].trips, `${util4}%`);
            }

            const summary = fleetTemplate.content.querySelector('#auth-fleet-summary');
            if (summary) {
                summary.textContent = `The current optimization snapshot generates ${totalTrips.toLocaleString()} trips using the available fleet with multi-trip routing.`;
            }

            const insight = fleetTemplate.content.querySelector('#auth-fleet-insight');
            if (insight) {
                insight.innerHTML = `<strong>Key Insight:</strong> Multi-trip utilization by class is 16T: <strong>${util16}%</strong>, 8T: <strong>${util8}%</strong>, 4T: <strong>${util4}%</strong> in the latest run.`;
            }
        }

        const pipelineTemplate = document.getElementById('tmpl-pipeline-5');
        if (pipelineTemplate) {
            const geojsonLine = pipelineTemplate.content.querySelector('#auth-geojson-output');
            if (geojsonLine) {
                geojsonLine.innerHTML = `<strong>GeoJSON:</strong> ${totalTrips.toLocaleString()} route polylines with properties (vehicle_id, load, CO2)`;
            }
        }
    };

    updateHeroMetricsFromRoutes();
    updateOperationalVerificationFromRoutes();
    updateNarrativeFromRoutes();

    // --- 1. UI Utilities & Interactions ---

    // HUD Toggle Logic
    window.toggleHUD = () => {
        const hud = document.getElementById('telemetryHUD');
        const icon = document.getElementById('hudToggleIcon');
        if (hud) {
            hud.classList.toggle('minimized');
            if (icon) {
                if (hud.classList.contains('minimized')) {
                    icon.classList.replace('fa-compress-alt', 'fa-expand-alt');
                } else {
                    icon.classList.replace('fa-expand-alt', 'fa-compress-alt');
                }
            }
        }
    };

    // Back to Top Button
    const btt = document.getElementById('backToTop');
    if (btt) {
        window.addEventListener('scroll', () => {
            if (window.scrollY > 500) {
                btt.classList.add('visible');
            } else {
                btt.classList.remove('visible');
            }
        });
        btt.addEventListener('click', () => {
            const simulationAnchor = document.querySelector('#map-viz .map-controls-header')
                || document.getElementById('play-sim-btn')
                || document.getElementById('map-viz');
            if (simulationAnchor) {
                simulationAnchor.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }
        });
    }

    // Scroll Reveal Observer
    const revealObserver = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
            if (entry.isIntersecting) {
                entry.target.classList.add('active');
            }
        });
    }, { threshold: 0.1 });

    document.querySelectorAll('.section, .card, .content-block, .pipeline-step, .gantt-section, .math-box, .equation-block, .table-container').forEach(el => {
        el.classList.add('reveal');
        revealObserver.observe(el);
    });

    // Smooth Scrolling
    document.querySelectorAll('a[href^="#"]').forEach(anchor => {
        anchor.addEventListener('click', function (e) {
            const targetId = this.getAttribute('href');
            if (targetId === '#') return;
            const target = document.querySelector(targetId);
            if (target) {
                e.preventDefault();
                target.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }
        });
    });

    // --- 2. Data Visualizations (Chart.js) ---
    if (typeof Chart !== 'undefined') {
        Chart.defaults.font.family = "'Outfit', sans-serif";
        Chart.defaults.color = '#555';

        // Load Intensity Chart
        const loadChartEl = document.getElementById('loadChart');
        if (loadChartEl) {
            const util16 = routeAnalytics.byType['16T'].utilCount
                ? (routeAnalytics.byType['16T'].utilSum / routeAnalytics.byType['16T'].utilCount)
                : 0;
            const util8 = routeAnalytics.byType['8T'].utilCount
                ? (routeAnalytics.byType['8T'].utilSum / routeAnalytics.byType['8T'].utilCount)
                : 0;
            const util4 = routeAnalytics.byType['4T'].utilCount
                ? (routeAnalytics.byType['4T'].utilSum / routeAnalytics.byType['4T'].utilCount)
                : 0;

            new Chart(loadChartEl.getContext('2d'), {
                type: 'bar',
                data: {
                    labels: ['16T Heavy', '8T Medium', '4T Mini'],
                    datasets: [{
                        label: 'Capacity Usage (%)',
                        data: [util16, util8, util4],
                        backgroundColor: ['#2ecc71', '#3498db', '#e74c3c'],
                        borderRadius: 8
                    }]
                },
                options: {
                    responsive: true,
                    plugins: { legend: { display: false } },
                    scales: { y: { suggestedMax: 450 } }
                }
            });
        }

        // Emission Doughnut
        const emissionChartEl = document.getElementById('emissionChart');
        if (emissionChartEl) {
            new Chart(emissionChartEl.getContext('2d'), {
                type: 'doughnut',
                data: {
                    labels: ['16T (Optimal)', '4T (Inefficient)', '8T'],
                    datasets: [{
                        data: [
                            routeAnalytics.byType['16T'].co2,
                            routeAnalytics.byType['4T'].co2,
                            routeAnalytics.byType['8T'].co2
                        ],
                        backgroundColor: ['#2ecc71', '#e74c3c', '#3498db']
                    }]
                },
                options: { responsive: true, cutout: '70%' }
            });
        }

        // AI Convergence Graph
        const convergenceChartEl = document.getElementById('convergenceChart');
        if (convergenceChartEl) {
            const distanceSeries = routeAnalytics.features
                .map((f) => toNumber(f?.properties?.distance_km))
                .filter((v) => v > 0)
                .slice(0, 50);

            let runningBest = Infinity;
            const runningBestSeries = distanceSeries.map((v) => {
                runningBest = Math.min(runningBest, v);
                return Number(runningBest.toFixed(2));
            });

            new Chart(convergenceChartEl.getContext('2d'), {
                type: 'line',
                data: {
                    labels: Array.from({ length: runningBestSeries.length }, (_, i) => i + 1),
                    datasets: [{
                        label: 'Route Distance (running best, km)',
                        data: runningBestSeries,
                        borderColor: '#2ecc71',
                        backgroundColor: 'rgba(46, 204, 113, 0.1)',
                        fill: true,
                        tension: 0.4,
                        pointRadius: 0
                    }]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    scales: { x: { display: false }, y: { title: { display: true, text: 'Distance (km)' } } }
                }
            });
        }
    }

    // --- 3. Modal System ---
    const modalOverlay = document.getElementById('modal-overlay');
    const modalContent = document.getElementById('modal-content');
    const closeBtn = document.querySelector('.modal-close');

    const zoneData = routeAnalytics.zoneData;

    const openModal = (type) => {
        const tmpl = document.getElementById('tmpl-' + type);
        if (!tmpl || !modalOverlay || !modalContent) return;

        modalContent.innerHTML = '';
        modalContent.appendChild(tmpl.content.cloneNode(true));
        modalOverlay.classList.add('active');

        // Dynamic Table Injection
        if (type === 'methodology') {
            const tbody = modalContent.querySelector('#zone-table-body');
            if (tbody) {
                tbody.innerHTML = zoneData.map(z => `
                    <tr>
                        <td>${z.name}</td>
                        <td>${z.waste}</td>
                        <td>${z.fleet}</td>
                        <td>${z.co2}</td>
                    </tr>
                `).join('');
            }
        }
    };

    document.querySelectorAll('[data-modal]').forEach(btn => {
        btn.addEventListener('click', () => openModal(btn.getAttribute('data-modal')));
    });

    if (closeBtn) closeBtn.addEventListener('click', () => modalOverlay.classList.remove('active'));
    if (modalOverlay) modalOverlay.addEventListener('click', (e) => { if (e.target === modalOverlay) modalOverlay.classList.remove('active'); });

    // --- 4. Zonal Leaderboard ---
    const populateLeaderboard = () => {
        const tbody = document.querySelector('#zonalLeaderboard tbody');
        if (!tbody) return;

        const ranked = [...zoneData].sort((a, b) => b.wastePerKm - a.wastePerKm);
        const gradeCutA = Math.max(1, Math.ceil(ranked.length * 0.35));
        const gradeCutB = Math.max(gradeCutA + 1, Math.ceil(ranked.length * 0.75));

        tbody.innerHTML = ranked.map((z, i) => `
            <tr class="${i === 0 ? 'top-rank' : ''}">
                <td><strong>#${i + 1}</strong></td>
                <td>${z.name}</td>
                <td>${z.waste.toFixed(1)} T</td>
                <td>${z.fleet}</td>
                <td><span class="efficiency-badge grade-${i < gradeCutA ? 'a' : (i < gradeCutB ? 'b' : 'c')}">${i < gradeCutA ? 'A' : (i < gradeCutB ? 'B' : 'C')}</span></td>
            </tr>
        `).join('');
    };
    populateLeaderboard();

    // --- 5. Map & Simulation Integration ---
    const mapElement = document.getElementById('map');
    const telemetryHUD = document.getElementById('telemetryHUD');
    const mapWrapper = document.querySelector('#map-viz .map-wrapper');
    const mapControlsHeader = mapWrapper ? mapWrapper.querySelector('.map-controls-header') : null;
    if (telemetryHUD && mapWrapper) {
        if (mapControlsHeader) {
            mapWrapper.insertBefore(telemetryHUD, mapControlsHeader);
        } else if (telemetryHUD.parentElement !== mapWrapper) {
            mapWrapper.prepend(telemetryHUD);
        }
    }

    if (mapElement) {
        const osmLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            attribution: '&copy; OpenStreetMap contributors'
        });

        const map = L.map('map', {
            center: [17.385, 78.4867],
            zoom: 11,
            minZoom: 11,
            layers: [osmLayer]
        });
        window.map = map;

        const routeLayer = L.layerGroup();
        const sctpLayer = L.layerGroup();
        const gvpLayer = L.layerGroup();

        // Load Routes
        let geoJsonLayer;
        if (typeof routesData !== 'undefined') {
            routesData.features.forEach((f, i) => f.properties._uid = `route_${i}`);
            geoJsonLayer = L.geoJSON(routesData, {
                style: (f) => ({ color: f.properties.color || '#3498db', weight: 4, opacity: 0.7 }),
                onEachFeature: (f, l) => {
                    l.popupGenerator = () => {
                        // 1. Resolve Vehicle ID
                        const vId = formatVehicleDisplayId(
                            f.properties.vehicle_id,
                            f.properties._uid,
                            f.properties.type
                        );

                        // 2. Resolve Dynamic Data
                        let load = f.properties.load;
                        let util = f.properties.utilization;
                        let status = "Scheduled";
                        let isLive = false;
                        let progress = 0;

                        if (window.activeMarkers?.length) {
                            const agent = window.activeMarkers.find(a => a._uid === f.properties._uid);
                            if (agent) {
                                isLive = true;
                                status = "In Transit";
                                // Calculate Interpolated Load
                                const ratio = (agent.currentIndex + agent.progress) / agent.path.length;
                                load = Math.round(agent.total_load * ratio);
                                util = Math.round((load / agent.capacity) * 100);
                                progress = Math.round(ratio * 100);
                            }
                        }

                        // 3. Build Aesthetic Popup HTML
                        return `
                            <div class="popup-mini">
                                <div class="popup-header">
                                    <span class="v-icon">🚛</span>
                                    <span>${vId}</span>
                                    ${isLive ? '<span class="status-badge live">LIVE</span>' : '<span class="status-badge">IDLE</span>'}
                                </div>
                                <div class="popup-body">
                                    <div class="stat-row">
                                        <span class="stat-label">Load</span>
                                        <span class="stat-val">${load} kg</span>
                                    </div>
                                    <div class="stat-row">
                                        <span class="stat-label">Utilization</span>
                                        <div class="progress-bar-mini">
                                            <div class="fill" style="width: ${util}%"></div>
                                        </div>
                                        <span class="stat-val-sm">${util}%</span>
                                    </div>
                                    </div>
                                </div>
                            </div>
                        `;
                    };
                    l.bindPopup(l.popupGenerator());
                    l.on('popupopen', (e) => e.popup.setContent(l.popupGenerator()));
                }
            }).addTo(routeLayer);
            routeLayer.addTo(map);
            map.fitBounds(geoJsonLayer.getBounds());
            // Lock outward zoom to the initial fitted extent.
            map.setMinZoom(map.getZoom());
        }

        // Load SCTPs
        if (typeof sctpData !== 'undefined') {
            L.geoJSON(sctpData, {
                pointToLayer: (f, latlng) => L.circleMarker(latlng, {
                    radius: 8,
                    fillColor: '#f39c12',
                    color: '#000',
                    weight: 2,
                    fillOpacity: 0.9
                }),
                onEachFeature: (f, l) => {
                    l.bindPopup(`<strong>SCTP:</strong> ${f.properties.SCTP_Name}<br><strong>ID:</strong> ${f.properties.SCTP_ID}`);
                }
            }).addTo(sctpLayer);
            sctpLayer.addTo(map);
        }

        // Load GVPs
        if (typeof gvpData !== 'undefined') {
            L.geoJSON(gvpData, {
                pointToLayer: (f, latlng) => L.circleMarker(latlng, {
                    radius: 3,
                    fillColor: '#6c5ce7',
                    color: '#fff',
                    weight: 1,
                    fillOpacity: 0.8
                }),
                onEachFeature: (f, l) => {
                    l.bindPopup(`<strong>GVP:</strong> ${f.properties.name}<br><strong>Waste:</strong> ${f.properties.waste} Tonnes`);
                }
            }).addTo(gvpLayer);
            // GVP not added by default (too many points)
        }

        // Custom Layer Toggle Handlers (replaces L.control.layers)
        const toggleRoutes = document.getElementById('toggle-routes');
        const toggleSctp = document.getElementById('toggle-sctp');
        const toggleGvp = document.getElementById('toggle-gvp');

        if (toggleRoutes) {
            toggleRoutes.addEventListener('change', (e) => {
                if (e.target.checked) {
                    routeLayer.addTo(map);
                } else {
                    map.removeLayer(routeLayer);
                }
            });
        }

        if (toggleSctp) {
            toggleSctp.addEventListener('change', (e) => {
                if (e.target.checked) {
                    sctpLayer.addTo(map);
                } else {
                    map.removeLayer(sctpLayer);
                }
            });
        }

        if (toggleGvp) {
            toggleGvp.addEventListener('change', (e) => {
                if (e.target.checked) {
                    gvpLayer.addTo(map);
                } else {
                    map.removeLayer(gvpLayer);
                }
            });
        }

        // Opacity Helpers
        const updateLayerOpacity = (layerGroup, opacity) => {
            layerGroup.eachLayer(layer => {
                if (layer.eachLayer) {
                    layer.eachLayer(subLayer => {
                        if (subLayer.setStyle) {
                            subLayer.setStyle({ opacity: opacity, fillOpacity: opacity * 0.8 });
                        }
                    });
                }
            });
        };

        // Opacity Slider Listeners
        const opRoutes = document.getElementById('opacity-routes');
        const opGvp = document.getElementById('opacity-gvp');
        const opSctp = document.getElementById('opacity-sctp');
        const opBg = document.getElementById('opacity-bg');

        if (opRoutes) {
            opRoutes.addEventListener('input', (e) => {
                const val = parseFloat(e.target.value);
                routeLayer.eachLayer(layer => layer.eachLayer(l => l.setStyle({ opacity: val })));
            });
        }
        if (opGvp) {
            opGvp.addEventListener('input', (e) => updateLayerOpacity(gvpLayer, parseFloat(e.target.value)));
        }
        if (opSctp) {
            opSctp.addEventListener('input', (e) => updateLayerOpacity(sctpLayer, parseFloat(e.target.value)));
        }
        if (opBg) {
            opBg.addEventListener('input', (e) => osmLayer.setOpacity(parseFloat(e.target.value)));
        }

        // Color Picker Listeners
        const color16t = document.getElementById('color-16t');
        const color8t = document.getElementById('color-8t');
        const color4t = document.getElementById('color-4t');

        const updateRouteColor = (typeKey, color) => {
            routeLayer.eachLayer(layer => {
                layer.eachLayer(subLayer => {
                    if (subLayer.feature?.properties?.type?.includes(typeKey)) {
                        subLayer.setStyle({ color: color });
                    }
                });
            });
            const dot = document.getElementById(`legend-dot-${typeKey.toLowerCase()}`);
            if (dot) dot.style.backgroundColor = color;
        };

        if (color16t) color16t.addEventListener('input', (e) => updateRouteColor('16T', e.target.value));
        if (color8t) color8t.addEventListener('input', (e) => updateRouteColor('8T', e.target.value));
        if (color4t) color4t.addEventListener('input', (e) => updateRouteColor('4T', e.target.value));

        // HUD Updates
        window.updateTelemetry = (stats) => {
            // Element Access
            const elStatus = document.getElementById('hudStatusText');
            const elProgress = document.getElementById('hudProgressBar');
            const elDist = document.getElementById('hudDistance');
            const elWaste = document.getElementById('hudLiveLoad'); // Now represents collected waste
            const elFleet = document.getElementById('hudActiveTrucks');
            const elCO2 = document.getElementById('hudCO2');
            const pulse = document.querySelector('.pulse-icon');

            // Logic Updates
            if (elStatus) elStatus.innerText = stats.status.toUpperCase();
            if (elProgress) elProgress.style.width = stats.progress + "%";

            if (elDist) elDist.innerText = stats.distance.toFixed(1);
            if (elWaste) elWaste.innerText = Math.round(stats.waste).toLocaleString();
            if (elFleet) elFleet.innerText = stats.fleet || "0";
            if (elCO2) elCO2.innerText = Math.round(stats.co2).toLocaleString();

            if (pulse) pulse.style.background = stats.isComplete ? '#3498db' : '#2ecc71';
        };

        // Show meaningful baseline telemetry before simulation starts.
        window.updateTelemetry({
            status: 'ready',
            progress: 100,
            distance: routeAnalytics.totals.dist || 0,
            waste: (routeAnalytics.totals.loadKg || 0) / 1000,
            fleet: routeAnalytics.totals.vehicles || routeAnalytics.totals.availableFleet || 0,
            co2: routeAnalytics.totals.co2 || 0,
            isComplete: true
        });

        if (window.log) window.log("SCRIPT.JS: Map controls initialized.", "success");
    }

    if (window.log) window.log("Aesthetic Polish: Completed.", "success");
};

document.addEventListener('DOMContentLoaded', () => {
    try { initApp(); }
    catch (e) { console.error(e); if (window.log) window.log("Init Failed: " + e.message, "error"); }
});
