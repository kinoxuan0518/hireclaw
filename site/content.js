/** 桌上每样东西对应一张卡片。导航是物体，不是菜单。 */
export const channels = [
  {
    id: "night",
    ch: "01",
    key: "1",
    nav: "夜班",
    title: "这张桌子",
    object: "monitor",
    screen: "目标不是触达。",
    spill: "#8dffb8",
    paragraphs: [
      "深聘不是仪表盘。它是夜里还坐在这张桌子前的同事：接管 BOSS 直聘、脉脉、LinkedIn，自己去搜、去筛、去打招呼、去跟进。",
      "你用一句话指挥它。它要交出来的不是今天触达了多少人，而是有没有让对的人往入职走一步。",
      "数字可以很大。大，不是目的。",
    ],
  },
  {
    id: "memory",
    ch: "02",
    key: "2",
    nav: "记忆",
    title: "名片盒",
    object: "tin",
    screen: "之前那个做供应链的。",
    spill: "#ffc27a",
    paragraphs: [
      "聊过的人不会变成一张死简历。印象、他真正在意的事、下次该怎么开口，都写在纸条上，放进这只盒子。",
      "过几天你只记得半句话，它也该把人找回来。人脉是越用越厚的东西，不是一份导出的表格。",
    ],
  },
  {
    id: "channels",
    ch: "03",
    key: "3",
    nav: "渠道",
    title: "三本档案",
    object: "folders",
    screen: "三个渠道，各找各的人。",
    spill: "#9ec0ff",
    paragraphs: [
      "BOSS、脉脉、LinkedIn。三本档案，三种找人的方式。先用筛选项，再开口。不对的人，不为了凑数去打扰。",
      "干活的和验活的分开。一双眼睛找人，另一双眼睛问两件事：找来的人对不对，方法干不干净。自己给自己打分，不算数。",
    ],
  },
  {
    id: "join",
    ch: "04",
    key: "4",
    nav: "入职",
    title: "那枚章",
    object: "stamp",
    screen: "章只盖在入职上。",
    spill: "#ff8d7a",
    stamp: true,
    paragraphs: [
      "漏斗可以很大。章很小。",
      "触达、回复、面试，都是路上的门。这枚章只留给真正加入的人。桌子在这里，是为了那一下，不是为了把格子填满。",
    ],
  },
];

export const phoneCard = {
  id: "online",
  ch: "05",
  title: "桌上的电话",
  object: "phone",
  screen: "不开终端，它也在。",
  spill: "#b7f0c8",
  paragraphs: [
    "飞书里发一句话就行。今天进展怎么样，把做供应链的人列出来，派个任务去看一个人。",
    "它住在这台机器上，不用你开着一个终端看着它。电话响的时候，人就在。",
  ],
};

export const byId = Object.fromEntries(
  [...channels, phoneCard].map((c) => [c.id, c]),
);

export const byObject = Object.fromEntries(
  [...channels, phoneCard].map((c) => [c.object, c]),
);
