---
title: "一次从 v2rayA 迁移到 v2rayN 的网络排障实录：Tailscale 路由覆盖、Docker 断网、常驻 Daemon 陷阱与 TUN 分流退化"
tags: [ERROR, LINUX, NETWORK, TERMINAL]
description: "在同时运行 Tailscale、Docker（NAS 服务）与透明代理（v2rayA 迁移至 v2rayN）的 CachyOS 宿主机上，四天内连续踩中五类典型网络与路由暗坑：私人连接池下 Tailscale accept-routes 覆盖本地局域网、v2rayA 显式端口 503、旧服务残留导致 ip_forward 归零与 TUN/Docker 同 IP 冲突、后台常驻 daemon 残留旧代理环境变量，以及新 TUN 接管国内 DNS 引起的延迟退化。本文按真实时间线梳理完整过程、实测数据与复盘清单。"
date: 2026-12-09 23:05:00
---

当一台 Linux 宿主机（CachyOS）同时挂着 **Tailscale**、**三套 Docker NAS 服务**（`immich`、`nas-media`、`nas-monitoring`）和 **透明代理（从 v2rayA 换到 v2rayN）** 时，系统里的网络路径会变得异常拥挤：主路由表、Tailscale 策略路由表、代理 TUN 路由表、Docker 网桥和终端代理变量叠在一起。平时风平浪静，可只要动了其中一环，各层路由和进程状态就会像多米诺骨牌一样接连打架。

从 12 月 6 日凌晨到 12 月 9 日下午，这台机器一连冒出五个风格各异、而且都很容易把人带偏的网络问题：

1. **局域网突然 SSH/ping 不通**：反复重启 v2rayA 和查防火墙都没用，最后发现是此前从官方 Tailscale 换到私人连接池后，**`accept-routes` 把别人发布的同名家用网段塞进了高优先级路由表 `52`**（这起故障其实和换代理无关，但当时最先背锅的是 v2rayA，时间也紧挨着，便作为序幕一起记下来）；
2. **旧代理显式端口频繁报错**：实测 v2rayA 的 **`20171` 端口连续返回 HTTP 503**，成了我下决心换到 v2rayN 的导火索；
3. **换完代理后 Docker 全员断网**：容器能 ping 通网关、却死活连不上外网，背后叠着 **`net.ipv4.ip_forward=0`**、**`singbox_tun` 与 Docker 网桥撞 IP**，以及旧时代的 **DNS 旁路补丁**；
4. **`curl` 全通但 Codex 依然连不上**：终端环境变量全对、三路 `curl` 都秒通，问题竟藏在两天前启动、一直没重启过的 **后台常驻 daemon** 里；
5. **都连上了，网却变慢了**：同方法复测发现，新的 v2rayN TUN 把 **国内 DNS 从 58 ms 拖到了 600–744 ms**，走 TUN 访问国内节点的吞吐也掉了一大截。

有意思的是，这四天里我先后用了 **Codex**、**DSH（DeepSeek Harness）** 和 **AGY（Antigravity）** 三个彼此看不到对方上下文的 AI Agent 分段排障，最后再把各自查到的系统日志、抓包结果和实测数据按时间拼起来，才看清了整条因果链。

本文所有时间均为北京时间（UTC+8），下面按时间线逐一还原。

## 一、机器环境与四天全景时间线

这次折腾的是一台 CachyOS 宿主机（内核 `7.3.7-2-cachyos`）：无线网卡 `wlan0` 接入家庭局域网（`192.168.31.66/24`，网关 `192.168.31.1`），OpenSSH 监听在 `22222` 端口（配置在 `/etc/ssh/sshd_config.d/99-nas.conf`），同时跑着 Tailscale（`tailscale0`，`100.64.0.69`）、Docker 和透明代理。

四天内的关键节点如下：

| 北京时间 | 阶段 / 经手 Agent | 发生了什么 | 结果或关键发现 |
| --- | --- | --- | --- |
| 12-06 `00:20`–`00:48` | 局域网失联（Codex） | 同局域网 Windows（`192.168.31.230`）SSH `22222` 和双向 ping 均失败；一度反复重启 v2rayA 和整机 | `tailscaled` 日志显示表 `52` 多出一条走 `tailscale0` 的 `192.168.31.0/24`；关闭 `accept-routes` 13 秒后恢复 |
| 12-06 `22:51` / `23:09` | 迁移前埋雷 | `v2raya.service` 启动；Codex 后台守护进程（PID `10129`）在旧代理环境下拉起 | 后台守护进程记住了当时的 `20170/20171` 代理变量，此后两天一直没重启 |
| 12-07 `14:29`–`14:38` | 迁移前测基线（Codex） | 拆开物理口直连、默认 TUN（`tun0`）和显式代理三条路实测 | DNS 正常（58 ms），但 v2rayA 显式端口 `20171` 连续 3 次 **HTTP 503**，规则端口 `20172` 为 200 |
| 12-08 `01:35`–`01:53` | 切换代理软件 | 停掉 v2rayA 代理端口（`20170/20171` 消失），换用 v2rayN 7.25.6（`xray` mixed `10808` + `sing-box` TUN） | 从 `01:35:40` 起，Codex 后台日志开始持续报立即连接失败 |
| 12-08 `10:37`–`11:22` | 统一端口与修容器（DSH） | 把终端和脚本里的旧端口统一收进 `~/.config/proxy.env`；顺藤摸瓜修复全容器断网 | 揪出 `net.ipv4.ip_forward=0`、`172.18.0.1` IP 冲突与残留的 `v2raya`/`dns-fix`；容器网段迁至 `10.200.x.0/24` |
| 12-08 `23:08`–`23:11` | 查 Codex 连不上（AGY） | 排查「终端变量和 `curl` 都通，偏偏 Codex 报错」 | 对比 `/proc/<pid>/environ` 锁定 12-06 旧 daemon 残留 `20170/20171`；重启 daemon 后恢复 |
| 12-08 `23:15`–`23:22` | 迁移后复测（Codex） | Codex 恢复联网后，用和 7 日同样的方法复测代理、TUN 与 DNS | `10808` 不再报 503；但发现 `singbox_tun` 接管了国内 DNS 与流量，DNS 飙到 606–744 ms，TUN 下行跌至 64.4 Mb/s |
| 12-09 `14:49` | 收尾清理（DSH） | 删掉废弃的 `dns-relay.py` 和临时备份，修回文件属主 | 配置、容器网段和文件权限全部清理干净 |

