(() => {
    'use strict';

    const $ = (id) => document.getElementById(id);

    const SITE_NAMES = {
        'ultimate-guitar': 'Ultimate Guitar',
        'lacuerda': 'LaCuerda.net',
        'cifraclub': 'Cifra Club'
    };

    const STORAGE_KEYS = {
        theme: 'cifrachord.theme',
        preferSharpAt6: 'cifrachord.preferSharpAt6'
    };

    const state = {
        originalChordPro: '',
        currentChordPro: '',
        transposition: 0,
        accidentalMode: 'auto',
        title: '',
        site: '',
        theme: 'dark-neon',
        preferSharpAt6: true,
        settingsOpen: false
    };

    /* ============================================================
     * Preferencias (localStorage)
     * ============================================================ */

    function loadPrefs() {
        try {
            const theme = localStorage.getItem(STORAGE_KEYS.theme);
            if (theme) state.theme = theme;
            const prefRaw = localStorage.getItem(STORAGE_KEYS.preferSharpAt6);
            if (prefRaw !== null) state.preferSharpAt6 = prefRaw === 'true';
        } catch (_) { /* ignore */ }
    }

    function savePrefs() {
        try {
            localStorage.setItem(STORAGE_KEYS.theme, state.theme);
            localStorage.setItem(STORAGE_KEYS.preferSharpAt6, String(state.preferSharpAt6));
        } catch (_) { /* ignore */ }
    }

    function applyTheme() {
        document.documentElement.setAttribute('data-theme', state.theme);
    }

    function syncThemeRadios() {
        document.querySelectorAll('input[name="theme"]').forEach((input) => {
            input.checked = input.value === state.theme;
        });
    }

    function syncEnarmonicRadios() {
        const value = state.preferSharpAt6 ? 'sharp' : 'flat';
        document.querySelectorAll('input[name="enarmonic"]').forEach((input) => {
            input.checked = input.value === value;
        });
    }

    /* ============================================================
     * Init
     * ============================================================ */

    async function init() {
        try {
            const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
            if (!tab || !tab.id) throw new Error('No hay pestaña activa.');
            if (!tab.url) throw new Error('No se puede leer la URL de la pestaña.');

            if (!/ultimate-guitar\.com|lacuerda\.net|cifraclub\.com/.test(tab.url)) {
                setBadge('err', 'Sitio no soportado');
                throw new Error('Abre una canción en Ultimate Guitar, LaCuerda.net o Cifra Club.\nURL actual: ' + tab.url);
            }

            await ensureContentScript(tab);

            const response = await chrome.tabs.sendMessage(tab.id, { type: 'EXTRACT' });
            console.log('[CifraChord] Respuesta EXTRACT:', response);

            if (!response) throw new Error('Sin respuesta del content script.');
            if (!response.success) throw new Error('Error del content script: ' + (response.error || 'desconocido'));

            const data = response.data;
            state.title = data.title || 'Cifra';
            state.site = data.site;

            setBadge('ok', SITE_NAMES[data.site] || data.site);

            const chordPro = window.CifraChordParser.convertToChordPro(data);
            if (!chordPro || !chordPro.trim()) throw new Error('El parser devolvió ChordPro vacío.');

            state.originalChordPro = chordPro;
            state.currentChordPro = chordPro;
            state.transposition = 0;
            state.accidentalMode = 'auto';

            $('meta-title').textContent = data.title || '—';
            $('meta-artist').textContent = data.artist || '—';

            updateTranspositionDisplay();
            $('status').hidden = true;
            $('controls').hidden = false;
        } catch (err) {
            console.error('[CifraChord] Error popup:', err);
            $('status').hidden = true;
            const el = $('error');
            el.textContent = err.message || String(err);
            el.hidden = false;
        }
    }

    async function ensureContentScript(tab) {
        try {
            const pong = await chrome.tabs.sendMessage(tab.id, { type: 'PING' });
            if (pong && pong.pong) return;
        } catch (_) { /* no activo */ }

        try {
            await chrome.scripting.executeScript({
                target: { tabId: tab.id },
                files: ['scripts/parser.js', 'scripts/content.js']
            });
            await new Promise(r => setTimeout(r, 300));
            const pong = await chrome.tabs.sendMessage(tab.id, { type: 'PING' });
            if (!pong || !pong.pong) throw new Error('Content script no responde tras inyección.');
        } catch (e) {
            throw new Error(
                'No se pudo conectar con la página. Recárgala con F5 e inténtalo de nuevo.\nDetalle: ' + e.message
            );
        }
    }

    /* ============================================================
     * SPA navigation
     * ============================================================ */

    function toggleSettings(force) {
        const open = typeof force === 'boolean' ? force : !state.settingsOpen;
        state.settingsOpen = open;

        $('main-view').hidden = open;
        $('settings-view').hidden = !open;

        const btn = $('btn-settings');
        btn.classList.toggle('is-exit', open);
        const label = open ? 'Salir' : 'Ajustes';
        btn.title = label;
        btn.setAttribute('aria-label', label);
        btn.querySelector('.gear-label').textContent = label;
    }

    /* ============================================================
     * Transposition display (inline, en fila Tono)
     * ============================================================ */

    function updateTranspositionDisplay() {
        if (!state.originalChordPro) return;

        const info = window.CifraChordParser.transposeChordProWithKey(
            state.originalChordPro,
            state.transposition,
            state.accidentalMode,
            { preferSharpAt6: state.preferSharpAt6 }
        );

        state.currentChordPro = info.text;
        $('chordpro-preview').value = info.text;

        const trans = state.transposition;
        const currentKeyName = info.currentKey ? info.currentKey.name : null;
        const originalKey = info.originalKey || null;

        // Tonalidad actual (elemento único en la fila Tono)
        const display = $('transpose-display');
        if (currentKeyName) {
            display.textContent = currentKeyName;
            display.title = originalKey
                ? `Tonalidad actual · original: ${originalKey}`
                : 'Tonalidad actual';
        } else if (trans === 0) {
            display.textContent = '0';
            display.title = 'Sin tonalidad detectada';
        } else {
            display.textContent = (trans > 0 ? '+' : '−') + Math.abs(trans);
            display.title = 'Sin tonalidad detectada';
        }

        // Pill de estado
        const pill = $('key-status-pill');
        const pillText = $('key-status-text');
        if (!originalKey) {
            pill.hidden = true;
        } else {
            pill.hidden = false;
            if (trans === 0) {
                pill.classList.remove('modified');
                pillText.textContent = 'Original';
            } else {
                pill.classList.add('modified');
                pillText.textContent = formatTones(trans);
            }
        }

        // Reset: visible sólo cuando trans !== 0 (usamos clase para animar)
        const resetBtn = $('btn-reset');
        resetBtn.classList.toggle('is-collapsed', trans === 0);

        // Botón alteraciones
        const accBtn = $('btn-accidental');
        accBtn.textContent = getAccidentalLabel(state.accidentalMode);
        accBtn.title = getAccidentalTooltip(state.accidentalMode);
        accBtn.classList.toggle('active', state.accidentalMode !== 'auto');
    }

    function formatTones(semitones) {
        if (semitones === 0) return 'Original';
        const abs = Math.abs(semitones);
        const sign = semitones > 0 ? '+' : '−';
        if (abs === 1) return `${sign}½ tono`;
        if (abs === 2) return `${sign}1 tono`;
        const whole = Math.floor(abs / 2);
        const hasHalf = abs % 2 === 1;
        return `${sign}${hasHalf ? `${whole}½` : `${whole}`} tonos`;
    }

    function getAccidentalLabel(mode) {
        if (mode === 'sharp') return '♯';
        if (mode === 'flat') return '♭';
        return 'Auto';
    }

    function getAccidentalTooltip(mode) {
        if (mode === 'sharp') return 'Alteraciones: Forzar sostenidos (♯)';
        if (mode === 'flat') return 'Alteraciones: Forzar bemoles (♭)';
        return 'Alteraciones: Auto (según círculo de quintas)';
    }

    /* ============================================================
     * Transposition actions
     * ============================================================ */

    function transpose(delta) {
        let next = state.transposition + delta;
        if (next >= 12 || next <= -12) next = 0;
        state.transposition = next;
        updateTranspositionDisplay();
    }

    function resetTransposition() {
        state.transposition = 0;
        state.accidentalMode = 'auto';
        updateTranspositionDisplay();
    }

    function cycleAccidental() {
        const modes = ['auto', 'sharp', 'flat'];
        const idx = modes.indexOf(state.accidentalMode);
        state.accidentalMode = modes[(idx + 1) % 3];
        updateTranspositionDisplay();
    }

    /* ============================================================
     * Actions
     * ============================================================ */

    async function copyToClipboard() {
        try {
            await navigator.clipboard.writeText(state.currentChordPro);
            const btn = $('btn-copy');
            const label = btn.querySelector('span');
            const original = label.textContent;
            label.textContent = 'Copiado';
            btn.classList.add('success');
            setTimeout(() => {
                label.textContent = original;
                btn.classList.remove('success');
            }, 1400);
        } catch (err) {
            flashError('No se pudo copiar: ' + err.message);
        }
    }

    function downloadFile() {
        const safe = (state.title || 'cifra')
            .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
            .replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '_') || 'cifra';
        const blob = new Blob([state.currentChordPro], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${safe}.cho`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 800);
    }

    /* ============================================================
     * UI helpers
     * ============================================================ */

    function setBadge(kind, text) {
        const b = $('site-badge');
        b.textContent = text;
        b.className = 'badge ' + kind;
    }

    function flashError(msg) {
        const el = $('error');
        el.textContent = msg;
        el.hidden = false;
        setTimeout(() => { el.hidden = true; }, 3000);
    }

    let toastTimer = null;
    function showToast(msg) {
        const t = $('toast');
        t.textContent = msg;
        t.hidden = false;
        t.style.animation = 'none';
        void t.offsetWidth;
        t.style.animation = '';
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => { t.hidden = true; }, 1800);
    }

    /* ============================================================
     * Wiring
     * ============================================================ */

    document.addEventListener('DOMContentLoaded', () => {
        loadPrefs();
        applyTheme();
        syncThemeRadios();
        syncEnarmonicRadios();

        // Transposition controls
        $('btn-up').addEventListener('click', () => transpose(1));
        $('btn-down').addEventListener('click', () => transpose(-1));
        $('btn-reset').addEventListener('click', resetTransposition);
        $('btn-accidental').addEventListener('click', cycleAccidental);

        // Actions
        $('btn-copy').addEventListener('click', copyToClipboard);
        $('btn-download').addEventListener('click', downloadFile);

        // SPA
        $('btn-settings').addEventListener('click', () => toggleSettings());

        // Settings: theme
        document.querySelectorAll('input[name="theme"]').forEach((input) => {
            input.addEventListener('change', (e) => {
                if (!e.target.checked) return;
                state.theme = e.target.value;
                applyTheme();
                savePrefs();
                syncThemeRadios();
            });
        });

        // Settings: enarmonic preference
        document.querySelectorAll('input[name="enarmonic"]').forEach((input) => {
            input.addEventListener('change', (e) => {
                if (!e.target.checked) return;
                state.preferSharpAt6 = e.target.value === 'sharp';
                savePrefs();
                syncEnarmonicRadios();
                updateTranspositionDisplay();
            });
        });

        // Settings: login placeholder
        $('btn-login').addEventListener('click', () => {
            showToast('Iniciar sesión — Próximamente');
        });

        init();
    });
})();