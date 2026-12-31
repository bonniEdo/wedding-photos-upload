# 婚禮相簿設定與維護

[回到功能總覽](../README.md)

## 對外連線測試（方案 A）

在同一台電腦跑前端、Node、Python。只有賓客入口透過 Cloudflare Quick Tunnel 或備援 ngrok 暫時對外。先停止 `pnpm dev`，不要同時對同一份資料啟動兩套服務。

1. 安裝 Node.js 22+、pnpm 11.3.0、[uv](https://docs.astral.sh/uv/getting-started/installation/)、Python 3.10+ 和 [cloudflared](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/downloads/)。macOS 可用 `brew install cloudflared`，Windows 可用 `winget install --id Cloudflare.cloudflared`。安裝後重開終端機，在專案根目錄執行 `pnpm install`。
2. 編輯 `backend/.env`，若不存在可直接建立。保留現有設定，私下產生兩組不同的隨機密碼，`GUEST_CODE` 至少 8 字元，`ADMIN_PASSWORD` 至少 12 字元。不要提交這個檔案。確認 `frontend/config.js` 的 `API_BASE` 為空字串。
3. 第一次建議使用隔離的測試資料。下方前兩欄須自行填入。測完移除臨時的 `DATA_DIR` 並恢復原本的 Drive 設定，測試照不會自動移到正式相簿。

```dotenv
GUEST_CODE=
ADMIN_PASSWORD=
DRIVE_ENABLED=false
DATA_DIR=./data/test-event
```

4. 先跑 `pnpm wedding:local`，使用 <http://127.0.0.1:3001/photos.html> 測試，按 Ctrl+C 停止。若修改過 PORT 請使用對應的值。此模式不需 cloudflared。
5. 要讓朋友測試時，Windows 雙擊 `start-wedding.bat`，macOS 雙擊 `start-wedding.command`，或在根目錄執行 `pnpm wedding`。若雙擊找不到 Node，請從已能執行 Node 的終端機啟動。首次會安裝 Python 依賴及下載人臉模型。
6. 等待終端機顯示測試網址和 QR Code。用手機行動網路掃碼，確認輸入邀請碼後能上傳、看星系、找自己和下載。邀請碼另外私下分享。管理頁只在這台電腦開 <http://127.0.0.1:3001/admin-people.html>。終端機保持開啟，按 Ctrl+C 停止服務。
7. 要測試備份，設定 `DRIVE_ENABLED=true`、有效資料夾 ID 和 OAuth 憑證。啟動器會等候授權並確認目的地寫入權限。請用一張測試照確認管理頁備份成功，再到 Drive 確認檔案與分享權限。Drive 原有相片同步可能匯入舊照片，測試時可設 `DRIVE_SYNC_ENABLED=false`。

啟動器先印出「待驗證網址」供手機測試，並分別向本機、Google（8.8.8.8）、Cloudflare（1.1.1.1）查詢臨時主機名稱，不傳送邀請碼或照片。IP 不同可能只是就近分流，查詢逾時也可能是網路限制外部 DNS。只有公開上傳頁連回本次服務才顯示 QR Code。

終端機顯示 cloudflared 警告與錯誤，分享截圖前仍請遮蔽私人資訊。連線後每分鐘複查，連續驗證失敗或程序退出會重建 Tunnel，每次啟動最多兩次重建。只分享最新「賓客測試網址」，重建後需重新登入。若未安裝 cloudflared 或三次都失敗，會自動改用 ngrok。兩者皆不可用時保留本機服務。按 Ctrl+C 後再執行 `pnpm wedding` 可重新嘗試。

若看到 DNS_PROBE_FINISHED_NXDOMAIN，先核對當次網址，保持啟動視窗開啟，再用手機行動網路交叉測試。若只有 Wi-Fi 失敗，請檢查該網路的 DNS 或網域過濾設定。

Quick Tunnel 網址每次重啟會更換，請勿印成正式 QR Code。若 cloudflared 已有設定檔，請先確認它支援 Quick Tunnel。不要把開發伺服器、管理埠或 5001 直接接到公開網路。公開網址會讓所有持有邀請碼的人瀏覽目前資料目錄裡的賓客相簿及下載原圖。

### ngrok 備援（Mac）

1. 在 [ngrok](https://dashboard.ngrok.com/signup) 註冊並完成帳號驗證，從 [Your Authtoken](https://dashboard.ngrok.com/get-started/your-authtoken) 取得個人授權碼。授權碼只給 ngrok 使用，請勿貼在聊天、截圖、前端或 GitHub。
2. 終端機執行 `brew install ngrok`，再執行 `ngrok version` 確認已安裝 v3。Windows 可從 [官方下載頁](https://ngrok.com/download) 安裝並加入 PATH。
3. 使用同一個電腦帳號，依儀表板指示執行一次 `ngrok config add-authtoken 你的授權碼`，接著用 `ngrok config check` 檢查設定檔格式。無需修改專案 .env。
4. 停止目前的婚禮系統，在根目錄執行 `pnpm wedding:ngrok`，直接測試備援。看到「賓客測試網址」後用手機行動網路掃碼。免費版首次開啟可能顯示 ngrok 提醒頁，核對網址後按 Visit Site，再輸入婚禮邀請碼，測試上傳與下載。
5. 按 Ctrl+C 結束，再用原本的 `pnpm wedding` 或雙擊啟動。每次啟動最多試三次 Cloudflare，若無法使用再試一次 ngrok。沒有安裝 cloudflared 時直接嘗試 ngrok。`pnpm wedding:local` 不啟動任何 Tunnel。

切換後流量會經過 ngrok，舊 QR Code 不會自動轉址，請使用最新網址並重新登入。啟動器使用 ngrok 預設 HTTPS 網域，關閉本機流量檢視，只轉送賓客專用入口。請勿另外將 3001 或 5001 對外轉送。免費方案有流量及請求限制，婚宴前請核對帳戶額度。

### 方案 A 的保護與限制

- 啟動時強制 production、安全 Cookie、同源 API、僅綁定 127.0.0.1。Tunnel 使用獨立的臨時埠，只放行賓客頁、指定資源及賓客 API。後台、健康資訊、邀請函管理與內部 API 留在本機。正式模式的 Cookie 請使用 HTTPS 或本機回環網址。
- 同 IP 登入每分鐘上限 300 次，失敗 20 次暫停至該分鐘視窗結束。登入後按工作階段每分鐘最多 600 次賓客資料請求、20 批上傳、10 次自拍搜尋。共用邀請碼無法辨識個人，限流不能取代上游流量防護。
- 每批最多 5 張、每張最多 25 MiB。前端按 90 MiB 分批。正式模式會在存檔前用獨立 Python 程序解碼與驗證格式，限制單邊 20,000 像素、總像素取 FACE_MAX_PIXELS 與 6,000 萬的較小值。最多同時檢查 2 批，資料磁碟需預留 2 GiB。原圖仍可能包含 EXIF 定位。
- 已有本機環境後可執行 `node backend/tests/public-entry.mjs` 做離線入口測試。這不會建立真實 Tunnel。

## 一個指令啟動開發環境

需要 Node 22+、pnpm 11.3.0、[uv](https://docs.astral.sh/uv/getting-started/installation/) 與 Python 3.10+。在專案根目錄執行：

```bash
pnpm install
pnpm dev
```

`pnpm install` 安裝 pnpm 工作區的 Node 依賴；`pnpm dev` 先由 uv 依 `backend/uv.lock` 準備 `backend/.venv`，下載缺少的 YuNet / SFace 模型，再由 Turborepo 同時啟動三個服務：

| 服務 | 網址 |
| --- | --- |
| 前端 | <http://localhost:5173/photos.html> |
| Node API | <http://localhost:3001/api/health> |
| Python 人臉服務（僅本機） | <http://127.0.0.1:5001/health> |

人物頁：<http://localhost:5173/people.html>；管理頁：<http://localhost:5173/admin-people.html>。第一次需要網路安裝 Python 依賴與下載模型，之後沿用本機檔案。不必手動啟用虛擬環境，也不必開三個 Terminal。按 **Ctrl+C** 一起停止；任一服務啟動失敗時，Turborepo 也會停止其他服務並顯示錯誤。

上傳頁的[電子喜帖與婚宴資訊](https://bonniedo.github.io/yo-bo-invitation/)會在新分頁開啟。

未設定 Google Drive 資料夾且未指定 `DRIVE_ENABLED` 時，Node **開發模式**先關閉雲端備份，照片存於本機；人物相簿與自拍搜尋仍可使用。要啟用 Drive，依下方說明設定 `backend/.env`、OAuth 憑證後重啟。開發啟動保留 `.env` 與外部環境變數；Node 和 Python 仍共用原本的 `DATA_DIR`。只在本機測試時，也可明確設定 `DRIVE_ENABLED=false`。

`pnpm setup:face` 可單獨準備 Python 環境與模型。下方分別啟動三個服務的方式仍可用；`backend` 的 `npm start` 維持原本的正式啟動行為。

### 賓客登入、現場放映與備份

在 `backend/.env` 設定以下項目，修改後從專案根目錄重新執行 `pnpm dev`。保留 `frontend/config.js` 的 `API_BASE` 空白。前端 5173 會將 API 轉送至環境變數 PORT 或 backend/.env 的 PORT（預設 3001，可用 3000，不能用 5173）。

| 設定 | 用途 |
| --- | --- |
| GUEST_CODE | 自訂至少 8 字元的婚禮邀請碼。留空僅限非 production 的 localhost 開發，不可供手機使用。 |
| ADMIN_PASSWORD | 至少 12 字元，請勿與邀請碼共用。 |
| PUBLIC_UPLOAD_URL | 選填，賓客可連線的完整上傳網址，結尾為 /photos.html，不帶密碼或查詢參數。使用 localhost 投影時必填才能顯示 QR Code。 |
| KEEP_LOCAL_ORIGINALS | 建議設 true 保留本機副本。自動清理啟用時，只有完成分析且雲端及本機 MD5 一致才會刪除。 |
| ADMIN_COOKIE_SECURE | HTTPS 部署設 true，本機 HTTP 測試設 false。 |

1. 賓客開啟 `/photos.html`，輸入邀請碼後可上傳、搜尋、瀏覽及下載。登入 12 小時有效，服務重啟後需重登。共用裝置使用後點頁尾「離開相簿」。邀請碼請私下分享，避免放入 QR Code。Google Drive 自身的分享權限須另行管理。
2. 新人在 `/admin-people.html` 登入並展開「照片管理與照片牆審核」，等預覽完成後按「重新整理」和「核准放映」。未核准的相片仍在賓客相簿中，「僅撤下投影」只影響照片牆。
3. 投影機用一般賓客登入開啟 `/wall.html`，每 5 秒更新，每 8 秒輪播，可暫停或全螢幕。手機掃碼前先測試網路可達性。正式部署使用 HTTPS，只對外開放網站，Python 5001 維持本機。
4. 上傳備份收到錯誤或缺少校驗碼時會保留原圖並重試。請在管理頁確認失敗清單及備份資料夾，婚宴前用一張測試照確認 Google 授權、備份、下載都正常。

### 本機資料夾的照片加入分析

照片複製完成後，先在執行 `pnpm dev` 的 Terminal 按 **Ctrl+C**，再於專案根目錄執行：

```bash
pnpm import:photos
pnpm dev
```

省略資料夾時，匯入工具掃描 `DATA_DIR/originals`（預設 `backend/data/originals`），為尚未登記的照片建立分析任務，沿用現有原圖，不改名、不另複製一份。支援子資料夾、JPG / PNG / WebP / HEIC / HEIF；已登記的檔案與相同內容會跳過。重新啟動後，Python 背景逐張分析，可在 <http://localhost:5173/people.html> 查看進度。

要匯入其他資料夾，執行 `pnpm import:photos /你的照片資料夾`；這些原圖會複製到系統的 `originals`。`DRIVE_ENABLED=false` 時不排入雲端備份。Node 需停止再匯入，才能在重啟時載入新任務；不要刪除既有 `face_index.json`。

## 4.1.0 更新重點

- 每次主動上傳都建立新照片，內容相同也接受；同一次上傳的網路自動重試使用固定識別碼，避免重試重複建立。
- 只有 Drive 回覆上傳完成才顯示雲端成功；失敗會顯示原因並背景退避重試。人臉分析是另一個階段。
- 雲端備份完成且人物索引寫入成功後，重新確認 Drive 檔案存在且校驗碼吻合，才清除本機暫存原圖。每 30 秒最多處理 20 張，並非瞬間全部清除。
- 攝影師照片逐張下載分析；等待分析的雲端匯入達 30 張時暫停新下載，讓分析追上。清除過的原圖不會被反覆下載。
- 人物相簿與自拍搜尋都保留，結果提醒自行確認；下載原圖直接由後端串流讀取 Drive，不重新長期存到本機。
- 上傳頁與人物頁新增「看全部照片 → Google Drive」。前端頁尾標示 v4.1.0。

### 從 4.0.x 更新

停止 Node、Python 和前端服務，先備份專案，再將此包的 backend/、frontend/ **內容合併覆蓋**至目前實際執行的專案。保留 .env、credentials.json、token.json、data/、models/ 與原路徑的 .venv；不要用空資料夾取代整個舊 backend。

在 backend 執行 `npm ci`、`node -p "require('./package.json').version"`（應為 4.1.0），再照下方啟動兩個後端。前端重啟後按 ⌘⇧R；管理頁應有「照片雲端備份」。不必清空舊人物資料。

**升級後舊照片也會適用暫存清理**，但僅限已分析且雲端副本確認存在者。若暫時想保留全部本機原圖，設定 `KEEP_LOCAL_ORIGINALS=true`。雲端已刪除的舊紀錄不會自動補傳或清除人物；重新主動上傳照片會建立新的雲端檔案。

### 看全部照片設定

預設連到 `GOOGLE_DRIVE_FOLDER_ID` 指定的資料夾；前端不用填 ID。要看父層總相簿而上傳寫進子資料夾，可設定：

```env
GOOGLE_DRIVE_FOLDER_ID=婚禮總資料夾ID
GOOGLE_DRIVE_UPLOAD_FOLDER_ID=賓客上傳子資料夾ID
GOOGLE_DRIVE_ALL_PHOTOS_URL=https://drive.google.com/drive/folders/婚禮總資料夾ID
KEEP_LOCAL_ORIGINALS=false
```

攝影師上傳到總資料夾下的另一個子資料夾，保持 `DRIVE_SYNC_SUBFOLDERS=true`。只想保留目前 Original 位置時，不用改原本的 ID。Google Drive 資料夾需由你設定賓客可檢視的分享權限，按鈕不會自行更改 Drive 權限。前端也可透過 `config.js` 的 `ALL_PHOTOS_URL` 覆寫連結。

## 目錄與分工

| 目錄／檔案 | 用途 | 由誰修改 |
| --- | --- | --- |
| `frontend/` | HTML、CSS、JavaScript 畫面 | 男友可獨立修改 |
| `frontend/config.js` | 後端 API 網址 | 前端 |
| `frontend/assets/api-client.js` | 共用 API 呼叫、管理登入 Token | 前端 |
| `backend/` | Node API、Drive 同步、人臉服務 | 後端 |
| `backend/data/` | 暫存原圖、預覽、佇列、人物索引、合併紀錄 | 保存，升級時沿用 |
| `backend/models/` | 原本的 YuNet / SFace 模型 | 沿用 |
| `API.md` | 前端串接規格 | 給男友參考 |

只把 `frontend/` 與 `API.md` 給男友即可；不需要交給他 Google 憑證、Token 或管理密碼。前端不包含 Google API 或人臉分析邏輯，使用普通 HTML/CSS/JavaScript，沒有前端套件依賴。

## 從上一版更新

**先停止舊 Node 與 Python**。這版的後端程式搬到 `backend/`；把上一版以下檔案／目錄複製到新 `backend/`，保留內容：

```text
.env
credentials.json
token.json
data/
models/
```

如果 `.env` 有自訂 `DATA_DIR` 絕對路徑，可以繼續使用該位置，不必搬動資料；Node 與 Python 必須指向同一份資料。**不要刪除 `face_index.json`**，它包含你已整理的人物與合併紀錄。

Python 虛擬環境請重新建立，不要直接搬舊 `.venv`。原本已有的模型不需要重下載。原本的 Google 授權範圍就是 Drive；一般可沿用 `token.json`，若失效會需要重新授權。

## 啟動後端（Node 22+、Python 3.10+）

### 1. 設定与安裝

```bash
cd wedding-photo-people/backend
npm ci
python3 -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
pip install -r face-service/requirements.txt
```

初次使用、沒有舊設定的人：

```bash
cp .env.example .env
```

在 `.env` 設定你的資料夾與管理密碼：

```dotenv
GOOGLE_DRIVE_FOLDER_ID=你的婚禮照片資料夾ID
ADMIN_PASSWORD=自行設定至少12字元的密碼
DRIVE_ENABLED=true
DRIVE_SYNC_ENABLED=true
DRIVE_SYNC_SUBFOLDERS=true
DRIVE_SYNC_INTERVAL_SECONDS=300
DRIVE_SYNC_MAX_FILE_MB=100
FRONTEND_ORIGINS=http://localhost:5173
ADMIN_COOKIE_SECURE=false
```

上面是格式範例，請換成你自己的設定。升級既有 `.env` 時保留原值，新增缺少的設定即可。Drive 同步未填設定時預設開啟、包含子資料夾、每 5 分鐘掃描、雲端單張下載最多 100 MB。網站賓客上傳仍每張最多 25 MB。

把 Google OAuth `credentials.json` 放在 `backend/`。若沒有原本模型，在後端目錄執行：

```bash
python face-service/download_models.py
```

模型位置：

```text
backend/models/face_detection_yunet_2023mar.onnx
backend/models/face_recognition_sface_2021dec.onnx
```

### 2. 第一個 Terminal：Python

在 `backend/`：

```bash
source .venv/bin/activate
uvicorn app:app --app-dir face-service --host 127.0.0.1 --port 5001 --workers 1
```

### 3. 第二個 Terminal：Node

在 `backend/`：

```bash
npm start
```

Google 授權完成後，會自動讀取雲端既有照片。前端上傳不用等待 Drive 同步完成。

## 啟動前端（給男友改畫面）

第三個 Terminal：

```bash
cd wedding-photo-people/frontend
node dev-server.mjs
```

打開：

- 上傳：<http://localhost:5173/photos.html>
- 賓客大頭貼與自拍搜尋：<http://localhost:5173/people.html>
- 新人管理與雲端同步：<http://localhost:5173/admin-people.html>

前端 5173、Node API 預設 3001、Python 5001。前端只連 Node API，不直接呼叫 Python。

`frontend/config.js` 的 `API_BASE` 空白時，5173 會代理 /api/ 到 Node 的 PORT，正式環境建議由同一 HTTPS 網域提供前端與 API。若另設 API_BASE，瀏覽器必須允許該站的 Cookie。後端 `.env` 的 `FRONTEND_ORIGINS` 要加入前端完整來源（含協定與連接埠，多個以逗號分隔）。

同 Wi-Fi 手機測試，例如前端網址是 `http://192.168.1.23:5173`，請先設定 GUEST_CODE。若前後端分開網域，另在 `FRONTEND_ORIGINS` 加入該網址並重啟 Node。

為方便你直接測試，Node 預設也提供 `frontend/` 靜態檔，可直接用 3001 開啟以上頁面。若只要 API，把 `.env` 設 `SERVE_FRONTEND=false`。這不影響兩個資料夾的獨立開發。

## 雲端舊照片怎麼辨識

1. Node 用原本的 Google OAuth，讀取 `GOOGLE_DRIVE_FOLDER_ID` 及其子資料夾。
2. 分頁列出支援的 JPG / PNG / WebP / HEIC / HEIF 照片；不掃描整個帳號其他資料夾。
3. 逐張串流下載到本機。已匯入的檔案跳過；網站上傳後備份且能核對本機紀錄的照片也會直接使用本機檔。
4. 原圖與分析任務先寫入磁碟，再交给 Python 同一份佇列，建立頭貼與人物相簿。
5. 登入管理頁可看已找到、已匯入、待下載、失敗等進度，也可按「立即同步雲端照片」。

「已匯入」表示原圖下載完成并已加入分析佇列，**不是全部辨識完成**。人臉分析進度在賓客人物頁顯示。

- 雲端匯入只讀取與下載，不會把舊照片重新上傳、刪除或改名。
- 同一 Drive 檔案同一內容版本只匯入一次；不同 Drive 檔案即使內容相同也各自保留。網站建立的 Drive 檔案透過檔案 ID 與校驗碼對應原本的分析工作。
- 分次往 Drive 加照片，通常在下一次 5 分鐘掃描發現；可按「立即同步」。
- 下載失敗會退避重試，進度記錄保存在 `backend/data/drive_sync.json`，重啟可繼續。
- 雲端原圖內容改變會匯入新的內容；本版是新增匯入模式，舊的本機版本與既有人物紀錄會保留。雲端刪除照片不會刪掉本機相簿。
- 雲端禁止下載或超過大小限制的照片會显示原因；快捷方式、Google 文件、影片、GIF、BMP 不會匯入。
- 既有資料夾很大時，大頭貼會陸續出現，不需要等全部照片一起完成。

## 80 人同時上傳

一次最多選 20 張，每批 5 張，後端最多同時接收 8 個上傳請求。超出時前端自動等待重試；同一次動作的重試不會重複新增。

Google Drive 備份最多同時 2 張，舊照片下載一次 1 張；有賓客正在上傳時，先暫停新的舊照片下載。Python 背景分析一次 1 張，搜尋與分析共用模型鎖。

API 接收完成代表原圖與任務已暫存；前端會持續確認 Drive，雲端完成後才顯示成功。人臉分析仍可能排隊。實際速度取決於主機、網路、照片大小和每人張數，不能只以 80 人推估完成時間。

此 JSON 版本只跑 **1 個 Node 程序、1 個 Python worker**，不要開 PM2 cluster 或多個服務共寫資料。保留與備份整個 `data/`，不只 JSON。

## 隱藏與還原人物

在 `admin-people.html` 的「整理人物」切換到「疑似路人（1～2 張）」檢查低頻人物，或在「顯示中」手動挑選。每批最多勾選 500 位，按「隱藏所選」並確認。切換篩選會清空勾選。要重新顯示，切到「已隱藏」勾選後按「還原所選」。

隱藏會移除銀河星點、同框連線、人物列表與賓客計數，並停用該人物的賓客相簿連結。原始照片、人臉資料、其他人的相簿與自拍搜尋保留。合照仍能看見路人。隱藏人物在重新分群時保留，需先還原才能合併。變更顯示狀態會更新索引版本，若要復原上次分群請先完成復原。

## 整理同一人的多個頭貼

管理頁需 `ADMIN_PASSWORD`（至少 12 字元）。勾選 2 個以上頭貼，預覽照片後合併，選擇保留的頭貼。相簿照片去重，各組既有人臉樣本保留，補傳會繼續用這些樣本比對。

「人工複核」可查看可能重複人物、確認待確認人臉、略過建議，或記錄不同人並撤銷排除。從建議或相簿按「檢查人臉」，可看原照片中的框，選一張臉移到其他人物或拆成新人物；同圖其他人保持原歸屬。

合併與人工校正共用由新到舊的復原順序。操作後新分析的照片留在當時的相簿，不會刪除，也不會自動猜測要分回哪個舊頭貼。既有合併紀錄、舊相簿連結轉向與背景索引寫入保護保留；移空的人物 ID 也保留，舊相簿網址仍可讀取空相簿。過期頁面會要求重新整理，網路重試不會重複套用操作。

自拍搜尋預設 threshold=0.30；人物自動分組預設 0.50、差距 0.06，比搜尋保守。側臉、遮擋仍可能拆成多個頭貼，或誤分；手動合併無法保證不再出現新分組。

搜尋預設 `FACE_SEARCH_MODE=vectorized`：短鎖取得快照，在鎖外精確比對全部觀測；保留每張照片最高相似度、原門檻及排序，不以人物分組過濾。`scalar` 可切回逐臉計算。賓客可取消搜尋；模糊／部分偵測會顯示換照提示，自拍不加入人物庫。操作、相容性及測試結果見 [P3–P4 實作說明](face-recognition-p3-p4.md)。

### 本機人臉改善與離線評估（P0–P2）

新增原尺寸分區偵測、品質資訊、整圖候選配對及多樣代表樣本。預設 `FACE_PIPELINE=legacy`、`GROUP_MODE=legacy`，維持原有偵測與分組；舊人物 ID、相簿連結、頭貼選擇與合併歷史可繼續使用，不會自動重分析舊照。

先用獨立評估目錄比較，不必啟動服務：

```bash
uv run --project backend --locked python backend/face-service/evaluate_faces.py init --photos backend/sample_photos --manifest face-evaluation/samples-manifest.json
uv run --project backend --locked python backend/face-service/evaluate_faces.py run --manifest face-evaluation/samples-manifest.json --output face-evaluation/run-001 --split calibration
```

`face-evaluation/` 已排除 Git。第一次建立的是**未標註**清單，報告不會宣稱辨識準確率；人工確認人臉框、匿名人物標籤及照片分組後，才計算品質指標。輸出目錄必須是新的，工具會拒絕寫入正式 DATA_DIR、模型或原始照片目錄。

需要比較服務的新進照片時，可在 `backend/.env` 設 `FACE_PIPELINE=shadow`、`GROUP_MODE=shadow` 後重啟 Python；正式相簿仍使用舊策略，索引只增加對照資訊。shadow 會額外執行分區偵測，增加分析時間；自拍不執行 shadow 工作。驗收後才考慮各別切為 `enhanced`。

新分析先保存非公開 `face_crops/`、頭貼與預覽，再提交索引。超出分區限制會明確標為部分偵測；舊原圖清理條件仍沿用 Drive 已確認及索引已落盤。P0–P2 階段的操作與測試結果見 [P0–P2 實作說明](face-recognition-p0-p2.md)。

### 舊照片回填（P5）

先停止 Node／Python 寫入服務，以維護工具備份完整 DATA_DIR 和設定、驗證並演練還原，再追加穩定人臉 ID。請使用新的備份與還原測試目錄；若有 credentials.json／token.json，另以 `--config` 加入現存檔案。

```bash
backend/.venv/bin/python backend/face-service/maintain_faces.py audit --data backend/data
backend/.venv/bin/python backend/face-service/maintain_faces.py backup --data backend/data --output data-backup-before-p5 --config backend/.env --config frontend/config.js
backend/.venv/bin/python backend/face-service/maintain_faces.py restore-test --backup data-backup-before-p5 --output /tmp/wedding-restore-test
backend/.venv/bin/python backend/face-service/maintain_faces.py migrate --data backend/data --backup data-backup-before-p5
backend/.venv/bin/python backend/face-service/backfill_run.py start --data backend/data
backend/.venv/bin/python backend/face-service/backfill_run.py run --data backend/data
```

離線回填預設只讀本機；加 `--allow-drive` 才讀取現有 Drive 憑證，缺憑證不開啟互動授權。線上則使用已連線 Node 的原圖來源。下載逐一進行，校驗來源內容與雲端前後版本；不改 `originalReleased`、原上傳任務或同步紀錄，也不把預覽當高解析原圖。

啟動服務後，管理頁「舊照片補分析」可開始／繼續、暫停、重試及查看進度。新偵測先存為私有候選；確認選定漏臉才追加為待確認人物，再透過 P3 校正／合併確認歸屬。舊臉保留位置、embedding、歸屬、主頭貼與歷史；補充品質／裁切放在獨立 metadata。追加人臉可從統一整理紀錄復原。

本輪已對 347 張本機原圖完成回填，85 個人物及原 298 張臉保持不變，另有 59 張漏臉候選待人工複核。備份位置、還原演練與測試結果見 [P5 實作與回填報告](face-recognition-p5.md)。正式佇列已暫停，未啟動正式服務。

各步驟的 commit、獨立版本驗證、資料保留與完整測試指令，見 [P0–P5 分階段提交紀錄](face-recognition-commit-log.md)。

## 登入與部署

管理 API 驗證有效登入、嘗試限流與管理請求標頭。跨來源前端可使用登入回傳的短期隨機 Bearer Token，共用 API 客戶端只放在頁面記憶體；不存 localStorage。頁面重載時，若不同網站的 Cookie 無法使用，需重新登入。

同來源登入同時使用 HttpOnly / SameSite=Strict Cookie，有效 8 小時；登出或 Node 重啟使該登入失效。正式部署使用 HTTPS，並將 `ADMIN_COOKIE_SECURE=true`。Python 管理 API 需要內部驗證，5001 僅在本機，不公開。

方案 A 的照片和大頭貼僅供使用邀請碼登入的賓客存取。管理權限是密碼驗證，不是綁定個人帳號。

## 驗證與限制

內附以下測試：

```bash
cd backend
python -m unittest discover -s tests -v
node tests/admin-auth.mjs
node tests/drive-sync.mjs
node tests/cloud-storage.mjs
node tests/backup-status.mjs
node tests/frontend-api.mjs
node tests/face-review-api.mjs
node tests/selfie-cancel.mjs
node tests/selfie-ui.mjs
node tests/backfill-originals.mjs
node tests/backfill-source-api.mjs
node tests/backfill-api.mjs
node tests/load-upload.mjs
```

涵蓋合併／復原／補傳與去重、管理驗證、跨來源標頭與 Bearer 登入、Drive 分頁與子資料夾、下載重試／重啟／大小限制／範圍變更，以及 80 個並行小型上傳請求。

P3–P4 另測單臉校正／不同人約束、舊合併歷史、原子提交失敗、revision／重試收據、向量搜尋等價、取消與斷線清理。`face-review-api.mjs` 使用 `backend/.venv/bin/python`、本機 ONNX 模型及 `sample_photos` 的單臉裁切，啟動暫存 Node／Python 服務；不使用正式索引或雲端帳號。

P5 另測完整備份／還原、追加式遷移、EXIF／舊預覽座標對應、續跑／暫停、原圖缺失／版本異動、人工追加與復原、私有候選及產物損毀。`backfill-api.mjs` 使用實際本機模型與暫存 Node／Python 服務；Drive 版本測試使用模擬 API。

Drive 測試使用模擬 Google API，沒有登入你的真實帳號；真實 Drive 同步、人臉模型與婚宴網路吞吐仍需在你的主機驗收。可先用少量代表性照片測試，確認「同步匯入 → 人臉分析 → 頭貼／自拍搜尋」完整流程。

進階：本機舊照片可加入佇列並備份至 Drive：

```bash
# 先停止 Node；在 backend/ 執行
source .venv/bin/activate
python face-service/import_photos.py /你的舊sample_photos
```

### 調整門檻後重新分群

1. 修改 `backend/.env` 並重啟人臉服務。等照片分析與回填完成後，登入 `admin-people.html`，展開「重新分群」。
2. 確認模式和門檻，按「預覽重新分群」。系統依原索引順序重用特徵，不重新偵測、不刪除照片。legacy 和 shadow 使用 GROUP_THRESHOLD 與 GROUP_MARGIN，enhanced 使用 GROUP_V2 系列設定並要求已有品質資料。
3. 核對每組頭像再套用。人工合併、移轉、確認、排除與人工加入漏臉涉及的群組會分開保留，不參與本次自動比對。自動群組會取得新人物 ID，舊人物連結可能失效。重新預覽或服務重啟會使上次預覽失效。
4. 套用時會在 face_index.json 內保留一次分群備份。若需復原，請在新照片入索引、人工整理或回填等索引更新前按「還原上次分群」。不要刪除索引。

## 本機顯示收到照片，但 Drive 沒有新圖

這次已修正上傳提示：100% 只表示本機接收完成；頁面會再確認每張照片的 Drive 備份狀態，全部確實完成才顯示「雲端備份完成」。關閉 Drive、等待 Google 授權或備份失敗，會顯示原因。相同照片重新主動上傳會建立新的雲端檔案。

登入管理頁的「照片雲端備份」，可以開啟**真正使用的備份資料夾**。如果 Google Drive 目前看的是 `Guests_upload/Original`，而設定填的是外層 `Guests_upload` ID，新照片會寫在外層，不會自動選擇 Original。

需要雲端舊照片讀取外層、但新照片寫進 Original，可分開設定：

```dotenv
GOOGLE_DRIVE_FOLDER_ID=Guests_upload外層資料夾ID
GOOGLE_DRIVE_UPLOAD_FOLDER_ID=Original子資料夾ID
DRIVE_ENABLED=true
```

ID 是網址 `https://drive.google.com/drive/folders/` 後的部分，**不是資料夾名稱**。改完重啟 Node。原本已備份的檔案不會搬移到新資料夾；同內容照片重新主動上傳會建立新檔案，可以用舊照片重新測試。

後端固定讀取 `backend/.env`，避免從不同工作目錄執行時讀錯設定。

若仍沒有照片，打開 <http://localhost:3001/api/health>：

- `driveEnabled=false`：尚未啟用雲端，將 `backend/.env` 改為 `DRIVE_ENABLED=true` 並重啟。
- `driveConnectionState=authorizing`：等待 Google 授權完成。
- `driveConnectionState=failed`：Google 授權失敗，查看 `driveConnectionError`。
- `backupFailed>0`：管理頁會顯示帳號／寫入權限／資料夾不存在／容量等錯誤。
- 沒有 `service`、`version`、`driveEnabled`：可能還在啟動舊版後端，確認 3001 的程序並重啟此版 `backend/server.js`。

Google 授權失效時，先停止 Node，將 `backend/token.json` 改名保留備份，再啟動 Node、用有資料夾寫入權限的 Google 帳號重新授權。不要公開或貼出 credentials.json、token.json 的內容。

## 誤傳照片下架與還原

在管理後台展開「照片管理與照片牆審核」，勾選照片或全選本頁（最多 24 張），按「批次下架」並確認。切換至「已下架」可批次還原，放映需另行核准。

- 下架後，新的賓客請求無法從相簿、自拍搜尋、照片牆或原圖連結取得照片。已下載或已載入的副本無法收回。
- 原圖、備份及人臉索引保留。兩個服務須共用 DATA_DIR，備份時請包含 hidden-photos.json。
- 有下架照片時，重新載入頁面會隱藏「看全部照片」。請將 Drive 備份資料夾設為「受限制」，下架不會變更雲端分享權限。

## 新人雙星照片

登入本機管理後台，展開「新人雙星照片」。選「左右各一張」可分別設定兩張相接的圓形照片。親吻照建議選「共用一張合照」，把兩人相接的位置移到雙星中央。兩種模式的照片和取景會分別保留，賓客只能看到目前選用的版本。選用 JPG、PNG 或 WebP（每張最多 25 MB），拖曳或用方向鍵取景，拉桿縮放，按「儲存雙星」。重新整理相遇星球即可看到。移除單側會顯示星星，兩側都移除時若有設定 COUPLE_PHOTO_URL，會回到原先合照。

縮小後的編輯底圖、位置與裁切圖保存在 DATA_DIR/twins.json，請隨資料備份。賓客只會收到裁切圖。雙星設定獨立於相簿上傳、人臉分組及 Drive 備份。
