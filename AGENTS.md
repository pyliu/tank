# AGENTS.md — Tank Battle（2001 研究所 C++ 專案網頁化移植）

本專案典藏 2001 年台北科技大學資工研一「Computer Graph」2D 遊戲專案 **Tank Battle**（Visual C++ 6.0 + OpenGL/GLUT + Win32 `PlaySound`），目標是以 **原生 HTML5 Canvas 2D + Vanilla JS** 進行 1:1 忠實移植，並整合至隔壁的家庭 NAS 網頁專案 `../as-202te`（ASUSTOR AS-202TE）上透過瀏覽器執行。

---

## 1. 專案邊界與目錄分工

- **根目錄為 2001 歷史典藏（唯讀基準）**：保留既有 `*.CPP`、`*.H`、`BITMAP/`、`WAV/`、`TXT/`、`TANK BATTLE.*`、`README.*`、`DESIGN.*` 原貌，作為行為規格與素材來源，不覆寫、不重新格式化、不轉碼原始檔案。
- **所有網頁版開發集中於 `web/`**：在 `web/` 下建立可獨立開啟預覽的純靜態 HTML5 遊戲（HTML / CSS / JS 與轉換後的圖片、音效、地圖資料），不依賴 Node/Webpack/Emscripten 等建置工具鏈。
- **跨專案整合邊界**：先於本專案 `web/` 完成實作與驗證，定版後再同步產物至 `../as-202te` 並透過該專案流程部署至 NAS；跨專案修改 `../as-202te` 前，必須先讀取下列權威文件：
  - `../as-202te/AGENTS.md` — 涉及家庭網頁共用規範、主題鍵值、寬螢幕佈局或工具安裝政策時必讀。
  - `../as-202te/docs/SPEC.md` — 涉及 `offline/` 共用資產、`auth.js` 守門員機制或首頁 `index.html` 導覽註冊時必讀。
  - `../as-202te/powershell/deploy.ps1` — 涉及將遊戲與靜態素材部署至 NAS `/share/Web` 時必讀。

---

## 2. 原始 C++ 關鍵事實與移植必避陷阱

查詢完整設計背景與類別關係時，參考 `README.pdf` 與 `DESIGN.pdf`；比對具體碰撞、AI 與計時行為時，以 `CONTROLLER.CPP`、`PLAYERTANK.CPP`、`ENEMYTANK.CPP`、`BULLET.CPP`、`SPRITE.CPP` 為準。

- **原始碼編碼為 Big5 (CP950)**：含中文註解的 `.CPP` / `.H`（如 `CONTROLLER.CPP`、`SPRITE.H`、`PLAYERTANK.H`、`ENEMYTANK.H`）皆為 Big5，直接以 UTF-8 讀取會亂碼或被工具誤判為二進位檔。讀取原始碼時指定 CP950 解碼（PowerShell：`[System.Text.Encoding]::GetEncoding(950)`）。
- **路徑大小寫與反斜線陷阱**：`DATA_DECLARATION.H` 與 `#include` 使用混合大小寫與反斜線（如 `"Bitmap\\ptUP.bmp"`），而實體檔名為全大寫（`BITMAP/PTUP.BMP`）。NAS 為大小寫敏感的 Linux 系統，因此 `web/` 內所有資源路徑與檔名一律統一使用**小寫＋正斜線**並與實檔完全一致。
- **畫布尺寸與座標系換算（最易出錯）**：
  - 畫面規格為 `16 × 16` 格 × `32 × 32` px = `512 × 512` px，遊戲迴圈週期 `33 ms`（約 30 FPS），`KeyBuffer` 上限 10 筆。
  - 原版使用 OpenGL 2D 座標（原點在**左下角**、Y 軸向上），換算至 HTML5 Canvas（原點在**左上角**、Y 軸向下）須套用 `canvasY = 512 - openglY - spriteHeight`。
  - **地圖轉置對應**：`CONTROLLER.CPP`（`loadStage1`～`loadStage3`）解析 `TXT/ST1MAP.TXT`～`ST3MAP.TXT` 時，以 `row = j / 16`、`column = j % 16` 計算，卻將 `(x = 32 * row, y = 32 * column)` 傳給 `Wall` 與 `EnemyTank`（檔案列號對應 X 軸、行號對應 Y 軸）。移植時須忠實保留此對應，避免關卡旋轉或鏡像。
- **核心規則與操控基準**：
  - 地圖格值：`0` 空地、`9` 牆壁、`1–8` 敵方坦克（該數值即為坦克移動速度 `speed`）。
  - 玩家初始狀態：`life = 3`、`speed = 4`，起始座標 `(0, 480)`（畫面左上角）。
  - 按鍵對應：方向鍵移動、`Space` 射擊、`F1` 密技每次增加 3 條命（`PT->bonus(3)`）；網頁版可額外提供 `WASD` 或觸控操作作為輔助，但保留方向鍵、`Space`、`F1` 並攔截方向鍵與空白鍵造成的瀏覽器捲動。
