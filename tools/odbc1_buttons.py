"""Make book.json files with answer and audio buttons for the ODBC1 Student Book and Workbook.

It reads the academy's own Teacher's Guide PDF:
  - "Answer Key" boxes in each lesson  -> answer buttons in the Student Book
  - "Workbook Answer Key" pages         -> answer buttons in the Workbook
  - "Audio for this unit" tables        -> audio buttons in the Student Book

Run (needs pdfplumber):  python3 tools/odbc1_buttons.py TEACHERS_GUIDE.pdf OUT_DIR [--workbook WB.pdf] [--student-book SB.pdf]
                         [--student-book-text SB.txt] [--audio BOOK_FOLDER/audio]
With a book's PDF, answer buttons go at the end of each activity's instruction line (A, B, C...),
audio buttons next to the printed track number, and video buttons after "Watch the video".
With --audio, audio buttons point at the real files in that folder (matched by track number, e.g. 1-02).
Without it, they are lined up along the page edge, and teachers can drag them into place.
"""
import json
import re
import sys
import os
import logging

import pdfplumber

logging.getLogger('pdfminer').setLevel(logging.ERROR)

DASH = '[–-]'


def words(page):
    return page.extract_words(extra_attrs=['size', 'fontname'])


def tg_lessons(pdf):
    """Yield (unit, lesson_title, sb_pages, answer_text) for every Answer Key box, in order."""
    unit = 0
    for page in pdf.pages:
        ws = words(page)
        text = page.extract_text() or ''
        m = re.search(r'^Unit (\d) ', text, re.M)
        if m and 'Objectives' in text:
            unit = int(m.group(1))
        # Lesson headers on this page: "Lesson 3 ... SB pages 12–13" / "SB page 28"
        headers = []
        lines = page.extract_text_lines()
        for ln in lines:
            hm = re.match(r'^Lesson (\d+)\s+(.*?)\s+SB pages? (\d+)(?:' + DASH + r'(\d+))?\s*$', ln['text'])
            if hm:
                first, last = int(hm.group(3)), int(hm.group(4) or hm.group(3))
                headers.append((ln['top'], int(hm.group(1)), hm.group(2), list(range(first, last + 1))))
        for i, w in enumerate(ws[:-1]):
            if w['text'] == 'Answer' and ws[i + 1]['text'] == 'Key' and w['x0'] < 80:
                boxes = [r for r in page.rects if r['x0'] <= w['x0'] + 1 and r['x1'] >= ws[i + 1]['x1']
                         and r['top'] <= w['top'] + 1 and r['bottom'] >= w['bottom'] - 1 and r['x1'] - r['x0'] < 200]
                if not boxes:
                    continue
                b = boxes[0]
                t = page.crop((b['x1'] + 1, b['top'] - 1, page.width - 30, b['bottom'] + 1)).extract_text() or ''
                above = [h for h in headers if h[0] < w['top']]
                yield unit, (above[-1] if above else None), ' '.join(t.split())


def split_activities(text):
    """'B 1 mother 2 father. C 1 x' -> [('B', '1 mother 2 father'), ('C', '1 x')]."""
    parts = re.split(r'(?:^|(?<=[.\s]))([A-H])(?=\s+(?:\d|\(|[a-z]|[A-Z][a-z]))', text)
    out = []
    if parts[0].strip(' .'):
        out.append(('', parts[0].strip(' .')))
    for k in range(1, len(parts), 2):
        body = parts[k + 1].strip(' .')
        if body:
            out.append((parts[k], body))
    return out


SECTIONS = r'(Word Study|Writing Study|Words|Understand|Grammar|Communicate|Listening|Speaking|Reading|Wrap Up|Writing|Vocabulary)'


def answer_key_pages(pdf):
    """Text of the 'Unit N Answer Keys' pages, split into (unit, student_book_text, workbook_text)."""
    for page in pdf.pages:
        t = page.extract_text() or ''
        m = re.match(r'^Unit (\d+) Answer Keys', t)
        if m:
            lines = [ln for ln in t.split('\n')[1:] if 'Teacher' not in ln]
            body = '\n'.join(lines)
            sb, _, wb = body.partition('\nWorkbook\n')
            yield int(m.group(1)), sb.replace('Student Book\n', '', 1), wb
        elif re.search(r'Workbook Answer Key · Unit (\d+)', t):
            u = int(re.search(r'Workbook Answer Key · Unit (\d+)', t).group(1))
            lines = [ln for ln in t.split('\n') if 'Teacher' not in ln and 'Answer Key · Unit' not in ln]
            yield u, '', '\n'.join(lines)


def sb_answers(pdf, sb_text_pages):
    """Return {sb_page: [(activity, text)]}."""
    result = {}
    page_unit = {p: u for p, (u, _) in sb_text_pages.items()}
    units_with_key_page = set()
    for unit, sb, _ in answer_key_pages(pdf):
        if not sb.strip():
            continue
        units_with_key_page.add(unit)
        entries = []
        for ln in sb.split('\n'):
            m = re.match(r'^' + SECTIONS + r'\s+(?:([A-N])\s+)?(.*)$', ln)
            if m:
                entries.append([m.group(1), m.group(2) or '', m.group(3)])
            elif entries:
                entries[-1][2] += ' ' + ln
        for section, letter, text in entries:
            text = ' '.join(text.split()).strip(' .')
            if not text or re.match(r"^students' own", text, re.I):
                continue
            pages = [p for p, u in sorted(page_unit.items()) if u == unit]
            page = find_page(letter, section, text, pages, sb_text_pages)
            if page:
                result.setdefault(page, []).append((letter or section, text if letter else text))
    # Unit 1 (and any unit without an answer key page): the "Answer Key" boxes in the lessons.
    for unit, header, text in tg_lessons(pdf):
        if unit in units_with_key_page or re.match(r'^Answers depend', text):
            continue
        chunks = re.split(r'\bp(\d+)\s+', text)
        if len(chunks) > 1:
            for k in range(1, len(chunks), 2):
                for act in split_activities(chunks[k + 1].strip()):
                    result.setdefault(int(chunks[k]), []).append(act)
        elif header:
            for act in split_activities(text):
                page = find_page(act[0], '', act[1], header[3], sb_text_pages)
                if page:
                    result.setdefault(page, []).append(act)
    return result


SECTION_FOOTER = {
    'Words': 'Vocabulary', 'Understand': 'Comprehension', 'Grammar': 'Grammar', 'Communicate': 'Vocabulary',
    'Listening': 'Listening', 'Speaking': 'Speaking', 'Word Study': 'Word Study', 'Writing Study': 'Writing',
    'Writing': 'Writing', 'Reading': 'Reading', 'Wrap Up': 'Wrap Up', 'Vocabulary': 'Vocabulary',
}


def find_page(letter, section, text, pages, sb_text_pages):
    """Find the Student Book page that has activity <letter>, or best matches the section and answer words."""
    if letter:
        for p in pages:
            if re.search(r'(^|\n)' + letter + r'( |\n)', sb_text_pages.get(p, (0, ''))[1]):
                return p
    want = SECTION_FOOTER.get(section, section)
    candidates = [p for p in pages if want and want.lower() in sb_text_pages.get(p, (0, ''))[1].split('\n')[-2:][0].lower()] or pages
    tokens = [t.lower() for t in re.findall(r'[A-Za-z]{3,}', text)]
    best, best_score = (candidates[0] if candidates else None), -1
    for p in candidates:
        body = sb_text_pages.get(p, (0, ''))[1].lower()
        score = sum(1 for tok in tokens if tok in body)
        if score > best_score:
            best, best_score = p, score
    return best


