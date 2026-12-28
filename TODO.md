# 待办

56 课已写完。前 40 课做过事实核查（2026-12-25）；2026-12-28 新增的 16 课见下面。每课有 3 道练习。以后只在学习中发现看不懂的地方时修改。

考虑过但不做（2026-12-28 补了其中的 HTTP 连接开销、TIME_WAIT、四层与七层负载均衡和 DNS，作为 Y06、Y08、P05 放进现有的图里，网络仍不单独成图）：可见性、死锁（硬件底图 L09、L09a、L11 和 S03 已有）；网络、Nginx 单独成图（L08、L08b、Y01、W05、P01、P04 已有）；大 Key、Docker 端口（碰到再补）；容器的 CPU 限流（要看生产环境用不用容器）；共识算法；软件设计与重构（不适合这种图）。

## 核查时改掉的

- S02：原来的日志写法搜不到「Creating new transaction」，改成 interceptor 的 TRACE，关键字是 Getting transaction for（对照 Spring 6.2 源码）。
- S03：原例子 50 个请求只会等 8 秒，不会报错，改成 300 个。
- D03：补上 12c 起的自适应计划，不再说「做法定了就不能换」。
- D02：补上跳跃扫描。Y03：补上多台搬运会打乱顺序。

## 2026-12-25 挑错时改掉的（A01–A05）

- A01：循环漏了 await；被截断也当成答完；一轮只处理一个工具。改后由 `check-code.js` 每次提交时真跑。
- A02：补上缓存要自己打开、新模型读缓存 0.05 倍；CLAUDE.md 不是强制。
- A03：例子补上 page 参数和今天的日期；防重复的编号不能让模型编。
- A04：放行的标准从「只读」改成「数据出不去」；补「三样凑齐」的出处。
- A05：换掉不适合检索的例子；补上资料少就整个放进去、代码也可以建索引。
- 数据库图：编号压住分区标题，由程序避开，`check-render.js` 会查。

## 2026-12-25 新增 11 课时实际跑过的

环境：JDK 21、PostgreSQL 16、Redis 7。新课里写「实测」的数字都来自这里。

- J01–J03：GC 停顿、静态 Map 和 ThreadLocal 泄漏、两个 jar 换顺序、类初始化失败两次。
- P01：两台 Java 程序，停机的三种顺序。P03：改列名、加列时的锁排队。
- W05：自己做证书链，五种情况逐个试。W06：本机模拟的认证中心。
- C01–C03：五种交错顺序、200 个线程同时没命中、两台的本地缓存和广播。

第二批 7 课：

- S05：三种写法、连接 1 被断开、同一线程两条连接互等（等到锁上限，不报死锁），都在 PostgreSQL 上跑过。
- D07：漏行、重复、OFFSET 的耗时、排序写磁盘，都在 PostgreSQL 上跑过。D06：只测了没索引时的耗时。
- P04：真的 Nginx 1.24。W07：真的 Chrome。Y05：只测了批量写入，积压的数字是算出来的。A06：表格按二项分布算出来的。

## 2026-12-25 旧课补做的核实

- S01–S04 的主要说法用 Spring 4.3.30、Tomcat 9、HikariCP 2.7.9 跑过，结论对得上。没有用 Spring 6 跑（当时连不上 Maven 仓库），代理用的是 JDK 接口代理，不是 CGLIB。
- S03：改掉「一起报错」。实测 10 个里 9 个报错、1 个成功。S01：补上 405。
- A02：缓存价格和 5 分钟对照官方文档核对过，补上 Fable 5.2。价格会变，用之前再查。
- Y01、S01 没打开过的依据链接都打开核对过。
- 旧练习重读一遍。D05 练习 1 和 3、Y02 练习 1、Y04 练习 2、W01 练习 1 和 2、S02 练习 1 和 3、S04 练习 1 实际跑过，和答案一致。

## 2026-12-28 新增 12 课

对照一份后端知识清单补缺：D08 联合索引与执行计划、D09 B 树与 LSM、D10 隔离级别与写偏斜、C04 淘汰策略、W08 密码存储、W09 Session 与 JWT、Y06 HTTP 连接开销、Y07 方法与状态码、S06 限流与熔断，新图「多副本与分片」R01 复制延迟、R02 分片与一致性哈希、R03 网络断开时。

环境同上：PostgreSQL 16、Redis 7、JDK 21，单核 Xeon 2.6GHz。实际跑过的：

