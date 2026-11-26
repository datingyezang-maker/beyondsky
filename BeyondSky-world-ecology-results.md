# 天外天 · 山水场景与生态升级

## 实现范围

- **主世界**保留八处功能入口和原有网络坐标。连续高度场生成山地、坡面和湖岸，溪流穿过地图，四座石桥连接两岸。寻路、地面拾取、角色站立高度和相机使用同一套地形定义。
- **美术**采用 Three.js 的 3D 环境和原有像素人物，新增原创路碑、竹林、红枫、碎石山壁、曲径及差异化的建筑细部。水面采用流动高光、天空色反光和局部涟漪。昼夜光照渐变，春晨有薄雾，季节雨雪与夜灯沿用世界时钟。
- **四个可进入的 3D 场景**均有独立生态配置。主世界按地标和水域布置动物；静心堂试玩加入鸟虫与居民；许愿树庭院加入松鼠、飞鸟、蝴蝶和夜间萤火虫；摸鱼厅增加沿过道活动的招待。
- **生态运行**对飞鸟、昆虫、陆生和水生群组使用不同的活动规则，按场景、天气、昼夜和画质调节。NPC 通过共享的北京时间日程及缓存路线定位，玩家靠近后由服务端检查对话距离。放下池投喂由服务端校验并分发给同场玩家。
- **渲染与调试**复用 Three.js 和原有画质档位。地形分四区提交，动物实例复用，远处活动区休眠。原创 glTF 路碑在首帧后异步加载，使用同一个加载器可读取 GLB。F8 显示生态数量；本机额外支持密度、群组、天气和时段预览，以及路线与活动区叠加。

## 验证

`node scripts/benchmark-scenes.mjs` 的主世界静态样本为夏季约 36,574 个提交三角面、30 个可见网格，冬季约 36,478 个三角面、29 个可见网格。数字不含动态角色、生态、独立 glTF 路碑、阴影和后处理，不能直接换算成 FPS。

自动化用例覆盖四座桥的可走高度、河道绕行、九个功能或场景入口、四个场景的生态更新、NPC 日程及放下池互动同步。原创路碑通过实际 GLTFLoader 解析，MySQL 集成测试通过。浏览器窗口访问授权超时，真机首屏耗时、帧率和长时间 GPU 内存仍需采样。

## 现阶段限制

视觉地形重建优先覆盖主世界。三个独立场景增加了各自的生态，主体建筑沿用原场景。水面反光使用天空色和波纹，尚未做整幅场景镜像。鸟群、鱼群和陆生动物采用轻量规则，尚未实现完整群体避让、独立持久宠物、摄像合影和跨客户端同步每只陆生动物的位置。猫狗抚摸和喂食目前是本地反馈，NPC 日程和放下池投喂由服务端确认。

## 文件清单

- 地形、水面和建筑：`public/mountain-terrain.js`、`public/mountain-meshes.js`、`public/world-layout.js`、`public/navigation.js`、`public/large-landscape.js`、`public/landmark-details.js`
- 生态和音效：`public/ecology-config.js`、`public/ecosystem.js`、`public/habitat-audio.js`
- 场景接入、界面和联机：`public/voxel-world.js`、`public/app.js`、`public/play.html`、`public/game.css`、`public/performance-monitor.js`、`public/seasons.js`、`server.mjs`
- 模型资源与测试：`public/scene-models.js`、`public/assets/mountain-waystone.gltf`、`scripts/prepare-assets.mjs`、`tests/ecosystem.test.mjs`、`tests/voxel.test.mjs`