把这五个坑画成一张全景图，左边是独立的 Tailscale 序幕，右边是从 v2rayA 换到 v2rayN 牵出的一串连锁反应：

```mermaid
flowchart TD
    subgraph TS["序幕：Tailscale 策略路由冲突（与换代理无关）"]
        direction TD
        T0["12-06 凌晨：换到私人 Tailscale 连接池后局域网失联"] --> T1["坑 1：accept-routes 收到池内他人子网，表 52 多出重叠 192.168.31.0/24"]
        T1 --> T2["tailscale set --accept-routes=false -> 13 秒后局域网 SSH 恢复"]
    end

    subgraph Proxy["主线：v2rayA -> v2rayN 迁移连锁故障"]
        direction TD
        A["12-07 基线测试：v2rayA 显式端口 20171 连续 HTTP 503"] --> B["12-08 凌晨：从 v2rayA 换到 v2rayN (10808 mixed + singbox_tun)"]
        B --> C["坑 2：v2raya.service 未彻底停用，关透明代理时疑将 ip_forward 置 0"]
        B --> D["坑 3：singbox_tun 占用 172.18.0.1/30，与 Immich 网关同 IP 冲突"]
        B --> E["坑 4：Codex 12-06 启动的后台 daemon 仍攥着 20170/20171 环境变量"]
        B --> F["坑 5：singbox_tun 接管国内 DNS 与国内流量，延迟大幅退化"]
        C --> C1["全容器断网 -> sysctl ip_forward=1 + disable v2raya"]
        D --> D1["Immich 网关与旧 DNS 旁路失效 -> 迁至 10.200.x.0/24 并删 dns-fix"]
        E --> E1["curl 全通但 Codex 报 is_connect=true -> codex app-server daemon restart"]
        F --> F1["默认 DNS 606 ms vs 物理口直连 23 ms -> 待做国内直连分流"]
    end
```

---

## 二、序幕：Tailscale `accept-routes` 覆盖本地子网（12 月 6 日）

最先碰到的其实和换代理没什么关系，是我之前把 Tailscale 从官方服务换到 wls 的私人连接池后埋下的坑。只是当时第一反应把锅甩给了 v2rayA 和防火墙，又正好发生在同一台机器的连续折腾里，就放在最前面当序幕讲。

### 1. 现象与一开始走偏的排查

换到私人连接池没多久，同一局域网下的 Windows（`192.168.31.230`）突然连不上 CachyOS（`192.168.31.66`）的 SSH `22222` 端口了，两边互相 ping 也全都不通。怪的是，前一天晚上走 Tailscale 尾网地址（`100.64.0.65` → `100.64.0.69`）连 SSH 是完全正常的。

因为机器上开着 v2rayA（`/etc/resolv.conf` 里还留着 `# v2rayA DNS hijack`），我一开始满脑子都在怀疑是代理或防火墙把局域网流量劫持了。翻日志可以看到，从 `00:20` 到 `00:42` 这二十分钟里，我反复启停、重启、`unmask` 了好几次 `v2raya`，甚至重启了整台机器、查了 `nft list tables`，结果问题纹丝不动。

冷静下来翻配置和系统日志，很快把几个常见嫌疑排掉了：

- **网卡和 SSH 本身没问题**：`wlan0` 正常在线（接口索引 `3`），`sshd` 在 `00:33:09` 正常监听 `0.0.0.0:22222`，我连的时候也没漏掉 `-p 22222`。
- **防火墙没拦**：UFW 规则里明文放行了 TCP `22222` 和 ICMP（ping），内核日志里也没有拦截 `192.168.31.230` 的记录。
- **时间上也对不上 `tun0`**：代理的 `tun0` 网卡到 `00:39:24` 才短暂冒出来二十多秒，可局域网不通在 `00:33` 刚开机那会儿就已经发生了。

### 2. 三行 `tailscaled` 日志：表 `52` 抢走了表 `254`

真正破案的，是这次开机日志（boot ID `a6a324a31e0744a7a6973558b14b46cc`）里 `tailscaled` 吐出来的三行路由变动：

```text
Dec 06 00:33:13 cachyos tailscaled[752]: monitor: RTM_NEWROUTE: src=192.168.31.66/0, dst=192.168.31.0/24, gw=, outif=3, table=254
Dec 06 00:33:15 cachyos tailscaled[752]: monitor: RTM_NEWROUTE: src=, dst=192.168.31.0/24, gw=, outif=4, table=52
Dec 06 00:46:49 cachyos tailscaled[752]: monitor: RTM_DELROUTE: src=, dst=192.168.31.0/24, gw=, outif=4, table=52
```

