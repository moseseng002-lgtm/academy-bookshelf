"""Add a unit list ("units") to a book's book.json, for the reader's Units menu and the Switch book button.

It reads the page footers of the PDF ("Unit 3", "Big Question 3") to find where each unit starts,
and the "BIG QUESTION 3 ... ?" heading for the unit's name.

    python3 tools/add_units.py "path/to/Book folder"            # shows what it found
    python3 tools/add_units.py "path/to/Book folder" --write    # saves it into book.json
"""
import argparse
import json
import os
import re
import sys

import pdfplumber

FOOTER = re.compile(r'(?:Unit|Big Question) ?(\d{1,2})(?!\d)')
QUESTION = r'BIG QUESTION\s*{n}\s*[·|]?\s*(.{{4,90}}?\?)'


def find_units(pdf_path):
    starts, texts = {}, {}
    with pdfplumber.open(pdf_path) as pdf:
        for i, page in enumerate(pdf.pages):
            lines = (page.extract_text() or '').split('\n')
            texts[i + 1] = ' '.join(lines)
            if not lines or 'Contents' in ' '.join(lines[:2]):
                continue
            m = FOOTER.search(' '.join(lines[-2:]))
            if m:
                n = int(m.group(1))
                if n not in starts and (not starts or n > max(starts)):
                    starts[n] = i + 1
    units = []
    for n, page in sorted(starts.items()):
        title = f'Unit {n}'
        for p in range(page, page + 3):
            q = re.search(QUESTION.format(n=n), texts.get(p, ''))
            if q:
                title += ' · ' + re.sub(r'\s+', ' ', q.group(1)).strip()
                break
        units.append({'title': title, 'page': page})
    return units


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('book_folder')
    ap.add_argument('--write', action='store_true', help='save the units into book.json')
    ap.add_argument('--titles-from', metavar='OTHER_BOOK_FOLDER',
                    help='use the unit names from the other book (for example the Student Book for its Workbook)')
    args = ap.parse_args()
    json_path = os.path.join(args.book_folder, 'book.json')
    config = json.load(open(json_path, encoding='utf-8')) if os.path.exists(json_path) else {}
    pdf = config.get('pdf') or sorted(f for f in os.listdir(args.book_folder) if f.lower().endswith('.pdf'))[0]
    units = find_units(os.path.join(args.book_folder, pdf))
    if args.titles_from:
        other = json.load(open(os.path.join(args.titles_from, 'book.json'), encoding='utf-8')).get('units') or []
        names = {re.match(r'Unit (\d+)', u['title']).group(1): u['title'] for u in other if re.match(r'Unit (\d+)', u['title'])}
        for u in units:
            n = re.match(r'Unit (\d+)', u['title']).group(1)
            u['title'] = names.get(n, u['title'])
    for u in units:
        print(f"p{u['page']:>4}  {u['title']}")
    if not units:
        sys.exit('No units found.')
    if args.write:
        config['units'] = units
        with open(json_path, 'w', encoding='utf-8') as f:
            json.dump(config, f, ensure_ascii=False, indent=2)
            f.write('\n')
        print(f'Saved {len(units)} units in {json_path}')


if __name__ == '__main__':
    main()
