const number = (config, key, fallback) => Number.isFinite(config?.[key]) ? config[key] : fallback;

const tutorials = {
  minesweeper: (config) => {
    const seconds = number(config, 'playSeconds', 300);
    return {
      goal: '翻開所有安全格。每人自選第一格，首揭一定安全；每盤最多 8 顆雷。'+(config.pointsPerCorrectFlag?'結算時每標對一顆雷加 1 分。':''),
      steps: [
        '點任一格開始，第一輪首揭約四到五成。數字是周圍八格的地雷數。',
        '按藍色眼睛「揭露」翻格；按黃色旗子「標記」插旗，再點同格可拔旗。'+(config.pointsPerCorrectFlag?'錯旗或拔掉的旗不加分。':''),
        `每踩到一顆新雷，成績加 ${number(config, 'penaltySecondsPerDistinctMine', 3)} 秒，紅色遮罩鎖定自己 ${number(config, 'wrongAnswerLockSeconds', 3)} 秒。`
      ],
      schedule: `共 2 輪：6×6 → 10×10・每輪 ${seconds % 60 === 0 ? seconds / 60 + ' 分鐘' : seconds + ' 秒'}` + (config.endCondition?.startsWith('n_minus_one')?'；多人剩一人未完成即結算，單人須完成或到時。':'')
    };
  },
  zero_sum_grid: (config) => config?.boardColumns && !config.questionMode ? ({
    goal: "在題目牆找出總和為 0 的相鄰 2×2 方格，到自己的鍵盤輸入個數；重疊也要算。",
    steps: [
      `先看題目牆的 ${number(config, "boardColumns", 5)}×${number(config, "boardRows", 5)} 數字盤，檢查每個相鄰 2×2 區塊；重疊也要計數。`,
      "將每個 2×2 區塊的四個數字相加，計算總和為 0 的區塊有幾個。",
      `輸入區塊總數再確認；答錯清空輸入、鎖答 ${number(config, "wrongAnswerLockSeconds", 5)} 秒，倒數照常。`
    ],
    schedule: `共 ${number(config, "rounds", 5)} 輪・每輪 ${number(config, "playSeconds", 60)} 秒`
  }) : config.questionMode === 'rectangle_detective' ? ({
    goal: '沿著題目牆上的線，找出所有矩形。正方形也算。',
    steps: [
      config.questionBank === 'v2' ? '先從 3×3 九宮格開始，再挑戰 U 形和三角形。只數四邊完整的矩形。' : '第一輪從 3×3 九宮格開始。沿著線找出四邊完整的矩形。',
      '小格能拼成大矩形；正方形、互相重疊的矩形都要算，每個只算一次。',
      `在自己的鍵盤輸入總數，再按確定。答錯清空並鎖答 ${number(config, "wrongAnswerLockSeconds", 5)} 秒。`
    ],
    schedule: `共 5 輪・每輪 ${number(config, "playSeconds", 60)} 秒・由易到難`
  }) : ({
    goal: '數出框內總和等於目標數的矩形。位置或大小不同就各算一個，即使共用格子也算。',
    steps: [
      '沿格線數矩形：單格、單行、單列和跨多行的矩形都算。正方形也是矩形。',
      config.questionBank==='v2' ? '空白是空缺，框到就不算。0 和負數都要加進去；不同的框可以重疊。' : '加總框內所有數字，等於目標才算。位置或大小不同就分開算，即使重疊也算。',
      `在自己的鍵盤輸入矩形的個數，按「確定」。答錯會清空並鎖答 ${number(config, 'wrongAnswerLockSeconds', 5)} 秒。`
    ],
    schedule: `共 ${number(config, 'rounds', 5)} 輪・每輪 ${number(config, 'playSeconds', 60)} 秒`
  }),
  cube_count: (config) => ({
    goal: "數出立體模型實際使用的小方塊總數。",
    steps: [
      "每位玩家的答題牆會顯示同一個可旋轉的 3D 方塊模型。",
      "用四向鍵每次旋轉 90 度；按「自動旋轉」順時針轉，再按即停。每根柱子都是實心，空位不算。",
      `輸入小方塊總數，再按數字鍵盤右上方的確定；答錯清空輸入並鎖答 ${number(config, "wrongAnswerLockSeconds", 5)} 秒。`
    ],
    schedule: `每輪 ${number(config, "playSeconds", 60)} 秒・共 ${number(config, "rounds", 5)} 輪`
  }),
  solid_puzzle: (config) => ({
    goal: `轉動牆面上的 3D 立體題目，從 ${number(config, "optionCount", 6)} 個 3D 零件中找出能補滿缺口的形狀。`,
    steps: [
      "四向鍵每按一次旋轉 90 度；按「自動旋轉」順時針轉，再按即停。",
      "題目呈現現有物件；從六個 3D 零件中找出能補滿外框的形狀，可旋轉、不能鏡像或拆開。",
      `點選 A–F 再按零件選區右上方的確定；確認前可改選。答錯清除選取、鎖答 ${number(config, "wrongAnswerLockSeconds", 5)} 秒，選項保留。`
    ],
    schedule: `每輪 ${number(config, "playSeconds", 60)} 秒・共 ${number(config, "rounds", 5)} 輪`
  }),
  memory_poker: (config) => ({
    goal: `在自己的牆上記住 ${number(config, "memoryCards", 16)} 張牌的位置；蓋牌後選 ${number(config, "selectedCardsRequired", 2)} 張，搭配 ${number(config, "communityCards", 3)} 張公共牌比牌型。`,
    steps: [
      number(config, 'communityRevealSeconds', 0) > 0
        ? `先看公共牌，再記憶 ${number(config, 'memoryCards', 16)} 張牌 ${number(config, 'memorySeconds', 20)} 秒。`
        : `先記憶 ${number(config, 'memoryCards', 16)} 張牌 ${number(config, 'memorySeconds', 20)} 秒；灰牌顯示【即將揭曉公共牌】，此時不能選牌。`,
      `蓋牌後，${number(config, 'communityCards', 3)} 張公共牌原地亮起。選 ${number(config, 'selectedCardsRequired', 2)} 個位置並確認鎖定，組成 ${number(config, 'communityCards', 3) + number(config, 'selectedCardsRequired', 2)} 張牌。不同玩家可選同張。`,
      "選滿者到時自動提交；少選者得 0 分。依德州牌型、點數比大小；同分平手，不比花色或選牌速度。"
    ],
    schedule: `每輪共 ${number(config, "memorySeconds", 20) + number(config, "selectionSeconds", 37) + number(config, "revealCountdownSeconds", 3)} 秒：記憶 ${number(config, "memorySeconds", 20)} 秒・選牌 ${number(config, "selectionSeconds", 37)} 秒・揭曉 ${number(config, "revealCountdownSeconds", 3)} 秒・共 ${number(config, "rounds", 5)} 輪累積`
  }),
  map_view: (config) => config.questionMode === 'maze_locate' ? ({
    goal: config.answerMode === 'direct_map_cell'
      ? (config.mazeViewRect ? '看右大牆或自己牆面上方的走廊畫面，在自己的下方地圖找出拍攝者的位置與面向。' : '看題目牆上的走廊畫面，在答題牆地圖上找出拍攝者的位置與面向。')
      : '看題目牆上的走廊畫面，在迷宮俯視地圖上找出拍攝者站在哪一格、面向哪個方向。',
    steps: [
      '畫面中深色是牆、淺色是走道；牆上缺口是岔路，地板橫線一條代表一格，用來數距離。',
      config.answerMode === 'direct_map_cell'
        ? (config.mazeViewRect ? '看右大牆或自己的走廊，在自己的地圖點走道格，選方向，再按右側「確定」。' : '在答題牆點選走道格，再選北、東、南或西，最後按確定。')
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
    schedule: `每輪 ${number(config, "playSeconds", 30)} 秒・共 ${number(config, "rounds", 10)} 輪`
  }),
  memory_sequence: (config) => {
    const memoryTimes = config?.memorySecondsByRound ?? [6, 6, 5, 5, 5, 5, 5, 5, 5, 5];
    const low = Math.min(...memoryTimes), high = Math.max(...memoryTimes);
    const answerTimes = config?.answerSecondsByRound ?? [config?.answerSeconds ?? 12];
    const answerLow = Math.min(...answerTimes), answerHigh = Math.max(...answerTimes);
    return {
      goal: (config?.sequenceMode === 'progressive' ? '首輪 4 個數字，每輪多 1 個，直到 13 個。' : '') + '記住位置；蓋成白格後，從 1 開始依序點。',
      steps: [
        `記憶時間依輪次為 ${low}–${high} 秒；蓋牌後依輪次有 ${answerLow}–${answerHigh} 秒作答。`,
        `黑色空格不扣心。數字順序按錯扣 1 心，鎖答 ${number(config, "wrongAnswerLockSeconds", 2)} 秒；已經答對的數字保留，從下一個尚未答對的數字繼續。`,
        `${number(config, "heartsPerRound", 3)} 顆心用完即淘汰；依序完成整串即可完成本輪。`
      ],
      schedule: `共 ${number(config, "rounds", 10)} 輪・每輪記憶 ${low}–${high} 秒／作答 ${answerLow}–${answerHigh} 秒`
    };
  },
  cup_shuffle: (config) => ({
    goal: "記住紅球在哪些杯子下，看完換位後找出全部藏球的杯子。",
    steps: [
      "先看紅球，再盯住蓋住它的杯子。第 1–3 關每排各有一球，杯子只在同排交換。",
      "第 4、5 關九杯跨排交換，分別追兩球、三球。停下後點杯子，再點一次可取消。",
      "選滿後按確定。全部選對才依時間給分，同時同分；選錯等 "+number(config,"wrongAnswerLockSeconds",5)+" 秒可重試。"
    ],
    schedule: "共 5 關・每關換位後作答 "+number(config,"playSeconds",20)+" 秒"
  }),
  slitherlink: (config) => ({
    goal: "連接上下或左右相鄰的點，畫出唯一一個封閉圈。每個數字都要等於該格四邊的線段數。",
    steps: [
      "數字是該格四邊的線數：0 不能畫，3 要畫三邊。兩格共用的邊兩邊都算；空白格不指定邊數。",
      "左側「畫線」、右側「打叉」。同模式再點一次可擦除；想把叉改成線，先用「打叉」擦掉叉記。",
      "所有數字都符合，且所有線連成一圈才會自動完成。不能有斷線、分岔、交叉或第二個圈；不用經過每個點。"
    ],
    schedule: `第 1–3 輪依序 60、120、180 秒・共 ${number(config, "rounds", 3)} 輪`
  })
};

export function getGameTutorial(gameId, config = {}) {
  const build = tutorials[gameId];
  if (!build) throw new Error(`沒有設定遊戲教學：${gameId}`);
  return build(config);
}
