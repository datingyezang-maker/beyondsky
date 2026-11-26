# BeyondSky 本地 MySQL

已确认目标：`localhost:3307`，数据库 `BeyondSky`，用户名 `root`。

## 配置

本项目根目录的 `.env` 保存真实连接配置，已加入忽略规则。`.env.example` 为无密码模板。

```dotenv
ACCOUNT_STORAGE=mysql
MYSQL_HOST=localhost
MYSQL_PORT=3307
MYSQL_DATABASE=BeyondSky
MYSQL_USER=root
MYSQL_PASSWORD="在此填写本地密码"
```

密码含 `#`、空格等字符时请保留引号。不要提交 `.env`，也不要把密码写进命令行参数。

## 命令

```powershell
npm.cmd run db:check
npm.cmd run db:init
npm.cmd run db:migrate-json
npm.cmd run test:mysql
npm.cmd start
```

- `db:check`：仅验证数据库连接，不改数据。
- `db:init`：在指定数据库创建缺失的数据表，不删除现有表。库不存在时尝试创建指定库，需要相应权限。
- `db:migrate-json`：从 `data/accounts.json` 导入尚不存在的账号，连同角色与设置一起迁移；相同 ID 或账号名跳过，保留原 JSON 文件。
- `test:mysql`：执行真实数据库持久化测试，创建带随机 ID 的测试账号；结束时仅清理该测试创建的记录。
- `start`：按 `.env` 的存储方式启动。MySQL 模式连接失败时停止启动，不会静默切换回 JSON。

## 表结构

| 表 | 内容 |
| --- | --- |
| `beyondsky_accounts` | 账号、显示名、scrypt 盐与密码哈希、当前角色 |
| `beyondsky_characters` | 角色归属、名字、外观 JSON、最近庭院 |
| `beyondsky_settings` | 声音、画质、个人简介 |

SQL 定义位于 `db/schema.sql`。采用 InnoDB、utf8mb4、参数化查询和事务写入，依赖支持 JSON 类型的 MySQL 版本。

登录会话、多人房间与聊天仍在内存；心情、心愿和信件等私人记录仍按账号保存在浏览器。本轮迁移范围是账号、角色与个人设置。

## JSON 模式

将 `.env` 中 `ACCOUNT_STORAGE=json` 可显式使用原 JSON 存储。两个存储方式之间不会自动双向同步。测试默认使用隔离的 JSON 临时存档，真实 MySQL 测试通过 `test:mysql` 单独运行。

## 当前验证状态

已连接本机 MySQL 5.7.44，完成三张数据表初始化。旧 JSON 存档没有账号需要导入，原文件保留。真实 MySQL 持久化测试已通过，覆盖中文角色、外观 JSON、设置、房间更新和重复账号事务回滚；测试账号已清理。原七项回归测试也已通过。

本地游戏服务已切换为 MySQL 模式。账号、角色与个人设置的新写入进入 `BeyondSky` 数据库；浏览器中的私人记录仍按原方式保存。
