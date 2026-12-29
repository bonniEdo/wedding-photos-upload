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

## 婚禮照片星球

`people.html` 每 8 秒更新一次人物資料。三條交錯軌道同時呈現 `/api/face/people` 回傳的所有人物，兩條斜向、一條接近水平。頭像在交會處會讓開，離開後逐漸回到軌道。超過 12 人時，點選頭像再看照片張數。

- 滑動、拖曳、滾輪或方向鍵可旋轉。放手後會逐漸減速。系統設定減少動態效果時停用自轉和慣性。
- 雙指捏合或加減鍵調整頭像大小，交會處會限制放大幅度。按 Escape 回到全景。
- 點選人物可在中央聚焦，再開啟相簿。手機人多時可切換「人物列表」看較大的頭像，或按「找自己」開啟自拍搜尋。

在 frontend 目錄執行 `node tests/satellite-layout.mjs` 可檢查不同尺寸與人數下，旋轉、放大及聚焦時的頭像間距。

中央先顯示可更換的照片框，點選可預覽本機圖片（25 MB 以內），不會上傳或修改相簿，重新整理後還原。若要讓所有賓客看到同一張合照，把照片放在 `frontend/assets/couple.jpg`，將 `config.js` 的 `COUPLE_PHOTO_URL` 設為 `assets/couple.jpg`，也可填公開圖片網址。這個前端改動不需要新增套件。
