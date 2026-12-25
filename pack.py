"""Puts the Blood module and the host script into one page: dist/index.html."""
import base64, pathlib

root = pathlib.Path(__file__).parent
wasm = base64.b64encode((root / "dist" / "game.wasm").read_bytes()).decode()
script = f'const WASM = "{wasm}";\n' + (root / "web" / "host.js").read_text()
page = (root / "web" / "page.html").read_text().replace("/*SCRIPT*/", script.replace("</script", "<\\/script"))
out = root / "dist" / "index.html"
out.write_text(page)
print(f"dist/index.html {len(page)} bytes (wasm {len((root / 'dist' / 'game.wasm').read_bytes())} bytes)")
