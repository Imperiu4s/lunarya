"""A SoundTweaks hanglistájának magyar nevei (mods/branding/hu/text_sounds.tsv).

A SoundTweaks a hangazonosítóból képez nevet (block.wet_sponge.fall → „Wet Sponge Fall”, kategória „Block”,
leírás „Internal ID: minecraft:block.wet_sponge.fall”). A magyar név a Minecraft saját magyar fordításából
készül: ha a hangnak saját felirata van (subtitles.<azonosító>), az; különben „<blokk/lény/tárgy neve> – <hang>”.

Használat:
  python -I tools/gen_hu_sounds.py <launcher-metadata-mappa> <mc-verzió-mappa> [text_dump.json]
  pl. ...\\Launcher-dev\\metadata 26.3-0.20.1 scratch\\text_dump.json
A text_dump.json (LUNARYA_TEXT_DUMP) a nem vanilla „Internal ID” sorokhoz kell (más modok hangjai).
"""
import json
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'mods' / 'branding' / 'hu' / 'text_sounds.tsv'

CATEGORIES = {
    'Ambient': 'Környezet', 'Block': 'Blokkok', 'Enchant': 'Varázslatok', 'Entity': 'Lények',
    'Event': 'Események', 'Item': 'Tárgyak', 'Music': 'Zene', 'Music Disc': 'Zenelemezek',
    'Particle': 'Részecskék', 'Ui': 'Felület', 'Weather': 'Időjárás',
}

