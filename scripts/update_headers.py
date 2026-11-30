"""Regenerate the shared static header and footer: python3 scripts/update_headers.py."""
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parent.parent
PAGES = [ROOT / 'index.html', ROOT / 'lab.html', ROOT / 'benchmarks/index.html', ROOT / 'performance-and-testing/index.html', ROOT / 'offline-migration/index.html', *sorted((ROOT / 'devnets').rglob('*.html')), *sorted((ROOT / 'design-notes').rglob('*.html'))]

for page in PAGES:
    text = page.read_text()
    prefix = '../' * len(page.relative_to(ROOT).parent.parts) or './'
    header = f'''<header class="site-header">
  <div class="site-header-inner">
    <a class="site-logo" href="{prefix}" aria-label="PBT Lab home">PBT·LAB</a>
    <nav class="site-nav" aria-label="Primary">
      <a href="{prefix}lab.html">Explore</a>
      <a href="{prefix}performance-and-testing/">Performance and testing</a>
      <a href="{prefix}offline-migration/">Offline migration</a>
      <a href="{prefix}design-notes/">Design notes</a>
      <a href="https://eips.ethereum.org/EIPS/eip-8297" target="_blank" rel="noopener">EIP-8297</a>
      <a href="https://github.com/CPerezz/pbt-website" target="_blank" rel="noopener">GitHub</a>
    </nav>
  </div>
</header>'''
    if '<header class="site-header">' in text:
        text = re.sub(r'<header class="site-header">.*?</header>', lambda _: header, text, count=1, flags=re.S)
    elif page.name == 'lab.html':
        text = text.replace('<body>', '<body>\n' + header, 1)
    else:
        match = re.search(r'<header class="top">.*?</header>', text, re.S)
        old = match.group()
        # Preserve breadcrumbs and local controls in a separate contextual navigation row.
        crumb = re.search(r'<span class="crumb">.*?</span>', old, re.S)
        nav = re.search(r'<nav\b.*?</nav>', old, re.S)
        local = ''
        if crumb:
            local = '<div class="page-context wrap">\n  ' + crumb.group()
            if nav and 'aria-label="Primary"' not in nav.group():
                local += '\n  ' + nav.group()
            local += '\n</div>'
        text = text[:match.start()] + header + text[match.end():]
        if local:
            text = text.replace('<main>', '<main>\n' + local, 1)
    if 'href="' + prefix + 'site-header.css"' not in text:
        text = text.replace('</head>', f'<link rel="stylesheet" href="{prefix}site-header.css">\n<script src="{prefix}site-header.js" defer></script>\n</head>', 1)
    footer = f'''<footer class="site-footer"><div class="wrap"><a href="{prefix}">PBT Lab home</a> · <a href="https://eips.ethereum.org/EIPS/eip-8297">EIP-8297</a> · <a href="https://eips.ethereum.org/EIPS/eip-8347">EIP-8347</a></div></footer>'''
    # Keep benchmark data provenance in the page, separate from shared navigation.
    if '<div class="wrap" id="foot"></div>' in text:
        text = text.replace('</main>', '  <aside class="wrap benchmark-data" id="foot" aria-label="Data sources"></aside>\n</main>', 1)
    if page == ROOT / 'lab.html':
        text = re.sub(r'<footer\b.*?</footer>\n?', '', text, flags=re.S)
    elif '<footer' in text:
        text = re.sub(r'<footer\b.*?</footer>', lambda _: footer, text, count=1, flags=re.S)
    else:
        text = text.replace('</body>', footer + '\n</body>', 1)
    page.write_text(text)
print(f'Updated shared headers and footers on {len(PAGES)} pages.')
