defineLesson("ops", "P06", {
  title: "磁盘满了、文件打不开：文件名和打开的文件是两回事",
  focus: "lb, v2, stock, you, log",
  flows: [
    { name: "调用完不关，句柄用光了", hint: "网络连接和文件都占句柄", steps: [
      { at: "v2, stock", label: "场景：越跑越多的连接", text: "新版本调库存接口，读完响应没有关闭输入流。平时没事，跑了几天，所有请求一起报错。②–④ 看原因，⑤ 是修法。" },
      { go: "v2>stock", label: "每次调用占一个句柄", text: "打开一个文件、建一条网络连接，内核都给进程一个编号，叫文件描述符（句柄）。没关闭，这个编号就一直被占着。", set: { v2: "句柄越来越多" } },
      { at: "v2", label: "到了上限", text: "每个进程能同时持有的句柄有上限。到了上限，再打开任何东西都报 Too many open files。", set: { v2: "句柄满了" } },
      { go: "lb>v2", label: "新请求也进不来", text: "接收一个新连接也要占一个句柄，所以连和库存接口无关的请求都失败了。实测还发现：连加载 Java 的类库都失败了。" },
      { at: "v2", label: "修：用完一定关", text: "这一步是修法。用 try-with-resources 关闭流和连接，HTTP 客户端共用一个（Y06）。排查时看 /proc/进程号/fd 里有多少个、指向哪里。", set: { v2: "" } }
    ] },
    { name: "删了大日志，磁盘空间没回来", hint: "删掉的是名字，文件还开着", steps: [
      { at: "you, log", label: "场景：磁盘 95%", text: "告警说磁盘快满了。你一看是 app.log 有 20GB，直接 rm 掉了。②–④ 看原因，⑤ 是修法。", set: { log: "app.log 20GB" } },
      { go: "you>log", label: "rm 删掉的是名字", text: "目录里看不到这个文件了，du 算出来也没有它。", set: { log: "名字没了" } },
      { at: "log", label: "df 还是 95%", text: "文件的内容要等到最后一个打开它的进程关掉，内核才回收。实测：删掉一个还开着的 500MB 文件，已用空间一点没变。", set: { log: "名字没了，空间还在" } },
      { at: "v2", label: "程序还在往里写", text: "应用一直开着这个文件。/proc/进程号/fd 里能看到它，后面标着 (deleted)。" },
      { go: "you>log", label: "修：清空，不要删除", text: "这一步是修法。先清空 : > /proc/进程号/fd/编号（已经删了的），或者以后直接 : > app.log。实测清空后空间立刻回来。长期靠日志框架自己按大小滚动。", set: { log: "已清空" } }
    ] },
    { name: "空间还有，却写不进新文件", hint: "文件个数也有上限", steps: [
      { at: "log", label: "场景：大量小文件", text: "程序每处理一条消息就写一个小文件，从来不清理。某天报 No space left on device，可 df 显示还剩很多空间。", set: { log: "" } },
      { at: "log", label: "每个文件占一个 inode", text: "文件系统除了存内容的空间，还有一张记录每个文件的表，每个文件占一项，叫 inode。它的数量在建文件系统时就定了。" },
      { at: "log", label: "表满了，再小也写不进", text: "实测：一块只有 200 个 inode 的小磁盘，空间还剩 50M，第 200 个文件就写不进去。用 df -i 才看得出来。", set: { log: "inode 用光" } }
    ] }
  ],
  body: `
**这一课只讲一件事：进程打开一个文件或连接，内核就给它一个句柄；句柄没关，就一直占着名额和空间。目录里的文件名只是一个指向，删掉名字不等于删掉文件。**

## 先看一个问题

两件事都发生在同一个周末：

1. 应用开始大量报 Too many open files，重启就好，过几天又来。
2. 磁盘告警，删掉了 20GB 的日志，df 显示**一点没变**。

一个是「打开得太多」，一个是「删了没用」，其实是同一个机制。

## 第一步：句柄是什么

硬件底图 L07 讲过：进程打开文件后，内核给它一个小整数，之后读写都用它，这就是**文件描述符**，也常叫句柄。网络连接也是用它，所以 L07 说「一切皆文件」。

~~~
 目录：app.log ──指向──▶ 文件本身（内容、大小）◀──句柄 7── Java 进程
                                                ◀──句柄 3── tail -f
~~~

文件本身被谁指着，内核都记着。目录里的名字是一个指向，每个打开它的进程手里的句柄也是。**所有指向都没了，内核才真正释放它。**

## 第二步：句柄用光

[[flow:0]]

每个进程能同时持有的句柄数有上限，分**软上限**和**硬上限**：普通进程默认只用到软上限，但可以自己把软上限往上调，最多调到硬上限。

本机实测（JDK 21），打开文件只开不关：

| 设置 | 打开到第几个失败 |
| --- | --- |
| 软、硬上限都设成 256 | 第 253 个 |
| 只把软上限设成 256，硬上限 20000 | 第 19997 个 |
| 同上，加 -XX:-MaxFDLimit | 第 253 个 |

第二行没有停在 256，是因为 **Java 启动时会把软上限自动调到硬上限**（-XX:+MaxFDLimit 默认开着）。所以排查 Java 的问题，要看的是这个进程实际生效的上限：cat /proc/进程号/limits 里的 Max open files，不是你在终端里敲 ulimit -n 看到的那个。第 253 个失败，说明前面成功打开了 252 个，另外 4 个是 Java 自己早就占着的（标准输入、输出、错误和类库文件等）。

句柄满了以后，失败的不只是你的代码。实测里，再去建一条网络连接，连 Java 要加载的网络类库都打不开，报 UnsatisfiedLinkError。

**想一想：** 把上限调到 100 万，问题就解决了吗？

> 只能晚一点出事。如果是代码打开不关，句柄会一直涨，上限再大也会用完，而且每个打开的连接还占着对方的资源。先看 /proc/进程号/fd 里的东西指向哪里：大量指向同一个对方地址的 socket，就是连接没关；大量同一个文件，就是文件没关。上限调大是对的（高并发本来就要很多连接），但不能代替修代码。

## 第三步：删了名字，空间没回来

[[flow:1]]

本机实测：一个 Java 进程往 500MB 的文件里写，开着不关。

| 动作 | df 显示的已用空间 |
| --- | --- |
| 写之前 | 14602 MB |
| 写完 | 15102 MB |
| rm 删掉文件 | 15102 MB（没变） |
| 清空 /proc/进程号/fd/编号 | 14602 MB |

du 和 df 对不上，往往就是这个原因：du 按目录里的名字一个个加，df 看的是文件系统实际占了多少。找出这种文件：

~~~
ls -l /proc/*/fd 2>/dev/null | grep deleted
~~~

以后清日志，用 : > app.log 清空内容，不要 rm。长期的办法是让日志框架自己滚动：按大小或按天切一个新文件，老的压缩或删掉，它会自己关掉旧文件再打开新的。

## 第四步：inode 用光

[[flow:2]]

| 报错 | df -h | df -i | 原因 |
| --- | --- | --- | --- |
| No space left on device | 满了 | 还有 | 空间用完 |
| No space left on device | 还有 | 满了 | inode 用完，文件太多 |

同一句报错，两种原因，要两个命令一起看。

## 用到工作里

1. 报 Too many open files：先 cat /proc/进程号/limits 看实际上限，再 ls /proc/进程号/fd | wc -l 看用了多少，再看指向哪里。
2. 磁盘满：du 和 df 一起看。对不上，就找 (deleted)。
3. 清日志用清空，不用删除。生产环境的日志一定要配滚动。
4. 程序会生成大量小文件的，要有清理任务，并且监控 df -i。

## 练习

先自己想，再点开看答案。

### 练习 1

~~~
public int getStock(String item) throws IOException {
    HttpURLConnection c = (HttpURLConnection) new URL(BASE + item).openConnection();
    BufferedReader r = new BufferedReader(new InputStreamReader(c.getInputStream()));
    return Integer.parseInt(r.readLine());
}
~~~

**想一想：** 这段代码会不会让句柄越来越多？怎么改？

> 会。流没有关，连接就不能放回去复用，底层的 socket 一直占着句柄，等垃圾回收碰巧收走才可能释放。改成 try (BufferedReader r = …) { … }，用完就关。更好的是改用共用的 HttpClient（Y06），它会管理连接的复用和关闭。

### 练习 2

磁盘满了，你用 logrotate 把 app.log 改名成 app.log.1 再压缩删除，新的日志写进新建的 app.log。可是空间还是没回来，而且新的 app.log 一直是空的。

**想一想：** 为什么？

> 改名不影响已经打开的句柄。Java 进程手里的句柄还指着原来那个文件（现在叫 app.log.1，后来又被删了），所以它一直往那个已删除的文件里写，新建的 app.log 没人写，空间也回不来。要么用 logrotate 的 copytruncate（复制一份再清空原文件），要么让日志框架自己滚动，要么通知应用重新打开日志文件。

### 练习 3

一个清理脚本在终端里手动跑一切正常，放进 cron 每天凌晨跑，就报 java: command not found。

**想一想：** 为什么？怎么改？

> cron 启动脚本时不会读你登录时的配置，PATH 很短，通常没有 Java 的目录；工作目录和运行用户也可能和你在终端里不一样。改法：脚本里用 Java 的完整路径，用 cd 切到需要的目录，需要的环境变量在脚本开头写明。放进 systemd 服务也一样，要在服务配置里写清楚环境变量、工作目录和运行用户。

## 小结

- 打开的文件和网络连接都占句柄，用完不关就会用光，报 Too many open files。
- Java 会把软上限调到硬上限，看 /proc/进程号/limits 才准。
- 删掉的是名字；还有进程开着，空间就不回收。清日志用清空。
- No space left on device 也可能是 inode 用完了，用 df -i 看。
`,
  terms: { "文件描述符": "进程打开文件或连接后，内核给它的一个小整数，之后读写都用它。也叫句柄。", "软上限 / 硬上限": "每个进程能同时打开的句柄数。进程默认受软上限限制，可以自己调高，但不能超过硬上限。", "(deleted)": "/proc/进程号/fd 里的标记：文件名已经删掉，但这个进程还开着它。", "inode": "文件系统里记录每个文件的一项。数量在建文件系统时就定了，用完了即使还有空间也建不了新文件。", "日志滚动": "按大小或时间把日志切成新文件，旧的压缩或删除，由日志框架负责关闭和重新打开。" },
  sources: [
    ["Linux man-pages：getrlimit(2)（RLIMIT_NOFILE、软上限与硬上限）", "https://man7.org/linux/man-pages/man2/getrlimit.2.html"],
    ["Linux man-pages：unlink(2)（还有进程打开时，文件在最后一个描述符关闭前一直存在）", "https://man7.org/linux/man-pages/man2/unlink.2.html"],
    ["Java 21：java 命令（-XX:-MaxFDLimit，默认把软上限调到硬上限）", "https://docs.oracle.com/en/java/javase/21/docs/specs/man/java.html"],
    ["systemd.exec（LimitNOFILE、服务的环境变量和工作目录）", "https://www.freedesktop.org/software/systemd/man/latest/systemd.exec.html"],
    ["logrotate(8)（copytruncate）", "https://man7.org/linux/man-pages/man8/logrotate.8.html"]
  ]
});