- **圖片透明色與素材最佳化**：
  - 坦克、爆炸與關卡橫幅 BMP（`PT*`、`ET*`、`DIE*`、`STAGE*START`、`STAGECLEAR`、`GAMEOVER`）以純黑 `RGB(0, 0, 0)` 作為透明色（`DIBitmap(..., 0, 0, 0)`）；`FLOOR.BMP`（512×512，786 KB）、`WALL.BMP`（32×32）、`BULLET.BMP`（3×3）不透明。
  - 移植至 `web/` 時，將 24bpp `.BMP` 轉為帶 Alpha 去背的 `.png` 或 `.webp`（大幅縮減 `FLOOR.BMP` 體積，同時避開部署白名單問題）。
- **音效與瀏覽器 Autoplay 限制**：
  - 原版透過 Win32 `PlaySound` 播放 `WAV/` 下 9 個音效檔（約 576 KB），且開局即播放 `START.WAV`。
  - 網頁版使用 Web Audio API 或 `HTMLAudioElement`，透過開始畫面點擊或首次按鍵解鎖音訊播放，並提供靜音切換；避免對無法自動播放的狀態拋出未處理例外。

---

## 3. 網頁版 (`web/`) 開發與 `as-202te` 整合規範

`web/` 產物須直接滿足 `as-202te` 的運行環境約束（ASUSTOR ADM 3.5、Intel Atom 雙核心、封閉區網離線運作）：

1. **100% 離線優先（Offline-First）**：所有 JS、CSS、圖片、音效與字型皆以本地靜態檔載入，零外部 CDN（無 `http://` / `https://` 外部依賴），不依賴任何後端 PHP 運算。
2. **原生 Web 標準實作**：使用 HTML5 `<canvas>`、Vanilla JS（ES6+）與原生 CSS（CSS Variables / Flexbox / Grid），零外部前端框架與編譯步驟。
3. **視覺與全站體驗對齊**：
   - 沿用 `as-202te` 的深色科技風（Terminal 工業風）視覺語言，並同步全站 `localStorage` 鍵值 `fin-lab-theme`（預設深色）與 `fin-lab-font-scale`，深淺雙模文字對比達 WCAG AA（`>= 4.5:1`）。
   - 遊戲畫布維持 `512 × 512` 像素比例與銳利像素渲染（`image-rendering: pixelated`、`ctx.imageSmoothingEnabled = false`），寬螢幕下搭配側邊狀態／操作說明欄呈現，窄螢幕平滑收合且無水平捲動。
   - 頁籤、狀態提示與按鈕過渡使用平滑 CSS transition，並尊重 `prefers-reduced-motion: reduce`。
4. **認證與離線優雅降級**：
   - 整合進 `as-202te` 的入口頁於 `<head>` 引入 `auth.js` 接受全站 PIN 碼保護；於 `web/` 本地直接開啟或 `file://` 脫機遊玩時須優雅降級，不因找不到 `auth.js` 或 API 而阻塞遊戲啟動。
5. **NAS 增量部署相容性 (`deploy.ps1` Gotcha)**：
   - `../as-202te/powershell/deploy.ps1` 的遠端比對白名單 `$findExts` 目前僅列 `*.html, *.php, *.js, *.css, *.ico, *.md, *.ttf, *.woff2, *.json, *.ps1, *.bat, .htaccess, *.jpg, *.jpeg, *.png, *.webp`（**未包含 `*.bmp`、`*.wav`、`*.txt`**）。
   - 圖片一律轉為 `.png` / `.webp`，關卡地圖資料打包為 `.json` 或內嵌於 JS；若部署 `.wav`（或 `.ogg` / `.mp3`）音效檔，同步將對應副檔名加入 `deploy.ps1` 的 `$findExts`（或以 base64/JSON 封裝），避免每次部署被誤判為新檔重複上傳。

---

## 4. 工具鏈、工作區衛生與驗收準則

- **主機工具優先與安裝核准**：優先使用本機既有工具；未經使用者明確同意，不執行任何軟體安裝、升級或全域設定（包含 `winget`、`npm -g`、`pip`、下載安裝腳本等）。若需轉檔工具（如 Python Pillow / ffmpeg）但本機缺少，先停止並回報需求，或改用系統內建能力（如 PowerShell `System.Drawing` / 瀏覽器 Canvas）。
- **暫存檔隔離與清理**：開發或素材轉檔產生的臨時腳本與中間檔統一置於 `.scratch/`，任務結束前完整清除，不留存於工作區或提交至 Git。
- **移植完成驗收標準（須全數通過）**：
  - `web/` 可在純離線環境下直接開啟運作，DevTools Network 零外部域名請求、Console 零錯誤。
  - 三個關卡（`ST1MAP`～`ST3MAP`）地形與敵軍出生點與原版座標一致，玩家移動、射擊、子彈互撞、敵軍 AI、死亡動畫、過關切換、Game Over 與 `F1` 加命密技皆可正常觸發。
  - 整合進 `../as-202te` 後，首頁 `index.html` 可導覽進入，並通過 `../as-202te/.agents/skills/verify-nas/scripts/verify-nas.ps1 doctor` 檢查與 `deploy.ps1 -WhatIf` 預覽無誤。
