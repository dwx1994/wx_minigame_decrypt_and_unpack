#!/usr/bin/env python3
"""
一键解密并解包 wxapkg。

使用项目根目录下的 `Decrypt/` 文件夹：
- 扫描其中所有未解密的 `.wxapkg` 文件（跳过已经是 `*.dec.wxapkg` 的结果）；
- 调用本项目 `main.py` 中的解密逻辑，将解密后的 wxapkg 统一输出到项目根目录 `Decrypt/`；
- 调用 `wxappUnpacker/wuWxapkg.js` 解包解密后的 wxapkg；
- 最后把解包结果目录移动到项目根目录 `res/` 下。
"""

from __future__ import annotations

import shutil
import subprocess
import sys
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path


@dataclass(frozen=True, slots=True)
class RunPaths:
    """
    运行过程中用到的路径集合。

    Args:
        root (Path): 项目根目录。
        decrypt_dir (Path): 解密输出目录（根目录下 `Decrypt/`）。
        res_dir (Path): 解包输出目录（根目录下 `res/`）。

    Returns:
        None
    """

    root: Path
    decrypt_dir: Path
    res_dir: Path


def _project_root() -> Path:
    """
    获取项目根目录（以本脚本所在目录为根）。

    Args:
        None

    Returns:
        Path: 项目根目录路径。
    """

    return Path(__file__).resolve().parent


def _ensure_dirs(paths: RunPaths) -> None:
    """
    创建运行所需目录（若不存在则创建）。

    Args:
        paths (RunPaths): 运行路径集合。

    Returns:
        None: 无返回值。
    """

    paths.decrypt_dir.mkdir(parents=True, exist_ok=True)
    paths.res_dir.mkdir(parents=True, exist_ok=True)


def _prompt_non_empty(prompt: str) -> str:
    """
    提示用户输入非空字符串。

    Args:
        prompt (str): 输入提示文案。

    Returns:
        str: 用户输入的非空字符串。
    """

    while True:
        value = input(prompt).strip()
        if value:
            return value
        print("输入不能为空，请重试。")


def _prompt_path(prompt: str) -> Path:
    """
    提示用户输入存在的文件路径。

    Args:
        prompt (str): 输入提示文案。

    Returns:
        Path: 解析后的文件路径（确保存在且为文件）。
    """

    while True:
        raw = input(prompt).strip().strip('"').strip("'")
        p = Path(raw).expanduser()
        if p.exists() and p.is_file():
            return p
        print(f"路径无效或文件不存在：{p}，请重试。")


def _prompt_dir(prompt: str) -> Path:
    """
    提示用户输入存在的目录路径。

    Args:
        prompt (str): 输入提示文案。

    Returns:
        Path: 解析后的目录路径（确保存在且为目录）。
    """

    while True:
        raw = input(prompt).strip().strip('"').strip("'")
        p = Path(raw).expanduser()
        if p.exists() and p.is_dir():
            return p
        print(f"路径无效或目录不存在：{p}，请重试。")


def _unique_path(base: Path) -> Path:
    """
    当目标路径冲突时，生成带时间戳的唯一路径。

    Args:
        base (Path): 期望的基础路径。

    Returns:
        Path: 不与现有路径冲突的路径。
    """

    if not base.exists():
        return base
    stamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    # 必须保持扩展名不变（例如 .wxapkg），否则下游工具会按“文件名去后缀”生成输出目录，
    # 容易出现“输出目录名与输入文件路径相同”的冲突。
    return base.with_name(f"{base.stem}_{stamp}{base.suffix}")


def decrypt_to_dir(*, wxid: str, wxapkg_path: Path, out_dir: Path) -> Path:
    """
    解密指定 wxapkg，并把解密后的文件输出到给定目录。

    Args:
        wxid (str): 小程序 wxid。
        wxapkg_path (Path): 需要解密的 wxapkg 文件路径。
        out_dir (Path): 解密输出目录。

    Returns:
        Path: 解密后的 wxapkg 文件路径。
    """

    # 复用 main.py 的解密实现，避免参数/算法漂移
    try:
        from main import decrypt_package  # type: ignore
    except Exception as exc:  # pragma: no cover
        raise RuntimeError("无法导入 main.py（或其依赖未安装）。请先确保能运行 `python3 main.py ...`。") from exc

    out_dir.mkdir(parents=True, exist_ok=True)

    safe_stem = wxapkg_path.stem or "dec"
    dec_path = out_dir / f"{safe_stem}.dec.wxapkg"
    dec_path = _unique_path(dec_path)

    decrypt_package(
        wxid=wxid,
        iv="the iv: 16 bytes",
        salt="saltiest",
        wxapkg_path=str(wxapkg_path),
        dec_wxapkg_path=str(dec_path),
    )
    return dec_path


