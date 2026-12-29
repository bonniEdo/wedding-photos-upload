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
- `people.html`：賓客雙螺旋與人物相簿。`people.html?view=list` 直接開啟人物列表。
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

## OUR CONNECTIONS｜我們的連結

`people.html` 每 8 秒更新賓客資料。雙螺旋由左下往右上傾斜 57°，每個頭像放在橫桿的端點。橫桿依名單順序排列，點選後的合照夥伴則來自後端同框紀錄。

- 滾輪、觸控拖曳或方向鍵可沿螺旋雙向無限捲動，最後一位賓客會接回第一位。名單較短時，畫面會重複顯示頭像，人物列表仍只列一次。雙指捏合或加減鍵可縮放。
- 閒置時沿雙螺旋往右上方旋轉前進，每 3.2 秒移動一組頭像。手動操作結束 4 秒後恢復，瀏覽人物、列表或相簿時暫停。系統設定減少動態效果時停用自動捲動。
- 點選頭像或從人物列表進入，可分頁查看合照夥伴及相簿。按 Escape 或瀏覽器上一頁返回。
- 「找自己」用自拍搜尋，依相似度顯示照片。全部下載在瀏覽器打包原圖，超過 512 MB 請逐張下載。
- 點頁尾「新人合照」可在本機預覽合照。共用合照可設定 `config.js` 的 `COUPLE_PHOTO_URL`。

在 frontend 目錄執行 `node --test tests/*.mjs` 檢查雙螺旋配置、旋轉與同框資料。
