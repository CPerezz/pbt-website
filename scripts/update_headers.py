"""Regenerate the shared static header and footer: python3 scripts/update_headers.py."""
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parent.parent
PAGES = [ROOT / 'index.html', ROOT / 'lab.html', ROOT / 'offline-migration/index.html', *sorted((ROOT / 'testing').rglob('*.html')), *sorted((ROOT / 'design-notes').rglob('*.html'))]

for page in PAGES:
    text = page.read_text()
    prefix = '../' * len(page.relative_to(ROOT).parent.parts) or './'
    header = f'''<header class="site-header">
  <div class="site-header-inner">
    <a class="site-logo" href="{prefix}" aria-label="PBT Lab home">PBT·LAB</a>
    <nav class="site-nav" aria-label="Primary">
      <a href="{prefix}lab.html">Explore</a>
      <a href="{prefix}testing/">Performance and testing</a>
      <a href="{prefix}offline-migration/">Offline migration</a>
      <a href="{prefix}design-notes/">Design notes</a>
    </nav>
  </div>
</header>'''
    text, count = re.subn(r'<header class="site-header">.*?</header>', lambda _: header, text, count=1, flags=re.S)
    if count != 1:
        raise ValueError(f"{page.relative_to(ROOT)}: expected a shared site header")
    stylesheet = f'<link rel="stylesheet" href="{prefix}assets/shared/site-header.css">'
    script = f'<script src="{prefix}assets/shared/site-header.js" defer></script>'
    if stylesheet not in text:
        text = text.replace('</head>', stylesheet + '\n</head>', 1)
    if script not in text:
        text = text.replace('</head>', script + '\n</head>', 1)
    footer = f'''<footer class="site-footer"><div class="wrap"><a href="{prefix}">PBT Lab home</a> · <a href="https://eips.ethereum.org/EIPS/eip-8297">EIP-8297</a> · <a href="https://eips.ethereum.org/EIPS/eip-8347">EIP-8347</a> · <a href="https://github.com/CPerezz/pbt-website" target="_blank" rel="noopener">GitHub</a></div></footer>'''
    if page == ROOT / 'lab.html':
        text = re.sub(r'<footer\b.*?</footer>\n?', '', text, flags=re.S)
    elif '<footer' in text:
        text = re.sub(r'<footer\b.*?</footer>', lambda _: footer, text, count=1, flags=re.S)
    else:
        text = text.replace('</body>', footer + '\n</body>', 1)
    page.write_text(text)
print(f'Updated shared headers and footers on {len(PAGES)} pages.')
