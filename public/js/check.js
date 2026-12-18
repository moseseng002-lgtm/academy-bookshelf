// Check answers: is a student's typed, ticked or circled answer right? Used by the reader (teachers,
// who have the answers) and by the server (students, whose pages have no answers in them).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AnswerCheck = factory();
}(typeof self !== 'undefined' ? self : this, () => {
  'use strict';

  /** Lower case, straight quotes, no punctuation, single spaces. Korean letters are kept. */
  const norm = (s) => String(s == null ? '' : s).toLowerCase()
    .replace(/[’‘`]/g, "'").replace(/[“”]/g, '"')
    .replace(/[^a-z0-9'가-힣 ]+/g, ' ').replace(/\s+/g, ' ').trim();

  // Answers longer than this are open answers ("Why or why not?"): the teacher checks those.
  const MAX_WORDS = 8;

  /**
   * One typed answer against the key. "big / large" and "big; large" accept either word, and a
   * part in brackets may be left out. Returns true, false, or null (nothing typed, or an open answer).
   */
  function checkText(answer, typed) {
    const t = norm(typed);
    const key = String(answer == null ? '' : answer);
    if (!t || !norm(key)) return null;
    if (norm(key).split(' ').length > MAX_WORDS) return null;
    const options = new Set([key, key.replace(/\([^)]*\)/g, ' ')]);
    for (const o of [...options]) for (const part of o.split(/\s*[/;]\s*/)) options.add(part);
    for (const o of options) if (norm(o) && norm(o) === t) return true;
    return false;
  }

  /**
   * One answer box. field: { text, kind } from book.json; mine: what the student typed, ticked
   * (✓ or ✗) or circled ("1"). others: the other boxes of the same answer button, so a circled word
   * is only marked wrong when its question (group) has a right word in the key.
   * Returns true, false or null (not answered, or nothing to check against).
   */
  function checkField(field, mine, others = []) {
    if (!field) return null;
    const answer = String(field.text == null ? '' : field.text).trim();
    if (field.kind === 'circle') {
      if (!mine) return null;
      if (answer) return true;
      const keyed = (others || []).some((o) => o && o !== field && o.kind === 'circle' && String(o.text || '').trim()
        && (field.group ? o.group === field.group : !o.group));
      return keyed ? false : null;
    }
    if (field.kind === 'tick') {
      if (!mine || !answer) return null;
      return (mine === '✓') === /^[✓✔]$/.test(answer);
    }
    return checkText(answer, mine);
  }

  return { norm, checkText, checkField, MAX_WORDS };
}));
