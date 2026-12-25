defineLesson("spring", "S02", {
  title: "@Transactional 何时失效：没经过代理就没有事务",
  focus: "ctrl, proxy, service, txm, tls, pool, repo, db",
  flows: [
    { name: "正常情况：从外面调进来", hint: "代理在前后各做一件事", steps: [
      { at: "ctrl, proxy, service", label: "场景：下单并扣库存", text: "OrderService.create() 上写了 @Transactional，里面先插订单，再扣库存。看事务是谁开的、谁提交的。" },
      { go: "ctrl>proxy", label: "调用先到代理", text: "Spring 注入给 Controller 的不是你的 Service，是包着它的代理。" },
      { go: "proxy>txm", label: "代理叫人开事务", text: "代理看到方法上有 @Transactional，就让事务管理器开始一个事务。" },
      { go: "pool>txm", label: "借一个连接", text: "从连接池借一个，关掉自动提交。" },
      { go: "txm>tls", label: "连接放进线程的口袋", text: "把连接绑在当前线程上。后面同一个线程里的 SQL 都会来这里拿，所以用的是同一个连接、同一个事务。" },
      { go: "proxy>service", label: "执行你的代码", text: "插订单、扣库存，两句 SQL 都在这个事务里。" },
      { go: "service>repo", label: "SQL 用同一个连接", text: "Mapper 从线程的口袋里取连接，不会自己去借新的。" },
      { go: "proxy>txm", label: "方法结束，提交", text: "正常返回就提交；抛出运行时异常就回滚。最后把连接还给连接池。" }
    ] },
    { name: "自己调自己：代理被绕过", hint: "最常见的失效", steps: [
      { at: "ctrl, service", label: "场景：批量导入", text: "importAll() 没有注解，循环里调用本类的 saveOne()，saveOne() 上有 @Transactional。期望：每条一个事务。实际：根本没有事务。②–④ 看原因，⑤ 是修法。" },
      { go: "ctrl>proxy", label: "调 importAll()", text: "到了代理。这个方法没有注解，代理什么都不做，直接放行。" },
      { go: "proxy>service", label: "进到真正的对象", text: "现在在 Service 对象里面了。" },
      { at: "service", label: "this.saveOne()", text: "这一句是对象内部自己调自己，不会回到外面的代理。注解没人看见，事务没开。每句 SQL 各自自动提交，中间出错，前面的退不回去。" },
      { go: "service>proxy", label: "修：从外面调进来", text: "这一步是修法。把 saveOne() 移到另一个 Bean 里再注入进来，调用就会经过那个 Bean 的代理。也可以用 TransactionTemplate，直接在代码里写明事务范围。" }
    ] },
    { name: "异常被吃掉，或类型不对", hint: "代理看不到异常，就照常提交", steps: [
      { at: "service, proxy", label: "场景：扣库存失败了", text: "插了订单，扣库存时抛异常。期望：订单也回滚。实际：订单留下了，库存没扣。看代理那边发生了什么。②–⑤ 看原因，⑥ 是修法。" },
      { go: "service>repo", label: "插订单成功", text: "这一句已经执行，还没提交。" },
      { go: "repo>service", label: "扣库存抛异常", text: "Service 里写了 try-catch，只记一行日志，没有再抛出去。" },
      { go: "service>proxy", label: "代理看到「正常返回」", text: "代理只能看到有没有异常从方法里出来。没有，就当作成功。" },
      { go: "proxy>txm", label: "照常提交", text: "订单被提交了。另一种情况结果相同：抛出去的是受检异常（比如 IOException），Spring 默认不回滚。" },
      { at: "proxy, service", label: "修：抛出去，写明类型", text: "这一步是修法。catch 之后要再抛出来；注解写成 @Transactional(rollbackFor = Exception.class)，受检异常也会回滚。" }
    ] }
  ],
  body: `
**这一课只讲一件事：事务是外面那层代理开的，调用没经过代理，或者代理看不到异常，@Transactional 就等于没写。**

## 先看一个问题

~~~
@Service
public class ImportService {
    public void importAll(List<Order> list) {
        for (Order o : list) saveOne(o);
    }

    @Transactional
    public void saveOne(Order o) {
        orderMapper.insert(o);
        stockMapper.deduct(o.getItem());   // 这里抛异常
    }
}
~~~

扣库存抛了异常，**订单却留在了数据库里**。注解明明写了，为什么没回滚？

## 第一步：看注解是怎么起作用的

注解本身什么都不会做，它只是一个标记。做事的是 Spring 生成的**代理**：一个和你的 Service 长得一样的对象，包在外面。别人注入到的都是它。

它大致是这样：

~~~
public void create(Order o) {
    开始事务
    try { 真正的service.create(o); 提交 }
    catch (RuntimeException | Error e) { 回滚; 再抛出去 }
}
~~~

[[flow:0]]

记住两点：**必须从代理进来，代理必须看得到异常。** 后面的失效都是其中一点没做到。

## 第二步：没从代理进来

[[flow:1]]

importAll 里的 saveOne(o) 其实是 this.saveOne(o)，this 是里面那个真正的对象，不是代理。

同样的道理，这些情况也没有事务：

- 自己 new 出来的对象，不是 Spring 给的，外面没有代理。
- private 方法。代理没办法拦住它。最稳妥是只写在 public 方法上。

## 第三步：代理看不到异常

[[flow:2]]

默认规则是：RuntimeException 和 Error 回滚，受检异常**不**回滚。

## 第四步：里面回滚了，外面还想提交

两个 Bean 都有 @Transactional，默认会合成**同一个**事务。里面的抛了异常，外面 catch 住想继续，最后会报：

~~~
UnexpectedRollbackException: Transaction silently rolled back
because it has been marked as rollback-only
~~~

因为里面的代理已经给这个事务盖了「只能回滚」的章，外面不能装作没事去提交。这个报错是在保护你。

想让里面失败了也不影响外面，要用 REQUIRES_NEW 另开一个事务。但它会**同时占两个连接**，风险见 S03。

**想一想：** 方法里先插订单，再调用物流的 HTTP 接口，然后抛异常。订单回滚了，物流那边呢？

> 回滚不了。事务只管得住这一个数据库连接上的 SQL，已经发出去的 HTTP 请求收不回来。怎么办见「数据同步」那张图。

## 用到工作里

怀疑事务没生效时，打开这个日志：

~~~
logging.level.org.springframework.transaction.interceptor=TRACE
~~~

经过代理时会打印 Getting transaction for [类名.方法名]，结束时打印 Completing transaction for […]。调用了方法却没有这两行，就是没经过代理。

也可以在方法里打印 TransactionSynchronizationManager.isActualTransactionActive()，是 false 就说明没开。

## 练习

先自己想，再点开看答案。

### 练习 1

代码：

~~~
@Service
public class OrderService {
    @Transactional
    public void createAll(List<Order> list) {
        for (Order o : list) createOne(o);
    }
    @Transactional(propagation = REQUIRES_NEW)
    public void createOne(Order o) { ... }
}
~~~

想要的效果是每个订单各自一个事务，一个失败不影响别的。Controller 调用 createAll。

**想一想：** 实际有几个事务？第 5 个订单抛异常，前 4 个还在吗？

> 只有一个事务，前 4 个也会回滚。createAll 经过了代理，开了事务；里面的 createOne 是自己调自己，REQUIRES_NEW 没人看见，就在同一个事务里跑。这里不是「没有事务」，而是「事务比你想的大」。把 createOne 移到另一个 Bean，并且在循环里 catch 每个订单的异常。

### 练习 2

代码：

~~~
@Transactional
public void importFile(Path p) throws IOException {
    orderMapper.insert(header);
    readLines(p);          // 抛出 IOException
}
~~~

**想一想：** header 那一行会留在数据库里吗？

> 会。IOException 是受检异常，默认不回滚，代理会照常提交，再把异常抛出去。所以你会看到「报错了，数据却在」。加上 rollbackFor = Exception.class。如果抛的是 IllegalStateException 这类运行时异常，默认就会回滚。

### 练习 3

A 和 B 是两个 Bean，方法上都是默认的 @Transactional：

~~~
// A
@Transactional
public void main() {
    orderMapper.insert(o);
    try { b.sub(); } catch (RuntimeException e) { log.warn("忽略"); }
}
~~~

b.sub() 抛了 RuntimeException，被 A catch 住了。

**想一想：** 订单能保存吗？

> 不能。会报 UnexpectedRollbackException，全部回滚。b.sub() 经过了 B 的代理，异常从那里出来时，这个共用的事务已经被标成「只能回滚」。A 再 catch 也没用。如果 sub 是 A 自己的方法，没经过代理，catch 住反而能保存。真想忽略失败，让 sub 用 REQUIRES_NEW，并注意它要多占一个连接。

## 小结

| 失效原因 | 修法 |
| --- | --- |
| 本类里自己调自己 | 移到另一个 Bean，或用 TransactionTemplate |
| 异常被 catch 掉了 | 再抛出去 |
| 抛的是受检异常 | rollbackFor = Exception.class |
| 换了线程 | 见 S04 |
`,
  terms: { "代理": "Spring 生成的对象，包着你的 Service，负责在方法前后开关事务。", "受检异常": "必须写 throws 或 catch 的异常，比如 IOException。", "传播方式": "已经有事务时再进一个事务方法，是合在一起，还是另开一个。默认合在一起（REQUIRED）。" },
  sources: [
    ["Spring Framework：Using @Transactional（只拦截从代理进来的调用、默认回滚规则）", "https://docs.spring.io/spring-framework/reference/data-access/transaction/declarative/annotations.html"],
    ["Spring Framework：Transaction Propagation（UnexpectedRollbackException、REQUIRES_NEW）", "https://docs.spring.io/spring-framework/reference/data-access/transaction/declarative/tx-propagation.html"]
  ]
});
