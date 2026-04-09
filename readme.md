# wxapkg-decrypt-unpack

微信小程序 PC 端缓存 `.wxapkg` 加密包的一键解密与解包工具，支持桌面 GUI 和命令行两种使用方式。

![Electron](https://img.shields.io/badge/Electron-29-47848F?logo=electron)
![Python](https://img.shields.io/badge/Python-3.8+-3776AB?logo=python&logoColor=white)
![Platform](https://img.shields.io/badge/Platform-macOS%20%7C%20Windows-lightgrey)
![License](https://img.shields.io/badge/License-MIT-green)

## 功能特性

- 解密 PC 端微信缓存的加密 `.wxapkg` 文件（AES-256-CBC + XOR）
- 解包 wxapkg 为可读源码（JS / WXML / WXSS / JSON）
- 自动识别并跳过分包（子包）
- 支持 Brotli（`.br`）压缩文件解压
- 提供 Electron 桌面 GUI，开箱即用
- 提供 Python CLI，适合批量自动化处理

## 项目结构

```
├── main.py                    # 核心解密脚本（Python CLI）
├── decrypt_and_unpack.py      # 批量自动化解密解包脚本
├── Decrypt/                   # 待解密 wxapkg 文件存放目录
├── res/                       # 解包结果输出目录
├── electron-app/              # Electron 桌面应用
│   ├── main.js                # 主进程
│   ├── preload.js             # IPC 桥接
│   ├── src/
│   │   ├── decrypt.js         # Node.js 解密逻辑
│   │   └── pipeline.js        # 解密解包流水线
│   └── renderer/
│       ├── index.html         # 界面
│       ├── renderer.js        # 前端逻辑
│       └── styles.css         # 样式
└── wxappUnpacker/             # wxapkg 解包器（Node.js）
    ├── wuWxapkg.js            # 解包入口
    ├── wuWxml.js              # WXML 还原
    ├── wuWxss.js              # WXSS 还原
    ├── wuJs.js                # JS 拆分
    └── wuConfig.js            # 配置文件处理
```

## 环境要求

- Python 3.8+
- Node.js 16+
- pycryptodome（Python 依赖）

## 安装

```bash
# 克隆仓库
git clone https://github.com/dwx1994/wx_minigame_decrypt_and_unpack.git
cd wxapkg-decrypt-unpack

# 安装 Python 依赖
pip install pycryptodome

# 安装 wxappUnpacker 依赖
cd wxappUnpacker && npm install && cd ..

# （可选）安装 Electron 桌面应用依赖
cd electron-app && npm install && cd ..
```

## 使用方式

### 方式一：Electron 桌面应用（推荐）

```bash
cd electron-app
npm start
```

1. 输入小程序 wxid（如 `wx1234567890abcdef`）
2. 选择 `.wxapkg` 文件所在目录
3. 选择输出目录
4. 点击「开始解密解包」

### 方式二：Python 命令行（单文件）

```bash
python3 main.py --wxid <小程序wxid> -i <wxapkg文件路径> --out <输出路径>

# 示例
python3 main.py --wxid wx4adc3f05942e356c \
  -i "/path/to/__APP__.wxapkg" \
  --out decrypted.wxapkg
```

参数说明：

| 参数             | 说明                     | 默认值             |
| ---------------- | ------------------------ | ------------------ |
| `--wxid`         | 小程序 ID（必填）        | —                  |
| `-i` / `--input` | 待解密的 wxapkg 文件路径 | `__APP__.wxapkg`   |
| `--out`          | 解密后输出路径           | `dec.wxapkg`       |
| `--salt`         | PBKDF2 salt              | `saltiest`         |
| `--iv`           | AES CBC IV               | `the iv: 16 bytes` |

### 方式三：批量自动化

```bash
# 将 .wxapkg 文件放入 Decrypt/ 目录，然后执行：
python3 decrypt_and_unpack.py
```

按提示输入 wxid 和 wxapkg 根目录路径，脚本会自动完成：

1. 扫描并解密所有 `.wxapkg` 文件
2. 调用 wxappUnpacker 解包
3. 将结果移动到 `res/` 目录

### 解包后处理

解密解包后如遇 `.br` 文件，需先解压 Brotli：

```bash
# macOS / Linux
brotli -d file.br

# 或使用 Python
pip install brotli
python3 -c "import brotli, sys; open(sys.argv[1][:-3],'wb').write(brotli.decompress(open(sys.argv[1],'rb').read()))" file.br
```

游戏类小程序（Unity / Cocos）的资源文件可使用 [AssetStudio](https://github.com/Perfare/AssetStudio) 进一步提取。

## wxid 获取方式

PC 端微信小程序缓存路径中包含 wxid，通常位于：

```
# Windows
%USERPROFILE%\Documents\WeChat Files\Applet\<wxid>\

# macOS
~/Library/Containers/com.tencent.xinWeChat/Data/.wxapplet/packages/<wxid>/
```

## 加密原理

| 步骤         | 说明                                                            |
| ------------ | --------------------------------------------------------------- |
| 密钥派生     | PBKDF2-SHA1（wxid, salt="saltiest", iterations=1000, dklen=32） |
| 前 1024 字节 | AES-256-CBC 解密（IV="the iv: 16 bytes"）                       |
| 剩余字节     | XOR 解密（key = wxid 倒数第二个字节）                           |

## 打包分发

```bash
cd electron-app

# macOS（生成 .dmg）
npm run dist

# Windows（生成 .exe 安装包）
npm run dist
```

## 致谢

- [wxappUnpacker](https://github.com/qwerty472123/wxappUnpacker) — wxapkg 解包核心
- [pc_wxapkg_decrypt](https://github.com/BlackTrace/pc_wxapkg_decrypt) — 解密算法参考

## License

[MIT](LICENSE)