ACTIONS = {
    'step': 'lépés', 'break': 'törés', 'hit': 'ütés', 'place': 'lerakás', 'fall': 'esés', 'death': 'halál',
    'hurt': 'sérülés', 'ambient': 'alaphang', 'eat': 'evés', 'close': 'bezárás', 'open': 'kinyitás',
    'use': 'használat', 'attack': 'támadás', 'click_off': 'kikapcsolás', 'click_on': 'bekapcsolás',
    'shoot': 'lövés', 'swim': 'úszás', 'angry': 'dühös hang', 'push': 'lökés', 'jump': 'ugrás', 'throw': 'dobás',
    'growl': 'morgás', 'loop': 'folyamatos hang', 'pant': 'lihegés', 'whine': 'nyüszítés', 'land': 'földet érés',
    'idle': 'tétlen hang', 'spawn': 'megjelenés', 'flop': 'vergődés', 'celebrate': 'ünneplés',
    'additions': 'kiegészítő hangok', 'shear': 'nyírás', 'splash': 'csobbanás', 'ambient_land': 'alaphang (szárazon)',
    'mood': 'hangulat', 'activate': 'bekapcsolás', 'deactivate': 'kikapcsolás', 'death_land': 'halál (szárazon)',
    'hurt_land': 'sérülés (szárazon)', 'saddle': 'nyergelés', 'teleport': 'teleportálás', 'fill': 'megtöltés',
    'ambient_water': 'alaphang (vízben)', 'charge': 'töltés', 'dash': 'iramodás', 'dash_ready': 'iramodásra kész',
    'milk': 'fejés', 'unequip': 'levétel', 'squish': 'szétlapulás', 'extinguish': 'kialvás', 'insert': 'behelyezés',
    'pickup': 'felvétel', 'click': 'kattanás', 'empty': 'kiürítés', 'launch': 'kilövés', 'bounce': 'pattanás',
    'hiss': 'sziszegés', 'purr': 'dorombolás', 'sit': 'leülés', 'spin': 'pörgés', 'bite': 'harapás',
    'drink': 'ivás', 'big_fall': 'nagy esés', 'small_fall': 'kis esés', 'enter': 'belépés', 'exit': 'kilépés',
    'equip': 'felvétel', 'explode': 'robbanás', 'flap': 'szárnycsapás', 'scream': 'sikoly', 'roar': 'üvöltés',
    'sniff': 'szimatolás', 'spit': 'köpés', 'sting': 'szúrás', 'burn': 'égés', 'breathe': 'lélegzés',
    'damage': 'sérülés', 'repair': 'javítás', 'thunder': 'mennydörgés', 'happy': 'boldog hang', 'yes': 'igen',
    'no': 'nem', 'trade': 'kereskedés', 'crack': 'repedés', 'hatch': 'kikelés', 'slide': 'csúszás',
    'fail': 'sikertelen', 'complete': 'befejezés', 'plant': 'ültetés', 'shake': 'rázkódás', 'stare': 'bámulás',
    'step_sand': 'lépés homokon', 'death_small': 'halál (kicsi)', 'hurt_small': 'sérülés (kicsi)',
    'squish_small': 'szétlapulás (kicsi)', 'pick_berries': 'bogyószedés', 'fill_success': 'sikeres megtöltés',
    'pop': 'pukkanás', 'banjo': 'bendzsó', 'basedrum': 'nagydob', 'bass': 'basszus', 'bell': 'harang', 'bit': 'bit',
    'chime': 'csengő', 'cow_bell': 'kolomp', 'didgeridoo': 'didzseridu', 'flute': 'fuvola', 'guitar': 'gitár',
    'harp': 'hárfa', 'hat': 'cintányér', 'iron_xylophone': 'vasxilofon', 'pling': 'pling', 'snare': 'pergődob',
    'trumpet': 'trombita', 'trumpet_exposed': 'trombita (kitett)', 'trumpet_oxidized': 'trombita (oxidált)',
    'trumpet_weathered': 'trombita (viharvert)', 'xylophone': 'xilofon', 'contract': 'összehúzódás',
    'extend': 'kinyúlás', 'geyser_eruption': 'gejzírkitörés', 'geyser_eruption_active': 'gejzírkitörés (aktív)',
    'geyser_continuous_eruption': 'folyamatos gejzírkitörés',
    'geyser_continuous_eruption_active': 'folyamatos gejzírkitörés (aktív)', 'purreow': 'nyávogás',
    'stray_ambient': 'kóbor alaphang', 'death_water': 'halál (vízben)', 'hurt_water': 'sérülés (vízben)',
    'blast': 'robbanás', 'blast_far': 'robbanás (távoli)', 'large_blast': 'nagy robbanás',
    'large_blast_far': 'nagy robbanás (távoli)', 'twinkle': 'csillogás', 'twinkle_far': 'csillogás (távoli)',
    'tongue': 'nyelvcsapás', 'warn': 'figyelmeztetés', 'step_wood': 'lépés fán', 'inside': 'belülről',
    'breath': 'lélegzés', 'hurt_freeze': 'fagyás', 'hurt_sweet_berry_bush': 'édesbogyó-bokor szúrása',
    'hurt_closed': 'sérülés (csukva)', 'gallop_water': 'vágta vízben', 'step_water': 'lépés vízben',
    'jump_small': 'kis ugrás', 'step_lava': 'lépés lávában', 'break_block': 'blokktörés',
    'attack_iron_door': 'vasajtó támadása', 'empty_axolotl': 'kiürítés (axolotl)', 'empty_fish': 'kiürítés (hal)',
    'empty_lava': 'kiürítés (láva)', 'empty_powder_snow': 'kiürítés (porhó)', 'empty_sulfur_cube': 'kiürítés (kénkocka)',
    'empty_tadpole': 'kiürítés (ebihal)', 'fill_lava': 'megtöltés (láva)', 'fill_powder_snow': 'megtöltés (porhó)',
    'loading_start': 'töltés eleje', 'loading_middle': 'töltés közepe', 'loading_end': 'töltés vége',
    'quick_charge_1': 'gyorstöltés 1', 'quick_charge_2': 'gyorstöltés 2', 'quick_charge_3': 'gyorstöltés 3',
    'smash_ground_heavy': 'erős földbe csapás', 'riptide_1': 'hullámlovas 1', 'riptide_2': 'hullámlovas 2',
    'riptide_3': 'hullámlovas 3', 'select_pattern': 'minta kiválasztása', 'select_recipe': 'recept kiválasztása',
    'short': 'rövid', 'enchanted': 'elvarázsolt könyv', 'rare': 'ritka', 'ultra_rare': 'nagyon ritka',
    'in': 'be', 'out': 'ki', 'challenge_complete': 'kihívás teljesítve', 'generic': 'általános',
}

