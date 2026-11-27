# 开源参考与素材说明

0.4.0 补充：该版本采用独立的“云衣来客”轮廓，新增月门、竹林、莲花、斗拱与心愿灯。见[历史美术规范](./docs/archive/东方像素美术规范.md)。下方是该版本维护时的技术参考记录。

本轮查阅日期：2026 年 11 月 24 日。目标是将天外天调整为明亮、东方庭院主题的体素 3D 世界。

## 查阅的 GitHub 项目

### minecraft-threejs-clone

- 地址：https://github.com/dgreenheck/minecraft-threejs-clone
- 查阅文件：`scripts/worldChunk.js`、`scripts/blocks.js` 与 README。
- 参考点：方块地形的组织方式、按方块类型组织实例渲染、最近邻像素纹理过滤、分层草地与树冠的表现。
- 本轮没有确认其整体代码和素材的可复用授权，因此没有复制该仓库代码、贴图或模型。天外天的场景布局、实例批次、地面纹理及角色均重新实现。

### Voxelize

- 地址：https://github.com/voxelize/voxelize
- 查阅内容：README 中的浏览器多人世界、方块与实体组织及客户端/服务端结构。
- 仓库标注代码为 MIT；README 另列 Pixel Perfection 素材为 CC BY-SA 4.0，代码许可与美术素材许可不能混为一谈。
- 参考点：把角色、方块与多人同步分开组织。当前没有引入其 Rust 服务端或复制其素材，继续使用天外天已有 Node.js 实时服务。

### noa

- 地址：https://github.com/fenomas/noa
- 查阅内容：README 与实体位置、网格和物理组件的说明。
- README 标注 MIT，使用 Babylon.js 渲染。
- 参考点：实体数据与表现分离、平滑移动。当前保留 Three.js，没有引入 noa 或 Babylon.js。

## 实际使用的依赖

- Three.js 0.180.0：MIT，安装包来自 npm；授权文件复制到 `public/vendor/THREE-LICENSE.txt`。
- OrbitControls 来自同一 Three.js 安装包。
- 新场景不使用 CDN，不加载上述参考项目的外部贴图。

## 本项目新制作的素材

- `public/voxel-scene.js` 中的草地、泥土、石块、木头、树叶等使用确定性的 16×16 数据纹理，采用最近邻采样。
- 方块角色、表情、发型、眼镜与花朵配饰使用程序生成的立方体。
- 木亭、书楼、树木、水池、桥、花草、云与远山由程序布局。
- 侧栏头像 SVG 与场景地标标签由本项目生成。
- 未使用 Minecraft 的原版贴图、角色皮肤、商标或音频。

## 本轮选择

保留已有技术结构，参考体素项目的表现方法，在 Three.js 上独立实现庭院。这样可以保留多人聊天和私人记录，同时避免为一次画风调整迁移整套游戏引擎。
