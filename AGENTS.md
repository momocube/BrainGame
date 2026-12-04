# 專案共同記憶

開始處理此專案時，先閱讀根目錄 `MEMORY.md`，了解最近交付、已確認需求、驗證範圍及尚待處理事項，再查看相關原始碼。

使用者當次指示優先於共同記憶；更新功能或交付新版後，同步維護 `MEMORY.md` 的現況。保留工作目錄中既有且與當次任務無關的變更。

每次修改完成並交付一個版本時，將台灣交付日期與接續上一版的整數版號寫入 `config/field-release.json`（跨日不歸零）。執行 `npm run make:field-test` 製作完整 Windows x64 可攜版，核對 ZIP 內容後提供檔案連結。名稱固定為 `BrainGame-YYYY-MM-DD-v版號-win-x64.zip`，不覆寫舊版。所有修改留在開發分支，不得推送或合併至 GitHub main。