def sb_pages_from_text(path):
    """Split the Student Book text export into printed pages using its footers: {page: (unit, text)}."""
    if not path or not os.path.exists(path):
        return {}
    pages, buf = {}, []
    for line in open(path, encoding='utf8'):
        buf.append(line)
        s = line.strip()
        m = re.match(r'^(\d+) .*Student Book$', s) or re.match(r'^Oxford Discover.*Student Book.* (\d+)$', s)
        if m:
            um = re.search(r'Unit (\d+)', s) or re.search(r'Big Question (\d+)', s)
            pages[int(m.group(1))] = (int(um.group(1)) if um else 0, ''.join(buf))
            buf = []
    return pages


def wb_answers(pdf):
    """Return {wb_page: [(activity, text)]} from the Workbook answer keys."""
    text = '\n'.join(wb for _, _, wb in answer_key_pages(pdf))
    result = {}
    for m in re.finditer(r'(?:^|\n)Page (\d+)(?:\s*[–-]\s*\d+)? (.*?)(?=\nPage \d+|\Z)', text, re.S):
        page = int(m.group(1))
        body = ' '.join(m.group(2).split())
        for part in re.split(r'(?:(?<=\.)|^)\s*(?=(?:[A-N]|Word Study|Writing Study|Writing|Grammar|Vocabulary|Reading|Listening|Speaking|Spelling|Phonics)\s*:)', body):
            part = part.strip()
            if not part:
                continue
            am = re.match(r'^([A-N]|[A-Z][a-z]+(?: [A-Z][a-z]+)?)\s*:\s*(.*)$', part)
            act, ans = (am.group(1), am.group(2)) if am else ('', part)
            ans = ans.strip(' .')
            if not ans or re.match(r"^students' own", ans, re.I) or not re.search(r'[A-Za-z✓✗]', ans):
                continue
            result.setdefault(page, []).append((act, ans))
    return result


def audio_tracks(pdf):
    """Return {sb_page: [track]} from the 'Audio for this unit' tables."""
    result = {}
    for page in pdf.pages:
        t = page.extract_text(layout=True) or ''
        if 'Audio for this unit' not in t:
            continue
        sect = t.split('Audio for this unit', 1)[1].split('Every track', 1)[0].split('Week ', 1)[0]
        last_page = None
        for ln in sect.split('\n'):
            pm = re.search(r'SB (\d+)', ln)
            tracks = re.findall(r'(?<![\d-])(\d-\d{2})(?![\d-])', ln)
            if pm:
                last_page = int(pm.group(1))
            if tracks and last_page:
                for tr in tracks:
                    if tr not in result.get(last_page, []):
                        result.setdefault(last_page, []).append(tr)
                if not pm:
                    last_page = None
    return result


def find_blanks(page, ws):
    """Write-on lines: thin horizontal bars or lines (x0, x1, top). Leaves out underlines under words,
    strikethroughs, printed example answers, heading rules, and very wide rules."""
    W, H = page.width, page.height
    cand = [(r['x0'], r['x1'], r['top']) for r in page.rects if r['height'] < 2 and 18 <= r['width'] < W - 60]
    cand += [(l['x0'], l['x1'], l['top']) for l in page.lines
             if abs(l['top'] - l['bottom']) < 1.5 and 18 <= l['x1'] - l['x0'] < W - 60]
    cand += [(c['x0'], c['x1'], c['top']) for c in page.curves
             if c.get('stroke') and c['bottom'] - c['top'] < 1 and 30 <= c['x1'] - c['x0'] < W - 60]
    # Table borders: thin vertical bars. A horizontal bar that meets one at its end is a table rule, not a blank.
    verts = [(r['x0'], r['top'], r['bottom']) for r in page.rects if r['width'] < 2 and r['height'] > 10]
    verts += [(l['x0'], l['top'], l['bottom']) for l in page.lines if abs(l['x1'] - l['x0']) < 1.5 and l['bottom'] - l['top'] > 10]
    out, examples = [], []
    for x0, x1, y in sorted(cand, key=lambda b: (b[2], b[0])):
        if y > H - 60 or y < 40:
            continue
        if any(min(abs(vx - x0), abs(vx - x1)) < 2.5 and vt - 2.5 < y < vb + 2.5 for vx, vt, vb in verts):
            continue
        on_it = [w for w in ws if w['x0'] < x1 - 3 and w['x1'] > x0 + 3
                 and (w['bottom'] - 6 < y < w['bottom'] + 3 or w['top'] + 3 < y < w['bottom'] - 3)]
        if on_it:
            if any('Caveat' in w['fontname'] for w in on_it) and not any(abs(y - e[2]) < 2.5 and abs(x0 - e[0]) < 3 for e in examples):
                examples.append((x0, x1, y))  # a printed example answer in handwriting
            continue  # text sits on it or runs through it
        if any((w['size'] >= 15 or ('Poppins' in w['fontname'] and 'Bold' in w['fontname'] and x1 - x0 > 150 and x1 > W * 0.6
                                     and not w['text'].isdigit()))  # "1 ______": an item number, not a heading
               and -2 <= x0 - w['x1'] < 30 and w['top'] - 6 < y < w['bottom'] + 6 for w in ws):
            continue  # the rule after a heading
        if any(x0 < (w['x0'] + w['x1']) / 2 < x1 and y - 15 < (w['top'] + w['bottom']) / 2 < y - 1 for w in ws):
            continue  # words just above it: a table rule or a line under printed text, not a space to write on
        if any(abs(y - o[2]) < 2.5 and min(x1, o[1]) - max(x0, o[0]) > 0.5 * min(x1 - x0, o[1] - o[0]) for o in out):
            continue  # the same line drawn twice
        out.append((x0, x1, y))
    # Empty white boxes to write in (e.g. a family tree); one with handwriting in it is the example.
    for r in page.rects:
        col = r.get('non_stroking_color')
        if r.get('fill') and not r.get('stroke') and 16 <= r['height'] <= 30 and 40 <= r['width'] <= 260 \
                and isinstance(col, (list, tuple)) and len(col) == 3 and min(col) > 0.97:
            inside = [w for w in ws if r['x0'] < (w['x0'] + w['x1']) / 2 < r['x1'] and r['top'] < (w['top'] + w['bottom']) / 2 < r['bottom']]
            box = (r['x0'] + 2, r['x1'] - 2, r['bottom'] - 3)
            if any('Caveat' in w['fontname'] for w in inside):
                examples.append(box)
            elif all(w['text'].isdigit() for w in inside):
                out.append(box + (r['height'] - 6,))
    # Lines close together (writing lines): make each box only as tall as the gap to the line above.
    sized = []
    for b in out:
        if len(b) == 4:
            sized.append(b)
            continue
        x0, x1, y = b
        above = [o[2] for o in out if o[2] < y - 1 and min(x1, o[1]) - max(x0, o[0]) > 10]
        gap = y - max(above) if above else 99
        sized.append((x0, x1, y, round(max(9, min(18, gap - 2)), 1)))
    out = sized
    if len(out) > 45 or any(w['text'] == 'Contents' and w['size'] >= 15 for w in ws):
        return [], [], []  # a table of contents, not an activity page
    return out, examples, table_cells(page, ws, verts)


