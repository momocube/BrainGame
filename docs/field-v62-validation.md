# 704 腦力競賽｜2026-12-16 v62 驗證紀錄

從 v61 `6400703a` 建立 `field/v62-puzzle-answers`。沿用規則 1.0.37，手冊 v1.58。題庫、抽題、矩形的判定方式、計分與結算秒數不變。

- **數迴：** 十人長牆保留棋盤與模式鍵的位置。棋盤下方分成左鍵、兩行規則、右鍵；短牆與門側站位的規則在棋盤下方，說明和「上一步」圖示均不壓按鈕文字。以正式圖層檢查規則矩形沒有碰到棋盤圓點、畫線／打叉、「全清」或「上一步」。
- **實際操作：** 九、十人測試分別在 P9 與 P10 用滑鼠打叉、點說明（棋盤不變）、「上一步」撤銷、再次打叉、「全清」及「上一步」恢復清除前狀態。九、十人各九款遊戲的操作、揭曉與總排名也通過。
- **數方格：** 現行 100 題由程式獨立加總核對，每題有 2–12 個解，共 647 個。過去已把矩形傳到結算，但重複畫在同一盤面，且少人場次的個人區並未展示全部解圖。現改以各自獨立的編號小圖揭曉，一張只標一個矩形；每位玩家及適用場次的共用題目牆都看得到。
- **整庫畫面核對：** 在十人正式舞台逐題替換為發行題庫的結果，檢查 100 題 × 10 玩家牆 = 1,000 個揭曉畫面。每張圖的編號、實際繪製的矩形四邊、原盤數字及空缺、卡片是否同時存在、是否越界或重疊都與題庫核對。另檢查作答時沒有答案圖。附圖取自十人長牆最多 12 解的題目。
- **所有站位：** 瀏覽器量測 1–10 人、9 款遊戲、320 個階段、1,760 個玩家畫面，沒有測到所查項目的裁切或碰撞。數方格、舊線條矩形、數迴及多人站位專項 46/46；舊線條數矩形的已存場次也測過只存總數時的揭曉相容性。
- 尚待現場：場館 Windows 啟動、投影實際字級、12 張解圖的可讀性與揭曉時間、實體感應器及多人手掌操作。瀏覽器和模擬觸點不是場館驗收。
- 1–8 人的共用題目牆另以 12 解極值核對；每種配置均完整顯示 12 張解圖，沒有越過題目牆。
- 完整測試：350/357 通過；7 個失敗名稱與 v61 逐項一致：
  - TouchService reconnect preserves joined players and settled scores until staff resumes
  - all seven game sets run every configured round and return to the lobby
  - all seven games accept correct inputs from every TouchService player zone
  - eight same-frame correct submissions are all accepted before the round settles
  - normal stage mouse input works without TouchService and the lobby API preserves persisted scores
  - round points average occupied ranks and leave unranked players at zero
  - touch hit regions match the board, keypad, card and choice layouts
- 完整 Windows ZIP 已解壓逐檔驗證；封裝另核對 11,355 個來源檔、TouchService 及手冊。複製到桌面後的 ZIP 與建置輸出 SHA-256 相同：`7d6af4e114a4603f4427a60b09e9d2fd0e0b2928e41131cf392a543f4db39988`；401,405,744 bytes。
