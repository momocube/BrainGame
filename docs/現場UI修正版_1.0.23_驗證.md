# 現場 UI 修正版 1.0.23｜驗證紀錄

日期：2026-12-03。來源分支：feature/maze-locate，基準 main 第 29 版 256717f；本次不修改 main。

## 已完成

- 公共牌固定 2:3 比例，選牌與結算共用容器，避免階段切換變大／變形。
- 數方塊與立體拼圖：個人結算顯示正解及本輪分數，保留五秒再進下一題倒數。
- 上述兩款與撲克確定鍵上移，畫面及座標命中同步；舊空白確定格不再送出。
- 3D 模型區放大至 440×288，四向旋轉移至右側。
- 迷宮個人地圖直接標示正確格與朝向，3D 格線改粗黑；方向與確定分列地圖兩側。

## 自動化驗證

- JavaScript 語法及規則驗證通過。
- 規則／舞台／控制專項 **44/44 通過**，涵蓋 1–8 人旋轉、迷宮與撲克座標輸入，以及五秒答案與答案不提前公開。
- 完整 `npm test`：**286 項、272 通過、14 失敗**。修改前基準為 282 項、268 通過、14 失敗；新增四項通過，失敗測試名稱與基準相同，不能宣稱完整回歸全綠。
- 下列既有測試仍失敗（未在本次 UI 任務改動其玩法或預期）：
  1. difficulty boundaries generate valid questions for every round band
  2. all four locking games reject answers until exactly five active seconds have elapsed
  3. round points average occupied ranks and leave unranked players at zero
  4. eight same-frame correct submissions are all accepted before the round settles
  5. all seven game sets run every configured round and return to the lobby
  6. all seven games accept correct inputs from every TouchService player zone
  7. touch hit regions match the board, keypad, card and choice layouts
  8. TouchService reconnect preserves joined players and settled scores until staff resumes
  9. mouse input hits numeric keys across player layouts and ignores stale phases
  10. maze recovery preserves completed results and avoids repeating them
  11. saved object-view sessions keep their old mode with the new default bank
  12. maze projection shows the view and six positions but no answer until results
  13. normal stage mouse input works without TouchService and the lobby API preserves persisted scores
  14. each tap cycles line → cross → blank and crosses never block completion
- 日誌保留本機 tmp/ui-123-final-full.log、tmp/ui-123-final-focused.log，不提交產物。

## 瀏覽器驗證

使用隔離測試伺服器載入正式 stage 資產及真實 GameEngine 快照，沒有修改正式伺服器或繪製 watchdog。

- 四位玩家數方塊結算均顯示正確數量 11 與模型；拼圖均顯示正確零件 E；迷宮均在 E3 標示朝南箭頭，結算不保留可操作方向／確定鍵。
- 個人結算維持 128px 頭部＋512px 答案區，拼圖內容無溢位。
- 撲克所有題目面板的公共牌在選牌及結算均為 135×203（取整後）本地尺寸，比例約 2:3，前後一致。
- 375×812 手機預覽無橫向溢位，模型 440×288、拼圖確定鍵 192×104，文字未超出控制。
- 四向旋轉文字最終修為上下排列，量測內容範圍不超出 92×60 的按鈕內框。
- 實際滑鼠點第一位玩家旋轉，模型視角由 45° 變為 315°；點迷宮 E3、朝南及側邊確定，真實引擎回報 done=true、畫面顯示「答對了!」。
- Console error 檢查未出現錯誤。
- 截圖工具回傳未能可靠目視，因此以上是 DOM／幾何及互動驗證，不是完整視覺驗收。

## 交付與現場限制

- 僅使用最終 ZIP：`704-現場測試-2026-12-03-rules-1.0.23-2.zip`。同版 -1 是旋轉鍵文字微調前的中間封裝，勿帶去現場；舊包保留不覆寫。
- ZIP 完整解壓縮至新資料夾後雙擊 704-Brain-Game.exe；Electron、自包含 TouchService、設定、圖像、27 個 WAV 與 v1.27 手冊均隨包。
- 建置流程驗證必要檔案、音訊與 TouchService 雜湊、手冊，以及 ZIP 解壓後全檔案一致性；交付前另比對 src/public/config 與 app.asar。
- 未驗證正式 EXE 視窗啟動、實體投影、TouchService 裝置或喇叭。請現場確認按鍵高度、每個玩家的觸點、五秒答案及多人完整流程。
- 新開場次以使用新幾何，勿刪除歷史資料。若 Windows 應用程式控制阻擋，交管理人員處理，不停用安全政策。
