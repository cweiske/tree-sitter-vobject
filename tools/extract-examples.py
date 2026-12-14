#!/usr/bin/env python3
"""Extract vobject examples (outermost BEGIN:x ... END:x blocks) from RFC text files.

Usage: tools/extract-examples.py download/rfc*.txt -o examples/
"""
import argparse
import os
import re
import sys

BEGIN_RE = re.compile(r'^( *)BEGIN:([A-Za-z0-9-]+)\s*$', re.I)
END_RE = re.compile(r'^ *END:([A-Za-z0-9-]+)\s*$', re.I)
FOOTER_RE = re.compile(r'\[Page \d+\]\s*$')
HEADER_RE = re.compile(r'^RFC \d+ ')


def clean_lines(text):
    """Return lines with page breaks, headers and footers removed."""
    out = []
    for line in text.split('\n'):
        line = line.rstrip('\r')
        if '\f' in line or FOOTER_RE.search(line) or HEADER_RE.match(line):
            continue
        out.append(line.rstrip())
    return out


def extract(lines):
    """Yield (start_line, lines, problems) for each outermost block."""
    i = 0
    while i < len(lines):
        m = BEGIN_RE.match(lines[i])
        if not m:
            i += 1
            continue
        indent = len(m.group(1))
        start = i
        stack = []
        block = []
        problems = []
        j = i
        while j < len(lines):
            line = lines[j]
            if line == '':
                j += 1
                continue
            if len(line) - len(line.lstrip(' ')) < indent:
                problems.append('unterminated')
                break
            body = line[indent:]
            block.append(body)
            bm = BEGIN_RE.match(body)
            em = END_RE.match(body)
            if bm:
                stack.append(bm.group(2).upper())
            elif em:
                name = em.group(1).upper()
                if not stack or stack[-1] != name:
                    problems.append(f'mismatched END:{name}')
                    break
                stack.pop()
                if not stack:
                    break
            j += 1
        else:
            problems.append('unterminated')
        if any(l.strip() in ('...', '…') or l.strip().endswith('...') for l in block):
            problems.append('contains ellipsis')
        for l in block[1:]:
            # an unfolded line needs a colon, unless it visibly breaks
            # inside the parameter list and is folded onto the next line
            if not l.startswith((' ', '\t')) and ':' not in l \
                    and not l.endswith((';', '-', ',')):
                problems.append(f'line without colon: {l!r}')
        yield start, block, problems
        i = j + 1


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('files', nargs='+')
    ap.add_argument('-o', '--outdir', required=True)
    args = ap.parse_args()

    os.makedirs(args.outdir, exist_ok=True)
    for path in args.files:
        rfc = os.path.splitext(os.path.basename(path))[0]
        with open(path, encoding='utf-8', errors='replace') as f:
            lines = clean_lines(f.read())
        n = 0
        for start, block, problems in extract(lines):
            if len(block) < 2:
                # lone "BEGIN:VCARD" property examples, not objects
                continue
            n += 1
            comp = BEGIN_RE.match(block[0]).group(2).lower()
            ext = 'vcf' if comp == 'vcard' else 'ics'
            subdir = 'invalid' if problems else ''
            outdir = os.path.join(args.outdir, subdir)
            os.makedirs(outdir, exist_ok=True)
            name = f'{rfc}-{n:02d}-{comp}.{ext}'
            with open(os.path.join(outdir, name), 'w', encoding='utf-8', newline='\n') as f:
                f.write('\n'.join(block) + '\n')
            if problems:
                print(f'{name}: {", ".join(problems)}', file=sys.stderr)


if __name__ == '__main__':
    main()
