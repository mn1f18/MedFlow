# 谁接手了随访任务？三份 GitLab 实现与本地查重

[医生工作台](../doctor.md#handoff)　·　[案例库](../cases.md#code)　·　[东升医院全病程调研](heart.md#b02)　·　[查看交班界面](../demo/handoff.png)

**核对日期为 2026-12-22。** 本轮新增三份公开仓库参考。DSDReg 前端与上次记录的 API 同属一个产品。另排除一个不具备开源许可的项目。各项日期取本次读取的提交时间，不代表上线时间。通过公开网页和 GitLab 项目 API 读取说明、代码、许可声明，未部署、未运行这些第三方项目。MedFlow 的交互与状态逻辑独立编写，未复制第三方源码、接入外部服务或发送患者消息。

## 先看哪份代码

| 需要做的决定 | 建议阅读 | 在产品里怎样验证 |
|---|---|---|
| 哪些记录该停止提醒 | [PIA 通知策略](#pia) | A03 关联原件后离开在办，撤销后再次出现 |
| 怎样区分有回执、有记录和资料完整 | [DSDReg 前端](#dsd) | A08 只有预约单，可记进度。A04 查无原件可归档，仍缺窗内记录 |
| 核实任务里要带哪些证据 | [CareOps Sentinel](#careops) | A03 进入交班后能回看手术、预约、扫描件，接手和核实分开记录 |

<a id="pia"></a>

## 1　PIA 研究随访平台

[固定提交，2026-12-15](https://gitlab.com/pia-eresearch-system/pia/-/blob/df1da52a5c311b41a09c2d00c588783fe8da6057/README.md) · [项目说明](https://info-pia.de/software-pia/) · [Zenodo 2026 年 1 月版本存档](https://zenodo.org/records/18431287)

PIA 用于前瞻性研究数据收集，支持问卷和多种时间安排。选取这份代码是为了看提醒的生命周期。12 月这次提交为依赖维护，不能把通知功能的出现时间写成 12 月。

- [提醒投递判断](https://gitlab.com/pia-eresearch-system/pia/-/blob/df1da52a5c311b41a09c2d00c588783fe8da6057/psa.service.notificationservice/src/services/notificationDeliveryStrategies/reminderNotificationDeliveryStrategy.ts#L88-109)将仍可填写的实例和已交付、过期、缺失的实例分开处理。部分状态可以延后检查。
- [研究协调团队的汇总任务](https://gitlab.com/pia-eresearch-system/pia/-/blob/df1da52a5c311b41a09c2d00c588783fe8da6057/psa.service.notificationservice/src/cronjobs/sendQuestionnairesStatusAggregatorEmailCronjob.ts#L41-60)区分有需关注回答的人和未完成问卷的人。由此得到的启发是区分“有人等接手”和“资料尚未找到”。
- 许可核对要落到文件。项目 API 返回的主许可标签为 Apache-2.0，但 [README](https://gitlab.com/pia-eresearch-system/pia/-/blob/df1da52a5c311b41a09c2d00c588783fe8da6057/README.md#licence) 和所读通知文件头指向 AGPL，[许可目录](https://gitlab.com/pia-eresearch-system/pia/-/blob/df1da52a5c311b41a09c2d00c588783fe8da6057/LICENSES/AGPL-3.0-or-later.txt)也有对应文本。本次只借鉴流程。

在 MedFlow 中，已归档从在办清单移除，院务端单列汇总。**科室的交接期限到了仍保留逾期任务**，以免责任突然消失。原项目的问卷有效期和本地交班责任是两件事。

<a id="dsd"></a>

## 2　DSDReg PROMs Frontend

[前端 2.2.1，2026-10-26](https://gitlab.com/ise-hl/dsdcare/dsdreg-proms-frontend/-/blob/8c879ac55f4d54ea9d56e77525c50d9ef0e1771b/README.md) · [BSD-3-Clause 声明](https://gitlab.com/ise-hl/dsdcare/dsdreg-proms-frontend/-/blob/8c879ac55f4d54ea9d56e77525c50d9ef0e1771b/LICENSE) · [上轮已核对的后端](https://gitlab.com/ise-hl/dsdcare/dsdreg-proms-api)

- [表单状态判断](https://gitlab.com/ise-hl/dsdcare/dsdreg-proms-frontend/-/blob/8c879ac55f4d54ea9d56e77525c50d9ef0e1771b/src/composables/useDetermineFormStatus.ts#L5-47)区分未使用、未完整和完成。对部分开放表单会按已回答项目比例判断。该文件内的 75% 是表单程序规则，不能用来作为医疗资料齐全或临床效果的标准。
- [找出未回答项](https://gitlab.com/ise-hl/dsdcare/dsdreg-proms-frontend/-/blob/8c879ac55f4d54ea9d56e77525c50d9ef0e1771b/src/composables/useDetermineUnansweredFormItems.ts#L48-78)支持缩小复核范围。MedFlow 借鉴这个交互，给出缺少哪种证据，省去重填整张表的步骤。
- 该前端依赖 DSDReg API 与 OSSE。没有证据显示它适配国内手外科系统。此次读取的是另一份客户端代码，不重复计算为新的医院部署。

在 MedFlow 中，超出统计窗的已完成检查、预约单和未确认扫描件分开显示。交班单保留发起时的统计范围，医生在复盘页调整口径不会改变旧任务的归档依据。

<a id="careops"></a>

## 3　CareOps Sentinel

[固定提交，2026-05-10](https://gitlab.com/ndivij2004/careops-sentinel/-/blob/6741857a0461f00dfe9202d8434ec7e6dc27068c/README.md) · [MIT 声明](https://gitlab.com/ndivij2004/careops-sentinel/-/blob/6741857a0461f00dfe9202d8434ec7e6dc27068c/LICENSE)

[复核任务入口](https://gitlab.com/ndivij2004/careops-sentinel/-/blob/6741857a0461f00dfe9202d8434ec7e6dc27068c/src/tools/create-review-task-payload.ts#L1-20)返回待人工检查的结构化对象。[构造任务的实现](https://gitlab.com/ndivij2004/careops-sentinel/-/blob/6741857a0461f00dfe9202d8434ec7e6dc27068c/src/domain/safetyEngine.ts#L249-285)保留对象引用、请求状态、优先级以及核查说明。这里只能证明有任务构造代码，未查到真实医院落地、完整的交接生命周期或互操作验证。没有将其医疗判断、风险评分或服务接入产品。

MedFlow 采用病例编号、事项和证据入口。原负责人留到接手确认、退回填原因、撤回保留原期限、撤销关联后恢复任务，是本次独立设计。没有实现 FHIR 接口，界面里的当班人员切换也不提供真实权限隔离。

## 筛掉了什么

[CleanInk OnCall 的许可文件，2026-08-22 快照](https://gitlab.com/FCHEHIDI/CleanInk-OnCall/-/blob/540e5632668006387c0734f22ca2212fd30d3572/LICENSE)明确保留权利。虽然仓库可见，也涉及值班协调，本次不计入开源参考，不复用其代码、文档或视觉素材。

## 放到中山，先问什么

- [中山市六院 2026-05-20](https://www.zshjkfqyy.com/newsshow.asp?ID=9823)披露了回访室与科室协作。先问哪个角色接收问题、医生一天真正需要处理多少例，避免把每项随访都转给医生。
- [湛江中心人民医院 2026-04-28 运维成交公示](https://dr0759.cn/zxy/portal/article.action?articleId=402880829dd1e178019dd3525aa50330&columnId=402881096699e32e016699e707f3003c)列有杭州健海科技。已有系统和运维方时，先核查配置和原厂改造能力。
- [东升医院 11 月调研转载及边界](heart.md#b02)涉及随访、复诊提醒和院内外分工。本次未核实后续定标，也没有查到外三科是否在服务范围内。不能推定当地有采购缺口。

请院方选一件上周跨班次转交的事项，在原系统现场找出原负责人、接手时间、最后证据和仍未解决的事项。若可以完整回答，优先用现有系统。若仍需反复打电话或翻聊天记录，再用一个科室比较两种做法的跨班未接手数、重复跟进次数、医生与随访组总耗时和误归档件数。
