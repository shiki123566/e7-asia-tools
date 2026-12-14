import argparse
import json
import re
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.error import URLError
from urllib.request import urlopen, urlretrieve
from zipfile import ZipFile

# 输入快照版本与对应资料源。
REX_TAG = "v1.12.11-offline"
MOBILE_TAG = "v0.1.16"
REX = "https://github.com/RexQian/Fribbels-Epic-7-Optimizer"
MOBILE = "https://github.com/dandancow874/epic7-calc-mobile"
REX_RAW = f"https://raw.githubusercontent.com/RexQian/Fribbels-Epic-7-Optimizer/{REX_TAG}"
MOBILE_RAW = f"https://raw.githubusercontent.com/dandancow874/epic7-calc-mobile/{MOBILE_TAG}"
APP_ROOT = Path(__file__).resolve().parents[2]
SLOTS = ("S1", "S2", "S3")
# 两个数据源对同一个英雄的编号不同，预设继续使用 Rex ID。
HERO_LIBRARY_IDS = {"c5004": "m9194"}
# 缺少可用的英雄图鉴技能记录，这些 ID 属于怪物单位。
MONSTER_REFERENCE = "https://epic7tools.dev/monsters/"
MONSTER_SKILLS = {
    "m0063": (
        ("Stab", "用武器刺击目标。"),
        ("Stabbity Stab Stab", "对目标发动强力刺击，有 50% 概率穿透 70% 防御。"),
    ),
    "m0171": (
        ("Crunch", "撕咬目标。"),
        ("Lament", "嚎叫使全体友方提高闪避，持续 2 回合。"),
    ),
}
# 基线中的同 ID 历史条目以移动资料库可核对的正式名为准。
ARTIFACT_CANONICAL_NAMES = {
    "ef315": "Axe of Heavenly Mandate",
    "ef506": "Guide to a Decision",
    "efr25": "Elegiac Candle",
    "efw28": "Fullmetal's Automail",
    "ef427": "Nostalgic Music Box",
    "efr20": "Sharpshooter's Handgun",
}
STAT_KEYS = {"attack": "atk", "health": "hp", "defense": "def", "speed": "spd",
             "criticalRate": "chc", "criticalDamage": "chd", "effectiveness": "eff", "resistance": "efr"}
PERCENTAGE_STATS = {"criticalRate", "criticalDamage", "effectiveness", "resistance"}
SCALE_FIELDS = {
    "max_hp_rate": ("health", "targetHealth"),
    "def_rate": ("defense", "defense"),
    "speed_rate": ("speed", "speed"),
}
LIBRARY_INPUTS = {
    "aliases.json": "src/data/aliases.json",
    "cn.json": "src/assets/i18n/cn.json",
    "tw.json": "src/assets/i18n/tw.json",
    "us.json": "src/assets/i18n/us.json",
    "heroLibrary.json": "public/library/heroes.json",
    "artifactLibrary.json": "public/library/artifacts.json",
}


def read_json(path):
    """读取固定版本的 JSON 输入。"""
    return json.loads(path.read_text(encoding="utf-8-sig"))


def name_key(name):
    """统一不同来源的英文连字符、撇号、空格等格式。"""
    return re.sub(r"[^a-z0-9]", "", name.lower())


def normalize_aliases(name, *values):
    """保留不同语言和别名，去掉和展示名重复的项。"""
    return sorted({value.strip() for value in values if value and value.strip() != name and value.strip()})


def prepare_inputs(directory):
    """仅下载转换器缺少的固定版本输入。"""
    if not (directory / "rex.zip").exists():
        urlretrieve(f"https://codeload.github.com/RexQian/Fribbels-Epic-7-Optimizer/zip/refs/tags/{REX_TAG}",
                    directory / "rex.zip")
    for filename, upstream in LIBRARY_INPUTS.items():
        if not (directory / filename).exists():
            urlretrieve(f"{MOBILE_RAW}/{upstream}", directory / filename)


def import_artifact_portraits(sources, directory, portraits):
    """下载原始小图；复用已验证的文件，并拒绝用占位素材充数。"""
    cache = directory / "artifactPortraits"
    cache.mkdir(exist_ok=True)

    def copy_portrait(task):
        entry, path = task
        filename = entry["id"] + ".png"
        destination = portraits / filename
        source = cache / filename
        for local in (source, destination):
            if local.exists():
                image = local.read_bytes()
                if png_image(image):
                    if local != destination:
                        destination.write_bytes(image)
                    return entry, filename

        if not path:
            return entry, None
        url = MOBILE_RAW + "/public" + path
        for attempt in range(2):
            try:
                with urlopen(url, timeout=12) as response:
                    image = response.read(256 * 1024)
                if png_image(image):
                    source.write_bytes(image)
                    destination.write_bytes(image)
                    return entry, filename
                break
            except (URLError, TimeoutError, ConnectionError):
                if attempt == 1:
                    break
        return entry, None

    with ThreadPoolExecutor(max_workers=12) as pool:
        for entry, filename in pool.map(copy_portrait, sources):
            if filename:
                entry["portrait"] = filename


