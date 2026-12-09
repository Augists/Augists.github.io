---
title: "一次从 v2rayA 迁移到 v2rayN 的网络排障实录：Tailscale 路由覆盖、Docker 断网、常驻 Daemon 陷阱与 TUN 分流退化"
tags: [ERROR, LINUX, NETWORK, TERMINAL]
description: "在同时运行 Tailscale、Docker（NAS 服务）与透明代理（v2rayA 迁移至 v2rayN）的 CachyOS 宿主机上，四天内连续踩中五类典型网络与路由暗坑：私人连接池下 Tailscale accept-routes 覆盖本地局域网、v2rayA 显式端口 503、旧服务残留导致 ip_forward 归零与 TUN/Docker 同 IP 冲突、后台常驻 daemon 残留旧代理环境变量，以及新 TUN 接管国内 DNS 引起的延迟退化。本文按真实时间线梳理完整证据链、实测数据与复盘清单。"
date: 2026-12-09 23:05:00
---

一台 Linux 宿主机（CachyOS）同时挂着 **Tailscale 尾网**、**三套 Docker NAS 服务**（`immich`、`nas-media`、`nas-monitoring`）以及 **透明代理（从 v2rayA 迁移到 v2rayN）** 时，内核里同时存在主路由表、Tailscale 策略路由表、代理 TUN 策略路由表、Docker 网桥和宿主机环境变量代理——平时相安无事，一旦动了其中一环，各层路由与状态就会像多米诺骨牌一样连环打架。

从 12 月 6 日凌晨到 12 月 9 日下午，这台机器连续暴露出五个彼此不同、表象又极易把人带偏的网络问题：

1. 同局域网的 Windows 突然 SSH/ping 不通宿主机，反复折腾 v2rayA 代理和防火墙却毫无起色，真因是此前从官方 Tailscale 切到私人连接池后，**`accept-routes` 把池里别人发布的同名家用网段插进了高优先级策略表 `52`**（本身源于切换 Tailscale 连接池，与后续代理迁移无关，但排查时最先背锅的是 v2rayA，便作为序幕一并记录）；
2. 代理基线测出 **v2rayA 显式代理端口 `20171` 连续 HTTP 503**，促成了向 v2rayN 的迁移；
3. 切到 v2rayN 后 **所有 Docker 容器集体断外网**，真因叠加了 **`net.ipv4.ip_forward=0`**、**`singbox_tun` 与 Docker 网桥同 IP 冲突** 以及旧时代的 **DNS 旁路补丁**；
4. 终端环境变量和 `curl` 三路测试全部畅通，但 **Codex 依然立刻建连失败**，真因是两天前拉起的后台常驻 daemon 仍攥着旧代理端口；
5. 所有工具都恢复联网后，同口径复测发现新 TUN 把 **国内 DNS 从 58 ms 拖到了 606–744 ms**，国内 TUN 下行也出现明显退化。

这四天里我先后动用了 **Codex**、**DSH（DeepSeek Harness）** 和 **AGY（Antigravity）** 三个互不可见记忆的 Agent 分别处理不同阶段的排查与复测，事后再把 systemd journal、抓包结果与对照数据按时间线合流，拼出了这篇完整的排障实录。

本文所有时间均为北京时间（UTC+8），仅保留与本次路由、Tailscale 及代理迁移直接相关的证据与实测数据。

## 一、宿主机网络拓扑与四天全景时间线

这次折腾的是一台 CachyOS 宿主机（内核 `7.3.7-2-cachyos`）：局域网接口 `wlan0`（IPv4 `192.168.31.66/24`，网关 `192.168.31.1`），OpenSSH 监听在 `0.0.0.0:22222` / `[::]:22222`（`/etc/ssh/sshd_config.d/99-nas.conf`），同时运行 Tailscale（`tailscale0`，`100.64.0.69`）、Docker 网桥与透明代理。

四天内的关键事件按时间串联如下：

