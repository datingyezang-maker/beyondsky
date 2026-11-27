# 天外天 · 山间世界

当前开发分支集中重构主世界。客户端入口和正式资源在 `public/`，后端入口为 `server.mjs`，Blender 工具在 `tools/blender/`，本地源工程与视觉参考在 `art-source/`，实拍验收在 `art-review/`。[第一阶段计划](./PLANS.md) · [资源清理记录](./docs/architecture/phase-one-cleanup.md) · [旧版像素风文档](./docs/archive/像素3D版本说明.md)

0.7.0 新增 96×72 大地图、八个实体模块地标、自动前往入口与北京时间每六小时一季的环境循环。按 M 打开八境图，详情见 [四季与大地图说明](./docs/gameplay/四季与大地图说明.md)。

现已接入本地 MySQL 存储，目标库 `BeyondSky`。启动前在 `.env` 配置数据库密码，执行 `npm.cmd run db:init`；旧账号可执行 `npm.cmd run db:migrate-json` 迁移。详见 [MySQL配置说明](./docs/deployment/MySQL配置说明.md)。

0.5.0 恢复明亮方块像素风，新增注册登录、账号角色存档、角色选择、大厅、独立全屏地图与个人设置。请先阅读 [游戏系统说明](./docs/gameplay/游戏系统说明.md) 了解当前页面流程、启动方式和数据存储。下方旧版说明仅供基础功能参考，账号与角色现在保存在本地服务端，私人记录仍按账号保存在浏览器。

## 玩家统计后台

在服务端 `.env` 中用 `ADMIN_USERNAME` 指定唯一的管理员游戏用户名。若该账号已存在，使用原密码登录；若尚未创建，在项目目录运行 `npm.cmd run admin:setup`（Linux 使用 `npm run admin:setup`），在终端输入密码。保留名无法通过普通注册创建。修改配置后重启服务，再访问 `/admin`，也可以登录后从大厅的「统计后台」进入。

后台按北京时间显示登录趋势、近期登录、实时在线及设备类型。历史从部署后开始记录。MySQL 模式启动时创建 `beyondsky_sign_ins` 表，JSON 模式保存到 `data/sign-ins/`。设备按浏览器标识及触屏信息估算。

首次运行请先执行 `npm.cmd install --cache .npm-cache`，再执行 `npm.cmd start`；也可双击 `启动天外天.cmd`。下方为原基础功能说明。

可交互庭院，包含人物创建、真实多人房间、公共聊天与私人记录。使用 HTML/CSS/JavaScript、Three.js 与 Node.js 内置 HTTP 服务。

## 本地运行

需要 Node.js 22 或更新版本。在本目录运行：

```powershell
node server.mjs
```

打开 http://localhost:3000 。也可双击 `启动天外天.cmd`。

Windows PowerShell 如限制 npm 脚本，可直接使用上面的 Node 命令，或使用 `npm.cmd start`。

## 联机体验

1. 创建人物，进入庭院。
2. 打开另一个浏览器窗口或隐身窗口，创建第二个人物。
3. 两边进入同一个主世界，可以看见对方移动、挥手、坐下、喝咖啡与发言。
4. 点击院中石板地面移动；聚焦场景后也可用方向键。可活动范围是场景横向 12%～88%、纵向 53%～86% 的区域。

默认仅监听本机。需要同一局域网跨设备体验时，在 PowerShell 中运行：

```powershell
$env:HOST = '0.0.0.0'
node server.mjs
```

其他设备访问运行电脑的局域网 IP 与 3000 端口。网络和系统防火墙需要允许访问。跨设备请使用主机地址；localhost 链接只指向访问者自己的设备。

## 已实现

- 自绘 SVG 动漫庭院、Q 版角色、桌面与手机布局。
- 昵称、发型、发色、衣裳、肤色与配饰调整。
- 本地照片预览和中央区域颜色采样，原始照片不上传、不持久保存。
- 主世界只有一个，应用不设人数上限。商K与许愿树各有独立的公共场景。实时同步使用 SSE，并支持 HTTP 轮询回退。
- 移动、打招呼、坐下、喝茶、公共文字聊天、断线重入。
- 本浏览器对指定会话屏蔽。
- 私人心情记录、心愿、时间信件、书写草稿，以及记录删除与 JSON 导出。
- 三分钟呼吸引导、可切换的合成风声、古诗阅读、临时放下心事。

## 明确的 MVP 边界

- **照片未接入 AI 识别或完整卡通人物生成**，目前是照片取色辅助捏人。
- 忘忧阁是私人书写，未接入 AI 对话。
- 多人数据保存在服务内存；重启后公共聊天清空，用户重新入院。
- 私人记录保存在当前浏览器的 localStorage，未加密、不跨设备同步。时间信件依赖设备时间，没有外部通知与强制加密封存。
- 尚未实现账号、长期身份、平台举报处理、好友、邀请确认、物理碰撞、庭院装修和线上部署。
- 房间名称用于分组，不是访问密码。昵称与外观属于公共信息。
- 当前适合本机和可信局域网体验；公开上线前需补充身份认证、HTTPS、内容治理和容量验证。
- 实际并发规模由部署资源、网络和客户端性能决定。

## 验证

```powershell
node --test tests/*.test.mjs
node --check server.mjs
node --check public/app.js
node --check public/world3d.js
```

测试覆盖主世界统一入场、超过旧 20 人上限的连接、事件同步、场景隔离、移动范围、聊天限频、离开通知与鉴权。

## 文件

- `server.mjs`：HTTP 静态资源与实时房间服务。
- `public/app.js`：交互、角色、联机与本地记录。
- `public/style.css`：自适应界面。
- `public/assets/`：自绘 SVG 场景、品牌图标。
- `tests/server.test.mjs`：服务端集成测试。
- `天外天-项目背景与创意方案.md`：产品背景与后续规划。

## 实时 3D 重构

查看[工程诊断与资源管线](./docs/architecture/overgrown-refactor.md)和[第三方资源登记](./THIRD_PARTY_ASSETS.md)。