把接口编号（`3` 是 `wlan0`，`4` 是 `tailscale0`）对上去，一下就看明白了：

1. `00:33:13`，Wi-Fi 连上后，内核在系统默认的 **主路由表 `254`** 里写了一条局域网直连路由：`192.168.31.0/24` 走 `wlan0`。
2. 仅仅两秒后的 `00:33:15`，`tailscale0` 起来了。因为我换到了多人共享的私人连接池，池子里有不少人发布了自己家里的局域网子网——小米路由器默认的 `192.168.31.0/24` 撞车概率实在太高——而我这台机器又开着 `accept-routes`，`tailscaled` 就把别人发布的 `192.168.31.0/24` 照单全收，写进了 **Tailscale 专用路由表 `52`**（出口是 `tailscale0`）。
3. Linux 查路由是按 `ip rule` 的优先级逐表往下找的，**表 `52` 排在主表 `254` 前面**。两张表里都有 `192.168.31.0/24` 时，内核先命中表 `52`，把本该走 `wlan0` 发给局域网 Windows 的包，直接拐进了 `tailscale0` 隧道。哪怕是 Windows 主动从局域网连过来，CachyOS 回包时照样会查到表 `52`、把回包扔进隧道，两边自然就彻底失联了。

```mermaid
flowchart LR
    subgraph Before["修复前（accept-routes=true）：表 52 抢占本地子网"]
        direction TB
        WIN1["局域网 Windows (192.168.31.230)"] -->|"经 wlan0 到达 CachyOS"| HOST1["CachyOS 回包查路由 (dst=192.168.31.230)"]
        HOST1 --> R52["优先命中策略表 52: 192.168.31.0/24 -> tailscale0 (outif=4)"]
        R52 -->|"回包拐进尾网隧道，局域网收不到"| FAIL1["SSH 22222 / ping 均失联"]
        R254["主路由表 254: 192.168.31.0/24 -> wlan0 (outif=3)"] -. "优先级更低，未被命中" .- HOST1
    end

    subgraph After["修复后（accept-routes=false）：回归主表 254"]
        direction TB
        HOST2["CachyOS 回包查路由 (dst=192.168.31.230)"] --> OK254["表 52 无该网段 -> 命中主表 254 (wlan0)"]
        OK254 --> WIN2["13 秒后 Windows SSH 22222 立刻恢复"]
    end
```

### 3. 一条命令恢复，以及它的影响范围

查路由出口并关掉接收子网路由，问题当场解决：

```bash
# 先看去往局域网 IP 实际走哪张网卡（冲突时会指向 tailscale0，正常应是 wlan0）
ip -4 route get 192.168.31.230

# 关闭接收尾网其他节点发布的子网路由
sudo tailscale set --accept-routes=false
```

- `00:46:49`：执行命令的同一秒，`tailscaled` 删掉了表 `52` 里经 `tailscale0` 的 `192.168.31.0/24`；
- `00:47:02`（仅仅 13 秒后）：Windows（`192.168.31.230`）顺利通过 `ssh -p 22222 augists@192.168.31.66` 登了上来；
- `00:48:32`：局域网里另一台设备 `192.168.31.17` 也成功连上了 SSH。

顺手记一下关闭 `accept-routes` 会不会影响别的用法：
- **不影响 Tailscale 点对点直连**：之后 12 月 7 日到 9 日，`100.64.0.65` 多次直连本机 Tailscale 地址 `100.64.0.69:22222` 都很稳；
- **只影响访问别人发布的子网**：如果以后这台机器确实需要通过别人连进远端内网（比如 `192.168.50.0/24`），又怕撞上自家 `192.168.31.0/24`，可以保留 `accept-routes=true`，再按 Tailscale 官方文档给自家网段加一条优先级比表 `52` 更高的 `ip rule`。

> 回查旧启动日志有个小习惯很好用：先用 `journalctl --list-boots` 抄下事故那次开机的完整 `boot ID`（然后用 `journalctl -b <boot_id>` 查），别直接写 `-b -1`，不然以后一重启，编号就全错位了。

---

## 三、迁移前基线：把三条网络路径拆开测（12 月 7 日）

解决完 Tailscale 撞网段之后，12 月 7 日我开始认真测一下这台机器的代理到底哪里不对劲。

在同时开着透明代理（TUN）和终端环境变量代理的机器上，直接跑一次 `curl` 或 `dig` 其实很糊涂——慢了或者报错了，你根本分不清是自家网络慢、TUN 分流慢，还是显式代理端口挂了。所以我先把流量严格拆成三条互不干扰的路径来对照：

```bash
# 1. 走系统默认路由 / TUN：清除环境变量代理，让流量自然走策略路由进 TUN
curl --noproxy '*' ...

# 2. 走物理网卡直连：既不用代理变量，也绕开 TUN，直接从 wlan0 经家庭网关出去
curl --noproxy '*' --interface 'if!wlan0' ...

# 3. 走应用显式代理：明确指定某一个本地代理端口
curl --proxy http://127.0.0.1:20171 --noproxy '' ...
```

还有两个避免测试串味的小处理：
- **把 DNS 耗时和 HTTP 测速剥离开**：HTTP 测速统一用 `--resolve speedtest1.online.sh.cn:8080:222.68.195.2` 锁死上海电信测试节点的 IPv4 和 Host，省得测速结果被 DNS 波动带偏；
- **避免命中本地 DNS 缓存**：测 DNS 时每个目标查 5 个随机拼出来的子域名（`<随机串>.baidu.com`，收到 `NXDOMAIN` 就算一次完整解析）；要测纯直连 DNS 时，用 Linux 的 `SO_BINDTODEVICE` 把单个 UDP 套接字直接绑到 `wlan0`，这样不用关代理也能拿到干净的直连对照。