def png_image(image):
    """校验小图格式和结束标记，避免写入错误页及截断的响应。"""
    return image.startswith(b"\x89PNG\r\n\x1a\n") and image.endswith(b"IEND\xaeB`\x82")


def skill_hints(skill):
    """编译确定的伤害分支元数据，复杂技能继续保留原说明。"""
    text = skill.get("description", "")
    healing = ("恢复生命" in text or "恢复" in text or "防护罩" in text)
    if skill.get("dealsDamage"):
        targeting = "enemies" if skill.get("isAoe") else "enemy"
    elif "全体我军" in text:
        targeting = "allies"
    elif "我军目标" in text or (healing and "使目标" in text):
        targeting = "ally"
    else:
        targeting = "self"
    groups = skill.get("multipliers") or []
    primary = next((group for group in groups if group["id"] == "skill_multiplier"), {})
    scaling = {}
    for entry in primary.get("items", []):
        kind, value = entry["key"], entry.get("displayValue", "")
        if kind == "def_pen" and re.fullmatch(r"[0-9.]+%", value):
            scaling["penetration"] = float(value[:-1]) / 100
        if kind.startswith("BF_BONUSATT_UP_STATUS_ADD_"):
            dimension = SCALE_FIELDS.get(kind.removeprefix("BF_BONUSATT_UP_STATUS_ADD_"))
            coefficient = re.match(r"([0-9.]+)%", value)
            if dimension and coefficient:
                key = dimension[1] if "目标" in value else dimension[0]
                scaling[key] = float(coefficient[1]) / 100
    cooldown = re.search(r"冷却时间(\d+)", skill.get("cooldown") or "")
    soul = skill.get("soulBurn") or {}
    return {
        "targeting": targeting,
        "cooldown": int(cooldown[1]) if cooldown else 0,
        "soulGain": skill.get("soulGain") or 0,
        "soulCost": soul.get("cost") or 0,
        "soulText": soul.get("description") or "",
        "scaling": scaling,
    }


