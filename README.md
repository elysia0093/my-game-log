# 我的游戏库 (my-game-log)

纯前端静态游戏记录网站（原生 HTML / CSS / JavaScript + JSON 数据文件）。

## 本地预览

由于浏览器安全限制，直接双击 `index.html` 无法通过 `fetch` 读取本地 JSON。请用以下任一方式打开：

1. **终端启动临时服务**（在 `my-game-log` 目录下运行）：
   ```bash
   python3 -m http.server 8000
   ```
   然后浏览器访问 `http://localhost:8000`
2. **VS Code**：安装 Live Server 插件，右键 `index.html` 选择 `Open with Live Server`。

## 如何新增游戏

1. 把游戏封面图放到 `covers/` 文件夹（推荐压缩为 `.webp` 格式）。
2. 打开 `data/games.json`，按现有格式追加一条对象记录并保存即可。
   - `genre` 字段支持单个字符串（如 `"JRPG"`），也支持多个类型数组（如 `["动作冒险", "开放世界"]`），顶部类型筛选下拉框会自动根据 `games.json` 里的内容生成选项，无需手动改 HTML。

## 免费部署上线

将整个文件夹推送到 GitHub 仓库，在仓库的 `Settings -> Pages` 中开启 GitHub Pages，即可生成可随时访问的个人游戏库网址。