12 月 7 日（还在用 v2rayA 时）测出来的基线其实很明白：

- **显式代理端口确实有问题**：当前终端默认用的 v2rayA HTTP 代理 `127.0.0.1:20171` 访问国内测试地址，**连着 3 次全返回 HTTP 503**；换到 v2rayA 的规则端口 `127.0.0.1:20172`，**连着 3 次全是 HTTP 200**。
- **TUN 吞吐和延迟还算正常**：固定上海节点下，直连和 `tun0` 的下行分别是 **596.7 / 616.1 Mb/s**，空闲 HTTP 延迟中位数是 **21.5 ms** 对 **67.7 ms**。
- **DNS 也没明显拖慢**：走 v2rayA 默认 DNS（`127.2.0.17` / `223.5.5.5`）中位数是 **58 ms**，直连阿里/腾讯/114/路由器在 **48–62 ms**，差距不大。

问题清楚地指在本机代理层。于是 12 月 8 日凌晨，我索性把代理从 v2rayA 换成了 **v2rayN（7.25.6）**。

---

## 四、第一颗雷：端口收口与全容器断网（12 月 8 日上午）

换到 v2rayN 之后，看了一眼它的 `binConfigs/config.json` 和本机监听端口 `ss -ltn`：原来的 `20170/20171` 已经没了，新的代理入口只剩一个 `127.0.0.1:10808`。它的协议是 `mixed`，也就是 **HTTP 和 SOCKS5 共用 10808**（实测 `-x http://` 和 `-x socks5h://` 访问 `gstatic.com/generate_204` 都返回 204），同时还开了 `sing-box` 的 TUN 模式（网卡名 `singbox_tun`）。

### 1. 先把到处写死的旧端口收进一个文件

翻了一遍本机配置，`git`、`npm`、`pip`、`docker` 和几个媒体服务本身都没写死旧端口，真正硬编码了 `20170/20171` 的全集中在终端函数和桌面启动脚本里（`proxy_on.fish`、`config.fish`、`antigravity-app-proxy`、`agy-socks5.sh`、`.zshrc` 等）。

干脆趁这次迁移，把代理端口整理成三层，以后再换代理不用满硬盘 grep 端口号：

1. **唯一配置源** `~/.config/proxy.env`：
   ```ini
   PROXY_HOST=127.0.0.1
   PROXY_PORT=10808
   # 如果以后换回 HTTP / SOCKS 分离端口的代理，再取消下面两行注释：
   # PROXY_HTTP_PORT=20171
   # PROXY_SOCKS_PORT=20170
   ```
2. **读取层**：fish 里写一个 `proxy_endpoint.fish` 解析上面的文件，支持按 `http` / `socks` 取端口；bash 脚本统一用 `set -a; . ~/.config/proxy.env; set +a` 加载，并保留各自的环境变量覆盖口子。
3. **命令层**：保留 `proxy_on`（端口没监听就打警告）、`proxy_off`，再加一个 `proxy_use`——单端口跑 `proxy_use 10808`，分端口跑 `proxy_use 20171 20170`，写完立刻生效。

> 写 fish 函数时顺手修掉两个小坑：一是 `printf ... > $file` 遇上只读目录虽然会返回非零，但后面代码还会照常打印「写入成功」，必须接上 `or begin ... return 1 end`；二是 `set -l summary` 写在 `if` 分支里出了 `end` 就没了，要在外面先声明。

### 2. 追查容器旧配置，意外发现全员断网

我隐约记得以前给某个容器配过代理，挨个翻完所有容器的环境变量和 compose 文件，没找到 HTTP 代理，倒是在 **Immich** 里翻出了 v2rayA 时代留下的 **DNS 旁路补丁**：

- `~/docker/immich/docker-compose.yml` 给 `immich-server` 和 `immich-machine-learning` 写死了 `dns: 172.18.0.53`；
- 同项目里专门起了一个固定 IP `172.18.0.53` 的 `dns-relay` 容器（`immich_dns`），负责把解析转发给 `223.5.5.5`；
- 宿主机上还挂着 `/usr/local/bin/dns-fix.sh` 和 `dns-fix.service`，用 nftables 给来自 `172.18.0.53` 的 53 端口包打 `0x80` 标记，专门用来绕开当年 v2rayA 的 DNS 劫持。

本打算顺手删掉这套过时补丁，结果一测容器联网，发现事情比想象中严重得多：

- **所有 Docker 容器集体断外网**：`immich_server` 解析域名直接报 `Temporary failure in name resolution`，`radarr`、`qBittorrent` 连 `1.1.1.1:443` 全部超时——但容器居然都能 ping 通自己的网关，一副「半死不活」的样子。
- **同时查出两个隐藏雷**：
  1. **`v2raya.service` 压根没停**！它依然是 `active + enabled`（从 12-06 `22:51` 一直跑到 12-08），Web UI 还占着 `*:2017`。
  2. **网段直接撞车**：v2rayN 的 `singbox_tun` 固定占了 **`172.18.0.1/30`**，而 `immich_default` 网桥的网关偏偏也是 **`172.18.0.1/16`**——同一个 IP 挂在两张网卡上，而且 `sing-box` 路由里还明晃晃写着一条 `172.18.0.1/32 drop`。

