// --- Configuration & Constants ---
const AMBIENT_TEMP = 25.0;
const HEATING_RATE = 4.0; // °C per second at 100% MV (Increased for better response)
const COOLING_COEFF = 0.005; // Heat loss factor (Reduced to allow higher temperatures)
const TICK_RATE = 100; // ms
const MAX_DATA_POINTS = 300; // For graph

// --- System State ---
let state = {
    pv: AMBIENT_TEMP,
    sv: 100.0,
    mv: 0.0,

    // Control Parameters (PID)
    p: 8.0,
    i: 233,
    d: 40,

    // ON/OFF Parameters
    hys: 2.0,

    // Autotuning state
    atActive: false,
    atStartTime: 0,
    atVal: 'off',

    // Controller Settings
    mode: 'PID',
    status: 'RUN',
    orev: 'OR-R',

    // UI State
    currentLevel: 'OPERATION',
    menuIndex: 0,
    isMenuMode: false,

    // PID Internals
    integralSum: 0,
    lastError: 0
};

// --- Menu Structure ---
const ADJUST_MENU = [
    { key: 'AT', label: 'at', value: () => state.atVal },
    { key: 'P', label: 'p', value: () => state.p.toFixed(1) },
    { key: 'I', label: 'i', value: () => state.i.toFixed(0) },
    { key: 'D', label: 'd', value: () => state.d.toFixed(0) }
];

const INITIAL_MENU = [
    { key: 'IN-T', label: 'in-t', value: () => '5' },
    { key: 'CNTL', label: 'cntl', value: () => state.mode.toLowerCase() },
    { key: 'OREV', label: 'orev', value: () => state.orev.toLowerCase() },
    { key: 'HYS', label: 'hys', value: () => state.hys.toFixed(1) }
];

// --- UI Elements ---
const pvDisplay = document.getElementById('pv-display');
const svDisplay = document.getElementById('sv-display');
const valP = document.getElementById('val-p');
const valI = document.getElementById('val-i');
const valD = document.getElementById('val-d');
const valMV = document.getElementById('val-mv');
const valMode = document.getElementById('val-mode');
const valStatus = document.getElementById('val-status');

const indOut1 = document.getElementById('ind-out1');
const indTune = document.getElementById('ind-tune');

