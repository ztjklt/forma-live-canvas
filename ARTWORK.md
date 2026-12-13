# Forma 示例素材

## 《河岸的周末》和本地素材库

[插画库](./src/art.js)使用原创 SVG 构图，包含城市、骑行、人工智能、协作、创作、隐私、学习与环境八个主题。清透和夜幕使用彩色版，手绘使用对应钢笔淡彩版。手绘边框和连线在 [Sketch.jsx](./src/Sketch.jsx) 以节点标识和坐标确定笔迹。[情绪贴纸](./src/Media.jsx)与[庆祝奖杯 GIF](./public/art/celebrate.gif)为原创图形。折线、环形和条形图由 [Series.jsx](./src/Series.jsx) 根据提纲绘制。

手绘中文使用 [霞鹜文楷 Medium](https://github.com/lxgw/LxgwWenKai) 的网页子集，见 [SIL OFL 1.1](./src/fonts/OFL.txt)。未覆盖的字会回退至系统字体。图标来自 [Lucide](https://lucide.dev/license)。自选图片和原访谈的两张图在各风格下保留原图。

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