### 3. 清零计数器 + `tcpdump`，十分钟揪出 `ip_forward=0`

针对容器断网，我先试着给容器做 SNAT，又试着加高优先级 `ip rule ... lookup main` 让 Docker 网段绕开 TUN，结果**全都不管用**。看 `FORWARD` 链，`DOCKER-FORWARD` 已经放行了网桥，UFW 的 forward 计数也是 0，防火墙也没拦。

这时候别再硬啃规则了，直接用「清零计数器 + 跨网卡抓包」看数据包到底死在哪一层：

1. 跑 `iptables -Z` 把计数器归零，在容器里发一次外网请求，回头看 `FORWARD` 和 `PREROUTING`——**计数一点没涨**，说明包还没走到转发链就被内核直接扔了。
2. 开 `tcpdump` 抓包对照：容器发出的 TCP SYN 在 `veth` 和网桥 `br-bbb0e1416d15` 上清清楚楚，到了 **物理网卡和 `singbox_tun` 上却一根毛都没有**。
3. 马上查内核转发开关：
   ```bash
   sysctl net.ipv4.ip_forward
   # 输出：net.ipv4.ip_forward = 0
   ```
   果断打开：
   ```bash
   sudo sysctl -w net.ipv4.ip_forward=1
   ```
   刚敲完回车，`radarr` 立刻返回 301/200，`immich_server` 也能解析 `github.com` 了，所有容器瞬间满血复活。

```mermaid
flowchart LR
    subgraph Broken["故障现场：两重阻断叠加"]
        direction TB
        C1["容器 (radarr / qB / immich)"] --> V1["veth & br-xxx (tcpdump 可见 SYN)"]
        V1 --> K1{"内核转发开关：net.ipv4.ip_forward = 0"}
        K1 -->|"全部静默丢弃"| DROP1["物理口 / singbox_tun 无包，iptables 计数器为 0"]
        I1["immich_default 网关 172.18.0.1/16"] -. "同 IP 冲突 + drop 规则" .- T1["singbox_tun 172.18.0.1/30"]
    end

    subgraph Fixed["修复后：转发恢复 + 网段隔离"]
        direction TB
        C2["三套容器 (10.200.1~3.0/24)"] --> V2["Docker 网桥"]
        V2 --> K2["ip_forward = 1 (99-nas-forward.conf 持久化)"]
        K2 --> T2["singbox_tun (172.18.0.1/30，无冲突)"]
        T2 --> OUT["容器经 TUN 正常访问外网"]
    end
```

事后一想，整个因果链就串起来了：`v2raya.service` 一直没真正停掉，在界面上关闭透明代理时，它顺手把运行期的 `net.ipv4.ip_forward` 恢复成了 `0`（虽然 `/etc/sysctl.d/99-nas-forward.conf` 写着 `1`，但那只在开机时生效，运行中被盖掉了）。容器 ping 网关属于宿主机本地收包，Docker 内置 DNS 也是宿主机在答，都不走 IP 转发，所以才会呈现出「能 ping 网关、上不了外网」的假象。

### 4. 清理旧服务并重划 Docker 网段

摸清根因后，一口气把旧代理时代的历史遗留全清掉：

```bash
sudo systemctl disable --now v2raya dns-fix
sudo nft delete table inet dns-fix
sudo rm /etc/systemd/system/dns-fix.service
sudo sysctl -w net.ipv4.ip_forward=1
```

接着把三套 Docker Compose 的网段全部迁出冲突区——避开 Docker 默认的 `172.17/16`、常见 TUN 默认的 `172.18/16`、FakeIP 的 `198.18/15` 和 Tailscale 的 `100.64/10`，统一规整到 `10.200.0.0/16`，由 `~/.config/nas/networks.env` 一份文件管起来：

| 服务栈 | 新网段 | 同步清理 |
| --- | --- | --- |
| `immich` | `10.200.1.0/24` | 删掉 `dns: 172.18.0.53` 覆盖和 `dns-relay`（`immich_dns`），保留 `HF_ENDPOINT` |
| `nas-media` | `10.200.2.0/24` | `nas-media.service` 加上 `--env-file ~/.config/nas/networks.env` |
| `nas-monitoring` | `10.200.3.0/24` | `monitoring-up.sh` 接入同一 env 文件；compose 里写 `${XXX_SUBNET:-10.200.x.0/24}` 兜底 |

重建容器和次日收尾时，又顺手踩并填了三个小坑：
- 旧 `immich_dns` 成了 orphan 容器，死死卡住旧网桥删不掉，`docker rm -f immich_dns` 后再 `down --remove-orphans && up -d` 才干净；
- `nas-monitoring` 换完网段后，`scrutiny-proxy` 撞上一次「挂了网桥但没分到 IP（EndpointID 为空）」的竞态，nginx 报 `host not found in upstream "scrutiny"`，整套 `down` 再 `up` 就好了；
- 12 月 9 日 `14:49` 删掉废弃的 `dns-relay.py` 和临时备份时，顺带发现之前用 sudo 改写的 `networks.env` 和 `docker-compose.yml` 属主变成了 `nobody:nobody`，一并 `chown` 回 `augists:augists`。

收尾验证：三套网段全部生效，`immich` / `radarr` / `qBittorrent` / `uptime-kuma` 都能经 v2rayN TUN 正常出网，`v2raya` 彻底 `disabled/inactive`，`*:2017` 再无监听。

---

