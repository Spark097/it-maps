defineLesson("cache", "C04", {
  title: "内存满了删谁：淘汰策略选错，缓存比没有还糟",
  focus: "app1, redis, db, job",
  flows: [
    { name: "策略只删有过期时间的，可 key 都没设过期", hint: "满了以后，写缓存直接报错", steps: [
      { at: "app1, redis", label: "场景：Redis 快满了", text: "云上的 Redis，上限 20MB，策略是 volatile-lru。代码写缓存时没设过期时间。期望：满了自动删旧的。实际：报错。②③ 看原因，④ 是修法。", set: { redis: "快满了" } },
      { go: "app1>redis", label: "没命中，查库后写回", text: "Cache-aside（C01）：先查 Redis 没有，查数据库，再 SET 回 Redis。" },
      { at: "redis", label: "写入被拒", text: "volatile 开头的策略只删设了过期的 key。一个都没有，就和不淘汰一样。实测 Redis 7：写到 1.8 万个 key 后报 OOM command not allowed。", set: { redis: "写不进，报 OOM" } },
      { at: "app1, redis", label: "修：二选一", text: "这一步是修法。要么写缓存都带过期时间，要么把策略改成 allkeys 开头的。另外，写缓存失败要捕获，不能让整个请求失败。" }
    ] },
    { name: "按最近用过来删：一次批处理，挤掉了热门的", hint: "最近用过 ≠ 经常用", steps: [
      { at: "redis, job", label: "场景：夜里跑一次导出", text: "策略 allkeys-lru。白天 2000 个热门商品反复被查。夜里批处理把 1 万个冷门商品各读一次，也放进了缓存。②–④ 看原因，⑤ 是修法。", set: { redis: "热门 2000 个" } },
      { go: "job>db", label: "批处理读了 1 万个商品", text: "每一个都只用一次，以后不会再用。" },
      { at: "redis", label: "按「多久没用」来删", text: "热门商品夜里没人查，它们反而成了「最久没用」的。实测：2000 个只剩 850 个。", set: { redis: "热门剩 850" } },
      { go: "app1>db", label: "早上一起压到数据库", text: "一千多个热门商品同时没命中，像 C02 说的同时过期。" },
      { at: "redis", label: "修：按「用得多不多」删", text: "这一步是修法。改成 allkeys-lfu。同样的过程实测，2000 个剩 1998 个：只用过一次的先被删。" }
    ] }
  ],
  body: `
**这一课只讲一件事：缓存放不下时总要删掉一些，删谁由淘汰策略决定；策略要和 key 有没有设过期、数据怎么被访问对得上。**

## 先看一个问题

缓存一直用得好好的。某天 Redis 内存满了，**接口开始报错**，错误来自 Redis，不是数据库。缓存不就是用来丢的吗，满了删掉一些不就行了？

删不删、删谁，要看配置。

## 第一步：先分清有几种

Redis 用 maxmemory 设上限，到了上限按 maxmemory-policy 处理：

| 策略 | 从哪些 key 里删 | 删谁 |
| --- | --- | --- |
| noeviction | 不删 | 写入直接报错 |
| allkeys-lru | 全部 | 最久没被用过的 |
| allkeys-lfu | 全部 | 用得最少的 |
| allkeys-random | 全部 | 随便挑 |
| volatile-lru / lfu / random | 只看设了过期的 | 同上 |
| volatile-ttl | 只看设了过期的 | 剩余时间最短的 |

两个默认值要记住：

- Redis 自己的默认上限是 0，也就是**不设上限**，直到机器内存用光。默认策略是 noeviction。
- 很多云服务（比如 AWS ElastiCache、阿里云）默认策略是 **volatile-lru**。

第二点是事故的常见来源：

[[flow:0]]

Redis 7 上实测，上限 20MB，每个值 1KB，三种策略：

| 策略 | key 都没设过期时 |
| --- | --- |
| noeviction | 写到 18117 个报 OOM |
| volatile-lru | 写到 18071 个报 OOM，一个都没删 |
| allkeys-lru | 写 4 万个都成功，删掉了 21943 个旧的 |

**想一想：** 什么时候会故意选 volatile 开头的策略？

> 同一个 Redis 里既放缓存，也放不能丢的数据（比如登录会话、计数器）。缓存设过期时间，不能丢的不设，满了只删缓存。不过官方文档也建议：这种情况最好分成两个 Redis。

## 第二步：LRU 和 LFU 差在哪

[[flow:1]]

两种都只是「猜」哪个以后不会再用：

| | LRU：最久没用的先删 | LFU：用得少的先删 |
| --- | --- | --- |
| 怕什么 | 一次性扫一大批，把常用的挤掉 | 以前很热、现在不用了的，迟迟不走 |
| Redis 怎么补救 | — | 计数会随时间衰减（lfu-decay-time，默认 1 分钟减一次） |

实测的过程：先把 2000 个热门 key 各访问 20 次，再写 1.2 万个普通的和 1 万个只用一次的，让内存超出上限。

| 策略 | 2000 个热门还剩 |
| --- | --- |
| allkeys-lru | 850 |
| allkeys-lfu | 1998 |

另外，Redis 的 LRU 和 LFU 都是**近似**的：不维护全部 key 的排序，每次随机抽几个（maxmemory-samples，默认 5），从中删最该删的。所以不会严格按顺序。

## 第三步：本地缓存也要有上限

C03 里每台应用的本地缓存同样会满。直接用 HashMap 当缓存，没有上限也没有淘汰，就是 J02 讲的内存泄漏。

Java 里一般用 Caffeine，设好最大条数：

~~~
Cache<String, Integer> stock = Caffeine.newBuilder()
    .maximumSize(10_000)                     // 到 1 万条就开始淘汰
    .expireAfterWrite(Duration.ofSeconds(30))
    .build();
~~~

它的淘汰算法综合了「最近」和「频率」，一次性扫描不容易把常用的挤掉。

## 用到工作里

1. 上线前查三样：maxmemory 设了没有，策略是什么，写缓存的代码带不带过期时间。三者要对得上。
2. 看 INFO stats 里的 evicted_keys。一直涨，说明内存不够，命中率会掉，数据库压力会上来。
3. 批处理、导出这种「每条只用一次」的读取，不要往缓存里写。
4. 写缓存失败要吞掉（记日志），不能让本来能成功的请求失败。缓存是加速用的，不是必经之路。

## 练习

先自己想，再点开看答案。

### 练习 1

Redis 策略是 volatile-lru，内存满了。里面有两类 key：商品缓存（设了 10 分钟过期）、用户登录会话（没设过期）。

**想一想：** 满了以后会删谁？这样配对吗？

> 只删商品缓存，会话不会被删。这正是 volatile 策略的用途：会话不能丢，缓存可以。但要注意：如果会话越来越多，把内存占满，商品缓存会被删光，最后还是写不进去。更稳的做法是两类数据分开放。

### 练习 2

同事说：「LFU 比 LRU 好，以后都用 LFU。」

**想一想：** 有没有 LFU 更差的情况？

> 有。访问的热点变化很快时，比如今天促销的商品明天就没人看了，它累积的次数很高，衰减之前一直占着位置，新的热点反而容易被删。Redis 的 LFU 有衰减，缓解了这一点，但不是没有。哪种好，要看访问是不是「少数 key 长期很热」。

### 练习 3

代码：

~~~
Integer qty = redis.get("stock:" + item);
if (qty == null) {
    qty = stockMapper.find(item);
    redis.set("stock:" + item, qty);   // 抛异常：OOM command not allowed
}
return qty;
~~~

**想一想：** 用户看到什么？怎么改？

> 用户看到报错，虽然数据库已经查到了正确的库存。写缓存只是为了下次快，失败不该影响这一次。用 try-catch 包住 set，失败时记日志、发告警，照样返回 qty。根本的修法还是改策略或者加过期时间。

## 小结

- 到了上限，删谁由策略决定。noeviction 和找不到可删 key 的 volatile 策略，都会让写入报错。
- 云上默认常是 volatile-lru，key 都不设过期时，等于不淘汰。
- LRU 怕一次性扫描，LFU 怕热点转移。
- 本地缓存也要设上限。写缓存失败不要让请求失败。
`,
  terms: { "maxmemory": "Redis 的内存上限。默认 0，表示不限。", "淘汰策略": "内存到上限后决定删哪些 key 的规则，配置项是 maxmemory-policy。", "LRU": "最近最少使用：最久没被访问的先删。", "LFU": "最不经常使用：访问次数最少的先删。", "evicted_keys": "INFO stats 里的计数，因为内存满而被删掉的 key 总数。" },
  sources: [
    ["Redis 文档：Key eviction（各策略、volatile 策略在没有可删 key 时等同 noeviction、近似 LRU）", "https://redis.io/docs/latest/develop/reference/eviction/"],
    ["AWS 白皮书：Database Caching Strategies Using Redis — Evictions（ElastiCache 默认 volatile-lru）", "https://docs.aws.amazon.com/whitepapers/latest/database-caching-strategies-using-redis/evictions.html"],
    ["阿里云：Redis 默认的数据逐出策略", "https://help.aliyun.com/en/redis/support/how-does-apsaradb-for-redis-evict-data-by-default"],
    ["Caffeine Wiki：Efficiency（W-TinyLFU）", "https://github.com/ben-manes/caffeine/wiki/Efficiency"]
  ]
});
