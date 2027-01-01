# 🌍 Earth Explorer — 从地球飞到可观测宇宙边缘的 3D 浏览器

> An interactive 3D browser that lets you fly from your backyard to the edge of the observable universe — built with real astronomical data.

![从地球到可观测宇宙的七个尺度](docs/screenshots/hero-overview.png)

## ✨ 一句话描述

打开网页，一直往外滚：地球 → 太阳系 → 银河系 → 本星系群 → 室女座超星系团 → 拉尼亚凯亚 → 465 亿光年外的可观测宇宙边缘。往里能贴着珠穆朗玛峰飞，往外能绕着土星、猎户座大星云、草帽星系转一圈。行星和卫星在此刻的真实位置上，每个星系都来自公开的天文星表。

## 🚀 在线体验

👉 **https://wzirong.github.io/earth-explorer/**

电脑和手机都能用。桌面 App 暂时没有现成的安装包，可以[自己打包](#-桌面版)，几条命令就行。

## 📸 截图

| 地球 · 此刻的昼夜和城市灯火 | 珠穆朗玛峰 · 真实地形 | 太阳系 · 土星环上的影子 |
|---|---|---|
| ![地球](docs/screenshots/01-earth.png) | ![珠穆朗玛峰](docs/screenshots/08-everest.png) | ![太阳系](docs/screenshots/02-solar.png) |

| 银河系 · 太阳在哪条旋臂上 | 猎户座大星云 · 一直飞到跟前 | 本星系群 · 仙女座星系 |
|---|---|---|
| ![银河系](docs/screenshots/03-galaxy.png) | ![猎户座大星云](docs/screenshots/09-orion.png) | ![本星系群](docs/screenshots/04-localgroup.png) |

| 漩涡星系 M51 · 73 个星系的立体画廊之一 | 拉尼亚凯亚 · 星系在引力下往哪儿流 | 史隆长城 · 排成网的星系 |
|---|---|---|
| ![漩涡星系](docs/screenshots/07-virgo.png) | ![拉尼亚凯亚](docs/screenshots/05-laniakea.png) | ![史隆长城](docs/screenshots/10-desi.png) |

## 🌌 包含什么

### 7 个空间尺度

| 尺度 | 跨度 | 画面里有什么 |
|---|---|---|
| 🌍 地球 | 1.3 万公里 | 此刻的昼夜和城市灯火，1,415 座城市，国界与省界，7 个 NASA 卫星图层。往下飞有真实高低的地形和 10 米分辨率的卫星影像，可以贴到离地 2.5 公里；珠峰、黄河乾坤湾、科罗拉多大峡谷等 30 处风景挨个看 |
| ☀️ 太阳系 | 90 亿公里 | 太阳、八大行星、21 颗卫星、冥王星等矮行星、2.1 万颗小行星、旅行者号和韦布望远镜。山和环形山是实测的，日食月食的影子落在该落的地方，时间可以调到 1800–2049 年的任意一天，也可以快进 |
| 🌌 银河系 | 10 万光年 | 太阳、银心黑洞、5 条旋臂、145 个球状星团，猎户座大星云、螺旋星云、昴星团等 27 处可以一直飞到跟前 |
| 🌃 本星系群 | 1,000 万光年 | 102 个有名字的真实星系，其中 20 个是它们自己的照片，按实测的大小和倾角立体摆放 |
| 🌐 室女座超星系团 | 1.1 亿光年 | 73 个有名的星系组成的立体画廊，梅西耶目录里的 40 个一个不少（有 4 个在本星系群）；背景里的近两万个星系走近了也各有大小、倾角和样子 |
| ✨ 拉尼亚凯亚 | 5.2 亿光年 | 近两万个真实星系，和引力带着它们流动的方向。金色的都在流向巨引源 |
| 🔭 可观测宇宙 | 930 亿光年 | DESI 巡天的一片宇宙切片（17 万个星系和类星体），另有 3.8 万个星系、8,000 个星系团、6,000 个类星体。距离没有压缩，颜色表示光出发时宇宙多少岁 |

### 宇宙大尺度结构

- **公认的**：拉尼亚凯亚、沙普利超星系团、双鱼–鲸鱼超星系团复合体、史隆长城
- **仍有争议的**：伽马暴巨环、巨型超大类星体群、武仙–北冕座长城、巨弧。前两个画的就是论文里的那些天体，武仙–北冕座长城画的是 Swift 卫星测到的伽马暴，巨弧只标出长度和方向。资料卡里都写明了有争议
- **一个方向**：太阳系相对宇宙微波背景的运动

### 哪些是真的，哪些不是

真实的：天体的位置、距离、大小、倾角、自转，卫星的轨道，日月食的时间，山的高矮，星系和星云的照片。

不是直接拍到的：

- 我们身在银河系里面，拍不到它的全貌。银河系的盘面是 NASA 按巡天数据画的俯视图，上面的天体按真实的方向和距离摆放
- 星系的照片只有从地球看去的这一面。斜对着我们的，按倾角还原成正面，去掉了银河系的前景恒星；侧对着我们的，正面没有人见过，从上往下看到的是按亮度推算的
- 星云的照片没有前后，总是正对着你
- 室女座超星系团背景里的近两万个星系，大小、扁度、朝向是实测的；离得近的约九百五十个是它们自己的照片，其余的借同类型的
- 没有照片的矮星系，大小、扁度、朝向和亮度是实测的，单颗星的位置是随机的
- 星系团里星系的距离由退行速度换算，再按星系群名单收拢；近处（大多在 3,600 万光年以内）和画廊里的用的是实测距离
- 拉尼亚凯亚的引力流向是算出来的：由星系的分布解出速度场，再用实测的速度定比例。算出来的本星系群运动方向，与对着宇宙微波背景实测的只差一度

## 🧑‍🚀 地球广场：在地球上见面

![地球广场](docs/screenshots/12-plaza.jpg)

点顶栏的「地球广场」（`meet.html`），带着自己的小人走上同一个真实的地球：

- **三维小人**：衣服、肤色、头饰自己挑，会走路、挥手、跳舞、比心。手机用摇杆，电脑用 <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd>；镜头拉得越远步子越大，一直拉远就是整个地球
- **每个人有自己的定位**，给谁看自己定：
  - 大概位置（默认）：所有人看到约 11 公里见方的一格，坐标在你的设备上就先模糊掉，精确的不会发给服务器
  - 好友看精确位置：只有互相加了好友的人看得到，其他人仍是大概。精确坐标会发给服务器，只留在内存里，不写进数据库
  - 不显示
- **聊天**：附近（60 公里内）、世界、好友私聊
- **留言**：把一句话钉在站着的地方，路过的人能看到、能点赞
- 好友、屏蔽、举报、注销账号（好友、私聊、留言一并删掉）

小人站在哪是公开的，和定位是两回事：进场时从“大概位置”附近出发，不会落在你真正的坐标上。

网页放在 GitHub Pages，实时服务器放在 [Render](https://render.com)（配置在 `render.yaml`）：

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/wzirong/earth-explorer)

- 免费档：15 分钟没人就会睡着，下一个人来时要等一分钟左右；**睡着、重启、更新以后，账号、好友、留言都会清空**
- 要一直保存：在 `render.yaml` 里换成付费的 plan，再打开 `disk` 和 `DATA_DIR`
- 部署后的地址如果不是 `earth-plaza-wzirong.onrender.com`，把 `meet.html` 里 `meet-server` 的 `content` 改成实际的；自己 fork 的，`data-page` 也要改

连不上服务器时是单人模式：能逛、能留言（存在自己的浏览器里），看不到别人。在自己电脑上跑：

```bash
cd server && npm install && npm start     # 需要 Node.js 22.13 以上
# 打开 http://localhost:8765/meet.html
```

或者用 Docker：

```bash
docker build -f server/Dockerfile -t earth-explorer .
docker run -p 8765:8765 -v earth-data:/data earth-explorer
```

- 放到公网上要有 HTTPS，不然手机浏览器不给定位。多数云平台会自动配好，平台要支持 WebSocket
- `PORT` 是端口，`DATA_DIR` 是数据库放在哪。数据库是一个 SQLite 文件，要放在不会随重启清空的磁盘上
- 举报记在数据库的 `reports` 表里，目前没有后台页面
- 现在只跑一个进程，同时在线上限 500 人

## 🎮 怎么玩

| 想做什么 | 鼠标 / 触控板 | 触屏 | 键盘 |
|---|---|---|---|
| 缩放。滚到头再继续，就飞进下一个尺度 | 滚轮 | 双指捏合 | <kbd>↑</kbd> <kbd>↓</kbd> |
| 贴近地面看山川 | 往下滚，右键拖动可以斜着看 | 双指捏合，双指拖动 | |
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

网页版无需 npm install，也没有构建步骤。断网时照样能看，只是少了卫星图层和地形。贴图和照片走到跟前才下载；显卡吃力时，动的时候先画粗一点，停下来马上画清楚。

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
│   ├── catalog*.js            # 所有能搜到、能飞过去的天体和介绍
│   ├── astro.js  moons.js     # 行星和卫星的位置、日月食、坐标变换、宇宙学距离
│   ├── globe.js  rings.js     # 行星的球面、大气、环
│   ├── portraits.js           # 星系的照片怎样立体地摆放
│   ├── terrain.js  places.js  # 地球的地形和风景
│   └── …                      # 搜索、标尺、导览、资料卡
├── data/                      # 城市、星表、星系表、流线
├── textures/                  # 地球、行星、星云、星系的贴图
├── models/                    # 火卫、哈雷彗星、旅行者号等的三维模型
├── cesium/  three.min.js      # 第三方库，随仓库带着
├── meet.html  js/social/      # 地球广场
├── server/                    # 地球广场的实时服务器
├── tools/                     # 从公开的星表、地图和照片重新生成 data/、textures/、models/ 的脚本
├── test/                      # 单元测试，运行 npm test，不用装依赖
├── main.js  desktop/          # 桌面版
└── build/                     # 桌面版图标
```

行星、月球和 21 颗卫星的位置与 NASA JPL Horizons 对照过，日食月食与 NASA 的食典对照过，坐标变换和宇宙学距离与 astropy 对照过，都写在 `test/` 里。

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
| [EOxCloudless](https://cloudless.eox.at)，EOX IT Services GmbH（含经过处理的 Copernicus Sentinel 2016 数据） | 地球近处的卫星影像 | CC BY 4.0 |
| [AWS Terrain Tiles](https://registry.opendata.aws/terrain-tiles/)（Mapzen，含 SRTM、GMTED2010、ETOPO1、3DEP、EU-DEM、ArcticDEM、LINZ 等） | 地形高低 | 各源开放许可，[完整署名](https://github.com/tilezen/joerd/blob/master/docs/attribution.md) |
| [NASA JPL](https://ssd.jpl.nasa.gov) 轨道根数、Horizons、小天体数据库，IAU 制图坐标工作组 | 行星、卫星、小天体、探测器的位置，自转轴 | 公有领域 |
| NASA / USGS 天体地质中心、JHUAPL、SwRI、STScI（OPAL） | 行星和卫星的地图、地形、土星环 | 公有领域 |
| [Solar System Scope](https://www.solarsystemscope.com/textures/) | 金星云层和土星的底图 | CC BY 4.0 |
| [NASA 3D Resources](https://science.nasa.gov/3d-resources/) | 火卫、小行星、彗星、探测器的三维模型 | 公有领域 |
| [NOAA 空间天气预报中心](https://www.swpc.noaa.gov) | 今天的太阳黑子 | 公有领域 |
| 耶鲁亮星星表第 5 版 | 星空，5,080 颗星 | 公有领域 |
| NASA/JPL-Caltech/ESO/R. Hurt | 银河系俯视图（PIA10748） | 使用时署名 |
| NASA/JPL-Caltech | 仙女座星系照片（PIA15416） | 使用时署名 |
| [ESO](https://www.eso.org/public/images/)、[ESA/Hubble 与 NASA](https://esahubble.org/images/)、[NOIRLab/NSF/AURA](https://noirlab.edu/public/images/) | 星系、星云、星团的照片。每张的出处写在它的资料卡上，清单在 [tools/gallery-sources.json](tools/gallery-sources.json)；都经过裁切、去掉前景恒星、还原正面 | CC BY 4.0 |
| [斯隆数字巡天](https://www.sdss.org)、[DESI 遗珍巡天](https://www.legacysurvey.org) | 部分星系的照片，近千张小照片 | CC BY（遗珍巡天 4.0） |
| [DESI DR1](https://data.desi.lbl.gov/doc/releases/dr1/) | 宇宙切片 | CC BY 4.0 |

星系和类星体来自这些论文的公开星表：

- 本星系群：[McConnachie 2012](https://doi.org/10.1088/0004-6256/144/1/4)
- 银河系：球状星团 [Harris 1996](https://doi.org/10.1086/118116)，前景恒星 [盖亚 DR3](https://doi.org/10.1051/0004-6361/202243940)，麦哲伦云的造父变星 [Soszyński 等 2015](https://arxiv.org/abs/1601.01318)
- 近处的宇宙：2MASS 红移巡天 [Huchra 等 2012](https://doi.org/10.1088/0067-0049/199/2/26)，2MASS 展源星表 [Jarrett 等 2000](https://doi.org/10.1086/301330)，实测距离 [Cosmicflows-4，Tully 等 2023](https://doi.org/10.3847/1538-4357/ac94d8)，近邻星系表 [Karachentsev 等 2013](https://doi.org/10.1088/0004-6256/145/4/101)，星系群名单 [Lambert 等 2020](https://doi.org/10.1093/mnras/staa1946)
- 拉尼亚凯亚：做法见 [Tully 等 2014](https://doi.org/10.1038/nature13674)，比例系数与 [Carrick 等 2015](https://doi.org/10.1093/mnras/stv547) 比对
- 更远的星系和星系团：史隆巡天 [Tempel 等 2014](https://doi.org/10.1051/0004-6361/201423585)，6dF 巡天 [Jones 等 2009](https://doi.org/10.1111/j.1365-2966.2009.15338.x)，[Wen 等 2012](https://doi.org/10.1088/0067-0049/199/2/34)
- 类星体和伽马暴：[Milliquas v8](https://doi.org/10.21105/astro.2308.01505)，巨型超大类星体群 [Clowes 等 2013](https://arxiv.org/abs/1211.6256)，伽马暴巨环 [Balázs 等 2015](https://arxiv.org/abs/1507.00675)，[NASA Swift](https://swift.gsfc.nasa.gov/archive/grb_table/)

## 📜 License

代码以 MIT 许可发布，自由使用、修改、商用。CesiumJS（Apache 2.0）、three.js（MIT）和上面的数据各按自己的许可。

要商用的话，先去掉 ReloMap 的生活成本数据：把 `js/city-costs.js` 里 `world` 那一行的地址清空，写成 `world: []`，其余功能不受影响。

---

> 💌 联系：GitHub Issues 或 wzirong@github