| 北京时间 | 阶段 / 负责方 | 发生了什么 | 关键结论或状态变化 |
| --- | --- | --- | --- |
| 12-06 `00:20`–`00:48` | 局域网失联排障（Codex） | 局域网 Windows（`192.168.31.230`）SSH `22222` 与双向 ping 均失败；一度反复启停 v2rayA 并重启系统 | 核查 `tailscaled` 日志发现表 `52` 写入重叠 `192.168.31.0/24` 经 `tailscale0`；`00:46:49` 关闭 `accept-routes`，13 秒后 SSH 恢复 |
| 12-06 `22:51` / `23:09` | 迁移前埋雷状态 | `v2raya.service` 启动；`codex app-server --managed-daemon`（PID `10129`）在旧代理环境下拉起 | 后台 daemon 记住了当时的 `20170/20171` 代理环境变量，此后两天未重启 |
| 12-07 `14:29`–`14:38` | 代理基线实测（Codex） | 拆出物理口直连、默认 TUN（`tun0`）、显式代理三条路径做对比 | v2rayA 下 DNS 正常（58 ms），但显式端口 `20171` 对国内地址连续 3 次 **HTTP 503**，规则端口 `20172` 为 200 |
| 12-08 `01:35`–`01:53` | 切换代理 | 停用 v2rayA 代理端口（`20170/20171` 消失），启动 v2rayN 7.25.6（`xray` mixed `10808` + `sing-box` TUN） | `01:35:40` 起 Codex daemon 日志从偶发超时突变为持续立即连接失败 |
| 12-08 `10:37`–`11:22` | 端口收敛与容器排障（DSH） | 把终端/脚本旧端口收敛到 `~/.config/proxy.env`；排查并修复全容器断网 | 定位 `net.ipv4.ip_forward=0`、`172.18.0.1` IP 冲突与残留 `v2raya`/`dns-fix`；容器网段统一迁至 `10.200.x.0/24` |
| 12-08 `23:08`–`23:11` | Codex 断连排障（AGY） | 排查「终端环境变量与 `curl` 全通，但 Codex 仍连不上」 | 对比 `/proc/<pid>/environ` 锁定 12-06 旧 daemon 残留 `20170/20171`；给出 `daemon restart` 方案 |
| 12-08 `23:15`–`23:22` | 迁移后同口径复测（Codex） | Codex 恢复联网后，按 7 日口径复测显式代理、TUN 与 DNS | `10808` 503 消失；但暴露出 `singbox_tun` 接管默认 DNS 与国内流量，DNS 退化至 606–744 ms、TUN 下行跌至 64.4 Mb/s |
| 12-09 `14:49` | 收尾清理（DSH） | 删除废弃 `dns-relay.py` 与临时备份，修正文件属主 | 宿主机代理配置、容器网段与权限回归干净状态 |

把四天踩过的五个坑放到同一张图里，能清楚区分「Tailscale 序幕」与「代理迁移主线」，以及策略路由、转发开关、网段冲突、进程环境变量与 TUN 分流五层是如何依次暴雷的：

```mermaid
flowchart TD
    subgraph TS["序幕：Tailscale 策略路由冲突（与代理迁移独立）"]
        direction TD
        T0["12-06 凌晨：切到私人 Tailscale 连接池后局域网失联"] --> T1["坑 1：accept-routes 接收池内他人子网，在表 52 写入重叠 192.168.31.0/24"]
        T1 --> T2["tailscale set --accept-routes=false -> 13 秒后局域网 SSH 恢复"]
    end

    subgraph Proxy["主线：v2rayA -> v2rayN 迁移连锁故障"]
        direction TD
        A["12-07 代理基线：v2rayA 显式端口 20171 连续 HTTP 503"] --> B["12-08 凌晨：从 v2rayA 切到 v2rayN (10808 mixed + singbox_tun)"]
        B --> C["坑 2：v2raya.service 未彻底停用，停止透明代理时疑将 ip_forward 置 0"]
        B --> D["坑 3：singbox_tun 占用 172.18.0.1/30，与 Immich 网桥网关同 IP 冲突"]
        B --> E["坑 4：Codex 12-06 启动的后台 daemon 仍持有 20170/20171 环境变量"]
        B --> F["坑 5：singbox_tun 接管默认 DNS 与国内流量，导致延迟显著退化"]
        C --> C1["全容器断网 -> sysctl ip_forward=1 + disable v2raya"]
        D --> D1["Immich 网关与旧 DNS 旁路失效 -> 迁至 10.200.x.0/24 并删 dns-fix"]
        E --> E1["curl 全通但 Codex 报 is_connect=true -> codex app-server daemon restart"]
        F --> F1["默认 DNS 606 ms vs 物理口直连 23 ms -> 待做国内分流 A/B 复测"]
    end
```

---

## 二、序幕：Tailscale `accept-routes` 覆盖本地子网（12 月 6 日）

最先遇到的故障其实和这次代理迁移本身没有直接因果关系，而是此前将 Tailscale 从官方服务切换到 wls 的私人连接池后埋下的隐患——但因为当时排查时第一反应把锅甩给了 v2rayA 和防火墙，又恰好卡在同一台机器的连续排障窗口里，所以把它作为序幕放在一起记录。

### 1. 现象与误判过程

切换私人连接池后不久，同一局域网下的 Windows（`192.168.31.230`）突然连不上 CachyOS（`192.168.31.66`）的 SSH 端口 `22222`，双向 ping 也全部失败；而前一天晚上经 Tailscale 尾网地址 `100.64.0.65` 登录本机 `100.64.0.69` 的 SSH 却是正常的。

因为当时宿主机上跑着 v2rayA（`/etc/resolv.conf` 带着 `# v2rayA DNS hijack`），第一反应自然怀疑是代理或防火墙把局域网流量劫持/拦掉了。日志显示从 `00:20` 到 `00:42` 之间我反复做了多次 `systemctl restart/stop/start/unmask v2raya`、`sudo reboot` 以及 `nft list tables` 对照，结果依然无解。

随后逐项核查宿主机配置与 systemd journal，先排除了几个常见干扰项：

