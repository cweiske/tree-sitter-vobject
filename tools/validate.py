#!/usr/bin/env python3
"""Validate vCard and iCalendar files against data/properties.json.

Uses the tree-sitter CLI to parse, so no Python bindings are needed.

Checks:
- syntax errors (ERROR and MISSING nodes)
- BEGIN/END name mismatch
- unknown components, and components in the wrong place
- unknown properties (X- names are always accepted)
- vCard: properties not defined in the vCard's VERSION
- iCalendar: properties not allowed in their component
- deprecated properties

Usage: tools/validate.py [--strict] FILE...
Exit status: 1 if there are errors (or warnings with --strict), else 0.
"""
import argparse
import json
import os
import re
import subprocess
import sys
import xml.etree.ElementTree as ET

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FOLD_RE = re.compile(rb'\r?\n[ \t]')
SYNTAX_RE = re.compile(r'\((ERROR|MISSING(?: "[^"]*"| \w+)?) \[(\d+), (\d+)\]')


class Source:
    """File contents with tree-sitter (row, byte column) slicing."""

    def __init__(self, path):
        with open(path, 'rb') as f:
            self.data = f.read()
        self.line_starts = [0]
        for i, b in enumerate(self.data):
            if b == 0x0A:
                self.line_starts.append(i + 1)

    def offset(self, row, col):
        return self.line_starts[row] + col

    def text(self, el):
        """Unfolded text of an XML node."""
        start = self.offset(int(el.get('srow')), int(el.get('scol')))
        end = self.offset(int(el.get('erow')), int(el.get('ecol')))
        return FOLD_RE.sub(b'', self.data[start:end]).decode('utf-8', 'replace')


class Validator:
    def __init__(self, known, path):
        self.known = known
        self.path = path
        self.src = Source(path)
        self.messages = []

    def report(self, el_or_pos, level, msg):
        if isinstance(el_or_pos, tuple):
            row, col = el_or_pos
        else:
            row, col = int(el_or_pos.get('srow')), int(el_or_pos.get('scol'))
        self.messages.append((row, col, level, msg))

    def name_of(self, el, tag):
        child = el.find(tag)
        return None if child is None else self.src.text(child).upper()

    def run(self):
        sexp = subprocess.run(
            ['tree-sitter', 'parse', self.path],
            cwd=ROOT, capture_output=True, text=True,
        ).stdout
        for m in SYNTAX_RE.finditer(sexp):
            kind = m.group(1)
            msg = 'syntax error' if kind == 'ERROR' else f'syntax error: {kind.lower()}'
            self.report((int(m.group(2)), int(m.group(3))), 'error', msg)

        xml = subprocess.run(
            ['tree-sitter', 'parse', '-x', self.path],
            cwd=ROOT, capture_output=True, text=True,
        ).stdout
        start = xml.find('<?xml')
        if start < 0:
            self.report((0, 0), 'error', 'could not parse file')
            return self.messages
        # stdout ends with a summary line after the XML when there are errors
        root = ET.fromstring(xml[start:xml.rfind('</sources>') + len('</sources>')])
        source_file = root.find('source/source_file')
        for el in source_file:
            if el.tag == 'component':
                self.component(el, [], None, None)
            elif el.tag == 'property':
                self.report(el, 'warning', 'property outside of a component')
        self.messages = sorted(set(self.messages))
        return self.messages

    def detect_format(self, name):
        for fmt in ('vcard', 'icalendar'):
            if name in self.known[fmt]['components']:
                return fmt
        return None

    def component(self, el, parents, fmt, version):
        begin = el.find('begin')
        end = el.find('end')
        name = self.name_of(begin, 'component_name') if begin is not None else None
        if name is None:
            return
        if end is not None:
            end_name = self.name_of(end, 'component_name')
            if end_name != name:
                self.report(end, 'error', f'END:{end_name} does not match BEGIN:{name}')

        if fmt is None:
            fmt = self.detect_format(name)
        comps = self.known[fmt]['components'] if fmt else {}
        if name.startswith('X-'):
            pass
        elif name not in comps:
            self.report(begin, 'warning', f'unknown component {name}')
        else:
            spec = comps[name]
            if not parents:
                if not spec['toplevel']:
                    self.report(begin, 'warning',
                                f'{name} should be inside {" or ".join(spec["parents"])}')
            elif parents[-1] not in spec['parents'] and not parents[-1].startswith('X-'):
                self.report(begin, 'warning', f'{name} is not allowed inside {parents[-1]}')

        if fmt == 'vcard':
            for prop in el.findall('property'):
                if self.name_of(prop, 'property_name') == 'VERSION':
                    value = prop.find('value')
                    version = self.src.text(value).strip() if value is not None else None

        for child in el:
            if child.tag == 'property':
                self.property(child, name, fmt, version)
            elif child.tag == 'component':
                self.component(child, parents + [name], fmt, version)

    def property(self, el, component, fmt, version):
        name_el = el.find('property_name')
        if name_el is None or fmt is None:
            return
        name = self.src.text(name_el).upper()
        if name.startswith('X-'):
            return
        spec = self.known[fmt]['properties'].get(name)
        label = 'vCard' if fmt == 'vcard' else 'iCalendar'
        if spec is None:
            self.report(name_el, 'warning', f'unknown {label} property {name}')
            return
        if spec.get('deprecated'):
            rfcs = ', '.join(f'RFC {r}' for r in spec['rfcs'])
            self.report(name_el, 'warning', f'{name} is deprecated ({rfcs})')
        if fmt == 'vcard':
            if version in ('2.1', '3.0', '4.0') and version not in spec['versions']:
                self.report(name_el, 'warning',
                            f'{name} is not defined in vCard {version} '
                            f'(only {", ".join(spec["versions"])})')
        elif '*' not in spec['components'] and component not in spec['components'] \
                and not component.startswith('X-'):
            self.report(name_el, 'warning', f'{name} is not allowed in {component}')


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('files', nargs='+')
    ap.add_argument('--strict', action='store_true', help='fail on warnings too')
    args = ap.parse_args()

    with open(os.path.join(ROOT, 'data', 'properties.json'), encoding='utf-8') as f:
        known = json.load(f)

    failed = False
    for path in args.files:
        try:
            messages = Validator(known, os.path.abspath(path)).run()
        except OSError as e:
            print(f'{path}: error: {e.strerror}')
            failed = True
            continue
        for row, col, level, msg in messages:
            print(f'{path}:{row + 1}:{col + 1}: {level}: {msg}')
            if level == 'error' or args.strict:
                failed = True
    sys.exit(1 if failed else 0)


if __name__ == '__main__':
    main()
