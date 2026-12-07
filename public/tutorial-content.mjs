const number = (config, key, fallback) => Number.isFinite(config?.[key]) ? config[key] : fallback;

const tutorials = {
  minesweeper: (config) => ({
    goal: "翻開所有安全格；數字代表周圍八格的地雷數。",
    steps: [
      "數字代表周圍八格的地雷數；第一步只能翻開標示「起」的安全起點。",
      "藍色為揭露模式，黃色為標記模式；按棋盤上方按鈕切換。插旗格須先拔旗才能揭露。",
      `翻到不同地雷每顆加 ${number(config, "penaltySecondsPerDistinctMine", 15)} 秒成績；揭開所有安全格即完成。`
    ],
    schedule: `每輪 ${number(config, "playSeconds", 120)} 秒・共 ${number(config, "rounds", 5)} 輪`
  }),
  zero_sum_grid: (config) => ({
    goal: "在題目牆找出總和為 0 的相鄰 2×2 方格，到自己的鍵盤輸入個數；重疊也要算。",
    steps: [
      `先看題目牆的 ${number(config, "boardColumns", 5)}×${number(config, "boardRows", 5)} 數字盤，檢查每個相鄰 2×2 區塊；重疊也要計數。`,
      "將每個 2×2 區塊的四個數字相加，計算總和為 0 的區塊有幾個。",
      `輸入區塊總數再確認；答錯清空輸入、鎖答 ${number(config, "wrongAnswerLockSeconds", 5)} 秒，倒數照常。`
    ],
    schedule: `每輪 ${number(config, "playSeconds", 60)} 秒・共 ${number(config, "rounds", 10)} 輪`
  }),
  cube_count: (config) => ({
    goal: "數出立體模型實際使用的小方塊總數。",
    steps: [
      "每位玩家的答題牆會顯示同一個可旋轉的 3D 方塊模型。",
      "用模型右側的四向鍵觀察，每按一次旋轉 90 度；每根柱子都是實心。",
      `輸入小方塊總數，再按數字鍵盤右上方的確定；答錯清空輸入並鎖答 ${number(config, "wrongAnswerLockSeconds", 5)} 秒。`
    ],
    schedule: `每輪 ${number(config, "playSeconds", 60)} 秒・共 ${number(config, "rounds", 10)} 輪`
  }),
  solid_puzzle: (config) => ({
    goal: `轉動牆面上的 3D 立體題目，從 ${number(config, "optionCount", 6)} 個 3D 零件中找出能補滿缺口的形狀。`,
    steps: [
      "用題目模型右側的四向鍵旋轉，每按一次旋轉 90 度。",
      "題目呈現現有物件；從六個 3D 零件中找出能補滿外框的形狀，可旋轉、不能鏡像或拆開。",
      `點選 A–F 再按零件選區右上方的確定；確認前可改選。答錯清除選取、鎖答 ${number(config, "wrongAnswerLockSeconds", 5)} 秒，選項保留。`
    ],
    schedule: `每輪 ${number(config, "playSeconds", 30)} 秒・共 ${number(config, "rounds", 20)} 輪`
  }),
  memory_poker: (config) => ({
    goal: `在自己的牆上記住 ${number(config, "memoryCards", 16)} 張牌的位置；蓋牌後選 ${number(config, "selectedCardsRequired", 2)} 張，搭配 ${number(config, "communityCards", 3)} 張公共牌比牌型。`,
    steps: [
      number(config, 'communityRevealSeconds', 0) > 0
        ? `先看公共牌，再記憶 ${number(config, 'memoryCards', 16)} 張牌 ${number(config, 'memorySeconds', 20)} 秒。`
        : `先記憶 ${number(config, 'memoryCards', 16)} 張牌 ${number(config, 'memorySeconds', 20)} 秒；下方灰牌顯示【即將揭曉公共牌】，此時不能選牌。`,
      `蓋牌後，下方置中的 ${number(config, 'communityCards', 3)} 張公共牌原地亮起。選 ${number(config, 'selectedCardsRequired', 2)} 個位置並確認鎖定，組成 ${number(config, 'communityCards', 3) + number(config, 'selectedCardsRequired', 2)} 張牌。不同玩家可選同張。`,
      "選滿者到時自動提交；少選者得 0 分。依德州牌型、點數比大小；同分平手，不比花色或選牌速度。"
    ],
    schedule: `記憶 ${number(config, "memorySeconds", 20)} 秒・選牌 ${number(config, "selectionSeconds", 10)} 秒・揭曉 ${number(config, "revealCountdownSeconds", 3)} 秒・共 ${number(config, "rounds", 5)} 輪累積`
  }),
  map_view: (config) => config.questionMode === 'maze_locate' ? ({
    goal: config.answerMode === 'direct_map_cell'
      ? (config.mazeViewRect ? '看自己牆面上方的走廊畫面，在下方地圖找出拍攝者的位置與面向。' : '看題目牆上的走廊畫面，在答題牆地圖上找出拍攝者的位置與面向。')
      : '看題目牆上的走廊畫面，在迷宮俯視地圖上找出拍攝者站在哪一格、面向哪個方向。',
    steps: [
      '畫面中深色是牆、淺色是走道；牆上缺口是岔路，地板橫線一條代表一格，用來數距離。',
      config.answerMode === 'direct_map_cell'
        ? (config.mazeViewRect ? '看自己牆面上方的走廊，在下方地圖點走道格，選方向，再按右側「確定」。' : '在答題牆點選走道格，再選北、東、南或西，最後按確定。')
        : '地圖上有 1–6 號選項，箭頭是面向的方向。點選號碼，再按上方確定。',
      config.answerMode === 'direct_map_cell'
        ? `位置或方向答錯會清除選取並鎖答 ${number(config, 'wrongAnswerLockSeconds', 5)} 秒。`
        : `答錯會清除選取並鎖答 ${number(config, 'wrongAnswerLockSeconds', 5)} 秒；不會刪除選項。`
    ],
    schedule: `每輪 ${number(config, 'playSeconds', 30)} 秒・共 ${number(config, 'rounds', 20)} 輪`
  }) : config.questionMode === 'object_views' ? ({
    goal: '觀察同一物件的正視圖、上視圖與右側視圖，從六個立體物件中找出正解。',
    steps: [
      '題目呈 L 型：正視圖在下方，上視圖在正上方，右側視圖在正右方。',
      '六個選項正面相似，須一起比對上方和右側的輪廓與結構；朝向固定，不需旋轉。點選 A–F，再按上方確定。',
      `答錯會清除選取並鎖答 ${number(config, 'wrongAnswerLockSeconds', 5)} 秒；不會刪除選項。`
    ],
    schedule: `每輪 ${number(config, 'playSeconds', 30)} 秒・共 ${number(config, 'rounds', 20)} 輪`
  }) : ({
    goal: "對照題目牆的第一人稱景象與牆面平面圖，找出拍攝者的位置和面向。",
    steps: [
      `選擇 ${number(config, "optionCount", 6)} 個候選之一；答案包含位置與方向，兩者都要正確。`,
      "先點選 A–F，再按牆面底部的確認鍵。",
      `答錯會清除選取並鎖答 ${number(config, "wrongAnswerLockSeconds", 5)} 秒；不會刪除選項。`
    ],
    schedule: `每輪 ${number(config, "playSeconds", 30)} 秒・共 ${number(config, "rounds", 20)} 輪`
  }),
  memory_sequence: (config) => {
    const memoryTimes = config?.memorySecondsByRound ?? [6, 6, 5, 5, 4, 4, 3, 3, 2, 2];
    const low = Math.min(...memoryTimes), high = Math.max(...memoryTimes);
    return {
      goal: "記住黑底白字的數字位置；數字蓋成白格後，由 1 開始依序點到最大數字。",
      steps: [
        `記憶時間依輪次為 ${low}–${high} 秒；蓋牌後有 ${number(config, "answerSeconds", 18)} 秒作答。`,
        `黑色空格不扣心。數字順序按錯扣 1 心，數字全部蓋回並從 1 重來；不鎖答。`,
        `${number(config, "heartsPerRound", 3)} 顆心用完即淘汰；依序完成整串即可完成本輪。`
      ],
      schedule: `共 ${number(config, "rounds", 10)} 輪・每輪記憶 ${low}–${high} 秒／作答 ${number(config, "answerSeconds", 18)} 秒`
    };
  },
  slitherlink: (config) => ({
    goal: "在點與點之間畫線，連成一條不交叉、不分岔的封閉迴圈；格子裡的數字代表這一格四邊有幾條線。",
    steps: [
      "格內數字代表四邊的線數。按同一鍵切換藍色「畫線」或黃色「打叉」再點邊；同一記號再點一次可擦除。",
      "「全清」會清空自己的棋盤；按「上一步」可以還原。叉叉只是記號。",
      "連成一條不交叉、不分岔的封閉圈即完成；答錯不鎖答，可隨時修改。"
    ],
    schedule: `每輪 ${number(config, "playSeconds", 180)} 秒・共 ${number(config, "rounds", 3)} 輪`
  })
};

export function getGameTutorial(gameId, config = {}) {
  const build = tutorials[gameId];
  if (!build) throw new Error(`沒有設定遊戲教學：${gameId}`);
  return build(config);
}