## 五、第二颗雷：`curl` 全通，为什么偏偏 Codex 连不上？（12 月 8 日晚）

12 月 8 日 `23:02` 重启完 v2rayN 核心，`23:08` 我打开 Codex 准备复测网络，结果 Codex 死活连不上。

怪就怪在，从常规代理排查的角度看，眼前全都是绿灯：

1. **终端和新开的 `codex` 进程环境变量全对**：`http_proxy`、`https_proxy`、`all_proxy`（含大写）统统指向 `127.0.0.1:10808`。
2. **`~/.codex/config.toml` 里没写死任何代理地址**。
3. **用 `curl` 走三条路测 OpenAI 和 ChatGPT 端点，全秒通**：

| 测试路径 | 目标地址 | 实测返回 | 结论 |
| --- | --- | --- | --- |
| HTTP 代理（`-x http://127.0.0.1:10808`） | `https://api.openai.com/v1/models` | `200 Connection established` → `HTTP/2 401`（`cf-ray: ...-EWR`） | 畅通（401 只是没带 Key） |
| SOCKS5 代理（`-x socks5h://127.0.0.1:10808`） | `https://api.openai.com/v1/models` | `HTTP/2 401`（`cf-ray: ...-EWR`） | 畅通，说明 `10808` 双协议都能吃 |
| HTTP 代理（`-x http://127.0.0.1:10808`） | `https://chatgpt.com/backend-api/codex/responses` | `200 Connection established` → `HTTP/2 405`（`allow: POST`） | 畅通（405 只是 HEAD 请求不允许） |
| 绕过代理变量走 TUN（`--noproxy '*'`） | `https://chatgpt.com/backend-api/codex/responses` | `HTTP/2 405`（`cf-ray: ...-EWR`） | `sing-box` TUN 本身也没毛病 |

### 1. 从「秒拒」日志顺藤摸瓜到后台常驻 daemon

既然同一台机器、同一个端口 `curl` 怎么走都通，那问题只能出在 Codex 自己身上。直接翻 `~/.codex/logs_2.sqlite`（注意正文列叫 `feedback_log_body`，直接用命令行 `sqlite3` 查会把长内容截断，最后是用 Python 只读连接把完整报错导出来的），一下就抓到两条硬线索：

- **不是超时，而是毫秒级建连失败**：
  ```text
  codex_http_client::client: Request failed method=POST url=https://chatgpt.com/backend-api/codex/analytics-events/events is_timeout=false is_connect=true
  codex_api::endpoint::responses_websocket: failed to connect to Responses WebSocket stage=Unknown
  rmcp::transport::worker: http/request failed: error sending request for url (https://chatgpt.com/backend-api/ps/mcp)
  ```
  `is_timeout=false` 加上 `is_connect=true`，十有八九是 **Connection Refused**——它正在往一个本机早就没人监听的端口发请求。
- **日志里带着 `codex_app_server::outgoing_message`**：真正往外发请求的根本不是前台刚开的 CLI，而是后台的 `codex app-server`。

跑一眼 `ps -ef`，进程启动时间直接露馅：

| PID | PPID | 启动时间 | 进程 |
| ---: | ---: | --- | --- |
| `10129` | `827` | **12 月 6 日** | `codex app-server --listen unix:// ... --managed-daemon` |
| `10217` | `827` | **12 月 6 日** | `codex app-server daemon pid-update-loop` |
| `486917` | `827` | 12 月 8 日 `01:53` | `/usr/lib/v2rayN/v2rayN` |
| `894473` | `486917` | 12 月 8 日 `23:02` | `xray run -c config.json` |
| `898538` | `898467` | 12 月 8 日 `23:08` | 前台 `codex` CLI/TUI（`pts/5`） |

再分别扒开两个进程的 `/proc/<pid>/environ` 一对比，破案：

```bash
# 前台 codex CLI（PID 898538，12-08 23:08 启动）
HTTP_PROXY=http://127.0.0.1:10808
HTTPS_PROXY=http://127.0.0.1:10808
ALL_PROXY=socks5h://127.0.0.1:10808

# 后台 codex app-server daemon（PID 10129，12-06 23:09 启动）
HTTP_PROXY=http://127.0.0.1:20171
HTTPS_PROXY=http://127.0.0.1:20171
ALL_PROXY=socks5h://127.0.0.1:20170
```

```mermaid
sequenceDiagram
    participant TUI as 前台 codex TUI (PID 898538, env=10808)
    participant Sock as Unix Socket (12-06 创建)
    participant Daemon as 后台 app-server daemon (PID 10129, env=20170/20171)
    participant Local as 127.0.0.1:20171 (已无监听)

    TUI->>Sock: 发起对话与 MCP 请求
    Sock->>Daemon: 转发给 12-06 常驻守护进程
    Daemon->>Local: 按旧环境变量走 127.0.0.1:20171
    Local-->>Daemon: 立即拒绝 (ECONNREFUSED)
    Daemon-->>TUI: is_timeout=false, is_connect=true / WebSocket 失败
```

回头翻 `~/.codex/app-server-daemon/daemon.stderr.log`，时间线严丝合缝到秒：

- **12-08 `01:28:49`**（UTC `2026-12-07T17:28:49Z`）之前：偶尔报几次 `request timed out`；
- **12-08 `01:35:40`**（UTC `2026-12-07T17:35:40Z`）起：画风突变，每 4.5 分钟稳定刷一次 `Connection failed: error sending request`——不多不少，正好卡在凌晨停掉 v2rayA 端口的那一刻。

### 2. 重启前先查 `systemd --user`，一招恢复

