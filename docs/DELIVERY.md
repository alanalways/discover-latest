# 開發、測試與發布

## Gemini 金鑰

只在執行後端的地方設定。修改後重啟後端。私人個股行情與 Gemini 測試請依 HANDOFF.md 啟用 PREVIEW_GEMINI。

* Codex Cloud 使用「HTTP 機密資料」管理 GEMINI_API_KEY，目標環境變數同名，限制到 generativelanguage.googleapis.com。代理只會在符合的 HTTPS 請求中替換占位值。已有設定時先查綁定狀態，避免重複新增。詳見[交接文件](HANDOFF.md)。
* Hugging Face 正式服務請到該 Space 的 Settings → Variables and secrets → New secret 新增 GEMINI_API_KEY。
* 本機開發可在與 app.py 同層的 .env 寫入一行 `GEMINI_API_KEY=你的金鑰`。backend/config.py 會讀取它。若另有設定 GEMINI_API_KEYS，後者優先。

不要貼到聊天、提交到 Git，或使用 VITE_ 前綴。完整分析還需要其他服務，例如 NVIDIA。請依 Google 專案確認可用模型及免費配額。

## 在 Linux 重現 CI

使用非 root 帳號、Python 3.11.18、Node 24.24.0 與 Docker。在專案根目錄執行以下指令。瀏覽器安裝系統套件可能需要 sudo。

```bash
python -m pip install uv==0.13.9
bash scripts/lock.sh
git diff --exit-code -- requirements.lock requirements-dev.lock
uv venv --python "$(which python)" .venv
source .venv/bin/activate
uv pip sync --require-hashes requirements-dev.lock
uv pip check
ruff check --select E9,F63,F7,F82 backend tests scripts app.py
python -m compileall -q backend tests scripts app.py
python -m pytest -q tests --junitxml=results.xml
python tests/check_quota_postgres.py
(cd frontend && npm ci && npm run lint && npm run build)
python scripts/check_bundle.py
python -m playwright install --with-deps chromium
bash scripts/browser-test.sh
docker build -t discover-latest:ci .
bash scripts/container-test.sh discover-latest:ci
python scripts/deploy_space.py
```

受管理網路若需要自訂 CA，可在 docker build 加上 `--secret id=ca_bundle,src=/etc/ssl/certs/ca-certificates.crt`。確認該檔包含可信的 CA。瀏覽器測試使用本機展示服務。需要自行檢視時，在建置後執行 `PREVIEW_GEMINI=1 python -m uvicorn backend.main:app --port 3000 --lifespan off`。

## 版本更新

* Python 執行期依賴在 requirements.txt，開發工具在 requirements-dev.in。修改限制後執行 `bash scripts/lock.sh`。單一升級用 `bash scripts/lock.sh --upgrade-package 套件名稱`，整批用 `bash scripts/lock.sh --upgrade`。檢查並一起提交兩份含雜湊的 lock。開發環境沿用執行期解析結果。
* 前端在 frontend 內使用 npm install 更新並提交 package.json 和 package-lock.json。Dependabot 每週檢查 npm、GitHub Actions 和 Docker。更新基底映像時同步核對 .python-version、frontend/.nvmrc 和 Dockerfile 的版本與摘要。
* 首頁入口 JS gzip 上限為 80,000 bytes。超標時先檢查是否把圖表等延遲載入模組帶回入口。此指標不涵蓋所有網路流量。

## 發布與復原

PR、推送到 main 或手動執行都會跑驗證和容器測試。可在 Actions 下載 test-results。要發布時先完成以下設定。

1. 備份資料庫，檢查已套用的版本，在 Supabase 依序套用 backend/migrations 內尚未執行的 001 至 006。確認 service_role 可執行 consume_analysis_quota、replace_portfolio、review_upgrade、set_subscription 與 expire_subscription，一般使用者不能直接執行。工作流程不會修改資料庫。
2. 先建立 Docker Space，設定後端需要的供應商、身分驗證和資料庫 secrets。在 GitHub 的 production Environment 設定只允許寫入目標 Space 的 HF_TOKEN secret，以及值為 owner/name 的 HF_SPACE_ID variable。建議限制 main 分支並啟用審核。
3. 到 Actions → CI and Spaces deployment → Run workflow，選 main 並勾選 deploy。兩個驗證工作都通過後才會發布。部署腳本預設只檢查清單。發布時只新增或覆寫清單內的檔案，既有遠端多餘檔案需另行核對。
4. 核對日誌中的新舊 Space revision。工作流程等候新版本 RUNNING，仍需確認 /health 內容、登入與資料讀寫。若失敗，先檢查 Space 建置和執行日誌，再於 main 還原有問題的變更，重新驗證並手動發布。資料庫復原需另外評估相容性與備份。
