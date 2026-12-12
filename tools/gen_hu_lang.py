"""A Lunarya-forkok magyar nyelvfájljai (hu_hu.json) a mods/branding/hu/*.tsv fordításokból.

A TSV soronként: kulcs<TAB>magyar szöveg (a „\\n” sortörés). A OneConfig kulcsai a „oneconfig.” előtag
nélkül szerepelnek. A Minecraft billentyűneveit (key.keyboard.*) a játék saját magyar nyelvfájlja fordítja.

A text_*.tsv fájlok a kulcs nélküli angol feliratok fordításai (a modok beállításainak címei, leírásai):
angol szöveg<TAB>magyar szöveg; ezek „lunarya.text.<SHA-1 első 16 jegye>” kulcsra kerülnek, és a
OneConfig LunaryaText-je keresi őket. Bennük a % jelet duplázni kell, mert a lekérés formáz; a sortörés
mindkét oldalon „\\n”.

Használat: python -I tools/gen_hu_lang.py   (ellenőriz és ír; hibánál nem ír semmit)
"""
import hashlib
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
HU = ROOT / 'mods' / 'branding' / 'hu'
OC_LANG = ROOT / 'mods' / 'oneconfig' / 'minecraft' / 'src' / 'main' / 'resources' / 'assets' / 'oneconfig' / 'lang'
PP_LANG = ROOT / 'mods' / 'polyplus' / 'src' / 'main' / 'resources' / 'assets' / 'polyplus' / 'lang'

FORMAT = re.compile(r'%(?:\d+\$)?[sdf%]')


def read_tsv(path):
    out = {}
    for n, line in enumerate(path.read_text(encoding='utf-8').splitlines(), 1):
        if not line.strip():
            continue
        if '\t' not in line:
            sys.exit(f'{path.name}:{n}: nincs tabulátor')
        key, value = line.split('\t', 1)
        if key in out:
            sys.exit(f'{path.name}:{n}: kétszer szerepel: {key}')
        out[key] = value.replace('\\n', '\n')
    return out


def check_formats(english, hungarian, where):
    problems = []
    for key, hu in hungarian.items():
        en = english.get(key)
        if en is None:
            problems.append(f'{where}: nincs ilyen angol kulcs: {key}')
            continue
        if sorted(FORMAT.findall(en)) != sorted(FORMAT.findall(hu)):
            problems.append(f'{where}: eltérő formázójelek: {key}: {en!r} -> {hu!r}')
    return problems


def text_key(text):
    return 'lunarya.text.' + hashlib.sha1(text.encode('utf-8')).hexdigest()[:16]


def main():
    problems = []

    oc_en = json.loads((OC_LANG / 'en_us.json').read_text(encoding='utf-8'))
    oc_hu = {}
    for tsv in sorted(HU.glob('oc_*.tsv')):
        for key, value in read_tsv(tsv).items():
            full = key if key.startswith(('key.', 'oneconfig.')) else 'oneconfig.' + key
            if full in oc_hu:
                problems.append(f'{tsv.name}: kétszer fordítva: {full}')
            oc_hu[full] = value
    problems += check_formats(oc_en, oc_hu, 'oneconfig')
    missing = [k for k in oc_en if k not in oc_hu and not k.startswith('key.keyboard.')]
    problems += [f'oneconfig: nincs lefordítva: {k}' for k in missing]

    # kulcs nélküli feliratok
    texts = {}
    for tsv in sorted(HU.glob('text_*.tsv')):
        for en, hu in read_tsv(tsv).items():
            if en.count('%') != hu.count('%'):
                problems.append(f'{tsv.name}: eltérő számú % jel: {en!r}')
            texts[text_key(en.replace('\\n', '\n').replace('%%', '%'))] = hu
    oc_hu.update(texts)

    pp_en = json.loads((PP_LANG / 'en_us.json').read_text(encoding='utf-8'))
    pp_hu = read_tsv(HU / 'polyplus.tsv')
    problems += check_formats(pp_en, pp_hu, 'polyplus')
    problems += [f'polyplus: nincs lefordítva: {k}' for k in pp_en if k not in pp_hu]

    if problems:
        print('\n'.join(problems))
        sys.exit(1)

    ordered = {k: oc_hu[k] for k in oc_en if k in oc_hu}
    ordered.update({k: v for k, v in oc_hu.items() if k not in ordered})
    (OC_LANG / 'hu_hu.json').write_text(json.dumps(ordered, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    (PP_LANG / 'hu_hu.json').write_text(
        json.dumps({k: pp_hu[k] for k in pp_en}, ensure_ascii=False, indent=2) + '\n', encoding='utf-8'
    )
    print(f'OneConfig: {len(ordered)} szöveg ({len(texts)} kulcs nélküli), PolyPlus: {len(pp_hu)} szöveg')


if __name__ == '__main__':
    main()
