# Garmin Connect → Google Drive → ChatGPT

## 中文简介

手表同步到 Garmin Connect 国际区后，Google Apps Script 每 15 分钟通过佳明官方 Personal API 检查训练变化，早晚刷新健康指标，并把最近 30 天的摘要写入 Google Drive 中的同一份私有 TXT。打开手机 ChatGPT，选择 Google Drive，就能问「我上次跑了多远？最近一周的睡眠和夜间 HRV 有什么变化？」

同步在 Google 云端运行，电脑关机后也能继续。同步过程无需 OpenAI API，也不消耗 GPT Token。向 ChatGPT 提问时适用你的账号额度和应用权限。

## English overview

Once your watch syncs with Garmin Connect (Global), Google Apps Script checks Garmin’s official Personal API for activity changes every 15 minutes and refreshes wellness data twice a day. It keeps a rolling 30-day summary in a single private text file on Google Drive. Select Google Drive in ChatGPT on your phone and ask, “How far did I run last time? How have my sleep and overnight HRV changed this week?”

The sync runs in Google’s cloud even when your computer is off. It requires no OpenAI API key and uses no GPT tokens. Your usual ChatGPT usage limits and app permissions apply when you ask questions.

[复制给 Codex 配置](./CODEX.md) · [从零复盘与小红书图文稿](./XIAOHONGSHU.md) · [脚本源码](./apps-script/Code.gs) · [权限清单](./apps-script/appsscript.json)

## 手机实测 · Mobile preview

| 同步时间与数据范围 · Sync status & coverage | 心率、HRV 与睡眠 · Heart rate, HRV & sleep |
| :---: | :---: |
| [<img src="./screenshots/sync.jpg" width="320" alt="手机 ChatGPT 从 Google Drive 读取摘要，显示同步时间和数据覆盖范围">](./screenshots/sync.jpg) | [<img src="./screenshots/wellness.jpg" width="320" alt="ChatGPT shows heart rate, overnight HRV, sleep stages, stress and Body Battery">](./screenshots/wellness.jpg) |

## 同步流程 · How it works

```text
佳明手表 → Garmin Connect 国际区 → Garmin Personal API
                                           ↓
                                Google Apps Script
                                           ↓
                            GarminGlobal-Training.txt
                                           ↓
                           手机 ChatGPT 通过 Drive 读取
```

- 每 15 分钟检查一次。新活动、导出字段变化或日期窗口滚动时更新。北京时间 08:00 和 20:00 之后首次成功检查也会刷新健康信息。无变化时跳过写入，文件里的同步时间可能早于最近检查时间。
- 日期按北京时间确定，活动保留当地开始时间，健康记录使用佳明日历日期。单位写在列名里。`—` 表示未获取到，0 表示实际返回零。
- 只写一份私有纯文本。首次建档后绑定文件 ID，后续原位更新，不设公开分享链接。文件包含活动 ID，仍属私人数据。
- 这是轮询，实际延迟取决于手表上传、佳明入库、Google 调度和 Drive 读取。没有实时推送、自动 AI 点评、Siri 指令或聊天内强制刷新的功能。

| 数据 | 有返回值时可读的项目 |
| --- | --- |
| 训练 | 当地时间、类型、距离、API 时长、总经过和移动时长、心率、爬升、消耗、训练效果与负荷 |
| 跑步 | 步频、步幅、功率、触地时间、垂直振幅、垂直比、VO₂max、心率区间时长 |
| 日常 | 步数、静息与最高最低心率、压力、身体电量变化与高低值 |
| 恢复 | 睡眠时长、评分、睡眠阶段、夜间与周均 HRV 等 |