- **接口与 SSH 监听正常**：`/sys/class/net/wlan0` 为 `up`（接口索引 `3`），`sshd` 已在 `00:33:09` 正常监听 `0.0.0.0:22222` 和 `[::]:22222`，我连接时也确实指定了 `-p 22222`。
- **UFW 规则未拦截 `22222` 与 ICMP**：`/etc/ufw/user.rules` 明文放行 TCP `22222`，`before.rules` 放行 ICMP echo request；内核日志中也未见匹配 `192.168.31.230` 或 `DPT=22222` 的拦截记录。
- **时间序排除 `tun0`**：代理的 `tun0` 直到 `00:39:24` 才短暂出现并在 `00:39:47` 消失，而局域网路由异常在开机 13 秒后就已经成型。

### 2. 三行 `tailscaled` 日志：表 `52` 抢走表 `254`

真正锁定根因的，是同一轮启动（boot ID `a6a324a31e0744a7a6973558b14b46cc`）里 `tailscaled` 路由监视器记下的三条关键记录：

```text
Dec 06 00:33:13 cachyos tailscaled[752]: monitor: RTM_NEWROUTE: src=192.168.31.66/0, dst=192.168.31.0/24, gw=, outif=3, table=254
Dec 06 00:33:15 cachyos tailscaled[752]: monitor: RTM_NEWROUTE: src=, dst=192.168.31.0/24, gw=, outif=4, table=52
Dec 06 00:46:49 cachyos tailscaled[752]: monitor: RTM_DELROUTE: src=, dst=192.168.31.0/24, gw=, outif=4, table=52
```

对照接口索引（`outif=3` 是 `wlan0`，`outif=4` 是 `tailscale0`）和 Linux 路由表编号，真相瞬间清晰：

1. `00:33:13`，Wi-Fi 激活，内核在 Linux **主路由表 `254`** 写入直连局域网路由 `192.168.31.0/24 dev wlan0`；
2. 仅仅两秒后的 `00:33:15`，`tailscale0` 激活。因为此前从官方 Tailscale 换到了多人共享的私人连接池，池子里有不少成员发布了各自的家用局域网子网（小米路由器默认的 `192.168.31.0/24` 撞车概率极高），而本机又开着 `accept-routes`，于是 `tailscaled` 照单全收，在 **Tailscale 专用策略路由表 `52`** 里写入了同名网段 `192.168.31.0/24`（出口 `tailscale0`）；
3. 在 Linux 策略路由规则（`ip rule`）中，Tailscale 表 `52` 的查询优先级高于主路由表 `254`。当两个表里存在相同前缀长度（同为 `/24`）的目的网段时，内核优先命中表 `52`，于是**发往 `192.168.31.230` 的数据包直接被拐进了 `tailscale0` 隧道**——哪怕是 Windows 从局域网主动发来 SSH SYN 或 ping 请求，CachyOS 回包查路由同样会拐进 `tailscale0`，造成彻底的「双向不通」。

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

### 3. 修复验证与影响边界

在宿主机终端关闭接收子网路由后立刻生效：

```bash
# 先确认冲突路由出口（正常应走 wlan0，冲突时会指向 tailscale0）
ip -4 route get 192.168.31.230

# 关闭本机接收尾网其他节点发布的子网路由
sudo tailscale set --accept-routes=false
```

- `00:46:49`：`tailscaled` 收到偏好变更 `RouteAll=false`，同秒删除表 `52` 中经 `tailscale0` 的 `192.168.31.0/24`；
- `00:47:02`（仅 13 秒后）：Windows（`192.168.31.230`）成功通过 `ssh -p 22222 augists@192.168.31.66` 登录；
- `00:48:32`：另一台局域网设备 `192.168.31.17` 也成功登录 SSH。

顺便记一下 `--accept-routes=false` 的影响边界：
- **不影响尾网设备直连本机 Tailscale IP**：12-07 至 12-09 的 `sshd` 日志中，`100.64.0.65` 多次正常登录本机 `100.64.0.69:22222`，尾网点对点访问不受影响；
- **只影响本机访问其他子网路由器发布的远端局域网段**：如果以后这台机器既需要访问池里其他子网路由器发布的网段（比如 `192.168.50.0/24`），又和本地 `192.168.31.0/24` 重叠，则可以保留 `accept-routes=true`，改按 Tailscale 官方文档为本地重叠网段添加一条优先级高于表 `52` 的 Linux `ip rule`。

> 回查历史故障日志的小技巧：用 `journalctl --list-boots` 记下事故启动的完整 `boot ID`（`journalctl -b <boot_id> -u tailscaled`），不要直接依赖 `-b -1`，否则后续一重启偏移量就全乱了。

---

## 三、迁移前基线：用三条路径拆开看（12 月 7 日）

解决了 Tailscale 的局域网路由覆盖后，12 月 7 日开始系统评估本机代理链路。宿主机同时开着透明代理（TUN）和环境变量代理时，直接跑一次普通请求根本分不清问题出在基础链路、TUN 规则还是显式代理端口，因此先固定三条互不混淆的对照路径：

