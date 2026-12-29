# Garmin Connect 同步升级任务书｜逐圈与间歇实绩

**交给 Codex 执行 · 2026-12-29 · 目标仓库 [zzsheepzz/Garmin-Connect-ChatGPT-Sync](https://github.com/zzsheepzz/Garmin-Connect-ChatGPT-Sync)**

> 请先在本地工作副本完成下述开发、模拟测试和文档，交付可审查的 diff。先核对 HEAD 和既有改动，若已更新，按函数定位重新核对。不要直接推送、发布、修改在线项目、使用真实密钥、替换 Drive 文件或变更触发器。线上验收另行授权。缺少真机证据时，继续完成离线部分，列清待验项。

## 1. 目标与首选方案

保留现有每区一个私有 Apps Script、一个 15 分钟触发器、一份最近 30 天的私有 TXT。手机仍只需选原文件。目标是在电脑关机时也能回答「最近一次间歇实际跑了几组，每组多远、多快、平均与最高心率多少，组间恢复了多久，哪些圈没能归组」。

**先利用列表提示，再读同区详情。真实逐圈优先用有明确圈语义的记录；详情只有合计时，在用户开启后于同一 Apps Script 内解析原始 FIT。** 计划、分段合计、实际圈和按证据归并的组分别标识。只拿到一类就只报告这一类。禁止用训练目标、总量均分、快慢交替或历史记忆补全实绩。

| 路线 | 新增开销与运行位置 | 能解决的问题 | 采用条件 |
|---|---|---|---|
| A　Personal API JSON | 复用 Google 云端脚本。列表提示零新增请求，候选活动详情 1 次，关联课表按需再 1 次 | 圈数、按类型统计、计划结构。若有可验证的按次明细，直接利用 | 第一阶段。无须增开服务，默认不下载原文件 |
| B　同脚本解 ZIP、读 FIT | 每个需回退的活动再 1 次下载，消耗内存与触发器时间 | 获取设备记录的 Lap，可能有强度、步骤索引与触发方式，可覆盖无课表的手动圈 | **完整逐圈的优先实现**。需验证解码器、文件上限、对应关系和实际运行预算 |
| C　独立私有解析服务 | 例如 Cloud Run + Garmin FIT SDK。仍无需电脑常开，多一次数据传输、鉴权及独立运维 | 脚本无法稳定解析的大文件、多运动或兼容性问题 | 本次只评估。Google Cloud 免费层要求结算账号，超额可能计费，超出现有信任边界，不默认启用 |

A、B 复用已有服务，在当前配额内设计为零新增付费服务，不承诺永久免费或固定延迟。生产同步不依赖 Python、本机定时任务、OpenAI API、第三方登录库、公共 Web App 或新增 Google 权限。CN、GLOBAL 可分别选模式。

## 2. 已核对的基线与取数边界

### 2.1 源码基线

核对时项目 `main` 指向 [f8f07e96fbef7b7b6471d171535a51e6b1e3c7d0](https://github.com/zzsheepzz/Garmin-Connect-ChatGPT-Sync/commit/f8f07e96fbef7b7b6471d171535a51e6b1e3c7d0)，与指定提交一致。Garmin Python 示例 `main` 为 [958ef5883ba3b74f1b27a5c00dafc4e96351e723](https://github.com/garmin/connect-personal-api-python/tree/958ef5883ba3b74f1b27a5c00dafc4e96351e723)。

| 现有位置 | 现有行为及改动要点 |
|---|---|
| [Code.gs L1–76](https://github.com/zzsheepzz/Garmin-Connect-ChatGPT-Sync/blob/f8f07e96fbef7b7b6471d171535a51e6b1e3c7d0/apps-script/Code.gs#L1-L76) | `region_` 绑定区域、主机、密钥属性和文件。保留老版国际区及中国区三行占位迁移，不自动接管同名文件 |
| [L78–180](https://github.com/zzsheepzz/Garmin-Connect-ChatGPT-Sync/blob/f8f07e96fbef7b7b6471d171535a51e6b1e3c7d0/apps-script/Code.gs#L78-L180) | `safe_`、`meta_`、`data_`、`write_` 已含锁、权限、校验和及冲突保护。`request_` 当前把普通响应读成 UTF-8 JSON，ZIP 必须走二进制分支 |
| [L181–223](https://github.com/zzsheepzz/Garmin-Connect-ChatGPT-Sync/blob/f8f07e96fbef7b7b6471d171535a51e6b1e3c7d0/apps-script/Code.gs#L181-L223) | `list_` 按 100 条一页，最多 20 页，按 ID 去重。只保留 `{id,values}`。新增提示放入单独 Map，不往旧列中插值 |
| [L245–351](https://github.com/zzsheepzz/Garmin-Connect-ChatGPT-Sync/blob/f8f07e96fbef7b7b6471d171535a51e6b1e3c7d0/apps-script/Code.gs#L245-L351) | `health_` 四个来源。`compose_` 用日期行识别旧数据。`sync_` 第 329 行摘要未变且无健康刷新时直接返回，须在此前检查到期明细 |
| [L353–405](https://github.com/zzsheepzz/Garmin-Connect-ChatGPT-Sync/blob/f8f07e96fbef7b7b6471d171535a51e6b1e3c7d0/apps-script/Code.gs#L353-L405) | 保留 `probeCloud`、`importKeyAndPreview`、`controlledWrite`、`startCloud`、`cloudTick`、`stopCloud` 及 30 分钟预览约束。无密钥连通测试不能证明有明细权限 |

**本次实际做过的验证**　在临时目录中核对原版脚本、清单、测试文件与 Git blob 一致，Node.js v24.24.0 执行原版 `node tests/smoke.cjs`，退出码 0。仅覆盖原版模拟测试。未改仓库、未连接本人 Garmin 或 Drive、未下载真实 ZIP、未运行新增代码。下文示例、预算、阈值和测试期望均为设计。

### 2.2 官方接口与关键判据

依据 [Personal API Swagger 1.0.0](https://developer.garmin.com/gc-developer-program/personal/swagger-docs/) 中 Activity 与 Schemas，以及 [Python client.py L261–307](https://github.com/garmin/connect-personal-api-python/blob/958ef5883ba3b74f1b27a5c00dafc4e96351e723/src/garmin_personal_api/client.py#L261-L307)。Swagger 列出两个地区服务器。字段声明不能证明每区、每种设备都返回该字段。此次所见 Activity 操作中未列出独立 `/laps` 或 `/splits`，不猜测私有网页接口。

| 同区 GET 路径 | 应读字段与用途 | 不可据此推断 |
|---|---|---|
| `/activitylist-service/activities/search/activities` | `SummarizedActivityDTO` 的 `lapCount`、`splitSummaries`、`isParent`、`parentId`、手工录入标志。取有限提示做排序及变更检测 | 圈数不等于快段数。手工录入活动与按 Lap 键是两回事 |
| `/activity-service/activity/{activityId}` | `ActivitySummaryDTO.metadataDTO` 下的 `lapCount/isOriginal/fileFormat`、顶层 `splitSummaries[]`。`SplitSummaryDTO` 含 `splitType/noOfSplits/messageIndex/startTimeGMT/distance/duration/elapsedDuration/movingDuration/averageHR/maxHR/averageRunCadence/averagePower` 等候选字段 | `messageIndex` 是分段消息索引，不能直接当圈号。`noOfSplits=1` 也不足以证明是一圈。`isOriginal=false` 提示上传后被编辑 |
| `/activity-service/activity/{activityId}/workouts` | `ActivityWorkoutDTO.steps` 中 `stepIndex/intensity/durationType/durationValue/targetType/targetValue` 等。用于区分计划与已执行步骤 | 重复指令的 `durationValue` 可以是回跳索引。`REPEAT_UNTIL_STEPS_CMPLT` 的 `targetValue` 是计划重复数。严禁当实际用时或完成数 |
| `/download-service/files/activity/{activityId}` | 取原始格式 ZIP 字节。下载类型见官方示例。打开后验证是否为活动 FIT | ZIP 可能没有 FIT，也可能含多份文件。原始文件与 Connect 裁剪后的活动可能不同 |

**直接取数的准入条件**

1. `INTERVAL_ACTIVE/REST/RECOVERY/WARMUP/COOLDOWN/WALK/OTHER` 可作分段类型提示。`MARKER_KILOMETER`、`MARKER_MANUAL`、`RUN_ACTIVE` 等可能属于另一套统计，禁止把不同维度相加。`noOfSplits>1` 仅输出类型合计。未知计数也保守处理。
2. 只有同一维度能逐条定位、时间顺序可靠、边界不重叠、单位明确且经过该区实际对照的执行片段，才能输出按次实绩。覆盖不全标 `partial`。即使逐段成立，仍需独立证据才能称为 Lap。若无法证明逐圈，JSON 模式只输出合计或已验证的实绩片段。
3. 优先在每区各选一条普通自动圈、一条结构化间歇、一条手动按圈记录对照。探测仅返回固定布尔标志与计数，如「有圈数、存在多段合计、含心率、可解析 FIT、圈数相符」。原始响应仅在内存检查。未核验的适配器默认不开启逐组输出。

## 3. TXT 输出与组别判定

### 3.1 单文件契约 v1

保留首行、同步时间、覆盖范围、训练记录和每日健康的列序与单位。只在每日健康之后追加一个版本块。每行有固定前缀，避免被 `oldRows/oldDays` 的日期正则读入。每个活动区段以 `A` 开始，后续行继承地区与活动 ID，直到下一个 `A` 或结束标记。块中活动顺序跟随原摘要，圈和组按执行先后升序。数值用十进制，内部缺失为 `null`，TXT 用 `—`。不写未经校验的上游字符串。

| 行 | 固定列，按顺序 | 语义 |
|---|---|---|
| A | 地区、活动ID、状态、实际来源、声明圈数、已取圈数、分组状态、原因码 | 状态 `ok/partial/pending/stale/unavailable/conflict`。来源 `fit/json/none`。分组 `verified/unknown/partial` |
| L | session、圈序、段类型、触发类型、步骤索引、距离m、计时s、经过s、移动s、配速s/km、均心率、峰心率、步频spm、功率W | 实际圈唯一键为地区＋活动ID＋session＋圈序。圈序从 1 开始，步骤索引允许 0。用 `unknown` 保留无法归类的圈 |
| G | session、组序、工作圈范围、工作距离m、计时s、配速s/km、均心率、峰心率、恢复圈范围、恢复类型、恢复距离m、恢复计时s、恢复经过s、恢复均心率、依据 | 实际工作组及紧随其后的恢复。圈范围用 `2-3` 或 `4`。无圈的已验证 JSON 分段可用 `S2` 等引用，不编圈号 |
| S | 分段序、类型、覆盖段数、距离m、API时长s、经过s、移动s、均心率、峰心率、粒度 | 可选 JSON 分段。`aggregate` 只供查阅，`executed` 才能按证据归组。API 时长的语义未核实前不得替代计时 |
| P | 计划序、步骤索引、强度、结束条件、结束值、目标类型、目标值 | 可选计划行。只允许已解释的枚举和数值。保留重复指令，不展开成实绩 |

**合成样例，非本人训练或接口原文。** 这里假定第一组的两圈有可靠的同一次执行证据，第二组后没有记录恢复。生产文件在块首写出上述各行列名和单位，便于手机读取。

```text
[训练明细 v1]
A | GLOBAL | 90001 | ok | fit | 4 | 4 | verified | —
L | 1 | 1 | work | distance | 0 | 400 | 76 | 76 | 76 | 190 | 168 | 174 | 184 | 290
L | 1 | 2 | work | manual | 0 | 400 | 76 | 76 | 76 | 190 | 176 | 182 | 186 | 300
L | 1 | 3 | recovery | time | 1 | 0 | 70 | 75 | 0 | — | 151 | 179 | — | —
L | 1 | 4 | work | manual | 0 | 800 | 154 | 154 | 154 | 192.5 | 174 | 184 | 185 | 295
G | 1 | 1 | 1-2 | 800 | 152 | 190 | 172 | 182 | 3 | recovery | 0 | 70 | 75 | 151 | step_match
G | 1 | 2 | 4 | 800 | 154 | 192.5 | 174 | 184 | — | — | — | — | — | — | step_match
[/训练明细 v1]
```

手机应读出首组 800 m 用时 2:32，配速 3:10/km，均心率约 172，最高 182。随后恢复计时 70 秒，经过 75 秒。第二组配速 3:12.5/km。末组恢复未提供。若另一活动仅返回 `INTERVAL_ACTIVE` 覆盖 6 段、合计 4800 m，显示一条 `S` 合计行，绝不生成 6 条等长等速的 `G`。

下例单独展示 JSON 只有类型合计的情况。声明 12 圈，已取得的逐圈记录是 0 条。合计的 6 段不能确定每组距离、快慢顺序或各自心率。所有数值为合成输入。

~~~text
[训练明细 v1]
A | CN | 90002 | partial | json | 12 | 0 | unknown | AGGREGATE_ONLY
S | 1 | INTERVAL_ACTIVE | 6 | 4800 | 930 | — | — | 171 | 185 | aggregate
[/训练明细 v1]
~~~

块首另设一行 `T | 明细发布时间（北京时间）`。若需标记陈旧数据，在对应 A 后增加 `V | 上次成功时间（北京时间）`。以上示例省略时间和列头。时间行不得参与业务内容哈希。

### 3.2 用时、配速与归组规则

- 优先保留原始精度，计算完成再格式化。`paceSecKm = 1000 × timerSec / distanceM`，两项均有限且正才计算。零距离恢复、暂停、缺测保留原值，配速留空。总经过、计时、移动三列独立。暂停不自动算作组间恢复。
- 合并多圈先求总米数、总计时再算配速。组均心率优先使用同边界的实测组均值，否则在每圈心率和有效计时齐全时用 `Σ(avgHR × timerSec) / Σ(timerSec)`，标明这是估算，峰值取完整各圈最大值。若缺数据，组对应字段留空或显式标部分，禁止使用全程心率补齐。TXT 列头注明 `step_match` 多圈均心率的计算口径。
- `lapTrigger` 说明如何分圈，`intensity` 提供阶段线索。`active` 不自动等于间歇工作段。普通跑自动公里圈、未标记的手动快慢圈均只出 L。明确的 `interval` 或可唯一匹配的结构化执行步骤才允许建 G。保留热身、放松、休息、恢复、步行与未知，不用配速阈值硬切。
- 用实际 session、圈序、步骤引用、阶段切换和重复边界建立「本次执行」序号。同一 `wktStepIndex` 可在多轮出现，不全局合并。只有边界证据唯一时才合并连续多圈。一圈跨多个步骤且无可靠细分时保持原圈。重复、跳步、提前停止或同一步骤连续重复导致歧义时只保留可证实部分。
- 只把紧接工作段的明确恢复/休息归入前一组。连续恢复可合计，混合类型标 `mixed`。热身前、放松中、未知段及时间空洞不挪给前组。没有最后恢复时显示缺失。L、G、S 可能描述同一段，禁止重复计入总跑量。P 永远独立。
- 对照同一 session 的圈数、时间范围、距离与计时。建议初始差异阈值为距离 `max(20 m, 1%)`、计时 `max(3 s, 1%)`，仅比较同口径数据，属待校准参数。超差、来源冲突或 `isOriginal=false` 且无法证明一致时标 `conflict`，不把原始 FIT 写成编辑后实绩。不得跨源按数组下标拼接。

## 4. 实现任务与验收顺序

### T1　兼容开关、数据入口和只读探测

- [ ] 保留现有 `apps-script/appsscript.json` 三项权限、V8、Drive v3、`Asia/Shanghai` 与 `exceptionLogging: NONE`。在批准升级的当前区使用 `DETAIL_MODE=OFF|JSON|FIT_AUTO`，缺省 OFF，`INCLUDE_PLAN=false`。旧安装升级后不得静默下载。改变模式或解析版本须重新预览，未经受控写入禁止自动切换。
- [ ] 首期只处理白名单跑步类型，先支持 `running`，再按本区类型表核对场地、越野、跑步机的键名。手工录入无源文件、其他运动、多运动父记录保持摘要。多运动分腿无法可靠定位时不拆。不得因无课表、无 `lapCount` 或只有一圈就断言不存在明细。
- [ ] 实现 `collectHints_`、`fetchActivity_`、`fetchWorkout_`、`classifySplits_`。仅从本次列表中接受 ID，路径严格匹配正十进制，拒绝非安全整数、负数、斜线与全角数字。Swagger 的 int64 若已被 JSON.parse 舍入必须拒绝使用，原始精确数字字符串可经范围检查保留，不先转 Number。
- [ ] 新增私有只读探测入口，复用 `safe_`、同区身份与冷却检查。只统计白名单结构，不打印响应、实际数值、ID、文件名或 URL。详情若有活动 ID 必须匹配。`/workouts` 仅在请求计划或可解决步骤歧义时调用。无映射证据时先完成分段合计、状态行和 FIT 分支，不为凑齐演示虚构响应字段。

**请求决策**　JSON 模式拿到合计即停，标记粒度。FIT_AUTO 模式若缺逐圈证据或需要明确执行边界，且原件未标记为已编辑，才下载 ZIP。ZIP 已能提供圈时，不为补可选字段重复下载。若用掉预算，按阶段记录下一步，下轮优先续办，不从同一失败请求无限重启。无真实课表时仍可使用 FIT 的实际圈。若明细适配器未通过本区验证，保持仅预览，不能把试探性结果升格为正式数据。

### T2　ZIP 与 FIT 的可行性验证

- [ ] 把 `request_` 的固定主机、认证、限流、异常脱敏抽成共享传输层，保留原 JSON 接口契约。`fetchOriginalZip_` 使用 GET 和 `Accept: application/zip, application/x-zip-compressed, application/octet-stream`，读 `getBlob()/getContent()`。拒绝跳转、空包、HTML、JSON 错误体与不符的魔数。禁止把字节送进 `getContentText` 或日志。
- [ ] 首版保守阈值建议为压缩包 ≤2 MiB、条目 ≤8、声明解压总量 ≤8 MiB、总膨胀比 ≤40。先检查 ZIP 中央目录、条目边界与本地头一致性，拒绝加密、嵌套、路径穿越、ZIP64 或无法判定的包。`Utilities.unzip` 一次解出所有条目，事后检查不能保证内存安全。预检不可靠则停用该分支，或改用经审计、有硬输出上限的解压器。解压后复核大小、CRC 和唯一可匹配的活动 FIT。无 FIT、多个候选、非活动 FIT 均不得默认取第一个。
- [ ] 优先做独立的解码适配器 `decodeFitLaps_(bytes)`。处理 Apps Script 有符号 Byte 转 Uint8Array。检查 FIT 头、数据长度、CRC、解码错误和无效哨兵。只投影 Session、Lap 和归组所需的最少步骤字段，忽略轨迹与逐秒 Record。不要把 `segmentLapMesgs` 当普通圈。按 `firstLapIndex/numLaps` 等验证归属，跨 session 禁止合并。
- [ ] 参考 [Garmin JS SDK 21.223.0](https://github.com/garmin/fit-javascript-sdk/tree/86d184bd53cc10d31eac92a05f31e60161aa5366) 的 [LapMesg](https://github.com/garmin/fit-javascript-sdk/blob/86d184bd53cc10d31eac92a05f31e60161aa5366/src/types/mesgs.d.ts#L750-L845)。映射 `totalDistance/totalTimerTime/totalElapsedTime/totalMovingTime/avgHeartRate/maxHeartRate/avgPower/intensity/lapTrigger/wktStepIndex`。遵循解码器的缩放设置，防止二次除以 100 或 1000。跑步步频须对照设备确认单位，不能一律乘二。
- [ ] **先做运行环境验证**。[SDK stream.js](https://github.com/garmin/fit-javascript-sdk/blob/86d184bd53cc10d31eac92a05f31e60161aa5366/src/stream.js#L13-L35) 使用 ESM、私有字段和 `TextDecoder`。[脚本 V8](https://developers.google.com/apps-script/guides/v8-runtime#v8_runtime_limitations) 不支持原生 ESM 或 `TextDecoder`。开发时固定依赖、审查 [许可](https://github.com/garmin/fit-javascript-sdk/blob/86d184bd53cc10d31eac92a05f31e60161aa5366/LICENSE.txt)、离线打包转译并补齐兼容实现，禁止运行时下载代码。未核实再分发条件前不提交 SDK 源码或打包产物。可先用官方 SDK 作离线对照，生产选许可清楚且能通过同组夹具的解析器。
- [ ] 用无个人数据的合成 ZIP 在真实 Apps Script 验证解包、CRC、实际字段和耗时。若只有 Node 结果，明确写「GAS 待验」，保持 FIT 开关关闭。无法稳定运行就保留 A 和 `unavailable`，不自动转交第三方。

### T3　独立云端的备选边界

仅在 B 的受控实验持续超时、超内存或无法兼容，且用户另行接受新增处理方和结算风险后评估 C。建议按区分离服务与调用身份，固定目标地址，IAM 限定调用者，验证 Google 签发的 ID token 与 audience。先验证 Apps Script 如何以最小权限获得匹配身份。不得用 Garmin token 代替服务鉴权，不开放匿名入口。

仅发送必要的单个 FIT 和随机请求号。**原始 FIT 即使不附账号也可能含 GPS、心率和设备标识**。解析器无 Drive 权限、无 Garmin 密钥，禁存原件、请求正文和响应正文，不主动访问外部网络。只返回有大小限制的白名单结构，脚本二次验参后仍为唯一写入者。超时或异常时沿用旧明细。未获授权不部署，也不为此预增 OAuth scope。

## 5. 增量同步、并发与失败恢复

### T4　重排 `sync_`，保留现有摘要的保护

```text
safe_ 取得脚本锁 → 验项目、文件、区域、基线和冷却
  → token_ → list_ 完成全部分页 → 原 summarySig + 每活动 detailKey
  → 汇总窗口变化、健康时段、配置版本、到期队列、缺失索引
  → auto 且都无变化才返回 NO_CHANGE
  → data_ 校验旧 TXT → 分开解析原摘要和明细块
  → 必要时刷新原活动与健康段 → 处理预算内的明细 → 合并并校验
  → preview 只保存预览元数据，不写 Drive、不推进正式队列
  → first 复核预览 → write_ 验证 SHA → 提交发布状态和索引
```

1. **分开计算签名。** 保留 `summarySig = hash_([first,last,原活动列及ID] 的稳定 JSON)`。另算 `detailKey = hash_(region,activityId,该活动原始摘要列,lapCount,规范化分段提示,mode,schemaV,parserV)`。不含今天日期、同步时间或轮询次数。窗口滚动只清过期项，避免全量重下。新增提示去重、固定排序，禁止原样哈希整个响应。
2. **只存一份明细。** 可信来源为 SHA 已核验的本区 TXT。UserProperties 存紧凑索引 `{keyHash,detailHash,status,attempt,nextDue,checkedAt}`，命名空间绑定区域和目标 ID 摘要。建议每片 ≤7 KiB、全部新增属性 ≤200 KiB，按 UTF-8 字节计量。存不下时停止新增回填并报告，不挤占原密钥。索引缺失从已校验正文重建，不能把缺缓存当作没有圈。拒绝未知版本、重复区段、区域不符或破损块的覆盖。
3. **调度。** 首次只预览最近 1 条符合条件的跑步，后续优先新活动、同 ID 改动、到期补抓，再按新到旧补齐 30 天。每轮最多处理 1 条，预留历史回填机会。空详情或文件暂缺按首次失败后 15 分钟、1 小时、6 小时、24 小时间隔重试，耗尽转 `unavailable`，有新指纹、解析器升级或手动指定后重开。成功项 24 小时后低频复核一次，之后每区每天最多轮换 1 条旧记录，避免摘要不变时永久漏改。允许私有入口只将本区窗口内指定 ID 标为到期，仍遵守预算。
4. **独立更新。** 摘要变更、日期滚动或北京时间 08:00/20:00 后首次成功检查沿用原 `health_` 与 `compose_`。仅明细到期时复用已验原文前缀，不触发四项健康请求，不伪造健康刷新时间。在块内单列明细更新时间。比较排除时间戳的稳定内容，纯复核无变化仅推进调度，不写 Drive。若明细与刷新同轮到期，只生成一次候选文件。
5. **失败隔离。** 404/204、原始文件尚未生成或单项解码失败，允许新摘要正常发布。无旧明细标 `pending`，已有同 ID 合法旧明细则标 `stale` 并注明上次成功时间，保留旧值但不参与当前组统计。对于已编辑或冲突的活动隔离旧块，明确禁止当作当前实绩。405/501 仅暂停该区对应能力，设复核期。401/403、429、权限问题、基线冲突、分页失败及原有空数据保护触发时整轮停止写入，保留上版。冷却和失败计数可独立保存。
6. **消失和删除。** 只在完整可信列表后裁剪过窗项。窗口内单条突然消失先隔离，不展示为当前活动；下一次独立完整扫描仍缺失再清除对应缓存和明细。若旧窗口中有活动而新列表整体为空，仍按 `ACTIVITIES_EMPTY` 停止，禁止批量清空。分页重复无推进、超页限或冲突 ID 不能触发删除。
7. **预览与事务。** 在原 preview 的 `region/sha/sig/at` 外绑定目标、模式、选中 ID 摘要、解析版本和规范化候选明细哈希。`first` 复算同一批次，任何不符要求重预览。保持首把 Key 与替换 Key 原语义。写前复核私有权限、版本和 SHA，写后验证再推进 `published/signature/slot` 和已发布索引。用小型待提交记录标记旧 SHA、候选 SHA 与目标绑定。中断恢复只认旧 SHA 或已验证的候选 SHA，其他值停止并报告冲突。不要声称 Drive 和属性存储有跨服务原子性。
8. **体积与降级。** 保持 `write_` 的 UTF-8 严格小于 9,000,000 字节限制。建议明细软预算 2 MiB。优先推迟未发布的历史回填，绝不截半条记录或静默删除已验证圈。必要时停止写入并报告。超预算未发布的活动不能记为成功。

### T5　调用与时间预算

[Google 个人账号配额](https://developers.google.com/apps-script/guides/services/quotas)按用户累计，双区共用同一 Google 用户时合并考虑，其他脚本也会消耗。官方页面列出 URL Fetch 20,000 次/日、触发器总运行 90 分钟/日、每次执行 6 分钟、属性读写 50,000 次/日、每值 9 KB、每存储区 500 KB、Fetch 响应 50 MB/次。配额可变，从首次请求起 24 小时重置。**这些数值不是 Garmin 限额。** [Garmin FAQ](https://developer.garmin.com/gc-developer-program/personal/personal-faq/) 表示限制会调整，未给承诺的固定请求数。

| 预算项 | 设计值与计算方式 |
|---|---|
| 原流程估算 | 每区每天约 96 轮。每轮 1 次换 token ＋ P 页列表，另有 H 轮刷新各 4 个健康来源。基础请求约 `96 × (1 + P) + 4 × H`，另加重试、手动运行及新增明细。P=1、H=2 时约 200 次/区；若午夜换日单独刷新，H=3 时约 204 次/区 |
| 新增流量 | 初始每轮 ≤3 次明细 HTTP 尝试，含重试，ZIP ≤1 次。每区滚动 24 小时 ≤24 次明细尝试，其中 ZIP ≤6 次。两区 P=1、H=3 且明细用满，约 `2 × (204 + 24) = 456` 次，未含基础请求重试。此为估算 |
| 时间预算 | 双区约 192 轮/日，若占满 90 分钟，平均仅 28.1 秒/轮。初始目标每区滚动 24 小时总用时 30 分钟，均摊 18.75 秒/轮。达 24 分钟先停历史回填，达 30 分钟暂停明细并检查基础耗时。单轮 20 秒后不再发新明细请求，给写入留余量。超长调用不能靠事后计时强制中断 |
| 速率与退避 | 沿用同项目请求起始至少间隔 1,250 ms，不并发突发。网络异常、408、5xx 最多追加 1 次且计入预算，ZIP 本轮不重下。429 立即停止，全区遵守 `max(30分钟, Retry-After)`，兼容秒数与 HTTP 日期；缺失或无效用 30 分钟。冷却中不换 token，不切区 |

用各项目自身脚本锁保护的滚动时间桶累计请求和耗时，发请求前预扣，覆盖异常退出与手动预览。跨区只通过各自预算留余量，不共享状态。每轮仅保留计数、耗时区间、状态码等运营信息。控制属性读写，批量装载和提交。若长期基础耗时过高，另行评估降低触发频率，不静默改原 15 分钟设置。

## 6. 隐私与区域隔离是发布条件

| 区域 | 唯一 API 主机 | 临时属性 → 本人属性 | 唯一原文件 |
|---|---|---|---|
| CN | `personal.connectapi.garmin.cn` | `GARMIN_CN_KEY` → `garminCnKey` | `GarminCN-Training.txt` |
| GLOBAL | `personal.connectapi.garmin.com` | `GARMIN_KEY` → `garminKey` | `GarminGlobal-Training.txt` |

- [ ] 固定 HTTPS 主机和路径模板，校验证书，禁止跟随重定向。永远不按响应 URL 下载，不跨区重试或去重。同一 ID 也各自独立。Bearer 仅在当次内存中。项目、目标都必须仅本人所有、未共享、未进回收站。禁止新增外部接收端。双区隔离指凭据、访问主机、处理状态和目标文件独立，不代表 Google 处理环境位于对应地区。
- [ ] ZIP、FIT、逐秒记录和完整响应只在当前执行内存处理。禁止进入 Drive 临时文件、日志、缓存、用户属性、测试仓库、截图或错误详情。活动 ID 仅保留在原有私有 TXT 和必要内部关联中，日志不含明文 ID。
- [ ] 对 TXT、日志、属性键值和异常分别实行白名单。拒绝坐标、路线、海拔轨迹、标题、昵称、设备序列号、课表自由文本、个人 URL、Authorization 和原始异常。限制枚举、数值及行长，防止换行注入。原有 `write_` 正则只是最后一道检查。
- [ ] 旧键流程、区域锁、同名保护、旧国际区绑定、CN 占位迁移、无密钥探测、健康日期验证与缺失保护一个也不能删。模式关闭后停止新抓取。已有明细须经专门预览确认再移除，禁止在普通 OFF 刷新中悄悄丢失。

## 7. 自动化测试与交付门槛

### T6　离线测试矩阵

保留 [tests/smoke.cjs](https://github.com/zzsheepzz/Garmin-Connect-ChatGPT-Sync/blob/f8f07e96fbef7b7b6471d171535a51e6b1e3c7d0/tests/smoke.cjs) 原断言。新增 `tests/details.cjs`、`tests/fit.cjs`，共用模拟时钟、请求记录、Drive 版本与属性存储。现有模拟器在 L105–108 对多数路由强制日期参数，改为仅列表和需要日期的健康端点校验，给明细路由另设无日期、同区、精确路径与 Accept 断言。二进制模拟覆盖有符号字节。只用合成数据。

| 编号 | 合成输入或故障 | 必须断言 |
|---|---|---|
| 01 | OFF，双区全流程、老国际区、CN 占位 | 原测试全绿，未变化只换 token 和查列表，0 次明细请求，0 次写入 |
| 02 | 两区相同活动 ID，错误区 Key，302 指向其他主机 | 不串缓存、密钥或文件，不跟跳转，拒绝错区 |
| 03 | 普通 10 个自动公里圈，均为 active，无计划 | 保留 10 条 L、0 条 G，不把普通跑报成 10 组 |
| 04 | 仅一条快段统计 `noOfSplits=6` 和合计 4800 m，另有公里标记 | 仅 S 合计，禁均分、重复计数或以标记替代 Lap |
| 05 | 计划 6×800 m，实际 5 个明确工作段、4 个恢复，另有热身放松 | 只有 5 条 G，末恢复缺失，计划 6 与完成 5 分开 |
| 06 | 第 3 节样例，重复步骤 0，首组两圈，站立恢复 | 共 4 圈 2 组，首组 190 s/km、估算 172 bpm，恢复 70/75 s，第二组 192.5 s/km |
| 07 | 手动按圈、强度缺失，或一圈跨两个未定位步骤 | L 保留，G 不猜，分组状态 unknown 或 partial |
| 08 | 缺心率、零距离、暂停、步频单位不明、无效哨兵 | 无 NaN/Infinity，零与缺失分开，不复制全程均值，不强制翻倍 |
| 09 | 摘要未变，首轮 204，后续明细迟到，重跑相同结果 | 到期绕过原早退，成功只更新一次，单独补抓不访问四项健康接口 |
| 10 | 编辑裁剪、原 FIT 多圈、同 ID 数据变化、两次确认删除、跨午夜 | 标冲突或重抓，不能恢复被裁剪圈，删除不留孤儿，不全量重下 |
| 11 | 404、405、501、损坏 JSON、文件下载超时 | 单项按策略降级，保留可用旧值与新摘要，失败不冒充完成 |
| 12 | 401、403、429、超时、500，冷却与预算耗尽 | 按状态分别停写或退避，冷却中无请求，不跨区、无无限重试 |
| 13 | ZIP 无 FIT、含两个 FIT、伪装 HTML、越界目录、超限、CRC 错误、非活动 FIT | 拒绝错误包，不选第一份、不导出半成品；超限头在解压前拒绝 |
| 14 | 多 session、泳池/多运动父记录、重复圈号、顺序混乱 | 不跨 session 合组，不可靠映射保留摘要与原因 |
| 15 | 同名/共享/外部编辑、并发、写超时前后、写后属性失败 | 校验版本和哈希，禁止盲写、重复落盘或提前推进队列 |
| 16 | 预览超时、配置或选中批次变动、旧索引缺失、属性超限、TXT 超限 | 重预览或安全重建，拒绝截断与清空，未写项可重试 |
| 17 | 标题和经纬度诱饵、恶意换行、原始异常含凭据 | 扫描导出、日志、错误、缓存和新增属性，敏感诱饵零泄漏 |
| 18 | 超安全整数 ID、重复分页、旧健康接口消失、08/20 点刷新 | 不误关联活动，原分页及健康防丢机制生效，只有原触发器 |

### T7　上线前验收、关停与交付

1. 在本地执行下列命令。报告实际运行的命令、退出码、未执行项及原因。写出新增文件和构建步骤。若代码拆成多个 `.gs`，同步更新 [README.md](https://github.com/zzsheepzz/Garmin-Connect-ChatGPT-Sync/blob/f8f07e96fbef7b7b6471d171535a51e6b1e3c7d0/README.md) 与 [CODEX.md](https://github.com/zzsheepzz/Garmin-Connect-ChatGPT-Sync/blob/f8f07e96fbef7b7b6471d171535a51e6b1e3c7d0/CODEX.md)，提供与既有单文件安装方式兼容的可复现构建。清楚说明 FIT 模式会在 Google 云端瞬时处理原始文件。

```sh
node tests/smoke.cjs
node tests/details.cjs
node tests/fit.cjs
```

2. **后续获准才做线上测试。** 每区独立记录「未测／通过／失败／无样本」。先确认项目与文件私有、原脚本可恢复、无其他写入者。经批准后仅暂停目标区，按原流程预览 → 30 分钟内受控写入 → 核对 SHA、地区、摘要和明细 → 恢复唯一触发器。另一地区保持不动。先测 JSON 再测 FIT，不强制用户重填已有效的密钥。
3. 每区分别核对 Garmin Connect 同一活动的圈数、逐圈距离、用时、配速、心率与组间恢复。区分设备值、界面取整和脚本派生值。建议对同口径显示容差先用 1 秒、1 bpm、显示距离末位一个单位，差异需解释。手动圈、实际少跑一组、无心率等无样本项目继续标待验。至少观察一次真实时间驱动执行，再做关机保存新运动及手机读取测试。记录入库至文件更新间隔，不承诺 15 分钟内必达。
4. **回退。** 先停当前区自动写入，保留原文件 ID、校验基线和密钥。优先退到只更新摘要且保留带过期标记的旧明细。要完全恢复旧脚本时，先预览去明细版并经确认，再切换，防止旧 `compose_` 下次直接抹掉明细。冲突未解不得强制改 `published` 或重建同名文件。
5. **交付报告分栏。** 源码与官方文档确认的能力｜离线模拟结果｜真实 GAS 运行结果｜CN 真机对照｜GLOBAL 真机对照｜仍待验证。证据仅放脱敏状态与偏差范围。仅有模拟测试不能宣布双区逐圈同步上线成功。

**手机验收问句**

> 只读取我指定地区的那份 Garmin TXT，核对首行地区和明细版本。报告摘要及明细更新时间、最新跑步的实际圈数、工作组数和数据来源。按组列出距离、用时、每公里配速、平均和最高心率、恢复计时与经过时间。计划和合计单列。只有圈就按圈列，不确定分组请直说。旧数据或冲突数据不当作本次实绩，缺失不补。

### 补充官方参考

- [Garmin Python 示例端点与 ZIP](https://github.com/garmin/connect-personal-api-python/blob/958ef5883ba3b74f1b27a5c00dafc4e96351e723/README.md#L297-L355) · [FIT SDK 的完整性检查与解码](https://github.com/garmin/fit-javascript-sdk#decoder) · [FIT 强度与触发方式枚举](https://github.com/garmin/fit-javascript-sdk/blob/86d184bd53cc10d31eac92a05f31e60161aa5366/src/types/types.d.ts#L786-L820)
- [Apps Script 二进制响应](https://developers.google.com/apps-script/reference/url-fetch/http-response) · [Utilities.unzip](https://developers.google.com/apps-script/reference/utilities/utilities#unzipblob) · [Google Cloud 免费层条件](https://cloud.google.com/free/docs/free-cloud-features) · [Cloud Run 定价](https://cloud.google.com/run/pricing) · [服务间鉴权](https://cloud.google.com/run/docs/authenticating/service-to-service)