看到 PID `10129` 的父进程 `827` 是 `systemd --user`，先顺手跑了一句 `systemctl --user show-environment | grep -i proxy`，确认输出为空。这说明 user systemd 里没残留旧端口，只是 12 月 6 日拉起 daemon 那一刻的终端环境快照还挂在进程里。

于是在环境变量已经指向 `127.0.0.1:10808` 的终端里执行官方命令重启守护进程：

```bash
codex app-server daemon restart
```

重启并重开会话后，4 分钟后的 `23:15`，Codex 恢复联网，马上接上了迁移后的网络复测。

---

## 六、迁移后复测：503 没了，但 TUN 拖垮了国内 DNS 和吞吐（12 月 8 日晚）

Codex 恢复联网后，在 **12 月 8 日 `23:15`–`23:22`** 用和 7 日完全一样的方法，把三条路径重新测了一遍。结果有点泼冷水——所有工具虽然都连上了，但新代理的分流表现其实退化得很厉害。

### 1. 显式代理好了，但别被 TUN 的「0.18 ms `ping`」骗了

- **显式代理端口恢复正常**：用新的 `127.0.0.1:10808` 访问原来的国内测试地址，**3 次全部返回 HTTP 200**（首字节 `1.01–1.53 s`），以前 `20171` 的 503 彻底消失；访问测速网 HTTPS 也是 200（首字节 `3.30 s`）。
- **TUN 制造的延迟假象**：默认走 `singbox_tun` 去 `ping 223.5.5.5` 和 `1.1.1.1`，30 个包全通，平均延迟竟然只有 **0.188 / 0.178 ms**——可同一台机器用物理网卡直连阿里明明要 **22.47 ms**。公网当然不可能跑出比局域网还低的延迟，这是 `sing-box` TUN 开了本地 ICMP 代答，包压根没出本机就被虚拟网卡直接回掉了，拿它看延迟完全不作数。

### 2. 国内 DNS 从 58 ms 暴涨到 600–744 ms

先看和 7 日同口径的 5 次随机新域名查询对比（单位：ms）：

| 查询目标 | 12 月 7 日（v2rayA）中位数 | 12 月 8 日（v2rayN）中位数 | 8 日五次样本 |
| --- | ---: | ---: | --- |
| 系统默认 | **58** | **606** | 606、601、531、657、702 |
| 家庭路由器 | **48** | **623** | 601、703、623、601、983 |
| 阿里 `223.5.5.5` | **59** | **645** | 645、1521、1011、601、642 |
| 腾讯 `119.29.29.29` | **62** | **604** | 692、545、616、604、591 |
| `114.114.114.114` | **51** | **650** | 704、650、602、1101、595 |

为什么连手动指定 `dig @223.5.5.5` 都慢到了六百多毫秒？因为开启 TUN 后，系统默认路由把几乎所有公网流量（包括发往 `223.5.5.5:53` 的 UDP 包）全都揽进了 `singbox_tun`，再加上 `systemd-resolved` 把 TUN 的 DNS（`172.18.0.2`）设成了全局默认（`~.`），在系统里怎么换 DNS 地址都没用。

补做一组把 UDP 套接字直接绑到物理网卡（`SO_BINDTODEVICE`）绕开 TUN 的对照，真相立刻水落石出（单位：ms，每组 5 次中位数）：

| 12 月 8 日补测路径 | 随机新域名 | 常用国内域名 |
| --- | ---: | ---: |
| 系统解析器 `127.0.0.53` | 564.8 | 744.2 |
| sing-box DNS `172.18.0.2` | 922.1 | 744.0 |
| 阿里 DNS，默认路由（进 TUN） | 858.4 | 744.1 |
| **阿里 DNS，绑物理口直连** | **45.1** | **23.4** |
| **腾讯 DNS，绑物理口直连** | **82.2** | **42.5** |
| **114 DNS，绑物理口直连** | **47.1** | **14.9** |
| **路由器 DNS，绑物理口直连** | **231.0** | **13.5** |

对比非常直观：**同样是阿里 `223.5.5.5`，走默认路径要 744–858 ms，绕开 TUN 直连瞬间回到 23–45 ms**。锅全在默认 TUN 接管了本该直连的国内 DNS。

### 3. 国内节点直连 vs TUN 吞吐断崖式掉速

测速也暴露了同样的问题。用同一个上海电信节点（`speedtest1.online.sh.cn:8080`，锁定 IP `222.68.195.2`）做对比（7 日测于下午、8 日测于深夜，直连基准本身不同，重点看**同一天里 TUN 相对直连掉了多少**）：

| 指标 | 7 日直连 | 7 日 TUN（v2rayA） | 8 日直连 | 8 日 TUN（v2rayN） |
| --- | ---: | ---: | ---: | ---: |
| 下行（Mb/s） | 596.66 | 616.09 | 350.06 | **64.35** |
| 空闲 HTTP 中位数（ms） | 21.5 | 67.7 | 22.0 | **1773.2** |
| 空闲 HTTP 成功 / 尝试 | 17/17 | 14/14 | 17/17 | **2/4** |
| 下载中 HTTP 中位数（ms） | 24.2 | 74.4 | 32.2 | **999.6** |
| 下载中 HTTP 成功 / 尝试 | 19/21 | 13/15 | 21/22 | **5/8** |

