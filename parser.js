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

  const SECTION_RE = /^(intro|introducci[oó]n|estrofa|verso|verse|coro|chorus|estribillo|pre[\s-]?coro|pre[\s-]?chorus|puente|bridge|instrumental|solo|interludio|interlude|outro|final|ending|tag|cierre|reintro|riff|puente instrumental|first part|second part|third part|part\s*\d+)(\s*\d+)?$/i;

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

  function normalizeSectionName(name) {
    const cleaned = String(name || '').trim().replace(/^\[|\]$/g, '').replace(/:$/, '').trim();
    const lower = cleaned.toLowerCase();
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

  // ===== Nuevos helpers: tonalidad, grados principales, división =====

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

  /**
   * Devuelve el conjunto de semitonos (0-11) que corresponden a grados
   * principales de la tonalidad: I, vi, iii, IV, V (mayor) o
   * i, iv, v, VI, VII (menor).
   */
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

  /**
   * Regla 2: si hay más de 6 acordes seguidos en una secuencia instrumental,
   * divide en dos líneas buscando un corte entre el 4º y 6º acorde que
   * corresponda a un grado principal de la tonalidad.
   * Se aplica recursivamente hasta que cada bloque tenga <= 6 acordes.
   */
  function splitInstrumentalSequence(chords, keyName) {
    if (!chords || chords.length <= 6) return [chords];

    let splitIdx = -1;
    // Candidatos: nuevo bloque empieza en el 5º o 6º acorde (índices 4 o 5)
    for (const idx of [4, 5]) {
      if (idx < chords.length && isPrincipalDegree(chords[idx].name, keyName)) {
        splitIdx = idx;
        break;
      }
    }
    if (splitIdx === -1) {
      // Fallback: división equilibrada dentro del rango [4, 6]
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

  // ===== Detección de instrumentales explícitos =====

  function containsChords(text) {
    const cleaned = String(text || '')
      .replace(/[x×]\s*\d+/gi, ' ')
      .replace(/[()]/g, ' ')
      .trim();
    if (!cleaned) return false;
    return isChordLine(cleaned);
  }

  /**
   * Regla 1: detecta línea explícita "SECCIÓN: (acordes) xN ...".
   * Devuelve {header, instrumentals:[...]} o null.
   */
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
   * Regla 3: detecta líneas con multiplicador "xN" (con o sin paréntesis).
   */
  function hasInstrumentalBlocks(line) {
    if (!/[x×]\s*\d+/i.test(line)) return false;
    const cleaned = line
      .replace(/[x×]\s*\d+/gi, ' ')
      .replace(/[()]/g, ' ')
      .trim();
    if (!cleaned) return false;
    return isChordLine(cleaned);
  }

  /**
   * Regla 3: parsea bloques "(acordes)xN" o "acordes xN".
   * Devuelve array de items instrumentales listos para processRawLines.
   */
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

  /**
   * Regla 4: formatea un grupo de líneas instrumentales consecutivas
   * alineando verticalmente los separadores [|] según el acorde más largo.
   */
  function formatInstrumentalGroup(group) {
    let maxWidth = 0;
    if (group.length > 1) {
      for (const item of group) {
        for (const c of item.chords || []) {
          const w = c.name.length + 2; // [name]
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

  // ===== processRawLines (extendido) =====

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

      // 1) Sección explícita + acordes en la misma línea
      const inline = parseInlineSection(line, keyName);
      if (inline) {
        flushPending();
        out.push(inline.header);
        for (const item of inline.instrumentals) out.push(item);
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

  // ===== convertToChordPro (extendido) =====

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

      // (A) Bloque instrumental: agrupar líneas consecutivas y alinear
      if (rawLine && typeof rawLine === 'object' && rawLine.instrumental) {
        if (hasContent && pendingBlanks > 0) {
          if (out.length && out[out.length - 1] !== '') out.push('');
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
        continue;
      }

      // (B) Encabezado de sección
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

      // (C) Línea en blanco
      if (!text.trim() && (!chords || chords.length === 0)) {
        pendingBlanks++;
        continue;
      }

      // (D) Contenido normal (letra, o acordes con letra)
      if (hasContent && pendingBlanks > 0) {
        if (out.length && out[out.length - 1] !== '') out.push('');
      }
      pendingBlanks = 0;

      if (!chords || chords.length === 0) {
        out.push(text);
      } else if (!text.trim()) {
        // Fallback de compatibilidad (no debería ocurrir con el nuevo flujo)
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

  // ===== Transposición (con protección explícita) =====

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
      // Regla 5: nunca transponer separadores ni multiplicadores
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
    normalizeSectionName,
    extractChordsWithPositions,
    // Nuevas utilidades (para tests / depuración)
    splitInstrumentalSequence,
    isPrincipalDegree,
    formatInstrumentalGroup,
    SINGLE_CHORD_REGEX,
    CHORD_REGEX
  };
})();