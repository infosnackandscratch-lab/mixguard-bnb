#!/usr/bin/env python3
"""Builds docs/index.html: inlines the live report and the labelled mock sample so the page works offline."""
import json, pathlib, shutil
root = pathlib.Path(__file__).resolve().parent.parent
live = json.loads((root/'reports/routing-report.json').read_text())
mock = json.loads((root/'reports/sample-mock-report.json').read_text())
tpl = (root/'scripts/site-template.html').read_text()
esc = lambda o: json.dumps(o).replace('</', '<\\/')
(root/'docs').mkdir(exist_ok=True)
(root/'docs/index.html').write_text(tpl.replace('__LIVE__', esc(live)).replace('__MOCK__', esc(mock)))
shutil.copy(root/'reports/routing-report.json', root/'docs/routing-report.json')
print('docs/index.html written')
