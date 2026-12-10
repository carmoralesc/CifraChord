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

    function updateTranspositionDisplay() {
        const info = window.CifraChordParser.transposeChordProWithKey(
            state.originalChordPro,
            state.transposition,
            state.accidentalMode
        );

        state.currentChordPro = info.text;
        $('chordpro-preview').value = info.text;

        // Key / transposition display
        const display = $('transpose-display');
        const trans = state.transposition;
        const keyName = info.currentKey ? info.currentKey.name : null;

        if (keyName) {
            if (trans === 0) {
                display.textContent = `${keyName} (Orig)`;
            } else {
                display.textContent = `${keyName} (${trans > 0 ? '+' : ''}${trans})`;
            }
        } else {
            if (trans === 0) display.textContent = '0';
            else display.textContent = (trans > 0 ? '+' : '') + trans;
        }

        // Accidental toggle button
        const btn = $('btn-accidental');
        btn.textContent = getAccidentalLabel(state.accidentalMode);
        btn.title = getAccidentalTooltip(state.accidentalMode);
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

    async function copyToClipboard() {
        try {
            await navigator.clipboard.writeText(state.currentChordPro);
            const btn = $('btn-copy');
            const orig = btn.textContent;
            btn.textContent = '✓ Copiado';
            btn.classList.add('success');
            setTimeout(() => { btn.textContent = orig; btn.classList.remove('success'); }, 1400);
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

    document.addEventListener('DOMContentLoaded', () => {
        $('btn-up').addEventListener('click', () => transpose(1));
        $('btn-down').addEventListener('click', () => transpose(-1));
        $('btn-reset').addEventListener('click', resetTransposition);
        $('btn-accidental').addEventListener('click', cycleAccidental);
        $('btn-copy').addEventListener('click', copyToClipboard);
        $('btn-download').addEventListener('click', downloadFile);
        init();
    });
})();