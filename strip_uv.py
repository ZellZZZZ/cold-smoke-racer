"""从 car2.glb 里剥离死数据 TEXCOORD_0。

依据（已实测）：该模型的 17 个材质 baseColorFactor 全是纯色，images/textures/samplers 均为 0，
材质引用贴图次数 = 0。所以 51 个 primitive 上的 TEXCOORD_0（VEC2/f32，每顶点 8 字节）没有任何消费者。

顶点是交错布局：stride 32 = [pos 0-11][nrm 12-23][uv 24-31]。
剥离后 stride 24 = [pos 0-11][nrm 12-23]，位置与法线的字节与字节顺序完全不动。

用法：
  python scratch/strip_uv.py <输入.glb> <输出.glb>
"""
import struct, json, sys, os

MAGIC = 0x46546C67
JSON_CHUNK = 0x4E4F534A
BIN_CHUNK = 0x004E4942


def load(path):
    d = open(path, "rb").read()
    magic, ver, total = struct.unpack("<III", d[:12])
    if magic != MAGIC:
        raise SystemExit("not a GLB")
    jlen, jtype = struct.unpack("<II", d[12:20])
    j = json.loads(d[20:20 + jlen].decode("utf-8"))
    off = 20 + jlen
    blen, btype = struct.unpack("<II", d[off:off + 8])
    b = d[off + 8:off + 8 + blen]
    return j, b


def save(path, j, b):
    jb = json.dumps(j, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    while len(jb) % 4:
        jb += b" "
    bb = bytearray(b)
    while len(bb) % 4:
        bb.append(0)
    total = 12 + 8 + len(jb) + 8 + len(bb)
    out = bytearray()
    out += struct.pack("<III", MAGIC, 2, total)
    out += struct.pack("<II", len(jb), JSON_CHUNK) + jb
    out += struct.pack("<II", len(bb), BIN_CHUNK) + bytes(bb)
    open(path, "wb").write(bytes(out))


def main(src, dst):
    j, b = load(src)
    views = j["bufferViews"]

    # 1) 重建 BIN：stride=32 的顶点 view 压成 24（丢 UV），其余原样搬
    vert = {i for i, bv in enumerate(views) if bv.get("byteStride") == 32}
    newbin = bytearray()
    for i, bv in enumerate(views):
        off = bv.get("byteOffset", 0)
        ln = bv["byteLength"]
        while len(newbin) % 4:
            newbin.append(0)
        bv["byteOffset"] = len(newbin)
        if i in vert:
            n = ln // 32
            if n * 32 != ln:
                raise SystemExit(f"view {i}: byteLength {ln} not a multiple of 32")
            for k in range(n):
                s = off + k * 32
                newbin += b[s:s + 24]
            bv["byteStride"] = 24
            bv["byteLength"] = n * 24
        else:
            newbin += b[off:off + ln]

    # 2) 删掉所有 TEXCOORD_0 引用
    n_tc = 0
    for m in j["meshes"]:
        for p in m["primitives"]:
            if "TEXCOORD_0" in p["attributes"]:
                p["attributes"].pop("TEXCOORD_0")
                n_tc += 1

    # 3) 收集仍被引用的 accessor，重建列表并重映射
    used = set()
    for m in j["meshes"]:
        for p in m["primitives"]:
            used.update(p["attributes"].values())
            if "indices" in p:
                used.add(p["indices"])
    for sk in j.get("skins", []):
        if "inverseBindMatrices" in sk:
            used.add(sk["inverseBindMatrices"])
    for an in j.get("animations", []):
        for sp in an["samplers"]:
            used.add(sp["input"])
            used.add(sp["output"])

    amap = {}
    accs = []
    for old_i, acc in enumerate(j["accessors"]):
        if old_i not in used:
            continue
        amap[old_i] = len(accs)
        accs.append(dict(acc))
    j["accessors"] = accs

    for m in j["meshes"]:
        for p in m["primitives"]:
            p["attributes"] = {k: amap[v] for k, v in p["attributes"].items()}
            if "indices" in p:
                p["indices"] = amap[p["indices"]]
    for sk in j.get("skins", []):
        if "inverseBindMatrices" in sk:
            sk["inverseBindMatrices"] = amap[sk["inverseBindMatrices"]]
    for an in j.get("animations", []):
        for sp in an["samplers"]:
            sp["input"] = amap[sp["input"]]
            sp["output"] = amap[sp["output"]]

    j["buffers"] = [{"byteLength": len(newbin)}]

    save(dst, j, bytes(newbin))
    print(f"{src} ({os.path.getsize(src)/1048576:.2f} MB) -> {dst} ({os.path.getsize(dst)/1048576:.2f} MB)")
    print(f"剥离 TEXCOORD_0：{n_tc} 个 primitive；bufferView {len(views)} 个；accessor {len(accs)} 个（原 {len(j['accessors'])}）")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