- **默认路由 / TUN**：用 `ip -4 route get` 确认默认公网流量被策略路由送进虚拟网卡（7 日为表 `2020` → `tun0`，8 日为表 `2022` → `singbox_tun`）；HTTP 测试加 `curl --noproxy '*'`，清除显式代理变量但保留系统默认路由。
- **物理口直连对照**：用 `curl --noproxy '*' --interface 'if!wlan0'` 绕过 TUN 经默认网关直出；DNS 对照则用 Linux `SO_BINDTODEVICE` 将单个 UDP 套接字绑定到物理口，在不中断本机代理的前提下拿到纯直连样本。
- **应用显式代理**：用 `curl --proxy http://127.0.0.1:<端口> --noproxy ''` 单独验证应用入口（7 日对比 `20171` 与规则端口 `20172`，8 日测 `10808`）。

同时通过 `--resolve speedtest1.online.sh.cn:8080:222.68.195.2` 固定国内测试节点的 IPv4 与 Host，把 DNS 耗时与 TCP/HTTP 传输剥离开；DNS 基线每目标查 5 个随机新名称（`随机标签.baidu.com` 的 A 记录，收到 `NXDOMAIN` 计成功）避免命中本机正缓存。

12 月 7 日（v2rayA 时代）的代理基线很清晰：

- **显式代理异常**：当前会话默认的 HTTP 代理 `127.0.0.1:20171` 访问国内测试地址**连续 3 次返回 HTTP 503**，而同一套 v2rayA 的规则端口 `127.0.0.1:20172` **连续 3 次返回 HTTP 200**。
- **TUN 与直连差距尚可接受**：固定国内节点直连与 `tun0` 下行分别为 **596.7 / 616.1 Mb/s**，空闲 HTTP 延迟中位数分别是 **21.5 ms** vs **67.7 ms**。
- **DNS 正常**：默认 v2rayA DNS（`127.2.0.17` / `223.5.5.5`）中位数 **58 ms**，直连常用国内 DNS 在 **48–62 ms**，没有明显劣化。

这一轮把问题锁定在了本机代理层，于是 12 月 8 日凌晨我索性把代理从 v2rayA 换成了 **v2rayN（7.25.6）**。

---

## 四、第一颗雷：端口收敛与全容器断网（12 月 8 日上午）

切到 v2rayN 后，检查其 `binConfigs/config.json` 与 `ss -ltn` 确认：旧的 `20170/20171` 端口已经消失，新的唯一代理入口是 `127.0.0.1:10808`（`protocol: mixed`，HTTP 与 SOCKS5 共用同一端口；实测 `-x http://` 和 `-x socks5h://` 访问 `gstatic.com/generate_204` 均返回 204），同时开启了 `sing-box` TUN（`singbox_tun`）。

### 1. 先把写死的旧端口收敛到单一来源

排查本机配置后，真正硬编码了 `20170/20171` 的位置集中在终端函数与启动脚本（`proxy_on.fish`、`config.fish`、`antigravity-app-proxy`、`agy-socks5.sh`、`.zshrc` 等），而 `git`、`npm`、`pip`、`docker` 与各媒体服务本身均未写死旧代理端口。

趁这次迁移将端口治理成三层结构：

1. **单一来源** `~/.config/proxy.env`：
   ```ini
   PROXY_HOST=127.0.0.1
   PROXY_PORT=10808
   # 若将来换回 HTTP/SOCKS 分离端口的代理，再取消注释：
   # PROXY_HTTP_PORT=20171
   # PROXY_SOCKS_PORT=20170
   ```
2. **读取层**：fish 用 `proxy_endpoint.fish` 解析并支持 `http|socks` 取值；bash 脚本统一用 `set -a; . ~/.config/proxy.env; set +a` 加载，并保留各自原有的覆盖变量。
3. **命令层**：提供 `proxy_on`（端口未监听时给警告）、`proxy_off`、`proxy_use 10808`（mixed 单端口）与 `proxy_use 20171 20170`（分离端口）四条命令，以后再换代理只改这一处。

> 写 fish 脚本时顺手踩了两个小坑：`printf ... > $file` 遇到只读文件系统虽返回非零但仍会继续打印成功提示，补了 `or begin ... return 1 end`；`set -l summary` 写在 `if` 块内出了 `end` 作用域即失效，改成在块外提前声明。

### 2. 追查旧容器代理，意外翻出全量容器断网

印象里曾给某个容器做过代理相关配置，逐一核对所有容器的 `Config.Env`、compose 与应用配置后发现并没有 HTTP 代理，真正存在的是 **Immich 里的 v2rayA 时代 DNS 旁路补丁**：

- `~/docker/immich/docker-compose.yml` 为 `immich-server` 和 `immich-machine-learning` 写死了 `dns: 172.18.0.53`；
- 同 compose 里跑着固定 IP `172.18.0.53` 的 `dns-relay` 容器（`immich_dns`），把查询转发到 `223.5.5.5`；
- 宿主机配着 `/usr/local/bin/dns-fix.sh` + `dns-fix.service`，用 nftables 给源地址 `172.18.0.53` 的 53 端口包打 `0x80` 标记，专门用来绕过当年 v2rayA 的 DNS 劫持。

