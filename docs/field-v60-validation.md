# 704 腦力競賽｜2026-12-16 v60 驗證紀錄

以 Windows v59（edc8a40a）為底，功能分支 `field/v60-wall-ui`。規則 1.0.37、手冊 v1.56。請新開場次套用；恢復 v59 場次沿用原來的出題與秒數。

- 數字速記：逐輪核對 4–13 個數字，記憶階段不接受輸入；蓋牌後第 11,999 毫秒仍可作答，12,000 毫秒結算。
- 迷宮：v59 新場的直接定位模式即時生成。本版逐題比對 12/14 離線閱覽本內嵌的地圖、答案與第一人稱 SVG，102/102 相符。交付的 JSON 與同目錄原檔逐位元一致，SHA-256 為 `f569403f1608e589eff1026f8a2b959e908d3af2cc02a11ff564641daf34d3dc`。
- 每道迷宮逐一枚舉同圖走道與四個朝向。在 310×186 的預覽尺寸，每個錯誤視角相對正解都有至少六個連續像素欄的牆緣高度差達兩像素。實際走完 20 輪並核對題號、地圖尺寸及作答；同一局題號不重複。另測接回舊場及新題庫已完成輪次。
- 1–10 人、九款遊戲，瀏覽器量測共 290 個階段、1,595 個玩家站位畫面。檢查的按鈕文字與題面均未測出越界或被上層裁切。十人長牆為 P1、P2、P3、P10。
- 正式舞台滑鼠實測：九人與十人逐站選杯並按上方確定；在 P9／P10 實測迷宮選格、朝向及確認，也操作其餘七款遊戲並看揭曉。數迴的測試等待切換模式後的新棋盤出現，再以兩個可見圓點的中點操作，避免舊 SVG 在重繪時回傳已失效的座標。
- 完整測試：350/357 通過。以下 7 個未過的名稱皆在 v59 的 13 項清單內；沒有新增失敗名稱，既有問題仍需追蹤。
  - round points average occupied ranks and leave unranked players at zero
  - eight same-frame correct submissions are all accepted before the round settles
  - all seven game sets run every configured round and return to the lobby
  - all seven games accept correct inputs from every TouchService player zone
  - touch hit regions match the board, keypad, card and choice layouts
  - TouchService reconnect preserves joined players and settled scores until staff resumes
  - normal stage mouse input works without TouchService and the lobby API preserves persisted scores
- Windows x64 ZIP 完整解壓逐檔核對；app.asar 與來源的 11,354 個程式、素材、設定檔一致，另檢查手冊及自包含 TouchService。桌面 ZIP 為 401,404,680 bytes，SHA-256 `0e0023ba12bce089811427aee72c2f22ac2f8d8c4bb9fc27038d6d4408de9018`。
- 尚未驗收正式 EXE 在場館機器啟動、實體投影、手掌觸點與十人同場。優先看長牆揭曉、數方格右下角、數字速記第二與後段關卡是否仍太趕。