def table_cells(page, ws, verts):
    """Empty cells of tables (charts to fill in), as (x0, x1, bottom, top) like the answer squares."""
    hors = sorted({(round(r['x0'], 1), round(r['x1'], 1), round(r['top'], 1)) for r in page.rects
                   if r['height'] < 2 and r['width'] > 30}, key=lambda h: (h[2], h[0]))
    cells = []
    for x0, x1, y in hors:
        left = [v for v in verts if abs(v[0] - x0) < 2.5 and v[1] - 2.5 < y < v[2]]
        right = [v for v in verts if abs(v[0] - x1) < 2.5 and v[1] - 2.5 < y < v[2]]
        if not left or not right:
            continue
        below = [h[2] for h in hors if h[2] > y + 8 and abs(h[0] - x0) < 3 and abs(h[1] - x1) < 3]
        if not below:
            continue
        y2 = min(below)
        if any(x0 < (w['x0'] + w['x1']) / 2 < x1 and y < (w['top'] + w['bottom']) / 2 < y2 for w in ws):
            continue  # a label or heading cell
        if y2 - y > 120 or x1 - x0 < 30:
            continue  # a picture frame, not a cell to write in
        cells.append((x0 + 3, x1 - 3, y2 - 3, y + 3))
    return cells


LETTER_SIZE = (10, 12.5)  # activity letter badges; ODBC6 uses smaller ones


PAIRS = {('yes', 'no'), ('true', 'false'), ('t', 'f')}


def clean_word(t):
    return re.sub(r'^[^\w\']+|[^\w\']+$', '', t).lower()


def option_groups(ws):
    """Words to circle: "Yes No" / "True False" pairs on one line, and choices split by "/" ("Do / Does").
    Each group is (x0, x1, top, [words])."""
    groups = []
    rows = {}
    for w in ws:
        rows.setdefault(round(w['top'] / 3), []).append(w)
    for row in rows.values():
        row.sort(key=lambda w: w['x0'])
        for a, b in zip(row, row[1:]):
            if (clean_word(a['text']), clean_word(b['text'])) in PAIRS and 0 < b['x0'] - a['x1'] < 80:
                groups.append((a['x0'], b['x1'], a['top'], (a, b), 'pair'))
        k = 0
        while k < len(row):
            if row[k]['text'] in ('/', '·') and 0 < k < len(row) - 1:
                opts = [row[k - 1], row[k + 1]]
                j = k + 2
                while j + 1 < len(row) and row[j]['text'] == row[k]['text']:
                    opts.append(row[j + 1])
                    j += 2
                groups.append((opts[0]['x0'], opts[-1]['x1'], opts[0]['top'], tuple(opts), row[k]['text']))
                k = j
            else:
                k += 1
    groups.sort(key=lambda g: (round(g[2] / 5), g[0]))
    # Groups are kept as (x0, x1, top, n); the words are in OPTION_WORDS[n] (dicts can't go in a set).
    out = []
    for x0, x1, top, words_, sep in groups:
        OPTION_WORDS.append(words_)
        OPTION_WORDS_SEP.append(sep)
        out.append((x0, x1, top, len(OPTION_WORDS) - 1))
    return out


OPTION_WORDS = []
OPTION_WORDS_SEP = []


def page_layouts(pdf_path):
    """For each PDF page: activity letters (bold capitals at size ~11) and blank lines (thin bars)."""
    if not pdf_path:
        return {}
    out = {}
    with pdfplumber.open(pdf_path) as pdf:
        for i, page in enumerate(pdf.pages):
            letters = {}
            ws = words(page)
            for k, w in enumerate(ws):
                nxt = ws[k + 1] if k + 1 < len(ws) else None
                joined = nxt and abs(nxt['top'] - w['top']) < 3 and 0 <= nxt['x0'] - w['x1'] < 6  # "A Busy Spider" is a title, not a badge
                if re.fullmatch(r'[A-N]', w['text']) and 'Bold' in w['fontname'] and LETTER_SIZE[0] <= w['size'] <= LETTER_SIZE[1] and not joined:
                    letters.setdefault(w['text'], (w['x0'], w['top']))
            blanks, examples, cells = find_blanks(page, ws)
            # Small answer squares (for matching activities): bottom edge stored like a blank line.
            squares = [(r['x0'], r['x1'], r['bottom'], r['top']) for r in page.rects
                       if r.get('stroke') and 7 <= r['width'] <= 30 and 7 <= r['height'] <= 30 and abs(r['width'] - r['height']) < 4]
            # Answer squares drawn as outlined rounded boxes (curves with a dark outline).
            for c in page.curves:
                w, h = c['x1'] - c['x0'], c['bottom'] - c['top']
                if c.get('stroke') and 7 <= w <= 34 and 7 <= h <= 34 and abs(w - h) < 8 and len(c['pts']) <= 26 \
                        and c['top'] < page.height - 60:  # rounded boxes, not drawings
                    sq = (c['x0'], c['x1'], c['bottom'], c['top'])
                    if not any(abs(sq[0] - o[0]) < 3 and abs(sq[2] - o[2]) < 3 for o in squares):
                        squares.append(sq)
            # A square with a word inside is a letter or number badge (or a printed example), not an answer square.
            inside = lambda q: [w for w in ws if q[0] - 1 < (w['x0'] + w['x1']) / 2 < q[1] + 1
                                and q[3] - 1 < (w['top'] + w['bottom']) / 2 < q[2] + 1]
            examples += [q for q in squares if any('Caveat' in w['fontname'] or w['text'] in ('✓', '✗') for w in inside(q))]
            squares = [q for q in squares if not inside(q)]
            options = option_groups(ws)
            # Matching activities: the dots to join, and the number (1, 2...) and letter (a, b...) labels.
            dots = []
            for c in page.curves:
                w, h = c['x1'] - c['x0'], c['bottom'] - c['top']
                if c.get('fill') and not c.get('stroke') and 5 <= w <= 9 and abs(w - h) < 1.5 and len(c['pts']) >= 12:
                    d = ((c['x0'] + c['x1']) / 2, (c['top'] + c['bottom']) / 2)
                    if not any(abs(d[0] - o[0]) < 2 and abs(d[1] - o[1]) < 2 for o in dots):
                        dots.append(d)
            labels = [(w['text'], (w['x0'] + w['x1']) / 2, (w['top'] + w['bottom']) / 2) for w in ws
                      if re.fullmatch(r'[1-9]|[a-h]', w['text']) and 'Bold' in w['fontname']]
            # Track numbers printed in the little headphone badges, e.g. "1-50".
            badges = {}
            for w in ws:
                if re.fullmatch(r'\d-\d{2}', w['text']) and 'Bold' in w['fontname'] and w['size'] < 10:
                    badges.setdefault(w['text'], (w['x0'], w['x1'], w['top'], w['bottom']))
            watch = None
            for k, w in enumerate(ws[:-2]):
                if w['text'] == 'Watch' and ws[k + 2]['text'].lower().startswith('video'):
                    watch = (w['x0'], w['top'])
                    break
            # Instructions without a letter badge start at the left margin in the body font, e.g. "Look and write."
            rows = {}
            for w in ws:
                rows.setdefault(round(w['top'] / 4), []).append(w)
            starts = []
            for row in rows.values():
                first = min(row, key=lambda w: w['x0'])
                if first['x0'] < 47 and first['size'] >= 12.9 and 'Bold' not in first['fontname'] \
                        and 'Extra' not in first['fontname'][7:12] and re.match(r'^[A-Z][a-z]', first['text']) \
                        and first['top'] < page.height - 60:
                    starts.append((first['x0'], first['top']))
            starts.sort(key=lambda p: p[1])
            headings = {}
            for k, w in enumerate(ws[:-1]):
                if w['size'] >= 16 and w['text'] in ('Word', 'Writing') and ws[k + 1]['text'] == 'Study':
                    headings.setdefault(w['text'], w['top'])
            out[i + 1] = {'letters': letters, 'blanks': blanks, 'squares': squares, 'examples': examples, 'cells': cells, 'W': page.width, 'H': page.height,
                          'words': ws, 'badges': badges, 'watch': watch, 'options': options, 'dots': dots, 'labels': labels, 'starts': starts, 'headings': headings}
    return out


