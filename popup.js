(() => {
    'use strict';

    const $ = (id) => document.getElementById(id);

    const SITE_NAMES = {
        'ultimate-guitar': 'Ultimate Guitar',
        'lacuerda': 'LaCuerda.net',
        'cifraclub': 'Cifra Club'
    };

    const state = {
        originalChordPro: '',
        currentChordPro: '',
        transposition: 0,
        accidentalMode: 'auto', // 'auto' | 'sharp' | 'flat'
        title: '',
        site: ''
    };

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
            if (pong && pong.pong) {
                console.log('[CifraChord] Content script ya activo');
                return;
            }
        } catch (_) { /* no activo */ }

        console.log('[CifraChord] Inyectando content script…');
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
     * Transposition display
     * ============================================================ */

    function updateTranspositionDisplay() {
        const info = window.CifraChordParser.transposeChordProWithKey(
            state.originalChordPro,
            state.transposition,
            state.accidentalMode
        );

        state.currentChordPro = info.text;
        $('chordpro-preview').value = info.text;

        const trans = state.transposition;
        const currentKeyName = info.currentKey ? info.currentKey.name : null;

        // Central display: ONLY the resulting key (fallback: step count)
        const display = $('transpose-display');
        if (currentKeyName) {
            display.textContent = currentKeyName;
        } else if (trans === 0) {
            display.textContent = '0';
        } else {
            display.textContent = (trans > 0 ? '+' : '−') + Math.abs(trans);
        }

        // Metadata base key (original, not transposed)
        const originalKey = info.originalKey || null;
        $('meta-key').textContent = originalKey || '—';

        // Status pill (Original / +N tonos)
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

        // Accidental toggle
        const accBtn = $('btn-accidental');
        accBtn.textContent = getAccidentalLabel(state.accidentalMode);
        accBtn.title = getAccidentalTooltip(state.accidentalMode);
        accBtn.classList.toggle('active', state.accidentalMode !== 'auto');
    }

    /**
     * Convierte semitonos a "tonos musicales" con signo y pluralización correcta.
     *   1  -> "+½ tono"        -1  -> "−½ tono"
     *   2  -> "+1 tono"        -2  -> "−1 tono"
     *   3  -> "+1½ tonos"      -3  -> "−1½ tonos"
     *   4  -> "+2 tonos"       -4  -> "−2 tonos"
     *   11 -> "+5½ tonos"      -11 -> "−5½ tonos"
     */
    function formatTones(semitones) {
        if (semitones === 0) return 'Original';
        const abs = Math.abs(semitones);
        const sign = semitones > 0 ? '+' : '−';

        let toneStr;
        if (abs === 1) {
            toneStr = '½ tono';
        } else if (abs === 2) {
            toneStr = '1 tono';
        } else {
            const whole = Math.floor(abs / 2);
            const hasHalf = abs % 2 === 1;
            const num = hasHalf ? `${whole}½` : `${whole}`;
            toneStr = `${num} tonos`;
        }
        return `${sign}${toneStr}`;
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
     * Transposition actions (cyclic, mode-preserving)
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
            const orig = btn.textContent;
            btn.textContent = '✓ Copiado';
            btn.classList.add('success');
            setTimeout(() => {
                btn.textContent = orig;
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
        // Reinicia la animación de entrada en toasts consecutivos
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
        // Transposition
        $('btn-up').addEventListener('click', () => transpose(1));
        $('btn-down').addEventListener('click', () => transpose(-1));
        $('btn-reset').addEventListener('click', resetTransposition);
        $('btn-accidental').addEventListener('click', cycleAccidental);

        // Actions
        $('btn-copy').addEventListener('click', copyToClipboard);
        $('btn-download').addEventListener('click', downloadFile);

        // Header / subbar (futuros accesos)
        $('btn-settings').addEventListener('click', () => {
            showToast('⚙️ Ajustes — Próximamente');
        });
        $('btn-login').addEventListener('click', () => {
            showToast('👤 Iniciar sesión — Próximamente');
        });

        init();
    });
})();