7 日用 v2rayA 时，`tun0` 下行和直连基本持平，空闲 HTTP 也能 14/14 全部成功；换到 v2rayN 后，同一时刻物理口直连依然是 **22.0 ms（17/17）**，但走 `singbox_tun` 下行跌到直连的不到五分之一（**64.35 Mb/s**），空闲 HTTP 延迟飙到 **1.77 秒** 还丢了一半请求。说明当前 v2rayN 的默认 TUN 路由把国内流量也绕了远路。

### 4. 下一步分流打算

翻了下 v2rayN 7.25.6 的文档：它的「路由设置」支持按域名、IP 或进程分流（从上往下命中第一条生效），「策略组」则用来管海外代理节点的选择。接下来打算先备份好现有配置，在**不动海外和 Antigravity 代理出口**的前提下，把国内域名/IP 和国内 DNS 明确切回直连，再跑一轮同口径复测。

---

## 七、复盘：多虚拟网卡 Linux 宿主机的排障清单

把这四天真正帮上大忙的经验压缩成六条，以后在 Tailscale + 透明代理 + Docker 共存的机器上排障可以直接照着过一遍：

1. **局域网突然失联，先跑 `ip -4 route get <局域网IP>`**
   - 别上来就怪防火墙或狂重启代理。尤其是加了多人共享的私人 Tailscale / Headscale 连接池后，池里有人发布 `192.168.1.0/24`、`192.168.31.0/24` 这类高频家用网段太常见了；只要本机开着 `--accept-routes=true`，表 `52` 就会抢在主表 `254` 前面把回包拐进 `tailscale0`。平时默认关掉 `accept-routes`，真有需要再给自家网段加更高优先级的 `ip rule`。

2. **测速和查延迟，先把三条路径拆开**
   - `--noproxy '*'` 测默认 TUN，`--interface 'if!<网卡>'`（DNS 用 `SO_BINDTODEVICE`）测纯直连，`--proxy` 测显式代理端口。
   - 看到 TUN 下 `ping` 跑出 `0.18 ms` 别高兴太早，那是虚拟网卡本地代答 ICMP，不是真实公网延迟。

3. **换代理软件后的「四件套」必查项**
   - **确认旧服务真停了**：别只看旧端口没监听，跑 `systemctl is-active` / `is-enabled` 确认旧服务不在后台乱改 sysctl 或防火墙；
   - **确认内核转发没被关掉**：容器「能 ping 网关、上不了外网」时，第一时间看 `sysctl net.ipv4.ip_forward`；
   - **避开 TUN 和 Docker 的撞车网段**：自定义容器网段绕开 `172.17/16`（Docker 默认）、`172.18/16`（常见 TUN 默认）、`198.18/15`（FakeIP）、`100.64/10`（Tailscale），这次统一放进了 `10.200.0.0/16`；
   - **清掉旧代理时代的临时补丁**：像当年为绕开 v2rayA DNS 劫持写的 nftables 标记和 `dns-relay` 容器，换代理后留着只会添乱。

4. **包神秘消失时，用「清零计数器 + 抓包」最快**
   - 与其硬啃几百条防火墙规则，不如先 `iptables -Z` 清零计数器、发一次请求看哪条链计数不动，再开 `tcpdump` 对比 `veth`、`br-xxx` 和物理口/TUN 口，几分钟就能知道包是死在路由前还是转发后。

5. **`env` 对了、`curl` 也通，但某个工具死活连不上？查后台常驻进程**
   - 现在很多 CLI、IDE Server 和 AI 工具都是 C/S 架构，前台只是个壳，真正联网的是几天前拉起的后台 daemon（比如 Codex 的 `app-server --managed-daemon`）。日志里一旦看到 **`is_timeout=false` + `is_connect=true`**，直接 `ps -ef` 找常驻进程再查 `tr '\0' '\n' < /proc/<pid>/environ | grep -i proxy`。
   - 重启前顺手跑一句 `systemctl --user show-environment | grep -i proxy`，免得旧环境变量藏在 user systemd 里重启又带出来。

6. **把爱变的端口和网段收进单一文件，并用好 AI 排障的边界**
   - 代理端口收进 `~/.config/proxy.env`，容器网段收进 `~/.config/nas/networks.env`，让 fish、bash、systemd 和 compose 读同一份配置。
   - 如果用带沙箱的 AI Agent 查宿主机网络，记住沙箱默认会隔离网络命名空间、Netlink 和 ICMP——沙箱里 `ss` 为空、`ip` 报权限不足、`curl` 0 ms 失败都是隔离假象，真要看宿主机状态得靠宿主机日志或切出沙箱再测。

---

## 参考资料

- [Tailscale 官方文档 · 重叠子网下的局域网流量优先级](https://tailscale.com/docs/reference/troubleshooting/network-configuration/lan-traffic-overlapping-subnets)
- [Tailscale 官方文档 · 无法访问本地网络](https://tailscale.com/docs/reference/troubleshooting/connectivity/connect-lan-failure)
- [Tailscale 官方文档 · Tailscale 安装的 IP 路由](https://tailscale.com/docs/reference/troubleshooting/network-configuration/tailscale-ip-routes)
- [Tailscale 官方文档 · CLI 的 `set` 参数](https://tailscale.com/docs/reference/tailscale-cli#set)
- [Tailscale 官方文档 · 子网路由器](https://tailscale.com/docs/features/subnet-routers)
- [v2rayN 官方界面与路由/策略组说明](https://github.com/2dust/v2rayN/wiki/Description-of-some-ui)
- [v2rayN TUN 模式设置与 ICMP 选项](https://github.com/2dust/v2rayN/wiki/Description-of-some-ui#tun-模式设置)