# hangcsoportok, amelyeknek nincs saját blokk- vagy lénynevük a játék nyelvfájljában
SUBJECTS = {
    'ambient.underwater': 'Víz alatt', 'ambient.underwater.loop': 'Víz alatt (folyamatos)',
    'ambient.underwater.loop.additions': 'Víz alatti kiegészítő hangok',
    'block.bamboo_wood': 'Bambuszfa', 'block.bamboo_wood_button': 'Bambuszgomb', 'block.bamboo_wood_door': 'Bambuszajtó',
    'block.bamboo_wood_fence_gate': 'Bambusz kerítéskapu', 'block.bamboo_wood_hanging_sign': 'Bambusz függőtábla',
    'block.bamboo_wood_pressure_plate': 'Bambusz nyomólap', 'block.bamboo_wood_trapdoor': 'Bambusz csapóajtó',
    'block.cherry_wood': 'Cseresznyefa', 'block.cherry_wood_button': 'Cseresznyefa gomb',
    'block.cherry_wood_door': 'Cseresznyefa ajtó', 'block.cherry_wood_fence_gate': 'Cseresznyefa kerítéskapu',
    'block.cherry_wood_hanging_sign': 'Cseresznyefa függőtábla',
    'block.cherry_wood_pressure_plate': 'Cseresznyefa nyomólap', 'block.cherry_wood_trapdoor': 'Cseresznyefa csapóajtó',
    'block.chiseled_bookshelf.insert': 'Vésett könyvespolc, behelyezés',
    'block.chiseled_bookshelf.pickup': 'Vésett könyvespolc, kivétel', 'block.conduit.ambient': 'Csatorna alaphangja',
    'block.copper': 'Réz', 'block.copper_chest_oxidized': 'Oxidált rézláda',
    'block.copper_chest_weathered': 'Viharvert rézláda', 'block.coral_block': 'Korallblokk', 'block.crop': 'Termény',
    'block.eyeblossom': 'Szemvirág', 'block.fence_gate': 'Kerítéskapu', 'block.froglight': 'Békafény',
    'block.fungus': 'Nether-gomba', 'block.hanging_sign': 'Függőtábla', 'block.iron': 'Vas', 'block.metal': 'Fém',
    'block.metal_pressure_plate': 'Fém nyomólap', 'block.moss': 'Moha', 'block.nether_ore': 'Nether-érc',
    'block.nether_wood': 'Netherfa', 'block.nether_wood_button': 'Netherfa gomb', 'block.nether_wood_door': 'Netherfa ajtó',
    'block.nether_wood_fence_gate': 'Netherfa kerítéskapu', 'block.nether_wood_hanging_sign': 'Netherfa függőtábla',
    'block.nether_wood_pressure_plate': 'Netherfa nyomólap', 'block.nether_wood_trapdoor': 'Netherfa csapóajtó',
    'block.note_block.imitate': 'Hangdoboz, utánzás', 'block.nylium': 'Nílium', 'block.resin': 'Gyanta',
    'block.roots': 'Gyökerek', 'block.shelf': 'Polc', 'block.stem': 'Nether-gombaszár', 'block.wart_block': 'Bibircsókblokk',
    'block.wet_grass': 'Nedves fű', 'block.wood': 'Fa', 'block.wooden_button': 'Fagomb', 'block.wooden_door': 'Faajtó',
    'block.wooden_pressure_plate': 'Fa nyomólap', 'block.wooden_trapdoor': 'Fa csapóajtó', 'block.wool': 'Gyapjú',
    'entity.baby_cat': 'Kiscica', 'entity.baby_chicken': 'Kiscsibe', 'entity.baby_horse': 'Csikó',
    'entity.baby_pig': 'Malac', 'entity.baby_wolf': 'Farkaskölyök', 'entity.cat_royal': 'Macska (előkelő)',
    'entity.chicken_picky': 'Csirke (válogatós)', 'entity.copper_golem_oxidized': 'Oxidált rézgólem',
    'entity.copper_golem_weathered': 'Viharvert rézgólem', 'entity.cow_moody': 'Tehén (szeszélyes)',
    'entity.goat.screaming': 'Üvöltő kecske', 'entity.hostile': 'Ellenséges lény', 'entity.minecart.inside': 'Csille belülről',
    'entity.pig_big': 'Disznó (nagy)', 'entity.pig_mini': 'Disznó (mini)', 'entity.player.attack': 'Játékos támadása',
    'entity.player.splash': 'Játékos csobbanása', 'entity.small_sulfur_cube': 'Kis kénkocka',
    'entity.sulfur_cube.bouncy': 'Kénkocka (pattogó)', 'entity.sulfur_cube.explosive': 'Kénkocka (robbanó)',
    'entity.sulfur_cube.fast_flat': 'Kénkocka (gyors, lapos)', 'entity.sulfur_cube.fast_sliding': 'Kénkocka (gyors, csúszó)',
    'entity.sulfur_cube.high_resistance': 'Kénkocka (ellenálló)', 'entity.sulfur_cube.hot': 'Kénkocka (forró)',
    'entity.sulfur_cube.regular': 'Kénkocka (szokásos)', 'entity.sulfur_cube.slow_bouncy': 'Kénkocka (lassú, pattogó)',
    'entity.sulfur_cube.slow_flat': 'Kénkocka (lassú, lapos)', 'entity.sulfur_cube.slow_sliding': 'Kénkocka (lassú, csúszó)',
    'entity.sulfur_cube.sticky': 'Kénkocka (ragacsos)', 'entity.wolf_angry': 'Farkas (dühös)', 'entity.wolf_big': 'Farkas (nagy)',
    'entity.wolf_cute': 'Farkas (aranyos)', 'entity.wolf_grumpy': 'Farkas (morcos)', 'entity.wolf_puglin': 'Farkas (puglin)',
    'entity.wolf_sad': 'Farkas (szomorú)', 'item.armor': 'Páncél', 'item.bottle': 'Üveg', 'item.crop': 'Termény',
    'item.goat_horn.sound': 'Kecskekürt hangja', 'item.spear': 'Lándzsa', 'ui.button': 'Gomb', 'ui.toast': 'Értesítés',
    'weather.rain': 'Eső', 'music.overworld': 'Zene, Felvilág', 'music.nether': 'Zene, Nether',
}