def split_items(text):
    """'1 family 2 friend' -> ['family', 'friend'] (same rule as the reader's box tool)."""
    m = re.match(r'^\((?:from )?(?:left to right|top to bottom)\)\s*(.*)$', text.strip(), re.I)
    if m:
        return [p.strip() for p in re.split(r'[,;]\s*', m.group(1)) if p.strip()]
    parts = [p.strip().rstrip('.;,') for p in re.split(r'(?:^|\s+)\d+[.)]?\s+', text)]
    parts = [p for p in parts if p]
    return parts or [text.strip()]


def region(layout, letter):
    """(left, right, top, bottom) of the part of the page that belongs to activity <letter>."""
    lx, ly = layout['letters'][letter]
    others = [(x, y) for k, (x, y) in layout['letters'].items() if k != letter]
    below_same_col = [y for x, y in others if abs(x - lx) < 40 and y > ly]
    bottom = min(below_same_col) if below_same_col else layout['H']
    right_cols = [x for x, y in others if x > lx + 100 and y < bottom and (y > ly - 200)]
    right = min(right_cols) if right_cols else layout['W']
    return lx - 10, right + 5, ly, bottom


def blanks_for(layout, letter, kind='blanks'):
    """The blank lines (or answer squares, examples, word choices) that belong to activity <letter>, in reading order."""
    left, right, top, bottom = region(layout, letter)
    found = [b for b in layout[kind] if top < b[2] < bottom and b[0] >= left and b[1] <= right]
    found.sort(key=lambda b: (round(b[2] / 8), b[0]))
    return found


def blank_field(b, W, H, text):
    h = b[3] if len(b) > 3 else 18  # the box height: 18pt, less where lines are close together
    return {'x': round(b[0] / W * 100, 1), 'y': round((b[2] - h - 1) / H * 100, 1),
            'w': round((b[1] - b[0]) / W * 100, 1), 'h': round(h / H * 100, 1), 'text': text}


def square_field(b, W, H, text):
    return {'x': round(b[0] / W * 100, 1), 'y': round(b[3] / H * 100, 1),
            'w': round((b[1] - b[0]) / W * 100, 1), 'h': round((b[2] - b[3]) / H * 100, 1), 'text': text}


def rows_of(blanks):
    rows = []
    for b in blanks:
        if rows and abs(rows[-1][0][2] - b[2]) < 5:
            rows[-1].append(b)
        else:
            rows.append([b])
    return rows


def match_fields(layout, act, items, used):
    """Put the answers into the activity's blanks. Returns the boxes, or [] when they can't be matched."""
    W, H = layout['W'], layout['H']
    blanks = [b for b in blanks_for(layout, act) if b not in used]
    squares = [b for b in blanks_for(layout, act, 'squares') if b not in used]
    fields = []
    # The answer key usually includes the example that is already printed on the page: skip it.
    k = len(blanks_for(layout, act, 'examples'))
    exs = blanks_for(layout, act, 'examples')
    if exs and blanks and len(items) == len(blanks) + len(exs):
        # The example sits somewhere among the blanks: line the answers up with all of them, then skip it.
        allb = sorted(blanks + exs, key=lambda b: (round(b[2] / 8), b[0]))
        pairs = [(b, it) for b, it in zip(allb, items) if b in blanks]
        blanks = [b for b, _ in pairs]
        items = [it for _, it in pairs]
    elif k and len(items) > k and len(items) - k in (len(blanks), len(rows_of(blanks)), len(squares)):
        items = items[k:]
    tick_set = re.match(r'^✓\s*(\d+(?:\s*(?:,|and)\s*\d+)*)$', ' '.join(items))
    all_groups = [g for g in blanks_for(layout, act, 'options') if g not in used]
    circles = [g for g in all_groups if OPTION_WORDS_SEP[g[3]] != '·']
    if len(items) != len(circles):  # "Circle the odd one out": choices split by dots
        circles = [g for g in all_groups if OPTION_WORDS_SEP[g[3]] == '·']
    if squares and all(it in ('✓', '✗') for it in items) and len(items) == len(squares):
        fields = [(b, tick_field(b, W, H, it)) for b, it in zip(squares, items)]
    elif squares and tick_set:
        picked = {int(n) for n in re.findall(r'\d+', tick_set.group(1))}
        if max(picked) <= len(squares):
            fields = [(b, tick_field(b, W, H, '✓' if n + 1 in picked else '')) for n, b in enumerate(squares)]
    elif circles and len(items) == len(circles):
        hits = 0
        for g, it in zip(circles, items):
            want = clean_word(it.split()[0]) if it.split() else ''
            for n, w in enumerate(OPTION_WORDS[g[3]]):
                right = clean_word(w['text']) == want
                hits += right
                fields.append((g if n == 0 else None, circle_field(w, W, H, w['text'] if right else '')))
        if hits < 0.75 * len(items):
            fields = []
    if fields:
        pass
    elif blanks and len(items) == len(blanks):
        fields = [(b, blank_field(b, W, H, it)) for b, it in zip(blanks, items)]
    elif squares and len(items) == len(squares) and all(len(it) <= 3 for it in items):
        fields = [(b, square_field(b, W, H, it)) for b, it in zip(squares, items)]
    elif blanks and len(items) > 1:
        # One numbered item per row, with one or more blanks in the row ("I ___ in ___.").
        rows = rows_of(blanks)
        if len(rows) == len(items):
            for row, it in zip(rows, items):
                parts = [p.strip() for p in re.split(r'\s*(?:/|;|,|\.\.\.|…)\s*', it) if p.strip()]
                if len(row) == 1:
                    fields.append((row[0], blank_field(row[0], W, H, it)))
                elif len(parts) == len(row):
                    fields += [(b, blank_field(b, W, H, p)) for b, p in zip(row, parts)]
                else:  # the whole answer in the first blank; the rest stay free to write in
                    fields.append((row[0], blank_field(row[0], W, H, it)))
                    fields += [(b, blank_field(b, W, H, '')) for b in row[1:]]
    for b, _ in fields:
        if b is not None:
            used.add(b)
    return [f for _, f in fields]


# ---------------------------------------------------------------------------
# Second try, for answers that match_fields could not line up with the blanks. Every answer button
# should fill its own boxes on the page (the teacher should never need the panel at the bottom),
# so this splits the answer text to fit the boxes that are there.
# ---------------------------------------------------------------------------
GLUE_AFTER = {'am', 'is', 'are', 'was', 'were', 'be', 'been', 'being', 'have', 'has', 'had', 'will', 'would', 'can',
              'could', 'should', 'must', 'might', 'may', "won't", "hadn't", "haven't", "hasn't",
              "isn't", "aren't", "wasn't", "weren't", "don't", "doesn't", "didn't", "can't", 'not', 'of', 'the', 'a',
              'an', 'to', 'for', 'with', 'your', 'my', 'our', 'their', 'his', 'her', 'its', 'in', 'on', 'at', 'e.g.', 'e.g.,'}
