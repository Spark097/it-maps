# IT 知识底图

九张系统内部结构图，每张图配几课讲解。左边是图，右边是讲解，点播放按钮，图会一步步演示。

- 在线看：https://spark097.github.io/it-maps/
- 离线看：下载后双击 `index.html`，不用安装任何东西
- 硬件那张图在 [csapp-hardware-map](https://github.com/Spark097/csapp-hardware-map)，已完成

| 图 | 课 |
| --- | --- |
| Oracle 数据库内部 | D01 SELECT 的旅程、D02 索引与回表、D03 多表连接、D04 UPDATE 与提交、D05 锁等待与读一致性、D06 外键没建索引、D07 分页、D08 联合索引与执行计划、D09 B 树与 LSM、D10 隔离级别与写偏斜 |
| Java / JVM 进程内部 | J01 分代与 GC、J02 内存泄漏与 OOM、J03 类加载与 jar 冲突 |
| Spring 一个请求的旅程 | S01 请求经过哪些层、S02 @Transactional 何时失效、S03 连接池耗尽、S04 线程池与事务、S05 双连接批处理、S06 限流与熔断 |
| 缓存 | C01 改库与删缓存、C02 缓存失效的瞬间、C03 多台机器的本地缓存、C04 内存满了删谁、C05 分布式锁 |
| 两个系统之间的数据同步 | Y01 超时之后、Y02 重试与幂等、Y03 outbox、Y04 乱序与对账、Y05 消费积压、Y06 一次 HTTP 调用的固定开销、Y07 方法与状态码、Y08 短连接与端口耗尽 |
| 多副本与分片 | R01 复制延迟、R02 分片与一致性哈希、R03 网络断开时 |
| Web 安全 | W01 SQL 注入、W02 XSS、W03 CSRF 与会话、W04 越权访问、W05 HTTPS 与证书、W06 系统之间怎么认证、W07 CORS、W08 密码怎么存、W09 Session 与 JWT |
| 上线之后 | P01 滚动发布、P02 系统很慢、P03 改表结构、P04 502、504 与多级超时、P05 负载均衡在哪一层、P06 磁盘满了、文件打不开 |
| AI agent | A01 循环、A02 对话记录、A03 工具、A04 提示注入与权限、A05 资料太多、A06 怎么知道没改坏 |

播放时用键盘 ← → 翻步，Esc 退出。

## 目录

    index.html      入口
    engine/         共用的画图、走线、播放、讲解代码。加新图时不改这里
    maps/index.js   有哪些图、每张图有哪些课
    maps/<图>/      base.js 是底图，其余每个文件是一课
    scripts/        检查脚本

写法规定见 [SCHEMA.md](SCHEMA.md)，待办见 [TODO.md](TODO.md)。