// --- Initialization ---
let chart;
function initChart() {
    const ctx = document.getElementById('liveChart').getContext('2d');
    chart = new Chart(ctx, {
        type: 'line',
        data: {
            labels: Array(MAX_DATA_POINTS).fill(''),
            datasets: [
                {
                    label: 'PV (°C)',
                    data: [],
                    borderColor: '#ffffff',
                    borderWidth: 2,
                    pointRadius: 0,
                    tension: 0.4
                },
                {
                    label: 'SV (°C)',
                    data: [],
                    borderColor: '#00ff9d',
                    borderWidth: 1,
                    borderDash: [5, 5],
                    pointRadius: 0
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: {
                y: {
                    grid: { color: 'rgba(255,255,255,0.1)' },
                    ticks: { color: '#8e8e93' }
                },
                x: { display: false }
            },
            plugins: {
                legend: { display: false }
            },
            animation: false
        }
    });
}

// --- Simulation Logic ---
function runSimulation() {
    const dt = TICK_RATE / 1000;
    const error = state.sv - state.pv;

    if (state.status === 'RUN') {
        if (state.atActive) {
            runAutotuneLogic(error);
        } else if (state.mode === 'PID') {
            // Standard PID logic (Parallel form)
            const Pb = state.p; // Proportional Band
            const Kp = Pb > 0 ? 100.0 / Pb : 100.0;

            // Integral: (1/Ti) * sum(e*dt)
            if (state.i > 0) {
                state.integralSum += error * dt;
                // Anti-windup scaled to MV limits
                const maxInt = 100 / (Kp * (1 / state.i));
                state.integralSum = Math.max(-maxInt, Math.min(maxInt, state.integralSum));
            } else {
                state.integralSum = 0;
            }

            const iTerm = state.i > 0 ? (1.0 / state.i) * state.integralSum : 0;
            const derivative = (error - state.lastError) / dt;
            const dTerm = state.d * derivative;

            state.mv = Kp * (error + iTerm + dTerm);
            state.lastError = error;
        } else { // ON/OFF Logic
            if (error > state.hys / 2) state.mv = 100.0;
            else if (error < -state.hys / 2) state.mv = 0.0;
        }
    } else {
        state.mv = 0;
    }

    state.mv = Math.max(0, Math.min(100, state.mv));

    const heating = (state.mv / 100.0) * HEATING_RATE;
    const cooling = (state.pv - AMBIENT_TEMP) * COOLING_COEFF;
    const noise = (Math.random() - 0.5) * 0.02;
    state.pv += (heating - cooling) * dt + noise;

    if (state.mv > 0) indOut1.classList.add('active');
    else indOut1.classList.remove('active');

    updateUI();
}

function runAutotuneLogic(error) {
    // Relay oscillation
    if (error > 0) state.mv = 100.0;
    else state.mv = 0.0;

    // Simulate tuning period
    if (Date.now() - state.atStartTime > 12000) {
        // "Find" optimal constants
        state.p = 5.4;
        state.i = 45;
        state.d = 12;
        state.atActive = false;
        state.atVal = 'off';
        indTune.classList.remove('active');
        indTune.style.opacity = '1';
    } else {
        indTune.classList.add('active');
        indTune.style.opacity = Math.floor(Date.now() / 500) % 2 === 0 ? '1' : '0.2';
    }
}

function updateUI() {
    if (!state.isMenuMode) {
        pvDisplay.textContent = state.pv.toFixed(1);
        svDisplay.textContent = state.sv.toFixed(1);
    } else {
        let menu = state.currentLevel === 'ADJUSTMENT' ? ADJUST_MENU : INITIAL_MENU;
        let item = menu[state.menuIndex];
        pvDisplay.textContent = item.label.toUpperCase();
        svDisplay.textContent = item.value();
    }

    valP.textContent = state.p.toFixed(1) + ' °C';
    valI.textContent = state.i + ' s';
    valD.textContent = state.d + ' s';
    valMV.textContent = state.mv.toFixed(1) + ' %';
    valMode.textContent = state.mode;
    valStatus.textContent = state.status;

    chart.data.datasets[0].data.push(state.pv);
    chart.data.datasets[1].data.push(state.sv);
    if (chart.data.datasets[0].data.length > MAX_DATA_POINTS) {
        chart.data.datasets[0].data.shift();
        chart.data.datasets[1].data.shift();
    }
    chart.update('none');
}

// --- Interaction ---
document.getElementById('btn-up').addEventListener('click', () => {
    if (!state.isMenuMode) state.sv += 1.0;
    else modifyParameter(1);
});

document.getElementById('btn-down').addEventListener('click', () => {
    if (!state.isMenuMode) state.sv -= 1.0;
    else modifyParameter(-1);
});

function modifyParameter(dir) {
    let menu = state.currentLevel === 'ADJUSTMENT' ? ADJUST_MENU : INITIAL_MENU;
    let item = menu[state.menuIndex];

    if (!item) return;

    if (item.key === 'AT') {
        if (dir > 0) { // UP arrow clicked
            if (!state.atActive) {
                state.atActive = true;
                state.atVal = 'at-2';
                state.atStartTime = Date.now();
                indTune.classList.add('active');
            }
        } else { // DOWN arrow clicked
            state.atActive = false;
            state.atVal = 'off';
            indTune.classList.remove('active');
            indTune.style.opacity = '1';
        }
    } else if (item.key === 'P') {
        state.p = Math.max(0.1, state.p + dir * 0.1);
    } else if (item.key === 'I') {
        state.i = Math.max(0, state.i + dir * 1.0);
    } else if (item.key === 'D') {
        state.d = Math.max(0, state.d + dir * 1.0);
    } else if (item.key === 'HYS') {
        state.hys = Math.max(0.1, state.hys + dir * 0.1);
    } else if (item.key === 'CNTL') {
        state.mode = state.mode === 'PID' ? 'ONOF' : 'PID';
    } else if (item.key === 'OREV') {
        state.orev = state.orev === 'OR-R' ? 'OR-D' : 'OR-R';
    }

    updateUI(); // Force immediate refresh
}

document.getElementById('btn-mode').addEventListener('click', () => {
    if (state.isMenuMode) {
        let menu = state.currentLevel === 'ADJUSTMENT' ? ADJUST_MENU : INITIAL_MENU;
        state.menuIndex = (state.menuIndex + 1) % menu.length;
    }
});

let levelBtnTimer;
document.getElementById('btn-level').addEventListener('mousedown', () => {
    levelBtnTimer = setTimeout(() => {
        state.isMenuMode = true;
        state.currentLevel = 'INITIAL';
        state.menuIndex = 0;
        levelBtnTimer = null;
    }, 3000);
});

document.getElementById('btn-level').addEventListener('mouseup', () => {
    if (levelBtnTimer) {
        clearTimeout(levelBtnTimer);
        if (state.isMenuMode) state.isMenuMode = false;
        else {
            state.isMenuMode = true;
            state.currentLevel = 'ADJUSTMENT';
            state.menuIndex = 0;
        }
    }
});

initChart();
setInterval(runSimulation, TICK_RATE);