GLUE_BEFORE = {'of', 'but', 'and', 'or'}
ABBREV = {'a.m.', 'p.m.', 'e.g.', 'i.e.', 'mr.', 'mrs.', 'ms.', 'dr.', 'st.', 'etc.'}


def ends_sentence(t):
    return t[-1] in '.?!;' and t.lower().strip(',') not in ABBREV


def region_words(layout, act):
    left, right, top, bottom = region(layout, act)
    return [w for w in layout['words'] if left <= w['x0'] and w['x1'] <= right and top - 4 < w['top'] < bottom]


def page_phrases(ws):
    """Pairs of words printed right next to each other ("Ring of", "of Fire"): keep them in one answer."""
    out = set()
    rows = {}
    for w in ws:
        rows.setdefault(round(w['top'] / 3), []).append(w)
    for row in rows.values():
        row.sort(key=lambda w: w['x0'])
        for a, b in zip(row, row[1:]):
            if 0 <= b['x0'] - a['x1'] < 6:
                out.add((clean_word(a['text']), clean_word(b['text'])))
    return out


def smart_split(text, k, phrases=frozenset()):
    """Split an answer into k parts at the most likely places: after sentence ends and commas, before
    capitals, never inside "will be skiing" or "Ring of Fire". Fewer parts if it is one long sentence."""
    toks = [t for t in text.split() if t not in ('·', '/', '|')]
    hard, soft = set(), set()
    pos = 0
    for t in text.split():
        if t in ('·', '|'):
            hard.add(pos - 1)
        elif t == '/':
            soft.add(pos - 1)
        else:
            pos += 1
    if k <= 1 or len(toks) <= 1:
        return [' '.join(text.split())] if toks else []
    if len(toks) <= k:
        return [t.rstrip(',;') for t in toks]

    def score(i):
        a, b = toks[i], toks[i + 1]
        s = 0
        if i in hard:
            s += 6
        if i in soft:
            s -= 2  # "Yes, it has. / No, it hasn't.": two ways to say one answer
        if ends_sentence(a):
            s += 4
        elif a[-1] == ',':
            s += 3
        if b[0].isupper():
            s += 2
        if a.lower() in GLUE_AFTER or a.endswith(':'):
            s -= 6
        if b.lower().strip(',.') in GLUE_BEFORE:
            s -= 3
        if (clean_word(a), clean_word(b)) in phrases:
            s -= 3
        return s

    sc = [score(i) for i in range(len(toks) - 1)]

    def span(a, b):  # tokens a..b-1 as text, with any "/" put back
        return ' '.join(t + (' /' if i in soft and i < b - 1 else '') for i, t in enumerate(toks[a:b], a))
    # Best k-1 cut points in order (dynamic programming over the cuts).
    n = len(toks)
    NEG = -10 ** 9
    best = [[NEG] * (k) for _ in range(n)]  # best[i][j]: j cuts placed, last cut after token i
    back = [[None] * (k) for _ in range(n)]
    for i in range(n - 1):
        best[i][1] = sc[i]
    for j in range(2, k):
        for i in range(n - 1):
            for p in range(i):
                if best[p][j - 1] > NEG and best[p][j - 1] + sc[i] > best[i][j]:
                    best[i][j] = best[p][j - 1] + sc[i]
                    back[i][j] = p
    end = max(range(n - 1), key=lambda i: best[i][k - 1])
    cuts = []
    i, j = end, k - 1
    while i is not None and j >= 1:
        cuts.append(i)
        i, j = back[i][j], j - 1
    cuts.sort()
    chosen = [sc[c] for c in cuts]
    strong = all(ends_sentence(toks[c]) or c in hard for c in cuts)
    word_list = not re.search(r'[.?!]', text) and n / k <= 3
    if len(cuts) == k - 1 and min(chosen) >= 0 and (strong or (min(chosen) > 0 and n / k <= 5) or word_list):
        parts, start = [], 0
        for c in cuts:
            parts.append(span(start, c + 1))
            start = c + 1
        parts.append(span(start, n))
        return [p.rstrip(',;') for p in parts]
    # One long answer: split only at sentence ends (and "·" or "/"), then put any extra in the last box.
    parts, start = [], 0
    for i, v in enumerate(sc):
        if (ends_sentence(toks[i]) and i not in soft) or i in hard:
            parts.append(span(start, i + 1))
            start = i + 1
    parts.append(span(start, n))
    if len(parts) > k:
        parts = parts[:k - 1] + [' '.join(parts[k - 1:])]
    return parts


def cluster_rows(rows, n):
    """Group the rows of blanks into n groups, cutting where the gap between rows is biggest."""
    if len(rows) <= n:
        return [[r] for r in rows]
    gaps = sorted(range(1, len(rows)), key=lambda i: rows[i][0][2] - rows[i - 1][0][2], reverse=True)[:n - 1]
    groups, cur = [], []
    for i, r in enumerate(rows):
        if i in gaps:
            groups.append(cur)
            cur = []
        cur.append(r)
    groups.append(cur)
    return groups


OWN_ANSWERS = re.compile(r"\bstudents['’]? own answers?[.,]?\s*(?:e\.g\.,?\s*)?", re.I)


def numbered_items(text):
    """'1 Yes, at 8 a.m. 2 No.' -> ['Yes, at 8 a.m.', 'No.']: only numbers that count up 1, 2, 3 start an item."""
    toks = text.split()
    if not toks or not re.fullmatch(r'1[.)]?', toks[0]):
        return [text.strip()]
    items, cur, nxt = [], [], 1
    for t in toks:
        if re.fullmatch(rf'{nxt}[.)]?', t):
            if cur or nxt > 1:
                items.append(' '.join(cur))
            cur, nxt = [], nxt + 1
        else:
            cur.append(t)
    items.append(' '.join(cur))
    return [i.strip() for i in items if i.strip()] or [text.strip()]


def choice_fields(layout, act, items, used):
    """Circle the right choice in "will be announced / will announce" items: the choice whose words match
    the answer (read leftwards from the "/" for the first choice, rightwards for the others)."""
    W, H = layout['W'], layout['H']
    groups = [g for g in blanks_for(layout, act, 'options') if g not in used and OPTION_WORDS_SEP[g[3]] == '/']
    if not groups or all(re.match(r'^[a-d]\s', it) for it in items):  # "a I didn't set it.": a picked sentence
        return []

    def row_of(w):
        return sorted([o for o in layout['words'] if abs(o['top'] - w['top']) < 3], key=lambda o: o['x0'])

    def span(opt, first, want):
        row = row_of(opt)
        i = next((k for k, o in enumerate(row) if o is opt or (o['x0'] == opt['x0'] and o['top'] == opt['top'])), None)
        if i is None:
            return [opt]
        got = []
        if first:  # leftwards, matching the answer's last words
            for o, t in zip(reversed(row[:i + 1]), reversed(want)):
                if clean_word(o['text']) != t:
                    break
                got.insert(0, o)
        else:
            for o, t in zip(row[i:], want):
                if clean_word(o['text']) != t:
                    break
                got.append(o)
        return got

    def box(ws_, text):
        x0, x1 = min(w['x0'] for w in ws_), max(w['x1'] for w in ws_)
        top, bottom = min(w['top'] for w in ws_), max(w['bottom'] for w in ws_)
        return circle_field({'x0': x0, 'x1': x1, 'top': top, 'bottom': bottom}, W, H, text)

    fields, k, hits = [], 0, 0
    for g in groups:
        opts = OPTION_WORDS[g[3]]
        for j in range(k, len(items)):
            want = [clean_word(t) for t in items[j].split()]
            spans = [span(w, n == 0, want) for n, w in enumerate(opts)]
            sizes = [len(sp) for sp in spans]
            best = max(sizes)
            if best and sizes.count(best) == 1:
                right = sizes.index(best)
                for n, w in enumerate(opts):
                    if n == right:
                        fields.append(box(spans[n], ' '.join(o['text'] for o in spans[n]).strip('.,')))
                    else:
                        fields.append(circle_field(w, W, H, ''))
                used.add(g)
                k, hits = j + 1, hits + 1
                break
    return fields if hits >= max(1, 0.5 * len(items)) else []


