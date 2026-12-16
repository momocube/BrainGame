# 704 腦力競賽｜2026-12-16 v64 驗證紀錄

從 v63 `7ca0d510` 建立功能分支 `field/v64-spatial-v62-ui`。本版規則 1.0.39、手冊 v1.60。只修改功能分支，不合併或推送 `main`；核對 `origin/main` 仍為 `256717fa1412fc85b61a5aa8aae33320ca6f5fc0`。

## 本版變更

- 3D 數方塊與立體拼圖的個人作答 UI 完整恢復 v62 幾何。
- 共用確認鍵恢復為 `x=444, y=134, 188×64`。
- 十人長牆模型區恢復為 `x=6, y=211, 430×309`；四向旋轉鍵回到模型右側十字排列，自動旋轉恢復為 `x=444, y=448, 188×66`。
- 數方塊恢復 v62 輸入值位置 `x=8, y=134, 425×64` 與底部數字鍵盤 `x=8, y=538, 624×底部`；立體拼圖六個零件選項恢復 `x=8, y=532, 624×底部` 的三欄兩列排列。
- 畫面與觸控命中仍由同一份控制矩形產生。v63 的其他修改全部保留，包括數方格左右版面、踩地雷與數迴長牆尺寸、迷宮 10 題、數字速記逐題時間、頭像、地板名牌與最終排名牆。

## 驗證結果

- 1–10 人、九款遊戲、作答與揭曉共 320 個階段、1,760 個玩家畫面：`issues: {}`、`errors: []`。
- 十人專用預覽稽核涵蓋 9 款遊戲共 32 個階段、320 個玩家畫面，同為 `issues: {}`、`errors: []`；另產出 P1、P4、P8 的數方塊與立體拼圖畫面，人工確認已恢復 v62 排列。
- 十人實際操作腳本首次在撲克第 15 張牌的 Playwright 可見性等待中止；同一建置立即重跑後，九款遊戲與最終排名全部通過。首次中止不是版面裁切、重疊或引擎判定錯誤。
- 完整 Node 回歸為 **350/357 通過，7 項失敗**。七項名稱與 v63 相同，沒有新增：
  - TouchService reconnect preserves joined players and settled scores until staff resumes
  - all seven game sets run every configured round and return to the lobby
  - all seven games accept correct inputs from every TouchService player zone
  - eight same-frame correct submissions are all accepted before the round settles
  - round points average occupied ranks and leave unranked players at zero
  - touch hit regions match the board, keypad, card and choice layouts
  - normal stage mouse input works without TouchService and the lobby API preserves persisted scores
- 尚待現場驗收：場館 Windows 啟動、投影可讀性、實體手掌觸控、音效與十人同場完整流程。