MUSIC = {
    'creative': 'Kreatív mód', 'credits': 'Stáblista', 'dragon': 'Sárkány', 'end': 'End', 'game': 'Játék',
    'menu': 'Menü', 'under_water': 'Víz alatt', 'old_growth_taiga': 'Őserdei tajga',
}

OWN_NAMES = {
    'ambient.underwater.enter': 'Víz alá merülés', 'ambient.underwater.exit': 'Vízből kiemelkedés',
    'ambient.underwater.loop': 'Víz alatti környezet', 'block.fungus.fall': 'Nether-gomba – esés',
    'entity.frog.tongue': 'Béka – nyelvcsapás', 'entity.player.breath': 'Játékos – lélegzés',
    'ui.button.click': 'Gomb – kattanás',
}

LOOKUPS = ('block.minecraft.', 'entity.minecraft.', 'item.minecraft.', 'biome.minecraft.')


def title_case(text):
    return ' '.join(w[:1].upper() + w[1:].lower() for w in text.replace('_', ' ').split(' ') if w)


def subject_name(subject, hu):
    for prefix in LOOKUPS:
        if prefix + subject in hu:
            return hu[prefix + subject]
    return None


def hungarian(event, info, hu):
    own = 'subtitles.' + event
    if info.get('subtitle') == own and own in hu:
        return hu[own]
    parts = event.split('.')
    if parts[0] == 'music_disc' and len(parts) == 2:
        return hu.get(f'jukebox_song.minecraft.{parts[1]}')
    if parts[0] == 'music':
        place = MUSIC.get(parts[-1]) or subject_name(parts[-1], hu)
        if place:
            return 'Zene – ' + place
    if len(parts) >= 3:
        subject = (SUBJECTS.get('.'.join(parts[:-1])) or subject_name('_'.join(parts[1:-1]), hu)
                   or subject_name(parts[-2], hu))
        action = ACTIONS.get(parts[-1]) or (parts[-1] if parts[-1].isdigit() else None)
        if subject and action:
            return f'{subject} – {action}'
    if event in OWN_NAMES:
        return OWN_NAMES[event]
    return hu.get(info.get('subtitle', ''))


def main():
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    meta = Path(sys.argv[1])
    version = sys.argv[2]
    jar = zipfile.ZipFile(meta / 'versions' / version / f'{version}.jar')
    en = json.loads(jar.read('assets/minecraft/lang/en_us.json'))
    hu = sounds = None
    for index in sorted((meta / 'assets' / 'indexes').glob('*.json'), reverse=True):
        objects = json.loads(index.read_text(encoding='utf-8')).get('objects', {})
        if 'minecraft/lang/hu_hu.json' in objects and 'minecraft/sounds.json' in objects:
            def load(name):
                h = objects[name]['hash']
                return json.loads((meta / 'assets' / 'objects' / h[:2] / h).read_text(encoding='utf-8'))
            hu, sounds = load('minecraft/lang/hu_hu.json'), load('minecraft/sounds.json')
            break
    if hu is None:
        sys.exit('nincs magyar nyelvfájl a launcher assets mappájában')
    del en

    rows = dict(CATEGORIES.items())
    english_left = 0
    for event, info in sorted(sounds.items()):
        rows[f'Internal ID: minecraft:{event}'] = f'Belső azonosító: minecraft:{event}'
        title = title_case(' '.join(event.split('.')[1:]))
        if title in rows:
            continue
        name = hungarian(event, info, hu)
        if name:
            rows[title] = name[:1].upper() + name[1:]
        else:
            english_left += 1
    if len(sys.argv) > 3:
        for text in json.loads(Path(sys.argv[3]).read_text(encoding='utf-8')):
            if text.startswith('Internal ID: ') and '\n' not in text and '\t' not in text:
                rows.setdefault(text, 'Belső azonosító: ' + text[len('Internal ID: '):])

    lines = [f"{en_text.replace('%', '%%')}\t{hu_text.replace('%', '%%')}" for en_text, hu_text in rows.items()]
    OUT.write_text('\n'.join(lines) + '\n', encoding='utf-8')
    print(f'{OUT.name}: {len(rows)} sor, angolul maradt {english_left} hangnév')


if __name__ == '__main__':
    main()
