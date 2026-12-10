(function () {
  'use strict';

  const CHORD_REGEX = /[A-G][#b]?(?:maj|min|dim|aug|sus|add|m|M|°|ø|no)?[0-9]*(?:(?:sus|add|maj|min|dim|aug|no)?[0-9]+)?(?:\/[A-G][#b]?)?/g;
  const SINGLE_CHORD_REGEX = /^[A-G][#b]?(?:maj|min|dim|aug|sus|add|m|M|°|ø|no)?[0-9]*(?:(?:sus|add|maj|min|dim|aug|no)?[0-9]+)?(?:\/[A-G][#b]?)?$/;

  const SECTION_TRANSLATIONS = {
    'first part': 'Verso 1',
    'second part': 'Verso 2',
    'third part': 'Verso 3',
    'fourth part': 'Verso 4',
    'fifth part': 'Verso 5',
    'sixth part': 'Verso 6',
    'part 1': 'Verso 1',
    'part 2': 'Verso 2',
    'part': 'Verso',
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
    'parte': 'Verso',
    'introdução': 'Intro',
    'introducao': 'Intro',
    'ponte': 'Puente',
    'interlúdio': 'Interludio',
    'interludio': 'Interludio',
    'final': 'Outro'
  };

  const SECTION_RE = /^(intro|introducci[oó]n|introdu[cç][aã]o|estrofa|verso|verse|coro|chorus|estribillo|refr[aã]o|pre[\s-]?coro|pre[\s-]?chorus|pr[ée][\s-]?refr[aã]o|puente|bridge|ponte|instrumental|solo|interl[úu]dio|interlude|outro|final|ending|tag|cierre|reintro|riff|puente instrumental|(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth)\s+part|(?:primeira|segunda|terceira|quarta|quinta|sexta|s[ée]tima|oitava|nona|d[ée]cima)\s+parte|parte?\s*\d+)(?:\s*\d+)?(?:\s*[\(\[]?x\s*\d+[\)\]]?)?$/i;

  const SHARPS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const FLATS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

  // Canonical naming per semitone (used in "auto" mode when transposing).
  // Chosen following the circle of fifths: flats for keys with more flats than sharps.
  const MAJOR_CANONICAL = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
  const MINOR_CANONICAL = ['Cm', 'C#m', 'Dm', 'Ebm', 'Em', 'Fm', 'F#m', 'Gm', 'G#m', 'Am', 'Bbm', 'Bm'];

  // Circle-of-fifths side for each key name (used to decide # vs b in "auto" mode).
  const SIDE_BY_KEY = {
    'C': 'sharp', 'G': 'sharp', 'D': 'sharp', 'A': 'sharp', 'E': 'sharp', 'B': 'sharp',
    'F#': 'sharp', 'C#': 'sharp',
    'F': 'flat', 'Bb': 'flat', 'Eb': 'flat', 'Ab': 'flat', 'Db': 'flat', 'Gb': 'flat',
    'Am': 'sharp', 'Em': 'sharp', 'Bm': 'sharp', 'F#m': 'sharp', 'C#m': 'sharp', 'G#m': 'sharp',
    'D#m': 'sharp', 'A#m': 'sharp',
    'Dm': 'flat', 'Gm': 'flat', 'Cm': 'flat', 'Fm': 'flat', 'Bbm': 'flat', 'Ebm': 'flat'
  };

  // ===== Secciones =====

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

    if (SECTION_TRANSLATIONS[lower]) return SECTION_TRANSLATIONS[lower];

    const m = lower.match(/^(.+?)(?:\s+(\d+))?(?:\s*(\(x\s*\d+\)|\[x\s*\d+\]|x\s*\d+))?\s*$/i);
    if (m) {
      const base = m[1].trim();
      let suffix = '';
      if (m[2]) suffix += ' ' + m[2];
      if (m[3]) suffix += ' ' + m[3];
      if (SECTION_TRANSLATIONS[base]) return SECTION_TRANSLATIONS[base] + suffix;
      if (/^parte?$/i.test(base) && suffix) return 'Verso' + suffix;
    }
    return cleaned;
  }

  // ===== Acordes sobre letra =====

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
      if (pos > text.length) text = text + ' '.repeat(pos - text.length);
      if (pos < cursor) { out += `[${c.name}]`; continue; }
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
      ? [0, 5, 7, 8, 10]
      : [0, 9, 4, 5, 7];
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

  // ===== processRawLines =====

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
      if (!line.trim()) { flushPending(); out.push({ text: '' }); continue; }

      const inline = parseInlineSection(line, keyName);
      if (inline) {
        flushPending(); out.push(inline.header);
        for (const item of inline.instrumentals) out.push(item);
        continue;
      }
      const bracketInline = parseBracketSectionWithChords(line, keyName);
      if (bracketInline) {
        flushPending(); out.push(bracketInline.header);
        for (const item of bracketInline.instrumentals) out.push(item);
        continue;
      }
      if (isSectionHeader(line)) { flushPending(); out.push(line); continue; }
      if (hasInstrumentalBlocks(line)) {
        flushPending();
        const items = parseInstrumentalBlocks(line, keyName);
        for (const item of items) out.push(item);
        continue;
      }
      if (isChordLine(line)) {
        flushPending();
        pendingChords = extractChordsWithPositions(line);
        continue;
      }
      if (pendingChords) { out.push({ text: line, chords: pendingChords }); pendingChords = null; }
      else out.push({ text: line });
    }
    flushPending();
    return out;
  }

  // ===== convertToChordPro =====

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
      if (typeof rawLine === 'string') { text = rawLine; chords = null; }
      else if (rawLine) { text = rawLine.text || ''; chords = rawLine.chords || null; }
      else { text = ''; chords = null; }

      if (rawLine && typeof rawLine === 'object' && rawLine.instrumental) {
        if (hasContent && pendingBlanks > 0) {
          if (out.length && out[out.length - 1] !== '' && !lastIsComment()) out.push('');
        }
        pendingBlanks = 0;
        const group = [rawLine];
        let j = i + 1;
        while (j < lines.length && lines[j] && typeof lines[j] === 'object' && lines[j].instrumental) {
          group.push(lines[j]); j++;
        }
        for (const f of formatInstrumentalGroup(group)) out.push(f);
        i = j - 1;
        hasContent = true;
        lastContentWasInstrumental = true;
        continue;
      }

      if (isSectionHeader(text) && (!chords || chords.length === 0)) {
        const sectionName = normalizeSectionName(text);
        if (firstSection) {
          setTrailingBlanks(out.length ? 1 : 0);
          firstSection = false;
        } else {
          let blanks = 1;
          if (isChorusName(sectionName) && !isPreChorusName(lastSectionName)) blanks = 2;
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

      if (!text.trim() && (!chords || chords.length === 0)) {
        if (lastIsComment()) continue;
        if (pendingBlanks === 0 && lastContentWasInstrumental) {
          hasHeaderForBlock = false;
          lastContentWasInstrumental = false;
        }
        pendingBlanks++;
        continue;
      }

      if (!text.trim() && chords && chords.length > 0) {
        if (hasContent && pendingBlanks > 0) {
          if (out.length && out[out.length - 1] !== '' && !lastIsComment()) out.push('');
        }
        pendingBlanks = 0;
        out.push(formatInstrumental(chords));
        hasContent = true;
        lastContentWasInstrumental = true;
        continue;
      }

      if (!hasHeaderForBlock) {
        verseCounter++;
        const autoName = `Verso ${verseCounter}`;
        if (out.length > 0) setTrailingBlanks(1);
        out.push(`{comment: ${autoName}}`);
        lastSectionName = autoName;
        hasHeaderForBlock = true;
        firstSection = false;
        pendingBlanks = 0;
      } else {
        if (hasContent && pendingBlanks > 0) {
          if (out.length && out[out.length - 1] !== '' && !lastIsComment()) out.push('');
        }
        pendingBlanks = 0;
      }

      if (!chords || chords.length === 0) out.push(text);
      else out.push(insertChords(text, chords));
      hasContent = true;
      lastContentWasInstrumental = false;
    }

    return out.join('\n')
      .replace(/\{(?:start_of_\w+|end_of_\w+|soc|eoc|sov|eov)\}\n?/g, '')
      .replace(/\n{4,}/g, '\n\n\n')
      .trim() + '\n';
  }

  // ===== Transposición base (soporta preferencia #/b vía useSharp) =====

  function transposeSingleNote(note, semitones, useSharp) {
    const m = String(note || '').match(/^([A-G][#b]?)(.*)$/);
    if (!m) return note;
    const [, root, suffix] = m;
    let idx = SHARPS.indexOf(root);
    if (idx === -1) idx = FLATS.indexOf(root);
    if (idx === -1) return note;
    let newIdx = (idx + semitones) % 12;
    if (newIdx < 0) newIdx += 12;

    let effectiveSharp;
    if (useSharp === true) effectiveSharp = true;
    else if (useSharp === false) effectiveSharp = false;
    else effectiveSharp = !/b/.test(root); // comportamiento original (por acorde)

    return (effectiveSharp ? SHARPS[newIdx] : FLATS[newIdx]) + suffix;
  }

  function transposeChord(chord, semitones, useSharp) {
    if (!chord) return chord;
    const parts = String(chord).split('/');
    const root = transposeSingleNote(parts[0], semitones, useSharp);
    if (parts.length > 1) return root + '/' + transposeSingleNote(parts[1], semitones, useSharp);
    return root;
  }

  // ===== Análisis de tonalidad =====

  /**
   * Extrae la tonalidad declarada en {key: ...} del ChordPro, si existe.
   */
  function extractKeyFromChordPro(text) {
    const m = String(text || '').match(/\{key:\s*([^}]+)\}/);
    return m ? m[1].trim() : null;
  }

  /**
   * Infiere la tonalidad a partir del primer acorde válido (ignora [|] y [xN]).
   * Interpreta "Am", "Am7", "Amin7" como menores; "Amaj7", "A7", "A" como mayores.
   */
  function inferKeyFromFirstChord(text) {
    const chordRegex = /\[([^\]]+)\]/g;
    let m;
    while ((m = chordRegex.exec(String(text || ''))) !== null) {
      const chord = String(m[1] || '').trim();
      if (!chord || chord === '|' || /^x\s*\d+$/i.test(chord)) continue;
      const rootMatch = chord.match(/^([A-G][#b]?)(.*)$/);
      if (!rootMatch) continue;
      const [, root, rest] = rootMatch;
      const isMinor = /^m(?!aj)/.test(rest);
      return root + (isMinor ? 'm' : '');
    }
    return null;
  }

  /**
   * Dada una tonalidad original y un desplazamiento, devuelve la tonalidad
   * resultante {name, semi, isMinor, side}.
   *   - mode='auto': usa mapeo canónico del círculo de quintas; si transp==0
   *     preserva el spelling original.
   *   - mode='sharp' / 'flat': fuerza el spelling correspondiente.
   */
  function getCurrentKeyInfo(originalKey, semitones, mode) {
    const m = String(originalKey || '').match(/^([A-G][#b]?)(m?)$/);
    if (!m) return null;
    const baseRoot = m[1];
    const isMinor = m[2] === 'm';
    const baseSemi = noteToSemitone(baseRoot);
    if (baseSemi < 0) return null;

    const currentSemi = ((baseSemi + semitones) % 12 + 12) % 12;
    const modeStr = mode || 'auto';
    const normalizedSemi = ((semitones % 12) + 12) % 12;

    let name, side;
    if (modeStr === 'sharp') {
      name = SHARPS[currentSemi] + (isMinor ? 'm' : '');
      side = 'sharp';
    } else if (modeStr === 'flat') {
      name = FLATS[currentSemi] + (isMinor ? 'm' : '');
      side = 'flat';
    } else {
      if (normalizedSemi === 0) {
        name = baseRoot + (isMinor ? 'm' : '');
        if (/#/.test(baseRoot)) side = 'sharp';
        else if (/b/.test(baseRoot)) side = 'flat';
        else side = SIDE_BY_KEY[name] || 'sharp';
      } else {
        name = isMinor ? MINOR_CANONICAL[currentSemi] : MAJOR_CANONICAL[currentSemi];
        side = SIDE_BY_KEY[name] || 'sharp';
      }
    }

    return { name, semi: currentSemi, isMinor, side };
  }

  // ===== Transposición completa con actualización de {key} =====

  /**
   * Devuelve {text, currentKey, originalKey, originalKeySource, transposition, useSharp}.
   * Mantiene intactos [|] y [xN]. Reescribe {key: ...} si existe.
   */
  function transposeChordProWithKey(text, semitones, mode) {
    const modeStr = mode || 'auto';
    const str = String(text || '');

    const originalKeyInTag = extractKeyFromChordPro(str);
    const effectiveOriginalKey = originalKeyInTag || inferKeyFromFirstChord(str);

    if (semitones === 0 && modeStr === 'auto') {
      return {
        text: str,
        currentKey: effectiveOriginalKey ? getCurrentKeyInfo(effectiveOriginalKey, 0, 'auto') : null,
        originalKey: effectiveOriginalKey,
        originalKeySource: originalKeyInTag ? 'tag' : (effectiveOriginalKey ? 'inferred' : null),
        transposition: 0,
        useSharp: null
      };
    }

    const currentKeyInfo = effectiveOriginalKey
      ? getCurrentKeyInfo(effectiveOriginalKey, semitones, modeStr)
      : null;

    let useSharp = null;
    if (modeStr === 'sharp') useSharp = true;
    else if (modeStr === 'flat') useSharp = false;
    else if (currentKeyInfo) useSharp = currentKeyInfo.side === 'sharp';

    let result = str.replace(/\[([^\]]+)\]/g, (_m, chord) => {
      if (chord === '|' || /^x\s*\d+$/i.test(chord)) return `[${chord}]`;
      return `[${transposeChord(chord, semitones, useSharp)}]`;
    });

    if (originalKeyInTag && currentKeyInfo) {
      result = result.replace(/\{key:\s*[^}]+\}/, `{key: ${currentKeyInfo.name}}`);
    }

    return {
      text: result,
      currentKey: currentKeyInfo,
      originalKey: effectiveOriginalKey,
      originalKeySource: originalKeyInTag ? 'tag' : (effectiveOriginalKey ? 'inferred' : null),
      transposition: semitones,
      useSharp
    };
  }

  // Compatibilidad: firma antigua (sin modo). Delega al modo "auto".
  function transposeChordPro(chordProText, semitones, mode) {
    return transposeChordProWithKey(chordProText, semitones, mode).text;
  }

  // ===== Exports =====

  window.CifraChordParser = {
    convertToChordPro,
    processRawLines,
    transposeChord,
    transposeChordPro,
    transposeChordProWithKey,
    transposeSingleNote,
    getCurrentKeyInfo,
    extractKeyFromChordPro,
    inferKeyFromFirstChord,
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