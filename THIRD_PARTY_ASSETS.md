# 第三方资源登记

| 来源 | 使用范围 | 授权与署名 |
|---|---|---|
| Three.js 0.180.0 | 浏览器运行时，用 npm 锁定版本 | MIT。随本地运行库复制上游 LICENSE。 |
| Google Draco glTF 解码器 | 两个原版角色的 GLB 加载及隔离的本地截图工具，来自锁定的 Three.js 包 | Apache 2.0。构建时随解码器复制[许可证文本](./tools/blender/DRACO-LICENSE.txt)。[上游许可证](https://raw.githubusercontent.com/google/draco/gltf_2.0_draco_extension/LICENSE) |
| Blender Studio OVERGROWN 开屏场景，blender-5.3-splash.blend | 从源文件提取 `CH-raccoon`、`CH-hedgehog`，保留原对象集合并导出本地 GLB 基线。另有桥体验证。 | © Blender Foundation。官方下载页标注 CC BY，Blender Studio 条款说明默认版本为 CC BY 4.0。署名须保留出处和修改说明。[官方文件](https://studio.blender.org/blog/blender-5-3-splash-screen-study/) · [授权条款](https://studio.blender.org/terms-and-conditions/) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |

本地验证产物记录

- 作者来源为 Blender Studio 的 OVERGROWN 开屏场景。
- 桥体从源集合导出为 GLB。导出期间未修改原始 Blender 文件。
- 两份独立角色工程经由库追加产生，未减面的基线 GLB 和浣熊适配试验存于 Git 忽略的本地验证目录。游戏使用的 [浣熊 GLB](./public/assets/models/overgrown-raccoon.glb) 按区域保留源毛束，烘焙原着色器的毛发基础色并沿用源网格和法线，使用 Draco 与 WebP 压缩。文件 SHA-256 为 `D9E54A6482F2D70624C8D8A71EF31F0BFD87EF6EE14EEE919527ECA3A7E7A477`。
- 浣熊的游戏骨骼和动作由 BeyondSky 在原版网格上补建，保留并映射源顶点变形权重，追加缺失权重。独立工程保留 Blender 原始角色网格及原始着色。
- [刺猬 GLB](./public/assets/models/overgrown-hedgehog.glb) 保留原版身体、眼睛、刺、针织帽及帽绒，使用原着色颜色和针织法线。技术改动包括分区保留毛束、着色烘焙、补绑及新增游戏动作。文件 SHA-256 为 `1199CA3F36A03458DB4BC5D51187FA57DF1F497560F80F980C0B59AAE69D22ED`。
- [低面数浣熊](./public/assets/models/overgrown-raccoon-resident.glb)和[低面数刺猬](./public/assets/models/overgrown-hedgehog-resident.glb)从已绑定的原版网格派生，分区保留原毛束并进一步减面。沿用上游原版着色烘焙和配饰，以及 BeyondSky 补绑和制作的动作。用于主世界居民、远端玩家和移动视口。
- 游戏门户页提供 [美术鸣谢页面](./public/art-credits.html)。
- 正式游戏依赖继续以项目锁文件和实际发布资源清单为准。