def convert(directory, destination):
    """把 Rex 稳定 ID、头像与移动资料库说明合并成随应用分发的 JSON。"""
    names_cn, names_tw, names_us = (read_json(directory / f"{locale}.json") for locale in ("cn", "tw", "us"))
    aliases = read_json(directory / "aliases.json")
    hero_library = {row["gameId"]: row for row in read_json(directory / "heroLibrary.json") if row.get("gameId")}
    artifact_library = {name_key(row["nameEn"]): row for row in read_json(directory / "artifactLibrary.json") if row.get("nameEn")}
    artifact_keys = {name_key(value): key for key, value in names_us["artifacts"].items()}
    portraits = destination / "portraits"
    portraits.mkdir(parents=True, exist_ok=True)
    heroes, artifacts, artifact_images = [], [], []

    with ZipFile(directory / "rex.zip") as upstream:
        prefix = upstream.namelist()[0].split("/")[0] + "/data/"
        paths = set(upstream.namelist())
        source_heroes = json.loads(upstream.read(prefix + "cache/herodata.json"))
        source_artifacts = json.loads(upstream.read(prefix + "cache/artifactdata.json"))
        for row in source_heroes.values():
            game_id, source_id = row["code"], row["_id"]
            library_id = HERO_LIBRARY_IDS.get(game_id, game_id)
            library = hero_library.get(library_id, {})
            name = library.get("name") or names_cn["heroes"].get(source_id) or row["name"]
            base = row["calculatedStatus"]["lv60SixStarFullyAwakened"]
            stats = {key: round(base[field] * 100, 4) if key in PERCENTAGE_STATS else base[field]
                     for key, field in STAT_KEYS.items()}
            icon = Path(row["assets"]["icon"]).name
            source_icon = prefix + "cachedimages/" + icon
            portrait = None
            if re.fullmatch(r"[a-zA-Z0-9_]+\.png", icon) and source_icon in paths and icon != "question_circle.png":
                (portraits / icon).write_bytes(upstream.read(source_icon))
                portrait = icon
            thumbnail = Path(row["assets"]["thumbnail"]).name
            has_large_thumbnail = re.fullmatch(r"[a-zA-Z0-9_]+\.png", thumbnail) and prefix + "cachedimages/" + thumbnail in paths
            artwork = (MOBILE_RAW + "/public" + library["artwork"] if library.get("artwork") else
                       REX_RAW + "/data/cachedimages/" + thumbnail if has_large_thumbnail else None)
            ordered_skills = library.get("skills", [])
            library_skills = {skill["id"]: skill for skill in ordered_skills}
            skills = []
            for index, slot in enumerate(SLOTS if game_id not in MONSTER_SKILLS else (), 1):
                skill = row.get("skills", {}).get(slot, {})
                details = library_skills.get(f"sk_{library_id}_{index}") or (ordered_skills[index - 1] if len(ordered_skills) >= index else {})
                skills.append({
                    "slot": slot.lower(), "name": details.get("name", slot),
                    "description": details.get("description", ""),
                    "ranks": [level["text"] for level in details.get("enhancements", [])],
                    **{key: skill[key] for key in ("rate", "pow") if key in skill},
                    **(skill_hints(details) if details and game_id == library_id else {}),
                })
            if game_id in MONSTER_SKILLS:
                skills = [{"slot": SLOTS[index].lower(), "name": title, "description": detail, "ranks": []}
                          for index, (title, detail) in enumerate(MONSTER_SKILLS[game_id])]
            equipment = [{"name": item["name"], "description": item.get("description", ""),
                          "effects": [option["description"] for option in item.get("skillOptions", [])],
                          "stat": item.get("mainStat")}
                         for item in library.get("exclusives", [])]
            heroes.append({
                "id": game_id, "name": name, "job": row["role"], "element": row["attribute"],
                "rarity": row["rarity"], "stats": stats, "skills": skills,
                "aliases": normalize_aliases(name, row["name"], names_cn["heroes"].get(source_id),
                                              names_tw["heroes"].get(source_id), library.get("nameZht"),
                                              *aliases["heroes"].get(source_id, []), *library.get("nicknames", [])),
                **({"portrait": portrait} if portrait else {}),
                **({"artwork": artwork} if artwork else {}),
                **({"monster": True} if game_id in MONSTER_SKILLS else {}),
                **({"equipment": equipment} if equipment else {}),
            })
        artifact_groups = {}
        for row in source_artifacts.values():
            artifact_groups.setdefault(row["code"], []).append(row)
        for code, variants in artifact_groups.items():
            if len(variants) > 1:
                canonical = ARTIFACT_CANONICAL_NAMES.get(code)
                row = next((entry for entry in variants if entry["name"] == canonical), None)
                if row is None:
                    raise ValueError(f"神器 {code} 有未核对的重复条目")
            else:
                row = variants[0]
            english = row["name"]
            key = artifact_keys.get(name_key(english), name_key(english))
            library = artifact_library.get(name_key(english), {})
            name = library.get("name") or names_cn["artifacts"].get(key) or english
            stats = row["stats"]
            artifacts.append({
                "id": row["code"], "name": name, "job": row["role"] or "common",
                "rarity": row["rarity"], "attack": [stats["attack"], stats["attack"] * 13],
                "health": [stats["health"], stats["health"] * 13],
                "description": library.get("skillDescription"),
                **({"artwork": MOBILE_RAW + "/public" + library["artwork"]} if library.get("artwork") else {}),
                "aliases": normalize_aliases(name, english, library.get("nameZht"), names_tw["artifacts"].get(key),
                                              *aliases["artifacts"].get(key, []), *(entry["name"] for entry in variants)),
            })
            artifact_images.append((artifacts[-1], library.get("image")))

    import_artifact_portraits(artifact_images, directory, portraits)
    for items in (heroes, artifacts):
        if len(items) != len({entry["id"] for entry in items}):
            raise ValueError("资料包含重复游戏 ID")
        items.sort(key=lambda entry: (entry["name"].casefold(), entry["id"]))

    result = {"schemaVersion": 1, "dataVersion": REX_TAG, "rulesVersion": "asia-battle-3",
              "sources": [f"{REX}/tree/{REX_TAG}", f"{MOBILE}/tree/{MOBILE_TAG}",
                          "https://github.com/tyopoyt/epic7-damage-calc", MONSTER_REFERENCE],
              "heroes": heroes, "artifacts": artifacts}
    (destination / "catalog.json").write_text(json.dumps(result, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"导入 {len(heroes)} 名英雄、{len(artifacts)} 件神器；"
          f"小图覆盖英雄 {sum('portrait' in hero for hero in heroes)}、神器 {sum('portrait' in item for item in artifacts)}。")
    for item in artifacts:
        if "portrait" not in item:
            print(f"神器暂无可用原图：{item['id']} {item['name']}")


def main():
    """支持从上游重建，也支持复用已下载的输入快照。"""
    parser = argparse.ArgumentParser()
    parser.add_argument("--inputs", type=Path)
    args = parser.parse_args()
    with TemporaryDirectory(prefix="e7-data-") as temporary:
        directory = args.inputs or Path(temporary)
        prepare_inputs(directory)
        convert(directory, APP_ROOT / "public" / "gameData")


if __name__ == "__main__":
    main()
