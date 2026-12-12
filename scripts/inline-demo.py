"""Builds a single-file web demo from `npx expo export --platform web` (dist/ -> demo/index.html)."""
import base64, mimetypes, os, re, sys

dist = sys.argv[1] if len(sys.argv) > 1 else 'dist'
out = sys.argv[2] if len(sys.argv) > 2 else 'demo/index.html'
html = open(os.path.join(dist, 'index.html'), encoding='utf-8').read()

def data_uri(path):
    full = os.path.join(dist, path.lstrip('/'))
    mime = mimetypes.guess_type(full)[0] or 'application/octet-stream'
    return f"data:{mime};base64,{base64.b64encode(open(full, 'rb').read()).decode()}"

def inline_js(m):
    js = open(os.path.join(dist, m.group(1).lstrip('/')), encoding='utf-8').read()
    js = re.sub(r'"(/assets/[^"]+\.(?:png|jpg|ttf|wasm))"', lambda a: '"' + data_uri(a.group(1)) + '"', js)
    return '<script>' + js.replace('</script', '<\\/script') + '</script>'

html = re.sub(r'<script src="([^"]+\.js)"[^>]*></script>', inline_js, html)
html = re.sub(r'<link rel="icon" href="/favicon.ico" />', '<link rel="icon" href="' + data_uri('/favicon.ico') + '" />', html)
head = ('<title>Tanda al Día · demo</title>\n<meta name="claude:search" content="Demo interactiva de Tanda al Día, una app Android para organizar '
        'tandas, juntas, panderos y pasanakus: turnos, aportes, atrasos, entrega del pozo y recordatorios por WhatsApp. Violeta. Datos de ejemplo.">\n'
        "<script>try{history.replaceState(null,'','/')}catch(e){}</script>\n")
html = re.sub(r'<title>.*?</title>', '', html, flags=re.S)
html = html.replace('<head>', '<head>' + head, 1).replace('<html lang="en">', '<html lang="es">')
os.makedirs(os.path.dirname(out), exist_ok=True)
open(out, 'w', encoding='utf-8').write(html)
print(out, len(html) // 1024, 'KB')