def fallback_fields(layout, act, text, used):
    """Boxes for an answer that match_fields could not place. [] when there is nothing on the page to fill."""
    if not layout or act not in layout['letters']:
        return []
    W, H = layout['W'], layout['H']
    items = numbered_items(text)
    ws = region_words(layout, act)
    lx, ly = layout['letters'][act]
    head_rows = letter_rows(layout, lx, ly)
    body = [w for w in ws if not any(abs(w['top'] - r) < 4 for r in head_rows)]

    # True / false, yes / no: circle the right word of each pair, also when a pair wraps onto two lines.
    pair_sets = [('t', 'f'), ('true', 'false'), ('yes', 'no')]
    for a, b in pair_sets:
        if items and all(clean_word(it) in (a, b) for it in items):
            marks = sorted([w for w in body if clean_word(w['text']) in (a, b) and len(w['text'].strip('/,.')) == len(a if clean_word(w['text']) == a else b)],
                           key=lambda w: (round(w['top'] / 6), w['x0']))
            # Two columns: read the left column's row, then the right one's, row by row (as numbered).
            pairs = []
            k = 0
            while k + 1 < len(marks):
                if clean_word(marks[k]['text']) == a and clean_word(marks[k + 1]['text']) == b:
                    pairs.append((marks[k], marks[k + 1]))
                    k += 2
                else:
                    k += 1
            if len(pairs) == len(items):
                fields = []
                for (wa, wb), it in zip(pairs, items):
                    right = clean_word(it)
                    fields.append(circle_field(wa, W, H, wa['text'].strip('/') if right == a else ''))
                    fields.append(circle_field(wb, W, H, wb['text'].strip('/') if right == b else ''))
                for g in blanks_for(layout, act, 'options'):
                    used.add(g)
                return fields
            return []

    # Check the right box: the answer is the words printed next to one of the boxes.
    squares = [b for b in blanks_for(layout, act, 'squares') if b not in used]
    marks = [(w['x0'], w['x1'], w['bottom'], w['top']) for w in body if w['text'] in ('[#]', '☐', '□')]
    boxes = sorted(squares + marks, key=lambda b: (round(b[2] / 8), b[0]))
    if len(items) == 1 and len(boxes) >= 2 and len(items[0].split()) >= 2:
        want = [clean_word(t) for t in items[0].split()[:3]]
        for b in boxes:
            after = sorted([w for w in body if w['x0'] > b[1] - 1 and abs(w['top'] - b[3]) < 8], key=lambda w: w['x0'])[:3]
            if [clean_word(w['text']) for w in after] == want:
                fields = [tick_field(q, W, H, '✓' if q is b else '') for q in boxes]
                for q in squares:
                    used.add(q)
                return fields

    blanks = [b for b in blanks_for(layout, act) if b not in used]
    cells = [c for c in blanks_for(layout, act, 'cells') if c not in used]
    if not blanks and cells:
        blanks = [(c[0], c[1], c[2], c[2] - c[3]) for c in cells]
    if not blanks and squares:
        blanks = [(q[0], q[1], q[2], q[2] - q[3]) for q in squares]
    if not blanks:
        # A conversation with empty lines after the speakers ("A ...", "B ___"): write on those lines.
        badges = list(layout['letters'].values())
        speakers = [w for w in body if w['text'] in ('A', 'B') and w['x0'] < lx + 25
                    and not any(abs(w['x0'] - x) < 3 and abs(w['top'] - y) < 3 for x, y in badges)]
        if {w['text'] for w in speakers} != {'A', 'B'}:
            speakers = []
        empty = [w for w in speakers if not any(abs(o['top'] - w['top']) < 5 and o['x0'] > w['x1'] + 2 for o in body)]
        if empty:
            blanks = [(w['x1'] + 30, W - 45, w['bottom'] + 4, 18) for w in sorted(empty, key=lambda w: w['top'])]
    if not blanks:
        # "Read and choose": circle a or b on each numbered line.
        if items and all(re.match(r'^[a-d]\s', it) for it in items):
            fields = []
            for n, it in enumerate(items, 1):
                num = next((w for w in body if w['text'] == str(n) and w['x0'] < lx + 40), None)
                if not num:
                    return []
                opts = sorted([w for w in body if re.fullmatch(r'[a-d]', w['text']) and abs(w['top'] - num['top']) < 8],
                              key=lambda w: w['x0'])
                opts = [w for w in opts if abs(w['top'] - num['top']) < 8]
                if len(opts) < 2:
                    return []
                fields += [circle_field(w, W, H, w['text'] if w['text'] == it[0] else '') for w in opts]
            return fields
        return choice_fields(layout, act, items, used)
    # Category labels printed on the page ("Entertainment:") are not part of what goes in the boxes.
    printed = {clean_word(w['text']) for w in ws}
    items = [' '.join(t for t in it.split() if not (t.endswith(':') and clean_word(t) in printed)) for it in items]
    items = [OWN_ANSWERS.sub('', it).strip() for it in items]
    phrases = page_phrases(ws)
    fields = []
    if len(items) > 1:
        rows = rows_of(blanks)
        if len(rows) >= len(items):
            groups = [sum(g, []) for g in cluster_rows(rows, len(items))]
        elif len(blanks) % len(items) == 0:
            per = len(blanks) // len(items)
            groups = [blanks[i:i + per] for i in range(0, len(blanks), per)]
        else:
            groups = [[b] for b in blanks]
            items = items[:len(blanks) - 1] + [' '.join(items[len(blanks) - 1:])] if len(items) > len(blanks) else items
        for n, g in enumerate(groups):
            parts = smart_split(items[n], len(g), phrases) if n < len(items) else []
            fields += [blank_field(b, W, H, parts[i] if i < len(parts) else '') for i, b in enumerate(g)]
    else:
        parts = smart_split(items[0], len(blanks), phrases)
        fields = [blank_field(b, W, H, parts[i] if i < len(parts) else '') for i, b in enumerate(blanks)]
    for b in blanks_for(layout, act):
        used.add(b)
    for c in cells:
        used.add(c)
    if not any(f['text'] for f in fields):
        return []
    return fields


def tick_field(b, W, H, text):
    f = square_field(b, W, H, text)
    f['kind'] = 'tick'
    return f


