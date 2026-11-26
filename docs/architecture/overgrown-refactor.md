# OVERGROWN 实时 3D 重构

## 当前工程基线

- 客户端通过 `public/play.html` 和 `public/app.js` 启动。主 3D 入口是 `public/voxel-world.js`，渲染器为 Three.js 0.180 的 WebGLRenderer，页面与资源由 Node HTTP 静态服务提供。
- 主世界包括忘忧阁、静心堂、摸鱼厅、许愿树、藏书楼、时间信箱、观心台、放下池和我的庭院。静心堂试炼、商K内场和许愿树庭院各有独立构建器。若干地标通过现有入口打开业务面板。
- 客户端有地面拾取、寻路和场景照明、生态更新。现有运行时已切换到三维网格。旧贴片构建路径、旧 SVG、旧 WebP 和历史截图仍可供溯源。
- 服务端入口为 `server.mjs`，账号及存储分别在 `accounts.mjs` 和 `database.mjs`。`db/schema.sql` 管理数据库结构。当前多人实现使用 HTTP 更新及 SSE 事件推送，带轮询回退。保留现有服务和世界坐标，待地图实质迁移时再建立坐标对照。
- 现有[日景](../../art-review/realtime-3d/gallery-autumn-14.png)和[夜景](../../art-review/realtime-3d/gallery-autumn-21.png)为上一版无界面 Edge 运行截图。对应 120 帧采样 P95 为 16.8 和 16.7 毫秒，主要画质差距集中在地形接缝、人物比例、植被细节和街区密度。该组数据只代表当前样板机位。
- 已检查当前跟踪的真实 .env、data、日志、.blend 与压缩包模式；未查到匹配文件。对 .env、data/accounts.json 和日志的路径历史查询也未返回提交。该检查按路径匹配，不能覆盖提交中误写的字符串。

## 目录变更

| 原路径 | 新路径 |
|---|---|
| 四季与大地图说明.md | docs/gameplay/四季与大地图说明.md |
| 游戏系统说明.md | docs/gameplay/游戏系统说明.md |
| MySQL配置说明.md | docs/deployment/MySQL配置说明.md |

README 和文档间链接已更新。本阶段只移动上述文档，新工具集中到 `tools/blender`，本地导出物放在 Git 忽略的 `runtime/asset-preview`。现有前端 URL、后端入口和数据库路径继续使用。暂无文件删除。旧素材还有历史和代码引用，待迁移运行入口时逐项清理。回滚文档与工具可使用本分支的对应提交，当前无数据库迁移。

## 实际资源扫描

桌面源文件 `blender-5.3-splash.blend` 为 336,974,572 字节。使用本机 Blender 5.3.0 后台扫描，[JSON 清单](../../art-review/overgrown-splash-inventory.json)由 bpy 生成。官方说明该下载为简化的预告片开屏镜头。[Blender Studio 开屏场景说明](https://studio.blender.org/blog/blender-5-3-splash-screen-study/)

- 318 个网格对象、305 份网格数据，共约 513 万个源网格三角面。该数值为数据块统计，未计实例展开及修饰器结果。
- 82 个材质、23 张打包图像、136 个几何节点组。浣熊身体毛发单份网格约 175 万三角面。游戏版毛发需要重建或烘焙。
- 角色集合包含浣熊和刺猬。文件中两份 Armature 数据是 7 骨骼的摄影机绑定和 167 骨骼的 skeleton。动作表主要为镜头和零帧动作，无可直接确认的角色行走循环。
- 扫描记录五个 Blender 返回的外部路径无法解析，且禁用自动执行后部分生产驱动报错。以网格静态检查为依据，完整角色变形和原镜头还原仍需进一步验证。
- 桥体集合已本地验证，GLB 为 1,816,200 字节、12 个网格、8,278 个三角面、6 个材质。Blender 提示部分顶点颜色未导出。该产物用于管线验证，正式材质和帧时间尚待测试。

## 复现

在 Windows PowerShell 中设置 Blender 的本机路径。以下示例从源工程生成新的本地桥体校验文件。

```powershell
$env:BLENDER_EXE = 'E:/knowledge/software/blender5.2/blender.exe'
$source = 'C:/Users/40291/Desktop/blender-5.3-splash.blend'
& $env:BLENDER_EXE --background --factory-startup --disable-autoexec $source --python-exit-code 1 --python tools/blender/scan_assets.py -- art-review/overgrown-splash-inventory.json
npm run assets:build -- $source canal-bridge-structure runtime/asset-preview/bridge-check.glb
npm run assets:validate -- runtime/asset-preview/bridge-check.glb
npm run build
npm test
npm run benchmark
```

首个引擎对照采用同一套优化后的桥体、街区及角色 GLB。当前采用 Three.js 运行基线，Babylon.js 对照和正式选型待做。样板之后再扩展正式角色绑定、跨楼层碰撞与寻路、所有功能场景和环境变体。生产部署独立验收。

## 主世界石桥样板

- 原创拱体由 `tools/blender/build_bridge.py` 生成，运行资源为 `public/assets/models/limestone-bridge.glb`。每座桥 288 个三角面，GLB 共 16,780 字节。四座桥共享模型几何与材质，石板图作为桥面材质。
- 主世界通过 GLTFLoader 装入模型，桥面与既有桥位、高度、拾取和寻路继续使用原来的地形数据。模型加载失败时仍保留可通行桥面。地面法线按相同高度函数计算，使相邻片区在同一顶点使用相同坡面法线。
- [日景](../../art-review/bridge-3d/gallery-autumn-14.png)与[夜景](../../art-review/bridge-3d/gallery-autumn-21.png)为无界面 Edge 的实际场景截图。固定桥位各测 120 帧，平均约 54.5 与 60.0 FPS，P95 均约 16.8 ms。此前基线采用茶楼机位，数据用于验收此版本，不能归因为性能变化。
- 已完成服务器 GLB 返回、Three.js 解析、模型尺寸与桥面范围的回归检查。该版仍可看见河岸和道路硬边，桥栏、场景植被和角色仍使用旧网格。

生成与验收命令

```powershell
& $env:BLENDER_EXE --background --factory-startup --python-exit-code 1 --python tools/blender/build_bridge.py -- public/assets/models/limestone-bridge.glb
npm run assets:validate -- public/assets/models/limestone-bridge.glb
node scripts/capture-gallery.mjs art-review/bridge-3d --bridge --profile
```
