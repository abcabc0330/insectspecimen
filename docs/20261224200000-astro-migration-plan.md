# insectspecimen.com → Astro 静态构建 迁移计划（Phase 1）

> 决策：2026-12-24，用户选定「正式迁移到 Astro/Vite 构建管线」。
> 环境已确认：node v24.24 / npm 12.2 / bun 1.3.14 可用；npm registry 经代理(127.0.0.1:7890) 200 可达。

## 现状
- 纯静态：11 个 .html + assets/{css,js,img}；git remote `abcabc0330/insectspecimen` main；CF Pages 项目 `insectspecimen`（GitHub 源，无 build）。
- 域名 insectspecimen.com 已绑 CF Pages（apex+www → insectspecimen.pages.dev）。

## 目标（Phase 1，本阶段只做这些，别一口气全站重写）
1. **Astro 静态工程**（`output: 'static'`，用 bun 构建），产出 `dist/`。
2. **首页** `src/pages/index.astro`：工具矩阵风格 hub（可先沿用现有首页内容结构，后续再精修）。
3. **核心工具** `src/pages/tools/label-generator/index.astro`：昆虫标本标签生成器（纯前端 JS：采集/鉴定/编号标签、A4/Letter、mm 精确、字号阶梯、DMS↔十进制、罗马月日期、jsPDF 矢量导出、打印视图）。
4. **保留现有其余页面可访问**：把 framed/unmounted/beetles/bug-frames/framed-bugs/butterfly-company/wholesale/sourcing-compliance/checkout 原样放进 `public/`（清洁 URL 不变），`assets/` 移入 `public/assets`（/assets/* 继续可用）。
5. **数据/校验层**（按用户口述的规格）：
   - `site/routes.json`（20 路由：5 工具 + 8 指南 + 5 图鉴/物种 + 资源/法律）
   - `schemas/specimen.schema.json`、`schemas/specimen-archive.schema.json`、`schemas/cites-checker.schema.json`（Draft 2020-12）
   - `scripts/build-seo.ts`（查重复 id/slug/canonical 一致性/断内链 + 生成 sitemap）
   - `scripts/validate-datasets.ts`（ajv+ajv-formats 校验 archive+cites；citesRefId 外键；唯一性；attribution creator；snapshot >180/>365 天告警）
6. **构建**：`bun run build` = （可选 validate）→ `astro build` → dist/，含 index.html、tools/label-generator/index.html、其余页面、assets、sitemap.xml、robots.txt。
7. **部署**：`.github/workflows/deploy.yml`：push main → bun install → bun run build → `wrangler pages deploy dist --project-name insectspecimen`（用 secret CLOUDFLARE_API_TOKEN + CLOUDFLARE_ACCOUNT_ID=0de8ec900123bb269e09f22fab87cd7e）。**GitHub 为源自动部署，符合既定铁律。**

## 硬约束
- 不许弄挂现网：先保证 `bun run build` 本地绿、dist 完整，再推。
- 代理：bun/npm 安装前 `export https_proxy=http://127.0.0.1:7890 http_proxy=http://127.0.0.1:7890`。
- 不动 plan.md、docs/、schemas 既定内容；不删既有页面。
- 标签生成器不接支付、无后端；jsPDF 走 CDN。

## 验收
- `bun run build` 退出码 0；dist 下有 index.html + tools/label-generator/index.html + 9 个旧页 + assets/css/style.css + sitemap.xml。
- 本地 preview/serve 打开 `/tools/label-generator/` 能渲染、能切 A4/Letter、点 Download PDF 出文件。
- GitHub Actions 部署 run 成功；线上 /tools/label-generator/ 200。

## 后续（不在本阶段）
Phase 1b 针号计算器 + 2 篇指南；Phase 2 坐标转换器 + 首页改造；Phase 3 /specimens/ 图鉴 + 物种页 + CITES；Phase 4 标签器二期（条码/CSV/CJK/离线）。
