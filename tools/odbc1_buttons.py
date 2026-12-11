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
            um = re.search(r'Unit (\d+)', s)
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


def letter_positions(pdf_path):
    """{pdf_page: {letter: (x%, y%)}} for activity letters (bold single capital letters at size ~11)."""
    if not pdf_path:
        return {}
    out = {}
    with pdfplumber.open(pdf_path) as pdf:
        for i, page in enumerate(pdf.pages):
            found = {}
            for w in words(page):
                if re.fullmatch(r'[A-N]', w['text']) and 'Bold' in w['fontname'] and 10 <= w['size'] <= 12.5:
                    found.setdefault(w['text'], (w['x0'], w['top']))
            out[i + 1] = {k: (round(max(2.5, (x - 22) / page.width * 100), 1), round((y + 7) / page.height * 100, 1))
                          for k, (x, y) in found.items()}
    return out


def build(answers, positions, tracks=None, title_prefix=''):
    hotspots = []
    for page in sorted(set(answers) | set(tracks or {})):
        pos = positions.get(page, {})
        spare = 0
        for act, text in answers.get(page, []):
            if act in pos:
                x, y = pos[act]
            else:
                x, y = 95, 8 + spare * 7
                spare += 1
            if not re.search(r'[A-Za-z✓✗?!]', text):
                continue  # the answer is a picture or a mark that the text can't show
            label = act if len(act) == 1 else ({'Word Study': 'Word', 'Writing Study': 'Writing'}.get(act, act[:10]) if act else 'Key')
            hotspots.append({'page': page, 'x': x, 'y': y, 'type': 'answer', 'label': label,
                             'title': f'{title_prefix} page {page} · {act}'.strip() if act else f'{title_prefix} page {page}'.strip(),
                             'text': text})
        for n, tr in enumerate((tracks or {}).get(page, [])):
            hotspots.append({'page': page, 'x': 5, 'y': 8 + n * 7, 'type': 'audio',
                             'file': f'audio/{tr}.mp3', 'label': tr, 'title': f'Track {tr}'})
    return hotspots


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
    for name, answers, tr, pdf_path, prefix in (
        ('Student Book', sb, tracks, opts.get('--student-book'), 'SB'),
        ('Workbook', wb, None, opts.get('--workbook'), 'WB'),
    ):
        hotspots = build(answers, letter_positions(pdf_path), tr, prefix)
        folder = os.path.join(out_dir, name)
        os.makedirs(folder, exist_ok=True)
        with open(os.path.join(folder, 'book.json'), 'w', encoding='utf8') as f:
            json.dump({'title': f'Bridging Course 1 {name}', 'shelf': 'Bridging Course', 'level': 'Level 1',
                       'hotspots': hotspots}, f, ensure_ascii=False, indent=2)
            f.write('\n')
        kinds = {}
        for h in hotspots:
            kinds[h['type']] = kinds.get(h['type'], 0) + 1
        print(f'{name}: {kinds} on {len({h["page"] for h in hotspots})} pages')


if __name__ == '__main__':
    main()