- D08：100 万行订单，三种索引的块数 173 / 10 / 4，只按日期查走全表 8334 块，ORDER BY 倒读 13 块。
- D09：300 万行，顺序 bigint 4.4 秒 / 64MB，随机 bigint 10.5 秒 / 78MB，UUID 15.2 秒 / 121MB。
- D10：预留库存的写偏斜，READ COMMITTED、REPEATABLE READ 都是 12，SERIALIZABLE 一个报 40001。
- C04：20MB 上限，noeviction 与 volatile-lru（key 无过期）都报 OOM；LRU 剩 850、LFU 剩 1998。
- W08：SHA-256（Python）每秒 160 万次，bcrypt cost 10 / 12 为 67 / 267 毫秒，Argon2id 19MiB 2 轮 30 毫秒。
- R01：本机一主一从流复制，synchronous_commit 四种设置各写后立即读 1000 次，两遍。
- R02：10 万个键模拟取模与哈希环（MD5 取前 4 字节）。
- Y08（后补）：把本机端口限制成 100 个、tcp_tw_reuse 设 0，Java 短连接第 101 次报 Cannot assign requested address；复用一条连接 1000 次成功；tcp_tw_reuse 设 1 时 0.3 秒内仍是第 101 次失败。做完已恢复默认设置。
- P05（后补）：真的 Nginx 1.24 转给一个回显请求信息的后端。默认配置 1000 个请求约 1000 条后端连接、后端看到的来源是 Nginx；加 X-Forwarded-For 后能拿到原始 IP；upstream keepalive 加 HTTP/1.1 后只用 1 条连接。DNS 部分没有实测。
- C05（后补）：Redis 7 锁（SET NX PX 1000）+ PostgreSQL 16，应用 1 拿锁后用 SIGSTOP 暂停整个进程 2 秒模拟 Full GC。普通锁、先比对再删、看门狗（每 0.3 秒续期）三种最后库存都是旧值 10；带 INCR 编号、UPDATE … WHERE fence < 编号时，旧编号影响 0 行，库存保持 8。没有用真的 Redisson，看门狗是自己写的线程。
- P06（后补）：JDK 21 只开不关文件：软硬上限都 256 时第 253 个失败，只设软上限 256（硬上限 20000）时第 19997 个才失败，加 -XX:-MaxFDLimit 又回到 253；满了以后连网络类库都加载失败。删掉一个开着的 500MB 文件 df 不变，清空 /proc/PID/fd/N 后空间回来。200 个 inode 的 tmpfs 剩 50M 时第 200 个文件写不进。

只是计算或举例、没有实测的：Y06 的 RTT 和来回次数、S06 的线程与令牌桶数字、R03 的全部数字。Y06 本想用 JDK HttpServer 测复用连接，结果受 40 毫秒延迟确认干扰，没有采用。

## 还没核实的

- [ ] A01 的循环是用假模型跑的，没有连真的模型。
- [ ] Oracle 没有在真实的库上跑过，依据是官方文档。标明 PostgreSQL 的结果是实际跑的。
- [ ] D06 的锁整张子表、S05 的「不会报 ORA-00060」：没有在 Oracle 上测，前者依据官方文档，后者照死锁的定义推出。
- [ ] S05 的 Spring 代码、W07 的 Spring 配置没有实际运行。Y05 没有连真的 Kafka。
- [ ] P04 的 Nginx 文档、D07 的 Use The Index Luke 两条链接没有打开核对过；Y05 的 Kafka 链接打开后是跳转页，没看到对应段落。
- [ ] S01–S04 没有在 Spring 6 上跑过。
- [ ] P01 的 Kubernetes 配置没有实际运行，依据官方文档。P02 的排查过程和数字是举例。
- [ ] J02 的 MAT、W05 的 JSSE 和 keytool、W06 的 RFC 6749 第 4.4 节，这几条依据链接没有核对到对应的段落。
- [ ] D08 里 Oracle 的执行计划是示意，access 和 filter 同时出现的写法没有在 Oracle 上看过。D10 的「Oracle 的 SERIALIZABLE 挡不住写偏斜」没有在 Oracle 上测，按文档的规则推出。
- [ ] 2026-12-28 新课里，以下依据链接没有打开核对：Oracle DBMS_XPLAN 与 Reading Execution Plans、Data Guard、PostgreSQL 的 B-Tree 与 monitoring 页、RocksDB Wiki、RFC 9562 / 9106 / 7519 / 7009 / 9700 / 9000 / 8446、HPBN、Java HttpClient、Nginx proxy_next_upstream、Idempotency-Key 草案、Resilience4j 的 Bulkhead 与 RateLimiter、AWS load shedding、Tomcat、Spring Security、OWASP JWT 与 Session、Caffeine、Cassandra、Redis Cluster、Karger 论文、MySQL 隔离级别。已核对的：Redis eviction、OWASP 密码存储、PostgreSQL synchronous_commit、Oracle 并发一致性与 ORA-08177、RFC 9113、RFC 6585 / MDN 429、Resilience4j CircuitBreaker、Brewer 2012。
- [ ] C04、W08、Y06、S06、C05 的 Java 代码片段没有实际运行。
- [ ] P06 的五条依据链接没有打开核对，练习里的 Java 代码没有运行。
- [ ] C05 的四条依据链接（Kleppmann、Redis 分布式锁、Redisson、INCR）没有打开核对。
- [ ] 其余没跑的旧练习，答案是照课文推出来的，没有逐题找出处。
