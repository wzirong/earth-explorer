// 地球上值得飞低了看的地方。镜头对着 [纬度, 经度, 海拔 (米)], 从 heading 方向看过去 (0 朝北, 90 朝东), pitch 往下俯多少度, 离它 range 公里
export const PLACES = [
  {
    id: 'everest', name: '珠穆朗玛峰', en: 'Mount Everest', kind: '山峰 · 中国、尼泊尔', at: [27.98, 86.93, 7000], heading: 12, pitch: 17, range: 26, wiki: '珠穆朗玛峰', aliases: ['珠峰', '圣母峰', 'Everest', 'Chomolungma'],
    facts: [['海拔', '8,848.86 米'], ['首次登顶', '1953 年 5 月 29 日']], text: '地球上最高的地方。印度板块还在往北挤，它每年长高几毫米。南边那条弯弯的冰川，是登山者上山的路。',
  },
  {
    id: 'namjagbarwa', name: '雅鲁藏布大峡谷', en: 'Yarlung Tsangpo Grand Canyon', kind: '峡谷 · 中国西藏', at: [29.72, 95.02, 4000], heading: 40, pitch: 22, range: 42, wiki: '雅鲁藏布大峡谷', aliases: ['南迦巴瓦峰'],
    facts: [['最深', '约 6,000 米'], ['长度', '约 500 公里']], text: '雅鲁藏布江在这里绕着南迦巴瓦峰急转弯，切出世界上最深的峡谷。江水从峰顶脚下 7,000 米深处流过。',
  },
  {
    id: 'danxia', name: '张掖丹霞', en: 'Zhangye Danxia', kind: '彩色丘陵 · 中国甘肃', at: [38.915, 100.05, 1950], heading: 20, pitch: 30, range: 12.5, wiki: '張掖丹霞國家地質公園', aliases: ['七彩丹霞'],
    facts: [['颜色从哪来', '含铁量不同的砂岩和泥岩'], ['岁月', '约 1 亿年前的湖底和河滩']], text: '一层层红的、黄的、灰绿的泥沙先铺平，再被青藏高原的隆起挤歪，最后让雨水冲出沟来，就成了这样的彩带。',
  },
  {
    id: 'qiankun', name: '黄河乾坤湾', en: 'Qiankun Bend, Yellow River', kind: '河曲 · 中国陕西、山西', at: [36.71, 110.45, 650], heading: 8, pitch: 34, range: 21, wiki: '乾坤湾', aliases: ['晋陕大峡谷', '九曲黄河'],
    facts: [['河湾', '转了 320 度'], ['两岸', '黄土高原']], text: '黄河从前在平地上慢慢甩出这些弯，后来地面抬升，河水顺着老河道往下切，弯就刻进了石头里。',
  },
  {
    id: 'sanxia', name: '长江三峡', en: 'Three Gorges', kind: '峡谷 · 中国', at: [31.04, 109.72, 300], heading: 78, pitch: 20, range: 30, wiki: '长江三峡', aliases: ['瞿塘峡', '巫峡', '西陵峡'],
    facts: [['长度', '约 193 公里'], ['组成', '瞿塘峡、巫峡、西陵峡']], text: '长江横着切穿了巫山。“两岸猿声啼不住，轻舟已过万重山”写的就是这一段。',
  },
  {
    id: 'tianshan', name: '天山天池', en: 'Tianchi and Bogda Peak', kind: '高山湖 · 中国新疆', at: [43.83, 88.2, 3200], heading: 150, pitch: 17, range: 26, wiki: '天山天池', aliases: ['博格达峰'],
    facts: [['湖面', '海拔 1,910 米'], ['博格达峰', '海拔 5,445 米']], text: '冰川留下的湖，背后是终年积雪的博格达峰。山这边是雪水浇灌的绿洲，翻过去就是吐鲁番盆地。',
  },
  {
    id: 'taklamakan', name: '塔克拉玛干沙漠', en: 'Taklamakan Desert', kind: '沙漠 · 中国新疆', at: [38.95, 83.6, 1100], heading: 20, pitch: 32, range: 34, wiki: '塔克拉玛干沙漠', aliases: [],
    facts: [['面积', '约 33 万平方公里'], ['沙丘', '高的有 200 多米']], text: '世界第二大流动沙漠。这些波纹每一道都是几十层楼高的沙丘，风一直在推着它们往前走。',
  },
  {
    id: 'namtso', name: '纳木错', en: 'Namtso', kind: '湖泊 · 中国西藏', at: [30.62, 90.75, 5200], heading: 128, pitch: 14, range: 75, wiki: '纳木错', aliases: ['念青唐古拉山'],
    facts: [['湖面', '海拔 4,718 米'], ['面积', '约 2,000 平方公里']], text: '世界上海拔最高的大湖之一，对岸一排雪山是念青唐古拉山脉。藏语里“纳木错”的意思是天湖。',
  },
  {
    id: 'fuji', name: '富士山', en: 'Mount Fuji', kind: '火山 · 日本', at: [35.365, 138.73, 2600], heading: 195, pitch: 15, range: 27, wiki: '富士山', aliases: ['Fujisan'],
    facts: [['海拔', '3,776 米'], ['上次喷发', '1707 年']], text: '日本最高的山，一座仍然活着的火山。1707 年那次喷发，火山灰一直飘到了一百公里外的江户。',
  },
  {
    id: 'kilimanjaro', name: '乞力马扎罗山', en: 'Kilimanjaro', kind: '火山 · 坦桑尼亚', at: [-3.08, 37.36, 4600], heading: 195, pitch: 15, range: 40, wiki: '吉力馬札羅山', aliases: ['Kibo'],
    facts: [['海拔', '5,895 米，非洲最高'], ['冰川', '一百年里少了八成以上']], text: '赤道边上的雪山。海明威写过它山顶的雪，照现在的速度，几十年内就会化光。',
  },
  {
    id: 'matterhorn', name: '马特洪峰', en: 'Matterhorn', kind: '山峰 · 瑞士、意大利', at: [45.976, 7.66, 3500], heading: 232, pitch: 17, range: 13, wiki: '馬特洪峰', aliases: ['Cervino', '阿尔卑斯山'],
    facts: [['海拔', '4,478 米'], ['首次登顶', '1865 年']], text: '阿尔卑斯山最有名的一座，四面都被冰川削过，才有这样尖的角。',
  },
  {
    id: 'milford', name: '米尔福德峡湾', en: 'Milford Sound', kind: '峡湾 · 新西兰', at: [-44.63, 167.9, 700], heading: 128, pitch: 20, range: 21, wiki: '米佛峽灣', aliases: ['米佛峡湾', '峡湾', 'Piopiotahi'],
    facts: [['深度', '最深 291 米'], ['主教冠峰', '从海面直上 1,692 米'], ['降雨', '每年约 7 米']], text: '冰川挖出来的深谷，冰退以后海水灌了进来。这里一年有一半的日子在下雨，雨一大，两边的石壁上就挂满瀑布。',
  },
  {
    id: 'grandcanyon', name: '科罗拉多大峡谷', en: 'Grand Canyon', kind: '峡谷 · 美国', at: [36.1, -112.09, 1100], heading: 62, pitch: 24, range: 24, wiki: '大峡谷', aliases: ['大峡谷'],
    facts: [['长度', '446 公里'], ['深度', '1.6 公里'], ['最老的岩石', '18 亿年']], text: '科罗拉多河花了五六百万年切出来的。从谷沿走到谷底，等于往回走了十几亿年。',
  },
  {
    id: 'craterlake', name: '火口湖', en: 'Crater Lake', kind: '火山口湖 · 美国', at: [42.94, -122.11, 1900], heading: 350, pitch: 26, range: 19, wiki: '火山口湖', aliases: ['Mount Mazama'],
    facts: [['深度', '594 米，美国最深'], ['形成', '约 7,700 年前']], text: '一座大火山喷空了肚子，山顶整个塌了下去，雨雪慢慢填成了这个湖。没有河流进，也没有河流出。',
  },
  {
    id: 'sthelens', name: '圣海伦斯火山', en: 'Mount St. Helens', kind: '火山 · 美国', at: [46.2, -122.19, 1700], heading: 172, pitch: 20, range: 14, wiki: '聖海倫火山', aliases: [],
    facts: [['大喷发', '1980 年 5 月 18 日'], ['矮了', '约 400 米']], text: '1980 年它的北坡整个滑了下来，山顶炸没了一截。四十多年过去，北边那片灰色的地方还没完全长回森林。',
  },
  {
    id: 'meteorcrater', name: '巴林杰陨石坑', en: 'Meteor Crater', kind: '陨石坑 · 美国', at: [35.0275, -111.0225, 1650], heading: 20, pitch: 30, range: 5.2, wiki: '巴林傑隕石坑', aliases: ['陨石坑', 'Barringer'],
    facts: [['直径', '1.2 公里'], ['年龄', '约 5 万年']], text: '一块 50 米大的铁陨石砸出来的，是地球上保存得最好的陨石坑。阿波罗的航天员在这里练习过登月。',
  },
  {
    id: 'manicouagan', name: '曼尼夸根陨石坑', en: 'Manicouagan Crater', kind: '陨石坑 · 加拿大', at: [51.38, -68.7, 600], heading: 0, pitch: 58, range: 150, wiki: '曼尼古根陨石坑', aliases: [],
    facts: [['直径', '原来约 100 公里'], ['年龄', '2.14 亿年']], text: '恐龙时代早期的一次撞击。坑早就磨平了，水库蓄水以后，才显出这个直径 70 公里的圆环。',
  },
  {
    id: 'amazon', name: '亚马孙两河交汇', en: 'Meeting of Waters', kind: '河流 · 巴西', at: [-3.13, -59.95, 30], heading: 300, pitch: 45, range: 48, wiki: 'Meeting of Waters', wikiLanguage: 'en', aliases: ['亚马孙河', '亚马逊河', 'Amazon', '玛瑙斯'],
    facts: [['并排流', '约 6 公里才混在一起'], ['亚马孙河水量', '占全世界河流的五分之一']], text: '黑色的内格罗河和黄色的索利蒙伊斯河在这里汇合，温度、流速都不一样，肩并肩流很远才混成一条。',
  },
  {
    id: 'uyuni', name: '乌尤尼盐沼', en: 'Salar de Uyuni', kind: '盐湖 · 玻利维亚', at: [-20.15, -67.55, 3660], heading: 340, pitch: 34, range: 150, wiki: '乌尤尼盐沼', aliases: ['天空之镜'],
    facts: [['面积', '约 1 万平方公里'], ['海拔', '3,656 米']], text: '世界上最大、最平的盐湖，高低只差一米，卫星拿它来校准高度计。雨季积一层薄水，就成了“天空之镜”。',
  },
  {
    id: 'torresdelpaine', name: '百内国家公园', en: 'Torres del Paine', kind: '冰川与花岗岩 · 智利', at: [-50.97, -73.02, 1500], heading: 330, pitch: 18, range: 27, wiki: '百內國家公園', aliases: ['巴塔哥尼亚', 'Patagonia'],
    facts: [['最高峰', '2,884 米'], ['冰原', '南极和格陵兰以外最大的一片']], text: '南美洲的尽头。背后那片白色是南巴塔哥尼亚冰原，冰川从那里流下来，把湖水染成乳蓝色。',
  },
  {
    id: 'richat', name: '撒哈拉之眼', en: 'Richat Structure', kind: '地质构造 · 毛里塔尼亚', at: [21.12, -11.4, 400], heading: 330, pitch: 48, range: 66, wiki: '理查特結構', aliases: ['理查特结构', '撒哈拉沙漠'],
    facts: [['直径', '约 40 公里']], text: '看着像陨石坑，其实是一块拱起来的地层被风雨磨平，露出了一圈圈的横截面。航天员拿它当路标。',
  },
  {
    id: 'pyramids', name: '吉萨金字塔', en: 'Pyramids of Giza', kind: '古迹 · 埃及', at: [29.977, 31.133, 60], heading: 25, pitch: 42, range: 5.5, wiki: '吉薩金字塔群', aliases: ['胡夫金字塔', '狮身人面像'],
    facts: [['建造', '约 4,500 年前'], ['胡夫金字塔', '原高 146.6 米']], text: '三座金字塔就在沙漠的边上，再往东一步就是开罗。当年这里能看到尼罗河的码头。',
  },
  {
    id: 'suez', name: '苏伊士运河', en: 'Suez Canal', kind: '运河 · 埃及', at: [30.35, 32.4, 0], heading: 345, pitch: 40, range: 75, wiki: '苏伊士运河', aliases: ['红海', '地中海'],
    facts: [['长度', '193 公里'], ['开通', '1869 年']], text: '一条笔直的水道连起红海和地中海，亚洲到欧洲的船不用再绕过非洲。全世界约十分之一的海运从这里过。',
  },
  {
    id: 'victoriafalls', name: '维多利亚瀑布', en: 'Victoria Falls', kind: '瀑布 · 赞比亚、津巴布韦', at: [-17.932, 25.858, 850], heading: 330, pitch: 36, range: 8.5, wiki: '维多利亚瀑布', aliases: ['莫西奥图尼亚', 'Mosi-oa-Tunya'],
    facts: [['宽', '1,708 米'], ['高', '108 米']], text: '赞比西河一头栽进一条裂缝。下游那几道之字形的峡谷，都是瀑布从前待过的地方，它一直在往上游退。',
  },
  {
    id: 'sossusvlei', name: '纳米布红沙丘', en: 'Sossusvlei', kind: '沙漠 · 纳米比亚', at: [-24.71, 15.34, 650], heading: 262, pitch: 22, range: 17, wiki: '索蘇斯鹽沼', aliases: ['纳米布沙漠', 'Namib'],
    facts: [['沙丘', '最高 325 米'], ['沙漠年龄', '至少 5,500 万年']], text: '世界上最老的沙漠。沙子里的铁生了锈，越老的沙丘越红。',
  },
  {
    id: 'palmjumeirah', name: '棕榈岛', en: 'Palm Jumeirah', kind: '人工岛 · 阿联酋', at: [25.117, 55.135, 0], heading: 135, pitch: 45, range: 13, wiki: '朱美拉棕櫚島', aliases: ['迪拜', 'Dubai'],
    facts: [['沙石', '用了约 9,400 万立方米'], ['完工', '2006 年']], text: '在海里喷沙填出来的一棵棕榈树，给迪拜多添了 78 公里的海岸线。',
  },
  {
    id: 'borabora', name: '波拉波拉岛', en: 'Bora Bora', kind: '环礁 · 法属波利尼西亚', at: [-16.5, -151.74, 100], heading: 338, pitch: 36, range: 21, wiki: '波拉波拉岛', aliases: ['珊瑚礁', '环礁', '大溪地'],
    facts: [['中间的火山', '约 300 万年，早已熄灭'], ['最高处', '727 米']], text: '一座正在下沉的火山，珊瑚绕着它长了一圈。山每年往下沉一点，珊瑚就往上长一点；再过几百万年，中间的山没了，便只剩一个环。达尔文乘小猎犬号来南太平洋时，想明白了这件事。',
  },
  {
    id: 'exuma', name: '埃克苏马浅滩', en: 'Exuma Cays', kind: '浅海 · 巴哈马', at: [23.95, -76.3, 0], heading: 322, pitch: 38, range: 42, wiki: 'Exuma', wikiLanguage: 'en', aliases: ['巴哈马', 'Bahamas'],
    facts: [['浅滩', '只有几米深'], ['岛礁', '365 座左右']], text: '潮水每天两次把白沙推过来又拉回去，画出这些花纹。另一侧海水忽然变成深蓝，是因为海底从几米一下子掉到了一千多米深。',
  },
  {
    id: 'aoraki', name: '库克山', en: 'Aoraki / Mount Cook', kind: '山峰与冰川 · 新西兰', at: [-43.6, 170.14, 2400], heading: 330, pitch: 17, range: 27, wiki: '庫克山', aliases: ['南阿尔卑斯山', '塔斯曼冰川'],
    facts: [['海拔', '3,724 米'], ['塔斯曼冰川', '每年缩短几百米']], text: '新西兰最高的山。前面灰白色的湖是塔斯曼冰川融出来的，五十年前那里还全是冰。',
  },
  {
    id: 'maunakea', name: '夏威夷火山', en: 'Mauna Loa and Mauna Kea', kind: '火山 · 美国', at: [19.6, -155.52, 3200], heading: 205, pitch: 18, range: 72, wiki: '茂納凱亞火山', aliases: ['冒纳凯阿', '冒纳罗亚', 'Hawaii'],
    facts: [['从海底算', '超过 1 万米，比珠峰还高'], ['山顶', '有 13 座天文台']], text: '两座从海底长出来的盾形火山，坡很缓，个头却是地球上最大的。黑色的条纹是近两百年流下来的熔岩。',
  },
];
export const placeById = (id) => PLACES.find((place) => place.id === id) || null;
