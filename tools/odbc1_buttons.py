"""Make book.json files with answer and audio buttons for the ODBC1 Student Book and Workbook.

It reads the academy's own Teacher's Guide PDF:
  - "Answer Key" boxes in each lesson  -> answer buttons in the Student Book
  - "Workbook Answer Key" pages         -> answer buttons in the Workbook
  - "Audio for this unit" tables        -> audio buttons in the Student Book

Run (needs pdfplumber):  python3 tools/odbc1_buttons.py TEACHERS_GUIDE.pdf OUT_DIR [--workbook WB.pdf] [--student-book SB.pdf]
With a book's PDF, buttons are placed next to the matching activity letter (A, B, C...).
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
            for w in words(page):
                if re.fullmatch(r'[A-N]', w['text']) and 'Bold' in w['fontname'] and 10 <= w['size'] <= 12.5:
                    letters.setdefault(w['text'], (w['x0'], w['top']))
            blanks = [(r['x0'], r['x1'], r['top']) for r in page.rects
                      if r['height'] < 2 and 35 < r['width'] < page.width * 0.6 and r['top'] < page.height - 60]
            blanks += [(l['x0'], l['x1'], l['top']) for l in page.lines
                       if abs(l['top'] - l['bottom']) < 1.5 and 35 < l['x1'] - l['x0'] < page.width * 0.6 and l['top'] < page.height - 60]
            # Small answer squares (for matching activities): bottom edge stored like a blank line.
            squares = [(r['x0'], r['x1'], r['bottom']) for r in page.rects
                       if 12 <= r['width'] <= 30 and 12 <= r['height'] <= 30 and abs(r['width'] - r['height']) < 4]
            out[i + 1] = {'letters': letters, 'blanks': blanks, 'squares': squares, 'W': page.width, 'H': page.height}
    return out


def split_items(text):
    """'1 family 2 friend' -> ['family', 'friend'] (same rule as the reader's box tool)."""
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


def build(answers, layouts, tracks=None, title_prefix='', videos=None):
    hotspots = []
    boxes = 0
    for page in sorted(set(answers) | set(tracks or {}) | set(videos or {})):
        layout = layouts.get(page)
        spare = 0
        for act, text in answers.get(page, []):
            if not re.search(r'[A-Za-z✓✗?!]', text):
                continue  # the answer is a picture or a mark that the text can't show
            if layout and act in layout['letters']:
                lx, ly = layout['letters'][act]
                x, y = round(max(2.5, (lx - 22) / layout['W'] * 100), 1), round((ly + 7) / layout['H'] * 100, 1)
            else:
                x, y = 95, 8 + spare * 7
                spare += 1
            label = act if len(act) == 1 else ({'Word Study': 'Word', 'Writing Study': 'Writing'}.get(act, act[:10]) if act else 'Key')
            h = {'page': page, 'x': x, 'y': y, 'type': 'answer', 'label': label,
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
        n = 0
        for tr in (tracks or {}).get(page, []):
            hotspots.append({'page': page, 'x': 5, 'y': 8 + n * 7, 'type': 'audio',
                             'file': f'audio/{tr}.mp3', 'label': tr, 'title': f'Track {tr}'})
            n += 1
        for v in (videos or {}).get(page, []):
            hotspots.append({'page': page, 'x': 5, 'y': 8 + n * 7, 'type': 'video',
                             'file': f'video/{v}.mp4', 'label': 'Video', 'title': v.replace('-', ' ').title()})
            n += 1
    return hotspots, boxes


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
    while '--workbook' in args or '--student-book' in args or '--student-book-text' in args:
        for key in ('--workbook', '--student-book', '--student-book-text'):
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
        hotspots, boxes = build(answers, page_layouts(pdf_path), tr, prefix, vids)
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
