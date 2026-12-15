# BrainGame 現場 v59｜驗證紀錄
2026-12-15 · Windows x64 · 規則 1.0.36 · 手冊 v1.55 · 前版 Windows v57（618c92b9）

- 9、10 人各跑九款全部 70 輪（含逾時結算），每輪人數與結果筆數一致、每款結束回大廳。用實際引擎送同批杯球選擇和確認，所有人並列第一各得 9／10 分，分數可接回及匯出 CSV。數方格最後兩人同一批送出，N−1 截止不漏掉其中一位。
- 依 704 面板設定把感應點投影回 CAD，兩種人數中每一站都至少覆蓋 9×9 迷宮 81 格、10×10 踩地雷 100 格、5×5 數迴 60 條可直拍線。這是固定幾何試算，不是硬體精度或跨站抗誤觸的保證。
- Chrome＋正式投影資產＋測試場次：九／十人兩種站位的九款第一輪、個人揭曉與十人總排名均有呈現。於 P9／P10 用滑鼠核對旗子與最外格、數方格輸入、3D 自轉、數方塊鍵盤末列、撲克最末張、迷宮選格與朝向、速記第一個數字、數迴最下列邊、杯球選杯。兩面門側完整列出所有撲克結果，排名卡片尺寸一致。校正另用正式後台和舞台 HTTP 服務確認兩種人數的牆面與後台會同步亮起。
- 關閉重開兩次仍可從待機選擇接回原十人場次；未完成的輪從教學重開，保留題組和累積分數。歷史八人場次保留上限。新場的 11 人被拒。併列排列測試列舉 1–10 人全部名次分布。
- 同機 Chrome 無頭測試各兩次，2.6 秒採樣，使用正式舞台與 200ms 快照。對照 v57 八人及 v59 十人，記錄兩次中最長的影格間隔（毫秒）：杯球第五關 200／266，數方塊全員自轉 50／84，數迴連續輸入 117／167。十人換杯的第 95 百分位是 50–83ms。這些是整個瀏覽器影格間隔，有受本機負載影響；未在實體投影或場館 GPU 測量。
- 封裝比對 app.asar 內 11,353 個程式／素材／設定、操作手冊與 TouchService；另實際解壓並核對整包每個檔案與桌面副本 SHA-256。測試機啟動正式 EXE 時 Windows 回報「應用程式控制原則已封鎖此檔案」，不能視為 EXE 啟動已驗收。
- `npm test`：343/356；v57 為 331/344。以下 13 個未通過的測試名稱完全相同，保留追蹤：

- difficulty boundaries generate valid questions for every round band
- all four locking games reject answers until exactly five active seconds have elapsed
- round points average occupied ranks and leave unranked players at zero
- eight same-frame correct submissions are all accepted before the round settles
- all seven game sets run every configured round and return to the lobby
- all seven games accept correct inputs from every TouchService player zone
- touch hit regions match the board, keypad, card and choice layouts
- TouchService reconnect preserves joined players and settled scores until staff resumes
- mouse input hits numeric keys across player layouts and ignores stale phases
- maze recovery preserves completed results and avoids repeating them
- saved object-view sessions keep their old mode with the new default bank
- maze projection shows the view and six positions but no answer until results
- normal stage mouse input works without TouchService and the lobby API preserves persisted scores
