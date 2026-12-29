export const siteConfig = {
  title: "Augists",
  homeTitle: "Augists — 网络验证、开发与随想博客",
  subtitle: "一个网络人的个人博客，记录开发、随想与生活",
  description:
    "Augists 的个人博客，专注网络验证、决策图优化、Linux 终端工作流、编程笔记与扫街摄影。Less is more，写给自己，也分享给偶然路过的你。",
  author: "Augists",
  authorBio:
    "XJTU ANTS NetVerify Lab 研究生，专注网络验证与决策图底层编码优化，热爱 Linux、开源社区与街头摄影。",
  url: "https://augists.top",
  ogImage: "/images/og-default.png",
  ogImageWidth: 1200,
  ogImageHeight: 630,
  avatar: "/images/avatar.png",
  sameAs: [
    "https://github.com/Augists",
    "https://space.bilibili.com/484868244",
    "https://t.me/Augists",
    "https://github.com/XJTU-NetVerify",
    "https://github.com/NAOSI-DLUT",
  ],
  uiRollout: {
    desktopTuiProbability: 0.9,
    mobileTuiProbability: 0.1,
  },
  tuiScreensaver: {
    idleTimeoutMs: 60_000,
  },
  comments: {
    provider: "giscus",
    giscus: {
      repo: "Augists/comments",
      repoId: "MDEwOlJlcG9zaXRvcnkyNzUzOTg2MzM=",
      category: "General",
      categoryId: "DIC_kwDOEGo_6c4CzlhN",
      mapping: "pathname",
      reactionsEnabled: "1",
      emitMetadata: "0",
      inputPosition: "top",
      strict: "0",
      loading: "lazy",
      lang: "zh-CN",
    },
  },
  nav: [
    { label: "归档", href: "/archive/1/" },
    { label: "标签", href: "/tags/" },
    { label: "友链", href: "/links/" },
    { label: "画廊", href: "/gallery/" },
    { label: "关于", href: "/about/" },
  ],
  socials: [
    { label: "GitHub", href: "https://github.com/Augists" },
    { label: "Bilibili", href: "https://space.bilibili.com/484868244" },
    { label: "Telegram", href: "https://t.me/Augists" },
    { label: "E-Mail", href: "mailto:awzyc2010@163.com" },
    { label: "Subscribe", href: "/subscribe/" },
    { label: "RSS", href: "/rss.xml" },
  ],
};

export const friendLinks = [
  {
    name: "Augists ZDCZ",
    url: "https://augists.top/",
    description: "没戳，这是我自己 探索 整理 回顾 思考",
    avatar: "https://avatars.githubusercontent.com/u/62462442?v=4",
  },
  {
    name: "endaytrer",
    url: "https://blog.danielgu.org/",
    description: "这是我师弟",
    avatar: "https://avatars.githubusercontent.com/u/49216312?v=4",
  },
  {
    name: "摆烂基地",
    url: "https://blog.ruida.li/",
    description: "大黑山脚下摆烂人",
    avatar: "https://avatars.githubusercontent.com/u/71920209?v=4",
  },
  {
    name: "JC Zhang",
    url: "https://jczhang.top/",
    description: "linux上一些小技巧和论文阅读笔记",
    avatar:
      "https://jcpic-1257770352.cos.ap-beijing.myqcloud.com/flash5.png",
  },
  {
    name: "leah5w",
    url: "https://leahw.top",
    description: "Leah's Universe",
    avatar: "https://leahw.top/images/dec_img/logo.png",
  },
  {
    name: "skyli",
    url: "https://skyli.xyz/",
    description: "Skyli的小站",
    avatar: "https://skyli.xyz/content/images/2023/04/avatar.png",
  },
  {
    name: "白井黑子",
    url: "https://ishiraikurokoi.top/",
    description: "IShirai_KurokoIの技术小栈",
    avatar: "https://ishiraikurokoi.top/images/avatar.png",
  },
  {
    name: "Red Light ASL",
    url: "https://redlightasl.top/",
    description: "欢迎来看红光今天吃什么",
    avatar: "https://redlightasl.top/assets/Patchouli.jpg",
  },
  {
    name: "Jty",
    url: "https://jty-123.github.io/",
    description: "Jty's Blog",
    avatar: "https://jty-123.github.io/img/avatar.jpg",
  },
  {
    name: "Zsf",
    url: "https://www.lxtend.com/",
    description: "lxwx的备忘录",
    avatar: "https://www.lxtend.com/my_avatar.jpg",
  },
  {
    name: "Yanli",
    url: "https://blog.beautyyu.one/",
    description: "银河美术馆 Gallery of Galaxy",
    avatar: "https://blog.beautyyu.one/_next/image?url=%2Ffavicon.png&w=64&q=75",
  },
  {
    name: "Cyq",
    url: "https://cyq1005658400.github.io/blog/",
    description: "我欲乘风破浪，踏遍黄沙海洋",
    avatar: "https://avatars.githubusercontent.com/u/85721043?v=4",
  },
  {
    name: "QMMMS",
    url: "https://qmmms.github.io/",
    description: "赛博升哥",
    avatar: "https://qmmms.github.io/assets/img/avatar/my-avatar.jpeg",
  },
  {
    name: "ANTS NetVerify Lab",
    url: "https://github.com/xjtu-netverify",
    description:
      "A Research Team on Network Verification, in Xi'an Jiaotong University",
    avatar: "https://avatars.githubusercontent.com/u/162553470?s=200&v=4",
  },
  {
    name: "NAOSI-DLUT",
    url: "https://github.com/NAOSI-DLUT",
    description:
      "Network And Open Source Initiate for Dalian University Of Technology",
    avatar: "https://avatars.githubusercontent.com/u/76193369?s=200&v=4",
  },
  {
    name: "DUT Unix Like User Group",
    url: "https://github.com/DUT-Unix-Like-Group",
    description:
      "如果你也是使用 Unix 系操作系统的 DUTers，欢迎联系组织者加入",
    avatar: "https://avatars.githubusercontent.com/u/112847387?s=200&v=4",
  },
];
