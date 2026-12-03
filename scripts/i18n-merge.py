#!/usr/bin/env python3
"""Merges answer parts (`{ns: {id: text|{form: text}}}`) into one file: i18n-merge.py out.json part1.json part2.json ..."""
import json, sys
out = {}
for path in sys.argv[2:]:
    for ns, answers in json.load(open(path, encoding='utf8')).items():
        out.setdefault(ns, {}).update(answers)
json.dump(out, open(sys.argv[1], 'w', encoding='utf8'), ensure_ascii=False)
print({ns: len(v) for ns, v in out.items()})