顺手测试容器连通性时，立刻暴露出比清理补丁严重得多的现场：

- **所有容器集体断外网**：`immich_server` 报 `Temporary failure in name resolution`，`radarr`、`qBittorrent` 到 `1.1.1.1:443` 的 TCP 连接全部超时——但容器都能 ping 通各自的网关，呈现「半活」状态。
- **两个隐藏状态同时浮现**：
  1. `v2raya.service` 根本没停！它仍是 `active + enabled`（自 12-06 `22:51` 一直运行），Web UI 还监听在 `*:2017`。
  2. v2rayN 的 `singbox_tun` 固定占用了 **`172.18.0.1/30`**，与 `immich_default` 网桥的网关 **`172.18.0.1/16`** 同 IP 冲突，且 `sing-box` 路由里还专门有一条 `172.18.0.1/32 drop`。

### 3. 计数器 + `tcpdump` 十分钟揪出 `ip_forward=0`

针对容器断网，先试了给容器流量做 SNAT，又试了给 Docker 网段加高优先级 `ip rule ... lookup main` 绕过 TUN，均无效。看 `FORWARD` 链，`DOCKER-FORWARD` 已有 `-i br-xxx -j ACCEPT`，UFW forward 计数为 0，排除了防火墙拦包。

改用「清零计数器 + 跨接口抓包」定位包在哪一层消失：

1. 执行 `iptables -Z` 清零计数器，在容器内发起一次外网请求，发现 `FORWARD` 和 `PREROUTING` **计数纹丝不动**——包还没进入转发链就已经被内核扔掉了。
2. 用 `tcpdump` 抓包：容器的 TCP SYN 出现在 `veth` 和网桥 `br-bbb0e1416d15` 上，但 **物理口和 `singbox_tun` 上都完全没有**。
3. 直接查内核转发开关：
   ```bash
   sysctl net.ipv4.ip_forward
   # 输出：net.ipv4.ip_forward = 0
   ```
   执行 `sudo sysctl -w net.ipv4.ip_forward=1` 后，`radarr` 立刻返回 301/200，`immich_server` 也能正常解析 `github.com`，全部容器瞬间恢复联网。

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

回头复盘，最合理的根因链条是：`v2raya.service` 一直没真正停掉，在停止透明代理逻辑时把运行期的 `net.ipv4.ip_forward` 改回了 `0`（`/etc/sysctl.d/99-nas-forward.conf` 虽然写着 `1`，但只在开机生效，运行期被覆盖）。因为容器 ping 网关属于宿主机本地投递、Docker 内置 DNS 也在宿主机侧响应，不走 IP 转发，所以才会表现为「能 ping 网关、却彻底上不了外网」。

### 4. 清理旧服务并重规划 Docker 网段

定位清楚后，一次性清掉旧代理时代的历史包袱：

```bash
sudo systemctl disable --now v2raya dns-fix
sudo nft delete table inet dns-fix
sudo rm /etc/systemd/system/dns-fix.service
sudo sysctl -w net.ipv4.ip_forward=1
```

同时重划三套 Docker 网段，刻意避开 `172.17.0.0/16`（Docker 默认 bridge）、`172.18.0.0/16`（常见 TUN 默认）、`198.18.0.0/15`（FakeIP）与 `100.64.0.0/10`（Tailscale），统一落到 `10.200.0.0/16`，由单一规划文件 `~/.config/nas/networks.env` 管理：

| 服务栈 | 新网段 | 额外清理 |
| --- | --- | --- |
| `immich` | `10.200.1.0/24` | 移除 `dns: 172.18.0.53` 覆盖与 `dns-relay`（`immich_dns`）服务，保留 `HF_ENDPOINT` |
| `nas-media` | `10.200.2.0/24` | `nas-media.service` 接入 `--env-file ~/.config/nas/networks.env` |
| `nas-monitoring` | `10.200.3.0/24` | `monitoring-up.sh` 接入同一 env 文件；compose 中写 `${XXX_SUBNET:-10.200.x.0/24}` 兜底 |

重建与次日收尾时还处理了三个细节：
- 旧 `immich_dns` 成为 orphan 容器卡住旧网络删除，`docker rm -f immich_dns` 后再 `down --remove-orphans && up -d` 才干净；
- `nas-monitoring` 换网段后 `scrutiny-proxy` 遇到「挂载网络但 EndpointID 为空」的竞态，nginx 报 `host not found in upstream "scrutiny"`，整套 `down` 再 `up` 恢复；
- 12 月 9 日 `14:49` 删除了废弃的 `dns-relay.py` 与临时备份目录，并将 sudo 写入导致属主变成 `nobody:nobody` 的 `networks.env` 和 `docker-compose.yml` 改回 `augists:augists`。