def circle_field(w, W, H, text):
    px, py = 6, 3
    return {'x': round((w['x0'] - px) / W * 100, 1), 'y': round((w['top'] - py) / H * 100, 1),
            'w': round((w['x1'] - w['x0'] + 2 * px) / W * 100, 1), 'h': round((w['bottom'] - w['top'] + 2 * py) / H * 100, 1),
            'text': text, 'kind': 'circle'}


def match_lines(layout, act, items):
    """Matching activities ("1 c 2 e..."): a line from the dot by each number to the dot by its letter."""
    if not items or not all(re.fullmatch(r'[a-h]', it) for it in items) or not layout['dots']:
        return []
    x0, x1, top, bottom = region(layout, act)
    dots = [d for d in layout['dots'] if x0 <= d[0] <= x1 and top < d[1] < bottom]
    labels = {t: (x, y) for t, x, y in layout['labels'] if x0 <= x <= x1 and top < y < bottom}

    def nearest(label, free):
        if label not in labels:
            return None
        lx, ly = labels[label]
        best = min(free, key=lambda d: abs(d[0] - lx) * 2 + abs(d[1] - ly), default=None)
        if best and abs(best[0] - lx) < 40 and abs(best[1] - ly) < 130:
            return best
        return None

    free = list(dots)
    ends = []
    for n, it in enumerate(items, 1):
        a = nearest(str(n), free)
        if not a:
            return []
        free.remove(a)
        ends.append([a, it])
    for e in ends:
        b = nearest(e[1], free)
        if not b:
            return []
        free.remove(b)
        e[1] = b
    W, H = layout['W'], layout['H']
    return [{'x1': round(a[0] / W * 100, 1), 'y1': round(a[1] / H * 100, 1),
             'x2': round(b[0] / W * 100, 1), 'y2': round(b[1] / H * 100, 1)} for a, b in ends]


def is_pair(g):
    ws_ = OPTION_WORDS[g[3]]
    return len(ws_) == 2 and (clean_word(ws_[0]['text']), clean_word(ws_[1]['text'])) in PAIRS


def write_in_groups(layout, page, used, prefix):
    """Write-in boxes (no answer) for blanks and answer squares that no answer was matched to, one group per activity."""
    W, H = layout['W'], layout['H']
    groups = []

    def add(name, blanks, squares, opts=(), cells=()):
        fields = [blank_field(b, W, H, '') for b in blanks] + [square_field(c, W, H, '') for c in cells]
        fields += [tick_field(b, W, H, '') if b[1] - b[0] < 16 else square_field(b, W, H, '') for b in squares]
        fields += [circle_field(w, W, H, '') for g in opts for w in OPTION_WORDS[g[3]]]
        for b in blanks + squares + list(opts) + list(cells):
            used.add(b)
        if fields:
            f0 = fields[0]
            groups.append({'page': page, 'x': round(max(2, f0['x'] - 3), 1), 'y': round(f0['y'] + f0['h'] / 2, 1),
                           'type': 'answer', 'label': '', 'title': f'{prefix} page {page} · {name} write-in'.strip(),
                           'text': '', 'fields': fields})

    for letter in sorted(layout['letters'], key=lambda k: layout['letters'][k][1]):
        add(letter, [b for b in blanks_for(layout, letter) if b not in used],
            [b for b in blanks_for(layout, letter, 'squares') if b not in used],
            [g for g in blanks_for(layout, letter, 'options') if g not in used and is_pair(g)],
            [c for c in blanks_for(layout, letter, 'cells') if c not in used])
    add('page', [b for b in layout['blanks'] if b not in used], [b for b in layout['squares'] if b not in used],
        [g for g in layout['options'] if g not in used and is_pair(g)], [c for c in layout['cells'] if c not in used])
    return groups


def btn_w(label):
    """Rough button width in PDF points (buttons scale with the page): icon, plus about 10pt a letter."""
    return 34 + (8 + 10 * len(label) if label else 0)


def letter_rows(layout, lx, ly):
    """Tops of the instruction lines that belong to the letter badge at (lx, ly) (one or two lines)."""
    near = sorted({round(w['top'], 1) for w in layout['words'] if lx + 5 < w['x0'] < lx + 60 and ly - 10 <= w['top'] <= ly + 14})
    rows = []
    for t in near:
        if not rows or t - rows[-1] > 6:
            rows.append(t)
    return rows or [ly]


def line_end(layout, x, top):
    """Right end (x) of the line of text that starts at (x, top); stops at a column gap."""
    row = sorted((w for w in layout['words'] if abs(w['top'] - top) < 6 and w['x0'] >= x - 2), key=lambda w: w['x0'])
    end = x
    for w in row:
        if w['x0'] - end > 30 and end > x:
            break
        end = max(end, w['x1'])
    return end


def place_after(layout, x_end, top, width, taken):
    """Centre (in %) of a button placed just after x_end on the line at <top>, without covering other buttons."""
    W, H = layout['W'], layout['H']
    cx = x_end + 5 + width / 2
    for (tx, ty, tw) in taken:
        if abs(ty - top) < 14 and abs(tx - cx) < (tw + width) / 2 + 3:
            cx = tx + (tw + width) / 2 + 4
    if cx + width / 2 > W - 3:
        return None
    taken.append((cx, top, width))
    return round(cx / W * 100, 1), round((top + 6) / H * 100, 1)


def instruction_lines(layout, word):
    """Lines that start with <word> (e.g. 'Listen'), as (x, top), top to bottom."""
    return sorted(((w['x0'], w['top']) for w in layout['words'] if w['text'] == word), key=lambda p: p[1])


def find_anchors(layout, acts):
    """Activities whose letter isn't printed as text (e.g. 'I', 'Word Study', or a lone answer key):
    use an instruction line without a letter, between the neighbouring letters or under the heading."""
    letters = layout['letters']
    free = [s for s in layout['starts'] if not any(abs(s[1] - y) < 12 for _, y in letters.values())]
    for act in acts:
        if act in letters or not free:
            continue
        lo, hi = -1, layout['H']
        if len(act) == 1:
            before = [y for k, (x, y) in letters.items() if len(k) == 1 and k < act]
            after = [y for k, (x, y) in letters.items() if len(k) == 1 and k > act]
            lo = max(before) if before else -1
            hi = min(after) if after else layout['H']
        else:
            head = layout['headings'].get({'Word Study': 'Word', 'Word': 'Word', 'Writing Study': 'Writing', 'Writing': 'Writing'}.get(act, ''))
            if head is not None:
                lo = head
                later = [v for v in layout['headings'].values() if v > head]
                hi = min(later) if later else layout['H']
        pick = next((s for s in free if lo < s[1] < hi), None) or (free[0] if len(act) == 1 or act == 'Key' else None)
        if pick:
            free.remove(pick)
            letters[act] = (pick[0], pick[1] + 6)


