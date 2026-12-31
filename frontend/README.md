# 前端交接

整個專案開發時，在專案根目錄執行 `pnpm install`，再執行 `pnpm dev`，即可同時啟動前端、Node API 與 Python 人臉服務。第一次需先安裝 uv；詳細設定見根目錄 README。

只啟動前端時，可以從根目錄執行 `pnpm --filter @wedding/frontend dev`，或使用下方方式。

用 Node 22+ 啟動：

```bash
node dev-server.mjs
```

開啟 `http://localhost:5173`。開發伺服器將 /api/ 轉送至 backend/.env 的 PORT（預設 3001），修改後重啟 pnpm dev；可從根目錄 `API.md` 查看串接規格。

- `photos.html`：照片上傳。
- [電子喜帖](https://bonniedo.github.io/yo-bo-invitation/)（外部網站）。
- `people.html`：太空背景的蒲公英人物球與人物相簿。`people.html?view=list` 直接開啟人物列表。
- `people-2.html`：雙螺旋版人物相簿。加上 `?view=list` 可直接開啟人物列表。沿用[後台隱藏與還原人物](../docs/operations.md#隱藏與還原人物)，頁面每 8 秒更新可見賓客。
- `selfie.html`：自拍選檔、拍照、搜尋與照片結果。
- `wall.html`：經審核的照片輪播、全螢幕和上傳 QR Code。
- `admin-people.html`：照片牆審核、管理登入、雲端同步、人物合併／復原。
- `assets/*.css`：各頁樣式。
- `assets/*.js`：各頁互動。
- `assets/api-client.js`：共用 API 與登入 Token（只存在頁面記憶體）。
- `config.js`：修改 API_BASE，正式部署接後端 HTTPS 網址。

可以自由換框架或重新設計 UI，維持 API 欄位與上傳每批 5 張即可；選取上限 20 張。前端不要加入 Google 憑證、管理密碼或資料庫設定。

## 電子喜帖

上傳頁底部的「電子喜帖與婚宴資訊」連至獨立的 GitHub Pages 網站。更換網址時請同步更新 `photos.html` 和 `dev-server.mjs` 的啟動提示。

## OUR UNIVERSE｜我們的宇宙

`people.html` 每 8 秒更新星空。每位有照片的人物對應一顆星。後端依同框照片數排列人物配對，每張照片每對只計一次。銀河全景隱藏連線，點星後依同框次數顯示合照夥伴。中央雙星象徵新人，不參與配對。

- 上下左右拖曳或滑動觸控板可連續旋轉星球，雙指捏合可縮放。點星後按左上角「返回星空」或瀏覽器上一頁，會保留旋轉角度。銀河星塵與人物星點沿同一個傾斜星盤旋轉，地球固定。閒置時約兩分鐘自轉一圈，手機隨機交錯顯示 3～4 位、桌機顯示 5～6 位賓客的可點擊頭像，空間不足時自動減少。按住暫停，放開四秒後繼續。系統設定減少動態效果時停用自轉、頭像輪播和慣性。
- 點星或從人物列表選取頭像，可分頁查看所有合照夥伴，並開啟相簿。按 Escape 返回全景。
- 「找自己」用自拍搜尋，依相似度顯示照片。全部下載在瀏覽器打包原圖，超過 512 MB 請逐張下載。
- 點雙星可在本機預覽合照。要讓所有賓客看到同一張合照，可設定 `config.js` 的 `COUPLE_PHOTO_URL`。

## OUR CONNECTIONS｜我們的連結

`people-2.html` 以雙螺旋呈現賓客。點選頭像可查看合照夥伴，點空白處取消聚焦。切換「人物列表」時會保留螺旋位置。標題下方的「新人合照」可在本機預覽合照。

在 frontend 目錄執行 `node --test tests/*.mjs` 檢查星球與雙螺旋的配置、旋轉及同框資料。
