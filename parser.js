(function () {
    'use strict';

    const CHORD_REGEX = /[A-G][#b]?(?:maj|min|dim|aug|sus|add|m|M|°|ø|no)?[0-9]*(?:(?:sus|add|maj|min|dim|aug|no)?[0-9]+)?(?:\/[A-G][#b]?)?/g;
    const SINGLE_CHORD_REGEX = /^[A-G][#b]?(?:maj|min|dim|aug|sus|add|m|M|°|ø|no)?[0-9]*(?:(?:sus|add|maj|min|dim|aug|no)?[0-9]+)?(?:\/[A-G][#b]?)?$/;

    // Diccionario para estandarizar las secciones al español
    const SECTION_TRANSLATIONS = {
        'first part': 'Verso 1',
        'second part': 'Verso 2',
        'third part': 'Verso 3',
        'part 1': 'Verso 1',
        'part 2': 'Verso 2',
        'chorus': 'Coro',
        'bridge': 'Puente',
        'intro': 'Intro',
        'outro': 'Outro',
        'instrumental': 'Instrumental',
        'solo': 'Solo',
        'pre-chorus': 'Pre Coro',
        'pre chorus': 'Pre Coro',
        'precoro': 'Pre Coro'
    };

    // Añadimos 'first part', 'second part' para que detecte los encabezados de Cifra Club
    const SECTION_RE = /^(intro|introducci[oó]n|estrofa|verso|verse|coro|chorus|estribillo|pre[\s-]?coro|pre[\s-]?chorus|puente|bridge|instrumental|solo|interludio|interlude|outro|final|ending|tag|cierre|reintro|riff|puente instrumental|first part|second part|third part|part\s*\d+)(\s*\d+)?$/i;

    const SHARPS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
    const FLATS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

    function isChordLine(line) {
        // Limpieza extra de caracteres invisibles por si acaso
        const trimmed = String(line || '').replace(/[\u200B-\u200D\uFEFF]/g, '').trim();
        if (!trimmed) return false;
        const stripped = trimmed.replace(CHORD_REGEX, '');
        return /^[\s|\-/:.,()\[\]]*$/.test(stripped) && CHORD_REGEX.test(trimmed);
    }

    function isSectionHeader(line) {
        const cleaned = String(line || '').trim().replace(/^\[|\]$/g, '').replace(/:$/, '').trim();
        return SECTION_RE.test(cleaned);
    }

    function normalizeSectionName(name) {
        const cleaned = String(name || '').trim().replace(/^\[|\]$/g, '').replace(/:$/, '').trim();
        const lower = cleaned.toLowerCase();
        // Si está en el diccionario, devolvemos la traducción en español
        if (SECTION_TRANSLATIONS[lower]) {
            return SECTION_TRANSLATIONS[lower];
        }
        return cleaned;
    }

    function extractChordsWithPositions(text) {
        const chords = [];
        let m;
        CHORD_REGEX.lastIndex = 0;
        while ((m = CHORD_REGEX.exec(text)) !== null) {
            chords.push({ name: m[0], pos: m.index });
        }
        return chords;
    }

    function insertChords(text, chords) {
        if (!chords || chords.length === 0) return text;
        if (!text) return chords.map(c => `[${c.name}]`).join('');

        const sorted = [...chords].sort((a, b) => a.pos - b.pos);
        let out = '';
        let cursor = 0;

        for (const c of sorted) {
            let pos = c.pos;
            if (pos > text.length) {
                text = text + ' '.repeat(pos - text.length);
            }

            if (pos < cursor) {
                out += `[${c.name}]`;
                continue;
            }
            out += text.slice(cursor, pos) + `[${c.name}]`;
            cursor = pos;
        }
        out += text.slice(cursor);
        return out;
    }

    function formatInstrumental(chords) {
        let out = '[|]';
        for (const c of chords) out += `[${c.name}][|]`;
        return out;
    }

    function processRawLines(rawLines) {
        const out = [];
        let pendingChords = null;

        for (const raw of rawLines) {
            const line = String(raw || '');

            if (!line.trim()) {
                if (pendingChords) {
                    out.push({ text: '', chords: pendingChords });
                    pendingChords = null;
                }
                out.push({ text: '' });
                continue;
            }

            if (isSectionHeader(line)) {
                if (pendingChords) {
                    out.push({ text: '', chords: pendingChords });
                    pendingChords = null;
                }
                out.push(line);
                continue;
            }

            if (isChordLine(line)) {
                if (pendingChords) {
                    out.push({ text: '', chords: pendingChords });
                }
                pendingChords = extractChordsWithPositions(line);
                continue;
            }

            if (pendingChords) {
                out.push({ text: line, chords: pendingChords });
                pendingChords = null;
            } else {
                out.push({ text: line });
            }
        }

        if (pendingChords) {
            out.push({ text: '', chords: pendingChords });
        }

        return out;
    }

    function convertToChordPro(raw) {
        const out = [];
        if (raw.title) out.push(`{title: ${raw.title}}`);
        if (raw.artist) out.push(`{author: ${raw.artist}}`);
        if (raw.key) out.push(`{key: ${raw.key}}`);
        if (raw.tempo) out.push(`{tempo: ${raw.tempo}}`);
        if (raw.time) out.push(`{time: ${raw.time}}`);

        if (out.length) out.push('');

        const lines = raw.lines || [];
        let pendingBlanks = 0;
        let firstSection = true;
        let hasContent = false;

        const setTrailingBlanks = (n) => {
            while (out.length && out[out.length - 1] === '') out.pop();
            for (let i = 0; i < n; i++) out.push('');
        };

        for (const rawLine of lines) {
            let text, chords;
            if (typeof rawLine === 'string') {
                text = rawLine;
                chords = null;
            } else {
                text = rawLine.text || '';
                chords = rawLine.chords || null;
            }

            if (isSectionHeader(text) && (!chords || chords.length === 0)) {
                if (firstSection) {
                    setTrailingBlanks(out.length ? 1 : 0);
                    firstSection = false;
                } else {
                    setTrailingBlanks(2);
                }
                out.push(`{comment: ${normalizeSectionName(text)}}`);
                pendingBlanks = 0;
                continue;
            }

            if (!text.trim() && (!chords || chords.length === 0)) {
                pendingBlanks++;
                continue;
            }

            if (hasContent && pendingBlanks > 0) {
                if (out.length && out[out.length - 1] !== '') out.push('');
            }
            pendingBlanks = 0;

            if (!chords || chords.length === 0) {
                out.push(text);
            } else if (!text.trim()) {
                out.push(formatInstrumental(chords));
            } else {
                out.push(insertChords(text, chords));
            }
            hasContent = true;
        }

        return out.join('\n')
            .replace(/\{(?:start_of_\w+|end_of_\w+|soc|eoc|sov|eov)\}\n?/g, '')
            .replace(/\n{3,}/g, '\n\n')
            .trim() + '\n';
    }

    function transposeSingleNote(note, semitones) {
        const m = note.match(/^([A-G][#b]?)(.*)$/);
        if (!m) return note;
        const [, root, suffix] = m;
        let idx = SHARPS.indexOf(root);
        if (idx === -1) idx = FLATS.indexOf(root);
        if (idx === -1) return note;
        let newIdx = (idx + semitones) % 12;
        if (newIdx < 0) newIdx += 12;
        const useFlats = /b/.test(root);
        return (useFlats ? FLATS[newIdx] : SHARPS[newIdx]) + suffix;
    }

    function transposeChord(chord, semitones) {
        if (!chord || semitones === 0) return chord;
        const parts = String(chord).split('/');
        const root = transposeSingleNote(parts[0], semitones);
        if (parts.length > 1) return root + '/' + transposeSingleNote(parts[1], semitones);
        return root;
    }

    function transposeChordPro(chordProText, semitones) {
        if (!semitones) return chordProText;
        return chordProText.replace(/\[([^\]]+)\]/g, (_m, chord) => `[${transposeChord(chord, semitones)}]`);
    }

    window.CifraChordParser = {
        convertToChordPro,
        processRawLines,
        transposeChord,
        transposeChordPro,
        isChordLine,
        isSectionHeader,
        normalizeSectionName,
        extractChordsWithPositions,
        SINGLE_CHORD_REGEX,
        CHORD_REGEX
    };
})();