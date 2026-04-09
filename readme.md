# wxapkg 加密包解密 unity 版本

## 第一步 获取小程序 wxapkg

## 第二步 使用 main 脚本解密

```
命令行举例 python3 main.py --wxid wx4adc3f05942e356c -i "/Users/jm/Downloads/猫加动画/wx4adc3f05942e356c/33/_data-package_.wxapkg" --out dec.wxapkg
```

## 第三步 使用 wxappUnpacker 解密加密后的 wxapkg 文件

## 第四步骤解压.br 格式的文件

.br 是 Brotli 压缩格式，需先解压才能继续处理。办法：
macOS 已带 brotli 命令：brotli --decompress file.br 或 brotli -d file.br，会生成同名无 .br 后缀的解压文件。
Python 也能处理：python3 - <<'PY' ... 用 brotli 模块或标准库 brotli（需 pip install brotli）。

## 第五步 使用 AssetStudioModGUI 工具解密

原地址：
https://github.com/BlackTrace/pc_wxapkg_decrypt

# 新增自动化解包脚本

执行 decrypt_and_unpack.py 按照提示输入就行
解密后资源 cocos 直接用 unity 在拿工具 AssetStudio 解密下就可以
unity 资源可以先看下游戏包的缓存目录是否有分包.bin 格式的文件

1. 输入 wxid
2. 输入解包的根目录位置
