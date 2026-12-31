// Impact dialog, achievements, toasts and optional camera controls.

function showToast(message, type = 'info', duration = 4000) {
    let container = document.getElementById('toast-container');
    if (!container) {
        container = document.createElement('div');
        container.id = 'toast-container';
        container.className = 'fixed top-4 right-4 z-50 space-y-2';
        document.body.appendChild(container);
    }
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.setAttribute('role', 'status');
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(() => toast.classList.add('show'), 100);
    setTimeout(() => {
        toast.classList.remove('show');
        setTimeout(() => toast.remove(), 300);
    }, duration);
}

const ACHIEVEMENTS = [
    { title: 'achievementFirst', icon: 'fa-baby', earned: stats => stats.items >= 1 },
    { title: 'achievementStarted', icon: 'fa-award', earned: stats => stats.items >= 10 },
    { title: 'achievementWarrior', icon: 'fa-trophy', earned: stats => stats.items >= 100 },
    { title: 'achievementStreak', icon: 'fa-crown', earned: stats => stats.streak >= 7 }
];

function impactSummaryHTML(stats) {
    const rate = window.Impact.accuracy(stats);
    const cards = [
        [stats.items, tr('impactItems'), 'fa-camera text-blue-500'],
        [`${stats.co2Kg.toFixed(2)} kg`, tr('impactCo2'), 'fa-leaf text-green-500'],
        [stats.streak, tr('impactStreak'), 'fa-fire text-orange-500'],
        [rate === null ? '–' : `${rate}%`, tr('impactCorrect'), 'fa-bullseye text-purple-500']
    ];
    return cards.map(([value, label, icon]) => `
        <div class="stats-card flex items-center justify-between">
            <div>
                <div class="text-2xl font-bold gradient-text">${value}</div>
                <div class="text-sm text-gray-600">${label}</div>
            </div>
            <i class="fas ${icon} text-3xl" aria-hidden="true"></i>
        </div>`).join('') + `
        <h3 class="font-semibold mt-6 mb-3">${tr('achievements')}</h3>
        <div class="grid grid-cols-2 gap-2">
            ${ACHIEVEMENTS.map(a => `
                <div class="p-2 rounded-lg text-center ${a.earned(stats) ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-400'}">
                    <i class="fas ${a.icon} text-lg mb-1" aria-hidden="true"></i>
                    <div class="text-xs font-medium">${tr(a.title)}</div>
                </div>`).join('')}
        </div>`;
}

function addImpactDialog() {
    const fab = document.createElement('div');
    fab.id = 'fab-container';
    fab.className = 'fixed bottom-20 right-4 z-40 flex flex-col gap-3';
    fab.innerHTML = `
        <button id="stats-fab" aria-label="Your impact" title="Your impact" data-i18n-aria="impactTitle" data-i18n-title="impactTitle" class="w-14 h-14 rounded-full flex items-center justify-center text-white bg-green-600 hover:bg-green-700 shadow-lg">
            <i class="fas fa-chart-bar" aria-hidden="true"></i>
        </button>`;

    const modal = document.createElement('div');
    modal.id = 'stats-modal';
    modal.className = 'fixed inset-0 bg-black bg-opacity-50 hidden items-center justify-center z-50 p-4';
    modal.innerHTML = `
        <div class="bg-white p-6 rounded-2xl max-w-md w-full max-h-[90vh] overflow-y-auto" role="dialog" aria-modal="true" aria-labelledby="stats-title">
            <div class="flex justify-between items-center mb-6">
                <h2 id="stats-title" class="gradient-text text-2xl font-bold" data-i18n="impactTitle">Your Impact</h2>
                <button id="close-stats" data-dialog-close aria-label="Close" data-i18n-aria="close" class="w-11 h-11 flex items-center justify-center rounded-full text-gray-500 hover:text-gray-700">
                    <i class="fas fa-times text-xl" aria-hidden="true"></i>
                </button>
            </div>
            <div class="space-y-4" id="stats-content"></div>
        </div>`;
    document.body.append(fab, modal);

    document.getElementById('stats-fab').addEventListener('click', () => {
        document.getElementById('stats-content').innerHTML = impactSummaryHTML(window.Impact.load());
        window.Dialogs.open(modal);
    });
}

// Buttons appear only while the camera runs and only where the device supports them.
function addCameraControls() {
    const video = document.getElementById('camera');
    if (!video) return;

    const controls = document.createElement('div');
    controls.id = 'camera-controls';
    controls.className = 'absolute top-2 right-2 flex gap-2 z-10';
    const button = (id, icon, key) => {
        const el = document.createElement('button');
        el.id = id;
        el.className = 'w-10 h-10 bg-black bg-opacity-50 text-white rounded-full flex items-center justify-center hidden';
        el.dataset.i18nAria = key;
        el.setAttribute('aria-label', tr(key));
        el.innerHTML = `<i class="fas ${icon}" aria-hidden="true"></i>`;
        controls.appendChild(el);
        return el;
    };
    const flash = button('flash-toggle', 'fa-bolt', 'flashLabel');
    const flip = button('camera-flip', 'fa-sync-alt', 'flipLabel');
    const zoom = button('zoom-toggle', 'fa-search-plus', 'zoomLabel');
    video.parentElement.appendChild(controls);

    let facingMode = 'environment';
    const track = () => video.srcObject?.getVideoTracks()[0];

    video.addEventListener('playing', () => {
        const capabilities = track()?.getCapabilities?.() || {};
        flash.classList.toggle('hidden', !capabilities.torch);
        zoom.classList.toggle('hidden', !capabilities.zoom);
        flip.classList.remove('hidden');
    });

    flash.addEventListener('click', () => {
        const current = track();
        if (!current) return;
        current.applyConstraints({ advanced: [{ torch: !current.getSettings().torch }] })
            .then(() => flash.classList.toggle('text-yellow-400'))
            .catch(error => console.warn('Torch unavailable:', error.message));
    });

    zoom.addEventListener('click', () => {
        const current = track();
        if (!current) return;
        const next = (current.getSettings().zoom || 1) > 1 ? 1 : Math.min(current.getCapabilities().zoom.max, 2);
        current.applyConstraints({ advanced: [{ zoom: next }] })
            .catch(error => console.warn('Zoom unavailable:', error.message));
    });

    flip.addEventListener('click', async () => {
        const next = facingMode === 'environment' ? 'user' : 'environment';
        video.srcObject?.getTracks().forEach(t => t.stop());
        try {
            video.srcObject = await navigator.mediaDevices.getUserMedia({ video: { facingMode: next } });
            facingMode = next;
        } catch (error) {
            console.error('Error flipping camera:', error);
            showToast(tr('flipFailed'), 'error');
            video.srcObject = await navigator.mediaDevices.getUserMedia({ video: { facingMode } });
        }
        await video.play();
    });
}

document.addEventListener('DOMContentLoaded', () => {
    addImpactDialog();
    addCameraControls();
    document.getElementById('privacy-link')?.addEventListener('click', () => {
        showToast(tr('privacyNotice'), 'info', 9000);
    });
});
