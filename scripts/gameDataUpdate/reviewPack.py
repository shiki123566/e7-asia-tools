import argparse
import copy
import hashlib
import json
import re
from pathlib import Path

# 资料以稳定 ID 和相对字段路径生成可独立批准的条目。
SECTIONS = ("heroes", "artifacts", "heroRules", "artifactRules")
MISSING = object()


def read(path):
    """读取 UTF-8 JSON 文件。"""
    return json.loads(path.read_text(encoding="utf-8-sig"))


def canonical(value):
    """统一发布数据的字节序列，计算校验和使用同一份编码。"""
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode("utf-8")


def index(pack, section):
    """把资料条目归到 ID，规则映射可直接读取。"""
    values = pack.get(section, [])
    return values if isinstance(values, dict) else {entry["id"]: entry for entry in values}


def differences(old, new, path=()):
    """在现有条目的对象结构内定位修改的叶字段。"""
    if isinstance(old, dict) and isinstance(new, dict):
        for key in sorted(old.keys() | new.keys()):
            yield from differences(old.get(key, MISSING), new.get(key, MISSING), path + (key,))
    elif old != new:
        yield path, old, new


def changes(base, candidate):
    """生成稳定的审核编号、旧值、新值和字段路径。"""
    for section in SECTIONS:
        old_index, new_index = index(base, section), index(candidate, section)
        for item_id in sorted(old_index.keys() | new_index.keys()):
            for path, old, new in differences(old_index.get(item_id, MISSING), new_index.get(item_id, MISSING)):
                detail = {"section": section, "id": item_id, "path": list(path),
                          "operation": "remove" if new is MISSING else "add" if old is MISSING else "edit",
                          "old": None if old is MISSING else old, "new": None if new is MISSING else new}
                approval = hashlib.sha256(canonical(detail)).hexdigest()[:16]
                yield approval, detail


def publish(base, candidate, allowed, items, output, version, rules):
    """仅应用确认清单中批准的变化，生成供 HTTPS 托管的清单和数据包。"""
    if not all(re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]{0,63}", value) for value in (version, rules)):
        raise ValueError("版本名称格式无效")
    if not allowed or allowed - items.keys():
        raise ValueError("批准清单为空或包含过期、未知编号")
    result = copy.deepcopy(base)
    for section in SECTIONS:
        rows = index(result, section)
        for approval, item in items.items():
            if approval not in allowed or item["section"] != section:
                continue
            keys = (item["id"], *item["path"])
            destination = rows
            for key in keys[:-1]:
                destination = destination[key]
            if item["operation"] == "remove":
                del destination[keys[-1]]
            else:
                destination[keys[-1]] = item["new"]
        if section in ("heroes", "artifacts"):
            result[section] = sorted(rows.values(), key=lambda item: (item["name"].casefold(), item["id"]))
        elif rows:
            result[section] = rows
        else:
            result.pop(section, None)
    result["dataVersion"], result["rulesVersion"] = version, rules
    result["sources"] = list(dict.fromkeys([*base["sources"], *candidate["sources"]]))
    package = canonical(result)
    manifest = {"schemaVersion": 1, "dataVersion": version, "rulesVersion": rules,
                "sha256": hashlib.sha256(package).hexdigest(), "package": "catalog.json"}
    output.mkdir(parents=True, exist_ok=True)
    if (output / "manifest.json").exists() or (output / "catalog.json").exists():
        raise ValueError("发布目录已包含文件，请指定一个新目录")
    (output / "catalog.json").write_bytes(package)
    (output / "manifest.json").write_bytes(canonical(manifest))


def main():
    """审核与载包分两步执行，不自动上传或发布游戏差异。"""
    parser = argparse.ArgumentParser()
    parser.add_argument("base", type=Path)
    parser.add_argument("candidate", type=Path)
    parser.add_argument("--approved", type=Path)
    parser.add_argument("--output", type=Path)
    parser.add_argument("--version")
    parser.add_argument("--rules")
    args = parser.parse_args()
    base, candidate = read(args.base), read(args.candidate)
    if base["schemaVersion"] != 1 or candidate["schemaVersion"] != 1:
        raise ValueError("当前转换器仅支持 schemaVersion 1")
    items = dict(changes(base, candidate))
    if args.approved:
        if not args.output or not args.version or not args.rules:
            parser.error("生成数据包需同时填写 --output、--version 和 --rules")
        allowed = set(read(args.approved))
        publish(base, candidate, allowed, items, args.output, args.version, args.rules)
    else:
        print(json.dumps(items, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
