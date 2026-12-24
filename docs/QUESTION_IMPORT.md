# Geometry JSON import / 题图导入

The public edition runs locally without an AI API, private account or upload endpoint. A reference image can be previewed on-device. Prepare a geometry JSON file using your own measurements or a separate tool, then choose 题图导入 → 从文件或数据导入. Review the preview, then confirm to generate the folding model. Do not commit private photos, copyrighted worksheets, or personal information.

## 支持范围

- 标准展开图：正方体、长方体、正棱柱、正棱锥、正棱台；保留原面片排列和面、棱、顶点上的文字。
- 标准曲面：圆柱、圆锥、圆台使用代表性展开。竖直高与母线严格区分。
- 组合：2–3 个完整面相接的标准部件；延用组合展开工作台。
- 不规则凸多面体：4–40 个顶点、4–24 个凸平面。支持切角长方体及其他明确给定几何的凸多面体。凹口、内腔、非共面或非流形面组会被拒绝，不会被改成凸包。
- 对于已有展开图的多面体，提供各面的平面坐标及与立体顶点的对应；校验面片尺寸和最终重合。只有立体图时，后台 Worker 在本地查找至多两种通过检查的展开方式。

## 模型数据

基础字段：`version:1`、`title`、`source:net|solid|unclear`、`target`、`sides`、`base`、`height`、`width`、`topBase`、`dimensionsSource:marked|relative`、`confidence:high|medium|low`、`notes`、`faces`、`parts`。不清楚或不唯一的隐面和切口必须先确认。

标准展开面：`{id,label,role,points,vertexLabels?,edgeLabels?}`。坐标为消除透视的二维实际长度，x 向右、y 向下。每个面的点按周界顺序，`edgeLabels[i]` 对应点 i 到下一点的边。不是照片像素坐标。相邻边必须精确一致。

`target:polyhedron` 时增加 `polyhedron:{vertices,vertexLabels?,faces,variant?}`。顶点为三维坐标。面为 `{id,label,vertices,points?,edgeLabels?}`，其中 `vertices` 为顶点下标。若是原题展开图，各面都需给出与下标顺序一致的二维 `points`；仅有立体则省略。不得凭空补全题目未给的精确尺寸。

骰子 `options:[{label,top,front,right}]` 引用面 ID。正面指常见透视图左侧可见的面，右面为右侧可见面。所有数字均为普通标记，不默认对面和为 7。只有完整正方体展开图能使用此自动检查。三面顺序按右手坐标系检验；纸张有标记的一侧折在外面，避免镜像答案。

## 限制与验证

“面位置可行”仅证明三个面能通过刚体旋转到指定位置。数字、箭头或花纹在单个面内的方向没有编码，必须继续核对，不能据此宣称整项正确。单张透视图也不能保证唯一恢复被遮挡的结构。

展开搜索有界，并检查平面重叠、最终闭合及离散运动采样。没找到不代表数学上不存在；采样不等于连续路径的完备无碰撞证明。球面不能无拉伸地精确展平，不提供假的球体展开。

引擎变更时的有意义回归包括：11 类正方体展开图各自恰有 24 个合法朝向、印字面外向、相对面和镜像排除、切角模型的 10 顶点/15 棱/7 面闭合、原展开图重建、点棱别名合并、对照照片不外传、保存恢复，以及折叠固定取景范围。只新增题目数据时检查该题，不重复这些全站检查。
