# Garmin Connect → Google Drive → ChatGPT

> **Least-privilege fork:** the Apps Script requests [Google Drive `drive.file`](https://developers.google.com/workspace/drive/api/guides/api-specific-auth), not full Drive access. It creates and updates one app-authorized, private text file. See the security and migration notes below. This fork has offline mock-test coverage; live Google/Garmin authorization and scheduled execution still need verification.

## 中文简介

手表同步到 Garmin Connect 中国区或国际区后，Google Apps Script 每 15 分钟通过佳明官方 Personal API 检查训练变化，早晚刷新健康指标，并把最近 30 天的摘要写入 Google Drive 中的同一份私有 TXT。打开手机 ChatGPT，选择 Google Drive，就能问「我上次跑了多远？最近一周的睡眠和夜间 HRV 有什么变化？」

同步在 Google 云端运行，电脑关机后也能继续。同步过程无需 OpenAI API，也不消耗 GPT Token。向 ChatGPT 提问时适用你的账号额度和应用权限。

## English overview

Once your watch syncs with Garmin Connect (China or Global), Google Apps Script checks Garmin’s official Personal API for activity changes every 15 minutes and refreshes wellness data twice a day. It keeps a rolling 30-day summary in a single private text file on Google Drive. Select Google Drive in ChatGPT on your phone and ask, “How far did I run last time? How have my sleep and overnight HRV changed this week?”

The sync runs in Google’s cloud even when your computer is off. It requires no OpenAI API key and uses no GPT tokens. Your usual ChatGPT usage limits and app permissions apply when you ask questions.

Use **one private project per region**. Run `createChinaTarget` for China or `createGlobalTarget` for Global. Check the region code in `probeCloud` before entering a key. The upstream China workflow was tested with real accounts; the file-scoped fork has not yet been tested against live Google or Garmin services.

[复制给 Codex 配置](./CODEX.md) · [从零复盘与小红书图文稿](./XIAOHONGSHU.md) · [脚本源码](./apps-script/Code.gs) · [权限清单](./apps-script/appsscript.json)

## 配置前先选区

| 项目 | 中国区 CN | 国际区 GLOBAL |
| --- | --- | --- |
| 先核对近期运动 | [中国区 Connect](https://connect.garmin.cn/) | [国际区 Connect](https://connect.garmin.com/) |
| 密钥入口 | [中国区 Personal API Key](https://connect.garmin.cn/app/settings/personalApiToken) | [国际区 Personal API Key](https://connect.garmin.com/app/settings/personalApiToken) |
| 私有项目建议名称 | Garmin 中国区私有同步 | Garmin Global 私有同步 |
| 首次运行的函数 | `createChinaTarget` | `createGlobalTarget` |
| 脚本临时属性名 | `GARMIN_CN_KEY` | `GARMIN_KEY` |
| 私有摘要 | `GarminCN-Training.txt` | `GarminGlobal-Training.txt` |
| API 主机 | `personal.connectapi.garmin.cn` | `personal.connectapi.garmin.com` |

**只需要一列，就只配置一列。** 地区以能看到目标运动的账号和密钥签发站点为准。手机语言、居住地、邮箱后缀都不足以判定。项目建档后绑定地区，后续不会自动改用另一站点。脚本无法从密钥文字判断签发地，务必先核实来源。

**已有国际区同步，想再加中国区？** 保留原项目，另建私有项目运行 `createChinaTarget`。两个项目互不写入对方的文件。`createTarget` 仍是国际区入口。此分支要求新建独立项目和新摘要，不接管旧版文件或用户属性。不要把两组密钥放在同一项目里。

**上游中国区验证范围（非本分支实测）**　已核对[中国区参考源码](https://github.com/williamslay/Garmin-China-Data-GPT-Sync)的请求路径，并在真实中国区账号上验证了活动和健康取数、私有文件原位更新、SHA-256 校验、Drive 读回、无变化跳过写入及 Google 时间驱动执行。部分睡眠记录的日期无法确认，已逐条跳过并注明。中国区手机端逐项对照仍待验收。中国区数据将经 Google 处理并保存到 Drive，选择 ChatGPT 读取时也会提供给该服务。请先确认同意这种处理方式，且能使用相关服务。

## 国际区手机示例 · Global mobile preview

| 同步时间与数据范围 · Sync status & coverage | 心率、HRV 与睡眠 · Heart rate, HRV & sleep |
| :---: | :---: |
| [<img src="./screenshots/sync.jpg" width="320" alt="手机 ChatGPT 从 Google Drive 读取摘要，显示同步时间和数据覆盖范围">](./screenshots/sync.jpg) | [<img src="./screenshots/wellness.jpg" width="320" alt="ChatGPT shows heart rate, overnight HRV, sleep stages, stress and Body Battery">](./screenshots/wellness.jpg) |

## 同步流程 · How it works

```text
佳明手表 → 对应地区的 Garmin Connect → 同区 Personal API
    ↓
私有 Apps Script → 同一份私有 TXT → 手机 ChatGPT 按需读取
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

1. 在所选地区的 Garmin Connect 确认目标账号已经能看到自己的运动。刚切换地区时，先核对同一条活动。只看手表记录或语言设置不足以确认数据已进入该账号。
2. 准备能使用 [Apps Script](https://script.google.com/home) 和 Drive 的个人 Google 账号。先确认 ChatGPT 的「设置 → 应用」里能找到并连接 [Google Drive](https://help.openai.com/en/articles/10929079-google-drive-app-and-setup-in-chatgpt)。使用同一个 Google 账号。若应用不可用，仍可从 Drive 手动下载 TXT 再上传到对话。
3. 在上表对应地区的密钥页检查是否有可用的 Personal API Key，按需自行创建并妥善保存。[官方入门](https://developer.garmin.com/gc-developer-program/personal/personal-api/)和 [FAQ](https://developer.garmin.com/gc-developer-program/personal/personal-faq/)说明了期限、撤销和限流。请勿把密钥交给作者、Codex 或任何聊天窗口。
4. 仅处理本人的数据，个人非商业使用。请先阅读 Garmin 条款、Google 和 ChatGPT 的数据处理设置，确认自己愿意让对应服务处理这些数据。脚本运行受 [Google 配额](https://developers.google.com/apps-script/guides/services/quotas)与佳明限流约束。本项目无需开通付费 API。

**已有自动同步或同名文件？** 请在 Drive 网页人工检查。同名文件可能不在此应用的授权范围内，脚本无法发现它。此分支仅创建新文件，拒绝接管旧文件（包括旧中国区占位文件）。有冲突先停止，不要删除、公开或覆盖已有数据。

## 安装

也可以直接把 [CODEX.md](./CODEX.md) 的指令交给能访问本仓库的 Codex。手动配置按下面顺序操作。

### 1. 建立自己的私有项目

在 [Apps Script](https://script.google.com/home) 新建独立项目，按上表命名。确认项目在自己的云盘中，只有本人可访问。将 [Code.gs](./apps-script/Code.gs) 全文替换默认代码。打开「项目设置」，勾选显示 `appsscript.json` 清单文件，返回编辑器，用 [appsscript.json](./apps-script/appsscript.json) 替换默认清单，保存。服务栏应出现 Drive v3。使用默认 Google Cloud 项目即可。

**先了解权限，再授权。** 清单使用 `drive.file`（本应用创建或明确授权的文件），而非整个 Drive 的读写权限；另需外部请求与管理本项目触发器。首次创建摘要时写入应用私有项目标识和地区；每次读取或写入检查绑定、所有权、共享状态、类型与校验值。Google OAuth 令牌仅发送给固定 Google Drive API，佳明密钥和令牌仅发送给绑定地区的官方佳明 API。脚本无法使用此范围检查自身项目的共享状态，必须由本人在 Apps Script/Drive 确认项目私有。无需公开部署。

### 2. 初始化并探测

在编辑器顶部选择函数，点「运行」。每步看「执行日志」，成功后再继续。

| 顺序 | 函数 | 应看到的结果 |
| --- | --- | --- |
| 1 | 中国区运行 `createChinaTarget`，国际区运行 `createGlobalTarget` | 首次由本人完成 Google 授权。`PRIVATE_TARGET_OK` 表示已创建并绑定对应的私有文件，初始正文只有 `GARMIN_SYNC_PENDING` |
| 2 | `probeCloud` | `PRIVATE_DRIVE_OK GARMIN_REACHABLE`。这里的 400 或 401 来自特意不带密钥的探测，只证明接口可达。核对日志末尾的地区代码和文件名，不匹配就停下 |

**旧版迁移**　不要将旧版 `targetId` 或属性复制过来。`bindChinaPlaceholder` 已移除。先在旧项目停用定时同步（仅在本人确认后），保留原数据供回退；检查同名文件并处理冲突后，以新的私有 Apps Script 创建新摘要。若过去授权过完整 Drive，请在 Google 帐号的第三方应用访问中撤销旧项目的授权；不要误撤销其他应用。

### 3. 由本人输入密钥

在「项目设置 → 脚本属性」新增属性，中国区名称填 `GARMIN_CN_KEY`，国际区填 `GARMIN_KEY`，值由本人粘贴原始 Key，不加引号或前缀。保存后切回编辑器，立即运行下一步。**不要截图、录屏或让助手读取属性页面。**

[脚本属性](https://developers.google.com/apps-script/guides/properties)对项目用户共享。导入函数会先取走并删除临时脚本属性。首次鉴权成功后，密钥即保存到当前用户属性。若后续数据解析失败，可直接重试预览。已有密钥时，替换用的新密钥仍须通过完整预览才会生效。用户属性不是专用密钥保险库，项目编辑者可以改代码间接读取密钥。始终保持项目私有。若导入中断，检查并清除遗留的临时属性。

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

在 ChatGPT 里选 Google Drive，使用对应地区的文件名。

**中国区**

> 只读 GarminCN-Training.txt，确认首行是 Garmin Connect 中国区。告诉我文件内的同步时间、最近一次训练的日期、类型、距离、API 时长、总经过、移动时间和平均心率。缺失请注明，文件未找到或地区不符时请停止。

**国际区**

> 读取我的 Google Drive 中的 GarminGlobal-Training.txt。先告诉我文件内的同步时间，再给出最近一次活动的当地日期、类型、距离、API 时长、总经过时间、移动时间和平均心率。距离换算成公里，时间换成时分秒。缺失项请注明。找不到文件时请明确说没读到，不要用聊天记忆补全。

电脑关机后正常保存一次新运动。记下 Garmin Connect 显示新记录的时间，再看 Drive 修改时间，最后核对手机回答。三者分开记录，可以定位上传、轮询和读取的延迟。需要立即检查时，登录自己的脚本编辑器运行 `cloudTick`。这会按原规则检查，未发现变化就不会重写。

## 维护和排错

| 看到的提示 | 怎么处理 |
| --- | --- |
| `NAME_EXISTS` / `NO_TARGET` | 应用可见的重名/遗留文件或尚未绑定。另在 Drive 网页人工检查全部同名文件；勿删除旧档。此分支不会接管现有文件 |
| `REGION_LOCKED` / `KEY_REGION` | 地区或临时属性名不匹配。检查探测结果。另一区须用独立项目，清除误放的临时属性并核对密钥来源 |
| `PROBE_403` / `NETWORK` | 检查所选站点和 Google 云端网络。不要改域名试送密钥 |
| `HEALTH_UNAVAILABLE` | 接口缺失或日期不明导致旧指标可能丢失，先保留旧摘要。首次遇到无效日期时会跳过该条并标明缺失，不按数组顺序推算日期 |
| `NOT_OWNER_ONLY` / `DRIVE_TARGET` / `DRIVE_BINDING` / `DRIVE_READ` | 核对新项目和绑定摘要是否仅本人可见、标识和地区一致、授权有效、名称与类型正确且未进回收站。不要扩大授权或共享来解决错误 |
| `NO_KEY` / `GARMIN_401` / `GARMIN_403` | 检查对应地区密钥、期限、授权。若已运行，先执行 `stopCloud`，再由本人按步骤 3～7 更新。请勿向他人提供 Key |
| `NO_DATA` / `HEALTH_EMPTY` / `ACTIVITIES_EMPTY` | 核对对应地区最近 30 天记录，等待设备同步。整体空数据保护不代表各项指标一定完整 |
| `GARMIN_429` / `COOLDOWN` | 已限流，留出冷却时间，避免连续手工重试 |
| `PREVIEW_REQUIRED` / `PREVIEW_PENDING` | 重新预览并在 30 分钟内完成首次写入。已导入的密钥通常无需再次输入 |
| `EXTERNAL_CHANGE` / `CONFLICT` / `SHA_MISMATCH` | 停止触发器，核查文件版本、其他写入者和原始内容。不要直接改校验值或盲目重试 |
| `SERVICE_ERROR` | 检查授权、Drive v3、执行记录和配额。报错时只分享经过脱敏的错误码 |

错误码统一带 `SYNC_` 前缀。脚本用锁防止本项目并发写入，并在写入前再次核对版本。写入超时后先读取并比较校验值，确认旧版本未变化才会重试一次。无法核实时停止。请勿让其他程序同时写该文件。写后校验失败不等于云端已自动回滚。

**暂停**　运行 `stopCloud`，检查触发器已移除。文件和密钥保留，便于恢复。恢复时运行 `startCloud`。永久停用时再由本人决定是否撤销佳明 Key、Google 授权及清理项目和数据。撤销原密钥会影响所有复用该密钥的程序。

## 开发与验证

- 公开模板采用自写 Apps Script，无需 Python、Cloudflare、MCP 服务器或任何第三方登录库。离线测试可选用 Node.js 18+ 执行 `node tests/smoke.cjs`，只使用模拟数据。
- 上游原型曾实测国际区和中国区；本分支的 file-scoped API 仅经过双区离线模拟测试，真实授权、Drive 读写、定时触发器和手机读取需要本人验收。
- 离线测试验证 OAuth scope、应用创建文件绑定、拒绝旧文件、地区隔离、权限检查、校验、重试和限流。
- 提交问题时请隐去个人健康数据、密钥、属性值和私人链接。

## Restricted Drive permissions (English)

The manifest requests **only three scopes**:

- `drive.file` — create and edit files this application created or that the user explicitly opened/authorized for it. The script itself accepts only its newly created, project- and region-marked summary, and never adopts or deletes another file.
- `script.external_request` — contact Garmin's official regional Personal API and Google's fixed Drive media endpoint.
- `script.scriptapp` — create and stop its 15-minute time trigger.

There is no full-Drive read/write scope and no `DriveApp` calls. The file metadata is checked before read/write; the script fails if it is not private, owner-only, app-authorized, correctly bound, or has changed unexpectedly. `drive.file` is a file-level grant, not a one-file-only OAuth scope; do not explicitly authorize other files for this app.

**Fresh setup only.** On your personal account, open Google Drive and check manually for an existing summary or sync. A file-scoped app cannot see arbitrary same-named files. Create a new private standalone Apps Script, paste `apps-script/Code.gs` and the manifest, enable advanced Drive v3, and manually verify the project's sharing is Restricted/owner-only. Do not share the project: an editor can modify code to access the saved Garmin key. No web deployment is needed. The original broad-scope project (if installed previously) should be stopped and its Google consent revoked separately, with your approval; preserve historical files. This fork cannot bind old placeholders.

Run `createGlobalTarget` (or `createChinaTarget` for CN), then `probeCloud`. Review the Google consent screen; stop if it requests full Drive access. Enter the region-specific Garmin Personal API key yourself as the temporary script property listed above; never put it in GitHub, logs, or chat. Run `importKeyAndPreview`, `controlledWrite` within 30 minutes, verify the summary and privacy in Drive, and only then `startCloud`. Confirm a time-driven `cloudTick` completes. Use `stopCloud` to pause. This fork does not change ChatGPT's own Google Drive connection permissions.

The project keeps the upstream timezone and data format; no real health data or credentials were used to test this fork.

## 用过哪些 GitHub 项目

| 仓库 | 在这次工作中的用途 |
| --- | --- |
| [garmin/connect-personal-api-python](https://github.com/garmin/connect-personal-api-python) | 佳明官方示例，参考密钥换令牌、请求和字段。云端用 Apps Script 实现 |
| [garmin/fit-python-sdk](https://github.com/garmin/fit-python-sdk) | Windows 归档实际使用的官方 FIT 解码库，未打入本模板 |
| [adamginzberg/garmin-mcp](https://github.com/adamginzberg/garmin-mcp) | 研究 fit.py 解析和降采样思路，未运行其 MCP 服务 |
| [williamslay/Garmin-China-Data-GPT-Sync](https://github.com/williamslay/Garmin-China-Data-GPT-Sync) | 参考中国区主机、令牌路径、活动与四类健康数据的响应结构。无需部署其 Worker |
| [BorisBW/garmin-mcp-cn](https://github.com/BorisBW/garmin-mcp-cn) | 调研中国区登录与工具兼容性，未接入 |
| [BorisBW/claude-fitness-cn](https://github.com/BorisBW/claude-fitness-cn) | 参考跑步复盘的使用场景，未安装 |
| [cyberjunky/python-garminconnect](https://github.com/cyberjunky/python-garminconnect) | 调研额外指标的可行性，没有切换到非官方认证 |

以上项目各自遵循原仓库许可。本仓库是独立的个人实践，与 Garmin、Google、OpenAI 无官方隶属关系。

### Expanded private training summary
The restricted summary includes daily weight (kg), body fat where recorded, Garmin generic VO₂ max, calories, hydration, intensity minutes, respiration and oxygen saturation where supplied, configured heart-rate zones, and available API split summaries for the latest 12 relevant activities. Split summaries are not guaranteed to be individual laps; missing metrics remain marked as missing. No activity names, precise coordinates, raw FIT files or private notes are published. The summary still has a rolling 30-day window and uses the same owner-only file and OAuth scopes.
