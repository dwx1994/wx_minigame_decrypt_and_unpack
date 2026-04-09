#!/usr/bin/env python3
"""wxapkg 解密脚本（Python 版本）。"""

from __future__ import annotations

import argparse
import hashlib
import logging
from pathlib import Path

from Crypto.Cipher import AES


def parse_args() -> argparse.Namespace:
    """
    解析命令行参数。

    Args:
        None

    Returns:
        argparse.Namespace: 已解析的命令行参数对象。
    """

    parser = argparse.ArgumentParser(description="解密 PC 端缓存的 wxapkg 包")
    parser.add_argument("--wxid", required=True, help="小程序 ID，可在 PC 缓存路径中找到")
    parser.add_argument(
        "--iv",
        default="the iv: 16 bytes",
        help="AES CBC 模式的 IV，通常保持默认值",
    )
    parser.add_argument(
        "--salt",
        default="saltiest",
        help="PBKDF2 使用的 salt，通常保持默认值",
    )
    parser.add_argument(
        "--input",
        "-i",
        dest="wxapkg_path",
        default="__APP__.wxapkg",
        help="需要解密的 wxapkg 文件路径",
    )
    parser.add_argument(
        "--out",
        dest="dec_wxapkg_path",
        default="dec.wxapkg",
        help="输出的解密后 wxapkg 文件路径",
    )
    return parser.parse_args()


def derive_key(wxid: str, salt: str) -> bytes:
    """
    根据 wxid 与 salt 推导出 AES 密钥。

    Args:
        wxid (str): 小程序 ID。
        salt (str): PBKDF2 使用的 salt。

    Returns:
        bytes: 长度为 32 字节的 AES 密钥。
    """

    return hashlib.pbkdf2_hmac(
        "sha1",
        wxid.encode("utf-8"),
        salt.encode("utf-8"),
        1000,
        dklen=32,
    )


def compute_xor_key(wxid: str) -> int:
    """
    计算 XOR 密钥，规则与原 Go 版本保持一致。

    Args:
        wxid (str): 小程序 ID。

    Returns:
        int: 单字节 XOR 密钥。
    """

    wxid_bytes = wxid.encode("utf-8")
    if len(wxid_bytes) >= 2:
        return wxid_bytes[-2]
    return 0x66


def decrypt_package(
    wxid: str,
    iv: str,
    salt: str,
    wxapkg_path: str,
    dec_wxapkg_path: str,
) -> None:
    """
    执行 wxapkg 解密流程。

    Args:
        wxid (str): 小程序 ID。
        iv (str): AES CBC 模式的 IV。
        salt (str): PBKDF2 使用的 salt。
        wxapkg_path (str): 需要解密的文件路径。
        dec_wxapkg_path (str): 输出的解密文件路径。

    Returns:
        None: 无返回值，通过写文件输出解密结果。
    """

    wxapkg_data = Path(wxapkg_path).read_bytes()
    if len(wxapkg_data) < 1030:
        raise ValueError("wxapkg 文件长度不足，无法完成解密")

    derived_key = derive_key(wxid, salt)
    cipher = AES.new(derived_key, AES.MODE_CBC, iv=iv.encode("utf-8"))

    origin_chunk = cipher.decrypt(wxapkg_data[6 : 6 + 1024])
    xor_key = compute_xor_key(wxid)
    tail = bytes(b ^ xor_key for b in wxapkg_data[6 + 1024 :])

    decrypted = origin_chunk[:1023] + tail
    Path(dec_wxapkg_path).write_bytes(decrypted)


def main() -> None:
    """
    脚本入口，读取参数并执行解密。

    Args:
        None

    Returns:
        None: 无返回值，成功时输出提示信息。
    """

    args = parse_args()
    try:
        decrypt_package(
            wxid=args.wxid,
            iv=args.iv,
            salt=args.salt,
            wxapkg_path=args.wxapkg_path,
            dec_wxapkg_path=args.dec_wxapkg_path,
        )
    except Exception as exc:
        logging.error("解密失败: %s", exc)
        raise SystemExit(1) from exc
    print("解密成功")


if __name__ == "__main__":
    main()