# 织语示例素材

## 松烟

[首页](./previews/织语-松烟首页.png)保留居中的织结、声纹山峦和单张输入卡。[14 秒动效演示](./previews/织语-织结与题字.mp4)展示开场、重播和底角互动。开场时，朱砂点从左侧山纹穿出，沿原图不对称的断口绕成墨绿织结，再落成右下角的方印。首页使用透明底，桌面应用图标仍保留原图的墨绿底色。「织语 VoxWeave」按[自绘笔画](./src/signaturePaths.js)依次书写，离线也能显示。

移动指针可抬起山脊或拨动水纹。点击织结或聚焦后按回车、空格，可以重播题字并向两侧送出波纹。左下朱帆随波起伏，右下飞鸟借风抬升，窗口空间不足时自动收起。关闭应用动效或启用系统的减少动态效果后，首页直接显示写完的静态标志和风景。所有动效在本机绘制，不读取麦克风。

[切换风格](./previews/织语-风格切换.mp4)时，首页的五张场景卡依次散开。雾气从边框内外向四边聚拢，插画、底色、圆角和选中标记一起显现。画布上的配图卡会沿着实际轮廓凝出边框，标题保持清晰。连续点选会从当前画面接着变化，文字和按钮仍可操作。风格库、画布和讲者工作台的预览都使用这套转场。关闭动效或启用系统的减少动态效果后，图片直接切换。

编结图标、五种场景插图和纸纹取自同一张参考图。默认采用米白纸面、墨绿线条、宋体标题和朱砂点色。每个画布节点按标识绘制两道轮廓，连线的起点和终点跟随节点。

### 松烟演示

打开示例画布「河岸的周末」，按 F 进入[全屏演示](./previews/织语-画布演示动效.mp4)。在[全景](./previews/织语-声纹画布.png)中按方向键切换话题，点击内容卡片看特写，按 0 回到全景。朱砂点沿当前连线行进，山形随镜头升降。原话、问答和图表各有不同的出场节奏。展示数据时，山纹退到下沿，收起装饰性的日轮。

讲者工作台的预览和观众画面分别播放。选片不会提前改变投影，确认切换后观众才看到新画面。关闭「视觉与素材」中的「播放动效与 GIF」，或在系统中选择减少动态效果，可以保留静态山纹。声纹由本机绘制，随切换和指针动作变化，无需麦克风权限。导出全景图和内置回放视频沿用原有排版，不包含现场声纹动效。

[本地图册](./src/inkArt.js)的 36 幅主题插画和 48 幅人物来自六张用内置图像工具制作的图集，切分为 WebP 随应用打包。每种表情或动作有三种人物，按原句稳定选择，同一句话在投影或回放时保持一致。选择规则见[视觉引擎选图](./视觉引擎选图.md)。

## 《河岸的周末》和本地素材库

[插画库](./src/art.js)使用原创 SVG 构图，包含城市、骑行、人工智能、协作、创作、隐私、学习与环境八个主题。清透和夜幕使用彩色版，手绘使用对应钢笔淡彩版。手绘边框和连线在 [Sketch.jsx](./src/Sketch.jsx) 以节点标识和坐标确定笔迹。[情绪贴纸](./src/Media.jsx)与[庆祝奖杯 GIF](./public/art/celebrate.gif)为原创图形。折线、环形和条形图由 [Series.jsx](./src/Series.jsx) 根据提纲绘制。

手绘中文使用 [霞鹜文楷 Medium](https://github.com/lxgw/LxgwWenKai) 的网页子集，见 [SIL OFL 1.1](./src/fonts/OFL.txt)。未覆盖的字会回退至系统字体。图标来自 [Lucide](https://lucide.dev/license)。自选图片保留原图。原访谈的两张内置图在松烟模式下对应雕塑与轻舟版画。

## 《AI 与创造力》

原访谈的两张插图均用内置图像生成工具制作，未调用备用 CLI。图像模型没有绘制界面文字、图表或连线，界面由 React、CSS 和 SVG 渲染。以下保留两次生成时的完整提示词。

## 主图

[蓝色雕塑](./public/art/muse.png)

Create a striking high-end editorial art print, landscape aspect 3:2, full bleed, an iconic surrealist mixed-media photocollage for an arts journal about AI and human creativity. A single very beautiful oversized classical white marble female Greek statue head in right-facing side profile, its serene elegant face beautifully sculpted in sunlight, intricate sculpted hair dissolving and breaking into many tiny ultramarine blue square pixels drifting towards the LEFT. Bold, lucid cobalt blue shadows with a halftone printed grain. Behind the head an oversized pure rich International Klein blue circular disk offset left like an abstract sun on a very light pale icy blue paper background. Very fine graceful orbital electric blue threads arc towards the right of the head, and a couple tiny crisp vivid vermilion orange dots like little planets as restrained secondary accents; a few bright blue four-point sparkle stars. Clean minimal Swiss editorial collage, analog screenprint grain, strong graphic contrast, beautiful controlled negative space, no visible border, graphic shapes create an instantly recognizable silhouette. Center the head slightly left of the horizontal midpoint, show the entire forehead, nose and chin, close-up large head occupies most of image height, neck cropped at bottom. Composed for a small thumbnail. NO typography, NO letters or text, NO labels, NO mockup, NO watermark, NO robots, NO UI, no dark background.

## 图片节点

[湖上落日](./public/art/lake.png)

Ultrawide panoramic full-bleed fine art print, 2.25:1 landscape composition, no border or text. A beautiful contemporary Japanese woodblock print meets grainy soft gouache landscape, looking across a luminous warm peach lake at sunrise. A large bright vermilion round sun in a pale apricot atmospheric sky sits a little to the right of center. Many layered hazy ultramarine and periwinkle blue mountain ranges recede on both sides in undulating graceful silhouettes, intense dark cobalt cliffs lower left and blue land lower right frame the warm peach sunlight reflected in the middle of the water. A single tiny dark silhouette of a person paddling a small boat at center of the calm sunlit lake. Atmospheric, minimalist and very striking, gorgeously textured handmade screen print, saturated two-color contrast, intelligent spacious composition as in a Japanese travel poster, picture only. No typography, no text, no signs, no frames, no logos, no people in foreground. Keep the sun and boat near center vertically for wide crop.

## 访谈音轨

[92 秒的合成对话](./public/art/interview.mp3) 由 macOS 的 Tingting 和 Reed 中文语音合成。人物和数据均为虚构，供内部原型试听。图标使用 lucide-react。
