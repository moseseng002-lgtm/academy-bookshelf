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
                if re.fullmatch(r'[A-N]', w['text']) and 'Bold' in w['fontname'] and 10 <= w['size'] <= 12.5 and not joined:
                    letters.setdefault(w['text'], (w['x0'], w['top']))
            blanks = [(r['x0'], r['x1'], r['top']) for r in page.rects
                      if r['height'] < 2 and 35 < r['width'] < page.width * 0.6 and r['top'] < page.height - 60]
            blanks += [(l['x0'], l['x1'], l['top']) for l in page.lines
                       if abs(l['top'] - l['bottom']) < 1.5 and 35 < l['x1'] - l['x0'] < page.width * 0.6 and l['top'] < page.height - 60]
            # Small answer squares (for matching activities): bottom edge stored like a blank line.
            squares = [(r['x0'], r['x1'], r['bottom']) for r in page.rects
                       if 12 <= r['width'] <= 30 and 12 <= r['height'] <= 30 and abs(r['width'] - r['height']) < 4]
            # Answer squares drawn as outlined rounded boxes (curves with a dark outline).
            for c in page.curves:
                w, h = c['x1'] - c['x0'], c['bottom'] - c['top']
                if c.get('stroke') and 14 <= w <= 34 and 14 <= h <= 34 and abs(w - h) < 8 and len(c['pts']) <= 26 \
                        and c['top'] < page.height - 60:  # rounded boxes, not drawings
                    sq = (c['x0'], c['x1'], c['bottom'])
                    if not any(abs(sq[0] - o[0]) < 3 and abs(sq[2] - o[2]) < 3 for o in squares):
                        squares.append(sq)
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
            out[i + 1] = {'letters': letters, 'blanks': blanks, 'squares': squares, 'W': page.width, 'H': page.height,
                          'words': ws, 'badges': badges, 'watch': watch, 'starts': starts, 'headings': headings}
    return out


def split_items(text):
    """'1 family 2 friend' -> ['family', 'friend'] (same rule as the reader's box tool)."""
    m = re.match(r'^\((?:from )?left to right\)\s*(.*)$', text.strip(), re.I)
    if m:
        return [p.strip() for p in re.split(r'[,;]\s*', m.group(1)) if p.strip()]
    parts = [p.strip().rstrip('.;,') for p in re.split(r'(?:^|\s+)\d+[.)]?\s+', text)]
    parts = [p for p in parts if p]
    return parts or [text.strip()]


def blanks_for(layout, letter, kind='blanks'):
    """The blank lines (or answer squares) that belong to activity <letter>, in reading order."""
    lx, ly = layout['letters'][letter]
    others = [(x, y) for k, (x, y) in layout['letters'].items() if k != letter]
    below_same_col = [y for x, y in others if abs(x - lx) < 40 and y > ly]
    bottom = min(below_same_col) if below_same_col else layout['H']
    right_cols = [x for x, y in others if x > lx + 100 and y < bottom and (y > ly - 200)]
    right = min(right_cols) if right_cols else layout['W']
    found = [b for b in layout[kind] if ly < b[2] < bottom and b[0] >= lx - 10 and b[1] <= right + 5]
    found.sort(key=lambda b: (round(b[2] / 8), b[0]))
    return found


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
    for page in sorted(set(answers) | set(tracks or {}) | set(videos or {})):
        layout = layouts.get(page)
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
            hotspots.append({'page': page, 'x': pos[0], 'y': pos[1], 'type': 'audio',
                             'file': f, 'label': label, 'title': f'Track {tr}'})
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
            # Answer boxes: only when the number of blanks matches the number of answers exactly.
            if layout and act in layout['letters']:
                items = split_items(text)
                W, H = layout['W'], layout['H']
                blanks = blanks_for(layout, act)
                squares = blanks_for(layout, act, 'squares')
                if len(items) > 1 and len(items) == len(blanks):
                    h['fields'] = [{'x': round(b[0] / W * 100, 1), 'y': round((b[2] - 19) / H * 100, 1),
                                    'w': round((b[1] - b[0]) / W * 100, 1), 'h': round(18 / H * 100, 1), 'text': it}
                                   for b, it in zip(blanks, items)]
                elif len(items) > 1 and len(items) == len(squares) and all(len(it) <= 3 for it in items):
                    h['fields'] = [{'x': round(b[0] / W * 100, 1), 'y': round((b[2] - (b[1] - b[0])) / H * 100, 1),
                                    'w': round((b[1] - b[0]) / W * 100, 1), 'h': round((b[1] - b[0]) / H * 100, 1), 'text': it}
                                   for b, it in zip(squares, items)]
                if 'fields' in h:
                    boxes += len(h['fields'])
            hotspots.append(h)
    return hotspots, boxes


def audio_file_map(folder):
    """{'1-02': 'audio/Unit_1/Track_1-02_Words.mp3'} for every mp3 under <folder> (the book's audio folder)."""
    out = {}
    if not folder or not os.path.isdir(folder):
        return out
    for root, _, files in os.walk(folder):
        for f in files:
            m = re.search(r'(\d-\d{2})', f)
            if m and f.lower().endswith('.mp3'):
                rel = os.path.relpath(os.path.join(root, f), os.path.dirname(folder.rstrip('/')))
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
    keys = ('--workbook', '--student-book', '--student-book-text', '--audio')
    while any(k in args for k in keys):
        for key in keys:
            if key in args:
                i = args.index(key)
                opts[key] = args[i + 1]
                del args[i:i + 2]
    tg_path, out_dir = args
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