def unpack_with_wxapp_unpacker(
    *,
    root: Path,
    dec_wxapkg_path: Path,
    main_dir: Path | None = None,
) -> Path:
    """
    调用 wxappUnpacker 的 `wuWxapkg.js` 解包指定的（已解密）wxapkg。

    当解包脚本检测到“分包后的子包”时，需要通过 `-s=<Main Dir>` 指定主包目录。
    本函数会在检测到该错误时自动重试一次（如果提供了 main_dir）。

    Args:
        root (Path): 项目根目录（用于设置工作目录）。
        dec_wxapkg_path (Path): 已解密的 wxapkg 文件路径。
        main_dir (Path | None): 主包解包目录（包含 `app-service.js` 或 `game.js`）。

    Returns:
        Path: 解包生成的目录路径。
    """

    js = root / "wxappUnpacker" / "wuWxapkg.js"
    if not js.exists():
        raise FileNotFoundError(f"未找到解包脚本：{js}")

    def run_cmd(cmd: list[str]) -> subprocess.CompletedProcess[str]:
        proc = subprocess.run(
            cmd,
            cwd=str(root),
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            check=False,
        )
        print(proc.stdout)
        return proc

    proc = run_cmd(["node", str(js), str(dec_wxapkg_path)])
    if proc.returncode != 0:
        subpkg_marker = "检测到此包是分包后的子包"
        if subpkg_marker in proc.stdout:
            # 让上层决定是否跳过或重试；这里抛出带标记的异常即可
            raise RuntimeError(proc.stdout)
        if main_dir is not None:
            # 保留 main_dir 参数以兼容未来可能需要的重试逻辑，但此处不做自动重试。
            pass
        raise RuntimeError(
            "调用 node 解包失败。\n"
            f"退出码={proc.returncode}\n"
            f"{proc.stdout}"
        )

    produced_dir = dec_wxapkg_path.with_suffix("")  # 去掉 .wxapkg
    if not produced_dir.exists() or not produced_dir.is_dir():
        # wuWxapkg.js 的输出目录名为 basename(name, ".wxapkg")
        produced_dir = dec_wxapkg_path.parent / dec_wxapkg_path.name.removesuffix(".wxapkg")
    if not produced_dir.exists() or not produced_dir.is_dir():
        raise RuntimeError(f"解包完成但未找到输出目录：{produced_dir}")
    return produced_dir


def move_unpack_result(*, unpack_dir: Path, res_dir: Path, name_hint: str) -> Path:
    """
    将解包产物目录移动到根目录 `res/` 下。

    Args:
        unpack_dir (Path): 解包生成的目录。
        res_dir (Path): 根目录 `res/`。
        name_hint (str): 目标目录名建议（例如 wxid 或原包名）。

    Returns:
        Path: 最终落盘到 `res/` 下的目录路径。
    """

    res_dir.mkdir(parents=True, exist_ok=True)
    target = res_dir / name_hint
    target = _unique_path(target)
    shutil.move(str(unpack_dir), str(target))
    return target


def main() -> None:
    """
    交互式入口：读取指定目录中所有 `.wxapkg`，逐个解密并解包到 `res/`。

    Args:
        None

    Returns:
        None: 无返回值，过程信息会打印到控制台。
    """

    root = _project_root()
    paths = RunPaths(root=root, decrypt_dir=root / "Decrypt", res_dir=root / "res")
    _ensure_dirs(paths)

    wxid = _prompt_non_empty("请输入需要解密/解包的 wxid：")
    unpack_dir = _prompt_dir("请输入需要解包的目录（包含 .wxapkg 的文件夹）：")

    input_wxapkg_files = sorted(
        p
        for p in unpack_dir.rglob("*.wxapkg")
        # 跳过已经解密过的结果，避免二次解密
        if not p.name.endswith(".dec.wxapkg")
    )

    print(f"\n项目根目录：{paths.root}")
    print(f"扫描输入目录：{unpack_dir}")
    print(f"解密输出目录：{paths.decrypt_dir}")
    print(f"解包输出目录：{paths.res_dir}\n")

    if not input_wxapkg_files:
        print("在指定目录下未找到未解密的 .wxapkg 文件（已跳过 *.dec.wxapkg）。")
        raise SystemExit(1)

    print(f"发现 {len(input_wxapkg_files)} 个待处理 .wxapkg 文件：")
    for p in input_wxapkg_files:
        print(f" - {p}")

    processed: list[tuple[Path, Path]] = []
    skipped: list[Path] = []
    subpkg_marker = "检测到此包是分包后的子包"

    for idx, wxapkg_path in enumerate(input_wxapkg_files, start=1):
        print(f"\n[{idx}/{len(input_wxapkg_files)}] 开始处理：{wxapkg_path}")

        print("  开始解密 wxapkg ...")
        dec_path = decrypt_to_dir(wxid=wxid, wxapkg_path=wxapkg_path, out_dir=paths.decrypt_dir)
        print(f"  解密完成：{dec_path}")

        print("  开始调用 wxappUnpacker 解包 ...")
        try:
            unpack_dir = unpack_with_wxapp_unpacker(
                root=paths.root,
                dec_wxapkg_path=dec_path,
                main_dir=None,
            )
        except RuntimeError as exc:
            # 按你的要求：跳过子包/分包检测类异常，继续下一个文件
            if subpkg_marker in str(exc) or "分包后的子包" in str(exc):
                print("  检测到子包，已跳过该 wxapkg。")
                skipped.append(wxapkg_path)
                continue
            raise
        print(f"  解包产物目录：{unpack_dir}")

        # 默认用“原包名”作为 res 下目录名；如果你更希望按 wxid 分组，可改为 name_hint=wxid
        name_hint = wxapkg_path.stem
        final_dir = move_unpack_result(unpack_dir=unpack_dir, res_dir=paths.res_dir, name_hint=name_hint)
        print(f"  完成：解包结果已移动到：{final_dir}")

        processed.append((wxapkg_path, final_dir))

    print("\n全部处理完成。")
    # 简略汇总
    for src, dst in processed:
        print(f" - {src.name} -> {dst}")
    if skipped:
        print("\n以下包检测为子包，已跳过：")
        for p in skipped:
            print(f" - {p}")


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print("\n已取消。")
        raise SystemExit(130)