验证后三套网段全部生效，`immich` / `radarr` / `qBittorrent` / `uptime-kuma` 均能经 v2rayN TUN 正常联网，`v2raya` 彻底 `disabled/inactive`，`*:2017` 不再监听。

---

## 五、第二颗雷：`curl` 全通，为什么偏偏 Codex 连不上？（12 月 8 日晚）

12 月 8 日 `23:02` 重启 v2rayN 核心后，`23:08` 打开 Codex 却完全连不上。最反直觉的是，从常规代理排查视角看，所有检查全都是绿灯：

1. **当前 Shell 与前台 `codex` 进程的环境变量完全正确**：`http_proxy`、`https_proxy`、`all_proxy`（及大写版本）均指向 `127.0.0.1:10808`。
2. **`~/.codex/config.toml` 无任何硬编码代理地址**。
3. **`curl` 三路对照测试全部畅通**：

| 测试路径 | 目标地址 | 实测返回 | 结论 |
| --- | --- | --- | --- |
| HTTP 代理（`-x http://127.0.0.1:10808`） | `https://api.openai.com/v1/models` | `200 Connection established` → `HTTP/2 401`（`cf-ray: ...-EWR`） | 畅通（401 仅因未带 Key） |
| SOCKS5 代理（`-x socks5h://127.0.0.1:10808`） | `https://api.openai.com/v1/models` | `HTTP/2 401`（`cf-ray: ...-EWR`） | 畅通，证实 `10808` 为 mixed 端口 |
| HTTP 代理（`-x http://127.0.0.1:10808`） | `https://chatgpt.com/backend-api/codex/responses` | `200 Connection established` → `HTTP/2 405`（`allow: POST`） | 畅通（405 仅因 HEAD 请求） |
| 绕过代理变量走 TUN（`--noproxy '*'`） | `https://chatgpt.com/backend-api/codex/responses` | `HTTP/2 405`（`cf-ray: ...-EWR`） | `sing-box` TUN 本身也畅通 |

### 1. 从「立即建连失败」追出后台常驻 daemon

既然同样的代理和目标域名 `curl` 怎么走都通，问题必然在 Codex 进程自身。查询 `~/.codex/logs_2.sqlite`（正文列名为 `feedback_log_body`，本机 `sqlite3` CLI 默认会截断长字段，改用 Python 只读 URI 读出完整日志），立刻看到两条决定性线索：

- **毫秒级建连失败，而非超时**：
  ```text
  codex_http_client::client: Request failed method=POST url=https://chatgpt.com/backend-api/codex/analytics-events/events is_timeout=false is_connect=true
  codex_api::endpoint::responses_websocket: failed to connect to Responses WebSocket stage=Unknown
  rmcp::transport::worker: http/request failed: error sending request for url (https://chatgpt.com/backend-api/ps/mcp)
  ```
  `is_timeout=false` + `is_connect=true` 是典型的 **Connection Refused**，意味着它大概率在连一个本机已经没有监听的端口。
- **日志里出现 `codex_app_server::outgoing_message`**：真正发外网请求的并不是刚打开的前台 CLI，而是后台的 `codex app-server`。

跑一次 `ps -ef`，进程启动时间立刻露馅：

| PID | PPID | 启动时间 | 进程 |
| ---: | ---: | --- | --- |
| `10129` | `827` | **12 月 6 日** | `codex app-server --listen unix:// ... --managed-daemon` |
| `10217` | `827` | **12 月 6 日** | `codex app-server daemon pid-update-loop` |
| `486917` | `827` | 12 月 8 日 `01:53` | `/usr/lib/v2rayN/v2rayN` |
| `894473` | `486917` | 12 月 8 日 `23:02` | `xray run -c config.json` |
| `898538` | `898467` | 12 月 8 日 `23:08` | 前台 `codex` CLI/TUI（`pts/5`） |

直接对比两个进程的 `/proc/<pid>/environ`：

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

再对照 `~/.codex/app-server-daemon/daemon.stderr.log`，故障拐点精确到秒：

- `2026-12-07T17:28:49Z`（北京时间 **12-08 `01:28:49`**）之前：只有偶发 `request timed out`；
- `2026-12-07T17:35:40Z`（北京时间 **12-08 `01:35:40`**）起：变为每约 4.5 分钟一次、持续整天的 `failed to refresh available models: Connection failed: error sending request`——正好对应凌晨停用 v2rayA 端口的时间。

### 2. 核验 `systemd --user` 并平滑重启

PID `10129` 的父进程 `827` 是 `systemd --user`。执行 `systemctl --user show-environment | grep -i proxy` 确认返回为空，说明 user systemd 里没有残留旧代理变量，旧端口仅仅是 12 月 6 日首次拉起 daemon 时的终端环境快照。

随后在已加载 `127.0.0.1:10808` 变量的终端中执行：

```bash
codex app-server daemon restart
```

重启并重开会话后，约 4 分钟后的 `23:15`，Codex 恢复联网，马上接上了迁移后的代理复测。

---

## 六、迁移后复测：503 消失，但 TUN 拖垮国内 DNS 与吞吐（12 月 8 日晚）

