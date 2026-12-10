(function () {
  'use strict';

  const CHORD_REGEX = /[A-G][#b]?(?:maj|min|dim|aug|sus|add|m|M|°|ø|no)?[0-9]*(?:(?:sus|add|maj|min|dim|aug|no)?[0-9]+)?(?:\/[A-G][#b]?)?/g;
  const SINGLE_CHORD_REGEX = /^[A-G][#b]?(?:maj|min|dim|aug|sus|add|m|M|°|ø|no)?[0-9]*(?:(?:sus|add|maj|min|dim|aug|no)?[0-9]+)?(?:\/[A-G][#b]?)?$/;

  // Diccionario para estandarizar las secciones al español.
  // Las claves SIEMPRE en minúsculas. La traducción dinámica (base + número)
  // reutiliza estas claves para "Chorus 1", "Verse 4", "Pré-Refrão 2", etc.
  const SECTION_TRANSLATIONS = {
    // --- Inglés: partes numeradas / ordinales ---
    'first part': 'Verso 1',
    'second part': 'Verso 2',
    'third part': 'Verso 3',
    'fourth part': 'Verso 4',
    'fifth part': 'Verso 5',
    'sixth part': 'Verso 6',
    'part 1': 'Verso 1',
    'part 2': 'Verso 2',
    'part': 'Verso', // permite "Part N" (N>2) vía base+sufijo

    // --- Inglés: secciones estándar ---
    'chorus': 'Coro',
    'verse': 'Verso',
    'bridge': 'Puente',
    'intro': 'Intro',
    'outro': 'Outro',
    'instrumental': 'Instrumental',
    'solo': 'Solo',
    'pre-chorus': 'Pre Coro',
    'pre chorus': 'Pre Coro',
    'prechorus': 'Pre Coro',
    'precoro': 'Pre Coro',
    'interlude': 'Interludio',
    'ending': 'Outro',

    // --- Portugués: Cifra Club ---
    'refrão': 'Coro',
    'refrao': 'Coro',
    'pré-refrão': 'Pre Coro',
    'pre-refrão': 'Pre Coro',
    'pré refrão': 'Pre Coro',
    'pre refrão': 'Pre Coro',
    'pre refrao': 'Pre Coro',
    'pré-refrao': 'Pre Coro',
    'pré refrao': 'Pre Coro',
    'primeira parte': 'Verso 1',
    'segunda parte': 'Verso 2',
    'terceira parte': 'Verso 3',
    'quarta parte': 'Verso 4',
    'quinta parte': 'Verso 5',
    'sexta parte': 'Verso 6',
    'parte': 'Verso', // permite "Parte N" vía base+sufijo
    'introdução': 'Intro',
    'introducao': 'Intro',
    'ponte': 'Puente',
    'interlúdio': 'Interludio',
    'interludio': 'Interludio',
    'final': 'Outro'
  };

  // Incluye ordinales en inglés y portugués + "parte N".
  // El sufijo opcional (\s*\d+)? y (xN) permite "Chorus 1", "Pre-Refrão 2 (x2)".
  const SECTION_RE = /^(intro|introducci[oó]n|introdu[cç][aã]o|estrofa|verso|verse|coro|chorus|estribillo|refr[aã]o|pre[\s-]?coro|pre[\s-]?chorus|pr[ée][\s-]?refr[aã]o|puente|bridge|ponte|instrumental|solo|interl[úu]dio|interlude|outro|final|ending|tag|cierre|reintro|riff|puente instrumental|(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth)\s+part|(?:primeira|segunda|terceira|quarta|quinta|sexta|s[ée]tima|oitava|nona|d[ée]cima)\s+parte|parte?\s*\d+)(?:\s*\d+)?(?:\s*[\(\[]?x\s*\d+[\)\]]?)?$/i;

  const SHARPS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const FLATS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

  // ===== Lógica existente (sin cambios) =====

  function isChordLine(line) {
    const trimmed = String(line || '').replace(/[\u200B-\u200D\uFEFF]/g, '').trim();
    if (!trimmed) return false;
    const stripped = trimmed.replace(CHORD_REGEX, '');
    return /^[\s|\-/:.,()\[\]]*$/.test(stripped) && CHORD_REGEX.test(trimmed);
  }

  function isSectionHeader(line) {
    const cleaned = String(line || '').trim().replace(/^\[|\]$/g, '').replace(/:$/, '').trim();
    return SECTION_RE.test(cleaned);
  }

  /**
   * Fix 1: separa "nombre base" del sufijo (número y/o multiplicador),
   * traduce solo la base y reanexa el sufijo intacto.
   *   "Chorus 1"        -> base "chorus"        + " 1"        -> "Coro 1"
   *   "Chorus 2 (x2)"   -> base "chorus"        + " 2 (x2)"   -> "Coro 2 (x2)"
   *   "Pré-Refrão 2"    -> base "pré-refrão"    + " 2"        -> "Pre Coro 2"
   *   "Fourth Part"     -> base "fourth part"   + ""          -> "Verso 4"
   *   "Part 5"          -> base "part"          + " 5"        -> "Verso 5"
   */
  function normalizeSectionName(name) {
    const cleaned = String(name || '').trim().replace(/^\[|\]$/g, '').replace(/:$/, '').trim();
    const lower = cleaned.toLowerCase();

    // 1) Match exacto (sin sufijo): "intro", "fourth part", "part 1"...
    if (SECTION_TRANSLATIONS[lower]) {
      return SECTION_TRANSLATIONS[lower];
    }

    // 2) Split base + sufijo (número final y/o multiplicador)
    const m = lower.match(/^(.+?)(?:\s+(\d+))?(?:\s*(\(x\s*\d+\)|\[x\s*\d+\]|x\s*\d+))?\s*$/i);
    if (m) {
      const base = m[1].trim();
      let suffix = '';
      if (m[2]) suffix += ' ' + m[2];
      if (m[3]) suffix += ' ' + m[3];

      if (SECTION_TRANSLATIONS[base]) {
        return SECTION_TRANSLATIONS[base] + suffix;
      }
      // Caso genérico "part N" / "parte N" (N > 2, no cubierto por dict explícito)
      if (/^parte?$/i.test(base) && suffix) {
        return 'Verso' + suffix;
      }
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

  // ===== Helpers instrumentales =====

  function noteToSemitone(note) {
    let idx = SHARPS.indexOf(note);
    if (idx === -1) idx = FLATS.indexOf(note);
    return idx;
  }

  function parseKey(keyName) {
    const m = String(keyName || '').match(/^([A-G][#b]?)(m?)$/);
    if (!m) return null;
    return { root: m[1], minor: m[2] === 'm' };
  }

  function getPrincipalSemitones(keyName) {
    const parsed = parseKey(keyName);
    if (!parsed) return null;
    const baseSemi = noteToSemitone(parsed.root);
    if (baseSemi === -1) return null;
    const offsets = parsed.minor
      ? [0, 5, 7, 8, 10] // i, iv, v, VI, VII
      : [0, 9, 4, 5, 7]; // I, vi, iii, IV, V
    return new Set(offsets.map(o => ((baseSemi + o) % 12 + 12) % 12));
  }

  function chordRootSemitone(chord) {
    const m = String(chord || '').match(/^([A-G][#b]?)/);
    if (!m) return -1;
    return noteToSemitone(m[1]);
  }

  function isPrincipalDegree(chord, keyName) {
    const principal = getPrincipalSemitones(keyName);
    if (!principal) return false;
    const semi = chordRootSemitone(chord);
    return semi !== -1 && principal.has(semi);
  }

  function splitInstrumentalSequence(chords, keyName) {
    if (!chords || chords.length <= 6) return [chords];

    let splitIdx = -1;
    for (const idx of [4, 5]) {
      if (idx < chords.length && isPrincipalDegree(chords[idx].name, keyName)) {
        splitIdx = idx;
        break;
      }
    }
    if (splitIdx === -1) {
      const half = Math.floor(chords.length / 2);
      splitIdx = Math.max(4, Math.min(6, half));
      if (splitIdx >= chords.length) splitIdx = chords.length - 1;
      if (splitIdx < 1) splitIdx = 1;
    }
    const first = chords.slice(0, splitIdx);
    const second = chords.slice(splitIdx);
    return [
      ...splitInstrumentalSequence(first, keyName),
      ...splitInstrumentalSequence(second, keyName)
    ];
  }

  function containsChords(text) {
    const cleaned = String(text || '')
      .replace(/[x×]\s*\d+/gi, ' ')
      .replace(/[()]/g, ' ')
      .trim();
    if (!cleaned) return false;
    return isChordLine(cleaned);
  }

  function parseInlineSection(line, keyName) {
    const m = line.match(/^\s*([^:]+?)\s*:\s*(.+)$/);
    if (!m) return null;
    const headerPart = m[1].trim();
    const rest = m[2].trim();
    if (!isSectionHeader(headerPart)) return null;
    if (!containsChords(rest)) return null;
    const instrumentals = parseInstrumentalBlocks(rest, keyName);
    if (!instrumentals.length) return null;
    return { header: headerPart, instrumentals };
  }

  /**
   * Maneja `[Intro] C  Em  D  Bm` (Cifra Club y similares).
   */
  function parseBracketSectionWithChords(line, keyName) {
    const m = String(line || '').match(/^\s*\[([^\]]+)\]\s*(.+)$/);
    if (!m) return null;
    const header = m[1].trim();
    const rest = m[2].trim();
    if (!isSectionHeader(header)) return null;
    if (!containsChords(rest)) return null;
    const instrumentals = parseInstrumentalBlocks(rest, keyName);
    if (!instrumentals.length) return null;
    return { header, instrumentals };
  }

  function hasInstrumentalBlocks(line) {
    if (!/[x×]\s*\d+/i.test(line)) return false;
    const cleaned = line
      .replace(/[x×]\s*\d+/gi, ' ')
      .replace(/[()]/g, ' ')
      .trim();
    if (!cleaned) return false;
    return isChordLine(cleaned);
  }

  function parseInstrumentalBlocks(text, keyName) {
    const blocks = [];
    const blockRe = /\(([^)]+)\)\s*(?:[x×]\s*(\d+))?/gi;
    let m;
    let foundParens = false;
    while ((m = blockRe.exec(text)) !== null) {
      foundParens = true;
      const chords = extractChordsWithPositions(m[1]);
      const multiplier = m[2] ? 'x' + m[2] : null;
      if (chords.length) blocks.push({ chords, multiplier });
    }
    if (!foundParens) {
      const multMatch = text.match(/[x×]\s*(\d+)\s*$/i);
      const multiplier = multMatch ? 'x' + multMatch[1] : null;
      const cleanText = multMatch ? text.slice(0, multMatch.index) : text;
      const chords = extractChordsWithPositions(cleanText);
      if (chords.length) blocks.push({ chords, multiplier });
    }

    const items = [];
    for (const block of blocks) {
      const groups = splitInstrumentalSequence(block.chords, keyName);
      for (let i = 0; i < groups.length; i++) {
        const isLast = i === groups.length - 1;
        items.push({
          text: '',
          chords: groups[i],
          instrumental: true,
          multiplier: isLast ? block.multiplier : null
        });
      }
    }
    return items;
  }

  function formatInstrumentalGroup(group) {
    let maxWidth = 0;
    if (group.length > 1) {
      for (const item of group) {
        for (const c of item.chords || []) {
          const w = c.name.length + 2;
          if (w > maxWidth) maxWidth = w;
        }
      }
    }
    const result = [];
    for (const item of group) {
      let line = '[|]';
      for (const c of item.chords || []) {
        const bracketed = `[${c.name}]`;
        line += (maxWidth > 0 ? bracketed.padEnd(maxWidth, ' ') : bracketed) + '[|]';
      }
      if (item.multiplier) line += ' ' + `[${item.multiplier}]`;
      result.push(line);
    }
    return result;
  }

  function isInlineSectionStart(line) {
    const str = String(line || '');
    const m1 = str.match(/^\s*([^:]+?)\s*:\s*(.+)$/);
    if (m1 && isSectionHeader(m1[1].trim()) && containsChords(m1[2].trim())) return true;
    const m2 = str.match(/^\s*\[([^\]]+)\]\s*(.+)$/);
    if (m2 && isSectionHeader(m2[1].trim()) && containsChords(m2[2].trim())) return true;
    return false;
  }

  // ===== processRawLines (sin cambios respecto a la versión previa) =====

  function processRawLines(rawLines, options) {
    const opts = options || {};
    const keyName = opts.key || '';
    const out = [];
    let pendingChords = null;

    function flushPending() {
      if (pendingChords) {
        const groups = splitInstrumentalSequence(pendingChords, keyName);
        for (const g of groups) {
          out.push({ text: '', chords: g, instrumental: true });
        }
        pendingChords = null;
      }
    }

    for (const raw of rawLines) {
      const line = String(raw || '');

      if (!line.trim()) {
        flushPending();
        out.push({ text: '' });
        continue;
      }

      // 1) Sección explícita + acordes en la misma línea (HEADER: <chords>)
      const inline = parseInlineSection(line, keyName);
      if (inline) {
        flushPending();
        out.push(inline.header);
        for (const item of inline.instrumentals) out.push(item);
        continue;
      }

      // 1.5) Sección explícita entre corchetes + acordes ([HEADER] <chords>)
      const bracketInline = parseBracketSectionWithChords(line, keyName);
      if (bracketInline) {
        flushPending();
        out.push(bracketInline.header);
        for (const item of bracketInline.instrumentals) out.push(item);
        continue;
      }

      // 2) Encabezado de sección solo
      if (isSectionHeader(line)) {
        flushPending();
        out.push(line);
        continue;
      }

      // 3) Línea de acordes con multiplicador → instrumental inmediato
      if (hasInstrumentalBlocks(line)) {
        flushPending();
        const items = parseInstrumentalBlocks(line, keyName);
        for (const item of items) out.push(item);
        continue;
      }

      // 4) Línea de acordes simple → pendiente (puede ser letra o instrumental)
      if (isChordLine(line)) {
        flushPending();
        pendingChords = extractChordsWithPositions(line);
        continue;
      }

      // 5) Línea de letra
      if (pendingChords) {
        out.push({ text: line, chords: pendingChords });
        pendingChords = null;
      } else {
        out.push({ text: line });
      }
    }

    flushPending();
    return out;
  }

  // ===== convertToChordPro (sin cambios) =====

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

    let hasHeaderForBlock = false;
    let lastContentWasInstrumental = false;
    let verseCounter = 0;
    let lastSectionName = null;

    const setTrailingBlanks = (n) => {
      while (out.length && out[out.length - 1] === '') out.pop();
      for (let i = 0; i < n; i++) out.push('');
    };

    const lastIsComment = () =>
      out.length > 0 && out[out.length - 1].startsWith('{comment:');

    const isChorusName = (name) =>
      /^(coro|chorus|estribillo|refr[aã]o)\b/i.test(String(name || ''));
    const isPreChorusName = (name) =>
      /^(pre[\s-]*(coro|chorus|refr[aã]o)|pr[ée][\s-]*refr[aã]o)\b/i.test(String(name || ''));

    for (let i = 0; i < lines.length; i++) {
      const rawLine = lines[i];
      let text, chords;
      if (typeof rawLine === 'string') {
        text = rawLine;
        chords = null;
      } else if (rawLine) {
        text = rawLine.text || '';
        chords = rawLine.chords || null;
      } else {
        text = '';
        chords = null;
      }

      // (A) Bloque instrumental
      if (rawLine && typeof rawLine === 'object' && rawLine.instrumental) {
        if (hasContent && pendingBlanks > 0) {
          if (out.length && out[out.length - 1] !== '' && !lastIsComment()) {
            out.push('');
          }
        }
        pendingBlanks = 0;

        const group = [rawLine];
        let j = i + 1;
        while (
          j < lines.length &&
          lines[j] &&
          typeof lines[j] === 'object' &&
          lines[j].instrumental
        ) {
          group.push(lines[j]);
          j++;
        }

        const formatted = formatInstrumentalGroup(group);
        for (const f of formatted) out.push(f);

        i = j - 1;
        hasContent = true;
        lastContentWasInstrumental = true;
        continue;
      }

      // (B) Encabezado de sección explícito
      if (isSectionHeader(text) && (!chords || chords.length === 0)) {
        const sectionName = normalizeSectionName(text);

        if (firstSection) {
          setTrailingBlanks(out.length ? 1 : 0);
          firstSection = false;
        } else {
          let blanks = 1;
          if (isChorusName(sectionName) && !isPreChorusName(lastSectionName)) {
            blanks = 2;
          }
          setTrailingBlanks(blanks);
        }
        out.push(`{comment: ${sectionName}}`);
        lastSectionName = sectionName;
        pendingBlanks = 0;
        hasHeaderForBlock = true;
        lastContentWasInstrumental = false;

        const vMatch = sectionName.match(/^verso\s+(\d+)/i);
        if (vMatch) verseCounter = Math.max(verseCounter, parseInt(vMatch[1], 10));

        continue;
      }

      // (C) Línea en blanco
      if (!text.trim() && (!chords || chords.length === 0)) {
        if (lastIsComment()) {
          continue;
        }
        if (pendingBlanks === 0 && lastContentWasInstrumental) {
          hasHeaderForBlock = false;
          lastContentWasInstrumental = false;
        }
        pendingBlanks++;
        continue;
      }

      // (D) Fallback instrumental
      if (!text.trim() && chords && chords.length > 0) {
        if (hasContent && pendingBlanks > 0) {
          if (out.length && out[out.length - 1] !== '' && !lastIsComment()) {
            out.push('');
          }
        }
        pendingBlanks = 0;
        out.push(formatInstrumental(chords));
        hasContent = true;
        lastContentWasInstrumental = true;
        continue;
      }

      // (E) Contenido de letra
      if (!hasHeaderForBlock) {
        verseCounter++;
        const autoName = `Verso ${verseCounter}`;
        if (out.length > 0) {
          setTrailingBlanks(1);
        }
        out.push(`{comment: ${autoName}}`);
        lastSectionName = autoName;
        hasHeaderForBlock = true;
        firstSection = false;
        pendingBlanks = 0;
      } else {
        if (hasContent && pendingBlanks > 0) {
          if (out.length && out[out.length - 1] !== '' && !lastIsComment()) {
            out.push('');
          }
        }
        pendingBlanks = 0;
      }

      if (!chords || chords.length === 0) {
        out.push(text);
      } else {
        out.push(insertChords(text, chords));
      }
      hasContent = true;
      lastContentWasInstrumental = false;
    }

    return out.join('\n')
      .replace(/\{(?:start_of_\w+|end_of_\w+|soc|eoc|sov|eov)\}\n?/g, '')
      .replace(/\n{4,}/g, '\n\n\n')
      .trim() + '\n';
  }

  // ===== Transposición =====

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
    return chordProText.replace(/\[([^\]]+)\]/g, (_m, chord) => {
      if (chord === '|' || /^x\s*\d+$/i.test(chord)) {
        return `[${chord}]`;
      }
      return `[${transposeChord(chord, semitones)}]`;
    });
  }

  // ===== Exports =====

  window.CifraChordParser = {
    convertToChordPro,
    processRawLines,
    transposeChord,
    transposeChordPro,
    isChordLine,
    isSectionHeader,
    isInlineSectionStart,
    normalizeSectionName,
    extractChordsWithPositions,
    parseBracketSectionWithChords,
    splitInstrumentalSequence,
    isPrincipalDegree,
    formatInstrumentalGroup,
    SINGLE_CHORD_REGEX,
    CHORD_REGEX
  };
})();