API 时长、总经过和移动时间分别保留，不用其中一个补另一个。只导出摘要字段，排除活动标题、GPS、账户资料和原始响应。模板不下载 FIT，不导出逐秒轨迹，也不保证能取得乳酸阈值、训练准备度或比赛预测。[佳明说明](https://developer.garmin.com/gc-developer-program/personal/personal-faq/)提到，设备和接口可提供的字段可能与 App 不同。

## 准备工作

1. 用 [Garmin Connect 国际区](https://connect.garmin.com/)确认目标账号已经能看到自己的运动。刚切换地区时，先核对同一条活动。只看手表记录或语言设置不足以确认数据已进入该账号。
2. 准备能使用 [Apps Script](https://script.google.com/home) 和 Drive 的个人 Google 账号。先确认 ChatGPT 的「设置 → 应用」里能找到并连接 [Google Drive](https://help.openai.com/en/articles/10929079-google-drive-app-and-setup-in-chatgpt)。使用同一个 Google 账号。若应用不可用，仍可从 Drive 手动下载 TXT 再上传到对话。
3. 在 [佳明官方密钥页](https://connect.garmin.com/app/settings/personalApiToken)检查是否有可用的 Personal API Key，按需自行创建并妥善保存。[官方入门](https://developer.garmin.com/gc-developer-program/personal/personal-api/)和 [FAQ](https://developer.garmin.com/gc-developer-program/personal/personal-faq/)说明了期限、撤销和限流。请勿把密钥交给作者、Codex 或任何聊天窗口。
4. 仅处理本人的数据，个人非商业使用。请先阅读 Garmin 条款、Google 和 ChatGPT 的数据处理设置，确认自己愿意让对应服务处理这些数据。脚本运行受 [Google 配额](https://developers.google.com/apps-script/guides/services/quotas)与佳明限流约束。本项目无需开通付费 API。

**已有自动同步或同名文件？** 先核对原有流程。公开模板面向全新安装，不会接管旧文件。不要为了绕过检查删除或公开现有数据。

## 安装

也可以直接把 [CODEX.md](./CODEX.md) 的指令交给能访问本仓库的 Codex。手动配置按下面顺序操作。

### 1. 建立自己的私有项目

在 [Apps Script](https://script.google.com/home) 新建独立项目，命名为「Garmin Global 私有同步」。确认项目在自己的云盘中，只有本人可访问。将 [Code.gs](./apps-script/Code.gs) 全文替换默认代码。打开「项目设置」，勾选显示 `appsscript.json` 清单文件，返回编辑器，用 [appsscript.json](./apps-script/appsscript.json) 替换默认清单，保存。服务栏应出现 Drive v3。使用默认 Google Cloud 项目即可。

**先了解权限，再授权。** 清单申请整个 Drive 的读写权限、访问外部服务、管理本项目触发器。模板只检查项目、查找同名文件、创建并更新绑定的摘要，外部请求只发往佳明国际区。Google 的 Drive 授权范围大于实际用途。自行审查源码、开发者身份和授权范围，任何一项不符都应停止。无需发布为网站或开放匿名访问。

### 2. 初始化并探测

在编辑器顶部选择函数，点「运行」。每步看「执行日志」，成功后再继续。

| 顺序 | 函数 | 应看到的结果 |
| --- | --- | --- |
| 1 | `createTarget` | 首次由本人完成 Google 授权。`PRIVATE_TARGET_OK` 表示已创建并绑定仅自己可见的 `GarminGlobal-Training.txt`，初始正文只有 `GARMIN_SYNC_PENDING` |
| 2 | `probeCloud` | `PRIVATE_DRIVE_OK GARMIN_REACHABLE`。这里的 400 或 401 来自特意不带密钥的探测，只证明接口可达 |

### 3. 由本人输入密钥

在「项目设置 → 脚本属性」新增属性，名称填 `GARMIN_KEY`，值由本人粘贴原始 Key，不加引号或前缀。保存后切回编辑器，立即运行下一步。**不要截图、录屏或让助手读取属性页面。**

[脚本属性](https://developers.google.com/apps-script/guides/properties)对项目用户共享。导入函数会将密钥转到当前运行者的用户属性，删除临时脚本属性。用户属性不是专用密钥保险库，项目编辑者可以改代码间接读取密钥。始终保持项目私有。若导入中断，检查并清除遗留的临时属性。

### 4. 验证后开启定时同步

| 顺序 | 函数 | 成功条件 |
| --- | --- | --- |
| 3 | `importKeyAndPreview` | `READ_ONLY`。使用真实凭据取数，内存生成摘要，尚未写入训练内容 |
| 4 | `controlledWrite` | 30 分钟内运行，活动未变时返回 `VERIFIED`。写后对照 Drive 的 SHA-256 |
| 5 | 人工核对 | 在 Drive 确认文件仅本人可见。对照佳明同一条活动，检查日期、类型、距离、时间口径和平均心率 |
| 6 | `startCloud` | `ACTIVE_15_MIN`。触发器页应只有一个 `cloudTick`，核对其设置为「时间驱动 → 分钟定时器 → 每 15 分钟」 |
| 7 | `cloudTick` | 无变化时返回 `NO_CHANGE`，有变化或到刷新时段时返回 `VERIFIED` |

在「脚本执行」页等到一条类型为「时间驱动」的 `cloudTick` 完成。「编辑器」只代表手动运行。实际调度时间可浮动，参见 [定时触发器说明](https://developers.google.com/apps-script/guides/triggers/installable)。

## 手机上的第一句话

在 ChatGPT 里选 Google Drive，发给它下面这段话。

> 读取我的 Google Drive 中的 GarminGlobal-Training.txt。先告诉我文件内的同步时间，再给出最近一次活动的当地日期、类型、距离、API 时长、总经过时间、移动时间和平均心率。距离换算成公里，时间换成时分秒。缺失项请注明。找不到文件时请明确说没读到，不要用聊天记忆补全。

电脑关机后正常保存一次新运动。记下 Garmin Connect 显示新记录的时间，再看 Drive 修改时间，最后核对手机回答。三者分开记录，可以定位上传、轮询和读取的延迟。需要立即检查时，登录自己的脚本编辑器运行 `cloudTick`。这会按原规则检查，未发现变化就不会重写。

## 维护和排错

| 看到的提示 | 怎么处理 |
| --- | --- |
| `NAME_EXISTS` / `NO_TARGET` | 存在同名文件或尚未绑定。先确认是否已有项目。新装应由 `createTarget` 建档，勿删除旧档 |
| `NOT_OWNER_ONLY` / `DRIVE_TARGET` | 核对项目和文件是否仅本人可见、名称与类型正确且未进回收站。不要开放共享来解决权限错误 |
| `NO_KEY` / `GARMIN_401` / `GARMIN_403` | 检查国际区密钥、期限、授权。若已运行，先执行 `stopCloud`，再由本人按步骤 3～7 更新。请勿向他人提供 Key |
| `NO_DATA` / `HEALTH_EMPTY` / `ACTIVITIES_EMPTY` | 核对国际区最近 30 天记录，等待设备同步。整体空数据保护不代表各项指标一定完整 |
| `GARMIN_429` / `COOLDOWN` | 已限流，留出冷却时间，避免连续手工重试 |
| `PREVIEW_REQUIRED` / `PREVIEW_PENDING` | 重新预览并在 30 分钟内完成首次写入。已导入的密钥通常无需再次输入 |
| `EXTERNAL_CHANGE` / `CONFLICT` / `SHA_MISMATCH` | 停止触发器，核查文件版本、其他写入者和原始内容。不要直接改校验值或盲目重试 |
| `SERVICE_ERROR` | 检查授权、Drive v3、执行记录和配额。报错时只分享经过脱敏的错误码 |

错误码统一带 `SYNC_` 前缀。脚本用锁防止本项目并发写入，并在写入前再次核对版本。写入超时后先读取并比较校验值，确认旧版本未变化才会重试一次。无法核实时停止。请勿让其他程序同时写该文件。写后校验失败不等于云端已自动回滚。

**暂停**　运行 `stopCloud`，检查触发器已移除。文件和密钥保留，便于恢复。恢复时运行 `startCloud`。永久停用时再由本人决定是否撤销佳明 Key、Google 授权及清理项目和数据。撤销原密钥会影响所有复用该密钥的程序。

## 开发与验证

- 公开模板采用自写 Apps Script，无需 Python、Cloudflare、MCP 服务器或任何第三方登录库。离线测试可选用 Node.js 18+ 执行 `node tests/smoke.cjs`，只使用模拟数据。
- 自用原型已完成国际区取数、原位写入、校验和定时执行。上方截图展示了手机 ChatGPT 从 Drive 读到的同步时间与健康指标。电脑关机后新增运动的端到端延迟仍待实测。
- 自用原型保留了从 Windows 迁移的部分 FIT 快照。公开模板从新建私有摘要开始，已通过离线测试，尚未在第二个真实账号上复测。
- 提交问题时请隐去个人健康数据、密钥、属性值和私人链接。

## 用过哪些 GitHub 项目

| 仓库 | 在这次工作中的用途 |
| --- | --- |
| [garmin/connect-personal-api-python](https://github.com/garmin/connect-personal-api-python) | 佳明官方示例，参考密钥换令牌、请求和字段。云端用 Apps Script 实现 |
| [garmin/fit-python-sdk](https://github.com/garmin/fit-python-sdk) | Windows 归档实际使用的官方 FIT 解码库，未打入本模板 |
| [adamginzberg/garmin-mcp](https://github.com/adamginzberg/garmin-mcp) | 研究 fit.py 解析和降采样思路，未运行其 MCP 服务 |
| [williamslay/Garmin-China-Data-GPT-Sync](https://github.com/williamslay/Garmin-China-Data-GPT-Sync) | 早期中国区方案与 Worker 源码核查，最终未部署 |
| [BorisBW/garmin-mcp-cn](https://github.com/BorisBW/garmin-mcp-cn) | 调研中国区登录与工具兼容性，未接入 |
| [BorisBW/claude-fitness-cn](https://github.com/BorisBW/claude-fitness-cn) | 参考跑步复盘的使用场景，未安装 |
| [cyberjunky/python-garminconnect](https://github.com/cyberjunky/python-garminconnect) | 调研额外指标的可行性，没有切换到非官方认证 |

以上项目各自遵循原仓库许可。本仓库是独立的个人实践，与 Garmin、Google、OpenAI 无官方隶属关系。