Codex 恢复后，在 **12 月 8 日 `23:15`–`23:22`** 按 7 日完全一致的三路径口径做了复测。结果说明「能连上」不代表代理分流已经健康：

### 1. 显式代理恢复，但 TUN 出现「0.18 ms 假延迟」

- **应用显式代理端口**：新端口 `127.0.0.1:10808` 访问原国内测试地址 **3/3 返回 HTTP 200**（首字节 `1.009 / 1.534 / 1.529 s`），旧端口 `20171` 的 503 彻底消失；访问测速网 HTTPS 也返回 200（首字节 `3.304 s`）。
- **TUN 的 ICMP 假象**：8 日默认经 `singbox_tun` ping `223.5.5.5` 和 `1.1.1.1` 时，30 包全通且平均延迟只有 **0.188 / 0.178 ms**（而同机物理口直连阿里是 **22.467 ms**）。这显然不是公网往返时延，而是 `sing-box` TUN 本地代答 ICMP 的行为，不能拿它评估代理链路延迟。

### 2. DNS 从 58 ms 退化到 606–744 ms

先看常规 5 次随机新域名查询的 before / after 对比（单位：ms）：

| 查询目标 | 12 月 7 日（v2rayA）中位数 | 12 月 8 日（v2rayN）中位数 | 8 日五次样本 |
| --- | ---: | ---: | --- |
| 系统默认 | **58** | **606** | 606、601、531、657、702 |
| 家庭路由器 | **48** | **623** | 601、703、623、601、983 |
| 阿里 `223.5.5.5` | **59** | **645** | 645、1521、1011、601、642 |
| 腾讯 `119.29.29.29` | **62** | **604** | 692、545、616、604、591 |
| `114.114.114.114` | **51** | **650** | 704、650、602、1101、595 |

注意 8 日即使显式跑 `dig @223.5.5.5`，由于 `systemd-resolved` 将 TUN DNS `172.18.0.2` 配成 `~.` 且默认公网路由进了 `singbox_tun`，指定国内 DNS IP 的查询依然被拖进了 TUN。

补做一组用 `SO_BINDTODEVICE` 将 UDP 套接字直接绑定到物理口的对照（单位：ms，每组 5 次中位数）：

| 12 月 8 日补测路径 | 随机新名称 | 常用国内域名 |
| --- | ---: | ---: |
| 系统解析器 `127.0.0.53` | 564.8 | 744.2 |
| sing-box DNS `172.18.0.2` | 922.1 | 744.0 |
| 阿里 DNS，默认路由（进 TUN） | 858.4 | 744.1 |
| **阿里 DNS，绑定物理口直连** | **45.1** | **23.4** |
| **腾讯 DNS，绑定物理口直连** | **82.2** | **42.5** |
| **114 DNS，绑定物理口直连** | **47.1** | **14.9** |
| **路由器 DNS，绑定物理口直连** | **231.0** | **13.5** |

结论非常干脆：**同一个阿里 `223.5.5.5`，走默认路径是 744–858 ms，绕过 TUN 直连立刻回到 23–45 ms**。只在系统层面换 DNS 服务器地址毫无意义，只要 TUN 继续接管国内 DNS 流量，解析就会卡在接近 1 秒的量级。

### 3. 国内节点直连 vs TUN 吞吐退化

固定节点 `speedtest1.online.sh.cn:8080`（`222.68.195.2`）同日内「直连 vs TUN」的对照（7 日与 8 日的直连绝对值测量时段不同，重点看同日内 TUN 相对直连的落差）：

| 指标 | 7 日直连 | 7 日 TUN（v2rayA） | 8 日直连 | 8 日 TUN（v2rayN） |
| --- | ---: | ---: | ---: | ---: |
| 下行（Mb/s） | 596.66 | 616.09 | 350.06 | **64.35** |
| 空闲 HTTP 中位数（ms） | 21.5 | 67.7 | 22.0 | **1773.2** |
| 空闲 HTTP 成功 / 尝试 | 17/17 | 14/14 | 17/17 | **2/4** |
| 下载中 HTTP 中位数（ms） | 24.2 | 74.4 | 32.2 | **999.6** |
| 下载中 HTTP 成功 / 尝试 | 19/21 | 13/15 | 21/22 | **5/8** |

7 日时 `tun0` 的国内下行与直连基本持平、空闲 HTTP 稳定 14/14；切换到 v2rayN 后，同机同时段下直连空闲 HTTP 仍是 **22.0 ms（17/17）**，而走 `singbox_tun` 下行跌到直连的不到五分之一（**64.35 Mb/s**），空闲 HTTP 飙至 **1773.2 ms** 且一半失败。这说明当前 v2rayN 的默认 TUN 路由没有把国内流量与国内 DNS 干净地分流直连。

### 4. 下一步分流优化方向

核实了 v2rayN 7.25.6 的文档：「路由设置」支持按域名、IP 或进程匹配出站（首条命中生效），「策略组」负责代理出站的节点选择。后续计划先备份当前配置，在**保持海外与 Antigravity 现有出口不变**的前提下，仅对国内域名/IP 和国内 DNS 做直连分流 A/B 对照，再按原口径复测验证。

