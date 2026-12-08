(function () {
    'use strict';

    const P = window.CifraChordParser;
    if (!P) { console.error('[CifraChord] parser.js no cargado'); return; }

    console.log('[CifraChord] Content script cargado en', location.hostname);

    const SITES = {
        'ultimate-guitar.com': 'ultimate-guitar',
        'lacuerda.net': 'lacuerda',
        'cifraclub.com': 'cifraclub'
    };

    function detectSite() {
        const host = location.hostname.replace(/^www\./, '');
        for (const [domain, id] of Object.entries(SITES)) {
            if (host === domain || host.endsWith('.' + domain)) return id;
        }
        return null;
    }

    function isChordElement(node) {
        if (!node || node.nodeType !== Node.ELEMENT_NODE) return false;
        if (node.hasAttribute('data-name')) return true;
        const tag = node.tagName;
        if (tag !== 'B' && tag !== 'STRONG' && tag !== 'SPAN' && tag !== 'A') return false;
        const txt = (node.textContent || '').trim();
        if (!txt || txt.length > 12) return false;
        return P.SINGLE_CHORD_REGEX.test(txt);
    }

    // NUEVA LÓGICA SIMPLIFICADA: Extrae el texto exacto y deja que el parser alinee.
    function extractRawLinesFromBlock(root) {
        if (!root) return [];

        // Clonamos el nodo para no alterar la página web
        const clone = root.cloneNode(true);

        // 1. Reemplazar el texto de los acordes por su data-name (por si usan ♯ o ♭)
        const allElements = clone.querySelectorAll('*');
        for (const el of allElements) {
            if (isChordElement(el)) {
                const chord = el.getAttribute('data-name') || (el.textContent || '').trim();
                if (chord) {
                    el.textContent = chord;
                }
            }
        }

        // 2. Convertir los <br> en saltos de línea reales
        const brs = clone.querySelectorAll('br');
        for (const br of brs) {
            br.replaceWith('\n');
        }

        // 3. Obtener el texto puro preservando los espacios
        let text = clone.textContent || '';
        text = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').replace(/\u00a0/g, ' ');

        const lines = text.split('\n');
        return P.processRawLines(lines);
    }

    const BLOCK_SELECTORS = {
        'ultimate-guitar': [
            '[data-cy="tab-content"] pre',
            '[data-cy="tab-content"] code',
            '[data-cy="tab-content"]',
            '.js-tab-content pre',
            '.js-tab-content',
            'article > section:nth-child(2) > article > section',
            'pre'
        ],
        'lacuerda': [
            '#tabs_content pre',
            '#tabs_content',
            '.tabs_content pre',
            '.tabs_content',
            'pre'
        ],
        'cifraclub': [
            '.cifra_cnt .pre',
            '.cifra_cnt pre',
            '#cifra .pre',
            '#cifra pre',
            '.pre'
        ]
    };

    function findContentBlocks(site) {
        const selectors = BLOCK_SELECTORS[site] || [];
        for (const sel of selectors) {
            try {
                const els = document.querySelectorAll(sel);
                if (!els.length) continue;
                const good = Array.from(els).filter(el => (el.textContent || '').trim().length > 30);
                if (good.length) {
                    console.log(`[CifraChord] Selector "${sel}" → ${good.length} bloque(s)`);
                    return good;
                }
            } catch (e) { }
        }

        const candidates = Array.from(document.querySelectorAll('pre, code'));
        if (candidates.length) {
            candidates.sort((a, b) => (b.textContent || '').length - (a.textContent || '').length);
            const biggest = candidates[0];
            if ((biggest.textContent || '').length > 30) return [biggest];
        }
        return [];
    }

    function waitForContent(site, timeout = 8000) {
        return new Promise((resolve) => {
            const immediate = findContentBlocks(site);
            if (immediate.length) return resolve(immediate);

            const observer = new MutationObserver(() => {
                const found = findContentBlocks(site);
                if (found.length) {
                    observer.disconnect();
                    clearTimeout(timer);
                    resolve(found);
                }
            });
            observer.observe(document.body || document.documentElement, { childList: true, subtree: true });

            const timer = setTimeout(() => {
                observer.disconnect();
                resolve(findContentBlocks(site));
            }, timeout);
        });
    }

    function extractUGMetadata() {
        const meta = {};
        for (const sel of ['[data-cy="song-title"]', 'h1[class*="song"]', 'h1']) {
            const el = document.querySelector(sel);
            if (el && el.textContent.trim()) { meta.title = el.textContent.trim(); break; }
        }
        for (const sel of ['[data-cy="artist-name"]', '[data-cy="song-artist"]', 'a[href*="/artist/"]']) {
            const el = document.querySelector(sel);
            if (el && el.textContent.trim()) { meta.artist = el.textContent.trim(); break; }
        }
        if (!meta.title || !meta.artist) {
            const m = (document.title || '').match(/^(.+?)\s*[-–]\s*(.+?)(?:\s*\((?:Chords|Tab|Cifra|Letra).*?\))?(?:\s*@.*)?$/i);
            if (m) {
                if (!meta.artist) meta.artist = m[1].trim();
                if (!meta.title) meta.title = m[2].trim();
            }
        }
        const infoEl = document.querySelector('[data-cy="tab-info"], .js-tab-info, [class*="tabInfo"]');
        const infoText = infoEl ? infoEl.innerText : '';
        const keyM = infoText.match(/(?:key|tono|tonalidad)\s*[:.]?\s*([A-G][#b]?m?)/i);
        const tempoM = infoText.match(/(?:tempo|bpm)\s*[:.]?\s*(\d{2,3})/i);
        const timeM = infoText.match(/(?:time|compás|compas)\s*[:.]?\s*(\d+\s*\/\s*\d+)/i);
        if (keyM) meta.key = keyM[1];
        if (tempoM) meta.tempo = tempoM[1];
        if (timeM) meta.time = timeM[1].replace(/\s+/g, '');
        return meta;
    }

    function extractGenericMetadata() {
        const meta = {};
        const h1 = document.querySelector('h1');
        if (h1 && h1.textContent.trim()) meta.title = h1.textContent.trim();
        const artistLink = document.querySelector('a[href*="/artista"], a[href*="/artist/"]');
        if (artistLink) meta.artist = artistLink.textContent.trim();
        if (!meta.title || !meta.artist) {
            const parts = (document.title || '').split(/\s*[-–|]\s*/);
            if (!meta.artist && parts.length >= 2) meta.artist = parts[0].trim();
            if (!meta.title && parts.length >= 2) meta.title = parts[1].trim();
        }
        return meta;
    }

    async function extract() {
        const site = detectSite();
        if (!site) throw new Error('Sitio no soportado.');

        let metadata = site === 'ultimate-guitar' ? extractUGMetadata() : extractGenericMetadata();

        const blocks = await waitForContent(site, 8000);
        if (!blocks.length) throw new Error('No se encontró el bloque de cifrado.');

        const allLines = [];
        for (const block of blocks) {
            const lines = extractRawLinesFromBlock(block);
            allLines.push(...lines);
        }

        return {
            site,
            title: metadata.title || 'Sin título',
            artist: metadata.artist || '',
            key: metadata.key || '',
            tempo: metadata.tempo || '',
            time: metadata.time || '',
            lines: allLines
        };
    }

    chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
        if (!msg) return false;
        if (msg.type === 'PING') { sendResponse({ pong: true, site: detectSite() }); return true; }
        if (msg.type === 'EXTRACT') {
            extract()
                .then(data => sendResponse({ success: true, data }))
                .catch(err => sendResponse({ success: false, error: err.message || String(err) }));
            return true;
        }
        return false;
    });
})();