def build(answers, layouts, tracks=None, title_prefix='', videos=None, audio_files=None):
    hotspots = []
    boxes = 0
    write_ins = [0]
    n_lines = [0]
    for page in sorted(set(answers) | set(tracks or {}) | set(videos or {}) | set(layouts)):
        layout = layouts.get(page)
        used = set()
        smart = bool(layout and layout.get('words'))
        taken = []
        spare = 0
        audio_n = 0

        def stack():
            nonlocal audio_n
            pos = (5, 8 + audio_n * 7)
            audio_n += 1
            return pos

        # Audio first: next to its printed track badge, else after a "Listen" line without a badge.
        free_listen = []
        if smart:
            badge_rows = [b[2] for b in layout['badges'].values()]
            free_listen = [(x, t) for x, t in instruction_lines(layout, 'Listen')
                           if not any(abs(t - bt) < 8 for bt in badge_rows)]
        for tr in (tracks or {}).get(page, []):
            pos, label = None, tr
            if smart and tr in layout['badges']:
                bx0, bx1, btop, _ = layout['badges'][tr]
                pos = place_after(layout, bx1, btop - 2, btn_w(''), taken)
                label = ''
            elif smart and free_listen:
                x, t = free_listen.pop(0)
                pos = place_after(layout, line_end(layout, x, t), t, btn_w(tr), taken)
            pos = pos or stack()
            f = (audio_files or {}).get(tr, f'audio/{tr}.mp3')
            hs = {'page': page, 'x': pos[0], 'y': pos[1], 'type': 'audio', 'file': f, 'label': label, 'title': f'Track {tr}'}
            if tr in (READ_ALONG or {}):
                hs['video'] = READ_ALONG[tr]
            hotspots.append(hs)
        for v in (videos or {}).get(page, []):
            pos = None
            if smart and layout['watch']:
                x, t = layout['watch']
                pos = place_after(layout, line_end(layout, x, t), t, btn_w('Video'), taken)
            pos = pos or stack()
            hotspots.append({'page': page, 'x': pos[0], 'y': pos[1], 'type': 'video',
                             'file': f'video/{v}.mp4', 'label': 'Video', 'title': v.replace('-', ' ').title()})

        if smart:
            find_anchors(layout, [act for act, _ in answers.get(page, [])])
        for act, text in answers.get(page, []):
            if not re.search(r'[A-Za-z0-9✓✗?!]', text):
                continue  # the answer is a picture or a mark that the text can't show
            pos = None
            if layout and act in layout['letters']:
                lx, ly = layout['letters'][act]
                if smart:
                    rows = letter_rows(layout, lx, ly)
                    label0 = act if len(act) == 1 else ({'Word Study': 'Word', 'Writing Study': 'Writing'}.get(act, act[:10]) if act else 'Key')
                    # After the longest line, centred on the instruction; if that doesn't fit, after the last line.
                    end = max(line_end(layout, lx + 5, r) for r in rows)
                    pos = place_after(layout, end, sum(rows) / len(rows), btn_w(label0), taken)
                    if not pos and len(rows) > 1:
                        pos = place_after(layout, line_end(layout, lx + 5, rows[-1]), rows[-1] + 8, btn_w(label0), taken)
                if not pos:
                    pos = (round(max(2.5, (lx - 22) / layout['W'] * 100), 1), round((ly + 7) / layout['H'] * 100, 1))
            if not pos:
                pos = (95, 8 + spare * 7)
                spare += 1
            label = act if len(act) == 1 else ({'Word Study': 'Word', 'Writing Study': 'Writing'}.get(act, act[:10]) if act else 'Key')
            h = {'page': page, 'x': pos[0], 'y': pos[1], 'type': 'answer', 'label': label,
                 'title': f'{title_prefix} page {page} · {act}'.strip() if act else f'{title_prefix} page {page}'.strip(),
                 'text': text}
            # Answer boxes over the activity's blanks (or answer squares), when the answers can be matched to them.
            if layout and act in layout['letters']:
                lines = match_lines(layout, act, split_items(text))
                if lines:
                    h['lines'] = lines
                    n_lines[0] += 1
                fields = match_fields(layout, act, split_items(text), used)
                if not fields and not lines:
                    fields = fallback_fields(layout, act, text, used)
                if fields:
                    h['fields'] = fields
                    boxes += len(fields)
            hotspots.append(h)
        # Every blank left over gets a write-in box with no answer (students' own answers, examples...).
        if layout:
            extra = write_in_groups(layout, page, used, title_prefix)
            boxes += sum(len(g['fields']) for g in extra)
            write_ins[0] += sum(len(g['fields']) for g in extra)
            hotspots.extend(extra)
    kinds = {}
    for h in hotspots:
        for f in h.get('fields', []):
            kinds[f.get('kind', 'text')] = kinds.get(f.get('kind', 'text'), 0) + 1
    print(f'  boxes by kind {kinds}; {write_ins[0]} are write-in only (no answer); {n_lines[0]} matching activities with lines')
    return hotspots, boxes


READ_ALONG = {}
BOOK_DIR = None


def audio_file_map(folder, ext='.mp3'):
    """{'1-02': 'audio/Unit_1/Track_1-02_Words.mp3'} for every file under <folder>, by the track number in its name.
    <folder> is inside the book folder; the paths returned are relative to the book folder."""
    out = {}
    if not folder or not os.path.isdir(folder):
        return out
    for root, _, files in os.walk(folder):
        for f in files:
            m = re.search(r'(\d-\d{2})', f)
            if m and f.lower().endswith(ext):
                rel = os.path.relpath(os.path.join(root, f), BOOK_DIR or os.path.dirname(folder.rstrip('/')))
                out.setdefault(m.group(1), rel.replace(os.sep, '/'))
    return out


def video_pages(sb_text_pages):
    """Pages that say 'Watch the video' -> video/unit-N.mp4."""
    out = {}
    for p, (unit, text) in sb_text_pages.items():
        if re.search(r'Watch the video', text) and unit:
            out.setdefault(p, []).append(f'unit-{unit}')
    return out


def main():
    args = sys.argv[1:]
    opts = {}
    keys = ('--workbook', '--student-book', '--student-book-text', '--audio', '--read-along')
    while any(k in args for k in keys):
        for key in keys:
            if key in args:
                i = args.index(key)
                opts[key] = args[i + 1]
                del args[i:i + 2]
    tg_path, out_dir = args
    # Read-along videos (one per track, e.g. video/read-along/U1_1-02_Words.mp4) open from the audio player.
    global BOOK_DIR
    if opts.get('--audio'):
        BOOK_DIR = os.path.dirname(opts['--audio'].rstrip('/'))  # the Student Book's folder
    rel = audio_file_map(opts.get('--read-along'), '.mp4')
    READ_ALONG.update(rel)
    with pdfplumber.open(tg_path) as tg:
        sb_text = sb_pages_from_text(opts.get('--student-book-text'))
        sb = sb_answers(tg, sb_text)
        wb = wb_answers(tg)
        tracks = audio_tracks(tg)
    videos = video_pages(sb_text)
    for name, answers, tr, vids, pdf_path, prefix in (
        ('Student Book', sb, tracks, videos, opts.get('--student-book'), 'SB'),
        ('Workbook', wb, None, None, opts.get('--workbook'), 'WB'),
    ):
        hotspots, boxes = build(answers, page_layouts(pdf_path), tr, prefix, vids,
                                audio_file_map(opts.get('--audio')) if name == 'Student Book' else None)
        folder = os.path.join(out_dir, name)
        os.makedirs(folder, exist_ok=True)
        with open(os.path.join(folder, 'book.json'), 'w', encoding='utf8') as f:
            json.dump({'title': f'Bridging Course 1 {name}', 'shelf': 'Bridging Course', 'level': 'Level 1',
                       'hotspots': hotspots}, f, ensure_ascii=False, indent=2)
            f.write('\n')
        kinds = {}
        for h in hotspots:
            kinds[h['type']] = kinds.get(h['type'], 0) + 1
        print(f'{name}: {kinds}, {boxes} answer boxes, on {len({h["page"] for h in hotspots})} pages')


if __name__ == '__main__':
    main()
