# 产品部工作看板 Orbit

使用 Node.js 24，在项目根目录用 Bash 为每位成员创建独立账号。将示例姓名换成唯一的账号名，按提示输入 12 至 256 个字符的密码。

```bash
read -rs -p "Password: " pass
printf "%s" "$pass" | node accounts.mjs "Alex Chen"
unset pass
node server.mjs
```

打开 http://127.0.0.1:4317 登录。所有已建账号共享读写权限，首页自动按当前登录账号筛选。右上角 Sign out 可退出，会话 8 小时后或服务重启时失效。数据与加盐密码摘要存放在 board.sqlite，妥善保护此文件。只监听本机，供本机浏览器使用，未接入外部身份平台。旧版离线数据不会自动导入。

- 在 My day 点 New task，选择 Development 或 Improvements，填入标题、负责人和日期。首页按浏览器本地日历显示本人今日和逾期的未完成项。点击标题编辑原记录，点 Complete 直接完成。
- 在 Development 或 Improvements 点卡片改阶段，保存后回到对应列。上市和结果阶段仍可有未完成的工作，完成状态单独勾选。
- 在 Products 和 Knowledge 新增记录，填写分类，保存后可按分类和关键词组合查找。每条记录的文件合计上限 10 MB。点文件名打开常见图片、PDF 或纯文本，其他类型下载后打开。

## 验证

Linux x64 环境执行 `pnpm install` 和 `pnpm test`。若系统缺少 Chromium 所需的 NSS 库，先在项目目录执行以下命令解压测试依赖自带的库。

```sh
node -e "require('fs').createReadStream('node_modules/@sparticuz/chromium/bin/al2023.tar.br').pipe(require('zlib').createBrotliDecompress()).pipe(process.stdout)" | tar xf -
LD_LIBRARY_PATH="$PWD/lib" pnpm test
```

测试使用临时数据库，先验证登录、退出、重启持久化和版本冲突，再验证五模块与跨账号待办。截图写入 shots。
