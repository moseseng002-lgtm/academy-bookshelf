"""Make book.json files for the ODBC6 Student Book and Workbook (Bridging Course 6).

It reads the "SB/WB Answer Key and Scripts" PDF:
  - "pN L answer" lines  -> answer buttons and answer boxes (like the ODBC1 script)
  - "Listening N (SB p. X C-D)" scripts -> a "Script" button for the teacher on that page
and the book PDFs:
  - "♫ Teacher" / "♫ Script" badges -> sound buttons (audio/Unit_1/Track_1-03_Listening.mp3 ...), grey until recorded
  - "♫ Video" badges -> video buttons (video/unit-1.mp4 ...)

Run (needs pdfplumber):
  python3 tools/odbc6_buttons.py KEY.pdf OUT_DIR --student-book SB.pdf --workbook WB.pdf [--audio-manifest tracks.json]
"""
import json
import os
import re
import sys

import pdfplumber

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import odbc1_buttons as base  # noqa: E402  (same page design, so the same layout reader works)

base.LETTER_SIZE = (8, 12.5)  # ODBC6 prints smaller activity letters


def read_key(path):
    """Return ({'sb': {page: [(letter, text)]}, 'wb': {...}}, [script dicts])."""
    answers = {'sb': {}, 'wb': {}}
    scripts = []
    book, unit, cur, script = None, 0, None, None
    with pdfplumber.open(path) as pdf:
        for page in pdf.pages:
            for ln in (page.extract_text() or '').split('\n'):
                s = ln.strip()
                head = re.match(r'^Unit (\d+) · .*?(Student Book Answer Key|Student Book Audio Scripts|Workbook Answer Key)$', s)
                if head:
                    unit = int(head.group(1))
                    book = {'Student Book Answer Key': 'sb', 'Workbook Answer Key': 'wb'}.get(head.group(2), 'scripts')
                    cur = script = None
                    continue
                if s.startswith('Oxford Discover Bridging Course') or s.startswith('There is no recording'):
                    continue
                if book in ('sb', 'wb'):
                    m = re.match(r'^p(\d+) ([A-N]) (.*)$', s)
                    if m:
                        cur = [int(m.group(1)), m.group(2), m.group(3)]
                        answers[book].setdefault(cur[0], []).append(cur)
                    elif cur:
                        cur[2] += ' ' + s
                elif book == 'scripts':
                    m = re.match(r'^(Listening \d+) \(SB p\. (\d+) ([A-N])', s)
                    if m:
                        script = {'unit': unit, 'name': m.group(1), 'page': int(m.group(2)), 'letter': m.group(3), 'text': ''}
                        scripts.append(script)
                    elif script:
                        script['text'] += ('\n' if re.match(r'^(\d+ )?[A-Z][\w. ]*:', s) and script['text'] else ' ') + s
    out = {}
    for b, pages in answers.items():
        out[b] = {}
        for p, items in pages.items():
            for _, letter, text in items:
                text = ' '.join(text.split()).strip()
                if re.match(r"^students' own answers?\.?$", text, re.I) or re.fullmatch(r"(\d+ Students' own answers\.?\s*)+", text):
                    continue  # nothing to show; the blanks still get write-in boxes
                out[b].setdefault(p, []).append((letter, text))
    return out, scripts


def music_badges(pdf_path):
    """{page: [(kind, letter, (x0, x1, top, bottom))]} for the "♫ Teacher / Script / Video" badges."""
    found = {}
    with pdfplumber.open(pdf_path) as pdf:
        for i, page in enumerate(pdf.pages):
            ws = base.words(page)
            letters = [(w['text'], w['top']) for w in ws
                       if re.fullmatch(r'[A-N]', w['text']) and 'Bold' in w['fontname'] and 8 <= w['size'] <= 12.5]
            for k, w in enumerate(ws[:-1]):
                nxt = ws[k + 1]
                if w['text'] == '♫' and nxt['text'] in ('Teacher', 'Script', 'Video'):
                    above = [(t, y) for t, y in letters if y < w['top'] + 14]
                    letter = min(above, key=lambda a: abs(a[1] - w['top']))[0] if above else ''
                    found.setdefault(i + 1, []).append((nxt['text'], letter, (w['x0'], nxt['x1'], w['top'], w['bottom'])))
    return found


def unit_of_pages(pdf_path):
    units, last = {}, 0
    with pdfplumber.open(pdf_path) as pdf:
        for i, page in enumerate(pdf.pages):
            m = re.search(r'Unit ?(\d+)', ' '.join((page.extract_text() or '').split('\n')[-2:]))
            last = int(m.group(1)) if m else last
            units[i + 1] = last
    return units


# Track numbers (agreed with the audio recordings): per unit N, with p = the unit's opener page (7, 21, 35 ... 119),
# N-01 Words = p+1 A, N-02 Words = p+8 A, N-03 Listening = p+8 C and D, N-04 Words = p+9 E,
# N-05 Listening = p+9 G and H, N-06 Speaking = p+10 I. Files: audio/Unit_N/Track_N-NN_Name.mp3
TRACK_RULES = [(1, 'A', 1, 'Words'), (8, 'A', 2, 'Words'), (8, 'C', 3, 'Listening'), (8, 'D', 3, 'Listening'),
               (9, 'E', 4, 'Words'), (9, 'G', 5, 'Listening'), (9, 'H', 5, 'Listening'), (10, 'I', 6, 'Speaking')]


