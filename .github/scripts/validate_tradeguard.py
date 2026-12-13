from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlsplit, parse_qs
import re
import sys

ROOT = Path(__file__).resolve().parents[2]
SITE_ORIGIN = "https://regtechnexusai.com"

class Assets(HTMLParser):
    def __init__(self):
        super().__init__()
        self.refs = []
        self.canonicals = []
        self.versioned_assets = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "link":
            href = attrs.get("href", "")
            if href:
                self.refs.append(href)
            if attrs.get("rel", "").lower() == "canonical":
                self.canonicals.append(attrs.get("href", ""))
        if tag == "script":
            src = attrs.get("src", "")
            if src:
                self.refs.append(src)
        for key in ("src", "href"):
            value = attrs.get(key, "")
            if value and (".js?" in value or ".css?" in value):
                self.versioned_assets.append(value)

def main():
    errors = []
    pages = sorted(ROOT.glob("*.html"))
    if not pages:
        errors.append("No HTML pages found")

    version_file = ROOT / "site-version.js"
    build_version = None
    if not version_file.exists():
        errors.append("site-version.js: file is missing")
    else:
        version_source = version_file.read_text(encoding="utf-8")
        match = re.search(r'BUILD_VERSION\\s*=\\s*["\\']v(\\d+)["\\']', version_source)
        if not match:
            errors.append("site-version.js: BUILD_VERSION must use the v<number> format")
        else:
            build_version = match.group(1)

    for page in pages:
        parser = Assets()
        parser.feed(page.read_text(encoding="utf-8"))
        if len(parser.canonicals) != 1:
            errors.append(f"{page.name}: expected exactly one canonical URL, found {len(parser.canonicals)}")
        elif not parser.canonicals[0].startswith(SITE_ORIGIN + "/tradeguard/"):
            errors.append(f"{page.name}: canonical URL is not on the production TradeGuard domain: {parser.canonicals[0]}")

        for ref in parser.refs:
            parsed = urlsplit(ref)
            if parsed.scheme or parsed.netloc or ref.startswith(("#", "mailto:", "tel:", "data:", "javascript:")):
                continue
            path = parsed.path
            if not path or path.startswith("/"):
                continue
            target = (page.parent / path).resolve()
            if not target.exists():
                errors.append(f"{page.name}: missing local asset/link {ref}")

        for ref in parser.versioned_assets:
            parsed = urlsplit(ref)
            versions = parse_qs(parsed.query).get("v", [])
            if len(versions) != 1 or not re.fullmatch(r"\\d+", versions[0]):
                errors.append(f"{page.name}: asset cache key must contain one numeric v parameter: {ref}")
            elif parsed.path.endswith("/site-version.js") or parsed.path == "./site-version.js":
                if build_version is not None and versions[0] != build_version:
                    errors.append(f"{page.name}: site-version.js cache key v={versions[0]} does not match BUILD_VERSION v{build_version}")

    for js in ROOT.glob("*.js"):
        source = js.read_text(encoding="utf-8")
        for match in re.finditer(r'import\\s+(?:[^;]*?\\s+from\\s+)?["\\'](\\./[^"\\']+)["\\']', source):
            ref = match.group(1).split("?", 1)[0]
            if not (ROOT / ref[2:]).exists():
                errors.append(f"{js.name}: missing local module import {ref}")

    if errors:
        for error in errors:
            print(f"FAIL: {error}")
        return 1

    print(f"PASS: {len(pages)} HTML pages, relative local assets, module imports, canonical URLs and cache-version metadata verified.")
    return 0

if __name__ == "__main__":
    sys.exit(main())
