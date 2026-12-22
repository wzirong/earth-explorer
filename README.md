# 🌍 Earth Explorer — 从地球飞到可观测宇宙边缘的 3D 浏览器

> An interactive 3D browser that lets you fly from your backyard to the edge of the observable universe — built with real astronomical data.

![从地球到可观测宇宙的七个尺度](docs/screenshots/hero-overview.png)

## ✨ 一句话描述

打开网页，一直往外滚：地球 → 太阳系 → 银河系 → 本星系群 → 室女座超星系团 → 拉尼亚凯亚 → 465 亿光年外的可观测宇宙边缘。行星在此刻的真实位置上，每个星系都来自公开的天文星表。

## 🚀 在线体验

👉 **https://wzirong.github.io/earth-explorer/**

电脑和手机都能用。桌面 App 暂时没有现成的安装包，可以[自己打包](#-桌面版)，几条命令就行。

## 📸 截图

| 地球 · 此刻的昼夜和城市灯火 | 太阳系 · 土星环上的影子 | 银河系 · 太阳在哪条旋臂上 |
|---|---|---|
| ![地球](docs/screenshots/01-earth.png) | ![太阳系](docs/screenshots/02-solar.png) | ![银河系](docs/screenshots/03-galaxy.png) |

| 本星系群 · 仙女座星系 | 室女座超星系团 | 拉尼亚凯亚 · 金色是我们这一边 | 可观测宇宙 |
|---|---|---|---|
| ![本星系群](docs/screenshots/04-localgroup.png) | ![室女座超星系团](docs/screenshots/07-virgo.png) | ![拉尼亚凯亚](docs/screenshots/05-laniakea.png) | ![可观测宇宙](docs/screenshots/06-observable.png) |

## 🌌 包含什么

### 7 个空间尺度

| 尺度 | 跨度 | 画面里有什么 |
|---|---|---|
| 🌍 地球 | 1.3 万公里 | 此刻的昼夜和城市灯火，1,415 座城市，国界与省界，7 个 NASA 卫星图层（真彩影像、夜间灯光、地表和海面温度、降水、气溶胶等） |
| ☀️ 太阳系 | 90 亿公里 | 太阳、八大行星、冥王星和月球。位置、大小、距离、自转轴都按真实比例，时间可以调到 1800–2049 年的任意一天，也可以快进 |
| 🌌 银河系 | 10 万光年 | 太阳、银心黑洞、7 个著名天体和 5 条旋臂 |
| 🌃 本星系群 | 1,000 万光年 | 102 个有名字的真实星系。仙女座、三角座、大小麦哲伦云用的是 NASA 照片，前三个按实测的倾角立体摆放 |
| 🌐 室女座超星系团 | 1.1 亿光年 | 每个点都是一个真实的星系 |
| ✨ 拉尼亚凯亚 | 5.2 亿光年 | 近两万个真实星系，金色的属于拉尼亚凯亚 |
| 🔭 可观测宇宙 | 930 亿光年 | 3.8 万个星系、8,000 个星系团、6,000 个类星体。距离没有压缩，颜色表示光出发时宇宙多少岁 |

### 宇宙大尺度结构

- **公认的**：拉尼亚凯亚、沙普利超星系团、双鱼–鲸鱼超星系团复合体、史隆长城
- **仍有争议的**：伽马暴巨环、巨型超大类星体群、武仙–北冕座长城、巨弧。前两个画的就是论文里的那些天体，武仙–北冕座长城画的是 Swift 卫星测到的伽马暴，巨弧只标出长度和方向。资料卡里都写明了有争议
- **一个方向**：太阳系相对宇宙微波背景的运动

### 著名星系

M31 仙女座 / M33 三角座 / M81 波德 / 半人马 A / M87 室女 A / IC 1101 / EGS-zs8-1 / MACS0647-JD / GN-z11 / JADES-GS-z14-0 / MoM-z14 / 银河系（你在这里）

### 哪些不是照片

- 我们身在银河系里面，拍不到它的全貌。银河系的盘面是 NASA 按巡天数据画的俯视图，上面的天体按真实的方向和距离摆放
- 没有照片的矮星系，大小、扁度、朝向和亮度是实测的，单颗星的位置是随机的
- 星系团里星系的距离由退行速度换算，再按星系群名单收拢；近处（大多在 3,600 万光年以内）用的是实测距离

## 🎮 怎么玩

| 想做什么 | 鼠标 / 触控板 | 触屏 | 键盘 |
|---|---|---|---|
| 缩放。滚到头再继续，就飞进下一个尺度 | 滚轮 | 双指捏合 | <kbd>↑</kbd> <kbd>↓</kbd> |
| 转动地球 / 在宇宙里平移 | 左键拖动 | 单指拖动 / 双指拖动 | |
| 换个角度看 | 右键拖动 | 双指拖动 / 单指拖动 | |
| 换尺度 | 点左侧标尺 | 点底部的 － ＋ 或名字 | <kbd>←</kbd> <kbd>→</kbd>，<kbd>1</kbd>–<kbd>7</kbd> |
| 看某个天体或城市 | 点它，或点底部按钮 | 同左 | |
| 搜索城市、行星、星系 | 顶栏搜索框，中文、拼音、外文名、国家名都行 | 同左 | <kbd>/</kbd> |
| 回到当前尺度的全景 | 底部的「全景」 | 同左 | <kbd>0</kbd> |
| 从头飞一遍 | 顶栏的「导览」 | 同左 | |

地址栏会记住你停在哪里，复制链接就能分享同一个画面。

## 🏃 本地运行

```bash
git clone https://github.com/wzirong/earth-explorer.git
cd earth-explorer
python3 -m http.server 8765
# 打开 http://127.0.0.1:8765
```

或者用 Node：

```bash
npx http-server -p 8765
```

网页版无需 npm install，也没有构建步骤。断网时照样能看，只是少了卫星图层。

## 💻 桌面版

需要 [Node.js](https://nodejs.org) 22.12 以上。Mac 版要在 Mac 上打包，打出来的 App 支持 macOS 13 以上。

```bash
npm install
npm start            # 直接打开
npm run build:mac    # 打包，得到 dist/ 里的 .dmg
npm run build:win    # Windows 安装包，在 Windows 上执行
```

安装包没有开发者签名。自己打包自己用没有影响；发给别人的话，对方第一次要在「系统设置 → 隐私与安全性」里点「仍要打开」。

## 🛠️ 技术栈

- **three.js** r160 — 太阳系到可观测宇宙的六个视图
- **CesiumJS** 1.144 — 地球和 NASA GIBS 卫星图层
- **原生 JavaScript**（ES 模块）— 没有框架，没有构建步骤
- **Electron** 45 — 桌面版

```
earth-explorer/
├── index.html                 # 主页面：地球 + 界面
├── *-view.html                # 六个宇宙视图，也可以单独打开
├── css/
├── js/
│   ├── app.js                 # 七个尺度之间怎么走、界面上显示什么
│   ├── earth.js               # 地球
│   ├── space-view.js          # 六个宇宙视图共用的相机、手势、标签
│   ├── views/                 # 每个宇宙视图一个文件
│   ├── astro.js               # 行星位置、坐标变换、宇宙学距离
│   └── …                      # 搜索、标尺、导览、资料卡
├── data/                      # 城市、星表、星系表
├── textures/                  # 地球、行星、星系的贴图
├── cesium/  three.min.js      # 第三方库，随仓库带着
├── tools/                     # 从公开星表重新生成 data/ 的脚本
├── test/                      # 单元测试，运行 npm test，不用装依赖
├── main.js  desktop/          # 桌面版
└── build/                     # 桌面版图标
```

行星和月球的位置与 NASA JPL Horizons 对照过，坐标变换和宇宙学距离与 astropy 对照过，都写在 `test/` 里。

## ✨ 为什么这个项目

现有的"宇宙尺度"网站要么是 YouTube 视频（被动看），要么是静态信息图（不能交互），要么数据粗糙不真实。

Earth Explorer 的目标是：**真实数据 + 真实比例 + 一路滚到底**，让你自己飞过去感受宇宙到底有多大。

## 🌟 Star History

如果觉得有意思，给个 ⭐ Star 让更多人看到。

## 🙏 数据来源与许可

| 来源 | 用在哪 | 许可 |
|---|---|---|
| [NASA GIBS](https://www.earthdata.nasa.gov/engage/open-data-services-software/earthdata-developer-portal/gibs-api)（Blue Marble、Black Marble、VIIRS、MUR、IMERG） | 地球影像和图层 | 公有领域 |
| [GeoNames](https://www.geonames.org) | 城市坐标和人口 | CC BY 4.0 |
| [Wikidata](https://www.wikidata.org) | 外国城市的中文名 | CC0 |
| [Natural Earth](https://www.naturalearthdata.com) | 国界和海岸线（中国部分用仓库自带的省界数据） | 公有领域 |
| [citycost.cn](https://citycost.cn) / [ReloMap](https://relomap.app) | 城市生活成本 | ReloMap 部分为 CC BY-NC 4.0，**不能商用** |
| [NASA JPL](https://ssd.jpl.nasa.gov/planets/approx_pos.html)、IAU 制图坐标工作组 | 行星轨道根数、自转轴 | 公有领域 |
| [Solar System Scope](https://www.solarsystemscope.com/textures/) | 太阳、水星到海王星、月球和土星环的贴图 | CC BY 4.0 |
| NASA/JHUAPL/SwRI | [冥王星地图](https://photojournal.jpl.nasa.gov/catalog/PIA11707) | 公有领域 |
| 耶鲁亮星星表第 5 版 | 星空，5,080 颗星 | 公有领域 |
| NASA/JPL-Caltech/ESO/R. Hurt | 银河系俯视图 | 使用时署名 |
| NASA/JPL-Caltech，大小麦哲伦云另有 STScI | 仙女座（PIA15416）、三角座（PIA03033）、大小麦哲伦云（PIA07136、PIA12485）照片 | 使用时署名 |

星系和类星体来自这些论文的公开星表：

- 本星系群：[McConnachie 2012](https://doi.org/10.1088/0004-6256/144/1/4)
- 近处的宇宙：2MASS 红移巡天 [Huchra 等 2012](https://doi.org/10.1088/0067-0049/199/2/26)，近邻星系表 [Karachentsev 等 2013](https://doi.org/10.1088/0004-6256/145/4/101)，星系群名单 [Lambert 等 2020](https://doi.org/10.1093/mnras/staa1946)
- 拉尼亚凯亚的范围：[Tully 等 2014](https://doi.org/10.1038/nature13674)
- 更远的星系和星系团：史隆巡天 [Tempel 等 2014](https://doi.org/10.1051/0004-6361/201423585)，6dF 巡天 [Jones 等 2009](https://doi.org/10.1111/j.1365-2966.2009.15338.x)，[Wen 等 2012](https://doi.org/10.1088/0067-0049/199/2/34)
- 类星体和伽马暴：[Milliquas v8](https://doi.org/10.21105/astro.2308.01505)，巨型超大类星体群 [Clowes 等 2013](https://arxiv.org/abs/1211.6256)，伽马暴巨环 [Balázs 等 2015](https://arxiv.org/abs/1507.00675)，[NASA Swift](https://swift.gsfc.nasa.gov/archive/grb_table/)

## 📜 License

代码以 MIT 许可发布，自由使用、修改、商用。CesiumJS（Apache 2.0）、three.js（MIT）和上面的数据各按自己的许可。

要商用的话，先去掉 ReloMap 的生活成本数据：把 `js/city-costs.js` 里 `world` 那一行的地址清空，写成 `world: []`，其余功能不受影响。

---

> 💌 联系：GitHub Issues 或 wzirong@github