def track_for(page, letter, manifest=None):
    """('1-03', 'audio/Unit_1/Track_1-03_Listening.mp3') for a sound badge, or None."""
    for t in manifest or []:
        if t.get('page') == page and letter in t.get('letters', []):
            return t['track'], t['file']
    for n in range(1, 10):
        opener = 7 + 14 * (n - 1)
        for off, let, k, nm in TRACK_RULES:
            if page == opener + off and letter == let:
                tr = f'{n}-{k:02d}'
                return tr, f'audio/Unit_{n}/Track_{tr}_{nm}.mp3'
    return None


def load_manifest(path):
    """The audio thread's tracks.json, if it is there: file paths in it are made relative to the book folder."""
    if not path or not os.path.exists(path):
        return []
    data = json.load(open(path, encoding='utf8'))
    items = data.get('tracks', data) if isinstance(data, dict) else data
    out = []
    for t in items:
        f = str(t.get('file', '')).replace('\\', '/')
        f = 'audio/' + f.split('/audio/', 1)[1] if '/audio/' in f else (f if f.startswith('audio/') else 'audio/' + f)
        pages = t.get('pages') or [t.get('page')]
        for pg in pages:
            out.append({'page': pg, 'letters': t.get('letters', []), 'track': t.get('track'), 'file': f})
    return out


MANIFEST = []


def make(name, prefix, answers, pdf_path, scripts=None):
    layouts = base.page_layouts(pdf_path)
    badges = music_badges(pdf_path)
    units = unit_of_pages(pdf_path)
    tracks, files, videos = {}, {}, {}
    for page, items in badges.items():
        for kind, letter, box in items:
            if kind == 'Video':
                videos.setdefault(page, []).append(f'unit-{units.get(page) or 1}')
                continue
            known = track_for(page, letter, MANIFEST)
            tid = f'{known[0]}{letter}' if known else f'p{page:03d}-{letter or "x"}'
            tracks.setdefault(page, []).append(tid)
            files[tid] = known[1] if known else f'audio/{tid}.mp3'
            layouts[page]['badges'][tid] = box
    hotspots, boxes = base.build(answers, layouts, tracks, prefix, videos, files)
    # Video buttons: next to their "♫ Video" badge.
    for h in hotspots:
        if h['type'] == 'video':
            b = next((bx for k, _, bx in badges.get(h['page'], []) if k == 'Video'), None)
            if b:
                L = layouts[h['page']]
                h['x'], h['y'] = round((b[1] + 26) / L['W'] * 100, 1), round((b[2] + 3) / L['H'] * 100, 1)
        if h['type'] == 'audio':
            h['label'] = ''
            m = re.search(r'Track_(\d-\d\d)', h['file'])
            h['title'] = f'Track {m.group(1)}' if m else 'Listen'
    # Script buttons for the teacher, next to the listening activity's sound button.
    for sc in scripts or []:
        known = track_for(sc['page'], sc['letter'], MANIFEST)
        tid = f'{known[0]}{sc["letter"]}' if known else f'p{sc["page"]:03d}-{sc["letter"]}'
        snd = next((h for h in hotspots if h['type'] == 'audio' and h['page'] == sc['page'] and h['file'] == files.get(tid)), None)
        x, y = (snd['x'] + 7, snd['y']) if snd else (95, 8)
        # Make room: move an answer button that sits where the Script button goes a little to the right.
        for h in hotspots:
            if h['page'] == sc['page'] and h['type'] == 'answer' and abs(h['y'] - y) < 2.5 and x - 6 < h['x'] < x + 12:
                h['x'] = round(min(96, x + 13), 1)
        hotspots.append({'page': sc['page'], 'x': round(min(x, 95), 1), 'y': y, 'type': 'answer', 'label': 'Script',
                         'title': f'{sc["name"]} script (read it aloud twice)', 'text': sc['text'].strip()})
    return {'title': f'Bridging Course 6 {name}', 'shelf': 'Bridging Course', 'level': 'Level 6',
            'hotspots': hotspots}, boxes


def main():
    args = sys.argv[1:]
    opts = {}
    for key in ('--student-book', '--workbook', '--audio-manifest'):
        if key in args:
            i = args.index(key)
            opts[key] = args[i + 1]
            del args[i:i + 2]
    key_path, out_dir = args
    MANIFEST.extend(load_manifest(opts.get('--audio-manifest')))
    answers, scripts = read_key(key_path)
    for name, b, prefix, pdf_path, sc in (('Student Book', 'sb', 'SB', opts.get('--student-book'), scripts),
                                          ('Workbook', 'wb', 'WB', opts.get('--workbook'), None)):
        if not pdf_path:
            continue
        book, boxes = make(name, prefix, answers[b], pdf_path, sc)
        folder = os.path.join(out_dir, name)
        os.makedirs(folder, exist_ok=True)
        with open(os.path.join(folder, 'book.json'), 'w', encoding='utf8') as f:
            json.dump(book, f, ensure_ascii=False, indent=2)
            f.write('\n')
        kinds = {}
        for h in book['hotspots']:
            kinds[h['type']] = kinds.get(h['type'], 0) + 1
        print(f'{name}: {kinds}, {boxes} answer boxes')


if __name__ == '__main__':
    main()