---

## 七、复盘：多虚拟网卡 Linux 宿主机的排障总清单

把这四天真正起决定性作用的经验压成六条清单，以后在 Tailscale + 透明代理 + Docker 共存的机器上排障可以直接逐项核对：

1. **局域网突然失联，先跑 `ip -4 route get <局域网IP>` 查策略路由抢占**
   - 别急着怪防火墙或反复重启代理。尤其是接入多人共享的私人 Tailscale / Headscale 连接池时，池内成员发布 `192.168.1.0/24`、`192.168.31.0/24` 这类高频家用网段非常常见；只要本机开着 `--accept-routes=true`，表 `52` 就会优先于主表 `254` 把回包拽进 `tailscale0`。默认建议关闭 `accept-routes`，确有需求时再为本地网段加更高优先级 `ip rule`。

2. **先把「TUN / 物理口直连 / 显式代理」三条路径拆开测**
   - 用 `curl --noproxy '*'` 测默认路由/TUN，用 `--interface 'if!<网卡>'` 与 `SO_BINDTODEVICE` 测纯直连，用 `--proxy` 测显式代理端口。
   - 遇到 TUN 下 `ping` 变成 `0.18 ms`，记住那是本地虚拟网卡代答 ICMP，不是真实公网延迟。

3. **切换代理软件后的「四件套」核查**
   - **确认旧服务彻底停用**：别只看旧端口消失，跑 `systemctl is-active` / `is-enabled` 确认旧守护进程不在后台改写 sysctl 或防火墙；
   - **确认内核转发未归零**：容器「能 ping 网关、上不了外网」时，第一时间查 `sysctl net.ipv4.ip_forward`；
   - **排查 TUN 与 Docker 网段 IP 冲突**：自定义 Docker 网段避开 `172.17/16`（默认 bridge）、`172.18/16`（常见 TUN 默认）、`198.18/15`（FakeIP）、`100.64/10`（Tailscale），本次统一落在 `10.200.0.0/16`；
   - **清掉旧代理时代的旁路补丁**：像为绕过旧 DNS 劫持写的 nftables mark 和自建 `dns-relay`，换代理后留着只会制造冲突。

4. **容器/转发包神秘消失时的最快定位法**
   - 与其通读几百条 iptables/nftables 规则，不如 `iptables -Z` 清零计数器 + 发一次单包测试看哪条链计数不动，再配合 `tcpdump` 对比 `veth`、`br-xxx` 与物理口/TUN 口，很快就能判断包死在路由前还是转发后。

5. **「终端 `env` 对了、`curl` 全通，但某工具依然连不上」时查后台常驻进程**
   - 现代 CLI、IDE Server、AI Agent 普遍采用 C/S 后台常驻守护进程架构（例如 Codex 的 `app-server --managed-daemon`）。日志一旦出现 **`is_timeout=false` + `is_connect=true`**，直接 `ps -ef` 找常驻进程并查 `tr '\0' '\n' < /proc/<pid>/environ | grep -i proxy`。
   - 重启前顺手查 `systemctl --user show-environment | grep -i proxy`，避免旧环境变量藏在 user systemd 里死灰复燃。

6. **把易变参数收敛到单一文件，并警惕沙箱排查假象**
   - 代理端口收敛到 `~/.config/proxy.env`，容器网段收敛到 `~/.config/nas/networks.env`，让 fish、bash、systemd、compose 读同一份 `KEY=VALUE` 来源。
   - 用带沙箱的 AI Agent 协助排查宿主机网络时，留意沙箱默认隔离网络命名空间、Netlink、D-Bus 与 ICMP——沙箱内 `ss` 为空、`ip` 报 `Operation not permitted` 或 `curl` 0 ms 报错是隔离假象，必须借助宿主机日志或切回宿主机命名空间做真实探测。

---

## 参考资料

- [Tailscale 官方文档 · 重叠子网下的局域网流量优先级](https://tailscale.com/docs/reference/troubleshooting/network-configuration/lan-traffic-overlapping-subnets)
- [Tailscale 官方文档 · 无法访问本地网络](https://tailscale.com/docs/reference/troubleshooting/connectivity/connect-lan-failure)
- [Tailscale 官方文档 · Tailscale 安装的 IP 路由](https://tailscale.com/docs/reference/troubleshooting/network-configuration/tailscale-ip-routes)
- [Tailscale 官方文档 · CLI 的 `set` 参数](https://tailscale.com/docs/reference/tailscale-cli#set)
- [Tailscale 官方文档 · 子网路由器](https://tailscale.com/docs/features/subnet-routers)
- [v2rayN 官方界面与路由/策略组说明](https://github.com/2dust/v2rayN/wiki/Description-of-some-ui)
- [v2rayN TUN 模式设置与 ICMP 选项](https://github.com/2dust/v2rayN/wiki/Description-of-some-ui#tun-模式设置)
