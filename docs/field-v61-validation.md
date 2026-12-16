# 704 腦力競賽｜2026-12-16 v61 驗證紀錄

以 v60（8bf97ac5）為底，功能分支 `field/v61-player-walls`。規則 1.0.37，手冊 v1.57。十人正對入口的長牆為 P1、P2、P3、P10；門牆兩站為 P8、P9。

- 門口 P8、P9（九、十人）：門牆 x=1408..2688 拆為兩個 640×640 區，觸控來源與投影同一分界，保留入口。逐款比對側牆 P4 與門口兩站的個人區、上下兩區及題面、鍵盤、確認位置；門口兩站不再套用 85% 縮放。
- 長牆四站：按完整牆面字級繪製上方資訊；九款遊戲作答、揭曉在不同牆向用文字實際縮放倍率比對，並檢查文字或題面有無裁切。1–10 人共 320 個階段、1,760 個玩家畫面，沒有在檢查項目發現越界、裁切、字級或門牆版型差異。包含撲克記牌、可選、鎖定，數字速記記憶與作答。
- 長牆迷宮：同一題、同一站、同一縮放分別截取 v60、v61。走廊圖等比例從 210×126 增至約 281×169 個牆面像素；與地圖的間距從 65.1 降至 5.6 像素。確定鍵從 124.6×60.2 改為 78.4×157.5，下面的俯視迷宮仍為約 324×324。作答及揭曉均有檢查。九人測 7×7，十人測 9×9；十人長牆四站先拍圖確認不會送出，再分別點確定鍵上半或下半，六站（含門口兩站）作答均送到本人。
- 撲克：一到十人，每位自己的比牌表都與引擎結算的全員名單、順序與牌型相符；有完整牌型者都顯示五張圖牌。九、十人模擬以滑鼠逐站選兩張牌、鎖定；包含並列與未選滿，核對本人名次、得分、五張牌及全員各列，不使用入口或地板的共同比牌牆。
- 九人、十人九款遊戲滑鼠操作、揭曉及總排名檢查通過。站位與觸點專項 24/24 通過。分別在實際遊戲模式映射 704 感應點陣，逐站覆蓋 9×9 地圖全部 81 格、10×10 踩雷 100 格、60 個數迴邊，以及迷宮確定鍵的上、下兩半；以上是場地設定檔模擬。
- 獨立的舊版 `verify-gameplay-stage.mjs` 在 v60、v61 均中止於立體拼圖舊測資找不到圖片而呼叫 `decode()`，無法跑到後段。上列新版實際操作與逐人比牌檢查使用 `verify-ten-player-stage.mjs`、`audit-field-wall.mjs`，不將舊腳本列為通過。
- 尚待實機：EXE 在 704 場館啟動、投影上下邊緣、長牆最遠岔路、門側交界與手掌觸感、十人同場均待現場驗收。
- 完整測試：350/357 通過；7 個失敗名稱與 v60 逐一比對一致：
  - TouchService reconnect preserves joined players and settled scores until staff resumes
  - all seven game sets run every configured round and return to the lobby
  - all seven games accept correct inputs from every TouchService player zone
  - eight same-frame correct submissions are all accepted before the round settles
  - normal stage mouse input works without TouchService and the lobby API preserves persisted scores
  - round points average occupied ranks and leave unranked players at zero
  - touch hit regions match the board, keypad, card and choice layouts
- Windows ZIP：app.asar 逐檔核對 11,354 個來源檔案，含自包含 TouchService 與現場手冊；ZIP 完整解壓比對。桌面包 401,404,713 bytes，SHA-256 `274457980efc2602a9aca36e1bc9c76a7b73b8b4fbd23568e8f90f1796c2a2f9`，與封裝輸出相同。
